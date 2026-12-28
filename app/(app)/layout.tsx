import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { NotificacionesProvider } from "@/components/ui/Notificaciones";
import { exigirAcceso } from "@/lib/auth/session";
import { repo } from "@/lib/repo";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const session = await exigirAcceso();
  const configuracion = await repo().obtenerConfiguracion();

  return (
    <NotificacionesProvider>
      <AppShell email={session.email} rol={session.rol} mock={session.mock} posicionMenu={configuracion.posicionMenu} ordenMenu={configuracion.ordenMenu}>
        {children}
      </AppShell>
    </NotificacionesProvider>
  );
}
