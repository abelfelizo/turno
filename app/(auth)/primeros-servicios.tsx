import { useState } from 'react'
import { useRouter } from 'expo-router'
import { View, TouchableOpacity, StyleSheet } from 'react-native'
import { Text, TextInput } from '../../components/texto'
import { Ionicons } from '@expo/vector-icons'
import { OnbScreen, BotonPrimario, Enlace } from '../../components/onb'
import { borrador, cerrarPaso, mensajeDeAlta, SERVICIOS_SUGERIDOS } from '../../lib/onboarding'
import { crearServicio } from '../../lib/db'
import { FONTS, SOBRE, RADIO } from '../../constants'

/**
 * LOS PRIMEROS SERVICIOS. Sin ninguno, el cliente entra, ve «abierto» y al tocar
 * lee «todavía no publicó sus servicios»: el local nacía cerrado sin saberlo.
 * Se marcan de una lista y solo se escribe el precio.
 */
export default function PrimerosServicios() {
  const router = useRouter()
  const [lista] = useState(() => SERVICIOS_SUGERIDOS[borrador.tipoServicio ?? 'barbero'])
  const [precio, setPrecio] = useState<Record<string, string>>({})
  const [marcado, setMarcado] = useState<Record<string, boolean>>({ [lista[0].nombre]: true })
  const [hechos, setHechos] = useState<Record<string, boolean>>({})
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState('')

  const seguir = () => cerrarPaso(router, '/(auth)/negocio-listo')
  const elegidos = lista.filter(x => marcado[x.nombre])

  async function guardar() {
    const falta = elegidos.find(x => !(Number(precio[x.nombre]) > 0))
    if (falta) { setError(`Escribe cuánto cobras por «${falta.nombre}».`); return }
    if (!borrador.perfilId) { seguir(); return }
    setCargando(true); setError('')
    try {
      // Uno a uno y recordando los que ya entraron: si se corta a la mitad,
      // reintentar no los duplica.
      const listos = { ...hechos }
      for (const x of elegidos) {
        if (listos[x.nombre]) continue
        await crearServicio({ perfil_id: borrador.perfilId, nombre: x.nombre, duracion_min: x.min, precio: Number(precio[x.nombre]) })
        listos[x.nombre] = true; setHechos({ ...listos })
      }
      seguir()
    } catch (e: any) {
      setError(mensajeDeAlta(e))
    } finally { setCargando(false) }
  }

  return (
    <OnbScreen sinVolver paso={borrador.solo ? 'Tu trabajo' : 'Tu barbería'} avance={0.9} titulo="¿Qué ofreces?"
      subtitulo="Marca lo que haces y pon tu precio. Sin al menos uno, nadie puede pedirte turno.">
      {lista.map(x => {
        const on = !!marcado[x.nombre]
        return (
          <View key={x.nombre} style={[s.fila, on && { borderColor: SOBRE.tinta.t1 }]}>
            <TouchableOpacity style={s.marca} disabled={cargando || hechos[x.nombre]} accessibilityRole="checkbox" accessibilityState={{ checked: on }}
              onPress={() => { setMarcado(v => ({ ...v, [x.nombre]: !on })); setError('') }}>
              <Ionicons name={on ? 'checkbox' : 'square-outline'} size={24} color={on ? SOBRE.tinta.t1 : SOBRE.tinta.t2} />
              <View style={{ flex: 1 }}>
                <Text style={s.t}>{x.nombre}</Text>
                <Text style={s.d}>{x.min} min</Text>
              </View>
            </TouchableOpacity>
            {on && (
              <View style={s.precio}>
                <Text style={s.moneda}>{borrador.moneda ?? 'RD$'}</Text>
                <TextInput style={s.input} keyboardType="number-pad" keyboardAppearance="dark" placeholder="0" placeholderTextColor={SOBRE.tinta.t3}
                  accessibilityLabel={`Precio de ${x.nombre}`} maxLength={6} editable={!cargando && !hechos[x.nombre]}
                  value={precio[x.nombre] ?? ''} onChangeText={t => { setPrecio(v => ({ ...v, [x.nombre]: t.replace(/\D/g, '') })); setError('') }} />
              </View>
            )}
          </View>
        )
      })}
      {!!error && <Text style={s.error} accessibilityLiveRegion="polite">{error}</Text>}
      <Text style={s.nota}>La duración, y otros servicios, los cambias en los ajustes de tu silla.</Text>
      <BotonPrimario texto="Guardar" onPress={guardar} cargando={cargando} disabled={elegidos.length === 0} />
      <Enlace texto="Lo hago después" onPress={seguir} disabled={cargando} />
    </OnbScreen>
  )
}

const s = StyleSheet.create({
  fila: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 68, backgroundColor: SOBRE.tinta.elevado, borderWidth: 1, borderColor: SOBRE.tinta.borde, borderRadius: RADIO.tarjeta, paddingHorizontal: 14, marginBottom: 10 },
  marca: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 66 },
  t: { fontFamily: FONTS.semibold, fontSize: 16, color: SOBRE.tinta.t1 },
  d: { fontFamily: FONTS.regular, fontSize: 14, color: SOBRE.tinta.t2, marginTop: 2 },
  precio: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: SOBRE.tinta.fondo, borderWidth: 1, borderColor: SOBRE.tinta.borde, borderRadius: RADIO.caja, paddingHorizontal: 10, height: 46 },
  moneda: { fontFamily: FONTS.regular, fontSize: 15, color: SOBRE.tinta.t2 },
  input: { width: 62, height: 44, fontFamily: FONTS.bold, fontSize: 17, color: SOBRE.tinta.t1, padding: 0 },
  error: { fontFamily: FONTS.regular, fontSize: 14, lineHeight: 19, color: SOBRE.tinta.rojo, marginTop: 4 },
  nota: { fontFamily: FONTS.regular, fontSize: 14, lineHeight: 20, color: SOBRE.tinta.t2, marginVertical: 8 },
})
