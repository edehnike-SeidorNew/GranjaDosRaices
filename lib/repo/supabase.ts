import { esRol } from "@/lib/auth/roles";
import { CONFIGURACION_INICIAL, normalizarConfiguracion } from "@/lib/configuracion";
import type { Caja, CajaMovimiento } from "@/lib/caja";
import { createClient } from "@/lib/supabase/server";
import { type Unidad } from "@/lib/unidades";
import type {
  Cliente,
  Datos,
  Despiece,
  Empleado,
  Gasto,
  ItemVenta,
  MedioPago,
  Movimiento,
  NuevoCliente,
  PagoEmpleado,
  PagoProveedor,
  Producto,
  Proveedor,
  StockMovimiento,
  Usuarios,
} from "@/lib/tipos";
import { redondear, subtotalItem } from "@/lib/tipos";
import type { Repo } from "./index";

// Acceso a la base con la sesión del usuario: lo que puede leer y escribir lo decide RLS.

type Num = number | string;
type Anidado<T> = T | T[] | null;
const uno = <T>(valor: Anidado<T>): T | null => (Array.isArray(valor) ? (valor[0] ?? null) : valor);

type FilaCliente = {
  id: string;
  numero: number;
  nombre_fantasia: string;
  titular: string;
  direccion: string;
  localidad: string;
  cuit: string;
  contacto: string;
  observaciones: string;
  mostrador: boolean;
};

type FilaMovimiento = {
  id: string;
  cliente_id: string;
  fecha: string;
  tipo: Movimiento["tipo"];
  comprobante: string;
  importe: Num | null;
  medio_pago: MedioPago | null;
  nota: string | null;
  caja_id: string | null;
  venta_id: string | null;
  anulada_en: string | null;
  anulada_por: string;
  anulada_motivo: string;
  redondeo: Num;
  creado_por: string;
  movimiento_items: { orden: number; kilos: Num; precio: Num; unidad: Unidad; costo: Num | null; productos: Anidado<{ nombre: string; unidad: Unidad }> }[] | null;
};

type FilaStock = {
  id: string;
  fecha: string;
  tipo: StockMovimiento["tipo"];
  kilos: Num;
  costo: Num | null;
  proveedor_id: string | null;
  comprobante: string;
  nota: string;
  creado_por: string;
  productos: Anidado<{ nombre: string; unidad: Unidad }>;
};

type FilaPagoProveedor = {
  id: string;
  proveedor_id: string;
  fecha: string;
  importe: Num;
  medio_pago: MedioPago | null;
  comprobante: string;
  caja_id: string | null;
  creado_por: string;
};

type FilaCaja = {
  id: string;
  abierta_en: string;
  abierta_por: string;
  fondo: Num;
  cerrada_en: string | null;
  cerrada_por: string;
  esperado: Num | null;
  contado: Num | null;
  resumen: Caja["resumen"];
  nota: string;
};
type FilaCajaMovimiento = { id: string; caja_id: string; tipo: CajaMovimiento["tipo"]; importe: Num; motivo: string; creado_por: string; created_at: string };
type FilaPagoEmpleado = { id: string; empleado_id: string; fecha: string; importe: Num; medio_pago: MedioPago | null; caja_id: string | null; nota: string; creado_por: string };
type FilaGasto = { id: string; fecha: string; rubro: string; importe: Num; medio_pago: MedioPago | null; caja_id: string | null; nota: string; creado_por: string };
type FilaDespiece = {
  id: string;
  fecha: string;
  cantidad: Num;
  nota: string;
  creado_por: string;
  productos: Anidado<{ nombre: string }>;
  despiece_cortes: { cantidad: Num; costo: Num | null; productos: Anidado<{ nombre: string }> }[] | null;
};

const COLUMNAS_CLIENTE = "id, numero, nombre_fantasia, titular, direccion, localidad, cuit, contacto, observaciones, mostrador";
const PAGINA = 1000; // tope de filas por consulta de Supabase

type Respuesta<T> = { data: T[] | null; error: { message: string } | null };

/** Trae todas las filas de a páginas: sin esto, Supabase corta en 1000 sin avisar. */
async function todas<T>(consulta: (desde: number, hasta: number) => PromiseLike<Respuesta<unknown>>): Promise<T[]> {
  const filas: T[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await consulta(desde, desde + PAGINA - 1);
    if (error) throw new Error(error.message);
    filas.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGINA) return filas;
  }
}

function comprobar(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}

function aCliente(f: FilaCliente): Cliente {
  return {
    id: f.id,
    numero: f.numero,
    nombreFantasia: f.nombre_fantasia,
    titular: f.titular,
    direccion: f.direccion,
    localidad: f.localidad,
    cuit: f.cuit,
    contacto: f.contacto,
    observaciones: f.observaciones,
    mostrador: f.mostrador,
  };
}

function columnasDeCliente(datos: NuevoCliente) {
  return {
    nombre_fantasia: datos.nombreFantasia,
    titular: datos.titular,
    direccion: datos.direccion,
    localidad: datos.localidad,
    cuit: datos.cuit,
    contacto: datos.contacto,
    observaciones: datos.observaciones,
  };
}

function aMovimiento(f: FilaMovimiento): Movimiento {
  const base = { id: f.id, clienteId: f.cliente_id, fecha: f.fecha, comprobante: f.comprobante, creadoPor: f.creado_por ?? "", ...(f.anulada_en ? { anulada: { en: f.anulada_en, por: f.anulada_por, motivo: f.anulada_motivo } } : {}) };
  if (f.tipo === "venta") {
    const items: ItemVenta[] = [...(f.movimiento_items ?? [])]
      .sort((a, b) => a.orden - b.orden)
      .map((i) => ({ detalle: uno(i.productos)?.nombre ?? "(sin producto)", kilos: Number(i.kilos), precio: Number(i.precio), unidad: i.unidad, costo: i.costo === null ? null : Number(i.costo) }));
    return { ...base, tipo: "venta", items, redondeo: Number(f.redondeo ?? 0) };
  }
  if (f.tipo === "pago") return { ...base, tipo: "pago", importe: Number(f.importe), medioPago: f.medio_pago, cajaId: f.caja_id, ventaId: f.venta_id };
  if (f.tipo === "descuento") return { ...base, tipo: "descuento", importe: Number(f.importe), nota: f.nota ?? "" };
  if (f.tipo === "cargo") return { ...base, tipo: "cargo", importe: Number(f.importe), nota: f.nota ?? "" };
  return { ...base, tipo: "saldo_inicial", importe: Number(f.importe) };
}

export const repoSupabase: Repo = {
  async obtenerDatos(): Promise<Datos> {
    const db = await createClient();
    const [cajas, cajaMovimientos, clientes, movimientos, productos, stock, proveedores, pagosProveedores, empleados, pagosEmpleados, gastos, despieces] = await Promise.all([
      todas<FilaCaja>((d, h) =>
        db.from("cajas").select("id, abierta_en, abierta_por, fondo, cerrada_en, cerrada_por, esperado, contado, resumen, nota").order("abierta_en").range(d, h),
      ).then((filas) => filas.map((c): Caja => ({ id: c.id, abiertaEn: c.abierta_en, abiertaPor: c.abierta_por, fondo: Number(c.fondo), cerradaEn: c.cerrada_en, cerradaPor: c.cerrada_por, esperado: c.esperado === null ? null : Number(c.esperado), contado: c.contado === null ? null : Number(c.contado), resumen: c.resumen, nota: c.nota }))),
      todas<FilaCajaMovimiento>((d, h) =>
        db.from("caja_movimientos").select("id, caja_id, tipo, importe, motivo, creado_por, created_at").order("created_at").order("id").range(d, h),
      ),
      todas<FilaCliente>((d, h) => db.from("clientes").select(COLUMNAS_CLIENTE).order("numero").range(d, h)),
      todas<FilaMovimiento>((d, h) =>
        db
          .from("movimientos")
          .select(
            "*, movimiento_items(orden, kilos, precio, unidad, costo, productos(nombre))",
          )
          .order("fecha")
          .order("orden")
          .range(d, h),
      ),
      todas<{ nombre: string; precio: Num | null; categoria: string; unidad: Unidad }>((d, h) =>
        db.from("productos").select("nombre, precio, categoria, unidad").order("nombre").range(d, h),
      ),
      todas<FilaStock>((d, h) =>
        db
          .from("stock_movimientos")
          .select("id, fecha, tipo, kilos, costo, proveedor_id, comprobante, nota, creado_por, productos(nombre, unidad)")
          .order("fecha")
          .order("orden")
          .range(d, h),
      ),
      todas<Proveedor>((d, h) => db.from("proveedores").select("id, nombre, contacto, local, cuit, direccion").order("nombre").range(d, h)),
      todas<FilaPagoProveedor>((d, h) =>
        db
          .from("pagos_proveedores")
          .select("id, proveedor_id, fecha, importe, medio_pago, comprobante, caja_id, creado_por")
          .order("fecha")
          .order("orden")
          .range(d, h),
      ),
      todas<Empleado>((d, h) => db.from("empleados").select("id, nombre, puesto, cuil, telefono").order("nombre").range(d, h)),
      todas<FilaPagoEmpleado>((d, h) =>
        db.from("pagos_empleados").select("id, empleado_id, fecha, importe, medio_pago, caja_id, nota, creado_por").order("fecha").order("orden").range(d, h),
      ),
      todas<FilaGasto>((d, h) => db.from("gastos").select("id, fecha, rubro, importe, medio_pago, caja_id, nota, creado_por").order("fecha").order("orden").range(d, h)),
      todas<FilaDespiece>((d, h) =>
        db
          .from("despieces")
          .select("id, fecha, cantidad, nota, creado_por, productos!producto_id(nombre), despiece_cortes(cantidad, costo, productos(nombre))")
          .order("fecha")
          .order("orden")
          .range(d, h),
      ),
    ]);
    return {
      clientes: clientes.map(aCliente),
      movimientos: movimientos.filter((m) => !m.anulada_en).map(aMovimiento),
      anuladas: movimientos.filter((m) => m.anulada_en).map(aMovimiento),
      cajas,
      cajaMovimientos: cajaMovimientos.map((m): CajaMovimiento => ({ id: m.id, cajaId: m.caja_id, tipo: m.tipo, importe: Number(m.importe), motivo: m.motivo, creadoEn: m.created_at, creadoPor: m.creado_por })),
      productos: productos.map((p): Producto => ({ nombre: p.nombre, precio: p.precio === null ? null : Number(p.precio), categoria: p.categoria ?? "", unidad: p.unidad })),
      stock: stock.map(
        (s): StockMovimiento => ({
          id: s.id,
          fecha: s.fecha,
          tipo: s.tipo,
          producto: uno(s.productos)?.nombre ?? "(sin producto)",
          kilos: Number(s.kilos),
          unidad: uno(s.productos)?.unidad,
          costo: s.costo === null ? null : Number(s.costo),
          proveedorId: s.proveedor_id,
          comprobante: s.comprobante,
          nota: s.nota,
          creadoPor: s.creado_por ?? "",
        }),
      ),
      proveedores,
      pagosProveedores: pagosProveedores.map(
        (p): PagoProveedor => ({
          id: p.id,
          proveedorId: p.proveedor_id,
          fecha: p.fecha,
          importe: Number(p.importe),
          medioPago: p.medio_pago,
          comprobante: p.comprobante,
          cajaId: p.caja_id,
          creadoPor: p.creado_por ?? "",
        }),
      ),
      empleados,
      pagosEmpleados: pagosEmpleados.map(
        (p): PagoEmpleado => ({ id: p.id, empleadoId: p.empleado_id, fecha: p.fecha, importe: Number(p.importe), medioPago: p.medio_pago, cajaId: p.caja_id, nota: p.nota, creadoPor: p.creado_por ?? "" }),
      ),
      gastos: gastos.map((g): Gasto => ({ id: g.id, fecha: g.fecha, rubro: g.rubro, importe: Number(g.importe), medioPago: g.medio_pago, cajaId: g.caja_id, nota: g.nota, creadoPor: g.creado_por ?? "" })),
      despieces: despieces.map(
        (x): Despiece => ({
          id: x.id,
          fecha: x.fecha,
          producto: uno(x.productos)?.nombre ?? "(sin producto)",
          cantidad: Number(x.cantidad),
          nota: x.nota,
          creadoPor: x.creado_por ?? "",
          cortes: (x.despiece_cortes ?? []).map((c) => ({ producto: uno(c.productos)?.nombre ?? "(sin producto)", cantidad: Number(c.cantidad), costo: c.costo === null ? null : Number(c.costo) })),
        }),
      ),
    };
  },

  async crearCliente(datos) {
    const db = await createClient();
    const { data, error } = await db.from("clientes").insert(columnasDeCliente(datos)).select(COLUMNAS_CLIENTE).single();
    comprobar(error);
    return aCliente(data as FilaCliente);
  },

  async actualizarCliente(id, datos) {
    const db = await createClient();
    const { data, error } = await db.from("clientes").update(columnasDeCliente(datos)).eq("id", id).select("id");
    comprobar(error);
    if (!data?.length) throw new Error("No se pudo modificar el cliente (sin permiso o no existe)");
  },

  async eliminarCliente(id) {
    const db = await createClient();
    // El saldo anterior se va con el cliente; si tiene ventas o pagos, la base no deja borrarlo.
    await db.from("movimientos").delete().eq("cliente_id", id).eq("tipo", "saldo_inicial");
    const { data, error } = await db.from("clientes").delete().eq("id", id).select("id");
    comprobar(error);
    if (!data?.length) throw new Error("No se pudo eliminar el cliente (sin permiso o no existe)");
  },

  async crearMovimiento(m) {
    const db = await createClient();
    if (m.tipo === "venta") {
      // Remito + ítems en una sola transacción (función de la base).
      const { error } = await db.rpc("registrar_venta", {
        p_cliente_id: m.clienteId,
        p_fecha: m.fecha,
        p_comprobante: m.comprobante,
        p_items: m.items,
      });
      return comprobar(error);
    }
    const { error } = await db.from("movimientos").insert({
      cliente_id: m.clienteId,
      fecha: m.fecha,
      tipo: m.tipo,
      comprobante: m.comprobante,
      importe: m.importe,
      medio_pago: m.tipo === "pago" ? m.medioPago : null,
      nota: m.tipo === "descuento" || m.tipo === "cargo" ? m.nota : "",
    });
    comprobar(error);
  },

  async registrarVentaMostrador(venta) {
    const db = await createClient();
    // El redondeo viaja sólo si existe: así las ventas sin redondear andan aunque falte actualizar_redondeo.sql.
    const calculado = redondear(venta.items.reduce((suma, i) => suma + subtotalItem(i), 0));
    // La base busca (o crea) el cliente de mostrador, calcula el total y guarda venta y cobro juntos.
    const { error } = await db.rpc("registrar_venta_mostrador", {
      p_fecha: venta.fecha,
      p_comprobante: venta.comprobante,
      p_items: venta.items,
      p_medio: venta.medioPago,
      ...(venta.total === calculado ? {} : { p_total: venta.total }),
    });
    comprobar(error);
  },

  async registrarDespiece(despiece) {
    const db = await createClient();
    const { error } = await db.rpc("registrar_despiece", {
      p_fecha: despiece.fecha,
      p_producto: despiece.producto,
      p_cantidad: despiece.cantidad,
      p_nota: despiece.nota,
      p_cortes: despiece.cortes,
    });
    comprobar(error);
  },

  async eliminarDespiece(id) {
    const db = await createClient();
    const { data, error } = await db.from("despieces").delete().eq("id", id).select("id");
    comprobar(error);
    if (!data?.length) throw new Error("No se pudo eliminar (sin permiso o no existe)");
  },

  async anularVenta({ ventaId, motivo, pagoId, devolucion }) {
    const db = await createClient();
    const { error } = await db.rpc("anular_venta", { p_venta: ventaId, p_motivo: motivo, p_pago: pagoId, p_devolucion: devolucion });
    comprobar(error);
  },

  async abrirCaja(fondo) {
    const db = await createClient();
    const { error } = await db.from("cajas").insert({ fondo });
    if (error?.code === "23505") return false; // ya hay una abierta (índice cajas_una_abierta)
    comprobar(error);
    return true;
  },

  async registrarMovimientoCaja(m) {
    const db = await createClient();
    const { error } = await db.from("caja_movimientos").insert({ caja_id: m.cajaId, tipo: m.tipo, importe: m.importe, motivo: m.motivo });
    comprobar(error);
  },

  async eliminarMovimientoCaja(id) {
    const db = await createClient();
    const { data, error } = await db.from("caja_movimientos").delete().eq("id", id).select("id");
    comprobar(error);
    if (!data?.length) throw new Error("No se pudo eliminar (sin permiso o no existe)");
  },

  async cerrarCaja(id, cierre) {
    const db = await createClient();
    const { data: sesion } = await db.auth.getUser();
    const { data, error } = await db
      .from("cajas")
      .update({ cerrada_en: new Date().toISOString(), cerrada_por: sesion.user?.email ?? "", esperado: cierre.esperado, contado: cierre.contado, resumen: cierre.resumen, nota: cierre.nota })
      .eq("id", id)
      .is("cerrada_en", null)
      .select("id");
    comprobar(error);
    return Boolean(data?.length);
  },

  async crearPagos(pagos) {
    const db = await createClient();
    // Un solo insert con todas las filas: la base los guarda juntos o no guarda ninguno.
    const { error } = await db.from("movimientos").insert(
      pagos.map((m) => ({
        cliente_id: m.clienteId,
        fecha: m.fecha,
        tipo: "pago" as const,
        comprobante: m.comprobante,
        importe: m.tipo === "pago" ? m.importe : 0,
        medio_pago: m.tipo === "pago" ? m.medioPago : null,
        nota: "",
      })),
    );
    comprobar(error);
  },

  async actualizarMovimiento(id, cambios) {
    const db = await createClient();
    if (cambios.tipo === "venta") {
      const { error } = await db.rpc("actualizar_venta", {
        p_movimiento_id: id,
        p_fecha: cambios.fecha,
        p_comprobante: cambios.comprobante,
        p_items: cambios.items,
        ...(cambios.redondeo ? { p_redondeo: cambios.redondeo } : {}),
      });
      return comprobar(error);
    }
    if (cambios.tipo === "saldo_inicial") {
      const { data, error } = await db.from("movimientos").update({ importe: cambios.importe }).eq("id", id).eq("tipo", "saldo_inicial").select("id");
      comprobar(error);
      if (!data?.length) throw new Error("No se pudo modificar el saldo anterior (sin permiso o no existe)");
      return;
    }
    if (cambios.tipo === "descuento" || cambios.tipo === "cargo") {
      const { data, error } = await db
        .from("movimientos")
        .update({ fecha: cambios.fecha, comprobante: cambios.comprobante, importe: cambios.importe, nota: cambios.nota })
        .eq("id", id)
        .eq("tipo", cambios.tipo)
        .select("id");
      comprobar(error);
      if (!data?.length) throw new Error(`No se pudo modificar el ${cambios.tipo} (sin permiso o no existe)`);
      return;
    }
    const { data, error } = await db
      .from("movimientos")
      .update({ fecha: cambios.fecha, comprobante: cambios.comprobante, importe: cambios.importe, medio_pago: cambios.medioPago })
      .eq("id", id)
      .eq("tipo", "pago")
      .select("id");
    comprobar(error);
    if (!data?.length) throw new Error("No se pudo modificar el pago (sin permiso o no existe)");
  },

  async eliminarMovimiento(id) {
    const db = await createClient();
    const { data, error } = await db.from("movimientos").delete().eq("id", id).select("id");
    comprobar(error);
    // RLS no da error cuando el rol no puede borrar: simplemente no borra nada.
    if (!data?.length) throw new Error("No se pudo eliminar el movimiento (sin permiso o no existe)");
  },

  async registrarCompra(compra) {
    const db = await createClient();
    const { error } = await db.rpc("registrar_compra", {
      p_fecha: compra.fecha,
      p_proveedor: compra.proveedor,
      p_comprobante: compra.comprobante,
      p_items: compra.items.map((i) => ({ producto: i.producto, kilos: i.kilos, costo: i.costo ?? "" })),
    });
    comprobar(error);
  },

  async registrarAjuste(ajuste) {
    const db = await createClient();
    const { data: productoId, error: errorProducto } = await db.rpc("producto_por_nombre", { p_nombre: ajuste.producto });
    comprobar(errorProducto);
    const { error } = await db
      .from("stock_movimientos")
      .insert({ fecha: ajuste.fecha, tipo: "ajuste", producto_id: productoId, kilos: ajuste.kilos, nota: ajuste.nota });
    comprobar(error);
  },

  async eliminarStockMovimiento(id) {
    const db = await createClient();
    const { data, error } = await db.from("stock_movimientos").delete().eq("id", id).select("id");
    comprobar(error);
    if (!data?.length) throw new Error("No se pudo eliminar (sin permiso o no existe)");
  },

  async fijarPrecio(producto, precio) {
    const db = await createClient();
    const { data: productoId, error: errorProducto } = await db.rpc("producto_por_nombre", { p_nombre: producto });
    comprobar(errorProducto);
    const { data, error } = await db.from("productos").update({ precio }).eq("id", productoId).select("id");
    comprobar(error);
    if (!data?.length) throw new Error("No se pudo guardar el precio (sin permiso)");
  },

  async fijarCategoria(producto, categoria) {
    const db = await createClient();
    const { data: productoId, error: errorProducto } = await db.rpc("producto_por_nombre", { p_nombre: producto });
    comprobar(errorProducto);
    const { data, error } = await db.from("productos").update({ categoria }).eq("id", productoId).select("id");
    comprobar(error);
    if (!data?.length) throw new Error("No se pudo guardar el rubro (sin permiso)");
  },

  async fijarUnidad(producto, unidad) {
    const db = await createClient();
    const { data: productoId, error: errorProducto } = await db.rpc("producto_por_nombre", { p_nombre: producto });
    comprobar(errorProducto);
    const { data, error } = await db.from("productos").update({ unidad }).eq("id", productoId).select("id");
    comprobar(error);
    if (!data?.length) throw new Error("No se pudo guardar la unidad (sin permiso)");
  },

  async crearCorte(nombre) {
    const db = await createClient();
    const { error } = await db.rpc("producto_por_nombre", { p_nombre: nombre });
    comprobar(error);
  },

  async eliminarProducto(nombre) {
    const db = await createClient();
    // Se busca por nombre sin crearlo (producto_por_nombre lo crearía si no existiera).
    const patron = nombre.replace(/[\\%_]/g, "\\$&");
    const { data: fila, error: errorBuscar } = await db.from("productos").select("id").ilike("nombre", patron).maybeSingle();
    comprobar(errorBuscar);
    if (!fila) return; // ya no existe
    const { data, error } = await db.from("productos").delete().eq("id", fila.id).select("id");
    if (error) {
      // 23503: tiene ventas o movimientos de stock asociados (clave foránea).
      if ((error as { code?: string }).code === "23503")
        throw new Error("No se puede eliminar: el producto ya tiene ventas o movimientos de stock. Si no lo querés usar más, dejalo sin precio.");
      throw new Error(error.message);
    }
    if (!data?.length) throw new Error("No se pudo eliminar el producto (sin permiso)");
  },

  async crearProveedor({ nombre, contacto, local, cuit, direccion }) {
    const db = await createClient();
    const { error } = await db.from("proveedores").insert({ nombre, contacto, local, cuit, direccion });
    // 23505: ya hay un proveedor con ese nombre (índice único sin distinguir mayúsculas).
    if (error && (error as { code?: string }).code === "23505") throw new Error("Ya existe un proveedor con ese nombre.");
    comprobar(error);
  },

  async registrarPagoProveedor(pago) {
    const db = await createClient();
    const { error } = await db.from("pagos_proveedores").insert({
      proveedor_id: pago.proveedorId,
      fecha: pago.fecha,
      importe: pago.importe,
      medio_pago: pago.medioPago,
      comprobante: pago.comprobante,
    });
    comprobar(error);
  },

  async eliminarPagoProveedor(id) {
    const db = await createClient();
    const { data, error } = await db.from("pagos_proveedores").delete().eq("id", id).select("id");
    comprobar(error);
    if (!data?.length) throw new Error("No se pudo eliminar (sin permiso o no existe)");
  },

  async crearEmpleado({ nombre, puesto, cuil, telefono }) {
    const db = await createClient();
    const { error } = await db.from("empleados").insert({ nombre, puesto, cuil, telefono });
    // 23505: ya hay un empleado con ese nombre (índice único sin distinguir mayúsculas).
    if (error && (error as { code?: string }).code === "23505") throw new Error("Ya existe un empleado con ese nombre.");
    comprobar(error);
  },

  async registrarPagoEmpleado(pago) {
    const db = await createClient();
    // Si el empleado no existe todavía, se crea con su primer pago.
    const { data: empleadoId, error: errorEmpleado } = await db.rpc("empleado_por_nombre", { p_nombre: pago.empleado });
    comprobar(errorEmpleado);
    const { error } = await db.from("pagos_empleados").insert({ empleado_id: empleadoId, fecha: pago.fecha, importe: pago.importe, medio_pago: pago.medioPago, nota: pago.nota });
    comprobar(error);
  },

  async eliminarPagoEmpleado(id) {
    const db = await createClient();
    const { data, error } = await db.from("pagos_empleados").delete().eq("id", id).select("id");
    comprobar(error);
    if (!data?.length) throw new Error("No se pudo eliminar (sin permiso o no existe)");
  },

  async obtenerConfiguracion() {
    // La pantalla de ingreso y el layout la leen en cada página: si falla (por ejemplo, todavía no se corrió 0009), se usa la inicial.
    try {
      const db = await createClient();
      const { data, error } = await db.from("configuracion").select("datos").eq("id", 1).maybeSingle();
      if (error || !data) return CONFIGURACION_INICIAL;
      return normalizarConfiguracion(data.datos);
    } catch {
      return CONFIGURACION_INICIAL;
    }
  },

  async guardarConfiguracion(configuracion) {
    const db = await createClient();
    const { data, error } = await db.from("configuracion").update({ datos: configuracion, actualizado: new Date().toISOString() }).eq("id", 1).select("id");
    comprobar(error);
    if (!data?.length) throw new Error("No se pudo guardar la configuración (sin permiso o falta correr 0009_configuracion.sql)");
  },

  async registrarGasto(gasto) {
    const db = await createClient();
    const { error } = await db.from("gastos").insert({ fecha: gasto.fecha, rubro: gasto.rubro, importe: gasto.importe, medio_pago: gasto.medioPago, nota: gasto.nota });
    comprobar(error);
  },

  async eliminarGasto(id) {
    const db = await createClient();
    const { data, error } = await db.from("gastos").delete().eq("id", id).select("id");
    comprobar(error);
    if (!data?.length) throw new Error("No se pudo eliminar (sin permiso o no existe)");
  },

  async obtenerUsuarios(): Promise<Usuarios> {
    const db = await createClient();
    const [perfiles, invitaciones] = await Promise.all([
      db.from("perfiles").select("id, email, nombre, rol, activo").order("created_at"),
      db.from("invitaciones").select("id, email, rol").order("created_at"),
    ]);
    comprobar(perfiles.error);
    comprobar(invitaciones.error);
    return {
      miembros: (perfiles.data ?? []).filter((p) => esRol(p.rol)).map((p) => ({ id: p.id, email: p.email, nombre: p.nombre, rol: p.rol, activo: p.activo })),
      invitaciones: (invitaciones.data ?? []).filter((i) => esRol(i.rol)).map((i) => ({ id: i.id, email: i.email, rol: i.rol })),
    };
  },

  async invitar(email, rol) {
    const db = await createClient();
    // Si ya había una invitación para ese email, se reemplaza el rol.
    await db.from("invitaciones").delete().ilike("email", email);
    const { error } = await db.from("invitaciones").insert({ email, rol });
    comprobar(error);
  },

  async cancelarInvitacion(id) {
    const db = await createClient();
    const { error } = await db.from("invitaciones").delete().eq("id", id);
    comprobar(error);
  },

  async cambiarRol(id, rol) {
    const db = await createClient();
    const { data, error } = await db.from("perfiles").update({ rol }).eq("id", id).select("id");
    comprobar(error);
    if (!data?.length) throw new Error("No se pudo cambiar el rol (no podés cambiar el tuyo)");
  },

  async cambiarActivo(id, activo) {
    const db = await createClient();
    const { data, error } = await db.from("perfiles").update({ activo }).eq("id", id).select("id");
    comprobar(error);
    if (!data?.length) throw new Error("No se pudo cambiar el estado (no podés cambiar el tuyo)");
  },
};
