-- VOLVER A PEDIR ENTRAR · Turno (migración 129)
-- Rechazado, o ido y de vuelta: las dos son una solicitud nueva que firma el local.
-- USO: psql "$DATABASE_URL" -f supabase/tests/volver_a_entrar.test.sql
-- ÉXITO: el mensaje termina en "TODO VERDE".
do $$
declare
  sfx text := upper(substr(md5(random()::text),1,6));
  jefe uuid := gen_random_uuid(); bar uuid := gen_random_uuid();
  neg uuid; cod text; pf uuid; r record; n int := 0; ok int := 0; fallos text := ''; m text;
begin
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, created_at, updated_at)
  values (jefe,'00000000-0000-0000-0000-000000000000','authenticated','authenticated','v1_'||sfx||'@t.test','',now(),now()),
         (bar,'00000000-0000-0000-0000-000000000000','authenticated','authenticated','v2_'||sfx||'@t.test','',now(),now());
  perform set_config('request.jwt.claims', json_build_object('sub', jefe)::text, true);
  perform turno_crear_negocio('Vuelve '||sfx,'empleados','DOP',true,'barbero','Jefe','8095550001',2,10,5,true,1,3,false,true);
  select id, codigo_acceso into neg, cod from turno_negocios where nombre = 'Vuelve '||sfx;

  perform set_config('request.jwt.claims', json_build_object('sub', bar)::text, true);
  select * into r from turno_unirse_profesional(cod,'barbero','empleado','Vuelve','8095550002'); pf := r.id;
  n:=n+1; if r.activo and not r.aprobado and r.pendiente_de='local' then ok:=ok+1; else fallos:=fallos||' [1 primera vez espera]'; end if;
  select * into r from turno_unirse_profesional(cod,'barbero','empleado','Vuelve','8095550002');
  n:=n+1; if r.id=pf and r.pendiente_de='local' and not r.aprobado then ok:=ok+1; else fallos:=fallos||' [2 repetir no cambia nada]'; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', jefe)::text, true);
  perform turno_responder_solicitud(pf, false);
  perform set_config('request.jwt.claims', json_build_object('sub', bar)::text, true);
  select * into r from turno_unirse_profesional(cod,'manicuri_pedicuri','empleado','Vuelve','8095550002');
  n:=n+1; if r.id=pf and r.activo and not r.aprobado and r.pendiente_de='local' and r.tipo_servicio='manicuri_pedicuri' then ok:=ok+1; else fallos:=fallos||' [3 rechazado vuelve a pedir]'; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', jefe)::text, true);
  perform turno_responder_solicitud(pf, true);
  perform set_config('request.jwt.claims', json_build_object('sub', bar)::text, true);
  select * into r from turno_unirse_profesional(cod,'barbero','empleado','Vuelve','8095550002');
  n:=n+1; if r.aprobado and r.activo then ok:=ok+1; else fallos:=fallos||' [4 quien ya está dentro sigue dentro]'; end if;

  perform turno_dejar_local(pf);
  select * into r from turno_unirse_profesional(cod,'barbero','empleado','Vuelve','8095550002');
  n:=n+1; if r.id=pf and r.activo and not r.aprobado and r.pendiente_de='local' then ok:=ok+1; else fallos:=fallos||' [5 quien se fue no entra sin permiso]'; end if;
  n:=n+1; if (select count(*) from turno_perfiles where negocio_id=neg and usuario_id=r.usuario_id)=1
         and (select count(*) from turno_membresias where negocio_id=neg and usuario_id=r.usuario_id and rol='empleado')=1
    then ok:=ok+1; else fallos:=fallos||' [6 sin duplicados]'; end if;

  -- Si el local le invita y él responde con el código, son los dos síes.
  perform set_config('request.jwt.claims', json_build_object('sub', jefe)::text, true);
  perform turno_responder_solicitud(pf, false);
  perform turno_invitar_barbero(neg, (select codigo_barbero from turno_usuarios where id=r.usuario_id));
  perform set_config('request.jwt.claims', json_build_object('sub', bar)::text, true);
  select * into r from turno_unirse_profesional(cod,'barbero','empleado','Vuelve','8095550002');
  n:=n+1; if r.aprobado and r.activo and r.pendiente_de is null then ok:=ok+1; else fallos:=fallos||' [7 invitado entra de una]'; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', jefe)::text, true);
  begin perform turno_unirse_profesional(cod,'barbero','empleado','Jefe','8095550001'); m:='entró'; exception when others then m:=sqlerrm; end;
  n:=n+1; if m like '%administras%' then ok:=ok+1; else fallos:=fallos||' [8 quien administra no pide entrar: '||m||']'; end if;

  raise exception 'VOLVER A ENTRAR · % / % %', ok, n, case when ok=n then 'TODO VERDE' else fallos end;
end $$;
