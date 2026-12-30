-- Dos Raíces Granja — actualización: total a cobrar redondeado.
-- Para una base que YA está en uso. Correr UNA vez en SQL Editor. No borra ni modifica lo cargado.
-- Sin este script la app sigue vendiendo; sólo fallan las ventas con total redondeado.

begin;

alter table public.movimientos
  add column redondeo numeric(14, 2) not null default 0,
  add constraint movimientos_redondeo_solo_en_ventas check (redondeo = 0 or tipo = 'venta');

create or replace view public.movimientos_importes with (security_invoker = true) as
select
  m.id, m.cliente_id, m.fecha, m.orden, m.tipo, m.comprobante, m.medio_pago,
  case m.tipo
    when 'venta' then coalesce((select sum(i.subtotal) from public.movimiento_items i where i.movimiento_id = m.id), 0) + m.redondeo
    when 'pago' then -m.importe
    when 'descuento' then -m.importe
    else m.importe
  end as efecto
from public.movimientos m
where m.anulada_en is null;

drop function public.registrar_venta_mostrador(date, text, jsonb, public.medio_pago);
create function public.registrar_venta_mostrador(p_fecha date, p_comprobante text, p_items jsonb, p_medio public.medio_pago, p_total numeric default null) returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_cliente uuid;
  v_venta   uuid;
  v_total   numeric(14, 2);
begin
  if coalesce(mi_rol() not in ('admin', 'vendedor'), true) then
    raise exception 'Tu rol no permite cargar ventas';
  end if;
  if p_medio is null then
    raise exception 'Falta el medio de cobro';
  end if;
  select id into v_cliente from clientes where mostrador;
  if v_cliente is null then
    insert into clientes (nombre_fantasia, observaciones, mostrador)
    values ('MOSTRADOR', 'Ventas de mostrador, cobradas en el momento', true)
    returning id into v_cliente;
  end if;
  v_venta := registrar_venta(v_cliente, p_fecha, p_comprobante, p_items);
  select sum(subtotal) into v_total from movimiento_items where movimiento_id = v_venta;
  if p_total is not null then
    if p_total <= 0 then
      raise exception 'El total a cobrar tiene que ser mayor a cero';
    end if;
    update movimientos set redondeo = p_total - v_total where id = v_venta;
    v_total := p_total;
  end if;
  insert into movimientos (cliente_id, fecha, tipo, comprobante, importe, medio_pago, venta_id)
  values (v_cliente, p_fecha, 'pago', coalesce(btrim(p_comprobante), ''), v_total, p_medio, v_venta);
  return v_venta;
end;
$$;

drop function public.actualizar_venta(uuid, date, text, jsonb);
create function public.actualizar_venta(p_movimiento_id uuid, p_fecha date, p_comprobante text, p_items jsonb, p_redondeo numeric default 0) returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_item        jsonb;
  v_posicion    smallint := 0;
  v_antes       jsonb;
  v_comprobante text := coalesce(btrim(p_comprobante), '');
  v_total       numeric(14, 2);
  v_pago        public.movimientos;
  v_caja        uuid;
begin
  if coalesce(mi_rol() not in ('admin', 'vendedor'), true) then
    raise exception 'Tu rol no permite corregir ventas';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'La venta necesita al menos un producto';
  end if;

  update movimientos set fecha = p_fecha, comprobante = v_comprobante, redondeo = coalesce(p_redondeo, 0)
  where id = p_movimiento_id and tipo = 'venta' and anulada_en is null;
  if not found then
    raise exception 'La venta no existe o está anulada';
  end if;

  select coalesce(jsonb_object_agg(producto_id, jsonb_build_object('unidad', unidad, 'costo', costo)), '{}'::jsonb)
  into v_antes from movimiento_items where movimiento_id = p_movimiento_id;

  delete from movimiento_items where movimiento_id = p_movimiento_id;
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_posicion := v_posicion + 1;
    insert into movimiento_items (movimiento_id, orden, producto_id, kilos, precio)
    values (p_movimiento_id, v_posicion, producto_por_nombre(v_item ->> 'detalle'), (v_item ->> 'kilos')::numeric, (v_item ->> 'precio')::numeric);
  end loop;
  update movimiento_items
    set unidad = v_antes -> producto_id::text ->> 'unidad', costo = (v_antes -> producto_id::text ->> 'costo')::numeric
    where movimiento_id = p_movimiento_id and v_antes ? producto_id::text;

  select * into v_pago from movimientos where venta_id = p_movimiento_id and tipo = 'pago' and anulada_en is null;
  if not found then
    return;
  end if;
  select sum(subtotal) + coalesce(p_redondeo, 0) into v_total from movimiento_items where movimiento_id = p_movimiento_id;
  update movimientos set fecha = p_fecha, comprobante = v_comprobante, importe = v_total where id = v_pago.id;

  select id into v_caja from cajas where cerrada_en is null;
  if v_pago.medio_pago = 'efectivo' and v_caja is not null and v_pago.caja_id is distinct from v_caja and v_total <> v_pago.importe then
    insert into caja_movimientos (caja_id, tipo, importe, motivo)
    values (v_caja, case when v_total > v_pago.importe then 'ingreso' else 'retiro' end, abs(v_total - v_pago.importe),
            'Corrección de venta' || case when v_comprobante <> '' then ' N° ' || v_comprobante else '' end);
  end if;
end;
$$;

revoke all on function public.registrar_venta_mostrador(date, text, jsonb, public.medio_pago, numeric),
  public.actualizar_venta(uuid, date, text, jsonb, numeric) from public, anon;
grant execute on function public.registrar_venta_mostrador(date, text, jsonb, public.medio_pago, numeric),
  public.actualizar_venta(uuid, date, text, jsonb, numeric) to authenticated;

-- Que la API vea las columnas y funciones nuevas sin esperar.
notify pgrst, 'reload schema';

commit;
