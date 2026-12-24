import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'expo-router'
import { View, ActivityIndicator } from 'react-native'
import { getAuthSession } from '../lib/auth'
import { getMiUsuario, getMisPuestos } from '../lib/db'
import { guardarSesion, limpiarSesion, getSesion } from '../lib/storage'
import { registrarPush } from '../lib/notificaciones'
import { NoCargo } from '../components/ui'
import { COLORS, SOBRE } from '../constants'
import type { RolUsuario, PanelActivo } from '../types'

export default function Index() {
  const router = useRouter()

  // Un fallo de red no es «no tienes cuenta»: se queda aquí y ofrece reintentar.
  // Mandarlo a la entrada hacía creer que había perdido la sesión.
  const [fallo, setFallo] = useState(false)
  const arrancar = useCallback(() => {
    setFallo(false)
    ;(async () => {
      // 1) ¿Hay sesión de Supabase Auth?
      const session = await getAuthSession()
      if (!session) { router.replace('/(auth)/login'); return }

      // 2) ¿El usuario ya completó su registro en turno_usuarios?
      const usuario = await getMiUsuario()
      if (!usuario) { router.replace('/(auth)/welcome'); return }

      // 3) Resolver rol/negocio desde membresías
      // Un local cerrado no cuenta: su panel seguía abriéndose como si nada, con
      // un código que ya no deja entrar a nadie.
      const todos = await getMisPuestos(usuario.id)
      const membresias = todos.filter(x => x.abierto)
      if (todos.length > 0 && membresias.length === 0) {
        await limpiarSesion()
        router.replace({ pathname: '/(auth)/welcome', params: { cerrado: todos[0].negocio } } as any)
        return
      }
      if (membresias.length === 0) {
        // Registrado pero sin negocio: continuar onboarding
        await limpiarSesion()
        router.replace('/(auth)/welcome')
        return
      }
      // Se respeta el panel que el usuario eligió con <CambiarRol />; si no hay
      // ninguno guardado, se prefiere el de dueño.
      const previa = await getSesion()
      const m = membresias.find(x => x.negocio_id === previa?.negocio_id && x.rol === previa?.rol)
        ?? membresias.find(x => x.negocio_id === previa?.negocio_id)
        ?? membresias.find(x => x.rol === 'dueno')
        // Antes la espera que el sitio donde sí puede entrar: una solicitud
        // pendiente no puede dejarle fuera de la barbería donde es cliente.
        ?? membresias.find(x => x.dentro) ?? membresias[0]
      const rol = m.rol as RolUsuario
      let perfil_id: string | undefined
      if (rol !== 'cliente') {
        perfil_id = m.perfil?.id
        // Barbero que todavía no está dentro → esperando, invitado o rechazado.
        if (rol !== 'dueno' && !m.dentro) {
          router.replace(`/(auth)/barbero-pendiente?negocio=${m.negocio_id}` as any); return
        }
      }
      // Panel: se conserva el elegido si sigue siendo posible. Un dueño que
      // atiende puede estar en "silla" aunque su rol siga siendo 'dueno'.
      let panel: PanelActivo = rol === 'cliente' ? 'cliente' : rol === 'dueno' ? 'barberia' : 'silla'
      if (previa?.panel === 'silla' && perfil_id) panel = 'silla'
      else if (previa?.panel === 'barberia' && rol === 'dueno') panel = 'barberia'

      await guardarSesion({ usuario_id: usuario.id, negocio_id: m.negocio_id, perfil_id, rol, panel })
      registrarPush() // fire-and-forget: registra/actualiza el token push del usuario

      if (panel === 'cliente') router.replace('/(app)/cliente/turno')
      else if (panel === 'barberia') router.replace('/(app)/dueno/dashboard')
      else router.replace('/(app)/barbero/silla')
    })().catch(() => setFallo(true))
  }, [router])
  useEffect(() => { arrancar() }, [arrancar])

  if (fallo) return (
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: COLORS.bg }}>
      <NoCargo que="tu cuenta" onReintentar={arrancar} />
    </View>
  )

  return (
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: SOBRE.tinta.fondo }}>
      <ActivityIndicator color="#FFFFFF" size="large" />
    </View>
  )
}
