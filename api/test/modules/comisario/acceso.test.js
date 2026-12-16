import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { crearRutasAdminEdiciones } from "../../../src/modules/ediciones/admin-ediciones.routes.js";
import { crearRutasComisario } from "../../../src/modules/comisario/comisario.routes.js";
import { eliminarNoche } from "../../../src/modules/ediciones/configuracion-edicion.js";
import { retirarEdicion } from "../../../src/modules/ediciones/ediciones.js";
import { withIsolatedSchema } from "../../helpers/isolated-schema.js";

const url = process.env.TEST_DATABASE_URL?.trim();

test("Administración: designación única y auditable en competencia y premiación", { skip: !url }, async () => {
  await withIsolatedSchema(url, async (pool) => {
    const [edicion, noche, premios] = Array.from({ length: 3 }, () => randomUUID());
    await pool.query(`INSERT INTO usuario (id,nombre,correo,correo_verificado) VALUES
      ('a','Admin','admin@example.test',true), ('c','Ana','ana@example.test',true);
      INSERT INTO usuario_rol (usuario_id,rol_id,asignado_por)
      SELECT u.id,r.id,'a' FROM usuario u JOIN rol r
      ON r.codigo = CASE WHEN u.id='a' THEN 'ADMINISTRADOR' ELSE 'COMISARIO' END`);
    await pool.query("INSERT INTO edicion (id,nombre,anio,estado,creada_por) VALUES ($1,'Goya',2027,'CONFIGURING','a')", [edicion]);
    await pool.query(`INSERT INTO noche (id,edicion_id,orden,nombre,tipo,cuenta_para_puntaje) VALUES
      ($1,$3,1,'Primera','COMPETENCIA',true),($2,$3,4,'Premios','PREMIACION',false)`, [noche, premios, edicion]);
    let actor;
    const app = express();
    app.use(crearRutasAdminEdiciones({ pool, obtenerSesion: () => actor && { user: { id: actor } } }));
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}`;
    const datos = { confirmar: true, operationId: randomUUID(), usuarioId: "c", ayudantes: ["Eva","Luz","Leo"] };
    const alta = (id, cambios = {}, evento = edicion) => fetch(`${base}/${evento}/noches/${id}/comisario`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...datos, ...cambios }),
    });
    try {
      assert.equal((await alta(noche)).status, 401);
      actor = "c";
      assert.equal((await alta(noche)).status, 403);
      actor = "a";
      assert.equal((await alta(noche, { confirmar: false })).status, 400);
      assert.equal((await alta(noche, { ayudantes: ["Eva", "Luz"] })).status, 400);
      assert.equal((await alta(noche, { ayudantes: ["Eva", "Luz", " eva "] })).status, 400);
      assert.equal((await alta(noche, { usuarioId: "a" })).status, 422);
      assert.equal((await alta(noche, {}, randomUUID())).status, 404);
      assert.equal((await alta(premios)).status, 201);
      assert.equal((await alta(premios)).status, 200);
      assert.equal((await alta(premios, { ayudantes: ["Eva","Luz","Sol"] })).status, 409);
      const carrera = await Promise.all([alta(noche, { operationId: randomUUID() }), alta(noche, { operationId: randomUUID() })]);
      assert.deepEqual(carrera.map(r => r.status).sort(), [201, 409]);
      const contexto = await (await fetch(`${base}/comisarios/contexto`)).json();
      assert.deepEqual(contexto.comisarios.map(c => c.id), ["c"]);
      assert.deepEqual(contexto.noches.map(n => n.designacion.nombre), ["Ana","Ana"]);
      assert.equal((await pool.query(`SELECT 1 FROM auditoria WHERE operacion='comisario_designado'
        AND actor_id='a' AND edicion_id=$1`, [edicion])).rowCount, 2);
      await retirarEdicion(pool, { edicionId: edicion, actorId: "a" });
      assert.equal((await alta(premios)).status, 404);
    } finally {
      server.close();
    }
  });
});

async function conPasada(run, categoria = "PRIMERA") {
  return withIsolatedSchema(url, async (pool) => {
    const [edicion, noche, otra, comparsa, pasada] = Array.from({ length: 5 }, () => randomUUID());
    await pool.query(`INSERT INTO usuario (id,nombre,correo,correo_verificado) VALUES
      ('admin','Admin','admin@example.test',true), ('c','Ana','ana@example.test',true),
      ('otro','Otro','otro@example.test',true);
      INSERT INTO usuario_rol (usuario_id,rol_id,asignado_por)
      SELECT u.id,r.id,'admin' FROM usuario u JOIN rol r
      ON r.codigo = CASE WHEN u.id='admin' THEN 'ADMINISTRADOR' ELSE 'COMISARIO' END`);
    await pool.query("INSERT INTO edicion (id,nombre,anio,estado,creada_por) VALUES ($1,'Goya',2027,'CONFIGURING','admin')", [edicion]);
    await pool.query(`INSERT INTO noche (id,edicion_id,orden,nombre,tipo) VALUES
      ($1,$3,1,'Primera','COMPETENCIA'),($2,$3,2,'Segunda','COMPETENCIA')`, [noche, otra, edicion]);
    await pool.query("INSERT INTO comparsa (id,edicion_id,nombre,categoria) VALUES ($1,$2,'Aramí',$3)", [comparsa, edicion, categoria]);
    await pool.query(`INSERT INTO orden_presentacion (id,edicion_id,noche_id,comparsa_id,orden_presentacion)
      VALUES ($1,$2,$3,$4,1)`, [pasada, edicion, noche, comparsa]);
    await pool.query(`INSERT INTO designacion_comisario (edicion_id,noche_id,usuario_id,ayudantes)
      VALUES ($1,$2,'c',ARRAY['Eva','Luz','Leo'])`, [edicion, noche]);
    let actor;
    const app = express();
    app.use(crearRutasComisario({ pool, obtenerSesion: () => actor && { user: { id: actor } } }));
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const get = (ruta = "", opciones) => fetch(`http://127.0.0.1:${server.address().port}/noches${ruta}`, opciones);
    try {
      await run({ pool, get, edicion, noche, otra, pasada, sesion: id => { actor = id; } });
    } finally {
      server.close();
    }
  });
}

for (const categoria of ["PRIMERA", "AGRUPACION"]) {
  test(`Control: límites de edad y ritmistas en ${categoria}`, { skip: !url }, async () => {
    await conPasada(async ({ get, noche, pasada, sesion }) => {
      sesion("c");
      const grupo = { total: 120, bailarines: 91, menores: 31, ritmistas: 29, mayores11: 24 };
      const res = await get(`/${noche}/pasadas/${pasada}/controles`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ operationId: randomUUID(), observadaEn: new Date().toISOString(), tipo: "CONTEO", version: 0,
          datos: { declarado: grupo, observado: grupo, listaConsultada: false } }),
      });
      assert.equal(res.status, 201);
      const { items } = await res.json();
      assert.deepEqual(items[0].alertas, categoria === "PRIMERA" ? ["menores", "ritmistas", "mayores11"] : []);
    }, categoria);
  });
}

test("Control: composición de primera, incidentes de jornada y trazabilidad por pasada", { skip: !url }, async () => {
  await conPasada(async ({ pool, get, edicion, noche, otra, pasada, sesion }) => {
    const ruta = `/${noche}/pasadas/${pasada}/controles`;
    const general = `/${noche}/controles`;
    const post = (datos, destino = ruta) => get(destino, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(datos),
    });
    const registro = (tipo, version, datos) => ({ tipo, version, datos, operationId: randomUUID(), observadaEn: new Date().toISOString() });
    const declarado = { total: 120, bailarines: 90, menores: 30, ritmistas: 30, mayores11: 25 };
    const conteo = registro("CONTEO", 0, { declarado, observado: { ...declarado, total: 119, bailarines: 89 }, listaConsultada: true });
    assert.equal((await post(conteo)).status, 401);
    sesion("admin");
    assert.equal((await post(conteo)).status, 403);
    sesion("otro");
    assert.equal((await post(conteo)).status, 404);
    sesion("c");
    assert.equal((await post(conteo, ruta.replace(noche, otra))).status, 404);
    assert.equal((await post(conteo, general)).status, 400);
    for (const cambio of [{ menores: 91 }, { mayores11: 31 }, { total: 119 }, { total: 120.1 }, { bailarines: -1 }]) {
      const datos = { ...conteo.datos, observado: { ...declarado, ...cambio } };
      assert.equal((await post({ ...conteo, datos })).status, 400);
    }
    assert.equal((await post(conteo)).status, 201);
    assert.equal((await post(conteo)).status, 200);
    assert.equal((await post({ ...conteo, datos: { ...conteo.datos, observado: declarado } })).status, 409);
    const completo = registro("CONTEO", 1, { ...conteo.datos, observado: declarado });
    const carrera = await Promise.all([post(completo), post({ ...completo, operationId: randomUUID() })]);
    assert.deepEqual(carrera.map(r => r.status).sort(), [201, 409]);
    const falla = registro("INCIDENTE", 0, { descripcion: "Corte de sonido", servicio: "Avisado", coc: "Acta 3" });
    assert.equal((await post(falla, general)).status, 201);
    const respuesta = registro("AMPLIACION", 1, { incidenteId: falla.operationId, resolucion: "Justificado por COC" });
    assert.equal((await post(respuesta, general)).status, 201);
    assert.equal((await post({ ...respuesta, version: 2, operationId: randomUUID() })).status, 409);
    assert.equal((await post(registro("INCIDENTE", 2, { descripcion: "Demora de ingreso" }))).status, 201);
    assert.equal((await post(registro("INCIDENTE", 3, { descripcion: "Avería de carro", evidencia: "Foto 4" }))).status, 201);
    const { items } = await (await get(ruta)).json();
    assert.equal(items.length, 4);
    assert.deepEqual(items[0].alertas, ["total", "bailarines"]);
    assert.equal(items[0].diferencias.total, -1);
    assert.deepEqual(items[1].alertas, []);
    assert.equal((await (await get(general)).json()).items[1].datos.resolucion, "Justificado por COC");
    assert.equal((await pool.query("SELECT 1 FROM penalizacion")).rowCount, 0);
    assert.equal((await pool.query("SELECT 1 FROM auditoria WHERE operacion='control_desfile_registrado' AND actor_id='c'")).rowCount, 6);
    await assert.rejects(pool.query("UPDATE control_desfile SET datos='{}'"), { code: "23503" });
    await retirarEdicion(pool, { edicionId: edicion, actorId: "admin" });
    assert.equal((await get(general)).status, 404);
    await pool.query("SELECT eliminar_edicion_completa($1,'admin')", [edicion]);
    assert.equal((await pool.query("SELECT * FROM control_desfile")).rowCount, 0);
  });
});

test("Comisario: solo la sesión designada ve la programación vigente", { skip: !url }, async () => {
  await conPasada(async ({ pool, get, edicion, noche, otra, pasada, sesion }) => {
      assert.equal((await get()).status, 401);
      sesion("admin");
      assert.equal((await get()).status, 403);
      sesion("otro");
      assert.deepEqual(await (await get()).json(), { items: [] });
      assert.equal((await get(`/${noche}?usuarioId=c`)).status, 404);
      sesion("c");
      assert.equal((await get("/invalida")).status, 404);
      assert.equal((await get(`/${otra}`)).status, 404);
      const contexto = { id: noche, nombre: "Primera", estado: "DRAFT", edicion: { id: edicion, nombre: "Goya" } };
      assert.deepEqual(await (await get()).json(), { items: [contexto] });
      const detalle = await get(`/${noche}`);
      assert.equal(detalle.headers.get("cache-control"), "no-store");
      assert.deepEqual(await detalle.json(), {
        ...contexto, ayudantes: ["Eva", "Luz", "Leo"],
        pasadas: [{ id: pasada, orden: 1, comparsa: "Aramí", programadoEn: null, ingresoEn: null }],
      });
      await pool.query("UPDATE designacion_comisario SET revocada_en=now()");
      assert.equal((await get(`/${noche}`)).status, 404);
      await pool.query("DELETE FROM orden_presentacion WHERE id=$1", [pasada]);
      await assert.rejects(eliminarNoche(pool, { edicionId: edicion, nocheId: noche, actorId: "admin" }),
        { codigo: "noche_con_dependencias" });
      await assert.rejects(pool.query("DELETE FROM noche WHERE id=$1", [noche]), { code: "23503" });
      await pool.query(`INSERT INTO designacion_comisario (edicion_id,noche_id,usuario_id,ayudantes)
        VALUES ($1,$2,'c',ARRAY['Eva','Luz','Leo'])`, [edicion, otra]);
      assert.equal((await get(`/${otra}`)).status, 200);
      await retirarEdicion(pool, { edicionId: edicion, actorId: "admin" });
      assert.equal((await get(`/${otra}`)).status, 404);
      assert.deepEqual(await (await get()).json(), { items: [] });
      await pool.query("SELECT eliminar_edicion_completa($1,'admin')", [edicion]);
      assert.equal((await pool.query("SELECT * FROM designacion_comisario")).rowCount, 0);
  });
});

test("Cronometraje: medianoche, secuencia, reenvío, concurrencia y conservación", { skip: !url }, async () => {
  await conPasada(async ({ pool, get, edicion, noche, otra, pasada, sesion }) => {
    const ruta = `/${noche}/pasadas/${pasada}/marcas`;
    const marca = (tipo, version, hora) => ({
      tipo, version, operationId: randomUUID(), observadaEn: `2026-02-02T${hora}:00.000Z`,
    });
    const post = (datos, destino = ruta) => get(destino, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(datos),
    });
    const presencia = marca("PRESENCIA", 0, "02:45");
    assert.equal((await post(presencia)).status, 401);
    sesion("admin");
    assert.equal((await post(presencia)).status, 403);
    sesion("otro");
    assert.equal((await post(presencia)).status, 404);
    sesion("c");
    assert.equal((await post(presencia, ruta.replace(noche, otra))).status, 404);
    assert.equal((await post({ ...presencia, observadaEn: "ayer" })).status, 400);
    assert.equal((await post(marca("SALIDA", 0, "02:50"))).status, 409);
    assert.equal((await post(presencia)).status, 201);
    const carrera = await Promise.all([post(marca("INGRESO", 1, "02:55")), post(marca("INGRESO", 1, "02:55"))]);
    assert.deepEqual(carrera.map(r => r.status).sort(), [201, 409]);
    assert.equal((await post(presencia)).status, 200);
    assert.equal((await post({ ...presencia, tipo: "INGRESO" })).status, 409);
    assert.equal((await post(marca("INICIO_BATERIA", 2, "02:58"))).status, 201);
    assert.equal((await post(marca("FIN_BATERIA", 3, "02:57"))).status, 409);
    assert.equal((await post(marca("SALIDA", 3, "03:01"))).status, 409);
    assert.equal((await post(marca("INTERRUPCION", 3, "03:00"))).status, 201);
    assert.equal((await post(marca("REANUDACION", 4, "03:02"))).status, 201);
    assert.equal((await post(marca("FIN_BATERIA", 5, "03:05"))).status, 201);
    assert.equal((await post(marca("SALIDA", 6, "03:40"))).status, 201);
    assert.equal((await post(marca("INGRESO", 7, "03:41"))).status, 409);
    const detalle = await (await get(ruta)).json();
    assert.equal(detalle.marcas.length, 7);
    assert.equal(detalle.marcas[0].observadaEn, presencia.observadaEn);
    assert.equal(Date.parse((await (await get(`/${noche}`)).json()).pasadas[0].ingresoEn), Date.parse(detalle.marcas[1].observadaEn));
    assert.ok(Date.parse(detalle.servidorEn));
    assert.equal((await pool.query("SELECT 1 FROM auditoria WHERE operacion='marca_desfile_registrada' AND actor_id='c'")).rowCount, 7);
    await assert.rejects(pool.query("DELETE FROM marca_desfile"), { code: "23503" });
    await pool.query("UPDATE designacion_comisario SET revocada_en=now()");
    assert.equal((await post(presencia)).status, 404);
    assert.equal((await get(ruta)).status, 404);
    await pool.query("SELECT eliminar_edicion_completa($1,'admin')", [edicion]);
    assert.equal((await pool.query("SELECT * FROM marca_desfile")).rowCount, 0);
  });
});
