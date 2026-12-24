/**
 * LA BARRA DE ABAJO. Pegada al borde y sólida. La pestaña activa se dice con el
 * icono en rojo y el nombre en tinta: el rojo aquí no es un botón que pulsar,
 * es dónde estás.
 *
 * El hueco de abajo lo dice el sistema (`useSafeAreaInsets().bottom`), no un
 * número fijo: con gestos o con los tres botones de Android se aparta sola.
 */
import { Ionicons } from '@expo/vector-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { COLORS, FONTS } from '../constants'

export const iconoTab = (name: keyof typeof Ionicons.glyphMap) =>
  ({ focused, color }: { focused: boolean; color: string; size: number }) =>
    <Ionicons name={name} color={focused ? COLORS.redText : color} size={23} />

export function useOpcionesTabs() {
  const abajo = Math.max(useSafeAreaInsets().bottom, 10)
  return {
    headerShown: false as const,
    sceneStyle: { backgroundColor: COLORS.bg },
    tabBarActiveTintColor: COLORS.ink,
    tabBarInactiveTintColor: COLORS.text3,
    tabBarStyle: {
      height: 58 + abajo, paddingTop: 7, paddingBottom: abajo,
      backgroundColor: COLORS.surface,
      borderTopWidth: 1, borderTopColor: COLORS.border,
      elevation: 0, shadowOpacity: 0,
    },
    tabBarLabelStyle: { fontSize: 11, lineHeight: 14, fontFamily: FONTS.semibold, marginTop: 1 },
    tabBarAllowFontScaling: false,
  }
}
