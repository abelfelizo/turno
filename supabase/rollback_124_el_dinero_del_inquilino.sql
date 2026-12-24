-- Deshace la 124. OJO: el casero vuelve a ver el dinero de quien se fue.
begin;
drop policy if exists turno_historial_select on public.turno_historial_visitas;
create policy turno_historial_select on public.turno_historial_visitas for SELECT to public using (((cliente_id = turno_uid()) OR turno_manda_en_la_silla(perfil_id)));
CREATE OR REPLACE FUNCTION public.turno_stats_periodo_perfil(p_perfil uuid, p_desde date, p_hasta date)
 RETURNS TABLE(ingresos numeric, visitas integer, clientes integer, ticket numeric)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  -- Primero si hay alguien; después de quién es. Ver migración 89: `algo <>
  -- turno_uid()` con uid nulo es NULL, no true, y un if NULL deja pasar.
  if public.turno_uid() is null then raise exception 'no autenticado'; end if;
  if not exists(select 1 from turno_perfiles where id = p_perfil) then
    raise exception 'perfil inexistente';
  end if;
  if not public.turno_manda_en_la_silla(p_perfil) then
    raise exception 'no autorizado';
  end if;
  return query
  select coalesce(sum(precio_cobrado), 0), count(*)::int,
         count(distinct cliente_id)::int, coalesce(avg(precio_cobrado), 0)
    from turno_historial_visitas
   where perfil_id = p_perfil and fecha between p_desde and p_hasta;
end $function$
;

CREATE OR REPLACE FUNCTION public.turno_estadisticas_negocio(p_negocio uuid)
 RETURNS TABLE(ingresos_propios numeric, visitas_renta integer, atendidos_hoy integer, ingresos_hoy numeric, total_visitas integer, clientes_unicos integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_hoy date;
begin
  if not (p_negocio in (select public.turno_negocios_admin())) then
    raise exception 'no autorizado';
  end if;
  v_hoy := (now() at time zone coalesce(
    (select tz from turno_negocios where id = p_negocio), 'America/Santo_Domingo'))::date;

  return query
  with v as (
    select hv.precio_cobrado, hv.cliente_id, hv.fecha,
           coalesce(m.rol, 'empleado') as rol
      from turno_historial_visitas hv
      left join turno_perfiles pf on pf.id = hv.perfil_id
      left join turno_membresias m on m.usuario_id = pf.usuario_id
             and m.negocio_id = hv.negocio_id and m.activo = true
     where hv.negocio_id = p_negocio
  )
  select
    coalesce(sum(precio_cobrado) filter (where rol <> 'barbero_renta'), 0),
    -- Conteo, no importe: le dice al dueño que el asiento se usa.
    coalesce(count(*) filter (where rol = 'barbero_renta')::int, 0),
    coalesce(count(*) filter (where fecha = v_hoy)::int, 0),
    coalesce(sum(precio_cobrado) filter (where rol <> 'barbero_renta' and fecha = v_hoy), 0),
    coalesce(count(*)::int, 0),
    coalesce(count(distinct cliente_id)::int, 0)
  from v;
end $function$
;

CREATE OR REPLACE FUNCTION public.turno_stats_periodo_negocio(p_negocio uuid, p_desde date, p_hasta date)
 RETURNS TABLE(ingresos numeric, visitas integer, clientes integer, ticket numeric, visitas_renta integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not (p_negocio in (select public.turno_negocios_admin())) then
    raise exception 'no autorizado';
  end if;
  return query
  with v as (
    select hv.precio_cobrado, hv.cliente_id,
           coalesce(m.rol, 'empleado') as rol
      from turno_historial_visitas hv
      left join turno_perfiles pf on pf.id = hv.perfil_id
      left join turno_membresias m on m.usuario_id = pf.usuario_id
             and m.negocio_id = hv.negocio_id and m.activo = true
     where hv.negocio_id = p_negocio and hv.fecha between p_desde and p_hasta
  )
  select
    coalesce(sum(precio_cobrado) filter (where rol <> 'barbero_renta'), 0),
    coalesce(count(*) filter (where rol <> 'barbero_renta')::int, 0),
    coalesce(count(distinct cliente_id) filter (where rol <> 'barbero_renta')::int, 0),
    coalesce(avg(precio_cobrado) filter (where rol <> 'barbero_renta'), 0),
    coalesce(count(*) filter (where rol = 'barbero_renta')::int, 0)
  from v;
end $function$
;

drop trigger if exists trg_turno_sellar_visita on public.turno_historial_visitas;
drop function if exists public.turno_sellar_visita();
-- La columna de_renta se queda: borrarla perdería un dato que no se puede volver a deducir.
commit;
