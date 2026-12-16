import { useEffect, useRef, useState } from "react";
import { Button } from "../../components/Button/Button.jsx";
import styles from "./Controles.module.css";

const grupos = {
  total: "Total", bailarines: "Bailarines", menores: "Bailarines de 4 a 11 años",
  ritmistas: "Ritmistas", mayores11: "Mayores de 11 entre ritmistas",
};
const campos = {
  participantes: "Participantes involucrados", evidencia: "Referencia de evidencia",
  servicio: "Comunicación al servicio técnico", coc: "Comunicación a la COC",
  descargo: "Descargo", resolucion: "Resolución de la COC",
};
const fecha = new Intl.DateTimeFormat("es-AR", {
  timeZone: "America/Argentina/Cordoba", dateStyle: "short", timeStyle: "medium",
});

function diferencia(valor) {
  if (valor == null) return "—";
  return valor < 0 ? `−${-valor}` : valor > 0 ? `+${valor}` : "0";
}

function Conteo({ limites, registrar }) {
  const [valores, cambiar] = useState({});
  const [error, avisar] = useState("");
  function enviar(evento) {
    evento.preventDefault();
    const datos = { listaConsultada: evento.currentTarget.elements.lista.checked };
    for (const columna of ["declarado", "observado"]) {
      const grupo = Object.fromEntries(Object.keys(grupos).map(k => [k, Number(valores[`${k}-${columna}`])]));
      if (grupo.bailarines + grupo.ritmistas > grupo.total || grupo.menores > grupo.bailarines || grupo.mayores11 > grupo.ritmistas) {
        avisar(`Revisá el grupo ${columna}: los subgrupos no pueden superar su grupo ni la suma de bailarines y ritmistas superar el total.`);
        return;
      }
      datos[columna] = grupo;
    }
    const notas = evento.currentTarget.elements.notas.value.trim();
    if (notas) datos.observaciones = notas;
    avisar("");
    registrar("CONTEO", datos);
  }
  return (
    <form onSubmit={enviar}>
      <h4>Control de integrantes</h4>
      <p>Contá desde el pitido de salida hasta el ingreso del último integrante. Incluí al grupo musical en batería.</p>
      <div className={styles.tabla}>
        <span>Grupo</span><span>Declarado</span><span>Observado</span><span>Dif.</span>
      </div>
      {Object.entries(grupos).map(([clave, nombre]) => {
        const a = valores[`${clave}-declarado`];
        const b = valores[`${clave}-observado`];
        return (
          <div key={clave} className={styles.tabla}>
            <span>{nombre}
              {limites && <small>{clave === "menores" ? "Máximo" : "Mínimo"}: {limites[clave]}</small>}
            </span>
            {["declarado", "observado"].map(columna => {
              const id = `${clave}-${columna}`;
              return <input key={id} id={id} name={id} aria-label={`${nombre} ${columna}`} required type="number" min="0" step="1"
                inputMode="numeric" value={valores[id] ?? ""}
                onChange={e => cambiar({ ...valores, [id]: e.target.value })} />;
            })}
            <strong>{a && b ? diferencia(Number(b) - Number(a)) : "—"}</strong>
          </div>
        );
      })}
      <label><input name="lista" type="checkbox" /> Consulté la lista de buena fe</label>
      <label>Observaciones<textarea name="notas" maxLength={2000} /></label>
      {error && <p role="alert">{error}</p>}
      <Button type="submit">Registrar conteo</Button>
    </form>
  );
}

function Incidente({ registrar, origen, cancelar }) {
  const [error, avisar] = useState("");
  function enviar(evento) {
    evento.preventDefault();
    const formulario = new FormData(evento.currentTarget);
    const datos = {};
    for (const clave of Object.keys(campos)) {
      const valor = formulario.get(clave).trim();
      if (valor) datos[clave] = valor;
    }
    if (origen) {
      if (!Object.keys(datos).length) return avisar("Completá al menos un dato para ampliar el incidente.");
      datos.incidenteId = origen.operationId;
    } else {
      datos.descripcion = formulario.get("descripcion").trim();
      if (!datos.descripcion) return avisar("Describí lo ocurrido.");
    }
    const momento = formulario.get("momento");
    avisar("");
    const instante = momento ? new Date(`${momento}-03:00`) : new Date();
    if (!Number.isFinite(instante.getTime())) return avisar("Revisá la fecha y la hora del hecho.");
    registrar(origen ? "AMPLIACION" : "INCIDENTE", datos, instante.toISOString());
  }
  return (
    <form onSubmit={enviar}>
      <h4>{origen ? `Ampliar: ${origen.datos.descripcion}` : "Nuevo incidente"}</h4>
      <label>Momento en Goya (vacío: hora actual)<input type="datetime-local" name="momento" /></label>
      {!origen && <label>Descripción<textarea required name="descripcion" maxLength={2000} /></label>}
      <div className={styles.campos}>
        {Object.entries(campos).map(([clave, nombre]) =>
          <label key={clave}>{nombre}<textarea name={clave} maxLength={2000} /></label>)}
      </div>
      {error && <p role="alert">{error}</p>}
      <div className={styles.acciones}>
        <Button type="submit">{origen ? "Guardar ampliación" : "Registrar incidente"}</Button>
        {origen && <Button variant="secondary" onClick={cancelar}>Cancelar</Button>}
      </div>
    </form>
  );
}

function Historial({ items, ampliar, soloLectura }) {
  return (
    <section>
      <h4>Historial de registros</h4>
      {!items.length && <p>Todavía no hay registros.</p>}
      {items.slice().reverse().map(item => {
        const { datos, tipo, observadaEn, version } = item;
        const origen = items.find(i => i.operationId === datos.incidenteId);
        return (
          <article key={item.operationId}>
            <strong>#{version} · {fecha.format(new Date(observadaEn))}</strong>
            <p>{item.pendiente ? "Pendiente de recepción" : "Recibido"}</p>
            {tipo === "CONTEO" ? (
              <>
                <p>Conteo registrado</p>
                <p>Declarado → observado (diferencia)</p>
                {Object.entries(grupos).map(([k, nombre]) => (
                  <div key={k}>{nombre}: {datos.declarado[k]} → {datos.observado[k]} ({diferencia(item.diferencias?.[k])})</div>
                ))}
                {!!item.alertas?.length && <p role="status">Revisar composición: {item.alertas.map(k => grupos[k]).join(", ")}. Sin sanción automática.</p>}
                <p>Lista de buena fe: {datos.listaConsultada ? "consultada" : "sin consultar"}</p>
                {datos.observaciones && <p>{datos.observaciones}</p>}
              </>
            ) : (
              <>
                <p>{origen ? `Ampliación del incidente #${origen.version}: ${origen.datos.descripcion}` : datos.descripcion}</p>
                {Object.entries(campos).map(([k, nombre]) => datos[k] && <p key={k}>{nombre}: {datos[k]}</p>)}
                {!soloLectura && tipo === "INCIDENTE" && <Button variant="secondary" onClick={() => ampliar(item)}>Agregar información</Button>}
              </>
            )}
          </article>
        );
      })}
    </section>
  );
}

export function Controles({ datos: contexto, jornada, pasada, volver, registrar: guardar, conflicto }) {
  const [origen, ampliar] = useState(null);
  const ampliacion = useRef(null);
  useEffect(() => {
    if (origen) ampliacion.current?.scrollIntoView?.({ block: "start" });
  }, [origen]);
  function registrar(tipo, datos, observadaEn = new Date().toISOString()) {
    const ok = guardar({ tipo, datos, observadaEn, version: contexto.items.length, operationId: crypto.randomUUID() });
    if (ok && tipo === "AMPLIACION") ampliar(null);
  }
  return (
    <section className={styles.control}>
      <h3>{jornada.nombre} · {pasada?.comparsa ?? "Incidentes de la jornada"}</h3>
      <Button variant="secondary" onClick={volver}>Volver al programa</Button>
      {contexto?.soloLectura && <p>Solo consulta. La jornada está suspendida o se registró un cierre.</p>}
      {contexto && !contexto.soloLectura && (
        <fieldset disabled={conflicto}>
          {pasada && <Conteo key={`conteo-${contexto.items.filter(i => i.tipo === "CONTEO").length}`}
            limites={contexto.limites} registrar={registrar} />}
          <Incidente key={`incidente-${contexto.items.filter(i => i.tipo === "INCIDENTE").length}`} registrar={registrar} />
          {origen && <div ref={ampliacion}>
            <Incidente key={origen.operationId} registrar={registrar} origen={origen} cancelar={() => ampliar(null)} />
          </div>}
        </fieldset>
      )}
      {contexto && <Historial items={contexto.items} soloLectura={contexto.soloLectura || conflicto || !!origen}
        ampliar={ampliar} />}
    </section>
  );
}
