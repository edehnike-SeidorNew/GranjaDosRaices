// Caja por turnos: se abre con un fondo, junta los cobros del turno, admite ingresos y retiros, y se cierra contando la plata.
import { redondear, type Datos } from "./tipos";

/** Lo que queda escrito al cerrar: no cambia aunque después se corrija o anule un cobro. */
export type ResumenCaja = {
  efectivo: number;
  ingresos: number;
  retiros: number;
  /** Pagado en efectivo a proveedores y empleados, y gastos. */
  pagos: number;
  /** Cobrado por cada medio ("" = sin especificar). */
  medios: { id: string; total: number }[];
};

export type Caja = {
  id: string;
  /** Fecha y hora ISO. */
  abiertaEn: string;
  abiertaPor: string;
  fondo: number;
  /** null mientras está abierta. */
  cerradaEn: string | null;
  cerradaPor: string;
  esperado: number | null;
  contado: number | null;
  resumen: ResumenCaja | null;
  nota: string;
};

export type CajaMovimiento = { id: string; cajaId: string; tipo: "ingreso" | "retiro"; importe: number; motivo: string; creadoEn: string; creadoPor: string };
export type CierreCaja = { esperado: number; contado: number; resumen: ResumenCaja; nota: string };

const ZONA = "America/Argentina/Buenos_Aires";
/** Día AAAA-MM-DD en Argentina de una fecha y hora ISO. */
export const diaDe = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: ZONA });
/** "15/12/2026 09:30" */
export const momentoAR = (iso: string) =>
  new Date(iso).toLocaleString("es-AR", { timeZone: ZONA, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).replace(",", "");

export const cajaAbierta = (datos: Pick<Datos, "cajas">) => datos.cajas.find((c) => !c.cerradaEn) ?? null;

/** Cuentas del turno. Al cajón sólo entra lo cobrado en efectivo. */
export function calcularCaja(caja: Caja, datos: Pick<Datos, "movimientos" | "cajaMovimientos" | "pagosProveedores" | "pagosEmpleados" | "gastos">): { resumen: ResumenCaja; esperado: number } {
  const medios = new Map<string, number>();
  for (const m of datos.movimientos) {
    if (m.tipo === "pago" && m.cajaId === caja.id) medios.set(m.medioPago ?? "", redondear((medios.get(m.medioPago ?? "") ?? 0) + m.importe));
  }
  const suma = (tipo: CajaMovimiento["tipo"]) => redondear(datos.cajaMovimientos.filter((m) => m.cajaId === caja.id && m.tipo === tipo).reduce((t, m) => t + m.importe, 0));
  const salidas = [...datos.pagosProveedores, ...datos.pagosEmpleados, ...datos.gastos].filter((p) => p.cajaId === caja.id && p.medioPago === "efectivo");
  const resumen: ResumenCaja = {
    pagos: redondear(salidas.reduce((t, p) => t + p.importe, 0)),
    efectivo: medios.get("efectivo") ?? 0,
    ingresos: suma("ingreso"),
    retiros: suma("retiro"),
    medios: [...medios].map(([id, total]) => ({ id, total })).sort((a, b) => b.total - a.total),
  };
  return { resumen, esperado: redondear(caja.fondo + resumen.efectivo + resumen.ingresos - resumen.retiros - resumen.pagos) };
}
