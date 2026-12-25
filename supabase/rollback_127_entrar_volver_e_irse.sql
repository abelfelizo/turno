-- Deshace la 127. OJO: los barberos nuevos vuelven a no poder unirse.
begin;
CREATE OR REPLACE FUNCTION public.turno_negocio_por_codigo(p_codigo text)
 RETURNS TABLE(id uuid, nombre text, tipo text, moneda text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if public.turno_uid() is null then raise exception 'no autenticado'; end if;
  return query
  select n.id, n.nombre, n.tipo, n.moneda
    from turno_negocios n
   where n.codigo_acceso = upper(btrim(p_codigo)) and n.activo
   limit 1;
end $function$
;

CREATE OR REPLACE FUNCTION public.turno_agregar_negocio_cliente(p_negocio uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_uid uuid := public.turno_uid();
begin
  if v_uid is null then raise exception 'no autenticado'; end if;
  if not exists(select 1 from turno_negocios where id = p_negocio and activo) then
    raise exception 'negocio invalido';
  end if;
  if not exists(select 1 from turno_membresias where usuario_id = v_uid and negocio_id = p_negocio and rol = 'cliente') then
    insert into turno_membresias(usuario_id, negocio_id, rol, activo) values (v_uid, p_negocio, 'cliente', true);
  end if;
end $function$
;

CREATE OR REPLACE FUNCTION public.turno_unirse_cliente(p_codigo text, p_nombre text, p_telefono text)
 RETURNS turno_negocios
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_uid uuid; v_neg public.turno_negocios;
begin
  if auth.uid() is null then raise exception 'no autenticado'; end if;
  select * into v_neg from turno_negocios where codigo_acceso = upper(p_codigo) and activo;
  if v_neg.id is null then raise exception 'codigo invalido'; end if;
  insert into turno_usuarios(auth_id,nombre,telefono,tipo_usuario,email)
  values(auth.uid(),p_nombre,p_telefono,'cliente',auth.jwt()->>'email')
  on conflict(auth_id) do update set nombre=excluded.nombre, telefono=excluded.telefono, updated_at=now()
  returning id into v_uid;
  if not exists(select 1 from turno_membresias where usuario_id=v_uid and negocio_id=v_neg.id and rol='cliente') then
    insert into turno_membresias(usuario_id,negocio_id,rol,activo) values(v_uid,v_neg.id,'cliente',true);
  end if;
  return v_neg;
end $function$
;

CREATE OR REPLACE FUNCTION public.turno_cerrar_local(p_negocio uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not (p_negocio in (select public.turno_negocios_admin())) then raise exception 'no autorizado'; end if;
  update turno_negocios set activo = false where id = p_negocio;
  update turno_perfiles set activo = false where negocio_id = p_negocio;
  update turno_citas set estado = 'cancelada', cancelada_by = 'sistema'
   where negocio_id = p_negocio and estado in ('creada','confirmada','no_confirmada')
     and (fecha + hora_inicio) > now();
  update turno_cola set estado = 'abandonado'
   where negocio_id = p_negocio and estado in ('en_fila','llamado','en_camino','atendiendo');
end $function$
;

CREATE OR REPLACE FUNCTION public.turno_dejar_local(p_perfil uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_uid uuid := public.turno_uid(); v_neg uuid;
begin
  select negocio_id into v_neg from turno_perfiles where id = p_perfil and usuario_id = v_uid;
  if v_neg is null then raise exception 'no es tu perfil'; end if;
  update turno_perfiles set activo = false where id = p_perfil;
  update turno_citas set estado = 'cancelada', cancelada_by = 'barbero'
   where perfil_id = p_perfil and estado in ('creada','confirmada','no_confirmada')
     and (fecha + hora_inicio) > now();
  update turno_cola set estado = 'abandonado'
   where perfil_id = p_perfil and estado in ('en_fila','llamado','en_camino','atendiendo');
  update turno_membresias set activo = false
   where usuario_id = v_uid and negocio_id = v_neg and rol in ('empleado','barbero_renta');
end $function$
;

CREATE OR REPLACE FUNCTION public.turno_desvincular_barbero(p_perfil uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_neg uuid; v_barbero uuid;
begin
  select negocio_id, usuario_id into v_neg, v_barbero from turno_perfiles where id = p_perfil;
  if v_neg is null then raise exception 'perfil inexistente'; end if;
  if not (v_neg in (select public.turno_negocios_admin())) then raise exception 'no autorizado'; end if;
  update turno_perfiles set activo = false where id = p_perfil;
  update turno_citas set estado = 'cancelada', cancelada_by = 'sistema'
   where perfil_id = p_perfil and estado in ('creada','confirmada','no_confirmada')
     and (fecha + hora_inicio) > now();
  update turno_cola set estado = 'abandonado'
   where perfil_id = p_perfil and estado in ('en_fila','llamado','en_camino','atendiendo');
  update turno_membresias set activo = false
   where usuario_id = v_barbero and negocio_id = v_neg and rol in ('empleado','barbero_renta');
end $function$
;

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
     and (fecha + hora_inicio) > now();
  update turno_cola set estado = 'abandonado'
   where cliente_id = v_uid and estado in ('en_fila','llamado','en_camino','atendiendo');
  delete from turno_push_tokens where usuario_id = v_uid;
  update turno_usuarios
     set nombre = 'Cuenta eliminada', telefono = '', email = null, auth_id = null,
         codigo_barbero = null, foto_url = null, bio = null, especialidad = null,
         instagram = null, whatsapp = null
   where id = v_uid;
end $function$
;

drop function if exists public.turno_ahora_en(uuid);
commit;
