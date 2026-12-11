/*
 * Punto de montaje para acciones del encabezado global de la aplicación.
 * Cada panel registra su menú y el disparador se muestra junto al título.
 * Depende solo de React.
 */
import { createContext, useContext } from "react";

const ContextoAccionesHeader = createContext(null);

export function ProveedorAccionesHeader({ contenedor, children }) {
  return (
    <ContextoAccionesHeader.Provider value={contenedor}>
      {children}
    </ContextoAccionesHeader.Provider>
  );
}

export function useAccionesHeader() {
  return useContext(ContextoAccionesHeader);
}
