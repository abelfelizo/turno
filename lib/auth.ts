/**
 * AUTH - Supabase Auth para Turno.
 * Estrategia V1: magic link por código OTP de email (sin deep-link, ideal móvil).
 * Para WhatsApp/SMS OTP: configurar un proveedor de teléfono en Supabase Auth
 * y reemplazar enviarCodigo/verificarCodigo por signInWithOtp({ phone })
 * y verifyOtp({ phone, token, type: 'sms' }).
 */
import { supabase } from './supabase'
import { olvidarTelefono } from './notificaciones'
import type { Session } from '@supabase/supabase-js'

export async function getAuthSession(): Promise<Session | null> {
  const { data, error } = await supabase.auth.getSession()
  // Sin red, renovar la sesión falla: eso no es «no tienes sesión».
  if (error && !data.session) throw error
  return data.session
}

/** Envía un código de 6 dígitos al email (crea la cuenta si no existe). */
export async function enviarCodigo(email: string) {
  const { error } = await supabase.auth.signInWithOtp({
    email: email.trim().toLowerCase(),
    options: { shouldCreateUser: true },
  })
  if (error) throw error
}

/** Verifica el código y abre sesión. */
export async function verificarCodigo(email: string, token: string): Promise<Session> {
  const { data, error } = await supabase.auth.verifyOtp({
    email: email.trim().toLowerCase(),
    token: token.trim(),
    type: 'email',
  })
  if (error) throw error
  if (!data.session) throw new Error('No se pudo iniciar sesión')
  return data.session
}

/**
 * ¿Es una cuenta de demostración? `.test` no es un dominio real: ahí no puede
 * llegar ningún código, así que se entra con contraseña. Es como entra quien
 * revisa la app en las tiendas.
 */
export const esDemostracion = (email: string) => /@turno\.test$/i.test(email.trim())

/**
 * Entrar con contraseña: la puerta de pruebas (`lib/pruebas.ts`) y las cuentas
 * de demostración.
 *
 * No es una vía paralela ni un atajo: abre una sesión normal de Supabase, así
 * que `auth.uid()` es real y el servidor aplica exactamente las mismas reglas
 * que a cualquiera. Lo que se salta es el correo y el código, no los porteros.
 *
 * El alta de verdad sigue siendo por código; con un correo real esto no se ofrece.
 */
export async function entrarConClave(email: string, clave: string): Promise<Session> {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim().toLowerCase(), password: clave,
  })
  if (error) throw error
  if (!data.session) throw new Error('No se pudo iniciar sesión')
  return data.session
}

export async function cerrarSesion() {
  // Antes de salir, no después: con la sesión cerrada ya no se puede borrar.
  await olvidarTelefono()
  // `local` cierra este teléfono aunque no haya red, y no toca los demás.
  await supabase.auth.signOut({ scope: 'local' })
}

export function onAuthChange(cb: (session: Session | null) => void) {
  return supabase.auth.onAuthStateChange((_e, session) => cb(session))
}
