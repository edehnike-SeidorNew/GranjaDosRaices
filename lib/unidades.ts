/**
 * Unidad en la que se vende y se compra cada producto. En el código y en la base, la cantidad de un renglón se sigue
 * llamando `kilos`: es la cantidad en la unidad del producto (kilos, unidades, maples o docenas).
 */
import { kilos as numero } from "@/lib/formato";

export const UNIDADES = [
  { id: "kg", label: "Kilo", cantidad: "Kilos", uno: "kg", varios: "kg", por: "kilo", decimales: 3 },
  { id: "unidad", label: "Unidad", cantidad: "Unidades", uno: "u.", varios: "u.", por: "unidad", decimales: 0 },
  { id: "maple", label: "Maple", cantidad: "Maples", uno: "maple", varios: "maples", por: "maple", decimales: 0 },
  // Con un decimal para poder cargar media docena (0,5).
  { id: "docena", label: "Docena", cantidad: "Docenas", uno: "docena", varios: "docenas", por: "docena", decimales: 1 },
] as const;

export type Unidad = (typeof UNIDADES)[number]["id"];

export const esUnidad = (valor: unknown): valor is Unidad => UNIDADES.some((u) => u.id === valor);
export const datosDeUnidad = (unidad?: Unidad) => UNIDADES.find((u) => u.id === unidad) ?? UNIDADES[0];

const POR_UNIDAD = /\(por unidad\)$/i;

/** Unidad que se propone para un producto nuevo según su nombre (igual que el trigger de 0010_unidades.sql). */
export function unidadSugerida(nombre: string): Unidad {
  if (POR_UNIDAD.test(nombre.trim())) return "unidad";
  if (/maple/i.test(nombre)) return "maple";
  if (/docena/i.test(nombre)) return "docena";
  return "kg";
}

/** Unidad de un renglón ya cargado. */
export const unidadDeItem = (item: { detalle: string; unidad?: Unidad }): Unidad =>
  POR_UNIDAD.test(item.detalle) ? "unidad" : (item.unidad ?? unidadSugerida(item.detalle));

// Lo que se cuenta (maples, docenas, unidades) no lleva decimales de más: "14 maples", "0,5 docenas".
const enteros = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });

/** 11.8 -> "11,80 kg"; 1 -> "1 maple"; 3 -> "3 docenas". */
export function conUnidad(n: number, unidad?: Unidad): string {
  const u = datosDeUnidad(unidad);
  return `${u.id === "kg" ? numero(n) : enteros.format(n)} ${Math.abs(n) === 1 ? u.uno : u.varios}`;
}

/** Suma cantidades sin mezclar unidades: "82 kg · 14 maples". */
export function totalPorUnidad(lista: { cantidad: number; unidad?: Unidad }[]): string {
  const partes = UNIDADES.map((u) => ({
    id: u.id,
    total: Math.round(lista.reduce((t, i) => ((i.unidad ?? "kg") === u.id ? t + i.cantidad : t), 0) * 1000) / 1000,
  })).filter((p) => p.total !== 0);
  return partes.length ? partes.map((p) => conUnidad(p.total, p.id)).join(" · ") : conUnidad(0);
}
