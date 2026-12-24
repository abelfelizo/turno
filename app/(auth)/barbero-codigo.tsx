import { useState } from 'react'
import { useRouter } from 'expo-router'
import { OnbScreen, Campo, BotonPrimario, Panel } from '../../components/onb'
import { borrador, mensajeDeAlta } from '../../lib/onboarding'
import { getNegocioPorCodigo } from '../../lib/db'

/**
 * Alta del barbero en un local.
 *
 * Antes había un paso previo preguntándole "¿eres empleado o rentas espacio?".
 * Esa pregunta no es suya: la modalidad la pone la barbería (`negocios.tipo`), y
 * el servidor la deriva de ahí. Preguntársela solo servía para que respondiera
 * algo que luego se ignora — o peor, para colarse como autónomo en un local de
 * empleados. Ahora se valida el código y se le DICE en qué entra.
 */
export default function BarberoCodigo() {
  const router = useRouter()
  const [codigo, setCodigo] = useState(borrador.codigo ?? '')
  const [negocio, setNegocio] = useState<any>(null)
  const [buscando, setBuscando] = useState(false)
  const [error, setError] = useState('')

  async function verificar() {
    setBuscando(true); setError(''); setNegocio(null)
    try {
      const n = await getNegocioPorCodigo(codigo)
      setNegocio(n)
    } catch (e: any) {
      setError(mensajeDeAlta(e))
    } finally { setBuscando(false) }
  }

  function continuar() {
    borrador.codigo = codigo.trim().toUpperCase()
    borrador.rol = negocio?.tipo === 'espacios_rentados' ? 'barbero_renta' : 'empleado'
    router.push('/(auth)/barbero-perfil')
  }

  const renta = negocio?.tipo === 'espacios_rentados'

  return (
    <OnbScreen paso="Tu trabajo" avance={0.75} titulo="Código del local"
      subtitulo="Pídeselo a quien administra la barbería donde trabajas.">
      <Campo label="Código de acceso" placeholder="ABC-1234" autoCapitalize="characters"
        autoCorrect={false} maxLength={16} value={codigo} error={error || null}
        onChangeText={(t: string) => { setCodigo(t); setNegocio(null); setError('') }} />

      {/* QUÉ CAMBIA SEGÚN LA MODALIDAD: quién pone las reglas y quién paga. Lo que
          no cambia es que el administrador tiene que aceptarte (migración 110). */}
      {negocio && (
        <Panel kicker="Vas a pedir entrar a" titulo={negocio.nombre}>
          {renta
            ? 'Alquila asientos: tú pones tus servicios, tus precios y tu horario, y pagas tu suscripción.'
            : 'Trabaja con empleados: el local pone los servicios, los precios y el horario, y cubre tu suscripción.'}
        </Panel>
      )}

      {negocio
        ? <BotonPrimario texto="Continuar" onPress={continuar} />
        : <BotonPrimario texto="Buscar" onPress={verificar} cargando={buscando} disabled={codigo.replace(/[^A-Za-z0-9]/g, '').length < 4} />}
    </OnbScreen>
  )
}
