# PUSH-01 · Notificaciones

El simulador solo se habilita en el perfil de pruebas. Las altas y bajas requieren sesión vigente de pasajero o chofer. El identificador ficticio de instalación queda vinculado al digest de la sesión y no se puede reclamar desde otra cuenta. Para cada entrega se consulta el viaje, se comprueba el destinatario, se vuelve a validar su sesión y se evita repetir el mismo evento para el mismo dispositivo. El proveedor local no realiza conexiones.

El aviso de oferta lleva un texto genérico y la vigencia. La app deberá consultar el origen, destino y demás detalles desde una sesión autorizada al abrirse. No se incluye identidad, dirección, información de pago ni identificador de viaje en pantalla bloqueada. Las acciones rápidas se postergan hasta probar cómo autenticar el acceso cuando la pantalla está bloqueada. La alternativa inicial es abrir la app y usar las operaciones de aceptación o rechazo existentes, que comprueban la titularidad y vigencia.

Ya están contemplados los eventos de solicitud aceptada y chofer en camino en un solo aviso, inicio, cancelación y finalización. Para chofer llegando y chofer en el domicilio todavía falta definir una transición autoritativa en el servidor. El sonido y canal de Android, la recuperación al tocar el aviso y el registro nativo todavía requieren integración.

## Compatibilidad y configuración pendiente

Ambas apps tienen Expo 58.0.25. El manifiesto incluido sugiere `expo-notifications` ~58.1.9 y la documentación del SDK 58 publica ~58.1.11. Resolver con `expo install` y validar los lockfiles al habilitar la integración nativa. Esta dependencia se justifica por los permisos, canales, tokens y respuestas a notificaciones de Android. La prueba remota requiere un development build y un teléfono físico. [Referencia de Expo SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/notifications/)

Preparar proyectos de pruebas de Expo y Firebase para los identificadores de ambas apps, configurar FCM v1 y su credencial para el remitente, asociar el archivo Android del proyecto con cada paquete y verificar el canal de alta importancia con sonido propio para el chofer. Para probar mediante Google Play usar una pista de pruebas y conservar los identificadores y firma antes de publicar. No se modificó ningún servicio externo.

La migración 008 permite persistir el registro simulado ligado a sesiones. El registro Expo y la gestión de tickets y recibos quedan para la integración con el proveedor real. La deduplicación del simulador se reinicia con el proceso. Antes de conectar un proveedor real, agregar deduplicación persistente y supresión en el cliente, porque el proveedor puede entregar más de una vez. [Garantías de entrega de Expo](https://docs.expo.dev/push-notifications/faq/)

## Aplicación de la 008 en el laboratorio

Se verificaron el listener, el PID y el directorio de datos de PostgreSQL en `127.0.0.1:55432`. El respaldo personalizado quedó en `.env.pg-local/migration-008-20261203-204505851/alberdi_pruebas.dump`. Se verificó su catálogo con `pg_restore --list`. Los 118 viajes conservaron, fila por fila, identificador, importe y comisión. Las sumas fueron $174.600 y $26.190.

Se completó la misma 008 con RLS y permisos de lectura, alta y modificación solo para el rol local del backend designado mediante `alberdi.runtime_role`. El registro simulado ya persiste cuando el lanzador local carga la clave ignorada `.env.pg-local/push-key.secret`. El backend guarda una huella y un cifrado AES-256-GCM del identificador que representa al token ficticio. La prueba reinició el proceso, volvió a encontrar el registro y confirmó que quedó excluido tras desvincularlo o vencer su sesión. La deduplicación del simulador continúa en memoria. El almacenamiento de tokens Expo y los recibos del proveedor real siguen pendientes.

## Procedimiento para las futuras compilaciones Android

1. Preparar dos proyectos de prueba en Expo/EAS y registrar en Firebase dos aplicaciones Android con paquetes de ensayo independientes, por ejemplo `com.radiotaxisalberdi.chofer.laboratorio` y `com.radiotaxisalberdi.pasajero.laboratorio`. Mantener las credenciales y la firma de producción fuera de esos proyectos.
2. Habilitar FCM v1 y vincular la credencial del proyecto de prueba en EAS. Mantener el archivo de servicio Android y la ruta del archivo en la configuración de prueba correspondiente a cada paquete.
3. Instalar `expo-notifications` mediante `expo install` y verificar que el lockfile resuelva la versión compatible con Expo 58.0.25. La caché npm local consultada no contenía ese paquete. En una sesión autorizada para instalarlo, preparar el plugin, un canal específico de alta importancia con sonido incluido para el chofer y el canal del pasajero.
4. Usar como base el perfil EAS interno `laboratorio-push` incorporado en ambas apps, con `EXPO_PUBLIC_ALBERDI_ENV=test`, autorización de producción desactivada y origen explícito. Para el laboratorio por USB, usar exclusivamente `http://127.0.0.1:3000` con `adb reverse tcp:3000 tcp:3000` y verificar de antemano que el build de prueba admite HTTP local. La resolución local del perfil comprobó ambos paquetes y rechazó un origen distinto de loopback. Todavía se deben integrar el cliente de desarrollo, las notificaciones nativas y el project ID de prueba antes de compilar. Usar un perfil de distribución interna solo cuando se autorice generar los binarios.
5. Al abrir un aviso, restaurar la sesión y consultar el viaje u oferta vigente. Mostrar los controles existentes según roles y validez. Deduplicar la alerta sonora de Socket.IO y push por oferta usando el estado confirmado. El pasajero puede usar el mismo proceso sin solicitar ubicación en segundo plano.

## Aviso de llegada

CHO-01 contempla el aviso operativo y PUSH-01 su entrega. El evento propuesto `driver_arrived` debe partir de una confirmación autenticada del chofer asignado, validarse contra la etapa `en_camino` y usar una captura posterior a la aceptación, reciente y próxima al origen conforme al umbral que se acuerde en CHO-01. Debe persistirse una sola confirmación y emitirse después de confirmar la transacción. Con posición antigua solo se informa la falta de una captura válida. La confirmación y una eventual migración nueva quedan para ese bloque.

## Pruebas

- `node pruebas/pru-01/push.cjs`. Verifica destinatario correcto, rechazo de otro rol o cuenta, duplicados concurrentes, oferta vencida o cancelada, cambio de chofer, sesión revocada, dispositivo desvinculado y eventos de pasajero.
- Regresión de laboratorio. 139 comprobaciones HTTP, incluidas las 136 anteriores, y aserciones de Socket.IO pasaron.
- Android físico. Probar primer y segundo plano, dispositivo bloqueado, aplicación cerrada por el sistema, permisos concedidos, denegados y revocados, sonido silenciado por el canal o el sistema, apertura de la app, oferta vencida al abrir, reintentos y rotación de token. Incluir detención forzada desde Ajustes. En ese estado no se debe asumir que Android entregue avisos hasta que la persona vuelva a abrir la aplicación.
## Integración cliente y llegada

Se instaló `expo-notifications@58.1.11` en ambas apps. El chofer tiene el canal local `alberdi-ofertas-v1` de alta importancia y sonido de tres tonos, asociado a ofertas vigentes recuperadas de la API. La notificación local se deduplica por oferta en el proceso de la app. Ambas apps consultan permisos y recuperan el estado autenticado al recibir una apertura desde un aviso. El soporte de envío remoto, el registro Expo y la deduplicación entre push remoto y Socket.IO requieren conectar una configuración de pruebas. No se contactaron Expo Push Service ni Firebase.

CHO-01 incorpora la confirmación del chofer asignado, con GPS válido de hasta 30 segundos y posterior a la aceptación. Dentro de 75 m admite confirmación directa. Entre 75 y 200 m requiere que el chofer indique explícitamente un punto cercano acordado. Fuera del área no emite el aviso. Los límites iniciales quedan por verificar en campo. La migración 009 agrega las marcas horarias sin completar registros históricos. Su aplicación y la prueba de llegada end-to-end quedan pendientes de autorización.

La 009 se aplicó después de verificar la instancia local y respaldarla. El catálogo del respaldo se comprobó con `pg_restore --list`. El respaldo y las comparaciones quedaron en `.env.pg-local/migration-009-20261203-205938453`. Los 154 viajes conservaron sus identificadores, importes y comisiones, con totales de $215.400 y $32.310. La suite confirmó el punto acordado, el rechazo por GPS no reciente y el reintento idempotente con un solo evento para el pasajero.

