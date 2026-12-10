import { Component } from "react";

// Límite de errores global de la aplicación: evita pantallas en blanco ante un fallo
// inesperado de renderizado y ofrece recargar sin depender de módulos de negocio.
export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hayError: false };
  }

  static getDerivedStateFromError() {
    return { hayError: true };
  }

  render() {
    if (this.state.hayError) {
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
