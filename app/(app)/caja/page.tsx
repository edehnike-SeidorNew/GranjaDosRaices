import { CajaPanel } from "@/components/caja/CajaPanel";
import { puede } from "@/lib/auth/roles";
import { exigirAcceso } from "@/lib/auth/session";
import { cajaAbierta, calcularCaja } from "@/lib/caja";
import { repo } from "@/lib/repo";

export const dynamic = "force-dynamic";

export default async function CajaPage() {
  const session = await exigirAcceso();
  const datos = await repo().obtenerDatos();
  const abierta = cajaAbierta(datos);
  return (
    <CajaPanel
      turno={abierta && { caja: abierta, ...calcularCaja(abierta, datos) }}
      movimientos={datos.cajaMovimientos}
      cerradas={datos.cajas.filter((c) => c.cerradaEn).sort((a, b) => b.cerradaEn!.localeCompare(a.cerradaEn!))}
      puedeCargar={puede(session.rol, "cargar")}
      puedeBorrar={puede(session.rol, "borrar")}
    />
  );
}
