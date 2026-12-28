import { redirect } from "next/navigation";
import { ConfiguracionPanel } from "@/components/configuracion/ConfiguracionPanel";
import { puede } from "@/lib/auth/roles";
import { exigirAcceso } from "@/lib/auth/session";
import { LOGIN_PREDEFINIDAS } from "@/lib/configuracion";
import { repo } from "@/lib/repo";

export const dynamic = "force-dynamic";

/** Configuración visual de la plataforma: sólo para administradores. */
export default async function ConfiguracionPage() {
  const session = await exigirAcceso();
  if (!puede(session.rol, "usuarios")) redirect("/");
  const config = await repo().obtenerConfiguracion();
  const imagenes = [
    ...LOGIN_PREDEFINIDAS.map((p) => ({ id: p.id, nombre: p.nombre, src: p.src, propia: false })),
    ...config.imagenesLogin.map((i) => ({ id: i.id, nombre: i.nombre, src: `/api/configuracion/imagen/${i.id}?v=${config.version}`, propia: true })),
  ];
  return (
    <ConfiguracionPanel
      tema={config.tema}
      posicionMenu={config.posicionMenu}
      ordenMenu={config.ordenMenu}
      estiloLogin={config.estiloLogin}
      colorMenu={config.colorMenu}
      logoPropio={config.logo !== null}
      version={config.version}
      loginSeleccion={config.loginSeleccion}
      imagenes={imagenes}
    />
  );
}
