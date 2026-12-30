// Solo se puede reutilizar el mismo conjunto de grupos en todas las
// especialidades de Evolución. Un grupo sin clasificar requiere revisión:
// no deducir que sea adulto, infantil o Comisión a partir de su nombre.
export async function coberturaGrupos(client, edicionId, versionId, nocheId = null) {
  const { rows } = await client.query(
    `WITH grupos AS (
       SELECT s.id, s.comparsa_id, c.nombre,
              bool_or(r.codigo = 'mejor_grupo') AS nominado,
              bool_or(r.codigo IN ('grupo_infantil', 'comision_de_frente')) AS otro,
              array_agg(f.especialidad_id) FILTER (
                WHERE r.codigo = 'mejor_grupo' AND NOT f.excluida
                  AND ($3::uuid IS NULL OR n.fila_id IS NOT NULL)
              ) AS asignadas
         FROM sujeto_evaluable s
         JOIN comparsa c ON c.id = s.comparsa_id AND c.activa
         JOIN edicion e ON e.id = s.edicion_id AND e.version_motor = 'GOYA_2027_V2_3'
         LEFT JOIN fila_planilla f ON f.sujeto_id = s.id
         LEFT JOIN rubro_version r ON r.id = f.rubro_version_id AND r.version_id = $2
         LEFT JOIN configuracion_planilla_noche_fila n ON n.fila_id = f.id AND n.noche_id = $3
        WHERE s.edicion_id = $1 AND s.tipo_sujeto = 'GRUPO' AND s.activo
          AND ($3 IS NULL OR EXISTS (
            SELECT 1 FROM orden_presentacion op WHERE op.noche_id = $3
              AND op.comparsa_id = c.id AND op.estado = 'SCHEDULED'
          ))
        GROUP BY s.id, s.comparsa_id, c.nombre
     )
     SELECT g.comparsa_id, g.nombre,
            bool_and(COALESCE(g.nominado AND re.especialidad_id = ANY(g.asignadas), false))
              AND count(DISTINCT re.especialidad_id) = 2 AS completa
       FROM grupos g
       JOIN rubro_version rv ON rv.version_id = $2 AND rv.codigo = 'evolucion_de_grupos'
       JOIN rubro_especialidad re ON re.rubro_version_id = rv.id
      WHERE g.nominado OR NOT COALESCE(g.otro, false)
      GROUP BY g.comparsa_id, g.nombre`,
    [edicionId, versionId, nocheId],
  );
  return {
    completas: rows.filter((r) => r.completa).map((r) => r.comparsa_id),
    bloqueantes: rows.filter((r) => !r.completa).map((r) => ({
      codigo: "cobertura_grupos_incompleta",
      elementoId: r.comparsa_id,
      mensaje: `Revisa Grupos de ${r.nombre}: hay grupos sin clasificar o sin las dos evaluaciones del mismo grupo. Verifica el padrón y la selección de la jornada.`,
      enlace: `/ediciones/${edicionId}/versiones/${versionId}/planilla`,
    })),
  };
}
