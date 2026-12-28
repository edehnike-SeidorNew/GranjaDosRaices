/** Tramos de días sin pagar, iguales para cobranzas (clientes) y pagos a proveedores. */
export const PLAZOS = [
  { id: "0-7", label: "0 a 7 días", min: 0, max: 7 },
  { id: "8-15", label: "8 a 15 días", min: 8, max: 15 },
  { id: "16-30", label: "16 a 30 días", min: 16, max: 30 },
  { id: "mas30", label: "+ 30 días", min: 31, max: undefined },
  { id: "todos", label: "Todos", min: 0, max: undefined },
  { id: "personalizado", label: "Personalizado", min: 0, max: undefined },
] as const;

export type PlazoId = (typeof PLAZOS)[number]["id"];
export type Plazo = { id: PlazoId; label: string; min: number; max?: number };

/** A partir de cuántos días una deuda se considera atrasada. */
export const DIAS_DE_PLAZO = 7;

const dias = (texto?: string) => {
  const n = Number.parseInt(texto ?? "", 10);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
};

/** El tramo elegido. En "personalizado", `desde` y `hasta` son los días escritos (vacío = sin tope). */
export function resolverPlazo(id: string | undefined, desde?: string, hasta?: string): Plazo {
  const base = PLAZOS.find((p) => p.id === id) ?? PLAZOS.find((p) => p.id === "todos")!;
  if (base.id !== "personalizado") return base;
  let min = dias(desde) ?? 0;
  let max = dias(hasta);
  if (max !== undefined && max < min) [min, max] = [max, min];
  const label = max === undefined ? (min === 0 ? "Todos" : `${min} días o más`) : min === max ? `${min} días` : `${min} a ${max} días`;
  return { id: base.id, label, min, max };
}

export const describirPlazo = ({ min, max }: Plazo) =>
  max === undefined ? (min === 0 ? "cualquier cantidad de días" : `${min} días o más`) : min === max ? `${min} días` : `entre ${min} y ${max} días`;
