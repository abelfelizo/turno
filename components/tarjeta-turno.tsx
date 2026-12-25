/**
 * LA TARJETA DE MI TURNO — el único panel marino de la pantalla del cliente.
 *
 * Dos estados que no conviven:
 *   · con turno, MANDA TU TURNO: tu puesto, el poste y cuánto falta;
 *   · sin turno, MANDA EL LOCAL: cuánto esperarías si entras ahora.
 *
 * Cuando te llaman, la tarjeta se vuelve roja y la pantalla entera con ella
 * (app/(app)/cliente/turno.tsx): es la única pantalla roja de la app, y por eso
 * se entiende sin leerla.
 *
 * EL POSTE mide lo que falta: sube cada vez que atienden a alguien delante de
 * ti, y lleno y girando significa que te toca.
 */
import { rato } from '../lib/silla'
import { View, StyleSheet, TouchableOpacity, Animated } from 'react-native'
import { Text } from './texto'
import { useEffect, useRef, useState } from 'react'
import { Ionicons } from '@expo/vector-icons'
import { COLORS, FONTS, GLASS, SOBRE, BOTON_CLARO, RADIO, NUMEROS } from '../constants'
import Poste from './poste'
import { PuntoVivo } from './ui'
import { hora12, relojesDeSilla } from '../lib/format'
import type { SillaEstado } from './estado-local'

export type TurnoVivo = {
  id: string
  estado: string
  codigo?: string | null
  servicio?: string | null
  barbero?: string | null
  /** Para cruzarlo con las sillas y ver si TU barbero se puso en pausa. */
  perfilId?: string | null
  /** Ya formateado: la tarjeta no sabe en qué moneda cobra este local. */
  precio?: string | null
  /**
   * Ya dijo que está EN EL LOCAL (`llego_at`), no solo que venía.
   *
   * Son dos cosas distintas y confundirlas le costaba el turno a quien ya
   * había llegado: «voy en camino» avisa al barbero para que no llame al
   * siguiente, pero NO apaga la cuenta atrás de la ventana — ese reloj existe
   * para el que no aparece, y el que está de pie en la puerta ya apareció.
   * Mientras esto sea falso sigue habiendo un botón que tocar, aunque ya haya
   * dicho que viene.
   */
  llego?: boolean
  /** Avisó que viene sin que lo hayan llamado: sigue en su puesto. */
  avisado?: boolean
  /** Hasta cuándo lo esperan, cuando ya lo llamaron. */
  expiraAt?: string | null
}

type Props = {
  negocio?: { nombre?: string | null; ciudad?: string | null; sector?: string | null } | null
  /** Más de una barbería: el nombre se vuelve conmutador. */
  variosLocales?: boolean
  onCambiarLocal?: () => void

  sillas: SillaEstado[]
  delante: number
  esperaMin: number

  /**
   * La última consulta no llegó y lo que se ve es lo de antes.
   *
   * Vaciar la tarjeta sería mentir —diría que no hay nadie en el local
   * cuando lo que pasa es que no pudimos preguntar—, así que se conserva el
   * último dato y se marca. Un dato viejo etiquetado como viejo sigue
   * sirviendo; uno viejo disfrazado de fresco manda al cliente al local.
   */
  desconectado?: boolean

  /**
   * Minutos desde la última consulta que SÍ llegó.
   *
   * «Sin conexión» solo dice que ahora no hay línea; lo que decide si el
   * cliente puede fiarse del número es cuánto hace que se midió. Dos minutos
   * es la misma fila; veinte no se parece en nada.
   */
  desdeMin?: number | null

  /**
   * Todavía no está en ninguna barbería (cuenta recién hecha).
   *
   * No es lo mismo que un local sin sillas activas: ahí hay un local que
   * nombrar y una espera a que lo enciendan. Aquí no hay nada que enseñar, y
   * la tarjeta deja de informar para convertirse en la invitación.
   */
  sinLocal?: boolean

  /**
   * EL PRÓXIMO HUECO LIBRE, cuando el local solo trabaja con cita.
   *
   * Sin esto la cifra era un guion: «hoy solo con cita» y nada más. Es cierto
   * y es inútil — deja al cliente con la pregunta entera («¿a qué hora
   * entonces?») y obliga a abrir la agenda para averiguarlo. Con la hora
   * puesta, la tarjeta contesta lo mismo que contestaría el barbero por
   * teléfono: «hoy a las tres y media».
   *
   * Nunca dice el NOMBRE de quién tiene ese hueco. Con cuatro barberos,
   * elegir uno para enseñarlo es recomendarlo, y recomendar no le toca a la
   * app. `deTuBarbero` distingue lo único que el cliente sí decidió: si el
   * hueco es del que él marcó como suyo, o el primero del local.
   */
  proximoHueco?: string | null
  deTuBarbero?: boolean

  /** El turno activo, si lo hay. Manda sobre todo lo demás. */
  turno?: TurnoVivo | null
  puesto?: number | null
  etaMin?: number | null
  /** Minutos que quedan de ventana de llegada, cuando te llamaron. */
  quedanMin?: number | null

  /** El servidor deja avisar «voy en camino» solo cuando faltan pocos. */
  puedeAvisar?: boolean
  /** Una acción en curso: los botones esperan para no mandarla dos veces. */
  ocupado?: boolean

  onFila?: () => void
  /** Solo con `sinLocal`: la única puerta que tiene una cuenta recién hecha. */
  onAgregarLocal?: () => void
  onAgendar?: () => void
  onVoyEnCamino?: () => void
  onYaLlegue?: () => void
  onCancelar?: () => void
}

/**
 * ¿HAY ALGUIEN TOMANDO GENTE? ¿Y ES SOLO CON CITA?
 *
 * Las dos preguntas se contestan aquí y no dentro de la tarjeta porque la
 * pantalla también las necesita —para saber si merece la pena ir a buscar el
 * próximo hueco— y una regla copiada en dos sitios se corrige en uno.
 *
 * `fila_abierta === false` es un no del servidor; `null` o ausente es «no se
 * sabe», y el silencio nunca puede significar cerrado: dejaría a oscuras un
 * local abierto solo porque una respuesta vino cacheada.
 */
export function localAbierto(sillas: SillaEstado[]): boolean {
  return sillas.some(x => x.fila_abierta !== false)
}

export function soloConCita(sillas: SillaEstado[]): boolean {
  // El servidor manda la fila de una silla «solo citas» como cerrada, así que
  // no se puede exigir además que haya una abierta: nunca salía.
  return sillas.some(x => x.modo === 'solo_citas') && sillas.every(x => x.modo === 'solo_citas' || x.fila_abierta === false)
}

/** Cuánto del poste está lleno según tu puesto. Lleno del todo solo cuando te llaman. */
export const llenoPorPuesto = (puesto?: number | null) => puesto ? Math.min(0.85, 1.7 / (puesto + 1)) : 0

export default function TarjetaTurno(p: Props) {
  const llamado = !!p.turno && !p.turno.llego && (p.turno.estado === 'llamado' || p.turno.estado === 'en_camino')
  const sup = llamado ? SOBRE.rojo : SOBRE.tinta
  return (
    <>
      <View style={[s.card, { backgroundColor: sup.fondo }, llamado && s.cardRoja]}>
        <TouchableOpacity
          disabled={!p.variosLocales}
          onPress={p.onCambiarLocal}
          activeOpacity={0.75}
          accessibilityRole={p.variosLocales ? 'button' : undefined}
          accessibilityLabel={p.variosLocales ? `${p.negocio?.nombre ?? 'Tu barbería'}. Cambiar de barbería` : undefined}
          style={s.cab}>
          <Text style={[s.local, { color: sup.t2 }]} numberOfLines={1}>
            {p.sinLocal ? 'Bienvenido a Turno' : p.negocio?.nombre ?? 'Tu barbería'}
          </Text>
          {p.variosLocales && <Ionicons name="chevron-down" size={18} color={sup.t2} />}
        </TouchableOpacity>
        {p.turno ? (llamado ? <TeToca {...p} /> : <ConTurno {...p} />) : <SinTurno {...p} />}
      </View>
      {!p.turno && !p.sinLocal && p.sillas.length > 0 && <Sillas sillas={p.sillas} />}
    </>
  )
}

/** Mientras carga, la forma de lo que va a llegar. */
export function TarjetaEsqueleto() {
  return (
    <View style={[s.card, { backgroundColor: SOBRE.tinta.fondo }]} accessibilityLabel="Cargando">
      <View style={[s.hueso, { height: 16, width: '46%', marginTop: 0 }]} />
      <View style={[s.hueso, { height: 88, width: '40%', marginTop: 26 }]} />
      <View style={[s.hueso, { height: 18, width: '58%', marginTop: 16 }]} />
      <View style={[s.hueso, { height: 52, borderRadius: RADIO.boton, marginTop: 28 }]} />
    </View>
  )
}

/* ─────────────────────── SIN TURNO · manda el local ─────────────────────── */

function SinTurno(p: Props) {
  const abierto = localAbierto(p.sillas)
  const libres = p.sillas.filter(x => x.fila_abierta !== false && x.estado === 'libre').length
  const sinServicio = p.sillas.length === 0
  // El motivo del cierre solo se resume cuando TODAS dicen lo mismo.
  const motivos = Array.from(new Set(p.sillas.map(x => x.fila_motivo).filter(Boolean))) as string[]
  const motivoComun = !abierto && motivos.length === 1 ? motivos[0] : null
  const soloCitas = soloConCita(p.sillas)
  // Qué puertas tiene este local. Si `modo` falta se supone que las dos: el
  // silencio nunca puede cerrar una puerta que está abierta.
  const hayFila = p.sillas.some(x => (x.modo ?? 'ambos') !== 'solo_citas')
  const hayAgenda = p.sillas.some(x => (x.modo ?? 'ambos') !== 'solo_fila')

  // TODA LA FILA EN PAUSA no es el local cerrado: cerrado significa «vuelve
  // mañana» y pausa, «vuelve en veinte minutos». El servidor cuenta el descanso
  // como fila cerrada, así que hay que mirarlo aparte.
  const enFila = p.sillas.filter(x => (x.modo ?? 'ambos') !== 'solo_citas'
    && (x.fila_abierta !== false || x.estado === 'descanso'))
  const pausados = enFila.filter(x => x.estado === 'descanso')
  const todoEnPausa = enFila.length > 0 && pausados.length === enFila.length
  const vuelta = pausados.map(x => x.hasta).filter(Boolean).sort()[0] as string | undefined
  const directo = abierto && !todoEnPausa && !soloCitas && !(p.esperaMin > 0)

  if (p.sinLocal) return (
    <>
      <Text style={s.titular}>Aún no tienes barbería</Text>
      <Text style={s.motivo}>Entra con el código que te dan en el local y aquí verás tu turno.</Text>
      <Botones><Boton texto="Tengo un código" onPress={p.onAgregarLocal} /></Botones>
    </>
  )

  // Se lee lo más grave que sea cierto: «Abierto» encima de un dato de hace
  // diez minutos es peor que no decir nada.
  const rotulo =
    p.desconectado ? { texto: 'Sin conexión', color: COLORS.ambarNoche }
    : sinServicio ? { texto: 'Sin servicio por la app', color: COLORS.onCarbonMid }
    : todoEnPausa ? { texto: 'En pausa', color: COLORS.ambarNoche }
    : soloCitas ? { texto: 'Solo con cita', color: COLORS.azulNoche }
    : !abierto ? { texto: 'Cerrado', color: COLORS.onCarbonMid }
    : { texto: hayAgenda ? 'Abierto ahora' : 'Abierto, por orden de llegada', color: COLORS.okNoche }

  const gente = p.delante === 0 ? 'No hay nadie esperando.' : `Hay ${p.delante} ${p.delante === 1 ? 'persona' : 'personas'} esperando.`
  return (
    <>
      <View style={s.estadoFila}>
        <PuntoVivo color={rotulo.color} vivo={abierto && !p.desconectado} />
        <Text style={[s.estadoT, { color: rotulo.color }]}>{rotulo.texto}</Text>
        {p.desconectado && (
          <Text style={s.estadoDer} numberOfLines={1}>
            {p.desdeMin != null ? (p.desdeMin < 1 ? 'Datos de hace un momento' : `Datos de hace ${rato(p.desdeMin)}`) : 'Último dato conocido'}
          </Text>
        )}
      </View>

      {sinServicio ? (
        <Text style={s.motivo}>
          Todavía no atienden por la app. Puedes seguir yendo como siempre, y en cuanto la activen aparecerá aquí.
        </Text>
      ) : todoEnPausa ? (
        <>
          <Text style={s.titular}>{vuelta ? `Vuelven sobre las ${hora12(vuelta)}` : 'Volverán en un rato'}</Text>
          <Text style={s.motivo}>La fila guarda su orden. Podrás entrar cuando vuelvan.</Text>
        </>
      ) : soloCitas ? (
        p.proximoHueco ? (
          <>
            <Cifra valor={p.proximoHueco} />
            <Text style={s.frase}>{p.deTuBarbero ? 'Próxima hora libre con tu barbero, hoy.' : 'Próxima hora libre de hoy.'}</Text>
          </>
        ) : <Text style={s.motivo}>Hoy no quedan horas libres. Reserva para otro día.</Text>
      ) : !abierto ? (
        // El motivo viene del servidor palabra por palabra: es el mismo texto
        // con el que rechazaría el turno.
        <Text style={s.motivo}>
          {motivoComun ? motivoComun.charAt(0).toUpperCase() + motivoComun.slice(1) + '.' : 'Ahora no están tomando gente.'}
        </Text>
      ) : directo ? (
        <>
          <Text style={s.titular}>Pasas directo</Text>
          <Text style={s.motivo}>
            {gente}{libres > 0 ? ` ${libres === 1 ? 'Hay 1 silla libre' : `Hay ${libres} sillas libres`}.` : ''}
          </Text>
        </>
      ) : (
        <>
          <Cifra valor={String(p.esperaMin)} unidad="min" color={p.desconectado ? COLORS.onCarbonMid : undefined} />
          <Text style={s.frase}>de espera si entras ahora. {gente}</Text>
        </>
      )}

      {/* Las puertas salen solo si existen, y la fila solo si está abierta: un
          botón que falla al tocarlo es peor que ninguno. */}
      {!sinServicio && (hayFila || hayAgenda) && (
        <Botones>
          {abierto && !todoEnPausa && !soloCitas && hayFila && <Boton texto={directo ? 'Entrar ya' : 'Entrar a la fila'} onPress={p.onFila} />}
          {hayAgenda && (
            <Boton tipo={soloCitas ? 'principal' : 'contorno'} onPress={p.onAgendar}
              texto={abierto || todoEnPausa || soloCitas ? 'Reservar una cita' : 'Reservar para otro día'} />
          )}
        </Botones>
      )}
    </>
  )
}

/* ─────────────────────── CON TURNO · manda tu turno ─────────────────────── */

function ConTurno(p: Props) {
  const enSilla = p.turno?.estado === 'atendiendo'
  const enFila = p.turno?.estado === 'en_fila'
  const llego = !!p.turno?.llego
  // Ya lo llamaron y está en el local: pasa cuando quiera, sin reloj.
  const pasa = llego && !enFila && !enSilla
  const pausado = enFila && p.turno?.perfilId
    ? p.sillas.find(x => x.perfil_id === p.turno!.perfilId && x.estado === 'descanso') ?? null
    : null
  const detalle = [p.turno?.barbero ? `Con ${p.turno.barbero.split(' ')[0]}` : 'Con quien se desocupe primero',
    p.turno?.servicio, p.turno?.precio].filter(Boolean).join(' · ')

  return (
    <>
      <View style={s.conPoste}>
        <Poste lleno={enSilla ? 1 : llenoPorPuesto(p.puesto)} girando={pasa} />
        <View style={{ flex: 1, minWidth: 0 }}>
          {enSilla || pasa ? (
            <>
              <Text style={s.titularG}>{enSilla ? 'Te están atendiendo' : 'Pasa, te esperan'}</Text>
              {pasa && <Text style={s.frase}>El barbero sabe que estás aquí.</Text>}
            </>
          ) : (
            <>
              <Text style={s.rot}>{p.puesto === 1 ? 'Eres el siguiente' : 'Tu puesto'}</Text>
              <Cifra valor={p.puesto ? String(p.puesto) : '—'} grande />
              {p.etaMin != null && (
                <Text style={s.eta}>{p.etaMin <= 0 ? 'Te toca en cualquier momento' : `Unos ${p.etaMin} minutos`}</Text>
              )}
            </>
          )}
          <Text style={s.detalle}>{detalle}</Text>
          {!!p.turno?.codigo && <Text style={s.codigo}>Turno {p.turno.codigo}</Text>}
        </View>
      </View>

      {p.desconectado && (
        <Aviso icono="cloud-offline-outline">
          Sin conexión. Tu turno sigue en pie{p.desdeMin != null ? `; esto es de hace ${p.desdeMin < 1 ? 'un momento' : rato(p.desdeMin)}` : ''}.
        </Aviso>
      )}
      {pausado && (
        <Aviso icono="pause-circle-outline">
          Tu barbero salió un momento{pausado.hasta ? `, vuelve sobre las ${hora12(pausado.hasta)}` : ''}. Tu turno sigue en pie.
        </Aviso>
      )}
      {enFila && llego && <Aviso icono="checkmark-circle-outline">Ya estás en el local, y el barbero lo sabe.</Aviso>}
      {enFila && !llego && p.turno?.avisado && <Aviso icono="walk-outline">Avisaste que vienes en camino.</Aviso>}

      {!enSilla && (
        <Botones>
          {enFila && !llego && <Boton texto="Ya llegué al local" onPress={p.onYaLlegue} ocupado={p.ocupado} />}
          {enFila && !llego && !p.turno?.avisado && p.puedeAvisar && (
            <Boton tipo="contorno" texto="Voy en camino" onPress={p.onVoyEnCamino} ocupado={p.ocupado} />
          )}
          <Boton tipo="texto" texto="Salir de la fila" onPress={p.onCancelar} ocupado={p.ocupado} />
        </Botones>
      )}
    </>
  )
}

/** TE TOCA. La única pantalla roja de la app. */
function TeToca(p: Props) {
  // Al llegar a cero la frase cambia: «si se acaba el tiempo» con el reloj en
  // 0:00 deja a la persona sin saber si todavía tiene turno.
  const [agotado, setAgotado] = useState(false)
  const hasta = p.turno?.expiraAt
  useEffect(() => {
    const falta = hasta ? new Date(hasta).getTime() - Date.now() : null
    setAgotado(falta != null && falta <= 0)
    if (falta == null || falta <= 0) return
    const t = setTimeout(() => setAgotado(true), falta)
    return () => clearTimeout(t)
  }, [hasta])
  const viene = p.turno?.estado === 'en_camino'
  const quien = p.turno?.barbero?.split(' ')[0]
  return (
    <>
      <View style={[s.conPoste, { flex: 1, marginTop: 22 }]}>
        <Poste lleno={1} girando ancho={34} />
        <View style={{ flex: 1, minWidth: 0, justifyContent: 'center' }}>
          <Text style={s.teToca}>Te toca</Text>
          {p.turno?.expiraAt
            ? <Reloj hasta={p.turno.expiraAt} />
            : <Text style={[s.frase, { color: SOBRE.rojo.t1 }]}>{quien ? `${quien} te espera.` : 'Te esperan.'}</Text>}
          <Text style={[s.detalle, { color: SOBRE.rojo.t2 }]}>
            {[quien ? `${quien} te espera` : null, p.turno?.servicio].filter(Boolean).join(' · ')}
          </Text>
          <Text style={[s.detalle, { color: SOBRE.rojo.t2 }]}>
            {agotado ? 'Se acabó el tiempo. Si ya estás aquí, dilo ahora, antes de que llamen a otro.'
              : viene ? 'Avisaste que vienes. Dilo aquí en cuanto entres por la puerta.' : 'Si se acaba el tiempo, pierdes el turno.'}
          </Text>
          {p.desconectado && <Text style={[s.detalle, { color: SOBRE.rojo.t1 }]}>Sin conexión ahora mismo.</Text>}
        </View>
      </View>
      <Botones>
        <Boton tipo="blanco" texto="Ya llegué al local" onPress={p.onYaLlegue} ocupado={p.ocupado} />
        {!viene && <Boton tipo="vino" texto="Voy en camino" onPress={p.onVoyEnCamino} ocupado={p.ocupado} />}
        <Boton tipo="texto" texto="No puedo ir" onPress={p.onCancelar} ocupado={p.ocupado} />
      </Botones>
    </>
  )
}

/** La cuenta atrás. Tiene su propio segundero para no repintar la pantalla entera. */
function Reloj({ hasta }: { hasta: string }) {
  const [, tic] = useState(0)
  useEffect(() => { const t = setInterval(() => tic(x => x + 1), 1000); return () => clearInterval(t) }, [])
  const seg = Math.max(0, Math.round((new Date(hasta).getTime() - Date.now()) / 1000))
  return (
    <>
      <Cifra valor={`${Math.floor(seg / 60)}:${String(seg % 60).padStart(2, '0')}`} latiendo={seg <= 120} />
      <Text style={[s.frase, { color: SOBRE.rojo.t1, marginTop: 0 }]}>para llegar a la silla</Text>
    </>
  )
}

/** «1ro, 2do, 3ro»: el puesto como se dice. */
export function ordinal(n: number): string {
  const SUF: Record<number, string> = { 1: 'ro', 2: 'do', 3: 'ro', 4: 'to', 7: 'mo', 8: 'vo', 9: 'no' }
  return `${n}${SUF[n] ?? 'to'}`
}

/* ─────────────────────────────── piezas ─────────────────────────────────── */

export function Cifra({ valor, unidad, color = '#FFFFFF', grande, latiendo }: {
  valor: string; unidad?: string; color?: string
  /** El puesto en la fila: el número más grande de la app. */
  grande?: boolean; latiendo?: boolean
}) {
  // El latido va por `opacity` con el controlador nativo: por JavaScript se
  // pararía justo cuando la pantalla está ocupada recargando la fila.
  const alfa = useRef(new Animated.Value(1)).current
  useEffect(() => {
    if (!latiendo) { alfa.setValue(1); return }
    const ciclo = Animated.loop(Animated.sequence([
      Animated.timing(alfa, { toValue: 0.35, duration: 520, useNativeDriver: true }),
      Animated.timing(alfa, { toValue: 1, duration: 520, useNativeDriver: true }),
    ]))
    ciclo.start()
    return () => { ciclo.stop(); alfa.setValue(1) }
  }, [latiendo, alfa])
  const t = grande ? (valor.length > 2 ? 104 : 144) : valor.length > 5 ? 52 : 80
  return (
    <Animated.Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit
      style={[s.cifra, { color, opacity: alfa, fontSize: t, lineHeight: Math.round(t * 1.04), letterSpacing: -t * 0.045 }]}>
      {valor}{!!unidad && <Text style={s.unidad}> {unidad}</Text>}
    </Animated.Text>
  )
}

/** Las sillas, sueltas debajo del panel. El estado va en palabras, no solo en color. */
function Sillas({ sillas }: { sillas: SillaEstado[] }) {
  const COLOR: Record<string, string> = { libre: COLORS.green, atendiendo: COLORS.redText }
  const texto = (x: SillaEstado) => {
    if (x.estado === 'descanso') return x.hasta ? `Vuelve sobre las ${hora12(x.hasta)}` : 'En pausa'
    if (x.modo === 'solo_citas') return 'Solo con cita'
    if (x.fila_abierta === false) return 'Cerrado'
    const esperan = x.en_cola > 0 ? `${x.en_cola} ${x.en_cola === 1 ? 'espera' : 'esperan'}` : null
    if (x.estado === 'atendiendo') {
      const r = relojesDeSilla(x.desde, x.fin_estimado)
      return [r?.fin && !r.tarde ? `Libre sobre las ${r.fin}` : 'Atendiendo', esperan].filter(Boolean).join(' · ')
    }
    return esperan ?? 'Libre'
  }
  return (
    <View style={s.sillas}>
      {sillas.map(x => (
        <View key={x.perfil_id} style={s.silla}>
          <View style={[s.punto, { backgroundColor: x.fila_abierta === false ? COLORS.disabled : COLOR[x.estado] ?? COLORS.disabled }]} />
          <Text style={s.sillaN} numberOfLines={1}>{x.barbero ?? 'Barbero'}</Text>
          <Text style={s.sillaE} numberOfLines={1}>{texto(x)}</Text>
        </View>
      ))}
    </View>
  )
}

function Aviso({ icono, children }: { icono: keyof typeof Ionicons.glyphMap; children: React.ReactNode }) {
  return (
    <View style={s.aviso}>
      <Ionicons name={icono} size={18} color={SOBRE.tinta.t1} />
      <Text style={s.avisoT}>{children}</Text>
    </View>
  )
}

function Botones({ children }: { children: React.ReactNode }) {
  return <View style={s.botones}>{children}</View>
}
const BTN = {
  principal: { f: SOBRE.rojo.fondo, b: SOBRE.rojo.fondo, t: '#FFFFFF' },
  blanco: { f: BOTON_CLARO.fondo, b: BOTON_CLARO.fondo, t: BOTON_CLARO.texto },
  vino: { f: SOBRE.rojo.elevado, b: SOBRE.rojo.elevado, t: '#FFFFFF' },
  contorno: { f: 'transparent', b: '#5F708C', t: '#FFFFFF' },
  texto: { f: 'transparent', b: 'transparent', t: '#FFFFFF' },
}
function Boton({ texto, onPress, tipo = 'principal', ocupado }: { texto: string; onPress?: () => void; tipo?: keyof typeof BTN; ocupado?: boolean }) {
  const c = BTN[tipo]
  return (
    <TouchableOpacity onPress={onPress} disabled={ocupado} activeOpacity={0.85} accessibilityRole="button" accessibilityState={{ disabled: !!ocupado }}
      style={[s.btn, { backgroundColor: c.f, borderColor: c.b }, tipo === 'texto' && { minHeight: 44 }]}>
      <Text style={[s.btnT, { color: c.t }]}>{texto}</Text>
    </TouchableOpacity>
  )
}

const s = StyleSheet.create({
  card: { borderRadius: RADIO.pintada, padding: 20, marginBottom: 14 },
  // Sobre la pantalla roja: sin recuadro, y alta para que el poste mande.
  cardRoja: { flexGrow: 1, minHeight: 540, padding: 0, marginBottom: 0 },
  hueso: { backgroundColor: SOBRE.tinta.elevado, borderRadius: RADIO.caja, marginTop: 12 },
  cab: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 28 },
  local: { flexShrink: 1, fontFamily: FONTS.semibold, fontSize: 16 },

  estadoFila: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14 },
  estadoT: { fontFamily: FONTS.semibold, fontSize: 15 },
  estadoDer: { flex: 1, textAlign: 'right', fontFamily: FONTS.regular, fontSize: 13, color: SOBRE.tinta.t2 },

  conPoste: { flexDirection: 'row', gap: 22, marginTop: 18 },
  rot: { fontFamily: FONTS.semibold, fontSize: 17, color: SOBRE.tinta.t2 },
  cifra: { ...NUMEROS, fontFamily: FONTS.extrabold },
  unidad: { fontFamily: FONTS.semibold, fontSize: 26, letterSpacing: 0 },
  titular: { fontFamily: FONTS.bold, fontSize: 32, lineHeight: 37, letterSpacing: -0.8, color: '#FFFFFF', marginTop: 12 },
  titularG: { fontFamily: FONTS.bold, fontSize: 36, lineHeight: 41, letterSpacing: -1, color: '#FFFFFF' },
  teToca: { fontFamily: FONTS.extrabold, fontSize: 54, lineHeight: 60, letterSpacing: -2, color: '#FFFFFF' },
  frase: { fontFamily: FONTS.medium, fontSize: 17, lineHeight: 23, color: SOBRE.tinta.t2, marginTop: 4 },
  motivo: { fontFamily: FONTS.regular, fontSize: 16, lineHeight: 23, color: SOBRE.tinta.t2, marginTop: 10 },
  eta: { fontFamily: FONTS.semibold, fontSize: 20, color: '#FFFFFF', marginTop: 2 },
  detalle: { fontFamily: FONTS.regular, fontSize: 15, lineHeight: 21, color: SOBRE.tinta.t2, marginTop: 10 },
  codigo: { ...NUMEROS, fontFamily: FONTS.medium, fontSize: 14, color: SOBRE.tinta.t3, marginTop: 4 },

  aviso: { flexDirection: 'row', alignItems: 'flex-start', gap: 9, marginTop: 14 },
  avisoT: { flex: 1, fontFamily: FONTS.medium, fontSize: 15, lineHeight: 20, color: '#FFFFFF' },

  botones: { gap: 9, marginTop: 20 },
  btn: { minHeight: 52, borderRadius: RADIO.boton, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 8 },
  btnT: { fontFamily: FONTS.semibold, fontSize: 17, textAlign: 'center' },

  sillas: { marginBottom: 8 },
  silla: { flexDirection: 'row', alignItems: 'center', gap: 11, minHeight: 50, borderTopWidth: 1, borderTopColor: GLASS.border },
  punto: { width: 9, height: 9, borderRadius: 5 },
  sillaN: { flex: 1, fontFamily: FONTS.semibold, fontSize: 16, color: COLORS.ink },
  sillaE: { flexShrink: 1, fontFamily: FONTS.regular, fontSize: 14, color: COLORS.textMid },
})
