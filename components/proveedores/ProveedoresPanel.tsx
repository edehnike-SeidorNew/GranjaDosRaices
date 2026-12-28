"use client";

import { useState, type FormEvent } from "react";
import { crearProveedor, eliminarPagoProveedor, registrarPagoProveedor } from "@/app/acciones";
import { Autor, Campo, SelectorMedio, Tarjeta, Vacio } from "@/components/clientes/comunes";
import { BotonesPdf } from "@/components/comun/BotonesPdf";
import { useAccion } from "@/components/comun/useAccion";
import { CardLateral } from "@/components/layout/CardLateral";
import { BellIcon, CashIcon, HistoryIcon, PlusIcon, TrashIcon, TruckIcon, WhatsAppIcon } from "@/components/layout/icons";
import { PanelOpciones, type OpcionPanel } from "@/components/layout/PanelOpciones";
import { CampoNumero } from "@/components/ui/CampoNumero";
import { DateField } from "@/components/ui/DateField";
import { Select } from "@/components/ui/Select";
import { deudasConProveedores, mensajePagoProveedor } from "@/lib/pagosProveedores";
import { numeroWhatsApp, telefonoDeContacto } from "@/lib/remito";
import { aNumero, BOTON, BOTON_SECUNDARIO, CAMPO, fechaAR, hoyISO, pesos } from "@/lib/formato";
import { conUnidad } from "@/lib/unidades";
import { FiltroPlazo } from "@/components/comun/FiltroPlazo";
import { describirPlazo, DIAS_DE_PLAZO, resolverPlazo, type PlazoId } from "@/lib/plazos";
import {
  etiquetaMedio,
  MEDIOS_PAGO,
  redondear,
  saldosProveedores,
  type MedioPago,
  type PagoProveedor,
  type Proveedor,
  type StockMovimiento,
} from "@/lib/tipos";

type VistaId = "cuentas" | "vencidos" | "lista" | "pago" | "historial";

const OPCIONES: (OpcionPanel<VistaId> & { titulo: string; requiereCargar: boolean })[] = [
  { id: "cuentas", label: "Cuentas a pagar", titulo: "Proveedores", Icon: TruckIcon, requiereCargar: false },
  { id: "lista", label: "Lista de proveedores", titulo: "Lista de proveedores", Icon: TruckIcon, requiereCargar: false },
  { id: "vencidos", label: "Pagos pendientes", titulo: "Pagos pendientes", Icon: BellIcon, requiereCargar: false },
  { id: "pago", label: "Registrar pago", titulo: "Registrar pago a proveedor", Icon: CashIcon, requiereCargar: true },
  { id: "historial", label: "Compras y pagos", titulo: "Compras y pagos", Icon: HistoryIcon, requiereCargar: false },
];



const TD = "px-4 py-3";

function NuevoProveedor() {
  const [nombre, setNombre] = useState("");
  const [local, setLocal] = useState("");
  const [cuit, setCuit] = useState("");
  const [contacto, setContacto] = useState("");
  const [direccion, setDireccion] = useState("");
  const { pendiente, error, setError, correr } = useAccion();

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (!nombre.trim()) return setError("Escribí el nombre del proveedor.");
    correr(
      () => crearProveedor({ nombre, local, cuit, contacto, direccion }),
      () => {
        setNombre("");
        setLocal("");
        setCuit("");
        setContacto("");
        setDireccion("");
      },
    );
  }

  return (
    <form onSubmit={enviar} className="mb-4 rounded-lg border border-brand-border bg-white p-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Campo label="Nombre del proveedor">
          <input className={CAMPO} value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej.: Juan Pérez" />
        </Campo>
        <Campo label="Nombre del local / razón social">
          <input className={CAMPO} value={local} onChange={(e) => setLocal(e.target.value)} placeholder="Opcional · Ej.: Frigorífico del Sur" />
        </Campo>
        <Campo label="CUIT / CUIL">
          <input className={CAMPO} value={cuit} onChange={(e) => setCuit(e.target.value)} placeholder="Opcional · 20-12345678-9" inputMode="numeric" />
        </Campo>
        <Campo label="Teléfono / mail">
          <input className={CAMPO} value={contacto} onChange={(e) => setContacto(e.target.value)} placeholder="Opcional" />
        </Campo>
        <Campo label="Dirección" className="lg:col-span-2">
          <input className={CAMPO} value={direccion} onChange={(e) => setDireccion(e.target.value)} placeholder="Opcional" />
        </Campo>
      </div>
      <button type="submit" disabled={pendiente} className={`${BOTON} mt-3 disabled:opacity-60`}>
        <PlusIcon className="h-4 w-4" />
        {pendiente ? "Agregando..." : "Agregar proveedor"}
      </button>
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
      <p className="mt-2 text-xs text-slate-500">Los proveedores que agregues acá aparecen al registrar una compra en Stock y en el filtro de Compras y pagos.</p>
    </form>
  );
}

function FormPagoProveedor({
  saldos,
  inicial,
  onListo,
}: {
  saldos: ReturnType<typeof saldosProveedores>;
  inicial: string;
  onListo: () => void;
}) {
  const [proveedorId, setProveedorId] = useState(inicial || saldos[0]?.proveedor.id || "");
  const [fecha, setFecha] = useState(hoyISO);
  const [comprobante, setComprobante] = useState("");
  const [importe, setImporte] = useState("");
  const [medioPago, setMedioPago] = useState<MedioPago>("efectivo");
  const { pendiente, error, setError, correr } = useAccion();

  const monto = aNumero(importe) || 0;
  const saldo = saldos.find((s) => s.proveedor.id === proveedorId)?.saldo ?? 0;

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (!proveedorId) return setError("Elegí el proveedor.");
    if (!(monto > 0)) return setError("Ingresá el importe del pago.");
    correr(() => registrarPagoProveedor({ proveedorId, fecha, importe: monto, medioPago, comprobante }), onListo);
  }

  return (
    <form onSubmit={enviar} className="rounded-lg border border-brand-border bg-white p-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo label="Proveedor">
          <Select value={proveedorId} onChange={setProveedorId} opciones={saldos.map(({ proveedor }) => ({ value: proveedor.id, label: proveedor.nombre }))} ariaLabel="Proveedor" />
        </Campo>
        <Campo label="Fecha">
          <DateField value={fecha} onChange={setFecha} />
        </Campo>
        <Campo label="N° de comprobante">
          <input className={CAMPO} value={comprobante} onChange={(e) => setComprobante(e.target.value)} />
        </Campo>
        <Campo label="Importe">
          <CampoNumero value={importe} onChange={setImporte} autoFocus />
        </Campo>
      </div>

      <div className="mt-5">
        <SelectorMedio opciones={MEDIOS_PAGO} valor={medioPago} onChange={setMedioPago} />
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl bg-slate-100 px-4 py-3">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Se le debe hoy</p>
          <p className="text-lg font-bold tabular-nums text-slate-900">{pesos(saldo)}</p>
        </div>
        <div className="rounded-xl bg-brand-soft px-4 py-3">
          <p className="text-xs font-medium uppercase tracking-wide text-brand">Queda después del pago</p>
          <p className="text-lg font-bold tabular-nums text-brand">{pesos(saldo - monto)}</p>
        </div>
      </div>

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

/** Proveedores y cuentas a pagar: lo comprado (con costo) menos lo que ya se les pagó. */
export function ProveedoresPanel({
  proveedores,
  compras,
  pagos,
  puedeCargar,
  puedeBorrar,
}: {
  proveedores: Proveedor[];
  /** Movimientos de stock (se usan las compras). */
  compras: StockMovimiento[];
  pagos: PagoProveedor[];
  puedeCargar: boolean;
  puedeBorrar: boolean;
}) {
  const [vista, setVista] = useState<VistaId>("cuentas");
  const [elegido, setElegido] = useState("");
  const [plazoId, setPlazoId] = useState<PlazoId>("todos");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const { pendiente, error, correr } = useAccion();

  const saldos = saldosProveedores({ proveedores, stock: compras, pagosProveedores: pagos });
  const totalAPagar = redondear(saldos.reduce((t, s) => t + Math.max(s.saldo, 0), 0));
  const opciones = OPCIONES.filter((o) => (puedeCargar && proveedores.length > 0) || !o.requiereCargar);
  const actual = opciones.find((o) => o.id === vista) ?? opciones[0];
  const nombreDe = new Map(proveedores.map((p) => [p.id, p.nombre]));
  // Qué PDF corresponde a la vista que se está mirando (las pantallas de carga no se imprimen).
  const pdfTipo = vista === "cuentas" ? "proveedores-cuentas" : vista === "lista" ? "proveedores-lista" : vista === "historial" ? "proveedores-historial" : null;

  // Pagos pendientes: se le compró y ya pasaron N días sin pagar (los pagos se aplican a la compra más vieja).
  const plazo = resolverPlazo(plazoId, desde, hasta);
  const hoy = hoyISO();
  const deudas = deudasConProveedores(proveedores, compras, pagos, hoy, plazo.min, plazo.max);
  const totalPlazo = redondear(deudas.reduce((t, d) => t + d.saldo, 0));
  const todas = deudasConProveedores(proveedores, compras, pagos, hoy, 0);
  const totalGeneral = redondear(todas.reduce((t, d) => t + d.saldo, 0));
  const atrasadas = todas.filter((d) => d.dias > DIAS_DE_PLAZO);
  const totalAtrasado = redondear(atrasadas.reduce((t, d) => t + d.saldo, 0));

  // Compras y pagos mezclados, del más nuevo al más viejo.
  const historial = [
    ...compras
      .filter((c) => c.tipo === "compra" && c.proveedorId)
      .map((c) => ({
        id: c.id,
        fecha: c.fecha,
        proveedorId: c.proveedorId as string,
        esPago: false,
        detalle: `${c.producto} · ${conUnidad(c.kilos, c.unidad)}${c.costo === null ? " (sin costo cargado)" : ` a ${pesos(c.costo)}`}`,
        comprobante: c.comprobante,
        importe: c.costo === null ? 0 : redondear(c.kilos * c.costo),
        creadoPor: c.creadoPor,
      })),
    ...pagos.map((p) => ({
      id: p.id,
      fecha: p.fecha,
      proveedorId: p.proveedorId,
      esPago: true,
      detalle: `Pago · ${etiquetaMedio(p.medioPago)}`,
      comprobante: p.comprobante,
      importe: p.importe,
      creadoPor: p.creadoPor,
    })),
  ]
    .filter((h) => !elegido || h.proveedorId === elegido)
    .sort((a, b) => b.fecha.localeCompare(a.fecha));

  return (
    <div className="flex flex-col gap-6 xl:flex-row xl:items-start">
      <PanelOpciones titulo="Proveedores" opciones={opciones} seleccion={vista} onSelect={setVista} fija={false} desplazamiento="xl:mt-14">
        <CardLateral titulo="De dónde salen">
          <p className="text-sm text-slate-600">
            Los proveedores se agregan en <strong className="text-slate-900">Lista de proveedores</strong> o se crean solos al registrar una compra en Stock. Las compras con costo
            cargado suman a lo que se les debe.
          </p>
        </CardLateral>
      </PanelOpciones>

      <div className="min-w-0 flex-1">
        {vista === "vencidos" ? (
          <div className="mb-1 flex flex-wrap items-center gap-x-4 gap-y-2">
            <h1 className="text-2xl font-bold text-brand">{actual.titulo}</h1>
            <BotonesPdf tipo="proveedores-pendientes" consulta={plazoId === "personalizado" ? `plazo=${plazoId}&min=${desde}&max=${hasta}` : `plazo=${plazoId}`} className="sm:order-last sm:ml-auto" />
            <FiltroPlazo valor={plazoId} onChange={setPlazoId} desde={desde} hasta={hasta} onDesde={setDesde} onHasta={setHasta} />
          </div>
        ) : (
          <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2">
            <h1 className="text-2xl font-bold text-brand">{actual.titulo}</h1>
            {pdfTipo && <BotonesPdf tipo={pdfTipo} consulta={vista === "historial" && elegido ? `proveedor=${encodeURIComponent(elegido)}` : ""} className="ml-auto" />}
          </div>
        )}

        {vista === "cuentas" &&
          (saldos.length === 0 ? (
            <Vacio icono={<TruckIcon className="h-6 w-6" />}>Todavía no hay proveedores. Aparecen al registrar una compra con proveedor en Stock.</Vacio>
          ) : (
            <>
              <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Tarjeta titulo="Total a pagar" valor={pesos(totalAPagar)} nota={`${saldos.filter((s) => s.saldo > 0).length} con saldo pendiente`} destacada />
                <Tarjeta titulo="Comprado" valor={pesos(redondear(saldos.reduce((t, s) => t + s.comprado, 0)))} nota="Compras con costo cargado" />
                <Tarjeta titulo="Pagado" valor={pesos(redondear(saldos.reduce((t, s) => t + s.pagado, 0)))} />
              </div>
              <section className="overflow-hidden rounded-lg border border-brand-border bg-white">
                <div className="overflow-x-auto">
                  <table className="tabla-cards w-full min-w-[560px] text-left text-sm">
                    <thead className="bg-brand-soft text-xs uppercase tracking-wide text-brand">
                      <tr>
                        <th className={`${TD} font-semibold`}>Proveedor</th>
                        <th className={`${TD} text-right font-semibold`}>Comprado</th>
                        <th className={`${TD} text-right font-semibold`}>Pagado</th>
                        <th className={`${TD} text-right font-semibold`}>Saldo a pagar</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-brand-border">
                      {saldos.map(({ proveedor, comprado, pagado, saldo }) => (
                        <tr
                          key={proveedor.id}
                          tabIndex={0}
                          onClick={() => {
                            setElegido(proveedor.id);
                            setVista("historial");
                          }}
                          className="cursor-pointer hover:bg-brand-soft/60 focus:bg-brand-soft/60 focus:outline-none"
                        >
                          <td className={`titulo ${TD} font-semibold text-slate-900`}>{proveedor.nombre}</td>
                          <td data-label="Comprado" className={`${TD} text-right tabular-nums text-slate-800`}>{pesos(comprado)}</td>
                          <td data-label="Pagado" className={`${TD} text-right tabular-nums text-slate-800`}>{pesos(pagado)}</td>
                          <td data-label="Saldo a pagar" className={`${TD} text-right font-semibold tabular-nums ${saldo > 0 ? "text-slate-900" : "text-slate-400"}`}>{pesos(saldo)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          ))}

        {vista === "lista" && (
          <>
            {puedeCargar && <NuevoProveedor />}
            {saldos.length === 0 ? (
              <Vacio icono={<TruckIcon className="h-6 w-6" />}>Todavía no hay proveedores. Agregá el primero arriba.</Vacio>
            ) : (
              <section className="overflow-hidden rounded-lg border border-brand-border bg-white">
                <div className="overflow-x-auto">
                  <table className="tabla-cards w-full min-w-[760px] text-left text-sm">
                    <thead className="bg-brand-soft text-xs uppercase tracking-wide text-brand">
                      <tr>
                        <th className={`${TD} font-semibold`}>Proveedor</th>
                        <th className={`${TD} font-semibold`}>Local / razón social</th>
                        <th className={`${TD} font-semibold`}>CUIT / CUIL</th>
                        <th className={`${TD} font-semibold`}>Contacto</th>
                        <th className={`${TD} text-right font-semibold`}>Compras</th>
                        <th className={`${TD} text-right font-semibold`}>Saldo a pagar</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-brand-border">
                      {saldos.map(({ proveedor, saldo }) => (
                        <tr
                          key={proveedor.id}
                          tabIndex={0}
                          onClick={() => {
                            setElegido(proveedor.id);
                            setVista("historial");
                          }}
                          className="cursor-pointer hover:bg-brand-soft/60 focus:bg-brand-soft/60 focus:outline-none"
                        >
                          <td className={`titulo ${TD} font-semibold text-slate-900`}>{proveedor.nombre}</td>
                          <td data-label="Local / razón social" className={`${TD} text-slate-700`}>{proveedor.local || "—"}</td>
                          <td data-label="CUIT / CUIL" className={`${TD} whitespace-nowrap tabular-nums text-slate-700`}>{proveedor.cuit || "—"}</td>
                          <td data-label="Contacto" className={`${TD} text-slate-700`}>{proveedor.contacto || "—"}</td>
                          <td data-label="Compras" className={`${TD} text-right tabular-nums text-slate-800`}>{compras.filter((c) => c.tipo === "compra" && c.proveedorId === proveedor.id).length}</td>
                          <td data-label="Saldo a pagar" className={`${TD} text-right font-semibold tabular-nums ${saldo > 0 ? "text-slate-900" : "text-slate-400"}`}>{pesos(saldo)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </>
        )}

        {vista === "vencidos" && (
          <>
            <p className="mb-6 text-sm text-slate-500">
              {plazo.min === 0 && plazo.max === undefined ? "Todos los proveedores a los que se les debe algo, tengan los días que tengan." : `Proveedores a los que se les compró y llevan ${describirPlazo(plazo)} sin pagar.`} La cuenta corre desde la compra más vieja que sigue sin pagarse.
            </p>
            <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Tarjeta titulo={`Proveedores: ${plazo.label}`} valor={String(deudas.length)} nota="sin pagar" />
              <Tarjeta titulo="Monto parcial" valor={pesos(totalPlazo)} nota={`Según el filtro: ${plazo.label}`} alerta />
              <Tarjeta titulo="Total a pagar" valor={pesos(totalGeneral)} nota={`${todas.length} proveedores con saldo`} />
              <Tarjeta titulo="Atrasado" valor={pesos(totalAtrasado)} nota={`${atrasadas.length} proveedores con más de ${DIAS_DE_PLAZO} días`} />
            </div>
            {deudas.length === 0 ? (
              <Vacio icono={<BellIcon className="h-6 w-6" />}>{plazo.min === 0 && plazo.max === undefined ? "No se le debe nada a ningún proveedor." : `Ningún proveedor lleva ${describirPlazo(plazo)} sin pagar.`}</Vacio>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {deudas.map((d) => (
                  <article key={d.proveedor.id} className="flex flex-col rounded-xl bg-[#b4424d] p-3 text-white shadow-sm">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-white/75">Proveedor</p>
                    <h2 className="truncate text-base font-bold">{d.proveedor.nombre}</h2>
                    <p className="mt-0.5 truncate text-xs text-white/85">{d.proveedor.contacto ? `Contacto: ${d.proveedor.contacto}` : "Sin contacto cargado"}</p>
                    <p className="mt-2 text-[10px] font-semibold uppercase tracking-wide text-white/75">Monto a pagar</p>
                    <p className="text-xl font-bold tabular-nums">{pesos(d.saldo)}</p>
                    <p className="mt-0.5 text-xs text-white/90">
                      {d.dias} {d.dias === 1 ? "día" : "días"} sin pagar · desde la compra del {fechaAR(d.desde)}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {/* Mensaje ya armado: con el teléfono del contacto abre directo el chat; sin teléfono válido, WhatsApp pregunta a quién enviarlo. */}
                      <a
                        href={`https://wa.me/${numeroWhatsApp(telefonoDeContacto(d.proveedor.contacto) || d.proveedor.contacto) ?? ""}?text=${encodeURIComponent(mensajePagoProveedor(d))}`}
                        target="_blank"
                        rel="noopener"
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-white px-2 py-1.5 text-xs font-semibold text-[#b4424d] transition-colors hover:bg-white/90"
                      >
                        <WhatsAppIcon className="h-4 w-4" />
                        WhatsApp
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          setElegido(d.proveedor.id);
                          setVista("historial");
                        }}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-white/15 px-2 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/25"
                      >
                        <HistoryIcon className="h-4 w-4" />
                        Ver compras
                      </button>
                      {puedeCargar && (
                        <button
                          type="button"
                          onClick={() => {
                            setElegido(d.proveedor.id);
                            setVista("pago");
                          }}
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-white/15 px-2 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/25"
                        >
                          <CashIcon className="h-4 w-4" />
                          Registrar pago
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </>
        )}

        {vista === "pago" && <FormPagoProveedor saldos={saldos} inicial={elegido} onListo={() => setVista("cuentas")} />}

        {vista === "historial" && (
          <>
            <div className="mb-4 max-w-xs">
              <Campo label="Proveedor">
                <Select value={elegido} onChange={setElegido} opciones={[{ value: "", label: "Todos" }, ...proveedores.map((p) => ({ value: p.id, label: p.nombre }))]} ariaLabel="Proveedor" />
              </Campo>
            </div>
            {error && <p className="mb-3 text-sm text-red-700">{error}</p>}
            {historial.length === 0 ? (
              <Vacio icono={<HistoryIcon className="h-6 w-6" />}>No hay compras ni pagos para mostrar.</Vacio>
            ) : (
              <section className={`overflow-hidden rounded-lg border border-brand-border bg-white ${pendiente ? "opacity-60" : ""}`}>
                <div className="overflow-x-auto">
                  <table className="tabla-cards w-full min-w-[760px] text-left text-sm">
                    <thead className="bg-brand-soft text-xs uppercase tracking-wide text-brand">
                      <tr>
                        <th className={`${TD} font-semibold`}>Fecha</th>
                        <th className={`${TD} font-semibold`}>Proveedor</th>
                        <th className={`${TD} font-semibold`}>Detalle</th>
                        <th className={`${TD} font-semibold`}>Comprobante</th>
                        <th className={`${TD} text-right font-semibold`}>Compra</th>
                        <th className={`${TD} text-right font-semibold`}>Pago</th>
                        <th className={`${TD} font-semibold`}>Cargó</th>
                        <th className="w-10" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-brand-border">
                      {historial.map((h) => (
                        <tr key={h.id} className={h.esPago ? "bg-emerald-50/50" : ""}>
                          <td className={`titulo ${TD} whitespace-nowrap text-slate-800`}>{fechaAR(h.fecha)}</td>
                          <td data-label="Proveedor" className={`${TD} font-medium text-slate-900`}>{nombreDe.get(h.proveedorId) ?? "—"}</td>
                          <td data-label="Detalle" className={`${TD} ${h.esPago ? "text-emerald-800" : "text-slate-700"}`}>{h.detalle}</td>
                          <td data-label="Comprobante" className={`${TD} text-slate-500`}>{h.comprobante || "—"}</td>
                          <td data-label="Compra" className={`${TD} text-right tabular-nums text-slate-900`}>{!h.esPago && h.importe > 0 ? pesos(h.importe) : ""}</td>
                          <td data-label="Pago" className={`${TD} text-right font-semibold tabular-nums text-emerald-700`}>{h.esPago ? pesos(h.importe) : ""}</td>
                          <td data-label="Cargó" className={`${TD} text-xs text-slate-500`}>
                            <Autor email={h.creadoPor} />
                          </td>
                          <td className="acciones pr-2 text-right">
                            {h.esPago && puedeBorrar && (
                              <button
                                type="button"
                                disabled={pendiente}
                                onClick={() => window.confirm("¿Eliminar este pago al proveedor?") && correr(() => eliminarPagoProveedor(h.id))}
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
