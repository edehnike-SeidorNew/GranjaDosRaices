-- Dos Raíces Granja — tercera etapa: empleados, pagos a empleados y gastos de la empresa.
-- Correr DESPUÉS de 0003_stock_usuarios_roles.sql (usa sus roles). No toca nada de lo que ya existe:
-- sólo crea tablas nuevas. SQL Editor > New query > pegar todo > Run. Va en una transacción y se corre una sola vez.

begin;

-- Avisos claros: este script va DESPUÉS de 0003 y se corre una sola vez.
do $$
begin
  if to_regprocedure('public.mi_rol()') is null then
    raise exception 'Falta correr antes 0003_stock_usuarios_roles.sql.';
  end if;
  if to_regclass('public.empleados') is not null then
    raise exception 'Este script ya se corrió (la tabla empleados ya existe).';
  end if;
end $$;

-- Empleados: sólo el nombre es obligatorio; puesto, CUIL y teléfono son opcionales.
create table public.empleados (
  id         uuid primary key default gen_random_uuid(),
  nombre     text not null check (btrim(nombre) <> ''),
  puesto     text not null default '',
  cuil       text not null default '',
  telefono   text not null default '',
  created_at timestamptz not null default now()
);

create unique index empleados_nombre_unico on public.empleados (lower(nombre));

-- Pagos a empleados (sólo consulta: no genera recibos ni liquidaciones).
-- La nota es el detalle o motivo: mensualidad, quincena, adelanto, aguinaldo...
create table public.pagos_empleados (
  id          uuid primary key default gen_random_uuid(),
  orden       bigint generated always as identity unique,
  empleado_id uuid not null references public.empleados (id) on delete restrict,
  fecha       date not null,
  importe     numeric(14, 2) not null check (importe > 0),
  nota        text not null default '',
  creado_por  text not null default coalesce(auth.jwt() ->> 'email', ''),
  created_at  timestamptz not null default now()
);

create index pagos_empleados_por_empleado on public.pagos_empleados (empleado_id, fecha, orden);

-- Gastos de la empresa por rubro (luz, combustible, y los que se definan al cargar cada gasto).
create table public.gastos (
  id         uuid primary key default gen_random_uuid(),
  orden      bigint generated always as identity unique,
  fecha      date not null,
  rubro      text not null check (btrim(rubro) <> ''),
  importe    numeric(14, 2) not null check (importe > 0),
  nota       text not null default '',
  creado_por text not null default coalesce(auth.jwt() ->> 'email', ''),
  created_at timestamptz not null default now()
);

create index gastos_por_fecha on public.gastos (fecha, orden);

-- Busca un empleado por nombre o lo crea (al registrar su primer pago). Devuelve null si el nombre viene vacío.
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

-- Seguridad: sólo usuarios con sesión y rol (mismas reglas que el resto, ver 0003).
--   admin: ve, carga y borra.  vendedor: ve y carga.  lectura: sólo ve.
alter table public.empleados enable row level security;
alter table public.pagos_empleados enable row level security;
alter table public.gastos enable row level security;
revoke all on public.empleados, public.pagos_empleados, public.gastos from anon;
revoke all on function public.empleado_por_nombre(text) from public, anon;
grant execute on function public.empleado_por_nombre(text) to authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['empleados', 'pagos_empleados', 'gastos'] loop
    execute format('create policy "ver" on public.%I for select to authenticated using (public.mi_rol() is not null)', t);
    execute format('create policy "cargar" on public.%I for insert to authenticated with check (public.mi_rol() in (''admin'', ''vendedor''))', t);
    execute format('create policy "modificar" on public.%I for update to authenticated using (public.mi_rol() in (''admin'', ''vendedor'')) with check (public.mi_rol() in (''admin'', ''vendedor''))', t);
    execute format('create policy "borrar" on public.%I for delete to authenticated using (public.mi_rol() = ''admin'')', t);
  end loop;
end $$;

commit;
