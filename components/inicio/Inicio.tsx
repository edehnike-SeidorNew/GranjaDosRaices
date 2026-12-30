"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FiltroPeriodo, Tarjeta } from "@/components/clientes/comunes";
import { CardLateral, ColumnaLateral } from "@/components/layout/CardLateral";
import { BoxIcon, ChevronRightIcon, ScaleIcon } from "@/components/layout/icons";
import { deudasConProveedores } from "@/lib/pagosProveedores";
import { useFiltroPeriodo } from "@/components/comun/useFiltroPeriodo";
import { DIAS_DE_PLAZO } from "@/lib/plazos";
import { describirRango, enPeriodo, fechaAR, hoyISO, pesos, type Periodo } from "@/lib/formato";
import { conUnidad, datosDeUnidad, totalPorUnidad, unidadDeItem, type Unidad } from "@/lib/unidades";
import { MEDIOS_PAGO, redondear, saldoDe, subtotalItem, type Cliente, type Gasto, type MedioPago, type Movimiento, type PagoProveedor, type Proveedor, type StockDeProducto, type StockMovimiento } from "@/lib/tipos";

const NOMBRE_PERIODO: Record<Periodo, string> = {
  todo: "Todo el historial",
  hoy: "Hoy",
  fecha: "Día elegido",
  rango: "Rango elegido",
  semana: "Esta semana",
  semanaAnterior: "Semana anterior y actual",
  mes: "Este mes",
  trimestre: "Este trimestre",
  semestre: "Este semestre",
  anio: "Este año",
};

/** Para los títulos de las cards: "Total vendido este mes". */
const EN_PERIODO: Record<Periodo, string> = {
  todo: "en total",
  hoy: "hoy",
  fecha: "ese día",
  rango: "en el rango elegido",
  semana: "esta semana",
  semanaAnterior: "desde la semana anterior",
  mes: "este mes",
  trimestre: "este trimestre",
  semestre: "este semestre",
  anio: "este año",
};

const CARDS_INICIALES = 4;
/** En celular arrancan sólo 2 cards por rubro. */
const CARDS_INICIALES_CELULAR = 2;

type CorteVendido = { nombre: string; kilos: number; importe: number; unidad: Unidad };

const enUnidades = (lista: { kilos: number; unidad: Unidad }[]) => totalPorUnidad(lista.map((c) => ({ cantidad: c.kilos, unidad: c.unidad })));
const stockEnUnidades = (lista: StockDeProducto[]) => totalPorUnidad(lista.map((p) => ({ cantidad: p.stock, unidad: p.unidad })));

/** Un rubro: arranca con las 4 cards más vendidas (2 en celular), "Mostrar más" despliega el resto y el título abre o cierra todo el rubro. */
function SeccionRubro({ rubro, lista }: { rubro: string; lista: CorteVendido[] }) {
  const [abierto, setAbierto] = useState(true);
  const [verTodo, setVerTodo] = useState(false);
  const iniciales = useCelular() ? CARDS_INICIALES_CELULAR : CARDS_INICIALES;
  const visibles = verTodo ? lista : lista.slice(0, iniciales);
  const ocultas = lista.length - visibles.length;

  return (
    <section>
      <button
        type="button"
        onClick={() => setAbierto((a) => !a)}
        aria-expanded={abierto}
        className="mb-2 flex w-full items-center gap-2 border-b border-brand-border pb-1.5 text-left hover:text-brand"
      >
        <ChevronRightIcon className={`h-4 w-4 shrink-0 text-brand transition-transform ${abierto ? "rotate-90" : ""}`} />
        <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-600">{rubro}</h3>
        <span className="ml-auto text-xs tabular-nums text-slate-500">
          {enUnidades(lista)} · {lista.length} {lista.length === 1 ? "producto" : "productos"}
        </span>
      </button>
      {abierto && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {visibles.map((c) => (
              <div key={c.nombre} className={`rounded-2xl border border-brand-border bg-white p-4 ${c.kilos === 0 ? "opacity-60" : ""}`}>
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
                    <ScaleIcon className="h-4 w-4" />
                  </span>
                  <p className="min-w-0 text-sm font-semibold leading-tight text-slate-900">{c.nombre}</p>
                </div>
                <p className="mt-3 text-xl font-bold tabular-nums text-slate-900">{conUnidad(c.kilos, c.unidad)}</p>
                {c.kilos > 0 ? (
                  <>
                    <p className="mt-0.5 text-sm tabular-nums text-slate-700">{pesos(c.importe)}</p>
                    <p className="mt-0.5 text-xs tabular-nums text-slate-500">Promedio {pesos(c.importe / c.kilos)} por {datosDeUnidad(c.unidad).por}</p>
                  </>
                ) : (
                  <p className="mt-0.5 text-xs text-slate-500">Sin ventas en el período</p>
                )}
              </div>
            ))}
          </div>
          {lista.length > iniciales && (
            <button
              type="button"
              onClick={() => setVerTodo((v) => !v)}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-semibold text-brand hover:bg-brand-soft"
            >
              {verTodo ? "Mostrar menos" : `Mostrar más (${ocultas})`}
            </button>
          )}
        </>
      )}
    </section>
  );
}

/** Tablero: ventas, kilos por corte y cobros del período elegido, más lo que queda por cobrar. */
/** Hook compartido: true en pantallas de celular (para mostrar menos cards al arrancar). */
function useCelular() {
  const [celular, setCelular] = useState(false);
  useEffect(() => {
    const consulta = window.matchMedia("(max-width: 767px)");
    const actualizar = () => setCelular(consulta.matches);
    actualizar();
    consulta.addEventListener("change", actualizar);
    return () => consulta.removeEventListener("change", actualizar);
  }, []);
  return celular;
}

/** Stock disponible de un rubro: título desplegable, 4 cards por fila (2 en celular) y "Mostrar más" para el resto. */
function SeccionStock({ rubro, lista }: { rubro: string; lista: StockDeProducto[] }) {
  const [abierto, setAbierto] = useState(true);
  const [verTodo, setVerTodo] = useState(false);
  const iniciales = useCelular() ? CARDS_INICIALES_CELULAR : CARDS_INICIALES;
  const visibles = verTodo ? lista : lista.slice(0, iniciales);

  return (
    <section>
      <button
        type="button"
        onClick={() => setAbierto((a) => !a)}
        aria-expanded={abierto}
        className="mb-2 flex w-full items-center gap-2 border-b border-brand-border pb-1.5 text-left hover:text-brand"
      >
        <ChevronRightIcon className={`h-4 w-4 shrink-0 text-brand transition-transform ${abierto ? "rotate-90" : ""}`} />
        <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-600">{rubro}</h3>
        <span className="ml-auto text-xs tabular-nums text-slate-500">
          {stockEnUnidades(lista)} · {lista.length} {lista.length === 1 ? "producto" : "productos"}
        </span>
      </button>
      {abierto && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {visibles.map((p) => {
              const negativo = p.stock < 0;
              return (
                <div key={p.nombre} className={`rounded-2xl border bg-white p-4 ${negativo ? "border-red-300" : "border-brand-border"} ${p.stock === 0 ? "opacity-60" : ""}`}>
                  <div className="flex items-center gap-2">
                    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${negativo ? "bg-red-50 text-red-700" : "bg-brand-soft text-brand"}`}>
                      <BoxIcon className="h-4 w-4" />
                    </span>
                    <p className="min-w-0 text-sm font-semibold leading-tight text-slate-900">{p.nombre}</p>
                  </div>
                  <p className={`mt-3 text-xl font-bold tabular-nums ${negativo ? "text-red-700" : "text-slate-900"}`}>{conUnidad(p.stock, p.unidad)}</p>
                  <p className="mt-0.5 text-xs text-slate-500">{negativo ? "Falta cargar compras o ajustar por conteo" : p.stock === 0 ? "Sin stock" : "En stock"}</p>
                </div>
              );
            })}
          </div>
          {lista.length > iniciales && (
            <button
              type="button"
              onClick={() => setVerTodo((v) => !v)}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-semibold text-brand hover:bg-brand-soft"
            >
              {verTodo ? "Mostrar menos" : `Mostrar más (${lista.length - visibles.length})`}
            </button>
          )}
        </>
      )}
    </section>
  );
}

export function Inicio({
  clientes,
  movimientos,
  stock,
  gastos = [],
  proveedores = [],
  compras = [],
  pagosProveedores = [],
}: {
  clientes: Cliente[];
  movimientos: Movimiento[];
  /** Gastos de la empresa (tercera etapa): si hay cargados, se suma una tarjeta con el total del período. */
  gastos?: Gasto[];
  /** Proveedores y sus compras y pagos (segunda etapa): sirven para mostrar lo que se debe y hace cuánto. */
  proveedores?: Proveedor[];
  compras?: StockMovimiento[];
  pagosProveedores?: PagoProveedor[];
  /** Stock actual de cada corte del catálogo: cada uno tiene su card aunque no se haya vendido en el período. */
  stock: StockDeProducto[];
}) {
  const { periodo, fecha, fechaHasta, setPeriodo, setFecha, setFechaHasta, desde, hasta } = useFiltroPeriodo("hoy");
  const delPeriodo = movimientos.filter((m) => enPeriodo(m.fecha, desde, hasta));

  // Ventas: importe, kilos y desglose por corte.
  const porCorte = new Map<string, CorteVendido>();
  let remitos = 0;
  for (const m of delPeriodo) {
    if (m.tipo !== "venta") continue;
    remitos += 1;
    for (const item of m.items) {
      const clave = item.detalle.toLowerCase();
      const corte = porCorte.get(clave) ?? { nombre: item.detalle, kilos: 0, importe: 0, unidad: unidadDeItem(item) };
      corte.kilos += item.kilos;
      corte.importe += subtotalItem(item);
      porCorte.set(clave, corte);
    }
  }
  const vendidos = porCorte.size;
  for (const { nombre, unidad } of stock) {
    if (!porCorte.has(nombre.toLowerCase())) porCorte.set(nombre.toLowerCase(), { nombre, kilos: 0, importe: 0, unidad });
  }
  const hayStock = stock.some((p) => p.desde !== null);
  const cortes = [...porCorte.values()].sort((a, b) => b.kilos - a.kilos || a.nombre.localeCompare(b.nombre, "es"));

  // Agrupados por rubro, en el orden de la lista de precios; lo que no tiene rubro va al final.
  const rubroDe = new Map(stock.map((p) => [p.nombre.toLowerCase(), p.categoria]));
  const ORDEN = ["Frescos", "Congelados", "Huevos"];
  const porRubro = new Map<string, typeof cortes>();
  for (const c of cortes) {
    const rubro = rubroDe.get(c.nombre.toLowerCase()) || "Otros";
    porRubro.set(rubro, [...(porRubro.get(rubro) ?? []), c]);
  }
  const posicion = (rubro: string) => (ORDEN.includes(rubro) ? ORDEN.indexOf(rubro) : rubro === "Otros" ? 99 : 50);
  const rubros = [...porRubro.entries()]
    .sort((a, b) => posicion(a[0]) - posicion(b[0]) || a[0].localeCompare(b[0], "es"))
    .map(([rubro, lista]) => ({ rubro, lista }));
  // Stock disponible agrupado por rubro, con el mismo orden que las ventas.
  const stockPorRubro = new Map<string, StockDeProducto[]>();
  for (const p of stock) {
    const rubro = p.categoria || "Otros";
    stockPorRubro.set(rubro, [...(stockPorRubro.get(rubro) ?? []), p]);
  }
  const rubrosStock = [...stockPorRubro.entries()]
    .sort((a, b) => posicion(a[0]) - posicion(b[0]) || a[0].localeCompare(b[0], "es"))
    .map(([rubro, lista]) => ({ rubro, lista: [...lista].sort((a, b) => b.stock - a.stock || a.nombre.localeCompare(b.nombre, "es")) }));
  // El redondeo es de la venta entera: cuenta en el total, no en cada corte.
  const redondeos = delPeriodo.reduce((t, m) => t + (m.tipo === "venta" ? (m.redondeo ?? 0) : 0), 0);
  const vendido = redondear(cortes.reduce((t, c) => t + c.importe, 0) + redondeos);

  // Cobros: total y desglose por medio de pago.
  const porMedio = new Map<MedioPago | null, number>();
  let cantidadPagos = 0;
  for (const m of delPeriodo) {
    if (m.tipo !== "pago") continue;
    cantidadPagos += 1;
    porMedio.set(m.medioPago, (porMedio.get(m.medioPago) ?? 0) + m.importe);
  }
  const cobrado = redondear([...porMedio.values()].reduce((t, v) => t + v, 0));
  const medios: { label: string; importe: number }[] = MEDIOS_PAGO.map(({ id, label }) => ({ label, importe: porMedio.get(id) ?? 0 }));
  if (porMedio.has(null)) medios.push({ label: "Sin especificar", importe: porMedio.get(null) ?? 0 });

  // Gastos del período (tercera etapa).
  const gastosPeriodo = gastos.filter((g) => enPeriodo(g.fecha, desde, hasta));
  const totalGastos = redondear(gastosPeriodo.reduce((t, g) => t + g.importe, 0));

  // Ganancia estimada: lo vendido menos el costo (último costo cargado en Stock) de esos mismos kilos.
  const costoDe = new Map(stock.map((p) => [p.nombre.toLowerCase(), p.ultimoCosto]));
  let ventaConCosto = 0;
  let costoVendido = 0;
  const sinCosto = new Set<string>();
  for (const m of delPeriodo) {
    if (m.tipo !== "venta") continue;
    if (m.items.some((i) => (i.costo ?? costoDe.get(i.detalle.toLowerCase()) ?? null) !== null)) ventaConCosto += m.redondeo ?? 0;
    for (const item of m.items) {
      // El costo guardado en la venta; si no tenía, el último cargado.
      const costo = item.costo ?? costoDe.get(item.detalle.toLowerCase()) ?? null;
      if (costo === null) {
        sinCosto.add(item.detalle.toLowerCase());
        continue;
      }
      ventaConCosto += subtotalItem(item);
      costoVendido += item.kilos * costo;
    }
  }
  const cortesSinCosto = sinCosto.size;
  const ganancia = redondear(ventaConCosto - costoVendido);
  const hayCostos = stock.some((p) => p.ultimoCosto !== null);

  // Stock para reponer: cortes que ya llevan stock y quedaron en cero o en negativo.
  const agotados = stock.filter((p) => p.desde !== null && p.stock <= 0).sort((a, b) => a.stock - b.stock || a.nombre.localeCompare(b.nombre, "es"));

  // Lo que se debe a proveedores (a hoy) y lo que lleva más de 7 días sin pagarse.
  const hoy = hoyISO();
  const deudaProveedores = deudasConProveedores(proveedores, compras, pagosProveedores, hoy, 0);
  const totalAPagar = redondear(deudaProveedores.reduce((t, d) => t + d.saldo, 0));
  const vencidasProveedores = deudaProveedores.filter((d) => d.dias > DIAS_DE_PLAZO);
  const totalVencido = redondear(vencidasProveedores.reduce((t, d) => t + d.saldo, 0));

  // Deuda: siempre con todo el historial, no depende del período.
  const saldos = clientes
    .map((c) => ({ cliente: c, saldo: saldoDe(c.id, movimientos) }))
    .filter(({ saldo }) => saldo > 0)
    .sort((a, b) => b.saldo - a.saldo);
  const totalACobrar = redondear(saldos.reduce((t, { saldo }) => t + saldo, 0));

  return (
    <div className="flex flex-col gap-6 xl:flex-row xl:items-start">
      <ColumnaLateral fija={false} desplazamiento="xl:mt-20">
        <CardLateral titulo="Cobros por medio de pago">
          <dl className="divide-y divide-brand-border">
            {medios.map(({ label, importe }) => (
              <div key={label} className="py-2 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-600">{label}</dt>
                  <dd className="font-semibold tabular-nums text-slate-900">{pesos(importe)}</dd>
                </div>
                <div className="mt-1.5 h-1.5 rounded-full bg-brand-soft">
                  <div className="h-full rounded-full bg-brand-mid" style={{ width: `${cobrado ? (importe / cobrado) * 100 : 0}%` }} />
                </div>
              </div>
            ))}
          </dl>
        </CardLateral>

        {proveedores.length > 0 && (
          <CardLateral titulo="Pagos a proveedores">
            {vencidasProveedores.length === 0 ? (
              <p className="text-sm text-slate-500">Ningún pago lleva más de {DIAS_DE_PLAZO} días sin hacerse.</p>
            ) : (
              <ul className="divide-y divide-brand-border">
                {vencidasProveedores.slice(0, 5).map((d) => (
                  <li key={d.proveedor.id}>
                    <Link href="/proveedores" className="flex items-baseline justify-between gap-3 py-2 text-sm hover:text-brand">
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-slate-800">{d.proveedor.nombre}</span>
                        <span className="block text-xs text-red-700">{d.dias} días sin pagar</span>
                      </span>
                      <span className="shrink-0 font-semibold tabular-nums text-slate-900">{pesos(d.saldo)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardLateral>
        )}

        <CardLateral titulo="Mayores saldos">
          {saldos.length === 0 ? (
            <p className="text-sm text-slate-500">Ningún cliente tiene saldo pendiente.</p>
          ) : (
            <ul className="divide-y divide-brand-border">
              {saldos.slice(0, 5).map(({ cliente, saldo }) => (
                <li key={cliente.id}>
                  <Link href={`/clientes/${cliente.id}`} className="flex justify-between gap-3 py-2 text-sm hover:text-brand">
                    <span className="min-w-0 truncate font-medium text-slate-800">{cliente.nombreFantasia}</span>
                    <span className="shrink-0 font-semibold tabular-nums text-slate-900">{pesos(saldo)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardLateral>
      </ColumnaLateral>

      <div className="min-w-0 flex-1">
        <div className="mb-1 flex flex-wrap items-center gap-x-4 gap-y-2">
          <h1 className="text-2xl font-bold text-brand">Resumen</h1>
          <FiltroPeriodo periodo={periodo} onChange={setPeriodo} fecha={fecha} onFecha={setFecha} fechaHasta={fechaHasta} onFechaHasta={setFechaHasta} conTodo />
        </div>
        <p className="mb-6 text-sm text-slate-500">
          {NOMBRE_PERIODO[periodo]}
          {desde ? ` · ${describirRango(desde, hasta)}` : ""}
        </p>

        <div className={`mb-6 grid grid-cols-2 gap-3 ${gastos.length > 0 || hayCostos || proveedores.length > 0 ? "lg:grid-cols-3 2xl:grid-cols-5" : "lg:grid-cols-4"}`}>
          <Tarjeta
            titulo={`Total vendido ${EN_PERIODO[periodo]}`}
            valor={pesos(vendido)}
            nota={`Suma de ${remitos} ${remitos === 1 ? "remito" : "remitos"}`}
          />
          <Tarjeta
            titulo={`Cantidad vendida ${EN_PERIODO[periodo]}`}
            valor={enUnidades(cortes)}
            nota={`Entre ${vendidos} ${vendidos === 1 ? "producto" : "productos"}`}
          />
          <Tarjeta
            titulo={`Cobrado ${EN_PERIODO[periodo]}`}
            valor={pesos(cobrado)}
            nota={`${cantidadPagos} ${cantidadPagos === 1 ? "pago recibido" : "pagos recibidos"}`}
          />
          <Tarjeta
            titulo="Total a cobrar"
            valor={pesos(totalACobrar)}
            nota={`${saldos.length} ${saldos.length === 1 ? "cliente con saldo" : "clientes con saldo"} · a hoy`}
            destacada
          />
          {hayCostos && (
            <Tarjeta
              titulo={`Ganancia estimada ${EN_PERIODO[periodo]}`}
              valor={pesos(ganancia)}
              nota={cortesSinCosto > 0 ? `Sin contar ${cortesSinCosto} ${cortesSinCosto === 1 ? "corte" : "cortes"} sin costo cargado` : "Vendido menos lo que costaba cada corte al venderlo"}
            />
          )}
          {proveedores.length > 0 && (
            <Tarjeta
              titulo="A pagar a proveedores"
              valor={pesos(totalAPagar)}
              nota={totalVencido > 0 ? `${pesos(totalVencido)} con más de ${DIAS_DE_PLAZO} días sin pagar` : `${deudaProveedores.length} ${deudaProveedores.length === 1 ? "proveedor con saldo" : "proveedores con saldo"}`}
              alerta={totalVencido > 0}
            />
          )}
          {gastos.length > 0 && (
            <Tarjeta
              titulo={`Gastos ${EN_PERIODO[periodo]}`}
              valor={pesos(totalGastos)}
              nota={`${gastosPeriodo.length} ${gastosPeriodo.length === 1 ? "gasto cargado" : "gastos cargados"}`}
            />
          )}
        </div>

        {agotados.length > 0 && (
          <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h2 className="text-sm font-bold text-red-800">
                Para reponer: {agotados.length} {agotados.length === 1 ? "corte sin stock" : "cortes sin stock"}
              </h2>
              <Link href="/stock?desde=inicio" className="text-xs font-semibold text-red-800 underline">
                Ver stock
              </Link>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {agotados.slice(0, 12).map((p) => (
                <span key={p.nombre} className="rounded-full bg-white px-2.5 py-0.5 text-xs font-medium text-red-800 ring-1 ring-red-200">
                  {p.nombre}
                  {p.stock < 0 && <span className="ml-1 tabular-nums">({conUnidad(p.stock, p.unidad)})</span>}
                </span>
              ))}
              {agotados.length > 12 && <span className="px-1 py-0.5 text-xs text-red-800">+ {agotados.length - 12} más</span>}
            </div>
          </div>
        )}

        <h2 className="mb-3 text-lg font-bold text-brand">Vendido por producto {EN_PERIODO[periodo]}</h2>
        {cortes.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-lg border border-brand-border bg-white p-10 text-sm text-slate-500">
            <ScaleIcon className="h-6 w-6" />
            Todavía no hay productos cargados.
          </div>
        ) : (
          <div className="space-y-5">
            {rubros.map(({ rubro, lista }) => (
              <SeccionRubro key={rubro} rubro={rubro} lista={lista} />
            ))}
          </div>
        )}

        {/* El stock es de una etapa posterior: la sección aparece recién cuando se carga mercadería. */}
        {hayStock && (
          <>
        <div className="mb-3 mt-8 flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h2 className="text-lg font-bold text-brand">Stock disponible hoy</h2>
          <span className="text-sm text-slate-500">
            {stockEnUnidades(stock)} en total ·{" "}
            <Link href="/stock?desde=inicio" className="font-semibold text-brand hover:underline">
              Ver stock
            </Link>
          </span>
        </div>
        {stock.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-lg border border-brand-border bg-white p-10 text-sm text-slate-500">
            <BoxIcon className="h-6 w-6" />
            Todavía no hay mercadería cargada.
          </div>
        ) : (
          <div className="space-y-5">
            {rubrosStock.map(({ rubro, lista }) => (
              <SeccionStock key={rubro} rubro={rubro} lista={lista} />
            ))}
          </div>
        )}
          </>
        )}
      </div>
    </div>
  );
}
