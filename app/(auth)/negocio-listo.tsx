import { useEffect, useState } from 'react'
import { useRouter } from 'expo-router'
import { Share, StyleSheet } from 'react-native'
import { Text } from '../../components/texto'
import { OnbScreen, BotonPrimario, Enlace, Panel } from '../../components/onb'
import { borrador, resetBorrador } from '../../lib/onboarding'
import { getHorariosPerfil, getMiUsuario } from '../../lib/db'
import { guardarSesion } from '../../lib/storage'
import { hora12 } from '../../lib/silla'
import { FONTS, SOBRE } from '../../constants'

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']

/**
 * EL CÓDIGO, EN UNA PANTALLA Y NO EN UN AVISO. Antes salía en un diálogo que se
 * cerraba con un toque, sin forma de mandarlo: y pasarlo es lo único que hace
 * que alguien pueda entrar.
 */
export default function NegocioListo() {
  const router = useRouter()
  const [d] = useState(() => ({ ...borrador }))
  const [horario, setHorario] = useState('')

  useEffect(() => {
    if (!d.codigoNuevo) { router.replace('/'); return }
    if (!d.perfilId) return
    getHorariosPerfil(d.perfilId).then((hs: any[]) => {
      const on = hs.filter(h => h.activo).sort((a, b) => ((a.dia_semana + 6) % 7) - ((b.dia_semana + 6) % 7))
      if (!on.length) return
      const igual = on.every(h => h.hora_inicio === on[0].hora_inicio && h.hora_fin === on[0].hora_fin)
      const dias = on.length === 1 ? DIAS[on[0].dia_semana] : `de ${DIAS[on[0].dia_semana]} a ${DIAS[on[on.length - 1].dia_semana]}`
      setHorario(igual ? `Abres ${dias}, de ${hora12(on[0].hora_inicio)} a ${hora12(on[0].hora_fin)}.` : `Abres ${dias}.`)
    }).catch(() => {})
  }, [d, router])

  async function entrar() {
    // Quien trabaja solo va a su silla, que es donde pasa el día; el arranque
    // le abría el panel de administrar un local con una sola persona.
    if (d.solo && d.perfilId && d.negocioId) {
      const u: any = await getMiUsuario().catch(() => null)
      if (u) await guardarSesion({ usuario_id: u.id, negocio_id: d.negocioId, perfil_id: d.perfilId, rol: 'dueno', panel: 'silla' })
    }
    resetBorrador(); router.replace('/')
  }

  return (
    <OnbScreen sinVolver avance={1} paso={d.solo ? 'Tu trabajo' : 'Tu barbería'}
      titulo={d.solo ? 'Ya tienes tu espacio' : `${d.nombreNegocio ?? 'Tu barbería'} ya está en Turno`}
      subtitulo={d.solo
        ? 'Pásales este código a tus clientes. Con él te piden turno y reservan contigo.'
        : 'Pásales este código a tu equipo y a tus clientes. Es el mismo para todos; a tu equipo lo apruebas tú.'}>
      <Panel kicker="Tu código">
        <Text style={s.codigo} selectable adjustsFontSizeToFit numberOfLines={1}>{d.codigoNuevo}</Text>
      </Panel>
      {!!horario && <Text style={s.nota}>{horario} Puedes cambiarlo en los ajustes de tu silla.</Text>}
      <BotonPrimario texto="Compartir código" onPress={() => {
        Share.share({ message: d.solo
          ? `Pídeme turno en la app Turno con este código: ${d.codigoNuevo}`
          : `Únete a ${d.nombreNegocio} en la app Turno con este código: ${d.codigoNuevo}` }).catch(() => {})
      }} />
      <Enlace texto="Entrar" onPress={entrar} />
    </OnbScreen>
  )
}

const s = StyleSheet.create({
  codigo: { fontFamily: FONTS.extrabold, fontSize: 44, lineHeight: 52, letterSpacing: 1, color: SOBRE.tinta.t1, marginTop: 4 },
  nota: { fontFamily: FONTS.regular, fontSize: 15, lineHeight: 21, color: SOBRE.tinta.t2, marginBottom: 12 },
})
