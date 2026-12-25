-- Deshace la 122. OJO: vuelve a abrir el agujero (sillas y citas a mano, fotos ajenas).
begin;
grant insert, update, delete on public.turno_perfiles, public.turno_citas to anon, authenticated;
drop policy if exists turno_perfiles_insert on public.turno_perfiles;
create policy turno_perfiles_insert on public.turno_perfiles for INSERT to authenticated with check ((usuario_id = turno_uid()));
drop policy if exists turno_citas_insert on public.turno_citas;
create policy turno_citas_insert on public.turno_citas for INSERT to authenticated with check (((cliente_id = turno_uid()) OR (negocio_id IN ( SELECT turno_mis_negocios() AS turno_mis_negocios))));
drop policy if exists turno_perfiles_bucket_delete on storage.objects;
create policy turno_perfiles_bucket_delete on storage.objects for DELETE to authenticated using ((bucket_id = 'turno-perfiles'::text));
drop policy if exists turno_perfiles_bucket_update on storage.objects;
create policy turno_perfiles_bucket_update on storage.objects for UPDATE to authenticated using ((bucket_id = 'turno-perfiles'::text)) with check (((bucket_id = 'turno-perfiles'::text) AND ((((storage.foldername(name))[1] = 'barberos'::text) AND ((storage.foldername(name))[2] IN ( SELECT (turno_perfiles.id)::text AS id
   FROM turno_perfiles
  WHERE (turno_perfiles.usuario_id = turno_uid())))) OR (((storage.foldername(name))[1] = 'logos'::text) AND ((storage.foldername(name))[2] IN ( SELECT (turno_negocios_admin())::text AS turno_negocios_admin))))));
commit;
