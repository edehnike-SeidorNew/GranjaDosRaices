import { GastosPanel } from "@/components/gastos/GastosPanel";
import { puede } from "@/lib/auth/roles";
import { exigirAcceso } from "@/lib/auth/session";
import { repo } from "@/lib/repo";

export const dynamic = "force-dynamic";

export default async function GastosPage() {
  const session = await exigirAcceso();
  const datos = await repo().obtenerDatos();
  return (
    <GastosPanel
      gastos={datos.gastos}
      puedeCargar={puede(session.rol, "cargar")}
      puedeBorrar={puede(session.rol, "borrar")}
    />
  );
}
