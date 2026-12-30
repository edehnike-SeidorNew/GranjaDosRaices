"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { registrarVentaMostrador } from "@/app/acciones";
import { TotalACobrar, totalACobrar, type AjusteDeTotal } from "@/components/ventas/TotalACobrar";
import { useAccion } from "@/components/comun/useAccion";
import { Campo, SelectorMedio } from "@/components/clientes/comunes";
import { PlusIcon, TrashIcon } from "@/components/layout/icons";
import { CampoNumero } from "@/components/ui/CampoNumero";
import { DateField } from "@/components/ui/DateField";
import { SelectorProducto } from "@/components/ui/SelectorProducto";
import { aCampo, aNumero, BOTON, BOTON_SECUNDARIO, CAMPO, hoyISO, pesos } from "@/lib/formato";
import { conUnidad, datosDeUnidad, unidadSugerida } from "@/lib/unidades";
import { etiquetaMedio, MEDIOS_PAGO, redondear, type MedioPago, type StockDeProducto } from "@/lib/tipos";

type Renglon = { detalle: string; cantidad: string; precio: string };
const RENGLON_VACIO: Renglon = { detalle: "", cantidad: "", precio: "" };
const subtotal = (r: Renglon) => redondear((aNumero(r.cantidad) || 0) * (aNumero(r.precio) || 0));

/**
 * Venta de mostrador: se eligen los productos y cuánto se lleva, el total sale solo con el precio de lista y se cobra
 * en el momento. Se guarda como venta + cobro del cliente "MOSTRADOR" (ver registrarVentaMostrador).
 */
export type UltimaVenta = { total: number; medio: MedioPago | null; detalle: string; vuelto: number | null };

export function VentaMostrador({ stock, ultima }: { stock: StockDeProducto[]; ultima: UltimaVenta | null }) {
  const [fecha, setFecha] = useState(hoyISO);
  const [comprobante, setComprobante] = useState("");
  const [renglones, setRenglones] = useState<Renglon[]>([RENGLON_VACIO]);
  const [medio, setMedio] = useState<MedioPago>("efectivo");
  const [recibido, setRecibido] = useState("");
  const [ajuste, setAjuste] = useState<AjusteDeTotal>(null);
  const [hecha, setHecha] = useState<UltimaVenta | null>(null);
  // La recién cobrada (con su vuelto) o, al volver a entrar, la última guardada.
  const cobrada = hecha ?? ultima;
  const { pendiente, error, setError, correr } = useAccion();
  const formulario = useRef<HTMLFormElement>(null);

  // Atajos de caja: F2 cobra y F4 empieza otra venta.
  useEffect(() => {
    function alApretar(e: KeyboardEvent) {
      if (e.key !== "F2" && e.key !== "F4") return;
      e.preventDefault();
      if (e.repeat) return; // dejar la tecla apretada no cobra dos veces
      if (e.key === "F4") nueva();
      else if (!pendiente) formulario.current?.requestSubmit();
    }
    window.addEventListener("keydown", alApretar);
    return () => window.removeEventListener("keydown", alApretar);
  });

  const calculado = redondear(renglones.reduce((suma, r) => suma + subtotal(r), 0));
  const total = totalACobrar(calculado, ajuste); // lo que se cobra de verdad
  const producto = (nombre: string) => stock.find((s) => s.nombre.toLowerCase() === nombre.trim().toLowerCase());
  const paga = aNumero(recibido);
  const vuelto = medio === "efectivo" && paga > 0 ? redondear(paga - total) : null;
  // Botones rápidos de "con cuánto paga": billetes redondos por encima del total.
  const sugeridos = [...new Set([1000, 10000, 20000, 50000].map((b) => Math.ceil(total / b) * b))].filter((n) => n > total);

  function cambiar(indice: number, campo: keyof Renglon, valor: string) {
    setRenglones((rs) =>
      rs.map((r, i) => {
        if (i !== indice) return r;
        const nuevo = { ...r, [campo]: valor };
        // Al elegir un producto sugiere su precio de lista (si no habían escrito otro precio).
        if (campo === "detalle") {
          const lista = producto(valor)?.precio;
          const anterior = producto(r.detalle)?.precio;
          if (lista && (!r.precio || (anterior && r.precio === aCampo(anterior)))) nuevo.precio = aCampo(lista);
        }
        return nuevo;
      }),
    );
  }

  function nueva() {
    setRenglones([RENGLON_VACIO]);
    setRecibido("");
    setAjuste(null);
    setComprobante("");
    setError("");
  }

  function cobrar(e: FormEvent) {
    e.preventDefault();
    const items = renglones
      .filter((r) => r.detalle.trim() || r.cantidad || r.precio)
      .map((r) => ({ detalle: r.detalle.trim(), kilos: aNumero(r.cantidad), precio: aNumero(r.precio) }));
    if (!fecha) return setError("Elegí la fecha.");
    if (items.length === 0) return setError("Cargá al menos un producto.");
    if (items.some((i) => !i.detalle || !(i.kilos > 0) || !(i.precio > 0))) return setError("Cada producto necesita cantidad y precio.");
    if (!(total > 0)) return setError("El total a cobrar tiene que ser mayor a cero.");
    correr(
      () => registrarVentaMostrador({ fecha, comprobante, items, medioPago: medio, cobrado: total }),
      (dato) => {
        const detalle = items.map((i) => `${conUnidad(i.kilos, producto(i.detalle)?.unidad ?? unidadSugerida(i.detalle))} ${i.detalle}`).join(" · ");
        setHecha({ total: dato.total, medio, detalle, vuelto });
        nueva(); // queda todo listo para la siguiente
      },
    );
  }

  return (
    <div className="flex min-h-[calc(100dvh-10rem)] flex-col">
    <form
      ref={formulario}
      onSubmit={cobrar}
      className="grid gap-4 pb-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)_15rem]"
    >
      {/* Columna 1: qué se lleva. */}
      <div className="rounded-2xl border border-brand-border bg-white p-5 lg:row-span-2 xl:row-span-1">
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo label="Fecha">
            <DateField value={fecha} onChange={setFecha} />
          </Campo>
          <Campo label="N° de remito (opcional)">
            <input className={CAMPO} value={comprobante} onChange={(e) => setComprobante(e.target.value)} inputMode="numeric" />
          </Campo>
        </div>

        <h2 className="mb-2 mt-6 text-sm font-semibold text-brand">Productos</h2>
        <div className="space-y-3">
          {renglones.map((r, i) => {
            const p = r.detalle.trim() ? producto(r.detalle) : undefined;
            const u = datosDeUnidad(p?.unidad ?? unidadSugerida(r.detalle));
            return (
              <div key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_2.5rem] items-end gap-3 rounded-xl border border-brand-border bg-slate-50 p-3">
                <Campo label="Producto" className="col-span-full">
                  <SelectorProducto
                    value={r.detalle}
                    onChange={(valor) => cambiar(i, "detalle", valor)}
                    productos={stock.map((s) => ({ nombre: s.nombre, categoria: s.categoria, precio: s.precio }))}
                    placeholder="Elegí o buscá un producto"
                    ariaLabel="Producto"
                  />
                </Campo>
                <Campo label={u.cantidad}>
                  <CampoNumero value={r.cantidad} onChange={(valor) => cambiar(i, "cantidad", valor)} decimales={u.decimales} />
                </Campo>
                <Campo label={`Precio por ${u.por}`}>
                  <CampoNumero value={r.precio} onChange={(valor) => cambiar(i, "precio", valor)} />
                </Campo>
                <div className="min-w-0 text-sm">
                  <span className="mb-1 block font-medium text-slate-700">Subtotal</span>
                  <p className="truncate rounded-md bg-brand-soft px-3 py-2 text-right font-semibold tabular-nums text-slate-900">{pesos(subtotal(r))}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setRenglones((rs) => rs.filter((_, j) => j !== i))}
                  disabled={renglones.length === 1}
                  aria-label="Quitar producto"
                  className="flex h-[38px] items-center justify-center rounded-md text-slate-500 hover:bg-red-50 hover:text-red-700 disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-slate-500"
                >
                  <TrashIcon className="h-5 w-5" />
                </button>
                {p && p.desde !== null && (
                  <p className="col-span-full -mt-1 text-xs text-slate-500">Stock disponible: {conUnidad(p.stock, p.unidad)}</p>
                )}
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setRenglones((rs) => [...rs, RENGLON_VACIO])}
          className="mt-3 inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-semibold text-brand hover:bg-brand-soft"
        >
          <PlusIcon className="h-4 w-4" />
          Agregar producto
        </button>
      </div>

      {/* Columna 2: el "monitor" de la caja, siempre negro (también en el tema claro). */}
      <div aria-live="polite" className="flex flex-col rounded-2xl bg-[#0b0e14] p-6 tabular-nums shadow-lg">
        <dl className="space-y-1 text-base">
          <div className="flex justify-between gap-3">
            <dt className="text-[#9aa3b2]">Productos</dt>
            <dd className="text-[#e8ebf1]">{renglones.filter((r) => r.detalle.trim()).length}</dd>
          </div>
          {total !== calculado && (
            <div className="flex justify-between gap-3">
              <dt className="text-[#9aa3b2]">Calculado</dt>
              <dd className="text-[#9aa3b2] line-through">{pesos(calculado)}</dd>
            </div>
          )}
        </dl>
        <div className="my-3 flex flex-1 flex-col justify-center border-t border-[#232936] pt-3">
          <p className="text-base font-bold uppercase tracking-wide text-[#4ade80]">Total</p>
          <p className="break-all text-right text-5xl font-bold text-[#4ade80] 2xl:text-6xl">{pesos(total)}</p>
        </div>
        <div className="border-t border-[#232936] pt-3">
          <div className="flex justify-between gap-3 text-base">
            <span className="text-[#9aa3b2]">Paga con</span>
            <span className="text-[#e8ebf1]">{pesos(medio === "efectivo" && paga > 0 ? paga : 0)}</span>
          </div>
          <p className={`mt-2 text-sm font-bold uppercase tracking-wide ${vuelto !== null && vuelto < 0 ? "text-[#f87171]" : "text-[#facc15]"}`}>
            {vuelto !== null && vuelto < 0 ? "Falta" : "Vuelto"}
          </p>
          <p className={`break-all text-right text-4xl font-bold 2xl:text-5xl ${vuelto !== null && vuelto < 0 ? "text-[#f87171]" : "text-[#facc15]"}`}>
            {pesos(vuelto === null ? 0 : Math.abs(vuelto))}
          </p>
        </div>
      </div>

      {/* Columna 3: cómo paga. */}
      <div className="space-y-4 rounded-2xl border border-brand-border bg-white p-5 lg:col-start-2 xl:col-start-auto">
        <TotalACobrar calculado={calculado} ajuste={ajuste} onChange={setAjuste} />
        <SelectorMedio opciones={MEDIOS_PAGO} valor={medio} onChange={setMedio} />
        {medio === "efectivo" && (
          <div>
            <Campo label="¿Con cuánto paga?">
              <CampoNumero value={recibido} onChange={setRecibido} placeholder="Opcional" />
            </Campo>
            {total > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {[total, ...sugeridos].map((n, i) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setRecibido(aCampo(n))}
                    className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-700 ring-1 ring-brand-border hover:bg-brand-soft"
                  >
                    {i === 0 ? "Justo" : pesos(n)}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {error && <p className="text-sm text-red-700">{error}</p>}

        <button type="submit" disabled={pendiente} className={`${BOTON} w-full justify-center !py-3 disabled:opacity-60`}>
          {pendiente ? "Guardando..." : "Cobrar (F2)"}
        </button>
        <button type="button" onClick={nueva} className={`${BOTON_SECUNDARIO} w-full justify-center`}>
          Nueva venta (F4)
        </button>
      </div>
    </form>

      {/* La última venta queda siempre a la vista hasta que se cobra la siguiente. */}
      {cobrada && (
        <div role="status" className="sticky bottom-0 z-10 mt-auto flex flex-wrap items-center gap-x-6 gap-y-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-3 text-emerald-800 shadow-lg">
          <span className="text-xs font-semibold uppercase tracking-wide">Última venta cobrada</span>
          <span className="text-2xl font-bold tabular-nums">{pesos(cobrada.total)}</span>
          {cobrada.medio && <span className="text-sm font-medium">{etiquetaMedio(cobrada.medio)}</span>}
          {cobrada.vuelto !== null && cobrada.vuelto > 0 && <span className="text-sm font-semibold tabular-nums">Vuelto {pesos(cobrada.vuelto)}</span>}
          <span className="min-w-0 flex-1 truncate text-sm" title={cobrada.detalle}>
            {cobrada.detalle}
          </span>
          <Link href="/remitos" className={`${BOTON_SECUNDARIO} !py-1.5`}>
            Ver remitos
          </Link>
        </div>
      )}
    </div>
  );
}
