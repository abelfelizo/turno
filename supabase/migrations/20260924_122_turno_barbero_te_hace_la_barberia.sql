-- 122 · BARBERO TE HACE LA BARBERÍA (escrituras directas y fotos)
--
-- Hermana de la 121. Tres puertas más de la migración 02 y la 15 que miraban de
-- quién era la fila y no qué decía:
--   · turno_perfiles INSERT: un cliente se creaba su silla con aprobado = true.
--   · turno_perfiles UPDATE: una silla ya aprobada se mudaba a otro local
--     cambiando negocio_id, sin que ese local dijera nada.
--   · turno_citas INSERT: saltaba turno_agendar_cita y todas sus reglas.
--   · el depósito turno-perfiles: cualquiera con sesión borraba o pisaba las
--     fotos y logos de todos.
-- La app ya no inserta en ninguna de las dos tablas: van por RPC.
--
-- OJO al añadir columnas a turno_perfiles: si la app la edita a mano, necesita
-- su propio `grant update (columna)`.
begin;

drop policy if exists turno_perfiles_insert on public.turno_perfiles;
drop policy if exists turno_citas_insert    on public.turno_citas;
revoke insert, delete on public.turno_perfiles from public, anon, authenticated;
revoke insert, delete on public.turno_citas    from public, anon, authenticated;

-- Identidad, local, alta y baja no se tocan a mano. El resto lo sigue vigilando
-- turno_perfil_solo_lo_suyo, que además explica por qué dice que no.
revoke update on public.turno_perfiles from public, anon, authenticated;
do $$ begin
  execute (select 'grant update ('||string_agg(quote_ident(attname), ',')||') on public.turno_perfiles to authenticated'
             from pg_attribute
            where attrelid = 'public.turno_perfiles'::regclass and attnum > 0 and not attisdropped
              and attname not in ('id','usuario_id','negocio_id','activo','created_at'));
end $$;

drop policy if exists turno_perfiles_bucket_delete on storage.objects;
drop policy if exists turno_perfiles_bucket_update on storage.objects;
create policy turno_perfiles_bucket_delete on storage.objects for delete to authenticated using (
  bucket_id = 'turno-perfiles' and (
       ((storage.foldername(name))[1] = 'barberos' and (storage.foldername(name))[2] in (select id::text from public.turno_perfiles where usuario_id = public.turno_uid()))
    or ((storage.foldername(name))[1] = 'logos'    and (storage.foldername(name))[2] in (select x::text from public.turno_negocios_admin() x))));
create policy turno_perfiles_bucket_update on storage.objects for update to authenticated using (
  bucket_id = 'turno-perfiles' and (
       ((storage.foldername(name))[1] = 'barberos' and (storage.foldername(name))[2] in (select id::text from public.turno_perfiles where usuario_id = public.turno_uid()))
    or ((storage.foldername(name))[1] = 'logos'    and (storage.foldername(name))[2] in (select x::text from public.turno_negocios_admin() x))))
  with check (
  bucket_id = 'turno-perfiles' and (
       ((storage.foldername(name))[1] = 'barberos' and (storage.foldername(name))[2] in (select id::text from public.turno_perfiles where usuario_id = public.turno_uid()))
    or ((storage.foldername(name))[1] = 'logos'    and (storage.foldername(name))[2] in (select x::text from public.turno_negocios_admin() x))));

commit;
