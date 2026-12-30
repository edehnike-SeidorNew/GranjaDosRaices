import { cookies } from "next/headers";
import { CONFIGURACION_INICIAL, normalizarConfiguracion, type Configuracion } from "@/lib/configuracion";
import { CATALOGO, CLIENTES, MOVIMIENTOS } from "@/lib/datos";
import { decodeMockSession, MOCK_COOKIE_NAME } from "@/lib/mock/auth";
import { diaDe, type Caja, type CajaMovimiento } from "@/lib/caja";
import { CLIENTE_MOSTRADOR, redondear, stockPorProducto, subtotalItem, type Cliente, type Datos, type Despiece, type ItemVenta, type Empleado, Gasto, Invitacion, Miembro, Movimiento, PagoEmpleado, PagoProveedor, Producto, Proveedor, StockMovimiento } from "@/lib/tipos";
import { unidadSugerida, type Unidad } from "@/lib/unidades";
import type { Repo } from "./index";

// Modo demo: datos de ejemplo en la memoria del servidor. Se pierden al reiniciarlo.

type Estado = {
  clientes: Cliente[];
  movimientos: Movimiento[];
  precios: Map<string, number>;
  /** Rubro de cada producto (por nombre en minúsculas). */
  categorias: Map<string, string>;
  /** Unidad de venta elegida para cada producto; sin elegir, sale del nombre. */
  unidades: Map<string, Unidad>;
  /** Cortes agregados a mano al catálogo. */
  cortes: string[];
  stock: StockMovimiento[];
  proveedores: Proveedor[];
  pagosProveedores: PagoProveedor[];
  empleados: Empleado[];
  pagosEmpleados: PagoEmpleado[];
  gastos: Gasto[];
  despieces: Despiece[];
  configuracion: Configuracion;
  miembros: Miembro[];
  invitaciones: Invitacion[];
  cajas: Caja[];
  cajaMovimientos: CajaMovimiento[];
};

const global = globalThis as { __dosRaicesDemo1?: Estado };
// En globalThis para que sobreviva a las recargas de código en desarrollo.
const estado: Estado = (global.__dosRaicesDemo1 ??= {
  clientes: [...CLIENTES],
  movimientos: [...MOVIMIENTOS],
  precios: new Map(CATALOGO.flatMap((p) => (p.precio === null ? [] : [[p.nombre.toLowerCase(), p.precio] as [string, number]]))),
  categorias: new Map(CATALOGO.map((p) => [p.nombre.toLowerCase(), p.categoria] as [string, string])),
  unidades: new Map<string, Unidad>(),
  // Los artículos de la hoja LISTA DE PRECIOS de la planilla.
  cortes: CATALOGO.map((p) => p.nombre),
  stock: [],
  proveedores: [],
  pagosProveedores: [],
  empleados: [],
  pagosEmpleados: [],
  gastos: [],
  despieces: [],
  configuracion: CONFIGURACION_INICIAL,
  miembros: [{ id: "demo-2", email: "vendedor@demo.test", nombre: "Vendedor de ejemplo", rol: "vendedor", activo: true }],
  invitaciones: [],
  cajas: [],
  cajaMovimientos: [],
});

// Por si el estado viene de una versión anterior del código (recarga en caliente).
estado.empleados ??= [];
estado.pagosEmpleados ??= [];
estado.gastos ??= [];
estado.despieces ??= [];
estado.unidades ??= new Map();
estado.cajas ??= [];
estado.cajaMovimientos ??= [];
estado.configuracion ??= CONFIGURACION_INICIAL;

const nuevoId = (prefijo: string) => `${prefijo}-${Date.now()}-${Math.round(Math.random() * 1e6)}`;
const limpio = (texto: string) => texto.trim().replace(/\s+/g, " ");

async function quien(): Promise<string> {
  const store = await cookies();
  return decodeMockSession(store.get(MOCK_COOKIE_NAME)?.value)?.email ?? "";
}

function productos(): Producto[] {
  const vistos = new Map<string, string>();
  for (const m of estado.movimientos) {
    if (m.tipo === "venta") for (const item of m.items) if (!vistos.has(item.detalle.toLowerCase())) vistos.set(item.detalle.toLowerCase(), item.detalle);
  }
  for (const s of estado.stock) if (!vistos.has(s.producto.toLowerCase())) vistos.set(s.producto.toLowerCase(), s.producto);
  for (const d of estado.despieces) for (const n of [d.producto, ...d.cortes.map((c) => c.producto)]) if (!vistos.has(n.toLowerCase())) vistos.set(n.toLowerCase(), n);
  for (const c of estado.cortes) if (!vistos.has(c.toLowerCase())) vistos.set(c.toLowerCase(), c);
  return [...vistos.entries()]
    .map(([clave, nombre]) => ({ nombre, precio: estado.precios.get(clave) ?? null, categoria: estado.categorias.get(clave) ?? "", unidad: estado.unidades.get(clave) ?? unidadSugerida(nombre) }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}

/** Usa el nombre ya existente si sólo cambian mayúsculas (igual que la base). */
function nombreDeProducto(nombre: string): string {
  const pedido = limpio(nombre);
  return productos().find((p) => p.nombre.toLowerCase() === pedido.toLowerCase())?.nombre ?? pedido;
}

function proveedorPorNombre(nombre: string): string | null {
  const pedido = limpio(nombre);
  if (!pedido) return null;
  let proveedor = estado.proveedores.find((p) => p.nombre.toLowerCase() === pedido.toLowerCase());
  if (!proveedor) {
    proveedor = { id: nuevoId("prov"), nombre: pedido, contacto: "", local: "", cuit: "", direccion: "" };
    estado.proveedores.push(proveedor);
  }
  return proveedor.id;
}

/** Igual que la base: el turno abierto, salvo que la fecha de lo cargado sea anterior a la apertura. */
function turnoPara(fecha: string): string | null {
  const abierta = estado.cajas.find((c) => !c.cerradaEn);
  return abierta && fecha >= diaDe(abierta.abiertaEn) ? abierta.id : null;
}
const conCaja = (m: Movimiento): Movimiento => (m.tipo === "pago" ? { ...m, cajaId: turnoPara(m.fecha) } : m);

/** Igual que la base: cada renglón guarda la unidad y el costo del momento (al corregir, conserva los que ya tenía). */
function renglones(items: ItemVenta[], anteriores: ItemVenta[] = []): ItemVenta[] {
  const catalogo = productos();
  const actual = stockPorProducto({ productos: catalogo, movimientos: [], stock: estado.stock, despieces: estado.despieces });
  return items.map((i) => {
    const detalle = nombreDeProducto(i.detalle);
    const clave = detalle.toLowerCase();
    const antes = anteriores.find((a) => a.detalle.toLowerCase() === clave);
    return {
      detalle,
      kilos: i.kilos,
      precio: i.precio,
      unidad: antes?.unidad ?? catalogo.find((p) => p.nombre.toLowerCase() === clave)?.unidad ?? unidadSugerida(detalle),
      costo: antes ? antes.costo : (actual.find((p) => p.nombre.toLowerCase() === clave)?.ultimoCosto ?? null),
    };
  });
}

export const repoMemoria: Repo = {
  async obtenerConfiguracion() {
    return normalizarConfiguracion(estado.configuracion);
  },

  async guardarConfiguracion(configuracion) {
    estado.configuracion = configuracion;
  },

  async obtenerDatos(): Promise<Datos> {
    const catalogo = productos();
    const unidades = new Map(catalogo.map((p) => [p.nombre.toLowerCase(), p.unidad]));
    const unidad = (nombre: string) => unidades.get(nombre.toLowerCase());
    return {
      clientes: [...estado.clientes].sort((a, b) => a.numero - b.numero),
      anuladas: estado.movimientos.filter((m) => m.anulada),
      cajas: [...estado.cajas],
      cajaMovimientos: [...estado.cajaMovimientos],
      movimientos: estado.movimientos.filter((m) => !m.anulada).map((m) => (m.tipo === "venta" ? { ...m, items: m.items.map((i) => ({ ...i, unidad: i.unidad ?? unidad(i.detalle) })) } : m)),
      productos: catalogo,
      stock: estado.stock.map((s) => ({ ...s, unidad: unidad(s.producto) })),
      proveedores: [...estado.proveedores].sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
      pagosProveedores: [...estado.pagosProveedores],
      empleados: [...estado.empleados].sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
      pagosEmpleados: [...estado.pagosEmpleados],
      gastos: [...estado.gastos],
      despieces: [...estado.despieces],
    };
  },

  async crearCliente(datos) {
    const numero = estado.clientes.reduce((max, c) => Math.max(max, c.numero), 0) + 1;
    const cliente: Cliente = { ...datos, id: nuevoId("c"), numero };
    estado.clientes.push(cliente);
    return cliente;
  },

  async actualizarCliente(id, datos) {
    estado.clientes = estado.clientes.map((c) => (c.id === id ? { ...c, ...datos } : c));
  },

  async eliminarCliente(id) {
    estado.movimientos = estado.movimientos.filter((m) => m.clienteId !== id);
    estado.clientes = estado.clientes.filter((c) => c.id !== id);
  },

  async crearMovimiento(datos) {
    const movimiento = { ...datos, id: nuevoId("m"), creadoPor: await quien() } as Movimiento;
    if (movimiento.tipo === "venta") movimiento.items = renglones(movimiento.items);
    estado.movimientos.push(conCaja(movimiento));
  },

  async registrarVentaMostrador({ fecha, comprobante, items, total, medioPago }) {
    const creadoPor = await quien();
    let cliente = estado.clientes.find((c) => c.mostrador);
    if (!cliente) {
      const numero = estado.clientes.reduce((max, c) => Math.max(max, c.numero), 0) + 1;
      cliente = { id: nuevoId("c"), numero, nombreFantasia: CLIENTE_MOSTRADOR, titular: "", direccion: "", localidad: "", cuit: "", contacto: "", observaciones: "Ventas de mostrador, cobradas en el momento", mostrador: true };
      estado.clientes.push(cliente);
    }
    const base = { clienteId: cliente.id, fecha, comprobante, creadoPor };
    const ventaId = nuevoId("m");
    const redondeo = redondear(total - items.reduce((t, i) => t + subtotalItem(i), 0));
    estado.movimientos.push({ ...base, id: ventaId, tipo: "venta", items: renglones(items), redondeo });
    estado.movimientos.push(conCaja({ ...base, id: nuevoId("m"), tipo: "pago", importe: total, medioPago, ventaId }));
  },

  async anularVenta({ ventaId, motivo, pagoId, devolucion }) {
    const anulada = { en: new Date().toISOString(), por: await quien(), motivo };
    const venta = estado.movimientos.find((m) => m.id === ventaId && m.tipo === "venta" && !m.anulada);
    if (!venta) throw new Error("La venta no existe o ya está anulada");
    const caja = estado.cajas.find((c) => !c.cerradaEn);
    if (devolucion > 0 && !caja) throw new Error("No hay una caja abierta para devolver el efectivo");
    estado.movimientos = estado.movimientos.map((m) => (m.id === ventaId ? { ...m, anulada } : m.id === pagoId ? ({ ...m, anulada, ventaId } as Movimiento) : m));
    if (devolucion > 0 && caja)
      estado.cajaMovimientos.push({ id: nuevoId("cm"), cajaId: caja.id, tipo: "retiro", importe: devolucion, motivo: `Devolución por venta anulada${venta.comprobante ? ` N° ${venta.comprobante}` : ""}`, creadoEn: anulada.en, creadoPor: anulada.por });
  },

  async abrirCaja(fondo) {
    const abiertaPor = await quien();
    if (estado.cajas.some((c) => !c.cerradaEn)) return false;
    estado.cajas.push({ id: nuevoId("caja"), abiertaEn: new Date().toISOString(), abiertaPor, fondo, cerradaEn: null, cerradaPor: "", esperado: null, contado: null, resumen: null, nota: "" });
    return true;
  },

  async registrarMovimientoCaja(movimiento) {
    estado.cajaMovimientos.push({ ...movimiento, id: nuevoId("cm"), creadoEn: new Date().toISOString(), creadoPor: await quien() });
  },

  async eliminarMovimientoCaja(id) {
    estado.cajaMovimientos = estado.cajaMovimientos.filter((m) => m.id !== id);
  },

  async cerrarCaja(id, cierre) {
    const cerradaPor = await quien();
    const caja = estado.cajas.find((c) => c.id === id && !c.cerradaEn);
    if (!caja) return false;
    estado.cajas = estado.cajas.map((c) => (c.id === id ? { ...c, ...cierre, cerradaEn: new Date().toISOString(), cerradaPor } : c));
    return true;
  },

  async crearPagos(pagos) {
    const creadoPor = await quien();
    for (const datos of pagos) estado.movimientos.push(conCaja({ ...datos, id: nuevoId("m"), creadoPor } as Movimiento));
  },

  async actualizarMovimiento(id, cambios) {
    const creadoPor = await quien();
    const actual = estado.movimientos.find((m) => m.id === id && m.tipo === cambios.tipo && !m.anulada);
    if (!actual) throw new Error("No existe o está anulado");
    if (cambios.tipo !== "venta" || actual.tipo !== "venta") {
      estado.movimientos = estado.movimientos.map((m) => (m.id === id ? ({ ...m, ...cambios } as Movimiento) : m));
      return;
    }
    const { ajusteCaja = 0, ...datos } = cambios;
    const nueva = { ...actual, ...datos, redondeo: datos.redondeo ?? 0, items: renglones(datos.items, actual.items) };
    const total = redondear(nueva.items.reduce((t, i) => t + subtotalItem(i), 0) + nueva.redondeo);
    // El cobro de una venta de mostrador acompaña a la venta.
    estado.movimientos = estado.movimientos.map((m) =>
      m.id === id ? nueva : m.tipo === "pago" && m.ventaId === id && !m.anulada ? { ...m, fecha: datos.fecha, comprobante: datos.comprobante, importe: total } : m,
    );
    const caja = estado.cajas.find((c) => !c.cerradaEn);
    if (ajusteCaja !== 0 && caja)
      estado.cajaMovimientos.push({ id: nuevoId("cm"), cajaId: caja.id, tipo: ajusteCaja > 0 ? "ingreso" : "retiro", importe: Math.abs(ajusteCaja), motivo: `Corrección de venta${datos.comprobante ? ` N° ${datos.comprobante}` : ""}`, creadoEn: new Date().toISOString(), creadoPor });
  },

  async eliminarMovimiento(id) {
    estado.movimientos = estado.movimientos.filter((m) => m.id !== id);
  },

  async registrarCompra(compra) {
    const proveedorId = proveedorPorNombre(compra.proveedor);
    const creadoPor = await quien();
    for (const item of compra.items) {
      estado.stock.push({
        id: nuevoId("s"),
        fecha: compra.fecha,
        tipo: "compra",
        producto: nombreDeProducto(item.producto),
        kilos: item.kilos,
        costo: item.costo,
        proveedorId,
        comprobante: compra.comprobante,
        nota: "",
        creadoPor,
      });
    }
  },

  async registrarAjuste(ajuste) {
    estado.stock.push({
      id: nuevoId("s"),
      fecha: ajuste.fecha,
      tipo: "ajuste",
      producto: nombreDeProducto(ajuste.producto),
      kilos: ajuste.kilos,
      costo: null,
      proveedorId: null,
      comprobante: "",
      nota: ajuste.nota,
      creadoPor: await quien(),
    });
  },

  async registrarDespiece(despiece) {
    const creadoPor = await quien();
    estado.despieces.push({
      ...despiece,
      id: nuevoId("d"),
      producto: nombreDeProducto(despiece.producto),
      cortes: despiece.cortes.map((c) => ({ ...c, producto: nombreDeProducto(c.producto) })),
      creadoPor,
    });
  },

  async eliminarDespiece(id) {
    estado.despieces = estado.despieces.filter((d) => d.id !== id);
  },

  async eliminarStockMovimiento(id) {
    estado.stock = estado.stock.filter((s) => s.id !== id);
  },

  async fijarPrecio(producto, precio) {
    const clave = limpio(producto).toLowerCase();
    if (precio === null) estado.precios.delete(clave);
    else estado.precios.set(clave, precio);
  },

  async fijarCategoria(producto, categoria) {
    const clave = limpio(producto).toLowerCase();
    if (!categoria) estado.categorias.delete(clave);
    else estado.categorias.set(clave, categoria);
  },

  async fijarUnidad(producto, unidad) {
    estado.unidades.set(limpio(producto).toLowerCase(), unidad);
  },

  async crearCorte(nombre) {
    const corte = nombreDeProducto(nombre);
    if (!estado.cortes.some((c) => c.toLowerCase() === corte.toLowerCase())) estado.cortes.push(corte);
  },

  async eliminarProducto(nombre) {
    const clave = limpio(nombre).toLowerCase();
    const enVentas = estado.movimientos.some((m) => m.tipo === "venta" && m.items.some((i) => i.detalle.toLowerCase() === clave));
    const enStock =
      estado.stock.some((s) => s.producto.toLowerCase() === clave) ||
      estado.despieces.some((d) => d.producto.toLowerCase() === clave || d.cortes.some((c) => c.producto.toLowerCase() === clave));
    if (enVentas || enStock)
      throw new Error("No se puede eliminar: el producto ya tiene ventas o movimientos de stock. Si no lo querés usar más, dejalo sin precio.");
    estado.cortes = estado.cortes.filter((c) => c.toLowerCase() !== clave);
    estado.precios.delete(clave);
    estado.categorias.delete(clave);
    estado.unidades.delete(clave);
  },

  async crearProveedor(proveedor) {
    const pedido = limpio(proveedor.nombre);
    if (estado.proveedores.some((p) => p.nombre.toLowerCase() === pedido.toLowerCase())) throw new Error("Ya existe un proveedor con ese nombre.");
    estado.proveedores.push({
      id: nuevoId("prov"),
      nombre: pedido,
      contacto: limpio(proveedor.contacto),
      local: limpio(proveedor.local),
      cuit: limpio(proveedor.cuit),
      direccion: limpio(proveedor.direccion),
    });
  },

  async registrarPagoProveedor(pago) {
    estado.pagosProveedores.push({ ...pago, id: nuevoId("pp"), cajaId: pago.medioPago === "efectivo" ? turnoPara(pago.fecha) : null, creadoPor: await quien() });
  },

  async eliminarPagoProveedor(id) {
    estado.pagosProveedores = estado.pagosProveedores.filter((p) => p.id !== id);
  },

  async crearEmpleado(empleado) {
    const nombre = limpio(empleado.nombre);
    if (estado.empleados.some((e) => e.nombre.toLowerCase() === nombre.toLowerCase())) throw new Error("Ya existe un empleado con ese nombre.");
    estado.empleados.push({
      id: nuevoId("emp"),
      nombre,
      puesto: limpio(empleado.puesto),
      cuil: limpio(empleado.cuil),
      telefono: limpio(empleado.telefono),
    });
  },

  async registrarPagoEmpleado(pago) {
    const nombre = limpio(pago.empleado);
    let empleado = estado.empleados.find((e) => e.nombre.toLowerCase() === nombre.toLowerCase());
    if (!empleado) {
      empleado = { id: nuevoId("emp"), nombre, puesto: "", cuil: "", telefono: "" };
      estado.empleados.push(empleado);
    }
    estado.pagosEmpleados.push({ id: nuevoId("pe"), empleadoId: empleado.id, fecha: pago.fecha, importe: pago.importe, medioPago: pago.medioPago, cajaId: pago.medioPago === "efectivo" ? turnoPara(pago.fecha) : null, nota: pago.nota, creadoPor: await quien() });
  },

  async eliminarPagoEmpleado(id) {
    estado.pagosEmpleados = estado.pagosEmpleados.filter((p) => p.id !== id);
  },

  async registrarGasto(gasto) {
    estado.gastos.push({ id: nuevoId("g"), fecha: gasto.fecha, rubro: limpio(gasto.rubro), importe: gasto.importe, medioPago: gasto.medioPago, cajaId: gasto.medioPago === "efectivo" ? turnoPara(gasto.fecha) : null, nota: gasto.nota, creadoPor: await quien() });
  },

  async eliminarGasto(id) {
    estado.gastos = estado.gastos.filter((g) => g.id !== id);
  },

  async obtenerUsuarios() {
    const yo: Miembro = { id: "demo", email: await quien(), nombre: "Vos (demo)", rol: "admin", activo: true };
    return { miembros: [yo, ...estado.miembros], invitaciones: [...estado.invitaciones] };
  },

  async invitar(email, rol) {
    estado.invitaciones = [...estado.invitaciones.filter((i) => i.email.toLowerCase() !== email.toLowerCase()), { id: nuevoId("inv"), email, rol }];
  },

  async cancelarInvitacion(id) {
    estado.invitaciones = estado.invitaciones.filter((i) => i.id !== id);
  },

  async cambiarRol(id, rol) {
    estado.miembros = estado.miembros.map((m) => (m.id === id ? { ...m, rol } : m));
  },

  async cambiarActivo(id, activo) {
    estado.miembros = estado.miembros.map((m) => (m.id === id ? { ...m, activo } : m));
  },
};
