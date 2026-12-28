-- Dos Raíces Granja — catálogo de productos con su precio de lista.
-- Correr DESPUÉS de 0003_stock_usuarios_roles.sql. Se puede correr más de una vez: no duplica
-- (vuelve a poner la categoría y el precio de la lista).
-- Lista de precios por kilo (los huevos, por maple), en tres rubros: Frescos, Congelados y Huevos.
-- Cada producto del catálogo tiene su tarjeta en el Inicio y en Stock.
-- Los precios por pack de la lista (2 kg, 3 kg, 1/2 kg) no se cargan: el sistema vende por kilo.

-- Aviso claro si todavía no se corrió 0003 (agrega el rubro y el precio a los productos).
do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'productos' and column_name = 'categoria') then
    raise exception 'Falta correr antes 0003_stock_usuarios_roles.sql.';
  end if;
end $$;

-- Una sola sentencia (sin tablas temporales: el SQL Editor de Supabase no las conserva entre sentencias):
-- crea cada producto si no existe y, si ya existe, le actualiza el rubro y el precio.
insert into public.productos (categoria, nombre, precio) values
  ('Frescos', 'Pollo entero', 6500.00),
  ('Frescos', 'Pollo trozado', 6500.00),
  ('Frescos', 'Suprema', 11900.00),
  ('Frescos', 'Pechuga / Suprema con hueso', 6900.00),
  ('Frescos', 'Cuarto trasero', 4400.00),
  ('Frescos', 'Alas', 3400.00),
  ('Frescos', 'Milanesas', 9000.00),
  ('Frescos', 'Picada de pollo', 3900.00),
  ('Congelados', 'Nuggets de pollo', 11900.00),
  ('Congelados', 'Medallones de pollo', 11900.00),
  ('Congelados', 'Medallones jamón y queso', 15900.00),
  ('Congelados', 'Tiritas croc. c/finas hierbas', 14900.00),
  ('Congelados', 'Bastones de muzzarella', 17900.00),
  ('Congelados', 'Croquetas espinaca y queso', 11900.00),
  ('Congelados', 'Papas bastón', 9900.00),
  ('Congelados', 'Papas noisette', 10900.00),
  ('Huevos', 'Huevos grandes (maple)', 6500.00),
  ('Huevos', 'Huevos medianos (maple)', 6000.00)
on conflict ((lower(nombre))) do update
set categoria = excluded.categoria, precio = excluded.precio;

-- Para ver cómo quedó:
-- select categoria, nombre, precio from public.productos order by categoria, nombre;
