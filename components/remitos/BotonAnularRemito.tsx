"use client";

import { useRouter } from "next/navigation";
import { AnularVenta } from "@/components/remitos/AnularVenta";

/** Anula el remito (la venta) y vuelve a la lista. */
export function BotonAnularRemito({ id }: { id: string }) {
  const router = useRouter();
  return (
    <AnularVenta
      id={id}
      onAnulada={() => router.push("/remitos")}
      className="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-sm font-semibold text-red-700 hover:bg-red-50"
    >
      Anular venta
    </AnularVenta>
  );
}
