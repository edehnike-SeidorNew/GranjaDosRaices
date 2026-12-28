import Link from "next/link";
import { redirect } from "next/navigation";
import { VentaMostrador } from "@/components/ventas/VentaMostrador";
import { puede } from "@/lib/auth/roles";
import { exigirAcceso } from "@/lib/auth/session";
import { cajaAbierta } from "@/lib/caja";
import { repo } from "@/lib/repo";
import { stockPorProducto, type Datos } from "@/lib/tipos";
import { totalDeRemito } from "@/lib/remito";
import { conUnidad, unidadDeItem } from "@/lib/unidades";

export const dynamic = "force-dynamic";

/** La última venta de mostrador guardada, para que quede a la vista al volver a la pantalla. */
function ultimaVenta(datos: Datos) {
  const mostrador = datos.clientes.find((c) => c.mostrador);
  // Vienen ordenados por fecha y carga: la última es la del final.
  const venta = [...datos.movimientos].sort((a, b) => a.fecha.localeCompare(b.fecha)).findLast((m) => m.tipo === "venta" && m.clienteId === mostrador?.id);
  if (venta?.tipo !== "venta") return null;
  const pago = datos.movimientos.find((m) => m.tipo === "pago" && m.ventaId === venta.id);
  const detalle = venta.items.map((i) => `${conUnidad(i.kilos, unidadDeItem(i))} ${i.detalle}`).join(" · ");
  return { total: totalDeRemito(venta), medio: pago?.tipo === "pago" ? pago.medioPago : null, detalle, vuelto: null };
}

/** Venta de mostrador: productos, total y cobro en el momento. */
export default async function VentasPage() {
  const session = await exigirAcceso();
  if (!puede(session.rol, "cargar")) redirect("/");
  const datos = await repo().obtenerDatos();
  return (
    <div className="mx-auto max-w-7xl">
      <h1 className="text-2xl font-bold text-brand">Ventas</h1>
      <p className="mb-6 text-sm text-slate-500">Cargá lo que se lleva el cliente y cobralo en el momento. Se guarda como remito y como cobro.</p>
      {!cajaAbierta(datos) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-border bg-white px-4 py-3 text-sm text-slate-600">
          <span>La caja está cerrada: lo que cobres no va a entrar en ningún turno.</span>
          <Link href="/caja" className="font-semibold text-brand hover:underline">
            Abrir caja
          </Link>
        </div>
      )}
      <VentaMostrador stock={stockPorProducto(datos)} ultima={ultimaVenta(datos)} />
    </div>
  );
}
