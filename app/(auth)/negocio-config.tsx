import { useEffect, useState } from 'react'
import { useRouter } from 'expo-router'
import { View, TouchableOpacity, StyleSheet } from 'react-native'
import { Text } from '../../components/texto'
import { OnbScreen, Campo, BotonPrimario } from '../../components/onb'
import { borrador, cerrarPaso, mensajeDeAlta, telefonoValido, ERROR_TELEFONO } from '../../lib/onboarding'
import { crearNegocio, getMiPerfil, getMiUsuario } from '../../lib/db'
import { FONTS, SOBRE, RADIO } from '../../constants'

const MONEDAS = ['RD$', 'US$', '€']

export default function NegocioConfig() {
  const router = useRouter()
  // El barbero por su cuenta pasa por aquí con las dos preguntas de modalidad
  // ya resueltas (ver barbero-donde.tsx). Lo único que cambia son las palabras:
  // por dentro se crea el mismo negocio, porque no existe el barbero sin negocio.
  const solo = !!borrador.solo
  const [nombreNegocio, setNombreNegocio] = useState('')
  const [nombreDueno, setNombreDueno] = useState('')
  const [telefono, setTelefono] = useState('')
  const [moneda, setMoneda] = useState('RD$')
  const [otra, setOtra] = useState(false)
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState<{ campo: 'nombre' | 'local' | 'telefono' | 'moneda' | 'todo'; t: string } | null>(null)

  useEffect(() => {
    getMiUsuario().then((u: any) => {
      if (!u) return
      setNombreDueno(v => v || (u.nombre ?? '')); setTelefono(v => v || (u.telefono ?? ''))
    }).catch(() => {})
  }, [])

  // Trabajando solo, el nombre del sitio ES su nombre mientras no diga otra
  // cosa. Obligarle a inventarse un rótulo para poder empezar es pedirle una
  // decisión de marca en la pantalla de alta.
  const rotulo = () => (nombreNegocio.trim() || (solo ? nombreDueno.trim() : ''))

  async function crear() {
    if (nombreDueno.trim().length < 2) { setError({ campo: 'nombre', t: 'Escribe tu nombre.' }); return }
    if (rotulo().length < 2) { setError({ campo: 'local', t: 'Escribe el nombre del local: es lo que ven tus clientes.' }); return }
    if (!telefonoValido(telefono)) { setError({ campo: 'telefono', t: ERROR_TELEFONO }); return }
    if (!moneda.trim()) { setError({ campo: 'moneda', t: 'Escribe el símbolo de tu moneda.' }); return }
    setCargando(true); setError(null)
    try {
      const atiende = !!borrador.atiende
      const neg = await crearNegocio({
        nombre_negocio: rotulo(),
        tipo: borrador.tipoNegocio ?? 'empleados',
        moneda: moneda.trim(),
        atiende,
        tipo_servicio: borrador.tipoServicio ?? 'barbero',
        nombre_dueno: nombreDueno.trim(),
        telefono: telefono.trim(),
      })
      borrador.negocioId = neg.id
      borrador.codigoNuevo = neg.codigo_acceso
      borrador.nombreNegocio = neg.nombre ?? rotulo()
      borrador.moneda = moneda.trim()
      // El local ya está creado: si buscar el perfil falla, se sigue sin él y
      // el aviso de «te faltan los servicios» sale en Mi silla.
      if (atiende) {
        const yo: any = await getMiUsuario().catch(() => null)
        const p: any = yo ? await getMiPerfil(yo.id, neg.id).catch(() => null) : null
        borrador.perfilId = p?.id
      }
      cerrarPaso(router, borrador.perfilId ? '/(auth)/primeros-servicios' : '/(auth)/negocio-listo')
    } catch (e: any) {
      setError({ campo: 'todo', t: mensajeDeAlta(e) })
    } finally { setCargando(false) }
  }

  const de = (c: string) => (error?.campo === c ? error.t : null)
  const limpia = (f: (t: string) => void) => (t: string) => { f(t); setError(null) }

  return (
    <OnbScreen paso={solo ? 'Tu trabajo' : 'Tu barbería'} avance={0.75}
      titulo={solo ? 'Tus datos' : 'Datos del local'}
      subtitulo={solo
        ? 'Con esto creamos tu código, el que les pasas a tus clientes.'
        : 'Con esto creamos el código para tu equipo y tus clientes.'}>
      <Campo label="Tu nombre" placeholder="Nombre y apellido" autoComplete="name" maxLength={60}
        value={nombreDueno} onChangeText={limpia(setNombreDueno)} error={de('nombre')} />
      <Campo label={solo ? 'Cómo te ven tus clientes (opcional)' : 'Nombre del local'} maxLength={60}
        placeholder={solo ? (nombreDueno.trim() || 'Tu nombre') : 'Barbería El Buen Corte'}
        value={nombreNegocio} onChangeText={limpia(setNombreNegocio)} error={de('local')} />
      <Campo label="Tu teléfono" placeholder="809 555 1234" keyboardType="phone-pad" autoComplete="tel" maxLength={20}
        value={telefono} onChangeText={limpia(setTelefono)} error={de('telefono')} />
      <Text style={s.l}>¿En qué cobras?</Text>
      <View style={s.fila}>
        {[...MONEDAS, 'Otra'].map(m => {
          const on = m === 'Otra' ? otra : !otra && moneda === m
          return (
            <TouchableOpacity key={m} style={[s.op, on && s.opOn]} accessibilityRole="radio" accessibilityState={{ checked: on }}
              onPress={() => { setError(null); if (m === 'Otra') { setOtra(true); setMoneda('') } else { setOtra(false); setMoneda(m) } }}>
              <Text style={[s.opT, on && { color: SOBRE.tinta.fondo }]}>{m}</Text>
            </TouchableOpacity>
          )
        })}
      </View>
      {otra && <Campo label="Símbolo de tu moneda" placeholder="COP$" autoCapitalize="characters" maxLength={5}
        value={moneda} onChangeText={limpia(setMoneda)} error={de('moneda')} />}
      {!!de('todo') && <Text style={s.error}>{de('todo')}</Text>}
      <BotonPrimario texto={solo ? 'Crear mi espacio' : 'Crear barbería'} onPress={crear} cargando={cargando} />
    </OnbScreen>
  )
}

const s = StyleSheet.create({
  l: { fontFamily: FONTS.semibold, fontSize: 13, color: SOBRE.tinta.t2, marginBottom: 7 },
  fila: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  op: { flex: 1, height: 48, borderRadius: RADIO.boton, borderWidth: 1, borderColor: SOBRE.tinta.borde, backgroundColor: SOBRE.tinta.elevado, alignItems: 'center', justifyContent: 'center' },
  opOn: { backgroundColor: SOBRE.tinta.t1, borderColor: SOBRE.tinta.t1 },
  opT: { fontFamily: FONTS.semibold, fontSize: 16, color: SOBRE.tinta.t1 },
  error: { fontFamily: FONTS.regular, fontSize: 14, lineHeight: 19, color: SOBRE.tinta.rojo, marginBottom: 8 },
})
