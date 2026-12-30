import { useState } from "react";
import isotipo from "../../assets/icons/isotipo.webp";
import { etiquetaDeRol } from "../../shared/utils/roles.js";
import { Button } from "../Button/Button.jsx";
import { ThemeToggle } from "../ThemeToggle/ThemeToggle.jsx";
import styles from "./SelectorRol.module.css";

// Pantalla para elegir con qué rol entrar cuando la persona tiene más de uno.
// Solo muestra los roles asignados; la elección cambia la vista, pero la API
// sigue autorizando con los roles reales de la sesión.
export function SelectorRol({ roles, nombre, onElegir, onCerrarSesion }) {
  const [seleccion, setSeleccion] = useState(null);

  function confirmar(evento) {
    evento.preventDefault();
    if (!seleccion) return;
    onElegir(seleccion);
  }

  return (
    <main className={styles.page}>
      <ThemeToggle className={styles.tema} />

      <div className={styles.contenido}>
        <header className={styles.encabezado}>
          <img
            className={styles.isotipo}
            src={isotipo}
            alt=""
            aria-hidden="true"
          />
          <h1 className={styles.titulo}>
            Carnaval <span className={styles.anio}>2027</span>
          </h1>
          <p className={styles.subtitulo}>Portal de votación</p>
          <p className={styles.bienvenida}>
            Te damos la bienvenida, <strong>{nombre}</strong>
          </p>
        </header>

        <form className={styles.formulario} onSubmit={confirmar}>
          <fieldset className={styles.grupo}>
            <legend className={styles.leyenda}>
              Elegí con qué rol ingresar
            </legend>
            <div className={styles.opciones}>
              {roles.map((codigo) => {
                const elegido = seleccion === codigo;
                return (
                  <label key={codigo} className={styles.opcion}>
                    <input
                      className={styles.control}
                      type="radio"
                      name="rol"
                      value={codigo}
                      checked={elegido}
                      onChange={() => setSeleccion(codigo)}
                      aria-label={etiquetaDeRol(codigo)}
                    />
                    <span className={styles.tarjeta}>
                      <span className={styles.filaSuperior}>
                        <span className={styles.nombreRol}>
                          {etiquetaDeRol(codigo)}
                        </span>
                        <span className={styles.indicador} aria-hidden="true" />
                      </span>
                      <span className={styles.filaInferior}>
                        <span className={styles.detalle}>
                          Rol asignado a tu cuenta
                        </span>
                        <span className={styles.estado} aria-hidden="true">
                          {elegido ? "Seleccionado" : "Seleccionar"}
                        </span>
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className={styles.acciones}>
            <Button
              type="submit"
              className={styles.ingresar}
              disabled={!seleccion}
            >
              Ingresar al portal
            </Button>
          </div>
        </form>

        <footer className={styles.pie}>
          <button
            type="button"
            className={styles.salir}
            onClick={onCerrarSesion}
          >
            Cerrar sesión
          </button>
        </footer>
      </div>
    </main>
  );
}
