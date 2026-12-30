import { useRef, useState } from "react";
import styles from "./SimulacionResultados.module.css";
import resultadosStyles from "./ResultadosEdicion.module.css";

const numero = (valor) => valor === null ? "Ver candidatos empatados" : Number(valor).toFixed(2).replace(".", ",");
const formula = ({ seleccionNominado, acumulacionIndividuales }) =>
  `${seleccionNominado === "MEJOR_POR_NOCHE" ? "Mejor por noche" : "Mejor promedio final"} + ${acumulacionIndividuales === "PROMEDIO_NOCHES" ? "promedio de tres noches" : "suma de tres noches"}`;

export function SimulacionResultados({ api, edicionId }) {
  const [resultado, setResultado] = useState(null);
  const [seleccion, setSeleccion] = useState("A");
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const pendiente = useRef(false);
  const escenario = resultado?.escenarios.find((e) => e.codigo === seleccion);

  async function comparar() {
    if (pendiente.current) return;
    pendiente.current = true;
    setCargando(true);
    setError("");
    setResultado(null);
    try {
      const respuesta = await api.simularResultados(edicionId);
      if (!respuesta.ok) {
        setError(respuesta.cuerpo?.mensaje ?? "No se pudo ejecutar la simulación. Revisá que las tres noches estén cerradas y el escrutinio abierto.");
      } else {
        setResultado(respuesta.cuerpo);
      }
    } catch {
      setError("No hay conexión con la API. Podés volver a intentar.");
    } finally {
      pendiente.current = false;
      setCargando(false);
    }
  }

  return (
    <section className={styles.panel} aria-label="Simulación de resultados" aria-busy={cargando}>
      <h4>Comparar opciones de cálculo</h4>
      <p className={styles.aviso}><strong>Simulación: resultados no oficiales</strong></p>
      <p>Estos valores sirven para comparar alternativas. La organización todavía debe aprobar la fórmula; no se pueden publicar ni usar como actas oficiales.</p>
      <div className={resultadosStyles.acciones}>
        <button type="button" disabled={cargando} onClick={() => void comparar()}>
          {cargando ? "Calculando simulación…" : "Comparar las cuatro fórmulas"}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {resultado && <>
        <p role="status">Simulación calculada para {resultado.edicion.nombre}. No se adjudican posiciones ni premios.</p>
        <p>Generada: {new Date(resultado.generadoEn).toLocaleString("es-AR")}</p>
        <details className={styles.detalle}><summary>¿Qué significa cada opción?</summary><ul>{resultado.escenarios.map((e) => <li key={e.codigo}><strong>{e.codigo}:</strong> {formula(e.formula)}</li>)}</ul></details>
        <div className={styles.tabla} tabIndex={0} role="region" aria-label="Comparación de totales">
          <table>
            <caption>Totales simulados por comparsa</caption>
            <thead><tr><th scope="col">Comparsa</th>{resultado.escenarios.map((e) => <th scope="col" key={e.codigo}>Escenario {e.codigo}</th>)}</tr></thead>
            <tbody>{resultado.escenarios[0].comparsas.map((c) => <tr key={c.comparsaId}>
              <th scope="row">{c.nombre}{c.excluidaCampeonato && " (excluida del campeonato)"}</th>
              {resultado.escenarios.map((e) => <td key={e.codigo}>{numero(e.comparsas.find((comparsa) => comparsa.comparsaId === c.comparsaId).total)}</td>)}
            </tr>)}</tbody>
          </table>
        </div>
        <label className={styles.selector}>Detalle del escenario
          <select value={seleccion} onChange={(e) => setSeleccion(e.target.value)}>
            {resultado.escenarios.map((e) => <option key={e.codigo} value={e.codigo}>{e.codigo}: {formula(e.formula)}</option>)}
          </select>
        </label>
        <details className={styles.detalle}><summary>Cómo leer los importes</summary><p>Las notas de cada noche se muestran antes de los descuentos. Los descuentos se aplican una sola vez al total. Los parciales se muestran con dos decimales; el cálculo conserva la precisión completa.</p></details>
        {escenario.comparsas.map((c) => <details key={c.comparsaId} className={styles.detalle}>
          <summary>{c.nombre} — Total simulado: {numero(c.total)}</summary>
          <dl className={styles.totales}>
            <div><dt>Generales brutos</dt><dd>{numero(c.generalesBruto)}</dd></div>
            <div><dt>Individuales computados</dt><dd>{numero(c.individuales)}</dd></div>
            <div><dt>Descuento en rubros</dt><dd>{numero(c.descuentoRubros)}</dd></div>
            <div><dt>Descuento general</dt><dd>{numero(c.descuentoGeneral)}</dd></div>
            <div><dt>Total simulado</dt><dd>{numero(c.total)}</dd></div>
          </dl>
          <p>Los descuentos se informan íntegros; se conserva el mínimo de cero sin trasladar excedentes a otros rubros.</p>
          <div className={styles.tabla}>
            <table><caption>Desglose nocturno de {c.nombre}</caption>
              <thead><tr><th scope="col">Noche</th><th scope="col">Generales brutos</th><th scope="col">Individuales antes de acumular</th></tr></thead>
              <tbody>{c.noches.map((n) => <tr key={n.nocheId}><th scope="row">{resultado.noches.find((x) => x.id === n.nocheId)?.nombre}</th><td>{numero(n.generales)}</td><td>{numero(n.individuales)}</td></tr>)}</tbody>
            </table>
          </div>
          <p>Si varios nominados empatan en el promedio final con notas nocturnas distintas, se muestran todas las alternativas. No se inventa un subtotal nocturno único.</p>
          {c.rubrosIndividuales.map((r) => <details key={r.rubroId} className={styles.detalle}>
            <summary>{r.nombre} — Aporte: {numero(r.aporte)}</summary>
            {r.noches.map((n) => <div key={n.nocheId}>
              <strong>{resultado.noches.find((x) => x.id === n.nocheId)?.nombre}</strong>
              <ul>{n.candidatos.map((s) => <li key={s.sujetoId}>{s.nombre}: {numero(s.promedio)} esta noche; promedio final {numero(s.promedioFinal)}</li>)}</ul>
            </div>)}
          </details>)}
        </details>)}
      </>}
    </section>
  );
}
