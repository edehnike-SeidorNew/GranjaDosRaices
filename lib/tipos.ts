// Misma forma que las tablas de Supabase (ver supabase/migrations).
import type { Rol } from "@/lib/auth/roles";
import type { Caja, CajaMovimiento } from "@/lib/caja";
import { unidadSugerida, type Unidad } from "@/lib/unidades";

export type Cliente = {
  id: string;
  numero: number;
  nombreFantasia: string;
  titular: string;
  direccion: string;
  localidad: string;
  cuit: string;
  contacto: string;
  observaciones: string;
  /** Es el cliente fijo de las ventas de mostrador. */
  mostrador?: boolean;
};

export const MEDIOS_PAGO = [
  { id: "efectivo", label: "Efectivo" },
  { id: "billetera_virtual", label: "Billetera virtual" },
] as const;

export type MedioPago = (typeof MEDIOS_PAGO)[number]["id"];

export const esMedioPago = (valor: unknown): valor is MedioPago => MEDIOS_PAGO.some((m) => m.id === valor);
/** null = pagos anteriores a registrar este dato. */
export const etiquetaMedio = (medio: MedioPago | null) => MEDIOS_PAGO.find((m) => m.id === medio)?.label ?? "Sin especificar";

/** `detalle` es el nombre del producto (corte). */
/** `kilos` es la cantidad en la unidad del producto; `unidad` la completa el repositorio al leer. */
/** `costo` es el costo por unidad que tenía el producto al venderlo (null = no había compras cargadas). */
export type ItemVenta = { detalle: string; kilos: number; precio: number; unidad?: Unidad; costo?: number | null };

type Base = {
  id: string;
  clienteId: string;
  /** AAAA-MM-DD */
  fecha: string;
  /** N° de remito o recibo */
  comprobante: string;
  /** Email de quien lo cargó ("" si vino de la carga inicial). */
  creadoPor: string;
  /** Sólo en lo anulado (ver `Datos.anuladas`). */
  anulada?: { en: string; por: string; motivo: string };
};

/** Cliente al que se cargan las ventas cobradas en el momento. */
export const CLIENTE_MOSTRADOR = "MOSTRADOR";

export type Movimiento =
  | (Base & { tipo: "saldo_inicial"; importe: number })
  | (Base & { tipo: "venta"; items: ItemVenta[]; /** Cobrado menos calculado (negativo = se perdonó al redondear). */ redondeo?: number })
  | (Base & { tipo: "pago"; importe: number; medioPago: MedioPago | null; /** Turno de caja en el que se cobró (lo asigna la base). */ cajaId?: string | null; /** Venta de mostrador que se cobró con este pago. */ ventaId?: string | null })
  /** Resta del saldo como un pago, pero no es plata cobrada (descuento, retiro de mercadería, comida...). */
  | (Base & { tipo: "descuento"; importe: number; nota: string })
  /** Suma al saldo como una venta, pero no es una venta de productos (préstamo, ajuste a favor...). */
  | (Base & { tipo: "cargo"; importe: number; nota: string });

type SinAuto<T> = T extends unknown ? Omit<T, "id" | "creadoPor"> : never;
export type NuevoMovimiento = SinAuto<Movimiento>;
/** Lo que se puede corregir de un movimiento ya cargado. */
export type CambiosMovimiento =
  | { tipo: "saldo_inicial"; importe: number }
  | { tipo: "venta"; fecha: string; comprobante: string; items: ItemVenta[]; redondeo?: number; /** Venta de mostrador ya cobrada en otro turno: plata que entra (+) o sale (-) de la caja abierta. */ ajusteCaja?: number }
  | { tipo: "pago"; fecha: string; comprobante: string; importe: number; medioPago: MedioPago | null }
  | { tipo: "descuento"; fecha: string; comprobante: string; importe: number; nota: string }
  | { tipo: "cargo"; fecha: string; comprobante: string; importe: number; nota: string };
export type NuevoCliente = Omit<Cliente, "id" | "numero" | "mostrador">;

/** Corte del catálogo, con su precio de lista por unidad de venta (null = sin precio cargado). */
export type Producto = { nombre: string; precio: number | null; /** Rubro (Frescos, Congelados...); "" si no tiene. */ categoria: string; unidad: Unidad };

/** Entrada de mercadería (compra) o corrección contra el conteo real (ajuste, + o -). */
export type StockMovimiento = {
  id: string;
  fecha: string;
  tipo: "compra" | "ajuste";
  producto: string;
  kilos: number;
  unidad?: Unidad;
  /** Costo por kilo; sólo en compras y puede faltar. */
  costo: number | null;
  proveedorId: string | null;
  comprobante: string;
  nota: string;
  creadoPor: string;
};

/** Proveedor: sólo el nombre es obligatorio; el local (o razón social), el CUIT/CUIL, el contacto y la dirección son opcionales. */
export type Proveedor = { id: string; nombre: string; contacto: string; local: string; cuit: string; direccion: string };
export type NuevoProveedor = Omit<Proveedor, "id">;

export type PagoProveedor = {
  id: string;
  proveedorId: string;
  fecha: string;
  importe: number;
  medioPago: MedioPago | null;
  comprobante: string;
  creadoPor: string;
  /** Turno de caja del que salió, si se pagó en efectivo. */
  cajaId?: string | null;
};

/** Tercera etapa: pagos a empleados (sólo consulta) y gastos de la empresa por rubro. */
/** Empleado: sólo el nombre es obligatorio; puesto, CUIL y teléfono son opcionales. */
export type Empleado = { id: string; nombre: string; puesto: string; cuil: string; telefono: string };
export type NuevoEmpleado = Omit<Empleado, "id">;
export type PagoEmpleado = { id: string; empleadoId: string; fecha: string; importe: number; medioPago: MedioPago | null; cajaId?: string | null; nota: string; creadoPor: string };
export type Gasto = { id: string; fecha: string; rubro: string; importe: number; medioPago: MedioPago | null; cajaId?: string | null; nota: string; creadoPor: string };

/** Lo que sale de trozar un producto. `costo` es por unidad del corte: su parte del costo de lo que se trozó. */
export type CorteDespiece = { producto: string; cantidad: number; costo: number | null };
/** Despiece: sale del stock un producto (pollo entero) y entran sus cortes. */
export type Despiece = { id: string; fecha: string; producto: string; cantidad: number; cortes: CorteDespiece[]; nota: string; creadoPor: string };
/** Rubros que se sugieren al cargar un gasto; se puede escribir cualquier otro. */
export const RUBROS_GASTO = ["Luz", "Combustible", "Agua", "Alquiler", "Mantenimiento", "Impuestos"];

export type Datos = {
  clientes: Cliente[];
  movimientos: Movimiento[];
  productos: Producto[];
  stock: StockMovimiento[];
  proveedores: Proveedor[];
  pagosProveedores: PagoProveedor[];
  empleados: Empleado[];
  pagosEmpleados: PagoEmpleado[];
  gastos: Gasto[];
  despieces: Despiece[];
  /** Ventas y cobros anulados: no cuentan en ningún cálculo, quedan como historial. */
  anuladas: Movimiento[];
  cajas: Caja[];
  cajaMovimientos: CajaMovimiento[];
};

export type Miembro = { id: string; email: string; nombre: string; rol: Rol; activo: boolean };
export type Invitacion = { id: string; email: string; rol: Rol };
export type Usuarios = { miembros: Miembro[]; invitaciones: Invitacion[] };

export const redondear = (n: number) => Math.round(n * 100) / 100;

export const subtotalItem = (item: ItemVenta) => redondear(item.kilos * item.precio);

/** Lo que el movimiento suma (compra) o resta (pago) al saldo del cliente. */
export function efectoEnSaldo(m: Movimiento): number {
  if (m.tipo === "pago" || m.tipo === "descuento") return -m.importe;
  if (m.tipo === "saldo_inicial" || m.tipo === "cargo") return m.importe;
  return redondear(m.items.reduce((total, item) => total + subtotalItem(item), 0) + (m.redondeo ?? 0));
}

/** El saldo nunca se guarda: siempre sale de sumar los movimientos. */
export function saldoDe(clienteId: string, movimientos: Movimiento[]): number {
  return redondear(movimientos.reduce((total, m) => (m.clienteId === clienteId ? total + efectoEnSaldo(m) : total), 0));
}

export type StockDeProducto = {
  nombre: string;
  categoria: string;
  unidad: Unidad;
  precio: number | null;
  /** Fecha de la primera carga de stock (null = todavía no se cargó: el stock es cero). */
  desde: string | null;
  comprado: number;
  ajustes: number;
  /** Neto de despieces: lo que entró como corte menos lo que se trozó. */
  despiece: number;
  /** Kilos vendidos desde la primera carga. */
  vendido: number;
  /** comprado + ajustes + despiece - vendido. Tampoco se guarda. */
  stock: number;
  /** Costo por kilo de la última compra o despiece con costo. */
  ultimoCosto: number | null;
};

const kilos3 = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Stock actual de cada corte del catálogo. Arranca en cero: un corte empieza a llevar stock el día
 * de su primera carga (compra o ajuste), y sólo descuentan las ventas de ese día en adelante.
 */
export function stockPorProducto(datos: Pick<Datos, "productos" | "movimientos" | "stock" | "despieces">): StockDeProducto[] {
  const mapa = new Map<string, StockDeProducto>();
  const de = (nombre: string) => {
    const clave = nombre.toLowerCase();
    let fila = mapa.get(clave);
    if (!fila) {
      fila = { nombre, categoria: "", unidad: unidadSugerida(nombre), precio: null, desde: null, comprado: 0, ajustes: 0, despiece: 0, vendido: 0, stock: 0, ultimoCosto: null };
      mapa.set(clave, fila);
    }
    return fila;
  };
  for (const p of datos.productos) {
    const fila = de(p.nombre);
    fila.precio = p.precio;
    fila.categoria = p.categoria;
    fila.unidad = p.unidad;
  }

  const ultimaCompra = new Map<string, string>();
  for (const s of datos.stock) {
    const fila = de(s.producto);
    if (fila.desde === null || s.fecha < fila.desde) fila.desde = s.fecha;
    if (s.tipo === "ajuste") {
      fila.ajustes += s.kilos;
      continue;
    }
    fila.comprado += s.kilos;
    const clave = s.producto.toLowerCase();
    if (s.costo !== null && s.fecha >= (ultimaCompra.get(clave) ?? "")) {
      ultimaCompra.set(clave, s.fecha);
      fila.ultimoCosto = s.costo;
    }
  }

  const empiezaEn = (nombre: string, fecha: string) => {
    const fila = de(nombre);
    if (fila.desde === null || fecha < fila.desde) fila.desde = fecha;
    return fila;
  };
  for (const d of [...datos.despieces].sort((a, b) => a.fecha.localeCompare(b.fecha))) {
    empiezaEn(d.producto, d.fecha).despiece -= d.cantidad;
    for (const corte of d.cortes) {
      const fila = empiezaEn(corte.producto, d.fecha);
      fila.despiece += corte.cantidad;
      const clave = corte.producto.toLowerCase();
      if (corte.costo !== null && d.fecha >= (ultimaCompra.get(clave) ?? "")) {
        ultimaCompra.set(clave, d.fecha);
        fila.ultimoCosto = corte.costo;
      }
    }
  }

  for (const m of datos.movimientos) {
    if (m.tipo !== "venta") continue;
    for (const item of m.items) {
      const fila = de(item.detalle);
      if (fila.desde !== null && m.fecha >= fila.desde) fila.vendido += item.kilos;
    }
  }

  return [...mapa.values()]
    .map((f) => ({
      ...f,
      comprado: kilos3(f.comprado),
      ajustes: kilos3(f.ajustes),
      despiece: kilos3(f.despiece),
      vendido: kilos3(f.vendido),
      stock: kilos3(f.comprado + f.ajustes + f.despiece - f.vendido),
    }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}

/** Lo que se le debe a cada proveedor: compras con costo cargado menos pagos. */
export function saldosProveedores(datos: Pick<Datos, "proveedores" | "stock" | "pagosProveedores">) {
  return datos.proveedores.map((proveedor) => {
    const comprado = redondear(
      datos.stock.reduce(
        (t, s) => (s.tipo === "compra" && s.proveedorId === proveedor.id && s.costo !== null ? t + redondear(s.kilos * s.costo) : t),
        0,
      ),
    );
    const pagado = redondear(datos.pagosProveedores.reduce((t, p) => (p.proveedorId === proveedor.id ? t + p.importe : t), 0));
    return { proveedor, comprado, pagado, saldo: redondear(comprado - pagado) };
  });
}
