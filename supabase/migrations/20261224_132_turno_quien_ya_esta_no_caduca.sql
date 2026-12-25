-- 132 · QUIEN YA ESTÁ EN EL LOCAL NO CADUCA
--
-- El plazo de llegada es para quien no aparece. Quien dijo «ya llegué» antes de
-- que lo llamaran, o viene de su primer servicio (130), ya está: al llamarlo
-- volvía a correrle el plazo y perdía el turno estando sentado en la barbería.
-- APLICADA el 24 dic y comprobada en producción con las cuentas de prueba.
CREATE OR REPLACE FUNCTION public.turno_expirar_llamados()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_count int;
begin
  update turno_cola set estado = 'expirado'
   where estado = 'llamado' and expira_at is not null and expira_at < now()
     and llego_at is null;   -- quien ya está en el local no caduca
  get diagnostics v_count = row_count;

  update turno_citas c set estado = 'no_confirmada'
    from turno_configuracion_negocio cfg, turno_negocios n
   where cfg.negocio_id = c.negocio_id and n.id = c.negocio_id
     and c.estado = 'creada'
     and (c.fecha + c.hora_inicio) > (now() at time zone coalesce(n.tz, 'America/Santo_Domingo'))
     and ((c.fecha + c.hora_inicio) - (now() at time zone coalesce(n.tz, 'America/Santo_Domingo')))
         < make_interval(hours => cfg.anticipacion_minima_horas);

  v_count := v_count + public.turno_cerrar_olvidados();
  v_count := v_count + public.turno_cerrar_citas_viejas();
  return v_count;
end $function$;
