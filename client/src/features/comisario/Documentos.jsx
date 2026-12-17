// Planillas de control por pasada e informes nocturnos del Comisario.
// Cada emisión es una muestra para validación: no cierra la votación, no
// sanciona y no reemplaza la firma manuscrita. Si la cola local tiene
// registros sin acuse, se bloquea la emisión para no omitir evidencia.

import { useEffect, useRef, useState } from "react";
import { Icono } from "./Icono.jsx";
import { ModalComisario } from "./ModalComisario.jsx";
import styles from "./Comisario.module.css";

const fecha = new Intl.DateTimeFormat("es-AR", {
  timeZone: "America/Argentina/Cordoba",
  dateStyle: "short",
  timeStyle: "medium",
});
const firmantes = { COMISARIO: "Comisario de Corsos", REPRESENTANTE_LEGAL: "Representante legal" };

function guardarBlob(blob, nombreArchivo) {
  if (!blob || typeof URL.createObjectURL !== "function") return false;
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = nombreArchivo;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}

function cuando(valor) {
  if (!valor) return "sin registrar";
  const instante = new Date(valor);
  return Number.isNaN(instante.getTime()) ? "sin registrar" : fecha.format(instante);
}

function corto(hash) {
  return hash ? `${hash.slice(0, 12)}…` : "sin hash";
}

function mensajeDe(res, alternativo) {
  const codigos = {
    confirmacion_requerida: "Confirmá la emisión después de revisar los pendientes.",
    motivo_rectificacion_requerido: "Indicá el motivo de la rectificación.",
    motivo_sin_rectificacion: "La primera versión no lleva motivo de rectificación.",
    version_conflictiva: "Otra emisión se registró al mismo tiempo. Actualizá y revisá las versiones.",
    operacion_conflictiva: "La operación ya fue usada con otros datos. Actualizá la lista.",
    firma_ya_registrada: "Ese firmante ya tiene una referencia registrada.",
    documento_no_disponible: "El documento ya no está disponible. Actualizá la lista.",
    noche_no_disponible: "La designación del Comisario ya no está activa.",
  };
  return codigos[res?.cuerpo?.error] ?? alternativo;
}

function ListaPendientes({ pendientes }) {
  if (!pendientes?.length) {
    return <p className={styles.hint}>No se detectaron pendientes informativos. El documento igualmente es una muestra.</p>;
  }
  return (
    <>
      <p className={styles.hint}>
        Estos pendientes quedan asentados en el documento. No impiden emitirlo y no se completan solos.
      </p>
      <div className={styles.pendGroup}>
        <div className={styles.pendHead}>
          <span className={styles.pendComp}>Pendientes informativos</span>
          <span className={`${styles.tag} ${styles.tagWarn}`}>{pendientes.length}</span>
        </div>
        <ul className={styles.pendItems}>
          {pendientes.map((item, indice) => (
            <li key={indice}>
              <Icono nombre="info" clase={styles.iconSm} />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

export function Documentos({
  api,
  jornada,
  pasada = null,
  cola = 0,
  soloLectura = false,
  sinRed = false,
  volver,
}) {
  const [revision, actualizar] = useState(0);
  const [estado, publicar] = useState({ cargando: true });
  const [modal, abrirModal] = useState(null);
  const [motivo, cambiarMotivo] = useState("");
  const [mensaje, avisar] = useState("");
  const [verificacion, mostrarVerificacion] = useState(null);
  const [firma, prepararFirma] = useState(null);
  const [ocupado, ocupar] = useState(false);
  const [abiertos, cambiarAbiertos] = useState({});
  const motivoRef = useRef(null);

  const alcance = pasada ? pasada.comparsa : "jornada completa";
  const nocheId = jornada.id;
  const pasadaId = pasada?.id ?? null;
  const esPlanilla = Boolean(pasada);
  const tipo = esPlanilla ? "planilla" : "informe";
  const Tipo = esPlanilla ? "Planilla" : "Informe";
  const etiquetaEmitir = esPlanilla ? "Emitir planilla" : "Emitir informe";
  const etiquetaRectificar = esPlanilla ? "Rectificar planilla" : "Rectificar informe";

  useEffect(() => {
    let vigente = true;
    publicar({ cargando: true });
    api.listarDocumentosComisario(nocheId, pasadaId)
      .then((res) => {
        if (!vigente) return;
        publicar(res.ok ? { cargando: false, ...res.cuerpo } : { cargando: false, error: res.status });
      })
      .catch(() => { if (vigente) publicar({ cargando: false, error: "red" }); });
    return () => { vigente = false; };
  }, [api, nocheId, pasadaId, revision, cola]);

  const items = estado.items ?? [];
  const pendientes = estado.pendientes ?? [];
  const ultima = items[0] ?? null;
  const sinRecibir = cola > 0;
  const bloqueado = soloLectura || sinRecibir || sinRed;

  async function emitir() {
    if (ocupado || bloqueado || estado.cargando || estado.error) return;
    if (ultima && !motivo.trim()) return;
    ocupar(true);
    avisar("");
    const cuerpo = { operationId: modal, confirmar: true };
    if (ultima) {
      cuerpo.motivoRectificacion = motivo.trim();
      cuerpo.reemplazaId = ultima.id;
    }
    try {
      const res = await api.emitirDocumentoComisario(nocheId, pasadaId, cuerpo);
      if (!res.ok) {
        avisar(mensajeDe(res, "No se pudo emitir la muestra. Revisá la conexión e intentá de nuevo."));
        return;
      }
      abrirModal(null);
      cambiarMotivo("");
      avisar(`Muestra emitida: versión ${res.cuerpo.version}. Guardá el PDF y verificá su hash.`);
      actualizar((valor) => valor + 1);
    } catch {
      avisar("No se pudo emitir la muestra. Verificá la conexión y reintentá.");
    } finally {
      ocupar(false);
    }
  }

  async function descargar(documento) {
    avisar("");
    const res = await api.descargarDocumentoComisario(nocheId, documento.id).catch(() => ({ ok: false }));
    if (!res.ok) return avisar(mensajeDe(res, "No se pudo descargar la muestra."));
    const nombre = res.cuerpo.nombreArchivo
      ?? `documento-comisario-v${String(documento.version).padStart(3, "0")}.pdf`;
    if (!guardarBlob(res.cuerpo.blob, nombre)) return avisar("Este dispositivo no permite guardar el archivo.");
    avisar(`Descarga preparada: ${nombre}. SHA-256 ${documento.sha256}.`);
  }

  async function verificar(documento) {
    avisar("");
    mostrarVerificacion(null);
    const res = await api.verificarDocumentoComisario(nocheId, documento.id).catch(() => ({ ok: false }));
    if (!res.ok) return avisar(mensajeDe(res, "No se pudo verificar la muestra."));
    mostrarVerificacion({ documento, ...res.cuerpo });
  }

  async function registrarFirma(evento) {
    evento.preventDefault();
    if (ocupado || !firma) return;
    ocupar(true);
    avisar("");
    try {
      const res = await api.registrarFirmaDocumentoComisario(nocheId, firma.documento.id, {
        operationId: firma.operationId,
        firmante: firma.firmante,
        referencia: firma.referencia.trim(),
        confirmar: true,
      });
      if (!res.ok) {
        avisar(mensajeDe(res, "No se pudo registrar la referencia de la firma."));
        return;
      }
      prepararFirma(null);
      avisar("Referencia de firma registrada. El sistema no almacena la firma en sí.");
      actualizar((valor) => valor + 1);
    } catch {
      avisar("No se pudo registrar la referencia. Verificá la conexión y reintentá.");
    } finally {
      ocupar(false);
    }
  }

  function abrirEmision() {
    if (bloqueado || ocupado || estado.cargando || estado.error) return;
    cambiarMotivo("");
    avisar("");
    abrirModal(crypto.randomUUID());
  }

  function motivoDeBloqueo() {
    if (soloLectura) return "La jornada está cerrada o suspendida: solo consulta.";
    if (sinRecibir) return "Hay registros locales sin acuse del servidor. Sincronizá antes de emitir.";
    if (sinRed) return "Sin conexión. No se puede emitir hasta recuperar la conexión.";
    if (ultima && !motivo.trim()) return "Escribí el motivo de la rectificación para habilitar el botón.";
    return "";
  }

  const razonDeshabilitado = motivoDeBloqueo();
  const ayudaMotivo = razonDeshabilitado
    || (ultima ? "Listo para emitir la nueva versión. La anterior se conserva." : "");

  return (
    <section className={`${styles.documentos} ${styles.secStack}`} aria-label={`Documentos de ${alcance}`}>
      <div className={styles.secHead}>
        <div>
          <h2 className={styles.subTitle}>
            <Icono nombre="documento" />
            <span>{esPlanilla ? `Planilla de ${pasada.comparsa}` : "Documentos de la jornada"}</span>
          </h2>
          <p className={styles.secSub}>{jornada.nombre} · {alcance}</p>
        </div>
        {volver && (
          <div className={styles.secActions}>
            <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={volver}>
              Volver al programa
            </button>
          </div>
        )}
      </div>

      <p className={`${styles.notice} ${styles.noticeInfo}`} role="note">
        <Icono nombre="info" clase={styles.iconSm} />
        <span>
          <strong>Muestra para validación · documento no oficial.</strong> No cierra la votación,
          no aplica sanciones y no reemplaza la firma manuscrita.
        </span>
      </p>

      {estado.cargando && (
        <p className={styles.card} role="status">Consultando documentos de {alcance}…</p>
      )}
      {estado.error && (
        <p className={`${styles.notice} ${styles.noticeWarn}`} role="alert">
          <Icono nombre="incidentes" clase={styles.iconSm} />
          <span>
            {estado.error === "red"
              ? "No se pudo consultar la lista. Verificá la conexión."
              : "La jornada o la designación ya no está disponible. Volvé a la lista de jornadas."}
          </span>
        </p>
      )}
      {mensaje && !modal && !firma && (
        <p className={`${styles.notice} ${styles.noticeInfo}`} role="status">
          <Icono nombre="info" clase={styles.iconSm} />
          <span>{mensaje}</span>
        </p>
      )}

      {!estado.cargando && !estado.error && (
        <>
          {soloLectura && (
            <p className={styles.blockHint}>
              <Icono nombre="candado" clase={styles.iconSm} />
              <span>Jornada cerrada o suspendida · solo consulta. No se pueden emitir ni rectificar documentos.</span>
            </p>
          )}

          <div className={styles.card}>
            <h3 className={styles.subTitle}>Pendientes informativos antes de emitir</h3>
            <ListaPendientes pendientes={pendientes} />
          </div>

          {sinRecibir && (
            <p className={`${styles.notice} ${styles.noticeWarn}`} role="alert">
              <Icono nombre="pendiente" clase={styles.iconSm} />
              <span>
                Hay {cola} {cola === 1 ? "registro local" : "registros locales"} sin acuse del servidor.
                {" "}Sincronizá antes de emitir: la muestra no debe omitir evidencia no recibida.
              </span>
            </p>
          )}
          {sinRed && !sinRecibir && (
            <p className={styles.blockHint}>
              <Icono nombre="offline" clase={styles.iconSm} />
              <span>Sin conexión. No se puede emitir ni rectificar hasta recuperar la conexión.</span>
            </p>
          )}

          <div className={styles.secActions}>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnPrimary}`}
              onClick={abrirEmision}
              disabled={bloqueado || ocupado || !!estado.error}
            >
              <Icono nombre="documento" clase={styles.iconSm} />
              {ultima ? `Rectificar · versión ${ultima.version + 1}` : etiquetaEmitir}
            </button>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnSecondary}`}
              onClick={() => actualizar((valor) => valor + 1)}
            >
              <Icono nombre="actualizar" clase={styles.iconSm} />
              Actualizar lista
            </button>
          </div>

          <h3 className={styles.subTitle}>
            {ultima ? `Versiones emitidas (${items.length})` : "Sin versiones emitidas"}
          </h3>
          {!items.length && <p className={styles.hint}>Todavía no se emitió ninguna muestra para {alcance}.</p>}

          {items.map((documento) => {
            const abierto = Boolean(abiertos[documento.id]);
            const idPanel = `documento-${documento.id}`;
            const vigente = documento.id === ultima?.id;
            return (
              <article key={documento.id} className={styles.versionCard}>
                <div className={styles.versionMain}>
                  <button
                    type="button"
                    className={styles.versionBoton}
                    aria-expanded={abierto}
                    aria-controls={idPanel}
                    onClick={() => cambiarAbiertos((prev) => ({ ...prev, [documento.id]: !prev[documento.id] }))}
                  >
                    <span className={styles.versionEncabezado}>
                      <strong className={styles.versionName}>Versión {documento.version}</strong>
                      <span className={`${styles.tag} ${vigente ? styles.tagOk : ""}`}>
                        {vigente ? "Vigente" : "Anterior"}
                      </span>
                    </span>
                    <span
                      className={`${styles.versionFlecha} ${abierto ? styles.versionFlechaAbierta : ""}`}
                      aria-hidden="true"
                    >
                      <Icono nombre="chevron" clase={styles.iconSm} />
                    </span>
                  </button>

                  {abierto && (
                    <div id={idPanel} className={styles.versionDetalle}>
                      <p className={styles.versionMeta}>Emitida: {cuando(documento.generadoEn)}</p>
                      <p className={styles.versionMeta}>
                        Registrada por {documento.generadoPorNombre ?? "sin registrar"} · {documento.tamanioBytes} bytes
                      </p>
                      <p className={styles.versionMeta}>
                        SHA-256: <code className={styles.versionHash}>{corto(documento.sha256)}</code>
                      </p>
                      {documento.reemplazaId && (
                        <p className={styles.versionMeta}>
                          Reemplaza una versión anterior. Motivo: {documento.motivoRectificacion || "sin registrar"}.
                        </p>
                      )}
                      <p className={styles.versionMeta}>
                        Firmas: {documento.firmas.length
                          ? documento.firmas.map((f) => `${firmantes[f.firmante] ?? f.firmante} (${f.referencia})`).join(" · ")
                          : "sin referencias registradas"}.
                      </p>
                      {!!documento.firmasPendientes.length && (
                        <p className={styles.versionMeta}>
                          Pendiente de referencia: {documento.firmasPendientes.map((f) => firmantes[f] ?? f).join(", ")}.
                        </p>
                      )}
                      <div className={styles.versionActions}>
                        <button
                          type="button"
                          className={`${styles.btn} ${styles.btnSecondary} ${styles.btnCompact}`}
                          onClick={() => descargar(documento)}
                        >
                          Descargar PDF
                        </button>
                        <button
                          type="button"
                          className={`${styles.btn} ${styles.btnSecondary} ${styles.btnCompact}`}
                          onClick={() => verificar(documento)}
                        >
                          Verificar hash
                        </button>
                        {!!documento.firmasPendientes.length && (
                          <button
                            type="button"
                            className={`${styles.btn} ${styles.btnSecondary} ${styles.btnCompact}`}
                            onClick={() => {
                              avisar("");
                              prepararFirma({
                                operationId: crypto.randomUUID(),
                                documento,
                                firmante: documento.firmasPendientes[0],
                                referencia: "",
                              });
                            }}
                          >
                            Registrar referencia de firma
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </article>
            );
          })}

          {verificacion && (
            <div role="status" className={styles.verificacion}>
              <p>
                Versión {verificacion.documento.version}: {verificacion.coincide
                  ? "el hash recalculado coincide con el almacenado."
                  : "el hash recalculado NO coincide. No uses esta copia; avisá a la organización."}
              </p>
              <p>Almacenado: <code>{verificacion.hashAlmacenado}</code></p>
              <p>Recalculado: <code>{verificacion.hashRecalculado}</code></p>
              <div className={styles.formActions}>
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnSecondary} ${styles.btnCompact}`}
                  onClick={() => mostrarVerificacion(null)}
                >
                  Cerrar verificación
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {modal && (
        <ModalComisario
          titulo={ultima ? etiquetaRectificar : etiquetaEmitir}
          kicker={`${Tipo} · ${alcance} · ${jornada.nombre}`}
          onClose={() => abrirModal(null)}
          closeDisabled={ocupado}
          initialFocusRef={ultima ? motivoRef : undefined}
          actions={(
            <button
              type="button"
              className={`${styles.btn} ${styles.btnPrimary} ${styles.btnBlock}`}
              onClick={emitir}
              disabled={ocupado || bloqueado || estado.cargando || !!estado.error || (!!ultima && !motivo.trim())}
              aria-describedby="motivo-ayuda"
            >
              {ocupado ? "Emitiendo…" : ultima ? etiquetaRectificar : etiquetaEmitir}
            </button>
          )}
        >
          <p className={styles.modalText}>
            Se generará un PDF con los datos recibidos hasta este momento, su versión y su SHA-256.
            {ultima ? ` Reemplaza la versión ${ultima.version}, que se conserva.` : " Es la primera versión."}
            {" "}Es una muestra no oficial. Emitirla no cierra la votación ni aplica sanciones.
          </p>
          <ListaPendientes pendientes={pendientes} />
          {mensaje && <p role="alert" className={styles.tagDanger}>{mensaje}</p>}
          {ultima && (
            <div className={styles.modalBlock}>
              <label className={styles.fieldLabel} htmlFor="motivoRectificacionInforme">
                Motivo de la rectificación (obligatorio)
              </label>
              <textarea
                ref={motivoRef}
                id="motivoRectificacionInforme"
                className={styles.textarea}
                name="motivoRectificacionInforme"
                required
                disabled={ocupado}
                maxLength={2000}
                aria-describedby="motivo-ayuda"
                value={motivo}
                onChange={(evento) => cambiarMotivo(evento.target.value)}
              />
              <div className={styles.fieldFoot}>
                <p
                  id="motivo-ayuda"
                  className={
                    razonDeshabilitado
                      ? styles.fieldHelp
                      : `${styles.fieldHelp} ${styles.fieldHelpReady}`
                  }
                >
                  {ayudaMotivo}
                </p>
                <span className={styles.counter}>{motivo.length}/2000</span>
              </div>
            </div>
          )}
          {!ultima && ayudaMotivo && (
            <p id="motivo-ayuda" className={`${styles.fieldHelp} ${styles.hintTop}`}>
              {ayudaMotivo}
            </p>
          )}
          {sinRecibir && (
            <p role="alert" className={`${styles.notice} ${styles.noticeWarn} ${styles.hintTop}`}>
              Todavía hay registros locales sin acuse. Sincronizá antes de emitir.
            </p>
          )}
        </ModalComisario>
      )}

      {firma && (
        <ModalComisario
          titulo="Registrar referencia de firma"
          kicker={`${Tipo} · ${alcance} · Versión ${firma.documento.version}`}
          onClose={() => prepararFirma(null)}
          closeDisabled={ocupado}
          actions={(
            <button
              type="submit"
              form="firma-documento"
              className={`${styles.btn} ${styles.btnPrimary} ${styles.btnBlock}`}
              disabled={ocupado || !firma.referencia.trim()}
            >
              {ocupado ? "Guardando…" : "Registrar referencia"}
            </button>
          )}
        >
          <p className={styles.modalText}>
            El sistema no guarda la firma ni una imagen de ella. Registrá dónde queda el ejemplar firmado
            (por ejemplo, “Original en carpeta de actas, folio 12”).
          </p>
          <p className={styles.hint}>{alcance} · Versión {firma.documento.version}</p>
          {mensaje && <p role="alert" className={styles.tagDanger}>{mensaje}</p>}
          <form id="firma-documento" onSubmit={registrarFirma} className={`${styles.secStack} ${styles.hintTop}`}>
            <label className={styles.fieldLabel}>
              Firmante
              <select
                className={styles.select}
                name="firmanteDocumento"
                disabled={ocupado}
                value={firma.firmante}
                onChange={(evento) => prepararFirma({ ...firma, firmante: evento.target.value })}
              >
                {firma.documento.firmasPendientes.map((clave) => (
                  <option key={clave} value={clave}>{firmantes[clave] ?? clave}</option>
                ))}
              </select>
            </label>
            <label className={styles.fieldLabel}>
              Referencia del ejemplar firmado
              <input
                className={styles.input}
                name="referenciaFirmaDocumento"
                disabled={ocupado}
                required
                maxLength={500}
                value={firma.referencia}
                onChange={(evento) => prepararFirma({ ...firma, referencia: evento.target.value })}
              />
            </label>
          </form>
        </ModalComisario>
      )}
    </section>
  );
}
