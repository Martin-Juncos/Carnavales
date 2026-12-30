/*
- Componente padre (contenedor principal) del fondo decorativo de plumas en LoginPage.
- Qué contiene y cómo funciona:
  1. Lee el tema activo (`esOscuro`) desde `useTema()` para decidir qué imagen de fondo mostrar.
  2. Selecciona la imagen de alta resolución con diferencia tonal sutil correspondiente al modo claro o al modo oscuro.
  3. Renderiza un único elemento contenedor (`div`) de pantalla completa (`aria-hidden="true"`) que actúa como capa base y aplica un velo sutil mediante CSS para mantener la armonía visual detrás de la tarjeta de acceso.
- Depende de `ThemeProvider.jsx`, `FeatherBackground.module.css` y las imágenes en `src/assets/`.
 */
import { useTema } from '../../../../shared/theme/ThemeProvider.jsx';
import fondoPlumasClaro from '../../../../assets/fondo-plumas-claro.jpg';
import fondoPlumasOscuro from '../../../../assets/fondo-plumas-oscuro.jpg';
import styles from './FeatherBackground.module.css';

export function FeatherBackground() {
  const { esOscuro } = useTema();
  // Selecciona la textura de plumas según el tema actual (claro u oscuro).
  const imagenActual = esOscuro ? fondoPlumasOscuro : fondoPlumasClaro;

  return (
    /* Contenedor padre fijo a pantalla completa que recibe la imagen de fondo vía CSS custom property. */
    <div
      className={`${styles.layer} ${esOscuro ? styles.darkLayer : styles.lightLayer}`}
      style={{ '--feather-bg-image': `url("${imagenActual}")` }}
      aria-hidden="true"
    />
  );
}