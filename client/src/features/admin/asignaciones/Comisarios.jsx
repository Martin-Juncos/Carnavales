import { useEffect, useState } from "react";
import { Button } from "../../../components/Button/Button.jsx";
import { Modal } from "../../../components/Modal/Modal.jsx";

function etiqueta(noche) {
  return `${noche.edicion} ${noche.anio} · ${noche.nombre}${noche.tipo === "PREMIACION" ? " (premiación)" : ""}`;
}

function Alta({ api, noche, comisarios, alGuardar, actualizar }) {
  const [usuarioId, seleccionar] = useState("");
  const [texto, escribir] = useState("");
  const [pedido, revisar] = useState(null);
  const [enviando, enviar] = useState(false);
  const [error, informar] = useState("");
  const usuario = comisarios.find(c => c.id === usuarioId);
  const ayudantes = texto.split("\n").map(n => n.normalize().trim().replace(/\s+/g, " ")).filter(Boolean);
  const repetidos = new Set(ayudantes.map(n => n.toLowerCase())).size !== ayudantes.length;

  function preparar(evento) {
    evento.preventDefault();
    if (!usuario || ayudantes.length < 3 || repetidos) return;
    informar("");
    revisar({ usuarioId, ayudantes, confirmar: true, operationId: crypto.randomUUID() });
  }

  async function confirmar() {
    enviar(true);
    informar("");
    try {
      const resultado = await api.designarComisario(noche.edicionId, noche.id, pedido);
      if (resultado.ok) {
        alGuardar({ nombre: usuario.nombre, ayudantes });
      } else if ([404, 409, 422].includes(resultado.status)) {
        actualizar("Cambió la jornada o el acceso del Comisario. Revisá la designación actual.");
      } else {
        informar("No se pudo registrar la designación. Revisá los datos y tus permisos.");
      }
    } catch {
      informar("No se recibió respuesta. Podés volver a confirmar con la misma operación.");
    } finally {
      enviar(false);
    }
  }

  if (!comisarios.length) return <p>Asigná el rol Comisario desde Personas y accesos para habilitar la selección.</p>;
  return (
    <>
      <p>Los ayudantes se registran por nombre y no reciben acceso al sistema.</p>
      <form onSubmit={preparar}>
        <label>Comisario
          <select name="comisarioUsuarioId" value={usuarioId} onChange={e => seleccionar(e.target.value)} required>
            <option value="">Elegí una cuenta</option>
            {comisarios.map(c => <option key={c.id} value={c.id}>{c.nombre} · {c.correo}</option>)}
          </select>
        </label>
        <label>Ayudantes (mínimo tres, uno por línea)
          <textarea name="ayudantes" rows={4} value={texto} onChange={e => escribir(e.target.value)} required />
        </label>
        <Button type="submit" disabled={!usuario || ayudantes.length < 3 || repetidos}>Revisar designación</Button>
      </form>
      {repetidos && <p role="alert">Hay nombres repetidos. Identificá a cada ayudante por separado.</p>}
      {pedido && (
        <Modal title="Designar Comisario" onClose={() => revisar(null)} closeDisabled={enviando}
          footer={<>
            <Button variant="secondary" disabled={enviando} onClick={() => revisar(null)}>Cancelar</Button>
            <Button disabled={enviando} onClick={confirmar}>Confirmar designación</Button>
          </>}>
          <p>{etiqueta(noche)}</p>
          <p>Comisario: {usuario.nombre} · {usuario.correo}</p>
          <p>Ayudantes: {ayudantes.join(", ")}</p>
          <p>Esta cuenta tendrá acceso a la jornada. Solo puede haber un Comisario activo.</p>
          {error && <p role="alert">{error}</p>}
        </Modal>
      )}
    </>
  );
}

export function Comisarios({ api }) {
  const [contexto, cargar] = useState(null);
  const [nocheId, elegir] = useState("");
  const [aviso, avisar] = useState("");
  const [revision, recargar] = useState(0);
  const noche = contexto?.noches?.find(n => n.id === nocheId);

  useEffect(() => {
    let vigente = true;
    api.contextoComisarios().then(res => {
      if (vigente) cargar(res.ok ? res.cuerpo : false);
    }).catch(() => { if (vigente) cargar(false); });
    return () => { vigente = false; };
  }, [api, revision]);

  function actualizar(mensaje) {
    avisar(mensaje);
    cargar(null);
    elegir("");
    recargar(n => n + 1);
  }

  function guardar(designacion) {
    cargar({ ...contexto, noches: contexto.noches.map(n => n.id === nocheId ? { ...n, designacion } : n) });
    avisar("Designación registrada.");
  }

  return (
    <section>
      <h2>Comisario de Corsos</h2>
      {aviso && <p role="status">{aviso}</p>}
      {contexto === null && <p role="status">Cargando jornadas…</p>}
      {contexto === false && <p role="alert">No se pudieron consultar las jornadas.</p>}
      {contexto && !contexto.noches.length && <p>Todavía no hay jornadas disponibles.</p>}
      {contexto?.noches?.length > 0 && (
        <label>Jornada
          <select name="jornadaComisarioId" value={nocheId} onChange={e => { elegir(e.target.value); avisar(""); }}>
            <option value="">Elegí el evento y la jornada</option>
            {contexto.noches.map(n => (
              <option key={n.id} value={n.id}>{etiqueta(n)} · {n.designacion?.nombre ?? "Sin designar"}</option>
            ))}
          </select>
        </label>
      )}
      {noche && (noche.designacion ? (
        <>
          <h3>Comisario: {noche.designacion.nombre}</h3>
          <p>Ayudantes: {noche.designacion.ayudantes.join(", ")}</p>
        </>
      ) : (
        <Alta key={noche.id} api={api} noche={noche} comisarios={contexto.comisarios}
          alGuardar={guardar} actualizar={actualizar} />
      ))}
      {contexto === false && <Button onClick={() => actualizar("")}>Reintentar</Button>}
    </section>
  );
}
