import { Document, Image, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { conUnidad, totalPorUnidad, type Unidad } from "@/lib/unidades";
import { describirRango, enPeriodo, fechaAR, pesos } from "@/lib/formato";
import { redondear, type Proveedor, type StockMovimiento } from "@/lib/tipos";
import { LOGO_PDF } from "./logoPdf";

const MARCA = "#2b2d6e";
const BORDE = "#cfd2ec";
const SUAVE = "#eeeffa";

const s = StyleSheet.create({
  pagina: { padding: 36, fontSize: 9, fontFamily: "Helvetica", color: "#0f172a" },
  cabecera: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 18 },
  marca: { fontSize: 18, fontFamily: "Helvetica-Bold", color: MARCA },
  tenue: { color: "#64748b" },
  titulo: { fontSize: 13, fontFamily: "Helvetica-Bold", color: MARCA },
  subtitulo: { fontSize: 10, fontFamily: "Helvetica-Bold", color: MARCA, marginTop: 14, marginBottom: 5 },
  resumen: { flexDirection: "row", gap: 8, marginBottom: 6 },
  caja: { flex: 1, borderWidth: 1, borderColor: BORDE, borderRadius: 6, padding: 8 },
  cajaFuerte: { flex: 1, backgroundColor: MARCA, borderRadius: 6, padding: 8 },
  etiqueta: { fontSize: 7, color: "#64748b", marginBottom: 3 },
  valor: { fontSize: 12, fontFamily: "Helvetica-Bold" },
  fila: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: BORDE, paddingVertical: 4, paddingHorizontal: 4 },
  encabezado: { flexDirection: "row", backgroundColor: SUAVE, paddingVertical: 5, paddingHorizontal: 4 },
  th: { fontSize: 7, fontFamily: "Helvetica-Bold", color: MARCA },
  pie: { position: "absolute", bottom: 20, left: 36, right: 36, flexDirection: "row", justifyContent: "space-between", fontSize: 7, color: "#64748b" },
});

const COL = { fecha: "11%", comp: "13%", proveedor: "20%", producto: "22%", kilos: "10%", costo: "12%", total: "12%" } as const;
const der = { textAlign: "right" as const };

export type DatosCompras = {
  movimientos: StockMovimiento[];
  proveedores: Proveedor[];
  /** AAAA-MM-DD desde el que se listan las compras (null = todas). */
  desde: string | null;
  hasta?: string | null;
  /** AAAA-MM-DD de emisión. */
  hoy: string;
};

const importeDe = (m: StockMovimiento) => (m.costo === null ? 0 : redondear(m.kilos * m.costo));

function Compras({ movimientos, proveedores, desde, hasta = null, hoy }: DatosCompras) {
  const proveedor = new Map(proveedores.map((p) => [p.id, p.nombre]));
  // Sólo compras (los ajustes por conteo no son plata gastada), de la más vieja a la más nueva.
  const compras = movimientos
    .map((m, orden) => ({ m, orden }))
    .filter(({ m }) => m.tipo === "compra" && enPeriodo(m.fecha, desde, hasta))
    .sort((a, b) => a.m.fecha.localeCompare(b.m.fecha) || a.orden - b.orden)
    .map(({ m }) => m);

  const totalCantidad = totalPorUnidad(compras.map((m) => ({ cantidad: m.kilos, unidad: m.unidad })));
  const totalImporte = redondear(compras.reduce((t, m) => t + importeDe(m), 0));
  const sinCosto = compras.filter((m) => m.costo === null).length;

  // Resumen por producto: cantidad, importe y costo promedio (sólo de lo que tiene costo).
  const porProducto = new Map<string, { kilos: number; unidad?: Unidad; kilosConCosto: number; importe: number }>();
  for (const m of compras) {
    const f = porProducto.get(m.producto) ?? { kilos: 0, unidad: m.unidad, kilosConCosto: 0, importe: 0 };
    f.kilos += m.kilos;
    if (m.costo !== null) {
      f.kilosConCosto += m.kilos;
      f.importe += importeDe(m);
    }
    porProducto.set(m.producto, f);
  }
  const resumen = [...porProducto.entries()].sort((a, b) => b[1].importe - a[1].importe || a[0].localeCompare(b[0]));

  return (
    <Document title="Compras" author="Dos Raíces Granja">
      <Page size="A4" style={s.pagina}>
        <View style={s.cabecera}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            {/* eslint-disable-next-line jsx-a11y/alt-text -- Image de react-pdf no admite alt */}
            <Image src={LOGO_PDF} style={{ width: 54, height: 54 }} />
            <View>
              <Text style={s.marca}>Dos Raíces Granja</Text>
              <Text style={s.tenue}>Compras de mercadería</Text>
            </View>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text style={s.titulo}>Emitido el {fechaAR(hoy)}</Text>
            <Text style={s.tenue}>{desde ? `Compras ${describirRango(desde, hasta)}` : "Todas las compras"}</Text>
          </View>
        </View>

        <View style={s.resumen}>
          <View style={s.cajaFuerte}>
            <Text style={[s.etiqueta, { color: "#cfd2ec" }]}>TOTAL COMPRADO</Text>
            <Text style={[s.valor, { color: "#ffffff" }]}>{pesos(totalImporte)}</Text>
          </View>
          <View style={s.caja}>
            <Text style={s.etiqueta}>CANTIDAD COMPRADA</Text>
            <Text style={s.valor}>{totalCantidad}</Text>
          </View>
          <View style={s.caja}>
            <Text style={s.etiqueta}>COMPRAS</Text>
            <Text style={s.valor}>{compras.length}</Text>
          </View>
        </View>
        {sinCosto > 0 && (
          <Text style={[s.tenue, { marginBottom: 4 }]}>
            {sinCosto} {sinCosto === 1 ? "compra no tiene" : "compras no tienen"} costo cargado: no suma{sinCosto === 1 ? "" : "n"} al total.
          </Text>
        )}

        {compras.length === 0 ? (
          <Text style={[s.tenue, { padding: 12, textAlign: "center" }]}>No hay compras en este período.</Text>
        ) : (
          <>
            <Text style={s.subtitulo}>Detalle de compras</Text>
            <View style={s.encabezado} fixed>
              <Text style={[s.th, { width: COL.fecha }]}>FECHA</Text>
              <Text style={[s.th, { width: COL.comp }]}>COMPROBANTE</Text>
              <Text style={[s.th, { width: COL.proveedor }]}>PROVEEDOR</Text>
              <Text style={[s.th, { width: COL.producto }]}>PRODUCTO</Text>
              <Text style={[s.th, der, { width: COL.kilos }]}>CANT.</Text>
              <Text style={[s.th, der, { width: COL.costo }]}>COSTO UNIT.</Text>
              <Text style={[s.th, der, { width: COL.total }]}>TOTAL</Text>
            </View>
            {compras.map((m) => (
              <View key={m.id} style={s.fila} wrap={false}>
                <Text style={{ width: COL.fecha }}>{fechaAR(m.fecha)}</Text>
                <Text style={[s.tenue, { width: COL.comp }]}>{m.comprobante}</Text>
                <Text style={{ width: COL.proveedor }}>{proveedor.get(m.proveedorId ?? "") ?? "—"}</Text>
                <Text style={{ width: COL.producto }}>{m.producto}</Text>
                <Text style={[der, { width: COL.kilos }]}>{conUnidad(m.kilos, m.unidad)}</Text>
                <Text style={[der, { width: COL.costo }]}>{m.costo === null ? "—" : pesos(m.costo)}</Text>
                <Text style={[der, { width: COL.total, fontFamily: "Helvetica-Bold" }]}>{m.costo === null ? "—" : pesos(importeDe(m))}</Text>
              </View>
            ))}

            <View wrap={false}>
              <Text style={s.subtitulo}>Resumen por producto</Text>
              <View style={s.encabezado}>
                <Text style={[s.th, { width: "40%" }]}>PRODUCTO</Text>
                <Text style={[s.th, der, { width: "20%" }]}>CANT.</Text>
                <Text style={[s.th, der, { width: "20%" }]}>COSTO PROMEDIO</Text>
                <Text style={[s.th, der, { width: "20%" }]}>TOTAL</Text>
              </View>
              {resumen.map(([producto, f]) => (
                <View key={producto} style={s.fila}>
                  <Text style={{ width: "40%" }}>{producto}</Text>
                  <Text style={[der, { width: "20%" }]}>{conUnidad(f.kilos, f.unidad)}</Text>
                  <Text style={[der, { width: "20%" }]}>{f.kilosConCosto > 0 ? pesos(redondear(f.importe / f.kilosConCosto)) : "—"}</Text>
                  <Text style={[der, { width: "20%", fontFamily: "Helvetica-Bold" }]}>{f.kilosConCosto > 0 ? pesos(redondear(f.importe)) : "—"}</Text>
                </View>
              ))}
            </View>
          </>
        )}

        <View style={s.pie} fixed>
          <Text>Dos Raíces Granja · Compras</Text>
          <Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

export function generarComprasPdf(datos: DatosCompras): Promise<Buffer> {
  return renderToBuffer(<Compras {...datos} />);
}
