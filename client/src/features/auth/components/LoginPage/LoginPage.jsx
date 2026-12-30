/*
 * Pantalla de acceso "Portal de Usuarios". Conecta la tarjeta de acceso y los modales con la API:
 * contraseña, código OTP y sesión. Depende de LoginCard, AccessCodeModal y lib/auth.js.
 */
import { useMemo, useState } from 'react';
import selloMunicipio from '../../../../assets/icons/Goya_Municipio.png';
import { ThemeToggle } from '../../../../components/ThemeToggle/ThemeToggle.jsx';
import { BrandPanel } from '../BrandPanel/BrandPanel.jsx';
import { FeatherBackground } from '../FeatherBackground/FeatherBackground.jsx';
import { LoginCard } from '../LoginCard/LoginCard.jsx';
import { AccessCodeModal } from '../AccessCodeModal/AccessCodeModal.jsx';
import { crearAcceso, maskEmail } from '../../utils/auth.js';
import styles from './LoginPage.module.css';

export function LoginPage({ api, onSesionIniciada, onRecuperar }) {
  const [codeOpen, setCodeOpen] = useState(false);
  const [authenticatedEmail, setAuthenticatedEmail] = useState('');
  const acceso = useMemo(() => crearAcceso(api), [api]);

  function handleAuthenticated(email) {
    setAuthenticatedEmail(email);
    setCodeOpen(true);
  }

  // Verifica el código y, si es correcto, consulta la sesión para saber quién entró.
  async function verificar(code) {
    const valido = await acceso.verifyAccessCode(code);
    if (valido) {
      const sesion = await api.obtenerSesion();
      onSesionIniciada?.(sesion.cuerpo?.user ?? null);
    }
    return valido;
  }

  return (
    <main
      className={styles.page}
    >
      <FeatherBackground />
      <header className={styles.topBar}>
        <span className={styles.selloMunicipio}>
          <img src={selloMunicipio} alt="Sello institucional del Municipio de Goya" />
        </span>
        <ThemeToggle variante="soloPildora" className={styles.themeToggle} />
      </header>
      <div className={styles.content}>
        <BrandPanel>
          <LoginCard
            authenticate={acceso.authenticate}
            onAuthenticated={handleAuthenticated}
            onRecuperar={onRecuperar}
          />
        </BrandPanel>
      </div>

      {codeOpen && authenticatedEmail && (
        <AccessCodeModal
          maskedEmail={maskEmail(authenticatedEmail)}
          onClose={() => setCodeOpen(false)}
          onVerify={verificar}
          onResend={() => acceso.resendAccessCode()}
        />
      )}
    </main>
  );
}
