/*
 * Pruebas del alta de integrantes en una comparsa: se abre la comparsa en el lugar, se escribe
 * el nombre una sola vez y se marcan los rubros (agrupados por categoría) en los que está
 * nominado. El participante se crea una única vez. Depende de ConfiguracionEdicion,
 * Testing Library y vitest.
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { ConfiguracionEdicion } from "./components/ConfiguracionEdicion/ConfiguracionEdicion.jsx";

const edicionBase = {
  id: "e1",
  nombre: "Carnaval",
  anio: 2027,
  estado: "CONFIGURING",
  version: { id: "v1", numero: 1, estado: "BORRADOR" },
};

const categorias = [{ id: "cat-reina", nombre: "Reina", orden: 1 }];

const rubros = [
  { id: "r-reina", nombre: "Reina de Comparsas", tipoSujeto: "PERSONA", tipoRubro: "NOMINATIVO", categoriaId: "cat-reina", especialidadIds: ["esp1"] },
  { id: "r-porta", nombre: "Mejor Porta Estandarte", tipoSujeto: "PERSONA", tipoRubro: "NOMINATIVO", categoriaId: "cat-reina", especialidadIds: ["esp1"] },
  { id: "r-otro", nombre: "Mejor Traje Femenino", tipoSujeto: "PERSONA", tipoRubro: "NOMINATIVO", categoriaId: null, especialidadIds: ["esp1"] },
  { id: "r-bat", nombre: "Batería", tipoSujeto: "BATERIA", tipoRubro: "NOMINATIVO", categoriaId: "cat-reina", especialidadIds: ["esp1"] },
];

function montar(extra = {}, filasIniciales = []) {
  let filasPlanilla = filasIniciales;
  const crearParticipante = vi.fn(async (_e, cuerpo) => ({ ok: true, cuerpo: { ...cuerpo, id: "p-ana" } }));
  const crearSujetoComparsa = vi.fn(async (_e, _c, cuerpo) => ({ ok: true, cuerpo: { ...cuerpo, id: "s-ana" } }));
  const nominarEnRubro = vi.fn(async (_e, _v, rubroId, { sujetoId, especialidadId }) => {
    const fila = {
      id: `f-${rubroId}`, rubroId, sujetoId, sujetoNombre: "Ana Gómez", comparsaId: "c1",
      comparsaNombre: "Poramba", especialidadId, origen: "MANUAL", excluida: false,
    };
    filasPlanilla = [...filasPlanilla, fila];
    return { ok: true, cuerpo: fila };
  });

  render(<ConfiguracionEdicion
    edicion={edicionBase}
    alVolver={() => {}}
    api={{
      listarNochesEdicion: async () => ({ ok: true, cuerpo: { items: [] } }),
      listarEspecialidadesEdicion: async () => ({ ok: true, cuerpo: { items: [] } }),
      listarComparsas: async () => ({
        ok: true,
        cuerpo: { items: [{ id: "c1", nombre: "Poramba", categoria: "PRIMERA", activa: true }] },
      }),
      listarCategoriasRubro: async () => ({ ok: true, cuerpo: { items: categorias } }),
      listarRubros: async () => ({ ok: true, cuerpo: { items: rubros } }),
      listarPlanillaVersion: async () => ({ ok: true, cuerpo: { items: filasPlanilla } }),
      crearParticipante,
      crearSujetoComparsa,
      nominarEnRubro,
      ...extra,
    }}
  />);

  return { crearParticipante, crearSujetoComparsa, nominarEnRubro };
}

async function abrirIntegrantes() {
  fireEvent.click(screen.getByRole("button", { name: /Comparsas y figuras/ }));
  const secComparsas = within(await screen.findByRole("region", { name: "Comparsas" }));
  fireEvent.click(secComparsas.getByRole("button", { name: "Participantes de Poramba" }));
  const sec = within(await screen.findByRole("region", { name: "Participantes de Poramba" }));
  fireEvent.click(await sec.findByRole("button", { name: "Agregar integrante a Poramba" }));
  return sec;
}

const rubrosPareja = [
  { id: "r-cord", nombre: "Mejores Cordoneras del Carnaval", tipoSujeto: "PAREJA", tipoRubro: "NOMINATIVO", especialidadIds: ["esp1"] },
  { id: "r-baile", nombre: "Mejor pareja de baile", tipoSujeto: "PAREJA", tipoRubro: "NOMINATIVO", especialidadIds: ["esp1"] },
];

test("Reina Infantil: se nomina a la misma niña por traje y el segundo es opcional", async () => {
  const items = [
    { id: "ri", tipoSujeto: "PERSONA", nombre: "Reina Infantil", reinaInfantil: true },
    ...[1, 2].map((n) => ({ id: `t${n}`, padreId: "ri", nombre: `Traje ${n}`, tipoSujeto: "PERSONA", especialidadIds: ["esp1"] })),
  ];
  const api = montar({ listarRubros: async () => ({ ok: true, cuerpo: { items } }) });
  const sec = await abrirIntegrantes();
  expect(sec.queryByRole("checkbox", { name: "Reina Infantil" })).toBeNull();
  fireEvent.change(sec.getByLabelText("Nombre del integrante"), { target: { value: "Ana Gómez" } });
  fireEvent.click(sec.getByRole("checkbox", { name: /Traje 1/ }));
  fireEvent.click(sec.getByRole("button", { name: "Guardar integrante" }));
  await waitFor(() => expect(api.nominarEnRubro).toHaveBeenCalledTimes(1));
  expect(await sec.findByText("Opcional")).toBeVisible();
  expect(screen.queryByText(/rubro sin nadie/)).toBeNull();
  fireEvent.change(sec.getByLabelText("Nombre del integrante"), { target: { value: "Otra candidata" } });
  const formulario = within(sec.getByLabelText("Nombre del integrante").closest("form"));
  fireEvent.click(formulario.getByRole("checkbox", { name: /Traje 2/ }));
  fireEvent.click(sec.getByRole("button", { name: "Guardar integrante" }));
  expect(await sec.findByText(/Los dos trajes deben pertenecer/)).toBeVisible();
  expect(api.crearParticipante).toHaveBeenCalledTimes(1);
});

test("las parejas se cargan con dos nombres y rubros explícitos desde participantes", async () => {
  let filas = [];
  let sujetos = [];
  const nominarEnRubro = vi.fn(async (_e, _v, rubroId, { sujetoId, especialidadId }) => {
    const fila = { id: "f-cord", rubroId, sujetoId, especialidadId, sujetoNombre: sujetos[0].nombre, comparsaId: "c1", origen: "MANUAL" };
    filas = [fila];
    return { ok: true, cuerpo: fila };
  });
  const crearSujetoComparsa = vi.fn(async (_e, _c, datos) => {
    const sujeto = { id: "s-pareja", ...datos };
    sujetos = [sujeto];
    return { ok: true, cuerpo: sujeto };
  });
  const { crearParticipante } = montar({
    listarRubros: async () => ({ ok: true, cuerpo: { items: [...rubros, ...rubrosPareja] } }),
    listarSujetosComparsa: async () => ({ ok: true, cuerpo: { items: sujetos } }),
    listarPlanillaVersion: async () => ({ ok: true, cuerpo: { items: filas } }),
    crearSujetoComparsa,
    nominarEnRubro,
  });
  fireEvent.click(screen.getByRole("button", { name: /Comparsas y figuras/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Participantes de Poramba" }));
  fireEvent.click(await screen.findByRole("button", { name: "Agregar participante a Poramba" }));
  const formulario = within(screen.getByRole("form", { name: "Nuevo participante en Poramba" }));
  fireEvent.click(formulario.getByRole("checkbox", { name: "Mejores Cordoneras del Carnaval" }));
  expect(formulario.getByRole("checkbox", { name: "Reina de Comparsas" })).toBeDisabled();
  fireEvent.change(formulario.getByLabelText("Primer integrante"), { target: { value: "Ana Gómez" } });
  fireEvent.change(formulario.getByLabelText("Segundo integrante"), { target: { value: "Lucía Pérez" } });
  fireEvent.click(formulario.getByRole("button", { name: "Guardar pareja" }));
  expect(crearSujetoComparsa).not.toHaveBeenCalled();
  fireEvent.click(within(screen.getByRole("dialog", { name: "Registrar pareja" })).getByRole("button", { name: "Confirmar" }));
  const ficha = within(await screen.findByRole("group", { name: "Rubros de Ana Gómez y Lucía Pérez" }));
  expect(ficha.getByRole("checkbox", { name: "Mejores Cordoneras del Carnaval" })).toBeChecked();
  expect(ficha.getByRole("checkbox", { name: "Mejor pareja de baile" })).not.toBeChecked();
  expect(ficha.queryByRole("checkbox", { name: "Reina de Comparsas" })).toBeNull();
  expect(crearSujetoComparsa).toHaveBeenCalledWith("e1", "c1", { tipoSujeto: "PAREJA", nombre: "Ana Gómez y Lucía Pérez" });
  expect(crearParticipante).not.toHaveBeenCalled();
  expect(nominarEnRubro).toHaveBeenCalledTimes(1);
});

test("una pareja anterior sin nominación aparece en participantes y puede recibir un rubro", async () => {
  const { nominarEnRubro } = montar({
    listarRubros: async () => ({ ok: true, cuerpo: { items: rubrosPareja } }),
    listarSujetosComparsa: async () => ({ ok: true, cuerpo: { items: [{ id: "s-anterior", tipoSujeto: "PAREJA", nombre: "Ita vera", comparsaId: "c1" }] } }),
  });
  fireEvent.click(screen.getByRole("button", { name: /Comparsas y figuras/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Participantes de Poramba" }));
  const ficha = within(await screen.findByRole("group", { name: "Rubros de Ita vera" }));
  fireEvent.click(ficha.getByRole("checkbox", { name: "Mejores Cordoneras del Carnaval" }));
  fireEvent.click(within(screen.getByRole("dialog", { name: "Asignar rubro al participante" })).getByRole("button", { name: "Confirmar asignación" }));
  await waitFor(() => expect(nominarEnRubro).toHaveBeenCalledWith("e1", "v1", "r-cord", { sujetoId: "s-anterior", especialidadId: "esp1" }));
  expect(screen.queryByRole("option", { name: "Pareja de baile" })).toBeNull();
});

test("quitar y reponer un rubro generado conserva su fila anterior", async () => {
  let fila = {
    id: "f-vieja", sujetoId: "s-pareja", sujetoNombre: "Ana y Lucía", comparsaId: "c1",
    rubroId: "r-cord", especialidadId: "esp1", origen: "GENERADA", excluida: false,
  };
  const actualizarFilaPlanilla = vi.fn(async (_e, _v, _f, cambios) => {
    fila = { ...fila, ...cambios };
    return { ok: true, cuerpo: fila };
  });
  const eliminarFilaPlanilla = vi.fn();
  const { nominarEnRubro } = montar({
    listarRubros: async () => ({ ok: true, cuerpo: { items: rubrosPareja } }),
    listarSujetosComparsa: async () => ({ ok: true, cuerpo: { items: [{ id: "s-pareja", tipoSujeto: "PAREJA", nombre: "Ana y Lucía" }] } }),
    listarPlanillaVersion: async () => ({ ok: true, cuerpo: { items: [fila] } }),
    actualizarFilaPlanilla,
    eliminarFilaPlanilla,
  });
  fireEvent.click(screen.getByRole("button", { name: /Comparsas y figuras/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Participantes de Poramba" }));
  const ficha = within(await screen.findByRole("group", { name: "Rubros de Ana y Lucía" }));
  fireEvent.click(ficha.getByRole("checkbox", { name: "Mejores Cordoneras del Carnaval" }));
  expect(actualizarFilaPlanilla).not.toHaveBeenCalled();
  fireEvent.click(within(screen.getByRole("dialog", { name: "Quitar participante del rubro" })).getByRole("button", { name: "Confirmar" }));
  await waitFor(() => expect(ficha.getByRole("checkbox", { name: "Mejores Cordoneras del Carnaval" })).not.toBeChecked());
  fireEvent.click(ficha.getByRole("checkbox", { name: "Mejores Cordoneras del Carnaval" }));
  fireEvent.click(within(screen.getByRole("dialog", { name: "Asignar rubro al participante" })).getByRole("button", { name: "Confirmar asignación" }));
  await waitFor(() => expect(ficha.getByRole("checkbox", { name: "Mejores Cordoneras del Carnaval" })).toBeChecked());
  expect(actualizarFilaPlanilla).toHaveBeenNthCalledWith(1, "e1", "v1", "f-vieja", { excluida: true });
  expect(actualizarFilaPlanilla).toHaveBeenNthCalledWith(2, "e1", "v1", "f-vieja", { excluida: false });
  expect(eliminarFilaPlanilla).not.toHaveBeenCalled();
  expect(nominarEnRubro).not.toHaveBeenCalled();
});

test("corregir una pareja anterior pide ambos nombres y conserva su identidad", async () => {
  let sujeto = { id: "s-pareja", tipoSujeto: "PAREJA", nombre: "Ita vera" };
  const actualizarSujeto = vi.fn(async (_e, _s, datos) => {
    sujeto = { ...sujeto, ...datos };
    return { ok: true, cuerpo: sujeto };
  });
  montar({
    listarRubros: async () => ({ ok: true, cuerpo: { items: rubrosPareja } }),
    listarSujetosComparsa: async () => ({ ok: true, cuerpo: { items: [sujeto] } }),
    actualizarSujeto,
  });
  fireEvent.click(screen.getByRole("button", { name: /Comparsas y figuras/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Participantes de Poramba" }));
  fireEvent.click(await screen.findByRole("button", { name: "Editar integrantes de Ita vera" }));
  const modal = within(screen.getByRole("dialog", { name: "Editar integrantes de la pareja" }));
  fireEvent.change(modal.getByLabelText("Primer integrante"), { target: { value: "Ana Gómez" } });
  fireEvent.click(modal.getByRole("button", { name: "Confirmar" }));
  expect(actualizarSujeto).not.toHaveBeenCalled();
  fireEvent.change(modal.getByLabelText("Segundo integrante"), { target: { value: "Lucía Pérez" } });
  fireEvent.click(modal.getByRole("button", { name: "Confirmar" }));
  await screen.findByRole("group", { name: "Rubros de Ana Gómez y Lucía Pérez" });
  expect(actualizarSujeto).toHaveBeenCalledWith("e1", "s-pareja", { nombre: "Ana Gómez y Lucía Pérez" });
});

test("un fallo de nominación permite reintentar sin crear otra pareja", async () => {
  let sujetos = [];
  const crearSujetoComparsa = vi.fn(async (_e, _c, cuerpo) => {
    sujetos = [{ ...cuerpo, id: "s-pareja" }];
    return { ok: true, cuerpo: sujetos[0] };
  });
  const nominarEnRubro = vi.fn()
    .mockResolvedValueOnce({ ok: false, cuerpo: { mensaje: "No se pudo asignar el rubro." } })
    .mockResolvedValueOnce({ ok: true, cuerpo: { id: "f-nueva", sujetoId: "s-pareja", rubroId: "r-cord", especialidadId: "esp1" } });
  montar({
    listarRubros: async () => ({ ok: true, cuerpo: { items: rubrosPareja } }),
    listarSujetosComparsa: async () => ({ ok: true, cuerpo: { items: sujetos } }),
    crearSujetoComparsa, nominarEnRubro,
  });
  fireEvent.click(screen.getByRole("button", { name: /Comparsas y figuras/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Participantes de Poramba" }));
  fireEvent.click(await screen.findByRole("button", { name: "Agregar participante a Poramba" }));
  const form = within(screen.getByRole("form", { name: "Nuevo participante en Poramba" }));
  fireEvent.click(form.getByRole("checkbox", { name: "Mejores Cordoneras del Carnaval" }));
  fireEvent.change(form.getByLabelText("Primer integrante"), { target: { value: "Ana" } });
  fireEvent.change(form.getByLabelText("Segundo integrante"), { target: { value: "Lucía" } });
  fireEvent.click(form.getByRole("button", { name: "Guardar pareja" }));
  fireEvent.click(within(screen.getByRole("dialog", { name: "Registrar pareja" })).getByRole("button", { name: "Confirmar" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo asignar el rubro.");
  expect(form.getByLabelText("Segundo integrante")).toHaveValue("Lucía");
  fireEvent.click(form.getByRole("button", { name: "Sumar rubros" }));
  fireEvent.click(within(screen.getByRole("dialog", { name: "Registrar pareja" })).getByRole("button", { name: "Confirmar" }));
  await waitFor(() => expect(nominarEnRubro).toHaveBeenCalledTimes(2));
  expect(crearSujetoComparsa).toHaveBeenCalledTimes(1);
});

test("el alta muestra los rubros de persona agrupados por categoría y nomina en los marcados", async () => {
  const { crearParticipante, crearSujetoComparsa, nominarEnRubro } = montar();
  const sec = await abrirIntegrantes();

  // No aparece un campo de nombre por rubro: el formulario es único.
  expect(sec.queryByLabelText(/Nombre para/)).toBeNull();

  fireEvent.change(sec.getByLabelText("Nombre del integrante"), { target: { value: "Ana Gómez" } });

  // Todos los rubros de persona están a la vista, sin elegir antes una categoría; Batería
  // (que evalúa otro tipo de sujeto) no aparece.
  const rubrosDelIntegrante = within(sec.getByRole("group", { name: "Rubros en los que está nominado" }));
  expect(rubrosDelIntegrante.getByText("Reina")).toBeVisible();
  expect(rubrosDelIntegrante.getByText("Sin categoría")).toBeVisible();
  expect(rubrosDelIntegrante.getByRole("checkbox", { name: "Mejor Traje Femenino" })).toBeVisible();
  expect(rubrosDelIntegrante.queryByRole("checkbox", { name: "Batería" })).toBeNull();
  fireEvent.click(rubrosDelIntegrante.getByRole("checkbox", { name: "Reina de Comparsas" }));
  fireEvent.click(rubrosDelIntegrante.getByRole("checkbox", { name: "Mejor Porta Estandarte" }));
  fireEvent.click(sec.getByRole("button", { name: "Guardar integrante" }));

  const grupoAna = within(await sec.findByRole("group", { name: "Rubros de Ana Gómez" }));
  expect(grupoAna.getByRole("checkbox", { name: "Reina de Comparsas" })).toBeChecked();
  expect(grupoAna.getByRole("checkbox", { name: "Mejor Porta Estandarte" })).toBeChecked();
  expect(grupoAna.getByRole("checkbox", { name: "Mejor Traje Femenino" })).not.toBeChecked();
  // El formulario queda abierto y vacío para el siguiente integrante.
  expect(sec.getByLabelText("Nombre del integrante")).toHaveValue("");

  expect(crearParticipante).toHaveBeenCalledTimes(1);
  expect(crearParticipante).toHaveBeenCalledWith("e1", { nombreCompleto: "Ana Gómez", esMenor: false, activo: true });
  expect(crearSujetoComparsa).toHaveBeenCalledTimes(1);
  expect(nominarEnRubro).toHaveBeenCalledTimes(2);
  expect(nominarEnRubro).toHaveBeenCalledWith("e1", "v1", "r-reina", { sujetoId: "s-ana", especialidadId: "esp1" });
  expect(nominarEnRubro).toHaveBeenCalledWith("e1", "v1", "r-porta", { sujetoId: "s-ana", especialidadId: "esp1" });
});

test("escribir el nombre de un integrante existente le suma rubros sin crear otro participante", async () => {
  const filaAna = {
    id: "f-r-reina", rubroId: "r-reina", sujetoId: "s-ana", sujetoNombre: "Ana Gómez", comparsaId: "c1",
    comparsaNombre: "Poramba", especialidadId: "esp1", origen: "MANUAL", excluida: false,
  };
  const { crearParticipante, crearSujetoComparsa, nominarEnRubro } = montar({}, [filaAna]);
  const sec = await abrirIntegrantes();

  fireEvent.change(sec.getByLabelText("Nombre del integrante"), { target: { value: "  ana gómez " } });
  expect(sec.getByText(/ya es integrante de Poramba: se le suman los rubros que marques/)).toBeVisible();

  const rubrosDelIntegrante = within(sec.getByRole("group", { name: "Rubros en los que está nominado" }));
  const yaAsignado = rubrosDelIntegrante.getByRole("checkbox", { name: "Reina de Comparsas" });
  expect(yaAsignado).toBeChecked();
  expect(yaAsignado).toBeDisabled();
  fireEvent.click(rubrosDelIntegrante.getByRole("checkbox", { name: "Mejor Porta Estandarte" }));
  fireEvent.click(sec.getByRole("button", { name: "Sumar rubros" }));

  await waitFor(() => expect(nominarEnRubro).toHaveBeenCalledTimes(1));
  expect(nominarEnRubro).toHaveBeenCalledWith("e1", "v1", "r-porta", { sujetoId: "s-ana", especialidadId: "esp1" });
  expect(crearParticipante).not.toHaveBeenCalled();
  expect(crearSujetoComparsa).not.toHaveBeenCalled();
});

test("editar participante permite corregir el nombre y sumar un rubro omitido", async () => {
  const sujeto = {
    id: "s-ana", tipoSujeto: "PERSONA", participanteId: "p-ana",
    participanteNombre: "Ana Gómez", comparsaId: "c1",
  };
  const actualizarParticipante = vi.fn(async (_e, _p, datos) => ({ ok: true, cuerpo: { id: "p-ana", ...datos } }));
  const { nominarEnRubro } = montar({
    listarSujetosComparsa: async () => ({ ok: true, cuerpo: { items: [sujeto] } }),
    actualizarParticipante,
  }, [{
    id: "f-r-reina", rubroId: "r-reina", sujetoId: "s-ana", sujetoNombre: "Ana Gómez",
    comparsaId: "c1", comparsaNombre: "Poramba", especialidadId: "esp1", origen: "MANUAL",
  }]);
  fireEvent.click(screen.getByRole("button", { name: /Comparsas y figuras/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Participantes de Poramba" }));
  const ficha = within(await screen.findByRole("group", { name: "Rubros de Ana Gómez" }));
  fireEvent.click(await screen.findByRole("button", { name: "Editar participante" }));
  const formulario = within(screen.getByRole("form", { name: "Editar participante Ana Gómez" }));
  fireEvent.change(formulario.getByLabelText("Nombre del participante"), { target: { value: "Ana Benítez" } });
  fireEvent.click(formulario.getByRole("checkbox", { name: "Mejor Porta Estandarte" }));
  fireEvent.click(within(screen.getByRole("dialog", { name: "Editar participante" })).getByRole("button", { name: "Guardar cambios" }));
  await waitFor(() => expect(actualizarParticipante).toHaveBeenCalledWith("e1", "p-ana", { nombreCompleto: "Ana Benítez" }));
  expect(nominarEnRubro).toHaveBeenCalledWith("e1", "v1", "r-porta", { sujetoId: "s-ana", especialidadId: "esp1" });
});

test("un rubro de nominados con el cupo completo no se puede marcar en el alta", async () => {
  const rubrosConCupo = [
    ...rubros,
    { id: "r-bast", nombre: "Bastonera", tipoSujeto: "PERSONA", tipoRubro: "ALEATORIO", nominadosMaximosPorComparsa: 1, categoriaId: null, especialidadIds: ["esp1"] },
  ];
  const filaLucia = {
    id: "f-r-bast", rubroId: "r-bast", sujetoId: "s-lucia", sujetoNombre: "Lucía Benítez", comparsaId: "c1",
    comparsaNombre: "Poramba", especialidadId: "esp1", origen: "MANUAL", excluida: false,
  };
  montar({ listarRubros: async () => ({ ok: true, cuerpo: { items: rubrosConCupo } }) }, [filaLucia]);
  const sec = await abrirIntegrantes();

  expect(sec.getByText("1 de 1")).toBeVisible();
  const rubrosDelIntegrante = within(sec.getByRole("group", { name: "Rubros en los que está nominado" }));
  expect(rubrosDelIntegrante.getByRole("checkbox", { name: "Bastonera (cupo completo)" })).toBeDisabled();
});

test("no se puede agregar un integrante sin elegir al menos un rubro", async () => {
  const { crearParticipante } = montar();
  const sec = await abrirIntegrantes();

  fireEvent.change(sec.getByLabelText("Nombre del integrante"), { target: { value: "Ana Gómez" } });
  fireEvent.click(sec.getByRole("button", { name: "Guardar integrante" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("Elegí al menos un rubro para el integrante.");
  expect(crearParticipante).not.toHaveBeenCalled();
});

test("los sujetos con nombre que no son personas aparecen al abrir la comparsa", async () => {
  montar({
    listarSujetosComparsa: async () => ({
      ok: true,
      cuerpo: { items: [{ id: "s-carro", tipoSujeto: "CARRO", participanteId: null, nombre: "Carro 1: Templo", activo: true }] },
    }),
  });
  const sec = await abrirIntegrantes();

  const carros = within(await sec.findByRole("region", { name: "Carros, batería, banda y tema" }));
  expect(carros.getByText("Carro 1: Templo")).toBeVisible();
});

test("cada integrante muestra su representación y la puede editar", async () => {
  const actualizarSujeto = vi.fn(async (_e, _s, cambios) => ({ ok: true, cuerpo: { representacion: cambios.representacion } }));
  montar({
    listarSujetosComparsa: async () => ({
      ok: true,
      cuerpo: { items: [{ id: "s-ana", tipoSujeto: "PERSONA", participanteId: "p-ana", participanteNombre: "Ana Gómez", nombre: null, representacion: null, activo: true }] },
    }),
    actualizarSujeto,
  });
  const sec = await abrirIntegrantes();

  // La persona ya existe en el padrón, aunque todavía no tenga rubro.
  const ficha = within(await screen.findByRole("group", { name: "Rubros de Ana Gómez" }));
  fireEvent.click(ficha.getByRole("checkbox", { name: "Reina de Comparsas" }));
  fireEvent.click(within(screen.getByRole("dialog", { name: "Asignar rubro al participante" })).getByRole("button", { name: "Confirmar asignación" }));

  expect(await sec.findByText("Sin representación cargada.")).toBeVisible();
  fireEvent.click(sec.getByRole("button", { name: "Editar representación de Ana Gómez" }));
  fireEvent.change(sec.getByLabelText("Representa"), { target: { value: "Reina de Comparsa: Aldana" } });
  fireEvent.click(sec.getByRole("button", { name: "Guardar representación" }));
  fireEvent.click(within(screen.getByRole("dialog", { name: "Guardar representación" })).getByRole("button", { name: "Confirmar" }));

  await waitFor(() => expect(actualizarSujeto).toHaveBeenCalledWith("e1", "s-ana", { representacion: "Reina de Comparsa: Aldana" }));
  expect(await sec.findByText("Representa: Reina de Comparsa: Aldana")).toBeVisible();
});

test("marcar un rubro en la tarjeta de integrante pide confirmación en modal antes de nominar", async () => {
  const filaAna = {
    id: "f-r-reina", rubroId: "r-reina", sujetoId: "s-ana", sujetoNombre: "Ana Gómez", comparsaId: "c1",
    comparsaNombre: "Poramba", especialidadId: "esp1", origen: "MANUAL", excluida: false,
  };
  const { nominarEnRubro } = montar({}, [filaAna]);
  fireEvent.click(screen.getByRole("button", { name: /Comparsas y figuras/ }));
  const secComparsas = within(await screen.findByRole("region", { name: "Comparsas" }));
  fireEvent.click(secComparsas.getByRole("button", { name: "Participantes de Poramba" }));
  const sec = within(await screen.findByRole("region", { name: "Participantes de Poramba" }));
  const rubrosAna = within(await sec.findByRole("group", { name: "Rubros de Ana Gómez" }));

  fireEvent.click(rubrosAna.getByRole("checkbox", { name: "Mejor Porta Estandarte" }));
  expect(nominarEnRubro).not.toHaveBeenCalled();
  fireEvent.click(within(screen.getByRole("dialog", { name: "Asignar rubro al participante" })).getByRole("button", { name: "Cancelar" }));
  expect(nominarEnRubro).not.toHaveBeenCalled();

  fireEvent.click(rubrosAna.getByRole("checkbox", { name: "Mejor Porta Estandarte" }));
  fireEvent.click(within(screen.getByRole("dialog", { name: "Asignar rubro al participante" })).getByRole("button", { name: "Confirmar asignación" }));
  await waitFor(() => expect(nominarEnRubro).toHaveBeenCalledWith("e1", "v1", "r-porta", { sujetoId: "s-ana", especialidadId: "esp1" }));
});

test("los grupos se asocian por rubro con confirmación explícita, sin cruces ni UUIDs visibles, y respetan filas legadas", async () => {
  let filas = [
    {
      id: "f-grupo-legada",
      rubroId: "rg-pasistas",
      sujetoId: "s-grupo",
      sujetoNombre: "Escuadra Solar",
      comparsaId: "c1",
      comparsaNombre: "Poramba",
      especialidadId: "esp1",
      origen: "GENERADA",
      excluida: false,
    },
  ];
  const rubrosConGrupos = [
    ...rubros,
    { id: "rg-padre", nombre: "Escuadras", tipoSujeto: "GRUPO", tipoRubro: "NOMINATIVO", orden: 10 },
    { id: "rg-frente", padreId: "rg-padre", nombre: "Comisión de Frente", tipoSujeto: "GRUPO", tipoRubro: "NOMINATIVO", orden: 11, especialidadIds: ["esp1", "esp2"] },
    { id: "rg-pasistas", nombre: "Grupo de Pasistas", tipoSujeto: "GRUPO", tipoRubro: null, orden: 12, especialidadIds: ["esp1"] },
  ];
  const actualizarFilaPlanilla = vi.fn(async (_e, _v, filaId, cambios) => {
    filas = filas.map((f) => (f.id === filaId ? { ...f, ...cambios } : f));
    return { ok: true, cuerpo: filas.find((f) => f.id === filaId) };
  });
  const eliminarFilaPlanilla = vi.fn(async (_e, _v, filaId) => {
    filas = filas.filter((f) => f.id !== filaId);
    return { ok: true, cuerpo: null, status: 204 };
  });
  const nominarEnRubro = vi.fn(async (_e, _v, rubroId, { sujetoId, especialidadId }) => {
    const fila = {
      id: `f-${rubroId}-${especialidadId}`,
      rubroId,
      sujetoId,
      sujetoNombre: "Escuadra Solar",
      comparsaId: "c1",
      comparsaNombre: "Poramba",
      especialidadId,
      origen: "MANUAL",
      excluida: false,
    };
    filas = [...filas, fila];
    return { ok: true, cuerpo: fila };
  });

  montar({
    listarRubros: async () => ({ ok: true, cuerpo: { items: rubrosConGrupos } }),
    listarPlanillaVersion: async () => ({ ok: true, cuerpo: { items: filas } }),
    listarSujetosComparsa: async () => ({
      ok: true,
      cuerpo: { items: [{ id: "s-grupo", tipoSujeto: "GRUPO", participanteId: null, nombre: "Escuadra Solar", activo: true }] },
    }),
    nominarEnRubro,
    actualizarFilaPlanilla,
    eliminarFilaPlanilla,
  });

  fireEvent.click(screen.getByRole("button", { name: /Comparsas y figuras/ }));
  const secComparsas = within(await screen.findByRole("region", { name: "Comparsas" }));
  fireEvent.click(secComparsas.getByRole("button", { name: "Participantes de Poramba" }));

  const rubrosGrupoSec = within(await screen.findByRole("region", { name: "Rubros de Escuadra Solar" }));
  const cbFrente = rubrosGrupoSec.getByRole("checkbox", { name: "Escuadras › Comisión de Frente" });
  const cbPasistas = rubrosGrupoSec.getByRole("checkbox", { name: "Grupo de Pasistas" });
  expect(cbFrente).not.toBeChecked();
  expect(cbPasistas).toBeChecked();
  expect(rubrosGrupoSec.queryByText("esp1")).toBeNull();

  // Asociar a Comisión de Frente: cancelación no escribe, confirmación crea filas por cada especialidad.
  fireEvent.click(cbFrente);
  expect(nominarEnRubro).not.toHaveBeenCalled();
  fireEvent.click(within(screen.getByRole("dialog", { name: "Asociar grupo al rubro" })).getByRole("button", { name: "Cancelar" }));
  expect(nominarEnRubro).not.toHaveBeenCalled();

  fireEvent.click(cbFrente);
  fireEvent.click(within(screen.getByRole("dialog", { name: "Asociar grupo al rubro" })).getByRole("button", { name: "Confirmar asociación" }));

  await waitFor(() => expect(nominarEnRubro).toHaveBeenCalledTimes(2));
  expect(nominarEnRubro).toHaveBeenCalledWith("e1", "v1", "rg-frente", { sujetoId: "s-grupo", especialidadId: "esp1" });
  expect(nominarEnRubro).toHaveBeenCalledWith("e1", "v1", "rg-frente", { sujetoId: "s-grupo", especialidadId: "esp2" });
  await waitFor(() => expect(cbFrente).toBeChecked());

  // Quitar la asociación manual elimina sus dos filas MANUAL tras confirmación.
  fireEvent.click(cbFrente);
  fireEvent.click(within(screen.getByRole("dialog", { name: "Quitar grupo del rubro" })).getByRole("button", { name: "Confirmar" }));
  await waitFor(() => expect(eliminarFilaPlanilla).toHaveBeenCalledTimes(2));
  expect(eliminarFilaPlanilla).toHaveBeenCalledWith("e1", "v1", "f-rg-frente-esp1");
  expect(eliminarFilaPlanilla).toHaveBeenCalledWith("e1", "v1", "f-rg-frente-esp2");

  // Quitar una fila legada GENERADA en borrador la excluye sin borrarla.
  fireEvent.click(cbPasistas);
  fireEvent.click(within(screen.getByRole("dialog", { name: "Quitar grupo del rubro" })).getByRole("button", { name: "Confirmar" }));
  await waitFor(() => expect(actualizarFilaPlanilla).toHaveBeenCalledWith("e1", "v1", "f-grupo-legada", { excluida: true }));
  expect(eliminarFilaPlanilla).toHaveBeenCalledTimes(2);
});
