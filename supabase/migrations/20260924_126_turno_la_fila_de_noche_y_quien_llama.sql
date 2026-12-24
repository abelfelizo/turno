-- 126 · LA FILA DE NOCHE, «VOY EN CAMINO» Y QUIÉN LLAMA
--
--   1 · La visita se guardaba con CURRENT_DATE, que en esta base es UTC: todo lo
--       cobrado desde las 8 PM caía en mañana. Ahora va al día de la JORNADA:
--       un corte a la 1 AM cuenta en la noche que empezó ayer.
--   2 · Un minuto después de la hora de cierre el barrendero daba por atendido
--       al que estaba en la silla y echaba a los que esperaban. Barre OLVIDADOS,
--       y nadie está olvidado al minuto: ahora espera 3 horas.
--   3 · «Voy en camino» desde la fila lo pasaba a en_camino, que es estado de
--       llamado: perdía el puesto y le tapaba al barbero el botón de llamar.
--       Ahora solo se apunta que viene; el puesto no se toca.
--   4 · Decisión de producto: el empleado sin «aceptar clientes por mi cuenta»
--       llama a los que tiene ASIGNADOS. A los de nadie, no: esos los reparte
--       la barbería.
begin;

create or replace function public.turno_dia_de_la_visita(p_perfil uuid, p_cuando timestamptz) returns date
language plpgsql stable security definer set search_path to 'public' as $$
declare v_tz text; v_t timestamp; v_dia date;
begin
  select coalesce(n.tz, 'America/Santo_Domingo') into v_tz
    from turno_perfiles p join turno_negocios n on n.id = p.negocio_id where p.id = p_perfil;
  v_t := p_cuando at time zone coalesce(v_tz, 'America/Santo_Domingo');
  -- ¿Está dentro de la jornada de hoy, o de la de ayer que cruzó la medianoche?
  -- Tres horas de cola: el último corte termina después de cerrar.
  select d.dia into v_dia
    from (values (v_t::date, 0), (v_t::date - 1, 1)) d(dia, orden)
    cross join lateral public.turno_ventana_cruda(p_perfil, d.dia) v
   where v_t >= v.inicio and v_t < v.fin + interval '3 hours'
   order by d.orden limit 1;
  return coalesce(v_dia, v_t::date);
end $$;
revoke execute on function public.turno_dia_de_la_visita(uuid, timestamptz) from public, anon, authenticated;

create or replace function public.turno_registrar_visita_cola() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  -- Sin barbero no hay visita que apuntar; y si reventara, tumbaría el reloj de
  -- todos los locales, que corre en una sola transacción.
  if new.estado = 'atendido' and old.estado <> 'atendido' and new.perfil_id is not null then
    insert into turno_historial_visitas(perfil_id, cliente_id, negocio_id, servicio_id, precio_cobrado, origen, fecha)
    select new.perfil_id, new.cliente_id, new.negocio_id, new.servicio_id, s.precio,
      case new.tipo_cola when 'digital' then case when new.prioridad = 1 then 'cola_prioritaria' else 'cola_digital' end else 'cola_fisica' end,
      -- Cuándo se SENTÓ, no cuándo se cerró: el barrendero cierra horas después.
      public.turno_dia_de_la_visita(new.perfil_id, coalesce(new.atendiendo_at, now()))
    from turno_servicios s where s.id = new.servicio_id;
  end if;
  return new;
end $$;

create or replace function public.turno_cerrar_olvidados() returns integer
language plpgsql security definer set search_path to 'public' as $$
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
               -- 3 h de margen desde el cierre, y nunca menos de 3 h desde que
               -- entró: a quien se sienta sin cita ya cerrado no se le barre.
               then (now() at time zone coalesce(n.tz, 'America/Santo_Domingo'))
                    > greatest(w.fin, coalesce(q.atendiendo_at, q.created_at) at time zone coalesce(n.tz, 'America/Santo_Domingo')) + interval '3 hours'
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
end $$;

create or replace function public.turno_confirmar_camino(p_cola uuid) returns turno_cola
language plpgsql security definer set search_path to 'public' as $$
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

  -- Quien sigue en la fila SIGUE en la fila: en_camino es de quien ya fue llamado.
  update turno_cola
     set estado = case when estado = 'en_fila' then estado else 'en_camino' end,
         en_camino_at = coalesce(en_camino_at, now())
   where id = p_cola returning * into v;
  return v;
end $$;

create or replace function public.turno_llamar_siguiente(p_negocio uuid, p_perfil uuid default null) returns turno_cola
language plpgsql security definer set search_path to 'public' as $$
declare v_ventana int; v_gracia int; v_tz text; v_ahora timestamp; v_row public.turno_cola; v_solo_mios boolean := false;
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
      -- Los que la barbería ya le asignó sí los llama él.
      v_solo_mios := public.turno_es_mi_perfil(p_perfil) and exists (
        select 1 from turno_cola q where q.negocio_id = p_negocio and q.perfil_id = p_perfil
           and q.estado = 'en_fila' and q.espera_a_id is null);
      if not v_solo_mios then
        raise exception 'aquí el siguiente cliente te lo asigna la barbería. Si quieres llamar tú, pide que te activen «aceptar clientes por mi cuenta».';
      end if;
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
     and espera_a_id is null
     and (p_perfil is null or perfil_id = p_perfil or (perfil_id is null and not v_solo_mios))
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
end $$;

create or replace function public.turno_llamar_a(p_cola uuid) returns turno_cola
language plpgsql security definer set search_path to 'public' as $$
declare v public.turno_cola; v_sig uuid; v_ventana int; v_solo_mios boolean := false;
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
      v_solo_mios := public.turno_es_mi_perfil(v.perfil_id);   -- asignado a él: lo llama él
      if not v_solo_mios then
        raise exception 'aquí el siguiente cliente te lo asigna la barbería. Si quieres llamar tú, pide que te activen «aceptar clientes por mi cuenta».';
      end if;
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
     and (v.perfil_id is null or q.perfil_id = v.perfil_id or (q.perfil_id is null and not v_solo_mios))
   order by q.prioridad asc, q.posicion asc
   limit 1;

  if v_sig is distinct from p_cola then
    raise exception 'no puedes adelantarlo: hay alguien antes en la fila';
  end if;

  v_ventana := public.turno_regla_tiempo(v.perfil_id, v.negocio_id, 'ventana_llegada_min');
  update turno_cola
     set estado = 'llamado', llamado_at = now(),
         expira_at = now() + make_interval(mins => v_ventana)
   where id = p_cola and estado = 'en_fila'
   returning * into v;
  if v.id is null then raise exception 'ese turno lo acaba de llamar otra persona'; end if;
  return v;
end $$;

-- «No está» de alguien que ÉL llamó: los de nadie que haya delante no son suyos.
create or replace function public.turno_no_esta(p_cola uuid) returns turno_cola
language plpgsql security definer set search_path to 'public' as $$
declare v public.turno_cola; v_primero uuid; v_solo_mios boolean;
begin
  v := public.turno_cola_operable(p_cola);

  if v.estado not in ('llamado', 'en_camino') then
    raise exception 'primero llámalo: solo se marca ausente a quien ya tuvo su turno';
  end if;
  v_solo_mios := v.perfil_id is not null and not public.turno_capta_por_su_cuenta(v.perfil_id);

  select q.id into v_primero
    from turno_cola q
   where q.negocio_id = v.negocio_id
     and q.estado in ('en_fila', 'llamado', 'en_camino')
     and (v.perfil_id is null or q.perfil_id = v.perfil_id or (q.perfil_id is null and not v_solo_mios))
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
end $$;

-- Las visitas de fila que ya cayeron en el día siguiente vuelven al suyo.
update public.turno_historial_visitas h
   set fecha = public.turno_dia_de_la_visita(h.perfil_id, h.created_at)
  from public.turno_negocios n
 where n.id = h.negocio_id and h.origen like 'cola%'
   and h.fecha > (h.created_at at time zone coalesce(n.tz, 'America/Santo_Domingo'))::date;

commit;
