"use client";

import { CAMPO } from "@/lib/formato";
import { PLAZOS, type PlazoId } from "@/lib/plazos";

/** Botones de antigüedad de la deuda; "Personalizado" abre los campos desde / hasta. */
export function FiltroPlazo({
  valor,
  onChange,
  desde,
  hasta,
  onDesde,
  onHasta,
}: {
  valor: PlazoId;
  onChange: (id: PlazoId) => void;
  desde: string;
  hasta: string;
  onDesde: (dias: string) => void;
  onHasta: (dias: string) => void;
}) {
  const campo = (etiqueta: string, v: string, cambiar: (dias: string) => void) => (
    <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
      {etiqueta}
      <input
        className={`${CAMPO} !w-20 !py-1 text-right`}
        value={v}
        onChange={(e) => cambiar(e.target.value.replace(/\D/g, "").slice(0, 4))}
        inputMode="numeric"
        aria-label={`${etiqueta} (días)`}
      />
    </label>
  );

  return (
    <div role="group" aria-label="Días sin pagar" className="flex flex-wrap items-center gap-1.5">
      {PLAZOS.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          onClick={() => onChange(id)}
          aria-pressed={id === valor}
          className={`rounded-full px-3 py-1 text-xs font-semibold ring-1 transition-colors ${
            id === valor ? "bg-brand text-white ring-brand" : "bg-white text-slate-600 ring-brand-border hover:bg-brand-soft hover:text-brand"
          }`}
        >
          {label}
        </button>
      ))}
      {valor === "personalizado" && (
        <span className="flex items-center gap-2">
          {campo("Desde", desde, onDesde)}
          {campo("Hasta", hasta, onHasta)}
          <span className="text-xs text-slate-500">días</span>
        </span>
      )}
    </div>
  );
}
