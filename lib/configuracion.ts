// Configuración visual de la plataforma (la cambia un administrador desde "Configuración").
// Se guarda en la tabla `configuracion` (ver supabase/migrations/0009_configuracion.sql) o en memoria en la demo.

export type Tema = "claro" | "oscuro";
/** Diseño de la pantalla de ingreso. */
export type EstiloLogin = "dividido" | "dividido-derecha" | "centrado" | "simple";
export const ESTILOS_LOGIN: { id: EstiloLogin; nombre: string; descripcion: string }[] = [
  { id: "dividido", nombre: "Foto a la izquierda", descripcion: "La foto ocupa la mitad izquierda y el ingreso va a la derecha." },
  { id: "dividido-derecha", nombre: "Foto a la derecha", descripcion: "El ingreso a la izquierda y la foto en la mitad derecha." },
  { id: "centrado", nombre: "Foto de fondo", descripcion: "La foto ocupa toda la pantalla y el ingreso va en una tarjeta al centro." },
  { id: "simple", nombre: "Simple", descripcion: "Sin foto: fondo con el color de la marca y una tarjeta al centro." },
];
/** Dónde va el menú de secciones en pantallas grandes (en celular siempre es el desplegable de arriba). */
export type PosicionMenu = "izquierda" | "derecha" | "arriba";
export const POSICIONES_MENU: { id: PosicionMenu; label: string }[] = [
  { id: "izquierda", label: "A la izquierda" },
  { id: "derecha", label: "A la derecha" },
  { id: "arriba", label: "Arriba" },
];

/** Secciones del menú, en el orden de fábrica. El administrador puede reordenarlas desde Configuración. */
export const SECCIONES_MENU = [
  { href: "/", label: "Resumen" },
  { href: "/ventas", label: "Ventas" },
  { href: "/pagos", label: "Cobros" },
  { href: "/caja", label: "Caja" },
  { href: "/remitos", label: "Remitos" },
  { href: "/productos", label: "Productos" },
  { href: "/stock", label: "Stock" },
  { href: "/proveedores", label: "Proveedores" },
  { href: "/empleados", label: "Empleados" },
  { href: "/gastos", label: "Gastos" },
  // Cuentas corrientes: para quien compra a cuenta (las ventas de mostrador se cobran en el momento).
  { href: "/clientes", label: "Clientes" },
  { href: "/cobranzas", label: "Cobranzas" },
  { href: "/usuarios", label: "Usuarios" },
  { href: "/configuracion", label: "Configuración" },
] as const;
export type HrefMenu = (typeof SECCIONES_MENU)[number]["href"];

/** Todas las secciones en el orden guardado; las que no figuren (nuevas) van al final. */
export function ordenarMenu(orden: readonly string[]) {
  const lugar = (href: string) => (orden.includes(href) ? orden.indexOf(href) : orden.length);
  return [...SECCIONES_MENU].sort((a, b) => lugar(a.href) - lugar(b.href));
}

/** Imagen del login subida desde la pantalla de Configuración (ya achicada, como data URL). */
export type ImagenLogin = { id: string; nombre: string; datos: string };

export type Configuracion = {
  tema: Tema;
  posicionMenu: PosicionMenu;
  /** Secciones del menú en el orden elegido; vacío = el de fábrica. */
  ordenMenu: string[];
  estiloLogin: EstiloLogin;
  /** Color de fondo del menú lateral (#rrggbb). */
  colorMenu: string;
  /** Logo propio como data URL; null = el de la marca (public/logo.png). */
  logo: string | null;
  /** Id de la imagen del login elegida: una de LOGIN_PREDEFINIDAS o una de `imagenesLogin`. */
  loginSeleccion: string;
  imagenesLogin: ImagenLogin[];
  /** Cambia cada vez que se guarda: sirve para que el navegador vuelva a bajar el logo y las imágenes. */
  version: number;
};

export const COLOR_MENU_INICIAL = "#353885";

export const CONFIGURACION_INICIAL: Configuracion = {
  tema: "claro",
  posicionMenu: "izquierda",
  ordenMenu: [],
  estiloLogin: "dividido",
  colorMenu: COLOR_MENU_INICIAL,
  logo: null,
  loginSeleccion: "granja",
  imagenesLogin: [],
  version: 1,
};

/**
 * Imágenes de login que vienen con la plataforma. Para sumar una opción nueva: copiar el archivo a `public/`
 * y agregar una línea acá (el `id` no se puede repetir ni cambiar después).
 */
export const LOGIN_PREDEFINIDAS: { id: string; nombre: string; src: string }[] = [{ id: "granja", nombre: "Pollo y condimentos", src: "/login-granja.jpg" }];

/** Colores sugeridos para el menú lateral. */
export const COLORES_MENU: { nombre: string; color: string }[] = [
  { nombre: "Azul violeta", color: COLOR_MENU_INICIAL },
  { nombre: "Verde granja", color: "#2f5d3a" },
  { nombre: "Marrón", color: "#5b3a29" },
  { nombre: "Bordó", color: "#7a2e3a" },
  { nombre: "Grafito", color: "#1f2937" },
  { nombre: "Negro", color: "#0b0b0f" },
  { nombre: "Crema", color: "#f1e9d6" },
  { nombre: "Gris claro", color: "#e5e7eb" },
];

export const esColorHex = (valor: unknown): valor is string => typeof valor === "string" && /^#[0-9a-fA-F]{6}$/.test(valor);
export const esPosicionMenu = (valor: unknown): valor is PosicionMenu => POSICIONES_MENU.some((p) => p.id === valor);
export const esEstiloLogin = (valor: unknown): valor is EstiloLogin => ESTILOS_LOGIN.some((e) => e.id === valor);
export const esTema = (valor: unknown): valor is Tema => valor === "claro" || valor === "oscuro";

/** Data URL de imagen que aceptamos (el tamaño se controla al guardar). */
export const esImagenDatos = (valor: unknown): valor is string => typeof valor === "string" && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(valor);

/** ¿El color es claro? Sirve para elegir el color del texto del menú (oscuro sobre fondo claro y al revés). */
export function esColorClaro(hex: string): boolean {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.62;
}

/** Combina lo guardado con los valores iniciales (por si falta algún campo o guardaron algo inválido). */
export function normalizarConfiguracion(crudo: unknown): Configuracion {
  const c = (crudo && typeof crudo === "object" ? crudo : {}) as Partial<Configuracion>;
  return {
    tema: esTema(c.tema) ? c.tema : CONFIGURACION_INICIAL.tema,
    posicionMenu: esPosicionMenu(c.posicionMenu) ? c.posicionMenu : CONFIGURACION_INICIAL.posicionMenu,
    ordenMenu: Array.isArray(c.ordenMenu) ? c.ordenMenu.filter((h): h is string => typeof h === "string") : [],
    estiloLogin: esEstiloLogin(c.estiloLogin) ? c.estiloLogin : CONFIGURACION_INICIAL.estiloLogin,
    colorMenu: esColorHex(c.colorMenu) ? c.colorMenu : CONFIGURACION_INICIAL.colorMenu,
    logo: esImagenDatos(c.logo) ? c.logo : null,
    loginSeleccion: typeof c.loginSeleccion === "string" && c.loginSeleccion ? c.loginSeleccion : CONFIGURACION_INICIAL.loginSeleccion,
    imagenesLogin: Array.isArray(c.imagenesLogin)
      ? c.imagenesLogin.filter((i): i is ImagenLogin => !!i && typeof i.id === "string" && typeof i.nombre === "string" && esImagenDatos(i.datos))
      : [],
    version: typeof c.version === "number" && Number.isFinite(c.version) ? c.version : CONFIGURACION_INICIAL.version,
  };
}

/** URL de la imagen del login elegida (si la elegida ya no existe, vuelve a la primera predefinida). */
export function urlImagenLogin(config: Configuracion): string {
  const propia = config.imagenesLogin.find((i) => i.id === config.loginSeleccion);
  if (propia) return `/api/configuracion/imagen/${propia.id}?v=${config.version}`;
  return (LOGIN_PREDEFINIDAS.find((p) => p.id === config.loginSeleccion) ?? LOGIN_PREDEFINIDAS[0]).src;
}

/**
 * Paleta de la plataforma a partir del color del menú: los títulos, las tarjetas destacadas y los botones toman el mismo
 * tono, así que al cambiar el color cambia todo lo relacionado. En el tema oscuro las variantes son claras para que se lean.
 */
export function paletaDesdeColor(color: string, tema: Tema): Record<string, string> {
  const r = parseInt(color.slice(1, 3), 16) / 255;
  const g = parseInt(color.slice(3, 5), 16) / 255;
  const b = parseInt(color.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = Math.round(((h * 60) + 360) % 360);
  const l0 = (max + min) / 2;
  const s0 = d ? d / (1 - Math.abs(2 * l0 - 1)) : 0;
  const s = Math.round(Math.min(s0, 0.65) * 100);
  const hsl = (l: number, sat = s) => `hsl(${h} ${sat}% ${l}%)`;
  if (tema === "oscuro") {
    return { "--brand": hsl(70), "--brand-hover": hsl(78), "--brand-soft": hsl(17, Math.round(s * 0.6)), "--brand-border": hsl(28, Math.round(s * 0.6)), "--brand-accent": hsl(78), "--brand-deep": hsl(10) };
  }
  return { "--brand": hsl(24), "--brand-hover": hsl(32), "--brand-soft": hsl(95), "--brand-border": hsl(85), "--brand-accent": hsl(80), "--brand-deep": hsl(16) };
}
