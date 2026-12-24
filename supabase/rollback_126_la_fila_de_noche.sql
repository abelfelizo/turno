-- Deshace la 126. 
begin;
CREATE OR REPLACE FUNCTION public.turno_registrar_visita_cola()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.estado = 'atendido' AND OLD.estado != 'atendido' THEN
    INSERT INTO turno_historial_visitas(perfil_id, cliente_id, negocio_id, servicio_id, precio_cobrado, origen, fecha)
    SELECT NEW.perfil_id, NEW.cliente_id, NEW.negocio_id, NEW.servicio_id, s.precio,
      CASE NEW.tipo_cola WHEN 'digital' THEN CASE WHEN NEW.prioridad = 1 THEN 'cola_prioritaria' ELSE 'cola_digital' END ELSE 'cola_fisica' END,
      CURRENT_DATE
    FROM turno_servicios s WHERE s.id = NEW.servicio_id;
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.turno_cerrar_olvidados()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_count int;
begin
  with viejos as (
    select q.id, q.estado
      from turno_cola q
      join turno_negocios n on n.id = q.negocio_id
      cross join lateral (
        select (q.created_at at time zone coalesce(n.tz, 'America/Santo_Domingo')) as local
      ) d
      left join lateral (
        select v.fin
          from (select d.local::date as dia union all select d.local::date - 1) c
          cross join lateral public.turno_ventana_cruda(q.perfil_id, c.dia) v
         order by (v.inicio <= d.local) desc, v.inicio desc
         limit 1
      ) w on true
     where q.estado in ('en_fila','llamado','en_camino','atendiendo')
       and case
             when w.fin is not null
               then (now() at time zone coalesce(n.tz, 'America/Santo_Domingo')) > w.fin
             else q.created_at < now() - interval '8 hours'
           end
  )
  update turno_cola q
     set estado = case when v.estado = 'atendiendo' then 'atendido' else 'expirado' end,
         atendido_at = case when v.estado = 'atendiendo' then now() else q.atendido_at end
    from viejos v
   where q.id = v.id;
  get diagnostics v_count = row_count;
  return v_count;
end $function$
;

CREATE OR REPLACE FUNCTION public.turno_confirmar_camino(p_cola uuid)
 RETURNS turno_cola
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v public.turno_cola; v_umbral int; v_delante int;
begin
  select * into v from turno_cola where id = p_cola and cliente_id = public.turno_uid();
  if v.id is null then raise exception 'no autorizado'; end if;
  if v.estado not in ('llamado','en_fila') then raise exception 'estado invalido'; end if;

  if v.estado = 'en_fila' then
    select coalesce(umbral_confirmacion, 2) into v_umbral
      from turno_configuracion_negocio where negocio_id = v.negocio_id;
    v_umbral := coalesce(v_umbral, 2);
    select count(*) into v_delante from turno_cola c2
     where c2.negocio_id = v.negocio_id and c2.estado = 'en_fila'
       and (v.perfil_id is null or c2.perfil_id is null or c2.perfil_id = v.perfil_id)
       and (c2.prioridad < v.prioridad or (c2.prioridad = v.prioridad and c2.posicion < v.posicion));
    if v_delante > v_umbral then
      raise exception 'Aún faltan % delante de ti. Podrás confirmar cuando estés más cerca.', v_delante;
    end if;
  end if;

  update turno_cola set estado = 'en_camino', en_camino_at = now()
   where id = p_cola returning * into v;
  return v;
end $function$
;

CREATE OR REPLACE FUNCTION public.turno_llamar_siguiente(p_negocio uuid, p_perfil uuid DEFAULT NULL::uuid)
 RETURNS turno_cola
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_ventana int; v_gracia int; v_tz text; v_ahora timestamp; v_row public.turno_cola;
begin
  if public.turno_uid() is null then raise exception 'no autenticado'; end if;
  if not (p_negocio in (select public.turno_mis_negocios())) then
    raise exception 'sin acceso al negocio';
  end if;
  if p_perfil is not null then
    if not public.turno_perfil_operable(p_perfil) then
      raise exception 'tu perfil todavía no está aprobado en este local';
    end if;
    if not public.turno_capta_por_su_cuenta(p_perfil) then
      raise exception 'aquí el siguiente cliente te lo asigna la barbería. Si quieres llamar tú, pide que te activen «aceptar clientes por mi cuenta».';
    end if;
  else
    if not (p_negocio in (select public.turno_negocios_admin())) then
      raise exception 'llamar al siguiente del local lo hace quien dirige la barbería';
    end if;
  end if;

  v_ventana := public.turno_regla_tiempo(p_perfil, p_negocio, 'ventana_llegada_min');
  v_gracia  := public.turno_regla_tiempo(p_perfil, p_negocio, 'gracia_cita_min');
  select coalesce(tz, 'America/Santo_Domingo') into v_tz from turno_negocios where id = p_negocio;
  v_ahora := (now() at time zone v_tz);

  if p_perfil is not null and exists(
       select 1 from turno_citas
        where perfil_id = p_perfil and fecha = v_ahora::date and estado = 'confirmada'
          and v_ahora between (fecha + hora_inicio) - make_interval(mins => v_ventana)
                          and (fecha + hora_fin)    + make_interval(mins => v_gracia)) then
    return null;
  end if;

  select * into v_row from turno_cola
   where negocio_id = p_negocio and estado = 'en_fila'
     -- El segundo servicio no entra en el sorteo hasta que el primero acaba.
     and espera_a_id is null
     and (p_perfil is null or perfil_id is null or perfil_id = p_perfil)
   order by prioridad asc, posicion asc
   for update skip locked
   limit 1;
  if v_row.id is null then return null; end if;
  update turno_cola
     set estado = 'llamado', perfil_id = coalesce(perfil_id, p_perfil),
         llamado_at = now(), expira_at = now() + make_interval(mins => v_ventana)
   where id = v_row.id
   returning * into v_row;
  return v_row;
end $function$
;

CREATE OR REPLACE FUNCTION public.turno_llamar_a(p_cola uuid)
 RETURNS turno_cola
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v public.turno_cola; v_sig uuid; v_ventana int;
begin
  v := public.turno_cola_operable(p_cola);
  if v.estado <> 'en_fila' then raise exception 'ese turno no está esperando'; end if;

  -- Llamar A MANO tampoco se salta el orden del doble servicio: si se pudiera,
  -- la regla viviría sólo en la función automática y bastaría con tocar el
  -- nombre en la lista para romperla.
  if v.espera_a_id is not null then
    raise exception 'ese cliente está en el primer servicio: su segundo turno se abre cuando termine';
  end if;

  if v.perfil_id is not null then
    if not public.turno_capta_por_su_cuenta(v.perfil_id) then
      raise exception 'aquí el siguiente cliente te lo asigna la barbería. Si quieres llamar tú, pide que te activen «aceptar clientes por mi cuenta».';
    end if;
  else
    if not (v.negocio_id in (select public.turno_negocios_admin())) then
      raise exception 'llamar al siguiente del local lo hace quien dirige la barbería';
    end if;
  end if;

  select q.id into v_sig
    from turno_cola q
   where q.negocio_id = v.negocio_id and q.estado = 'en_fila'
     -- Y un turno bloqueado tampoco cuenta como «hay alguien antes»: si
     -- contara, el barbero no podría llamar a nadie mientras ese cliente
     -- estuviera en la otra silla.
     and q.espera_a_id is null
     and (v.perfil_id is null or q.perfil_id is null or q.perfil_id = v.perfil_id)
   order by q.prioridad asc, q.posicion asc
   limit 1;

  if v_sig is distinct from p_cola then
    raise exception 'no puedes adelantarlo: hay alguien antes en la fila';
  end if;

  v_ventana := public.turno_regla_tiempo(v.perfil_id, v.negocio_id, 'ventana_llegada_min');
  update turno_cola
     set estado = 'llamado', llamado_at = now(),
         expira_at = now() + make_interval(mins => v_ventana)
   where id = p_cola
   returning * into v;
  return v;
end $function$
;

CREATE OR REPLACE FUNCTION public.turno_no_esta(p_cola uuid)
 RETURNS turno_cola
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v public.turno_cola; v_primero uuid;
begin
  v := public.turno_cola_operable(p_cola);

  if v.estado not in ('llamado', 'en_camino') then
    raise exception 'primero llámalo: solo se marca ausente a quien ya tuvo su turno';
  end if;

  select q.id into v_primero
    from turno_cola q
   where q.negocio_id = v.negocio_id
     and q.estado in ('en_fila', 'llamado', 'en_camino')
     and (v.perfil_id is null or q.perfil_id is null or q.perfil_id = v.perfil_id)
   order by q.prioridad asc, q.posicion asc
   limit 1;
  if v_primero is distinct from p_cola then
    raise exception 'ese no es el turno que toca ahora';
  end if;

  update turno_cola
     set estado = 'expirado', expira_at = now()
   where id = p_cola
   returning * into v;
  return v;
end $function$
;

drop function if exists public.turno_dia_de_la_visita(uuid, timestamptz);
-- Las fechas corregidas NO se deshacen: las de antes estaban mal.
commit;
