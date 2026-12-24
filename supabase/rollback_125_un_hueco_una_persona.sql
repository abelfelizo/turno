-- Deshace la 125. OJO: vuelven las reservas y los vales dobles.
begin;
drop trigger if exists trg_turno_cita_un_solo_hueco on public.turno_citas;
drop function if exists public.turno_cita_un_solo_hueco();
CREATE OR REPLACE FUNCTION public.turno_emitir_canje(p_negocio uuid, p_perfil uuid DEFAULT NULL::uuid)
 RETURNS turno_canjes
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_uid uuid := public.turno_uid(); f record; v_disp int; v_row turno_canjes;
begin
  if v_uid is null then raise exception 'no autenticado'; end if;
  select * into f from public.turno_fidelidad(p_perfil, p_negocio);
  if not f.activo then raise exception 'este local no tiene programa de fidelidad'; end if;

  select coalesce(visitas_totales, 0) - coalesce(visitas_canjeadas, 0) into v_disp
    from turno_puntos
   where usuario_id = v_uid and negocio_id = p_negocio
     and perfil_id is not distinct from f.perfil;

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
end $function$
;

CREATE OR REPLACE FUNCTION public.turno_aplicar_canje(p_canje uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_neg uuid;
begin
  select negocio_id into v_neg from turno_canjes where id = p_canje and estado = 'vale';
  if v_neg is null then raise exception 'vale inexistente o ya usado'; end if;
  if not (v_neg in (select public.turno_mis_negocios())) then raise exception 'no autorizado'; end if;
  update turno_canjes
     set estado = 'aplicado', aplicado_at = now(),
         perfil_id = coalesce(perfil_id,
           (select id from turno_perfiles where usuario_id = public.turno_uid() and negocio_id = v_neg and activo limit 1))
   where id = p_canje;
end $function$
;

commit;
