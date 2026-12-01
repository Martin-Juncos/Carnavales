/*
 * Proveedor único del tema visual. Mantiene el tema en memoria, lo aplica al
 * documento y lo persiste para que todas las pantallas compartan la elección.
 * Depende de tema.js y de las variables de tokens.css.
 */
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import {
  TEMA_CLARO,
  TEMA_OSCURO,
  aplicarTema,
  guardarTema,
  normalizarTema,
  temaAlterno,
  temaInicialDelEntorno,
} from "./tema.js";

const TemaContext = createContext({
  tema: TEMA_CLARO,
  esOscuro: false,
  alternarTema: () => {},
  establecerTema: () => {},
});

export function ThemeProvider({ children, temaInicial }) {
  const [tema, setTema] = useState(() =>
    normalizarTema(temaInicial ?? temaInicialDelEntorno()),
  );

  useEffect(() => {
    aplicarTema(tema);
    guardarTema(tema);
  }, [tema]);

  const valor = useMemo(
    () => ({
      tema,
      esOscuro: tema === TEMA_OSCURO,
      alternarTema: () => setTema((actual) => temaAlterno(actual)),
      establecerTema: (nuevo) => setTema(normalizarTema(nuevo)),
    }),
    [tema],
  );

  return <TemaContext.Provider value={valor}>{children}</TemaContext.Provider>;
}

export function useTema() {
  return useContext(TemaContext);
}
