import { repo } from "@/lib/repo";
import { respuestaDeImagen } from "@/lib/imagenes";

/** El logo que usa toda la app (`/logo.png`): el que subió un administrador en Configuración o, si no, el de la marca. */
export async function GET(request: Request) {
  const { logo, version } = await repo().obtenerConfiguracion();
  if (logo) return respuestaDeImagen(logo, request, String(version));
  return new Response(null, { status: 302, headers: { Location: "/logo-marca.png", "Cache-Control": "no-cache" } });
}
