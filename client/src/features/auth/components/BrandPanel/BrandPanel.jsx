/*
 * Tarjeta magenta de marca que contiene el formulario de acceso en su mitad
 * derecha. En escritorio la marca ocupa la mitad izquierda; en pantallas
 * chicas se apilan. Depende de logotipo_monocromatico_blanco.webp, isotipo.webp y tokens.css.
 */
import isotipo from '../../../../assets/icons/isotipo.webp';
import logotype from '../../../../assets/icons/logotipo_monocromatico_blanco.webp';
import styles from './BrandPanel.module.css';

export function BrandPanel({ children }) {
  return (
    <section className={styles.card} aria-labelledby="portal-title">
      <div className={styles.brand}>
        <div className={styles.brandInfo}>
          <span className={styles.isotipoMarco} aria-hidden="true">
            <img className={styles.isotipo} src={isotipo} alt="" />
          </span>
          <img
            className={styles.logotype}
            src={logotype}
            alt="Carnavales Goyanos"
          />
          <h1 id="portal-title" className={styles.title}>
            Portal de Usuarios
          </h1>
          <p className={styles.subtitle}>Sistema oficial de votaciones</p>
        </div>
        {children && <div className={styles.formSlot}>{children}</div>}
      </div>
    </section>
  );
}
