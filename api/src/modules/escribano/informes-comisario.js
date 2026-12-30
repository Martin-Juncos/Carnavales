// Solo se proyecta evidencia del desfile. No hay consultas a planillas del Jurado.
export async function informesComisario(pool, edicionId) {
  const { rows } = await pool.query(`
    SELECT d.id, d.noche_id AS "nocheId", n.nombre, d.version, d.generado_en AS "generadoEn",
           d.hash_sha256 AS sha256, d.motivo_rectificacion AS motivo,
           d.contenido->'comisario'->>'nombre' AS autor,
           d.contenido->'pendientes' AS pendientes, d.contenido->'pasadas' AS pasadas,
           d.contenido->'incidentesGenerales' AS "incidentesGenerales",
           ARRAY(SELECT f.firmante FROM firma_documento_comisario f WHERE f.documento_id=d.id) AS referencias
      FROM documento_comisario d JOIN noche n ON n.id=d.noche_id
      JOIN edicion e ON e.id=d.edicion_id
     WHERE d.edicion_id=$1 AND e.retirada_en IS NULL AND d.tipo='INFORME_NOCHE'
     ORDER BY n.orden, d.version DESC`, [edicionId]);
  return rows;
}

// Solo se conocen operaciones recibidas. No se infiere el estado de dispositivos sin red.
export async function avisosInformes(pool, edicionId) {
  const { rows } = await pool.query(`
    SELECT n.nombre, d.version, jsonb_array_length(d.contenido->'pendientes') AS pendientes,
      (SELECT count(*)::int FROM firma_documento_comisario f WHERE f.documento_id=d.id) AS referencias,
      EXISTS (SELECT 1 FROM control_desfile i WHERE i.noche_id=n.id AND i.recibida_en>d.generado_en)
      OR EXISTS (SELECT 1 FROM marca_desfile m JOIN orden_presentacion p ON p.id=m.pasada_id
                  WHERE p.noche_id=n.id AND m.recibida_en>d.generado_en) AS posteriores
    FROM noche n
    LEFT JOIN LATERAL (
      SELECT id, version, contenido, generado_en FROM documento_comisario
       WHERE noche_id=n.id AND tipo='INFORME_NOCHE' ORDER BY version DESC LIMIT 1
    ) d ON true
    WHERE n.edicion_id=$1 AND (d.id IS NOT NULL OR EXISTS (
      SELECT 1 FROM designacion_comisario c WHERE c.noche_id=n.id AND c.revocada_en IS NULL))
    ORDER BY n.orden`, [edicionId]);
  return rows.flatMap(n => {
    if (!n.version) return [`${n.nombre}: falta el informe del Comisario.`];
    const motivos = [];
    if (n.pendientes) motivos.push(`pendientes: ${n.pendientes}`);
    if (n.referencias < 2) motivos.push("faltan referencias de firma");
    if (n.posteriores) motivos.push("hay registros posteriores");
    return motivos.length ? [`${n.nombre} · v${n.version}: ${motivos.join("; ")}.`] : [];
  });
}
