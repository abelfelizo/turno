-- BORRAR LA CUENTA BORRA EL ACCESO (migración 131), sin tocar a quien también
-- usa el otro proyecto: sus tablas cuelgan de auth.users EN CASCADA.
-- ÉXITO: termina en "TODO VERDE". Siempre revierte.
begin;
create table public.otro_proyecto_prueba (id uuid primary key references auth.users(id) on delete cascade);
do $$
declare a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); t text := md5(random()::text);
  u_a uuid; u_b uuid; n int := 0; ok int := 0; fallos text := ''; v record;
begin
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, created_at, updated_at)
  values (a,'00000000-0000-0000-0000-000000000000','authenticated','authenticated','ea_'||t||'@t.test','',now(),now()),
         (b,'00000000-0000-0000-0000-000000000000','authenticated','authenticated','eb_'||t||'@t.test','',now(),now());
  insert into public.otro_proyecto_prueba values (b);
  insert into turno_usuarios(auth_id,nombre,telefono,tipo_usuario,email) values (a,'Solo Turno','809','cliente','ea_'||t||'@t.test') returning id into u_a;
  insert into turno_usuarios(auth_id,nombre,telefono,tipo_usuario,email) values (b,'En los dos','809','cliente','eb_'||t||'@t.test') returning id into u_b;

  perform set_config('request.jwt.claims', json_build_object('sub', a::text)::text, true);
  perform turno_eliminar_cuenta();
  n:=n+1; if not exists (select 1 from auth.users where id = a) then ok:=ok+1; else fallos:=fallos||E'\n  x solo Turno: el acceso sigue'; end if;
  select * into v from turno_usuarios where id = u_a;
  n:=n+1; if v.nombre = 'Cuenta eliminada' and v.email is null and v.auth_id is null then ok:=ok+1; else fallos:=fallos||E'\n  x su ficha guarda datos'; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', b::text)::text, true);
  perform turno_eliminar_cuenta();
  n:=n+1; if exists (select 1 from auth.users where id = b) then ok:=ok+1; else fallos:=fallos||E'\n  x usa el otro proyecto y perdió su acceso'; end if;
  n:=n+1; if exists (select 1 from public.otro_proyecto_prueba where id = b) then ok:=ok+1; else fallos:=fallos||E'\n  x SE BORRARON DATOS DEL OTRO PROYECTO'; end if;
  select * into v from turno_usuarios where id = u_b;
  n:=n+1; if v.nombre = 'Cuenta eliminada' and v.email is null and v.auth_id is null then ok:=ok+1; else fallos:=fallos||E'\n  x su ficha de Turno guarda datos'; end if;

  raise exception E'\n=== ELIMINAR CUENTA · % / % ===%', ok, n, case when fallos = '' then E'\n  TODO VERDE' else fallos end;
end $$;
rollback;
