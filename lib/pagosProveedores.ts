import { diasEntre, pesos, fechaAR } from "@/lib/formato";
import { redondear, type PagoProveedor, type Proveedor, type StockMovimiento } from "@/lib/tipos";

/** Un proveedor al que se le debe: cuánto y desde cuándo (la compra más vieja que sigue sin pagarse). */
export type DeudaProveedor = {
  proveedor: Proveedor;
  /** Saldo a pagar a la fecha. */
  saldo: number;
  /** Fecha (AAAA-MM-DD) de la compra más vieja que todavía no está paga. */
  desde: string;
  /** Días transcurridos desde esa compra. */
  dias: number;
  /** Lo que falta pagar de esa compra más vieja. */
  pendienteDesde: number;
};

/**
 * Deuda con un proveedor. Los pagos se aplican a lo más viejo primero: lo que queda sin cubrir marca desde
 * cuándo se debe. Sólo cuentan las compras con costo cargado. Sin deuda (saldo <= 0) devuelve null.
 */
export function deudaConProveedor(proveedor: Proveedor, compras: StockMovimiento[], pagos: PagoProveedor[], hoy: string): DeudaProveedor | null {
  const propias = compras
    .map((m, orden) => ({ m, orden }))
    .filter(({ m }) => m.tipo === "compra" && m.proveedorId === proveedor.id && m.costo !== null && m.kilos * m.costo > 0)
    .sort((a, b) => a.m.fecha.localeCompare(b.m.fecha) || a.orden - b.orden)
    .map(({ m }) => ({ fecha: m.fecha, cargo: redondear(m.kilos * (m.costo as number)) }));
  const comprado = redondear(propias.reduce((t, c) => t + c.cargo, 0));
  let credito = redondear(pagos.reduce((t, p) => (p.proveedorId === proveedor.id ? t + p.importe : t), 0));
  const saldo = redondear(comprado - credito);
  if (saldo <= 0) return null;

  for (const { fecha, cargo } of propias) {
    if (credito >= cargo) {
      credito = redondear(credito - cargo);
      continue;
    }
    return { proveedor, saldo, desde: fecha, dias: Math.max(0, diasEntre(fecha, hoy)), pendienteDesde: redondear(cargo - credito) };
  }
  return null;
}

/** Proveedores con deuda de entre `minDias` y `maxDias` días (sin tope si no hay `maxDias`), del más atrasado al menos atrasado. */
export function deudasConProveedores(
  proveedores: Proveedor[],
  compras: StockMovimiento[],
  pagos: PagoProveedor[],
  hoy: string,
  minDias: number,
  maxDias?: number,
): DeudaProveedor[] {
  return proveedores
    .map((p) => deudaConProveedor(p, compras, pagos, hoy))
    .filter((d): d is DeudaProveedor => d !== null && d.dias >= minDias && (maxDias === undefined || d.dias <= maxDias))
    .sort((a, b) => b.dias - a.dias || b.saldo - a.saldo);
}

/** Mensaje de WhatsApp ya armado para avisarle (o recordarle internamente) un pago pendiente a un proveedor. */
export function mensajePagoProveedor(d: DeudaProveedor): string {
  const hace = d.dias === 1 ? "hace 1 día" : `hace ${d.dias} días`;
  return `Hola ${d.proveedor.local || d.proveedor.nombre}! Te escribimos de Dos Raíces Granja. Tenemos pendiente un pago de ${pesos(d.saldo)}, de la compra del ${fechaAR(d.desde)} (${hace}). Lo coordinamos a la brevedad. ¡Gracias!`;
}

export const descripcionDeuda = (d: DeudaProveedor) => `${pesos(d.saldo)} desde la compra del ${fechaAR(d.desde)}`;
