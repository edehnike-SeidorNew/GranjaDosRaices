"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { anularVenta } from "@/app/acciones";
import { useAccion } from "@/components/comun/useAccion";
import { BOTON_SECUNDARIO, CAMPO } from "@/lib/formato";

/** Botón "Anular": pide el motivo y deja sin efecto la venta y, si es de mostrador, también su cobro. */
export function AnularVenta({ id, className, children, onAnulada }: { id: string; className: string; children: ReactNode; onAnulada?: () => void }) {
  const [abierto, setAbierto] = useState(false);
  const [motivo, setMotivo] = useState("");
  const { pendiente, error, setError, correr } = useAccion();

  function cerrar() {
    setAbierto(false);
    setMotivo("");
    setError("");
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (!motivo.trim()) return setError("Escribí por qué se anula.");
    correr(
      () => anularVenta(id, motivo),
      () => {
        cerrar();
        onAnulada?.();
      },
      "Venta anulada",
    );
  }

  return (
    <>
      <button type="button" onClick={() => setAbierto(true)} className={className} title="Anular venta" aria-label="Anular venta">
        {children}
      </button>
      {abierto &&
        createPortal(
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={cerrar}>
            <form
              role="dialog"
              aria-modal="true"
              aria-label="Anular venta"
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => e.key === "Escape" && cerrar()}
              onSubmit={enviar}
              className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5 text-left shadow-xl"
            >
              <h2 className="text-base font-bold text-brand">¿Anular esta venta?</h2>
              <p className="text-sm text-slate-600">
                Deja de contar en el saldo, el stock y la caja, y queda guardada en el historial. Si se cobró en el mostrador, también se anula el cobro.
              </p>
              <label className="block text-sm font-medium text-slate-700">
                Motivo
                <input className={`${CAMPO} mt-1`} value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={200} autoFocus />
              </label>
              {error && <p className="text-sm text-red-700">{error}</p>}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={cerrar} className={BOTON_SECUNDARIO}>
                  Volver
                </button>
                <button type="submit" disabled={pendiente} className="rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-60">
                  {pendiente ? "Anulando..." : "Anular venta"}
                </button>
              </div>
            </form>
          </div>,
          document.body,
        )}
    </>
  );
}
