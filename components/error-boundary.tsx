import { Component, ReactNode } from 'react'
import { View, TouchableOpacity, StyleSheet } from 'react-native'
import { Text } from './texto'
import { COLORS, FONTS, SOBRE, BOTON_CLARO, RADIO } from '../constants'
import { reportError } from '../lib/reporting'

type Props = { children: ReactNode }
type State = { error: Error | null }

/**
 * Red de seguridad global: captura errores de render para que un fallo en una
 * pantalla no deje la app en blanco. Muestra una pantalla de reintento.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error) {
    reportError(error, { boundary: 'root' })
  }

  reset = () => this.setState({ error: null })

  render() {
    if (this.state.error) {
      return (
        <View style={s.c}>
          <Text style={s.emoji}>✂️</Text>
          <Text style={s.title}>Algo salió mal</Text>
          <Text style={s.sub}>Ocurrió un error inesperado. Intenta de nuevo.</Text>
          <TouchableOpacity style={s.btn} onPress={this.reset}>
            <Text style={s.btnT}>Reintentar</Text>
          </TouchableOpacity>
        </View>
      )
    }
    return this.props.children
  }
}

const s = StyleSheet.create({
  c: { flex: 1, backgroundColor: SOBRE.tinta.fondo, alignItems: 'center', justifyContent: 'center', padding: 32 },
  emoji: { fontSize: 44, marginBottom: 12 },
  title: { fontFamily: FONTS.bold, fontSize: 24, color: SOBRE.tinta.t1, marginBottom: 8 },
  sub: { fontFamily: FONTS.regular, fontSize: 15, color: SOBRE.tinta.t2, textAlign: 'center', marginBottom: 28 },
  btn: { backgroundColor: BOTON_CLARO.fondo, borderRadius: RADIO.boton, height: 52, justifyContent: 'center', paddingHorizontal: 32 },
  btnT: { fontFamily: FONTS.semibold, fontSize: 16, color: BOTON_CLARO.texto },
})
