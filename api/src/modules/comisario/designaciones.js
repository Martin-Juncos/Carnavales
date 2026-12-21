import express from "express";
import { requerirAdministrador } from "../../http/autorizacion.js";
import { codigosDeIdentificador, validarIdentificadores } from "../../http/identificadores.js";
import { manejarErrores } from "../../http/manejo-errores.js";
import { registrarAuditoria } from "../../shared/auditoria.js";

const candidatos = `FROM usuario u
  JOIN usuario_rol ur ON ur.usuario_id = u.id
  JOIN rol r ON r.id = ur.rol_id AND r.codigo = 'COMISARIO'`;

function validar(datos) {
  const { usuarioId, ayudantes, operationId } = datos;
  if (typeof operationId !== "string" || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(operationId)
      || typeof usuarioId !== "string" || !usuarioId.trim() || usuarioId.includes("\0")
      || !Array.isArray(ayudantes) || ayudantes.length < 3 || ayudantes.length > 50
      // eslint-disable-next-line no-control-regex
      || ayudantes.some(n => typeof n !== "string" || !n.trim() || /[\u0000-\u001f]/.test(n))) return null;
  const nombres = ayudantes.map(n => n.normalize().trim().replace(/\s+/g, " "));
  if (nombres.some(n => n.length > 200)) return null;
  if (new Set(nombres.map(n => n.toLowerCase())).size !== nombres.length) return null;
  return { usuarioId, ayudantes: nombres, operationId: operationId.toLowerCase() };
}

async function designar(pool, { edicionId, nocheId, actorId, usuarioId, ayudantes, operationId }) {
  const client = await pool.connect();
  let confirmada = false;
  try {
    await client.query("BEGIN");
    const jornada = await client.query(
      `SELECT n.id, e.estado AS edicion_estado FROM noche n JOIN edicion e ON e.id = n.edicion_id
        WHERE n.id = $1 AND e.id = $2 AND e.retirada_en IS NULL FOR SHARE OF n, e`, [nocheId, edicionId],
    );
    if (!jornada.rowCount) return { status: 404, error: "noche_inexistente" };
    if (jornada.rows[0].edicion_estado === "CLOSED") return { status: 409, error: "edicion_cerrada" };
    const rol = await client.query(`SELECT 1 ${candidatos} WHERE u.id = $1 FOR SHARE OF ur`, [usuarioId]);
    if (!rol.rowCount) return { status: 422, error: "comisario_invalido" };

    // La PK deduplica reenvíos y el índice parcial arbitra altas simultáneas.
    const valores = [operationId, edicionId, nocheId, usuarioId, ayudantes];
    const alta = await client.query(
      `INSERT INTO designacion_comisario (id, edicion_id, noche_id, usuario_id, ayudantes)
       VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`, valores,
    );
    if (!alta.rowCount) {
      const equivalente = await client.query(
        `SELECT 1 FROM designacion_comisario d JOIN auditoria a ON a.entidad_id = d.id::text
          WHERE d.id=$1 AND d.edicion_id=$2 AND d.noche_id=$3 AND d.usuario_id=$4
            AND d.ayudantes=$5 AND d.revocada_en IS NULL AND a.actor_id=$6
            AND a.edicion_id=d.edicion_id AND a.operacion='comisario_designado'`, [...valores, actorId],
      );
      return equivalente.rowCount ? { status: 200 } : { status: 409, error: "designacion_en_conflicto" };
    }
    await registrarAuditoria(client, { actorId, edicionId, operacion: "comisario_designado",
      entidadTipo: "designacion_comisario", entidadId: operationId });
    await client.query("COMMIT");
    confirmada = true;
    return { status: 201 };
  } finally {
    if (!confirmada) await client.query("ROLLBACK").catch(() => {});
    client.release();
  }
}

// Router independiente para designación administrativa de comisarios.
export function crearRutasAdminComisarios({ pool, obtenerSesion, autenticar = true }) {
  const router = express.Router();
  if (autenticar) {
    router.use(requerirAdministrador({ pool, obtenerSesion }));
  }
  validarIdentificadores(router, codigosDeIdentificador);
  registrarRutasDesignacion(router, pool);
  router.use(manejarErrores);
  return router;
}

// Se registra en el router de ediciones después de requerirAdministrador.
export function registrarRutasDesignacion(router, pool) {
  router.get("/comisarios/contexto", async (_req, res) => {
    const [noches, comisarios] = await Promise.all([
      pool.query(`SELECT n.id, n.nombre, n.tipo, e.id AS "edicionId", e.nombre AS edicion, e.anio,
          CASE WHEN d.id IS NOT NULL THEN json_build_object('nombre', u.nombre, 'ayudantes', d.ayudantes) END AS designacion
        FROM noche n JOIN edicion e ON e.id=n.edicion_id
        LEFT JOIN designacion_comisario d ON d.noche_id=n.id AND d.revocada_en IS NULL
        LEFT JOIN usuario u ON u.id=d.usuario_id
        WHERE e.retirada_en IS NULL ORDER BY e.anio DESC, e.id, n.orden`),
      pool.query(`SELECT u.id, u.nombre, u.correo ${candidatos} ORDER BY u.nombre, u.id`),
    ]);
    res.set("Cache-Control", "no-store").json({ noches: noches.rows, comisarios: comisarios.rows });
  });

  router.post("/:edicionId/noches/:nocheId/comisario", express.json({ limit: "8kb" }), async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (req.body?.confirmar !== true) return res.status(400).json({ error: "confirmacion_requerida" });
    const datos = validar(req.body);
    if (!datos) return res.status(400).json({ error: "designacion_invalida" });
    const { status, error } = await designar(pool, { ...req.params, ...datos, actorId: req.usuario.id });
    res.status(status).json(error ? { error } : { id: datos.operationId });
  });
}
