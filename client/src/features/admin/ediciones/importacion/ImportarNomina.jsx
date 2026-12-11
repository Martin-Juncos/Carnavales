import { useEffect, useRef, useState } from "react";
import { Modal } from "../../../../components/Modal/Modal.jsx";
import { Button } from "../../../../components/Button/Button.jsx";
import { nuevaFila, normalizarTexto, sugerirRubros, tiposSujeto } from "./interpretar-nomina.js";
import styles from "./ImportarNomina.module.css";

const plantilla = "nombre,tipo,cargo,representacion,rubros,integrantes\nPersona de ejemplo,PERSONA,Solista,Personaje,Nombre exacto del rubro,\nGrupo de ejemplo,GRUPO,,Tema,Nombre exacto del rubro,Integrante uno;Integrante dos\n";
const urlPlantilla = `data:text/csv;charset=utf-8,${encodeURIComponent("\ufeff" + plantilla)}`;

export function ImportarNomina({ edicion, comparsa, versionId, rubros, sujetos = [], api, alImportar }) {
  const [abierto, setAbierto] = useState(false);
  const [archivo, setArchivo] = useState(null);
  const [documento, setDocumento] = useState(null);
  const [filas, setFilas] = useState([]);
  const [indice, setIndice] = useState(0);
  const [estado, setEstado] = useState("archivo");
  const [progreso, setProgreso] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [previa, setPrevia] = useState(null);
  const [confirmando, setConfirmando] = useState(false);
  const [resultado, setResultado] = useState(null);
  const [originalUrl, setOriginalUrl] = useState("");
  const [soloPadron, setSoloPadron] = useState(false);
  const controlador = useRef(null);
  const operacion = useRef(null);
  const envio = useRef(null);
  const ocupada = ["leyendo", "previsualizando", "guardando"].includes(estado);
  useEffect(() => () => controlador.current?.abort(), []);
  useEffect(() => {
    if (!archivo) { setOriginalUrl(""); return; }
    const url = URL.createObjectURL(archivo);
    setOriginalUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [archivo]);

  const incluidas = filas.filter((f) => !f.omitir);
  const pendientes = incluidas.filter((f) => !f.revisado || !f.nombre.trim() || !f.tipoSujeto);
  const sinRubros = incluidas.filter((f) => !f.rubroIds.length).length;
  const actual = filas[indice];

  function cambiar(cambios) {
    setFilas((previas) => previas.map((f, i) => i === indice ? { ...f, ...cambios, revisado: cambios.revisado ?? false } : f));
    setPrevia(null); setSoloPadron(false); envio.current = null;
  }

  async function leer() {
    if (!archivo || ocupada) return;
    setEstado("leyendo"); setMensaje(""); setResultado(null); setPrevia(null);
    controlador.current = new AbortController();
    try {
      const { leerArchivo } = await import("./leer-archivo.js");
      const lectura = await leerArchivo(archivo, setProgreso, controlador.current.signal);
      controlador.current.signal.throwIfAborted();
      setDocumento(lectura);
      setFilas(sugerirRubros(lectura.filas, rubros));
      setIndice(0); operacion.current = crypto.randomUUID(); envio.current = null;
      setEstado("revision");
    } catch (err) {
      setMensaje(err.name === "AbortError" ? "Lectura cancelada. Podés elegir otro archivo." : err.message);
      setEstado("archivo");
    }
  }

  async function previsualizar() {
    setEstado("previsualizando"); setMensaje("");
    const cuerpo = { operationId: operacion.current, versionId, huellaArchivo: documento.huellaArchivo, items: incluidas };
    try {
      const res = await api.previsualizarImportacionNomina(edicion.id, comparsa.id, cuerpo);
      if (!res.ok) throw new Error(res.cuerpo?.mensaje ?? "No se pudo preparar la importación.");
      if (res.cuerpo.repetida) {
        setResultado(res.cuerpo); setEstado("resultado"); return;
      }
      envio.current = { ...cuerpo, confirmar: true, revision: res.cuerpo.revision };
      setPrevia(res.cuerpo); setEstado("previa");
    } catch (err) { setMensaje(err.message); setEstado("revision"); }
  }

  async function guardar() {
    if (ocupada || !envio.current) return;
    setEstado("guardando"); setMensaje("");
    try {
      const res = await api.confirmarImportacionNomina(edicion.id, comparsa.id, envio.current);
      if (!res.ok) {
        if (res.status === 409) { setPrevia(null); envio.current = null; setEstado("revision"); }
        throw new Error(res.cuerpo?.mensaje ?? "No se pudo confirmar la importación.");
      }
      setResultado(res.cuerpo); setEstado("resultado"); alImportar?.();
    } catch (err) {
      setMensaje(`${err.message} Si hubo un corte de conexión, reintentá la misma confirmación.`);
      setEstado(envio.current ? "previa" : "revision");
    } finally { setConfirmando(false); }
  }

  if (!abierto) return <Button variant="secondary" onClick={() => setAbierto(true)}>Importar nómina</Button>;
  return <section className={styles.panel} aria-label={`Importar nómina de ${comparsa.nombre}`}>
    <header className={styles.cabecera}>
      <div><h4>Importar nómina</h4><p>{comparsa.nombre} · {edicion.nombre}</p></div>
      <Button variant="secondary" disabled={ocupada} onClick={() => setAbierto(false)}>Ocultar</Button>
    </header>
    <p>Archivo → Revisión → Distribución → Confirmación</p>
    {mensaje && <p role="alert" className={styles.aviso}>{mensaje}</p>}
    {estado === "archivo" && <>
      <p>PDF, XLSX o CSV, hasta 15 MB. El procesamiento es local: el archivo no se envía a servicios externos.</p>
      <label className={styles.campo}>Archivo de la comparsa
        <input type="file" accept=".pdf,.xlsx,.csv" onChange={(e) => { setArchivo(e.target.files?.[0] ?? null); setMensaje(""); }} />
      </label>
      <div className={styles.acciones}>
        <Button disabled={!archivo} onClick={leer}>Leer archivo</Button>
        <a href={urlPlantilla} download="plantilla-nomina.csv">Descargar plantilla CSV para Excel</a>
      </div>
      <p>En XLSX/CSV usá las columnas nombre, tipo, cargo, representación, rubros e integrantes.
        Separá varios rubros o integrantes con punto y coma. En XLSX se leen todas las hojas con datos.</p>
    </>}
    {estado === "leyendo" && <div role="status"><p>{progreso || "Preparando lector…"}</p>
      <Button variant="secondary" onClick={() => controlador.current?.abort()}>Cancelar lectura</Button></div>}
    {["revision", "previsualizando"].includes(estado) && <>
      <p><strong>{incluidas.length} registros incluidos · {pendientes.length} pendientes de revisión</strong></p>
      <p>La lectura propone asociaciones. Revisá especialmente celdas combinadas, parejas y nombres repetidos.
        Los rubros sin coincidencia exacta se eligen manualmente.</p>
      {documento?.fuente.includes("2026") && edicion.anio !== 2026 && <p className={styles.aviso}>El documento menciona 2026. Verificá que los datos correspondan a esta edición.</p>}
      <div className={styles.columnas}>
        <aside className={styles.fuente}>
          <h5>Documento de origen</h5>
          <a href={originalUrl} download={archivo?.name}>Abrir / descargar archivo original</a>
          <details><summary>Consultar texto extraído</summary><pre>{documento?.fuente}</pre></details>
          <label className={styles.campo}>Registro a revisar
            <select value={indice} onChange={(e) => setIndice(Number(e.target.value))}>
              {filas.map((fila, i) => <option key={i} value={i}>{i + 1}. {fila.nombre || "Sin nombre"} — {fila.omitir ? "Omitido" : fila.revisado ? "Revisado" : "Pendiente"}</option>)}
            </select>
          </label>
          <Button variant="secondary" onClick={() => {
            setFilas((f) => [...f, nuevaFila({ origen: "Agregado durante revisión" })]); setIndice(filas.length);
          }}>Agregar registro faltante</Button>
        </aside>
        {actual ? <fieldset className={styles.editor} disabled={ocupada}>
          <legend>Registro {indice + 1} de {filas.length}</legend>
          <p>{actual.origen} · {actual.revisado ? "Revisado" : "Pendiente de revisión"}</p>
          <label><input type="checkbox" checked={actual.omitir} onChange={(e) => cambiar({ omitir: e.target.checked })} /> Omitir este registro</label>
          <label className={styles.campo}>Nombre del sujeto evaluable
            <input maxLength={150} value={actual.nombre} onChange={(e) => cambiar({ nombre: e.target.value })} />
          </label>
          <label className={styles.campo}>Tipo
            <select value={actual.tipoSujeto} onChange={(e) => cambiar({ tipoSujeto: e.target.value, integrantes: [], rubroIds: [], sujetoId: null })}>
              <option value="">Elegí un tipo</option>
              {tiposSujeto.map((tipo) => <option key={tipo}>{tipo}</option>)}
            </select>
          </label>
          {actual.tipoSujeto === "PAREJA" && <p>Escribí los dos nombres en un único registro. Los rubros individuales requieren registros separados.</p>}
          <label className={styles.campo}>Usar sujeto ya registrado
            <select value={actual.sujetoId ?? ""} onChange={(e) => cambiar({ sujetoId: e.target.value || null, integrantes: [] })}>
              <option value="">Crear nuevo sujeto</option>
              {sujetos.filter((s) => s.tipoSujeto === actual.tipoSujeto).map((s) => <option key={s.id} value={s.id}>{s.participanteNombre ?? s.nombre}</option>)}
            </select>
          </label>
          {actual.sujetoId && <p>Se conservan la identidad, representación e integrantes existentes. Solo se agregan los rubros seleccionados.</p>}
          {sujetos.some((s) => normalizarTexto(s.participanteNombre ?? s.nombre) === normalizarTexto(actual.nombre)) && !actual.sujetoId
            && <p className={styles.aviso}>Hay un nombre coincidente en la comparsa. Revisá si corresponde usar el sujeto existente.</p>}
          <label className={styles.campo}>Cargo declarado
            <input maxLength={150} value={actual.cargo} onChange={(e) => cambiar({ cargo: e.target.value })} />
          </label>
          <label className={styles.campo}>Representación
            <textarea maxLength={1000} disabled={Boolean(actual.sujetoId)} value={actual.representacion} onChange={(e) => cambiar({ representacion: e.target.value })} />
          </label>
          {(actual.tipoSujeto === "GRUPO" || actual.integrantes.length > 0) && !actual.sujetoId && <label className={styles.campo}>Integrantes (uno por línea; solo para tipo GRUPO)
            <textarea value={actual.integrantes.join("\n")} onChange={(e) => cambiar({ integrantes: e.target.value.split("\n") })} />
          </label>}
          <p><strong>Rubros del archivo:</strong> {actual.rubrosDeclarados.join(" · ") || "Sin rubros detectados"}</p>
          <fieldset className={styles.rubros}><legend>Rubros del sistema</legend>
            {rubros.filter((r) => r.tipoSujeto === actual.tipoSujeto && !rubros.some((h) => h.padreId === r.id)).map((r) =>
              <label key={r.id}><input type="checkbox" checked={actual.rubroIds.includes(r.id)} onChange={(e) => cambiar({
                rubroIds: e.target.checked ? [...actual.rubroIds, r.id] : actual.rubroIds.filter((id) => id !== r.id),
              })} /> {r.nombre}</label>)}
            {!rubros.some((r) => r.tipoSujeto === actual.tipoSujeto) && <p>No hay rubros configurados para este tipo.</p>}
          </fieldset>
          <label className={styles.campo}>Unir con otro registro del archivo
            <select value="" onChange={(e) => {
              const destino = Number(e.target.value);
              setFilas((previas) => previas.map((fila, i) => i === destino
                ? { ...fila, rubroIds: [...new Set([...fila.rubroIds, ...actual.rubroIds])], rubrosDeclarados: [...fila.rubrosDeclarados, ...actual.rubrosDeclarados], revisado: false }
                : i === indice ? { ...fila, omitir: true } : fila));
              setIndice(destino);
            }}>
              <option value="">Elegir destino (se conservarán sus datos)</option>
              {filas.map((f, i) => i !== indice && !f.omitir && f.tipoSujeto === actual.tipoSujeto
                ? <option key={i} value={i}>{i + 1}. {f.nombre}</option> : null)}
            </select>
          </label>
          <label><input type="checkbox" checked={actual.revisado} onChange={(e) => cambiar({
            revisado: e.target.checked, integrantes: actual.integrantes.map((s) => s.trim()).filter(Boolean),
          })} /> Revisé identidad, tipo, rubros y fuente de este registro</label>
          <div className={styles.acciones}>
            <Button variant="secondary" disabled={indice === 0} onClick={() => setIndice((i) => i - 1)}>Anterior</Button>
            <Button variant="secondary" disabled={indice === filas.length - 1} onClick={() => setIndice((i) => i + 1)}>Siguiente</Button>
          </div>
        </fieldset> : <p>No se detectaron registros. Consultá la fuente y agregalos manualmente o usá la plantilla.</p>}
      </div>
      {sinRubros > 0 && <label><input type="checkbox" checked={soloPadron} onChange={(e) => setSoloPadron(e.target.checked)} />
        Guardar {sinRubros} registros solo en el padrón, sin nominaciones seleccionadas. La generación posterior aplica las reglas habituales.</label>}
      <div className={styles.acciones}>
        <Button disabled={ocupada || !incluidas.length || pendientes.length > 0 || (sinRubros > 0 && !soloPadron)} onClick={previsualizar}>
          {estado === "previsualizando" ? "Validando…" : "Previsualizar distribución"}
        </Button>
        <Button variant="secondary" disabled={ocupada} onClick={() => setEstado("archivo")}>Elegir otro archivo</Button>
      </div>
    </>}
    {["previa", "guardando"].includes(estado) && previa && <>
      <h5>Distribución validada por el servidor</h5>
      <p>{previa.nuevos} sujetos nuevos · {previa.existentes} existentes · {previa.sinRubros} sin rubros seleccionados</p>
      <ul className={styles.distribucion}>{previa.distribucion.map((d, i) => <li key={i}>
        <strong>{d.nombre}</strong>
        {d.asignaciones.length ? <ul>{d.asignaciones.map((a) => <li key={a.rubroId}>{a.nombre} → {a.especialidades.map((e) => e.nombre).join(", ")}</li>)}</ul> : <p>Solo padrón</p>}
      </li>)}</ul>
      <p>Se agrega al padrón de la edición. Después, usá «Preparar y sincronizar planillas» para configurar las noches.</p>
      <div className={styles.acciones}>
        <Button disabled={ocupada} onClick={() => setConfirmando(true)}>Confirmar importación…</Button>
        <Button variant="secondary" disabled={ocupada} onClick={() => { setEstado("revision"); setPrevia(null); }}>Volver a revisar</Button>
      </div>
    </>}
    {estado === "resultado" && resultado && <div role="status">
      <h5>{resultado.repetida ? "Este archivo ya fue importado" : "Nómina importada"}</h5>
      <p>{resultado.nuevos} sujetos nuevos y {resultado.filasCreadas} filas de evaluación creadas. Los reintentos no duplican registros.</p>
      <Button variant="secondary" onClick={() => { setEstado("archivo"); setResultado(null); }}>Importar otro archivo</Button>
    </div>}
    {confirmando && <Modal title="Confirmar importación de nómina" closeDisabled={ocupada} onClose={() => { if (!ocupada) setConfirmando(false); }}>
      <p>Se guardarán los registros revisados en <strong>{comparsa.nombre}</strong>, edición {edicion.nombre}, junto con sus evaluaciones seleccionadas.</p>
      <p>La importación completa se revierte si falla una validación.</p>
      <div className={styles.acciones}><Button variant="secondary" disabled={ocupada} onClick={() => setConfirmando(false)}>Cancelar</Button>
        <Button disabled={ocupada} onClick={guardar}>{ocupada ? "Importando…" : "Confirmar y guardar"}</Button></div>
    </Modal>}
  </section>;
}
