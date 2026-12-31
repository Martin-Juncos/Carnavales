import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { createApp } from "../../src/app.js";
import { crearRutasAdminUsuarios } from "../../src/modules/usuarios/admin-usuarios.routes.js";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ErrorAsignacion } from "../../src/modules/votacion/asignaciones.js";
import { ErrorInvitacion } from "../../src/modules/usuarios/invitaciones.js";
import { ErrorConfiguracion } from "../../src/shared/configuracion.js";
import { ErrorDominio } from "../../src/shared/errores.js";
import { estadosDeError, manejarErrores } from "../../src/http/manejo-errores.js";

async function conServidor(app, run) {
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await run(base);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
}

// Captura los logs para comprobar que no filtran el error original.
async function conLogCapturado(run) {
  const lineas = [];
  const original = console.error;
  console.error = (linea) => lineas.push(String(linea));
  try {
    await run(lineas);
  } finally {
    console.error = original;
  }
}

test("un error inesperado responde 500 controlado y se registra sin detalles internos", async () => {
  const mensajeInterno = "SELECT token FROM sesion WHERE token = 'secreto-abc'";
  const app = express();
  app.get("/boom", () => {
    throw new Error(`${mensajeInterno}\n    at modulo.js:1:1`);
  });
  app.use(manejarErrores);

  await conLogCapturado(async (lineas) => {
    await conServidor(app, async (base) => {
      const respuesta = await fetch(`${base}/boom`);
      assert.equal(respuesta.status, 500);
      assert.deepEqual(await respuesta.json(), {
        error: "error_interno",
        mensaje: "No se pudo completar la operación.",
      });
    });
    assert.equal(lineas.length, 1);
    assert.doesNotMatch(lineas.join("\n"), /SELECT|token|secreto|modulo\.js|at\s/);
  });
});

test("un cuerpo JSON inválido responde 400 con código de dominio", async () => {
  const app = express();
  app.use(express.json());
  app.post("/json", (request, response) => response.json(request.body));
  app.use(manejarErrores);

  await conServidor(app, async (base) => {
    const respuesta = await fetch(`${base}/json`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{ esto no es json",
    });
    assert.equal(respuesta.status, 400);
    assert.deepEqual(await respuesta.json(), {
      error: "campos_invalidos",
      mensaje: "El cuerpo debe ser un JSON válido.",
    });
  });
});

test("los errores de dominio se traducen sin manejadores locales", async () => {
  const app = express();
  app.get("/duplicado", () => {
    throw new ErrorAsignacion("asignacion_duplicada", "Ya existe una asignación activa.");
  });
  app.get("/datos", () => {
    throw new ErrorInvitacion("datos_invalidos", "No se pudo crear la cuenta con esos datos.");
  });
  app.use(manejarErrores);

  await conServidor(app, async (base) => {
    const duplicado = await fetch(`${base}/duplicado`);
    assert.equal(duplicado.status, 409);
    assert.deepEqual(await duplicado.json(), {
      error: "asignacion_duplicada",
      mensaje: "Ya existe una asignación activa.",
    });

    const datos = await fetch(`${base}/datos`);
    assert.equal(datos.status, 422);
    assert.deepEqual(await datos.json(), {
      error: "datos_invalidos",
      mensaje: "No se pudo crear la cuenta con esos datos.",
    });
  });
});

test("un router real conserva sus estados con el middleware compartido", async () => {
  const app = express();
  // Pool falso: devuelve lo justo para cada decisión del router de usuarios.
  const pool = {
    query: async (sql, parametros = []) => {
      if (sql.includes("FROM usuario_rol ur")) {
        return { rows: parametros[0] === "u-sin-rol" ? [] : [{ existe: 1 }] };
      }
      if (sql === "SELECT id FROM usuario WHERE id = $1") {
        return parametros[0] === "u-no" ? { rows: [] } : { rows: [{ id: parametros[0] }] };
      }
      if (sql === "DELETE FROM usuario WHERE id = $1") {
        const error = new Error("restricción");
        error.code = "23514";
        throw error;
      }
      throw new Error("consulta inesperada");
    },
  };
  app.use(
    "/api/admin/usuarios",
    crearRutasAdminUsuarios({
      pool,
      obtenerSesion: async (request) => {
        const id = request.headers["x-usuario-prueba"];
        return id ? { user: { id } } : null;
      },
    }),
  );

  await conServidor(app, async (base) => {
    const url = `${base}/api/admin/usuarios`;
    const sesion = { "x-usuario-prueba": "u-admin" };
    const borrar = (id, cabeceras) => fetch(`${url}/${id}`, { method: "DELETE", headers: cabeceras });

    const anonimo = await borrar("u-no");
    assert.equal(anonimo.status, 401);
    assert.deepEqual(await anonimo.json(), { error: "no_autenticado" });

    const sinRol = await borrar("u-no", { "x-usuario-prueba": "u-sin-rol" });
    assert.equal(sinRol.status, 403);
    assert.deepEqual(await sinRol.json(), { error: "sin_permiso" });

    const noEncontrado = await borrar("u-no", sesion);
    assert.equal(noEncontrado.status, 404);
    assert.deepEqual(await noEncontrado.json(), {
      error: "usuario_no_encontrado",
      mensaje: "El usuario no existe.",
    });

    const protegido = await borrar("u-protegido", sesion);
    assert.equal(protegido.status, 409);
    assert.deepEqual(await protegido.json(), {
      error: "usuario_protegido",
      mensaje: "No se puede eliminar al primer administrador.",
    });

    const invalido = await fetch(`${url}?limite=101`, { headers: sesion });
    assert.equal(invalido.status, 400);
    assert.equal((await invalido.json()).error, "parametros_invalidos");
  });
});

test("un cuerpo demasiado grande responde 413 controlado", async () => {
  const app = express();
  app.use(express.json({ limit: "10b" }));
  app.post("/json", (request, response) => response.json(request.body));
  app.use(manejarErrores);

  await conServidor(app, async (base) => {
    const respuesta = await fetch(`${base}/json`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ dato: "x".repeat(50) }),
    });
    assert.equal(respuesta.status, 413);
    assert.deepEqual(await respuesta.json(), {
      error: "cuerpo_demasiado_grande",
      mensaje: "El cuerpo de la petición es demasiado grande.",
    });
  });
});

test("si ya se enviaron cabeceras, se delega el cierre a Express", () => {
  const error = new Error("interno");
  const response = {
    headersSent: true,
    status: () => {
      throw new Error("no se debe responder dos veces");
    },
  };
  let propagado;
  manejarErrores(error, { method: "GET" }, response, (recibido) => {
    propagado = recibido;
  });
  assert.equal(propagado, error);
});

test("createApp usa el middleware global para los errores de sus rutas", async () => {
  // Sesión simulada y un pool que falla solo en la consulta de roles: la ruta
  // /api/mi-cuenta/roles pasa el error al middleware global de la aplicación.
  const pool = {
    query: async (sql) => {
      if (String(sql).includes("FROM usuario_rol")) {
        throw new Error("SELECT token FROM sesion; token=secreto-abc");
      }
      return { rows: [] };
    },
  };
  const auth = {
    api: { getSession: async () => ({ user: { id: "u-admin" } }) },
    handler: async () => {},
  };

  await conLogCapturado(async (lineas) => {
    await conServidor(createApp({ pool, auth }), async (base) => {
      const respuesta = await fetch(`${base}/api/mi-cuenta/roles`);
      assert.equal(respuesta.status, 500);
      assert.deepEqual(await respuesta.json(), {
        error: "error_interno",
        mensaje: "No se pudo completar la operación.",
      });
    });
    assert.doesNotMatch(lineas.join("\n"), /SELECT|token|secreto/);
  });
});

test("createApp permite crear una comparsa con un logo base64 de hasta 1 MB en /api/admin/ediciones/:edicionId/comparsas", async () => {
  const edicionId = "10000000-0000-0000-0000-000000000027";
  const logoDataUrl = `data:image/png;base64,${"A".repeat(1_398_104)}`;
  const logoDemasiadoGrande = `data:image/png;base64,${"A".repeat(1_400_000)}`;
  const client = {
    query: async (sql, params = []) => {
      const texto = String(sql);
      if (texto === "BEGIN" || texto === "COMMIT" || texto === "ROLLBACK") return { rows: [] };
      if (texto.includes("FROM edicion")) return { rows: [{ id: edicionId, estado: "CONFIGURING" }] };
      if (texto.includes("INSERT INTO comparsa")) {
        return {
          rows: [{
            id: "30000000-0000-0000-0000-000000000001",
            edicion_id: params[0],
            nombre: params[1],
            categoria: params[2],
            activa: params[3],
            logo_data_url: params[4],
            color_primario: params[5] ?? null,
          }],
        };
      }
      if (texto.includes("INSERT INTO auditoria")) return { rows: [] };
      return { rows: [] };
    },
    release: () => {},
  };
  const pool = {
    query: async (sql) => {
      if (String(sql).includes("FROM usuario_rol")) return { rows: [{ existe: 1 }] };
      return { rows: [] };
    },
    connect: async () => client,
  };
  const auth = {
    api: { getSession: async () => ({ user: { id: "u-admin" } }) },
    handler: async () => {},
  };

  await conServidor(createApp({ pool, auth }), async (base) => {
    const respuesta = await fetch(`${base}/api/admin/ediciones/${edicionId}/comparsas`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        nombre: "Comparsa Con Logo Grande",
        categoria: "PRIMERA",
        activa: true,
        logoDataUrl,
      }),
    });
    assert.equal(respuesta.status, 201);
    const creada = await respuesta.json();
    assert.equal(creada.nombre, "Comparsa Con Logo Grande");
    assert.equal(creada.logoDataUrl, logoDataUrl);

    const respuestaInvalida = await fetch(`${base}/api/admin/ediciones/${edicionId}/comparsas`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        nombre: "Comparsa Con Logo Excedido",
        categoria: "PRIMERA",
        activa: true,
        logoDataUrl: logoDemasiadoGrande,
      }),
    });
    assert.equal(respuestaInvalida.status, 400);
    const errorLogo = await respuestaInvalida.json();
    assert.equal(errorLogo.error, "logo_invalido");

    const participanteDemasiadoGrande = await fetch(`${base}/api/admin/ediciones/${edicionId}/participantes`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nombreCompleto: "X".repeat(150_000) }),
    });
    assert.equal(participanteDemasiadoGrande.status, 413);
  });
});

test("ErrorConfiguracion hereda de ErrorDominio, conserva detalles y traduce todos los códigos consolidados", async () => {
  const err = new ErrorConfiguracion("apertura_con_bloqueantes", "Pendientes.", { bloqueantes: [{ codigo: "x" }] });
  assert.ok(err instanceof ErrorDominio);
  assert.ok(err instanceof ErrorConfiguracion);

  const app = express();
  app.get("/bloqueantes", () => {
    throw err;
  });
  app.get("/noche-404", () => {
    throw new ErrorConfiguracion("noche_inexistente", "No existe.");
  });
  app.get("/noche-400", () => {
    throw new ErrorAsignacion("noche_inexistente", "No existe.", 400);
  });
  app.get("/desconocido", () => {
    throw new ErrorConfiguracion("codigo_no_registrado", "Genérico.");
  });
  app.use(manejarErrores);

  await conServidor(app, async (base) => {
    const rBloq = await fetch(`${base}/bloqueantes`);
    assert.equal(rBloq.status, 409);
    assert.deepEqual(await rBloq.json(), {
      error: "apertura_con_bloqueantes",
      mensaje: "Pendientes.",
      bloqueantes: [{ codigo: "x" }],
    });

    assert.equal((await fetch(`${base}/noche-404`)).status, 404);
    assert.equal((await fetch(`${base}/noche-400`)).status, 400);
    assert.equal((await fetch(`${base}/desconocido`)).status, 400);
  });

  // Muestra representativa por estado de la tabla única consolidada.
  const esperados = {
    version_inexistente: 404,
    categoria_inexistente: 404,
    participante_inexistente: 404,
    categoria_infantil_con_rubros_incompatibles: 409,
    orden_desfile_incompleto: 409,
    padron_congelado: 409,
    publicacion_con_bloqueantes: 409,
    clave_operacion_invalida: 400,
    candidatura_invalida: 400,
    datos_invalidos: 422,
    puntajes_invalidos: 422,
  };
  for (const [codigo, status] of Object.entries(esperados)) {
    assert.equal(estadosDeError[codigo], status, `${codigo} debe responder ${status}`);
  }
});

test("ningún módulo declara tablas estadosDeError locales duplicadas", () => {
  const modulosDir = fileURLToPath(new URL("../../src/modules/", import.meta.url));
  function recorrer(dir) {
    return readdirSync(dir).flatMap((nombre) => {
      const ruta = path.join(dir, nombre);
      if (statSync(ruta).isDirectory()) return recorrer(ruta);
      return /\.(js|mjs|cjs)$/.test(nombre) ? [ruta] : [];
    });
  }
  const conTablaLocal = recorrer(modulosDir).filter((archivo) =>
    /const\s+estadosDeError\w*\s*=/.test(readFileSync(archivo, "utf8")));
  assert.deepEqual(conTablaLocal, []);
});
