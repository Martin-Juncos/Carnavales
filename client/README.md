# Cliente web

El cliente es la parte del sistema que se ejecuta en el navegador. Presenta las
pantallas de acceso, administración, votación y supervisión; también permite
consultar resultados y actas oficiales según los permisos de la cuenta.

Está desarrollado con React, Vite y CSS Modules. React organiza la interfaz en
componentes; Vite proporciona el servidor de desarrollo y la compilación; los
CSS Modules permiten asociar estilos a un componente sin depender de nombres
globales para cada regla.

## Cómo leer el código

El recorrido empieza en `src/main.jsx`, que monta React y carga los estilos
generales. `src/App.jsx` consulta la sesión y coordina las pantallas disponibles.
La autenticación está conectada a la API: no se basa en cuentas de demostración
ni en un código OTP simulado.

La organización principal es por funcionalidad, no por tipo de archivo:

```text
src/
├── features/    Acceso, administración, jurado, escribano y resultados
├── components/  Elementos de interfaz reutilizables
├── shared/      Cliente HTTP y utilidades generales
├── assets/      Recursos gráficos
├── styles/      Variables de diseño y estilos globales
└── test/        Configuración compartida de Vitest

test/           Pruebas ejecutadas con node:test
```

Una funcionalidad reúne sus componentes y su lógica cercana. Por ejemplo, la
planilla del Jurado pertenece a `features/jurado/`, no a la carpeta de
componentes generales. Un modal que sirve a distintas pantallas sí puede estar
en `components/`.

Dentro de una funcionalidad se crean `components/`, `hooks/`, `api/` o
`utils/` cuando hay contenido que lo justifica. No es necesario crear todas
esas carpetas por anticipado.

## Componentes, estado y responsabilidades

Un componente recibe datos y acciones mediante sus props. El estado debe quedar
cerca de la parte de la interfaz que lo administra. Extraer una cabecera para
simplificar una pantalla no exige mover también sus efectos de red o su estado.

Los hooks reúnen comportamiento que necesita el ciclo de vida de React, como
escuchar cambios de conexión. Las utilidades resuelven tareas independientes de
ese ciclo, como preparar un texto para mostrarlo.

Los componentes usan nombres PascalCase y una carpeta propia. Allí se ubican su
JSX y, cuando existen, el CSS Module y la prueba asociada. Los archivos de hooks
y utilidades usan kebab-case. Los imports son relativos y explícitos.

Los elementos compartidos no importan funcionalidades de negocio. Esa dirección
de dependencias permite reutilizar un botón o un modal sin arrastrar una pantalla
completa. Los estilos generales y las variables de diseño se conservan en
`src/styles/`; los estilos particulares, junto a sus componentes.

El tema claro u oscuro se administra desde `src/shared/theme/`, separado del
estado de negocio. Cambiar el tema no modifica la sesión, los permisos ni los
datos de una planilla.

## Relación con la API

En **Categorías y rubros** el editor de 2027 guarda `modalidadCalculo` por raíz,
muestra la operación prevista y su aporte, e identifica pendientes de publicación.
El progreso exige especialidades en las hojas y modalidad en cada raíz del borrador.
Reina Infantil admite uno o dos subrubros de persona para sus trajes. Resultados
muestra el desglose nocturno del servidor y los totales del snapshot publicado o calculado.
Ver el [contrato de configuración](../docs/voting/configuracion-api.md).

En la misma etapa, con un borrador sin categorías ni rubros, el botón **Aplicar plantilla Goya
(base 2026)** carga las categorías, rubros, subrubros, premiaciones y
especialidades de referencia tras confirmación en modal. La plantilla es
editable hasta publicar; el resumen de la respuesta señala los 9 rubros «A
revisar» como pendientes de decisión, sin adjudicar premios. Un `409` de
`version_no_borrador` se muestra como error y no simula una aplicación
correcta.

En **Participación por comparsa** se marcan los rubros raíz en que compite cada
comparsa —los subrubros se muestran agrupados bajo su padre— y se cargan los
nombres de los nominados. Se reutiliza un sujeto evaluable de la comparsa o se
crea uno nuevo (una PERSONA admite alta directa o selección del padrón) antes de nominarlo por
rubro y especialidad. Sin filas, la casilla abre el formulario manual. Con filas
existentes, permite excluirlas o reactivarlas en bloque tras confirmar. El
cupo se valida en cliente, sin enviar roles ni permisos; la API autoriza y
aplica los topes. Solo se quitan filas `MANUAL`, con confirmación.

En **Comparsas y figuras**, personas y parejas comparten el panel de participantes
y la selección explícita de rubros. Para una pareja, el alta pide dos nombres y
confirmación; guarda un único sujeto con nombre conjunto. `IdentidadPareja`
permite corregir los nombres o solicitar su baja con confirmación. Las parejas
anteriores se muestran incluso sin nominaciones y conservan sus filas; las
generadas se excluyen/restauran en borrador. Ya no se cargan bajo carros/batería
ni se cruzan automáticamente con todos los rubros de tipo pareja.

La interfaz consulta el servidor mediante los clientes de API; el transporte
compartido está en `src/shared/api/`. Allí se resuelven aspectos comunes de
las solicitudes, en lugar de repetirlos en cada pantalla.

Mostrar u ocultar una acción según el rol mejora la experiencia, pero no es un
control de seguridad suficiente. La API comprueba la sesión y los permisos en
cada operación. Del mismo modo, un mensaje de éxito debe corresponder a la
respuesta recibida, no a una suposición de la pantalla.

## Guardado local y conectividad

La planilla del Jurado conserva datos en el navegador para permitir continuar
la evaluación ante una interrupción de red. Una confirmación local deja la
planilla bloqueada y pendiente; no acredita recepción oficial.

La aplicación distingue ese estado del acuse recibido desde la API. Los
reintentos conservan el identificador original para no duplicar el envío. Un
conflicto no habilita una edición silenciosa de la planilla.

Este almacenamiento vive en IndexedDB dentro del perfil del navegador (`carnavales-planillas`
y `carnavales-cache-offline` para la última copia leída de contextos y planilla, además
del Service Worker `public/sw.js` con soporte `SKIP_WAITING` y precaching de compilación en `vite.config.js` y
`manifest.webmanifest`). Las peticiones HTTP (`src/shared/api/http.js`) aplican un
timeout de 15 segundos (45 segundos en descargas binarias de PDF/CSV) para activar el
respaldo offline o avisar demora cuando la red se cuelga o responde `5xx`.
`RecepcionPlanilla` sincroniza estados entre pestañas con `BroadcastChannel("carnavales-planillas")`,
y al cerrar sesión se purgan los snapshots sincronizados y el caché offline del usuario.
El panel raíz cuenta con `ErrorBoundary`, carga diferida por rol mediante `React.lazy`,
y un diálogo de confirmación si un jurado intenta cerrar sesión con planillas pendientes de recepción.
Cambiar de dispositivo o borrar los datos del sitio deja inaccesible una copia pendiente,
por lo que debe conservarse el mismo perfil hasta recibir confirmación oficial (`Recibida`).

Para modificar este flujo, consultá primero el
[contrato del Jurado](../docs/voting/jurado-api.md). Un cambio de carpetas no
debe cambiar las claves ni el formato de los datos guardados.

## Resultados y actas

En 2027, después del cierre total el Escribano debe abrir el escrutinio en
**Resultados y publicación** para habilitar el cálculo y la consulta de notas.
Los PDF de custodia se habilitan por jornada cerrada; cada descarga se audita.
El Escribano puede emitir un acta sobre una versión publicada; el servidor genera
PDF y CSV y conserva el hash de los bytes de cada archivo. Descargar o verificar
un acta requiere los permisos del contrato. Un hash permite comprobar integridad;
no equivale a una firma digital ni a una certificación legal.

Consultá el [contrato de actas](../docs/voting/actas-api.md) y el
[contrato de actas por jornada](../docs/voting/actas-jornada-api.md) antes de
cambiar esos flujos. La pantalla no debe reemplazar los documentos emitidos por
versiones regeneradas en el navegador.

## Ejecutar y verificar

Desde este directorio, con una versión de Node.js compatible con `package.json`:

```sh
npm ci
npm run dev
```

La API de `api/` debe ejecutarse por separado, con una base PostgreSQL de
desarrollo. Vite reenvía las solicitudes a
`http://127.0.0.1:3000` por defecto; `API_ORIGIN` permite cambiar ese destino
en desarrollo. Para acceder, usá una cuenta de desarrollo creada mediante
bootstrap o invitación.

| Comando | Qué comprueba o produce |
|---|---|
| `npm run lint` | Ejecuta ESLint sobre el cliente y sus pruebas. |
| `npm test` | Ejecuta Vitest y después las pruebas de node:test. |
| `npm run test:watch` | Mantiene Vitest en ejecución durante el desarrollo. |
| `npm run build` | Compila el cliente en `dist/`. |
| `npm run preview` | Sirve el build para inspeccionarlo; no reemplaza un despliegue productivo. |

Vitest ejecuta las pruebas de `src/` con un entorno de navegador simulado.
node:test ejecuta las de `test/`, agrupadas por funcionalidad. Conservar ambos
runners también exige conservar el descubrimiento de todas sus pruebas.

Una prueba útil verifica lo que la persona puede hacer y observar: confirmar una
acción, cancelar sin enviar una solicitud, recuperar una pantalla después de un
error o distinguir una planilla pendiente de una recibida. La compilación es
necesaria, pero no reemplaza esas comprobaciones.

Los detalles operativos están en la [guía de uso](../docs/user-guide.md). La
[documentación de la API](../docs/README.md) define los contratos del servidor.
