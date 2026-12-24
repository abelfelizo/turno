-- ═══════════════════════════════════════════════════════════════════════════
-- 131 · BORRAR LA CUENTA BORRA TAMBIÉN EL CORREO DE ACCESO
-- ═══════════════════════════════════════════════════════════════════════════
--
-- Eliminar la cuenta vaciaba la ficha de Turno, pero el correo seguía en
-- auth.users. Las tiendas piden que se borre de verdad.
-- PENDIENTE: el dueño del producto está revisando qué implica para el otro
-- proyecto que comparte auth.users. No aplicar sin su visto bueno.
CREATE OR REPLACE FUNCTION public.turno_eliminar_cuenta()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_uid uuid := public.turno_uid(); v_auth uuid := auth.uid(); r record; v_de_otro boolean := false;
begin
  if v_uid is null then raise exception 'no autenticado'; end if;
  update turno_membresias set activo = false where usuario_id = v_uid;
  update turno_perfiles set activo = false where usuario_id = v_uid;
  update turno_citas set estado = 'cancelada', cancelada_by = 'cliente'
   where cliente_id = v_uid and estado in ('creada','confirmada','no_confirmada')
     and (fecha + hora_inicio) > public.turno_ahora_en(negocio_id);
  -- Y las que tenía como BARBERO: sus clientes no pueden venir a una silla vacía.
  update turno_citas set estado = 'cancelada', cancelada_by = 'barbero'
   where perfil_id in (select id from turno_perfiles where usuario_id = v_uid)
     and estado in ('creada','confirmada','no_confirmada')
     and (fecha + hora_inicio) > public.turno_ahora_en(negocio_id);
  update turno_cola set estado = 'abandonado'
   where (cliente_id = v_uid or perfil_id in (select id from turno_perfiles where usuario_id = v_uid))
     and estado in ('en_fila','llamado','en_camino','atendiendo');
  delete from turno_push_tokens where usuario_id = v_uid;
  update turno_usuarios
     set nombre = 'Cuenta eliminada', telefono = '', email = null, auth_id = null,
         codigo_barbero = null, foto_url = null, bio = null, especialidad = null,
         instagram = null, whatsapp = null
   where id = v_uid;

  -- LA CUENTA DE ACCESO. La comparte otro proyecto, cuyas tablas se borran EN
  -- CASCADA con ella: si algo que no es de Turno la usa, no se toca. Se mira en
  -- el catálogo y no con nombres escritos, para que una tabla nueva también
  -- cuente. (`auth` son sus propias sesiones: esas sí se van con ella.)
  for r in select c.conrelid::regclass::text as tabla, a.attname as col
             from pg_constraint c
             join pg_class t on t.oid = c.conrelid
             join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
            where c.contype = 'f' and c.confrelid = 'auth.users'::regclass
              and t.relnamespace <> 'auth'::regnamespace
              and t.relname not like 'turno\_%'
  loop
    execute format('select exists(select 1 from %s where %I = $1)', r.tabla, r.col)
      into v_de_otro using v_auth;
    if v_de_otro then return; end if;
  end loop;
  delete from auth.users where id = v_auth;
end $function$;
