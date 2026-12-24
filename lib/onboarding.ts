/**
 * Borrador de onboarding (estado en memoria entre pantallas del flujo).
 * Se limpia al terminar. No persiste: si el usuario cierra la app a mitad,
 * vuelve a empezar el alta (aceptable en V1).
 */
import type { Router } from 'expo-router'
import type { TipoNegocio, TipoServicio } from '../types'

export interface BorradorOnboarding {
  // común
  nombre?: string
  telefono?: string
  // dueño
  tipoNegocio?: TipoNegocio
  atiende?: boolean
  /**
   * El barbero que trabaja por su cuenta.
   *
   * Por dentro es un negocio como cualquier otro —turno_perfiles.negocio_id es
   * NOT NULL, no existe el barbero suelto— pero por fuera no puede preguntarle
   * si alquila asientos o tiene empleados, porque no hace ninguna de las dos.
   * Esta bandera solo cambia las PALABRAS del alta; el modelo es el mismo.
   */
  solo?: boolean
  nombreNegocio?: string
  moneda?: string
  // barbero
  tipoServicio?: TipoServicio
  rol?: 'empleado' | 'barbero_renta'
  codigo?: string
  // resultado
  negocioId?: string
  perfilId?: string
  codigoNuevo?: string
}

export const borrador: BorradorOnboarding = {}

export function resetBorrador() {
  for (const k of Object.keys(borrador)) delete (borrador as any)[k]
}

/** Un teléfono al que se puede llamar: entre 8 y 15 cifras, se escriba como se escriba. */
export function telefonoValido(t: string): boolean {
  const n = t.replace(/\D/g, '').length
  return n >= 8 && n <= 15
}
export const ERROR_TELEFONO = 'Escribe el número completo, por ejemplo 809 555 1234.'

export function sinConexion(e: any): boolean {
  return /network|fetch|timeout|timed out/i.test(String(e?.message ?? ''))
}

/** El servidor contesta para programadores; esto lo lee alguien con el código en la mano. */
export function mensajeDeAlta(e: any): string {
  if (sinConexion(e)) return 'No hay conexión. Revisa tu internet e inténtalo otra vez.'
  const m = String(e?.message ?? '')
  if (/c[oó]digo inv[aá]lido|no encontramos/i.test(m)) return 'No encontramos ese código. Revisa que esté igual a como te lo pasaron.'
  if (/no autenticado|jwt/i.test(m)) return 'Tu sesión se cerró. Vuelve a entrar con tu correo.'
  return m || 'No se pudo. Inténtalo otra vez.'
}

/**
 * Pasa a una pantalla de la que no se vuelve al formulario. Con un simple
 * `replace`, el botón atrás de Android regresaba a «Crear barbería» y se podía
 * crear dos veces.
 */
export function cerrarPaso(router: Router, ruta: string) {
  if (router.canDismiss()) router.dismissAll()
  router.replace(ruta as any)
}

/** Lo que casi todo el mundo ofrece, para no empezar con la hoja en blanco. */
export const SERVICIOS_SUGERIDOS: Record<TipoServicio, { nombre: string; min: number }[]> = {
  barbero: [{ nombre: 'Corte', min: 30 }, { nombre: 'Corte y barba', min: 45 }, { nombre: 'Barba', min: 20 }, { nombre: 'Corte de niño', min: 30 }],
  manicuri_pedicuri: [{ nombre: 'Manicure', min: 45 }, { nombre: 'Pedicure', min: 60 }, { nombre: 'Manicure y pedicure', min: 90 }],
  masajista: [{ nombre: 'Masaje de 30 minutos', min: 30 }, { nombre: 'Masaje de una hora', min: 60 }],
  facial: [{ nombre: 'Limpieza facial', min: 60 }, { nombre: 'Tratamiento facial', min: 75 }],
}
