"use client";

import { useState, type FormEvent } from "react";
import { abrirCaja, cerrarCaja, eliminarMovimientoCaja, registrarMovimientoCaja } from "@/app/acciones";
import { Autor, Campo, Vacio } from "@/components/clientes/comunes";
import { useAccion } from "@/components/comun/useAccion";
import { HistoryIcon, TrashIcon } from "@/components/layout/icons";
import { CampoNumero } from "@/components/ui/CampoNumero";
import { useNotificaciones } from "@/components/ui/Notificaciones";
import { momentoAR, type Caja, type CajaMovimiento, type ResumenCaja } from "@/lib/caja";
import { aCampo, aNumero, BOTON, BOTON_SECUNDARIO, CAMPO, pesos } from "@/lib/formato";
import { esMedioPago, etiquetaMedio, redondear } from "@/lib/tipos";

const BLOQUE = "rounded-2xl border border-brand-border bg-white p-5";
const TITULO = "mb-3 text-base font-bold text-brand";

const textoDiferencia = (d: number) => (d === 0 ? "Justo" : `${d > 0 ? "Sobran" : "Faltan"} ${pesos(Math.abs(d))}`);

function Error({ children }: { children: string }) {
  return children ? (
    <p role="alert" className="text-sm font-medium text-red-700">
      {children}
    </p>
  ) : null;
}

function Fila({ label, valor, signo = "" }: { label: string; valor: number; signo?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 text-sm">
      <span className="text-[#9ca3af]">{label}</span>
      <span className="tabular-nums">
        {signo}
        {pesos(valor)}
      </span>
    </div>
  );
}

/** Mismo estilo que el visor de la venta: lo que tendría que haber en el cajón, siempre a la vista. */
function VisorCaja({ fondo, resumen, esperado, contado }: { fondo: number; resumen: ResumenCaja; esperado: number; contado: number | null }) {
  const diferencia = contado === null ? 0 : redondear(contado - esperado);
  return (
    <div aria-live="polite" className="space-y-1 rounded-2xl bg-[#0b0f14] p-5 text-[#e5e7eb] shadow-lg ring-1 ring-black/20">
      <Fila label="Fondo inicial" valor={fondo} />
      <Fila label="Cobrado en efectivo" valor={resumen.efectivo} signo="+ " />
      <Fila label="Ingresos" valor={resumen.ingresos} signo="+ " />
      <Fila label="Retiros" valor={resumen.retiros} signo="- " />
      <Fila label="Pagos y gastos en efectivo" valor={resumen.pagos ?? 0} signo="- " />
      <div className="!mt-3 flex flex-wrap items-baseline justify-between gap-x-4 border-t border-[#ffffff1f] pt-3 text-[#4ade80]">
        <span className="text-sm font-semibold uppercase tracking-wide">Tiene que haber</span>
        <span className="text-3xl font-bold tabular-nums">{pesos(esperado)}</span>
      </div>
      {contado !== null && (
        <div className="!mt-3 border-t border-[#ffffff1f] pt-3">
          <Fila label="Contaste" valor={contado} />
          <p className={`mt-1 text-right text-2xl font-bold tabular-nums ${diferencia < 0 ? "text-[#f87171]" : "text-[#facc15]"}`}>{textoDiferencia(diferencia)}</p>
        </div>
      )}
    </div>
  );
}

function FormAbrir({ ultima }: { ultima: Caja | undefined }) {
  const [fondo, setFondo] = useState("");
  const { pendiente, error, setError, correr } = useAccion();

  function enviar(e: FormEvent) {
    e.preventDefault();
    const monto = aNumero(fondo);
    if (!(monto >= 0)) return setError("Ingresá con cuánta plata abrís (puede ser 0).");
    correr(() => abrirCaja(monto), undefined, "Caja abierta");
  }

  return (
    <form onSubmit={enviar} className={`${BLOQUE} max-w-md space-y-4`}>
      <h2 className={TITULO}>Abrir caja</h2>
      <Campo label="¿Con cuánta plata arrancás?">
        <CampoNumero value={fondo} onChange={setFondo} placeholder="0" className="!text-lg !font-semibold" />
      </Campo>
      {ultima && ultima.contado !== null && (
        <button type="button" onClick={() => setFondo(aCampo(ultima.contado!))} className="text-sm font-semibold text-brand hover:underline">
          Usar lo contado en el último cierre ({pesos(ultima.contado)})
        </button>
      )}
      <Error>{error}</Error>
      <button type="submit" disabled={pendiente} className={`${BOTON} w-full !py-3 !text-base disabled:opacity-60`}>
        {pendiente ? "Abriendo..." : "Abrir caja"}
      </button>
    </form>
  );
}

function FormMovimiento() {
  const [tipo, setTipo] = useState<CajaMovimiento["tipo"]>("retiro");
  const [importe, setImporte] = useState("");
  const [motivo, setMotivo] = useState("");
  const { pendiente, error, setError, correr } = useAccion();

  function enviar(e: FormEvent) {
    e.preventDefault();
    const monto = aNumero(importe);
    if (!(monto > 0)) return setError("Ingresá el importe.");
    if (!motivo.trim()) return setError("Escribí el motivo.");
    correr(
      () => registrarMovimientoCaja({ tipo, importe: monto, motivo }),
      () => {
        setImporte("");
        setMotivo("");
      },
      tipo === "retiro" ? "Retiro registrado" : "Ingreso registrado",
    );
  }

  return (
    <form onSubmit={enviar} className={`${BLOQUE} space-y-4`}>
      <h2 className={TITULO}>Sacar o poner plata</h2>
      <div className="flex gap-2">
        {(["retiro", "ingreso"] as const).map((t) => (
          <button key={t} type="button" aria-pressed={tipo === t} onClick={() => setTipo(t)} className={tipo === t ? BOTON : BOTON_SECUNDARIO}>
            {t === "retiro" ? "Retiro" : "Ingreso"}
          </button>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
        <Campo label="Importe">
          <CampoNumero value={importe} onChange={setImporte} />
        </Campo>
        <Campo label="Motivo">
          <input className={CAMPO} value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={120} placeholder={tipo === "retiro" ? "Pago a proveedor, flete, retiro…" : "Cambio, aporte…"} />
        </Campo>
      </div>
      <Error>{error}</Error>
      <button type="submit" disabled={pendiente} className={`${BOTON} disabled:opacity-60`}>
        {pendiente ? "Guardando..." : "Registrar"}
      </button>
      <p className="text-xs text-slate-500">Los gastos y pagos a proveedores no se descuentan solos. Si la plata salió del cajón, cargala también como retiro.</p>
    </form>
  );
}

function Medios({ medios }: { medios: ResumenCaja["medios"] }) {
  if (!medios.length) return <p className="text-sm text-slate-500">Todavía no hay cobros en este turno.</p>;
  return (
    <ul className="space-y-1.5 text-sm">
      {medios.map((m) => (
        <li key={m.id} className="flex justify-between gap-4">
          <span className="text-slate-600">{etiquetaMedio(esMedioPago(m.id) ? m.id : null)}</span>
          <span className="font-semibold tabular-nums text-slate-900">{pesos(m.total)}</span>
        </li>
      ))}
    </ul>
  );
}

function Movimientos({ lista, puedeBorrar }: { lista: CajaMovimiento[]; puedeBorrar: boolean }) {
  const { confirmar } = useNotificaciones();
  const { pendiente, correr } = useAccion();
  if (!lista.length) return <p className="text-sm text-slate-500">Sin ingresos ni retiros.</p>;
  return (
    <ul className="divide-y divide-brand-border text-sm">
      {lista.map((m) => (
        <li key={m.id} className="flex items-center gap-3 py-2">
          <span className="min-w-0 flex-1">
            <span className="block break-words font-medium text-slate-900">{m.motivo}</span>
            <span className="text-xs text-slate-500">
              {momentoAR(m.creadoEn)} · <Autor email={m.creadoPor} />
            </span>
          </span>
          <span className={`whitespace-nowrap font-semibold tabular-nums ${m.tipo === "retiro" ? "text-red-700" : "text-emerald-700"}`}>
            {m.tipo === "retiro" ? "- " : "+ "}
            {pesos(m.importe)}
          </span>
          {puedeBorrar && (
            <button
              type="button"
              disabled={pendiente}
              aria-label={`Eliminar ${m.motivo}`}
              onClick={async () => {
                if (await confirmar({ titulo: "¿Eliminar este movimiento?", mensaje: `${m.motivo} · ${pesos(m.importe)}. No se puede deshacer.`, confirmar: "Eliminar", peligro: true })) correr(() => eliminarMovimientoCaja(m.id));
              }}
              className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700"
            >
              <TrashIcon className="h-4 w-4" />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

type Turno = { caja: Caja; resumen: ResumenCaja; esperado: number };

function TurnoAbierto({ turno, movimientos, puedeCargar, puedeBorrar }: { turno: Turno; movimientos: CajaMovimiento[]; puedeCargar: boolean; puedeBorrar: boolean }) {
  const { caja, resumen, esperado } = turno;
  const [contado, setContado] = useState("");
  const [nota, setNota] = useState("");
  const { confirmar } = useNotificaciones();
  const { pendiente, error, setError, correr } = useAccion();
  const monto = aNumero(contado);
  const hayConteo = monto >= 0;

  async function cerrar(e: FormEvent) {
    e.preventDefault();
    if (!hayConteo) return setError("Contá la plata del cajón e ingresá el total.");
    const ok = await confirmar({ titulo: "¿Cerrar la caja?", mensaje: `${textoDiferencia(redondear(monto - esperado))}. Una caja cerrada no se puede modificar.`, confirmar: "Cerrar caja" });
    if (ok) correr(() => cerrarCaja({ id: caja.id, contado: monto, esperadoVisto: esperado, nota }), undefined, "Caja cerrada");
  }

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[1fr_23rem]">
      <div className="space-y-4 xl:order-2">
        <VisorCaja fondo={caja.fondo} resumen={resumen} esperado={esperado} contado={hayConteo ? monto : null} />
        {puedeCargar && (
          <form onSubmit={cerrar} className={`${BLOQUE} space-y-4`}>
            <h2 className={TITULO}>Cerrar caja</h2>
            <Campo label="¿Cuánta plata hay en el cajón?">
              <CampoNumero value={contado} onChange={setContado} placeholder="Contala y anotá el total" className="!text-lg !font-semibold" />
            </Campo>
            <Campo label="Nota (opcional)">
              <input className={CAMPO} value={nota} onChange={(e) => setNota(e.target.value)} maxLength={300} />
            </Campo>
            <Error>{error}</Error>
            <button type="submit" disabled={pendiente} className={`${BOTON} w-full !py-3 !text-base disabled:opacity-60`}>
              {pendiente ? "Cerrando..." : "Cerrar caja"}
            </button>
          </form>
        )}
      </div>
      <div className="space-y-5">
        {puedeCargar && <FormMovimiento />}
        <section className={BLOQUE}>
          <h2 className={TITULO}>Cobrado en el turno</h2>
          <Medios medios={resumen.medios} />
        </section>
        <section className={BLOQUE}>
          <h2 className={TITULO}>Ingresos y retiros</h2>
          <Movimientos lista={movimientos.filter((m) => m.cajaId === caja.id)} puedeBorrar={puedeBorrar} />
        </section>
      </div>
    </div>
  );
}

function Cierre({ caja, movimientos }: { caja: Caja; movimientos: CajaMovimiento[] }) {
  const diferencia = redondear((caja.contado ?? 0) - (caja.esperado ?? 0));
  return (
    <details className="rounded-xl border border-brand-border bg-white">
      <summary className="flex cursor-pointer flex-wrap items-baseline gap-x-4 gap-y-1 px-4 py-3 text-sm">
        <span className="w-full text-slate-800 sm:w-auto sm:flex-1">
          {momentoAR(caja.abiertaEn)} a {momentoAR(caja.cerradaEn!)}
        </span>
        <span className="font-semibold tabular-nums text-slate-900">{pesos(caja.contado ?? 0)}</span>
        <span className={`font-semibold tabular-nums ${diferencia < 0 ? "text-red-700" : diferencia > 0 ? "text-amber-700" : "text-emerald-700"}`}>{textoDiferencia(diferencia)}</span>
      </summary>
      <div className="grid gap-5 border-t border-brand-border p-4 md:grid-cols-2">
        {caja.resumen && <VisorCaja fondo={caja.fondo} resumen={caja.resumen} esperado={caja.esperado ?? 0} contado={caja.contado} />}
        <div className="space-y-4">
          <div>
            <h3 className="mb-2 text-sm font-bold text-brand">Cobrado en el turno</h3>
            <Medios medios={caja.resumen?.medios ?? []} />
          </div>
          <div>
            <h3 className="mb-1 text-sm font-bold text-brand">Ingresos y retiros</h3>
            <Movimientos lista={movimientos.filter((m) => m.cajaId === caja.id)} puedeBorrar={false} />
          </div>
          <p className="text-xs text-slate-500">
            Abrió <Autor email={caja.abiertaPor} /> · Cerró <Autor email={caja.cerradaPor} />
          </p>
          {caja.nota && <p className="break-words text-sm text-slate-600">{caja.nota}</p>}
        </div>
      </div>
    </details>
  );
}

/** Caja por turnos: abrir, mover plata, contar y cerrar, con el historial de cierres abajo. */
export function CajaPanel({
  turno,
  movimientos,
  cerradas,
  puedeCargar,
  puedeBorrar,
}: {
  turno: Turno | null;
  movimientos: CajaMovimiento[];
  cerradas: Caja[];
  puedeCargar: boolean;
  puedeBorrar: boolean;
}) {
  const [cuantas, setCuantas] = useState(10);
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="text-2xl font-bold text-brand">Caja</h1>
      <p className="mb-6 text-sm text-slate-500">
        {turno ? (
          <>
            Abierta el {momentoAR(turno.caja.abiertaEn)} por <Autor email={turno.caja.abiertaPor} />
          </>
        ) : (
          "Cerrada. Al abrirla, los cobros empiezan a sumarse al turno."
        )}
      </p>
      {turno ? (
        <TurnoAbierto key={turno.caja.id} turno={turno} movimientos={movimientos} puedeCargar={puedeCargar} puedeBorrar={puedeBorrar} />
      ) : (
        puedeCargar && <FormAbrir ultima={cerradas[0]} />
      )}

      <h2 className="mb-3 mt-8 text-lg font-bold text-brand">Cierres anteriores</h2>
      {cerradas.length === 0 ? (
        <Vacio icono={<HistoryIcon className="h-6 w-6" />}>Todavía no hay cierres.</Vacio>
      ) : (
        <div className="space-y-2">
          {cerradas.slice(0, cuantas).map((c) => (
            <Cierre key={c.id} caja={c} movimientos={movimientos} />
          ))}
          {cerradas.length > cuantas && (
            <button type="button" onClick={() => setCuantas(cuantas + 20)} className={BOTON_SECUNDARIO}>
              Ver más
            </button>
          )}
        </div>
      )}
    </div>
  );
}
