/**
 * PRIVACIDAD. Dice lo que la app hace de verdad; si cambia lo que se guarda o
 * quién lo ve, cambia este texto. La copia pública en la web tiene que decir lo mismo.
 */
import { ScrollView, View, StyleSheet, TouchableOpacity } from 'react-native'
import { Text } from '../components/texto'
import { useRouter } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { COLORS, FONTS, GLASS } from '../constants'
import { Display } from '../components/ui'

const PARTES: [string, string][] = [
  ['Qué guardamos', 'Tu nombre, tu correo y tu teléfono. Tus turnos, tus citas y las visitas que haces. Si las escribes, tus preferencias y tus alergias. Si trabajas en una barbería, también tu foto, tus servicios, tu horario y lo que cobras.'],
  ['Para qué', 'Para guardarte el puesto, avisarte cuando te toca y que tu barbero sepa cómo atenderte. No vendemos tus datos ni ponemos publicidad.'],
  ['Quién lo ve', 'La barbería donde pides turno ve tu nombre, tu teléfono, tus visitas ahí y lo que hayas escrito en tus preferencias. Tu barbero puede tener notas propias sobre tu corte. Los demás clientes no ven tu teléfono.'],
  ['Las reseñas', 'Cuando calificas una visita, tu barbero y los clientes del local pueden leer lo que escribiste.'],
  ['Avisos', 'Si los activas, guardamos un identificador de tu teléfono para mandarte los avisos. Se borra al cerrar sesión.'],
  ['Quién nos ayuda', 'Los datos están en los servidores de Supabase. Los avisos pasan por Expo, Google y Apple, y los correos con el código por nuestro proveedor de correo.'],
  ['Borrar tu cuenta', 'En Ajustes, "Eliminar mi cuenta". Borramos tu nombre, tu correo, tu teléfono y tus preferencias, y cancelamos lo que tengas abierto. Las visitas pasadas quedan en las cuentas de la barbería, ya sin tu nombre, y el correo con el que entrabas queda solo en el registro de acceso.'],
]

export default function Privacidad() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  return (
    <ScrollView style={{ flex: 1, backgroundColor: COLORS.bg }}
      contentContainerStyle={{ padding: 20, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32 }}>
      <TouchableOpacity style={s.volver} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        accessibilityRole="button" accessibilityLabel="Volver">
        <Ionicons name="chevron-back" size={22} color={COLORS.ink} />
      </TouchableOpacity>
      <Display size={30}>Privacidad</Display>
      {PARTES.map(([t, d]) => (
        <View key={t} style={s.parte}>
          <Text style={s.t}>{t}</Text>
          <Text style={s.d}>{d}</Text>
        </View>
      ))}
    </ScrollView>
  )
}

const s = StyleSheet.create({
  volver: { width: 44, height: 44, marginLeft: -10, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  parte: { marginTop: 22 },
  t: { fontFamily: FONTS.bold, fontSize: 18, color: COLORS.ink },
  d: { fontFamily: FONTS.regular, fontSize: 16, lineHeight: 24, color: COLORS.textMid, marginTop: 4, borderTopColor: GLASS.border },
})
