import { useEffect, useState } from "react";

function conRed() {
  return typeof navigator === "undefined" || navigator.onLine !== false;
}

export function useConectividadDispositivo() {
  const [enLinea, setEnLinea] = useState(conRed);

  useEffect(() => {
    function alConectar() {
      setEnLinea(true);
    }
    function alDesconectar() {
      setEnLinea(false);
    }
    window.addEventListener("online", alConectar);
    window.addEventListener("offline", alDesconectar);
    return () => {
      window.removeEventListener("online", alConectar);
      window.removeEventListener("offline", alDesconectar);
    };
  }, []);

  return { enLinea };
}
