-- Dos Raíces Granja — configuración visual de la plataforma (tema claro/oscuro, color del menú, logo e imagen del login).
-- Correr DESPUÉS de 0003_stock_usuarios_roles.sql (usa sus roles). No toca nada de lo que ya existe: sólo crea una tabla nueva.
-- SQL Editor > New query > pegar todo > Run. Va en una transacción y se corre una sola vez.
--
-- Es una sola fila (id = 1) con todo en un campo JSON. Las imágenes (logo e imágenes del login) se guardan
-- ahí mismo, ya achicadas por la app, así que no hace falta configurar Storage.

begin;

do $$
begin
  if to_regprocedure('public.mi_rol()') is null then
    raise exception 'Falta correr antes 0003_stock_usuarios_roles.sql.';
  end if;
  if to_regclass('public.configuracion') is not null then
    raise exception 'Este script ya se corrió (la tabla configuracion ya existe).';
  end if;
end $$;

create table public.configuracion (
  id          int primary key default 1 check (id = 1),
  datos       jsonb not null default '{}'::jsonb,
  actualizado timestamptz not null default now()
);

insert into public.configuracion (id) values (1);

-- Seguridad:
--   * Leer: cualquiera, incluso sin sesión, porque la pantalla de ingreso necesita el logo y la imagen elegidos.
--     Sólo contiene datos visuales, nada del negocio.
--   * Cambiar: sólo un administrador.
alter table public.configuracion enable row level security;
revoke all on public.configuracion from anon;
grant select on public.configuracion to anon;

create policy "ver" on public.configuracion for select to anon, authenticated using (true);
create policy "modificar" on public.configuracion for update to authenticated
  using (public.mi_rol() = 'admin') with check (public.mi_rol() = 'admin');

commit;
