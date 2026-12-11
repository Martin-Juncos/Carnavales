<!--
  Bitácora cronológica de la pantalla de login "Portal de votación".
  Registra cada archivo creado o modificado, el cambio y su motivo.
-->
# Changelog — Cliente Carnavales Goyanos

Formato: `fecha — archivo — cambio — motivo`.

## 2026-12-10

### Rediseño de la pantalla de selección de rol

- **`client/src/components/SelectorRol/SelectorRol.jsx`** y **`.module.css`** — Rediseñados y creado el CSS Module. La pantalla presenta isotipo, «Carnaval 2027», «Portal de votación» y bienvenida; los roles asignados se eligen con tarjetas completas y radios nativos accesibles. El botón «Ingresar al portal» permanece deshabilitado hasta elegir. Conserva tema claro/oscuro y cierre de sesión.
- **`client/src/App.jsx`** — Modificado. La elección de rol ocupa la pantalla completa y recibe el nombre de la persona y la acción de cierre de sesión; el flujo de autenticación, roles y rutas no cambia.
- **`client/src/components/SelectorRol/SelectorRol.test.jsx`** y **`PanelEscribano.test.jsx`** — Creada y actualizada. Cubren roles visibles, ingreso deshabilitado, cambio de selección, cierre de sesión y entrada al panel del Escribano.
- **`docs/user-guide.md`** — Modificado. Describe la selección por tarjeta y el botón «Ingresar al portal».

## 2026-12-08

### Identidad visual: menús laterales, contraseña visible y pluma oscura

- **`client/src/components/MenuLateral/MenuLateral.jsx`** y **`.module.css`** — Creados. Menú desplegable accesible con disparador de isotipo, fondo difuminado, cajón desplazable, cierre por botón, fondo o Escape, trampa y restauración de foco. El disparador se monta en el encabezado global de la aplicación. Reemplaza las barras laterales fijas sin alterar rutas ni opciones de cada rol.
- **`client/src/App.jsx`** y **`client/src/shared/layout/acciones-header.jsx`** — Modificado y creado. El encabezado global expone un espacio de acciones donde el panel activo monta su disparador del menú.
- **`client/src/features/admin/components/PanelAdministracion/PanelAdministracion.jsx`**, **`client/src/features/escribano/components/PanelEscribano/PanelEscribano.jsx`** y **`client/src/features/jurado/components/CabeceraJurado/CabeceraJurado.jsx`** — Modificados. Integran el menú compartido y conservan el contexto y las acciones de cuenta dentro del cajón.
- **`client/src/features/admin/PanelAdministracion.module.css`**, **`client/src/features/escribano/PanelEscribano.module.css`** y **`client/src/features/jurado/components/PanelJurado/PanelJurado.module.css`** — Modificados. El layout deja de reservar una columna fija para la navegación y se adapta al cajón.
- **`client/src/features/auth/components/LoginCard/LoginCard.jsx`** y **`.module.css`**, **`client/src/features/auth/components/AuthField/AuthField.jsx`** — Modificados. El acceso incorpora un botón accesible para mostrar u ocultar la contraseña, reutilizando el icono existente sin enviar el formulario ni perder el valor.
- **`client/src/shared/theme/plumas.js`**, **`FeatherBackground`** y **`tokens.css`** — Modificados. El tema oscuro usa la pluma `plumaFondoOscuro.webp`; el tema claro conserva la pluma rojo salmón.
- **Pruebas de cliente** — Actualizadas y ampliadas. Cubren apertura y cierre del menú, restauración de foco, navegación por rol, visibilidad de contraseña y selección de pluma por tema.

## 2026-11-30

### Base visual compartida: tema y plumas

- **`client/src/styles/tokens.css`** — Reescrito. Centraliza la paleta oficial, superficies claras/oscuras, tintes translúcidos de esa misma paleta, radios de botón de 21px y el bloque `:root[data-theme="oscuro"]`. Es la única fuente de colores y permite que los componentes existentes cambien de tema sin duplicar reglas.
- **`client/src/styles/global.css`** — Modificado. El fondo y el color base consumen `--color-app-background` y `--color-ink`, con transición al cambiar de tema.
- **`client/src/shared/theme/tema.js`** — Creado. Lógica pura del tema: normalización, alternancia, persistencia y aplicación de `data-theme` y `color-scheme`.
- **`client/src/shared/theme/ThemeProvider.jsx`** — Creado. Proveedor único del tema con `useTema()`; aplica y persiste la elección sin recargar.
- **`client/src/shared/theme/plumas.js`** — Creado. Asigna el WebP oficial rojo salmón o verde según el tema global.
- **`client/src/components/ThemeToggle/ThemeToggle.jsx`** y **`.module.css`** — Creados. Switch píldora magenta, iconos de sol/luna, eco 3D y estado accesible con `role="switch"`.
- **`client/src/features/auth/components/FeatherBackground/FeatherBackground.jsx`** y **`.module.css`** — Modificados. Usan el WebP oficial del tema como imagen, sin máscara ni recoloreado; la composición y dimensiones no cambian.
- **`client/src/main.jsx`** — Modificado. Aplica el tema antes del primer render y envuelve la aplicación con `ThemeProvider`.
- **`client/src/features/auth/components/LoginPage/LoginPage.jsx`** y **`AuthShell.jsx`** — Modificados. Incorporan el selector flotante de tema y el fondo según el tema.
- **`client/src/features/admin/components/PanelAdministracion/PanelAdministracion.jsx`**, **`client/src/features/jurado/components/CabeceraJurado/CabeceraJurado.jsx`**, **`client/src/features/escribano/components/PanelEscribano/PanelEscribano.jsx`** y **`client/src/App.jsx`** — Modificados. Incorporan el selector compartido en la navegación o cabecera correspondiente.
- **`client/src/components/Button/Button.module.css`** — Modificado. El botón secundario usa blanco, borde gris y texto negro, como cancelar/negar.
- **`client/src/components/ThemeToggle/ThemeToggle.test.jsx`**, **`client/src/shared/theme/tema.test.js`**, **`client/src/shared/theme/plumas.test.js`** y **`client/src/features/auth/components/FeatherBackground/FeatherBackground.test.jsx`** — Creados. Cubren persistencia, aplicación del atributo, alternancia y correspondencia de plumas por tema.
- **`client/README.md`** — Modificado. Documenta temas, tokens y recursos de plumas actualizados.

## 2026-11-18

### Configuración del cliente

- **`client/package.json`** — Creado. Define React 19, Vite, Vitest, Testing Library y los scripts `dev`, `build`, `preview`, `test` y `test:watch`. Es necesario para ejecutar y probar el cliente.
- **`client/package-lock.json`** — Creado por `npm install`. Fija el árbol de dependencias para instalaciones reproducibles.
- **`client/vite.config.js`** — Creado. Habilita React y configura Vitest con jsdom y el setup de pruebas. Permite testear componentes con CSS Modules.
- **`client/index.html`** — Creado. Documento de entrada en español, metadatos del portal y montaje de `#root`.
- **`client/.gitignore`** — Creado. Excluye `node_modules`, `dist`, `coverage` y logs para no versionar artefactos ni dependencias.

### Estilos y entrada

- **`client/src/styles/tokens.css`** — Creado. Centraliza la paleta, radios de 50px/12px, opacidad de la tarjeta (`0.6`), offset del eco (`4px`), sombras, tipografía y movimiento. Es la única fuente de design tokens.
- **`client/src/styles/global.css`** — Creado. Reset mínimo, fondo rosa, tipografía base, selección y foco visible; reduce animaciones con `prefers-reduced-motion`.
- **`client/src/main.jsx`** — Creado. Monta React en modo estricto e importa tokens antes de los estilos globales.
- **`client/src/App.jsx`** — Creado. Composición raíz que expone `LoginPage` mientras no existen rutas autenticadas.

### Utilidades

- **`client/src/lib/seededRandom.js`** — Creado. Implementa mulberry32 para distribuir plumas de forma pseudoaleatoria pero estable entre renders.
- **`client/src/lib/auth.js`** — Creado. Valida emails, enmascara direcciones, simula autenticación, verificación OTP y reenvío. Se aísla el mock para reemplazarlo por la API real.
- **`client/src/lib/auth.test.js`** — Creado. Pruebas de formato de email, máscara y credenciales demo.

### Componentes

- **`client/src/components/Button/Button.jsx`** — Creado. Botón reutilizable con `forwardRef` y variantes primary/error/secondary.
- **`client/src/components/Button/Button.module.css`** — Creado. Radios de 12px y efecto eco sólido con `box-shadow` de 4px 4px; al presionar, el botón ocupa el lugar del eco.
- **`client/src/components/FeatherBackground/FeatherBackground.jsx`** — Creado. Genera 30 plumas con tamaño, rotación, volteo, opacidad y posición deterministas; permite que los bordes las recorten.
- **`client/src/components/FeatherBackground/FeatherBackground.module.css`** — Creado. Usa el WebP como `mask-image` y lo rellena con `#ff5252`; la pluma original magenta no se pinta.
- **`client/src/components/BrandPanel/BrandPanel.jsx`** — Creado. Tarjeta magenta con logotipo blanco y título "Portal de votación" en amarillo.
- **`client/src/components/BrandPanel/BrandPanel.module.css`** — Creado. Fondo rosa opaco que tapa las plumas, radio 50px, tamaño del logotipo y sombra de texto del título.
- **`client/src/components/LoginCard/LoginCard.jsx`** — Creado. Tarjeta translúcida con isotipo, Email, Contraseña, Ingresar y enlace de recuperación; valida antes de autenticar.
- **`client/src/components/LoginCard/LoginCard.module.css`** — Creado. Vidrio blanco al 60%, campos blancos con borde coral de 1px, etiquetas arriba y estados de error.
- **`client/src/components/Modal/Modal.jsx`** — Creado. Modal base con portal, overlay, `role="dialog"`, `aria-modal`, cierre con Escape, focus trap y restauración de foco.
- **`client/src/components/Modal/Modal.module.css`** — Creado. Tarjeta blanca con borde coral, radio 50px, capa oscura y botón de cierre opcional.
- **`client/src/components/Modal/ErrorModal.jsx`** — Creado. Modal de error reutilizable con mensaje, enlace coral y botón Aceptar coral.
- **`client/src/components/Modal/ErrorModal.module.css`** — Creado. Layout centrado del mensaje, enlace y acción de ancho completo.
- **`client/src/components/Modal/AccessCodeModal.jsx`** — Creado. Cinco casillas con auto-avance, Backspace, flechas, pegado completo, validación de longitud, reenvío y verificación simulada.
- **`client/src/components/Modal/AccessCodeModal.module.css`** — Creado. Casillas coral de 12px, anillo de foco azul, estados de error/éxito y acción azul.
- **`client/src/components/LoginPage/LoginPage.jsx`** — Creado. Orquesta el fondo, las dos tarjetas y los modales; enmascara el email y conecta auth/OTP.
- **`client/src/components/LoginPage/LoginPage.module.css`** — Creado. Composición superpuesta en escritorio y apilada con solape en móvil; oculta el desborde de las plumas.
- **`client/src/components/LoginPage/LoginPage.test.jsx`** — Creado. Pruebas de validación de email, error de credenciales, apertura del OTP, pegado de cinco dígitos, cierre con Escape y restauración de foco.

### Pruebas y documentación

- **`client/src/test/setup.js`** — Creado. Añade matchers de jest-dom y limpia el DOM entre pruebas.
- **`client/README.md`** — Modificado (antes vacío). Documenta ejecución, credenciales demo, árbol de archivos, design tokens, recoloreado de la pluma, recursos usados, accesibilidad y pendientes.
- **`client/CHANGELOG.md`** — Creado. Este registro de cambios por archivo.

### Ajustes durante la verificación

- **`client/src/components/LoginCard/LoginCard.jsx`** — Modificado. Se cambió `disabled` por `aria-disabled` en el botón de ingreso para conservar el foco del disparador mientras se espera la autenticación; el guard interno sigue evitando envíos duplicados y el modal puede restaurar el foco correctamente.
- **`client/src/components/Modal/AccessCodeModal.jsx`** — Modificado. Se aplicó el mismo patrón `aria-disabled` al botón Enviar para no perder el foco durante la verificación y se selecciona el contenido de cada casilla al enfocarla, para poder reemplazar el dígito escribiendo.
- **`client/src/components/Button/Button.module.css`** — Modificado. Los estados hover/active excluyen `[aria-disabled='true']` y se agregó estilo de espera, evitando que un botón ocupado parezca interactivo.
- **`client/src/lib/auth.test.js`** — Modificado. Se corrigió la expectativa de la máscara para dominios con subdominio (`gob.ar`), que también se enmascara.
- **`client/src/styles/tokens.css`** — Modificado. Se eliminaron tokens declarados pero no utilizados (`--feather-mask-image`, `--color-rose-deep`, `--color-ink-soft`, `--font-size-lg`) y se agregó `--font-size-link` (19px) para que los enlaces coral alcancen el umbral AA de texto grande sobre blanco.
- **`client/src/components/LoginCard/LoginCard.module.css`** — Modificado. El enlace de recuperación usa `--font-size-link` para mejorar su contraste efectivo.
- **`client/src/components/Modal/ErrorModal.module.css`** — Modificado. El enlace de error usa `--font-size-link` por la misma razón.
- **`client/src/components/Modal/AccessCodeModal.module.css`** — Modificado. Se quitó el borde de 2px en estado inválido para respetar el borde coral de 1px, el enlace de reenvío usa `--font-size-link`, el email enmascarado pasa a bloque con `word-break` y se agregó un modo compacto de casillas para pantallas de 360px o menos.
- **`client/src/components/Modal/Modal.module.css`** — Modificado. En pantallas de 360px o menos el título reserva espacio lateral para no quedar debajo del botón de cierre.
- **`client/src/components/LoginPage/LoginPage.test.jsx`** — Modificado. Se agregó una prueba de auto-avance del foco entre casillas y se mantuvieron las pruebas de pegado, cierre y restauración de foco.
- **`client/index.html`** — Modificado. Se agregó el isotipo como favicon para evitar la petición 404 del navegador y reforzar la identidad del portal.
- **`client/README.md`** — Modificado. Se actualizó la tabla de tokens y la nota de contraste para reflejar el tamaño de 19px de los enlaces coral.
