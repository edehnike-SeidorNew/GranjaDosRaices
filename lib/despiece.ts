import { redondear } from "./tipos";

/**
 * Reparte el costo de lo trozado entre los cortes según lo que vale cada uno al venderlo (cantidad x precio de lista),
 * así el margen de una suprema y el de un ala quedan parejos. Si a algún corte le falta precio, reparte por peso.
 * Devuelve el costo por unidad de cada corte, en el mismo orden (null si lo trozado no tiene costo cargado).
 */
export function repartirCosto(costoTotal: number | null, cortes: { cantidad: number; precio: number | null }[]): (number | null)[] {
  if (costoTotal === null) return cortes.map(() => null);
  const porValor = cortes.every((c) => c.precio !== null);
  const peso = (c: { cantidad: number; precio: number | null }) => (porValor ? c.cantidad * (c.precio ?? 0) : c.cantidad);
  const total = cortes.reduce((t, c) => t + peso(c), 0);
  return cortes.map((c) => (total > 0 && c.cantidad > 0 ? redondear((costoTotal * peso(c)) / total / c.cantidad) : null));
}
