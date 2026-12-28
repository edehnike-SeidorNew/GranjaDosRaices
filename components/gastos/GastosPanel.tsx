"use client";

import { useState, type FormEvent } from "react";
import { eliminarGasto, registrarGasto } from "@/app/acciones";
import { Autor, Campo, FiltroPeriodo, Tarjeta, Vacio } from "@/components/clientes/comunes";
import { BotonesPdf } from "@/components/comun/BotonesPdf";
import { useAccion } from "@/components/comun/useAccion";
import { useFiltroPeriodo } from "@/components/comun/useFiltroPeriodo";
import { CardLateral } from "@/components/layout/CardLateral";
import { HistoryIcon, TrashIcon, WalletIcon } from "@/components/layout/icons";
import { PanelOpciones, type OpcionPanel } from "@/components/layout/PanelOpciones";
import { CampoNumero } from "@/components/ui/CampoNumero";
import { DateField } from "@/components/ui/DateField";
import { Select } from "@/components/ui/Select";
import { aNumero, BOTON, BOTON_SECUNDARIO, CAMPO, describirRango, enPeriodo, fechaAR, hoyISO, pesos } from "@/lib/formato";
import { etiquetaMedio, MEDIOS_PAGO, redondear, RUBROS_GASTO, type Gasto, type MedioPago } from "@/lib/tipos";

type VistaId = "resumen" | "gasto" | "historial";

const OPCIONES: (OpcionPanel<VistaId> & { titulo: string; requiereCargar: boolean })[] = [
  { id: "resumen", label: "Gastos por rubro", titulo: "Gastos", Icon: WalletIcon, requiereCargar: false },
  { id: "gasto", label: "Registrar gasto", titulo: "Registrar gasto", Icon: WalletIcon, requiereCargar: true },
  { id: "historial", label: "Historial de gastos", titulo: "Historial de gastos", Icon: HistoryIcon, requiereCargar: false },
];

const NUEVO_RUBRO = "__nuevo";
const TD = "px-4 py-3";

/** "2026-11" -> "Noviembre 2026". */
function mesAR(clave: string): string {
  const [anio, mes] = clave.split("-").map(Number);
  const texto = new Date(anio, mes - 1, 1).toLocaleDateString("es-AR", { month: "long", year: "numeric" });
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function FormGasto({ rubros, onListo }: { rubros: string[]; onListo: () => void }) {
  // Se elige de la lista; "__nuevo" muestra un campo para escribir uno nuevo (se da de alta con el gasto).
  const [eleccion, setEleccion] = useState("");
  const [nuevo, setNuevo] = useState("");
  const rubro = eleccion === NUEVO_RUBRO ? nuevo : eleccion;
  const [fecha, setFecha] = useState(hoyISO);
  const [importe, setImporte] = useState("");
  const [nota, setNota] = useState("");
  const [medioPago, setMedioPago] = useState<MedioPago>("efectivo");
  const { pendiente, error, setError, correr } = useAccion();

  const monto = aNumero(importe) || 0;

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (!rubro.trim()) return setError(eleccion === NUEVO_RUBRO ? "Escribí el nombre del rubro nuevo." : "Elegí el rubro del gasto.");
    if (!(monto > 0)) return setError("Ingresá el importe del gasto.");
    correr(() => registrarGasto({ fecha, rubro, importe: monto, medioPago, nota }), onListo);
  }

  return (
    <form onSubmit={enviar} className="rounded-lg border border-brand-border bg-white p-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo label="Rubro">
          <Select
            value={eleccion}
            onChange={setEleccion}
            opciones={[{ value: "", label: "Elegí un rubro" }, ...rubros.map((r) => ({ value: r, label: r })), { value: NUEVO_RUBRO, label: "+ Agregar nuevo rubro" }]}
            ariaLabel="Rubro"
          />
          {eleccion === NUEVO_RUBRO && (
            <input
              className={`${CAMPO} mt-2`}
              value={nuevo}
              onChange={(e) => setNuevo(e.target.value)}
              placeholder="Nombre del rubro nuevo"
              aria-label="Nombre del rubro nuevo"
              autoFocus
            />
          )}
        </Campo>
        <Campo label="Fecha">
          <DateField value={fecha} onChange={setFecha} />
        </Campo>
        <Campo label="Importe">
          <CampoNumero value={importe} onChange={setImporte} />
        </Campo>
        <Campo label="Cómo se pagó">
          <Select value={medioPago} onChange={(v) => setMedioPago(v as MedioPago)} opciones={MEDIOS_PAGO.map((m) => ({ value: m.id, label: m.label }))} ariaLabel="Cómo se pagó" />
        </Campo>
        <Campo label="Detalle (opcional)">
          <input className={CAMPO} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Factura, proveedor, período…" maxLength={200} />
        </Campo>
      </div>

      {error && <p className="mt-4 text-sm text-red-700">{error}</p>}

      <div className="mt-5 flex flex-wrap gap-3">
        <button type="submit" disabled={pendiente} className={`${BOTON} disabled:opacity-60`}>
          {pendiente ? "Guardando..." : "Guardar gasto"}
        </button>
        <button type="button" onClick={onListo} className={BOTON_SECUNDARIO}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

/** Gastos de la empresa por rubro: total del período, por rubro y por mes. */
export function GastosPanel({ gastos, puedeCargar, puedeBorrar }: { gastos: Gasto[]; puedeCargar: boolean; puedeBorrar: boolean }) {
  const [vista, setVista] = useState<VistaId>("resumen");
  const [rubroElegido, setRubroElegido] = useState("");
  const { periodo, fecha, fechaHasta, setPeriodo, setFecha, setFechaHasta, desde, hasta } = useFiltroPeriodo("mes");
  const { pendiente, error, correr } = useAccion();

  const opciones = OPCIONES.filter((o) => puedeCargar || !o.requiereCargar);
  const actual = opciones.find((o) => o.id === vista) ?? opciones[0];

  const delPeriodo = gastos.filter((g) => enPeriodo(g.fecha, desde, hasta));
  const total = redondear(delPeriodo.reduce((t, g) => t + g.importe, 0));

  const porRubro = new Map<string, number>();
  for (const g of delPeriodo) porRubro.set(g.rubro, redondear((porRubro.get(g.rubro) ?? 0) + g.importe));
  const rubrosOrdenados = [...porRubro.entries()].sort((a, b) => b[1] - a[1]);

  const porMes = new Map<string, number>();
  for (const g of gastos) porMes.set(g.fecha.slice(0, 7), redondear((porMes.get(g.fecha.slice(0, 7)) ?? 0) + g.importe));
  const meses = [...porMes.entries()].sort((a, b) => b[0].localeCompare(a[0]));

  // Rubros ya usados primero, después los sugeridos.
  const usados = [...new Set(gastos.map((g) => g.rubro))].sort((a, b) => a.localeCompare(b, "es"));
  const sugeridos = [...usados, ...RUBROS_GASTO.filter((r) => !usados.some((u) => u.toLowerCase() === r.toLowerCase()))];

  // Qué PDF corresponde a la vista (con el mismo período y rubro que se están viendo).
  const pdfTipo = vista === "resumen" ? "gastos-resumen" : vista === "historial" ? "gastos-historial" : null;
  const consultaPdf = `periodo=${periodo}&fecha=${fecha}&hasta=${fechaHasta}${vista === "historial" && rubroElegido ? `&rubro=${encodeURIComponent(rubroElegido)}` : ""}`;

  const historial = delPeriodo
    .filter((g) => !rubroElegido || g.rubro === rubroElegido)
    .sort((a, b) => b.fecha.localeCompare(a.fecha));

  const filtro = (
    <div className="mb-5">
      <FiltroPeriodo periodo={periodo} onChange={setPeriodo} fecha={fecha} onFecha={setFecha} fechaHasta={fechaHasta} onFechaHasta={setFechaHasta} />
      <p className="mt-2 text-sm text-slate-500">{desde ? describirRango(desde, hasta).replace(/^./, (c) => c.toUpperCase()) : "Todo el historial"}</p>
    </div>
  );

  return (
    <div className="flex flex-col gap-6 xl:flex-row xl:items-start">
      <PanelOpciones titulo="Gastos" opciones={opciones} seleccion={vista} onSelect={setVista} fija={false} desplazamiento="xl:mt-14">
        <CardLateral titulo="Para qué sirve">
          <p className="text-sm text-slate-600">Documentar mes a mes en qué se gasta: luz, combustible y los rubros que se definan.</p>
        </CardLateral>
      </PanelOpciones>

      <div className="min-w-0 flex-1">
        <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          <h1 className="text-2xl font-bold text-brand">{actual.titulo}</h1>
          {pdfTipo && <BotonesPdf tipo={pdfTipo} consulta={consultaPdf} className="ml-auto" />}
        </div>

        {vista === "resumen" && (
          <>
            {filtro}
            <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Tarjeta titulo="Total gastado" valor={pesos(total)} nota={`${delPeriodo.length} ${delPeriodo.length === 1 ? "gasto" : "gastos"} en el período`} destacada />
              <Tarjeta
                titulo="Rubro más alto"
                valor={rubrosOrdenados[0]?.[0] ?? "—"}
                nota={rubrosOrdenados[0] ? pesos(rubrosOrdenados[0][1]) : "Sin gastos en el período"}
              />
            </div>

            {rubrosOrdenados.length === 0 ? (
              <Vacio icono={<WalletIcon className="h-6 w-6" />}>No hay gastos en este período.{puedeCargar ? " Cargá el primero desde «Registrar gasto»." : ""}</Vacio>
            ) : (
              <section className="overflow-hidden rounded-lg border border-brand-border bg-white">
                <table className="tabla-cards w-full text-left text-sm">
                  <thead className="bg-brand-soft text-xs uppercase tracking-wide text-brand">
                    <tr>
                      <th className={`${TD} font-semibold`}>Rubro</th>
                      <th className={`${TD} text-right font-semibold`}>Total</th>
                      <th className={`${TD} text-right font-semibold`}>% del total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-brand-border">
                    {rubrosOrdenados.map(([rubro, importe]) => (
                      <tr
                        key={rubro}
                        tabIndex={0}
                        onClick={() => {
                          setRubroElegido(rubro);
                          setVista("historial");
                        }}
                        className="cursor-pointer hover:bg-brand-soft/60 focus:bg-brand-soft/60 focus:outline-none"
                      >
                        <td className={`${TD} titulo font-semibold text-slate-900`}>{rubro}</td>
                        <td data-label="Total" className={`${TD} text-right font-semibold tabular-nums text-slate-900`}>{pesos(importe)}</td>
                        <td data-label="% del total" className={`${TD} text-right tabular-nums text-slate-600`}>{total ? `${Math.round((importe / total) * 100)} %` : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            )}

            {meses.length > 0 && (
              <>
                <h2 className="mb-3 mt-8 text-lg font-bold text-brand">Total de gastos por mes</h2>
                <section className="overflow-hidden rounded-lg border border-brand-border bg-white">
                  <table className="tabla-cards w-full text-left text-sm">
                    <tbody className="divide-y divide-brand-border">
                      {meses.map(([mes, importe]) => (
                        <tr key={mes}>
                          <td className={`${TD} titulo text-slate-800`}>{mesAR(mes)}</td>
                          <td data-label="Total" className={`${TD} text-right font-semibold tabular-nums text-slate-900`}>{pesos(importe)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
              </>
            )}
          </>
        )}

        {vista === "gasto" && <FormGasto rubros={sugeridos} onListo={() => setVista("resumen")} />}

        {vista === "historial" && (
          <>
            {filtro}
            <div className="mb-4 max-w-xs">
              <Campo label="Rubro">
                <Select value={rubroElegido} onChange={setRubroElegido} opciones={[{ value: "", label: "Todos" }, ...usados.map((r) => ({ value: r, label: r }))]} ariaLabel="Rubro" />
              </Campo>
            </div>
            {error && <p className="mb-3 text-sm text-red-700">{error}</p>}
            {historial.length === 0 ? (
              <Vacio icono={<HistoryIcon className="h-6 w-6" />}>No hay gastos para mostrar.</Vacio>
            ) : (
              <section className={`overflow-hidden rounded-lg border border-brand-border bg-white ${pendiente ? "opacity-60" : ""}`}>
                <div className="overflow-x-auto">
                  <table className="tabla-cards w-full min-w-[640px] text-left text-sm">
                    <thead className="bg-brand-soft text-xs uppercase tracking-wide text-brand">
                      <tr>
                        <th className={`${TD} font-semibold`}>Fecha</th>
                        <th className={`${TD} font-semibold`}>Rubro</th>
                        <th className={`${TD} font-semibold`}>Detalle</th>
                        <th className={`${TD} text-right font-semibold`}>Importe</th>
                        <th className={`${TD} font-semibold`}>Cargó</th>
                        <th className="w-10" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-brand-border">
                      {historial.map((g) => (
                        <tr key={g.id}>
                          <td className={`${TD} titulo whitespace-nowrap text-slate-800`}>{fechaAR(g.fecha)}</td>
                          <td data-label="Rubro" className={`${TD} font-medium text-slate-900`}>{g.rubro}</td>
                          <td data-label="Detalle" className={`${TD} text-slate-600`}>{g.nota || "—"}<span className="block text-xs text-slate-500">{etiquetaMedio(g.medioPago)}</span></td>
                          <td data-label="Importe" className={`${TD} text-right font-semibold tabular-nums text-slate-900`}>{pesos(g.importe)}</td>
                          <td data-label="Cargó" className={`${TD} text-xs text-slate-500`}>
                            <Autor email={g.creadoPor} />
                          </td>
                          <td className="acciones pr-2 text-right">
                            {puedeBorrar && (
                              <button
                                type="button"
                                disabled={pendiente}
                                onClick={() => window.confirm("¿Eliminar este gasto?") && correr(() => eliminarGasto(g.id))}
                                aria-label="Eliminar gasto"
                                className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700"
                              >
                                <TrashIcon className="h-4 w-4" />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
