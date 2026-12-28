-- Dos Raíces Granja — datos opcionales de los proveedores (local o razón social, CUIT/CUIL, dirección).
-- Correr DESPUÉS de 0003_stock_usuarios_roles.sql (que crea la tabla proveedores). No toca nada existente:
-- sólo agrega columnas con valor vacío por defecto. SQL Editor > New query > pegar todo > Run.
-- Se puede correr más de una vez sin problema.

begin;

do $$
begin
  if to_regclass('public.proveedores') is null then
    raise exception 'Falta correr antes 0003_stock_usuarios_roles.sql.';
  end if;
end $$;

alter table public.proveedores add column if not exists local     text not null default '';
alter table public.proveedores add column if not exists cuit      text not null default '';
alter table public.proveedores add column if not exists direccion text not null default '';

commit;
