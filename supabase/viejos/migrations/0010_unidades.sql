-- Dos Raíces Granja — unidad de venta de cada producto (kilo, unidad, maple o docena).
-- Correr DESPUÉS de 0003_stock_usuarios_roles.sql y de la carga de productos (seed/0004_productos.sql).
-- SQL Editor > New query > pegar todo > Run. Va en una transacción y se corre una sola vez.
--
-- La columna "kilos" de ventas y stock pasa a leerse como "cantidad en la unidad del producto".

begin;

do $$
begin
  if to_regclass('public.productos') is null then
    raise exception 'Falta correr antes 0001_esquema.sql.';
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'productos' and column_name = 'unidad') then
    raise exception 'Este script ya se corrió (productos ya tiene la columna unidad).';
  end if;
end $$;

alter table public.productos
  add column unidad text not null default 'kg' check (unidad in ('kg', 'unidad', 'maple', 'docena'));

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

-- Productos que ya estaban cargados.
update public.productos set unidad = case
  when nombre ~* '\(por unidad\)\s*$' then 'unidad'
  when nombre ~* 'maple' then 'maple'
  when nombre ~* 'docena' then 'docena'
  else 'kg'
end;

revoke all on function public.unidad_por_nombre() from public, anon, authenticated;

commit;
