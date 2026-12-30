"use server";

import { revalidatePath } from "next/cache";
import { esRol, puede, type Permiso } from "@/lib/auth/roles";
import { getServerSession, tieneAcceso } from "@/lib/auth/session";
import { SECCIONES_MENU, esColorHex, esEstiloLogin, esImagenDatos, esPosicionMenu, esTema, LOGIN_PREDEFINIDAS, type EstiloLogin, type PosicionMenu, type Tema } from "@/lib/configuracion";
import { repo } from "@/lib/repo";
import { repartirCosto } from "@/lib/despiece";
import { cajaAbierta, calcularCaja, diaDe } from "@/lib/caja";
import { esMedioPago, redondear, stockPorProducto, subtotalItem, type ItemVenta, type MedioPago, type NuevoCliente } from "@/lib/tipos";
import { esUnidad } from "@/lib/unidades";

export type Resultado<T = null> = { ok: true; dato: T } | { ok: false; error: string };

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const texto = (valor: unknown, max = 300) => (typeof valor === "string" ? valor.trim().slice(0, max) : "");
const positivo = (valor: unknown): valor is number => typeof valor === "number" && Number.isFinite(valor) && valor > 0;
const error = (mensaje: string): { ok: false; error: string } => ({ ok: false, error: mensaje });

/** Corre la operación sólo si el rol lo permite, y devuelve el error como texto en vez de romper la página. */
async function ejecutar<T>(permiso: Permiso, operacion: () => Promise<T>): Promise<Resultado<T>> {
  const session = await getServerSession();
  if (!session) return error("Tu sesión venció. Volvé a iniciar sesión.");
  if (!tieneAcceso(session)) return error("Tu cuenta todavía no tiene acceso.");
  if (!puede(session.rol, permiso)) return error("Tu rol no permite esta acción.");
  try {
    const dato = await operacion();
    revalidatePath("/", "layout");
    return { ok: true, dato };
  } catch (e) {
    if (e instanceof Aviso) return error(e.message);
    console.error("[acciones]", e);
    return error("No se pudo guardar. Probá de nuevo.");
  }
}

/** Error con un mensaje pensado para mostrarle al usuario tal cual. */
class Aviso extends Error {}

const hoyAR = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" });

function limpiarCliente(datos: NuevoCliente): NuevoCliente {
  return {
    nombreFantasia: texto(datos?.nombreFantasia, 120),
    titular: texto(datos?.titular, 120),
    direccion: texto(datos?.direccion, 200),
    localidad: texto(datos?.localidad, 120),
    cuit: texto(datos?.cuit, 20),
    contacto: texto(datos?.contacto, 200),
    observaciones: texto(datos?.observaciones, 1000),
  };
}

function limpiarItems(items: ItemVenta[] | undefined): ItemVenta[] | null {
  if (!Array.isArray(items) || items.length === 0) return null;
  const limpios = items.map((i) => ({ detalle: texto(i?.detalle, 80).replace(/\s+/g, " "), kilos: i?.kilos, precio: i?.precio }));
  return limpios.every((i) => i.detalle && positivo(i.kilos) && positivo(i.precio)) ? limpios : null;
}

// --- Clientes ---------------------------------------------------------------

export async function crearCliente(datos: NuevoCliente, saldoAnterior = 0): Promise<Resultado<{ id: string }>> {
  const cliente = limpiarCliente(datos);
  if (!cliente.nombreFantasia) return error("Ingresá el nombre de fantasía.");
  if (typeof saldoAnterior !== "number" || !Number.isFinite(saldoAnterior) || saldoAnterior < 0) return error("Revisá el saldo anterior.");
  return ejecutar("cargar", async () => {
    const creado = await repo().crearCliente(cliente);
    if (saldoAnterior > 0) {
      await repo().crearMovimiento({ clienteId: creado.id, fecha: hoyAR(), tipo: "saldo_inicial", comprobante: "", importe: redondear(saldoAnterior) });
    }
    return { id: creado.id };
  });
}

/** Corrige los datos del cliente y, si se pasa, su saldo anterior (lo que debía antes de empezar a registrar). */
export async function actualizarCliente(id: string, datos: NuevoCliente, saldoAnterior?: number): Promise<Resultado> {
  const cliente = limpiarCliente(datos);
  if (!texto(id)) return error("Falta el cliente.");
  if (!cliente.nombreFantasia) return error("Ingresá el nombre de fantasía.");
  if (saldoAnterior !== undefined && (typeof saldoAnterior !== "number" || !Number.isFinite(saldoAnterior) || saldoAnterior < 0)) {
    return error("Revisá el saldo anterior.");
  }
  return ejecutar("cargar", async () => {
    await repo().actualizarCliente(id, cliente);
    if (saldoAnterior === undefined) return null;

    const importe = redondear(saldoAnterior);
    const propios = (await repo().obtenerDatos()).movimientos.filter((m) => m.clienteId === id);
    const inicial = propios.find((m) => m.tipo === "saldo_inicial");
    if (inicial) {
      if (inicial.tipo === "saldo_inicial" && inicial.importe !== importe) {
        await repo().actualizarMovimiento(inicial.id, { tipo: "saldo_inicial", importe });
      }
    } else if (importe > 0) {
      // Con la fecha del primer movimiento, para que quede al principio de la cuenta.
      const fecha = propios.reduce((min, m) => (m.fecha < min ? m.fecha : min), hoyAR());
      await repo().crearMovimiento({ clienteId: id, fecha, tipo: "saldo_inicial", comprobante: "", importe });
    }
    return null;
  });
}

export async function eliminarCliente(id: string): Promise<Resultado> {
  if (!texto(id)) return error("Falta el cliente.");
  return ejecutar("borrar", async () => {
    const { movimientos, clientes } = await repo().obtenerDatos();
    if (clientes.find((c) => c.id === id)?.mostrador) throw new Aviso("El cliente de mostrador no se puede eliminar.");
    if (movimientos.some((m) => m.clienteId === id && m.tipo !== "saldo_inicial")) {
      throw new Aviso("Este cliente tiene ventas o pagos cargados. Eliminá primero esos movimientos.");
    }
    await repo().eliminarCliente(id);
    return null;
  });
}

// --- Ventas y pagos ---------------------------------------------------------

/** `cobrado`: total redondeado a cobrar; sin él vale el calculado. */
type DatosVenta = { fecha: string; comprobante: string; items: ItemVenta[]; cobrado?: number };
type DatosPago = { fecha: string; comprobante: string; importe: number; medioPago: string };

export async function registrarVenta(clienteId: string, datos: DatosVenta): Promise<Resultado> {
  if (!texto(clienteId)) return error("Falta el cliente.");
  if (!FECHA.test(datos?.fecha ?? "")) return error("Elegí la fecha.");
  const items = limpiarItems(datos.items);
  if (!items) return error("Cada producto necesita detalle, cantidad y precio.");
  return ejecutar("cargar", async () => {
    await repo().crearMovimiento({ clienteId, fecha: datos.fecha, tipo: "venta", comprobante: texto(datos.comprobante, 40), items });
    return null;
  });
}

/**
 * Venta de mostrador: la venta a nombre del cliente de mostrador y su cobro por el total se guardan juntos o ninguno.
 * Así el saldo queda en 0 y la venta aparece en Remitos, Cobros, Inicio y Stock como cualquier otra.
 */
export async function registrarVentaMostrador(datos: DatosVenta & { medioPago: string }): Promise<Resultado<{ total: number }>> {
  if (!FECHA.test(datos?.fecha ?? "")) return error("Elegí la fecha.");
  const items = limpiarItems(datos.items);
  if (!items) return error("Cada producto necesita detalle, cantidad y precio.");
  const medioPago = datos.medioPago;
  if (!esMedioPago(medioPago)) return error("Elegí el medio de cobro.");
  if (datos.cobrado !== undefined && !positivo(datos.cobrado)) return error("El total a cobrar tiene que ser mayor a cero.");
  const total = redondear(datos.cobrado ?? items.reduce((suma, i) => suma + subtotalItem(i), 0));
  if (!(total > 0)) return error("El total de la venta tiene que ser mayor a cero.");
  return ejecutar("cargar", async () => {
    await repo().registrarVentaMostrador({ fecha: datos.fecha, comprobante: texto(datos.comprobante, 40), items, total, medioPago });
    return { total };
  });
}

export async function actualizarVenta(id: string, datos: DatosVenta): Promise<Resultado> {
  if (!texto(id)) return error("Falta el movimiento.");
  if (!FECHA.test(datos?.fecha ?? "")) return error("Elegí la fecha.");
  const items = limpiarItems(datos.items);
  if (!items) return error("Cada producto necesita detalle, cantidad y precio.");
  if (datos.cobrado !== undefined && !positivo(datos.cobrado)) return error("El total a cobrar tiene que ser mayor a cero.");
  const calculado = redondear(items.reduce((suma, i) => suma + subtotalItem(i), 0));
  const redondeo = datos.cobrado === undefined ? 0 : redondear(datos.cobrado - calculado);
  return ejecutar("cargar", async () => {
    const base = await repo().obtenerDatos();
    if (base.movimientos.find((m) => m.id === id)?.tipo !== "venta") throw new Aviso("No encontramos esa venta o está anulada.");
    // Si ya se cobró en efectivo en otro turno, la diferencia entra o sale de la caja de ahora.
    let ajusteCaja = 0;
    const pago = base.movimientos.find((m) => m.tipo === "pago" && m.ventaId === id);
    const caja = cajaAbierta(base);
    if (pago?.tipo === "pago" && pago.medioPago === "efectivo" && caja && pago.cajaId !== caja.id) {
      ajusteCaja = redondear(calculado + redondeo - pago.importe);
      if (-ajusteCaja > calcularCaja(caja, base).esperado) throw new Aviso("No hay tanta plata en la caja para devolver la diferencia. Cargá antes un ingreso.");
    }
    await repo().actualizarMovimiento(id, { tipo: "venta", fecha: datos.fecha, comprobante: texto(datos.comprobante, 40), items, redondeo, ajusteCaja });
    return null;
  });
}

export async function registrarPago(clienteId: string, datos: DatosPago): Promise<Resultado> {
  if (!texto(clienteId)) return error("Falta el cliente.");
  if (!FECHA.test(datos?.fecha ?? "")) return error("Elegí la fecha.");
  if (!positivo(datos.importe)) return error("Ingresá el importe del pago.");
  const medioPago = datos.medioPago;
  if (!esMedioPago(medioPago)) return error("Elegí el medio de pago.");
  return ejecutar("cargar", async () => {
    await repo().crearMovimiento({
      clienteId,
      fecha: datos.fecha,
      tipo: "pago",
      comprobante: texto(datos.comprobante, 40),
      importe: redondear(datos.importe),
      medioPago,
    });
    return null;
  });
}

/**
 * Un cobro dividido en varios medios de pago (por ejemplo, parte en efectivo y parte por billetera virtual).
 * Se guarda un pago por cada medio, todos con la misma fecha y el mismo N° de recibo, y se guardan juntos o ninguno.
 */
export async function registrarPagos(
  clienteId: string,
  datos: { fecha: string; comprobante: string; partes: { importe: number; medioPago: string }[] },
): Promise<Resultado> {
  if (!texto(clienteId)) return error("Falta el cliente.");
  if (!FECHA.test(datos?.fecha ?? "")) return error("Elegí la fecha.");
  const partes = Array.isArray(datos.partes) ? datos.partes : [];
  if (partes.length === 0 || partes.length > 10) return error("Cargá entre 1 y 10 medios de pago.");
  for (const parte of partes) {
    if (!positivo(parte?.importe)) return error("Ingresá el importe de cada medio de pago.");
    if (!esMedioPago(parte.medioPago)) return error("Elegí el medio de pago de cada renglón.");
  }
  const comprobante = texto(datos.comprobante, 40);
  return ejecutar("cargar", async () => {
    await repo().crearPagos(
      partes.map((parte) => ({
        clienteId,
        fecha: datos.fecha,
        tipo: "pago" as const,
        comprobante,
        importe: redondear(parte.importe),
        medioPago: parte.medioPago as MedioPago,
      })),
    );
    return null;
  });
}

export async function actualizarPago(id: string, datos: DatosPago): Promise<Resultado> {
  if (!texto(id)) return error("Falta el movimiento.");
  if (!FECHA.test(datos?.fecha ?? "")) return error("Elegí la fecha.");
  if (!positivo(datos.importe)) return error("Ingresá el importe del pago.");
  const medioPago = datos.medioPago;
  if (!esMedioPago(medioPago)) return error("Elegí el medio de pago.");
  return ejecutar("cargar", async () => {
    const actual = (await repo().obtenerDatos()).movimientos.find((m) => m.id === id);
    if (actual?.tipo === "pago" && actual.ventaId && redondear(datos.importe) !== actual.importe) {
      throw new Aviso("Es el cobro de una venta de mostrador: para cambiar el importe, corregí la venta.");
    }
    await repo().actualizarMovimiento(id, {
      tipo: "pago",
      fecha: datos.fecha,
      comprobante: texto(datos.comprobante, 40),
      importe: redondear(datos.importe),
      medioPago,
    });
    return null;
  });
}

type DatosDescuento = { fecha: string; comprobante: string; importe: number; nota: string };

/** Descuento, retiro de mercadería o consumo: resta del saldo pero no cuenta como plata cobrada. */
export async function registrarDescuento(clienteId: string, datos: DatosDescuento): Promise<Resultado> {
  if (!texto(clienteId)) return error("Falta el cliente.");
  if (!FECHA.test(datos?.fecha ?? "")) return error("Elegí la fecha.");
  if (!positivo(datos.importe)) return error("Ingresá el importe del descuento.");
  if (!texto(datos.nota)) return error("Contá de qué es el descuento (por ejemplo: retiro de asado).");
  return ejecutar("cargar", async () => {
    await repo().crearMovimiento({
      clienteId,
      fecha: datos.fecha,
      tipo: "descuento",
      comprobante: texto(datos.comprobante, 40),
      importe: redondear(datos.importe),
      nota: texto(datos.nota, 200),
    });
    return null;
  });
}

export async function actualizarDescuento(id: string, datos: DatosDescuento): Promise<Resultado> {
  if (!texto(id)) return error("Falta el movimiento.");
  if (!FECHA.test(datos?.fecha ?? "")) return error("Elegí la fecha.");
  if (!positivo(datos.importe)) return error("Ingresá el importe del descuento.");
  if (!texto(datos.nota)) return error("Contá de qué es el descuento (por ejemplo: retiro de asado).");
  return ejecutar("cargar", async () => {
    await repo().actualizarMovimiento(id, {
      tipo: "descuento",
      fecha: datos.fecha,
      comprobante: texto(datos.comprobante, 40),
      importe: redondear(datos.importe),
      nota: texto(datos.nota, 200),
    });
    return null;
  });
}

/** Cargo que no es una venta de productos (préstamo, ajuste a favor...): suma al saldo del cliente. */
export async function registrarCargo(clienteId: string, datos: DatosDescuento): Promise<Resultado> {
  if (!texto(clienteId)) return error("Falta el cliente.");
  if (!FECHA.test(datos?.fecha ?? "")) return error("Elegí la fecha.");
  if (!positivo(datos.importe)) return error("Ingresá el importe del cargo.");
  if (!texto(datos.nota)) return error("Contá de qué es el cargo (por ejemplo: préstamo).");
  return ejecutar("cargar", async () => {
    await repo().crearMovimiento({
      clienteId,
      fecha: datos.fecha,
      tipo: "cargo",
      comprobante: texto(datos.comprobante, 40),
      importe: redondear(datos.importe),
      nota: texto(datos.nota, 200),
    });
    return null;
  });
}

export async function actualizarCargo(id: string, datos: DatosDescuento): Promise<Resultado> {
  if (!texto(id)) return error("Falta el movimiento.");
  if (!FECHA.test(datos?.fecha ?? "")) return error("Elegí la fecha.");
  if (!positivo(datos.importe)) return error("Ingresá el importe del cargo.");
  if (!texto(datos.nota)) return error("Contá de qué es el cargo (por ejemplo: préstamo).");
  return ejecutar("cargar", async () => {
    await repo().actualizarMovimiento(id, {
      tipo: "cargo",
      fecha: datos.fecha,
      comprobante: texto(datos.comprobante, 40),
      importe: redondear(datos.importe),
      nota: texto(datos.nota, 200),
    });
    return null;
  });
}

/**
 * Anula una venta: queda guardada con su motivo, pero deja de contar. En una venta de mostrador se anula también el cobro.
 * Si el efectivo entró en un turno ya cerrado (o sin caja), la devolución sale como retiro de la caja que esté abierta.
 */
export async function anularVenta(id: string, motivo: string): Promise<Resultado> {
  if (!texto(id)) return error("Falta la venta.");
  const porQue = texto(motivo, 200);
  if (!porQue) return error("Escribí por qué se anula.");
  return ejecutar("borrar", async () => {
    const datos = await repo().obtenerDatos();
    const venta = datos.movimientos.find((m) => m.id === id);
    if (venta?.tipo !== "venta") throw new Aviso("No encontramos esa venta o ya está anulada.");
    const pago = datos.movimientos.find((m) => m.tipo === "pago" && m.ventaId === id);
    let devolucion = 0;
    const caja = cajaAbierta(datos);
    if (pago?.tipo === "pago" && caja && pago.cajaId !== caja.id && pago.medioPago === "efectivo") {
      devolucion = pago.importe;
      if (devolucion > calcularCaja(caja, datos).esperado) throw new Aviso("No hay tanta plata en la caja para la devolución. Cargá antes un ingreso.");
    }
    await repo().anularVenta({ ventaId: id, motivo: porQue, pagoId: pago?.id ?? null, devolucion });
    return null;
  });
}

export async function eliminarMovimiento(id: string): Promise<Resultado> {
  if (!texto(id)) return error("Falta el movimiento.");
  return ejecutar("borrar", async () => {
    const movimiento = (await repo().obtenerDatos()).movimientos.find((m) => m.id === id);
    if (movimiento?.tipo === "venta") throw new Aviso("Las ventas no se eliminan: anulala.");
    if (movimiento?.tipo === "pago" && movimiento.ventaId) throw new Aviso("Es el cobro de una venta de mostrador: anulá la venta.");
    await repo().eliminarMovimiento(id);
    return null;
  });
}

/** Lo pagado en efectivo sale de la caja abierta: no puede superar lo que hay. */
async function alcanzaLaCaja(fecha: string, importe: number, medioPago: MedioPago) {
  if (medioPago !== "efectivo") return;
  const base = await repo().obtenerDatos();
  const caja = cajaAbierta(base);
  if (caja && fecha >= diaDe(caja.abiertaEn) && importe > calcularCaja(caja, base).esperado) {
    throw new Aviso("No hay tanta plata en la caja. Cargá antes un ingreso o elegí otro medio de pago.");
  }
}

// --- Stock, precios y proveedores ------------------------------------------

export async function registrarCompra(datos: {
  fecha: string;
  proveedor: string;
  comprobante: string;
  items: { producto: string; kilos: number; costo: number | null }[];
}): Promise<Resultado> {
  if (!FECHA.test(datos?.fecha ?? "")) return error("Elegí la fecha.");
  if (!Array.isArray(datos.items) || datos.items.length === 0) return error("Cargá al menos un producto.");
  const items = datos.items.map((i) => ({
    producto: texto(i?.producto, 80).replace(/\s+/g, " "),
    kilos: i?.kilos,
    costo: i?.costo === null || i?.costo === undefined ? null : i.costo,
  }));
  if (items.some((i) => !i.producto || !positivo(i.kilos) || (i.costo !== null && !(typeof i.costo === "number" && i.costo >= 0)))) {
    return error("Cada producto necesita nombre y cantidad; el costo es opcional.");
  }
  return ejecutar("cargar", async () => {
    await repo().registrarCompra({ fecha: datos.fecha, proveedor: texto(datos.proveedor, 120), comprobante: texto(datos.comprobante, 40), items });
    return null;
  });
}

export async function registrarAjuste(datos: { fecha: string; producto: string; kilos: number; nota: string }): Promise<Resultado> {
  if (!FECHA.test(datos?.fecha ?? "")) return error("Elegí la fecha.");
  const producto = texto(datos.producto, 80);
  if (!producto) return error("Elegí el producto.");
  if (typeof datos.kilos !== "number" || !Number.isFinite(datos.kilos) || datos.kilos === 0) return error("No hay diferencia para ajustar.");
  return ejecutar("cargar", async () => {
    await repo().registrarAjuste({ fecha: datos.fecha, producto, kilos: Math.round(datos.kilos * 1000) / 1000, nota: texto(datos.nota, 200) });
    return null;
  });
}

/** Trozar: sale `cantidad` de un producto y entran sus cortes, con el costo repartido entre ellos. */
export async function registrarDespiece(datos: { fecha: string; producto: string; cantidad: number; cortes: { producto: string; cantidad: number }[]; nota: string }): Promise<Resultado> {
  if (!FECHA.test(datos?.fecha ?? "")) return error("Elegí la fecha.");
  const producto = texto(datos.producto, 80);
  if (!producto) return error("Elegí qué se trozó.");
  if (!positivo(datos.cantidad)) return error("Ingresá cuánto se trozó.");
  if (!Array.isArray(datos.cortes) || datos.cortes.length === 0) return error("Cargá al menos un corte.");
  const cortes = datos.cortes.map((c) => ({ producto: texto(c?.producto, 80).replace(/\s+/g, " "), cantidad: c?.cantidad }));
  if (cortes.some((c) => !c.producto || !positivo(c.cantidad))) return error("Cada corte necesita nombre y cantidad.");
  const nombres = [producto, ...cortes.map((c) => c.producto)].map((n) => n.toLowerCase());
  if (new Set(nombres).size !== nombres.length) return error("Cada corte va una sola vez y no puede ser el mismo producto que se troza.");
  return ejecutar("cargar", async () => {
    const stock = stockPorProducto(await repo().obtenerDatos());
    const de = (nombre: string) => stock.find((p) => p.nombre.toLowerCase() === nombre.toLowerCase());
    const costo = de(producto)?.ultimoCosto ?? null;
    const costos = repartirCosto(costo === null ? null : costo * datos.cantidad, cortes.map((c) => ({ cantidad: c.cantidad, precio: de(c.producto)?.precio ?? null })));
    await repo().registrarDespiece({ fecha: datos.fecha, producto, cantidad: datos.cantidad, nota: texto(datos.nota, 200), cortes: cortes.map((c, i) => ({ ...c, costo: costos[i] })) });
    return null;
  });
}

export async function eliminarDespiece(id: string): Promise<Resultado> {
  if (!texto(id)) return error("Falta el despiece.");
  return ejecutar("borrar", async () => {
    await repo().eliminarDespiece(id);
    return null;
  });
}

export async function eliminarStockMovimiento(id: string): Promise<Resultado> {
  if (!texto(id)) return error("Falta el movimiento.");
  return ejecutar("borrar", async () => {
    await repo().eliminarStockMovimiento(id);
    return null;
  });
}

export async function fijarPrecio(producto: string, precio: number | null): Promise<Resultado> {
  const nombre = texto(producto, 80);
  if (!nombre) return error("Falta el producto.");
  if (precio !== null && !positivo(precio)) return error("El precio tiene que ser mayor a cero.");
  return ejecutar("cargar", async () => {
    await repo().fijarPrecio(nombre, precio === null ? null : redondear(precio));
    return null;
  });
}

/** Cambia el rubro y el precio de lista de un producto. Sólo el administrador. */
export async function guardarProducto(producto: string, datos: { categoria: string; precio: number | null; unidad: string }): Promise<Resultado> {
  const nombre = texto(producto, 80);
  if (!nombre) return error("Falta el producto.");
  if (datos.precio !== null && !positivo(datos.precio)) return error("El precio tiene que ser mayor a cero.");
  const unidad = datos.unidad;
  if (!esUnidad(unidad)) return error("Elegí en qué unidad se vende.");
  return ejecutar("usuarios", async () => {
    await repo().fijarUnidad(nombre, unidad);
    await repo().fijarCategoria(nombre, texto(datos.categoria, 60).replace(/\s+/g, " "));
    await repo().fijarPrecio(nombre, datos.precio === null ? null : redondear(datos.precio));
    return null;
  });
}

/** Crea un producto con su rubro y su precio de lista. Sólo el administrador. */
export async function crearProducto(datos: { nombre: string; categoria: string; precio: number | null; unidad: string }): Promise<Resultado> {
  const nombre = texto(datos?.nombre, 80).replace(/\s+/g, " ");
  if (!nombre) return error("Escribí el nombre del producto.");
  if (datos.precio !== null && !positivo(datos.precio)) return error("El precio tiene que ser mayor a cero.");
  const unidad = datos.unidad;
  if (!esUnidad(unidad)) return error("Elegí en qué unidad se vende.");
  return ejecutar("usuarios", async () => {
    await repo().crearCorte(nombre);
    await repo().fijarUnidad(nombre, unidad);
    const categoria = texto(datos.categoria, 60).replace(/\s+/g, " ");
    if (categoria) await repo().fijarCategoria(nombre, categoria);
    if (datos.precio !== null) await repo().fijarPrecio(nombre, redondear(datos.precio));
    return null;
  });
}

/** Elimina un producto del catálogo. Sólo el administrador, y sólo si todavía no se usó en ventas ni en stock. */
export async function eliminarProducto(producto: string): Promise<Resultado> {
  const nombre = texto(producto, 80);
  if (!nombre) return error("Falta el producto.");
  return ejecutar("borrar", async () => {
    try {
      await repo().eliminarProducto(nombre);
    } catch (e) {
      // El motivo ("ya tiene ventas...") se le muestra al usuario tal cual.
      if (e instanceof Error && e.message.startsWith("No se puede eliminar")) throw new Aviso(e.message);
      throw e;
    }
    return null;
  });
}

/** Agrega uno o varios cortes al catálogo (separados por coma o por renglón). */
export async function crearCorte(nombres: string): Promise<Resultado> {
  const cortes = [
    ...new Set(
      texto(nombres, 2000)
        .split(/[,;\n]+/)
        .map((c) => c.trim().replace(/\s+/g, " ").slice(0, 80))
        .filter(Boolean)
        .map((c) => c.charAt(0).toUpperCase() + c.slice(1)),
    ),
  ];
  if (cortes.length === 0) return error("Escribí el nombre del corte.");
  return ejecutar("cargar", async () => {
    for (const corte of cortes) await repo().crearCorte(corte);
    return null;
  });
}

export async function crearProveedor(datos: { nombre: string; local: string; cuit: string; contacto: string; direccion: string }): Promise<Resultado> {
  const nombre = texto(datos?.nombre, 80);
  if (!nombre) return error("Escribí el nombre del proveedor.");
  return ejecutar("cargar", async () => {
    await repo().crearProveedor({
      nombre,
      local: texto(datos.local, 80),
      cuit: texto(datos.cuit, 20),
      contacto: texto(datos.contacto, 80),
      direccion: texto(datos.direccion, 120),
    });
    return null;
  });
}

export async function registrarPagoProveedor(datos: {
  proveedorId: string;
  fecha: string;
  importe: number;
  medioPago: string;
  comprobante: string;
}): Promise<Resultado> {
  if (!texto(datos?.proveedorId)) return error("Elegí el proveedor.");
  if (!FECHA.test(datos.fecha ?? "")) return error("Elegí la fecha.");
  if (!positivo(datos.importe)) return error("Ingresá el importe del pago.");
  const medioPago = datos.medioPago;
  if (!esMedioPago(medioPago)) return error("Elegí el medio de pago.");
  return ejecutar("cargar", async () => {
    await alcanzaLaCaja(datos.fecha, redondear(datos.importe), medioPago);
    await repo().registrarPagoProveedor({
      proveedorId: datos.proveedorId,
      fecha: datos.fecha,
      importe: redondear(datos.importe),
      medioPago,
      comprobante: texto(datos.comprobante, 40),
    });
    return null;
  });
}

export async function eliminarPagoProveedor(id: string): Promise<Resultado> {
  if (!texto(id)) return error("Falta el pago.");
  return ejecutar("borrar", async () => {
    await repo().eliminarPagoProveedor(id);
    return null;
  });
}

// --- Tercera etapa: empleados y gastos (por ahora sólo en modo demo) ---------

export async function crearEmpleado(datos: { nombre: string; puesto: string; cuil: string; telefono: string }): Promise<Resultado> {
  const nombre = texto(datos?.nombre, 80).replace(/\s+/g, " ");
  if (!nombre) return error("Escribí el nombre del empleado.");
  return ejecutar("cargar", async () => {
    await repo().crearEmpleado({ nombre, puesto: texto(datos.puesto, 80), cuil: texto(datos.cuil, 20), telefono: texto(datos.telefono, 40) });
    return null;
  });
}

export async function registrarPagoEmpleado(datos: { empleado: string; fecha: string; importe: number; medioPago: string; nota: string }): Promise<Resultado> {
  const empleado = texto(datos?.empleado, 80).replace(/\s+/g, " ");
  if (!empleado) return error("Escribí el nombre del empleado.");
  if (!FECHA.test(datos.fecha ?? "")) return error("Elegí la fecha.");
  if (!positivo(datos.importe)) return error("Ingresá el importe del pago.");
  const medioPago = datos.medioPago;
  if (!esMedioPago(medioPago)) return error("Elegí el medio de pago.");
  return ejecutar("cargar", async () => {
    await alcanzaLaCaja(datos.fecha, redondear(datos.importe), medioPago);
    await repo().registrarPagoEmpleado({ empleado, fecha: datos.fecha, importe: redondear(datos.importe), medioPago, nota: texto(datos.nota, 200) });
    return null;
  });
}

export async function eliminarPagoEmpleado(id: string): Promise<Resultado> {
  if (!texto(id)) return error("Falta el pago.");
  return ejecutar("borrar", async () => {
    await repo().eliminarPagoEmpleado(id);
    return null;
  });
}

export async function registrarGasto(datos: { fecha: string; rubro: string; importe: number; medioPago: string; nota: string }): Promise<Resultado> {
  const rubro = texto(datos?.rubro, 60).replace(/\s+/g, " ");
  if (!rubro) return error("Elegí o escribí el rubro del gasto.");
  if (!FECHA.test(datos.fecha ?? "")) return error("Elegí la fecha.");
  if (!positivo(datos.importe)) return error("Ingresá el importe del gasto.");
  const medioPago = datos.medioPago;
  if (!esMedioPago(medioPago)) return error("Elegí cómo se pagó.");
  return ejecutar("cargar", async () => {
    await alcanzaLaCaja(datos.fecha, redondear(datos.importe), medioPago);
    await repo().registrarGasto({ fecha: datos.fecha, rubro, importe: redondear(datos.importe), medioPago, nota: texto(datos.nota, 200) });
    return null;
  });
}

export async function eliminarGasto(id: string): Promise<Resultado> {
  if (!texto(id)) return error("Falta el gasto.");
  return ejecutar("borrar", async () => {
    await repo().eliminarGasto(id);
    return null;
  });
}

// --- Configuración visual de la plataforma (sólo administrador) ---------------

const MAX_IMAGEN = 900_000; // caracteres del data URL (la app ya las achica antes de subirlas)
const MAX_IMAGENES_LOGIN = 8;

type CambiosConfiguracion = { tema?: Tema; posicionMenu?: PosicionMenu; ordenMenu?: string[]; estiloLogin?: EstiloLogin; colorMenu?: string; /** null = volver al logo de la marca. */ logo?: string | null; loginSeleccion?: string };

export async function guardarConfiguracion(cambios: CambiosConfiguracion): Promise<Resultado> {
  if (cambios.tema !== undefined && !esTema(cambios.tema)) return error("Elegí el tema claro u oscuro.");
  if (cambios.posicionMenu !== undefined && !esPosicionMenu(cambios.posicionMenu)) return error("Elegí dónde va el menú.");
  if (cambios.estiloLogin !== undefined && !esEstiloLogin(cambios.estiloLogin)) return error("Elegí un estilo de ingreso válido.");
  if (cambios.colorMenu !== undefined && !esColorHex(cambios.colorMenu)) return error("El color del menú no es válido.");
  if (cambios.logo !== undefined && cambios.logo !== null && (!esImagenDatos(cambios.logo) || cambios.logo.length > MAX_IMAGEN)) {
    return error("El logo tiene que ser una imagen PNG, JPG o WebP más liviana.");
  }
  if (cambios.ordenMenu !== undefined && !(Array.isArray(cambios.ordenMenu) && cambios.ordenMenu.every((h) => SECCIONES_MENU.some((s) => s.href === h)))) return error("El orden del menú no es válido.");
  return ejecutar("usuarios", async () => {
    const actual = await repo().obtenerConfiguracion();
    if (cambios.loginSeleccion !== undefined && !LOGIN_PREDEFINIDAS.some((p) => p.id === cambios.loginSeleccion) && !actual.imagenesLogin.some((i) => i.id === cambios.loginSeleccion)) {
      throw new Aviso("Esa imagen de ingreso ya no existe.");
    }
    await repo().guardarConfiguracion({
      ...actual,
      tema: cambios.tema ?? actual.tema,
      posicionMenu: cambios.posicionMenu ?? actual.posicionMenu,
      estiloLogin: cambios.estiloLogin ?? actual.estiloLogin,
      ordenMenu: cambios.ordenMenu ?? actual.ordenMenu,
      colorMenu: cambios.colorMenu ?? actual.colorMenu,
      logo: cambios.logo === undefined ? actual.logo : cambios.logo,
      loginSeleccion: cambios.loginSeleccion ?? actual.loginSeleccion,
      version: actual.version + 1,
    });
    return null;
  });
}

/** Suma una imagen a las opciones de la pantalla de ingreso y la deja elegida. */
export async function agregarImagenLogin(nombre: string, datos: string): Promise<Resultado<{ id: string }>> {
  if (!esImagenDatos(datos) || datos.length > MAX_IMAGEN) return error("La imagen tiene que ser PNG, JPG o WebP y más liviana.");
  const titulo = texto(nombre, 60) || "Imagen";
  return ejecutar("usuarios", async () => {
    const actual = await repo().obtenerConfiguracion();
    if (actual.imagenesLogin.length >= MAX_IMAGENES_LOGIN) throw new Aviso(`Podés tener hasta ${MAX_IMAGENES_LOGIN} imágenes propias. Eliminá alguna para subir otra.`);
    const id = `img-${Date.now()}-${Math.round(Math.random() * 1e6)}`;
    await repo().guardarConfiguracion({ ...actual, imagenesLogin: [...actual.imagenesLogin, { id, nombre: titulo, datos }], loginSeleccion: id, version: actual.version + 1 });
    return { id };
  });
}

export async function eliminarImagenLogin(id: string): Promise<Resultado> {
  if (!texto(id)) return error("Falta la imagen.");
  return ejecutar("usuarios", async () => {
    const actual = await repo().obtenerConfiguracion();
    if (!actual.imagenesLogin.some((i) => i.id === id)) throw new Aviso("Esa imagen ya no existe.");
    await repo().guardarConfiguracion({
      ...actual,
      imagenesLogin: actual.imagenesLogin.filter((i) => i.id !== id),
      // Si era la elegida, vuelve a la primera que trae la plataforma.
      loginSeleccion: actual.loginSeleccion === id ? LOGIN_PREDEFINIDAS[0].id : actual.loginSeleccion,
      version: actual.version + 1,
    });
    return null;
  });
}

// --- Usuarios ---------------------------------------------------------------

export async function invitarUsuario(email: string, rol: string): Promise<Resultado> {
  const correo = texto(email, 254).toLowerCase();
  if (!EMAIL.test(correo)) return error("Revisá el email.");
  if (!esRol(rol)) return error("Elegí un rol.");
  return ejecutar("usuarios", async () => {
    await repo().invitar(correo, rol);
    return null;
  });
}

export async function cancelarInvitacion(id: string): Promise<Resultado> {
  if (!texto(id)) return error("Falta la invitación.");
  return ejecutar("usuarios", async () => {
    await repo().cancelarInvitacion(id);
    return null;
  });
}

export async function cambiarRolUsuario(id: string, rol: string): Promise<Resultado> {
  if (!texto(id) || !esRol(rol)) return error("Pedido no válido.");
  const session = await getServerSession();
  if (session?.userId === id) return error("No podés cambiar tu propio rol.");
  return ejecutar("usuarios", async () => {
    await repo().cambiarRol(id, rol);
    return null;
  });
}

export async function cambiarActivoUsuario(id: string, activo: boolean): Promise<Resultado> {
  if (!texto(id) || typeof activo !== "boolean") return error("Pedido no válido.");
  const session = await getServerSession();
  if (session?.userId === id) return error("No podés desactivar tu propia cuenta.");
  return ejecutar("usuarios", async () => {
    await repo().cambiarActivo(id, activo);
    return null;
  });
}

// --- Caja por turnos -----------------------------------------------------------

const importeValido = (valor: unknown): valor is number => typeof valor === "number" && Number.isFinite(valor) && valor >= 0;

export async function abrirCaja(fondo: number): Promise<Resultado> {
  if (!importeValido(fondo)) return error("Ingresá con cuánta plata abrís (puede ser 0).");
  return ejecutar("cargar", async () => {
    if (!(await repo().abrirCaja(redondear(fondo)))) throw new Aviso("Ya hay una caja abierta.");
    return null;
  });
}

export async function registrarMovimientoCaja(datos: { tipo: "ingreso" | "retiro"; importe: number; motivo: string }): Promise<Resultado> {
  if (datos?.tipo !== "ingreso" && datos?.tipo !== "retiro") return error("Elegí si es un ingreso o un retiro.");
  if (!positivo(datos.importe)) return error("Ingresá el importe.");
  const motivo = texto(datos.motivo, 120);
  if (!motivo) return error("Escribí el motivo.");
  return ejecutar("cargar", async () => {
    const base = await repo().obtenerDatos();
    const caja = cajaAbierta(base);
    if (!caja) throw new Aviso("La caja está cerrada.");
    const importe = redondear(datos.importe);
    if (datos.tipo === "retiro" && importe > calcularCaja(caja, base).esperado) throw new Aviso("No hay tanta plata en la caja.");
    await repo().registrarMovimientoCaja({ cajaId: caja.id, tipo: datos.tipo, importe, motivo });
    return null;
  });
}

export async function eliminarMovimientoCaja(id: string): Promise<Resultado> {
  if (!texto(id)) return error("Falta el movimiento.");
  return ejecutar("borrar", async () => {
    const base = await repo().obtenerDatos();
    const caja = cajaAbierta(base);
    if (!base.cajaMovimientos.some((m) => m.id === id && m.cajaId === caja?.id)) throw new Aviso("Sólo se puede quitar un movimiento de la caja abierta.");
    await repo().eliminarMovimientoCaja(id);
    return null;
  });
}

/** Las cuentas las hace el servidor. `esperadoVisto` es lo que mostraba la pantalla: si entró otro cobro mientras se contaba, se avisa. */
export async function cerrarCaja(datos: { id: string; contado: number; esperadoVisto: number; nota: string }): Promise<Resultado> {
  if (!importeValido(datos?.contado)) return error("Ingresá cuánta plata contaste.");
  return ejecutar("cargar", async () => {
    const base = await repo().obtenerDatos();
    const caja = cajaAbierta(base);
    if (!caja || caja.id !== datos.id) throw new Aviso("Esa caja ya está cerrada.");
    const { resumen, esperado } = calcularCaja(caja, base);
    if (esperado !== datos.esperadoVisto) throw new Aviso("La caja cambió mientras contabas. Actualizá la página y revisá antes de cerrar.");
    if (!(await repo().cerrarCaja(caja.id, { resumen, esperado, contado: redondear(datos.contado), nota: texto(datos.nota, 300) }))) throw new Aviso("Esa caja ya está cerrada.");
    return null;
  });
}
