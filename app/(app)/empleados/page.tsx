import { EmpleadosPanel } from "@/components/empleados/EmpleadosPanel";
import { puede } from "@/lib/auth/roles";
import { exigirAcceso } from "@/lib/auth/session";
import { repo } from "@/lib/repo";

export const dynamic = "force-dynamic";

export default async function EmpleadosPage() {
  const session = await exigirAcceso();
  const datos = await repo().obtenerDatos();
  return (
    <EmpleadosPanel
      empleados={datos.empleados}
      pagos={datos.pagosEmpleados}
      puedeCargar={puede(session.rol, "cargar")}
      puedeBorrar={puede(session.rol, "borrar")}
    />
  );
}
