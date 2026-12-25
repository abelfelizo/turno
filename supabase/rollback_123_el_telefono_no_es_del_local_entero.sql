-- Deshace la 123. OJO: vuelve a exponer teléfonos. Antes, volver a desplegar turno-enviar-push sin la comprobación.
begin;
drop policy if exists turno_usuarios_select on public.turno_usuarios;
create policy turno_usuarios_select on public.turno_usuarios for SELECT to authenticated using (((id = turno_uid()) OR (id IN ( SELECT turno_usuarios_de_mis_negocios() AS turno_usuarios_de_mis_negocios))));
drop function if exists public.turno_puedo_avisar(uuid);
drop function if exists public.turno_personas_que_veo();
commit;
