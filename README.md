# Lumina Pro 4.0

Chat en español con siete especialidades, tres opciones de modelo, historial local y respuestas progresivas. El cliente está en `index.html` y `assets/`. Las funciones de Vercel están en `api/` y la lógica compartida en `lib/`.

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
| `ADMIN_TOKEN` | Credencial del CRM y de emisión de pases. Mínimo 24 caracteres. |
| `IP_SECRET` | Secreto para identificar redes sin guardar la IP en los registros de saldo. Si falta se usa el secreto de licencias. |
| `LUMINA_ALTAS_POR_RED` | Opcional. Número de perfiles nuevos con saldo de bienvenida por red y día UTC. Por defecto 5. Ajustar para redes compartidas. |

Solo `VERCEL_ENV=production` usa los nombres de colección de producción. Otros entornos anteponen `preview_v4_`, incluso al leer datos anteriores. No configures manualmente la vista previa como producción. Usa un proyecto de Firebase y una clave de Gemini separados para pruebas. Las consultas a Gemini en una vista previa real pueden consumir cuota. El prefijo separa datos, no facturación.

En la vista previa de `lumina-pro-4.0` se usa el proyecto `lumina-pro-4-pruebas`. El servidor comprueba el UID antes de acceder a Firestore. Mantén el registro público desactivado y limita las reglas a ese UID, al proveedor de contraseña y a las colecciones de prueba. Al rotar la cuenta actualiza las reglas, las dos variables y vuelve a desplegar la rama. Los pases de producción y de prueba tienen secretos distintos.

## Pases y ventas

- Los precios se conservan en USD 1 por 7 días y USD 2.50 por 30 días. El botón de compra abre WhatsApp. No procesa pagos.
- Después de verificar el pago, registra la venta una sola vez con el CRM y entrega **la clave devuelta en `venta.clave`**. El generador independiente sirve para emitir un pase sin registro de venta. No uses ambas operaciones para la misma compra. Cada operación crea una clave distinta.
- Las claves nuevas incluyen un prefijo y seis grupos de cuatro caracteres. Comprueba que cualquier panel de ventas externo admita su longitud y no recorte el texto.
- Una nueva clave suma los días al vencimiento vigente del mismo dispositivo y tipo de pase, o a la fecha de activación si el periodo terminó. Reingresar una clave devuelve su fecha original. Para disfrutar del periodo extendido se usa la clave nueva. La activación actualiza la venta correspondiente en la misma transacción.
- Las claves de 3.5 se reconocen con o sin guiones. Una venta duplicada anterior registrada con la misma clave requiere revisión manual. Eliminar un registro del CRM no revoca un pase.

## Créditos y datos

El saldo en Firestore corresponde a un navegador identificado por una cookie HTTP. El ID visible de cuatro cifras se mantiene por compatibilidad con las ventas. No equivale a una cuenta de usuario. Borrar las cookies o cambiar de navegador puede separar el saldo del historial y de los créditos ganados.

El primer registro admite el saldo local anterior hasta el límite inicial más las bonificaciones verificables. Se usa una sola vez por ID. Los perfiles nuevos empiezan con cinco créditos dentro del cupo de altas de la red, con dos adicionales por invitado válido hasta tres amigos. Los invitados deben usar una red distinta y obtener su primera respuesta. Los enlaces nuevos usan un identificador aleatorio. Los enlaces antiguos de cuatro cifras necesitan que el invitador ya haya abierto la versión nueva.

Una reserva impide gastar dos veces a la vez. Se confirma el cargo al completar la generación. Las reservas abandonadas caducan a los 90 segundos. Si la conexión se pierde después de confirmar la respuesta, al recargar se verá el saldo del servidor.

Se guardan hasta 50 chats en el navegador, según el espacio disponible. El contexto incluye hasta 12 intercambios y la pregunta, con un máximo de 90 000 caracteres. Las preferencias se incluyen en cada consulta. Se reenvía el archivo seleccionado mientras aparezca adjunto. Solo se guarda su nombre en el historial. Al reabrir el chat hay que adjuntarlo de nuevo.

Se acepta un archivo de hasta 3 MB. PDF e imágenes viajan en formato binario codificado. DOCX y XLSX se procesan como texto, celdas y fórmulas sin ejecutarlas, con un límite de 120 000 caracteres de texto y 40 hojas. Para documentos antiguos, gráficos o maquetación compleja usa PDF. La vista de código aísla HTML y JavaScript y limita la carga de recursos externos.

## Antes de pasar a producción

1. Revisar en un teléfono el historial, el teclado, los adjuntos, el cambio de modelo y la interrupción de una respuesta.
2. Verificar las variables de vista previa y una respuesta real. Confirmar que el contenido llegue por partes y se descuente un solo crédito.
3. Probar en datos separados una venta, reactivación y renovación, comprobar el saldo y revisar las visitas con la zona horaria de El Salvador.
4. Confirmar la compatibilidad del panel externo y la configuración de Firestore. Conservar una copia de los datos antes de migrar. No mezclar códigos de los dos entornos.
