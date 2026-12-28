import { conUnidad, datosDeUnidad, totalPorUnidad } from "@/lib/unidades";
import { resolverPlazo } from "@/lib/plazos";
import { describirRango, enPeriodo, fechaAR, finDePeriodo, inicioDePeriodo, kilos, pesos, PERIODOS, type Periodo } from "@/lib/formato";
import { deudasConProveedores } from "@/lib/pagosProveedores";
import type { Reporte } from "@/lib/pdf/reporte";
import { etiquetaMedio, redondear, saldosProveedores, stockPorProducto, type Datos } from "@/lib/tipos";

/** Pantallas que se pueden imprimir o descargar en PDF. */
export const TIPOS_REPORTE = [
  "stock",
  "productos",
  "proveedores-cuentas",
  "proveedores-pendientes",
  "proveedores-lista",
  "proveedores-historial",
  "empleados-resumen",
  "empleados-lista",
  "empleados-pagos",
  "gastos-resumen",
  "gastos-historial",
] as const;
export type TipoReporte = (typeof TIPOS_REPORTE)[number];

/** Filtros que manda cada pantalla (los mismos que tiene en pantalla). */
export type FiltrosReporte = {
  periodo: Periodo;
  fecha?: string;
  hasta?: string;
  /** Tramo de días sin pagar de "Pagos pendientes" (ver lib/plazos.ts); `min` y `max` sólo con "personalizado". */
  plazo?: string;
  min?: string;
  max?: string;
  proveedor?: string;
  empleado?: string;
  rubro?: string;
};

const dia = (texto: string | null | undefined) => (texto && /^\d{4}-\d{2}-\d{2}$/.test(texto) ? texto : undefined);

export function filtrosDeUrl(parametros: URLSearchParams): FiltrosReporte {
  const pedido = parametros.get("periodo");
  return {
    periodo: PERIODOS.some((p) => p.id === pedido) ? (pedido as Periodo) : "todo",
    fecha: dia(parametros.get("fecha")),
    hasta: dia(parametros.get("hasta")),
    plazo: parametros.get("plazo") ?? undefined,
    min: parametros.get("min") ?? undefined,
    max: parametros.get("max") ?? undefined,
    proveedor: parametros.get("proveedor") ?? undefined,
    empleado: parametros.get("empleado") ?? undefined,
    rubro: parametros.get("rubro") ?? undefined,
  };
}

const alcanceDe = (desde: string | null, hasta: string | null) => (desde ? describirRango(desde, hasta).replace(/^./, (c) => c.toUpperCase()) : "Todo el historial");

function mesAR(clave: string): string {
  const [anio, mes] = clave.split("-").map(Number);
  const texto = new Date(anio, mes - 1, 1).toLocaleDateString("es-AR", { month: "long", year: "numeric" });
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/** Agrupa por rubro, en orden alfabético; lo que no tiene rubro va al final. */
function porRubro<T extends { categoria: string }>(lista: T[]): { rubro: string; lista: T[] }[] {
  const rubros = [...new Set(lista.map((p) => p.categoria).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
  return [...rubros, ""].map((rubro) => ({ rubro, lista: lista.filter((p) => p.categoria === rubro) })).filter((g) => g.lista.length > 0);
}

export function armarReporte(tipo: TipoReporte, datos: Datos, f: FiltrosReporte, hoy: string): Reporte {
  const desde = inicioDePeriodo(f.periodo, f.fecha, f.hasta);
  const hasta = finDePeriodo(f.periodo, f.fecha, f.hasta);
  const alcance = alcanceDe(desde, hasta);
  const proveedores = new Map(datos.proveedores.map((p) => [p.id, p.nombre]));
  const empleados = new Map(datos.empleados.map((e) => [e.id, e.nombre]));

  switch (tipo) {
    case "stock": {
      const stock = stockPorProducto(datos);
      const total = redondear(stock.reduce((t, p) => t + p.stock, 0));
      return {
        titulo: "Stock disponible",
        alcance: `A hoy, ${fechaAR(hoy)}`,
        hoy,
        resumen: [
          { etiqueta: "Total en stock", valor: totalPorUnidad(stock.map((s) => ({ cantidad: s.stock, unidad: s.unidad }))), fuerte: true },
          { etiqueta: "Cortes", valor: String(stock.length) },
        ],
        nota: "Para llevar un conteo en papel: la última columna queda libre para anotar lo contado.",
        secciones: porRubro(stock).map(({ rubro, lista }) => ({
          titulo: rubro || "Sin rubro",
          columnas: [
            { etiqueta: "Corte", ancho: 3 },
            { etiqueta: "Stock", ancho: 1.4, der: true },
            { etiqueta: "Comprado", ancho: 1.2, der: true },
            { etiqueta: "Vendido", ancho: 1.2, der: true },
            { etiqueta: "Ajustes", ancho: 1.2, der: true },
            { etiqueta: "Contado", ancho: 1.4, der: true },
          ],
          filas: lista.map((p) => [p.nombre, conUnidad(p.stock, p.unidad), p.desde ? kilos(p.comprado) : "—", p.desde ? kilos(p.vendido) : "—", p.desde && p.ajustes !== 0 ? kilos(p.ajustes) : "—", ""]),
          total: ["Total del rubro", totalPorUnidad(lista.map((p) => ({ cantidad: p.stock, unidad: p.unidad }))), "", "", "", ""],
        })),
      };
    }

    case "productos": {
      const costos = new Map(stockPorProducto(datos).map((p) => [p.nombre.toLowerCase(), p.ultimoCosto]));
      return {
        titulo: "Productos y precios",
        alcance: `A hoy, ${fechaAR(hoy)}`,
        hoy,
        resumen: [
          { etiqueta: "Productos", valor: String(datos.productos.length), fuerte: true },
          { etiqueta: "Con precio de lista", valor: String(datos.productos.filter((p) => p.precio !== null).length) },
        ],
        secciones: porRubro(datos.productos).map(({ rubro, lista }) => ({
          titulo: rubro || "Sin rubro",
          columnas: [
            { etiqueta: "Producto", ancho: 3 },
            { etiqueta: "Precio", ancho: 1.5, der: true },
            { etiqueta: "Último costo", ancho: 1.5, der: true },
            { etiqueta: "Margen", ancho: 1.5, der: true },
          ],
          filas: lista.map((p) => {
            const costo = costos.get(p.nombre.toLowerCase()) ?? null;
            return [p.nombre, p.precio === null ? "—" : `${pesos(p.precio)} / ${datosDeUnidad(p.unidad).uno}`, costo === null ? "—" : pesos(costo), p.precio !== null && costo !== null ? pesos(p.precio - costo) : "—"];
          }),
        })),
      };
    }

    case "proveedores-cuentas": {
      const saldos = saldosProveedores(datos);
      return {
        titulo: "Cuentas a pagar a proveedores",
        alcance: `A hoy, ${fechaAR(hoy)}`,
        hoy,
        resumen: [
          { etiqueta: "Total a pagar", valor: pesos(redondear(saldos.reduce((t, s) => t + Math.max(s.saldo, 0), 0))), fuerte: true },
          { etiqueta: "Comprado", valor: pesos(redondear(saldos.reduce((t, s) => t + s.comprado, 0))) },
          { etiqueta: "Pagado", valor: pesos(redondear(saldos.reduce((t, s) => t + s.pagado, 0))) },
        ],
        nota: "Sólo cuentan las compras con costo cargado.",
        secciones: [
          {
            columnas: [
              { etiqueta: "Proveedor", ancho: 3 },
              { etiqueta: "Comprado", ancho: 1.6, der: true },
              { etiqueta: "Pagado", ancho: 1.6, der: true },
              { etiqueta: "Saldo a pagar", ancho: 1.6, der: true },
            ],
            filas: saldos.map((s) => [s.proveedor.nombre, pesos(s.comprado), pesos(s.pagado), pesos(s.saldo)]),
            vacio: "Todavía no hay proveedores.",
          },
        ],
      };
    }

    case "proveedores-pendientes": {
      const plazo = resolverPlazo(f.plazo, f.min, f.max);
      const deudas = deudasConProveedores(datos.proveedores, datos.stock, datos.pagosProveedores, hoy, plazo.min, plazo.max);
      const todas = deudasConProveedores(datos.proveedores, datos.stock, datos.pagosProveedores, hoy, 0);
      return {
        titulo: "Pagos pendientes a proveedores",
        alcance: `${plazo.min === 0 && plazo.max === undefined ? "Todos los plazos" : `Plazo: ${plazo.label}`} · a hoy, ${fechaAR(hoy)}`,
        hoy,
        resumen: [
          { etiqueta: `Monto parcial (${plazo.label})`, valor: pesos(redondear(deudas.reduce((t, d) => t + d.saldo, 0))), fuerte: true },
          { etiqueta: "Total a pagar", valor: pesos(redondear(todas.reduce((t, d) => t + d.saldo, 0))) },
          { etiqueta: "Proveedores en el filtro", valor: String(deudas.length) },
        ],
        nota: "Los pagos se aplican a la compra más vieja primero; los días corren desde la compra más vieja que sigue sin pagarse.",
        secciones: [
          {
            columnas: [
              { etiqueta: "Proveedor", ancho: 3 },
              { etiqueta: "Días sin pagar", ancho: 1.3, der: true },
              { etiqueta: "Desde la compra del", ancho: 1.6, der: true },
              { etiqueta: "Monto a pagar", ancho: 1.7, der: true },
            ],
            filas: deudas.map((d) => [d.proveedor.nombre, String(d.dias), fechaAR(d.desde), pesos(d.saldo)]),
            total: ["Total", "", "", pesos(redondear(deudas.reduce((t, d) => t + d.saldo, 0)))],
            vacio: "Ningún proveedor está en ese tramo.",
          },
        ],
      };
    }

    case "proveedores-lista":
      return {
        titulo: "Lista de proveedores",
        alcance: `A hoy, ${fechaAR(hoy)}`,
        hoy,
        secciones: [
          {
            columnas: [
              { etiqueta: "Proveedor", ancho: 2 },
              { etiqueta: "Local / razón social", ancho: 2 },
              { etiqueta: "CUIT / CUIL", ancho: 1.6 },
              { etiqueta: "Contacto", ancho: 1.8 },
              { etiqueta: "Saldo", ancho: 1.3, der: true },
            ],
            filas: saldosProveedores(datos).map((s) => [s.proveedor.nombre, s.proveedor.local || "—", s.proveedor.cuit || "—", s.proveedor.contacto || "—", pesos(s.saldo)]),
            vacio: "Todavía no hay proveedores.",
          },
        ],
      };

    case "proveedores-historial": {
      const filas = [
        ...datos.stock
          .filter((c) => c.tipo === "compra" && c.proveedorId)
          .map((c) => ({ fecha: c.fecha, proveedorId: c.proveedorId as string, detalle: `${c.producto} · ${conUnidad(c.kilos, c.unidad)}`, comprobante: c.comprobante, compra: c.costo === null ? 0 : redondear(c.kilos * c.costo), pago: 0 })),
        ...datos.pagosProveedores.map((p) => ({ fecha: p.fecha, proveedorId: p.proveedorId, detalle: `Pago · ${etiquetaMedio(p.medioPago)}`, comprobante: p.comprobante, compra: 0, pago: p.importe })),
      ]
        .filter((h) => !f.proveedor || h.proveedorId === f.proveedor)
        .sort((a, b) => a.fecha.localeCompare(b.fecha));
      return {
        titulo: "Compras y pagos a proveedores",
        alcance: f.proveedor ? `Proveedor: ${proveedores.get(f.proveedor) ?? "—"}` : "Todos los proveedores",
        hoy,
        resumen: [
          { etiqueta: "Compras", valor: pesos(redondear(filas.reduce((t, h) => t + h.compra, 0))), fuerte: true },
          { etiqueta: "Pagos", valor: pesos(redondear(filas.reduce((t, h) => t + h.pago, 0))) },
        ],
        secciones: [
          {
            columnas: [
              { etiqueta: "Fecha", ancho: 1.1 },
              { etiqueta: "Proveedor", ancho: 1.8 },
              { etiqueta: "Detalle", ancho: 2.4 },
              { etiqueta: "Comprobante", ancho: 1.3 },
              { etiqueta: "Compra", ancho: 1.3, der: true },
              { etiqueta: "Pago", ancho: 1.3, der: true },
            ],
            filas: filas.map((h) => [fechaAR(h.fecha), proveedores.get(h.proveedorId) ?? "—", h.detalle, h.comprobante || "—", h.compra > 0 ? pesos(h.compra) : "", h.pago > 0 ? pesos(h.pago) : ""]),
            vacio: "No hay compras ni pagos para mostrar.",
          },
        ],
      };
    }

    case "empleados-resumen": {
      const filas = datos.empleados.map((e) => {
        const suyos = datos.pagosEmpleados.filter((p) => p.empleadoId === e.id);
        const enPer = suyos.filter((p) => enPeriodo(p.fecha, desde, hasta));
        const motivos = [...enPer.map((p) => p.nota.trim()).filter(Boolean).reduce((m, n) => m.set(n, (m.get(n) ?? 0) + 1), new Map<string, number>())].map(([n, v]) => (v > 1 ? `${n} (x${v})` : n));
        const ultimo = suyos.reduce<string | null>((max, p) => (max === null || p.fecha > max ? p.fecha : max), null);
        return { nombre: e.nombre, cantidad: enPer.length, total: redondear(enPer.reduce((t, p) => t + p.importe, 0)), motivos: motivos.join(" · "), ultimo };
      });
      const total = redondear(filas.reduce((t, x) => t + x.total, 0));
      return {
        titulo: "Pagos a empleados",
        alcance,
        hoy,
        resumen: [
          { etiqueta: "Total pagado", valor: pesos(total), fuerte: true },
          { etiqueta: "Empleados", valor: String(datos.empleados.length) },
        ],
        secciones: [
          {
            columnas: [
              { etiqueta: "Empleado", ancho: 2 },
              { etiqueta: "Pagos", ancho: 0.8, der: true },
              { etiqueta: "Total pagado", ancho: 1.5, der: true },
              { etiqueta: "Detalle / motivo", ancho: 2.4 },
              { etiqueta: "Último pago", ancho: 1.2, der: true },
            ],
            filas: filas.map((x) => [x.nombre, String(x.cantidad), pesos(x.total), x.motivos || "—", x.ultimo ? fechaAR(x.ultimo) : "—"]),
            total: ["Total", "", pesos(total), "", ""],
            vacio: "Todavía no hay empleados.",
          },
        ],
      };
    }

    case "empleados-lista":
      return {
        titulo: "Lista de empleados",
        alcance: `A hoy, ${fechaAR(hoy)}`,
        hoy,
        secciones: [
          {
            columnas: [
              { etiqueta: "Empleado", ancho: 2.2 },
              { etiqueta: "Puesto", ancho: 1.8 },
              { etiqueta: "CUIL", ancho: 1.6 },
              { etiqueta: "Teléfono", ancho: 1.6 },
              { etiqueta: "Pagos", ancho: 0.8, der: true },
            ],
            filas: datos.empleados.map((e) => [e.nombre, e.puesto || "—", e.cuil || "—", e.telefono || "—", String(datos.pagosEmpleados.filter((p) => p.empleadoId === e.id).length)]),
            vacio: "Todavía no hay empleados.",
          },
        ],
      };

    case "empleados-pagos": {
      const filas = datos.pagosEmpleados
        .filter((p) => enPeriodo(p.fecha, desde, hasta) && (!f.empleado || p.empleadoId === f.empleado))
        .sort((a, b) => a.fecha.localeCompare(b.fecha));
      const total = redondear(filas.reduce((t, p) => t + p.importe, 0));
      return {
        titulo: "Pagos realizados a empleados",
        alcance: `${alcance}${f.empleado ? ` · ${empleados.get(f.empleado) ?? ""}` : ""}`,
        hoy,
        resumen: [
          { etiqueta: "Total pagado", valor: pesos(total), fuerte: true },
          { etiqueta: "Pagos", valor: String(filas.length) },
        ],
        secciones: [
          {
            columnas: [
              { etiqueta: "Fecha", ancho: 1.2 },
              { etiqueta: "Empleado", ancho: 2 },
              { etiqueta: "Detalle / motivo", ancho: 2.6 },
              { etiqueta: "Importe", ancho: 1.5, der: true },
            ],
            filas: filas.map((p) => [fechaAR(p.fecha), empleados.get(p.empleadoId) ?? "—", p.nota || "—", pesos(p.importe)]),
            total: ["Total", "", "", pesos(total)],
            vacio: "No hay pagos en este período.",
          },
        ],
      };
    }

    case "gastos-resumen": {
      const delPeriodo = datos.gastos.filter((g) => enPeriodo(g.fecha, desde, hasta));
      const porRubroGasto = new Map<string, { cantidad: number; total: number }>();
      for (const g of delPeriodo) {
        const x = porRubroGasto.get(g.rubro) ?? { cantidad: 0, total: 0 };
        porRubroGasto.set(g.rubro, { cantidad: x.cantidad + 1, total: redondear(x.total + g.importe) });
      }
      const total = redondear(delPeriodo.reduce((t, g) => t + g.importe, 0));
      const porMes = new Map<string, number>();
      for (const g of datos.gastos) porMes.set(g.fecha.slice(0, 7), redondear((porMes.get(g.fecha.slice(0, 7)) ?? 0) + g.importe));
      return {
        titulo: "Gastos por rubro",
        alcance,
        hoy,
        resumen: [
          { etiqueta: "Total gastado", valor: pesos(total), fuerte: true },
          { etiqueta: "Gastos cargados", valor: String(delPeriodo.length) },
        ],
        secciones: [
          {
            titulo: "Por rubro",
            columnas: [
              { etiqueta: "Rubro", ancho: 3 },
              { etiqueta: "Gastos", ancho: 1, der: true },
              { etiqueta: "Total", ancho: 1.6, der: true },
            ],
            filas: [...porRubroGasto.entries()].sort((a, b) => b[1].total - a[1].total).map(([rubro, x]) => [rubro, String(x.cantidad), pesos(x.total)]),
            total: ["Total", String(delPeriodo.length), pesos(total)],
            vacio: "No hay gastos en este período.",
          },
          {
            titulo: "Total gastado por mes (todo el historial)",
            columnas: [
              { etiqueta: "Mes", ancho: 3 },
              { etiqueta: "Total", ancho: 1.6, der: true },
            ],
            filas: [...porMes.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([mes, t]) => [mesAR(mes), pesos(t)]),
          },
        ],
      };
    }

    case "gastos-historial": {
      const filas = datos.gastos
        .filter((g) => enPeriodo(g.fecha, desde, hasta) && (!f.rubro || g.rubro === f.rubro))
        .sort((a, b) => a.fecha.localeCompare(b.fecha));
      const total = redondear(filas.reduce((t, g) => t + g.importe, 0));
      return {
        titulo: "Historial de gastos",
        alcance: `${alcance}${f.rubro ? ` · ${f.rubro}` : ""}`,
        hoy,
        resumen: [
          { etiqueta: "Total gastado", valor: pesos(total), fuerte: true },
          { etiqueta: "Gastos", valor: String(filas.length) },
        ],
        secciones: [
          {
            columnas: [
              { etiqueta: "Fecha", ancho: 1.2 },
              { etiqueta: "Rubro", ancho: 1.8 },
              { etiqueta: "Detalle", ancho: 2.8 },
              { etiqueta: "Importe", ancho: 1.5, der: true },
            ],
            filas: filas.map((g) => [fechaAR(g.fecha), g.rubro, g.nota || "—", pesos(g.importe)]),
            total: ["Total", "", "", pesos(total)],
            vacio: "No hay gastos en este período.",
          },
        ],
      };
    }
  }
}
