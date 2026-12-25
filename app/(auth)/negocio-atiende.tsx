import { useState } from 'react'
import { useRouter } from 'expo-router'
import { OnbScreen, Opcion, BotonPrimario, Seccion } from '../../components/onb'
import { borrador } from '../../lib/onboarding'
import { OFICIOS, type TipoServicio } from '../../types'

export default function NegocioAtiende() {
  const router = useRouter()
  const [atiende, setAtiende] = useState<boolean | undefined>(borrador.atiende)
  const [tipoServicio, setTipoServicio] = useState<TipoServicio | undefined>(borrador.tipoServicio)

  function continuar() {
    borrador.atiende = atiende
    borrador.tipoServicio = atiende ? (tipoServicio ?? 'barbero') : undefined
    router.push('/(auth)/negocio-config')
  }

  const listo = atiende === false || (atiende === true && !!tipoServicio)

  return (
    <OnbScreen paso="Tu barbería" avance={0.5} titulo="¿Tú también atiendes clientes?"
      subtitulo="Si atiendes, tendrás también tu propia silla con su fila y su agenda.">
      <Opcion label="Sí, yo también atiendo"
        seleccionado={atiende === true} onPress={() => setAtiende(true)} />
      <Opcion label="No, solo administro"
        seleccionado={atiende === false} onPress={() => setAtiende(false)} />

      {atiende === true && (
        <>
          <Seccion>¿Qué haces?</Seccion>
          {OFICIOS.map(o => (
            <Opcion key={o.id} label={o.nombre}
              seleccionado={tipoServicio === o.id} onPress={() => setTipoServicio(o.id)} />
          ))}
        </>
      )}
      <BotonPrimario texto="Continuar" onPress={continuar} disabled={!listo} />
    </OnbScreen>
  )
}
