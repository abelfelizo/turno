import { Appearance } from 'react-native'
// Login de producción: alta por correo con código OTP. El antiguo "modo prueba"
// (cuenta fija dev@turno.test) se eliminó por seguridad — daba acceso de dueño a
// cualquiera con el APK. Para cambiar de panel se usa <CambiarRol />.

// SISTEMA VISUAL «POSTE» (docs/diseno-turno/REGLAS.md; muestra aprobada el 24 dic).
/**
 * Azul marino, rojo navaja y blanco. Dos temas, DÍA y NOCHE, elegidos por el
 * ajuste del teléfono AL ABRIR la app: los estilos son estáticos, así que un
 * cambio de tema con la app abierta se ve al volver a abrirla.
 *
 * Las reglas, en corto:
 *  1. Cada superficie trae sus colores de texto: sobre el fondo y las hojas,
 *     `COLORS`; sobre el panel marino o el rojo, `SOBRE.<superficie>`. Nunca un
 *     color escrito a mano dentro de una pieza, ni texto con transparencia.
 *  2. Un solo botón rojo por pantalla: el que toca pulsar ahora.
 *  3. El poste (components/poste.tsx) solo mide tiempo. Nunca es adorno.
 *  4. Un panel marino por pantalla, para lo principal. Las listas van sueltas.
 *  5. La única pantalla roja entera es «Te toca».
 *  6. Una familia de letra, Archivo. Nada por debajo de 12, salvo las pestañas.
 */
export const NOCHE = Appearance.getColorScheme() === 'dark'

const light = {
  bg: '#F4F6F9',
  surface: '#FFFFFF',
  ink: '#0B1628',
  text2: '#3C4A60',
  text3: '#55637A',
  disabled: '#5F6C82',
  border: '#DFE4EC',
  divider: '#DFE4EC',
  tabBorder: '#DFE4EC',
  /** Rojo de RELLENO (el botón que toca pulsar, «Te toca»). Para texto: `redText`. */
  red: '#B8111F',
  redText: '#A80F1C',
  blue: '#234E8D',
  green: '#14633A',
  onInk: '#FFFFFF',
  onInkMuted: '#AFBDD2',
  inkDivider: '#2B3B57',
  inkPill: '#17253C',
}

const dark: typeof light = {
  bg: '#070D18',
  surface: '#101B2E',
  ink: '#F2F5F9',
  text2: '#C3CDDC',
  text3: '#9AA8BE',
  disabled: '#8F9DB4',
  border: '#1E2B41',
  divider: '#1E2B41',
  tabBorder: '#1E2B41',
  red: '#B8111F',
  redText: '#FF8A86',
  blue: '#8DB4EE',
  green: '#5CCB92',
  onInk: '#0B1628',
  onInkMuted: '#3C4A60',
  inkDivider: '#2B3B57',
  inkPill: '#17253C',
}

export const THEME = { light, dark }
const T = NOCHE ? dark : light

/** Los colores del poste. Solo del poste y del logo: ni texto ni botones. */
export const POSTE = { rojo: '#C21524', blanco: '#F7F8FA', azul: '#2A5A9F', tubo: '#1C2A42' } as const
export const POSTE_ROJO = POSTE.rojo

const MARINO = {
  fondo: NOCHE ? '#101B2E' : '#0B1628', elevado: '#1A2942', borde: '#2B3B57', linea: '#2B3B57',
  t1: '#FFFFFF', t2: '#AFBDD2', t3: '#9FAFC7', dis: '#9FAFC7',
  ok: '#5CCB92', azul: '#8DB4EE', pausa: '#C3CDDC', rojo: '#FF8A86',
} as const

/**
 * LAS SUPERFICIES PINTADAS y el texto que va encima de cada una: t1 principal ·
 * t2 secundario · t3 ayuda · dis apagado. Las señales de color (ok, azul,
 * pausa, rojo) solo existen sobre la tinta, que es el panel marino.
 */
export const SOBRE = {
  tinta: MARINO,
  rojo: {
    fondo: '#B8111F', elevado: '#8B0A16', borde: '#E7A3A9', linea: '#D45661',
    t1: '#FFFFFF', t2: '#FFE4E3', t3: '#FFE4E3', dis: '#FFE4E3',
  },
  azul: {
    fondo: '#234E8D', elevado: '#1A3D72', borde: '#8DB4EE', linea: '#4A72AE',
    t1: '#FFFFFF', t2: '#DCE7F8', t3: '#DCE7F8', dis: '#DCE7F8',
  },
} as const
export type Superficie = keyof typeof SOBRE

/** Botón blanco: el principal sobre «Te toca» y sobre las pantallas marinas de entrada. */
export const BOTON_CLARO = { fondo: '#FFFFFF', texto: '#0B1628' } as const

/** Los radios. `boton` vale para botones y campos; `pill`, para lo redondo. */
export const RADIO = {
  pill: 999,
  hoja: 28,
  pintada: 26,
  tarjeta: 18,
  fila: 14,
  boton: 14,
  caja: 12,
} as const

/** Superficies del tema en uso. El nombre viene del sistema anterior; ya no hay
 *  cristal: todas son sólidas, para que el texto se lea igual en cualquier sitio. */
export const GLASS = {
  base: T.bg,
  fill: T.surface,
  fillStrong: T.surface,
  fillSoft: T.bg,
  border: T.border,
  hairline: T.divider,
  /** El borde de un botón de contorno: tiene que verse como botón (3 : 1). */
  contorno: NOCHE ? '#5F708C' : '#7F8DA4',
  ink: SOBRE.tinta.fondo,
  scrim: NOCHE ? 'rgba(0,0,0,0.62)' : 'rgba(11,22,40,0.5)',
  hoja: T.surface,
  radioCard: RADIO.tarjeta,
  radioFila: RADIO.fila,
  radioBoton: RADIO.boton,
}
export type Theme = typeof light

export const COLORS = {
  ...T,
  // ── compat NAVAJA → TURNO (no usar en código nuevo) ──
  redDark: T.redText,
  redLight: T.surface,
  /** Rojo legible sobre la tinta. */
  redSoft: SOBRE.tinta.rojo,
  blueLight: T.surface,
  /** La TINTA: superficie pintada oscura, igual en los dos temas. Su texto: onCarbon / onCarbonMid. */
  carbon: SOBRE.tinta.fondo,
  carbonEl: SOBRE.tinta.elevado,
  carbonBorder: SOBRE.tinta.borde,
  primary: T.ink,
  gold: T.red,
  purple: T.ink,
  purpleLight: T.surface,
  text: T.ink,
  textMid: T.text2,
  textLight: T.text3,
  line: T.border,
  canvas: T.bg,
  surfaceAlt: T.surface,
  borderSoft: T.divider,
  onCarbon: SOBRE.tinta.t1,
  onCarbonMid: SOBRE.tinta.t2,
  carbonDash: SOBRE.tinta.linea,
  success: T.green,
  successLight: T.surface,
  // Señales sobre la tinta.
  okNoche: SOBRE.tinta.ok,
  azulNoche: SOBRE.tinta.azul,
  ambarNoche: SOBRE.tinta.pausa,
  danger: T.redText,
  dangerLight: T.surface,
  warning: T.text2,
  warningLight: T.surface,
  info: T.blue,
  infoLight: T.surface,
}

// Una sola familia, Archivo (se carga en app/_layout.tsx). `mono` ya no es una
// letra de ancho fijo: para que los números no bailen se usa NUMEROS.
export const FONTS = {
  regular: 'Archivo_400Regular',
  medium: 'Archivo_500Medium',
  semibold: 'Archivo_600SemiBold',
  bold: 'Archivo_700Bold',
  mono: 'Archivo_500Medium',
  monoBold: 'Archivo_700Bold',
  // compat
  display: 'Archivo_700Bold',
  extrabold: 'Archivo_800ExtraBold',
} as const

/** Cifras del mismo ancho: relojes, precios y puestos no se mueven al cambiar. */
export const NUMEROS: { fontVariant: ['tabular-nums'] } = { fontVariant: ['tabular-nums'] }

export const SPACING = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32 } as const
export const SCREEN_PADDING = 20
export const SECTION_GAP = 22

// compat: usa RADIO (Regla 4).
export const RADIUS = { sm: RADIO.caja, md: RADIO.fila, lg: RADIO.tarjeta, xl: RADIO.pintada, pill: 999 } as const

export const TYPE = {
  number: { fontFamily: FONTS.monoBold, fontSize: 112, letterSpacing: -6, lineHeight: 118 },
  h1: { fontFamily: FONTS.bold, fontSize: 30, letterSpacing: -0.8 },
  h2: { fontFamily: FONTS.bold, fontSize: 40, letterSpacing: -1 },
  title: { fontFamily: FONTS.semibold, fontSize: 17 },
  body: { fontFamily: FONTS.regular, fontSize: 15 },
  bodyStrong: { fontFamily: FONTS.semibold, fontSize: 15 },
  meta: { fontFamily: FONTS.regular, fontSize: 13 },
  overline: { fontFamily: FONTS.semibold, fontSize: 13 },
  tab: { fontFamily: FONTS.semibold, fontSize: 11 },
} as const

// compat
export const FONT = {
  display: TYPE.h1,
  title: TYPE.title,
  subtitle: TYPE.bodyStrong,
  body: TYPE.body,
  caption: TYPE.meta,
  label: TYPE.overline,
} as const

export const KEYS = {
  USER_ID: 'turno_user_id',
  ROL: 'turno_rol',
  NEGOCIO_ID: 'turno_negocio_id',
  PERFIL_ID: 'turno_perfil_id',
}

export const ESTADOS_CITA = {
  creada: 'creada',
  confirmada: 'confirmada',
  no_confirmada: 'no_confirmada',
  en_camino: 'en_camino',
  atendida: 'atendida',
  no_llego: 'no_llego',
  cola_prioritaria: 'cola_prioritaria',
  cancelada: 'cancelada',
} as const

export const ESTADOS_COLA = {
  en_fila: 'en_fila',
  llamado: 'llamado',
  en_camino: 'en_camino',
  atendido: 'atendido',
  expirado: 'expirado',
  reinsertado: 'reinsertado',
  abandonado: 'abandonado',
} as const

// Color de texto por estado (listas).
export const ESTADO_COLOR: Record<string, keyof Theme> = {
  en_fila: 'text3',
  llamado: 'redText',
  en_camino: 'blue',
  en_silla: 'redText',
  atendiendo: 'redText',
  atendido: 'text3',
  atendida: 'text3',
  expirado: 'disabled',
  abandonado: 'disabled',
  reinsertado: 'text3',
  creada: 'text3',
  confirmada: 'ink',
  no_confirmada: 'text3',
  no_llego: 'redText',
  cola_prioritaria: 'ink',
  cancelada: 'disabled',
  disponible: 'green',
  descanso: 'text3',
}

export const PRIORIDAD_COLA = {
  cita_prioritaria: 1,
  digital: 2,
  fisica: 3,
} as const

export const TIEMPOS_DEFAULT = {
  anticipacion_minima_horas: 2,
  ventana_llegada_min: 10,
  gracia_cita_min: 5,
  aviso_turno_min: 20,
} as const

// ── Suscripción (modelo "por asiento, con piso y tope") ───────────
// El cliente es gratis. El barbero independiente paga el mínimo.
// El dueño paga mínimo × asientos (empleados + él mismo si atiende),
// con PISO en el mínimo y TOPE en el máximo: todo dueño paga al menos el
// mínimo (cuota de gestión del local), incluso el rentista que no atiende.
// Un dueño-barbero solo paga el mínimo.
// ⚠️ MONTOS PLACEHOLDER: ajústalos a tu mercado. En IAP, el precio real
// lo define el producto de App Store / Google Play; estos valores son
// para mostrar el plan y calcular asientos en la app.
export const SUSCRIPCION = {
  minimo: 500,        // precio por asiento / por barbero independiente
  maximo: 2000,       // tope mensual del dueño
  moneda: 'RD$',
  periodo: 'mes',
  // Estos 30 días SÍ existen desde la migración 86: el local nace con una
  // suscripción en prueba que caduca a los 30 de crearse, y turno_suscripcion()
  // dice cuántos quedan. Antes este número no lo leía nadie — ni la app ni la
  // base— y era solo una promesa escrita aquí.
  //
  // Quien lo cambie: cambiarlo aquí NO mueve nada. El 30 de verdad está en el
  // disparador turno_abrir_prueba (migración 86); los dos tienen que ir juntos.
  dias_prueba: 30,
} as const
