/**
 * EL FONDO DE CADA PANTALLA: un color liso. Cada pantalla lleva el suyo
 * (`screenLayout` de los navegadores) porque las pestañas que siguen montadas
 * detrás se verían a través de la que está delante.
 */
import { ReactElement } from 'react'
import { View } from 'react-native'
import { COLORS } from '../constants'

export function capaGlass({ children }: { children: ReactElement }) {
  return <View style={{ flex: 1, backgroundColor: COLORS.bg }}>{children}</View>
}
