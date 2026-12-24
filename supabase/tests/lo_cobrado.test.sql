-- ─────────────────────────────────────────────────────────────────────────────
-- SACAR DESDE EL MOSTRADOR Y LO COBRADO (migración 128) · Turno
--
-- 1 administra con empleados · 2 empleado · 5 casero · 6 inquilino · 3 y 4 clientes
-- Termina en RAISE: se revierte entero.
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
    values (a[i],'00000000-0000-0000-0000-000000000000','authenticated','authenticated','p128_'||a[i]||'@t.test','',now(),now());
  end loop;
  -- ── montaje, por las puertas de verdad ──
  perform set_config('request.jwt.claims', json_build_object('sub',a[1],'role','authenticated')::text, true);
  perform turno_crear_negocio(p_nombre_negocio=>'Emp 128', p_tipo=>'empleados', p_moneda=>'RD$', p_atiende=>true, p_tipo_servicio=>'barbero', p_nombre_dueno=>'Uno', p_telefono=>'8095550001');
  select x.id, x.codigo_acceso into neg, cod from turno_negocios x join turno_membresias m on m.negocio_id=x.id where m.usuario_id=turno_uid();
  perform set_config('request.jwt.claims', json_build_object('sub',a[5],'role','authenticated')::text, true);
  perform turno_crear_negocio(p_nombre_negocio=>'Ren 128', p_tipo=>'espacios_rentados', p_moneda=>'RD$', p_atiende=>false, p_tipo_servicio=>'barbero', p_nombre_dueno=>'Cinco', p_telefono=>'8095550005');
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


  insert into turno_historial_visitas(perfil_id,cliente_id,negocio_id,servicio_id,precio_cobrado,origen,fecha) values (pi,u[3],ren,si,700,'cola_fisica',current_date);
  insert into turno_historial_visitas(perfil_id,cliente_id,negocio_id,servicio_id,precio_cobrado,origen,fecha) values (pe,u[3],neg,s,500,'cola_fisica',current_date);

  -- ═══ lo cobrado ═══
  foreach caso in array array[
    'empleado · la tabla no le da sus visitas con precio|2|select count(*) from turno_historial_visitas|0',
    'empleado · ve su visita por la función|2|select count(*) from turno_visitas_de_silla(:pe,current_date,current_date)|1',
    'empleado · y sin precio|2|select count(precio_cobrado) from turno_visitas_de_silla(:pe,current_date,current_date)|0',
    'empleado · el resumen del periodo no trae dinero|2|select ingresos+ticket from turno_stats_periodo_perfil(:pe,current_date,current_date)|0',
    'empleado · pero sí sus visitas|2|select visitas from turno_stats_periodo_perfil(:pe,current_date,current_date)|1',
    'empleado · mis estadísticas sin dinero|2|select total_ingresos from turno_mis_estadisticas()|0',
    'empleado · mis visitas sin precio|2|select count(precio_cobrado) from turno_mis_visitas(20)|0',
    'empleado · su lista de clientes sin dinero|2|select sum(total) from turno_clientes_del_local(:neg)|0',
    'empleado · y con la visita|2|select sum(visitas) from turno_clientes_del_local(:neg)|1',
    'empleado · la ficha del cliente trae la visita|2|select count(*) from turno_visitas_de_cliente(:u3,:neg)|1',
    'administrador · ve lo cobrado por su empleado|1|select sum(precio_cobrado) from turno_historial_visitas|500',
    'administrador · también por la función|1|select sum(precio_cobrado) from turno_visitas_de_silla(:pe,current_date,current_date)|500',
    'inquilino · ve lo suyo en la tabla|6|select sum(precio_cobrado) from turno_historial_visitas|700',
    'inquilino · y en sus estadísticas|6|select total_ingresos from turno_mis_estadisticas()|700',
    'inquilino · y en su periodo|6|select ingresos from turno_stats_periodo_perfil(:pi,current_date,current_date)|700',
    'casero · nada de su inquilino|5|select count(*) from turno_historial_visitas|0',
    'casero · tampoco por la ficha del cliente|5|select count(*) from turno_visitas_de_cliente(:u3,:ren)|0',
    'clienta · ve lo que gastó|3|select sum(precio_cobrado) from turno_historial_visitas|1200',
    'otra clienta · nada|4|select count(*) from turno_historial_visitas|0',
    'otra clienta · tampoco por la función|4|select count(*) from turno_visitas_de_cliente(:u3,:neg)|0'
  ] loop
    n:=n+1; c:=split_part(caso,'|',1);
    t:=replace(replace(replace(replace(replace(split_part(caso,'|',3),':pe',quote_literal(pe)),':pi',quote_literal(pi)),':neg',quote_literal(neg)),':ren',quote_literal(ren)),':u3',quote_literal(u[3]));
    perform set_config('request.jwt.claims', json_build_object('sub',a[split_part(caso,'|',2)::int],'role','authenticated')::text, true);
    begin
      set local role authenticated; execute 'select coalesce(('||t||'),0)::int' into v; reset role;
      if v=split_part(caso,'|',4)::int then ok:=ok+1; else fallos:=fallos||E'\n  x '||c||' - '||v; end if;
    exception when others then reset role; fallos:=fallos||E'\n  x '||c||' - '||sqlerrm; end;
  end loop;

  -- Pasó de rentar a empleado: lo que cobró rentando sigue siendo suyo.
  n:=n+1; c:='de inquilino a empleado · conserva lo que cobró rentando';
  begin
    perform set_config('request.jwt.claims', json_build_object('sub',a[6],'role','authenticated')::text, true);
    update turno_membresias set rol='empleado' where usuario_id=u[6] and negocio_id=ren;
    set local role authenticated; select total_ingresos into v from turno_mis_estadisticas(); reset role;
    if v=700 then ok:=ok+1; else fallos:=fallos||E'\n  x '||c||' - '||v; end if;
    update turno_membresias set rol='barbero_renta' where usuario_id=u[6] and negocio_id=ren;
  exception when others then reset role; fallos:=fallos||E'\n  x '||c||' - '||sqlerrm; end;

  -- ═══ sacar de la fila ═══  estado|silla|quién|¿puede?
  foreach caso in array array[
    'el empleado no reparte la fila|en_fila|e|2|no', 'el administrador saca a quien espera por su empleado|en_fila|e|1|si',
    'y al llamado|llamado|e|1|si', 'al que está sentado, no|atendiendo|e|1|no',
    'el casero no toca la fila del inquilino|en_fila|i|5|no', 'el inquilino sí|en_fila|i|6|si',
    'un administrador ajeno, no|en_fila|e|5|no', 'otra clienta, no|en_fila|e|4|no',
    'también con el empleado suspendido|en_fila|s|1|si'
  ] loop
    n:=n+1; c:='sacar · '||split_part(caso,'|',1);
    begin
      insert into turno_cola(negocio_id,perfil_id,cliente_id,servicio_id,estado,tipo_cola,posicion)
      values (case when split_part(caso,'|',3)='i' then ren else neg end, case when split_part(caso,'|',3)='i' then pi else pe end,
              u[3], case when split_part(caso,'|',3)='i' then si else s end, split_part(caso,'|',2), 'digital', 1) returning id into q3;
      update turno_perfiles set suspendido=(split_part(caso,'|',3)='s') where id=pe;
      perform set_config('request.jwt.claims', json_build_object('sub',a[split_part(caso,'|',4)::int],'role','authenticated')::text, true);
      t:='si';
      begin set local role authenticated; perform turno_sacar_de_cola(q3); reset role;
      exception when others then reset role; t:='no ('||sqlerrm||')'; end;
      select count(*) into v from turno_cola where id=q3 and estado='abandonado';
      if left(t,2)=split_part(caso,'|',5) and v=(split_part(caso,'|',5)='si')::int then ok:=ok+1; else fallos:=fallos||E'\n  x '||c||' - '||t; end if;
      delete from turno_cola where id=q3;
    exception when others then reset role; fallos:=fallos||E'\n  x '||c||' - montaje: '||sqlerrm; end;
  end loop;

  raise exception 'LO COBRADO Y LA FILA (128) · % / % % (se revierte)', ok, n, case when fallos='' then ' · TODO VERDE' else fallos end;
end $do$;
