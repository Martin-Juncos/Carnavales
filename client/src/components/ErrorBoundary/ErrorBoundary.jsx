import { Component } from "react";

const PATRONES_CARGA_RECURSO = [
  /Failed to fetch dynamically imported module/i,
  /Importing a module script failed/i,
  /error loading dynamically imported module/i,
  /Loading (?:CSS )?chunk/i,
  /Recurso no disponible/i,
];

export function esErrorCargaRecurso(error) {
  if (!error) return false;
  if (error.name === "ChunkLoadError") return true;
  const mensaje = typeof error.message === "string" ? error.message : String(error);
  return PATRONES_CARGA_RECURSO.some((patron) => patron.test(mensaje));
}

// Límite de errores global de la aplicación: evita pantallas en blanco ante un fallo
// inesperado de renderizado y ofrece recargar sin depender de módulos de negocio.
export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hayError: false, esRecursoNoDisponible: false };
  }

  static getDerivedStateFromError(error) {
    return { hayError: true, esRecursoNoDisponible: esErrorCargaRecurso(error) };
  }

  render() {
    if (this.state.hayError) {
      if (this.state.esRecursoNoDisponible) {
        return (
          <main>
            <section role="alert">
              <h1>No se pudo cargar esta sección</h1>
              <p>
                Es posible que haya una versión nueva o un problema temporal de conexión.
                Tus datos confirmados localmente siguen guardados en este dispositivo.
              </p>
              <button type="button" onClick={() => window.location.reload()}>
                Recargar aplicación
              </button>
            </section>
          </main>
        );
      }
      return (
        <main>
          <section role="alert">
            <h1>Ocurrió un error inesperado</h1>
            <p>
              La pantalla no pudo mostrarse correctamente. Tus datos confirmados localmente siguen
              guardados en este dispositivo.
            </p>
            <button type="button" onClick={() => window.location.reload()}>
              Recargar aplicación
            </button>
          </section>
        </main>
      );
    }
    return this.props.children;
  }
}
