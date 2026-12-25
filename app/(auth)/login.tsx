import { View, TouchableOpacity, StyleSheet, ActivityIndicator, Alert, ScrollView } from 'react-native'
import { Text, TextInput } from '../../components/texto'
import { StatusBar } from 'expo-status-bar'
import { useEffect, useState } from 'react'
import { useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { sinConexion } from '../../lib/onboarding'
import { enviarCodigo, verificarCodigo, entrarConClave, esDemostracion } from '../../lib/auth'
import { ENCENDIDA as PUERTA_PRUEBAS } from '../../lib/pruebas'
import { COLORS, FONTS, SOBRE, BOTON_CLARO, RADIO } from '../../constants'
import { Display, VersionBundle } from '../../components/ui'
import { TurnoLogo } from '../../components/TurnoLogo'

/** El correo contesta en inglés y para programadores. */
function mensajeDeCorreo(e: any): string {
  if (sinConexion(e)) return 'No hay conexión. Revisa tu internet e inténtalo otra vez.'
  if (e?.status === 429 || /rate|seconds/i.test(e?.message ?? '')) return 'Pediste varios códigos seguidos. Espera un minuto y vuelve a intentarlo.'
  return 'No pudimos enviarlo. Revisa que el correo esté bien escrito e inténtalo otra vez.'
}

export default function Login() {
  const arriba = useSafeAreaInsets().top
  const router = useRouter()
  const [paso, setPaso] = useState<'email' | 'codigo' | 'clave'>('email')
  const [email, setEmail] = useState('')
  const [codigo, setCodigo] = useState('')
  const [clave, setClave] = useState('')
  const [cargando, setCargando] = useState(false)

  // El servidor no manda dos códigos en menos de un minuto: se dice cuánto falta.
  const [espera, setEspera] = useState(0)
  useEffect(() => {
    if (espera <= 0) return
    const t = setTimeout(() => setEspera(n => n - 1), 1000)
    return () => clearTimeout(t)
  }, [espera])

  async function pedirCodigo() {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) { Alert.alert('Email inválido', 'Escribe un correo válido.'); return }
    if (esDemostracion(email)) { setClave(''); setPaso('clave'); return }
    setCargando(true)
    try { await enviarCodigo(email); setCodigo(''); setPaso('codigo'); setEspera(60); if (paso === 'codigo') Alert.alert('Código enviado', `Mira el correo ${email.trim()}. Usa el más nuevo: el anterior ya no sirve.`) }
    catch (e: any) { Alert.alert('No se pudo enviar el código', mensajeDeCorreo(e)) }
    finally { setCargando(false) }
  }
  async function confirmarClave() {
    if (!clave) return
    setCargando(true)
    try { await entrarConClave(email, clave); router.replace('/') }
    catch (e: any) {
      Alert.alert(sinConexion(e) ? 'Sin conexión' : 'No se pudo entrar', sinConexion(e) ? 'Revisa tu internet e inténtalo otra vez.' : 'Revisa la contraseña.')
    }
    finally { setCargando(false) }
  }
  async function confirmar() {
    // El largo del OTP es configurable en Supabase (6–10). No lo cableamos:
    // basta con exigir el mínimo y dejar que el servidor valide el resto.
    if (codigo.trim().length < 6) { Alert.alert('Código incompleto', 'Escribe el código completo que te enviamos.'); return }
    setCargando(true)
    try { await verificarCodigo(email, codigo); router.replace('/') }
    catch (e: any) {
      if (sinConexion(e)) { Alert.alert('Sin conexión', 'Revisa tu internet e inténtalo otra vez.'); return }
      setCodigo('')
      Alert.alert('Código incorrecto', 'Revisa el código o pide uno nuevo: caducan en unos minutos.')
    }
    finally { setCargando(false) }
  }

  // MISMO ARREGLO QUE EL ONBOARDING (ver components/onb.tsx).
  // Aquí era peor: sin ScrollView, el titular de 68pt no deja nada que encoger,
  // así que con el teclado abierto el campo se iba fuera de pantalla y no había
  // forma de alcanzarlo. Ahora el contenido puede subir, y
  // `automaticallyAdjustKeyboardInsets` lleva el foco a la vista.
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: SOBRE.tinta.fondo }}
      contentContainerStyle={[s.c, { paddingTop: arriba + 28 }]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      automaticallyAdjustKeyboardInsets
      showsVerticalScrollIndicator={false}
    >
      <StatusBar style="light" />
      <View style={s.brand}>
        <TurnoLogo negative size={34} />
      </View>

      
      {/* Sin override de lineHeight: Display ya usa size×1.18, que la letra de titular necesita
          para no recortar los ascendentes (un 64 sobre fuente 68 cortaba "Reserva"). */}
      <Display size={68} color={SOBRE.tinta.t1}>Reserva{'\n'}tu <Text style={{ color: SOBRE.tinta.rojo }}>corte</Text></Display>

      {paso === 'email' ? (
        <>
          <Text style={s.sub}>Entra o crea tu cuenta con tu correo. Te enviaremos un código.</Text>
          <TextInput style={s.input} accessibilityLabel="Tu correo" autoComplete="email" textContentType="emailAddress" autoCorrect={false} placeholder="tucorreo@ejemplo.com" placeholderTextColor={SOBRE.tinta.t3} keyboardAppearance="dark" selectionColor={SOBRE.tinta.t1}
            autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} editable={!cargando} />
          <TouchableOpacity style={s.btn} onPress={pedirCodigo} disabled={cargando}>
            {cargando ? <ActivityIndicator color={BOTON_CLARO.texto} /> : <Text style={s.btnT}>Enviar código</Text>}
          </TouchableOpacity>
          <TouchableOpacity onPress={() => router.push('/privacidad')} accessibilityRole="link">
            <Text style={s.legal}>Al entrar aceptas cómo usamos tus datos. <Text style={{ textDecorationLine: 'underline' }}>Léelo aquí</Text></Text>
          </TouchableOpacity>
        </>
      ) : paso === 'clave' ? (
        <>
          <Text style={s.sub}>Cuenta de demostración: {email.trim()}</Text>
          <TextInput style={s.input} accessibilityLabel="Contraseña" autoFocus secureTextEntry autoCapitalize="none" autoCorrect={false} placeholder="Contraseña" placeholderTextColor={SOBRE.tinta.t3} keyboardAppearance="dark" selectionColor={SOBRE.tinta.t1}
            value={clave} onChangeText={setClave} onSubmitEditing={confirmarClave} editable={!cargando} />
          <TouchableOpacity style={s.btn} onPress={confirmarClave} disabled={cargando}>
            {cargando ? <ActivityIndicator color={BOTON_CLARO.texto} /> : <Text style={s.btnT}>Entrar</Text>}
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setPaso('email')} disabled={cargando}><Text style={s.link}>Cambiar correo</Text></TouchableOpacity>
        </>
      ) : (
        <>
          <Text style={s.sub}>Ingresa el código que enviamos a {email}</Text>
          <TextInput style={[s.input, s.code]} accessibilityLabel="Código" autoComplete="one-time-code" textContentType="oneTimeCode" autoFocus placeholder="––––––" placeholderTextColor={SOBRE.tinta.t3} keyboardAppearance="dark" selectionColor={SOBRE.tinta.t1}
            keyboardType="number-pad" maxLength={10} value={codigo}
            onChangeText={t => setCodigo(t.replace(/\D/g, ''))} editable={!cargando} />
          <TouchableOpacity style={s.btn} onPress={confirmar} disabled={cargando}>
            {cargando ? <ActivityIndicator color={BOTON_CLARO.texto} /> : <Text style={s.btnT}>Confirmar</Text>}
          </TouchableOpacity>
          <TouchableOpacity onPress={() => { setPaso('email'); setCodigo(''); setEspera(0) }} disabled={cargando}><Text style={s.link}>Cambiar correo</Text></TouchableOpacity>
          <TouchableOpacity onPress={pedirCodigo} disabled={cargando || espera > 0}><Text style={s.link}>{espera > 0 ? `Enviarme otro código en ${espera} s` : 'Enviarme otro código'}</Text></TouchableOpacity>
          <Text style={s.legal}>Si no llega, mira en la carpeta de spam.</Text>
        </>
      )}

      {/* PUERTA DE PRUEBAS · temporal, y solo en los builds de desarrollo y
          preview. En production la variable no existe, así que esto no se
          compila dentro y la ruta tampoco lleva a ninguna parte (la pantalla
          vuelve a comprobarlo por su cuenta). Ver lib/pruebas.ts. */}
      {PUERTA_PRUEBAS && (
        <TouchableOpacity style={s.pruebas} onPress={() => router.push('/(auth)/puerta-pruebas')}>
          <Text style={s.pruebasT}>Entrar como un perfil de prueba</Text>
        </TouchableOpacity>
      )}

      {/* Qué bundle corre este teléfono. En la primera pantalla de la app a
          propósito: la pregunta «¿llegó la actualización?» hay que poder
          contestarla sin iniciar sesión y sin conexión a la base. */}
      <VersionBundle tinta />
    </ScrollView>
  )
}

const s = StyleSheet.create({
  c: { flexGrow: 1, padding: 28, paddingBottom: 56, justifyContent: 'center' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 40 },
  sub: { fontFamily: FONTS.regular, fontSize: 15, color: SOBRE.tinta.t2, marginTop: 24, marginBottom: 20, lineHeight: 22 },
  input: { backgroundColor: SOBRE.tinta.elevado, borderWidth: 1, borderColor: SOBRE.tinta.borde, borderRadius: RADIO.boton, height: 52, paddingHorizontal: 18, color: SOBRE.tinta.t1, fontSize: 16, fontFamily: FONTS.regular, marginBottom: 12 },
  code: { textAlign: 'center', fontSize: 24, fontFamily: FONTS.bold },
  pruebas: { marginTop: 26, padding: 12, alignItems: 'center' },
  pruebasT: { fontFamily: FONTS.semibold, fontSize: 13, color: SOBRE.tinta.t3, textDecorationLine: 'underline' },
  btn: { backgroundColor: BOTON_CLARO.fondo, borderRadius: RADIO.boton, height: 52, justifyContent: 'center', alignItems: 'center' },
  btnT: { fontFamily: FONTS.semibold, fontSize: 16, color: BOTON_CLARO.texto },
  legal: { fontFamily: FONTS.regular, fontSize: 14, lineHeight: 20, color: SOBRE.tinta.t2, textAlign: 'center', marginTop: 16 },
  link: { fontFamily: FONTS.semibold, color: SOBRE.tinta.t2, fontSize: 15, marginTop: 16, textAlign: 'center' },
})
