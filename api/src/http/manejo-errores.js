import { ErrorDominio } from "../shared/errores.js";

// Un único lugar para traducir los códigos de dominio a estados HTTP. Antes cada
// router tenía su propia tabla, con el riesgo de que el mismo código respondiera
// distinto según la ruta.
export const estadosDeError = {
  // Asignaciones
  campos_invalidos: 400,
  jurado_invalido: 400,
  noche_inexistente: 404,
  especialidad_invalida: 400,
  noche_abierta: 409,
  asignacion_duplicada: 409,
  suplentes_ya_registrados: 409,
  asignacion_con_suplentes: 409,
  reemplazo_requiere_suplencia: 409,
  planilla_abierta_para_editar: 409,
  dispositivo_no_autorizado: 409,
  borrador_traspaso_congelado: 409,
  acuse_traspaso_invalido: 409,
  asignacion_no_encontrada: 404,
  asignacion_no_activa: 409,
  especialidad_sin_planilla: 409,
  planilla_ya_recibida: 409,
  operacion_conflictiva: 409,
  planilla_no_receptiva: 409,
  version_no_coincide: 409,
  puntajes_invalidos: 422,
  filas_avance_invalidas: 422,
  planilla_inexistente: 404,
  // Ediciones, configuración y apertura
  nombre_invalido: 400,
  anio_invalido: 400,
  noches_puntuables_invalidas: 400,
  version_motor_invalida: 400,
  version_plantilla_invalida: 400,
  clave_operacion_invalida: 400,
  version_invalida: 400,
  edicion_inexistente: 404,
  version_inexistente: 404,
  especialidad_inexistente: 404,
  edicion_no_borrable: 409,
  edicion_en_votacion: 409,
  edicion_con_dependencias: 409,
  edicion_retirada: 409,
  edicion_cerrada: 409,
  version_reglas_congelada: 409,
  premiacion_no_admitida: 409,
  limite_noches_competitivas: 409,
  calendario_incompleto_2027: 409,
  clave_reutilizada: 409,
  edicion_ya_abierta: 409,
  noche_ya_abierta: 409,
  apertura_con_bloqueantes: 409,
  version_no_publicada: 409,
  version_no_disponible: 409,
  version_congelada: 409,
  noche_no_editable: 409,
  orden_existente: 409,
  codigo_existente: 409,
  nombre_existente: 409,
  noche_con_dependencias: 409,
  especialidad_con_dependencias: 409,
  padron_congelado: 409,
  // Padrón
  datos_personales_no_permitidos: 400,
  cantidad_integrantes_invalida: 400,
  representacion_invalida: 400,
  sustitucion_invalida: 400,
  participante_inexistente: 404,
  sujeto_inexistente: 404,
  referencia_inexistente: 404,
  integrante_inexistente: 404,
  sustitucion_inexistente: 404,
  comparsa_con_padron: 409,
  comparsa_inactiva: 409,
  participante_ya_en_comparsa: 409,
  con_dependencias: 409,
  sujeto_no_grupo: 409,
  integrante_ya_en_grupo: 409,
  sustitucion_duplicada: 409,
  sustitucion_noche_no_draft: 409,
  sustitucion_solo_persona: 409,
  sustitucion_ya_supervisada: 409,
  sustitucion_titular_no_nominado: 409,
  // Reglamento y planilla
  candidatura_invalida: 400,
  fuente_invalida: 400,
  orden_desfile_invalido: 400,
  categoria_invalida: 400,
  rubro_padre_invalido: 400,
  rubro_inexistente: 404,
  fila_inexistente: 404,
  requisito_inexistente: 404,
  premio_inexistente: 404,
  categoria_inexistente: 404,
  rubro_con_subitems: 409,
  filas_fuera_de_contexto: 409,
  version_no_borrador: 409,
  rubros_fuera_de_contexto: 409,
  rubro_no_nominable: 409,
  rubro_sin_especialidad: 409,
  rubro_premio_derivado: 409,
  sujeto_no_corresponde: 409,
  especialidad_no_corresponde: 409,
  nominados_excedidos: 409,
  nominados_comparsa_excedidos: 409,
  nominaciones_persona_excedidas: 409,
  fila_existente: 409,
  rubro_no_aleatorio: 409,
  solo_manual_se_borra: 409,
  borrador_existente: 409,
  orden_desfile_congelado: 409,
  orden_desfile_fuera_de_contexto: 409,
  orden_desfile_incompleto: 409,
  plantilla_no_vacia: 409,
  publicacion_con_bloqueantes: 409,
  categoria_con_rubros: 409,
  categoria_infantil_con_rubros_incompatibles: 409,
  rubro_con_filas: 409,
  rubro_jerarquia_ciclica: 409,
  // Penalizaciones
  confirmacion_requerida: 400,
  penalizacion_invalida: 422,
  adjuntos_no_permitidos: 400,
  sancion_economica_no_permitida: 400,
  penalizacion_inexistente: 404,
  comparsa_inexistente: 404,
  edicion_no_abierta: 409,
  noche_no_penalizable: 409,
  comparsa_no_programada_en_noche: 409,
  rubro_penalizacion_invalido: 409,
  penalizacion_ya_anulada: 409,
  // Resultados y publicación
  edicion_no_cerrada: 409,
  motor_no_habilitado: 409,
  regla_pendiente_c1: 409,
  regla_pendiente_c3: 409,
  calculo_inexistente: 404,
  empate_inexistente: 404,
  empates_pendientes: 409,
  empate_ya_resuelto: 409,
  resultado_ya_publicado: 409,
  candidato_empate_invalido: 422,
  sin_datos_calculo: 409,
  // Actas oficiales (P6D)
  operation_id_requerido: 400,
  formato_invalido: 400,
  resolucion_coc_invalida: 400,
  sin_permiso: 403,
  acta_inexistente: 404,
  resultado_no_publicado: 409,
  // Actas por jornada
  noche_no_habilitada: 409,
  sin_planillas_recibidas: 409,
  // Invitaciones (administración y aceptación pública)
  cuenta_existente: 409,
  pendiente_existente: 409,
  no_reenviable: 409,
  no_revocable: 409,
  no_encontrada: 404,
  rol_invalido: 400,
  correo_invalido: 400,
  invitacion_invalida: 400,
  datos_invalidos: 422,
  // Roles y usuarios (parametros_invalidos también lo usa el listado de usuarios)
  parametros_invalidos: 400,
  usuario_no_encontrado: 404,
  no_asignado: 404,
  rol_ya_asignado: 409,
  rol_protegido: 409,
  auto_retiro_no_permitido: 409,
  auto_eliminacion_no_permitida: 409,
  usuario_protegido: 409,
  usuario_con_historial: 409,
};

// Errores esperables de Express, como los del parser de JSON, que antes
// respondían HTML con detalles internos.
const respuestasPorTipo = {
  "entity.parse.failed": {
    status: 400,
    error: "campos_invalidos",
    mensaje: "El cuerpo debe ser un JSON válido.",
  },
  "entity.too.large": {
    status: 413,
    error: "cuerpo_demasiado_grande",
    mensaje: "El cuerpo de la petición es demasiado grande.",
  },
};

function esErrorDeDominio(error) {
  return error instanceof ErrorDominio;
}

// Middleware de error: responde siempre JSON controlado. Se monta al final de
// createApp y al final de cada router para que ambos funcionen por separado.
export function manejarErrores(error, request, response, next) {
  // Si ya se enviaron cabeceras no se puede responder de nuevo; Express debe
  // cerrar la conexión con su manejador por defecto.
  if (response.headersSent) {
    next(error);
    return;
  }

  if (esErrorDeDominio(error)) {
    response
      .status(error.status ?? estadosDeError[error.codigo] ?? 400)
      .json({ error: error.codigo, mensaje: error.message, ...(error.detalles ?? {}) });
    return;
  }

  if (error?.code === "23514") {
    if (error.message === "EDICION_RETIRADA") {
      return response.status(409).json({ error: "edicion_retirada", mensaje: "La edición retirada es de solo lectura." });
    }
    if (error.message === "EDICION_CERRADA") {
      return response.status(409).json({
        error: "edicion_cerrada",
        mensaje: "La edición ya cerró su votación y no admite cambios operativos.",
      });
    }
    if (error.message === "EDICION_EN_VOTACION") {
      return response.status(409).json({ error: "edicion_en_votacion", mensaje: "Hay una jornada competitiva en votación." });
    }
    if (error.message === "VERSION_REGLAS_CONGELADA") {
      return response.status(409).json({
        error: "version_reglas_congelada",
        mensaje: "La versión de reglas y motor ya quedó congelada al abrir la edición.",
      });
    }
    if (error.message === "PREMIACION_NO_ADMITIDA") {
      return response.status(409).json({
        error: "premiacion_no_admitida",
        mensaje: "La versión Goya 2027 V2.3 no admite jornadas de premiación.",
      });
    }
    if (error.message === "LIMITE_NOCHES_COMPETITIVAS") {
      return response.status(409).json({
        error: "limite_noches_competitivas",
        mensaje: "La versión Goya 2027 V2.3 admite como máximo 3 jornadas competitivas.",
      });
    }
    if (error.message === "CALENDARIO_INCOMPLETO_2027") {
      return response.status(409).json({
        error: "calendario_incompleto_2027",
        mensaje: "La versión Goya 2027 V2.3 requiere exactamente 3 jornadas competitivas.",
      });
    }
    if (error.message === "RUBRO_PENALIZACION_INVALIDO") {
      return response.status(409).json({
        error: "rubro_penalizacion_invalido",
        mensaje: "El rubro no corresponde a un rubro evaluable del reglamento vigente.",
      });
    }
    if (error.message === "NO_PRESENTADO_NO_PERMITIDO") {
      return response.status(422).json({
        error: "puntajes_invalidos",
        mensaje: "Uno o más rubros no admiten «No se presentó».",
      });
    }
    if (error.message === "RETIRO_REQUIERE_ADMINISTRADOR"
      || error.message === "ELIMINACION_REQUIERE_ADMINISTRADOR"
      || error.message === "SUSTITUCION_REQUIERE_ADMINISTRADOR"
      || error.message === "SUSTITUCION_REQUIERE_ESCRIBANO"
      || error.message === "RESOLUCION_COC_REQUIERE_ESCRIBANO"
      || error.message === "PENALIZACION_REQUIERE_ESCRIBANO"
      || error.message === "SUSPENSION_REQUIERE_ESCRIBANO"
      || error.message === "RESULTADO_REQUIERE_ESCRIBANO"
      || error.message === "ACTA_REQUIERE_ESCRIBANO"
      || error.message === "ACTA_JORNADA_REQUIERE_ESCRIBANO") {
      return response.status(403).json({ error: "sin_permiso" });
    }
  }

  const respuesta = respuestasPorTipo[error?.type];
  if (respuesta) {
    response.status(respuesta.status).json({ error: respuesta.error, mensaje: respuesta.mensaje });
    return;
  }

  // No se registra el mensaje: los errores de PostgreSQL pueden incluir SQL o
  // datos personales. Tampoco la ruta: podría contener un token. El método es
  // la única información de la petición que nunca es una credencial.
  console.error(`[error] ${request.method}: fallo no manejado`);
  response.status(500).json({ error: "error_interno", mensaje: "No se pudo completar la operación." });
}
