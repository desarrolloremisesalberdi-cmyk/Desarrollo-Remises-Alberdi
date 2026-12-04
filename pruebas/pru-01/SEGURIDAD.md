# Bloque de seguridad · Alberdi V2

El ensayo del 2026-12-03 se limitó a `alberdi_pruebas` en `127.0.0.1:55432`. El backend de prueba se arrancó en un puerto local separado con salida HTTP bloqueada. La recuperación se ensayó con un buzón simulado en memoria y un reloj controlado.

## Datos permitidos por destinatario

| Destinatario | Campos previstos |
| --- | --- |
| Pasajero autenticado | Su perfil básico y sus viajes. Puede ver identificación operativa y posición del chofer asignado durante su viaje, y datos de pago cuando sean necesarios. No recibe DNI, documentación ni registros de otros viajes. |
| Chofer autenticado | Su perfil, su disponibilidad, sus ofertas vigentes y viajes asignados. Datos del pasajero limitados al despacho y la prestación. Comprobante del viaje propio solo cuando resulte necesario. |
| Operador | Datos de flota, viajes y gestión necesarios para su función. Documentación y comprobantes mediante endpoints específicos con control de permisos, sin incluirlos en el listado general. |
| Administrador | Gestión de roles, configuración y datos operativos según permisos explícitos. Nunca recibe contraseñas, hashes ni verificadores. |
| Persona con enlace compartido | Estado de etapa, posición del vehículo y coordenadas necesarias para representar el trayecto. Sin nombre, contacto, DNI, documentos, pago o IDs internos en la proyección pública preparada. |

El listado de choferes conserva los datos de gestión del equipo. DNI fotografiado y carnet se consultan en la ruta de documentos. Los reportes llevan solo el indicador de comprobante y la pieza se obtiene por separado. Los datos permanecen en sus columnas actuales. DAT-03 conserva el traslado a almacenamiento privado y las políticas de acceso temporal.

## Inventario de acceso

| Acceso | Rutas y motivos |
| --- | --- |
| Público | `/` muestra la portada. `/track` redirige al visor sin datos. `/track/:id` y `/api/viajes/:id/track` devuelven 410. El registro y los inicios de sesión de pasajero y chofer, la emisión de sesión, la solicitud de recuperación y el canje del código necesitan acceso antes de que exista sesión. |
| Capacidad de seguimiento | `GET /api/seguridad/seguimiento` usa solo un enlace vigente y retorna la proyección pública DAT-02. |
| Cualquier sesión | Lectura de tarifas y destinos, proxy de mapas, consulta mínima de viaje dentro del alcance permitido y cierre de sesión. |
| Pasajero | Choferes cercanos con proyección reducida. Solicitud, historial propio, pago, calificación y carga de comprobante de su viaje. Emisión y revocación de seguimiento únicamente como titular. |
| Chofer | Finanzas propias, calificaciones propias, disponibilidad y salida, aceptación/rechazo de oferta asignada vigente, inicio, finalización, validación de comprobante y solicitud de cierre del viaje asignado. |
| Participantes y equipo | Cancelación y lectura de comprobante solo para titular, chofer asignado o equipo operativo. Los identificadores del cuerpo se cotejan con la sesión y el viaje. |
| Equipo | Flota y activos, alta, edición, suspensión y documentación de choferes, finanzas y cierre manual. |
| Administrador | Escritura de tarifas y destinos y cambio de credenciales de chofer. |

El middleware rechaza las rutas API que no figuran en su inventario. El canal principal y `/seguridad` autentican el handshake y revalidan la sesión para mensajes entrantes. Ubicación y desconexión usan la identidad del chofer autenticado. El equipo puede cambiar el estado de un móvil y el chofer solo el propio. La espera requiere un viaje activo asignado. Los eventos anteriores `request_ride_direct`, `subir_comprobante` y `validar_comprobante` quedan rechazados en el socket y usan HTTP autorizado. La oferta se entrega al chofer elegido, las actualizaciones se limitan al equipo y al participante correspondiente, y las coordenadas de un chofer se entregan a pasajeros solo en viajes activos asignados. Los comprobantes no se envían por socket.

## Actualización coordinada pendiente

1. Completar el ensayo Android sin publicar y verificar la lista de endpoints y eventos con ambos clientes y el panel. Probar pérdida de red, vuelta de segundo plano y cierre de sesión.
2. Preparar respaldo, reversión y cuentas de operador/administrador en un entorno de pruebas separado. Validar la migración 005 y el rol directo con RLS. Mantener las instrucciones de despliegue bajo DEP-02.
3. Preparar una versión compatible de los tres clientes. En un despliegue autorizado, aplicar primero la migración aditiva, verificar cuentas y preparar la actualización de clientes antes de activar el backend protegido de forma coordinada.
4. Con el backend protegido, una APK anterior todavía puede abrir el login o registrarse, pero carece de sesión en las solicitudes y en Socket.IO. Dejarán de funcionar la consulta de tarifas y destinos, búsqueda de móviles, viajes, estados, ubicación en vivo, adjuntos, historial y liquidación que dependan de las rutas protegidas. El enlace antiguo por ID ya está retirado. Si hay incidente, usar la reversión autorizada, sin habilitar una excepción anónima para APK anteriores.

Los clientes web guardan tokens en memoria y exigen autenticarse al recargar. Las apps nativas guardan solo el token opaco en Expo SecureStore 58.0.3 y eliminan la contraseña recordada al abrir el login. Al restaurar, consultan el perfil y el vencimiento al servidor. La sesión mantiene su límite absoluto de ocho horas. Al vencer se exige autenticarse nuevamente. Una falla de red inicial conserva el token en la bóveda para un intento posterior. La app minimizada conserva el estado en memoria mientras viva el proceso. Si se suspende y vuelve, el vencimiento se comprueba por reloj y Socket.IO se autentica al reconectar. Si el proceso termina, la app vuelve a validar el token guardado. La recuperación del viaje activo sigue en VIA-02/REC-01. El cierre de sesión y la caída del socket no actualizan el estado de los viajes.

## Adjuntos privados

- El adaptador local escribe imágenes nuevas en `.env.pg-local/private-attachments`. La carpeta hereda las ACL del perfil de Windows y queda fuera de los directorios web y del repositorio. Se guardan referencias opacas en las columnas existentes. El adaptador de prueba solo opera con `ALBERDI_ENV=test`. Queda pendiente conectar otro proveedor para un entorno alojado.
- La API admite imágenes PNG, JPEG y WebP con firma congruente y un máximo de 5 MiB por archivo. El listado de documentos y comprobantes entrega concesiones de 90 segundos. La lectura explícita vuelve a comprobar sesión, rol y titularidad. La concesión está atada al token que la solicitó. Enlaces y contenidos se sirven con `no-store`. Un archivo ya descargado queda bajo control del cliente autorizado.
- La lectura de base64 histórico válido sigue disponible con el mismo control. Las referencias remotas históricas se conservan en PostgreSQL y quedan pendientes de inventario e importación controlada. El backend no las descarga automáticamente.
- Migración futura: inventariar columnas y formatos y respaldar valores originales y ficheros históricos. Copiar en lotes a almacenamiento privado, validar integridad con huellas y probar la lectura con roles sintéticos. Cambiar la referencia con comparación contra el valor anterior para evitar pisar una edición concurrente. Guardar un registro protegido que permita revertir cada referencia. Conservar los originales hasta aprobar la conciliación y la reversión. El adaptador futuro de Supabase debe respetar el contrato de escritura privada, lectura acotada y permisos independientes. No se crearon buckets.

### Validación pendiente en Android físico

Instalar una versión de laboratorio que incluya SecureStore. Probar actualización desde una versión que guardaba contraseña, cierre de sesión online y offline, volver desde segundo plano, suspender, terminar el proceso y abrir de nuevo. Validar Keystore tras bloqueo y reinicio, exclusión del backup Android, sesión vencida o revocada, y reconexión de Socket.IO. Verificar que el viaje no cambie al perder la sesión. El navegador y la bóveda simulada no verifican el almacenamiento nativo.

## Evidencia del ensayo

`node pruebas/pru-01/autorizacion.cjs` arranca un backend temporal en loopback y ejecuta 50 comprobaciones HTTP y pruebas Socket.IO en el laboratorio. Crea solo registros ficticios y no borra datos. Verifica cuatro roles, roles incorrectos, sesiones anónimas, vencidas y revocadas, revocación con desconexión, viajes ajenos, suplantación, documentos y comprobantes y enlaces DAT-02. Una prueba adicional de AUT-03 usó reloj controlado y buzón en memoria para comprobar vencimiento, uso único, rechazo de reuso y revocación de sesiones anteriores.

Chrome de diagnóstico comprobó login, ruta privada con respuesta HTTP 200 y handshake autenticado de Socket.IO en los tres clientes web. La primera pasada de Expo cargó código obsoleto. Reiniciar con caché limpio y modo sin red permitió validar pasajero y chofer. Teselas y recursos externos quedaron bloqueados. No se ejecutaron pruebas nativas ni sobre infraestructura publicada.

## Recuperación y despliegue

- Configurar `PASSWORD_RESET_KEY` como secreto estable de 32 bytes codificado en hexadecimal, separado por entorno, y comprobar que `usuarios.reset_token` pueda guardar el nuevo verificador sin truncarlo. El laboratorio ya dispone de esa columna como `text`. Sin clave habilitada o transporte, la solicitud se acepta con mensaje uniforme y no se emite un código. La prueba de correo entregó exclusivamente al buzón simulado.
- Los códigos antiguos quedan invalidados por el formato nuevo. Se conserva el contrato de seis dígitos y bcrypt. El código viaja al destinatario por correo, y el servidor conserva solamente el verificador HMAC, el vencimiento y los intentos. Queda pendiente la prueba completa del cliente y del transporte SMTP aislado configurado.
- `005_seguridad_sesiones_y_seguimiento.sql` se aplicó con autorización explícita solo en `alberdi_pruebas` en el bloque anterior. RLS está activo en las tres tablas. Se concedieron permisos al rol directo de laboratorio mediante el ajuste de sesión `alberdi.runtime_role`. La API `/api/seguridad` y ambos espacios Socket.IO usan el almacén de sesiones. La creación de operadores reales y las políticas de otro entorno quedan separadas.
- Las APK antiguas que no envían sesiones por HTTP y Socket.IO dejan de operar con las rutas protegidas. La persistencia nativa requiere una versión que incluya SecureStore. Los enlaces históricos por ID devuelven HTTP 410. Los nuevos usan el fragmento URL para evitar enviar el token en la ruta y entregan su proyección pública con encabezado de autorización.
