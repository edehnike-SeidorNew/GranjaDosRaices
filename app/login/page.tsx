import { redirect } from "next/navigation";
import { LoginDiseno } from "@/components/auth/LoginDiseno";
import { LoginForm } from "@/components/auth/LoginForm";
import { getServerSession } from "@/lib/auth/session";
import { urlImagenLogin } from "@/lib/configuracion";
import { repo } from "@/lib/repo";
import { isMockMode } from "@/lib/supabase/env";

const ERRORES: Record<string, string> = {
  auth: "No se pudo completar el inicio de sesión. Probá de nuevo.",
  recuperar: "El enlace para cambiar la contraseña venció o ya se usó. Pedí uno nuevo con \"¿Olvidaste tu contraseña?\".",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const session = await getServerSession();
  if (session) {
    redirect("/");
  }
  const mock = isMockMode();
  // La imagen del costado la elige un administrador en Configuración.
  const config = await repo().obtenerConfiguracion();
  const imagenLogin = urlImagenLogin(config);

  const formulario = (
    <>
      {mock && (
        <div className="mb-5 rounded-lg border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
          Modo demo: Supabase no está configurado todavía. Cualquier email y contraseña inicia sesión, con datos de
          ejemplo que no se guardan. Ver <code>README.md</code> para conectar Supabase.
        </div>
      )}
      <LoginForm mock={mock} initialError={(error && ERRORES[error]) || null} />
    </>
  );

  return <LoginDiseno estilo={config.estiloLogin} imagen={imagenLogin} formulario={formulario} />;
}
