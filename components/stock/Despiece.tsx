"use client";

import { useState, type FormEvent } from "react";
import { eliminarDespiece, registrarDespiece } from "@/app/acciones";
import { Campo, Vacio } from "@/components/clientes/comunes";
import { useAccion } from "@/components/comun/useAccion";
import { PlusIcon, SlidersIcon, TrashIcon } from "@/components/layout/icons";
import { Autocompletar } from "@/components/ui/Autocompletar";
import { CampoNumero } from "@/components/ui/CampoNumero";
import { DateField } from "@/components/ui/DateField";
import { Select } from "@/components/ui/Select";
import { repartirCosto } from "@/lib/despiece";
import { aNumero, BOTON, CAMPO, fechaAR, hoyISO, pesos } from "@/lib/formato";
import type { Despiece, StockDeProducto } from "@/lib/tipos";
import { conUnidad, datosDeUnidad } from "@/lib/unidades";

type Renglon = { producto: string; cantidad: string };
const RENGLON: Renglon = { producto: "", cantidad: "" };

function FormDespiece({ stock }: { stock: StockDeProducto[] }) {
  const de = (nombre: string) => stock.find((p) => p.nombre.toLowerCase() === nombre.trim().toLowerCase());
  const [fecha, setFecha] = useState(hoyISO);
  const [producto, setProducto] = useState(() => de("Pollo entero")?.nombre ?? stock[0]?.nombre ?? "");
  const [cantidad, setCantidad] = useState("");
  const [renglones, setRenglones] = useState<Renglon[]>([RENGLON]);
  const [nota, setNota] = useState("");
  const { pendiente, error, setError, correr } = useAccion();

  const origen = de(producto);
  const u = datosDeUnidad(origen?.unidad);
  const trozado = aNumero(cantidad) || 0;
  const costoTotal = origen && origen.ultimoCosto !== null && trozado > 0 ? origen.ultimoCosto * trozado : null;
  const cortes = renglones.map((r) => ({ producto: r.producto.trim(), cantidad: aNumero(r.cantidad) || 0, precio: de(r.producto)?.precio ?? null }));
  const cargados = cortes.filter((c) => c.producto && c.cantidad > 0);
  const costos = repartirCosto(costoTotal, cargados);
  const salido = Math.round(cargados.reduce((t, c) => t + c.cantidad, 0) * 1000) / 1000;
  const cambiar = (i: number, campo: keyof Renglon, valor: string) => setRenglones((rs) => rs.map((r, j) => (j === i ? { ...r, [campo]: valor } : r)));

  function enviar(e: FormEvent) {
    e.preventDefault();
    const items = cortes.filter((c) => c.producto || c.cantidad).map((c) => ({ producto: c.producto, cantidad: c.cantidad }));
    if (!(trozado > 0)) return setError("Ingresá cuánto se trozó.");
    if (items.length === 0 || items.some((c) => !c.producto || !(c.cantidad > 0))) return setError("Cada corte necesita nombre y cantidad.");
    correr(
      () => registrarDespiece({ fecha, producto, cantidad: trozado, cortes: items, nota }),
      () => {
        setCantidad("");
        setRenglones([RENGLON]);
        setNota("");
      },
      "Despiece guardado",
    );
  }

  return (
    <form onSubmit={enviar} className="rounded-lg border border-brand-border bg-white p-5">
      <div className="grid gap-4 sm:grid-cols-3">
        <Campo label="Fecha">
          <DateField value={fecha} onChange={setFecha} />
        </Campo>
        <Campo label="Qué se trozó">
          <Select value={producto} onChange={setProducto} opciones={stock.map((p) => ({ value: p.nombre, label: p.nombre }))} ariaLabel="Qué se trozó" />
        </Campo>
        <Campo label={`${u.cantidad} trozados`}>
          <CampoNumero value={cantidad} onChange={setCantidad} decimales={u.decimales} />
        </Campo>
      </div>
      {origen && (
        <p className="mt-2 text-xs text-slate-500">
          En stock: {conUnidad(origen.stock, origen.unidad)} · {origen.ultimoCosto === null ? "sin costo cargado, así que los cortes quedan sin costo" : `costo ${pesos(origen.ultimoCosto)} por ${u.por}`}
        </p>
      )}

      <h2 className="mb-2 mt-6 text-sm font-semibold text-brand">Cortes que salieron</h2>
      <div className="space-y-3">
        {renglones.map((r, i) => {
          const indice = cargados.indexOf(cortes[i]);
          const costo = indice >= 0 ? costos[indice] : null;
          const unidadCorte = datosDeUnidad(de(r.producto)?.unidad);
          return (
            <div key={i} className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[1fr_8rem_10rem_2.5rem]">
              <Campo label="Corte" className="col-span-2 sm:col-span-1">
                <Autocompletar value={r.producto} onChange={(v) => cambiar(i, "producto", v)} sugerencias={stock.map((p) => p.nombre).filter((n) => n !== producto)} placeholder="Suprema, alas…" ariaLabel="Corte" />
              </Campo>
              <Campo label={unidadCorte.cantidad}>
                <CampoNumero value={r.cantidad} onChange={(v) => cambiar(i, "cantidad", v)} decimales={unidadCorte.decimales} />
              </Campo>
              <div className="text-sm">
                <span className="mb-1 block font-medium text-slate-700">Costo por {unidadCorte.por}</span>
                <p className="rounded-md bg-brand-soft px-3 py-2 text-right font-semibold tabular-nums text-slate-900">{costo === null ? "—" : pesos(costo)}</p>
              </div>
              <button
                type="button"
                onClick={() => setRenglones((rs) => rs.filter((_, j) => j !== i))}
                disabled={renglones.length === 1}
                aria-label="Quitar corte"
                className="flex h-[38px] items-center justify-center rounded-md text-slate-500 hover:bg-red-50 hover:text-red-700 disabled:opacity-30"
              >
                <TrashIcon className="h-5 w-5" />
              </button>
            </div>
          );
        })}
      </div>
      <button type="button" onClick={() => setRenglones((rs) => [...rs, RENGLON])} className="mt-3 inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-semibold text-brand hover:bg-brand-soft">
        <PlusIcon className="h-4 w-4" />
        Agregar corte
      </button>

      <Campo label="Nota (opcional)" className="mt-4">
        <input className={CAMPO} value={nota} onChange={(e) => setNota(e.target.value)} maxLength={200} />
      </Campo>

      {trozado > 0 && salido > 0 && (
        <p className="mt-4 rounded-xl bg-slate-100 px-4 py-3 text-sm text-slate-700">
          Salieron {conUnidad(salido, origen?.unidad)} de {conUnidad(trozado, origen?.unidad)}
          {salido < trozado && ` · merma ${conUnidad(Math.round((trozado - salido) * 1000) / 1000, origen?.unidad)}`}
          {salido > trozado && " · salió más de lo que entró: revisá las cantidades"}
        </p>
      )}
      {error && <p className="mt-4 text-sm text-red-700">{error}</p>}

      <button type="submit" disabled={pendiente} className={`${BOTON} mt-5 disabled:opacity-60`}>
        {pendiente ? "Guardando..." : "Guardar despiece"}
      </button>
    </form>
  );
}

/** Trozado de un producto en cortes: se carga y queda la lista de los anteriores. */
export function PanelDespiece({ stock, despieces, puedeCargar, puedeBorrar }: { stock: StockDeProducto[]; despieces: Despiece[]; puedeCargar: boolean; puedeBorrar: boolean }) {
  const { pendiente, error, correr } = useAccion();
  const unidadDe = (nombre: string) => stock.find((p) => p.nombre.toLowerCase() === nombre.toLowerCase())?.unidad;
  const lista = [...despieces].reverse().sort((a, b) => b.fecha.localeCompare(a.fecha));

  return (
    <div className="space-y-6">
      {puedeCargar && <FormDespiece stock={stock} />}
      {error && <p className="text-sm text-red-700">{error}</p>}
      {lista.length === 0 ? (
        <Vacio icono={<SlidersIcon className="h-6 w-6" />}>Todavía no hay despieces cargados.</Vacio>
      ) : (
        <ul className={`divide-y divide-brand-border rounded-lg border border-brand-border bg-white ${pendiente ? "opacity-60" : ""}`}>
          {lista.map((d) => (
            <li key={d.id} className="flex items-start gap-3 px-4 py-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-slate-900">
                  {fechaAR(d.fecha)} · {conUnidad(d.cantidad, unidadDe(d.producto))} {d.producto}
                </p>
                <p className="text-slate-600">{d.cortes.map((c) => `${conUnidad(c.cantidad, unidadDe(c.producto))} ${c.producto}`).join(" · ")}</p>
                {d.nota && <p className="text-xs text-slate-500">{d.nota}</p>}
              </div>
              {puedeBorrar && (
                <button
                  type="button"
                  disabled={pendiente}
                  onClick={() => window.confirm("¿Eliminar este despiece? El stock vuelve a como estaba.") && correr(() => eliminarDespiece(d.id))}
                  aria-label="Eliminar despiece"
                  className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700"
                >
                  <TrashIcon className="h-4 w-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
