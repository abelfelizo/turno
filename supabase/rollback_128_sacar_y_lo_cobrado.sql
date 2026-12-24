-- Deshace la 128. OJO: el empleado vuelve a poder consultar lo que cobró, y la app
-- que ya lee por las dos funciones nuevas se queda sin ellas: vuelve atrás la app también.
begin;
CREATE OR REPLACE FUNCTION public.turno_sacar_de_cola(p_cola uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v public.turno_cola;
begin
  v := public.turno_cola_operable(p_cola);
  if v.estado not in ('en_fila','llamado','en_camino','atendiendo') then
    raise exception 'ese turno ya está cerrado';
  end if;

  if v.perfil_id is not null and not public.turno_es_mi_perfil(v.perfil_id) then
    raise exception 'esa fila la maneja el barbero que atiende esa silla';
  end if;

  if v.estado = 'en_fila' and not public.turno_manda_en_la_fila(v.negocio_id) then
    raise exception 'la fila la reparte la barbería: tú manejas el turno que tengas delante';
  end if;

  update turno_cola set estado = 'abandonado' where id = p_cola;
end $function$
;
CREATE OR REPLACE FUNCTION public.turno_mis_estadisticas()
 RETURNS TABLE(total_ingresos numeric, clientes_unicos integer, total_visitas integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(sum(precio_cobrado), 0)::numeric,
         count(distinct cliente_id)::int,
         count(*)::int
    from turno_historial_visitas
   where perfil_id in (select id from turno_perfiles where usuario_id = turno_uid())
$function$
;
CREATE OR REPLACE FUNCTION public.turno_mis_visitas(p_limit integer DEFAULT 20)
 RETURNS TABLE(fecha date, origen text, precio_cobrado numeric, servicio text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select h.fecha, h.origen, h.precio_cobrado, s.nombre
    from turno_historial_visitas h
    left join turno_servicios s on s.id = h.servicio_id
   where h.perfil_id in (select id from turno_perfiles where usuario_id = turno_uid())
   order by h.fecha desc, h.created_at desc
   limit coalesce(p_limit, 20)
$function$
;
CREATE OR REPLACE FUNCTION public.turno_stats_periodo_perfil(p_perfil uuid, p_desde date, p_hasta date)
 RETURNS TABLE(ingresos numeric, visitas integer, clientes integer, ticket numeric)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if public.turno_uid() is null then raise exception 'no autenticado'; end if;
  if not exists(select 1 from turno_perfiles where id = p_perfil) then
    raise exception 'perfil inexistente';
  end if;
  if not public.turno_manda_en_la_silla(p_perfil) then
    raise exception 'no autorizado';
  end if;
  return query
  select coalesce(sum(h.precio_cobrado), 0), count(*)::int,
         count(distinct h.cliente_id)::int, coalesce(avg(h.precio_cobrado), 0)
    from turno_historial_visitas h
   where h.perfil_id = p_perfil and h.fecha between p_desde and p_hasta
     and (not h.de_renta or exists (select 1 from turno_perfiles p where p.id = p_perfil and p.usuario_id = public.turno_uid()));
end $function$
;
CREATE OR REPLACE FUNCTION public.turno_clientes_del_local(p_negocio uuid)
 RETURNS TABLE(cliente_id uuid, nombre text, telefono text, visitas integer, total numeric, ultima date, desde date)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_manda boolean;
begin
  if public.turno_uid() is null then
    raise exception 'no autenticado';
  end if;
  if not (p_negocio in (select public.turno_mis_negocios())) then
    raise exception 'sin acceso al negocio';
  end if;

  -- El que manda en el local ve la cartera entera. Cualquier otro, solo la
  -- suya. Se pregunta en positivo: si no consta que administra, no se abre.
  v_manda := p_negocio in (select public.turno_negocios_admin());

  return query
  select u.id, u.nombre, u.telefono,
         coalesce(v.visitas, 0)::int,
         coalesce(v.total, 0)::numeric,
         v.ultima,
         m.created_at::date
    from turno_membresias m
    join turno_usuarios u on u.id = m.usuario_id
    left join lateral (
      select count(*)::int as visitas,
             coalesce(sum(h.precio_cobrado), 0)::numeric as total,
             max(h.fecha) as ultima
        from turno_historial_visitas h
       where h.cliente_id = u.id
         and h.negocio_id = p_negocio
         and h.perfil_id in (select pr.id from turno_perfiles pr
                              where pr.usuario_id = public.turno_uid())
    ) v on true
   where m.negocio_id = p_negocio
     and m.rol = 'cliente'
     and m.activo
     and u.auth_id is not null
     -- Aquí está el cierre: sin ser quien administra, solo salen los que has
     -- atendido tú. El teléfono de los demás deja de estar a un toque.
     and (v_manda or coalesce(v.visitas, 0) > 0)
   order by v.ultima desc nulls last, m.created_at desc;
end $function$
;
drop policy if exists turno_historial_select on public.turno_historial_visitas;
create policy turno_historial_select on public.turno_historial_visitas for select to authenticated
  using (cliente_id = (select public.turno_uid())
      or perfil_id in (select id from public.turno_perfiles where usuario_id = (select public.turno_uid()))
      or (not de_renta and public.turno_manda_en_la_silla(perfil_id)));
drop function public.turno_visitas_de_silla(uuid, date, date);
drop function public.turno_visitas_de_cliente(uuid, uuid);
drop function public.turno_ve_lo_cobrado(uuid, boolean);
commit;
