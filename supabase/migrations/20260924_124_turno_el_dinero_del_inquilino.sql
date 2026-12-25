-- 124 · EL DINERO DEL INQUILINO SIGUE SIENDO SUYO
--
-- De quién era una visita se deducía del rol de HOY. Al desvincular a quien
-- alquila, o al pasar el local a «tengo empleados», sus visitas viejas pasaban
-- a contar como del local y el casero veía sus ingresos. Ahora la visita lleva
-- grabado si la silla era alquilada EL DÍA DEL CORTE.
--
-- De paso, al no cruzar con membresías, un barbero que además es cliente del
-- local deja de contar doble.
--
-- Lo que no se puede: si un casero ya cambió de tipo antes de esto, ese pasado
-- no se deduce y queda como del local.
begin;

alter table public.turno_historial_visitas add column if not exists de_renta boolean not null default false;
comment on column public.turno_historial_visitas.de_renta is
  'La silla era alquilada el día del corte: ese dinero es del inquilino, pase lo que pase después con su rol. Lo graba turno_sellar_visita.';

update public.turno_historial_visitas h set de_renta = true
  from public.turno_perfiles p join public.turno_membresias m on m.usuario_id = p.usuario_id and m.negocio_id = p.negocio_id
 where p.id = h.perfil_id and m.rol = 'barbero_renta' and not h.de_renta;

create or replace function public.turno_sellar_visita() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  new.de_renta := exists (select 1 from turno_perfiles p join turno_membresias m on m.usuario_id = p.usuario_id and m.negocio_id = p.negocio_id
                           where p.id = new.perfil_id and m.rol = 'barbero_renta');
  return new;
end $$;
revoke execute on function public.turno_sellar_visita() from public, anon, authenticated;
drop trigger if exists trg_turno_sellar_visita on public.turno_historial_visitas;
create trigger trg_turno_sellar_visita before insert on public.turno_historial_visitas
  for each row execute function public.turno_sellar_visita();

drop policy if exists turno_historial_select on public.turno_historial_visitas;
create policy turno_historial_select on public.turno_historial_visitas for select to authenticated using (
  cliente_id = (select public.turno_uid())
  or perfil_id in (select id from public.turno_perfiles where usuario_id = (select public.turno_uid()))
  or (not de_renta and public.turno_manda_en_la_silla(perfil_id)));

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
  select coalesce(sum(h.precio_cobrado), 0), count(*)::int,
         count(distinct h.cliente_id)::int, coalesce(avg(h.precio_cobrado), 0)
    from turno_historial_visitas h
   where h.perfil_id = p_perfil and h.fecha between p_desde and p_hasta
     and (not h.de_renta or exists (select 1 from turno_perfiles p where p.id = p_perfil and p.usuario_id = public.turno_uid()));
end $$;

create or replace function public.turno_estadisticas_negocio(p_negocio uuid)
returns table(ingresos_propios numeric, visitas_renta integer, atendidos_hoy integer, ingresos_hoy numeric, total_visitas integer, clientes_unicos integer)
language plpgsql security definer set search_path to 'public' as $$
declare v_hoy date;
begin
  if not (p_negocio in (select public.turno_negocios_admin())) then
    raise exception 'no autorizado';
  end if;
  v_hoy := (now() at time zone coalesce(
    (select tz from turno_negocios where id = p_negocio), 'America/Santo_Domingo'))::date;

  return query
  select
    coalesce(sum(v.precio_cobrado) filter (where not v.de_renta), 0),
    (count(*) filter (where v.de_renta))::int,
    (count(*) filter (where v.fecha = v_hoy))::int,
    coalesce(sum(v.precio_cobrado) filter (where not v.de_renta and v.fecha = v_hoy), 0),
    count(*)::int,
    count(distinct v.cliente_id)::int
  from turno_historial_visitas v where v.negocio_id = p_negocio;
end $$;

create or replace function public.turno_stats_periodo_negocio(p_negocio uuid, p_desde date, p_hasta date)
returns table(ingresos numeric, visitas integer, clientes integer, ticket numeric, visitas_renta integer)
language plpgsql security definer set search_path to 'public' as $$
begin
  if not (p_negocio in (select public.turno_negocios_admin())) then
    raise exception 'no autorizado';
  end if;
  return query
  select
    coalesce(sum(v.precio_cobrado) filter (where not v.de_renta), 0),
    (count(*) filter (where not v.de_renta))::int,
    (count(distinct v.cliente_id) filter (where not v.de_renta))::int,
    coalesce(avg(v.precio_cobrado) filter (where not v.de_renta), 0),
    (count(*) filter (where v.de_renta))::int
  from turno_historial_visitas v
  where v.negocio_id = p_negocio and v.fecha between p_desde and p_hasta;
end $$;

commit;
