/**
 * MI TURNO.
 *
 * Antes esta pantalla era una lista: el ticket del turno, debajo el catálogo
 * entero de barberos con sus servicios colgando, y entre medias dos botones
 * que volvían a abrir ese mismo catálogo. La decisión principal —¿cuánto
 * falta para lo mío?— competía con veinte precios.
 *
 * Ahora manda UNA TARJETA. Es el único objeto oscuro de la pantalla y funde
 * dos cosas que antes eran dos bloques con dos postes: cómo está la barbería y
 * cómo va tu turno. La regla que lo ordena está escrita en el componente:
 * si tienes turno manda tu turno y el local baja a nota al pie; si no lo
 * tienes, manda el local.
 *
 * Elegir barbero y servicio se fue a una hoja (components/hoja-pedir), y la
 * lista de precios a «Mi barbería», que es donde se va a mirar precios. Aquí
 * solo quedan las puertas.
 *
 * LO QUE SE CARGA SIN `.catch` ES LA LISTA DE TURNOS. Es la más peligrosa de
 * toda la app para tapar: si falla y devuelve vacío, el cliente que ESTÁ en la
 * fila lee que no tiene turno, se va del local y pierde el puesto. Lo demás
 * sí lo lleva — sin el estado de las sillas o sin las citas la pantalla
 * enseña menos, pero lo que enseña es verdad.
 */
import { View, StyleSheet, TouchableOpacity, Alert, ScrollView, RefreshControl } from 'react-native'
import { Text } from '../../../components/texto'
import { useEffect, useState, useCallback, useRef } from 'react'
import { useRouter, useLocalSearchParams } from 'expo-router'
import { useRecargaAlEnfocar } from '../../../lib/recarga'
import { Ionicons } from '@expo/vector-icons'
import { getSesion } from '../../../lib/storage'
import {
  getMisTurnosActivos, getTurnoExpirado, confirmarCita, cancelarCita, confirmarCamino, salirDeCola, etaCola, yaLlegue,
  getPerfilesNegocio, getNegocioById, getConfiguracion, puedeConfirmar, getMisCitas, getMiUsuario,
  getRatingsNegocio, getPuesto, getMiPreferido, getEstadoLocal, getResumenFila, getMisNegociosCliente,
  slotsDisponibles,
} from '../../../lib/db'
import { hora12, fechaLarga, fechaDeISO, dinero, ahoraEn } from '../../../lib/format'
import { avisos } from '../../../lib/notificaciones'
import { filaAbierta, aceptaCitas } from '../../../lib/atencion'
import { suscribirCola, suscribirMisCitas, suscribirEstadoPerfil, desuscribir } from '../../../lib/realtime'
import { COLORS, FONTS, GLASS, NUMEROS, SOBRE } from '../../../constants'
import { NoCargo, Button } from '../../../components/ui'
import TarjetaTurno, { TarjetaEsqueleto, soloConCita, type TurnoVivo } from '../../../components/tarjeta-turno'
import HojaPedir, { type Via } from '../../../components/hoja-pedir'
import HojaFila from '../../../components/hoja-fila'
import Hoja from '../../../components/hoja'
import { Titulo, Sub, Opcion, Nota, AhoraNo } from '../../../components/hoja-piezas'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

export default function MiTurno() {
  // El hueco de arriba lo dice el sistema, no un número: en un teléfono con
  // isla dinámica 72 px se quedaban cortos y en uno sin muesca sobraban.
  const insets = useSafeAreaInsets()
  const router = useRouter()
  // Se llega aquí desde la ficha de un barbero en «Mi barbería». Ese toque ya
  // eligió persona: la hoja se abre con él y solo queda el servicio.
  const params = useLocalSearchParams<{ perfil?: string; toque?: string }>()
  const [turnos, setTurnos] = useState<any[]>([])
  const [etas, setEtas] = useState<Record<string, number | null>>({})
  const [puede, setPuede] = useState<Record<string, boolean>>({})
  // El puesto REAL en la fila, no la columna posicion. Ver getPuesto.
  const [puestos, setPuestos] = useState<Record<string, number | null>>({})
  const [expirado, setExpirado] = useState<any>(null)
  const [negocio, setNegocio] = useState<any>(null)
  const [perfiles, setPerfiles] = useState<any[]>([])
  const [sillas, setSillas] = useState<any[]>([])
  const [resumen, setResumen] = useState({ delante: 0, espera_min: 0 })
  const [variosLocales, setVariosLocales] = useState(false)
  // Cuenta recién hecha: todavía no está en ninguna barbería. No es lo mismo
  // que un local sin sillas activas, y la tarjeta enseña otra cosa.
  const [sinLocal, setSinLocal] = useState(false)
  // La última consulta viva no llegó. Lo que se ve es lo de antes y se dice.
  const [desconectado, setDesconectado] = useState(false)
  // Cuándo se midió por última vez lo que se está enseñando. Ver `desdeMin`.
  const [medidoEn, setMedidoEn] = useState<number | null>(null)
  const [porDueno, setPorDueno] = useState(false)
  // El local puede apagar el doble servicio. La configuración ya se cargaba
  // aquí para `asignacion_por_dueno`; esto sale de la misma fila.
  const [dobleActivo, setDobleActivo] = useState(false)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [fallo, setFallo] = useState(false)
  const [accion, setAccion] = useState<string | null>(null)
  const [via, setVia] = useState<Via | null>(null)
  const [soloPerfil, setSoloPerfil] = useState<string | null>(null)
  const [hoja, setHoja] = useState<any>(null)
  const [citaSel, setCitaSel] = useState<any>(null)
  const [citas, setCitas] = useState<any[]>([])
  const [usuarioNombre, setUsuarioNombre] = useState('')
  const [ratings, setRatings] = useState<Record<string, { promedio: number; total: number }>>({})
  // Su barbero de confianza en este local (migración 83). Se marca en «Mi
  // barbería», que es donde está la ficha de cada uno.
  const [preferido, setPreferido] = useState<string | null>(null)
  // El próximo hueco de hoy cuando el local solo trabaja con cita. Ver más
  // abajo: es una consulta aparte porque solo hace falta en ese caso.
  const [hueco, setHueco] = useState<{ hora: string; mio: boolean } | null>(null)
  const [tic, setTic] = useState(0)

  // La ventana de llegada corre desde que el barbero llama (`expira_at`, que lo
  // pone turno_llamar_siguiente). El cliente nunca la vio: leía "es tu turno" y
  // no tenía forma de saber si le sobraban dos minutos o veinte. Se recalcula
  // sola cada 15 s — al minuto no hace falta más precisión y no merece despertar
  // la pantalla cada segundo.
  const quedan: Record<string, number | null> = {}
  void tic
  for (const t of turnos) {
    quedan[t.id] = t.expira_at
      ? Math.max(0, Math.ceil((new Date(t.expira_at).getTime() - Date.now()) / 60000))
      : null
  }
  // El mismo latido sirve para dos cosas: la ventana de llegada y la edad del
  // dato cuando se cayó la conexión. Sin la segunda, «hace 2 min» se quedaba
  // clavado en 2 aunque pasara media hora.
  const hayCuenta = turnos.some((t: any) => t.expira_at && t.estado !== 'atendiendo')
  useEffect(() => {
    if (!hayCuenta && !desconectado) return
    const i = setInterval(() => setTic(x => x + 1), 15000)
    return () => clearInterval(i)
  }, [hayCuenta, desconectado])

  const cargar = useCallback(async () => {
   try {
    setFallo(false)
    const ss = await getSesion()
    if (!ss?.usuario_id || !ss?.negocio_id) { setSinLocal(true); return }
    setSinLocal(false)
    /**
     * UNA TANDA, NO CUATRO.
     *
     * Esto iba en cuatro esperas encadenadas: las diez consultas de abajo,
     * DESPUÉS los locales del cliente, DESPUÉS el turno expirado, DESPUÉS
     * los relojes de cada turno. Con la red de un móvil cada espera son unos
     * cientos de milisegundos, y se notaba: la pantalla tardaba en pintar lo
     * que ya tenía.
     *
     * Los locales y el expirado no dependen de nada de la tanda —solo del
     * usuario, que ya está en la sesión— así que entran en ella. El expirado
     * se pide aunque haya turnos y se descarta si los hay: una consulta de
     * más EN PARALELO sale más barata que una espera de más en serie. Solo
     * los relojes siguen detrás, porque necesitan saber qué turnos hay.
     */
    const [ts, neg, perf, cfg, cts, yo, rt, pref, est, res, locs, exp] = await Promise.all([
      getMisTurnosActivos(ss.usuario_id, ss.negocio_id),
      getNegocioById(ss.negocio_id).catch(() => null),
      getPerfilesNegocio(ss.negocio_id, { soloAlDia: true }).catch(() => []),
      getConfiguracion(ss.negocio_id).catch(() => null),
      // Las citas reservadas también son "mi turno": tenerlas solo en Inicio
      // obligaba a recordar en qué pantalla estaba cada cosa.
      getMisCitas(ss.usuario_id, ss.negocio_id).catch(() => []),
      getMiUsuario().catch(() => null),
      getRatingsNegocio(ss.negocio_id).catch(() => ({})),
      getMiPreferido(ss.negocio_id).catch(() => null),
      getEstadoLocal(ss.negocio_id).catch(() => []),
      getResumenFila(ss.negocio_id).catch(() => ({ delante: 0, espera_min: 0 })),
      getMisNegociosCliente(ss.usuario_id).catch(() => []),
      getTurnoExpirado(ss.usuario_id, ss.negocio_id).catch(() => null),
    ])
    setPreferido(pref as string | null)
    setTurnos(ts as any[]); setNegocio(neg); setPerfiles(perf as any[]); setPorDueno(!!cfg?.asignacion_por_dueno)
    setSillas(est as any[]); setResumen(res as any)
    setDesconectado(false); setMedidoEn(Date.now())
    // Por defecto SÍ, igual que en la base (`coalesce(doble_servicio_activo,
    // true)`): un local sin fila de configuración no es un local que lo haya
    // apagado. Si la consulta falla, `cfg` es null y aquí da falso — en la duda
    // no se ofrece, que es lo mismo que hace el resto de la pantalla.
    setDobleActivo(cfg ? cfg.doble_servicio_activo !== false : false)
    setRatings(rt as any)
    setCitas(cts as any[]); setUsuarioNombre((yo as any)?.nombre ?? '')
    // El nombre del local solo se vuelve conmutador si hay a dónde conmutar.
    // Con un local, una flecha que no lleva a ningún sitio.
    setVariosLocales((locs as any[]).length > 1)
    setExpirado((ts as any[]).length === 0 ? exp : null)
    await calcularEtas(ts as any[])
   } catch {
    setFallo(true)
   } finally {
    setLoading(false); setRefreshing(false)
   }
  }, [])

  /**
   * Iba de uno en uno, con dos `await` en serie por turno. Con la conexión de un
   * móvil eso se nota: cada turno sumaba dos idas y vueltas ENCADENADAS, después
   * de las de arriba. Ahora van todas a la vez.
   */
  const calcularEtas = useCallback(async (ts: any[]) => {
    // Los tres `await` dentro de un mismo objeto literal NO van a la vez: se
    // evalúan en orden, así que cada turno esperaba su ETA, después su
    // puesto, después su cerrojo. Con Promise.all salen juntos.
    const res = await Promise.all(ts.map(async (t: any) => {
      const enFila = t.estado === 'en_fila'
      const [eta, puesto, puede] = await Promise.all([
        enFila ? etaCola(t.id).catch(() => null) : null,
        enFila ? getPuesto(t.id).catch(() => null) : null,
        puedeConfirmar(t.id).catch(() => false),   // gating R2
      ])
      return { id: t.id, eta, puesto, puede }
    }))
    const map: Record<string, number | null> = {}
    const pmap: Record<string, boolean> = {}
    const qmap: Record<string, number | null> = {}
    for (const r of res) { map[r.id] = r.eta; pmap[r.id] = r.puede; qmap[r.id] = r.puesto }
    setEtas(map); setPuede(pmap); setPuestos(qmap)
  }, [])

  /**
   * Lo que cambia mientras esperas es tu turno, su ETA y la fila del local. El
   * negocio, los barberos, la configuración y tu nombre no cambian porque
   * alguien más entre a la fila, y sin embargo se volvían a pedir con cada
   * evento y cada 60 s.
   */
  const cargarVivo = useCallback(async () => {
    const ss = await getSesion()
    if (!ss?.usuario_id || !ss?.negocio_id) return
    const [ts, cts, est, res] = await Promise.all([
      getMisTurnosActivos(ss.usuario_id, ss.negocio_id).catch(() => null),
      getMisCitas(ss.usuario_id, ss.negocio_id).catch(() => null),
      getEstadoLocal(ss.negocio_id).catch(() => null),
      getResumenFila(ss.negocio_id).catch(() => null),
    ])
    // `null` aquí es "no pude preguntar", no "no hay": borrar el turno de quien
    // ESTÁ en la fila le hace perder el puesto. Se conserva lo último que se
    // supo y se marca como viejo.
    setDesconectado(!ts || !est || !res)
    if (cts) setCitas(cts as any[])
    if (est) setSillas(est as any[])
    if (res) setResumen(res as any)
    if (ts && est && res) setMedidoEn(Date.now())
    if (!ts) return
    setTurnos(ts as any[])
    setExpirado((ts as any[]).length === 0 ? await getTurnoExpirado(ss.usuario_id, ss.negocio_id).catch(() => null) : null)
    await calcularEtas(ts as any[])
  }, [calcularEtas])

  /**
   * EL PRÓXIMO HUECO, SOLO CUANDO HACE FALTA.
   *
   * Con el local trabajando únicamente con cita, la cifra grande de la tarjeta
   * no tiene espera que enseñar. Enseñaba un guion: verdad inútil, porque deja
   * al cliente con la pregunta entera y le obliga a abrir la agenda para
   * saber a qué hora puede venir.
   *
   * Se pregunta por TU BARBERO primero, y si no tiene nada, por el resto en
   * orden. Las consultas salen a la vez —con cuatro barberos, en serie, eran
   * cuatro idas y vueltas antes de pintar nada— y la prioridad se aplica
   * después, sobre las respuestas.
   *
   * El servicio de referencia es el primero activo de cada uno: los huecos
   * dependen de cuánto dura el servicio, así que hace falta uno para poder
   * preguntar. No se busca el habitual del cliente porque el habitual es de
   * quien lo hace, y aquí todavía no se ha elegido con quién.
   *
   * Solo mira HOY. «Mañana a las nueve» no es una respuesta que merezca la
   * cifra principal: para eso está el botón de reservar, que abre la agenda.
   */
  const soloCitas = soloConCita(sillas as any)
  const hayTurno = turnos.length > 0
  useEffect(() => {
    if (!soloCitas || hayTurno) { setHueco(null); return }
    // Como cualquier `await` dentro de un efecto: si la pantalla se fue o los
    // datos cambiaron mientras la red iba y venía, lo que vuelve ya no vale.
    let vigente = true
    const candidatos = perfiles
      .filter((p: any) => aceptaCitas(p))
      .map((p: any) => ({ p, sv: (p.turno_servicios ?? []).find((x: any) => x.activo) }))
      .filter((c: any) => !!c.sv)
      .sort((a: any, b: any) => (b.p.id === preferido ? 1 : 0) - (a.p.id === preferido ? 1 : 0))
    if (candidatos.length === 0) { setHueco(null); return }
    const hoy = ahoraEn(negocio?.tz).fecha
    Promise.all(candidatos.map((c: any) =>
      slotsDisponibles(c.p.id, hoy, c.sv.id).catch(() => [] as string[])))
      .then(listas => {
        if (!vigente) return
        const i = listas.findIndex(l => l.length > 0)
        setHueco(i < 0 ? null
          : { hora: hora12(listas[i][0]), mio: candidatos[i].p.id === preferido })
      })
    return () => { vigente = false }
  }, [soloCitas, hayTurno, perfiles, preferido, negocio?.tz])

  /**
   * El parámetro se consume UNA vez: sin esto, cada vuelta a la pestaña
   * reabriría la hoja del barbero que se tocó hace media hora.
   *
   * Se marca como gastado en una ref y NO se borra con `setParams`. Borrarlo
   * sería tocar el estado de navegación de una pestaña para no volver a leer
   * un dato que ya leímos: un efecto de verdad —y con su re-render— para
   * resolver algo que es nuestro y que se acuerda aquí sin salir del
   * componente.
   */
  // `toque` cambia con cada pulsación: sin él, volver a tocar al mismo barbero
  // traía el mismo parámetro y no abría nada.
  const perfilParam = params.perfil
  const toque = `${params.perfil ?? ''}|${params.toque ?? ''}`
  const gastado = useRef<string | null>(null)
  useEffect(() => {
    if (!perfilParam || gastado.current === toque) return
    gastado.current = toque
    setSoloPerfil(perfilParam)
    setVia('fila')
  }, [perfilParam, toque])

  // Una acción dispara varios eventos de cola casi a la vez; se agrupan.
  const pendiente = useRef<any>(null)
  const refrescar = useCallback(() => {
    if (pendiente.current) clearTimeout(pendiente.current)
    pendiente.current = setTimeout(() => { pendiente.current = null; cargarVivo() }, 250)
  }, [cargarVivo])
  useEffect(() => () => { if (pendiente.current) clearTimeout(pendiente.current) }, [])

  /**
   * VOLVER A LA PANTALLA ES RECARGARLA ENTERA, incluida la primera vez.
   *
   * Antes el primer enfoque se saltaba —para no repetir la carga del
   * montaje— y los demás solo refrescaban el turno y las citas. Así, cambiar
   * tu barbero de confianza en «Mi barbería», o reservar y volver, dependía de
   * que montaje y enfoque llegaran en un orden concreto; y lo que no fuera
   * turno o cita (los barberos, sus precios, tu preferido) se quedaba viejo
   * hasta cerrar la app. Ver lib/recarga.
   */
  useRecargaAlEnfocar(cargar)

  useEffect(() => {
    /**
     * LO QUE SE ESCUCHA EN VIVO: la fila, mis citas y el estado de cada silla.
     *
     * Solo se escuchaba la fila. Una cita que el barbero confirmaba o
     * cancelaba, o un barbero que se ponía en pausa, no llegaban hasta el
     * refresco de cada minuto — o hasta cerrar y abrir la app. Las tres
     * tablas ya se publican en vivo desde la base; faltaba oírlas.
     *
     * Los tres avisos van al mismo `refrescar`, que agrupa los que llegan
     * juntos: una sola acción del barbero dispara varios a la vez.
     */
    const subs: any[] = []
    let vivo = true
    getSesion().then(ss => {
      if (!vivo || !ss?.negocio_id) return
      subs.push(suscribirCola(ss.negocio_id, () => refrescar()))
      subs.push(suscribirEstadoPerfil(ss.negocio_id, () => refrescar()))
      if (ss.usuario_id) subs.push(suscribirMisCitas(ss.usuario_id, () => refrescar()))
    })
    // El ETA envejece solo: la silla ocupada se vacía con el reloj, no con un
    // cambio en la base, así que sin este refresco el cliente ve una espera
    // que ya no es cierta.
    const t = setInterval(() => cargarVivo(), 60000)
    return () => { vivo = false; subs.forEach(desuscribir); clearInterval(t) }
  }, [cargarVivo, refrescar])

  /**
   * «Voy en camino» y «ya llegué» son dos botones con nombre propio: antes era
   * uno que cambiaba de sentido, y tocarlo dos veces decía «ya llegué» desde la
   * casa. Llegar sin que te hayan llamado se pregunta, porque el barbero va a
   * contar contigo de pie en el local.
   */
  function yaLlegueConfirmando(t: any) {
    if (t.estado !== 'en_fila') { responder(t, true); return }
    Alert.alert('¿Ya estás en el local?', 'Se lo decimos al barbero. Tu puesto en la fila no cambia.', [
      { text: 'Todavía no', style: 'cancel' },
      { text: 'Sí, estoy aquí', onPress: () => responder(t, true) },
    ])
  }
  async function responder(t: any, llego: boolean) {
    if (accion) return
    setAccion(t.id)
    try {
      const barbero = perfiles.find((p: any) => p.id === t.perfil_id)
      if (llego) {
        await yaLlegue(t.id)
        if (barbero?.usuario_id) avisos.barberoYaLlego(barbero.usuario_id, usuarioNombre || 'Tu cliente')
      } else {
        await confirmarCamino(t.id)
        if (barbero?.usuario_id) avisos.barberoVaEnCamino(barbero.usuario_id, usuarioNombre || 'Tu cliente')
      }
      await cargarVivo()
    }
    catch (e: any) { Alert.alert('Error', e.message ?? 'Intenta de nuevo.') } finally { setAccion(null) }
  }

  function salir(t: any) {
    Alert.alert('¿Salir de la fila?', 'Pierdes tu puesto. Si vuelves a entrar, vas al final.', [
      { text: 'Quedarme', style: 'cancel' },
      { text: 'Sí, salir', style: 'destructive', onPress: async () => {
        setAccion(t.id)
        try { await salirDeCola(t.id); await cargarVivo() }
        catch (e: any) { Alert.alert('Error', e.message ?? 'Intenta de nuevo.') } finally { setAccion(null) }
      } },
    ])
  }

  async function sobreCita(fn: () => Promise<any>) {
    if (accion) return
    setAccion('cita')
    try { await fn(); setCitaSel(null); await cargarVivo() }
    catch (e: any) { Alert.alert('No se pudo', e.message ?? 'Intenta de nuevo.') } finally { setAccion(null) }
  }
  function cancelarMiCita(c: any) {
    Alert.alert('¿Cancelar la cita?', `${c.turno_servicios?.nombre ?? 'Tu cita'}, ${fechaLarga(fechaDeISO(c.fecha))} a las ${hora12(c.hora_inicio)}.`, [
      { text: 'Conservarla', style: 'cancel' },
      { text: 'Cancelar la cita', style: 'destructive', onPress: () => sobreCita(async () => {
        await cancelarCita(c.id)
        const uid = c.turno_perfiles?.usuario_id
        if (uid) avisos.barberoCitaCancelada(uid, usuarioNombre || 'Un cliente', `${fechaLarga(fechaDeISO(c.fecha))} a las ${hora12(c.hora_inicio)}`)
      }) },
    ])
  }

  // E16 · El esqueleto tiene la forma de la tarjeta, así que lo que llega la
  // rellena en vez de sustituirla. Un aro girando no promete nada.
  if (loading) return (
    <View style={s.container}>
      <View style={{ padding: 16, paddingTop: insets.top + 12 }}><TarjetaEsqueleto /></View>
    </View>
  )
  if (fallo) return (
    <View style={s.center}>
      <NoCargo que="tu turno" onReintentar={() => { setLoading(true); cargar() }} />
    </View>
  )

  const abiertos = perfiles.filter((p: any) => filaAbierta(p))
  // Para "cualquiera disponible" hace falta UN servicio de referencia: el turno
  // entra sin barbero, pero sí con servicio (de ahí sale la duración y el ETA).
  const servicioComun = abiertos
    .flatMap((p: any) => (p.turno_servicios ?? []).filter((sv: any) => sv.activo))[0] ?? null

  /**
   * CUÁL DE MIS TURNOS MANDA EN LA TARJETA.
   *
   * Con un doble servicio hay dos vivos a la vez y solo una tarjeta. El que
   * manda no es el más nuevo —`getMisTurnosActivos` ordena por entrada al
   * revés— sino el más urgente: primero el que te están llamando, después el
   * que ya está en la silla, y al final el que espera. El otro baja a una
   * línea debajo, que es exactamente su peso: todavía no es asunto tuyo.
   */
  const PESO: Record<string, number> = { llamado: 0, en_camino: 1, atendiendo: 2, en_fila: 3 }
  const ordenados = [...turnos].sort((a: any, b: any) => {
    const d = (PESO[a.estado] ?? 9) - (PESO[b.estado] ?? 9)
    if (d) return d
    // A igualdad de estado, primero el que no espera a nadie: en un doble
    // servicio el segundo va detrás del primero, y leerlo al revés es leer el
    // futuro antes que el presente.
    return (a.espera_a_id ? 1 : 0) - (b.espera_a_id ? 1 : 0)
  })
  const principal = ordenados[0] ?? null
  const detras = ordenados.slice(1)

  const vivo: TurnoVivo | null = principal ? {
    id: principal.id,
    estado: principal.estado,
    codigo: principal.codigo ?? null,
    servicio: principal.turno_servicios?.nombre ?? null,
    barbero: principal.turno_perfiles?.turno_usuarios?.nombre ?? null,
    perfilId: principal.perfil_id ?? null,
    precio: principal.turno_servicios?.precio != null
      ? dinero(principal.turno_servicios.precio, negocio?.moneda) : null,
    llego: !!principal.llego_at,
    avisado: !!principal.en_camino_at,
    expiraAt: principal.expira_at ?? null,
  } : null
  // «Te toca» es la única pantalla roja: todo lo demás se aparta.
  const teToca = !!vivo && !vivo.llego && (vivo.estado === 'llamado' || vivo.estado === 'en_camino')

  function abrir(v: Via) {
    // Con el local repartiendo los turnos no hay barbero que elegir: la hoja
    // enseñaría una lista que no decide nada. Se entra derecho.
    if (v === 'fila' && porDueno) {
      if (!servicioComun || !abiertos.length) {
        Alert.alert('Ahora no se puede entrar', 'Ninguna silla está tomando gente en este momento.')
        return
      }
      setHoja({ negocio, perfil: undefined, servicio: servicioComun })
      return
    }
    setSoloPerfil(null)
    setVia(v)
  }

  return (
    <>
    <ScrollView style={[s.container, teToca && { backgroundColor: SOBRE.rojo.fondo }]}
      contentContainerStyle={{ flexGrow: 1, padding: 20, paddingTop: insets.top + 12, paddingBottom: 28 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); cargar() }} />}>

      {expirado && (
        <View style={s.expirado}>
          <Ionicons name="time-outline" size={20} color={COLORS.ink} />
          <View style={{ flex: 1 }}>
            <Text style={s.expT}>Tu turno expiró</Text>
            <Text style={s.expS}>No llegaste a tiempo cuando te llamaron. Puedes entrar de nuevo.</Text>
          </View>
        </View>
      )}

      <TarjetaTurno
        negocio={negocio}
        variosLocales={variosLocales}
        // El conmutador de locales vive en «Mi barbería» y solo ahí: dos
        // implementaciones del mismo selector es como empiezan a divergir.
        onCambiarLocal={() => router.push('/(app)/cliente/barberia')}
        sillas={sillas as any}
        delante={resumen.delante}
        esperaMin={resumen.espera_min}
        desconectado={desconectado}
        // Se recalcula con el mismo `tic` de 15 s que lleva la cuenta atrás:
        // un reloj más para esto sería despertar la pantalla dos veces.
        desdeMin={medidoEn != null ? Math.max(0, Math.floor((Date.now() - medidoEn) / 60000)) : null}
        sinLocal={sinLocal}
        onAgregarLocal={() => router.push('/(app)/cliente/buscar-barbero')}
        proximoHueco={hueco?.hora ?? null}
        deTuBarbero={!!hueco?.mio}
        turno={vivo}
        puesto={principal ? puestos[principal.id] ?? null : null}
        etaMin={principal ? etas[principal.id] ?? null : null}
        quedanMin={principal ? quedan[principal.id] ?? null : null}
        puedeAvisar={principal ? !!puede[principal.id] : false}
        ocupado={!!accion}
        onFila={() => abrir('fila')}
        onAgendar={() => abrir('cita')}
        onVoyEnCamino={() => principal && responder(principal, false)}
        onYaLlegue={() => principal && yaLlegueConfirmando(principal)}
        onCancelar={() => principal && salir(principal)}
      />

      {/* EL SEGUNDO SERVICIO DE LA VISITA. Una línea, no otra tarjeta: todavía
          no te toca, y darle el mismo tamaño haría dudar de cuál de los dos
          es el que corre. */}
      {detras.map((t: any) => (
        <View key={t.id} style={[s.detras, teToca && { borderTopColor: SOBRE.rojo.linea }]}>
          <Ionicons name="return-down-forward-outline" size={17} color={teToca ? SOBRE.rojo.t1 : COLORS.textMid} />
          <View style={{ flex: 1 }}>
            <Text style={[s.detrasT, teToca && { color: SOBRE.rojo.t1 }]}>Después: {t.turno_servicios?.nombre ?? 'tu otro servicio'}</Text>
            <Text style={[s.detrasM, teToca && { color: SOBRE.rojo.t2 }]}>
              {t.turno_perfiles?.turno_usuarios?.nombre ?? 'Sin asignar'}
              {t.turno_servicios?.duracion_min ? ` · ${t.turno_servicios.duracion_min} min` : ''}
            </Text>
          </View>
          <TouchableOpacity onPress={() => salir(t)} hitSlop={8} disabled={accion === t.id}>
            <Text style={[s.detrasX, teToca && { color: SOBRE.rojo.t1 }]}>Quitar</Text>
          </TouchableOpacity>
        </View>
      ))}

      {citas.length > 0 && !teToca && (
        <>
          <Text style={s.sec}>Tus citas</Text>
          {citas.map((c: any) => (
            <TouchableOpacity key={c.id} style={s.cita} onPress={() => setCitaSel(c)} activeOpacity={0.7} accessibilityRole="button">
              <View style={s.citaFecha}>
                <Text style={s.citaDia}>{fechaDeISO(c.fecha).getDate()}</Text>
                <Text style={s.citaMes}>
                  {fechaDeISO(c.fecha).toLocaleDateString('es', { month: 'short' }).replace('.', '')}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.citaServ}>{c.turno_servicios?.nombre ?? 'Servicio'}</Text>
                <Text style={s.citaMeta}>
                  {hora12(c.hora_inicio)} · {c.turno_perfiles?.turno_usuarios?.nombre ?? 'Sin asignar'}
                </Text>
                <Text style={s.citaDia2}>{ESTADO_CITA[c.estado] ?? ''}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={COLORS.textLight} />
            </TouchableOpacity>
          ))}
        </>
      )}

      {/* ASIGNACIÓN POR DUEÑO. La configuración existe desde el principio y
          esta pantalla la cargaba… y no la usaba: el cliente elegía barbero
          igual, en un local donde el dueño ha dicho que reparte él. Con ella
          encendida la hoja de elegir ni se abre, y se dice por qué en vez de
          dejar al cliente preguntándose qué pasó. */}
      {porDueno && !teToca && (
        <Text style={s.nota}>Aquí el local reparte los turnos: te toca el barbero que se desocupe.</Text>
      )}

      {/* Elegir con quién y qué. La misma hoja para las dos vías: lo que
          cambia es quién puede salir en ella. */}
      <HojaPedir
        via={via ?? 'fila'}
        visible={!!via}
        onClose={() => { setVia(null); setSoloPerfil(null) }}
        negocio={negocio}
        perfiles={perfiles}
        ratings={ratings}
        preferido={preferido}
        soloPerfil={soloPerfil}
        onCualquiera={servicioComun ? () => { setVia(null); setSoloPerfil(null); setHoja({ negocio, perfil: undefined, servicio: servicioComun }) } : undefined}
        onElegir={(p, sv) => {
          const v = via
          setVia(null); setSoloPerfil(null)
          if (v === 'fila') setHoja({ negocio, perfil: p, servicio: sv })
          // La agenda necesita su propia pantalla: hay que elegir día y hora,
          // y eso no cabe en una hoja encima de otra hoja.
          else router.push({ pathname: '/(app)/cliente/agendar', params: { perfil: p.id, servicio: sv.id } })
        }}
      />

      <HojaFila seleccion={hoja} visible={!!hoja} onClose={() => setHoja(null)} onEntrado={() => { setHoja(null); cargarVivo() }}
        abiertos={abiertos} dobleActivo={dobleActivo} />
    </ScrollView>

    <Hoja visible={!!citaSel} onClose={() => setCitaSel(null)}>
      {citaSel && (
        <>
          <Titulo>{citaSel.turno_servicios?.nombre ?? 'Tu cita'}</Titulo>
          <Sub>
            {`${fechaLarga(fechaDeISO(citaSel.fecha))} a las ${hora12(citaSel.hora_inicio)}`}
            {citaSel.turno_perfiles?.turno_usuarios?.nombre ? `, con ${citaSel.turno_perfiles.turno_usuarios.nombre}` : ''}
          </Sub>
          {(citaSel.estado === 'creada' || citaSel.estado === 'no_confirmada') ? (
            <>
              <Nota tono="gris">Confírmala para que tu barbero sepa que vienes.</Nota>
              <Button label="Confirmar que voy" variant="accent" loading={accion === 'cita'}
                onPress={() => sobreCita(() => confirmarCita(citaSel.id))} style={{ marginBottom: 12 }} />
            </>
          ) : <Nota tono="gris">Ya la confirmaste. Tu barbero te espera.</Nota>}
          <Opcion t="Cambiar el día o la hora" flecha disabled={!!accion} onPress={() => {
            const c = citaSel; setCitaSel(null)
            router.push({ pathname: '/(app)/cliente/agendar', params: { perfil: c.perfil_id, servicio: c.servicio_id, reagendar: c.id } })
          }} />
          <Opcion t="Cancelar la cita" rojo disabled={!!accion} onPress={() => cancelarMiCita(citaSel)} />
          <AhoraNo texto="Cerrar" onPress={() => setCitaSel(null)} />
        </>
      )}
    </Hoja>
    </>
  )
}

const ESTADO_CITA: Record<string, string> = {
  creada: 'Falta que la confirmes', no_confirmada: 'Falta que la confirmes', confirmada: 'Confirmada', en_camino: 'Vas en camino',
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: 'transparent' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'transparent' },

  expirado: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: GLASS.fill, borderWidth: 1, borderColor: GLASS.border, borderRadius: GLASS.radioCard, padding: 14, marginBottom: 14 },
  expT: { fontFamily: FONTS.semibold, fontSize: 16, color: COLORS.redText },
  expS: { fontFamily: FONTS.regular, fontSize: 14, lineHeight: 20, color: COLORS.textMid, marginTop: 2 },

  detras: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 13, borderTopWidth: 1, borderTopColor: GLASS.border },
  detrasT: { fontFamily: FONTS.semibold, fontSize: 15, color: COLORS.ink },
  detrasM: { fontFamily: FONTS.regular, fontSize: 14, color: COLORS.textMid, marginTop: 2 },
  detrasX: { fontFamily: FONTS.semibold, fontSize: 14, color: COLORS.danger },

  nota: { fontFamily: FONTS.regular, fontSize: 14, color: COLORS.textMid, marginTop: 14, lineHeight: 20 },

  sec: { fontFamily: FONTS.bold, fontSize: 20, letterSpacing: -0.4, color: COLORS.ink, marginTop: 18, marginBottom: 10 },
  cita: { flexDirection: 'row', alignItems: 'center', gap: 16, borderTopWidth: 1, borderTopColor: GLASS.border, paddingVertical: 13 },
  citaFecha: { width: 40, alignItems: 'center' },
  citaDia: { ...NUMEROS, fontFamily: FONTS.bold, fontSize: 24, color: COLORS.ink, lineHeight: 27 },
  citaMes: { fontFamily: FONTS.medium, fontSize: 13, color: COLORS.textMid },
  citaServ: { fontFamily: FONTS.semibold, fontSize: 16, color: COLORS.ink },
  citaMeta: { ...NUMEROS, fontFamily: FONTS.regular, fontSize: 14, color: COLORS.textMid, marginTop: 2 },
  citaDia2: { fontFamily: FONTS.regular, fontSize: 14, color: COLORS.textMid, marginTop: 1 },
})
