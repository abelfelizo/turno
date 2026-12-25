import { useEffect, useState } from 'react'
import { useRouter } from 'expo-router'
import { OnbScreen, Campo, BotonPrimario } from '../../components/onb'
import { borrador, cerrarPaso, mensajeDeAlta, telefonoValido, ERROR_TELEFONO } from '../../lib/onboarding'
import { unirseProfesional, getDuenosNegocio, getNegocioById, getMiUsuario } from '../../lib/db'
import { avisos } from '../../lib/notificaciones'

export default function BarberoPerfil() {
  const router = useRouter()
  const [nombre, setNombre] = useState('')
  const [telefono, setTelefono] = useState('')
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState<{ campo: 'nombre' | 'telefono'; t: string } | null>(null)

  useEffect(() => {
    getMiUsuario().then((u: any) => {
      if (!u) return
      setNombre(v => v || (u.nombre ?? '')); setTelefono(v => v || (u.telefono ?? ''))
    }).catch(() => {})
  }, [])

  /** Nunca bloquea el alta: si el aviso falla, el barbero ya está dentro. */
  async function avisarAlDueno(negocioId?: string) {
    if (!negocioId) return
    try {
      const neg = await getNegocioById(negocioId).catch(() => null)
      for (const dueno of await getDuenosNegocio(negocioId)) {
        avisos.duenoSolicitud(dueno, nombre.trim(), (neg as any)?.nombre ?? 'tu local')
      }
    } catch { /* silencioso a propósito */ }
  }

  async function enviar() {
    if (nombre.trim().length < 2) { setError({ campo: 'nombre', t: 'Escribe tu nombre: es el que ven tus clientes.' }); return }
    if (!telefonoValido(telefono)) { setError({ campo: 'telefono', t: ERROR_TELEFONO }); return }
    setCargando(true); setError(null)
    try {
      const perfil = await unirseProfesional({
        codigo: borrador.codigo ?? '',
        tipo_servicio: borrador.tipoServicio ?? 'barbero',
        rol: borrador.rol ?? 'empleado',
        nombre: nombre.trim(),
        telefono: telefono.trim(),
      })
      // CASI SIEMPRE HAY QUE ESPERAR, PERO NO SIEMPRE.
      //
      // Esto lo puso la migración 94, que dejaba entrar ACTIVO al que se unía a
      // un local de asientos alquilados. La 110 le dio la vuelta —entrar lo
      // firman los dos, alquile o no— así que ese caso ya no existe.
      //
      // El `if` se queda, y no por costumbre: si el local ya te había INVITADO,
      // tu solicitud es el segundo sí y entras de una. Mandar a la sala de
      // espera a quien acaba de entrar es el fallo que esta bifurcación evita,
      // solo que ahora por el otro motivo.
      if ((perfil as any)?.aprobado && (perfil as any)?.activo) {
        cerrarPaso(router, '/')
      } else {
        // El dueño tenía que descubrir las solicitudes entrando al panel. Un
        // barbero esperando aprobación es alguien que no puede trabajar.
        avisarAlDueno((perfil as any)?.negocio_id)
        cerrarPaso(router, `/(auth)/barbero-pendiente?negocio=${(perfil as any)?.negocio_id ?? ''}`)
      }
    } catch (e: any) {
      setError({ campo: 'telefono', t: mensajeDeAlta(e) })
    } finally { setCargando(false) }
  }

  return (
    <OnbScreen paso="Tu trabajo" avance={1} titulo="Tus datos"
      subtitulo="Así te verán el administrador y los clientes.">
      <Campo label="Tu nombre" placeholder="Nombre y apellido" autoComplete="name" maxLength={60} value={nombre}
        onChangeText={t => { setNombre(t); setError(null) }} error={error?.campo === 'nombre' ? error.t : null} />
      <Campo label="Tu teléfono" placeholder="809 555 1234" keyboardType="phone-pad" autoComplete="tel" maxLength={20} value={telefono}
        onChangeText={t => { setTelefono(t); setError(null) }} error={error?.campo === 'telefono' ? error.t : null} />
      <BotonPrimario texto="Enviar solicitud" onPress={enviar} cargando={cargando} />
    </OnbScreen>
  )
}
