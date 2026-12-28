"use client";

import { useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { agregarImagenLogin, eliminarImagenLogin, guardarConfiguracion, type Resultado } from "@/app/acciones";
import { useNotificaciones } from "@/components/ui/Notificaciones";
import { TrashIcon } from "@/components/layout/icons";
import { ordenarMenu, COLORES_MENU, COLOR_MENU_INICIAL, ESTILOS_LOGIN, esColorHex, POSICIONES_MENU, type EstiloLogin, type PosicionMenu, type Tema } from "@/lib/configuracion";
import { BOTON, BOTON_SECUNDARIO, CAMPO } from "@/lib/formato";
import { achicarImagen } from "./imagen";
import { VistaLogin } from "./VistaLogin";

type Opcion = { id: string; nombre: string; src: string; propia: boolean };

function Seccion({ titulo, ayuda, children }: { titulo: string; ayuda?: string; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-brand-border bg-white p-5">
      <h2 className="text-base font-semibold text-brand">{titulo}</h2>
      {ayuda && <p className="mt-1 text-sm text-slate-500">{ayuda}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

/** Configuración visual de la plataforma (tema, menú, logo e imagen del ingreso). Cada cambio se guarda y se ve al instante. */
export function ConfiguracionPanel({
  tema,
  posicionMenu,
  ordenMenu,
  estiloLogin,
  colorMenu,
  logoPropio,
  version,
  loginSeleccion,
  imagenes,
}: {
  tema: Tema;
  posicionMenu: PosicionMenu;
  ordenMenu: string[];
  estiloLogin: EstiloLogin;
  colorMenu: string;
  logoPropio: boolean;
  version: number;
  loginSeleccion: string;
  imagenes: Opcion[];
}) {
  const router = useRouter();
  const { avisar, confirmar } = useNotificaciones();
  const [ocupado, setOcupado] = useState(false);
  const [color, setColor] = useState(colorMenu);
  const [ampliado, setAmpliado] = useState<EstiloLogin | null>(null);
  const imagenActual = imagenes.find((i) => i.id === loginSeleccion)?.src ?? imagenes[0]?.src ?? "";
  const estiloAmpliado = ESTILOS_LOGIN.find((e) => e.id === ampliado);
  const archivoLogo = useRef<HTMLInputElement>(null);
  const archivoLogin = useRef<HTMLInputElement>(null);

  /** Corre la acción, avisa el resultado y refresca para que el cambio se vea en toda la app. */
  async function aplicar(accion: () => Promise<Resultado<unknown>>, mensaje: string) {
    setOcupado(true);
    try {
      const r = await accion();
      if (r.ok) {
        avisar(mensaje);
        router.refresh();
      } else avisar(r.error, "error");
    } catch (e) {
      avisar(e instanceof Error ? e.message : "No se pudo guardar.", "error");
    } finally {
      setOcupado(false);
    }
  }

  async function subirLogo(archivo: File | undefined) {
    if (!archivo) return;
    try {
      const datos = await achicarImagen(archivo, { maxAncho: 512, maxAlto: 512, formato: "png", limite: 700_000 });
      await aplicar(() => guardarConfiguracion({ logo: datos }), "Logo actualizado");
    } catch (e) {
      avisar(e instanceof Error ? e.message : "No se pudo leer la imagen.", "error");
    }
  }

  async function subirImagenLogin(archivo: File | undefined) {
    if (!archivo) return;
    try {
      const datos = await achicarImagen(archivo, { maxAncho: 1100, maxAlto: 1500, formato: "jpeg", limite: 800_000 });
      await aplicar(() => agregarImagenLogin(archivo.name.replace(/\.[^.]+$/, ""), datos), "Imagen agregada y elegida para el ingreso");
    } catch (e) {
      avisar(e instanceof Error ? e.message : "No se pudo leer la imagen.", "error");
    }
  }

  async function quitarImagen(opcion: Opcion) {
    if (!(await confirmar({ titulo: "Eliminar imagen", mensaje: `Se elimina “${opcion.nombre}” de las opciones del ingreso.`, confirmar: "Eliminar", peligro: true }))) return;
    await aplicar(() => eliminarImagenLogin(opcion.id), "Imagen eliminada");
  }

  const chip = (activo: boolean) =>
    `rounded-xl px-4 py-2 text-sm font-semibold ring-1 transition-colors disabled:opacity-60 ${
      activo ? "bg-brand text-white ring-brand" : "bg-white text-slate-700 ring-brand-border hover:bg-brand-soft"
    }`;

  const secciones = ordenarMenu(ordenMenu);
  function mover(i: number, paso: -1 | 1) {
    const orden: string[] = secciones.map((s) => s.href);
    [orden[i], orden[i + paso]] = [orden[i + paso], orden[i]];
    aplicar(() => guardarConfiguracion({ ordenMenu: orden }), "Orden del menú actualizado");
  }

  return (
    <div className="relative mx-auto max-w-4xl">
      <h1 className="text-2xl font-bold text-brand">Configuración</h1>
      <p className="mb-6 text-sm text-slate-500">Cómo se ve la plataforma. Los cambios se guardan al instante y los ven todos los usuarios.</p>

      <div className="space-y-5">
        <Seccion titulo="Tema" ayuda="Colores de toda la plataforma. Al imprimir y en los remitos siempre sale claro.">
          <div className="flex flex-wrap gap-2">
            {(["claro", "oscuro"] as const).map((t) => (
              <button key={t} type="button" disabled={ocupado} aria-pressed={t === tema} onClick={() => aplicar(() => guardarConfiguracion({ tema: t }), `Tema ${t}`)} className={chip(t === tema)}>
                {t === "claro" ? "Claro" : "Oscuro"}
              </button>
            ))}
          </div>
        </Seccion>

        <Seccion titulo="Menú lateral" ayuda="Dónde va el menú en pantallas grandes (en el celular siempre es el desplegable de arriba) y de qué color es.">
          <p className="mb-2 text-sm font-medium text-slate-700">Posición</p>
          <div className="flex flex-wrap gap-2">
            {POSICIONES_MENU.map((p) => (
              <button key={p.id} type="button" disabled={ocupado} aria-pressed={p.id === posicionMenu} onClick={() => aplicar(() => guardarConfiguracion({ posicionMenu: p.id }), "Posición del menú actualizada")} className={chip(p.id === posicionMenu)}>
                {p.label}
              </button>
            ))}
          </div>

          <p className="mb-2 mt-5 text-sm font-medium text-slate-700">Color de fondo</p>
          <div className="flex flex-wrap gap-2">
            {COLORES_MENU.map((c) => (
              <button
                key={c.color}
                type="button"
                disabled={ocupado}
                title={c.nombre}
                aria-label={c.nombre}
                aria-pressed={c.color.toLowerCase() === colorMenu.toLowerCase()}
                onClick={() => {
                  setColor(c.color);
                  aplicar(() => guardarConfiguracion({ colorMenu: c.color }), `Menú en ${c.nombre.toLowerCase()}`);
                }}
                style={{ backgroundColor: c.color }}
                className={`h-10 w-10 rounded-full border border-black/20 disabled:opacity-60 ${c.color.toLowerCase() === colorMenu.toLowerCase() ? "ring-2 ring-brand ring-offset-2 ring-offset-white" : ""}`}
              />
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-end gap-3">
            <label className="text-sm font-medium text-slate-700">
              Otro color
              <span className="mt-1 flex items-center gap-2">
                <input type="color" value={esColorHex(color) ? color : COLOR_MENU_INICIAL} onChange={(e) => setColor(e.target.value)} className="h-10 w-14 cursor-pointer rounded-md border border-brand-border bg-white p-1" />
                <input className={`${CAMPO} w-28`} value={color} onChange={(e) => setColor(e.target.value)} maxLength={7} aria-label="Color en formato #rrggbb" />
              </span>
            </label>
            <button type="button" disabled={ocupado || !esColorHex(color) || color.toLowerCase() === colorMenu.toLowerCase()} onClick={() => aplicar(() => guardarConfiguracion({ colorMenu: color }), "Color del menú actualizado")} className={`${BOTON} disabled:opacity-60`}>
              Aplicar color
            </button>
            <button type="button" disabled={ocupado || colorMenu.toLowerCase() === COLOR_MENU_INICIAL} onClick={() => { setColor(COLOR_MENU_INICIAL); aplicar(() => guardarConfiguracion({ colorMenu: COLOR_MENU_INICIAL }), "Color original restaurado"); }} className={`${BOTON_SECUNDARIO} disabled:opacity-60`}>
              Volver al original
            </button>
          </div>
        </Seccion>

        <Seccion titulo="Orden del menú" ayuda="Subí o bajá cada sección. Con el menú arriba, el primero queda a la izquierda.">
          <ol className="max-w-sm divide-y divide-brand-border rounded-lg border border-brand-border">
            {secciones.map((s, i) => (
              <li key={s.href} className="flex items-center gap-2 py-1 pl-3 pr-1 text-sm text-slate-800">
                <span className="w-6 tabular-nums text-slate-400">{i + 1}</span>
                <span className="flex-1">{s.label}</span>
                {([-1, 1] as const).map((paso) => (
                  <button
                    key={paso}
                    type="button"
                    disabled={ocupado || !secciones[i + paso]}
                    onClick={() => mover(i, paso)}
                    aria-label={`${paso < 0 ? "Subir" : "Bajar"} ${s.label}`}
                    className="rounded-md p-1.5 text-slate-500 hover:bg-brand-soft hover:text-brand disabled:opacity-30 disabled:hover:bg-transparent"
                  >
                    {paso < 0 ? "▲" : "▼"}
                  </button>
                ))}
              </li>
            ))}
          </ol>
          <button type="button" disabled={ocupado || ordenMenu.length === 0} onClick={() => aplicar(() => guardarConfiguracion({ ordenMenu: [] }), "Orden original restaurado")} className={`${BOTON_SECUNDARIO} mt-3 disabled:opacity-60`}>
            Volver al orden original
          </button>
        </Seccion>

        <Seccion titulo="Logo" ayuda="Aparece en el menú, en el ingreso y en la vista del remito. Mejor una imagen cuadrada con fondo transparente (PNG).">
          <div className="flex flex-wrap items-center gap-5">
            {/* eslint-disable-next-line @next/next/no-img-element -- vista previa del logo vigente */}
            <img src={`/logo.png?v=${version}`} alt="Logo actual" className="h-24 w-24 rounded-xl border border-brand-border bg-brand-soft object-contain p-1" />
            <div className="flex flex-wrap gap-3">
              <input ref={archivoLogo} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => { subirLogo(e.target.files?.[0]); e.target.value = ""; }} />
              <button type="button" disabled={ocupado} onClick={() => archivoLogo.current?.click()} className={`${BOTON} disabled:opacity-60`}>
                Subir otro logo
              </button>
              {logoPropio && (
                <button type="button" disabled={ocupado} onClick={() => aplicar(() => guardarConfiguracion({ logo: null }), "Logo original restaurado")} className={`${BOTON_SECUNDARIO} disabled:opacity-60`}>
                  Volver al logo original
                </button>
              )}
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-500">Los PDF (resúmenes, reportes) siguen usando el logo original de la marca.</p>
        </Seccion>

        <Seccion titulo="Imagen de la pantalla de ingreso" ayuda="Elegí una de las opciones o subí una propia. Va a la izquierda del formulario de ingreso.">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {imagenes.map((o) => {
              const activa = o.id === loginSeleccion;
              return (
                <div key={o.id} className={`relative overflow-hidden rounded-lg ring-2 ${activa ? "ring-brand" : "ring-transparent"}`}>
                  <button type="button" disabled={ocupado || activa} onClick={() => aplicar(() => guardarConfiguracion({ loginSeleccion: o.id }), "Imagen del ingreso actualizada")} className="block w-full text-left" aria-pressed={activa}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- miniatura */}
                    <img src={o.src} alt={o.nombre} className="aspect-[3/4] w-full object-cover" />
                    <span className="block truncate bg-brand-soft px-2 py-1.5 text-xs font-semibold text-slate-800">
                      {activa ? "✓ " : ""}
                      {o.nombre}
                    </span>
                  </button>
                  {o.propia && (
                    <button type="button" disabled={ocupado} onClick={() => quitarImagen(o)} aria-label={`Eliminar ${o.nombre}`} className="absolute right-1.5 top-1.5 rounded-md bg-black/55 p-1.5 text-white hover:bg-red-700">
                      <TrashIcon className="h-4 w-4" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          <input ref={archivoLogin} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => { subirImagenLogin(e.target.files?.[0]); e.target.value = ""; }} />
          <button type="button" disabled={ocupado} onClick={() => archivoLogin.current?.click()} className={`${BOTON_SECUNDARIO} mt-4 disabled:opacity-60`}>
            Subir otra imagen
          </button>
          <p className="mt-2 text-xs text-slate-500">Mejor vertical (alto mayor que ancho). Se achica sola al subirla.</p>
        </Seccion>

        <Seccion titulo="Estilo de la pantalla de ingreso" ayuda="Elegí cómo se arma la pantalla de ingreso. Las vistas usan la imagen y el logo que tenés elegidos. Tocá una para verla en grande.">
          <div className="grid gap-4 sm:grid-cols-2">
            {ESTILOS_LOGIN.map((e) => {
              const activo = e.id === estiloLogin;
              return (
                <div key={e.id} className={`rounded-lg p-2 ring-2 ${activo ? "bg-brand-soft ring-brand" : "ring-brand-border"}`}>
                  <button type="button" onClick={() => setAmpliado(e.id)} className="block w-full text-left" aria-label={`Ver ${e.nombre} en grande`}>
                    <VistaLogin estilo={e.id} imagen={imagenActual} />
                  </button>
                  <div className="mt-2 flex items-center justify-between gap-2 px-1">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-800">
                        {activo ? "✓ " : ""}
                        {e.nombre}
                      </p>
                      <p className="line-clamp-2 text-xs text-slate-500">{e.descripcion}</p>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <button type="button" onClick={() => setAmpliado(e.id)} className={BOTON_SECUNDARIO}>
                        Ampliar
                      </button>
                      <button type="button" disabled={ocupado || activo} onClick={() => aplicar(() => guardarConfiguracion({ estiloLogin: e.id }), "Estilo de ingreso actualizado")} className={`${BOTON} disabled:opacity-60`}>
                        {activo ? "En uso" : "Usar"}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </Seccion>
      </div>

      {ampliado && estiloAmpliado && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4"
          onMouseDown={(ev) => {
            if (ev.target === ev.currentTarget) setAmpliado(null);
          }}
          onKeyDown={(ev) => ev.key === "Escape" && setAmpliado(null)}
        >
          <div role="dialog" aria-modal="true" aria-label={estiloAmpliado.nombre} className="max-h-full w-full max-w-5xl overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-brand">{estiloAmpliado.nombre}</h3>
                <p className="text-sm text-slate-500">{estiloAmpliado.descripcion}</p>
              </div>
              <button type="button" autoFocus onClick={() => setAmpliado(null)} className={BOTON_SECUNDARIO}>
                Cerrar
              </button>
            </div>
            <VistaLogin estilo={estiloAmpliado.id} imagen={imagenActual} />
            <div className="mt-3 flex justify-end gap-2">
              <button
                type="button"
                disabled={ocupado || estiloAmpliado.id === estiloLogin}
                onClick={async () => {
                  await aplicar(() => guardarConfiguracion({ estiloLogin: estiloAmpliado.id }), "Estilo de ingreso actualizado");
                  setAmpliado(null);
                }}
                className={`${BOTON} disabled:opacity-60`}
              >
                {estiloAmpliado.id === estiloLogin ? "Es el estilo actual" : "Usar este estilo"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
