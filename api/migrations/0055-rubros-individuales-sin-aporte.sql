-- Un fijo individual puede ser un premio propio sin aportar al total general.
-- Los fijos generales sí deben sumar; los aleatorios mantienen la regla previa.
ALTER TABLE rubro_version
  DROP CONSTRAINT rubro_modalidad_calculo_valida,
  ADD CONSTRAINT rubro_modalidad_calculo_valida CHECK (
    modalidad_calculo IS NULL OR (
      padre_id IS NULL AND (
        (modalidad_calculo = 'FIJO_GENERAL'
          AND tipo_rubro IS DISTINCT FROM 'ALEATORIO' AND suma_a_comparsa)
        OR (modalidad_calculo = 'FIJO_INDIVIDUAL'
          AND tipo_rubro IS DISTINCT FROM 'ALEATORIO')
        OR (modalidad_calculo = 'ALEATORIO'
          AND tipo_rubro IS NOT DISTINCT FROM 'ALEATORIO' AND NOT suma_a_comparsa)
      )
    )
  );
