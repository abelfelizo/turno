-- 127 · ENTRAR, VOLVER E IRSE
--
--   1 · Ningún barbero nuevo podía unirse: la 89 pidió turno_uid() para resolver
--       un código, pero esa fila se crea en el paso SIGUIENTE. Lo que hacía
--       falta era una sesión, y eso es auth.uid(). Anónimo sigue sin poder.
--   2 · Quien salía de una barbería y volvía recibía un «ok» y seguía fuera: la
--       membresía existía, apagada, y nadie la encendía.
--   3 · Al irse un barbero, cerrar el local o eliminar la cuenta, las citas se
--       cancelaban comparando hora LOCAL con now() en UTC: las de las próximas
--       cuatro horas quedaban vivas, con el cliente viniendo.
begin;

create or replace function public.turno_negocio_por_codigo(p_codigo text)
returns table(id uuid, nombre text, tipo text, moneda text)
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if auth.uid() is null then raise exception 'no autenticado'; end if;
  return query
  select n.id, n.nombre, n.tipo, n.moneda
    from turno_negocios n
   where n.codigo_acceso = upper(btrim(p_codigo)) and n.activo
   limit 1;
end $$;

create or replace function public.turno_agregar_negocio_cliente(p_negocio uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
declare v_uid uuid := public.turno_uid();
begin
  if v_uid is null then raise exception 'no autenticado'; end if;
  if not exists(select 1 from turno_negocios where id = p_negocio and activo) then
    raise exception 'negocio invalido';
  end if;
  update turno_membresias set activo = true
   where usuario_id = v_uid and negocio_id = p_negocio and rol = 'cliente';
  if not found then
    insert into turno_membresias(usuario_id, negocio_id, rol, activo) values (v_uid, p_negocio, 'cliente', true);
  end if;
end $$;

create or replace function public.turno_unirse_cliente(p_codigo text, p_nombre text, p_telefono text) returns turno_negocios
language plpgsql security definer set search_path to 'public' as $$
declare v_uid uuid; v_neg public.turno_negocios;
begin
  if auth.uid() is null then raise exception 'no autenticado'; end if;
  select * into v_neg from turno_negocios where codigo_acceso = upper(p_codigo) and activo;
  if v_neg.id is null then raise exception 'codigo invalido'; end if;
  insert into turno_usuarios(auth_id,nombre,telefono,tipo_usuario,email)
  values(auth.uid(),p_nombre,p_telefono,'cliente',auth.jwt()->>'email')
  on conflict(auth_id) do update set nombre=excluded.nombre, telefono=excluded.telefono, updated_at=now()
  returning id into v_uid;
  update turno_membresias set activo = true
   where usuario_id = v_uid and negocio_id = v_neg.id and rol = 'cliente';
  if not found then
    insert into turno_membresias(usuario_id,negocio_id,rol,activo) values(v_uid,v_neg.id,'cliente',true);
  end if;
  return v_neg;
end $$;

create or replace function public.turno_ahora_en(p_negocio uuid) returns timestamp
language sql stable security definer set search_path to 'public' as $$
  select now() at time zone coalesce((select tz from turno_negocios where id = p_negocio), 'America/Santo_Domingo')
$$;
revoke execute on function public.turno_ahora_en(uuid) from public, anon, authenticated;

create or replace function public.turno_cerrar_local(p_negocio uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  if not (p_negocio in (select public.turno_negocios_admin())) then raise exception 'no autorizado'; end if;
  update turno_negocios set activo = false where id = p_negocio;
  update turno_perfiles set activo = false where negocio_id = p_negocio;
  update turno_citas set estado = 'cancelada', cancelada_by = 'sistema'
   where negocio_id = p_negocio and estado in ('creada','confirmada','no_confirmada')
     and (fecha + hora_inicio) > public.turno_ahora_en(p_negocio);
  update turno_cola set estado = 'abandonado'
   where negocio_id = p_negocio and estado in ('en_fila','llamado','en_camino','atendiendo');
end $$;

create or replace function public.turno_dejar_local(p_perfil uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
declare v_uid uuid := public.turno_uid(); v_neg uuid;
begin
  select negocio_id into v_neg from turno_perfiles where id = p_perfil and usuario_id = v_uid;
  if v_neg is null then raise exception 'no es tu perfil'; end if;
  update turno_perfiles set activo = false where id = p_perfil;
  update turno_citas set estado = 'cancelada', cancelada_by = 'barbero'
   where perfil_id = p_perfil and estado in ('creada','confirmada','no_confirmada')
     and (fecha + hora_inicio) > public.turno_ahora_en(v_neg);
  update turno_cola set estado = 'abandonado'
   where perfil_id = p_perfil and estado in ('en_fila','llamado','en_camino','atendiendo');
  update turno_membresias set activo = false
   where usuario_id = v_uid and negocio_id = v_neg and rol in ('empleado','barbero_renta');
end $$;

create or replace function public.turno_desvincular_barbero(p_perfil uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
declare v_neg uuid; v_barbero uuid;
begin
  select negocio_id, usuario_id into v_neg, v_barbero from turno_perfiles where id = p_perfil;
  if v_neg is null then raise exception 'perfil inexistente'; end if;
  if not (v_neg in (select public.turno_negocios_admin())) then raise exception 'no autorizado'; end if;
  update turno_perfiles set activo = false where id = p_perfil;
  update turno_citas set estado = 'cancelada', cancelada_by = 'sistema'
   where perfil_id = p_perfil and estado in ('creada','confirmada','no_confirmada')
     and (fecha + hora_inicio) > public.turno_ahora_en(v_neg);
  update turno_cola set estado = 'abandonado'
   where perfil_id = p_perfil and estado in ('en_fila','llamado','en_camino','atendiendo');
  update turno_membresias set activo = false
   where usuario_id = v_barbero and negocio_id = v_neg and rol in ('empleado','barbero_renta');
end $$;

create or replace function public.turno_eliminar_cuenta() returns void
language plpgsql security definer set search_path to 'public' as $$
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
end $$;

commit;
