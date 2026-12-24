/** Borrar la cuenta desde donde no hay Ajustes: sin local, o esperando entrar a uno. */
import { Alert } from 'react-native'
import type { Router } from 'expo-router'
import { cerrarSesion } from './auth'
import { eliminarCuenta } from './db'
import { limpiarSesion } from './storage'

export function confirmarEliminarCuenta(router: Router) {
  Alert.alert('Eliminar tu cuenta', 'Borra tus datos y no se puede deshacer.', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Eliminar', style: 'destructive', onPress: async () => {
      try { await eliminarCuenta(); await cerrarSesion(); await limpiarSesion(); router.replace('/(auth)/login') }
      catch (e: any) { Alert.alert('No se pudo eliminar', e.message ?? 'Inténtalo de nuevo.') }
    } },
  ])
}
