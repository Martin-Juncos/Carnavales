// Planillas de control por pasada e informes nocturnos del Comisario.
// Cada emisión es una muestra para validación: no cierra la votación, no
// sanciona y no reemplaza la firma manuscrita. Si la cola local tiene
// registros sin acuse, se bloquea la emisión para no omitir evidencia.

import { useEffect, useState } from "react";
import { Button } from "../../components/Button/Button.jsx";
import { Modal } from "../../components/Modal/Modal.jsx";
import styles from "./Documentos.module.css";

const fecha = new Intl.DateTimeFormat("es-AR", {
  timeZone: "America/Argentina/Cordoba", dateStyle: "short", timeStyle: "medium",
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
    return <p>No se detectaron pendientes informativos. El documento igualmente es una muestra.</p>;
  }
  return (
    <>
      <p>Estos pendientes quedan asentados en el documento. No impiden emitirlo y no se completan solos.</p>
      <ul>
        {pendientes.map((item, indice) => <li key={indice}>{item}</li>)}
      </ul>
    </>
  );
}

export function Documentos({ api, jornada, pasada = null, cola = 0, volver }) {
  const [revision, actualizar] = useState(0);
  const [estado, publicar] = useState({ cargando: true });
  const [modal, abrirModal] = useState(null);
  const [motivo, cambiarMotivo] = useState("");
  const [mensaje, avisar] = useState("");
  const [verificacion, mostrarVerificacion] = useState(null);
  const [firma, prepararFirma] = useState(null);
  const [ocupado, ocupar] = useState(false);
  const [abiertos, cambiarAbiertos] = useState({});

  const alcance = pasada ? pasada.comparsa : "jornada completa";
  const nocheId = jornada.id;
  const pasadaId = pasada?.id ?? null;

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

  async function emitir() {
    if (ocupado || sinRecibir || estado.cargando || estado.error) return;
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
    cambiarMotivo("");
    avisar("");
    abrirModal(crypto.randomUUID());
  }

  return (
    <section className={styles.documentos}>
      <h3>{pasada ? `Planilla de ${pasada.comparsa}` : "Informe nocturno"} · {jornada.nombre}</h3>
      <Button variant="secondary" onClick={volver}>Volver al programa</Button>

      <p className={styles.aviso} role="note">
        Muestra para validación · documento no oficial. No cierra la votación, no aplica sanciones
        y no reemplaza la firma manuscrita.
      </p>

      {estado.cargando && <p role="status">Consultando documentos de {alcance}…</p>}
      {estado.error && (
        <p role="alert">
          {estado.error === "red"
            ? "No se pudo consultar la lista. Verificá la conexión."
            : "La jornada o la designación ya no está disponible. Volvé a la lista de jornadas."}
        </p>
      )}
      {mensaje && !modal && !firma && <p role="status">{mensaje}</p>}

      {!estado.cargando && !estado.error && (
        <>
          <h4>Pendientes informativos antes de emitir</h4>
          <ListaPendientes pendientes={pendientes} />

          {sinRecibir && (
            <p role="alert">
              Hay {cola} {cola === 1 ? "registro local" : "registros locales"} sin acuse del servidor.
              Sincronizá antes de emitir: la muestra no debe omitir evidencia no recibida.
            </p>
          )}

          <div className={styles.acciones}>
            <Button onClick={abrirEmision} disabled={sinRecibir || ocupado || !!estado.error}>
              {ultima ? `Rectificar · versión ${ultima.version + 1}` : "Emitir muestra"}
            </Button>
            <Button variant="secondary" onClick={() => actualizar((valor) => valor + 1)}>Actualizar lista</Button>
          </div>

          <h4>{ultima ? `Versiones emitidas (${items.length})` : "Sin versiones emitidas"}</h4>
          {!items.length && <p>Todavía no se emitió ninguna muestra para {alcance}.</p>}
          {items.map((documento) => {
            const abierto = Boolean(abiertos[documento.id]);
            const idPanel = `documento-${documento.id}`;
            const vigente = documento.id === ultima?.id;
            return (
              <article key={documento.id} className={styles.documento}>
                <h5 className={styles.documentoTitulo}>
                  <button
                    type="button"
                    className={styles.documentoBoton}
                    aria-expanded={abierto}
                    aria-controls={idPanel}
                    onClick={() => cambiarAbiertos((prev) => ({ ...prev, [documento.id]: !prev[documento.id] }))}
                  >
                    <span className={styles.documentoEncabezado}>
                      <strong>Versión {documento.version}</strong>
                      <span className={vigente ? styles.estadoVigente : styles.estadoAnterior}>
                        {vigente ? "Vigente" : "Anterior"}
                      </span>
                    </span>
                    <span className={styles.flecha} aria-hidden="true">▾</span>
                  </button>
                </h5>
                {abierto && (
                  <div id={idPanel} className={styles.documentoDetalle}>
                    <p>Emitida: {cuando(documento.generadoEn)}</p>
                    <p>Registrada por {documento.generadoPorNombre ?? "sin registrar"} · {documento.tamanioBytes} bytes</p>
                    <p>SHA-256: <code>{corto(documento.sha256)}</code></p>
                    {documento.reemplazaId && (
                      <p>Reemplaza una versión anterior. Motivo: {documento.motivoRectificacion || "sin registrar"}.</p>
                    )}
                    <p>
                      Firmas: {documento.firmas.length
                        ? documento.firmas.map((f) => `${firmantes[f.firmante] ?? f.firmante} (${f.referencia})`).join(" · ")
                        : "sin referencias registradas"}.
                    </p>
                    {!!documento.firmasPendientes.length && (
                      <p>Pendiente de referencia: {documento.firmasPendientes.map((f) => firmantes[f] ?? f).join(", ")}.</p>
                    )}
                    <div className={styles.acciones}>
                      <Button variant="secondary" onClick={() => descargar(documento)}>Descargar PDF</Button>
                      <Button variant="secondary" onClick={() => verificar(documento)}>Verificar hash</Button>
                      {!!documento.firmasPendientes.length && (
                        <Button variant="secondary" onClick={() => {
                          avisar("");
                          prepararFirma({ operationId: crypto.randomUUID(),
                            documento, firmante: documento.firmasPendientes[0], referencia: "" });
                        }}>Registrar referencia de firma</Button>
                      )}
                    </div>
                  </div>
                )}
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
              <Button variant="secondary" onClick={() => mostrarVerificacion(null)}>Cerrar verificación</Button>
            </div>
          )}
        </>
      )}

      {modal && (
        <Modal
          title={ultima ? `Rectificar ${alcance}` : `Emitir ${alcance}`}
          tone="warning"
          onClose={() => abrirModal(null)}
          closeDisabled={ocupado}
          showCloseButton
          footer={(
            <>
              <Button variant="secondary" onClick={() => abrirModal(null)} disabled={ocupado}>Cancelar</Button>
              <Button onClick={emitir} disabled={ocupado || sinRecibir || estado.cargando || !!estado.error || (!!ultima && !motivo.trim())}>
                {ocupado ? "Emitiendo…" : ultima ? "Emitir nueva versión" : "Emitir muestra"}
              </Button>
            </>
          )}
        >
          <p>
            Se generará un PDF con los datos recibidos hasta este momento, su versión y su SHA-256.
            {ultima ? ` Reemplaza la versión ${ultima.version}, que se conserva.` : " Es la primera versión."}
          </p>
          <p>Es una muestra no oficial. Emitirla no cierra la votación ni aplica sanciones.</p>
          <ListaPendientes pendientes={pendientes} />
          {mensaje && <p role="alert">{mensaje}</p>}
          {ultima && (
            <label className={styles.campo}>
              Motivo de la rectificación (obligatorio)
              <textarea
                name="motivoRectificacionInforme"
                required
                disabled={ocupado}
                maxLength={2000}
                value={motivo}
                onChange={(evento) => cambiarMotivo(evento.target.value)}
              />
            </label>
          )}
          {sinRecibir && <p role="alert">Todavía hay registros locales sin acuse. Sincronizá antes de emitir.</p>}
        </Modal>
      )}

      {firma && (
        <Modal
          title="Registrar referencia de firma"
          tone="info"
          onClose={() => prepararFirma(null)}
          closeDisabled={ocupado}
          showCloseButton
          footer={(
            <>
              <Button variant="secondary" onClick={() => prepararFirma(null)} disabled={ocupado}>Cancelar</Button>
              <Button type="submit" form="firma-documento" disabled={ocupado || !firma.referencia.trim()}>
                {ocupado ? "Guardando…" : "Registrar referencia"}
              </Button>
            </>
          )}
        >
          <p>
            El sistema no guarda la firma ni una imagen de ella. Registrá dónde queda el ejemplar firmado
            (por ejemplo, “Original en carpeta de actas, folio 12”).
          </p>
          <p>{alcance} · Versión {firma.documento.version}</p>
          {mensaje && <p role="alert">{mensaje}</p>}
          <form id="firma-documento" onSubmit={registrarFirma} className={styles.campo}>
            <label>
              Firmante
              <select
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
            <label>
              Referencia del ejemplar firmado
              <input
                name="referenciaFirmaDocumento"
                disabled={ocupado}
                required
                maxLength={500}
                value={firma.referencia}
                onChange={(evento) => prepararFirma({ ...firma, referencia: evento.target.value })}
              />
            </label>
          </form>
        </Modal>
      )}
    </section>
  );
}
