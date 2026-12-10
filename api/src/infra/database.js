import pg from "pg";

// Crea el pool de conexiones a PostgreSQL. Cada consulta toma una conexión libre del pool
// y la devuelve al terminar, así no se abre una conexión nueva por petición.
export function createPool(databaseUrl) {
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    max: 20,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    statement_timeout: 30_000,
  });
  pool.on("error", () => {
    console.error("[db] error inesperado en conexión inactiva del pool");
  });
  return pool;
}
