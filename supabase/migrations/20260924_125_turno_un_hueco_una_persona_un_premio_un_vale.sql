-- 125 · UN HUECO, UNA PERSONA · UN PREMIO, UN VALE
--
-- Mirar y luego escribir no basta cuando dos lo hacen a la vez: los dos miran,
-- los dos ven libre, los dos escriben. En local, dos clientes pidiendo el mismo
-- hueco entraban los dos 13 de cada 20 veces.
--
-- El candado va en la TABLA y no en cada función: así cubre también el grupo,
-- revivir una cita cancelada y confirmar tarde una que ya perdió su sitio.
-- (Una restricción EXCLUDE sería lo clásico, pero pide instalar btree_gist y
-- esta base se comparte con otro proyecto.)
begin;

create or replace function public.turno_cita_un_solo_hueco() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if new.estado not in ('creada','confirmada','en_camino') then return new; end if;
  if tg_op = 'UPDATE' and old.estado in ('creada','confirmada','en_camino')
     and (new.perfil_id, new.fecha, new.hora_inicio, new.hora_fin)
         is not distinct from (old.perfil_id, old.fecha, old.hora_inicio, old.hora_fin) then
    return new;   -- ya tenía el sitio y no se mueve
  end if;
  perform pg_advisory_xact_lock(hashtext('turno_citas'), hashtext(new.perfil_id::text || new.fecha::text));
  if exists (select 1 from turno_citas c
              where c.perfil_id = new.perfil_id and c.fecha = new.fecha and c.id <> new.id
                and c.estado in ('creada','confirmada','en_camino')
                and c.hora_inicio < new.hora_fin and c.hora_fin > new.hora_inicio) then
    raise exception 'ese horario ya no esta disponible';
  end if;
  return new;
end $$;
revoke execute on function public.turno_cita_un_solo_hueco() from public, anon, authenticated;
drop trigger if exists trg_turno_cita_un_solo_hueco on public.turno_citas;
create trigger trg_turno_cita_un_solo_hueco before insert or update on public.turno_citas
  for each row execute function public.turno_cita_un_solo_hueco();

create or replace function public.turno_emitir_canje(p_negocio uuid, p_perfil uuid default null)
returns turno_canjes language plpgsql security definer set search_path to 'public' as $$
declare v_uid uuid := public.turno_uid(); f record; v_disp int; v_row turno_canjes;
begin
  if v_uid is null then raise exception 'no autenticado'; end if;
  select * into f from public.turno_fidelidad(p_perfil, p_negocio);
  if not f.activo then raise exception 'este local no tiene programa de fidelidad'; end if;

  -- FOR UPDATE: el segundo toque espera al primero y ve las visitas ya gastadas.
  select coalesce(visitas_totales, 0) - coalesce(visitas_canjeadas, 0) into v_disp
    from turno_puntos
   where usuario_id = v_uid and negocio_id = p_negocio
     and perfil_id is not distinct from f.perfil
     for update;

  if coalesce(v_disp, 0) < f.meta then
    raise exception 'te faltan % visitas', f.meta - coalesce(v_disp, 0);
  end if;

  update turno_puntos
     set visitas_canjeadas = coalesce(visitas_canjeadas, 0) + f.meta, updated_at = now()
   where usuario_id = v_uid and negocio_id = p_negocio
     and perfil_id is not distinct from f.perfil;

  insert into turno_canjes(usuario_id, negocio_id, perfil_id, visitas_costo, premio)
    values (v_uid, p_negocio, f.perfil, f.meta, f.premio) returning * into v_row;
  return v_row;
end $$;

-- Un vale lo aplica quien atiende, una sola vez. Antes bastaba con ser miembro
-- del local, así que un cliente podía gastar el de otro.
create or replace function public.turno_aplicar_canje(p_canje uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
declare v turno_canjes; v_mia uuid;
begin
  if public.turno_uid() is null then raise exception 'no autenticado'; end if;
  select * into v from turno_canjes where id = p_canje for update;
  if v.id is null or v.estado <> 'vale' then raise exception 'vale inexistente o ya usado'; end if;
  if not (case when v.perfil_id is not null then public.turno_manda_en_la_silla(v.perfil_id)
               else public.turno_trabajo_aqui(v.negocio_id) or v.negocio_id in (select public.turno_negocios_admin()) end) then
    raise exception 'no autorizado';
  end if;
  select id into v_mia from turno_perfiles
   where usuario_id = public.turno_uid() and negocio_id = v.negocio_id and activo limit 1;
  update turno_canjes
     set estado = 'aplicado', aplicado_at = now(), perfil_id = coalesce(perfil_id, v_mia)
   where id = p_canje;
end $$;

commit;
