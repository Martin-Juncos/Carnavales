/*
 * Fondo decorativo de plumas distribuidas sin superponerse.
 * El recurso oficial depende del tema global: rojo salmón en claro y la pluma
 * de fondo oscuro en oscuro, sin recolorear ni sustituir el WebP. La composición
 * cambia la ventana. Depende de plumas.js, feather-layout y su CSS Module.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTema } from '../../../../shared/theme/ThemeProvider.jsx';
import { plumaPorTema } from '../../../../shared/theme/plumas.js';
import { construirPlumas } from '../../utils/feather-layout.js';
import styles from './FeatherBackground.module.css';

const FEATHER_COUNT = 30;
const FEATHER_SEED = 0x60a7a1;

// Tamaño inicial aproximado antes de medir el contenedor. El efecto lo ajusta
// al tamaño real en cuanto el elemento está montado.
function tamanioInicial() {
  const ventana = globalThis.window;
  const ancho = globalThis.innerWidth || ventana?.innerWidth || 1200;
  const alto = globalThis.innerHeight || ventana?.innerHeight || 800;
  return { width: ancho, height: alto };
}

export function FeatherBackground() {
  const layerRef = useRef(null);
  const { tema } = useTema();
  const imagen = plumaPorTema(tema);
  const [tamanio, setTamanio] = useState(tamanioInicial);

  useEffect(() => {
    const layer = layerRef.current;
    if (!layer) return undefined;

    const medir = () => {
      const width = layer.clientWidth;
      const height = layer.clientHeight;
      if (width <= 0 || height <= 0) return;
      setTamanio((actual) => (actual.width === width && actual.height === height ? actual : { width, height }));
    };

    medir();

    // ResizeObserver sigue cambios de layout; window.resize es el respaldo para
    // navegadores o entornos de prueba que no lo implementan.
    if (typeof ResizeObserver === 'undefined') {
      const ventana = globalThis.window;
      if (!ventana?.addEventListener) return undefined;
      ventana.addEventListener('resize', medir);
      return () => ventana.removeEventListener('resize', medir);
    }

    const observer = new ResizeObserver(medir);
    observer.observe(layer);
    return () => observer.disconnect();
  }, []);

  const feathers = useMemo(
    () => construirPlumas({ ...tamanio, count: FEATHER_COUNT, seed: FEATHER_SEED }),
    [tamanio],
  );

  return (
    <div ref={layerRef} className={styles.layer} aria-hidden="true">
      {feathers.map((feather) => (
        <span
          key={feather.id}
          className={styles.feather}
          style={{
            '--feather-image': `url("${imagen}")`,
            '--feather-left': `${feather.left}%`,
            '--feather-top': `${feather.top}%`,
            '--feather-size': `${feather.size}px`,
            '--feather-rotation': `${feather.rotation}deg`,
            '--feather-flip': feather.flipped ? -1 : 1,
            '--feather-opacity': feather.opacity,
          }}
        />
      ))}
    </div>
  );
}
