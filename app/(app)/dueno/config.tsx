import { BackHandler, View, ScrollView, StyleSheet, ActivityIndicator, TouchableOpacity, Switch, Alert, Share } from 'react-native'
import { Text, TextInput } from '../../../components/texto'
import { useEffect, useState, useCallback } from 'react'
import { useRouter } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { getSesion, guardarSesion, limpiarSesion } from '../../../lib/storage'
import { getConfiguracion, updateConfiguracion, getNegocioById, actualizarNegocio, getAsientosNegocio, getSuscripcion, cerrarLocal, eliminarCuenta, cambiarTipoNegocio, type Suscripcion } from '../../../lib/db'
import { elegirYSubirImagen } from '../../../lib/imagenes'
import { cerrarSesion } from '../../../lib/auth'
import { estadoAvisos, registrarPush } from '../../../lib/notificaciones'
import { planDueno } from '../../../lib/pricing'
import { PAISES, MONEDAS, paisDe } from '../../../lib/paises'
import Selector from '../../../components/selector'
import { fechaLarga, fechaDeISO } from '../../../lib/format'
import { SUSCRIPCION, COLORS, FONTS, GLASS, SOBRE, RADIO } from '../../../constants'
import { Avatar, NoCargo } from '../../../components/ui'
import CambiarRol from '../../../components/cambiar-rol'
import PanelBadge from '../../../components/panel-badge'
import { Encabezado, Rotulo } from '../../../components/d2'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

export default function Config() {
  // El hueco de arriba lo dice el sistema, no un número: en un teléfono con
  // isla dinámica 72 px se quedaban cortos y en uno sin muesca sobraban.
  const insets = useSafeAreaInsets()
  const router = useRouter()
  // La pantalla era una tira de secciones seguidas —marca, suscripción,
  // modalidad, funciones, tiempos, cuenta— y había que bajarla entera para ver
  // cómo estaba puesto el local. El panel del barbero ya tenía resuelto esto:
  // un menú donde cada fila LLEVA SU VALOR debajo, y la sección se abre encima.
  // El menú se lee de un vistazo y hace de resumen.
  const [seccion, setSeccion] = useState<string | null>(null)
  const [negocioId, setNegocioId] = useState<string | null>(null)
  const [config, setConfig] = useState<any>(null)
  const [negocio, setNegocio] = useState<any>(null)
  const [tipoBusy, setTipoBusy] = useState(false)
  const [premio, setPremio] = useState('')

  async function guardarPremio() {
    if (!negocioId) return
    const v = premio.trim() || 'Corte gratis'
    setPremio(v)
    try { await updateConfiguracion(negocioId, { premio: v }) }
    catch (e: any) { Alert.alert('No se pudo guardar', e.message ?? 'Intenta de nuevo.') }
  }
  const [asientos, setAsientos] = useState(0)
  const [loading, setLoading] = useState(true)
  const [fallo, setFallo] = useState(false)
  // marca / contacto del local
  const [nombre, setNombre] = useState(''); const [slogan, setSlogan] = useState('')
  const [direccion, setDireccion] = useState(''); const [telefono, setTelefono] = useState(''); const [ig, setIg] = useState('')
  // Dónde queda y en qué cobra (migración 80).
  const [pais, setPais] = useState('DO'); const [ciudad, setCiudad] = useState('')
  const [sector, setSector] = useState(''); const [referencia, setReferencia] = useState('')
  const [moneda, setMoneda] = useState('DOP')
  const [guardandoMarca, setGuardandoMarca] = useState(false)
  const [subiendoLogo, setSubiendoLogo] = useState(false)
  const [suscripcion, setSuscripcion] = useState<Suscripcion | null>(null)

  // Igual que la configuración del barbero: ninguna llamada se tapa. Aquí el
  // formulario ES el local —nombre, dirección, teléfono, moneda— y cargarlo a
  // medias pone todos esos campos en blanco delante de un botón de guardar.
  // Además `negocio.tipo` decide media pantalla: sin él un local de alquiler
  // se ve como uno de empleados. Ver el comentario de `esRentado` más abajo.
  const cargar = useCallback(async () => {
   try {
    setFallo(false)
    const ss = await getSesion()
    if (!ss?.negocio_id) return
    setNegocioId(ss.negocio_id)
    const [cfg, neg, asi, sus] = await Promise.all([
      getConfiguracion(ss.negocio_id),
      getNegocioById(ss.negocio_id),
      getAsientosNegocio(ss.negocio_id),
      getSuscripcion(ss.negocio_id).catch(() => null),
    ])
    setConfig(cfg); setNegocio(neg); setAsientos(asi); setSuscripcion(sus)
    setPremio((cfg as any)?.premio ?? 'Corte gratis')
    setNombre(neg?.nombre ?? ''); setSlogan(neg?.slogan ?? '')
    setDireccion(neg?.direccion ?? ''); setTelefono(neg?.telefono ?? ''); setIg(neg?.instagram ?? '')
    setPais(neg?.pais ?? 'DO'); setCiudad(neg?.ciudad ?? ''); setSector(neg?.sector ?? '')
    setReferencia(neg?.referencia ?? ''); setMoneda(neg?.moneda ?? 'DOP')
   } catch {
    setFallo(true)
   } finally {
    setLoading(false)
   }
  }, [])
  useEffect(() => { cargar() }, [cargar])


  /** Cambiar la modalidad realinea a todo el equipo: dejar a la mitad con las
   *  reglas viejas sería peor que no cambiar nada. Por eso se avisa antes. */
  function pedirCambioTipo(tipo: 'empleados' | 'espacios_rentados') {
    if (!negocioId || negocio?.tipo === tipo) return
    const aEmpleados = tipo === 'empleados'
    Alert.alert(
      aEmpleados ? 'Pasar a empleados' : 'Pasar a asientos alquilados',
      aEmpleados
        ? 'Todo tu equipo pasa a ser empleado: a partir de ahora los servicios, los precios y los horarios los pones tú, y cubres su suscripción.'
        : 'Todo tu equipo pasa a pagar su asiento: cada barbero decidirá sus servicios, sus precios y su horario, y pagará su propia suscripción.',
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Cambiar', onPress: async () => {
          setTipoBusy(true)
          try { await cambiarTipoNegocio(negocioId, tipo); setNegocio((n: any) => ({ ...n, tipo })) }
          catch (e: any) { Alert.alert('No se pudo cambiar', e.message ?? 'Intenta de nuevo.') }
          finally { setTipoBusy(false) }
        } },
      ])
  }

  async function cambiarLogo() {
    if (!negocioId) return
    setSubiendoLogo(true)
    try {
      const url = await elegirYSubirImagen('logos', negocioId)
      if (url) { await actualizarNegocio(negocioId, { logo_url: url }); setNegocio((n: any) => ({ ...n, logo_url: url })) }
    } catch (e: any) { Alert.alert('No se pudo subir el logo', e.message ?? 'Intenta de nuevo.') }
    finally { setSubiendoLogo(false) }
  }
  async function guardarMarca() {
    if (!negocioId) return
    if (!nombre.trim()) { Alert.alert('Falta el nombre', 'El local necesita un nombre.'); return }
    setGuardandoMarca(true)
    try {
      await actualizarNegocio(negocioId, {
        nombre: nombre.trim(), slogan: slogan.trim(), direccion: direccion.trim(),
        telefono: telefono.trim(), instagram: ig.trim().replace(/^@/, ''),
        pais, ciudad: ciudad.trim(), sector: sector.trim(), referencia: referencia.trim(),
        // La zona horaria viaja con el país: de ella depende que el servidor
        // sepa si la fila está abierta, y nadie va a ir a buscarla a un ajuste
        // aparte llamado "tz".
        // Solo si cambió: guardar el eslogan no puede moverle la hora al local.
        moneda, ...(pais !== (negocio?.pais ?? 'DO') ? { tz: paisDe(pais)?.tz ?? 'America/Santo_Domingo' } : {}),
      })
      setNegocio((n: any) => ({ ...n, nombre: nombre.trim(), direccion: direccion.trim(), pais }))
      Alert.alert('Marca actualizada', 'Los cambios ya son visibles para tus clientes.')
    } catch (e: any) { Alert.alert('No se pudo guardar', e.message ?? 'Intenta de nuevo.') }
    finally { setGuardandoMarca(false) }
  }

  async function toggle(campo: string, valor: boolean) {
    if (!negocioId) return
    setConfig((c: any) => ({ ...c, [campo]: valor }))
    await updateConfiguracion(negocioId, { [campo]: valor }).catch(() => cargar())
  }
  async function ajustar(campo: string, delta: number, min: number, max: number) {
    if (!negocioId || !config) return
    const v = Math.max(min, Math.min(max, (config[campo] ?? 0) + delta))
    setConfig((c: any) => ({ ...c, [campo]: v }))
    await updateConfiguracion(negocioId, { [campo]: v }).catch(() => cargar())
  }
  function salir() {
    Alert.alert('Cerrar sesión', '¿Seguro que quieres salir? Para volver a entrar te mandamos un código a tu correo.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Cerrar sesión', style: 'destructive', onPress: async () => {
        await cerrarSesion(); await limpiarSesion(); router.replace('/(auth)/login')
      } },
    ])
  }

  function cerrarEsteLocal() {
    if (!negocioId) return
    Alert.alert('Cerrar local',
      'El local dejará de aparecer, se cancelarán las citas futuras y se vaciará la fila. Turno no le avisa a nadie: díselo tú antes a tu equipo y a quien tenga cita.',
      [{ text: 'Cancelar' }, { text: 'Cerrar local', style: 'destructive', onPress: async () => {
        try { await cerrarLocal(negocioId); await cerrarSesion(); await limpiarSesion(); router.replace('/(auth)/login') }
        catch (e: any) { Alert.alert('Error', e.message ?? 'Intenta de nuevo.') }
      } }])
  }

  function eliminarMiCuenta() {
    Alert.alert('Eliminar tu cuenta',
      'Borra tus datos y no se puede deshacer. Si nadie más administra tu local, también se cierra: se cancelan las citas y se vacía la fila.',
      [{ text: 'Cancelar', style: 'cancel' }, { text: 'Eliminar', style: 'destructive', onPress: async () => {
        try { await eliminarCuenta(); await cerrarSesion(); await limpiarSesion(); router.replace('/(auth)/login') }
        catch (e: any) { Alert.alert('No se pudo eliminar', e.message ?? 'Intenta de nuevo.') }
      } }])
  }

  const [avisosOn, setAvisosOn] = useState(false)
  useEffect(() => { estadoAvisos().then(e => setAvisosOn(e.permiso && e.registrado)) }, [])
  async function activarAvisos() {
    if (avisosOn) return
    const token = await registrarPush()
    setAvisosOn(!!token)
    if (!token) {
      Alert.alert('No se pudieron activar',
        'El teléfono no dio permiso para avisos. Actívalo en los ajustes del sistema, en la ficha de Turno.')
    }
  }

  // El atrás de Android vuelve al menú, no fuera de Configuración.
  //
  // VA ANTES DEL `if (loading)`: en el panel del barbero este mismo hook estuvo
  // debajo y tumbaba la pantalla ("algo salió mal"). Mientras cargaba se salía
  // por el return y el hook no se registraba; al terminar, React encontraba un
  // hook más que en el render anterior. Se cuentan por orden: ninguno puede
  // quedar detrás de un return condicional.
  useEffect(() => {
    if (!seccion) return
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { setSeccion(null); return true })
    return () => sub.remove()
  }, [seccion])

  if (loading) return <View style={s.center}><ActivityIndicator size="large" color={COLORS.ink} /></View>
  if (fallo) return (
    <View style={s.center}>
      <NoCargo que="la configuración del local" onReintentar={() => { setLoading(true); cargar() }} />
    </View>
  )

  // La modalidad decide qué controles tiene sentido enseñar aquí: en un local
  // de asientos alquilados el dueño no manda sobre los puntos ni sobre a quién
  // le toca cada cliente.
  const esRentado = negocio?.tipo === 'espacios_rentados'
  /**
   * REGLAS DEL LOCAL: SOLO SI CONSTA QUE TIENE EMPLEADOS.
   *
   * Los interruptores de abajo se abrían con `!esRentado`, y eso incluye el
   * caso "todavía no sé de qué tipo es este local": `negocio` se carga con su
   * `.catch(() => null)` y, si falla, `esRentado` da falso. Un local de
   * alquiler se encontraba los puntos, la asignación de clientes y los tiempos
   * — tres reglas que en esa modalidad NO son suyas, las pone cada barbero. El
   * servidor las rechaza desde la 92 y la 98, así que el interruptor se movía
   * y volvía solo.
   *
   * Preguntar en positivo hace que la duda no abra nada: si no se sabe, no se
   * enseña ni un juego de reglas ni el otro.
   */
  const conEmpleados = negocio?.tipo === 'empleados'
  const plan = planDueno(asientos)

  const TITULO: Record<string, string> = {
    marca: 'Marca y contacto', codigo: 'Código del local', suscripcion: 'Suscripción', modalidad: 'Cómo trabaja tu local',
    funciones: 'Funciones del local', tiempos: 'Tiempos', otros: 'Cuenta',
  }
  // TRES GRUPOS, como en los Ajustes del barbero: lo que el local ES, cómo
  // TRABAJA, y la cuenta de quien lo lleva.
  const GRUPOS = [
    { k: 'local', l: 'El local' },
    { k: 'como', l: 'Cómo trabaja' },
    { k: 'cuenta', l: 'Tu cuenta' },
  ] as const

  // El valor de cada fila: es lo que convierte el menú en un resumen del local.
  const MENU = [
    { k: 'marca', g: 'local', t: 'Marca y contacto', icono: 'storefront-outline',
      v: [negocio?.nombre, negocio?.direccion].filter(Boolean).join(' · ') || 'Sin datos todavía' },
    // El código salió de la portada de Mi local: se comparte una vez y ocupaba
    // el primer sitio de la pantalla que se mira cincuenta veces al día.
    { k: 'codigo', g: 'local', t: 'Código del local', icono: 'qr-code-outline',
      v: `${negocio?.codigo_acceso ?? '—'} · para que entren clientes y barberos` },
    // EN ALQUILER NO SE ENSEÑA PRECIO. Este menú es el resumen del local —cada
    // fila lleva su valor debajo y se lee de un vistazo— así que poner aquí el
    // plan por asiento le cobraba de palabra al dueño que no paga nada, y
    // contradecía a su propia sección, que dice justo lo contrario.
    { k: 'suscripcion', g: 'local', t: 'Suscripción', icono: 'card-outline',
      v: esRentado
        ? 'No pagas por el local · cada barbero paga su silla'
        : suscripcion?.estado === 'vencida'
          ? 'Vencida · la fila del local está apagada'
          : `${plan.montoTexto} · ${asientos} asiento${asientos === 1 ? '' : 's'}` },
    { k: 'modalidad', g: 'como', t: 'Cómo trabaja tu local', icono: 'people-outline',
      v: esRentado ? 'Alquilo asientos' : 'Tengo empleados' },
    { k: 'funciones', g: 'como', t: 'Funciones del local', icono: 'options-outline',
      v: esRentado
        ? (config?.doble_servicio_activo ? 'Doble servicio activo' : 'Doble servicio apagado')
        : [config?.puntos_activos ? `Puntos cada ${config?.visitas_para_gratis ?? 8}` : 'Sin puntos',
           config?.asignacion_por_dueno ? 'Tú asignas' : 'Elige el cliente'].join(' · ') },
    // TIEMPOS SOLO CON EMPLEADOS. Reportado: "no debería aparecer cuando la
    // barbería trabaja bajo alquiler de asientos". Y es correcto: ahí cada
    // barbero es un negocio aparte y pone los suyos desde su configuración, así
    // que estos números no mandaban sobre nadie. Un ajuste que no decide nada
    // enseña al dueño a desconfiar de los que sí deciden.
    ...(conEmpleados ? [{ k: 'tiempos', g: 'como', t: 'Tiempos', icono: 'time-outline',
      v: `${config?.anticipacion_minima_horas ?? 2} h para reservar · ${config?.ventana_llegada_min ?? 10} min para llegar` }] : []),
    { k: 'otros', g: 'cuenta', t: 'Cuenta', icono: 'person-circle-outline',
      v: 'Avisos, privacidad, sesión y tu cuenta' },
  ]

  return (
    <ScrollView style={s.container} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: insets.top + 14, paddingBottom: 32 }}>
      <PanelBadge />

      {seccion === null ? (
        <>
          <Encabezado titulo="Ajustes" sub={negocio?.nombre ?? null} />
          {GRUPOS.map(g => {
            const filas = MENU.filter(m => m.g === g.k)
            if (!filas.length) return null
            return (
              <View key={g.k}>
                <Rotulo>{g.l}</Rotulo>
                {filas.map(m => (
                  <TouchableOpacity key={m.k} style={s.menuFila} onPress={() => setSeccion(m.k)} accessibilityRole="button">
                    <View style={s.menuIcono}><Ionicons name={m.icono as any} size={17} color={COLORS.ink} /></View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={s.menuT}>{m.t}</Text>
                      <Text style={s.menuV} numberOfLines={1}>{m.v}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={17} color={COLORS.textLight} />
                  </TouchableOpacity>
                ))}
                {/* Cambiar de panel es navegación, no configuración: va con la
                    cuenta, igual que en los Ajustes del barbero. */}
                {g.k === 'cuenta' && <View style={{ marginTop: 14 }}><CambiarRol /></View>}
              </View>
            )
          })}
        </>
      ) : (
        <TouchableOpacity style={s.volver} onPress={() => setSeccion(null)}>
          <Ionicons name="chevron-back" size={20} color={COLORS.textMid} />
          <Text style={s.volverT}>Ajustes</Text>
        </TouchableOpacity>
      )}
      {seccion && <View style={{ marginBottom: 14 }}><Encabezado titulo={TITULO[seccion]} /></View>}

      {seccion === 'codigo' && (<>
        <View style={s.codeCard}>
          <Text style={s.codeLbl}>Código de acceso</Text>
          <Text style={s.codeVal}>{negocio?.codigo_acceso ?? '—'}</Text>
        </View>
        <Text style={s.modNota}>
          {esRentado
            ? 'Con este código tus clientes se unen al local y los barberos piden rentar una silla. Nadie entra a trabajar sin que lo apruebes en Equipo.'
            : 'Con este código tus clientes se unen al local y tus barberos piden entrar. Nadie entra a trabajar sin que lo apruebes en Equipo.'}
        </Text>
        <TouchableOpacity style={s.guardarBtn} accessibilityRole="button"
          onPress={() => Share.share({ message: `Únete a ${negocio?.nombre ?? 'mi barbería'} en Turno con el código ${negocio?.codigo_acceso}` })}>
          <Text style={s.guardarT}>Compartir el código</Text>
        </TouchableOpacity>
      </>)}

      {seccion === 'marca' && (<>
      <View style={s.marcaCard}>
        <View style={s.marcaTop}>
          <TouchableOpacity onPress={cambiarLogo} disabled={subiendoLogo} activeOpacity={0.85}>
            <Avatar name={negocio?.nombre} uri={negocio?.logo_url} size={72} bg={COLORS.carbon} />
            <View style={s.logoBadge}>
              {subiendoLogo ? <ActivityIndicator color={COLORS.onInk} size="small" /> : <Text style={s.logoBadgeT}>✎</Text>}
            </View>
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={s.marcaHint}>Toca el logo para cambiarlo.</Text>
            <Text style={s.flabel}>Nombre del local</Text>
            <TextInput style={s.input} placeholder="Barbería…" placeholderTextColor={COLORS.textLight} selectionColor={COLORS.ink} value={nombre} onChangeText={setNombre} />
          </View>
        </View>

        <Text style={s.flabel}>Eslogan</Text>
        <TextInput style={s.input} placeholder="Tu frase de marca" placeholderTextColor={COLORS.textLight} selectionColor={COLORS.ink} value={slogan} onChangeText={setSlogan} />

        {/* LA DIRECCIÓN, POR PARTES. Era un solo campo de texto libre —"calle,
            sector, ciudad"— y cada dueño escribía lo que le parecía. Aquí una
            dirección sin sector no ubica a nadie, y el punto de referencia es
            literalmente cómo llega el cliente: por eso son campos y no una
            frase. Ver migración 80. */}
        <Text style={s.flabel}>Calle y número</Text>
        <TextInput style={s.input} placeholder="Av. Duarte 45" placeholderTextColor={COLORS.textLight} selectionColor={COLORS.ink} value={direccion} onChangeText={setDireccion} />

        <View style={s.dosCol}>
          <View style={{ flex: 1 }}>
            <Text style={s.flabel}>Sector</Text>
            <TextInput style={s.input} placeholder="Los Jardines" placeholderTextColor={COLORS.textLight} selectionColor={COLORS.ink} value={sector} onChangeText={setSector} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.flabel}>Ciudad</Text>
            <TextInput style={s.input} placeholder="Santiago" placeholderTextColor={COLORS.textLight} selectionColor={COLORS.ink} value={ciudad} onChangeText={setCiudad} />
          </View>
        </View>

        <Text style={s.flabel}>Punto de referencia</Text>
        <TextInput style={s.input} placeholder="Frente al colmado, subiendo la loma…" placeholderTextColor={COLORS.textLight} selectionColor={COLORS.ink} value={referencia} onChangeText={setReferencia} />

        {/* DESPLEGABLES, NO CARRUSELES (pedido del piloto). Con veinticuatro
            países, un carrusel horizontal esconde lo que no cabe: quien no veía
            el suyo en los tres primeros no podía saber si estaba más allá o si
            no estaba, porque las dos cosas se ven igual. */}
        <Selector etiqueta="País" titulo="¿Dónde está tu barbería?"
          valor={pais}
          opciones={PAISES.map(p => ({ valor: p.codigo, etiqueta: p.nombre }))}
          onElegir={(v) => { setPais(v); const p = paisDe(v); if (p) setMoneda(p.moneda) }} />

        {/* La moneda se propone con el país y se puede cambiar: hay locales que
            cobran en dólares en sitios donde la moneda es otra — en Venezuela y
            Cuba es casi la norma. */}
        <Selector etiqueta="Moneda" titulo="¿En qué cobras?"
          valor={moneda}
          opciones={MONEDAS.map(m => ({ valor: m.codigo, etiqueta: m.etiqueta }))}
          onElegir={setMoneda} />

        <View style={s.dosCol}>
          <View style={{ flex: 1 }}>
            <Text style={s.flabel}>Teléfono</Text>
            <TextInput style={s.input} placeholder="+1 809…" keyboardType="phone-pad" placeholderTextColor={COLORS.textLight} selectionColor={COLORS.ink} value={telefono} onChangeText={setTelefono} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.flabel}>Instagram</Text>
            <TextInput style={s.input} placeholder="usuario" autoCapitalize="none" placeholderTextColor={COLORS.textLight} selectionColor={COLORS.ink} value={ig} onChangeText={setIg} />
          </View>
        </View>

        <TouchableOpacity style={s.guardarBtn} onPress={guardarMarca} disabled={guardandoMarca}>
          {guardandoMarca ? <ActivityIndicator color={COLORS.onInk} /> : <Text style={s.guardarT}>Guardar marca</Text>}
        </TouchableOpacity>
      </View>
      </>)}

      {/* ALQUILO ASIENTOS = NO PAGO NADA (migración 93).
          Agrupar no cuesta: en este local paga cada silla, la del dueño incluida
          si además atiende. Enseñarle aquí un plan con precio por asiento le
          cobraría —de palabra— por barberos que ya pagan lo suyo, que es
          justo lo contrario del esquema. */}
      {seccion === 'suscripcion' && esRentado && (
        <View style={s.susCard}>
          <Text style={s.susTitulo}>No pagas nada por el local</Text>
          <Text style={s.susNota}>
            Alquilas asientos, así que aquí cada barbero paga su propia silla. Tú solo los
            agrupas: les das el código, aparecen juntos para tus clientes y comparten la fila
            del local.
          </Text>
          <Text style={s.susNota}>
            Si además atiendes, tu silla es una más y la pagas como cualquier otra. La ves en
            tu panel de barbero, en "Mi suscripción".
          </Text>
        </View>
      )}

      {seccion === 'suscripcion' && !esRentado && (
        <>
          <View style={s.susCard}>
            <View style={s.susTop}>
              <View style={{ flex: 1 }}>
                <Text style={s.susTitulo}>{plan.titulo}</Text>
                <Text style={s.susDetalle}>{plan.detalle}</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={s.susMonto}>{plan.montoTexto}</Text>
                {plan.topado ? <Text style={s.susTope}>tope</Text> : null}
              </View>
            </View>
            <View style={s.susFoot}>
              <Text style={s.susFootT}>Asientos: {asientos} · {SUSCRIPCION.moneda} {SUSCRIPCION.minimo} c/u, tope {SUSCRIPCION.moneda} {SUSCRIPCION.maximo}</Text>
            </View>

            {/* LA PRUEBA GRATIS, DICHA DE VERDAD (migración 86).
                `SUSCRIPCION.dias_prueba = 30` llevaba meses en constants sin que
                lo leyera nadie: una promesa que no vivía en ningún sitio. Ahora
                el local nace con esos 30 días contados y aquí se dice cuántos
                quedan, que es información cierta — a diferencia de un precio que
                nadie está cobrando todavía. */}
            {suscripcion?.estado === 'prueba' && (
              <Text style={s.susEstado}>
                Prueba gratis · {suscripcion.dias_restantes === 0
                  ? 'último día'
                  : `te quedan ${suscripcion.dias_restantes} día${suscripcion.dias_restantes === 1 ? '' : 's'}`}
              </Text>
            )}
            {suscripcion?.estado === 'activa' && (
              <Text style={s.susEstado}>Al día · cubierto hasta el {fechaLarga(fechaDeISO(suscripcion.hasta!))}</Text>
            )}
            {suscripcion?.estado === 'cortesia' && (
              <Text style={s.susEstado}>Cortesía · sin cargo</Text>
            )}
            {suscripcion?.estado === 'vencida' && (
              <Text style={[s.susEstado, { color: COLORS.danger }]}>
                Vencida · la fila de tu local está apagada
              </Text>
            )}

            {/* ESTO DECÍA «tu barbería sigue funcionando con normalidad», y
                desde la migración 95 es falso: sin pagar, ninguna silla del
                local aparece ni recibe fila —todas cuelgan de esta misma
                suscripción, la del dueño incluida—. Dejar el texto viejo
                convertía la única pantalla que puede explicar el apagón en la
                que asegura que no lo hay. */}
            <Text style={s.susNota}>
              {suscripcion?.estado === 'vencida'
                ? 'Sin la suscripción al día, tus barberos no aparecen en la app y nadie puede entrar a la fila ni reservar. Lo que ya estaba reservado no se toca —las citas siguen en pie— y quien llegue al local se atiende igual. Aquí puedes seguir cambiando los datos del negocio.'
                : 'El pago dentro de la app se habilitará próximamente. Nada deja de funcionar mientras tanto.'}
            </Text>

            {/* EL CUPO (migración 96). Decide QUIÉN trabaja, así que el dueño
                tiene que verlo: si paga por dos sillas y tiene cuatro dadas de
                alta, dos no aparecen. Se reparte por antigüedad y eso se dice,
                porque es lo primero que va a preguntar. Solo se enseña cuando
                hay tope: sin número no hay nada que explicar. */}
            {suscripcion?.sillas_pagadas != null && (
              <Text style={s.susNota}>
                Pagas por {suscripcion.sillas_pagadas} silla{suscripcion.sillas_pagadas === 1 ? '' : 's'} de
                las {asientos} que tienes dadas de alta
                {asientos > suscripcion.sillas_pagadas
                  ? `. Las ${asientos - suscripcion.sillas_pagadas} restantes no aparecen en la app: trabajan las más antiguas.`
                  : '.'}
              </Text>
            )}
          </View>
        </>
      )}

      {/* De esta elección cuelga quién decide precios y horarios de todo el
          equipo (R11). Se hacía una sola vez en el onboarding y no se podía
          deshacer: equivocarse dejaba el local atrapado. */}
      {seccion === 'modalidad' && (<>
      <View style={s.modRow}>
        <TouchableOpacity style={[s.modChip, negocio?.tipo === 'espacios_rentados' && s.modChipOn]}
          onPress={() => pedirCambioTipo('espacios_rentados')} disabled={tipoBusy}>
          <Text style={[s.modChipT, negocio?.tipo === 'espacios_rentados' && { color: COLORS.onInk }]}>Alquilo asientos</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[s.modChip, negocio?.tipo === 'empleados' && s.modChipOn]}
          onPress={() => pedirCambioTipo('empleados')} disabled={tipoBusy}>
          <Text style={[s.modChipT, negocio?.tipo === 'empleados' && { color: COLORS.onInk }]}>Tengo empleados</Text>
        </TouchableOpacity>
      </View>
      <Text style={s.modNota}>
        {negocio?.tipo === 'empleados'
          ? 'Tus barberos trabajan para ti: los servicios, los precios y el horario los pones tú, y cubres su suscripción.'
          : 'Cada barbero paga su asiento y trabaja con sus reglas: pone sus servicios, sus precios y su horario, y paga su suscripción.'}
      </Text>
      </>)}

      {/* En un local de asientos alquilados el dueño NO manda sobre los puntos
          ni sobre a quién le toca cada cliente: cada barbero es un negocio
          aparte, con su clientela y sus reglas. Enseñar esos interruptores ahí
          no es solo ruido — hace creer que deciden algo que no deciden. */}
      {seccion === 'funciones' && (<>
      {esRentado && (
        <Text style={s.modNota}>
          Alquilas asientos, así que los puntos y la asignación de clientes los lleva cada barbero desde su propia configuración. Aquí solo quedan las que sí son del local.
        </Text>
      )}
      {conEmpleados && <Toggle label="Sistema de puntos" desc="Clientes acumulan y canjean puntos" value={!!config?.puntos_activos} onChange={(v) => toggle('puntos_activos', v)} />}
      {/* Sin estos dos números el interruptor no hacía nada: el trigger exige
          puntos_por_visita > 0 y el canje exige la meta. El dueño encendía los
          puntos y el cliente no veía sumar ni uno. */}
      {/* Se cuentan recortes, no puntos abstractos: "cada X recortes te ganas
          esto". Y el premio lo escribe el local — no tiene por qué ser un corte
          gratis; puede ser una barba, un refresco o lo que quiera regalar. */}
      {conEmpleados && !!config?.puntos_activos && (
        <>
          <Stepper label="Recortes para el premio"
            desc={`Cada ${config?.visitas_para_gratis ?? 8} visitas, el cliente se gana el premio.`}
            suf="recortes"
            value={config?.visitas_para_gratis ?? 8}
            onMinus={() => ajustar('visitas_para_gratis', -1, 2, 50)} onPlus={() => ajustar('visitas_para_gratis', 1, 2, 50)} />
          <Text style={s.flabel}>¿Qué se gana?</Text>
          <TextInput style={s.input} value={premio} onChangeText={setPremio}
            onEndEditing={() => guardarPremio()} placeholder="Corte gratis, barba gratis, un refresco…"
            placeholderTextColor={COLORS.textLight} selectionColor={COLORS.ink} maxLength={60} />
        </>
      )}
      {conEmpleados && <Toggle label="Asignación por el administrador" desc="Tú asignas el barbero; el cliente no elige" value={!!config?.asignacion_por_dueno} onChange={(v) => toggle('asignacion_por_dueno', v)} />}
      <Toggle label="Doble servicio por visita" desc="Permite combinar corte + manicure" value={!!config?.doble_servicio_activo} onChange={(v) => toggle('doble_servicio_activo', v)} />
      </>)}

      {seccion === 'tiempos' && conEmpleados && (<>
      <Text style={s.modNota}>
        Valen para todo tu equipo: son tus empleados y estas reglas son las del local.
      </Text>
      <Stepper label="Reservar con antelación"
        desc={`Nadie puede pedir una cita para dentro de menos de ${config?.anticipacion_minima_horas ?? 2} horas.`}
        suf="h" value={config?.anticipacion_minima_horas ?? 2} onMinus={() => ajustar('anticipacion_minima_horas', -1, 0, 48)} onPlus={() => ajustar('anticipacion_minima_horas', 1, 0, 48)} />
      <Stepper label="Tiempo para llegar"
        desc={`Cuando llamas a alguien de la fila, tiene ${config?.ventana_llegada_min ?? 10} minutos para aparecer antes de perder el turno.`}
        suf="min" value={config?.ventana_llegada_min ?? 10} onMinus={() => ajustar('ventana_llegada_min', -5, 5, 60)} onPlus={() => ajustar('ventana_llegada_min', 5, 5, 60)} />
      <Stepper label="Tolerancia de retraso"
        desc={`Esperas ${config?.gracia_cita_min ?? 5} minutos a quien tiene cita antes de darla por perdida.`}
        suf="min" value={config?.gracia_cita_min ?? 5} onMinus={() => ajustar('gracia_cita_min', -5, 0, 30)} onPlus={() => ajustar('gracia_cita_min', 5, 0, 30)} />
      </>)}

      {/* CUENTA, con la misma composición que en el panel del barbero: cada
          acción con su icono, su nombre y UNA LÍNEA QUE DICE QUÉ PASA. Eran dos
          botones sueltos —un texto rojo centrado y una caja roja— y ninguno
          contaba las consecuencias antes de tocarlo. */}
      {seccion === 'otros' && (<>
      <Text style={[s.sec, { marginTop: 18 }]}>Cuenta</Text>

      <TouchableOpacity style={s.cuentaFila} onPress={salir}>
        <View style={s.cuentaIcono}><Ionicons name="log-out-outline" size={18} color={COLORS.textMid} /></View>
        <View style={{ flex: 1 }}>
          <Text style={s.cuentaT}>Cerrar sesión</Text>
          <Text style={s.cuentaD}>Tu local, tu equipo y tus clientes siguen igual. Para volver a entrar necesitas un código nuevo.</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={COLORS.textLight} />
      </TouchableOpacity>

      {/* Los avisos del dueño son las solicitudes para unirse al local: sin
          esto no se entera hasta que abre el panel. Ver lib/notificaciones. */}
      <TouchableOpacity style={s.cuentaFila} onPress={activarAvisos}>
        <View style={s.cuentaIcono}>
          <Ionicons name={avisosOn ? 'notifications' : 'notifications-off-outline'} size={18}
            color={avisosOn ? COLORS.success : COLORS.textMid} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.cuentaT}>Avisos en este teléfono</Text>
          <Text style={s.cuentaD}>
            {avisosOn
              ? 'Activados. Aquí llegan las solicitudes de barberos y los avisos del local.'
              : 'Apagados: en este teléfono no vas a recibir nada. Toca para activarlos.'}
          </Text>
        </View>
        {!avisosOn && <Ionicons name="chevron-forward" size={18} color={COLORS.textLight} />}
      </TouchableOpacity>

      <TouchableOpacity style={s.cuentaFila} onPress={() => router.push('/privacidad')} accessibilityRole="button">
        <View style={s.cuentaIcono}><Ionicons name="shield-checkmark-outline" size={18} color={COLORS.textMid} /></View>
        <View style={{ flex: 1 }}>
          <Text style={s.cuentaT}>Privacidad</Text>
          <Text style={s.cuentaD}>Qué guardamos, para qué y quién lo ve.</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={COLORS.textLight} />
      </TouchableOpacity>

      <Text style={[s.sec, { marginTop: 22 }]}>Sin vuelta atrás</Text>
      <TouchableOpacity style={s.cuentaBorrar} onPress={cerrarEsteLocal}>
        <Ionicons name="trash-outline" size={18} color={COLORS.redText} />
        <View style={{ flex: 1 }}>
          <Text style={s.cuentaBorrarT}>Cerrar este local</Text>
          <Text style={s.cuentaBorrarD}>Deja de aparecer, se cancelan las citas futuras y se vacía la fila. Avísale tú a tu gente. Los barberos que alquilan conservan su cuenta.</Text>
        </View>
      </TouchableOpacity>
      <TouchableOpacity style={s.cuentaBorrar} onPress={eliminarMiCuenta} accessibilityRole="button">
        <Ionicons name="person-remove-outline" size={18} color={COLORS.redText} />
        <View style={{ flex: 1 }}>
          <Text style={s.cuentaBorrarT}>Eliminar mi cuenta</Text>
          <Text style={s.cuentaBorrarD}>Borra tus datos. Si nadie más administra el local, también se cierra.</Text>
        </View>
      </TouchableOpacity>
      </>)}
    </ScrollView>
  )
}

function Toggle({ label, desc, value, onChange }: { label: string; desc: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={s.toggle}>
      <View style={{ flex: 1, paddingRight: 12 }}>
        <Text style={s.toggleL}>{label}</Text>
        <Text style={s.toggleD}>{desc}</Text>
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: COLORS.ink, false: COLORS.disabled }} thumbColor={COLORS.bg} ios_backgroundColor={COLORS.disabled} />
    </View>
  )
}
function Stepper({ label, desc, value, suf, onMinus, onPlus }: { label: string; desc?: string; value: number; suf: string; onMinus: () => void; onPlus: () => void }) {
  return (
    <View style={s.stepper}>
      <View style={{ flex: 1, paddingRight: 12 }}>
        <Text style={s.toggleL}>{label}</Text>
        {desc ? <Text style={s.toggleD}>{desc}</Text> : null}
      </View>
      <View style={s.stepCtrl}>
        <TouchableOpacity style={s.stepBtn} onPress={onMinus}><Text style={s.stepBtnT}>−</Text></TouchableOpacity>
        <Text style={s.stepVal}>{value} {suf}</Text>
        <TouchableOpacity style={s.stepBtn} onPress={onPlus}><Text style={s.stepBtnT}>+</Text></TouchableOpacity>
      </View>
    </View>
  )
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: 'transparent' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'transparent' },
  sec: { fontFamily: FONTS.semibold, fontSize: 13, color: COLORS.textLight, marginBottom: 12, marginTop: 14 },
  modRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  modChip: { flex: 1, borderWidth: 1, borderColor: GLASS.border, borderRadius: RADIO.boton, height: 44, justifyContent: 'center', alignItems: 'center', backgroundColor: GLASS.fillStrong },
  modChipOn: { backgroundColor: COLORS.ink, borderColor: COLORS.ink},
  modChipT: { fontFamily: FONTS.semibold, fontSize: 14, color: COLORS.ink },
  modNota: { fontFamily: FONTS.regular, fontSize: 12, color: COLORS.textLight, lineHeight: 17, marginBottom: 4 },
  marcaCard: { backgroundColor: GLASS.fill, borderWidth: 1, borderColor: GLASS.border, borderRadius: GLASS.radioCard, padding: 16, marginBottom: 4 },
  marcaTop: { flexDirection: 'row', gap: 14, marginBottom: 4 },
  marcaHint: { fontFamily: FONTS.regular, fontSize: 12, color: COLORS.textLight, marginBottom: 8 },
  logoBadge: { position: 'absolute', right: -4, bottom: -4, width: 26, height: 26, borderRadius: 13, backgroundColor: COLORS.ink, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: COLORS.surface },
  logoBadgeT: { color: COLORS.onInk, fontSize: 13, fontFamily: FONTS.semibold },
  flabel: { fontFamily: FONTS.semibold, fontSize: 13, color: COLORS.textMid, marginBottom: 7, marginTop: 10 },
  input: { backgroundColor: GLASS.fillStrong, borderWidth: 1, borderColor: GLASS.border, borderRadius: RADIO.boton, height: 52, paddingHorizontal: 18, fontSize: 15, fontFamily: FONTS.regular, color: COLORS.ink },
  dosCol: { flexDirection: 'row', gap: 10 },
  pill: { borderWidth: 1, borderColor: GLASS.border, borderRadius: RADIO.caja, height: 36, justifyContent: 'center', paddingHorizontal: 14, backgroundColor: GLASS.fillStrong },
  pillOn: { backgroundColor: COLORS.ink, borderColor: COLORS.ink},
  pillT: { fontFamily: FONTS.semibold, fontSize: 13, color: COLORS.ink },
  guardarBtn: { backgroundColor: COLORS.ink, borderRadius: RADIO.boton, height: 52, justifyContent: 'center', alignItems: 'center', marginTop: 16 },
  guardarT: { fontFamily: FONTS.semibold, fontSize: 16, color: COLORS.onInk },
  // Plan en TINTA: todo su texto sale de SOBRE.tinta (Regla 1).
  susCard: { backgroundColor: SOBRE.tinta.fondo, borderRadius: RADIO.tarjeta, padding: 18, marginBottom: 4 },
  susTop: { flexDirection: 'row', alignItems: 'flex-start' },
  susTitulo: { fontFamily: FONTS.semibold, fontSize: 15, color: SOBRE.tinta.t1 },
  susDetalle: { fontFamily: FONTS.regular, fontSize: 12, color: SOBRE.tinta.t2, marginTop: 4, paddingRight: 10 },
  susMonto: { fontFamily: FONTS.monoBold, fontSize: 24, color: SOBRE.tinta.t1 },
  susTope: { fontFamily: FONTS.semibold, fontSize: 13, color: SOBRE.tinta.rojo },
  susFoot: { borderTopWidth: 1, borderTopColor: SOBRE.tinta.linea, marginTop: 14, paddingTop: 12 },
  susFootT: { fontFamily: FONTS.regular, fontSize: 12, color: SOBRE.tinta.t2 },
  susEstado: { fontFamily: FONTS.semibold, fontSize: 13, color: SOBRE.tinta.rojo, marginTop: 12 },
  susNota: { fontFamily: FONTS.regular, fontSize: 12, color: SOBRE.tinta.t2, marginTop: 8, lineHeight: 17 },
  toggle: { flexDirection: 'row', alignItems: 'center', backgroundColor: GLASS.fill, borderWidth: 1, borderColor: GLASS.border, borderRadius: GLASS.radioCard, padding: 16, marginBottom: 8 },
  toggleL: { fontFamily: FONTS.semibold, fontSize: 15, color: COLORS.ink },
  toggleD: { fontFamily: FONTS.regular, fontSize: 12, color: COLORS.textLight, marginTop: 2 },
  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: GLASS.fill, borderWidth: 1, borderColor: GLASS.border, borderRadius: GLASS.radioCard, padding: 14, marginBottom: 8 },
  stepCtrl: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  stepBtn: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: GLASS.border, backgroundColor: GLASS.fillStrong, alignItems: 'center', justifyContent: 'center' },
  stepBtnT: { fontFamily: FONTS.semibold, fontSize: 20, color: COLORS.ink },
  stepVal: { fontFamily: FONTS.semibold, fontSize: 15, color: COLORS.ink, minWidth: 56, textAlign: 'center' },
  // Menú y cuenta: LOS MISMOS valores que en barbero/config.tsx. Es la misma
  // pantalla para otra persona, y verse distinta solo confunde a quien lleva
  // los dos paneles — que es justo el caso del dueño que también atiende.
  menuFila: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, borderTopWidth: 1, borderTopColor: GLASS.border },
  menuIcono: { width: 40, height: 40, backgroundColor: GLASS.fillStrong, borderWidth: 1, borderColor: GLASS.border, alignItems: 'center', justifyContent: 'center', borderRadius: 20 },
  menuT: { fontFamily: FONTS.semibold, color: COLORS.ink, fontSize: 15 },
  menuV: { fontFamily: FONTS.regular, color: COLORS.textMid, fontSize: 13, marginTop: 2 },
  volver: { flexDirection: 'row', alignItems: 'center', gap: 2, marginBottom: 10 },
  volverT: { fontFamily: FONTS.semibold, color: COLORS.textMid, fontSize: 15 },
  codeCard: { backgroundColor: SOBRE.tinta.fondo, padding: 18, marginBottom: 12, borderRadius: 22 },
  codeLbl: { fontFamily: FONTS.semibold, fontSize: 13, color: SOBRE.tinta.t2 },
  codeVal: { fontFamily: FONTS.monoBold, fontSize: 44, color: SOBRE.tinta.t1, marginTop: 4 },
  cuentaFila: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: GLASS.fill, borderWidth: 1, borderColor: GLASS.border, borderRadius: GLASS.radioCard, padding: 14, marginBottom: 8 },
  cuentaIcono: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: GLASS.border, backgroundColor: GLASS.fillStrong, alignItems: 'center', justifyContent: 'center' },
  cuentaT: { fontFamily: FONTS.semibold, fontSize: 15, color: COLORS.ink },
  cuentaD: { fontFamily: FONTS.regular, fontSize: 13, color: COLORS.textMid, marginTop: 3, lineHeight: 17 },
  cuentaBorrar: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: GLASS.fill, borderRadius: GLASS.radioCard, padding: 14, marginBottom: 16, borderWidth: 1, borderColor: GLASS.border },
  cuentaBorrarT: { fontFamily: FONTS.semibold, fontSize: 15, color: COLORS.redText },
  cuentaBorrarD: { fontFamily: FONTS.regular, fontSize: 13, color: COLORS.textLight, marginTop: 3, lineHeight: 17 },
})
