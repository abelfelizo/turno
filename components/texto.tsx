/**
 * EL TEXTO DE LA APP. Crece con la letra del teléfono, con tope.
 *
 * Con la letra de accesibilidad de iOS, el título de la entrada ocupaba la
 * pantalla entera y el campo del correo ni se veía: no se podía entrar. El texto
 * normal crece hasta un 30 % y los títulos, que ya son grandes, un 10 %.
 *
 * Se importa de aquí y no de 'react-native'.
 */
import { StyleSheet, Text as TextoRN, TextInput as EntradaRN, type TextProps, type TextInputProps } from 'react-native'
import type { Ref } from 'react'

export const TOPE_TEXTO = 1.3
export const TOPE_TITULO = 1.1

export function Text(props: TextProps & { ref?: Ref<TextoRN> }) {
  const talla = StyleSheet.flatten(props.style)?.fontSize
  // Sin talla propia va dentro de otro texto: hereda también el tope.
  const tope = typeof talla !== 'number' ? undefined : talla >= 26 ? TOPE_TITULO : TOPE_TEXTO
  return <TextoRN maxFontSizeMultiplier={tope} {...props} />
}

export function TextInput(props: TextInputProps & { ref?: Ref<EntradaRN> }) {
  return <EntradaRN maxFontSizeMultiplier={TOPE_TEXTO} {...props} />
}
