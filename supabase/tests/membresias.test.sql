-- ─────────────────────────────────────────────────────────────────────────────
-- NADIE SE NOMBRA ADMINISTRADOR · Turno (migración 121)
--
--   · nadie escribe turno_membresias a mano: ni se inserta de dueño, ni se sube
--     de rol, ni se borra, ni reactiva una membresía apagada;
--   · y todo lo que la app hace por sus funciones SIGUE funcionando: crear local,
--     unirse como cliente y como profesional, aprobar, cambiar de modalidad,
--     preferido, sumar local, desvincular y salir.
--
-- Corre con `set local role authenticated`: sin eso RLS ni se evalúa.
-- Termina en RAISE: la transacción se revierte entera y no deja registros.
-- ─────────────────────────────────────────────────────────────────────────────
do $do$
declare
  a uuid[] := array[gen_random_uuid(), gen_random_uuid(), gen_random_uuid()]; -- administradora, barbero, cliente
  u uuid[]; neg uuid; cod text; pb uuid; i int; n int := 0; ok int := 0; fallos text := ''; c text; q text; v int; err text;
begin
  for i in 1..3 loop
    insert into auth.users (id, instance_id, aud, role, email, encrypted_password, created_at, updated_at)
    values (a[i],'00000000-0000-0000-0000-000000000000','authenticated','authenticated','p121_'||a[i]||'@t.test','',now(),now());
  end loop;
  set local role authenticated;

  -- ═══ 1 · las altas de verdad ═══
  c := 'crear local'; n := n+1;
  perform set_config('request.jwt.claims', json_build_object('sub',a[1],'role','authenticated')::text, true);
  begin
    perform turno_crear_negocio(p_nombre_negocio=>'Local 121', p_tipo=>'empleados', p_moneda=>'RD$', p_atiende=>true, p_tipo_servicio=>'barbero', p_nombre_dueno=>'Admin 121', p_telefono=>'8095551210');
    select m.negocio_id, x.codigo_acceso into neg, cod from turno_membresias m join turno_negocios x on x.id=m.negocio_id where m.usuario_id=turno_uid() and m.rol='dueno';
    if cod is not null then ok:=ok+1; else fallos:=fallos||E'\n  x '||c; end if;
  exception when others then fallos:=fallos||E'\n  x '||c||' - '||sqlerrm; end;

  c := 'cliente se une con el código'; n := n+1;
  perform set_config('request.jwt.claims', json_build_object('sub',a[3],'role','authenticated')::text, true);
  begin
    perform turno_unirse_cliente(cod, 'Cliente 121', '8095551212');
    if exists (select 1 from turno_membresias where usuario_id=turno_uid() and negocio_id=neg and rol='cliente') then ok:=ok+1; else fallos:=fallos||E'\n  x '||c; end if;
  exception when others then fallos:=fallos||E'\n  x '||c||' - '||sqlerrm; end;

  c := 'profesional pide entrar'; n := n+1;
  perform set_config('request.jwt.claims', json_build_object('sub',a[2],'role','authenticated')::text, true);
  begin
    perform turno_unirse_profesional(cod, 'barbero', 'empleado', 'Barbero 121', '8095551211');
    reset role; select p.id into pb from turno_perfiles p join turno_usuarios x on x.id=p.usuario_id where x.auth_id=a[2] and p.negocio_id=neg; set local role authenticated;
    if pb is not null then ok:=ok+1; else fallos:=fallos||E'\n  x '||c; end if;
  exception when others then fallos:=fallos||E'\n  x '||c||' - '||sqlerrm; end;
  set local role authenticated;

  -- ═══ 2 · lo que nadie puede ═══
  foreach q in array array[
    'cliente se nombra administrador|3|insert into turno_membresias(usuario_id,negocio_id,rol) values (turno_uid(),%L,''dueno'')',
    'cliente se cambia el rol|3|update turno_membresias set rol=''dueno'' where usuario_id=turno_uid() and %L is not null',
    'empleado se sube a administrador|2|update turno_membresias set rol=''dueno'' where usuario_id=turno_uid() and %L is not null',
    'empleado se pasa a rentado|2|update turno_membresias set rol=''barbero_renta'' where usuario_id=turno_uid() and %L is not null',
    'cliente borra membresías|3|delete from turno_membresias where negocio_id=%L',
    'administradora escribe a mano|1|update turno_membresias set rol=''dueno'' where negocio_id=%L'] loop
    c := split_part(q,'|',1); n := n+1; err := null; v := 0;
    perform set_config('request.jwt.claims', json_build_object('sub',a[split_part(q,'|',2)::int],'role','authenticated')::text, true);
    begin execute format(split_part(q,'|',3), neg); get diagnostics v = row_count; exception when insufficient_privilege then err := sqlstate; end;
    if err = '42501' then ok:=ok+1; else fallos:=fallos||E'\n  x '||c||' - pasó, filas '||v; end if;
  end loop;

  c := 'tras los intentos, el cliente no administra nada'; n := n+1;
  perform set_config('request.jwt.claims', json_build_object('sub',a[3],'role','authenticated')::text, true);
  if not exists (select 1 from turno_negocios_admin()) then ok:=ok+1; else fallos:=fallos||E'\n  x '||c; end if;

  set local role anon; c := 'sin sesión tampoco se escribe'; n := n+1; err := null;
  begin execute format('insert into turno_membresias(usuario_id,negocio_id,rol) values (gen_random_uuid(),%L,''dueno'')', neg); exception when insufficient_privilege then err := sqlstate; end;
  if err='42501' then ok:=ok+1; else fallos:=fallos||E'\n  x '||c; end if;
  set local role authenticated;

  -- ═══ 3 · los cambios de rol legítimos siguen ═══
  foreach q in array array[
    'aprobar al barbero|1|select turno_responder_solicitud(%1$L, true)|exists(select 1 from turno_perfiles where id=%1$L and aprobado)',
    'pasarlo a alquiler|1|select turno_cambiar_modalidad(%1$L, ''barbero_renta'')|exists(select 1 from turno_membresias m join turno_perfiles p on p.usuario_id=m.usuario_id and p.negocio_id=m.negocio_id where p.id=%1$L and m.rol=''barbero_renta'')',
    'cliente marca preferido|3|select turno_marcar_preferido(%2$L, %1$L)|exists(select 1 from turno_membresias where perfil_preferido=%1$L)',
    'desvincular|1|select turno_desvincular_barbero(%1$L)|not exists(select 1 from turno_perfiles where id=%1$L and activo and aprobado)',
    'cliente sale del local|3|select turno_salir_local(%2$L)|not exists(select 1 from turno_membresias where negocio_id=%2$L and rol=''cliente'' and activo)',
    -- Con otra cuenta a propósito: quien SALE y vuelve no se reactiva (fallo anterior a la 121, pendiente).
    'otra persona suma el local|2|select turno_agregar_negocio_cliente(%2$L)|exists(select 1 from turno_membresias where negocio_id=%2$L and rol=''cliente'' and activo)'] loop
    c := split_part(q,'|',1); n := n+1;
    perform set_config('request.jwt.claims', json_build_object('sub',a[split_part(q,'|',2)::int],'role','authenticated')::text, true);
    begin
      execute format(split_part(q,'|',3), pb, neg);
      reset role; execute 'select ('||format(split_part(q,'|',4), pb, neg)||')::int' into v; set local role authenticated;
      if v=1 then ok:=ok+1; else fallos:=fallos||E'\n  x '||c||' - no surtió efecto'; end if;
    exception when others then fallos:=fallos||E'\n  x '||c||' - '||sqlerrm; end;
    set local role authenticated;
  end loop;
  reset role;
  raise exception E'MEMBRESÍAS · % / % %', ok, n, case when ok=n then ' · TODO VERDE (se revierte)' else fallos end;
end $do$;
