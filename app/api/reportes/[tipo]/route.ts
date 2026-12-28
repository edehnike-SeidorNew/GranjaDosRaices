import { NextResponse } from "next/server";
import { getServerSession, tieneAcceso } from "@/lib/auth/session";
import { hoyISO } from "@/lib/formato";
import { generarReportePdf } from "@/lib/pdf/reporte";
import { repo } from "@/lib/repo";
import { armarReporte, filtrosDeUrl, TIPOS_REPORTE, type TipoReporte } from "@/lib/reportes";

/**
 * PDF de una pantalla (stock, proveedores, empleados, gastos, productos) para imprimir o descargar.
 * Recibe los mismos filtros que la pantalla: ?periodo=&fecha=&hasta=&plazo=&proveedor=&empleado=&rubro=
 * y ?ver=1 lo abre en el navegador (para imprimir) en lugar de descargarlo.
 */
export async function GET(request: Request, { params }: { params: Promise<{ tipo: string }> }) {
  const session = await getServerSession();
  if (!session) return NextResponse.json({ error: "Tu sesión venció. Volvé a iniciar sesión." }, { status: 401 });
  if (!tieneAcceso(session)) return NextResponse.json({ error: "Tu cuenta todavía no tiene acceso." }, { status: 403 });

  const { tipo } = await params;
  if (!(TIPOS_REPORTE as readonly string[]).includes(tipo)) return NextResponse.json({ error: "No existe ese reporte." }, { status: 404 });

  const parametros = new URL(request.url).searchParams;
  const datos = await repo().obtenerDatos();
  const hoy = hoyISO();
  const pdf = await generarReportePdf(armarReporte(tipo as TipoReporte, datos, filtrosDeUrl(parametros), hoy));

  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${parametros.get("ver") === "1" ? "inline" : "attachment"}; filename="${tipo}-${hoy}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
