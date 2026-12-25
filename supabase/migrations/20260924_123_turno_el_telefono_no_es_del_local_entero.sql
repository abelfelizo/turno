-- 123 · EL TELÉFONO NO ES DEL LOCAL ENTERO · y a quién se le puede avisar
--
-- turno_usuarios se leía entera por compartir local: con el código, que es
-- público, un cliente bajaba nombre, teléfono y correo de todos los demás.
-- Ahora cada quien ve: a sí mismo, al equipo de sus locales, y —si trabaja— a
-- los clientes de las sillas que manda y a los que esperan sin barbero.
--
-- La misma lista decide a quién se le puede mandar un push (la función
-- turno-enviar-push pregunta por turno_puedo_avisar). El equipo puede avisar a
-- TODA la fila viva de su local: turno_avisos_de_espera se dispara desde el
-- teléfono de cualquiera de las sillas.
begin;

create or replace function public.turno_personas_que_veo() returns setof uuid
language sql stable security definer set search_path to 'public' as $$
  with sillas as (   -- las que mando: la mía y, si administro, las que no alquilan
    select pr.id from turno_perfiles pr where pr.usuario_id = turno_uid()
    union
    select pr.id from turno_perfiles pr
     where pr.negocio_id in (select turno_negocios_admin())
       and not exists (select 1 from turno_membresias m where m.usuario_id = pr.usuario_id
                        and m.negocio_id = pr.negocio_id and m.rol in ('barbero_renta','dueno'))
  )
  select turno_uid()
  union select usuario_id from turno_perfiles   where negocio_id in (select turno_mis_negocios())
  -- quien administra sin silla no tiene perfil: se le reconoce por su membresía
  union select usuario_id from turno_membresias where negocio_id in (select turno_mis_negocios()) and rol = 'dueno' and activo
  union select cliente_id from turno_cola  where perfil_id in (select id from sillas)
  union select cliente_id from turno_citas where perfil_id in (select id from sillas)
  union select cliente_id from turno_historial_visitas where perfil_id in (select id from sillas)
  union select cliente_id from turno_cola
         where perfil_id is null and estado in ('en_fila','llamado','en_camino','atendiendo')
           and (negocio_id in (select turno_negocios_admin())
                or negocio_id in (select negocio_id from turno_perfiles where usuario_id = turno_uid() and activo and aprobado))
  union select m.usuario_id from turno_membresias m join turno_negocios n on n.id = m.negocio_id
         where m.rol = 'cliente' and n.tipo = 'empleados' and m.negocio_id in (select turno_negocios_admin())
$$;

create or replace function public.turno_puedo_avisar(p_destino uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select turno_uid() is not null and p_destino is not null and (
    p_destino in (select turno_personas_que_veo())
    or exists (select 1 from turno_cola q
                where q.cliente_id = p_destino and q.estado in ('en_fila','llamado','en_camino','atendiendo')
                  and (q.negocio_id in (select turno_negocios_admin())
                       or q.negocio_id in (select negocio_id from turno_perfiles where usuario_id = turno_uid() and activo and aprobado))))
$$;

revoke execute on function public.turno_personas_que_veo(), public.turno_puedo_avisar(uuid) from public, anon;
grant  execute on function public.turno_personas_que_veo(), public.turno_puedo_avisar(uuid) to authenticated, service_role;

drop policy if exists turno_usuarios_select on public.turno_usuarios;
create policy turno_usuarios_select on public.turno_usuarios for select to authenticated
  using (id in (select public.turno_personas_que_veo()));

commit;
