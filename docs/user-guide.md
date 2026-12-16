# Guía de uso

Esta guía cubre el acceso, la administración de cuentas y el ciclo operativo
completo de una edición hasta P6D: configuración y apertura, votación del Jurado
sin conexión, suplencias, cierre de noche, penalizaciones digitales, cierre
total, cálculo/publicación de resultados y emisión de actas oficiales.

Para instalar y arrancar los servicios, consulta el [README principal](../README.md),
la guía de la [API](../api/README.md) y la del [cliente](../client/README.md).

## 1. Preparación inicial por una persona operadora

1. Configura `api/.env` y PostgreSQL según la guía de la API. No compartas ese
   archivo ni pongas secretos en la documentación.
2. Desde `api/`, instala dependencias y aplica las migraciones con
   `npm ci` y `npm run migrate`.
3. Crea el primer administrador con `npm run bootstrap-admin`. El comando pide
   nombre, correo y contraseña en una terminal interactiva; la contraseña no se
   muestra mientras se escribe. No puede usarse sin TTY.
4. Configura `EMAIL_PROVIDER=console` para desarrollo local. Los códigos OTP y
   enlaces aparecerán en la terminal de la API. Para enviar correo mediante
   Gmail, configura `EMAIL_PROVIDER=gmail`, `GMAIL_USER` y
   `GMAIL_APP_PASSWORD` fuera del repositorio.
5. Arranca la API y el cliente. La interfaz se abre en la dirección que muestra
   Vite (por defecto `http://127.0.0.1:5173`).

El inicio del primer administrador también requiere OTP. Si se usa `console`,
consulta la terminal de la API para obtener el código.

## 2. Iniciar y cerrar sesión

1. En **Iniciar sesión**, ingresa correo y contraseña y pulsa **Continuar**.
2. La aplicación envía automáticamente un código de seis dígitos al correo (o
   lo muestra en la consola si se usa `EMAIL_PROVIDER=console`).
3. Escribe el código en **Código de acceso** y pulsa **Verificar**.
4. El código vence a los 3 minutos y permite hasta 5 intentos. Se puede pedir
   otro cuando termine la cuenta regresiva de 30 segundos. Hay además un límite
   de 5 solicitudes por IP cada 10 minutos.
5. Para salir, pulsa **Cerrar sesión**. Se cierra la sesión en el servidor y se
   borra la selección de rol de esa pestaña.

Si ves “Correo o contraseña incorrectos”, comprueba las credenciales. Si el
código venció o no coincide, solicita uno nuevo. Si no llega el correo, en
desarrollo revisa la terminal de la API; en Gmail verifica la configuración del
proveedor.

## 3. Elegir un rol

Si la cuenta tiene un solo rol, se usa directamente. Si tiene varios, el portal
muestra una tarjeta por cada rol asignado. Selecciona una tarjeta y pulsa
**Ingresar al portal**. Puedes usar **Cambiar rol** para volver a esa pantalla.
La selección se guarda solo en la sesión de la pestaña; no asigna permisos
nuevos.

**Administrador** gestiona la configuración, las asignaciones, el retiro o
eliminación de ediciones y la consulta de resultados post-cierre. **Jurado**
completa y confirma sus planillas. **Escribano** supervisa y cierra jornadas
competitivas, registra/anula penalizaciones digitales, ejecuta el cierre total
de la votación y calcula, resuelve empates y publica los resultados oficiales.
Para designar al **Comisario**, en **Administración → Asignaciones → Comisarios**
elegí la jornada de competencia o premiación. Seleccioná una cuenta con rol
Comisario y escribí al menos tres ayudantes, uno por línea. Pulsá **Revisar
designación**, comprobá los datos y confirmá. Si ya hay un Comisario activo,
verás el equipo registrado. Los ayudantes no reciben acceso.

**Comisario** dispone de un [panel de control del desfile](voting/comisario-api.md).
Elegí la tarjeta de la edición y jornada para ver el orden programado, los horarios
disponibles y los ayudantes. Usá **Actualizar** para volver a consultar o **Volver
a jornadas** para cambiar de noche. El rol solo no asigna jornadas.

### Preparar la jornada y trabajar sin conexión

1. Antes del desfile, abrí la PWA con conexión en el dispositivo que vas a usar.
   Elegí la jornada y esperá **Jornada preparada para trabajar sin conexión**.
2. Si se corta la red, podés cambiar de comparsa y seguir registrando. Cada
   operación queda **Pendiente de recepción** hasta que la API la confirme.
   Solo se conservan los datos que registraste, no los formularios a medio llenar.
3. Si reiniciás sin red, abrí la misma PWA en el mismo dispositivo y perfil.
   Se recupera la jornada activa. Si ya tenés red, elegí la jornada con pendientes.
   Cerrar sesión, cambiar de rol o volver a la lista desactiva la reapertura
   sin red. Para recuperar la cola, ingresá con la misma cuenta y elegí la jornada.
4. Al volver la red, el envío se reanuda en orden. Si quedan pendientes, usá
   **Sincronizar jornada**, **Reintentar marca** o **Reintentar registro**.
   No vuelvas a cargar el hecho. Si aparece un conflicto, conservá el dispositivo
   y consultá a la organización. No borres los datos del navegador.

Antes de preparar un informe, verificá que **Pendientes de recepción** esté en
cero. La copia local no es un documento oficial.

### Cronometraje de una comparsa

1. Pulsá **Cronometraje** junto a la comparsa. Verificá el horario previsto y el
   desfase estimado del dispositivo con respecto al servidor antes de registrar.
2. Marcá presencia en concentración e ingreso al circuito en el momento observado.
   El cronómetro del desfile comienza con el ingreso.
3. Registrá el primer pitazo y el fin del show de batería. Si hay una interrupción,
   marcá su inicio y la reanudación. Ambos relojes siguen contando.
4. Registrá la salida del último integrante. En **Volver al programa** se muestra
   el orden observado por ingreso, separado del programado.

Cada pulsación registra una marca inmutable. El reintento conserva la hora original.
Los tiempos son orientativos: no descuentan puntos ni sustituyen al reloj oficial.

### Conteo e incidentes

En la jornada, usá **Incidentes de la jornada** si el hecho afecta a todo el
desfile. Para una comparsa específica, elegí **Conteo e incidentes** en su fila.

- **Conteo:** compará la planilla declarada con lo observado desde el pitido hasta
  el ingreso del último integrante. La diferencia es observado menos declarado:
  `−1` indica una persona menos. Indicá si consultaste la lista de buena fe.
  Pulsá **Registrar conteo** y revisá las alertas de primera categoría en
  **Historial de registros** después de la recepción. Cada recuento conserva los anteriores.
- **Incidente:** describí lo ocurrido, indicá el momento en Goya o dejalo vacío
  para tomar la hora actual. Podés registrar participantes, la referencia de una
  evidencia, avisos al servicio y a la COC, el descargo y la resolución.
  Pulsá **Registrar incidente**. Para completar datos posteriores, usá **Agregar
  información** sobre el incidente original.
- No se aplican sanciones desde estos formularios.

### Planillas e informe nocturno del Comisario

1. Con conexión y **Pendientes de recepción: 0**, elegí **Planilla** junto a la
   comparsa o **Informe nocturno** para toda la jornada, incluso sin novedades.
2. Pulsá **Emitir muestra**. Revisá los faltantes en el diálogo: si confirmás,
   quedarán impresos. Esta acción no cierra la votación ni aplica sanciones.
3. Usá **Descargar PDF** para imprimir. **Verificar hash** comprueba la copia del
   servidor. Para verificar el archivo descargado, compará su SHA-256 con el
   almacenado; en Windows usá `Get-FileHash -Algorithm SHA256 "archivo.pdf"`.
4. En el ensayo en papel, usá **Registrar referencia de firma** para indicar
   quién firmó y dónde está el ejemplar de esa versión. La referencia no firma
   el documento. La recepción del Escribano solo figura en el modelo impreso.
5. Para incluir una ampliación posterior, sincronizá, volvé a la planilla o al
   informe y elegí **Rectificar**. Indicá el motivo y confirmá. Podés descargar
   cualquier versión anterior.

Son muestras no oficiales hasta validar modelos y circuito con COC y Escribano.

### Custodia y ensayo general (fase 07)

La habilitación operativa depende de pasos que el sistema no ejecuta por sí
solo. Coordiná con la COC y el Escribano antes de cada noche puntuable:

1. **Acuerdo de custodia por noche:** registrá en papel el sobre de la noche,
   quién lo abre, el lugar, la hora de entrega y de recepción y los
   responsables. La constancia de custodia es independiente del contenido:
   acompañar o custodiar el sobre no habilita a ver notas, PDF de jurados ni
   resultados. El Comisario conserva acceso solo a sus propias rutas.
2. **Ensayo con las personas:** Comisario, tres ayudantes, representantes y
   Escribano recorren los dos extremos del circuito con red intermitente, papel,
   firmas manuscritas, traslado del sobre, lectura del informe en el escrutinio
   y cierre según D14/D15. Cotejá relojes y planillas contra el registro físico
   y explicá cada diferencia antes de habilitar.
3. **Respaldo en papel:** si el dispositivo se apaga o no sincroniza, el
   protocolo en papel conserva marcas, conteos e incidentes para conciliar.
   La confirmación local no equivale a recepción oficial.
4. **Secreto del voto:** una sesión de Comisario no puede abrir notas ni
   actas/PDF de jurados por URL directa: la API responde `403` y la prueba
   `secret-voto.test.js` verifica el conjunto de rutas.

No habilites la edición mientras haya discrepancias sin explicar o decisiones
pendientes (reloj oficial, modelos y firmantes, batería, mínimos e informes al
cierre). La asistencia al escrutinio y la presentación del informe se documentan
en el registro físico, no en la API.

## 4. Invitar y administrar cuentas (Administrador)

Con una cuenta que tenga el rol **Administrador**:

### Crear y gestionar invitaciones

1. En **Usuarios e invitaciones → Invitaciones**, escribe el correo y selecciona
   el **Rol inicial**.
2. Pulsa **Invitar**. La persona recibirá un enlace si el proveedor de correo
   está configurado. En desarrollo con `console`, copia el enlace de la terminal
   de la API y compártelo de forma segura.
3. El enlace dura 72 horas y solo se puede usar una vez.
4. Usa **Filtrar** para limitar la lista por estado o correo.
5. En invitaciones pendientes o vencidas, pulsa **Reenviar** para invalidar el
   enlace anterior y emitir otro. En las pendientes, **Revocar** invalida el
   enlace.

Si aparece que el correo no pudo enviarse, la invitación queda creada como
pendiente. Corrige la configuración de correo y usa **Reenviar** desde la lista.
Una invitación aceptada no puede reenviarse ni revocarse.

### Aceptar una invitación

La persona invitada abre el enlace, ingresa su nombre y crea una contraseña de
al menos 10 caracteres; luego pulsa **Crear cuenta**. La cuenta no inicia sesión
automáticamente: vuelve al acceso y debe autenticarse con contraseña y OTP.

Si el enlace venció, se usó o fue revocado, pide al administrador una invitación
nueva.

### Buscar usuarios, asignar roles y eliminar cuentas

1. En **Usuarios**, busca por nombre o correo y recorre las páginas con
   **Anterior** y **Siguiente**.
2. Para agregar un rol, selecciónalo en la fila de la persona y pulsa
   **Asignar**. Para retirar uno, pulsa **Quitar** junto al rol.
3. La columna **Sesión activa** indica si existe una sesión no vencida según la
   base de datos.
4. Para eliminar una cuenta, pulsa **Eliminar** y luego **Confirmar eliminación**.
   La acción es definitiva y elimina sus sesiones y asignaciones.

**Precauciones:** la base y la API protegen al primer administrador e impiden que cualquier administrador se retire su propio rol `ADMINISTRADOR` o elimine su propia cuenta. Las acciones **Asignar**, **Quitar** (rol), **Eliminar**, **Reenviar** y **Revocar** (invitación) exigen confirmación explícita en modal antes de ejecutarse. Los cambios de rol afectan la autorización de las siguientes peticiones e invalidan sesiones previas de la cuenta al retirar un rol.

## 5. Recuperar una contraseña

1. En **Iniciar sesión**, pulsa **¿Olvidaste tu contraseña?**.
2. Escribe tu correo y pulsa **Enviar enlace**. La confirmación no indica si la
   cuenta existe.
3. Abre el enlace recibido (o el que aparece en la consola durante el desarrollo)
   y establece una contraseña nueva de al menos 10 caracteres.
4. Pulsa **Guardar contraseña** y luego **Ir al acceso**. El enlace dura una hora
   y no se puede volver a usar.
5. Inicia sesión con la nueva contraseña y completa el OTP. Al cambiarla se
   revocan las sesiones anteriores de esa cuenta.

## 6. Operar una noche de votación

El panel de Administración cuenta con un menú lateral organizado por etapas
(**Panel de control**, **Personas y accesos** y **Asignaciones**). En **Mis eventos** podés
buscar, filtrar por estado, crear, **Retirar del listado** (con confirmación en modal,
conservando datos para auditoría) o **Eliminar definitivamente** una edición completa.

Al entrar en **Administrar evento** sobre una edición se abre un asistente no
lineal en 5 etapas:

1. **Jornadas y especialidades:** alta de noches competitivas/premiación y
   especialidades (código automático). Cada fila tiene **Editar**, que abre un
   modal para corregir nombre, fecha, tipo y si cuenta para puntaje (noches) o
   nombre, código y estado activo (especialidades), con confirmación.
2. **Categorías y rubros:** rubros fijos, nominativos o aleatorios, categorías
   opcionales para agruparlos (alta con orden automático, borrado solo sin
   rubros asignados) y asignación de especialidades por rubro y tipo de sujeto
   (con confirmación en modal en cambios directos). La versión del
   reglamento se crea automáticamente; esta etapa es donde definís su contenido.
   En el borrador 2027, elegí **Modalidad de cálculo** en cada rubro principal:
   **Fijo individual** (promedio de noches válidas) o **Fijo general** (suma de
   noches). Ambos aportan a la comparsa. Al elegir **Solo nominados** se indica
   **Aleatorio** (promedio sin aporte). Los subrubros se suman al padre.
   Podés guardar una modalidad pendiente, pero debés completarla antes de
   publicar, también si copiaste un reglamento anterior. El asistente pide al
   menos un rubro, especialidades en cada hoja y modalidades en las raíces del
   borrador 2027. La escala `1–5` se aplica automáticamente.
   Si el reglamento está en borrador y todavía no hay categorías ni rubros, podés pulsar
   **Aplicar plantilla Goya (base 2026)** y confirmar en el modal. La plantilla
   carga de una vez las categorías, rubros, subrubros, premiaciones y
   especialidades de referencia, y muestra un resumen con esos conteos. **La
   plantilla es editable**: podés corregir rubros, categorías, especialidades y
   escala hasta publicar. Incluye 8 rubros generales, 23 subrubros y 22 competencias
   individuales con 24 puestos: las princesas son los puestos 2 y 3 de Reina del
   Carnaval. Revisá especialidades, modalidades y cupos. Si hay adicionales,
   aparece un aviso visible de **9 rubros «A revisar» pendientes de decisión
   antes de publicar**: son ítems a revisar, no adjudican premios ni definen
   ganadores. Si la versión ya no está en borrador, la API responde
   `version_no_borrador` y la pantalla muestra ese error sin simular éxito. Si
   la plantilla ya estaba aplicada, podés reintentar y se recargan los datos.
   **Reina Infantil:** elegí Persona y Fijo individual, marcá la opción
   **Reina Infantil** y creá los subrubros de tipo Persona «Traje 1» y,
   si se usa, «Traje 2». Asigná las especialidades a los trajes. En
   Comparsas y figuras registrá una sola candidata por comparsa y marcá
   los trajes que usa. Incluí esas filas en cada noche puntuable. El
   mejor promedio de la niña cuenta una vez para el premio y la general.
   El espaldar fijo del carro no se califica como vestuario.
3. **Comparsas y figuras:** alta de comparsas (`PRIMERA` / `AGRUPACION`, con logo
   visual opcional PNG/JPEG/WebP de hasta 300 KB que se muestra en la planilla
   del Jurado), figuras nominadas en un solo paso (para rubros individuales
    como Reina, con confirmación en modal al asignar o quitar rubros), parejas en el
     mismo panel de participantes y sujetos `GRUPO` con sus integrantes (altas y bajas con
    confirmación en modal), edición de participantes para corregir el nombre y
    sumar rubros omitidos, renombrado con confirmación y una representación
    textual opcional por sujeto (guardado con confirmación).
4. **Participación por comparsa:** para cada comparsa se listan los rubros
   raíz con la casilla **Participa / No compite**; los subrubros aparecen
   agrupados debajo de su padre y no compiten por separado. Marcá los rubros en
   que compite cada comparsa y cargá los **nominados** (sujetos evaluables):
   elegí un sujeto existente de la comparsa o creá uno nuevo con el tipo que
   evalúa el rubro. Para personas podés elegir del padrón o escribir el nombre
   completo e indicar si es menor. Sin filas, marcar abre el formulario y
   **Cargar nominado** guarda la nominación. Para carros, carrozas, batería y
   tema inédito, agregá los nombres antes de generar la planilla. Con filas,
   cambiar la casilla y confirmar excluye o reincorpora juntas las filas
   existentes de ese rubro para la comparsa, en todas sus especialidades.
   Si agregás nuevos sujetos, volvé a generar y revisá las filas nuevas.
   El cupo de nominados
   por comparsa se valida en cliente, pero la API es la autoridad. Podés quitar
   solo nominaciones manuales, con confirmación en modal. **Generar planilla**
   crea las filas automáticas de los rubros fijos y nominativos, conserva las
   nominaciones manuales y muestra cuántas filas se agregaron; revisá los rubros
   sin nominados antes de publicar. Con la versión congelada o cerrada, estas
   acciones quedan deshabilitadas.
5. **Planilla y apertura:** botón único **Preparar y sincronizar planillas**
    (con confirmación en modal; crea automáticamente los sujetos de comparsa, genera la planilla base y
     guarda las selecciones por noche), vista previa, acceso opcional para
     **Ajustar excepciones por noche**, configuración del **Orden de pasada**
     directamente dentro de cada jornada en `DRAFT` (con guardado protegido por
     modal y sincronización automática de la planilla de esa jornada) y apertura
     de edición y jornadas con confirmación en modal. Abrir la edición no publica
     ni congela nada: el reglamento se publica automáticamente **al abrir la
     primera jornada**, si el checklist está completo. Las jornadas futuras no
     requieren orden de pasada para abrir la edición ni las jornadas previas:
     cada jornada exige su propio orden de pasada recién al momento de abrirla.
     Al abrir la primera jornada se muestra un aviso persistente de congelación
     del reglamento y padrón; las jornadas posteriores en borrador siguen
     admitiendo su orden de pasada y la sincronización de sus planillas hasta
     su apertura.

Usa **Volver a mis eventos** para cambiar de año. En **Mis eventos**, **Eliminar definitivamente**
borra la edición completa tras confirmar en doble modal. Se bloquea solo si una
noche competitiva está en votación. La eliminación es definitiva y no deja una
constancia nueva.

### Anotar cordoneras u otras parejas

1. En **Categorías y rubros**, el rubro debe tener **Qué se puntúa: Pareja** y
   las especialidades que lo evalúan.
2. En **Comparsas y figuras**, abrí **Participantes** de la comparsa y pulsá
   **Agregar participante**. Marcá el rubro, por ejemplo **Mejores Cordoneras del Carnaval**.
3. Completá **Primer integrante** y **Segundo integrante**, pulsá **Guardar pareja**
   y confirmá. Se muestra una ficha con ambos nombres y sus rubros; cada pareja
   recibe una puntuación conjunta por especialidad.
4. Usá las casillas de la ficha para agregar o quitar rubros, siempre con
   confirmación. Una pareja no se asigna automáticamente a otros rubros de parejas.
5. En **Planilla y apertura**, prepará y sincronizá las planillas para las jornadas.

Las parejas cargadas anteriormente aparecen en este panel, incluso sin un rubro.
**Editar integrantes** permite reemplazar su nombre anterior por ambos nombres
sin perder la identidad ni las asignaciones. Las filas generadas con el flujo
anterior se conservan: revisá sus rubros y desmarcá los incorrectos mientras el
reglamento esté en borrador. Al abrir la primera jornada se congela el padrón.

### Asignaciones y operación por rol

1. **Administrador:** en **Asignaciones de jurado** elegí primero el **Evento**
   (por defecto, el más reciente). Noches, especialidades, cobertura y el alta
   quedan limitadas a esa edición, así que no se repiten nombres entre eventos
   con el mismo nombre. Después elegí la noche al crear una asignación. El selector oculta
   a los jurados con una asignación activa en esa misma noche, pero no en otras;
   las asignaciones revocadas no los excluyen. Si se usará el flujo de suplencias,
   registra dos suplentes por asignación antes de abrir la noche. Guarda las
   filas definitivas por noche y especialidad. La apertura congela las filas y
   el registro de planillas esperadas.
2. **Jurado:** abre su asignación con conexión (que almacena las lecturas más
   recientes en `carnavales-cache-offline` junto con la shell PWA en `sw.js`). La interfaz guía la evaluación
   ítem por ítem (mostrando el logo de la comparsa cuando está cargado) con
   confirmación por voto. Si la conexión se corta o el servidor falla (`5xx`), puede
   consultar sus asignaciones y su planilla guardadas, seguir puntuando y confirmar localmente. **Pendiente de recepción** significa que está
   guardada en el dispositivo; **Recibida** significa que el servidor dio acuse
   y el navegador lo guardó. Si la sesión vence durante el envío (`401`), la planilla pendiente se conserva intacta para enviarla tras volver a iniciar sesión en el mismo perfil del navegador.
3. **Escribano:** la **Mesa de Escribano** elige el evento una sola vez, arriba
   (por defecto, el que tiene la votación sin cerrar), y abre en **Resumen**: los
   pasos del evento en orden, con el actual destacado. En **Supervisión de jornada**
   monitorea la noche competitiva en vivo en cuatro pestañas (**Resumen** con
   conteos de planillas en carga, confirmadas y reemplazadas; **Jurados** con
   progreso parcial reportado por cada jurado sin exponer puntajes; **Planillas**
   con avance por comparsa; y **Custodia** con verificación bajo demanda de la
   huella SHA-256 de cada planilla sellada, emisión/descarga/verificación de
   **actas individuales en PDF** por planilla recibida e impresión en **lote** de
    todas las actas de la jornada para firma manuscrita de jurado y escribano
    **solo al cerrar esa noche en 2027**), con
   atajo a **Cierre de noche**
   apenas llegan todas las planillas esperadas. En **Cierre de noche** ve
   las noches de ese evento; la que está en votación queda elegida y su estado se
   actualiza solo cada pocos segundos. Si
   falta un acuse, puede pulsar **Actualizar estado**. Cuando se habilite
   **Cerrar noche**, confirma la acción en el diálogo. El cierre no se puede
   deshacer. Debajo del estado ve cuántas planillas esperadas recibió el
   servidor y cuáles faltan, por jurado y especialidad (las pendientes primero);
   nunca ve puntajes.

### Custodia de planillas en 2027

1. En **Supervisión de jornada → Custodia**, el Escribano comprueba los
   acuses y las huellas. Mientras la noche está abierta no hay PDF con notas.
   Una noche suspendida tampoco habilita esos PDF.
2. Tras **Cerrar noche**, seleccioná la jornada cerrada. Emití el PDF
   individual o el lote bajo custodia del Escribano. Retirá de inmediato
   las hojas y presentá a cada jurado únicamente su planilla.
3. Comprobá que estén la firma y la aclaración al pie de cada planilla,
   incluidas las intervenciones por suplencia y la firma del Escribano.
   Guardá las planillas en el sobre de esa noche, cerralo, lacralo y recabá
   las firmas de los representantes artísticos. El Escribano custodia el traslado.
4. Para reimprimir, descargá la versión existente y verificá su SHA-256.
   Cada descarga se registra, también en lote. El navegador puede imprimir
   varias veces un archivo local: el registro del servidor no cuenta copias
   físicas. Mantené también los archivos descargados bajo custodia.

### Penalizaciones, cierre total, resultados y actas (P6A–P6D)

Desde la barra lateral de la **Mesa de Escribano**:

- **Penalizaciones → Informes del Comisario:** desplegá la noche y versión que
  querés revisar. Consultá las constancias, evidencias, ampliaciones y resoluciones
  de la COC. Una falla justificada puede quedar documentada sin registrar una
  sanción. Los informes siguen disponibles para lectura después del cierre total.
- **Vincular un incidente:** elegí noche y comparsa. Si existen incidentes de esa
  pasada, elegí la versión y el hecho en **Incidente del informe**. Completá los
  datos de la sanción y la referencia del acta, revisá el efecto y confirmá.
  La muestra no sustituye el acta. Si se pierde la respuesta, reintentá desde
  el mismo diálogo. Al anular, el historial conserva la referencia original.
- **Penalizaciones digitales (P6B):** mientras la edición está `OPEN`, el
  Escribano puede registrar penalizaciones (`RETRASO_INGRESO`,
  `RETRASO_SALIDA`, `EXCESO_SHOW_BATERIA`, `MINIMO_INTEGRANTES`) indicando
  motivo y referencia de acta, o anularlas de forma lógica (append-only) con
  confirmación en modal. Al cerrar la votación completa quedan congeladas.
- **Cierre total de la votación (P6A):** una vez cerradas todas las noches
  competitivas puntuables y sin ninguna noche competitiva en `OPEN`, el
  Escribano revisa los avisos del Comisario y confirma el cierre total en modal.
  Los avisos no bloquean el cierre. Verificá con el Comisario si quedan datos
  sin sincronizar en el dispositivo. La transición es irreversible,
  congela nuevas escrituras de votación y en 2027 permite abrir el escrutinio.
- **Apertura del escrutinio 2027:** en **Resultados y publicación**, el
  Escribano elige **Abrir escrutinio** y **Confirmar apertura**. Esta acción
  irreversible queda auditada. Si se pierde la respuesta, se puede repetir
  sin duplicar el acto. No se publica nada al abrir.
- **Resultados y publicación (P6C):** tras la apertura del escrutinio. El
  Escribano calcula un snapshot versionado de resultados, resuelve manualmente
  cualquier empate en primer puesto (con motivo y referencia de acta, sin
   modificar votos) y publica el resultado oficial.
- **Cálculo 2027:** las noches suspendidas quedan fuera. Si falta una fila
  en una noche válida, el cálculo se bloquea. «No se presentó» cuenta como
  cero. En Resultados por rubro se muestran los totales nocturnos y, si
  corresponde, el divisor. Los puestos usan valores exactos; el total puede
  diferir de la suma de importes mostrados a dos decimales. Los carros con
  aporte y los rubros fijos con varios sujetos por comparsa requieren una
  decisión de la COC antes de calcular.
- **Consulta post-cierre (Administrador):** desde la sección **Resultados** del
  panel de Administración (solo lectura), puede consultar snapshots y puntajes
   detallados una vez abierto el escrutinio. El rol **Jurado** nunca
  accede al escrutinio ni a puntajes ajenos.
- **Actas oficiales (P6D):** sobre un resultado publicado, el Escribano emite
  un acta en PDF y CSV con hash SHA-256 por archivo. Cada emisión crea una
  versión nueva e inmutable; el reenvío con el mismo `operationId` no duplica
  el acta. Escribano y Administrador pueden listar, descargar y verificar la
  integridad de las versiones. El acta incluye clasificación, desglose por
  rubro, penalizaciones y resoluciones de empate, pero nunca notas individuales
  por jurado.

### Si hay que activar un suplente

- Antes de abrir la planilla para editar, Administración puede activar a uno
  de los suplentes registrados directamente. Con suplencias, solo el jurado
  activo tiene acceso y un solo dispositivo puede editar.
- Si la planilla ya se abrió para editar, el jurado saliente usa
  **Preparar traspaso** y confirma **Bloquear y guardar borrador**. Si falla
  la conexión, usa **Reintentar guardar borrador**. Administración no puede
  activar al suplente hasta que ese dispositivo confirme el acuse. Si el
  dispositivo no está disponible, el relevo queda bloqueado.
- El suplente completa solo las filas pendientes. Las notas heredadas no se
  muestran ni se editan; el servidor conserva su autoría. Sigue siendo una
  única planilla esperada.
- Una planilla ya confirmada localmente o recibida no se traspasa para
  edición. Si todavía está pendiente de recepción, envíala desde el perfil
  en que se confirmó.

## 7. Límites de la aplicación

- La interfaz no permite registrar cuentas libremente; el alta se inicia por
  invitación y la primera cuenta se crea con el comando de bootstrap.
- Queda pendiente un eventual flujo digital de impugnaciones (diferido post-v1).
- Una noche sin instantánea verificable, sin planillas esperadas o con una
  planilla pendiente no se puede cerrar. No hay un mecanismo aprobado de
  excepción ni de reasociación de reemplazos históricos.
- No hay suspensión administrativa de cuentas. Las operaciones sensibles de
  votación, incluidos los relevos y el cierre de noche, tienen auditoría.
- Antes de usarla fuera de desarrollo, configura un proveedor de correo seguro,
  HTTPS y los valores de proxy conforme al despliegue.
