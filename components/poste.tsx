/**
 * EL POSTE. Lo único decorado de toda la app, y no es adorno: mide tiempo.
 *
 *   · Al cliente le dice cuánto falta. Vacío, aún no está en la fila; sube con
 *     cada persona que se atiende; lleno y girando significa que le toca.
 *   · Al barbero le dice cuánto lleva el corte.
 *
 * Si algo no mide tiempo, no lleva poste (docs/diseno-turno/REGLAS.md).
 *
 * Ocupa el alto de quien lo contiene (`alignSelf: 'stretch'`). El giro va con
 * el controlador nativo, así que sigue aunque la pantalla esté recargando, y
 * se para si el teléfono pide menos movimiento.
 */
import { useEffect, useId, useRef, useState } from 'react'
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from 'react-native'
import Svg, { Defs, LinearGradient, Pattern, Rect, Stop } from 'react-native-svg'
import { POSTE } from '../constants'

/** Lo que mide el dibujo de las franjas en vertical: 28 / cos 38°. */
const PASO = 35.53

export default function Poste({ lleno, girando = false, ancho = 20 }: {
  /** De 0 (vacío) a 1 (lleno). */
  lleno: number
  girando?: boolean
  ancho?: number
}) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '')
  const giro = useRef(new Animated.Value(0)).current
  const [quieto, setQuieto] = useState(false)

  useEffect(() => {
    let vivo = true
    AccessibilityInfo.isReduceMotionEnabled().then(q => { if (vivo) setQuieto(q) }).catch(() => {})
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setQuieto)
    return () => { vivo = false; sub.remove() }
  }, [])

  useEffect(() => {
    if (!girando || quieto) { giro.setValue(0); return }
    const vuelta = Animated.loop(Animated.timing(giro, {
      toValue: 1, duration: 1600, easing: Easing.linear, useNativeDriver: true,
    }))
    vuelta.start()
    return () => vuelta.stop()
  }, [girando, quieto, giro])

  const alto = Math.round(ancho * 0.62)
  const pct = Math.round(Math.max(0, Math.min(1, girando ? 1 : lleno)) * 100)

  const tapa = (arriba: boolean) => (
    <View style={{
      height: alto, marginHorizontal: -Math.round(ancho * 0.15), overflow: 'hidden',
      borderTopLeftRadius: arriba ? 7 : 3, borderTopRightRadius: arriba ? 7 : 3,
      borderBottomLeftRadius: arriba ? 3 : 7, borderBottomRightRadius: arriba ? 3 : 7,
    }}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={`m${id}${arriba ? 'a' : 'b'}`} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#6F7A8A" /><Stop offset="0.32" stopColor="#F4F6F9" />
            <Stop offset="0.6" stopColor="#AAB4C2" /><Stop offset="1" stopColor="#5B6676" />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#m${id}${arriba ? 'a' : 'b'})`} />
      </Svg>
    </View>
  )

  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ width: ancho, alignSelf: 'stretch', marginHorizontal: Math.round(ancho * 0.15) }}>
      {tapa(true)}
      <View style={s.tubo}>
        {pct > 0 && (
          <View style={[s.franjas, { height: `${pct}%` }]}>
            <Animated.View style={{
              position: 'absolute', left: 0, right: 0, top: 0, bottom: -PASO,
              transform: [{ translateY: giro.interpolate({ inputRange: [0, 1], outputRange: [0, -PASO] }) }],
            }}>
              <Svg width="100%" height="100%">
                <Defs>
                  <Pattern id={`f${id}`} width={28} height={28} patternUnits="userSpaceOnUse" patternTransform="rotate(-38)">
                    <Rect width={28} height={7} fill={POSTE.rojo} />
                    <Rect y={7} width={28} height={7} fill={POSTE.blanco} />
                    <Rect y={14} width={28} height={7} fill={POSTE.azul} />
                    <Rect y={21} width={28} height={7} fill={POSTE.blanco} />
                  </Pattern>
                </Defs>
                <Rect width="100%" height="100%" fill={`url(#f${id})`} />
              </Svg>
            </Animated.View>
          </View>
        )}
        <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id={`l${id}`} x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor="#000" stopOpacity="0.58" /><Stop offset="0.3" stopColor="#000" stopOpacity="0" />
              <Stop offset="0.42" stopColor="#FFF" stopOpacity="0.32" /><Stop offset="0.58" stopColor="#000" stopOpacity="0" />
              <Stop offset="1" stopColor="#000" stopOpacity="0.62" />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill={`url(#l${id})`} />
        </Svg>
      </View>
      {tapa(false)}
    </View>
  )
}

const s = StyleSheet.create({
  tubo: { flex: 1, overflow: 'hidden', backgroundColor: POSTE.tubo },
  franjas: { position: 'absolute', left: 0, right: 0, bottom: 0, overflow: 'hidden' },
})
