import { View, TouchableOpacity, StyleSheet, ScrollView, ActivityIndicator, TextInputProps } from 'react-native'
import { Text, TextInput } from './texto'
import { StatusBar } from 'expo-status-bar'
import { ReactNode } from 'react'
import { useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { COLORS, FONTS, SOBRE, BOTON_CLARO, RADIO } from '../constants'
import { Display } from './ui'

/**
 * EL ARMAZÓN DEL ONBOARDING · y por qué ya no lleva KeyboardAvoidingView.
 *
 * Reportado desde el teléfono: «el teclado del onboarding tapa el cuadro de
 * texto». Llevaba
 *
 *   <KeyboardAvoidingView behavior={ios ? 'padding' : undefined}>
 *     <ScrollView …>
 *
 * y esa es justo la combinación que no funciona. `padding` le añade relleno
 * ABAJO AL CONTENEDOR, pero el ScrollView ya ocupa la pantalla entera: lo único
 * que consigue es encoger el área visible. No desplaza el campo enfocado, así
 * que el campo se queda debajo del teclado exactamente igual. Y en Android el
 * `behavior` era `undefined`, o sea que ahí no hacía nada en absoluto.
 *
 * Lo que sí funciona, y es menos código:
 *
 *   · iOS → `automaticallyAdjustKeyboardInsets`. El propio ScrollView mete el
 *     inset del teclado Y desplaza hasta el campo que tiene el foco, que es la
 *     mitad que faltaba.
 *   · Android → no hace falta nada: `softwareKeyboardLayoutMode` vale "resize"
 *     por defecto en Expo, la ventana se encoge y el ScrollView se ocupa solo.
 *     (Si algún día se pone "pan" en app.json, esto se rompe — y ese cambio es
 *     nativo, no entra por OTA.)
 *
 * Y `paddingBottom` generoso, para que el botón primario no quede pegado al
 * borde del teclado cuando el formulario es corto.
 */
export function OnbScreen({ titulo, subtitulo, children, paso, avance, sinVolver }: {
  titulo: string; subtitulo?: string; children: ReactNode; paso?: string
  /** De 0 a 1. Una barra y no «2 de 4»: el camino se bifurca y el total cambiaba a mitad. */
  avance?: number
  /** Donde volver atrás no lleva a ninguna parte útil. */
  sinVolver?: boolean
}) {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  return (
    <View style={{ flex: 1, backgroundColor: SOBRE.tinta.fondo }}>
      <StatusBar style="light" />
      <ScrollView
        contentContainerStyle={[s.scroll, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 56 }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
      >
        <View style={s.cabeza}>
          {!sinVolver && (
            <TouchableOpacity style={s.back} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
              accessibilityRole="button" accessibilityLabel="Volver">
              <Ionicons name="chevron-back" size={22} color={SOBRE.tinta.t1} />
            </TouchableOpacity>
          )}
          {avance != null && (
            <View style={s.barra} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(avance * 100) }}>
              <View style={[s.barraLlena, { width: `${Math.round(avance * 100)}%` }]} />
            </View>
          )}
        </View>
        {paso ? <Text style={s.paso}>{paso}</Text> : null}
        <Display size={30} color="#fff">{titulo}</Display>
        {subtitulo ? <Text style={s.subtitulo}>{subtitulo}</Text> : null}
        <View style={{ height: 24 }} />
        {children}
      </ScrollView>
    </View>
  )
}

export function Opcion({ label, desc, seleccionado, onPress }: { label: string; desc?: string; emoji?: string; seleccionado?: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity style={[s.opcion, seleccionado && s.opcionSel]} onPress={onPress} activeOpacity={0.8}>
      <View style={{ flex: 1 }}>
        <Text style={[s.opcionLabel, seleccionado && { color: SOBRE.tinta.t1 }]}>{label}</Text>
        {desc ? <Text style={[s.opcionDesc, seleccionado && { color: SOBRE.tinta.t1 }]}>{desc}</Text> : null}
      </View>
      {seleccionado ? <Ionicons name="checkmark-circle" size={22} color="#fff" /> : null}
    </TouchableOpacity>
  )
}

export function Campo({ label, error, ...props }: { label: string; error?: string | null } & TextInputProps) {
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={s.campoLabel}>{label}</Text>
      <TextInput style={[s.input, !!error && { borderColor: SOBRE.tinta.rojo }]} accessibilityLabel={label} placeholderTextColor={SOBRE.tinta.t3} keyboardAppearance="dark" selectionColor={SOBRE.tinta.t1} {...props} />
      {!!error && <Text style={s.error} accessibilityLiveRegion="polite">{error}</Text>}
    </View>
  )
}

export function Seccion({ children }: { children: ReactNode }) {
  return <Text style={s.seccion}>{children}</Text>
}

/** Lo que no es el camino principal: saltar, pedir ayuda, salir. */
export function Enlace({ texto, onPress, disabled }: { texto: string; onPress: () => void; disabled?: boolean }) {
  return (
    <TouchableOpacity style={s.enlace} onPress={onPress} disabled={disabled} accessibilityRole="button">
      <Text style={s.enlaceT}>{texto}</Text>
    </TouchableOpacity>
  )
}

/** Un recuadro con lo que se encontró o lo que va a pasar. */
export function Panel({ kicker, titulo, children }: { kicker?: string; titulo?: string; children?: ReactNode }) {
  return (
    <View style={s.panel}>
      {!!kicker && <Text style={s.panelK}>{kicker}</Text>}
      {!!titulo && <Text style={s.panelT}>{titulo}</Text>}
      {typeof children === 'string' ? <Text style={s.panelD}>{children}</Text> : children}
    </View>
  )
}

export function BotonPrimario({ texto, onPress, cargando, disabled }: { texto: string; onPress: () => void; cargando?: boolean; disabled?: boolean }) {
  return (
    // Apagado sobre tinta: borde punteado y el color «Apagado» (Regla 2), sin opacidad.
    <TouchableOpacity style={[s.btn, disabled && !cargando && s.btnOff]} onPress={onPress} disabled={disabled || cargando}>
      {cargando ? <ActivityIndicator color={BOTON_CLARO.texto} /> : <Text style={[s.btnT, disabled && { color: SOBRE.tinta.dis }]}>{texto}</Text>}
    </TouchableOpacity>
  )
}

const s = StyleSheet.create({
  // paddingBottom holgado: con el teclado abierto, el último campo y el botón
  // tienen que poder subir por encima de él. Con 28 el botón quedaba pegado.
  scroll: { paddingHorizontal: 24, flexGrow: 1 },
  cabeza: { flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 44, marginBottom: 24 },
  barra: { flex: 1, height: 6, borderRadius: 3, backgroundColor: SOBRE.tinta.elevado, overflow: 'hidden' },
  barraLlena: { height: 6, borderRadius: 3, backgroundColor: SOBRE.tinta.t1 },
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: SOBRE.tinta.elevado, borderWidth: 1, borderColor: SOBRE.tinta.borde, alignItems: 'center', justifyContent: 'center' },
  paso: { fontFamily: FONTS.semibold, fontSize: 13, color: SOBRE.tinta.t2, marginBottom: 8 },
  subtitulo: { fontFamily: FONTS.regular, fontSize: 15, color: SOBRE.tinta.t2, lineHeight: 20, marginTop: 8 },
  opcion: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: SOBRE.tinta.elevado, borderWidth: 1, borderColor: SOBRE.tinta.borde, borderRadius: RADIO.tarjeta, padding: 18, marginBottom: 12 },
  opcionSel: { backgroundColor: SOBRE.tinta.elevado, borderColor: SOBRE.tinta.t1 },
  opcionLabel: { fontFamily: FONTS.semibold, fontSize: 16, color: SOBRE.tinta.t1 },
  opcionDesc: { fontFamily: FONTS.regular, fontSize: 13, color: SOBRE.tinta.t2, marginTop: 3, lineHeight: 18 },
  campoLabel: { fontFamily: FONTS.semibold, fontSize: 13, color: SOBRE.tinta.t2, marginBottom: 7 },
  input: { backgroundColor: SOBRE.tinta.elevado, borderWidth: 1, borderColor: SOBRE.tinta.borde, borderRadius: RADIO.boton, height: 52, paddingHorizontal: 18, color: SOBRE.tinta.t1, fontSize: 16, fontFamily: FONTS.regular },
  error: { fontFamily: FONTS.regular, fontSize: 14, lineHeight: 19, color: SOBRE.tinta.rojo, marginTop: 7 },
  seccion: { fontFamily: FONTS.bold, fontSize: 18, color: SOBRE.tinta.t1, marginTop: 12, marginBottom: 12 },
  enlace: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  enlaceT: { fontFamily: FONTS.semibold, fontSize: 15, color: SOBRE.tinta.t2, textAlign: 'center' },
  panel: { backgroundColor: SOBRE.tinta.elevado, borderWidth: 1, borderColor: SOBRE.tinta.borde, borderRadius: RADIO.tarjeta, padding: 18, marginBottom: 16 },
  panelK: { fontFamily: FONTS.semibold, fontSize: 13, color: SOBRE.tinta.t2 },
  panelT: { fontFamily: FONTS.bold, fontSize: 24, lineHeight: 29, color: SOBRE.tinta.t1, marginTop: 2 },
  panelD: { fontFamily: FONTS.regular, fontSize: 15, lineHeight: 21, color: SOBRE.tinta.t2, marginTop: 8 },
  btn: { backgroundColor: BOTON_CLARO.fondo, borderRadius: RADIO.boton, height: 52, justifyContent: 'center', alignItems: 'center', marginTop: 8 },
  btnT: { fontFamily: FONTS.semibold, fontSize: 16, color: BOTON_CLARO.texto },
  btnOff: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: SOBRE.tinta.dis, borderStyle: 'dashed' },
})
