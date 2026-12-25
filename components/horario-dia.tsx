/**
 * EL HORARIO DE UN DÍA. Lo usan el barbero y el administrador: eran dos cuadros
 * distintos, y el del administrador perdía las medias horas y las madrugadas de
 * lo que el barbero ya tenía guardado.
 *
 * Cerrar antes de abrir no es un error: es una noche que termina al día
 * siguiente, y se dice con esas palabras antes de guardar.
 */
import { useEffect, useState } from 'react'
import { View, StyleSheet, TouchableOpacity } from 'react-native'
import { Text } from './texto'
import { hora12 } from '../lib/format'
import { COLORS, FONTS, GLASS, NUMEROS } from '../constants'
import Hoja from './hoja'
import { Titulo, Nota, Opcion, Pie, BotonRojo, AhoraNo } from './hoja-piezas'

export type HorarioDia = { hora_inicio: string; hora_fin: string; tiempo_entre_clientes: number; activo: boolean }

const aMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + (m || 0) }
export const aHora = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
const DIA = 1440
/** A la siguiente media hora en punto, aunque lo guardado fuera 11:59. */
const salto = (x: number, d: number) => (d > 0 ? Math.floor(x / 30) + 1 : Math.ceil(x / 30) - 1) * 30

export default function HorarioDeUnDia({ dia, actual, visible, ocupado, onCerrar, onGuardar, onRespiroATodos }: {
  dia: string
  actual?: any
  visible: boolean
  ocupado: boolean
  onCerrar: () => void
  onGuardar: (h: HorarioDia) => void
  onRespiroATodos?: (min: number) => void
}) {
  const [ini, setIni] = useState(540)
  const [fin, setFin] = useState(1080)
  const [respiro, setRespiro] = useState(0)
  useEffect(() => {
    if (!visible) return
    setIni(actual ? aMin(actual.hora_inicio) % DIA : 540)
    setFin(actual ? (aMin(actual.hora_fin) || DIA) : 1080)
    setRespiro(actual?.tiempo_entre_clientes ?? 0)
  }, [visible, actual])

  // El cierre da la vuelta al reloj y se salta el valor igual a la apertura.
  const moverFin = (d: number, desdeIni = ini) => setFin(f => {
    let x = f
    do { x = salto(x, d); if (x > DIA) x = 30; if (x < 30) x = DIA } while (x === desdeIni)
    return x
  })
  const moverIni = (d: number) => {
    const n = Math.max(0, Math.min(DIA - 30, salto(ini, d)))
    setIni(n)
    if (n === fin) moverFin(d, n)
  }
  const cruza = fin < ini
  const largo = (cruza ? fin + DIA : fin) - ini
  const datos = (activo: boolean): HorarioDia => ({ hora_inicio: aHora(ini), hora_fin: aHora(fin), tiempo_entre_clientes: respiro, activo })

  return (
    <Hoja visible={visible} onClose={onCerrar}>
      <Titulo>{dia}</Titulo>
      <Paso etiqueta="Abre" valor={hora12(aHora(ini))} paso="media hora" menos={() => moverIni(-30)} mas={() => moverIni(30)} />
      <Paso etiqueta="Cierra" valor={hora12(aHora(fin % DIA))} paso="media hora" menos={() => moverFin(-30)} mas={() => moverFin(30)} />
      <Paso etiqueta="Entre clientes" valor={respiro === 0 ? 'Sin pausa' : `${respiro} min`} paso="cinco minutos"
        menos={() => setRespiro(r => Math.max(0, r - 5))} mas={() => setRespiro(r => Math.min(60, r + 5))} />
      {cruza
        ? <Nota tono="ambar">Es un turno de noche: cierra a las {hora12(aHora(fin % DIA))} del día siguiente, {horas(largo)} seguidas. Si no es eso, revisa AM y PM.</Nota>
        : <Nota tono="gris">Son {horas(largo)} de jornada.{respiro ? ` Se dejan ${respiro} min libres entre un cliente y el siguiente.` : ''}</Nota>}
      {onRespiroATodos && <Opcion t="Usar esta pausa todos los días" d="Solo cambia el tiempo entre clientes" disabled={ocupado} onPress={() => onRespiroATodos(respiro)} />}
      <Opcion t="Cerrado este día" rojo disabled={ocupado} onPress={() => onGuardar(datos(false))} />
      <Pie>
        <BotonRojo texto="Guardar" ocupado={ocupado} onPress={() => onGuardar(datos(true))} />
        <AhoraNo onPress={onCerrar} />
      </Pie>
    </Hoja>
  )
}

const horas = (min: number) => min % 60 ? `${Math.floor(min / 60)} h y ${min % 60} min` : `${min / 60} h`

export function Paso({ etiqueta, valor, paso, menos, mas }: { etiqueta: string; valor: string; paso: string; menos: () => void; mas: () => void }) {
  return (
    <View style={s.paso}>
      <Text style={s.l}>{etiqueta}</Text>
      <TouchableOpacity style={s.btn} onPress={menos} accessibilityRole="button" accessibilityLabel={`${etiqueta}: ${paso} menos`}><Text style={s.btnT}>−</Text></TouchableOpacity>
      <Text style={s.v} accessibilityLiveRegion="polite">{valor}</Text>
      <TouchableOpacity style={s.btn} onPress={mas} accessibilityRole="button" accessibilityLabel={`${etiqueta}: ${paso} más`}><Text style={s.btnT}>+</Text></TouchableOpacity>
    </View>
  )
}

const s = StyleSheet.create({
  paso: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, borderTopWidth: 1, borderTopColor: GLASS.border },
  l: { flex: 1, fontFamily: FONTS.semibold, fontSize: 16, color: COLORS.ink },
  btn: { width: 44, height: 44, borderWidth: 1.5, borderColor: GLASS.contorno, alignItems: 'center', justifyContent: 'center', borderRadius: 22 },
  btnT: { fontFamily: FONTS.bold, fontSize: 20, color: COLORS.ink },
  v: { ...NUMEROS, minWidth: 92, textAlign: 'center', fontFamily: FONTS.bold, fontSize: 18, color: COLORS.ink },
})
