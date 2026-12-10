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
      cuerpo: { items: [{ id: "s-ana", tipoSujeto: "PERSONA", participanteId: "p-ana", nombre: null, representacion: null, activo: true }] },
    }),
    actualizarSujeto,
  });
  const sec = await abrirIntegrantes();

  // Se nomina a Ana para que aparezca su tarjeta.
  fireEvent.change(sec.getByLabelText("Nombre del integrante"), { target: { value: "Ana Gómez" } });
  fireEvent.click(within(sec.getByRole("group", { name: "Rubros en los que está nominado" })).getByRole("checkbox", { name: "Reina de Comparsas" }));
  fireEvent.click(sec.getByRole("button", { name: "Guardar integrante" }));
  await screen.findByRole("group", { name: "Rubros de Ana Gómez" });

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
