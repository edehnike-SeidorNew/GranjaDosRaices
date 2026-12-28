import type { Metadata } from "next";
import type { CSSProperties, ReactNode } from "react";
import { esColorClaro, paletaDesdeColor } from "@/lib/configuracion";
import { repo } from "@/lib/repo";
import "./globals.css";

export const metadata: Metadata = {
  title: "Dos Raíces Granja — Cuentas corrientes",
  description: "Clientes y cuentas corrientes de Dos Raíces Granja",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Configuración visual (tema, color del menú): la elige un administrador en Configuración.
  const configuracion = await repo().obtenerConfiguracion();
  return (
    <html
      lang="es"
      className="h-full antialiased"
      data-tema={configuracion.tema}
      data-menu={esColorClaro(configuracion.colorMenu) ? "claro" : "oscuro"}
      style={{ "--brand-mid": configuracion.colorMenu, ...paletaDesdeColor(configuracion.colorMenu, configuracion.tema) } as CSSProperties}
    >
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
