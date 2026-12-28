/** Convierte un data URL de imagen (PNG, JPG o WebP) en bytes para responder una petición, con ETag para que el navegador no la baje de nuevo. */
export function respuestaDeImagen(datos: string, request: Request, version: string): Response {
  const etag = `"${version}-${datos.length}"`;
  const cabeceras = { ETag: etag, "Cache-Control": "no-cache" };
  if (request.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers: cabeceras });
  const coincide = /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/.exec(datos);
  if (!coincide) return new Response(null, { status: 404 });
  return new Response(Buffer.from(coincide[2], "base64"), { headers: { ...cabeceras, "Content-Type": coincide[1] } });
}
