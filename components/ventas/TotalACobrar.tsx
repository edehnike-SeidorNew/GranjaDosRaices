"use client";

import { Campo } from "@/components/clientes/comunes";
import { CampoNumero } from "@/components/ui/CampoNumero";
import { aCampo, aNumero, pesos } from "@/lib/formato";
import { redondear } from "@/lib/tipos";

/** Importe escrito a mano. Vale sólo mientras el calculado sea el mismo: si cambian los productos, se descarta. */
export type AjusteDeTotal = { texto: string; base: number } | null;

/** Lo que se va a cobrar: lo escrito o, si no hay nada, lo calculado. */
export function totalACobrar(calculado: number, ajuste: AjusteDeTotal): number {
  if (!ajuste || ajuste.base !== calculado || !ajuste.texto.trim()) return calculado;
  return redondear(aNumero(ajuste.texto) || 0);
}

export function TotalACobrar({ calculado, ajuste, onChange }: { calculado: number; ajuste: AjusteDeTotal; onChange: (ajuste: AjusteDeTotal) => void }) {
  const vigente = ajuste && ajuste.base === calculado ? ajuste : null;
  const diferencia = redondear(totalACobrar(calculado, ajuste) - calculado);
  const grande = Math.abs(diferencia) > calculado * 0.1;
  return (
    <div>
      <Campo label="Total a cobrar">
        <CampoNumero
          value={vigente ? vigente.texto : calculado > 0 ? aCampo(calculado) : ""}
          onChange={(texto) => onChange({ texto, base: calculado })}
          placeholder={calculado > 0 ? aCampo(calculado) : "0"}
          className="!text-lg !font-semibold"
        />
      </Campo>
      {diferencia !== 0 && (
        <p className={`mt-1 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold ${grande ? "text-red-700" : "text-amber-700"}`}>
          <span>
            Redondeo {diferencia > 0 ? "+" : "-"}
            {pesos(Math.abs(diferencia))}
            {grande && " · revisá el importe"}
          </span>
          <button type="button" onClick={() => onChange(null)} className="text-brand underline">
            Volver al calculado
          </button>
        </p>
      )}
    </div>
  );
}
