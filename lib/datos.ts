import type { Cliente, Movimiento } from "./tipos";

// Datos de la demo (sólo se usan cuando la app corre sin Supabase, en memoria). Son de ejemplo: los clientes y las
// ventas están inventados para poder probar el sistema; la lista de precios (CATALOGO) es la real de Dos Raíces Granja.
// Con Supabase conectado nada de esto se usa: la base arranca con la lista de precios de supabase/seed/0004_productos.sql.

const cliente = (numero: number, nombreFantasia: string, titular = "", direccion = "", localidad = "", observaciones = ""): Cliente => ({
  id: String(numero),
  numero,
  nombreFantasia,
  titular,
  direccion,
  localidad,
  cuit: "",
  contacto: "",
  observaciones,
});

export const CLIENTES: Cliente[] = [
  cliente(1, "ROTISERIA LA ESQUINA", "Marta Gómez", "Av. Principal 120", "Centro", "Retira los martes y viernes"),
  cliente(2, "KIOSCO DON PEPE", "José Fernández", "Calle 5 N° 340", "Barrio Norte"),
  cliente(3, "RESTO EL FOGON", "Lucas Pereyra", "Ruta 2 km 14", "Las Palmas", "Pide milanesas y nuggets"),
  cliente(4, "ALMACEN LA ABUELA", "Rosa Díaz", "Calle 12 N° 80", "Centro"),
  { ...cliente(5, "MOSTRADOR", "", "", "", "Ventas de mostrador, cobradas en el momento"), mostrador: true },
];

type SinAutor<T> = T extends unknown ? Omit<T, "creadoPor"> : never;

const BASE: SinAutor<Movimiento>[] = [
  { id: "m1", clienteId: "1", fecha: "2026-11-24", tipo: "saldo_inicial", comprobante: "", importe: 35000 },
  { id: "m2", clienteId: "1", fecha: "2026-11-27", tipo: "venta", comprobante: "1001", items: [{ detalle: "Pollo entero", kilos: 20, precio: 6500 }, { detalle: "Alas", kilos: 8, precio: 3400 }] },
  { id: "m3", clienteId: "1", fecha: "2026-12-02", tipo: "pago", comprobante: "R-1", importe: 100000, medioPago: "efectivo" },
  { id: "m4", clienteId: "1", fecha: "2026-12-09", tipo: "venta", comprobante: "1008", items: [{ detalle: "Suprema", kilos: 6, precio: 11900 }, { detalle: "Milanesas", kilos: 5, precio: 9000 }] },
  { id: "m5", clienteId: "2", fecha: "2026-12-01", tipo: "venta", comprobante: "1004", items: [{ detalle: "Huevos grandes (maple)", kilos: 10, precio: 6500 }, { detalle: "Papas bastón", kilos: 4, precio: 9900 }] },
  { id: "m6", clienteId: "2", fecha: "2026-12-05", tipo: "pago", comprobante: "R-2", importe: 60000, medioPago: "billetera_virtual" },
  { id: "m7", clienteId: "3", fecha: "2026-11-20", tipo: "venta", comprobante: "0990", items: [{ detalle: "Nuggets de pollo", kilos: 10, precio: 11900 }, { detalle: "Medallones de pollo", kilos: 6, precio: 11900 }] },
  { id: "m8", clienteId: "3", fecha: "2026-12-10", tipo: "venta", comprobante: "1010", items: [{ detalle: "Cuarto trasero", kilos: 30, precio: 4400 }, { detalle: "Picada de pollo", kilos: 10, precio: 3900 }] },
  { id: "m9", clienteId: "3", fecha: "2026-12-11", tipo: "pago", comprobante: "R-3", importe: 150000, medioPago: "billetera_virtual" },
  { id: "m10", clienteId: "4", fecha: "2026-12-12", tipo: "venta", comprobante: "1012", items: [{ detalle: "Pollo trozado", kilos: 8, precio: 6500 }, { detalle: "Huevos medianos (maple)", kilos: 4, precio: 6000 }] },
  { id: "m11", clienteId: "5", fecha: "2026-12-13", tipo: "venta", comprobante: "", items: [{ detalle: "Pechuga / Suprema con hueso", kilos: 5, precio: 6900 }] },
  { id: "m12", clienteId: "5", fecha: "2026-12-13", tipo: "pago", comprobante: "", importe: 34500, medioPago: "efectivo" },
];

// Todo figura cargado por el usuario de la demo.
export const MOVIMIENTOS: Movimiento[] = BASE.map((m) => ({ ...m, creadoPor: "demo@dosraices.test" }) as Movimiento);

/**
 * Lista de precios de Dos Raíces Granja: rubro, artículo y precio por kilo (los huevos, por maple).
 * null = sin precio en la lista. Es la misma que carga supabase/seed/0004_productos.sql.
 */
export const CATALOGO: { categoria: string; nombre: string; precio: number | null }[] = [
  { categoria: "Frescos", nombre: "Pollo entero", precio: 6500 },
  { categoria: "Frescos", nombre: "Pollo trozado", precio: 6500 },
  { categoria: "Frescos", nombre: "Suprema", precio: 11900 },
  { categoria: "Frescos", nombre: "Pechuga / Suprema con hueso", precio: 6900 },
  { categoria: "Frescos", nombre: "Cuarto trasero", precio: 4400 },
  { categoria: "Frescos", nombre: "Alas", precio: 3400 },
  { categoria: "Frescos", nombre: "Milanesas", precio: 9000 },
  { categoria: "Frescos", nombre: "Picada de pollo", precio: 3900 },
  { categoria: "Congelados", nombre: "Nuggets de pollo", precio: 11900 },
  { categoria: "Congelados", nombre: "Medallones de pollo", precio: 11900 },
  { categoria: "Congelados", nombre: "Medallones jamón y queso", precio: 15900 },
  { categoria: "Congelados", nombre: "Tiritas croc. c/finas hierbas", precio: 14900 },
  { categoria: "Congelados", nombre: "Bastones de muzzarella", precio: 17900 },
  { categoria: "Congelados", nombre: "Croquetas espinaca y queso", precio: 11900 },
  { categoria: "Congelados", nombre: "Papas bastón", precio: 9900 },
  { categoria: "Congelados", nombre: "Papas noisette", precio: 10900 },
  { categoria: "Huevos", nombre: "Huevos grandes (maple)", precio: 6500 },
  { categoria: "Huevos", nombre: "Huevos medianos (maple)", precio: 6000 },
];
