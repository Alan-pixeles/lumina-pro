# Lumina Pro 4.8

Chat en español con siete especialidades, tres opciones de modelo, historial local o sincronizado y respuestas progresivas. El cliente está en `index.html` y `assets/`. Las funciones de Vercel están en `api/` y la lógica compartida en `lib/`.

## Novedades de la versión 4.8

- **¿Qué respondo?** prepara tres versiones de un mensaje con una consulta y un máximo de 640 tokens de salida. En Asistente general se puede pegar un mensaje o adjuntar una captura y escribir o dictar una intención. Si la captura rebasa el tamaño del plan, el navegador intenta reducirla localmente antes del envío. Un ejemplo interactivo funciona sin consultar a la IA. Si el modelo omite el formato esperado, se presenta su texto completo.
- En este modo solo se envían al modelo la solicitud actual, la captura opcional y las preferencias de estilo activas. El historial conserva el mensaje y las propuestas originales. Las ediciones se mantienen mientras la vista está abierta. Se puede copiar la opción elegida. La aplicación no contacta al destinatario.
- El panel privado suma consultas con respuesta por función en la ventana de los últimos siete días y muestra cuántos perfiles recibieron respuestas ayer y hoy en El Salvador. Los contadores reutilizan la transacción de consumo y la fecha de última actividad. Se miden a partir de la actualización y no registran contenido ni identificadores adicionales.

## Novedades de la versión 4.7

- **Tono** permite probar ejemplos locales y elegir un estilo natural, cercano, directo o profesional. El trato puede ser automático, tú, vos o usted. Se guardan con las preferencias existentes y se omiten al pausar la memoria y al buscar en internet. La petición actual y el destinatario del contenido tienen prioridad.
- **De notas a plan** se activa desde Asistente general y aplica al siguiente envío. Se puede escribir, dictar o adjuntar notas. La generación utiliza el flujo habitual de saldo y límites con un tope de 800 tokens de salida. El ejemplo es interactivo y no consulta al modelo.
- El resultado incluye tareas que se pueden marcar y, cuando corresponde, un mensaje independiente para copiar. El texto siempre queda disponible aunque el modelo omita el formato. El estado del plan se guarda como marcas locales por conversación y respuesta. Se incluye en las consultas de seguimiento de ese chat, en la copia y en la exportación. El historial sigue conservando la respuesta inicial. Las marcas no se sincronizan entre dispositivos. Al eliminar el chat se quita su avance local.
- **Retomar** abre el último plan sin completar. La vista de invitados de 4.5 conserva su despliegue propio.

## Novedades de la versión 4.6

- En **Asistente general**, el inicio permite elegir **Plantillas** o **Ideas rápidas**. Una guía de estudio, un anuncio de venta o una tabla comparativa se pueden preparar con datos propios o con un ejemplo. **Revisar mensaje** lleva el texto al cuadro de escritura. El envío sigue siendo manual y se aplica el plan habitual.
- **Editar** abre una copia temporal de cualquier respuesta, incluidas las del historial. Permite cambiar el texto, previsualizar el formato, copiar, descargar y restaurar el original. Las ediciones se conservan al cerrar el cuadro en la misma conversación. Se descartan al cambiar de chat o recargar. La conversación, su contexto y la sincronización mantienen el original. La edición y las descargas se procesan en el navegador sin invocar el modelo.
- Al recortar un intercambio largo, el turno más extenso puede aprovechar el espacio que deja el breve. Se mantienen los límites del plan. Las instrucciones del asistente priorizan la petición concreta y las correcciones recientes.
- La edición de invitados 4.5 permanece en su despliegue independiente. Esta versión corresponde a la vista previa habitual del propietario.

## Novedades de la versión 4.5

- **Descargar** genera un PDF, un documento Word o un libro Excel a partir de una respuesta, también desde el historial. Todo se procesa en el navegador. Las tablas Markdown se convierten en tablas de Word y en celdas de Excel. Las fórmulas se exportan como texto. Las líneas del PDF con símbolos fuera de WinAnsi se dibujan con las fuentes del dispositivo.
- **Escuchar** usa la síntesis de voz del navegador y prefiere una voz local en español. La disponibilidad y el procesamiento remoto dependen del dispositivo. La lectura se detiene al cambiar de conversación, dictar o pulsar **Detener**.
- **Buscar en internet** permite indicar un tema público para un único envío. El servidor consulta extractos de Wikipedia en español y titulares de los últimos siete días indexados por GDELT. Solo se transmite el tema a esas fuentes. Gemini recibe la pregunta actual y los resultados, sin memoria, historial ni adjuntos. El chat guarda la respuesta con enlaces. La cobertura depende de esas dos fuentes. No se activa la herramienta de búsqueda de pago de Google.
- Un intento web consume un lugar del presupuesto de búsqueda, con seis segundos entre búsquedas por red. Si no hay fuentes utilizables se conserva el crédito y no se consulta a Gemini. Una respuesta completada consume una consulta normal.
- El contexto prioriza intercambios relacionados, la petición inicial y los turnos recientes. Al llegar al 75 % del presupuesto diario de solicitudes o de entrada del minuto para el plan, se reduce el máximo de salida de las preguntas sencillas, incluso con el ahorro manual activo. Se conservan los límites de archivos, búsqueda y trabajos extensos.
- En **Consumo**, un perfil activo recibió al menos una respuesta correcta ese día. Un perfil nuevo recibió su primera respuesta. La comparación usa el día en curso frente al anterior completo. Las mediciones empiezan con la primera solicitud de 4.5 y el primer día puede ser parcial. No se reconstruyen usuarios a partir de visitas.

## Invitación privada de cinco cupos

La invitación usa una URL de despliegue individual de Vercel. Solo la compilación de pruebas con la opción de invitación activa en `lib/edicion.js` publica la portada de admisión en lugar del chat. No se publica el panel administrativo en esa compilación. La rama de pruebas vuelve a su versión habitual con la opción desactivada después de generar la edición de invitados. La prueba conserva su propia dirección.

Al abrir la portada se comprueba la disponibilidad. Solo el botón **Entrar a la prueba** solicita una plaza. El servidor almacena hasta cinco hashes de cookies aleatorias en un documento de la colección de altas de prueba. Una transacción comprueba el cupo y lo asigna una sola vez. Cada acceso al chat y sus API requiere una plaza vigente. El panel habitual muestra el total a administración. Los cupos son independientes de los créditos y del límite de altas por red.

El conteo es por perfil del navegador, sin identificar el hardware. Mantener las cookies hasta el final, abrir siempre desde el mismo navegador y evitar el modo privado. Borrar las cookies no libera la plaza. El vencimiento del servidor rige también para sesiones abiertas. Para otra campaña, cambiar su identificador y fecha y usar una nueva invitación temporal limitada a ese despliegue.

## Probar la versión

Usa Node.js 22 y ejecuta `npm install`, `npm test` y `npm run build`. El directorio `dist` contiene el cliente. Para usar las funciones, inicia `vercel dev` con variables **de prueba**. Abrir el HTML directamente no inicia el servidor. Las pruebas automáticas usan datos ficticios y no llaman a Firebase ni a Gemini.

Configura los valores por entorno en Vercel. Mantén las credenciales fuera del repositorio, los mensajes y el código del navegador.

| Variable | Uso |
| --- | --- |
| `FIREBASE_SERVICE_ACCOUNT` | Cuenta de servicio para producción o desarrollo local con su propio proyecto. La rama de pruebas 4.0 no la utiliza en Preview. |
| `FIREBASE_PREVIEW_CONFIG` | Solo en Preview de `lumina-pro-4.0`. JSON con `projectId`, `apiKey` de la aplicación web y `uid` de la cuenta técnica autorizada. |
| `FIREBASE_PREVIEW_AUTH` | Solo en esa vista previa. JSON protegido con `email` y `password` de la cuenta técnica de Firebase Authentication. |
| `GEMINI_API_KEY` | Clave del proveedor o lista separada por comas para los intentos de respaldo. |
| `LICENCIA_SECRET` | Mantén el valor anterior para los pases de 3.5. Mínimo 24 caracteres. |
| `ADMIN_TOKEN` | Credencial del CRM anterior y de emisión de pases. Mínimo 24 caracteres. |
| `LUMINA_ADMIN_TOKEN` | Clave independiente para gestionar usuarios, ventas y pases y consultar consumo. Generar 32 bytes aleatorios por entorno. Para pruebas, limitarla a Preview de `lumina-pro-4.0`. |
| `IP_SECRET` | Secreto para identificar redes sin guardar la IP en los registros de saldo. Si falta se usa el secreto de licencias. |
| `LUMINA_ALTAS_POR_RED` | Opcional. Máximo de perfiles nuevos con saldo de bienvenida por red en una ventana móvil de 24 horas. Por defecto 5. Ajustar para redes compartidas. |

Solo `VERCEL_ENV=production` usa los nombres de colección de producción. Otros entornos anteponen `preview_v4_`, incluso al leer datos anteriores. No configures manualmente la vista previa como producción. Usa un proyecto de Firebase y una clave de Gemini separados para pruebas. Las consultas a Gemini en una vista previa real pueden consumir cuota. El prefijo separa datos, no facturación.

En la vista previa de `lumina-pro-4.0` se usa el proyecto `lumina-pro-4-pruebas`. El servidor comprueba el UID antes de acceder a Firestore. Mantén el registro público desactivado y limita las reglas a ese UID, al proveedor de contraseña y a las colecciones de prueba. Al rotar la cuenta actualiza las reglas, las dos variables y vuelve a desplegar la rama. Los pases de producción y de prueba tienen secretos distintos.

## Cuentas de la vista previa

La opción **Mi cuenta** permite seguir como invitado, crear una cuenta de prueba y recuperar la misma cuenta en otro navegador. Conserva el ID del pase, el saldo y el enlace de invitación sin conceder los créditos de bienvenida otra vez. El primer enlace requiere la cookie original y el servidor verifica el pase. Al recuperar una cuenta existente quedan separados los datos del invitado de ese dispositivo.

La cuenta con código se limita a la rama de pruebas. El navegador genera 24 bytes aleatorios y presenta el código una vez. Hay que guardarlo en un gestor de contraseñas. Quien conozca ese código puede iniciar sesión. El servidor almacena una huella y emite una cookie segura HttpOnly de siete días, revocable al cerrar sesión. El equipo de soporte nunca debe pedir códigos, claves de pase ni tokens. Desde **Mi cuenta → Seguridad de la cuenta** puedes cerrar las otras sesiones o cambiar el código. Ambas operaciones requieren el código vigente. Guarda el nuevo antes de confirmar. Al cambiarlo se rechaza el anterior y se invalidan las otras sesiones en su siguiente solicitud. Una sesión revocada no borra copias descargadas ni información ya visible en otro equipo. Falta una vía de recuperación verificada si se pierde el código.

La importación de preferencias e historial local es opcional. Las conversaciones posteriores se sincronizan al guardar, volver a la pestaña o pulsar **Sincronizar ahora**. Se guardan hasta 50 chats y 800 000 bytes en total en Firestore. Se conservan el texto y los nombres de archivos, sin su contenido binario. La memoria contiene las preferencias escritas en Personalizar. Las revisiones independientes detectan ediciones concurrentes. Los cambios pendientes viven en la pestaña hasta que se confirma el guardado. Descargar una copia antes de salir si hay errores. El borrado de un chat sincronizado se aplica a la cuenta.

Los documentos privados de saldo, perfil, sesión y contenido usan identificadores separados en la colección de saldos existente. Solo accede el servidor. Las reglas de prueba deben seguir restringidas al UID técnico y al proveedor de contraseña. Los clientes nunca deben poder leer Firestore directamente.

- `LUMINA_SOPORTE` indica el correo público de contacto de la aplicación y se inserta al compilar. El contacto de consentimiento de Google se configura por separado.
- `LUMINA_GOOGLE_HABILITADO` se deja sin configurar hasta que el contacto de soporte esté aceptado en Google, el proveedor esté activo, Firebase permita las altas previstas y el dominio estable esté autorizado. Usar `1` exclusivamente en la vista previa configurada y volver a desplegar para probar el flujo real. El servidor comprueba el ID token de Firebase, el proveedor, la verificación de correo y la antigüedad de autenticación. Una vez habilitado Google, la cuenta con código permite añadir Google desde Mi cuenta. Se exige el código original y un acceso reciente de Google. Solo se admite una asociación por cuenta y se conservan los datos y el acceso por código.
- En Android, abrir **Personalizar → Instalar Lumina Pro**. La aplicación web usa conexión para el chat y la sincronización. Evitar cachés de datos de cuenta o respuestas privadas.

## Personalizar las respuestas

En **Personalizar** o en el botón de memoria del chat, edita la nota general de hasta 700 caracteres y las notas de hasta 350 por especialidad. En **Estilo y recuerdos** elige el formato de las respuestas y guarda hasta cinco preferencias de 120 caracteres. Las preferencias confirmadas y la nota general se incorporan a los chats junto a la nota de la especialidad elegida. Los invitados las conservan en ese navegador y las cuentas las sincronizan al guardar. Desactiva **Usar mi memoria** para omitir las notas sin borrarlas. Esto conserva el contexto del chat abierto. Elige **Vaciar todas las notas** y **Guardar preferencias** para eliminarlas. Al comenzar un mensaje con «Recuerda que…» o «Prefiero…» se puede revisar la sugerencia tras recibir la respuesta. La detección es local. Evita escribir información privada. Incorporarla a la memoria requiere confirmación.

**Ahorro de tokens** viene activado. Reduce el contexto y el tope de salida para preguntas breves, conservando la pregunta actual y extractos del inicio y del contexto reciente. Los adjuntos, trabajos de programación, redacción, traducción y peticiones explícitas de detalle mantienen sus límites habituales. El ahorro efectivo depende del uso y de la longitud de las respuestas.

## Dictado en el móvil

Toca el micrófono junto al botón de enviar y elige la variante de español. El Salvador es la opción inicial. Al pulsar **Iniciar dictado**, el navegador puede pedir acceso al micrófono y usar su propio servicio de voz. El dictado se detiene al finalizar una frase, salir de la pestaña o pulsar **Detener**. Se solicita la parada a los 45 segundos. Puedes corregir la transcripción y dictar otra frase antes de insertarla en el borrador. Para enviar el texto a Lumina hay que pulsar **Enviar**. La aplicación no almacena ni sube grabaciones a su servidor.

Si el navegador carece de [reconocimiento de voz](https://developer.mozilla.org/es/docs/Web/API/SpeechRecognition) o el permiso está bloqueado, usa el micrófono del teclado del teléfono. Prueba en HTTPS y comprueba que el navegador y el dispositivo permiten usar el micrófono.

## Consumo y límites

| Plan | Consultas | Modelos | Máximo de salida por consulta | Archivo por mensaje |
| --- | --- | --- | --- | --- |
| Gratis | 5 créditos iniciales y bonificaciones | Lite | 800 tokens | 500 KB |
| Semanal | Hasta 30 al día | Los tres | 2 000 tokens | 3 MB |
| Mensual VIP | Hasta 60 al día | Los tres | 4 000 tokens | 3 MB |

El cupo diario de los pases se calcula por ID de dispositivo y tipo de pase con el horario de El Salvador. Se comparte entre sesiones y no se reinicia al reactivar la misma licencia. Los créditos gratuitos no se renuevan cada día. Las consultas con pase no gastan esos créditos. Si la respuesta falla, se libera la reserva y no se descuenta una consulta completada. Una red puede iniciar hasta cinco consultas en 60 segundos con al menos tres segundos entre inicios.

El presupuesto compartido de esta aplicación es configurable en Vercel. Los siguientes valores de arranque son internos y provisionales. Revisa los límites del proyecto en [Google AI Studio](https://aistudio.google.com/rate-limit) antes de abrir ventas. Deja margen para otros despliegues que usen el mismo proyecto. El proveedor puede limitar una petición antes de alcanzar los máximos locales.

| Variable | Valor inicial | Función |
| --- | --- | --- |
| `LUMINA_SOLICITUDES_DIA` | 100 | Máximo de llamadas diarias al proveedor en este entorno, incluyendo intentos de respaldo y conteos de adjuntos. |
| `LUMINA_BUSQUEDAS_DIA` | 20 | Intentos web diarios compartidos por entorno. El valor 0 desactiva el acceso a las fuentes. |
| `LUMINA_SOLICITUDES_MINUTO` | 6 | Llamadas en una ventana móvil de 60 segundos. |
| `LUMINA_TOKENS_MINUTO` | 60000 | Presupuesto de entrada en 60 segundos. Se estima antes de generar y se corrige cuando llega el consumo. |
| `LUMINA_RESERVA_PORCENTAJE` | 20 | El acceso gratuito se detiene antes del límite general para conservar capacidad para los pases. |
| `LUMINA_STATS_TOKEN` | Sin valor predeterminado | Clave independiente de al menos 24 caracteres para estadísticas de solo lectura. Configurar una diferente por entorno. Si falta se deniega el acceso. |

Cada modelo tiene además un tope interno que se reinicia a medianoche del Pacífico. Lumina Lite (Gemini 3.5 Flash Lite) y su respaldo (3.1 Flash Lite) permiten hasta 12 llamadas por minuto y 400 al día cada uno. Lumina Flash (3.6 Flash) y Lumina Pro (3.8 Flash) permiten hasta 4 por minuto y 16 al día cada uno. Se aplica siempre el límite más restrictivo. Al alcanzar el tope interno del modelo se intenta Lite si hay capacidad global y se identifica el respaldo en la respuesta. El cupo de un pase es de consultas totales, sin garantía de disponibilidad de un modelo específico.

Los textos admiten hasta 6 000, 18 000 o 36 000 tokens de entrada estimados según el plan. Las respuestas sencillas usan un tope menor. PDF e imágenes se miden con `countTokens`. Un archivo de tamaño permitido puede exceder el presupuesto de entrada. Un error 429 interrumpe los intentos de respaldo.

## Panel de administración

Abre `/admin.html` directamente. El menú Personalizar no incluye enlaces al panel. Usa la clave de estadísticas para ver el consumo o la de administración para acceder también a Ventas y Usuarios. El servidor deniega las funciones de gestión si ambas claves coinciden. La clave del panel se conserva en memoria y se descarta al salir de la página o después de diez minutos de inactividad. Rota una clave comprometida en Vercel y vuelve a desplegar. Mantén el entorno de prueba separado del de producción.

- **Consumo** muestra siete fechas de El Salvador. El panel consulta `GET /api/uso` con la cabecera `x-lumina-stats`. Con la pestaña visible y sin un diálogo abierto se actualiza cada minuto. Los avisos aparecen al 80 % y al 95 % de los topes internos por día, modelo o minuto, y al entrar en la reserva para pases. Son avisos en pantalla. No consultan la cuota total del proyecto de Google ni envían mensajes externos. Los totales indican las estimaciones. Una interrupción sin respuesta del proveedor puede dejar consumo sin medir.
- **Ventas** y **Usuarios** usan `POST /api/gestion` con `x-lumina-admin`. Se actualizan al entrar, tras las operaciones o al pulsar **Actualizar**. Los importes de hoy, de esta semana y del mes se calculan con las 500 ventas más recientes y se marcan como parciales si hay más. Las claves se solicitan individualmente, fuera de la lista.
- **Usuarios** muestra los últimos 120 perfiles incorporados. Los perfiles anteriores se agregan al volver a sincronizar. Busca por ID de cuatro cifras y confirma la referencia de soporte que aparece en **Ver planes** para distinguir perfiles con el mismo ID. Es posible añadir 1 o 5 créditos, pausar nuevas consultas o reanudarlas. El panel no muestra conversaciones, notas, códigos privados ni direcciones de red.

En Firestore, `saldos_v4` registra el consumo de la sesión, el directorio privado y los ajustes administrativos. En `vigencias_v4` se guardan el contador del pase y los estados de pausa por clave. Las ventanas de actividad se guardan en `altas_v4` y las estadísticas agregadas en `visitas_diarias`, con el prefijo correspondiente al entorno. No envíes información personal, confidencial o sensible al servicio gratuito.

## Ganancias, capacidad y vencimientos

- En **Ventas → Editar gastos**, selecciona una fecha del mes actual o anterior y escribe el total de gastos de ese día en USD. La cifra sustituye a la anterior. Los registros se guardan en centavos con control de revisión. La ganancia estimada resta a las ventas registradas los gastos que se ingresaron. Incluye comisiones y otros costos. El día y el mes se calculan en El Salvador y la semana comienza el lunes. Si faltan gastos, la estimación queda incompleta.
- En **Ventas → Capacidad diaria** se estima un día completo. Se divide el límite diario de llamadas de Lumina entre las llamadas por respuesta completada de los últimos siete días. Se redondea hacia abajo y se descuentan las consultas gratuitas previstas y el máximo diario de los pases vigentes y pendientes de activar. Cada combinación de ID y plan cuenta una vez. Se omiten pases pausados y vencidos. Las claves sin registro de venta no entran en el cálculo. Las plazas semanales y VIP son escenarios alternativos.
- La previsión gratuita se inicia con el promedio redondeado hacia arriba de los días con actividad. **Ajustar la estimación** permite simular otro valor durante la sesión sin cambiar las cuotas ni impedir el registro de un pago ya recibido. Sin historial se supone una llamada por consulta. Con ventas parciales o intentos sin respuestas completadas se omite la cifra de pases disponibles. El contador de llamadas restantes de hoy se muestra por separado. Comprueba la cuota real del proyecto en [AI Studio](https://aistudio.google.com/rate-limit).
- En las 72 horas anteriores al vencimiento, el chat muestra un aviso con acceso a **Renovar** y **Ventas → Por vencer** permite revisar las suscripciones en orden de vencimiento. Si se activó una renovación, se usa el último vencimiento vigente del mismo ID y plan en el panel. Los avisos son internos y no envían correos, mensajes ni notificaciones al teléfono.

## Pases y ventas

- Los precios se conservan en USD 1 por 7 días y USD 2.50 por 30 días. El botón de compra abre WhatsApp. No procesa pagos.
- Después de verificar el pago, elige **Ventas → Nueva venta** o **Renovar**, revisa el ID y confirma el pago. Entrega la clave al comprador de forma privada. En caso de interrupción, reintenta en el mismo formulario o comprueba la lista antes de crear otra venta. Cada formulario usa un identificador para evitar duplicados. No repitas la operación en el CRM anterior ni en el generador independiente.
- **Pausar** impide usar o activar esa clave y **Reanudar** vuelve a habilitarla. La pausa conserva el vencimiento original. Una renovación emite una clave nueva y requiere activación. No hay cobros ni renovaciones automáticas.
- Las claves nuevas incluyen un prefijo y seis grupos de cuatro caracteres. Comprueba que cualquier panel de ventas externo admita su longitud y no recorte el texto.
- Una nueva clave suma los días al vencimiento vigente del mismo dispositivo y tipo de pase, o a la fecha de activación si el periodo terminó. Reingresar una clave devuelve su fecha original. Para disfrutar del periodo extendido se usa la clave nueva. La activación actualiza la venta correspondiente en la misma transacción.
- Las claves de 3.5 se reconocen con o sin guiones. Una venta duplicada anterior registrada con la misma clave requiere revisión manual. Eliminar un registro del CRM no revoca un pase.

## Créditos y datos

En modo invitado, el saldo en Firestore corresponde a un navegador identificado por una cookie HTTP. El ID visible de cuatro cifras se mantiene por compatibilidad con las ventas. No equivale a una cuenta de usuario. Borrar las cookies o cambiar de navegador puede separar el saldo del historial y de los créditos ganados.

La bienvenida se protege con una marca aleatoria del navegador en almacenamiento local y un límite móvil por red de 24 horas. Se almacena la huella de la marca en el servidor. No es una credencial ni permite recuperar el saldo. Las sesiones anteriores conservan sus créditos. Las pestañas compatibles coordinan la apertura inicial para evitar altas simultáneas. La marca también impide bonificaciones por invitarse desde el mismo navegador. El control reduce duplicados sin garantizar una sola alta por persona. Los pases de pago pueden usarse aunque la red haya alcanzado el límite de bienvenidas.

El primer registro admite el saldo local anterior hasta el límite inicial más las bonificaciones verificables. Se usa una sola vez por ID. Los perfiles nuevos empiezan con cinco créditos dentro del cupo de altas de la red, con dos adicionales por invitado válido hasta tres amigos. Los invitados deben usar una red distinta y obtener su primera respuesta. Los enlaces nuevos usan un identificador aleatorio. Los enlaces antiguos de cuatro cifras necesitan que el invitador ya haya abierto la versión nueva.

Una reserva impide gastar dos veces a la vez. Se confirma el cargo al completar la generación. Las reservas abandonadas caducan a los 90 segundos. Si la conexión se pierde después de confirmar la respuesta, al recargar se verá el saldo del servidor.

En modo invitado se guardan hasta 50 chats en el navegador, según el espacio disponible. El navegador selecciona hasta 12 intercambios y la pregunta, con un máximo de 90 000 caracteres. El servidor condensa los turnos anteriores con extractos del objetivo inicial y del contexto reciente. Las notas se incluyen si la memoria está habilitada. Cada adjunto se retira tras una respuesta completa. Solo se guarda su nombre en el historial. Para volver a consultar el original, adjúntalo de nuevo.

Se acepta un archivo de hasta 3 MB. PDF e imágenes viajan en formato binario codificado. DOCX y XLSX se procesan como texto, celdas y fórmulas sin ejecutarlas, con un límite de 120 000 caracteres de texto y 40 hojas. Para documentos antiguos, gráficos o maquetación compleja usa PDF. La vista de código aísla HTML y JavaScript y limita la carga de recursos externos.

## Antes de pasar a producción

1. Revisar en un teléfono el historial, el teclado, los adjuntos, el cambio de modelo y la interrupción de una respuesta.
2. Verificar las variables de vista previa y una respuesta real. Confirmar que el contenido llegue por partes y se descuente un solo crédito.
3. Probar en datos separados una venta, reactivación y renovación, comprobar el saldo y revisar las visitas con la zona horaria de El Salvador.
4. Confirmar la compatibilidad del panel externo y la configuración de Firestore. Conservar una copia de los datos antes de migrar. No mezclar códigos de los dos entornos.
