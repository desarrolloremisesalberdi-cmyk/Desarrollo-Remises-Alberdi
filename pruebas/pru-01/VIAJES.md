# Viajes, ofertas y recuperación

## Despacho telefónico y recuperación

El panel actual cambia el estado operativo del móvil y el cliente activa un modo de viaje telefónico. Ese evento no crea una fila equivalente a la de un pedido de la app. Para VIA-03 y DEP-01, la primera entrega debería registrar por API autenticada un viaje de origen telefónico para un pasajero de laboratorio ya identificado. El operador confirmaría origen, destino y móvil, y el backend usaría el bloqueo de asignación, la idempotencia, la auditoría y la misma lógica de inicio y cierre. Un pedido repetido desde la misma operación recuperaría el mismo identificador y el cierre produciría un único importe y comisión.

La admisión de solicitantes sin cuenta requiere decidir identidad mínima, retención y quién puede consultar el viaje. Por eso no se usaron cuentas compartidas ni identificadores inventados. La estructura y su migración, si se necesitan, quedan para revisión separada. El flujo actual de teléfono no se modificó.

Con un viaje ficticio iniciado por la API, Chrome recibió mensajes sintéticos por el transporte WebSocket del propio laboratorio. Pasajero y operador recibieron copias atrasadas de aceptación y duplicados de inicio. El chofer recibió dos copias de una cancelación de otro viaje. Los tres conservaron el viaje correcto y el pasajero no regresó a la etapa anterior. En un ensayo separado se alternó la marca GPS desactualizada en la respuesta del pasajero y se comprobó su aparición y desaparición en pantalla. Sigue pendiente el ensayo visual de operador, el GPS físico y la reconexión masiva.

## Laboratorio del 3 de diciembre de 2026

El control preflight y la comprobación del servicio confirmaron la instancia de pruebas en `127.0.0.1:55432`. Se aplicó `006_ofertas_persistentes.sql` con autorización expresa y únicamente sobre `alberdi_pruebas`. El conteo de viajes inmediatamente antes y después fue 26. Las nuevas columnas son opcionales y las solicitudes antiguas sin vencimiento registrado quedan en el historial sin reconstruirse como ofertas.

Desde la raíz, ejecutar `node pruebas/pru-01/preflight.cjs` y luego `node pruebas/pru-01/autorizacion.cjs`. La segunda orden inicia el servidor de ensayo y añade registros ficticios. El resultado fue de 76 comprobaciones HTTP, con las aserciones de Socket.IO, seguridad y seguimiento público de la misma suite. Se cubrieron dos solicitudes simultáneas con la misma clave, acceso por titular y chofer destinatario, oferta vencida, etapas confirmadas, cierre repetido y recuperación con una sesión nueva. Babel pudo analizar el código web y nativo de las dos pantallas y sus hooks.

## Pruebas pendientes

- API local. Reiniciar el proceso del backend con una oferta vigente y con un viaje en curso. Completar carreras de aceptación contra cancelación y vencimiento, dos choferes y cierre simultáneo. Comparar el registro de importes y comisiones. Probar también el despacho telefónico.
- Navegador. Probar recarga, pérdida de red, cambio de pestaña y vuelta de WhatsApp Web con ambas aplicaciones. Verificar convergencia del panel y eventos fuera de orden.
- Android físico. Probar suspensión, bloqueo, cierre del proceso, llamada y vuelta de WhatsApp con un viaje activo. Probar GPS del chofer con los permisos concedidos, denegados y revocados. Confirmar que el pasajero no requiera GPS en segundo plano para recuperar el viaje.

## Ensayo ampliado sobre la 006

La suite ejecutó 111 comprobaciones HTTP y sus aserciones de Socket.IO con cinco procesos Node consecutivos. En cada reinicio se terminó el proceso anterior y se abrió un listener nuevo en loopback. PostgreSQL permaneció operativo. Se recuperaron una oferta pendiente y vigente, un viaje aceptado en camino y un viaje en curso. Una oferta se hizo vencer con el backend apagado y dejó de aparecer al volver a iniciar. Se verificó que el panel recibe el viaje activo en su consulta autenticada de choferes. La sesión nueva recuperó el viaje existente sin emitir una solicitud.

Se cubrieron solicitudes simultáneas con la misma clave y con claves distintas, dos choferes sobre la misma oferta, dos ofertas para un chofer, cancelación contra aceptación y dos cierres simultáneos desde sesiones autorizadas distintas. Un cierre fue aceptado y el otro recibió 409. Se compararon el identificador, estado, importe y comisión guardados antes y después de los reinicios y las carreras posteriores. También se comprobó el vencimiento durante una aceptación bloqueada y la reconexión Socket.IO al nuevo proceso sin emisión duplicada de oferta. Queda por ensayar el retorno después de un corte de red en los tres navegadores.

## Migración 007 preparada

El formulario ya conocía el destino, pero las solicitudes enviaban solo sus coordenadas y el esquema carecía de un campo para el texto. Se agregó el envío de ambos textos y la lectura del destino en el flujo habitual del chofer. Los destinos fijos pueden tomar el nombre del catálogo. Los históricos sin texto conservan sus datos. Las coordenadas sin dirección y los cierres históricos que guardan el punto final en lugar del destino planeado requieren revisión antes de cualquier geocodificación inversa.

Con la 007, los pulsos con una captura GPS válida y posterior actualizan coordenadas y marca de tiempo. Los pulsos de presencia y el login conservan la posición anterior. La consulta autenticada, la del panel y el enlace público reciben la marca con su alcance de acceso habitual. El inicio de espera se guarda en el viaje y el cierre usa los minutos persistidos. Las pruebas de escritura y recuperación de estos campos requieren aplicar la 007 con autorización expresa y reiniciar el backend de ensayo.

El despacho telefónico hoy cambia el estado del móvil desde el panel mediante un socket autenticado. Ese cambio no crea una fila de viaje ni una oferta, por lo que el flujo telefónico no se puede recuperar como viaje asignado. Su consolidación depende de VIA-03 y DEP-01. La prueba de esta sesión no modificó el contrato telefónico.

## Aplicación y regresión de la 007

El 3 de diciembre de 2026 se confirmó que el único listener del puerto 55432 era el proceso PostgreSQL del directorio local de laboratorio, enlazado a 127.0.0.1. Se comprobó el nombre de la base y su directorio de datos en PostgreSQL antes de respaldar y aplicar la migración. El respaldo en formato personalizado quedó en `.env.pg-local/migration-007-20261203-202618017/alberdi_pruebas.dump`. `pg_restore --list` pudo leerlo. La aplicación de 007 terminó con COMMIT.

Antes y después de la migración coincidieron los 78 viajes, los 27 valores de importe y comisión, sus sumas de $134.000 y $20.100 y la huella del conjunto ordenado de identificadores, importes y comisiones. Los ensayos posteriores agregaron únicamente registros ficticios.

`node pruebas/pru-01/autorizacion.cjs --web-fixture` completó 130 comprobaciones HTTP más aserciones Socket.IO, incluida la regresión anterior de 111. El ensayo recuperó ambas direcciones y sus coordenadas después de reiniciar, confirmó el destino para el chofer y verificó que un pulso de presencia y una posición antigua no alteran la última captura válida. El seguimiento compartido confirmó la antigüedad tras reiniciar y dejó de responder tras finalizar el viaje.

Una espera ficticia de dos minutos persistió tras reiniciar. El cierre calculó $200 de espera, $5.200 de importe total y $780 de comisión. La API rechazó el cierre repetido y utilizó los minutos persistidos. La prueba simuló el tiempo transcurrido ajustando la fecha de inicio de la espera en PostgreSQL.

En Chrome se ensayó inicio de sesión, corte y retorno de red, reconexión autenticada y recarga con nuevo inicio de sesión. Pasajero y chofer recibieron el mismo identificador de viaje y ambas direcciones en sus consultas. El panel recibió el mismo viaje activo y su destino en la consulta autenticada de choferes. La prueba bloqueó mapas y demás recursos externos. Quedan pendientes el cierre completo del navegador, el reinicio del backend con las tres pestañas abiertas, los eventos atrasados inyectados en navegador y la comprobación visual de los avisos GPS. Reinicio, seguimiento compartido, GPS y recuento de eventos duplicados tuvieron cobertura a nivel de API o Socket.IO.

En Android físico quedan el bloqueo, la suspensión, el cierre del proceso, el regreso desde WhatsApp y la captura GPS con permisos concedidos, denegados y revocados.

## Cierre del proceso web y reinicio con clientes abiertos

Se cerró completamente el proceso de Chrome de ensayo y se abrió de nuevo con el mismo perfil. Los tres clientes recuperaron el mismo viaje tras identificarse. También se detuvo y arrancó el backend local con las tres pestañas autenticadas abiertas. Las tres volvieron a autenticar Socket.IO y consultaron el mismo identificador y destino. En pasajero y chofer también se comprobó la dirección de origen en las respuestas. Siguen pendientes la inyección de eventos atrasados o duplicados en el navegador y la comprobación visual del aviso GPS. La regresión HTTP y Socket.IO conserva las pruebas del enlace público, incluidas vigencia y cancelación de acceso al finalizar el viaje.
## Paneles de viaje y tratamiento de eventos

Con Chrome en loopback se verificaron ambos estados del panel a 390 y 900 píxeles en las dos apps. El destino del viaje de laboratorio siguió visible. El botón Abrir mapa generó la URL con las coordenadas y se interceptó antes de navegar. Las pantallas actuales carecían de un manejador de apertura de mapa propio. No se pudo reproducir el mensaje de la versión instalada a partir de este código.

El chofer consulta el viaje autorizado al recibir una oferta y conserva los controles de viaje al reducir el panel. El pasajero mantiene su seguimiento y puede volver a expandir el formulario de pedido. Web redimensiona el recuadro del mapa y el mapa nativo recibe el alto medido como margen. La prueba bloqueó mapas externos, por lo que quedan pendientes el trazado y encuadre reales.

La regresión en Chrome volvió a confirmar autenticación Socket.IO, el mismo viaje después de recargar y la recuperación del panel. Se incorporaron comprobaciones de etapa en el pasajero web y descarte de respuestas de consultas anteriores en el panel del operador. Siguen pendientes los ensayos con eventos atrasados inyectados y la comprobación visual de aparición y desaparición del aviso GPS.

