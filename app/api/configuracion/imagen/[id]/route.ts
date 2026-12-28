import { repo } from "@/lib/repo";
import { respuestaDeImagen } from "@/lib/imagenes";

/** Imagen de ingreso subida desde Configuración. Es pública porque la pantalla de ingreso se ve sin sesión. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { imagenesLogin, version } = await repo().obtenerConfiguracion();
  const imagen = imagenesLogin.find((i) => i.id === id);
  if (!imagen) return new Response(null, { status: 404 });
  return respuestaDeImagen(imagen.datos, request, `${id}-${version}`);
}
