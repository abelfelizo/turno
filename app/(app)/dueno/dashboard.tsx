/**
 * MI LOCAL · lo que pasa ahora en la barbería. Tablero: «D2 · Barbería · Cola».
 *
 * Solo hoy y solo lo que se mira de pie en el mostrador: cuántos esperan,
 * quién está libre, a quién le toca y lo que pide atención. Lo demás tiene su
 * pestaña: el dinero en Estadísticas, las personas en Equipo, la cartera en
 * Clientes, el código en Ajustes (aquí queda en pequeño, arriba, para
 * compartirlo). Antes esta pantalla lo tenía todo y la fila se repetía en la
 * pestaña Cola con la otra mitad de las acciones.
 *
 * Tres cosas no se deciden aquí, y se dice por qué en vez de esconderlas:
 *   · el orden de la fila, que lo lleva la regla (sin subir ni bajar);
 *   · el horario de cada silla (alargar inventa disponibilidad, migración 88);
 *   · lo que pasa en una silla ocupada, que lo cierra quien corta (76).
 */
import { rato } from '../../../lib/silla'
import { View, ScrollView, TouchableOpacity, StyleSheet, ActivityIndicator, RefreshControl, Alert, Share } from 'react-native'
import { Text } from '../../../components/texto'
import { useEffect, useState, useCallback } from 'react'
import { useRouter } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { getSesion, guardarSesion } from '../../../lib/storage'
import {
  getNegocioById, getColaActiva, getSolicitudesPendientes, getEstadisticasNegocio, getPerfilesNegocio,
  getConfiguracion, asignarCola, llamarA, getEstadoLocal, getLocalOperativo, marcarNoEsta, sacarDeCola,
} from '../../../lib/db'
import { suscribirCola, desuscribir } from '../../../lib/realtime'
import { avisos } from '../../../lib/notificaciones'
import { relojesDeSilla, fechaLarga, hora12 } from '../../../lib/format'
import { useRecargaAlEnfocar } from '../../../lib/recarga'
import { COLORS, FONTS, GLASS, SOBRE, RADIO, NUMEROS } from '../../../constants'
import { NoCargo } from '../../../components/ui'
import { Encabezado, Rotulo } from '../../../components/d2'
import { Titulo, Sub, Seccion, Nota, Opcion, AhoraNo, BotonRojo } from '../../../components/hoja-piezas'
import PanelBadge from '../../../components/panel-badge'
import Hoja from '../../../components/hoja'

const COLOR_SILLA: Record<string, string> = {
  libre: COLORS.success, atendiendo: COLORS.red, descanso: COLORS.textLight, inactivo: COLORS.disabled,
}
const ESTADO_TURNO: Record<string, { l: string; c: string }> = {
  en_fila: { l: 'En fila', c: COLORS.textLight },
  llamado: { l: 'Llamado', c: COLORS.redText },
  en_camino: { l: 'En camino', c: COLORS.blue },
  atendiendo: { l: 'En la silla', c: COLORS.redText },
}

/** «Ya llegó» manda sobre el estado: quien está de pie en el local no viene en camino. */
function estadoTurno(q: any): { l: string; c: string } {
  if (q?.llego_at && (q.estado === 'llamado' || q.estado === 'en_camino')) return { l: 'Ya llegó', c: COLORS.green }
  if (q?.estado === 'en_fila' && (q.llego_at || q.tipo_cola === 'fisica')) return { l: 'En el local', c: COLORS.green }
  return ESTADO_TURNO[q?.estado] ?? ESTADO_TURNO.en_fila
}

/**
 * Una línea que diga lo que está pasando en esa silla ahora mismo.
 *
 * El servidor marca «atendiendo» también cuando solo lo llamaron o hay una hora
 * bloqueada: con la fila delante se puede decir cuál de las tres es.
 */
function estadoTexto(e: any, llamado?: any): string {
  if (!e) return 'No aparece'
  if (e.estado === 'descanso') return e.hasta ? `En pausa · vuelve ${hora12(e.hasta)}` : 'En pausa'
  if (e.estado === 'inactivo') return 'Inactivo'
  if (llamado) return llamado.llego_at ? `${llamado.turno_usuarios?.nombre ?? 'Su cliente'} ya llegó` : `Llamó a ${llamado.turno_usuarios?.nombre ?? 'su cliente'}`
  if (e.estado === 'atendiendo' && !e.cliente && e.hasta) return `Hora bloqueada hasta las ${hora12(e.hasta)}`
  if (e.estado === 'atendiendo') return e.cliente ? `Atendiendo a ${e.cliente}` : 'Ocupada'
  return 'Libre'
}

/** Cuánto lleva esperando: el número con el que se decide a quién adelantar. */
function esperaDe(q: any): number | null {
  if (!q?.created_at) return null
  const m = Math.floor((Date.now() - new Date(q.created_at).getTime()) / 60000)
  return m > 0 ? m : null
}

export default function MiLocal() {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const [negocio, setNegocio] = useState<any>(null)
  const [cola, setCola] = useState<any[]>([])
  const [solicitudes, setSolicitudes] = useState(0)
  const [equipo, setEquipo] = useState<any[]>([])
  const [config, setConfig] = useState<any>(null)
  // Estado deducido de cada silla (turno_estado_local): si está ocupada, en
  // pausa o libre. `estado_actual` del perfil solo dice si acepta clientes.
  const [estados, setEstados] = useState<Record<string, any>>({})
  // «No pude preguntar» no es «nadie está al día»: sin esto un fallo de red
  // se leería como que ninguna silla ha pagado.
  const [estadosOk, setEstadosOk] = useState(false)
  const [perfilPropio, setPerfilPropio] = useState<string | null>(null)
  const [atendidosHoy, setAtendidosHoy] = useState(0)
  const [operativo, setOperativo] = useState(true)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [fallo, setFallo] = useState(false)
  const [sel, setSel] = useState<any>(null)
  const [ocupado, setOcupado] = useState(false)

  const cargar = useCallback(async () => {
    try {
      setFallo(false)
      const ss = await getSesion()
      if (!ss?.negocio_id) return
      setPerfilPropio(ss.perfil_id ?? null)
      const [neg, q, sol, est, st, eq, cfg, op] = await Promise.all([
        getNegocioById(ss.negocio_id),
        // La fila SIN `.catch`: esta pantalla ES la fila del local. Una lista
        // vacía por un fallo de red se lee como «no hay nadie esperando» con la
        // barbería llena.
        getColaActiva(ss.negocio_id),
        getSolicitudesPendientes(ss.negocio_id).catch(() => []),
        getEstadoLocal(ss.negocio_id).catch(() => null),
        getEstadisticasNegocio(ss.negocio_id).catch(() => null),
        getPerfilesNegocio(ss.negocio_id).catch(() => []),
        getConfiguracion(ss.negocio_id).catch(() => null),
        // Si falla se asume operativo: apagar el panel por un error de red
        // sería contarle al dueño que no ha pagado cuando sí ha pagado.
        getLocalOperativo(ss.negocio_id).catch(() => true),
      ])
      const mapa: Record<string, any> = {}
      for (const e of ((est ?? []) as any[])) mapa[e.perfil_id] = e
      setEstados(mapa); setEstadosOk(est != null); setOperativo(op as boolean)
      setNegocio(neg); setCola(q as any[]); setSolicitudes((sol as any[]).length)
      setAtendidosHoy((st as any)?.atendidosHoy ?? 0); setEquipo(eq as any[]); setConfig(cfg)
    } catch {
      setFallo(true)
    } finally {
      setLoading(false); setRefreshing(false)
    }
  }, [])
  const correr = useRecargaAlEnfocar(cargar)

  // En vivo: cualquier cambio en la fila del local recarga. Va atado al id del
  // local ya cargado, así que la limpieza siempre tiene la suscripción que
  // cerrar (antes se creaba después de desmontar y quedaban vivas de otro local).
  const negocioId: string | null = negocio?.id ?? null
  useEffect(() => {
    if (!negocioId) return
    const sub = suscribirCola(negocioId, () => { void correr() })
    return () => { desuscribir(sub) }
  }, [negocioId, correr])

  // Cambiar de panel es cambiar la sesión, no solo navegar: si solo navegas,
  // el distintivo sigue diciendo BARBERÍA sobre la pantalla de la silla.
  async function irAMiSilla() {
    const ss = await getSesion(); if (!ss) return
    await guardarSesion({ ...ss, panel: 'silla' })
    router.replace('/(app)/barbero/silla')
  }
  function abrirSilla(p: any) {
    if (p.id === perfilPropio) { void irAMiSilla(); return }
    router.push({
      pathname: '/(app)/dueno/barbero',
      params: { perfil: p.id, nombre: p.turno_usuarios?.nombre ?? 'Barbero', rol: p.rol ?? '' },
    } as any)
  }

  async function op(fn: () => Promise<any>, err: string) {
    setOcupado(true)
    try { await fn(); setSel(null); void correr() }
    catch (e: any) { Alert.alert(err, e.message ?? 'Intenta de nuevo.') }
    finally { setOcupado(false) }
  }

  if (loading) return <View style={s.center}><ActivityIndicator size="large" color={COLORS.ink} /></View>
  if (fallo) return <View style={s.center}><NoCargo que="tu local" onReintentar={() => { setLoading(true); void correr() }} /></View>

  const conEmpleados = negocio?.tipo !== 'espacios_rentados'
  // Con la renta, la fila de cada quien es suya y el servidor no se la enseña al
  // casero: la suma sale de lo que cada silla dice que tiene esperando.
  const enFila = cola.filter(c => c.estado === 'en_fila')
  const esperando = Math.max(enFila.length, Object.values(estados).reduce((n: number, e: any) => n + (e?.en_cola ?? 0), 0))
  const masEspera = enFila.map(esperaDe).filter((m): m is number => m != null).sort((a, b) => b - a)[0] ?? null

  const sillas = equipo.map((p: any) => {
    const e = estados[p.id]
    const llamado = cola.find(q => q.perfil_id === p.id && (q.estado === 'llamado' || q.estado === 'en_camino'))
    const r = e?.estado === 'atendiendo' && !llamado ? relojesDeSilla(e.desde, e.fin_estimado) : null
    const alDia = !estadosOk || !!e
    return {
      p, e, alDia, llamado,
      tu: p.id === perfilPropio,
      nombre: p.turno_usuarios?.nombre ?? 'Profesional',
      color: p.suspendido || !alDia || (e?.fila_abierta === false && e?.estado === 'libre') ? COLORS.textLight : COLOR_SILLA[e?.estado ?? 'inactivo'] ?? COLORS.textLight,
      cerrada: e?.fila_abierta === false,
      motivo: e?.fila_motivo ?? null,
      libreA: r?.fin ? (r.tarde ? `pasado ${rato(Math.abs(r.faltan ?? 0))}` : `libre ~${r.fin}`) : null,
      esperan: e?.en_cola ?? 0,
    }
  })
  const abiertas = sillas.filter(x => x.alDia && !x.p.suspendido && !x.cerrada && (x.e?.estado === 'libre' || x.e?.estado === 'atendiendo')).length
  const cerradas = sillas.filter(x => x.cerrada)
  const sinPagar = sillas.filter(x => !x.alDia)
  // EL LOCAL SIN NINGUNA SILLA AL DÍA (95 y 96): no se decide nada aquí, solo
  // se cuenta lo que ya pasa. Un panel apagado sin explicación se lee como un
  // martes tranquilo.
  const apagado = estadosOk && !operativo && equipo.length > 0

  // A quién se le puede asignar: sillas que trabajan hoy y hacen ese servicio.
  const candidatos = (item: any) => sillas.filter(x =>
    x.alDia && !x.p.suspendido && (!item?.tipo_servicio || x.p.tipo_servicio === item.tipo_servicio))

  /** ¿Es el siguiente de su silla? La misma cuenta que hace turno_llamar_a. */
  const esPrimero = (item: any) => {
    if (item?.estado !== 'en_fila' || item.espera_a_id || !conEmpleados) return false
    if (cola.some(q => q.perfil_id && q.perfil_id === item.perfil_id && ['llamado', 'en_camino', 'atendiendo'].includes(q.estado))) return false
    const suya = enFila.filter(q => !q.espera_a_id && (!item.perfil_id || q.perfil_id === item.perfil_id || !q.perfil_id))
    return suya[0]?.id === item.id
  }
  const nombreDe = (item: any) => String(item?.turno_usuarios?.nombre ?? 'este cliente').split(' ')[0]
  /** Las sillas que pueden recibirlo ya: libres y sin nadie llamado. */
  const desocupadas = (item: any) => candidatos(item).filter(x => x.e?.estado === 'libre'
    && !cola.some(q => q.perfil_id === x.p.id && ['llamado', 'en_camino', 'atendiendo'].includes(q.estado)))
  const llamar = async (item: any) => {
    const r: any = await llamarA(item.id)
    const min = r?.expira_at ? Math.max(1, Math.round((new Date(r.expira_at).getTime() - Date.now()) / 60000)) : 10
    if (item.cliente_id) avisos.clienteTuTurno(item.cliente_id, negocio?.nombre ?? 'el local', min)
  }
  const puedePasar = (item: any) => {
    if (item?.estado !== 'en_fila') return false
    if (config?.asignacion_por_dueno) return true
    const x = sillas.find(y => y.p.id === item.perfil_id)
    return conEmpleados && !!x && (x.p.suspendido || !x.alDia || x.cerrada)
  }

  const puedeSacar = (item: any) => {
    if (item?.estado !== 'en_fila') return false
    if (!item.perfil_id || item.perfil_id === perfilPropio) return true
    const rol = equipo.find((p: any) => p.id === item.perfil_id)?.rol
    return rol ? rol === 'empleado' : conEmpleados
  }
  const confirmarSacar = (item: any) => Alert.alert(`¿Sacar a ${nombreDe(item)} de la fila?`,
    'Deja de esperar y los demás suben. Podrá volver a entrar cuando quiera.', [
      { text: 'Volver', style: 'cancel' },
      { text: 'Sí, sacarlo', style: 'destructive', onPress: () => op(async () => {
        await sacarDeCola(item.id)
        if (item.cliente_id) avisos.clienteFueraDeLaFila(item.cliente_id, negocio?.nombre ?? 'El local')
      }, 'No se pudo sacar') },
    ])

  const codigo = negocio?.codigo_acceso ?? null

  return (
    <View style={s.container}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: insets.top + 14, paddingBottom: 32 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void correr() }} />}>
        <PanelBadge />
        <Encabezado
          titulo={negocio?.nombre ?? 'Mi local'}
          sub={fechaLarga()}
          derecha={codigo ? (
            <TouchableOpacity style={s.codigo} accessibilityRole="button" accessibilityLabel="Compartir el código del local"
              onPress={() => Share.share({ message: `Únete a ${negocio?.nombre} en Turno con el código ${codigo}` })}>
              <Text style={s.codigoL}>Código</Text>
              <Text style={s.codigoV}>{codigo}</Text>
            </TouchableOpacity>
          ) : null} />

        {/* LO QUE PIDE ATENCIÓN va antes que las cifras: es lo único de la
            pantalla que espera una respuesta del dueño. */}
        {solicitudes > 0 && (
          <TouchableOpacity style={s.aviso} onPress={() => router.push('/(app)/dueno/equipo')} accessibilityRole="button">
            <Text style={s.avisoT}>
              {solicitudes === 1 ? 'Un barbero quiere entrar' : `${solicitudes} barberos quieren entrar`}
            </Text>
            <Text style={s.avisoA}>Ver</Text>
          </TouchableOpacity>
        )}

        {apagado ? (
          <View style={s.apagado}>
            <Text style={s.apagadoT}>La fila está apagada</Text>
            <Text style={s.apagadoD}>
              {conEmpleados
                ? 'Ninguna silla de tu local está al día, así que por la app no entra nadie. Lo reservado sigue en pie y quien llegue al local se atiende igual.'
                : 'Ningún barbero de tu local tiene su silla al día, así que ninguno aparece en la app. Aquí cada uno paga la suya.'}
            </Text>
            <TouchableOpacity style={s.apagadoBtn} onPress={() => router.push('/(app)/dueno/config')} accessibilityRole="button">
              <Text style={s.apagadoBtnT}>{conEmpleados ? 'Ver la suscripción' : 'Ver la cuenta del local'}</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={s.panel}>
            <Text style={s.panelN} allowFontScaling={false}>{esperando}</Text>
            <Text style={s.panelT}>
              {esperando === 1 ? 'persona esperando' : 'personas esperando'}
              {masEspera ? `. La que más lleva, ${rato(masEspera)}` : ''}
            </Text>
            <Text style={s.panelD}>
              {atendidosHoy === 1 ? '1 atendido hoy' : `${atendidosHoy} atendidos hoy`} · {abiertas} de {sillas.length} {sillas.length === 1 ? 'silla abierta' : 'sillas abiertas'}
            </Text>
          </View>
        )}

        {/* LAS SILLAS. La del dueño va marcada «tú» y lleva a su panel: es la
            única puerta a su silla, en vez de dos filas sueltas que no decían
            cómo estaba. */}
        <Rotulo>{sillas.length === 1 && sillas[0].tu ? 'Tu silla' : `${conEmpleados ? 'Las sillas' : 'Quienes rentan'}${sillas.length ? ` · ${sillas.length}` : ''}`}</Rotulo>
        {sillas.length === 0 && (
          <Text style={s.vacio}>Todavía no trabaja nadie aquí. Invita a alguien desde Equipo.</Text>
        )}
        {sillas.map(x => (
          <TouchableOpacity key={x.p.id} style={s.fila} onPress={() => abrirSilla(x.p)} activeOpacity={0.7} accessibilityRole="button">
            <View style={[s.punto, { backgroundColor: x.color }]} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.nombre} numberOfLines={1}>
                {x.nombre}{x.tu ? <Text style={s.tu}>  (tú)</Text> : null}
              </Text>
              <Text style={s.meta} numberOfLines={1}>
                {x.p.suspendido ? ['Suspendido', x.esperan ? `${x.esperan} ${x.esperan === 1 ? 'espera' : 'esperan'}: pásalos a otra silla` : null].filter(Boolean).join(' · ')
                  : !x.alDia ? 'No está al día · no aparece en la app'
                  : !(x.p.turno_servicios ?? []).some((v: any) => v.activo) ? 'Sin servicios: nadie puede pedirle turno'
                  : [estadoTexto(x.e, x.llamado), x.libreA, x.cerrada ? 'fila cerrada' : null,
                     x.esperan ? `${x.esperan} ${x.esperan === 1 ? 'espera' : 'esperan'}` : null].filter(Boolean).join(' · ')}
              </Text>
            </View>
            <Text style={s.ir}>{x.tu ? 'Mi silla' : ''}</Text>
            <Ionicons name="chevron-forward" size={17} color={COLORS.textLight} />
          </TouchableOpacity>
        ))}
        {cerradas.length > 0 && !apagado && (
          <Text style={s.nota}>
            {cerradas.length === sillas.length
              ? `Nadie puede entrar a la fila por la app ahora${cerradas[0].motivo && cerradas.every(c => c.motivo === cerradas[0].motivo) ? `: ${cerradas[0].motivo}` : ''}.`
              : `${cerradas.length} de ${sillas.length} sillas tienen la fila cerrada.`}
            {' '}Quien llegue al local se atiende igual.
          </Text>
        )}
        {sinPagar.length > 0 && !apagado && (
          <Text style={s.nota}>
            {sinPagar.length === 1 ? 'Una silla no está al día' : `${sinPagar.length} sillas no están al día`}: no
            {sinPagar.length === 1 ? ' aparece' : ' aparecen'} en la app.
            {conEmpleados ? ' La suscripción cubre las más antiguas primero.' : ' Aquí cada barbero paga la suya.'}
          </Text>
        )}

        {/* QUIÉN ESTÁ ESPERANDO, en el orden en que se atiende. Todo lo que el
            dueño puede hacer con alguien vive en su hoja: asignarlo (si el
            local reparte) o marcar que no se presentó (si ya le tocó). */}
        {!apagado && (
          <>
            <Rotulo>Turnos de ahora{cola.length ? ` · ${cola.length}` : ''}</Rotulo>
            {cola.length === 0 && (
              <Text style={s.vacio}>{esperando > 0
                ? 'Cada quien lleva su propia fila. Aquí ves cuántos esperan en cada silla.'
                : 'Nadie en la fila ahora mismo.'}</Text>
            )}
            {cola.map((c: any, i: number) => {
              const e = estadoTurno(c)
              const sinAsignar = c.estado === 'en_fila' && !c.perfil_id
              const min = esperaDe(c)
              return (
                <TouchableOpacity key={c.id} style={s.fila} onPress={() => setSel(c)} activeOpacity={0.7} accessibilityRole="button">
                  <Text style={s.pos}>{i + 1}</Text>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={s.nombre} numberOfLines={1}>
                      {c.turno_usuarios?.nombre ?? 'Cliente'}
                      {c.prioridad === 1 ? <Text style={s.cita}>  tenía cita</Text> : null}
                    </Text>
                    <Text style={s.meta} numberOfLines={1}>
                      {[c.turno_servicios?.nombre ?? 'Servicio',
                        c.turno_perfiles?.turno_usuarios?.nombre ?? null,
                        c.espera_a_id ? 'espera su otro servicio' : null,
                        min && c.estado === 'en_fila' ? `lleva ${rato(min)}` : null].filter(Boolean).join(' · ')}
                    </Text>
                  </View>
                  {sinAsignar && config?.asignacion_por_dueno
                    ? <Text style={s.asignar}>Asignar</Text>
                    : <Text style={[s.estado, { color: sinAsignar ? COLORS.redText : e.c }]}>{sinAsignar ? 'Sin asignar' : e.l}</Text>}
                </TouchableOpacity>
              )
            })}
          </>
        )}
      </ScrollView>

      {/* LA HOJA DE UN TURNO. Lo que se puede hacer depende de en qué punto
          está, y lo que NO se puede se dice con su motivo. */}
      <Hoja visible={!!sel} onClose={() => setSel(null)}>
        <Titulo>{sel?.turno_usuarios?.nombre ?? 'Turno'}</Titulo>
        <Sub>
          {[sel?.turno_servicios?.nombre, estadoTurno(sel).l,
            sel?.turno_perfiles?.turno_usuarios?.nombre ? `con ${sel.turno_perfiles.turno_usuarios.nombre}` : 'sin asignar'].filter(Boolean).join(' · ')}
        </Sub>

        {sel?.estado === 'en_fila' && sel?.espera_a_id && (
          <Nota tono="gris">Está en su otro servicio. Su turno aquí se abre solo cuando termine.</Nota>
        )}
        {/* LLAMARLO DESDE EL MOSTRADOR. Solo al primero de su silla: el orden lo
            lleva la fila y el servidor rechaza adelantar a alguien. */}
        {esPrimero(sel) && sel.perfil_id && (
          <View style={{ marginTop: 12 }}>
            <BotonRojo texto={`Llamar a ${nombreDe(sel)}`} ocupado={ocupado} onPress={() => op(() => llamar(sel), 'No se pudo llamar')} />
          </View>
        )}
        {/* Sin silla no se le llama: vería «Te toca» sin saber con quién. */}
        {esPrimero(sel) && !sel.perfil_id && (
          <>
            <Seccion>{`Llamar a ${nombreDe(sel)}. ¿Con quién pasa?`}</Seccion>
            {desocupadas(sel).map(x => (
              <Opcion key={x.p.id} t={x.nombre + (x.tu ? ' (tú)' : '')} d="Libre ahora" disabled={ocupado}
                onPress={() => op(async () => { await asignarCola(sel.id, x.p.id); await llamar(sel) }, 'No se pudo llamar')} />
            ))}
            {desocupadas(sel).length === 0 && <Nota tono="gris">Ahora mismo no hay ninguna silla libre para este servicio.</Nota>}
          </>
        )}
        {sel?.estado === 'en_fila' && !sel?.espera_a_id && !esPrimero(sel) && (
          <Nota tono="gris">Hay alguien antes en esa fila. El orden no se salta.</Nota>
        )}
        {/* Pasarlo a otra silla: si el local reparte, siempre; si no, cuando la
            suya está suspendida o cerrada, que es cuando se quedaría parado. */}
        {puedePasar(sel) && (
          <>
            <Seccion>{sel?.perfil_id ? 'Pasárselo a otra silla' : 'Asignarlo sin llamar'}</Seccion>
            {candidatos(sel).filter(x => x.p.id !== sel?.perfil_id).map(x => (
              <Opcion key={x.p.id} t={x.nombre + (x.tu ? ' (tú)' : '')} d={estadoTexto(x.e, x.llamado) + (x.esperan ? ` · ${x.esperan} en su fila` : '')}
                disabled={ocupado} onPress={() => op(() => asignarCola(sel.id, x.p.id), 'No se pudo asignar')} />
            ))}
            {candidatos(sel).length === 0 && <Nota tono="gris">No hay ninguna silla trabajando que haga este servicio.</Nota>}
          </>
        )}

        {/* Sacarlo es de quien reparte la fila. En la silla alquilada, no. */}
        {puedeSacar(sel) && (
          <Opcion t="Sacarlo de la fila" d="Se le avisa. No cuenta como visita." rojo disabled={ocupado} onPress={() => confirmarSacar(sel)} />
        )}

        {(sel?.estado === 'llamado' || sel?.estado === 'en_camino') && (
          <>
            <Nota tono="gris">Ya le tocó. Si no aparece, márcalo: el turno pasa al siguiente y queda constancia.</Nota>
            <Opcion t="No se presentó" d="Se le llamó y no apareció" rojo disabled={ocupado}
              onPress={() => op(() => marcarNoEsta(sel.id), 'No se pudo marcar')} />
          </>
        )}
        {sel?.estado === 'atendiendo' && (
          <Nota tono="gris">
            Lo está atendiendo {sel?.turno_perfiles?.turno_usuarios?.nombre ?? 'un barbero'}. Lo que pase en esa silla lo cierra quien está cortando.
          </Nota>
        )}
        <AhoraNo texto="Cerrar" onPress={() => setSel(null)} />
      </Hoja>
    </View>
  )
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: 'transparent' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'transparent' },
  codigo: { borderWidth: 1, borderColor: GLASS.border, paddingHorizontal: 12, paddingVertical: 7, alignItems: 'flex-end', borderRadius: 999, backgroundColor: GLASS.fillStrong },
  codigoL: { fontFamily: FONTS.semibold, fontSize: 13, color: COLORS.textLight },
  codigoV: { fontFamily: FONTS.monoBold, fontSize: 17, color: COLORS.ink, letterSpacing: 1 },
  aviso: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 16, backgroundColor: GLASS.fill, borderWidth: 1.5, borderColor: GLASS.contorno, paddingHorizontal: 16, minHeight: 52, borderRadius: RADIO.boton },
  avisoT: { flex: 1, fontFamily: FONTS.semibold, fontSize: 15, color: COLORS.ink },
  avisoA: { fontFamily: FONTS.semibold, fontSize: 15, color: COLORS.redText },
  apagado: { marginTop: 18, borderWidth: 1, borderColor: GLASS.border, padding: 14, borderRadius: GLASS.radioCard, backgroundColor: GLASS.fill },
  apagadoT: { fontFamily: FONTS.semibold, letterSpacing: -0.2, fontSize: 17, color: COLORS.ink },
  apagadoD: { fontFamily: FONTS.regular, fontSize: 13, lineHeight: 19, color: COLORS.textMid, marginTop: 6 },
  apagadoBtn: { height: 44, borderWidth: 1, borderColor: GLASS.border, alignItems: 'center', justifyContent: 'center', marginTop: 12, borderRadius: RADIO.boton, backgroundColor: GLASS.fillStrong },
  apagadoBtnT: { fontFamily: FONTS.semibold, fontSize: 14, color: COLORS.ink },
  panel: { marginTop: 18, borderRadius: RADIO.pintada, backgroundColor: SOBRE.tinta.fondo, padding: 20 },
  panelN: { ...NUMEROS, fontFamily: FONTS.extrabold, fontSize: 80, lineHeight: 84, letterSpacing: -3.6, color: SOBRE.tinta.t1 },
  panelT: { fontFamily: FONTS.semibold, fontSize: 18, lineHeight: 24, color: SOBRE.tinta.t1 },
  panelD: { fontFamily: FONTS.regular, fontSize: 15, lineHeight: 21, color: SOBRE.tinta.t2, marginTop: 8 },
  vacio: { fontFamily: FONTS.regular, fontSize: 14, color: COLORS.textMid, paddingVertical: 18 },
  fila: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, borderTopWidth: 1, borderTopColor: GLASS.border },
  punto: { width: 10, height: 10, borderRadius: 5 },
  pos: { width: 32, fontFamily: FONTS.monoBold, fontSize: 14, color: COLORS.ink, textAlign: 'center' },
  nombre: { fontFamily: FONTS.semibold, fontSize: 15, color: COLORS.ink },
  tu: { fontFamily: FONTS.semibold, fontSize: 13, color: COLORS.redText },
  cita: { fontFamily: FONTS.semibold, fontSize: 13, color: COLORS.blue },
  meta: { fontFamily: FONTS.regular, fontSize: 13, color: COLORS.textLight, marginTop: 2 },
  ir: { fontFamily: FONTS.semibold, fontSize: 12, color: COLORS.blue },
  estado: { fontFamily: FONTS.semibold, fontSize: 13 },
  asignar: { fontFamily: FONTS.semibold, fontSize: 13, color: COLORS.onInk, backgroundColor: COLORS.ink, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, overflow: 'hidden' },
  nota: { fontFamily: FONTS.regular, fontSize: 13, lineHeight: 18, color: COLORS.textMid, marginTop: 10 },
})
