const activa = "comisario:activa:v1";
const clave = ({ usuarioId, edicionId, nocheId }) =>
  `comisario:v1:${JSON.stringify([usuarioId, edicionId, nocheId])}`;

export function olvidarAcceso() {
  try { localStorage.removeItem(activa); } catch { /* Almacenamiento deshabilitado. */ }
}

export async function limpiarSnapshotsSincronizados(usuarioId) {
  if (typeof usuarioId !== "string" || !usuarioId) return;
  try {
    const prefijo = `comisario:v1:[${JSON.stringify(usuarioId)},`;
    const claves = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k?.startsWith(prefijo)) claves.push(k);
    }
    await Promise.allSettled(claves.map(async k => {
      await liberaciones.get(k);
      await reservar(k, () => {}, lock => {
        if (!lock) return;
        const copia = JSON.parse(localStorage.getItem(k));
        if (copia?.usuarioId === usuarioId && Array.isArray(copia.cola) && !copia.cola.length) {
          localStorage.removeItem(k);
        }
      });
    }));
  } catch {
    // Almacenamiento deshabilitado.
  }
}

export function tienePendientesComisario(usuarioId) {
  if (typeof usuarioId !== "string" || !usuarioId || typeof localStorage === "undefined") return "NO_VERIFICABLE";
  try {
    const prefijo = "comisario:v1:";
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith(prefijo)) continue;
      let copia;
      try {
        copia = JSON.parse(localStorage.getItem(k));
      } catch {
        if (k.startsWith(`comisario:v1:${JSON.stringify(usuarioId)},`)) return "NO_VERIFICABLE";
        continue;
      }
      if (copia?.usuarioId === usuarioId && Array.isArray(copia?.cola) && copia.cola.length > 0) {
        return "PENDIENTES";
      }
    }
    return "SIN_PENDIENTES";
  } catch {
    return "NO_VERIFICABLE";
  }
}

export function recuperarAcceso() {
  try {
    const acceso = JSON.parse(localStorage.getItem(activa));
    return acceso && leer(acceso) ? acceso : null;
  } catch { return null; }
}

export function resumenLocal(acceso) {
  try {
    const copia = leer(acceso);
    if (!copia?.cola.length) return "";
    return `${copia.conflicto ? "En conflicto · " : ""}Pendientes de recepción: ${copia.cola.length}`;
  } catch { return "Revisá el almacenamiento del dispositivo"; }
}

function leer(acceso) {
  const texto = localStorage.getItem(clave(acceso));
  if (texto === null) return null;
  const copia = JSON.parse(texto);
  const { usuarioId, edicionId, nocheId } = acceso;
  if (![usuarioId, edicionId, nocheId].every(id => typeof id === "string" && id)
      || copia.formato !== 1 || copia.usuarioId !== usuarioId
      || copia.jornada.id !== nocheId || copia.jornada.edicion.id !== edicionId
      || !Array.isArray(copia.jornada.pasadas) || !Array.isArray(copia.cola)
      || !Array.isArray(copia.series["items:general"]?.items)
      || !copia.jornada.pasadas.every(({ id }) => Array.isArray(copia.series[ambito("items", id)]?.items)
        && Array.isArray(copia.series[ambito("marcas", id)]?.marcas))) {
    throw Error("Copia incompatible");
  }
  const versiones = new Map();
  for (const { serie, pasadaId, registro } of copia.cola) {
    const k = ambito(serie, pasadaId);
    const version = versiones.get(k) ?? copia.series[k]?.[serie]?.length;
    if (!["marcas", "items"].includes(serie) || !Number.isInteger(version) || version !== registro.version
        || !registro.operationId || !Number.isFinite(Date.parse(registro.observadaEn))) throw Error("Cola incompatible");
    versiones.set(k, version + 1);
  }
  return copia;
}

const ambito = (serie, pasadaId) => `${serie}:${pasadaId ?? "general"}`;

export function historial(copia, serie, pasadaId) {
  const base = copia.series[ambito(serie, pasadaId)];
  const pendientes = copia.cola.filter(p => p.serie === serie && p.pasadaId === pasadaId);
  return { ...base, [serie]: [...base[serie], ...pendientes.map(({ registro }) =>
    ({ ...registro, version: registro.version + 1, pendiente: true }))] };
}

function verificar(res) {
  if (!res.ok || !res.cuerpo) throw Object.assign(Error("Sin respuesta"), { status: res.status });
  return res.cuerpo;
}

function conDesfase(datos, inicio) {
  return { ...datos, desfase: Math.round((Date.parse(datos.servidorEn) - (inicio + Date.now()) / 2) / 1000) };
}

async function preparar(api, acceso, anterior) {
  const { nocheId, edicionId, usuarioId } = acceso;
  const jornada = verificar(await api.obtenerNocheComisario(nocheId));
  if (jornada.id !== nocheId || jornada.edicion.id !== edicionId) throw { status: 404 };
  const cola = anterior?.cola ?? [];
  const series = {};
  async function cargar(serie, pasadaId) {
    const inicio = Date.now();
    const k = ambito(serie, pasadaId);
    const datos = verificar(await (serie === "marcas"
      ? api.consultarMarcas(nocheId, pasadaId) : api.consultarControles(nocheId, pasadaId)));
    if (!Array.isArray(datos[serie])) throw Error("Historial incompleto");
    // Un GET puede contener un POST cuyo acuse se perdió. Solo su reenvío
    // equivalente confirma el UUID, el actor y la versión originales.
    const base = cola.some(p => ambito(p.serie, p.pasadaId) === k)
      ? { ...datos, [serie]: anterior.series[k][serie] } : datos;
    series[k] = serie === "marcas" ? conDesfase(base, inicio) : base;
  }
  await Promise.all([cargar("items", null), ...jornada.pasadas.flatMap(({ id }) =>
    [cargar("marcas", id), cargar("items", id)])]);
  if (cola.some(p => !series[ambito(p.serie, p.pasadaId)])) throw { status: 404 };
  return { formato: 1, usuarioId, jornada, series, cola, conflicto: anterior?.conflicto ?? false };
}

const denegado = status => [401, 403, 404].includes(status);

// Solo contiene solicitudes que esta pestaña ya está cerrando.
const liberaciones = new Map();

// La base de reserva no contiene datos. Solo el solicitante que cambia su
// versión adquiere la reserva; la conexión abierta impide el siguiente cambio.
function reservarBase(nombre) {
  return new Promise((resolve, reject) => {
    let terminado = false;
    const limite = setTimeout(() => finalizar(null), 3000);
    function finalizar(base, error) {
      terminado = true;
      clearTimeout(limite);
      if (error) reject(error);
      else resolve(base);
    }
    function abrir(version) {
      let solicitud;
      try { solicitud = indexedDB.open(`reserva:${nombre}`, version); }
      catch (error) { finalizar(null, error); return; }
      let exclusiva = false;
      solicitud.onerror = () => finalizar(null, solicitud.error);
      solicitud.onblocked = () => finalizar(null);
      solicitud.onupgradeneeded = () => {
        if (terminado) solicitud.transaction.abort();
        else exclusiva = version !== undefined;
      };
      solicitud.onsuccess = () => {
        const base = solicitud.result;
        if (terminado) return base.close();
        if (exclusiva) return finalizar(base);
        base.close();
        // Dos lectores pueden haber solicitado la misma versión.
        if (version !== undefined) finalizar(null);
        else abrir(base.version + 1);
      };
    }
    abrir();
  });
}

async function reservar(nombre, alPerder, ejecutar) {
  const conLocks = typeof navigator.locks?.request === "function";
  async function reservarLocal() {
    if (!globalThis.indexedDB) {
      if (!conLocks) throw Error("Sin reserva disponible");
      return ejecutar(true);
    }
    const base = await reservarBase(nombre);
    if (!base) return ejecutar(false);
    base.onclose = alPerder;
    try { return await ejecutar(true); }
    finally { base.close(); }
  }
  // Coordinar también perfiles donde Web Locks no está expuesto en todas las pestañas.
  if (!conLocks) return reservarLocal();
  return navigator.locks.request(nombre, { ifAvailable: true }, lock =>
    lock ? reservarLocal() : ejecutar(false));
}

export function abrirJornada(api, acceso, publicar, recuperar = false) {
  const nombre = clave(acceso);
  let solicitud;
  let copia, cerrado = false, enviando = false, intentos = 0, temporizador, liberar;
  let sinRed = recuperar || !navigator.onLine;
  const emitir = estado => {
    if (!cerrado) publicar({ copia, enviando, sinRed, ...estado });
  };
  function detener(status) {
    if (denegado(status) && recuperarAcceso()?.usuarioId === acceso.usuarioId) olvidarAcceso();
    emitir({ copia: null, status });
    cerrar();
  }
  function guardar(nueva) {
    try {
      localStorage.setItem(clave(acceso), JSON.stringify(nueva));
      copia = nueva;
      emitir();
      return true;
    } catch {
      detener("almacenamiento");
      return false;
    }
  }
  async function comprobarCuenta() {
    const res = await api.obtenerSesion();
    if (!res.ok) verificar(res);
    if (res.cuerpo?.user?.id !== acceso.usuarioId) throw { status: 401 };
  }
  async function actualizarEstado() {
    const jornada = verificar(await api.obtenerNocheComisario(acceso.nocheId));
    if (cerrado) return;
    if (jornada.id !== acceso.nocheId || jornada.edicion?.id !== acceso.edicionId) throw { status: 404 };
    // Las pasadas y sus series son una unidad. No reemplazar la cola durante el GET.
    if (jornada.estado !== copia.jornada.estado) {
      guardar({ ...copia, jornada: { ...copia.jornada, estado: jornada.estado } });
    }
  }
  async function sincronizar() {
    if (cerrado || enviando || !copia) return;
    clearTimeout(temporizador);
    enviando = true;
    emitir();
    try {
      do {
        await comprobarCuenta();
        if (cerrado) return;
        sinRed = false;
        const cabeza = copia.cola[0];
        if (!cabeza || copia.conflicto) {
          await actualizarEstado();
          if (!cerrado && !copia.conflicto && copia.cola.length) continue;
          break;
        }
        const { serie, pasadaId, registro } = cabeza;
        const inicio = Date.now();
        const datos = verificar(await (serie === "marcas"
          ? api.registrarMarca(acceso.nocheId, pasadaId, registro)
          : api.registrarControl(acceso.nocheId, pasadaId, registro)));
        if (cerrado) return;
        const acuse = datos[serie]?.[registro.version];
        if (!acuse || acuse.tipo !== registro.tipo || acuse.version !== registro.version + 1
            || acuse.observadaEn !== registro.observadaEn
            || (serie === "items" && acuse.operationId !== registro.operationId)) throw Error("Sin acuse");
        const k = ambito(serie, pasadaId);
        const cola = copia.cola.slice(1);
        // No incorporar versiones externas por delante de una operación local.
        const base = cola.some(p => ambito(p.serie, p.pasadaId) === k)
          ? { ...datos, [serie]: datos[serie].slice(0, acuse.version) } : datos;
        const series = { ...copia.series, [k]: serie === "marcas" ? conDesfase(base, inicio) : base };
        if (!guardar({ ...copia, series, cola })) return;
        intentos = 0;
      } while (!cerrado);
    } catch (e) {
      if (cerrado) return;
      if (denegado(e.status)) return detener(e.status);
      if (e.status === 409 || e.status === 400) {
        if (!guardar({ ...copia, conflicto: true })) return;
        try { await actualizarEstado(); }
        catch (error) {
          if (cerrado) return;
          if (denegado(error.status)) return detener(error.status);
          sinRed = true;
        }
      } else {
        sinRed = true;
        const esperasBase = [1_000, 2_500, 6_000, 15_000, 30_000];
        if (intentos < esperasBase.length) {
          const base = esperasBase[intentos++];
          const espera = base + Math.round(Math.random() * Math.min(base * 0.5, 5_000));
          temporizador = setTimeout(sincronizar, espera);
        }
      }
    } finally {
      enviando = false;
      emitir();
    }
  }
  function registrar(serie, pasadaId, registro) {
    if (cerrado || copia?.jornada.estado !== "OPEN" || copia.conflicto
        || historial(copia, serie, pasadaId)[serie].length !== registro.version) return false;
    if (!guardar({ ...copia, cola: [...copia.cola, { serie, pasadaId, registro }] })) return false;
    if (!sinRed) sincronizar();
    return true;
  }
  const conectar = () => { intentos = 0; sincronizar(); };
  const desconectar = () => { sinRed = true; emitir(); };
  const cambio = e => {
    if ((!e.key || e.key === activa) && recuperarAcceso()?.usuarioId !== acceso.usuarioId) detener(401);
  };
  function cerrar() {
    if (cerrado) return;
    cerrado = true;
    clearTimeout(temporizador);
    window.removeEventListener("online", conectar);
    window.removeEventListener("offline", desconectar);
    window.removeEventListener("storage", cambio);
    liberar?.();
    if (solicitud) {
      liberaciones.set(nombre, solicitud);
      solicitud.then(() => {
        if (liberaciones.get(nombre) === solicitud) liberaciones.delete(nombre);
      });
    }
  }
  async function iniciar() {
    if (typeof navigator !== "undefined" && typeof navigator.storage?.persist === "function") {
      void navigator.storage.persist().catch(() => {});
    }
    let anterior;
    try { anterior = leer(acceso); } catch { return detener("almacenamiento"); }
    let nueva;
    try {
      if (sinRed) throw Error("Sin conexión");
      await comprobarCuenta();
      nueva = await preparar(api, acceso, anterior);
    } catch (e) {
      if (cerrado) return;
      const activaLocal = recuperarAcceso();
      if (denegado(e.status) || !anterior || !activaLocal || clave(activaLocal) !== clave(acceso)) {
        return detener(e.status ?? "red");
      }
      nueva = anterior;
      sinRed = true;
    }
    if (cerrado || !guardar(nueva)) return;
    try { localStorage.setItem(activa, JSON.stringify(acceso)); } catch { return detener("almacenamiento"); }
    window.addEventListener("online", conectar);
    window.addEventListener("offline", desconectar);
    window.addEventListener("storage", cambio);
    if (navigator.onLine && (sinRed || copia.cola.length)) sincronizar();
  }
  async function adquirir() {
    const anterior = liberaciones.get(nombre);
    if (anterior) await anterior;
    if (cerrado) return;
    await reservar(nombre, () => detener("sinBloqueo"), async lock => {
      if (cerrado) return;
      if (!lock) return detener("ocupada");
      const fin = new Promise(resolve => { liberar = resolve; });
      await iniciar();
      await fin;
    });
  }
  solicitud = adquirir().catch(() => {
    if (!cerrado) detener("sinBloqueo");
  });
  return { cerrar, registrar, reintentar: conectar };
}
