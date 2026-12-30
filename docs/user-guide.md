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
Elegí la tarjeta de la edición y jornada para entrar al espacio de trabajo, con
las secciones **Programa**, **Comparsa en curso**, **Incidentes**, **Informe
nocturno** y **Equipo** en la barra lateral. Usá **Actualizar** para volver a
consultar o **Volver a jornadas** para cambiar de noche. El rol solo no asigna
jornadas.

### Preparar la jornada y trabajar sin conexión

1. Antes del desfile, abrí la PWA con conexión en el dispositivo que vas a usar.
   Elegí la jornada y esperá que se prepare para trabajar sin conexión; con
   conexión y sin pendientes verás **Sincronizado**.
2. Si se corta la red, podés cambiar de comparsa y seguir registrando. Cada
   operación queda pendiente de envío hasta que la API la confirme.
   Solo se conservan los datos que registraste, no los formularios a medio llenar.
3. Si reiniciás sin red, abrí la misma PWA en el mismo dispositivo y perfil.
   Se recupera la jornada activa. Si ya tenés red, elegí la jornada con pendientes.
   Cerrar sesión, cambiar de rol o volver a la lista desactiva la reapertura
   sin red. Para recuperar la cola, ingresá con la misma cuenta y elegí la jornada.
4. Al volver la red, el envío se reanuda en orden. Si quedan pendientes, usá
   **Sincronizar jornada**, **Reintentar marca** o **Reintentar registro**.
   No vuelvas a cargar el hecho. Si aparece un conflicto, conservá el dispositivo
   y consultá a la organización. No borres los datos del navegador.

Antes de preparar un informe, verificá que no queden pendientes de envío. La
copia local no es un documento oficial.

### Cronometraje de una comparsa

1. Pulsá **Abrir** junto a la comparsa o entrá a **Comparsa en curso**. Verificá
   el horario previsto y el desfase estimado del dispositivo con respecto al
   servidor antes de registrar.
2. Marcá presencia en concentración y **Iniciar desfile** en el momento observado.
   El cronómetro del desfile comienza con el ingreso.
3. Usá **Iniciar show de batería** y **Finalizar show de batería**. Si hay una
   interrupción, marcá su inicio y la reanudación. Ambos relojes siguen contando.
4. Usá **Detener desfile** para registrar la salida del último integrante. En
   **Programa** se muestra el orden observado por ingreso, separado del programado.

Cada pulsación registra una marca inmutable. El reintento conserva la hora original.
Los tiempos son orientativos: no descuentan puntos ni sustituyen al reloj oficial.

### Conteo e incidentes

En la sección **Incidentes**, elegí **Jornada general** en el ámbito si el hecho
afecta a todo el desfile o seleccioná una comparsa. Desde **Comparsa en curso**
también podés usar el **Registro rápido** de esa comparsa.

- **Conteo:** compará la planilla declarada con lo observado desde el pitido hasta
  el ingreso del último integrante. La diferencia es observado menos declarado:
  `−1` indica una persona menos. Indicá si consultaste la lista de buena fe.
  Pulsá **Registrar conteo**; las alertas de primera categoría se muestran en la
  tarjeta de conteo. Cada recuento conserva los anteriores.
- **Incidente:** describí lo ocurrido, indicá el momento en Goya o dejalo vacío
  para tomar la hora actual. Podés registrar participantes, la referencia de una
  evidencia, avisos al servicio y a la COC, el descargo y la resolución.
  Pulsá **Registrar incidente**. Para completar datos posteriores, usá **Agregar
  información** sobre el incidente original.
- No se aplican sanciones desde estos formularios.

### Planillas e informe nocturno del Comisario

1. Con conexión y sin pendientes de envío, entrá a **Informe nocturno** y elegí
   el alcance: una planilla por comparsa o la jornada completa, incluso sin
   novedades.
2. Pulsá **Emitir planilla** o **Emitir informe**. Revisá los faltantes en el
   diálogo: si confirmás, quedarán impresos. Esta acción no cierra la votación
   ni aplica sanciones.
3. Usá **Descargar PDF** para imprimir. **Verificar hash** comprueba la copia del
   servidor. Para verificar el archivo descargado, compará su SHA-256 con el
   almacenado; en Windows usá `Get-FileHash -Algorithm SHA256 "archivo.pdf"`.
4. En el ensayo en papel, usá **Registrar referencia de firma** para indicar
   quién firmó y dónde está el ejemplar de esa versión. La referencia no firma
   el documento. La recepción del Escribano solo figura en el modelo impreso.
5. Para incluir una ampliación posterior, sincronizá, volvé a la planilla o al
   informe y elegí **Rectificar planilla** o **Rectificar informe**. Indicá el
   motivo y confirmá. Podés descargar cualquier versión anterior.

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
lineal en 4 etapas:

1. **Noches y especialidades:** alta de noches competitivas/premiación y
   especialidades (código automático). Cada fila tiene **Editar**, que abre un
   modal para corregir nombre, fecha y tipo (en eventos nuevos puntúan todas
   las jornadas de competencia cerradas; con dos cuentan dos y con cuatro
   cuentan cuatro) o nombre, código y estado activo (especialidades), con
   confirmación.
2. **Categorías y rubros:** rubros fijos, nominativos o aleatorios, categorías
   opcionales para agruparlos (alta con orden automático, borrado solo sin
   rubros asignados) y asignación de especialidades por rubro y tipo de sujeto
   (con confirmación en modal en cambios directos). La versión del
   reglamento se crea automáticamente; esta etapa es donde definís su contenido.
   En el borrador `2027+`, elegí **Modalidad de cálculo** en cada rubro principal:
   **Fijo individual** (promedio de noches puntuables válidas; admite no aportar a
   comparsa) o **Fijo general** (suma de noches, aporta a comparsa). Al elegir
   **Solo nominados** se indica **Aleatorio** (promedio sin aporte). Los subrubros
   se suman al padre. Al crear una categoría podés marcar **Categoría infantil**
   (`esInfantil`): ningún rubro ni subrubro dentro de ella aporta al puntaje general
   de comparsa ni puede usar `FIJO_GENERAL`.
   Podés guardar una modalidad pendiente, pero debés completarla antes de
   publicar, también si copiaste un reglamento anterior. El asistente pide al
   menos un rubro, especialidades en cada hoja y modalidades en las raíces del
   borrador `2027+`. La escala `1–5` se aplica automáticamente.
   Si el reglamento está en borrador y todavía no hay categorías ni rubros, podés pulsar
   **Aplicar plantilla Goya (proyecto 2027)** y confirmar en el modal. La plantilla
   carga de una vez las categorías, rubros, subrubros, premiaciones y
   especialidades de referencia, y muestra un resumen con esos conteos. **La
   plantilla es editable**: podés corregir rubros, categorías, especialidades y
   escala hasta publicar. Incluye 7 fijos generales con 24 subrubros, 13 fijos
   individuales, 8 aleatorios y 9 infantiles. Las princesas son los puestos
   2 y 3 de Reina del Carnaval. Pulsá el título de cada categoría para plegarla.
   **Antes de publicar**, verificá las especialidades fuera de los generales
   (precargadas con Baile y Vestuario,
   más Batería en Reina del Carnaval, Rey del Carnaval y Mejor Presentador/a) y
   la doble presencia de Comisión de Frente: fijo individual de grupo y subrubro de
   Coreografía. Cada aleatorio admite hasta 3 nominaciones por comparsa;
   controlá manualmente el máximo de 4 rubros aleatorios distintos por comparsa.
   Las plantillas anteriores conservan su configuración.
   Si la versión ya no está en borrador, la API responde
   `version_no_borrador` y la pantalla muestra ese error sin simular éxito. Si
   la plantilla ya estaba aplicada, podés reintentar y se recargan los datos.
   **Reina Infantil:** elegí Persona y Fijo individual, marcá la opción
   **Reina Infantil** y creá los subrubros de tipo Persona «Traje 1» y,
   si se usa, «Traje 2». Es un premio propio de la Categoría Infantil y no
   suma al puntaje general de comparsa. Asigná las especialidades a los trajes. En
   Comparsas y participantes registrá una sola candidata por comparsa y marcá
   los trajes que usa. Incluí esas filas en cada noche puntuable. El
   mejor promedio de la niña cuenta para el premio.
   El espaldar fijo del carro no se califica como vestuario.
3. **Comparsas y participantes:** primero administrá
    comparsas (`PRIMERA` / `AGRUPACION`, con logo visual opcional PNG/JPEG/WebP
    de hasta 300 KB que se muestra en la planilla del Jurado). Abrí **Participantes**
    en una comparsa. En el panel lateral, cargá cada persona, pareja, grupo o elemento:
    escribí o seleccioná una persona del padrón, completá el nombre conjunto de
    la pareja o el nombre del sujeto, y agregá integrantes si es un grupo.
    Marcá una o más competencias nominativas y pulsá **Guardar participante**.
    Buscar y filtrar por **Mayores** o **Infantiles** conserva las selecciones.
    Para editar o eliminar una comparsa, usá el menú de tres puntos. La API
    persiste participante, sujeto, integrantes, nominaciones, filas por
    especialidad y auditoría en una sola transacción; si falla una validación,
    no quedan datos parciales. La especialidad se toma del rubro, no se elige
    por separado. Los sujetos existentes pueden recibir competencias que aún
    no tengan asociadas. Las filas fijas se incluyen al preparar la planilla;
    el resumen muestra las competencias asociadas. Los cupos editables se
    aplican desde la API y la base de datos, no se infieren de los Excel
    borradores. En **Participación base y exclusiones** se pueden revisar y
    excluir/restaurar filas existentes en bloque, tras confirmar.
    En **Orden de desfile**, revisá los rubros generales pendientes. Si faltan,
    pulsá **Generar filas automáticas** y confirmá. Esto prepara la base de
    todas las comparsas activas del borrador. Si algún rubro de carga manual o
    nominativo todavía no tiene registros en **Participación**, se informa como
    aviso sin bloquear el guardado del orden. Ordená los criterios junto con
    los participantes, revisá cada especialidad y guardá el orden, incluso si
    querés conservar la secuencia propuesta.
4. **Planilla y apertura:** botón **Preparar y sincronizar planillas**
    (con confirmación en modal; crea automáticamente los sujetos de comparsa, genera la planilla base y
     guarda las selecciones faltantes por noche), vista previa, acceso opcional para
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
     su apertura. Si agregaste filas después de guardar una selección, usá
     **Ajustar excepciones por noche** para incluirlas. Allí elegí noche y
     especialidad y desplegá **Vista previa del jurado** para ver las filas
     marcadas en orden. Guardá cualquier cambio antes de abrir.
     Si aparece **Pendiente de ordenar**, volvé a **Orden de desfile** y
     guardá el orden de cada comparsa indicada. Abrir una jornada
     ya no genera filas ni amplía las selecciones guardadas.

Usa **Volver a mis eventos** para cambiar de evento. En **Mis eventos**, **Eliminar definitivamente**
borra la edición completa tras confirmar en doble modal. Se bloquea solo si una
noche competitiva está en votación. La eliminación es definitiva y no deja una
constancia nueva.

### Anotar cordoneras u otras parejas

1. En **Categorías y rubros**, el rubro debe tener **Qué se puntúa: Pareja** y
   las especialidades que lo evalúan.
2. En **Comparsas y participantes**, abrí **Participantes** y elegí el tipo
   **Pareja**, escribí los nombres de ambos integrantes y marcá el rubro, por
   ejemplo **Mejores Cordoneras del Carnaval**. Pulsá **Guardar participante**.
3. La pareja conserva un único sujeto con nombre conjunto y recibe una
   puntuación por especialidad. Para asociarla a otro rubro, seleccioná el
   sujeto existente, marcá la competencia que falta y guardá.
4. En **Planilla y apertura**, prepará y sincronizá las planillas para las jornadas.

Las parejas guardadas anteriormente aparecen como sujetos existentes. Al abrir
la primera jornada se congela el padrón.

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
   y el navegador lo guardó. Si el servidor ya registró la operación pero se
   perdió la respuesta, la tarjeta permanece visible con **Verificar recepción**
   para repetir la comprobación sin reescribir votos (o **Revisar conflicto**
   si el servidor recibió otra operación). Al recuperar conexión, la aplicación
   vuelve a validar la cuenta antes de enviar operaciones pendientes o telemetría;
   si el dispositivo inició sin conexión, también podés usar **Reintentar
   conexión**. Las noches `OPEN` siguen visibles después de
   medianoche mientras no tengan acuse oficial. Si la sesión vence (`401`) al
   consultar contextos, abrir una planilla o reclamar edición, la pantalla ofrece
   volver a iniciar sesión conservando borradores y confirmaciones pendientes en
   el mismo perfil del navegador. Cuando haya una nueva versión de la aplicación,
   aparece un aviso con el botón manual **Actualizar**: no hay recargas
   automáticas, y si estás votando, hay pendientes locales o no se puede
   verificar el almacenamiento, el sistema pide confirmación en modal antes de
   aplicar la actualización.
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
    **solo al cerrar esa noche en ediciones `2027+`**), con
   atajo a **Cierre de noche**
   apenas llegan todas las planillas esperadas. En **Cierre de noche** ve
   las noches de ese evento; la que está en votación queda elegida y su estado se
   actualiza solo cada pocos segundos. Si
   falta un acuse, puede pulsar **Actualizar estado**. Cuando se habilite
   **Cerrar noche**, confirma la acción en el diálogo. El cierre no se puede
   deshacer. Debajo del estado ve cuántas planillas esperadas recibió el
   servidor y cuáles faltan, por jurado y especialidad (las pendientes primero);
   nunca ve puntajes.

### Custodia de planillas en ediciones `2027+`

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
  congela nuevas escrituras de votación y en ediciones `2027+` permite abrir el escrutinio.
- **Apertura del escrutinio (`2027+`):** en **Resultados y publicación**, el
  Escribano elige **Abrir escrutinio** y **Confirmar apertura**. Esta acción
  irreversible queda auditada. Si se pierde la respuesta, se puede repetir
  sin duplicar el acto. No se publica nada al abrir.
- **Resultados y publicación (P6C):** tras la apertura del escrutinio. El
  Escribano calcula un snapshot versionado de resultados, resuelve manualmente
  cualquier empate en primer puesto (con motivo y referencia de acta, sin
   modificar votos) y publica el resultado oficial.
- **Cálculo `2027+`:** cuentan todas las jornadas de competencia cerradas.
  Los eventos con límite previo conservan las primeras N; las suspendidas
  quedan fuera sin promover noches posteriores. Si falta una fila
  en una noche válida, el cálculo se bloquea. «No se presentó» cuenta como
  cero. En Resultados por rubro se muestran los totales nocturnos y, si
  corresponde, el divisor. Los puestos usan valores exactos; el total puede
  diferir de la suma de importes mostrados a dos decimales. Para carros (`D24`),
  aporta el mayor acumulado de `CARRO` por comparsa y `CARROZA_REINA` aporta por
  separado (las incompatibilidades estructurales se bloquean desde publicación).
  Otros rubros fijos con varios sujetos por comparsa requieren una decisión de la
  COC antes de calcular.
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
  **Preparar traspaso** y confirma **Bloquear y guardar borrador**. El borrador
  bloqueado no se envía automáticamente al recuperar red: cuando vuelvas a tener
  conexión, usa **Reintentar guardar borrador**. Administración no puede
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
