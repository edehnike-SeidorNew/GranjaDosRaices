import type { ReactNode } from "react";
import type { EstiloLogin } from "@/lib/configuracion";

// Fondo de la pantalla en los estilos con tarjeta dividida.
const FONDO = "/fondo-brasas.jpg";

/**
 * Maqueta de la pantalla de ingreso en cada estilo. La usan el ingreso real y la vista previa de Configuración
 * (con un formulario de mentira adentro), así lo que se ve al elegir es lo que queda.
 */
export function LoginDiseno({ estilo, imagen, formulario, alto = "pantalla" }: { estilo: EstiloLogin; imagen: string; formulario: ReactNode; alto?: "pantalla" | "fijo" }) {
  const altoPagina = alto === "fijo" ? "h-full" : "min-h-screen";
  const altoTarjeta = alto === "fijo" ? "md:h-[640px]" : "md:h-[720px]";

  const marca = (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- logo configurable */}
      <img src="/logo.png" alt="Dos Raíces Granja" className="h-32 w-32 object-contain drop-shadow-[0_10px_28px_rgba(170,180,247,0.35)] md:h-[150px] md:w-[150px]" />
      <div className="mt-2.5 text-center leading-tight">
        <p className="text-[15px] font-semibold uppercase tracking-[0.32em]">Dos Raíces Granja</p>
        <p className="mt-1 text-[11px] uppercase tracking-[0.22em] text-white/60">Cuentas corrientes</p>
      </div>
      <h1 className="sr-only">Iniciar sesión</h1>
    </>
  );

  if (estilo === "centrado" || estilo === "simple") {
    const conFoto = estilo === "centrado";
    return (
      <div
        className={`relative flex ${altoPagina} items-center justify-center bg-cover bg-center px-4 py-8 text-white ${conFoto ? "bg-[#08090d]" : "bg-gradient-to-br from-brand to-brand-mid"}`}
        style={conFoto ? { backgroundImage: `url(${imagen})` } : undefined}
      >
        {conFoto && <div aria-hidden className="pointer-events-none absolute inset-0 bg-[#0a0b24]/55" />}
        <main className="relative flex w-full max-w-[440px] flex-col items-center rounded-[28px] bg-[#0f1030]/92 px-8 py-9 shadow-[0_40px_120px_rgba(0,0,0,0.6)] ring-1 ring-white/10 backdrop-blur-sm">
          {marca}
          <div className="mt-6 w-full max-w-[340px]">{formulario}</div>
        </main>
      </div>
    );
  }

  const derecha = estilo === "dividido-derecha";
  return (
    <div className={`relative flex ${altoPagina} items-center justify-center bg-[#08090d] bg-cover bg-center px-4 py-8 text-white`} style={{ backgroundImage: `url(${FONDO})` }}>
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[#0a0b24]/50" />
      <main className={`relative grid w-full max-w-[1180px] overflow-hidden rounded-[28px] bg-[#0f1030]/92 shadow-[0_40px_120px_rgba(0,0,0,0.75)] ring-1 ring-white/10 backdrop-blur-sm md:grid-cols-2 ${altoTarjeta}`}>
        <aside
          aria-hidden
          style={{ backgroundImage: `url(${imagen})` }}
          className={`relative order-first h-56 bg-black bg-cover bg-[position:center_55%] md:h-auto md:bg-[position:center_38%] ${derecha ? "md:order-last" : ""}`}
        >
          <div
            className={`absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-[#0f1030] to-transparent md:inset-y-0 md:h-auto md:w-[42%] ${
              derecha ? "md:left-0 md:right-auto md:bg-gradient-to-r md:from-[#0f1030] md:via-[#0f1030]/55 md:to-transparent" : "md:left-auto md:right-0 md:bg-gradient-to-l md:from-[#0f1030] md:via-[#0f1030]/55 md:to-transparent"
            }`}
          />
          <div className="absolute inset-x-0 bottom-0 hidden h-[38%] bg-gradient-to-t from-[#090a1f]/85 to-transparent md:block" />
          <div className={`absolute bottom-8 z-10 hidden md:block ${derecha ? "right-11 text-right" : "left-11"}`}>
            <p className="font-serif text-[22px] font-semibold tracking-wide">Productos frescos</p>
            <p className="mt-1 text-[11px] uppercase tracking-[0.2em] text-white/60">Dos Raíces Granja</p>
          </div>
        </aside>
        <section className="relative -mt-20 flex flex-col items-center justify-center bg-[radial-gradient(520px_340px_at_85%_0%,rgba(170,180,247,0.16),transparent_70%),#0f1030] px-7 pb-9 md:mt-0 md:px-[72px] md:py-9">
          {marca}
          <div className="mt-6 w-full max-w-[340px]">{formulario}</div>
        </section>
      </main>
    </div>
  );
}
