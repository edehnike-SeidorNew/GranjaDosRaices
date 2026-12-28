-- Dos Raíces Granja — caja por turnos y anulación de ventas.
-- Correr DESPUÉS de 0010_unidades.sql. No cambia lo ya cargado: crea dos tablas y agrega columnas a movimientos.
-- SQL Editor > New query > pegar todo > Run. Va en una transacción y se corre una sola vez.

begin;

do $$
begin
  if to_regprocedure('public.mi_rol()') is null then
    raise exception 'Falta correr antes 0003_stock_usuarios_roles.sql.';
  end if;
  if to_regclass('public.cajas') is not null then
    raise exception 'Este script ya se corrió (la tabla cajas ya existe).';
  end if;
end $$;

create table public.cajas (
  id          uuid primary key default gen_random_uuid(),
  abierta_en  timestamptz not null default now(),
  abierta_por text not null default coalesce(auth.jwt() ->> 'email', ''),
  fondo       numeric(14, 2) not null default 0 check (fondo >= 0),
  cerrada_en  timestamptz,
  cerrada_por text not null default '',
  esperado    numeric(14, 2),
  contado     numeric(14, 2) check (contado >= 0),
  -- Foto de las cuentas al cerrar (ver ResumenCaja en lib/caja.ts).
  resumen     jsonb,
  nota        text not null default '',
  check (cerrada_en is null or (esperado is not null and contado is not null and resumen is not null))
);

-- Una sola caja abierta a la vez.
create unique index cajas_una_abierta on public.cajas ((true)) where cerrada_en is null;

create table public.caja_movimientos (
  id         uuid primary key default gen_random_uuid(),
  caja_id    uuid not null references public.cajas (id) on delete restrict,
  tipo       text not null check (tipo in ('ingreso', 'retiro')),
  importe    numeric(14, 2) not null check (importe > 0),
  motivo     text not null check (btrim(motivo) <> ''),
  creado_por text not null default coalesce(auth.jwt() ->> 'email', ''),
  created_at timestamptz not null default now()
);

create index caja_movimientos_por_caja on public.caja_movimientos (caja_id, created_at);

-- Cada cobro queda atado a la caja que estaba abierta al cargarlo.
-- Los cobros con fecha anterior a la apertura no entran: esa plata no ingresó en este turno.
alter table public.movimientos
  add column caja_id        uuid references public.cajas (id) on delete set null,
  add column anulada_en     timestamptz,
  add column anulada_por    text not null default '',
  add column anulada_motivo text not null default '',
  -- Sólo en el cobro de una venta de mostrador: de qué venta es.
  add column venta_id       uuid references public.movimientos (id) on delete cascade;

create index movimientos_por_caja on public.movimientos (caja_id) where caja_id is not null;
create index movimientos_por_venta on public.movimientos (venta_id) where venta_id is not null;

create function public.asignar_caja() returns trigger
language plpgsql set search_path = public
as $$
begin
  new.caja_id := null;
  if new.tipo = 'pago' then
    select id into new.caja_id from cajas
    where cerrada_en is null and new.fecha >= (abierta_en at time zone 'America/Argentina/Buenos_Aires')::date;
  end if;
  return new;
end;
$$;

create trigger asignar_caja before insert on public.movimientos
  for each row execute function public.asignar_caja();

-- Lo anulado queda guardado, pero deja de contar en saldo y stock.
create or replace view public.movimientos_importes with (security_invoker = true) as
select
  m.id,
  m.cliente_id,
  m.fecha,
  m.orden,
  m.tipo,
  m.comprobante,
  m.medio_pago,
  case m.tipo
    when 'venta' then coalesce((select sum(i.subtotal) from public.movimiento_items i where i.movimiento_id = m.id), 0)
    when 'pago' then -m.importe
    when 'descuento' then -m.importe
    when 'cargo' then m.importe
    else m.importe
  end as efecto
from public.movimientos m
where m.anulada_en is null;

create or replace view public.stock_productos with (security_invoker = true) as
select
  p.id as producto_id,
  p.nombre,
  coalesce(e.comprado, 0)::numeric(12, 3) as comprado,
  coalesce(e.ajustes, 0)::numeric(12, 3) as ajustes,
  coalesce(v.vendido, 0)::numeric(12, 3) as vendido,
  (coalesce(e.comprado, 0) + coalesce(e.ajustes, 0) - coalesce(v.vendido, 0))::numeric(12, 3) as stock
from public.productos p
left join (
  select producto_id,
         sum(kilos) filter (where tipo = 'compra') as comprado,
         sum(kilos) filter (where tipo = 'ajuste') as ajustes
  from public.stock_movimientos group by producto_id
) e on e.producto_id = p.id
left join (
  select i.producto_id, sum(i.kilos) as vendido
  from public.movimiento_items i
  join public.movimientos m on m.id = i.movimiento_id
  join (
    select producto_id, min(fecha) as desde from public.stock_movimientos group by producto_id
  ) c on c.producto_id = i.producto_id
  where m.fecha >= c.desde and m.anulada_en is null
  group by i.producto_id
) v on v.producto_id = p.id;

-- Anula la venta, su cobro (si fue de mostrador) y, si hay que devolver efectivo de un turno ya cerrado,
-- registra el retiro en la caja abierta. Todo junto o nada.
create function public.anular_venta(p_venta uuid, p_motivo text, p_pago uuid, p_devolucion numeric) returns void
language plpgsql set search_path = public
as $$
declare
  v_comprobante text;
  v_caja        uuid;
begin
  if coalesce(public.mi_rol()::text, '') <> 'admin' then
    raise exception 'Sólo el administrador puede anular ventas';
  end if;
  update movimientos
    set anulada_en = now(), anulada_por = coalesce(auth.jwt() ->> 'email', ''), anulada_motivo = btrim(p_motivo)
    where id = p_venta and tipo = 'venta' and anulada_en is null
    returning comprobante into v_comprobante;
  if not found then
    raise exception 'La venta no existe o ya está anulada';
  end if;
  if p_pago is not null then
    update movimientos
      set anulada_en = now(), anulada_por = coalesce(auth.jwt() ->> 'email', ''), anulada_motivo = btrim(p_motivo), venta_id = p_venta
      where id = p_pago and tipo = 'pago' and anulada_en is null;
    if not found then
      raise exception 'El cobro no existe o ya está anulado';
    end if;
  end if;
  if coalesce(p_devolucion, 0) > 0 then
    select id into v_caja from cajas where cerrada_en is null;
    if v_caja is null then
      raise exception 'No hay una caja abierta para devolver el efectivo';
    end if;
    insert into caja_movimientos (caja_id, tipo, importe, motivo)
    values (v_caja, 'retiro', p_devolucion, 'Devolución por venta anulada' || case when v_comprobante <> '' then ' N° ' || v_comprobante else '' end);
  end if;
end;
$$;
revoke all on function public.anular_venta(uuid, text, uuid, numeric) from public, anon;
grant execute on function public.anular_venta(uuid, text, uuid, numeric) to authenticated;

-- Seguridad: admin y vendedor abren, mueven y cierran; lectura sólo mira. Una caja cerrada no se modifica ni se borra.
alter table public.cajas enable row level security;
alter table public.caja_movimientos enable row level security;
revoke all on public.cajas, public.caja_movimientos from anon;

create policy "ver" on public.cajas for select to authenticated using (public.mi_rol() is not null);
create policy "abrir" on public.cajas for insert to authenticated with check (public.mi_rol() in ('admin', 'vendedor') and cerrada_en is null);
create policy "cerrar" on public.cajas for update to authenticated
  using (public.mi_rol() in ('admin', 'vendedor') and cerrada_en is null)
  with check (public.mi_rol() in ('admin', 'vendedor'));

create policy "ver" on public.caja_movimientos for select to authenticated using (public.mi_rol() is not null);
create policy "cargar" on public.caja_movimientos for insert to authenticated
  with check (public.mi_rol() in ('admin', 'vendedor') and exists (select 1 from public.cajas c where c.id = caja_id and c.cerrada_en is null));
create policy "borrar" on public.caja_movimientos for delete to authenticated
  using (public.mi_rol() = 'admin' and exists (select 1 from public.cajas c where c.id = caja_id and c.cerrada_en is null));

commit;
