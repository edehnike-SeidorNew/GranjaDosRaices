import { Document, Image, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { fechaAR } from "@/lib/formato";
import { LOGO_PDF } from "./logoPdf";

const MARCA = "#2b2d6e";
const BORDE = "#cfd2ec";
const SUAVE = "#eeeffa";

const s = StyleSheet.create({
  pagina: { padding: 36, paddingBottom: 48, fontSize: 9, fontFamily: "Helvetica", color: "#0f172a" },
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
  filaTotal: { flexDirection: "row", backgroundColor: SUAVE, paddingVertical: 5, paddingHorizontal: 4 },
  encabezado: { flexDirection: "row", backgroundColor: SUAVE, paddingVertical: 5, paddingHorizontal: 4 },
  th: { fontSize: 7, fontFamily: "Helvetica-Bold", color: MARCA },
  pie: { position: "absolute", bottom: 20, left: 36, right: 36, flexDirection: "row", justifyContent: "space-between", fontSize: 7, color: "#64748b" },
});

export type Columna = {
  etiqueta: string;
  /** Ancho relativo (las columnas se reparten el ancho de la hoja en esa proporción). */
  ancho: number;
  /** Los importes y las cantidades van alineados a la derecha. */
  der?: boolean;
};

export type Seccion = {
  titulo?: string;
  columnas: Columna[];
  filas: string[][];
  /** Fila final destacada (totales). */
  total?: string[];
  vacio?: string;
};

export type Reporte = {
  /** Título del documento: "Stock", "Pagos pendientes a proveedores"... */
  titulo: string;
  /** Qué período o filtro abarca. */
  alcance?: string;
  resumen?: { etiqueta: string; valor: string; fuerte?: boolean }[];
  nota?: string;
  secciones: Seccion[];
  /** AAAA-MM-DD de emisión. */
  hoy: string;
};

function Tabla({ seccion }: { seccion: Seccion }) {
  const suma = seccion.columnas.reduce((t, c) => t + c.ancho, 0);
  const ancho = (c: Columna) => `${((c.ancho / suma) * 100).toFixed(2)}%`;
  return (
    <View>
      {seccion.titulo && <Text style={s.subtitulo}>{seccion.titulo}</Text>}
      {seccion.filas.length === 0 ? (
        <Text style={[s.tenue, { padding: 10, textAlign: "center" }]}>{seccion.vacio ?? "No hay datos para mostrar."}</Text>
      ) : (
        <>
          <View style={s.encabezado} fixed>
            {seccion.columnas.map((c) => (
              <Text key={c.etiqueta} style={[s.th, c.der ? { textAlign: "right" } : {}, { width: ancho(c) }]}>
                {c.etiqueta.toUpperCase()}
              </Text>
            ))}
          </View>
          {seccion.filas.map((fila, i) => (
            <View key={i} style={s.fila} wrap={false}>
              {seccion.columnas.map((c, j) => (
                <Text key={c.etiqueta} style={[c.der ? { textAlign: "right" } : {}, { width: ancho(c), paddingRight: 4 }, j === 0 ? { fontFamily: "Helvetica-Bold" } : {}]}>
                  {fila[j] ?? ""}
                </Text>
              ))}
            </View>
          ))}
          {seccion.total && (
            <View style={s.filaTotal} wrap={false}>
              {seccion.columnas.map((c, j) => (
                <Text key={c.etiqueta} style={[c.der ? { textAlign: "right" } : {}, { width: ancho(c), paddingRight: 4, fontFamily: "Helvetica-Bold" }]}>
                  {seccion.total?.[j] ?? ""}
                </Text>
              ))}
            </View>
          )}
        </>
      )}
    </View>
  );
}

function Documento({ reporte }: { reporte: Reporte }) {
  return (
    <Document title={reporte.titulo} author="Dos Raíces Granja">
      <Page size="A4" style={s.pagina}>
        <View style={s.cabecera}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            {/* eslint-disable-next-line jsx-a11y/alt-text -- Image de react-pdf no admite alt */}
            <Image src={LOGO_PDF} style={{ width: 54, height: 54 }} />
            <View>
              <Text style={s.marca}>Dos Raíces Granja</Text>
              <Text style={s.tenue}>{reporte.titulo}</Text>
            </View>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text style={s.titulo}>Emitido el {fechaAR(reporte.hoy)}</Text>
            {reporte.alcance && <Text style={s.tenue}>{reporte.alcance}</Text>}
          </View>
        </View>

        {reporte.resumen && reporte.resumen.length > 0 && (
          <View style={s.resumen}>
            {reporte.resumen.map((r) => (
              <View key={r.etiqueta} style={r.fuerte ? s.cajaFuerte : s.caja}>
                <Text style={[s.etiqueta, r.fuerte ? { color: "#cfd2ec" } : {}]}>{r.etiqueta.toUpperCase()}</Text>
                <Text style={[s.valor, r.fuerte ? { color: "#ffffff" } : {}]}>{r.valor}</Text>
              </View>
            ))}
          </View>
        )}
        {reporte.nota && <Text style={[s.tenue, { marginBottom: 4 }]}>{reporte.nota}</Text>}

        {reporte.secciones.map((sec, i) => (
          <Tabla key={i} seccion={sec} />
        ))}

        <View style={s.pie} fixed>
          <Text>Dos Raíces Granja · {reporte.titulo}</Text>
          <Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

export function generarReportePdf(reporte: Reporte): Promise<Buffer> {
  return renderToBuffer(<Documento reporte={reporte} />);
}
