"use client";

import { useState } from "react";
import { finDePeriodo, hoyISO, inicioDePeriodo, type Periodo } from "@/lib/formato";

/** Estado del filtro por período (con "Hoy", "Fecha" y "Desde / hasta"): devuelve también el rango de fechas que le corresponde. */
export function useFiltroPeriodo(inicial: Periodo) {
  const [periodo, setPeriodo] = useState<Periodo>(inicial);
  const [fecha, setFecha] = useState(hoyISO());
  // Extremo final del rango "Desde / hasta" (el inicio es `fecha`).
  const [fechaHasta, setFechaHasta] = useState(hoyISO());
  return {
    periodo,
    fecha,
    fechaHasta,
    setPeriodo,
    setFecha,
    setFechaHasta,
    desde: inicioDePeriodo(periodo, fecha, fechaHasta),
    hasta: finDePeriodo(periodo, fecha, fechaHasta),
  };
}
