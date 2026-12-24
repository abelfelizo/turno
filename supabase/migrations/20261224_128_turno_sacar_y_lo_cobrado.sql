-- 128 · EL MOSTRADOR SACA DE LA FILA, Y LO COBRADO ES DEL LOCAL
--
-- 🔴 PENDIENTE DE APLICAR EN PRODUCCIÓN. La app de esta rama ya la necesita:
--    sin ella fallan Estadísticas del barbero y las visitas de la ficha del cliente.
--
--   1 · A quien espera por un empleado no lo podía sacar nadie: al empleado se
--       le decía «la reparte la barbería» y a la barbería «la maneja el barbero».
--       Quien administra ya puede, en las sillas que manda. En las que alquila,
--       no: esa fila es del inquilino. Y al que está sentado lo sigue cerrando
--       solo quien lo atiende (turno_cola_operable).
--   2 · La app no le enseña dinero al empleado, pero el servidor se lo daba a
--       quien lo pidiera. Ahora no: sus visitas le llegan con el precio vacío.
--       Quien renta conserva lo suyo, también lo que cobró rentando y después
--       pasó a empleado.
begin;

create or replace function public.turno_sacar_de_cola(p_cola uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
declare v public.turno_cola;
begin
  -- Quien administra, en la silla de un empleado, y también si está suspendido:
  -- turno_cola_operable pide una silla que trabaje, y justo cuando no trabaja es
  -- cuando hay que poder vaciar su fila.
  select * into v from turno_cola where id = p_cola;
  if v.perfil_id is not null and v.estado in ('en_fila','llamado','en_camino')
     and not public.turno_es_mi_perfil(v.perfil_id)
     and public.turno_perfil_admin(v.perfil_id) and not public.turno_perfil_autonomo(v.perfil_id) then
    update turno_cola set estado = 'abandonado' where id = p_cola;
    return;
  end if;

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
end $$;

-- ¿Puede quien pregunta ver cuánto se cobró en una visita de esa silla?
create or replace function public.turno_ve_lo_cobrado(p_perfil uuid, p_de_renta boolean) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select case
    when public.turno_es_mi_perfil(p_perfil) then
      coalesce(p_de_renta, false)
      or public.turno_perfil_autonomo(p_perfil)
      or not exists (
           select 1 from public.turno_perfiles pr
             join public.turno_membresias m
               on m.usuario_id = pr.usuario_id and m.negocio_id = pr.negocio_id
            where pr.id = p_perfil and m.rol = 'empleado')
    else not coalesce(p_de_renta, false) and public.turno_manda_en_la_silla(p_perfil)
  end
$$;
revoke all on function public.turno_ve_lo_cobrado(uuid, boolean) from public, anon;
grant execute on function public.turno_ve_lo_cobrado(uuid, boolean) to authenticated;

-- La fila de la tabla lleva el precio, y RLS no sabe esconder una columna: quien
-- no puede ver el precio lee sus visitas por las dos funciones de abajo.
drop policy if exists turno_historial_select on public.turno_historial_visitas;
create policy turno_historial_select on public.turno_historial_visitas for select to authenticated
  using (cliente_id = (select public.turno_uid()) or public.turno_ve_lo_cobrado(perfil_id, de_renta));

create or replace function public.turno_visitas_de_silla(p_perfil uuid, p_desde date, p_hasta date)
returns table(id uuid, fecha date, origen text, precio_cobrado numeric, cliente_id uuid,
              servicio_id uuid, created_at timestamptz, servicio text)
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if public.turno_uid() is null then raise exception 'no autenticado'; end if;
  if not public.turno_manda_en_la_silla(p_perfil) then raise exception 'no autorizado'; end if;
  return query
  select h.id, h.fecha, h.origen,
         case when public.turno_ve_lo_cobrado(h.perfil_id, h.de_renta) then h.precio_cobrado end,
         h.cliente_id, h.servicio_id, h.created_at, s.nombre
    from turno_historial_visitas h
    left join turno_servicios s on s.id = h.servicio_id
   where h.perfil_id = p_perfil and h.fecha between p_desde and p_hasta
     and (not h.de_renta or public.turno_es_mi_perfil(p_perfil))
   order by h.fecha desc, h.created_at desc, h.id;
end $$;

create or replace function public.turno_visitas_de_cliente(p_cliente uuid, p_negocio uuid)
returns table(id uuid, fecha date, origen text, perfil_id uuid, servicio text, barbero text)
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if public.turno_uid() is null then raise exception 'no autenticado'; end if;
  return query
  select h.id, h.fecha, h.origen, h.perfil_id, s.nombre, u.nombre
    from turno_historial_visitas h
    left join turno_servicios s on s.id = h.servicio_id
    left join turno_perfiles p on p.id = h.perfil_id
    left join turno_usuarios u on u.id = p.usuario_id
   where h.cliente_id = p_cliente and h.negocio_id = p_negocio
     and (public.turno_es_mi_perfil(h.perfil_id)
          or (not h.de_renta and public.turno_manda_en_la_silla(h.perfil_id)))
   order by h.fecha desc, h.created_at desc;
end $$;
revoke all on function public.turno_visitas_de_silla(uuid, date, date) from public, anon;
revoke all on function public.turno_visitas_de_cliente(uuid, uuid) from public, anon;
grant execute on function public.turno_visitas_de_silla(uuid, date, date) to authenticated;
grant execute on function public.turno_visitas_de_cliente(uuid, uuid) to authenticated;

create or replace function public.turno_mis_estadisticas()
returns table(total_ingresos numeric, clientes_unicos integer, total_visitas integer)
language sql stable security definer set search_path to 'public' as $$
  select coalesce(sum(h.precio_cobrado) filter (where public.turno_ve_lo_cobrado(h.perfil_id, h.de_renta)), 0)::numeric,
         count(distinct h.cliente_id)::int, count(*)::int
    from turno_historial_visitas h
   where h.perfil_id in (select id from turno_perfiles where usuario_id = turno_uid())
$$;

create or replace function public.turno_mis_visitas(p_limit integer default 20)
returns table(fecha date, origen text, precio_cobrado numeric, servicio text)
language sql stable security definer set search_path to 'public' as $$
  select h.fecha, h.origen,
         case when public.turno_ve_lo_cobrado(h.perfil_id, h.de_renta) then h.precio_cobrado end, s.nombre
    from turno_historial_visitas h
    left join turno_servicios s on s.id = h.servicio_id
   where h.perfil_id in (select id from turno_perfiles where usuario_id = turno_uid())
   order by h.fecha desc, h.created_at desc
   limit coalesce(p_limit, 20)
$$;

create or replace function public.turno_stats_periodo_perfil(p_perfil uuid, p_desde date, p_hasta date)
returns table(ingresos numeric, visitas integer, clientes integer, ticket numeric)
language plpgsql security definer set search_path to 'public' as $$
begin
  if public.turno_uid() is null then raise exception 'no autenticado'; end if;
  if not exists(select 1 from turno_perfiles where id = p_perfil) then
    raise exception 'perfil inexistente';
  end if;
  if not public.turno_manda_en_la_silla(p_perfil) then
    raise exception 'no autorizado';
  end if;
  return query
  select coalesce(sum(h.precio_cobrado) filter (where public.turno_ve_lo_cobrado(h.perfil_id, h.de_renta)), 0),
         count(*)::int, count(distinct h.cliente_id)::int,
         coalesce(avg(h.precio_cobrado) filter (where public.turno_ve_lo_cobrado(h.perfil_id, h.de_renta)), 0)
    from turno_historial_visitas h
   where h.perfil_id = p_perfil and h.fecha between p_desde and p_hasta
     and (not h.de_renta or public.turno_es_mi_perfil(p_perfil));
end $$;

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
             coalesce(sum(h.precio_cobrado) filter (where public.turno_ve_lo_cobrado(h.perfil_id, h.de_renta)), 0)::numeric as total,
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

commit;
