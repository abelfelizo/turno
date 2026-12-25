import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { ActivityIndicator, Alert, AppState, StyleSheet } from 'react-native'
import { Text } from '../../components/texto'
import { OnbScreen, BotonPrimario, Enlace, Panel } from '../../components/onb'
import { cerrarSesion } from '../../lib/auth'
import { confirmarEliminarCuenta } from '../../lib/cuenta'
import { getSesion, guardarSesion, limpiarSesion } from '../../lib/storage'
import { getMisInvitaciones, getMisPuestos, getMiUsuario, responderInvitacion } from '../../lib/db'
import { registrarPush } from '../../lib/notificaciones'
import { cerrarPaso } from '../../lib/onboarding'
import { suscribirPerfil, desuscribir } from '../../lib/realtime'
import { FONTS, SOBRE } from '../../constants'

/**
 * LA SALA DE ESPERA. Entrar a un local lo firman los dos (migración 110), así
 * que un barbero que no está dentro puede ser tres cosas distintas:
 *
 *   · espera: pidió entrar y falta el sí del local;
 *   · invitado: el que falta por firmar es él;
 *   · fuera: el local dijo que no, o dejó de trabajar ahí.
 *
 * Las tres enseñaban «Solicitud enviada», y a quien habían rechazado lo dejaban
 * esperando para siempre una respuesta que ya le habían dado.
 *
 * Se mira sola: en vivo, cada 15 segundos y al volver a la app. Antes solo en
 * vivo, y como nadie guardaba la sesión de quien espera, no llegaba a escuchar.
 */
type Puesto = Awaited<ReturnType<typeof getMisPuestos>>[number]
type Invitacion = { perfil_id: string; negocio_id: string; negocio: string; rol: string }

export default function BarberoPendiente() {
  const router = useRouter()
  const { negocio } = useLocalSearchParams<{ negocio?: string }>()
  const [puesto, setPuesto] = useState<Puesto | null>(null)
  const [invitacion, setInvitacion] = useState<Invitacion | null>(null)
  const [otros, setOtros] = useState(false)
  const [cargando, setCargando] = useState(true)
  const [fallo, setFallo] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [aviso, setAviso] = useState('')
  const yendo = useRef(false)
  const usuarioId = useRef('')

  const entrar = useCallback(async (p: { negocio_id: string; rol: string; perfil_id: string }) => {
    if (yendo.current) return
    yendo.current = true
    // La sesión del local nuevo, no la que hubiera: si no, el arranque le
    // devolvía al panel que tenía antes.
    await guardarSesion({ usuario_id: usuarioId.current, negocio_id: p.negocio_id, perfil_id: p.perfil_id, rol: p.rol as any, panel: 'silla' })
    cerrarPaso(router, '/')
  }, [router])

  const mirar = useCallback(async () => {
    const u = await getMiUsuario()
    if (!u) { router.replace('/'); return }
    usuarioId.current = u.id
    const [puestos, invs] = await Promise.all([getMisPuestos(u.id), getMisInvitaciones()])
    const trabajo = puestos.filter(p => p.rol !== 'cliente' && p.rol !== 'dueno')
    const ss = await getSesion()
    const mio = trabajo.find(p => p.negocio_id === (negocio || ss?.negocio_id)) ?? trabajo.find(p => !p.dentro) ?? null
    if (!mio) { router.replace('/'); return }
    if (mio.dentro && mio.perfil) { await entrar({ ...mio, perfil_id: mio.perfil.id }); return }
    setOtros(puestos.some(p => p.dentro && p.abierto))
    setInvitacion(invs.find(i => i.negocio_id === mio.negocio_id) ?? null)
    setPuesto(mio); setFallo(false); setCargando(false)
  }, [negocio, router, entrar])

  const cargar = useCallback(() => {
    setCargando(true); setFallo(false)
    mirar().catch(() => { setFallo(true); setCargando(false) })
  }, [mirar])
  useEffect(() => { cargar() }, [cargar])

  const perfilId = puesto?.perfil?.id
  useEffect(() => {
    if (!perfilId) return
    // Sin esto, el aviso de «te aprobaron» no tenía a qué teléfono llegar.
    registrarPush()
    const callado = () => { mirar().catch(() => {}) }
    const sub = suscribirPerfil(perfilId, callado)
    const reloj = setInterval(callado, 15000)
    const app = AppState.addEventListener('change', e => { if (e === 'active') callado() })
    return () => { desuscribir(sub); clearInterval(reloj); app.remove() }
  }, [perfilId, mirar])

  async function salir() { await cerrarSesion(); await limpiarSesion(); router.replace('/(auth)/login') }
  /** Sin local guardado, el arranque elige uno donde sí esté dentro. */
  async function irAMiPanel() { await limpiarSesion(); router.replace('/') }

  async function comprobar() {
    setOcupado(true); setAviso('')
    try { await mirar(); if (!yendo.current) setAviso('Todavía no te han contestado.') }
    catch { setAviso('No se pudo comprobar. Revisa tu conexión e inténtalo otra vez.') }
    finally { setOcupado(false) }
  }

  async function responder(acepta: boolean) {
    if (!invitacion) return
    setOcupado(true)
    try {
      await responderInvitacion(invitacion.perfil_id, acepta)
      if (acepta) await entrar(invitacion)
      else await mirar()
    } catch (e: any) {
      Alert.alert('No se pudo', e.message ?? 'Inténtalo de nuevo.')
    } finally { setOcupado(false) }
  }

  const pie = (
    <>
      {otros && <Enlace texto="Volver a mi panel" onPress={irAMiPanel} />}
      <Enlace texto="Cerrar sesión" onPress={salir} />
      {!otros && <Enlace texto="Eliminar mi cuenta" onPress={() => confirmarEliminarCuenta(router)} />}
    </>
  )

  if (cargando) return <OnbScreen sinVolver titulo="Un momento"><ActivityIndicator color={SOBRE.tinta.t1} /></OnbScreen>
  if (fallo || !puesto) return (
    <OnbScreen sinVolver titulo="Sin conexión" subtitulo="No pudimos ver cómo va tu solicitud.">
      <BotonPrimario texto="Reintentar" onPress={cargar} />
      <Enlace texto="Cerrar sesión" onPress={salir} />
    </OnbScreen>
  )

  if (invitacion) return (
    <OnbScreen sinVolver titulo={`${invitacion.negocio} te invitó`}
      subtitulo={invitacion.rol === 'barbero_renta'
        ? 'Entras alquilando tu asiento: tus servicios, tus precios y tu horario los pones tú.'
        : 'Entras como parte del equipo: el local pone los servicios, los precios y el horario.'}>
      <BotonPrimario texto="Aceptar y entrar" cargando={ocupado} onPress={() => responder(true)} />
      <Enlace texto="Rechazar" disabled={ocupado} onPress={() => Alert.alert('¿Rechazar la invitación?',
        `No entrarás a ${invitacion.negocio}.`,
        [{ text: 'Cancelar', style: 'cancel' }, { text: 'Rechazar', style: 'destructive', onPress: () => responder(false) }])} />
      {pie}
    </OnbScreen>
  )

  if (!puesto.perfil?.activo) return (
    <OnbScreen sinVolver titulo={`No estás en ${puesto.negocio}`}
      subtitulo="El local no aceptó la solicitud, o ya no trabajas ahí. Habla con quien lo administra, o elige otra forma de seguir.">
      <BotonPrimario texto="Usar otro código" onPress={() => router.push('/(auth)/barbero-tipo')} />
      <Enlace texto="Elegir otra opción" onPress={() => router.push('/(auth)/welcome')} />
      {pie}
    </OnbScreen>
  )

  return (
    <OnbScreen sinVolver titulo="Solicitud enviada" subtitulo={`Falta que ${puesto.negocio} te acepte.`}>
      <Panel titulo="Qué pasa ahora">
        Quien administra el local ya tiene tu solicitud. Cuando la acepte entras solo, y te llega un aviso si los tienes activados.
      </Panel>
      <BotonPrimario texto="Comprobar ahora" cargando={ocupado} onPress={comprobar} />
      {!!aviso && <Text style={s.aviso} accessibilityLiveRegion="polite">{aviso}</Text>}
      {pie}
    </OnbScreen>
  )
}

const s = StyleSheet.create({
  aviso: { fontFamily: FONTS.regular, fontSize: 15, lineHeight: 21, color: SOBRE.tinta.t2, textAlign: 'center', marginTop: 14 },
})
