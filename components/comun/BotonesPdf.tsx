import { DownloadIcon, PrinterIcon } from "@/components/layout/icons";
import { BOTON_SECUNDARIO } from "@/lib/formato";

/**
 * Imprimir y Descargar PDF de lo que se está viendo. `tipo` es el reporte (ver lib/reportes.ts) y `consulta` los
 * filtros de la pantalla (periodo, plazo, proveedor...), para que el papel salga igual que la pantalla.
 */
export function BotonesPdf({ tipo, consulta = "", className = "" }: { tipo: string; consulta?: string; className?: string }) {
  const url = `/api/reportes/${tipo}${consulta ? `?${consulta}` : ""}`;
  const union = consulta ? "&" : "?";
  return (
    <div className={`flex flex-wrap gap-2 ${className}`}>
      <a href={`${url}${union}ver=1`} target="_blank" rel="noopener" className={`${BOTON_SECUNDARIO} !px-3 !py-1.5`} title="Abrir para imprimir">
        <PrinterIcon className="h-4 w-4" />
        Imprimir
      </a>
      <a href={url} className={`${BOTON_SECUNDARIO} !px-3 !py-1.5`} title="Descargar el PDF">
        <DownloadIcon className="h-4 w-4" />
        Descargar PDF
      </a>
    </div>
  );
}
