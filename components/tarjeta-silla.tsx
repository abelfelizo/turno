/**
 * LA TARJETA DE MI SILLA — el único panel marino de la pantalla del barbero.
 *
 * NO DECIDE NADA. Qué modo toca, qué dice y qué botones lleva lo decide
 * lib/silla.ts —una función pura, probada modo a modo en
 * scripts/probar-silla.mjs—. Esto solo lo dibuja, y le pasa a la pantalla qué
 * botón se tocó.
 *
 * El poste sale con alguien en la silla y mide lo que lleva el corte.
 */
import { View, StyleSheet, TouchableOpacity } from 'react-native'
import { Text } from './texto'
import { useEffect, useState } from 'react'
import { Ionicons } from '@expo/vector-icons'
import { COLORS, FONTS, SOBRE, BOTON_CLARO, RADIO } from '../constants'
import { PuntoVivo } from './ui'
import Poste from './poste'
import { Cifra } from './tarjeta-turno'
import type { ModoSilla, Accion, Boton, Senal } from '../lib/silla'

const SENAL: Record<Senal | 'tenue', string> = {
  ok: COLORS.okNoche, azul: COLORS.azulNoche, ambar: COLORS.ambarNoche, neutro: COLORS.onCarbonMid,
  blanco: '#FFFFFF', rojo: COLORS.redSoft, tenue: COLORS.onCarbonMid,
}

export default function TarjetaSilla({ modo, local, variosLocales, onCambiarLocal, onAccion, ocupado, mas }: {
  modo: ModoSilla
  local?: string | null
  /** Trabaja en más de un sitio: el nombre del local se vuelve conmutador. */
  variosLocales?: boolean
  onCambiarLocal?: () => void
  onAccion: (a: Accion) => void
  /** Una acción en curso: los botones esperan para no mandarla dos veces. */
  ocupado?: boolean
  /** El menú de quien está llamado o sentado: avisarle, devolverlo, se fue. */
  mas?: { texto: string; onPress: () => void }
}) {
  const rojo = modo.fondo === 'rojo'
  const sup = rojo ? SOBRE.rojo : SOBRE.tinta
  // El punto late cuando la silla está viva; sobre un local cerrado diría lo
  // contrario del texto que tiene al lado.
  const vivo = !['neutro', 'rojo'].includes(modo.senal) && modo.estado !== 'Sin conexión'
  const principal = modo.botones.filter(b => b.tipo === 'claro' || b.tipo === 'rojo')
  const otros = modo.botones.filter(b => !principal.includes(b))

  const boton = (b: Boton, ancho?: boolean) => {
    const apagado = b.tipo === 'apagado'
    const lleno = b.tipo === 'claro' || b.tipo === 'rojo'
    const fondo = !lleno ? 'transparent' : rojo ? BOTON_CLARO.fondo : SOBRE.rojo.fondo
    return (
      <TouchableOpacity key={b.accion} onPress={() => onAccion(b.accion)} disabled={apagado || ocupado} activeOpacity={0.85}
        accessibilityRole="button" accessibilityState={{ disabled: apagado || !!ocupado }}
        style={[s.btn, !ancho && { flex: b.peso ?? 1 }, {
          backgroundColor: fondo, borderColor: lleno ? fondo : apagado ? sup.dis : rojo ? sup.borde : '#5F708C',
        }, apagado && { borderStyle: 'dashed' }]}>
        <Text style={[s.btnT, { color: apagado ? sup.dis : lleno && rojo ? BOTON_CLARO.texto : '#FFFFFF' }]}>{b.texto}</Text>
      </TouchableOpacity>
    )
  }

  return (
    <View style={[s.card, { backgroundColor: sup.fondo }]}>
      <TouchableOpacity
        disabled={!variosLocales} onPress={onCambiarLocal} activeOpacity={0.75}
        accessibilityRole={variosLocales ? 'button' : undefined}
        accessibilityLabel={variosLocales ? `${local ?? 'Mi silla'}. Cambiar de local` : undefined}
        style={s.cab}>
        <Text style={[s.local, { color: sup.t2 }]} numberOfLines={1}>{local ?? 'Mi silla'}</Text>
        {variosLocales && <Ionicons name="chevron-down" size={18} color={sup.t2} />}
      </TouchableOpacity>

      <View style={s.estadoFila}>
        <PuntoVivo color={rojo ? '#FFFFFF' : SENAL[modo.senal]} vivo={vivo} />
        <Text style={[s.estadoT, { color: rojo ? sup.t1 : SENAL[modo.senal] }]} numberOfLines={1}>{modo.estado}</Text>
        {!!modo.derecha && <Text style={[s.derecha, { color: sup.t2 }]} numberOfLines={1}>{modo.derecha}</Text>}
      </View>

      <View style={s.medio}>
        {modo.lleno != null && <Poste lleno={modo.lleno} />}
        <View style={{ flex: 1, minWidth: 0 }}>
          {!!modo.titular && (
            <Text style={[s.titular, { color: sup.t1 }]} numberOfLines={2}>{modo.titular}</Text>
          )}
          {modo.desde && modo.estado !== 'Sin conexión'
            ? <Cronometro desde={modo.desde} />
            : !!modo.cifra && <Cifra valor={modo.cifra} color={rojo ? '#FFFFFF' : SENAL[modo.cifraSenal ?? 'blanco']} latiendo={modo.latiendo} />}
          {!!modo.rotulo && <Text style={[s.rotulo, { color: sup.t2 }]}>{modo.rotulo}</Text>}
          {!!(modo.destacado || modo.cuerpo) && (
            <Text style={[s.texto, { color: sup.t2 }]}>
              {!!modo.destacado && <Text style={{ fontFamily: FONTS.semibold, color: sup.t1 }}>{modo.destacado}</Text>}
              {modo.cuerpo}
            </Text>
          )}
        </View>
      </View>

      {modo.botones.length > 0 && (
        <View style={s.botones}>
          {principal.map(b => boton(b, true))}
          {otros.length > 0 && <View style={s.otros}>{otros.map(b => boton(b))}</View>}
        </View>
      )}

      {/* El porqué de un botón apagado va debajo y en palabras. */}
      {!!modo.nota && <Text style={[s.nota, { color: sup.t2 }]}>{modo.nota}</Text>}

      {mas && (
        <TouchableOpacity onPress={mas.onPress} style={s.mas} accessibilityRole="button">
          <Text style={[s.masT, { color: sup.t1 }]}>{mas.texto}</Text>
          <Ionicons name="chevron-forward" size={16} color={sup.t1} />
        </TouchableOpacity>
      )}
    </View>
  )
}

/** Lo que lleva el corte, con su propio segundero. */
function Cronometro({ desde }: { desde: string }) {
  const [, tic] = useState(0)
  useEffect(() => { const t = setInterval(() => tic(x => x + 1), 1000); return () => clearInterval(t) }, [])
  const seg = Math.max(0, Math.floor((Date.now() - new Date(desde).getTime()) / 1000))
  const min = Math.floor(seg / 60)
  return <Cifra valor={min >= 100 ? `${min}′` : `${min}:${String(seg % 60).padStart(2, '0')}`} />
}

const s = StyleSheet.create({
  card: { borderRadius: RADIO.pintada, padding: 20, marginBottom: 12 },
  cab: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 28 },
  local: { flexShrink: 1, fontFamily: FONTS.semibold, fontSize: 16 },
  estadoFila: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14 },
  estadoT: { fontFamily: FONTS.semibold, fontSize: 15, flexShrink: 1 },
  derecha: { flex: 1, textAlign: 'right', fontFamily: FONTS.regular, fontSize: 14 },
  medio: { flexDirection: 'row', gap: 22, marginTop: 12 },
  titular: { fontFamily: FONTS.bold, fontSize: 36, lineHeight: 41, letterSpacing: -1 },
  rotulo: { fontFamily: FONTS.medium, fontSize: 16, marginTop: 2 },
  texto: { fontFamily: FONTS.regular, fontSize: 16, lineHeight: 22, marginTop: 6 },
  botones: { gap: 9, marginTop: 20 },
  otros: { flexDirection: 'row', gap: 9 },
  btn: { minHeight: 52, borderRadius: RADIO.boton, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10, paddingVertical: 8 },
  btnT: { fontFamily: FONTS.semibold, fontSize: 17, textAlign: 'center' },
  nota: { fontFamily: FONTS.regular, fontSize: 14, lineHeight: 20, marginTop: 12 },
  mas: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, minHeight: 44, marginTop: 6, marginBottom: -8 },
  masT: { fontFamily: FONTS.semibold, fontSize: 15 },
})
