import { NextResponse } from "next/server";
import { getServerSession, tieneAcceso } from "@/lib/auth/session";
import { finDePeriodo, hoyISO, inicioDePeriodo, PERIODOS, type Periodo } from "@/lib/formato";
import { generarComprasPdf } from "@/lib/pdf/compras";
import { repo } from "@/lib/repo";

const esDia = (texto: string | null) => (texto && /^\d{4}-\d{2}-\d{2}$/.test(texto) ? texto : undefined);

/** Compras de mercadería en PDF, para imprimir o descargar. Mismos parámetros de período que el resumen de cuenta. */
export async function GET(request: Request) {
  const session = await getServerSession();
  if (!session) return NextResponse.json({ error: "Tu sesión venció. Volvé a iniciar sesión." }, { status: 401 });
  if (!tieneAcceso(session)) return NextResponse.json({ error: "Tu cuenta todavía no tiene acceso." }, { status: 403 });

  const parametros = new URL(request.url).searchParams;
  const pedido = parametros.get("periodo");
  const periodo: Periodo = PERIODOS.some((p) => p.id === pedido) ? (pedido as Periodo) : "todo";
  const dia = esDia(parametros.get("fecha"));
  const diaHasta = esDia(parametros.get("hasta"));
  // ?ver=1 lo abre en el navegador (para imprimir) en lugar de descargarlo.
  const enLinea = parametros.get("ver") === "1";

  const datos = await repo().obtenerDatos();
  const pdf = await generarComprasPdf({
    movimientos: datos.stock,
    proveedores: datos.proveedores,
    desde: inicioDePeriodo(periodo, dia, diaHasta),
    hasta: finDePeriodo(periodo, dia, diaHasta),
    hoy: hoyISO(),
  });

  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${enLinea ? "inline" : "attachment"}; filename="compras-${hoyISO()}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
