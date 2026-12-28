import type { Rol } from "@/lib/auth/roles";
import type { CierreCaja } from "@/lib/caja";
import type { Configuracion } from "@/lib/configuracion";
import { isMockMode } from "@/lib/supabase/env";
import type { Unidad } from "@/lib/unidades";
import type { CambiosMovimiento, Cliente, CorteDespiece, Datos, ItemVenta, MedioPago, NuevoCliente, NuevoEmpleado, NuevoMovimiento, NuevoProveedor, Usuarios } from "@/lib/tipos";
import { repoMemoria } from "./memoria";
import { repoSupabase } from "./supabase";

export type NuevaCompra = {
  fecha: string;
  proveedor: string;
  comprobante: string;
  items: { producto: string; kilos: number; costo: number | null }[];
};
export type NuevoAjuste = { fecha: string; producto: string; /** Diferencia a sumar (+) o restar (-). */ kilos: number; nota: string };
export type NuevoPagoProveedor = { proveedorId: string; fecha: string; importe: number; medioPago: MedioPago; comprobante: string };
export type NuevoPagoEmpleado = { empleado: string; fecha: string; importe: number; medioPago: MedioPago; nota: string };
export type NuevoGasto = { fecha: string; rubro: string; importe: number; medioPago: MedioPago; nota: string };
export type NuevaVentaMostrador = { fecha: string; comprobante: string; items: ItemVenta[]; total: number; medioPago: MedioPago };
export type NuevoDespiece = { fecha: string; producto: string; cantidad: number; cortes: CorteDespiece[]; nota: string };

/** Acceso a los datos. Sólo se usa en el servidor (páginas y acciones). */
export interface Repo {
  obtenerDatos(): Promise<Datos>;

  crearCliente(datos: NuevoCliente): Promise<Cliente>;
  actualizarCliente(id: string, datos: NuevoCliente): Promise<void>;
  /** Sólo funciona si el cliente no tiene movimientos. */
  eliminarCliente(id: string): Promise<void>;

  crearMovimiento(movimiento: NuevoMovimiento): Promise<void>;
  /** Venta y cobro del cliente de mostrador (lo crea si no existe), en una sola operación. */
  registrarVentaMostrador(venta: NuevaVentaMostrador): Promise<void>;
  /** Anula la venta y su cobro; `devolucion` > 0 registra además ese retiro en la caja abierta. */
  anularVenta(datos: { ventaId: string; motivo: string; pagoId: string | null; devolucion: number }): Promise<void>;
  /** Abre un turno de caja. false si ya había uno abierto. */
  abrirCaja(fondo: number): Promise<boolean>;
  registrarMovimientoCaja(movimiento: { cajaId: string; tipo: "ingreso" | "retiro"; importe: number; motivo: string }): Promise<void>;
  eliminarMovimientoCaja(id: string): Promise<void>;
  /** Cierra el turno. false si ya estaba cerrado. */
  cerrarCaja(id: string, cierre: CierreCaja): Promise<boolean>;
  /** Varios pagos de un mismo cobro (uno por medio de pago) en una sola operación: se guardan todos o ninguno. */
  crearPagos(pagos: NuevoMovimiento[]): Promise<void>;
  actualizarMovimiento(id: string, cambios: CambiosMovimiento): Promise<void>;
  eliminarMovimiento(id: string): Promise<void>;

  registrarCompra(compra: NuevaCompra): Promise<void>;
  registrarAjuste(ajuste: NuevoAjuste): Promise<void>;
  registrarDespiece(despiece: NuevoDespiece): Promise<void>;
  eliminarDespiece(id: string): Promise<void>;
  eliminarStockMovimiento(id: string): Promise<void>;
  fijarPrecio(producto: string, precio: number | null): Promise<void>;
  /** Rubro del producto (Frescos, Congelados...); "" lo deja sin rubro. */
  fijarCategoria(producto: string, categoria: string): Promise<void>;
  fijarUnidad(producto: string, unidad: Unidad): Promise<void>;
  /** Agrega un corte al catálogo (si ya existe, no hace nada). */
  crearCorte(nombre: string): Promise<void>;
  /** Borra un producto del catálogo. Si ya tiene ventas o movimientos de stock, no se puede y avisa. */
  eliminarProducto(nombre: string): Promise<void>;

  /** Da de alta un proveedor (sin esperar a la primera compra). Si ya existe uno con ese nombre, avisa. */
  crearProveedor(proveedor: NuevoProveedor): Promise<void>;
  registrarPagoProveedor(pago: NuevoPagoProveedor): Promise<void>;
  eliminarPagoProveedor(id: string): Promise<void>;

  /** Tercera etapa (sólo en demo por ahora): el empleado se crea solo con su primer pago. */
  /** Da de alta un empleado (sin esperar a su primer pago). Si ya existe uno con ese nombre, avisa. */
  crearEmpleado(empleado: NuevoEmpleado): Promise<void>;
  registrarPagoEmpleado(pago: NuevoPagoEmpleado): Promise<void>;
  eliminarPagoEmpleado(id: string): Promise<void>;
  registrarGasto(gasto: NuevoGasto): Promise<void>;
  eliminarGasto(id: string): Promise<void>;

  /** Configuración visual de la plataforma. Nunca falla: si no se puede leer, devuelve la inicial. */
  obtenerConfiguracion(): Promise<Configuracion>;
  guardarConfiguracion(configuracion: Configuracion): Promise<void>;

  obtenerUsuarios(): Promise<Usuarios>;
  invitar(email: string, rol: Rol): Promise<void>;
  cancelarInvitacion(id: string): Promise<void>;
  cambiarRol(id: string, rol: Rol): Promise<void>;
  cambiarActivo(id: string, activo: boolean): Promise<void>;
}

/** Supabase si está configurado; si no, los datos de ejemplo en memoria (modo demo). */
export function repo(): Repo {
  return isMockMode() ? repoMemoria : repoSupabase;
}
