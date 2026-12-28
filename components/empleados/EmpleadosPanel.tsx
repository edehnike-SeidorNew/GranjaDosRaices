"use client";

import { useState, type FormEvent } from "react";
import { crearEmpleado, eliminarPagoEmpleado, registrarPagoEmpleado } from "@/app/acciones";
import { Autor, Campo, FiltroPeriodo, Tarjeta, Vacio } from "@/components/clientes/comunes";
import { BotonesPdf } from "@/components/comun/BotonesPdf";
import { useAccion } from "@/components/comun/useAccion";
import { useFiltroPeriodo } from "@/components/comun/useFiltroPeriodo";
import { CardLateral } from "@/components/layout/CardLateral";
import { CashIcon, HistoryIcon, IdIcon, PlusIcon, TrashIcon } from "@/components/layout/icons";
import { PanelOpciones, type OpcionPanel } from "@/components/layout/PanelOpciones";
import { CampoNumero } from "@/components/ui/CampoNumero";
import { DateField } from "@/components/ui/DateField";
import { Select } from "@/components/ui/Select";
import { aNumero, BOTON, BOTON_SECUNDARIO, CAMPO, describirRango, enPeriodo, fechaAR, hoyISO, pesos } from "@/lib/formato";
import { redondear, type Empleado, type PagoEmpleado, etiquetaMedio, MEDIOS_PAGO, type MedioPago } from "@/lib/tipos";

type VistaId = "resumen" | "lista" | "pago" | "historial";

const OPCIONES: (OpcionPanel<VistaId> & { titulo: string; requiereCargar: boolean })[] = [
  { id: "resumen", label: "Empleados", titulo: "Empleados", Icon: IdIcon, requiereCargar: false },
  { id: "lista", label: "Alta de empleados", titulo: "Alta de empleados", Icon: PlusIcon, requiereCargar: false },
  { id: "pago", label: "Registrar pago", titulo: "Registrar pago a empleado", Icon: CashIcon, requiereCargar: true },
  { id: "historial", label: "Pagos realizados", titulo: "Pagos realizados", Icon: HistoryIcon, requiereCargar: false },
];

const NUEVO_EMPLEADO = "__nuevo";
const TD = "px-4 py-3";

/** "2026-11" -> "Noviembre 2026". */
function mesAR(clave: string): string {
  const [anio, mes] = clave.split("-").map(Number);
  const texto = new Date(anio, mes - 1, 1).toLocaleDateString("es-AR", { month: "long", year: "numeric" });
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function NuevoEmpleado() {
  const [nombre, setNombre] = useState("");
  const [puesto, setPuesto] = useState("");
  const [cuil, setCuil] = useState("");
  const [telefono, setTelefono] = useState("");
  const { pendiente, error, setError, correr } = useAccion();

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (!nombre.trim()) return setError("Escribí el nombre del empleado.");
    correr(
      () => crearEmpleado({ nombre, puesto, cuil, telefono }),
      () => {
        setNombre("");
        setPuesto("");
        setCuil("");
        setTelefono("");
      },
    );
  }

  return (
    <form onSubmit={enviar} className="mb-4 rounded-lg border border-brand-border bg-white p-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Campo label="Nombre y apellido">
          <input className={CAMPO} value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej.: Juan Pérez" />
        </Campo>
        <Campo label="Puesto">
          <input className={CAMPO} value={puesto} onChange={(e) => setPuesto(e.target.value)} placeholder="Opcional · Ej.: Carnicero" />
        </Campo>
        <Campo label="CUIL">
          <input className={CAMPO} value={cuil} onChange={(e) => setCuil(e.target.value)} placeholder="Opcional · 20-12345678-9" inputMode="numeric" />
        </Campo>
        <Campo label="Teléfono">
          <input className={CAMPO} value={telefono} onChange={(e) => setTelefono(e.target.value)} placeholder="Opcional" />
        </Campo>
      </div>
      <button type="submit" disabled={pendiente} className={`${BOTON} mt-3 disabled:opacity-60`}>
        <PlusIcon className="h-4 w-4" />
        {pendiente ? "Agregando..." : "Agregar empleado"}
      </button>
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
      <p className="mt-2 text-xs text-slate-500">Los empleados que agregues acá se eligen de la lista al registrar un pago.</p>
    </form>
  );
}

function FormPagoEmpleado({ empleados, onListo }: { empleados: Empleado[]; onListo: () => void }) {
  // Se elige de la lista; "__nuevo" muestra un campo para escribir uno nuevo (se da de alta con el pago).
  const [eleccion, setEleccion] = useState(empleados.length === 0 ? NUEVO_EMPLEADO : "");
  const [nuevo, setNuevo] = useState("");
  const nombre = eleccion === NUEVO_EMPLEADO ? nuevo : eleccion;
  const [fecha, setFecha] = useState(hoyISO);
  const [importe, setImporte] = useState("");
  const [nota, setNota] = useState("");
  const [medioPago, setMedioPago] = useState<MedioPago>("efectivo");
  const { pendiente, error, setError, correr } = useAccion();

  const monto = aNumero(importe) || 0;

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (!nombre.trim()) return setError(eleccion === NUEVO_EMPLEADO ? "Escribí el nombre del empleado nuevo." : "Elegí el empleado.");
    if (!(monto > 0)) return setError("Ingresá el importe del pago.");
    correr(() => registrarPagoEmpleado({ empleado: nombre, fecha, importe: monto, medioPago, nota }), onListo);
  }

  return (
    <form onSubmit={enviar} className="rounded-lg border border-brand-border bg-white p-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo label="Empleado">
          <Select
            value={eleccion}
            onChange={setEleccion}
            opciones={[
              { value: "", label: "Elegí un empleado" },
              ...empleados.map((e) => ({ value: e.nombre, label: e.nombre })),
              { value: NUEVO_EMPLEADO, label: "+ Agregar nuevo empleado" },
            ]}
            ariaLabel="Empleado"
          />
          {eleccion === NUEVO_EMPLEADO && (
            <input
              className={`${CAMPO} mt-2`}
              value={nuevo}
              onChange={(e) => setNuevo(e.target.value)}
              placeholder="Nombre y apellido del empleado nuevo"
              aria-label="Nombre del empleado nuevo"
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
        <Campo label="Detalle / motivo (opcional)">
          <input className={CAMPO} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Quincena, adelanto, aguinaldo…" maxLength={200} />
        </Campo>
      </div>
      <p className="mt-3 text-xs text-slate-500">Si el empleado no existe todavía, se crea con este primer pago.</p>

      {error && <p className="mt-4 text-sm text-red-700">{error}</p>}

      <div className="mt-5 flex flex-wrap gap-3">
        <button type="submit" disabled={pendiente} className={`${BOTON} disabled:opacity-60`}>
          {pendiente ? "Guardando..." : "Guardar pago"}
        </button>
        <button type="button" onClick={onListo} className={BOTON_SECUNDARIO}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

/** Registro informativo de los pagos a empleados: no genera recibos de sueldo ni liquidaciones. */
export function EmpleadosPanel({
  empleados,
  pagos,
  puedeCargar,
  puedeBorrar,
}: {
  empleados: Empleado[];
  pagos: PagoEmpleado[];
  puedeCargar: boolean;
  puedeBorrar: boolean;
}) {
  const [vista, setVista] = useState<VistaId>("resumen");
  const [elegido, setElegido] = useState("");
  const { periodo, fecha, fechaHasta, setPeriodo, setFecha, setFechaHasta, desde, hasta } = useFiltroPeriodo("mes");
  const { pendiente, error, correr } = useAccion();

  const opciones = OPCIONES.filter((o) => puedeCargar || !o.requiereCargar);
  const actual = opciones.find((o) => o.id === vista) ?? opciones[0];
  const nombreDe = new Map(empleados.map((e) => [e.id, e.nombre]));
  // Qué PDF corresponde a la vista (con el mismo período y empleado que se están viendo).
  const pdfTipo = vista === "resumen" ? "empleados-resumen" : vista === "lista" ? "empleados-lista" : vista === "historial" ? "empleados-pagos" : null;
  const consultaPdf =
    vista === "lista" ? "" : `periodo=${periodo}&fecha=${fecha}&hasta=${fechaHasta}${vista === "historial" && elegido ? `&empleado=${encodeURIComponent(elegido)}` : ""}`;

  const delPeriodo = pagos.filter((p) => enPeriodo(p.fecha, desde, hasta));
  const totalPeriodo = redondear(delPeriodo.reduce((t, p) => t + p.importe, 0));

  const porEmpleado = empleados.map((empleado) => {
    const suyos = pagos.filter((p) => p.empleadoId === empleado.id);
    const enPeriodoSuyos = suyos.filter((p) => enPeriodo(p.fecha, desde, hasta));
    return {
      empleado,
      cantidad: enPeriodoSuyos.length,
      total: redondear(enPeriodoSuyos.reduce((t, p) => t + p.importe, 0)),
      // Motivos de los pagos del período (mensualidad, quincena, aguinaldo...), sin repetir; "x2" si se repite.
      motivos: [
        ...enPeriodoSuyos
          .map((p) => p.nota.trim())
          .filter(Boolean)
          .reduce((m, nota) => m.set(nota, (m.get(nota) ?? 0) + 1), new Map<string, number>()),
      ].map(([nota, veces]) => (veces > 1 ? `${nota} (x${veces})` : nota)),
      ultimo: suyos.reduce<string | null>((max, p) => (max === null || p.fecha > max ? p.fecha : max), null),
    };
  });

  // Total pagado por mes (todo el historial).
  const porMes = new Map<string, number>();
  for (const p of pagos) porMes.set(p.fecha.slice(0, 7), redondear((porMes.get(p.fecha.slice(0, 7)) ?? 0) + p.importe));
  const meses = [...porMes.entries()].sort((a, b) => b[0].localeCompare(a[0]));

  const historial = pagos
    .filter((p) => (!elegido || p.empleadoId === elegido) && enPeriodo(p.fecha, desde, hasta))
    .sort((a, b) => b.fecha.localeCompare(a.fecha));

  const filtro = (
    <div className="mb-5">
      <FiltroPeriodo periodo={periodo} onChange={setPeriodo} fecha={fecha} onFecha={setFecha} fechaHasta={fechaHasta} onFechaHasta={setFechaHasta} />
      <p className="mt-2 text-sm text-slate-500">{desde ? describirRango(desde, hasta).replace(/^./, (c) => c.toUpperCase()) : "Todo el historial"}</p>
    </div>
  );

  return (
    <div className="flex flex-col gap-6 xl:flex-row xl:items-start">
      <PanelOpciones titulo="Empleados" opciones={opciones} seleccion={vista} onSelect={setVista} fija={false} desplazamiento="xl:mt-14">
        <CardLateral titulo="Para qué sirve">
          <p className="text-sm text-slate-600">
            Es un registro <strong className="text-slate-900">informativo</strong>: deja asentado cuánto se le pagó a cada persona y cuándo. No genera recibos de sueldo ni liquidaciones.
          </p>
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
              <Tarjeta titulo="Total pagado" valor={pesos(totalPeriodo)} nota={`${delPeriodo.length} ${delPeriodo.length === 1 ? "pago" : "pagos"} en el período`} destacada />
              <Tarjeta titulo="Empleados" valor={String(empleados.length)} nota="Dados de alta" />
            </div>

            {empleados.length === 0 ? (
              <Vacio icono={<IdIcon className="h-6 w-6" />}>
                Todavía no hay empleados.{puedeCargar ? " Aparecen al registrar su primer pago." : ""}
              </Vacio>
            ) : (
              <section className="overflow-hidden rounded-lg border border-brand-border bg-white">
                <div className="overflow-x-auto">
                  <table className="tabla-cards w-full min-w-[680px] text-left text-sm">
                    <thead className="bg-brand-soft text-xs uppercase tracking-wide text-brand">
                      <tr>
                        <th className={`${TD} font-semibold`}>Empleado</th>
                        <th className={`${TD} text-right font-semibold`}>Pagos</th>
                        <th className={`${TD} text-right font-semibold`}>Total pagado</th>
                        <th className={`${TD} font-semibold`}>Detalle / motivo</th>
                        <th className={`${TD} font-semibold`}>Último pago</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-brand-border">
                      {porEmpleado.map(({ empleado, cantidad, total, motivos, ultimo }) => (
                        <tr
                          key={empleado.id}
                          tabIndex={0}
                          onClick={() => {
                            setElegido(empleado.id);
                            setVista("historial");
                          }}
                          className="cursor-pointer hover:bg-brand-soft/60 focus:bg-brand-soft/60 focus:outline-none"
                        >
                          <td className={`${TD} titulo font-semibold text-slate-900`}>{empleado.nombre}</td>
                          <td data-label="Pagos" className={`${TD} text-right tabular-nums text-slate-800`}>{cantidad}</td>
                          <td data-label="Total pagado" className={`${TD} text-right font-semibold tabular-nums text-slate-900`}>{pesos(total)}</td>
                          <td data-label="Detalle / motivo" className={`${TD} text-slate-700`}>{motivos.length ? motivos.join(" · ") : "—"}</td>
                          <td data-label="Último pago" className={`${TD} text-slate-700`}>{ultimo ? fechaAR(ultimo) : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {meses.length > 0 && (
              <>
                <h2 className="mb-3 mt-8 text-lg font-bold text-brand">Total pagado por mes</h2>
                <section className="overflow-hidden rounded-lg border border-brand-border bg-white">
                  <table className="tabla-cards w-full text-left text-sm">
                    <tbody className="divide-y divide-brand-border">
                      {meses.map(([mes, total]) => (
                        <tr key={mes}>
                          <td className={`${TD} titulo text-slate-800`}>{mesAR(mes)}</td>
                          <td data-label="Total pagado" className={`${TD} text-right font-semibold tabular-nums text-slate-900`}>{pesos(total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
              </>
            )}
          </>
        )}

        {vista === "lista" && (
          <>
            {puedeCargar && <NuevoEmpleado />}
            {empleados.length === 0 ? (
              <Vacio icono={<IdIcon className="h-6 w-6" />}>Todavía no hay empleados. Agregá el primero arriba.</Vacio>
            ) : (
              <section className="overflow-hidden rounded-lg border border-brand-border bg-white">
                <div className="overflow-x-auto">
                  <table className="tabla-cards w-full min-w-[640px] text-left text-sm">
                    <thead className="bg-brand-soft text-xs uppercase tracking-wide text-brand">
                      <tr>
                        <th className={`${TD} font-semibold`}>Empleado</th>
                        <th className={`${TD} font-semibold`}>Puesto</th>
                        <th className={`${TD} font-semibold`}>CUIL</th>
                        <th className={`${TD} font-semibold`}>Teléfono</th>
                        <th className={`${TD} text-right font-semibold`}>Pagos</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-brand-border">
                      {empleados.map((e) => (
                        <tr
                          key={e.id}
                          tabIndex={0}
                          onClick={() => {
                            setElegido(e.id);
                            setVista("historial");
                          }}
                          className="cursor-pointer hover:bg-brand-soft/60 focus:bg-brand-soft/60 focus:outline-none"
                        >
                          <td className={`${TD} titulo font-semibold text-slate-900`}>{e.nombre}</td>
                          <td data-label="Puesto" className={`${TD} text-slate-700`}>{e.puesto || "—"}</td>
                          <td data-label="CUIL" className={`${TD} whitespace-nowrap tabular-nums text-slate-700`}>{e.cuil || "—"}</td>
                          <td data-label="Teléfono" className={`${TD} text-slate-700`}>{e.telefono || "—"}</td>
                          <td data-label="Pagos" className={`${TD} text-right tabular-nums text-slate-800`}>{pagos.filter((p) => p.empleadoId === e.id).length}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </>
        )}

        {vista === "pago" && <FormPagoEmpleado empleados={empleados} onListo={() => setVista("resumen")} />}

        {vista === "historial" && (
          <>
            {filtro}
            <div className="mb-4 max-w-xs">
              <Campo label="Empleado">
                <Select value={elegido} onChange={setElegido} opciones={[{ value: "", label: "Todos" }, ...empleados.map((e) => ({ value: e.id, label: e.nombre }))]} ariaLabel="Empleado" />
              </Campo>
            </div>
            {error && <p className="mb-3 text-sm text-red-700">{error}</p>}
            {historial.length === 0 ? (
              <Vacio icono={<HistoryIcon className="h-6 w-6" />}>No hay pagos para mostrar.</Vacio>
            ) : (
              <section className={`overflow-hidden rounded-lg border border-brand-border bg-white ${pendiente ? "opacity-60" : ""}`}>
                <div className="overflow-x-auto">
                  <table className="tabla-cards w-full min-w-[640px] text-left text-sm">
                    <thead className="bg-brand-soft text-xs uppercase tracking-wide text-brand">
                      <tr>
                        <th className={`${TD} font-semibold`}>Fecha</th>
                        <th className={`${TD} font-semibold`}>Empleado</th>
                        <th className={`${TD} font-semibold`}>Detalle / motivo</th>
                        <th className={`${TD} text-right font-semibold`}>Importe</th>
                        <th className={`${TD} font-semibold`}>Cargó</th>
                        <th className="w-10" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-brand-border">
                      {historial.map((p) => (
                        <tr key={p.id}>
                          <td className={`${TD} titulo whitespace-nowrap text-slate-800`}>{fechaAR(p.fecha)}</td>
                          <td data-label="Empleado" className={`${TD} font-medium text-slate-900`}>{nombreDe.get(p.empleadoId) ?? "—"}</td>
                          <td data-label="Detalle / motivo" className={`${TD} text-slate-600`}>{p.nota || "—"}<span className="block text-xs text-slate-500">{etiquetaMedio(p.medioPago)}</span></td>
                          <td data-label="Importe" className={`${TD} text-right font-semibold tabular-nums text-slate-900`}>{pesos(p.importe)}</td>
                          <td data-label="Cargó" className={`${TD} text-xs text-slate-500`}>
                            <Autor email={p.creadoPor} />
                          </td>
                          <td className="acciones pr-2 text-right">
                            {puedeBorrar && (
                              <button
                                type="button"
                                disabled={pendiente}
                                onClick={() => window.confirm("¿Eliminar este pago?") && correr(() => eliminarPagoEmpleado(p.id))}
                                aria-label="Eliminar pago"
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
