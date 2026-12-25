-- Deshace la 131. Las cuentas de acceso ya borradas no vuelven.
begin;
CREATE OR REPLACE FUNCTION public.turno_eliminar_cuenta()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_uid uuid := public.turno_uid();
begin
  if v_uid is null then raise exception 'no autenticado'; end if;
  update turno_membresias set activo = false where usuario_id = v_uid;
  update turno_perfiles set activo = false where usuario_id = v_uid;
  update turno_citas set estado = 'cancelada', cancelada_by = 'cliente'
   where cliente_id = v_uid and estado in ('creada','confirmada','no_confirmada')
     and (fecha + hora_inicio) > public.turno_ahora_en(negocio_id);
  -- Y las que tenía como BARBERO: sus clientes no pueden venir a una silla vacía.
  update turno_citas set estado = 'cancelada', cancelada_by = 'barbero'
   where perfil_id in (select id from turno_perfiles where usuario_id = v_uid)
     and estado in ('creada','confirmada','no_confirmada')
     and (fecha + hora_inicio) > public.turno_ahora_en(negocio_id);
  update turno_cola set estado = 'abandonado'
   where (cliente_id = v_uid or perfil_id in (select id from turno_perfiles where usuario_id = v_uid))
     and estado in ('en_fila','llamado','en_camino','atendiendo');
  delete from turno_push_tokens where usuario_id = v_uid;
  update turno_usuarios
     set nombre = 'Cuenta eliminada', telefono = '', email = null, auth_id = null,
         codigo_barbero = null, foto_url = null, bio = null, especialidad = null,
         instagram = null, whatsapp = null
   where id = v_uid;
end $function$;
commit;
