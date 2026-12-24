import { useEffect, useState } from 'react'
import { useRouter } from 'expo-router'
import { Share } from 'react-native'
import { OnbScreen, Campo, BotonPrimario, Enlace, Opcion, Panel } from '../../components/onb'
import { borrador, resetBorrador, cerrarPaso, mensajeDeAlta, sinConexion, telefonoValido, ERROR_TELEFONO } from '../../lib/onboarding'
import { unirseCliente, getBarberoPorCodigo, getBarberoNegocios, getNegocioPorCodigo, registrarUsuario, seguirBarberoEnNegocio, getMiUsuario } from '../../lib/db'

/**
 * EL CLIENTE. Primero el código, y se le dice a dónde entra; después sus datos.
 * Pedirlo todo junto le hacía escribir nombre y teléfono para enterarse al
 * final de que el código estaba mal.
 */
type Destino = { negocio_id?: string; nombre: string; barbero?: string }

export default function ClienteCodigo() {
  const router = useRouter()
  const [codigo, setCodigo] = useState('')
  const [nombre, setNombre] = useState('')
  const [telefono, setTelefono] = useState('')
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState<{ campo: 'codigo' | 'nombre' | 'telefono' | 'todo'; t: string } | null>(null)
  const [destino, setDestino] = useState<Destino | null>(null)
  // Si el código es de un barbero que trabaja en varios locales, hay que elegir.
  const [opciones, setOpciones] = useState<{ barbero: string; locales: any[] } | null>(null)
  const [sinCodigo, setSinCodigo] = useState(false)

  // Quien ya tuvo cuenta no vuelve a escribir lo que ya sabemos.
  useEffect(() => {
    getMiUsuario().then((u: any) => {
      if (!u) return
      setNombre(v => v || (u.nombre ?? '')); setTelefono(v => v || (u.telefono ?? ''))
    }).catch(() => {})
  }, [])

  async function buscar() {
    setCargando(true); setError(null)
    try {
      // El mismo campo acepta código de local o de barbero: el cliente casi
      // siempre llega por su barbero, no por el nombre del negocio.
      const b: any = await getBarberoPorCodigo(codigo).catch(e => { if (sinConexion(e)) throw e; return null })
      if (!b) { setDestino({ nombre: (await getNegocioPorCodigo(codigo)).nombre }); return }
      const locales = await getBarberoNegocios(b.id)
      const quien = b.nombre ?? 'tu barbero'
      if (locales.length === 0) setError({ campo: 'codigo', t: `${quien} todavía no atiende en ninguna barbería. Pídele el código de su local.` })
      else if (locales.length === 1) setDestino({ negocio_id: locales[0].negocio_id, nombre: locales[0].nombre, barbero: quien })
      else setOpciones({ barbero: quien, locales })
    } catch (e: any) {
      setError({ campo: 'codigo', t: mensajeDeAlta(e) })
    } finally { setCargando(false) }
  }

  async function entrar() {
    if (!destino) return
    if (nombre.trim().length < 2) { setError({ campo: 'nombre', t: 'Escribe tu nombre: así te llaman cuando te toca.' }); return }
    if (!telefonoValido(telefono)) { setError({ campo: 'telefono', t: ERROR_TELEFONO }); return }
    setCargando(true); setError(null)
    try {
      let id = destino.negocio_id
      if (id) {
        await registrarUsuario(nombre.trim(), telefono.trim(), 'cliente')
        await seguirBarberoEnNegocio(id)
      } else {
        id = (await unirseCliente({ codigo, nombre: nombre.trim(), telefono: telefono.trim() }) as any).id
      }
      resetBorrador()
      borrador.negocioId = id
      cerrarPaso(router, '/(auth)/cliente-prefs')
    } catch (e: any) {
      setError({ campo: 'todo', t: mensajeDeAlta(e) })
    } finally { setCargando(false) }
  }

  const de = (c: string) => (error?.campo === c ? error.t : null)

  if (sinCodigo) return (
    <OnbScreen sinVolver titulo="Pide el código a tu barbero" paso="Cliente"
      subtitulo="Cada barbería tiene el suyo, y lo da quien te atiende. Con él ves su fila, pides turno y reservas.">
      <BotonPrimario texto="Pedírselo por mensaje" onPress={() => {
        Share.share({ message: '¿Me pasas el código de tu barbería en Turno? Es para pedir turno desde la app. Si todavía no la usas, descárgala y crea el tuyo.' }).catch(() => {})
      }} />
      <Enlace texto="Ya tengo el código" onPress={() => setSinCodigo(false)} />
    </OnbScreen>
  )

  if (opciones && !destino) return (
    <OnbScreen sinVolver paso="Cliente" avance={0.4} titulo={`¿Dónde ves a ${opciones.barbero}?`}
      subtitulo="Trabaja en más de un local. Elige en cuál lo visitas.">
      {opciones.locales.map((n: any) => (
        <Opcion key={n.negocio_id} label={n.nombre}
          onPress={() => setDestino({ negocio_id: n.negocio_id, nombre: n.nombre, barbero: opciones.barbero })} />
      ))}
      <Enlace texto="Usar otro código" onPress={() => setOpciones(null)} />
    </OnbScreen>
  )

  if (destino) return (
    <OnbScreen sinVolver paso="Cliente" avance={0.66} titulo="Tus datos"
      subtitulo="Para que sepan a quién llamar cuando te toque.">
      <Panel kicker={destino.barbero ? `Entras con ${destino.barbero} a` : 'Entras a'} titulo={destino.nombre} />
      <Campo label="Tu nombre" placeholder="Nombre y apellido" autoComplete="name" textContentType="name" maxLength={60}
        value={nombre} onChangeText={t => { setNombre(t); setError(null) }} error={de('nombre')} />
      <Campo label="Tu teléfono" placeholder="809 555 1234" keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" maxLength={20}
        value={telefono} onChangeText={t => { setTelefono(t); setError(null) }} error={de('telefono') ?? de('todo')} />
      <BotonPrimario texto="Entrar" onPress={entrar} cargando={cargando} />
      <Enlace texto="Usar otro código" onPress={() => { setDestino(null); setOpciones(null); setError(null) }} disabled={cargando} />
    </OnbScreen>
  )

  return (
    <OnbScreen paso="Cliente" avance={0.33} titulo="Entra a tu barbería"
      subtitulo="Escribe el código de la barbería o el de tu barbero. Sirve cualquiera de los dos.">
      <Campo label="Código" placeholder="ABC-1234" autoCapitalize="characters" autoCorrect={false} maxLength={16}
        value={codigo} onChangeText={t => { setCodigo(t); setError(null) }} error={de('codigo')} />
      <BotonPrimario texto="Buscar" onPress={buscar} cargando={cargando} disabled={codigo.replace(/[^A-Za-z0-9]/g, '').length < 4} />
      <Enlace texto="No tengo código" onPress={() => setSinCodigo(true)} />
    </OnbScreen>
  )
}
