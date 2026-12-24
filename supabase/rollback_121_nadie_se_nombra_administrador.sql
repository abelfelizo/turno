-- Deshace la 121. OJO: vuelve a abrir el agujero (cualquiera se nombra administrador).
begin;
grant insert, update, delete, truncate on public.turno_membresias to anon, authenticated;
create policy turno_membresias_insert on public.turno_membresias for insert to authenticated
  with check (usuario_id = public.turno_uid() or negocio_id in (select public.turno_negocios_admin()));
create policy turno_membresias_update on public.turno_membresias for update to authenticated
  using      (negocio_id in (select public.turno_negocios_admin()) or usuario_id = public.turno_uid())
  with check (negocio_id in (select public.turno_negocios_admin()) or usuario_id = public.turno_uid());
commit;
