-- ─────────────────────────────────────────────────────────────────────────────
-- LO QUE CERRARON LAS MIGRACIONES 122–127 · Turno
--
-- Cada bloque prueba las dos mitades: que el agujero está cerrado y que lo que
-- la gente hace todos los días sigue pasando.
-- Corre con `set local role authenticated`: sin eso RLS ni se evalúa.
-- Termina en RAISE: se revierte entero. Las carreras (dos a la vez) no caben en
-- una sola sesión y se prueban aparte.
-- ─────────────────────────────────────────────────────────────────────────────
do $do$
declare
  -- 1 administra · 2 empleado · 3 y 4 clientes · 5 casero · 6 inquilino · 7 recién llegado sin ficha
  a uuid[] := array(select gen_random_uuid() from generate_series(1,7));
  u uuid[]; neg uuid; ren uuid; cod text; codr text; pa uuid; pe uuid; pi uuid; s uuid; si uuid;
  q3 uuid; q4 uuid; cj uuid; ci uuid; i int; v int; d date; t text;
  n int := 0; ok int := 0; fallos text := ''; c text; caso text;
begin
  for i in 1..7 loop
    insert into auth.users (id, instance_id, aud, role, email, encrypted_password, created_at, updated_at)
    values (a[i],'00000000-0000-0000-0000-000000000000','authenticated','authenticated','p127_'||a[i]||'@t.test','',now(),now());
  end loop;
  -- ── montaje, por las puertas de verdad ──
  perform set_config('request.jwt.claims', json_build_object('sub',a[1],'role','authenticated')::text, true);
  perform turno_crear_negocio(p_nombre_negocio=>'Emp 127', p_tipo=>'empleados', p_moneda=>'RD$', p_atiende=>true, p_tipo_servicio=>'barbero', p_nombre_dueno=>'Uno', p_telefono=>'8095550001');
  select x.id, x.codigo_acceso into neg, cod from turno_negocios x join turno_membresias m on m.negocio_id=x.id where m.usuario_id=turno_uid();
  perform set_config('request.jwt.claims', json_build_object('sub',a[5],'role','authenticated')::text, true);
  perform turno_crear_negocio(p_nombre_negocio=>'Ren 127', p_tipo=>'espacios_rentados', p_moneda=>'RD$', p_atiende=>false, p_tipo_servicio=>'barbero', p_nombre_dueno=>'Cinco', p_telefono=>'8095550005');
  select x.id, x.codigo_acceso into ren, codr from turno_negocios x join turno_membresias m on m.negocio_id=x.id where m.usuario_id=turno_uid();
  perform set_config('request.jwt.claims', json_build_object('sub',a[2],'role','authenticated')::text, true);
  perform turno_unirse_profesional(cod,'barbero','empleado','Dos','8095550002');
  perform set_config('request.jwt.claims', json_build_object('sub',a[6],'role','authenticated')::text, true);
  perform turno_unirse_profesional(codr,'barbero','barbero_renta','Seis','8095550006');
  foreach i in array array[3,4] loop
    perform set_config('request.jwt.claims', json_build_object('sub',a[i],'role','authenticated')::text, true);
    perform turno_unirse_cliente(cod,'Cliente '||i,'809555000'||i);
    perform turno_unirse_cliente(codr,'Cliente '||i,'809555000'||i);
  end loop;
  u := array(select x.id from unnest(a) with ordinality z(k,o) left join turno_usuarios x on x.auth_id=z.k order by o);
  select id into pa from turno_perfiles where usuario_id=u[1]; select id into pe from turno_perfiles where usuario_id=u[2]; select id into pi from turno_perfiles where usuario_id=u[6];
  perform set_config('request.jwt.claims', json_build_object('sub',a[1],'role','authenticated')::text, true); perform turno_responder_solicitud(pe,true);
  perform set_config('request.jwt.claims', json_build_object('sub',a[5],'role','authenticated')::text, true); perform turno_responder_solicitud(pi,true);
  insert into turno_servicios(perfil_id,nombre,precio,duracion_min,activo) values (pe,'Corte',500,30,true) returning id into s;
  insert into turno_servicios(perfil_id,nombre,precio,duracion_min,activo) values (pi,'Corte',700,30,true) returning id into si;

  -- ═══ 122 · escrituras directas ═══
  set local role authenticated;
  foreach caso in array array[
    'cliente se crea una silla aprobada|3|insert into turno_perfiles(usuario_id,negocio_id,tipo_servicio,activo,aprobado) values (turno_uid(),%1$L,''barbero'',true,true)',
    'el empleado muda su silla a otro local|2|update turno_perfiles set negocio_id=%2$L where usuario_id=turno_uid()',
    'el empleado se reactiva a mano|2|update turno_perfiles set activo=true where usuario_id=turno_uid()',
    'cita escrita a mano|3|insert into turno_citas(perfil_id,cliente_id,negocio_id,servicio_id,fecha,hora_inicio,hora_fin) values (%3$L,turno_uid(),%1$L,%4$L,current_date+2,''10:00'',''10:30'')'] loop
    c := split_part(caso,'|',1); n := n+1; t := null;
    perform set_config('request.jwt.claims', json_build_object('sub',a[split_part(caso,'|',2)::int],'role','authenticated')::text, true);
    begin execute format(split_part(caso,'|',3), neg, ren, pe, s); exception when insufficient_privilege then t := sqlstate; end;
    if t='42501' then ok:=ok+1; else fallos:=fallos||E'\n  x '||c||' - pasó'; end if;
  end loop;
  c := 'el empleado sí edita su mensaje y su estado'; n := n+1;
  perform set_config('request.jwt.claims', json_build_object('sub',a[2],'role','authenticated')::text, true);
  begin update turno_perfiles set mensaje_bienvenida='hola', estado_actual='disponible' where id=pe; get diagnostics v = row_count;
    if v=1 then ok:=ok+1; else fallos:=fallos||E'\n  x '||c; end if;
  exception when others then fallos:=fallos||E'\n  x '||c||' - '||sqlerrm; end;

  -- ═══ 123 · a quién se ve y a quién se avisa ═══
  perform set_config('request.jwt.claims', json_build_object('sub',a[3],'role','authenticated')::text, true);
  c := 'un cliente no ve a otro cliente'; n := n+1;
  if not exists(select 1 from turno_usuarios where id=u[4]) then ok:=ok+1; else fallos:=fallos||E'\n  x '||c; end if;
  c := 'pero sí al equipo, al casero sin silla y a sí mismo'; n := n+1;
  select count(*) into v from turno_usuarios where id in (u[1],u[2],u[3],u[5],u[6]); if v=5 then ok:=ok+1; else fallos:=fallos||E'\n  x '||c||' - ve '||v; end if;
  c := 'y no puede avisar a otro cliente, pero sí al barbero'; n := n+1;
  if not turno_puedo_avisar(u[4]) and turno_puedo_avisar(u[2]) then ok:=ok+1; else fallos:=fallos||E'\n  x '||c; end if;
  perform set_config('request.jwt.claims', json_build_object('sub',a[1],'role','authenticated')::text, true);
  c := 'quien administra empleados ve a los clientes del local'; n := n+1;
  select count(*) into v from turno_usuarios where id in (u[3],u[4]); if v=2 then ok:=ok+1; else fallos:=fallos||E'\n  x '||c; end if;
  perform set_config('request.jwt.claims', json_build_object('sub',a[5],'role','authenticated')::text, true);
  c := 'el casero no ve a los clientes de su inquilino'; n := n+1;
  if not exists(select 1 from turno_usuarios where id in (u[3],u[4])) then ok:=ok+1; else fallos:=fallos||E'\n  x '||c; end if;

  -- ═══ 126 · la fila ═══
  reset role;
  insert into turno_cola(negocio_id,perfil_id,cliente_id,servicio_id,tipo_cola,estado,posicion,prioridad) values (neg,null,u[4],s,'digital','en_fila',900,2) returning id into q4;
  insert into turno_cola(negocio_id,perfil_id,cliente_id,servicio_id,tipo_cola,estado,posicion,prioridad) values (neg,pe,u[3],s,'digital','en_fila',901,2) returning id into q3;
  update turno_perfiles set acepta_por_su_cuenta=false where id=pe;
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub',a[3],'role','authenticated')::text, true);
  c := '«voy en camino» no quita el puesto'; n := n+1;
  begin perform turno_confirmar_camino(q3); select estado into t from turno_cola where id=q3 and en_camino_at is not null and posicion=901;
    if t='en_fila' then ok:=ok+1; else fallos:=fallos||E'\n  x '||c||' - '||coalesce(t,'?'); end if;
  exception when others then fallos:=fallos||E'\n  x '||c||' - '||sqlerrm; end;
  perform set_config('request.jwt.claims', json_build_object('sub',a[2],'role','authenticated')::text, true);
  c := 'el empleado ve a su cliente y al que espera sin barbero'; n := n+1;
  select count(*) into v from turno_usuarios where id in (u[3],u[4]); if v=2 then ok:=ok+1; else fallos:=fallos||E'\n  x '||c||' - ve '||v; end if;
  c := 'el empleado no toma al que no es de nadie'; n := n+1; t := null;
  begin perform turno_llamar_a(q4); exception when others then t := sqlerrm; end;
  if t like '%quien dirige%' then ok:=ok+1; else fallos:=fallos||E'\n  x '||c||' - '||coalesce(t,'pasó'); end if;
  c := 'el empleado llama a su asignado'; n := n+1;
  begin perform turno_llamar_a(q3); ok:=ok+1; exception when others then fallos:=fallos||E'\n  x '||c||' - '||sqlerrm; end;
  c := 'y puede marcar que no está, aunque haya un suelto delante'; n := n+1;
  begin perform turno_no_esta(q3); ok:=ok+1; exception when others then fallos:=fallos||E'\n  x '||c||' - '||sqlerrm; end;
  c := 'sin nadie asignado, llamar al siguiente lo sigue rechazando'; n := n+1; t := null;
  begin perform turno_llamar_siguiente(neg,pe); exception when others then t := sqlerrm; end;
  if t like '%te lo asigna la barbería%' then ok:=ok+1; else fallos:=fallos||E'\n  x '||c||' - '||coalesce(t,'pasó'); end if;
  reset role; update turno_cola set perfil_id=pe where id=q4; set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub',a[1],'role','authenticated')::text, true);
  c := 'y quien administra también llama por él'; n := n+1;
  begin perform turno_llamar_siguiente(neg,pe); ok:=ok+1; exception when others then fallos:=fallos||E'\n  x '||c||' - '||sqlerrm; end;

  reset role;
  delete from turno_horarios where perfil_id=pe; delete from turno_jornadas where perfil_id=pe;
  insert into turno_horarios(perfil_id,dia_semana,hora_inicio,hora_fin,activo) select pe,g,'16:00','02:00',true from generate_series(0,6) g;
  foreach caso in array array['9 PM es del mismo día|2026-10-02 21:00-04|2026-10-02','1 AM es de la noche que empezó ayer|2026-10-03 01:00-04|2026-10-02','el corte que acaba después de cerrar|2026-10-03 03:30-04|2026-10-02','el mediodía siguiente ya es otro día|2026-10-03 12:00-04|2026-10-03'] loop
    c := 'fecha de la visita · '||split_part(caso,'|',1); n := n+1;
    d := turno_dia_de_la_visita(pe, split_part(caso,'|',2)::timestamptz);
    if d = split_part(caso,'|',3)::date then ok:=ok+1; else fallos:=fallos||E'\n  x '||c||' - dio '||d; end if;
  end loop;

  -- ═══ 124 · el dinero del inquilino ═══
  insert into turno_historial_visitas(perfil_id,cliente_id,negocio_id,servicio_id,precio_cobrado,origen,fecha) values (pi,u[3],ren,si,700,'cola_fisica',current_date);
  insert into turno_historial_visitas(perfil_id,cliente_id,negocio_id,servicio_id,precio_cobrado,origen,fecha) values (pe,u[3],neg,s,500,'cola_fisica',current_date);
  insert into turno_membresias(usuario_id,negocio_id,rol,activo) values (u[2],neg,'cliente',true) on conflict do nothing;
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub',a[1],'role','authenticated')::text, true);
  c := 'barbero que además es cliente no cuenta doble'; n := n+1;
  select ingresos into v from turno_stats_periodo_negocio(neg,current_date,current_date); if v=500 then ok:=ok+1; else fallos:=fallos||E'\n  x '||c||' - '||v; end if;
  perform set_config('request.jwt.claims', json_build_object('sub',a[6],'role','authenticated')::text, true);
  c := 'el inquilino ve lo suyo'; n := n+1;
  select ingresos into v from turno_stats_periodo_perfil(pi,current_date,current_date); if v=700 then ok:=ok+1; else fallos:=fallos||E'\n  x '||c||' - '||v; end if;
  perform set_config('request.jwt.claims', json_build_object('sub',a[5],'role','authenticated')::text, true);
  perform turno_desvincular_barbero(pi);
  c := 'desvinculado el inquilino, el casero sigue sin ver su dinero'; n := n+1;
  select (select ingresos from turno_stats_periodo_negocio(ren,current_date,current_date)) + (select ingresos_propios from turno_estadisticas_negocio(ren))
       + (select ingresos from turno_stats_periodo_perfil(pi,current_date,current_date)) + (select count(*) from turno_historial_visitas where perfil_id=pi) into v;
  if v=0 then ok:=ok+1; else fallos:=fallos||E'\n  x '||c||' - ve '||v; end if;

  -- ═══ 125 · huecos y vales ═══
  reset role;
  insert into turno_citas(perfil_id,cliente_id,negocio_id,servicio_id,fecha,hora_inicio,hora_fin,estado) values (pe,u[3],neg,s,current_date+3,'17:00','17:30','creada') returning id into ci;
  c := 'dos citas en el mismo hueco'; n := n+1; t := null;
  begin insert into turno_citas(perfil_id,cliente_id,negocio_id,servicio_id,fecha,hora_inicio,hora_fin,estado) values (pe,u[4],neg,s,current_date+3,'17:15','17:45','creada'); exception when others then t := sqlerrm; end;
  if t like '%ya no esta disponible%' then ok:=ok+1; else fallos:=fallos||E'\n  x '||c||' - '||coalesce(t,'entró'); end if;
  c := 'una detrás de otra sí caben, y confirmar la propia también'; n := n+1;
  begin insert into turno_citas(perfil_id,cliente_id,negocio_id,servicio_id,fecha,hora_inicio,hora_fin,estado) values (pe,u[4],neg,s,current_date+3,'17:30','18:00','creada'); update turno_citas set estado='confirmada' where id=ci; ok:=ok+1;
  exception when others then fallos:=fallos||E'\n  x '||c||' - '||sqlerrm; end;
  insert into turno_canjes(usuario_id,negocio_id,visitas_costo,premio) values (u[3],neg,1,'Corte') returning id into cj;
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub',a[4],'role','authenticated')::text, true);
  c := 'un cliente no gasta el vale de otro'; n := n+1; t := null;
  begin perform turno_aplicar_canje(cj); exception when others then t := sqlerrm; end; if t like '%no autorizado%' then ok:=ok+1; else fallos:=fallos||E'\n  x '||c||' - '||coalesce(t,'pasó'); end if;
  perform set_config('request.jwt.claims', json_build_object('sub',a[2],'role','authenticated')::text, true);
  c := 'el barbero lo aplica, y solo una vez'; n := n+1; t := null;
  begin perform turno_aplicar_canje(cj); begin perform turno_aplicar_canje(cj); exception when others then t := sqlerrm; end; if t like '%ya usado%' then ok:=ok+1; else fallos:=fallos||E'\n  x '||c; end if;
  exception when others then fallos:=fallos||E'\n  x '||c||' - '||sqlerrm; end;

  -- ═══ 127 · entrar, volver e irse ═══
  perform set_config('request.jwt.claims', json_build_object('sub',a[7],'role','authenticated')::text, true);
  c := 'un barbero sin ficha todavía encuentra el local por su código'; n := n+1;
  begin if exists(select 1 from turno_negocio_por_codigo(cod)) then ok:=ok+1; else fallos:=fallos||E'\n  x '||c; end if; exception when others then fallos:=fallos||E'\n  x '||c||' - '||sqlerrm; end;
  perform set_config('request.jwt.claims', json_build_object('sub',a[4],'role','authenticated')::text, true);
  c := 'quien sale y vuelve, vuelve de verdad'; n := n+1;
  begin perform turno_salir_local(neg); perform turno_agregar_negocio_cliente(neg); perform turno_salir_local(neg); perform turno_unirse_cliente(cod,'Cliente 4','8095550004');
    if (select count(*) from turno_membresias where usuario_id=u[4] and negocio_id=neg and rol='cliente' and activo)=1 then ok:=ok+1; else fallos:=fallos||E'\n  x '||c; end if;
  exception when others then fallos:=fallos||E'\n  x '||c||' - '||sqlerrm; end;
  reset role; update turno_citas set estado='cancelada' where negocio_id=neg;
  insert into turno_citas(perfil_id,cliente_id,negocio_id,servicio_id,fecha,hora_inicio,hora_fin,estado)
    select pe,u[3],neg,s,x::date,x::time,(x+interval '10 min')::time,'creada' from (select (now() at time zone 'America/Santo_Domingo')+interval '1 hour' x) z returning id into ci;
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub',a[1],'role','authenticated')::text, true);
  perform turno_desvincular_barbero(pe); reset role;
  c := 'al irse el barbero, la cita de dentro de una hora se cancela'; n := n+1;
  select estado into t from turno_citas where id=ci; if t='cancelada' then ok:=ok+1; else fallos:=fallos||E'\n  x '||c||' - '||t; end if;

  raise exception E'SERVIDOR 122–127 · % / % %', ok, n, case when fallos='' then ' · TODO VERDE (se revierte)' else fallos end;
end $do$;
