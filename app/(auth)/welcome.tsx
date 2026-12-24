import { View, TouchableOpacity, StyleSheet, ScrollView } from 'react-native'
import { Text } from '../../components/texto'
import { StatusBar } from 'expo-status-bar'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { FONTS, SOBRE, RADIO } from '../../constants'
import { cerrarSesion } from '../../lib/auth'
import { limpiarSesion } from '../../lib/storage'
import { Display } from '../../components/ui'
import { Enlace, Panel } from '../../components/onb'
import { confirmarEliminarCuenta } from '../../lib/cuenta'
import { TurnoLogo } from '../../components/TurnoLogo'

/**
 * TRES PUERTAS, NI UNA MÁS: cliente, barbero y dueño. El barbero que alquila un
 * sillón en un local que NO usa Turno no es un cuarto tipo de usuario — es un
 * barbero, y dónde trabaja se le pregunta en su camino (barbero-donde.tsx).
 *
 * El cliente va primero porque es casi todo el que abre la app. Las tres pesan
 * lo mismo: ninguna es «la buena».
 */
const PUERTAS = [
  { t: 'Soy cliente', d: 'Pide turno y reserva en tu barbería.', ruta: '/(auth)/cliente-codigo' },
  { t: 'Soy barbero', d: 'Atiendo clientes. También uñas, masajes o faciales.', ruta: '/(auth)/barbero-tipo' },
  { t: 'Tengo una barbería', d: 'Administro el local y a su equipo.', ruta: '/(auth)/negocio-tipo' },
] as const

export default function Welcome() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  // Viene del arranque cuando el único local que tenía está cerrado.
  const { cerrado } = useLocalSearchParams<{ cerrado?: string }>()
  async function salir() { await cerrarSesion(); await limpiarSesion(); router.replace('/(auth)/login') }
  return (
    <ScrollView style={{ flex: 1, backgroundColor: SOBRE.tinta.fondo }}
      contentContainerStyle={[s.c, { paddingTop: insets.top + 28, paddingBottom: insets.bottom + 28 }]}>
      <StatusBar style="light" />
      <TurnoLogo negative size={34} />
      <Display size={44} color={SOBRE.tinta.t1} style={{ marginTop: 36, marginBottom: 24 }}>¿Cómo vas a{'\n'}usar Turno?</Display>
      {!!cerrado && <Panel titulo={`${cerrado} está cerrado`}>Tu cuenta sigue igual. Elige qué quieres hacer ahora.</Panel>}
      {PUERTAS.map(p => (
        <TouchableOpacity key={p.t} style={s.puerta} activeOpacity={0.8} accessibilityRole="button"
          onPress={() => router.push(p.ruta as any)}>
          <View style={{ flex: 1 }}>
            <Text style={s.t}>{p.t}</Text>
            <Text style={s.d}>{p.d}</Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={SOBRE.tinta.t2} />
        </TouchableOpacity>
      ))}
      <Enlace texto="Cerrar sesión" onPress={salir} />
      {!!cerrado && <Enlace texto="Eliminar mi cuenta" onPress={() => confirmarEliminarCuenta(router)} />}
    </ScrollView>
  )
}

const s = StyleSheet.create({
  c: { flexGrow: 1, paddingHorizontal: 24, justifyContent: 'center' },
  puerta: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: SOBRE.tinta.elevado, borderWidth: 1, borderColor: SOBRE.tinta.borde, borderRadius: RADIO.tarjeta, padding: 18, marginBottom: 12 },
  t: { fontFamily: FONTS.bold, fontSize: 19, color: SOBRE.tinta.t1 },
  d: { fontFamily: FONTS.regular, fontSize: 15, lineHeight: 20, color: SOBRE.tinta.t2, marginTop: 3 },
})
