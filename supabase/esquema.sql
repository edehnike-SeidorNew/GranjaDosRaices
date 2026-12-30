-- Dos Raíces Granja — base completa en un solo script.
-- Correr UNA vez en un proyecto nuevo de Supabase: SQL Editor > New query > pegar todo > Run.
-- Va en una transacción: si algo falla, no queda nada a medias.

begin;

do $$
begin
  if to_regclass('public.clientes') is not null or exists (select 1 from pg_type where typname = 'tipo_movimiento') then
    raise exception 'La base ya tiene tablas de Dos Raíces. Si están vacías, corré antes 0000_limpiar.sql.';
  end if;
end $$;

-- ===========================================================================
-- TIPOS
-- ===========================================================================
-- descuento: resta del saldo pero no es plata cobrada. cargo: suma al saldo pero no es venta de productos.
create type public.tipo_movimiento as enum ('saldo_inicial', 'venta', 'pago', 'descuento', 'cargo');
create type public.medio_pago as enum ('efectivo', 'billetera_virtual');
create type public.tipo_stock as enum ('compra', 'ajuste');
create type public.rol_usuario as enum ('admin', 'vendedor', 'lectura');

-- ===========================================================================
-- USUARIOS Y ROLES
-- ===========================================================================
create table public.perfiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  email      text not null,
  nombre     text not null default '',
  rol        public.rol_usuario not null default 'lectura',
  -- false = la cuenta existe pero no entra a la app.
  activo     boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.invitaciones (
  id         uuid primary key default gen_random_uuid(),
  email      text not null check (btrim(email) <> ''),
  rol        public.rol_usuario not null,
  created_at timestamptz not null default now()
);
create unique index invitaciones_email_unico on public.invitaciones (lower(email));

-- Rol de quien consulta (null = sin acceso).
create function public.mi_rol() returns public.rol_usuario
language sql stable security definer set search_path = public
as $$
  select rol from public.perfiles where id = auth.uid() and activo;
$$;

-- La primera cuenta es administrador; las invitadas entran con su rol; el resto queda sin acceso.
create function public.al_crear_usuario() returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_invitacion public.invitaciones;
  v_nombre     text := coalesce(new.raw_user_meta_data ->> 'full_name', '');
begin
  if not exists (select 1 from perfiles) then
    insert into perfiles (id, email, nombre, rol, activo) values (new.id, new.email, v_nombre, 'admin', true);
    return new;
  end if;
  select * into v_invitacion from invitaciones where lower(email) = lower(new.email);
  if found then
    insert into perfiles (id, email, nombre, rol, activo) values (new.id, new.email, v_nombre, v_invitacion.rol, true);
    delete from invitaciones where id = v_invitacion.id;
  else
    insert into perfiles (id, email, nombre, rol, activo) values (new.id, new.email, v_nombre, 'lectura', false);
  end if;
  return new;
end;
$$;

create trigger al_crear_usuario after insert on auth.users
  for each row execute function public.al_crear_usuario();

-- Cuentas creadas a mano desde el panel antes de correr esto: administradores.
insert into public.perfiles (id, email, nombre, rol, activo)
select u.id, u.email, coalesce(u.raw_user_meta_data ->> 'full_name', ''), 'admin', true
from auth.users u where u.email is not null
on conflict (id) do nothing;

-- ===========================================================================
-- CAJA
-- ===========================================================================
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

-- ===========================================================================
-- CLIENTES, PRODUCTOS Y CUENTA CORRIENTE
-- ===========================================================================
create table public.clientes (
  id              uuid primary key default gen_random_uuid(),
  numero          integer generated by default as identity unique,
  nombre_fantasia text not null check (btrim(nombre_fantasia) <> ''),
  titular         text not null default '',
  direccion       text not null default '',
  localidad       text not null default '',
  cuit            text not null default '',
  contacto        text not null default '',
  observaciones   text not null default '',
  -- El cliente fijo de las ventas de mostrador (se crea solo con la primera venta).
  mostrador       boolean not null default false,
  creado_por      text not null default coalesce(auth.jwt() ->> 'email', ''),
  created_at      timestamptz not null default now()
);
create unique index clientes_un_mostrador on public.clientes (mostrador) where mostrador;

create table public.productos (
  id         uuid primary key default gen_random_uuid(),
  nombre     text not null check (btrim(nombre) <> ''),
  precio     numeric(12, 2) check (precio is null or precio > 0),
  categoria  text not null default '',
  unidad     text not null default 'kg' check (unidad in ('kg', 'unidad', 'maple', 'docena')),
  created_at timestamptz not null default now()
);
create unique index productos_nombre_unico on public.productos (lower(nombre));

-- El saldo NUNCA se guarda: siempre sale de sumar los movimientos.
create table public.movimientos (
  id             uuid primary key default gen_random_uuid(),
  orden          bigint generated always as identity unique,
  cliente_id     uuid not null references public.clientes (id) on delete restrict,
  fecha          date not null,
  tipo           public.tipo_movimiento not null,
  comprobante    text not null default '',
  -- El importe de una venta es la suma de sus ítems.
  importe        numeric(14, 2),
  nota           text not null default '',
  medio_pago     public.medio_pago,
  caja_id        uuid references public.cajas (id) on delete set null,
  -- Sólo en el cobro de una venta de mostrador: de qué venta es.
  venta_id       uuid references public.movimientos (id) on delete cascade,
  anulada_en     timestamptz,
  anulada_por    text not null default '',
  anulada_motivo text not null default '',
  -- Sólo en ventas: cobrado menos calculado (negativo = se perdonó al redondear).
  redondeo       numeric(14, 2) not null default 0,
  creado_por     text not null default coalesce(auth.jwt() ->> 'email', ''),
  created_at     timestamptz not null default now(),
  constraint movimientos_importe_segun_tipo check (
    (tipo = 'venta' and importe is null)
    or (tipo in ('pago', 'descuento', 'cargo') and importe is not null and importe > 0)
    or (tipo = 'saldo_inicial' and importe is not null)
  ),
  constraint movimientos_medio_solo_en_pagos check (medio_pago is null or tipo = 'pago'),
  constraint movimientos_redondeo_solo_en_ventas check (redondeo = 0 or tipo = 'venta'),
  constraint movimientos_venta_solo_en_pagos check (venta_id is null or tipo = 'pago')
);
create index movimientos_por_cliente on public.movimientos (cliente_id, fecha, orden);
create index movimientos_por_fecha on public.movimientos (fecha, orden);
create index movimientos_por_caja on public.movimientos (caja_id) where caja_id is not null;
create index movimientos_por_venta on public.movimientos (venta_id) where venta_id is not null;
create unique index movimientos_un_saldo_inicial on public.movimientos (cliente_id) where tipo = 'saldo_inicial';

create table public.movimiento_items (
  id            uuid primary key default gen_random_uuid(),
  movimiento_id uuid not null references public.movimientos (id) on delete cascade,
  orden         smallint not null check (orden > 0),
  producto_id   uuid not null references public.productos (id) on delete restrict,
  -- Cantidad en la unidad del producto.
  kilos         numeric(10, 3) not null check (kilos > 0),
  precio        numeric(12, 2) not null check (precio > 0),
  subtotal      numeric(14, 2) generated always as (round(kilos * precio, 2)) stored,
  -- Foto del momento de la venta (la completa la base).
  unidad        text not null default 'kg' check (unidad in ('kg', 'unidad', 'maple', 'docena')),
  costo         numeric(12, 2),
  unique (movimiento_id, orden)
);
create index movimiento_items_por_producto on public.movimiento_items (producto_id);

-- ===========================================================================
-- STOCK, DESPIECE Y PROVEEDORES
-- ===========================================================================
create table public.proveedores (
  id         uuid primary key default gen_random_uuid(),
  nombre     text not null check (btrim(nombre) <> ''),
  contacto   text not null default '',
  local      text not null default '',
  cuit       text not null default '',
  direccion  text not null default '',
  created_at timestamptz not null default now()
);
create unique index proveedores_nombre_unico on public.proveedores (lower(nombre));

create table public.stock_movimientos (
  id           uuid primary key default gen_random_uuid(),
  orden        bigint generated always as identity unique,
  fecha        date not null,
  tipo         public.tipo_stock not null,
  producto_id  uuid not null references public.productos (id) on delete restrict,
  kilos        numeric(10, 3) not null,
  costo        numeric(12, 2),
  proveedor_id uuid references public.proveedores (id) on delete restrict,
  comprobante  text not null default '',
  nota         text not null default '',
  creado_por   text not null default coalesce(auth.jwt() ->> 'email', ''),
  created_at   timestamptz not null default now(),
  constraint stock_kilos_segun_tipo check (
    (tipo = 'compra' and kilos > 0 and (costo is null or costo >= 0))
    or (tipo = 'ajuste' and kilos <> 0 and costo is null and proveedor_id is null)
  )
);
create index stock_por_producto on public.stock_movimientos (producto_id, fecha, orden);
create index stock_por_proveedor on public.stock_movimientos (proveedor_id);

-- Despiece: sale del stock un producto y entran sus cortes.
create table public.despieces (
  id          uuid primary key default gen_random_uuid(),
  orden       bigint generated always as identity unique,
  fecha       date not null,
  producto_id uuid not null references public.productos (id) on delete restrict,
  cantidad    numeric(10, 3) not null check (cantidad > 0),
  nota        text not null default '',
  creado_por  text not null default coalesce(auth.jwt() ->> 'email', ''),
  created_at  timestamptz not null default now()
);
create index despieces_por_producto on public.despieces (producto_id);

create table public.despiece_cortes (
  id          uuid primary key default gen_random_uuid(),
  despiece_id uuid not null references public.despieces (id) on delete cascade,
  producto_id uuid not null references public.productos (id) on delete restrict,
  cantidad    numeric(10, 3) not null check (cantidad > 0),
  -- Costo por unidad: la parte que le toca del costo de lo trozado.
  costo       numeric(12, 2) check (costo >= 0),
  unique (despiece_id, producto_id)
);
create index despiece_cortes_por_producto on public.despiece_cortes (producto_id);

create table public.pagos_proveedores (
  id           uuid primary key default gen_random_uuid(),
  orden        bigint generated always as identity unique,
  proveedor_id uuid not null references public.proveedores (id) on delete restrict,
  fecha        date not null,
  importe      numeric(14, 2) not null check (importe > 0),
  medio_pago   public.medio_pago,
  comprobante  text not null default '',
  caja_id      uuid references public.cajas (id) on delete set null,
  creado_por   text not null default coalesce(auth.jwt() ->> 'email', ''),
  created_at   timestamptz not null default now()
);
create index pagos_proveedores_por_proveedor on public.pagos_proveedores (proveedor_id, fecha, orden);

-- ===========================================================================
-- EMPLEADOS Y GASTOS
-- ===========================================================================
create table public.empleados (
  id         uuid primary key default gen_random_uuid(),
  nombre     text not null check (btrim(nombre) <> ''),
  puesto     text not null default '',
  cuil       text not null default '',
  telefono   text not null default '',
  created_at timestamptz not null default now()
);
create unique index empleados_nombre_unico on public.empleados (lower(nombre));

create table public.pagos_empleados (
  id          uuid primary key default gen_random_uuid(),
  orden       bigint generated always as identity unique,
  empleado_id uuid not null references public.empleados (id) on delete restrict,
  fecha       date not null,
  importe     numeric(14, 2) not null check (importe > 0),
  medio_pago  public.medio_pago,
  nota        text not null default '',
  caja_id     uuid references public.cajas (id) on delete set null,
  creado_por  text not null default coalesce(auth.jwt() ->> 'email', ''),
  created_at  timestamptz not null default now()
);
create index pagos_empleados_por_empleado on public.pagos_empleados (empleado_id, fecha, orden);

create table public.gastos (
  id         uuid primary key default gen_random_uuid(),
  orden      bigint generated always as identity unique,
  fecha      date not null,
  rubro      text not null check (btrim(rubro) <> ''),
  importe    numeric(14, 2) not null check (importe > 0),
  medio_pago public.medio_pago,
  nota       text not null default '',
  caja_id    uuid references public.cajas (id) on delete set null,
  creado_por text not null default coalesce(auth.jwt() ->> 'email', ''),
  created_at timestamptz not null default now()
);
create index gastos_por_fecha on public.gastos (fecha, orden);

-- Configuración visual (una sola fila).
create table public.configuracion (
  id          int primary key default 1 check (id = 1),
  datos       jsonb not null default '{}'::jsonb,
  actualizado timestamptz not null default now()
);
insert into public.configuracion (id) values (1);

-- ===========================================================================
-- VISTAS (respetan los permisos de quien consulta)
-- ===========================================================================
create view public.movimientos_importes with (security_invoker = true) as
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

create view public.saldos_clientes with (security_invoker = true) as
select c.id as cliente_id, c.numero, c.nombre_fantasia, coalesce(sum(mi.efecto), 0)::numeric(14, 2) as saldo
from public.clientes c
left join public.movimientos_importes mi on mi.cliente_id = c.id
group by c.id, c.numero, c.nombre_fantasia;

create view public.saldos_proveedores with (security_invoker = true) as
select
  p.id as proveedor_id,
  p.nombre,
  coalesce(c.comprado, 0)::numeric(14, 2) as comprado,
  coalesce(g.pagado, 0)::numeric(14, 2) as pagado,
  (coalesce(c.comprado, 0) - coalesce(g.pagado, 0))::numeric(14, 2) as saldo
from public.proveedores p
left join (
  select proveedor_id, sum(round(kilos * costo, 2)) as comprado
  from public.stock_movimientos where tipo = 'compra' and costo is not null group by proveedor_id
) c on c.proveedor_id = p.id
left join (
  select proveedor_id, sum(importe) as pagado from public.pagos_proveedores group by proveedor_id
) g on g.proveedor_id = p.id;

-- Stock = compras + ajustes + despiece - ventas (desde la primera carga de cada producto).
create view public.stock_productos with (security_invoker = true) as
with entradas as (
  select producto_id, fecha,
         case when tipo = 'compra' then kilos else 0 end as comprado,
         case when tipo = 'ajuste' then kilos else 0 end as ajustes,
         0::numeric as despiece
  from public.stock_movimientos
  union all
  select producto_id, fecha, 0, 0, -cantidad from public.despieces
  union all
  select c.producto_id, d.fecha, 0, 0, c.cantidad
  from public.despiece_cortes c join public.despieces d on d.id = c.despiece_id
),
e as (
  select producto_id, min(fecha) as desde, sum(comprado) as comprado, sum(ajustes) as ajustes, sum(despiece) as despiece
  from entradas group by producto_id
),
v as (
  select i.producto_id, sum(i.kilos) as vendido
  from public.movimiento_items i
  join public.movimientos m on m.id = i.movimiento_id
  join e on e.producto_id = i.producto_id
  where m.fecha >= e.desde and m.anulada_en is null
  group by i.producto_id
)
select
  p.id as producto_id,
  p.nombre,
  coalesce(e.comprado, 0)::numeric(12, 3) as comprado,
  coalesce(e.ajustes, 0)::numeric(12, 3) as ajustes,
  coalesce(e.despiece, 0)::numeric(12, 3) as despiece,
  coalesce(v.vendido, 0)::numeric(12, 3) as vendido,
  (coalesce(e.comprado, 0) + coalesce(e.ajustes, 0) + coalesce(e.despiece, 0) - coalesce(v.vendido, 0))::numeric(12, 3) as stock
from public.productos p
left join e on e.producto_id = p.id
left join v on v.producto_id = p.id;

-- ===========================================================================
-- AUTOMATISMOS
-- ===========================================================================
-- Productos nuevos (también los que se crean solos al vender o comprar): la unidad sale del nombre.
create function public.unidad_por_nombre() returns trigger
language plpgsql set search_path = public
as $$
begin
  if new.unidad = 'kg' then
    new.unidad := case
      when new.nombre ~* '\(por unidad\)\s*$' then 'unidad'
      when new.nombre ~* 'maple' then 'maple'
      when new.nombre ~* 'docena' then 'docena'
      else 'kg'
    end;
  end if;
  return new;
end;
$$;
create trigger unidad_por_nombre before insert on public.productos
  for each row execute function public.unidad_por_nombre();

-- Costo por unidad de la última compra o despiece que lo tenga cargado.
create function public.ultimo_costo(p_producto uuid) returns numeric
language sql stable set search_path = public
as $$
  select costo from (
    select costo, fecha, 0 as origen, orden from public.stock_movimientos
    where producto_id = p_producto and tipo = 'compra' and costo is not null
    union all
    select c.costo, d.fecha, 1, d.orden from public.despiece_cortes c join public.despieces d on d.id = c.despiece_id
    where c.producto_id = p_producto and c.costo is not null
  ) t
  order by fecha desc, origen desc, orden desc
  limit 1;
$$;

-- Cada renglón de venta guarda la unidad y el costo que tenía el producto en ese momento.
create function public.foto_del_item() returns trigger
language plpgsql set search_path = public
as $$
begin
  select unidad into new.unidad from productos where id = new.producto_id;
  new.costo := public.ultimo_costo(new.producto_id);
  return new;
end;
$$;
create trigger foto_del_item before insert on public.movimiento_items
  for each row execute function public.foto_del_item();

-- Los cobros, y lo pagado en efectivo, quedan atados a la caja abierta.
-- Con fecha anterior a la apertura no entran: esa plata no se movió en este turno.
create function public.asignar_caja() returns trigger
language plpgsql set search_path = public
as $$
declare
  v_cuenta boolean;
begin
  if tg_table_name = 'movimientos' then
    v_cuenta := new.tipo = 'pago';
  else
    v_cuenta := coalesce(new.medio_pago = 'efectivo', false);
  end if;
  new.caja_id := null;
  if v_cuenta then
    select id into new.caja_id from cajas
    where cerrada_en is null and new.fecha >= (abierta_en at time zone 'America/Argentina/Buenos_Aires')::date;
  end if;
  return new;
end;
$$;
create trigger asignar_caja before insert on public.movimientos for each row execute function public.asignar_caja();
create trigger asignar_caja before insert on public.pagos_proveedores for each row execute function public.asignar_caja();
create trigger asignar_caja before insert on public.pagos_empleados for each row execute function public.asignar_caja();
create trigger asignar_caja before insert on public.gastos for each row execute function public.asignar_caja();

-- ===========================================================================
-- OPERACIONES (cada una guarda todo junto o nada)
-- ===========================================================================
create function public.producto_por_nombre(p_nombre text) returns uuid
language plpgsql set search_path = public
as $$
declare
  v_nombre text := regexp_replace(btrim(coalesce(p_nombre, '')), '\s+', ' ', 'g');
  v_id     uuid;
begin
  if v_nombre = '' then
    raise exception 'Falta el nombre del producto';
  end if;
  select id into v_id from productos where lower(nombre) = lower(v_nombre);
  if v_id is null then
    insert into productos (nombre) values (v_nombre) returning id into v_id;
  end if;
  return v_id;
end;
$$;

create function public.proveedor_por_nombre(p_nombre text) returns uuid
language plpgsql set search_path = public
as $$
declare
  v_nombre text := regexp_replace(btrim(coalesce(p_nombre, '')), '\s+', ' ', 'g');
  v_id     uuid;
begin
  if v_nombre = '' then
    return null;
  end if;
  select id into v_id from proveedores where lower(nombre) = lower(v_nombre);
  if v_id is null then
    insert into proveedores (nombre) values (v_nombre) returning id into v_id;
  end if;
  return v_id;
end;
$$;

create function public.empleado_por_nombre(p_nombre text) returns uuid
language plpgsql set search_path = public
as $$
declare
  v_nombre text := regexp_replace(btrim(coalesce(p_nombre, '')), '\s+', ' ', 'g');
  v_id     uuid;
begin
  if v_nombre = '' then
    return null;
  end if;
  select id into v_id from empleados where lower(nombre) = lower(v_nombre);
  if v_id is null then
    insert into empleados (nombre) values (v_nombre) returning id into v_id;
  end if;
  return v_id;
end;
$$;

-- p_items: [{"detalle": "Suprema", "kilos": 2, "precio": 11900}, ...]
create function public.registrar_venta(p_cliente_id uuid, p_fecha date, p_comprobante text, p_items jsonb) returns uuid
language plpgsql set search_path = public
as $$
declare
  v_movimiento uuid;
  v_item       jsonb;
  v_posicion   smallint := 0;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'La venta necesita al menos un producto';
  end if;
  insert into movimientos (cliente_id, fecha, tipo, comprobante)
  values (p_cliente_id, p_fecha, 'venta', coalesce(btrim(p_comprobante), ''))
  returning id into v_movimiento;
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_posicion := v_posicion + 1;
    insert into movimiento_items (movimiento_id, orden, producto_id, kilos, precio)
    values (v_movimiento, v_posicion, producto_por_nombre(v_item ->> 'detalle'), (v_item ->> 'kilos')::numeric, (v_item ->> 'precio')::numeric);
  end loop;
  return v_movimiento;
end;
$$;

-- Venta de mostrador + su cobro. "security definer": atar el cobro a la venta sólo se puede desde acá.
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

-- Corrige una venta: reemplaza sus productos (conservando unidad y costo originales) y, si fue de mostrador,
-- ajusta el cobro. Si ese efectivo entró en otro turno, la diferencia entra o sale de la caja abierta.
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

-- Anula la venta y su cobro; si hay que devolver efectivo de otro turno, registra el retiro. Sólo administrador.
create function public.anular_venta(p_venta uuid, p_motivo text, p_pago uuid, p_devolucion numeric) returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_comprobante text;
  v_caja        uuid;
begin
  if coalesce(mi_rol()::text, '') <> 'admin' then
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
      set anulada_en = now(), anulada_por = coalesce(auth.jwt() ->> 'email', ''), anulada_motivo = btrim(p_motivo)
      where id = p_pago and venta_id = p_venta and anulada_en is null;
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

-- p_items: [{"producto": "Pollo entero", "kilos": 50, "costo": 4000}, ...]  (costo puede faltar)
create function public.registrar_compra(p_fecha date, p_proveedor text, p_comprobante text, p_items jsonb) returns void
language plpgsql set search_path = public
as $$
declare
  v_item      jsonb;
  v_proveedor uuid := proveedor_por_nombre(p_proveedor);
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'La compra necesita al menos un producto';
  end if;
  for v_item in select * from jsonb_array_elements(p_items) loop
    insert into stock_movimientos (fecha, tipo, producto_id, kilos, costo, proveedor_id, comprobante)
    values (p_fecha, 'compra', producto_por_nombre(v_item ->> 'producto'), (v_item ->> 'kilos')::numeric,
            nullif(v_item ->> 'costo', '')::numeric, v_proveedor, coalesce(btrim(p_comprobante), ''));
  end loop;
end;
$$;

-- p_cortes: [{"producto": "Suprema", "cantidad": 4, "costo": 8750}, ...]  (el reparto del costo lo hace la app)
create function public.registrar_despiece(p_fecha date, p_producto text, p_cantidad numeric, p_nota text, p_cortes jsonb) returns void
language plpgsql set search_path = public
as $$
declare
  v_despiece uuid;
  v_corte    jsonb;
begin
  if p_cortes is null or jsonb_typeof(p_cortes) <> 'array' or jsonb_array_length(p_cortes) = 0 then
    raise exception 'El despiece necesita al menos un corte';
  end if;
  insert into despieces (fecha, producto_id, cantidad, nota)
  values (p_fecha, producto_por_nombre(p_producto), p_cantidad, coalesce(btrim(p_nota), ''))
  returning id into v_despiece;
  for v_corte in select * from jsonb_array_elements(p_cortes) loop
    insert into despiece_cortes (despiece_id, producto_id, cantidad, costo)
    values (v_despiece, producto_por_nombre(v_corte ->> 'producto'), (v_corte ->> 'cantidad')::numeric, (v_corte ->> 'costo')::numeric);
  end loop;
end;
$$;

-- ===========================================================================
-- SEGURIDAD
--   admin: ve, carga y borra todo; administra usuarios; anula ventas.
--   vendedor: ve, carga y corrige. No borra ni anula.
--   lectura: sólo ve.
-- ===========================================================================
do $$
declare
  t text;
begin
  foreach t in array array['perfiles', 'invitaciones', 'cajas', 'caja_movimientos', 'clientes', 'productos', 'movimientos', 'movimiento_items',
                           'proveedores', 'stock_movimientos', 'despieces', 'despiece_cortes', 'pagos_proveedores', 'empleados',
                           'pagos_empleados', 'gastos', 'configuracion'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;

  foreach t in array array['clientes', 'productos', 'movimientos', 'movimiento_items', 'proveedores', 'stock_movimientos', 'despieces',
                           'despiece_cortes', 'pagos_proveedores', 'empleados', 'pagos_empleados', 'gastos'] loop
    execute format('create policy "ver" on public.%I for select to authenticated using (public.mi_rol() is not null)', t);
    execute format('create policy "cargar" on public.%I for insert to authenticated with check (public.mi_rol() in (''admin'', ''vendedor''))', t);
    execute format('create policy "borrar" on public.%I for delete to authenticated using (public.mi_rol() = ''admin'')', t);
    -- Nada se modifica salvo lo que se habilita abajo, columna por columna.
    execute format('revoke update on public.%I from authenticated', t);
  end loop;
end $$;

grant update (nombre_fantasia, titular, direccion, localidad, cuit, contacto, observaciones) on public.clientes to authenticated;
create policy "modificar" on public.clientes for update to authenticated
  using (public.mi_rol() in ('admin', 'vendedor')) with check (public.mi_rol() in ('admin', 'vendedor'));
-- El cliente de mostrador sólo lo crea la base, y no se borra.
drop policy "cargar" on public.clientes;
create policy "cargar" on public.clientes for insert to authenticated
  with check (public.mi_rol() in ('admin', 'vendedor') and not mostrador);
drop policy "borrar" on public.clientes;
create policy "borrar" on public.clientes for delete to authenticated using (public.mi_rol() = 'admin' and not mostrador);

grant update (precio, categoria, unidad) on public.productos to authenticated;
create policy "modificar" on public.productos for update to authenticated
  using (public.mi_rol() = 'admin') with check (public.mi_rol() = 'admin');

-- Anular, atar a una caja o a una venta: sólo a través de las funciones de arriba.
grant update (fecha, comprobante, importe, nota, medio_pago) on public.movimientos to authenticated;
create policy "modificar" on public.movimientos for update to authenticated
  using (public.mi_rol() in ('admin', 'vendedor') and anulada_en is null)
  with check (public.mi_rol() in ('admin', 'vendedor'));
drop policy "cargar" on public.movimientos;
create policy "cargar" on public.movimientos for insert to authenticated
  with check (public.mi_rol() in ('admin', 'vendedor') and anulada_en is null and venta_id is null);
drop policy "cargar" on public.movimiento_items;
create policy "cargar" on public.movimiento_items for insert to authenticated
  with check (public.mi_rol() in ('admin', 'vendedor') and exists (select 1 from public.movimientos m where m.id = movimiento_id and m.anulada_en is null));

create policy "ver" on public.cajas for select to authenticated using (public.mi_rol() is not null);
create policy "abrir" on public.cajas for insert to authenticated with check (public.mi_rol() in ('admin', 'vendedor') and cerrada_en is null);
create policy "cerrar" on public.cajas for update to authenticated
  using (public.mi_rol() in ('admin', 'vendedor') and cerrada_en is null) with check (public.mi_rol() in ('admin', 'vendedor'));

create policy "ver" on public.caja_movimientos for select to authenticated using (public.mi_rol() is not null);
create policy "cargar" on public.caja_movimientos for insert to authenticated
  with check (public.mi_rol() in ('admin', 'vendedor') and exists (select 1 from public.cajas c where c.id = caja_id and c.cerrada_en is null));
create policy "borrar" on public.caja_movimientos for delete to authenticated
  using (public.mi_rol() = 'admin' and exists (select 1 from public.cajas c where c.id = caja_id and c.cerrada_en is null));

create policy "ver perfiles" on public.perfiles for select to authenticated using (id = auth.uid() or public.mi_rol() = 'admin');
-- Sólo un administrador cambia rol o estado, y nunca el suyo.
create policy "administrar perfiles" on public.perfiles for update to authenticated
  using (public.mi_rol() = 'admin' and id <> auth.uid()) with check (public.mi_rol() = 'admin' and id <> auth.uid());
revoke insert, update, delete on public.perfiles from authenticated;
grant update (rol, activo) on public.perfiles to authenticated;
create policy "administrar invitaciones" on public.invitaciones for all to authenticated
  using (public.mi_rol() = 'admin') with check (public.mi_rol() = 'admin');

-- La pantalla de ingreso lee el logo sin sesión; sólo el administrador cambia.
grant select on public.configuracion to anon;
create policy "ver" on public.configuracion for select to anon, authenticated using (true);
create policy "modificar" on public.configuracion for update to authenticated
  using (public.mi_rol() = 'admin') with check (public.mi_rol() = 'admin');

revoke all on public.movimientos_importes, public.saldos_clientes, public.saldos_proveedores, public.stock_productos from anon;

revoke all on function
  public.mi_rol(), public.al_crear_usuario(), public.unidad_por_nombre(), public.ultimo_costo(uuid), public.foto_del_item(), public.asignar_caja(),
  public.producto_por_nombre(text), public.proveedor_por_nombre(text), public.empleado_por_nombre(text),
  public.registrar_venta(uuid, date, text, jsonb), public.registrar_venta_mostrador(date, text, jsonb, public.medio_pago, numeric),
  public.actualizar_venta(uuid, date, text, jsonb, numeric), public.anular_venta(uuid, text, uuid, numeric),
  public.registrar_compra(date, text, text, jsonb), public.registrar_despiece(date, text, numeric, text, jsonb)
from public, anon;
grant execute on function
  public.mi_rol(), public.ultimo_costo(uuid), public.producto_por_nombre(text), public.proveedor_por_nombre(text), public.empleado_por_nombre(text),
  public.registrar_venta(uuid, date, text, jsonb), public.registrar_venta_mostrador(date, text, jsonb, public.medio_pago, numeric),
  public.actualizar_venta(uuid, date, text, jsonb, numeric), public.anular_venta(uuid, text, uuid, numeric),
  public.registrar_compra(date, text, text, jsonb), public.registrar_despiece(date, text, numeric, text, jsonb)
to authenticated;

-- Permisos de acceso para la app. Qué filas puede ver o tocar cada rol lo siguen decidiendo las reglas (RLS).
grant usage on schema public to anon, authenticated;
grant select on all tables in schema public to authenticated;
grant insert, delete on public.clientes, public.productos, public.movimientos, public.movimiento_items, public.proveedores,
  public.stock_movimientos, public.despieces, public.despiece_cortes, public.pagos_proveedores, public.empleados,
  public.pagos_empleados, public.gastos, public.caja_movimientos to authenticated;
grant insert, update on public.cajas to authenticated;
grant update on public.configuracion to authenticated;
grant insert, update, delete on public.invitaciones to authenticated;
grant select on public.configuracion to anon;

-- ===========================================================================
-- CATÁLOGO INICIAL (lista de precios; los huevos, por maple). Los clientes se cargan desde la app.
-- ===========================================================================
insert into public.productos (categoria, nombre, precio) values
  ('Frescos', 'Pollo entero', 6500),
  ('Frescos', 'Pollo trozado', 6500),
  ('Frescos', 'Suprema', 11900),
  ('Frescos', 'Pechuga / Suprema con hueso', 6900),
  ('Frescos', 'Cuarto trasero', 4400),
  ('Frescos', 'Alas', 3400),
  ('Frescos', 'Milanesas', 9000),
  ('Frescos', 'Picada de pollo', 3900),
  ('Congelados', 'Nuggets de pollo', 11900),
  ('Congelados', 'Medallones de pollo', 11900),
  ('Congelados', 'Medallones jamón y queso', 15900),
  ('Congelados', 'Tiritas croc. c/finas hierbas', 14900),
  ('Congelados', 'Bastones de muzzarella', 17900),
  ('Congelados', 'Croquetas espinaca y queso', 11900),
  ('Congelados', 'Papas bastón', 9900),
  ('Congelados', 'Papas noisette', 10900),
  ('Huevos', 'Huevos grandes (maple)', 6500),
  ('Huevos', 'Huevos medianos (maple)', 6000);

commit;
