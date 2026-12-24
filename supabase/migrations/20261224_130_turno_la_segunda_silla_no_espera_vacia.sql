-- ═══════════════════════════════════════════════════════════════════════════
-- 130 · LA SEGUNDA SILLA NO ESPERA VACÍA
-- ═══════════════════════════════════════════════════════════════════════════
--
-- APLICADA el 24 dic y comprobada en producción con las cuentas de prueba.
-- Decidido por el dueño del producto el 24 dic. Doble servicio: mientras el
-- barbero corta a quien después va con la manicurista, ella SÍ puede atender a
-- alguien sin cita, si termina antes de que acabe el primer servicio. La 118 se
-- lo negaba siempre.
--
-- «Antes» se cuenta por lo bajo. Si el primero está en la silla: su inicio más
-- lo que dura. Si ni ha empezado: como si empezara ahora. En la duda, ella
-- queda libre antes de tiempo y no al revés.
--
-- Y para que quien viene del primer servicio no pierda el puesto: al terminar
-- con él, consta que ESTÁ EN EL LOCAL. Antes quedaba como uno más de la app que
-- no ha llegado, y se podía sentar a otro delante.

create or replace function public.turno_doble_libre_hasta(p_perfil uuid)
returns timestamptz
language plpgsql stable security definer set search_path to 'public' as $$
declare v timestamptz;
begin
  if public.turno_uid() is null then raise exception 'no autenticado'; end if;
  if not public.turno_manda_en_la_silla(p_perfil) then raise exception 'esa silla no es tuya'; end if;
  select min(greatest(now(),
             case when a.estado = 'atendiendo' then coalesce(a.atendiendo_at, now()) else now() end
             + make_interval(mins => coalesce(s.duracion_min, 0))))
    into v
    from turno_cola q
    join turno_cola a on a.id = q.espera_a_id
    left join turno_servicios s on s.id = a.servicio_id
   where q.estado = 'en_fila' and q.espera_a_id is not null
     and (q.perfil_id = p_perfil
          or (q.perfil_id is null and q.negocio_id = (select negocio_id from turno_perfiles where id = p_perfil)));
  return v;   -- null: nadie viene de otra silla
end $$;
revoke all on function public.turno_doble_libre_hasta(uuid) from public, anon;
grant execute on function public.turno_doble_libre_hasta(uuid) to authenticated;

create or replace function public.turno_soltar_al_que_espera() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if new.estado in ('atendido','expirado','abandonado','reinsertado')
     and old.estado is distinct from new.estado then
    update turno_cola
       set espera_a_id = null,
           llego_at = case when new.estado = 'atendido' then coalesce(llego_at, now()) else llego_at end
     where espera_a_id = new.id;
  end if;
  return new;
end $$;

CREATE OR REPLACE FUNCTION public.turno_atender_sin_cita(p_negocio uuid, p_perfil uuid, p_servicio uuid, p_nombre text DEFAULT NULL::text, p_telefono text DEFAULT NULL::text)
 RETURNS turno_cola
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_cli uuid; v_pos int; v_dur int; v_tipo text; v_row public.turno_cola; v_esperando int; v_libre timestamptz;
begin
  if public.turno_uid() is null then raise exception 'no autenticado'; end if;
  if not (p_negocio in (select public.turno_mis_negocios())) then
    raise exception 'sin acceso al negocio';
  end if;
  if not public.turno_perfil_operable(p_perfil) then
    raise exception 'tu perfil todavía no está aprobado en este local';
  end if;
  if not public.turno_capta_por_su_cuenta(p_perfil) then
    raise exception 'aquí los clientes te los asigna la barbería. Si quieres poder sentar a alguien tú, pide que te activen «aceptar clientes por mi cuenta».';
  end if;

  select s.duracion_min, (select pf.tipo_servicio from turno_perfiles pf where pf.id = s.perfil_id)
    into v_dur, v_tipo
    from turno_servicios s where s.id = p_servicio and s.perfil_id = p_perfil;
  if v_dur is null then raise exception 'ese servicio no es tuyo'; end if;
  v_tipo := coalesce(v_tipo, 'barbero');

  perform pg_advisory_xact_lock(hashtext('turno_cola_' || p_negocio::text));

  -- Los que están aquí. El que viene de otra silla va aparte, con su reloj.
  select count(*) into v_esperando
    from turno_cola q
   where q.negocio_id = p_negocio
     and (q.perfil_id is null or q.perfil_id = p_perfil)
     and (   q.estado in ('llamado', 'en_camino')
          or (q.estado = 'en_fila'
              and q.espera_a_id is null
              and (q.tipo_cola = 'fisica' or q.llego_at is not null)));
  if v_esperando > 0 then
    raise exception 'hay % esperando aquí: llama al siguiente, o marca ausente a quien no llegó', v_esperando;
  end if;

  v_libre := public.turno_doble_libre_hasta(p_perfil);
  if v_libre is not null and now() + make_interval(mins => v_dur) > v_libre then
    raise exception 'no te da tiempo: quien viene de su otro servicio llega antes de que termines';
  end if;

  if exists (select 1 from turno_cola q
              where q.perfil_id = p_perfil and q.estado = 'atendiendo') then
    raise exception 'ya tienes a alguien en la silla';
  end if;

  insert into turno_usuarios(nombre, telefono, tipo_usuario)
  values (coalesce(nullif(trim(p_nombre), ''), 'Cliente sin cita'),
          coalesce(nullif(trim(p_telefono), ''), '-'), 'cliente')
  returning id into v_cli;
  insert into turno_membresias(usuario_id, negocio_id, rol, activo)
  values (v_cli, p_negocio, 'cliente', true);

  select coalesce(max(posicion) + 1, 1) into v_pos
    from turno_cola where negocio_id = p_negocio
     and estado in ('en_fila','llamado','en_camino','atendiendo');

  insert into turno_cola(negocio_id, perfil_id, cliente_id, servicio_id, tipo_cola, tipo_servicio,
                         prioridad, posicion, estado, llamado_at, atendiendo_at)
  values (p_negocio, p_perfil, v_cli, p_servicio, 'fisica', v_tipo,
          3, v_pos, 'atendiendo', now(), now())
  returning * into v_row;

  return v_row;
end $function$;
