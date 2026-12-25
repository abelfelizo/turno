-- 121 · NADIE SE NOMBRA ADMINISTRADOR
--
-- Las políticas de INSERT y UPDATE de turno_membresias (migración 02) solo
-- miraban que la fila fuera de quien la escribe, no el ROL. Con el código de un
-- local —que es público: se comparte con los clientes— cualquiera con sesión
-- podía insertarse `rol = 'dueno'` por la API y leer sus ingresos, o un empleado
-- subirse de rol con un UPDATE. Comprobado en local con las cuentas de prueba.
--
-- La app nunca escribe esta tabla: solo la lee. Todas las altas, bajas y cambios
-- de rol pasan por funciones SECURITY DEFINER que validan a quien pregunta
-- (turno_unirse_*, turno_crear_negocio, turno_cambiar_modalidad…) y que, al ser
-- de postgres, no dependen de estos permisos. Así que se cierra la puerta entera
-- en vez de afinar la condición: lo que no existe no se puede afinar mal.
--
-- La lectura no cambia. Marcha atrás: supabase/rollback_121_*.sql

begin;

drop policy if exists turno_membresias_insert on public.turno_membresias;
drop policy if exists turno_membresias_update on public.turno_membresias;

revoke insert, update, delete, truncate on public.turno_membresias from public, anon, authenticated;

commit;
