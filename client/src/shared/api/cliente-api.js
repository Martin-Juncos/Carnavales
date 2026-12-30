// Cliente HTTP de la API de autenticación. Usa fetch inyectable para poder probarlo sin red.
// Las cookies de sesión viajan solas porque el cliente y la API comparten origen.

import { crearLlamador, crearSenalConTimeout, leerJson } from "./http.js";

function rutaControles(nocheId, pasadaId) {
  const pasada = pasadaId ? `/pasadas/${encodeURIComponent(pasadaId)}` : "";
  return `/api/comisario/noches/${encodeURIComponent(nocheId)}${pasada}/controles`;
}

// Planilla por pasada o informe nocturno; sin pasada, la ruta apunta a la jornada completa.
function rutaDocumentos(nocheId, pasadaId, sufijo = "") {
  const pasada = pasadaId ? `/pasadas/${encodeURIComponent(pasadaId)}` : "";
  return `/api/comisario/noches/${encodeURIComponent(nocheId)}${pasada}/documentos${sufijo}`;
}

// Documento ya emitido: detalle, descarga, verificación y firmas.
function rutaDocumento(nocheId, documentoId, sufijo = "") {
  return `/api/comisario/noches/${encodeURIComponent(nocheId)}`
    + `/documentos/${encodeURIComponent(documentoId)}${sufijo}`;
}

// Extrae el nombre de archivo de Content-Disposition sin interpretar otros encabezados.
function nombreDeContentDisposition(valor) {
  const coincidencia = /filename="?([^";]+)"?/i.exec(valor ?? "");
  return coincidencia?.[1] ?? null;
}

// Crea un cliente con las operaciones de acceso. Cada método devuelve { ok, status, cuerpo }.
export function crearClienteApi(fetchImpl = globalThis.fetch) {
  // Envía una petición JSON (POST por defecto) y normaliza la respuesta.
  const llamar = crearLlamador(fetchImpl, { metodoPorDefecto: "POST" });

  // Descarga binaria con cookies del mismo origen. Devuelve el blob y el nombre de archivo;
  // nunca incluye credenciales, tokens ni secretos en el valor devuelto.
  const llamarBinario = async (ruta, { metodo = "GET", cuerpo, signal, timeoutMs = 45_000 } = {}) => {
    const opciones = {
      method: metodo,
      credentials: "same-origin",
      cache: "no-store",
    };
    if (cuerpo !== undefined) {
      opciones.headers = { "Content-Type": "application/json" };
      opciones.body = JSON.stringify(cuerpo);
    }
    const peticion = Number.isFinite(timeoutMs) && timeoutMs > 0
      ? crearSenalConTimeout(signal, timeoutMs)
      : null;
    if (peticion) {
      opciones.signal = peticion.signal;
    } else if (signal) {
      opciones.signal = signal;
    }
    try {
      const respuesta = await fetchImpl(ruta, opciones);
      if (!respuesta.ok) {
        return { ok: false, status: respuesta.status, cuerpo: await leerJson(respuesta) };
      }
      return {
        ok: true,
        status: respuesta.status,
        cuerpo: {
          blob: await respuesta.blob(),
          nombreArchivo: nombreDeContentDisposition(respuesta.headers.get("content-disposition")),
        },
      };
    } finally {
      peticion?.limpiar();
    }
  };

  return {
    // Paso 1: correo y contraseña. Si la contraseña es correcta, la API pide el segundo factor.
    iniciarSesion: (email, password) => llamar("/api/auth/sign-in/email", { cuerpo: { email, password } }),
    // Envía (o reenvía) el código OTP al correo de la cuenta.
    pedirCodigo: () => llamar("/api/auth/two-factor/send-otp", { cuerpo: {} }),
    // Paso 2: verifica el código. Si es correcto, la API deja la cookie de sesión.
    verificarCodigo: (code) => llamar("/api/auth/two-factor/verify-otp", { cuerpo: { code } }),
    // Datos de la sesión actual (GET). Sin sesión, la API responde sin usuario.
    obtenerSesion: () => llamar("/api/auth/get-session", { metodo: "GET" }),
    // Acepta una invitación (ruta pública): crea la cuenta con el token del enlace.
    aceptarInvitacion: (token, nombre, contrasena) =>
      llamar("/api/invitaciones/aceptar", { cuerpo: { token, nombre, contrasena } }),
    // Consulta los datos públicos de una invitación pendiente (POST, sin consumir ni exponer el token en URLs).
    consultarInvitacion: (token) =>
      llamar("/api/invitaciones/consultar", { cuerpo: { token }, cache: "no-store" }),
    // Listado administrativo de ediciones (GET), de la más reciente a la más antigua.
    listarEdiciones: () => llamar("/api/admin/ediciones", { metodo: "GET" }),
    // Crea una edición vacía con nombre (año u opciones de versión opcionales).
    crearEdicion: (nombre, anioOOpciones) => {
      const opciones = anioOOpciones && typeof anioOOpciones === "object"
        ? anioOOpciones
        : { anio: anioOOpciones };
      return llamar("/api/admin/ediciones", {
        cuerpo: {
          nombre,
          ...(opciones.anio !== undefined && opciones.anio !== null && opciones.anio !== "" ? { anio: opciones.anio } : {}),
          ...(opciones.versionMotor ? { versionMotor: opciones.versionMotor } : {}),
          ...(opciones.versionPlantilla ? { versionPlantilla: opciones.versionPlantilla } : {}),
        },
      });
    },
    actualizarEdicion: (id, cuerpo) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(id)}`, {
        metodo: "PATCH", cuerpo,
      }),
    retirarEdicion: (id) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(id)}/retiro`, {
        cuerpo: { confirmar: true },
      }),
    abrirEdicion: (id, claveOperacion) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(id)}/apertura`, {
        cuerpo: { claveOperacion },
      }),
    eliminarEdicion: (id) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(id)}`, {
        metodo: "DELETE", cuerpo: { confirmar: true },
      }),
    listarVersionesEdicion: (id, signal) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(id)}/versiones`, { metodo: "GET", cache: "no-store", signal }),
    crearVersionDesdePublicada: (id, fuenteVersionId) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(id)}/versiones`, { cuerpo: { fuenteVersionId } }),
    listarNochesEdicion: (id, signal) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(id)}/noches`, { metodo: "GET", cache: "no-store", signal }),
    crearNocheEdicion: (id, cuerpo) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(id)}/noches`, { cuerpo }),
    actualizarNocheEdicion: (id, nocheId, cuerpo) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(id)}/noches/${encodeURIComponent(nocheId)}`, {
        metodo: "PATCH", cuerpo,
      }),
    eliminarNocheEdicion: (id, nocheId) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(id)}/noches/${encodeURIComponent(nocheId)}`, {
        metodo: "DELETE",
      }),
    abrirNoche: (id, nocheId, claveOperacion, opciones = {}) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(id)}/noches/${encodeURIComponent(nocheId)}/apertura`, {
        cuerpo: opciones?.versionId
          ? { claveOperacion, versionId: opciones.versionId }
          : { claveOperacion },
      }),
    listarEspecialidadesEdicion: (id, signal) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(id)}/especialidades`, { metodo: "GET", cache: "no-store", signal }),
    crearEspecialidadEdicion: (id, cuerpo) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(id)}/especialidades`, { cuerpo }),
    actualizarEspecialidadEdicion: (id, especialidadId, cuerpo) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(id)}/especialidades/${encodeURIComponent(especialidadId)}`, {
        metodo: "PATCH", cuerpo,
      }),
    eliminarEspecialidadEdicion: (id, especialidadId) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(id)}/especialidades/${encodeURIComponent(especialidadId)}`, {
        metodo: "DELETE",
      }),
    // Reglamento en borrador
    // Aplica la plantilla Goya precargada sobre una versión en borrador. Idempotente: si ya estaba
    // aplicada, la API responde aplicada: false con razon: "ya_aplicada" y no escribe nada.
    aplicarPlantillaGoya: (edicionId, versionId) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/versiones/${encodeURIComponent(versionId)}/plantilla-goya`, {
        cuerpo: {},
      }),
    listarCategoriasRubro: (edicionId, versionId, signal) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/versiones/${encodeURIComponent(versionId)}/categorias`, {
        metodo: "GET", cache: "no-store", signal,
      }),
    crearCategoriaRubro: (edicionId, versionId, cuerpo) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/versiones/${encodeURIComponent(versionId)}/categorias`, {
        cuerpo,
      }),
    eliminarCategoriaRubro: (edicionId, versionId, categoriaId) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/versiones/${encodeURIComponent(versionId)}/categorias/${encodeURIComponent(categoriaId)}`, {
        metodo: "DELETE",
      }),
    listarRubros: (edicionId, versionId, signal) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/versiones/${encodeURIComponent(versionId)}/rubros`, {
        metodo: "GET", cache: "no-store", signal,
      }),
    crearRubro: (edicionId, versionId, cuerpo) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/versiones/${encodeURIComponent(versionId)}/rubros`, {
        cuerpo,
      }),
    actualizarRubro: (edicionId, versionId, rubroId, cuerpo) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/versiones/${encodeURIComponent(versionId)}/rubros/${encodeURIComponent(rubroId)}`, {
        metodo: "PATCH", cuerpo,
      }),
    eliminarRubro: (edicionId, versionId, rubroId) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/versiones/${encodeURIComponent(versionId)}/rubros/${encodeURIComponent(rubroId)}`, {
        metodo: "DELETE",
      }),
    reordenarRubros: (edicionId, versionId, items) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/versiones/${encodeURIComponent(versionId)}/rubros/orden`, {
        metodo: "PUT", cuerpo: { items },
      }),
    asignarEspecialidadesRubro: (edicionId, versionId, rubroId, especialidadIds) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/versiones/${encodeURIComponent(versionId)}/rubros/${encodeURIComponent(rubroId)}/especialidades`, {
        metodo: "PUT", cuerpo: { especialidadIds },
      }),
    obtenerEscala: (edicionId, versionId, signal) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/versiones/${encodeURIComponent(versionId)}/escala`, {
        metodo: "GET", cache: "no-store", signal,
      }),
    guardarEscala: (edicionId, versionId, minimo, maximo) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/versiones/${encodeURIComponent(versionId)}/escala`, {
        metodo: "PUT", cuerpo: { minimo, maximo },
      }),
    // Padrón y orden de salida
    listarComparsas: (edicionId, signal) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/comparsas`, { metodo: "GET", cache: "no-store", signal }),
    crearComparsa: (edicionId, cuerpo) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/comparsas`, { cuerpo }),
    actualizarComparsa: (edicionId, comparsaId, cuerpo) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/comparsas/${encodeURIComponent(comparsaId)}`, {
        metodo: "PATCH", cuerpo,
      }),
    eliminarComparsa: (edicionId, comparsaId) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/comparsas/${encodeURIComponent(comparsaId)}`, {
        metodo: "DELETE",
      }),
    listarSustitucionesAdmin: (id, signal) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(id)}/sustituciones`, { metodo: "GET", cache: "no-store", signal }),
    registrarSustitucion: (id, cuerpo) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(id)}/sustituciones`, { cuerpo }),
    listarParticipantes: (edicionId, opciones) => {
      const signal = opciones instanceof AbortSignal ? opciones : opciones?.signal;
      const comparsaId = !(opciones instanceof AbortSignal) ? opciones?.comparsaId : undefined;
      const consulta = comparsaId ? `?comparsaId=${encodeURIComponent(comparsaId)}` : "";
      return llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/participantes${consulta}`, {
        metodo: "GET",
        cache: "no-store",
        signal,
      });
    },
    crearParticipante: (edicionId, cuerpo) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/participantes`, { cuerpo }),
    actualizarParticipante: (edicionId, participanteId, cuerpo) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/participantes/${encodeURIComponent(participanteId)}`, {
        metodo: "PATCH", cuerpo,
      }),
    listarSujetosComparsa: (edicionId, comparsaId, signal) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/comparsas/${encodeURIComponent(comparsaId)}/sujetos`, {
        metodo: "GET", cache: "no-store", signal,
      }),
    crearSujetoComparsa: (edicionId, comparsaId, cuerpo) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/comparsas/${encodeURIComponent(comparsaId)}/sujetos`, {
        cuerpo,
      }),
    actualizarSujeto: (edicionId, sujetoId, cuerpo) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/sujetos/${encodeURIComponent(sujetoId)}`, {
        metodo: "PATCH", cuerpo,
      }),
    listarIntegrantesGrupo: (edicionId, sujetoId, signal) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/sujetos/${encodeURIComponent(sujetoId)}/integrantes`, {
        metodo: "GET", cache: "no-store", signal,
      }),
    agregarIntegranteGrupo: (edicionId, sujetoId, participanteId) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/sujetos/${encodeURIComponent(sujetoId)}/integrantes`, {
        cuerpo: { participanteId },
      }),
    quitarIntegranteGrupo: (edicionId, sujetoId, participanteId) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/sujetos/${encodeURIComponent(sujetoId)}/integrantes/${encodeURIComponent(participanteId)}`, {
        metodo: "DELETE",
      }),
    eliminarSujeto: (edicionId, sujetoId) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/sujetos/${encodeURIComponent(sujetoId)}`, {
        metodo: "DELETE",
      }),
    obtenerOrdenNoche: (edicionId, nocheId, signal) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/noches/${encodeURIComponent(nocheId)}/orden`, {
        metodo: "GET", cache: "no-store", signal,
      }),
    guardarOrdenNoche: (edicionId, nocheId, items) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/noches/${encodeURIComponent(nocheId)}/orden`, {
        metodo: "PUT", cuerpo: { items },
      }),
    // Planilla base, checklist, vista previa y publicación
    guardarParticipacion: (edicionId, versionId, cuerpo) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/versiones/${encodeURIComponent(versionId)}/participacion`, {
        metodo: "PUT", cuerpo,
      }),
    registrarCandidatura: (edicionId, versionId, comparsaId, cuerpo) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/versiones/${encodeURIComponent(versionId)}/comparsas/${encodeURIComponent(comparsaId)}/candidaturas`, {
        metodo: "POST", cuerpo,
      }),
    obtenerOrdenDesfileComparsa: (edicionId, versionId, comparsaId, signal) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/versiones/${encodeURIComponent(versionId)}/comparsas/${encodeURIComponent(comparsaId)}/orden-desfile`, {
        metodo: "GET", cache: "no-store", signal,
      }),
    guardarOrdenDesfileComparsa: (edicionId, versionId, comparsaId, carga) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/versiones/${encodeURIComponent(versionId)}/comparsas/${encodeURIComponent(comparsaId)}/orden-desfile`, {
        metodo: "PUT",
        cuerpo: Array.isArray(carga) ? { items: carga } : carga,
      }),
    obtenerDiagnosticoReglamentario: (edicionId, signal) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/diagnostico-reglamentario`, {
        metodo: "GET", cache: "no-store", signal,
      }),
    listarPlanillaVersion: (edicionId, versionId, signal) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/versiones/${encodeURIComponent(versionId)}/planilla`, {
        metodo: "GET", cache: "no-store", signal,
      }),
    generarPlanillaVersion: (edicionId, versionId) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/versiones/${encodeURIComponent(versionId)}/planilla/generar`, {
        cuerpo: {},
      }),
    nominarEnRubro: (edicionId, versionId, rubroId, cuerpo) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/versiones/${encodeURIComponent(versionId)}/rubros/${encodeURIComponent(rubroId)}/nominaciones`, {
        cuerpo,
      }),
    actualizarFilaPlanilla: (edicionId, versionId, filaId, cuerpo) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/versiones/${encodeURIComponent(versionId)}/planilla/${encodeURIComponent(filaId)}`, {
        metodo: "PATCH", cuerpo,
      }),
    eliminarFilaPlanilla: (edicionId, versionId, filaId) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/versiones/${encodeURIComponent(versionId)}/planilla/${encodeURIComponent(filaId)}`, {
        metodo: "DELETE",
      }),
    obtenerChecklistPublicacion: (edicionId, versionId, signal) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/versiones/${encodeURIComponent(versionId)}/checklist-publicacion`, {
        metodo: "GET", cache: "no-store", signal,
      }),
    obtenerVistaPreviaVersion: (edicionId, versionId, signal) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/versiones/${encodeURIComponent(versionId)}/vista-previa`, {
        metodo: "GET", cache: "no-store", signal,
      }),
    publicarVersion: (edicionId, versionId) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/versiones/${encodeURIComponent(versionId)}/publicar`, {
        cuerpo: {},
      }),
    // Listado administrativo de usuarios (GET). La búsqueda se omite si está vacía.
    listarUsuarios: ({ pagina, limite, buscar }) => {
      const params = new URLSearchParams({ pagina: String(pagina), limite: String(limite) });
      if (buscar?.trim()) params.set("buscar", buscar.trim());
      return llamar(`/api/admin/usuarios?${params}`, { metodo: "GET" });
    },
    // Listado administrativo de invitaciones (GET), con filtros opcionales por estado y correo.
    listarInvitaciones: ({ pagina, limite, estado, correo }) => {
      const params = new URLSearchParams({ pagina: String(pagina), limite: String(limite) });
      if (estado) params.set("estado", estado);
      if (correo?.trim()) params.set("correo", correo.trim());
      return llamar(`/api/admin/invitaciones?${params}`, { metodo: "GET" });
    },
    // Crea una invitación con un rol inicial. La API envía el enlace por el canal configurado.
    crearInvitacion: (correo, rol) => llamar("/api/admin/invitaciones", { cuerpo: { correo, rol } }),
    // Reenvía una invitación pendiente o vencida (invalida el enlace anterior).
    reenviarInvitacion: (id) => llamar(`/api/admin/invitaciones/${encodeURIComponent(id)}/reenviar`, { cuerpo: {} }),
    // Revoca una invitación pendiente.
    revocarInvitacion: (id) => llamar(`/api/admin/invitaciones/${encodeURIComponent(id)}/revocar`, { cuerpo: {} }),
    // Asigna un rol a un usuario (de a uno).
    asignarRol: (usuarioId, codigo) =>
      llamar(`/api/admin/usuarios/${encodeURIComponent(usuarioId)}/roles/${encodeURIComponent(codigo)}`, { cuerpo: {} }),
    // Quita un rol a un usuario.
    retirarRol: (usuarioId, codigo) =>
      llamar(`/api/admin/usuarios/${encodeURIComponent(usuarioId)}/roles/${encodeURIComponent(codigo)}`, { metodo: "DELETE" }),
    // Elimina la cuenta de un usuario (y sus sesiones, segundo factor y asignaciones).
    eliminarUsuario: (usuarioId) =>
      llamar(`/api/admin/usuarios/${encodeURIComponent(usuarioId)}`, { metodo: "DELETE" }),
    // Catálogo y cobertura de asignaciones de jurado. Todas exigen ADMINISTRADOR;
    // la identidad del actor se deriva de la sesión, nunca de estos argumentos.
    listarAsignaciones: () => llamar("/api/admin/asignaciones", { metodo: "GET" }),
    contextoComisarios: () => llamar("/api/admin/ediciones/comisarios/contexto", { metodo: "GET", cache: "no-store" }),
    designarComisario: (edicionId, nocheId, cuerpo) =>
      llamar(`/api/admin/ediciones/${encodeURIComponent(edicionId)}/noches/${encodeURIComponent(nocheId)}/comisario`, { cuerpo }),
    listarJurados: () => llamar("/api/admin/jurados", { metodo: "GET" }),
    listarNoches: () => llamar("/api/admin/noches", { metodo: "GET" }),
    listarEspecialidades: () => llamar("/api/admin/especialidades", { metodo: "GET" }),
    crearAsignacion: (juradoId, nocheId, especialidadId) =>
      llamar("/api/admin/asignaciones", { cuerpo: { juradoId, nocheId, especialidadId } }),
    revocarAsignacion: (id) => llamar(`/api/admin/asignaciones/${encodeURIComponent(id)}`, { metodo: "DELETE" }),
    registrarSuplentes: (id, suplenteIds) =>
      llamar(`/api/admin/asignaciones/${encodeURIComponent(id)}/suplentes`, { cuerpo: { suplenteIds } }),
    activarSuplente: (id, juradoId) =>
      llamar(`/api/admin/asignaciones/${encodeURIComponent(id)}/activar-suplente`, { cuerpo: { juradoId } }),
    reemplazarAsignacion: (id, juradoId, especialidadId) =>
      llamar(`/api/admin/asignaciones/${encodeURIComponent(id)}`, {
        metodo: "PATCH",
        cuerpo: { juradoId, especialidadId },
      }),
    // Roles propios de la persona con sesión (GET). Sirven para el selector de rol.
    obtenerMisRoles: () => llamar("/api/mi-cuenta/roles", { metodo: "GET" }),
    listarNochesComisario: () => llamar("/api/comisario/noches", { metodo: "GET", cache: "no-store" }),
    consultarControles: (nocheId, pasadaId) =>
      llamar(rutaControles(nocheId, pasadaId), { metodo: "GET", cache: "no-store" }),
    registrarControl: (nocheId, pasadaId, cuerpo) =>
      llamar(rutaControles(nocheId, pasadaId), { cuerpo, cache: "no-store" }),
    obtenerNocheComisario: (nocheId) =>
      llamar(`/api/comisario/noches/${encodeURIComponent(nocheId)}`, { metodo: "GET", cache: "no-store" }),
    consultarMarcas: (nocheId, pasadaId) =>
      llamar(`/api/comisario/noches/${encodeURIComponent(nocheId)}/pasadas/${encodeURIComponent(pasadaId)}/marcas`,
        { metodo: "GET", cache: "no-store" }),
    registrarMarca: (nocheId, pasadaId, cuerpo) =>
      llamar(`/api/comisario/noches/${encodeURIComponent(nocheId)}/pasadas/${encodeURIComponent(pasadaId)}/marcas`,
        { cuerpo, cache: "no-store" }),
    listarDocumentosComisario: (nocheId, pasadaId = null, signal) =>
      llamar(rutaDocumentos(nocheId, pasadaId), { metodo: "GET", cache: "no-store", signal }),
    emitirDocumentoComisario: (nocheId, pasadaId, cuerpo) =>
      llamar(rutaDocumentos(nocheId, pasadaId), { cuerpo, cache: "no-store" }),
    obtenerDocumentoComisario: (nocheId, documentoId) =>
      llamar(rutaDocumento(nocheId, documentoId), { metodo: "GET", cache: "no-store" }),
    descargarDocumentoComisario: (nocheId, documentoId) =>
      llamarBinario(rutaDocumento(nocheId, documentoId, "/descargar")),
    verificarDocumentoComisario: (nocheId, documentoId) =>
      llamar(rutaDocumento(nocheId, documentoId, "/verificar"), { metodo: "GET", cache: "no-store" }),
    registrarFirmaDocumentoComisario: (nocheId, documentoId, cuerpo) =>
      llamar(rutaDocumento(nocheId, documentoId, "/firmas"), { cuerpo, cache: "no-store" }),
    listarContextosJurado: () => llamar("/api/jurado/contextos", { metodo: "GET", cache: "no-store" }),
    obtenerOrdenPasadaJurado: (nocheId) =>
      llamar(`/api/jurado/orden-pasada/${encodeURIComponent(nocheId)}`, { metodo: "GET", cache: "no-store" }),
    obtenerReglamentoJurado: (edicionId) =>
      llamar(`/api/jurado/reglamento/${encodeURIComponent(edicionId)}`, { metodo: "GET", cache: "no-store" }),
    reportarProblemaJurado: (cuerpo) =>
      llamar("/api/jurado/reportes-problema", { cuerpo, cache: "no-store" }),
    listarNochesEscribano: () => llamar("/api/escribano/noches", { metodo: "GET", cache: "no-store" }),
    consultarCierreNoche: (edicionId, nocheId) =>
      llamar(`/api/escribano/ediciones/${encodeURIComponent(edicionId)}/noches/${encodeURIComponent(nocheId)}/cierre`,
        { metodo: "GET", cache: "no-store" }),
    consultarSupervisionNoche: (edicionId, nocheId, signal) =>
      llamar(`/api/escribano/ediciones/${encodeURIComponent(edicionId)}/noches/${encodeURIComponent(nocheId)}/supervision`,
        { metodo: "GET", cache: "no-store", signal }),
    verificarCustodiaPlanilla: (edicionId, nocheId, planillaId) =>
      llamar(
        `/api/escribano/ediciones/${encodeURIComponent(edicionId)}/noches/${encodeURIComponent(nocheId)}/planillas/${encodeURIComponent(planillaId)}/verificar`,
        { metodo: "GET", cache: "no-store" },
      ),
    listarActasJornada: (edicionId, nocheId, signal) =>
      llamar(
        `/api/escribano/ediciones/${encodeURIComponent(edicionId)}/noches/${encodeURIComponent(nocheId)}/actas`,
        { metodo: "GET", cache: "no-store", signal },
      ),
    emitirActaPlanillaJornada: (edicionId, nocheId, planillaId, operationId) =>
      llamar(
        `/api/escribano/ediciones/${encodeURIComponent(edicionId)}/noches/${encodeURIComponent(nocheId)}/planillas/${encodeURIComponent(planillaId)}/actas`,
        { cache: "no-store", cuerpo: { operationId, confirmar: true } },
      ),
    descargarActaJornada: (edicionId, nocheId, actaId) =>
      llamarBinario(
        `/api/escribano/ediciones/${encodeURIComponent(edicionId)}/noches/${encodeURIComponent(nocheId)}/actas/${encodeURIComponent(actaId)}/descargar`,
      ),
    verificarActaJornada: (edicionId, nocheId, actaId) =>
      llamar(
        `/api/escribano/ediciones/${encodeURIComponent(edicionId)}/noches/${encodeURIComponent(nocheId)}/actas/${encodeURIComponent(actaId)}/verificar`,
        { metodo: "GET", cache: "no-store" },
      ),
    descargarLoteActasJornada: (edicionId, nocheId) =>
      llamarBinario(
        `/api/escribano/ediciones/${encodeURIComponent(edicionId)}/noches/${encodeURIComponent(nocheId)}/actas/lote`,
        { metodo: "POST", cuerpo: { confirmar: true } },
      ),
    descargarResumenNocturno: (edicionId, nocheId) =>
      llamarBinario(
        `/api/escribano/ediciones/${encodeURIComponent(edicionId)}/noches/${encodeURIComponent(nocheId)}/resumen/descargar`,
      ),
    cerrarNoche: (edicionId, nocheId) =>
      llamar(`/api/escribano/ediciones/${encodeURIComponent(edicionId)}/noches/${encodeURIComponent(nocheId)}/cierre`,
        { cache: "no-store", cuerpo: { confirmar: true } }),
    abrirEdicionEscribano: (edicionId, claveOperacion) =>
      llamar(`/api/escribano/ediciones/${encodeURIComponent(edicionId)}/apertura`,
        { cache: "no-store", cuerpo: { confirmar: true, claveOperacion } }),
    abrirNocheEscribano: (edicionId, nocheId, claveOperacion) =>
      llamar(`/api/escribano/ediciones/${encodeURIComponent(edicionId)}/noches/${encodeURIComponent(nocheId)}/apertura`,
        { cache: "no-store", cuerpo: { confirmar: true, claveOperacion } }),
    suspenderNoche: (edicionId, nocheId, cuerpo) =>
      llamar(`/api/escribano/ediciones/${encodeURIComponent(edicionId)}/noches/${encodeURIComponent(nocheId)}/suspender`,
        { cache: "no-store", cuerpo: { ...cuerpo, confirmar: true } }),
    listarEdicionesEscribano: () => llamar("/api/escribano/ediciones", { metodo: "GET", cache: "no-store" }),
    consultarCierreTotal: (edicionId) =>
      llamar(`/api/escribano/ediciones/${encodeURIComponent(edicionId)}/cierre`, { metodo: "GET", cache: "no-store" }),
    cerrarVotacionTotal: (edicionId) =>
      llamar(`/api/escribano/ediciones/${encodeURIComponent(edicionId)}/cierre`,
        { cache: "no-store", cuerpo: { confirmar: true } }),
    obtenerContextoPenalizaciones: (edicionId) =>
      llamar(`/api/escribano/ediciones/${encodeURIComponent(edicionId)}/penalizaciones/contexto`,
        { metodo: "GET", cache: "no-store" }),
    consultarIncidenciasDesfile: (edicionId) =>
      llamar(`/api/escribano/ediciones/${encodeURIComponent(edicionId)}/incidencias-desfile`,
        { metodo: "GET", cache: "no-store" }),
    listarSustitucionesEscribano: (edicionId) =>
      llamar(`/api/escribano/ediciones/${encodeURIComponent(edicionId)}/sustituciones`,
        { metodo: "GET", cache: "no-store" }),
    supervisarSustitucion: (edicionId, sustitucionId, cuerpo = {}) =>
      llamar(`/api/escribano/ediciones/${encodeURIComponent(edicionId)}/sustituciones/${encodeURIComponent(sustitucionId)}/supervisar`,
        { cache: "no-store", cuerpo: { ...cuerpo, confirmar: true } }),
    listarIncidenciasAsistencia: (edicionId) =>
      llamar(`/api/escribano/ediciones/${encodeURIComponent(edicionId)}/incidencias-asistencia`,
        { metodo: "GET", cache: "no-store" }),
    resolverIncidenciaAsistencia: (edicionId, incidenciaId, cuerpo) =>
      llamar(`/api/escribano/ediciones/${encodeURIComponent(edicionId)}/incidencias-asistencia/${encodeURIComponent(incidenciaId)}/resolver`,
        { cache: "no-store", cuerpo: { ...cuerpo, confirmar: true } }),
    listarResolucionesCoc: (edicionId) =>
      llamar(`/api/escribano/ediciones/${encodeURIComponent(edicionId)}/resoluciones-coc`,
        { metodo: "GET", cache: "no-store" }),
    registrarResolucionCoc: (edicionId, cuerpo) =>
      llamar(`/api/escribano/ediciones/${encodeURIComponent(edicionId)}/resoluciones-coc`,
        { cache: "no-store", cuerpo: { ...cuerpo, confirmar: true } }),
    listarPenalizaciones: (edicionId) =>
      llamar(`/api/escribano/ediciones/${encodeURIComponent(edicionId)}/penalizaciones`,
        { metodo: "GET", cache: "no-store" }),
    registrarPenalizacion: (edicionId, cuerpo) =>
      llamar(`/api/escribano/ediciones/${encodeURIComponent(edicionId)}/penalizaciones`,
        { cache: "no-store", cuerpo: { ...cuerpo, confirmar: true } }),
    anularPenalizacion: (edicionId, penalizacionId, cuerpo) =>
      llamar(
        `/api/escribano/ediciones/${encodeURIComponent(edicionId)}/penalizaciones/${encodeURIComponent(penalizacionId)}/anular`,
        { cache: "no-store", cuerpo: { ...cuerpo, confirmar: true } },
      ),
    obtenerResultadosEdicion: (edicionId, calculoId) => {
      const qs = calculoId ? `?calculoId=${encodeURIComponent(calculoId)}` : "";
      return llamar(`/api/resultados/ediciones/${encodeURIComponent(edicionId)}${qs}`, { metodo: "GET", cache: "no-store" });
    },
    simularResultados: (edicionId) =>
      llamar(`/api/resultados/ediciones/${encodeURIComponent(edicionId)}/simulaciones`, { cache: "no-store", cuerpo: {} }),
    obtenerPuntajesDetallados: (edicionId) =>
      llamar(`/api/resultados/ediciones/${encodeURIComponent(edicionId)}/puntajes`, { metodo: "GET", cache: "no-store" }),
    obtenerPremiacionEdicion: (edicionId, calculoId) => {
      const qs = calculoId ? `?calculoId=${encodeURIComponent(calculoId)}` : "";
      return llamar(`/api/resultados/ediciones/${encodeURIComponent(edicionId)}/premiacion${qs}`, {
        metodo: "GET", cache: "no-store",
      });
    },
    abrirEscrutinio: (edicionId) =>
      llamar(`/api/escribano/ediciones/${encodeURIComponent(edicionId)}/escrutinio`,
        { cache: "no-store", cuerpo: { confirmar: true } }),
    calcularResultados: (edicionId, opciones = {}) =>
      llamar(`/api/escribano/ediciones/${encodeURIComponent(edicionId)}/resultados/calcular`,
        { cache: "no-store", cuerpo: { ...opciones, confirmar: true } }),
    resolverEmpate: (edicionId, calculoId, empateId, cuerpo) =>
      llamar(
        `/api/escribano/ediciones/${encodeURIComponent(edicionId)}/resultados/${encodeURIComponent(calculoId)}/empates/${encodeURIComponent(empateId)}/resolver`,
        { cache: "no-store", cuerpo: { ...cuerpo, confirmar: true } },
      ),
    publicarResultados: (edicionId, calculoId) =>
      llamar(
        `/api/escribano/ediciones/${encodeURIComponent(edicionId)}/resultados/${encodeURIComponent(calculoId)}/publicar`,
        { cache: "no-store", cuerpo: { confirmar: true } },
      ),
    // P6D: el operationId se genera en el cliente y se reutiliza en reintentos, sin duplicar el acta.
    emitirActa: (edicionId, calculoId, operationId) =>
      llamar(
        `/api/escribano/ediciones/${encodeURIComponent(edicionId)}/resultados/${encodeURIComponent(calculoId)}/actas`,
        { cache: "no-store", cuerpo: { operationId, confirmar: true } },
      ),
    listarActas: (edicionId, signal) =>
      llamar(`/api/resultados/ediciones/${encodeURIComponent(edicionId)}/actas`, {
        metodo: "GET", cache: "no-store", signal,
      }),
    descargarActa: (edicionId, actaId, formato) =>
      llamarBinario(`/api/resultados/ediciones/${encodeURIComponent(edicionId)}/actas/${encodeURIComponent(actaId)}/${encodeURIComponent(formato)}/descargar`),
    verificarActa: (edicionId, actaId, formato) =>
      llamar(`/api/resultados/ediciones/${encodeURIComponent(edicionId)}/actas/${encodeURIComponent(actaId)}/${encodeURIComponent(formato)}/verificar`, {
        metodo: "GET", cache: "no-store",
      }),
    obtenerPlanillaJurado: (id) =>
      llamar(`/api/jurado/planillas/${encodeURIComponent(id)}`, { metodo: "GET", cache: "no-store" }),
    abrirEdicionPlanillaJurado: (id, dispositivoId) =>
      llamar(`/api/jurado/planillas/${encodeURIComponent(id)}/abrir-edicion`, { cuerpo: { dispositivoId }, cache: "no-store" }),
    congelarBorradorTraspaso: (id, cuerpo) =>
      llamar(`/api/jurado/planillas/${encodeURIComponent(id)}/borrador-traspaso`, {
        cuerpo, cache: "no-store", timeoutMs: 6000,
      }),
    confirmarAcuseTraspaso: (id, cuerpo) =>
      llamar(`/api/jurado/planillas/${encodeURIComponent(id)}/confirmar-traspaso`, {
        cuerpo, cache: "no-store", timeoutMs: 6000,
      }),
    recibirPlanillaJurado: (cuerpo, signal) =>
      llamar("/api/jurado/planillas", { cuerpo, cache: "no-store", signal }),
    reportarAvancePlanillaJurado: (id, cuerpo) =>
      llamar(`/api/jurado/planillas/${encodeURIComponent(id)}/avance`, {
        metodo: "PUT", cuerpo, cache: "no-store",
      }),
    // Pide el enlace de recuperación. La respuesta es la misma exista o no el correo.
    pedirRecuperacion: (email, redirectTo) =>
      llamar("/api/auth/request-password-reset", { cuerpo: { email, redirectTo } }),
    // Verifica que el token del enlace siga vigente antes de mostrar el formulario.
    validarRecuperacion: (token) =>
      llamar("/api/recuperacion/validar", { cuerpo: { token }, cache: "no-store" }),
    // Cambia la contraseña con el token del enlace. Cierra las sesiones abiertas.
    restablecerContrasena: (token, newPassword) =>
      llamar("/api/auth/reset-password", { cuerpo: { token, newPassword } }),
    // Cierra la sesión actual.
    cerrarSesion: () => llamar("/api/auth/sign-out", { cuerpo: {} }),
  };
}
