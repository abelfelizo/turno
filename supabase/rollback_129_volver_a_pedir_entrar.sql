-- Deshace la 129: quien fue rechazado o se fue vuelve a no poder pedir entrar.
begin;
CREATE OR REPLACE FUNCTION public.turno_unirse_profesional(p_codigo text, p_tipo_servicio text, p_rol text, p_nombre text, p_telefono text)
 RETURNS turno_perfiles
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid; v_neg uuid; v_tipo text; v_rol text;
  v_perfil public.turno_perfiles;
begin
  if auth.uid() is null then raise exception 'no autenticado'; end if;
  select id, tipo into v_neg, v_tipo from turno_negocios where codigo_acceso = upper(p_codigo) and activo;
  if v_neg is null then raise exception 'codigo invalido'; end if;

  v_rol := case when v_tipo = 'espacios_rentados' then 'barbero_renta' else 'empleado' end;

  insert into turno_usuarios(auth_id,nombre,telefono,tipo_usuario,email)
  values(auth.uid(),p_nombre,p_telefono,'profesional',auth.jwt()->>'email')
  on conflict(auth_id) do update
    set nombre=excluded.nombre, telefono=excluded.telefono,
        tipo_usuario='profesional', updated_at=now()
  returning id into v_uid;

  update turno_membresias set rol = v_rol, activo = true
   where usuario_id = v_uid and negocio_id = v_neg and rol in ('empleado','barbero_renta');
  if not found then
    insert into turno_membresias(usuario_id,negocio_id,rol,activo) values(v_uid,v_neg,v_rol,true);
  end if;

  select * into v_perfil from turno_perfiles where usuario_id=v_uid and negocio_id=v_neg;
  if v_perfil.id is null then
    insert into turno_perfiles(usuario_id,negocio_id,tipo_servicio,activo,aprobado,pendiente_de,estado_actual)
    values(v_uid,v_neg,coalesce(p_tipo_servicio,'barbero'),true,false,'local','disponible')
    returning * into v_perfil;

  -- Si el LOCAL ya le había invitado y él entra por el código, eso son los dos
  -- síes: no tiene sentido dejarle esperando por una firma que acaba de dar.
  elsif v_perfil.pendiente_de = 'barbero' then
    update turno_perfiles set aprobado = true, pendiente_de = null
     where id = v_perfil.id returning * into v_perfil;
  end if;

  return v_perfil;
end $function$;
commit;
