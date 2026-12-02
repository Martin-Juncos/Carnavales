// Progress of the night's official receipts for the Escribano: one row per frozen obligation
// of the expected-sheets snapshot. Uses the same rule as motivo_bloqueo_cierre_noche: a
// registered relief covers the original obligation, and only an official receipt for the
// snapshot's rule version counts. It never exposes scores.
export async function consultarAvancePlanillas(pool, nocheId) {
  const { rows: [instantanea] } = await pool.query(
    "SELECT id, version_id FROM instantanea_planillas_esperadas WHERE noche_id = $1",
    [nocheId],
  );
  if (!instantanea) return null;

  const { rows } = await pool.query(
    `SELECT d.id, e.nombre AS especialidad, e.orden AS orden_especialidad,
            u.nombre AS jurado, s.asignacion_activa_id IS NOT NULL AS relevo, p.recibida_en
       FROM instantanea_planilla_esperada_detalle d
       JOIN asignacion_jurado original ON original.id = d.asignacion_id
       LEFT JOIN suplentes_asignacion_jurado s ON s.detalle_esperado_id = d.id
       JOIN asignacion_jurado a ON a.id = COALESCE(s.asignacion_activa_id, d.asignacion_id)
       JOIN usuario u ON u.id = a.jurado_id
       JOIN especialidad e ON e.id = original.especialidad_id
       LEFT JOIN planilla_recibida p ON p.asignacion_id = a.id AND p.version_id = $2
      WHERE d.instantanea_id = $1
      ORDER BY e.orden, u.nombre, d.id`,
    [instantanea.id, instantanea.version_id],
  );

  const planillas = rows.map((fila) => ({
    id: fila.id,
    jurado: fila.jurado,
    especialidad: fila.especialidad,
    relevo: fila.relevo,
    recibida: fila.recibida_en !== null,
    recibidaEn: fila.recibida_en ? fila.recibida_en.toISOString() : null,
  }));
  return {
    esperadas: planillas.length,
    recibidas: planillas.filter(({ recibida }) => recibida).length,
    planillas,
  };
}
