# Plan de mejoras de Radio Taxis Alberdi V2

Última actualización general · 2026-12-09

| Total | Pendientes | En desarrollo | Implementadas | Verificadas | Bloqueadas | Avance |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 54 | 13 | 21 | 19 | 0 | 1 | 35,19 % |

El avance se calcula como (IMPLEMENTADO + VERIFICADO) / total × 100. Cada tarea cuenta una sola vez. P0 corresponde a seguridad y condiciones previas al cambio. P1 corresponde a mejoras y validaciones de la versión. P2 corresponde a mejoras posteriores a los flujos críticos. Las dependencias indican qué tareas deben aportar su entregable antes de aceptar la tarea que depende de ellas.

## Alcance y seguimiento

- El proyecto actualiza Radio Taxis Alberdi. La reutilización para Remises Ovidio Lagos queda fuera de esta etapa.
- Se preservan identidad visual, funcionalidades, datos y relaciones, identificadores Android, continuidad de firma e infraestructura Supabase, GitHub y Render.
- Fuentes consolidadas · `DIAGNOSTICO_TECNICO.md`, `INFORME_SISTEMA_COMPLETO.md`, `AI_CONTEXT.md`, revisión estática del código y plan técnico previo. Cotejo documental completado el 2026-12-02. El diagnóstico analiza la copia para Remises Ovidio Lagos. Se incorporan los hallazgos transferibles a Alberdi. El cambio de marca, zona, paquetes y cuentas EAS y la infraestructura productiva propia de ROL quedan fuera de esta etapa.
- En esta línea base se registraron hallazgos y prestaciones documentadas. Las tareas describen mejoras o validaciones completas y comienzan como PENDIENTE. La presencia de un perfil AAB, pantallas o flujos existentes se registra como evidencia parcial.
- Estados permitidos: PENDIENTE, EN DESARROLLO, IMPLEMENTADO, VERIFICADO y BLOQUEADO. Al actualizar una tarea, registrar fecha y resultado de pruebas con evidencia reproducible. Para BLOQUEADO, registrar el impedimento y la condición para retomar. Actualizar también el resumen.
- Los archivos listados indican el alcance previsto. `*` incluye las variantes correspondientes, entre ellas las pantallas web donde existan.

## Primera tarea de implementación

**DEP-03 (P0)** fue el primer cambio de implementación: corta los destinos heredados y exige configuración explícita. El código y las comprobaciones aisladas están completos. BDD-01 retiró el DDL del arranque. SEG-01 conserva pendiente el inventario y la rotación autorizada. Ver [Configuración de entornos](CONFIGURACION_ENTORNOS.md) para los valores requeridos, la migración y el impacto en APK existentes.

## Próximo bloque de implementación

1. **Cerrar exposición inmediata de datos (P0).** Empezar por el campo de hash del alta de chofer en DAT-01, como cambio acotado que puede probarse en el laboratorio ya operativo. Continuar con AUT-01 para sesiones, autorización por rol y pertenencia al viaje en HTTP y Socket.IO, y con AUT-03 para recuperación. Mantener pendientes SEG-01 a SEG-03 y la protección de documentos, eventos y datos restantes de DAT-01. Completar DAT-02 con acceso público limitado.
2. **Persistir el viaje (P1).** Completar los prerrequisitos de BDD-02 y avanzar con VIA-01, VIA-02 y REC-01. Probar servidor, cierre, reconexión y WhatsApp en web y Android físico. Integrar PUSH-01 cuando las ofertas vigentes y las sesiones estén establecidas. Usar resultados del laboratorio como evidencia parcial, con los criterios completos todavía pendientes.
3. **Completar la experiencia de viaje.** Continuar con MAP-01, OPE-04 y TAR-02 y luego incorporar COB-01 y PUB-01. Mantener la planificación existente de APK, AAB y publicación en Google Play.

## Cobertura del cotejo

| Área | Tareas |
| --- | --- |
| Destinos heredados, secretos, transporte, cuentas y roles | DEP-03, SEG-01 a SEG-03, AUT-01 a AUT-03, BDD-04 |
| DNI y comprobantes, recuperación y seguimiento | AUT-03, DAT-01 a DAT-03, PAS-03 |
| Esquema reproducible, estados, ofertas y tiempos de espera | BDD-01 a BDD-04, VIA-01 a VIA-03, TAR-01 |
| Paneles desplegables, despacho telefónico, finanzas y paridad | OPE-01 a OPE-05, CHO-01, CHO-02, PAS-01 a PAS-03 |
| Mapas, rutas, estimación y cobro | MAP-01 a MAP-03, TAR-01, TAR-02 |
| Cobertura de Casilda y publicidad segmentada | COB-01, PUB-01 |
| Segundo plano, recuperación de viajes y aviso de llegada | VIA-02, REC-01, PUSH-01 |
| Runtime, CI, respaldo, despliegue y publicación | REN-01, REN-02, PRU-01 a PRU-04, DEP-01 a DEP-03, PLAY-01 a PLAY-03 |

## Historial de viajes

### HIS-01

- **Mejora** · Completar los historiales existentes de Chofer, Pasajero y Operador. Mostrar los viajes finalizados y cancelados de cada perfil, con los datos de recorrido disponibles, sin sumar cancelaciones a los cobros.
- **Prioridad** · P1
- **Estado actual** · IMPLEMENTADO
- **Archivos afectados** · backend/index.js, ResumenScreen de Chofer, MapScreen de Pasajero, Finances del operador y prueba de autorización.
- **Dependencias** · AUT-01, OPE-05 y DEP-04 para puesta en producción.
- **Criterios de aceptación** · El pasajero y el chofer consultan sus propios viajes y el operador usa los filtros existentes. Los registros cancelados conservan su estado y quedan fuera de los totales de cierre.
- **Pruebas necesarias** · Historial y permisos por perfil, viajes cancelados y finalizados, ausencia de cargos inventados, revisión web y Android.
- **Resultado de las pruebas** · Windows y PostgreSQL local. La prueba `node pruebas/pru-01/autorizacion.cjs --historial` comprobó los tres perfiles, aislamiento, monto nulo en la cancelación y liquidación intacta. Se validó la sintaxis de las cinco pantallas. Pendiente prueba física en producción. Se agregó filtro de pasajero por nombre o apellido, combinado con chofer y período en el servidor. El ensayo de historial comprobó coincidencia sin distinguir mayúsculas, ausencia de coincidencias, rechazo de parámetros duplicados y conservación de la liquidación. El panel compiló. El historial de Mis Ganancias se filtra por fecha de cierre de Casilda, con fecha de creación como respaldo para registros históricos. La API conserva el resultado anterior para clientes que omiten fechas. Ver pruebas locales de CHO-02.
- **Última actualización** · 2026-12-08

## Seguridad y protección de credenciales

### SEG-01

- **Mejora** · Retirar cadenas PostgreSQL embebidas, inventariar consumidores e historial autorizado y coordinar rotación y revocación. Gestionar secretos de ejecución fuera del repositorio.
- **Prioridad** · P0
- **Estado actual** · EN DESARROLLO
- **Archivos afectados** · backend/index.js, backend/config/, scripts de backend y migration.js, ambos app.json y app.config.js, pantallas de mapas, .gitignore de raíz y clientes, cuatro .env.example, CONFIGURACION_ENTORNOS.md
- **Dependencias** · PRU-01
- **Criterios de aceptación** · Cada servicio usa su configuración de entorno y las credenciales reemplazadas quedan revocadas.
- **Pruebas necesarias** · Escaneo local sin imprimir valores, arranque y conexión de cada consumidor en pruebas, revocación controlada.
- **Resultado de las pruebas** · Escaneo estático sin coincidencias para destinos Render, cadenas PostgreSQL o claves incrustadas de Maps en archivos operativos revisados, excluyendo ejemplos ficticios. Sintaxis de scripts validada. Pendientes inventario histórico autorizado, comprobaciones con los consumidores y rotación real.
- **Última actualización** · 2026-12-02

### SEG-02

- **Mejora** · Verificar certificados TLS de PostgreSQL, aplicar privilegio mínimo, acotar CORS HTTP y Socket.IO y sanear errores y registros.
- **Prioridad** · P0
- **Estado actual** · EN DESARROLLO
- **Archivos afectados** · backend/config/environment.js, backend/config/db.js, backend/index.js y backend/.env.example.
- **Dependencias** · PRU-01
- **Criterios de aceptación** · TLS verifica identidad. La cuenta de ejecución carece de permisos de migración. Orígenes y registros respetan la configuración aprobada.
- **Pruebas necesarias** · Certificado inválido, permisos de ejecución y migración, orígenes permitidos y rechazados, revisión de logs.
- **Resultado de las pruebas** · Windows y node-postgres local: producción conserva la verificación de certificado y una CA configurada, admite verify-full y rechaza modos inferiores. El perfil de laboratorio conservó su conexión a 127.0.0.1:55432. Falta verificar el certificado real de Supabase, cuenta de ejecución, CORS y registros de producción.
- **Última actualización** · 2026-12-04

### SEG-03

- **Mejora** · Sustituir contraseñas iniciales estáticas o predecibles por activación individual o credencial temporal de un solo uso. Revisar utilidades de alta y carga, y sanear datos de ejemplo cuya procedencia no esté comprobada.
- **Prioridad** · P0
- **Estado actual** · PENDIENTE
- **Archivos afectados** · backend/index.js, backend/setup_chofer.js, backend/seed_choferes.js, backend/insert_test_data.js, web-operador/src/pages/NewUser.jsx
- **Dependencias** · DEP-03, AUT-03
- **Criterios de aceptación** · Las altas y restablecimientos no comparten contraseñas y las cargas de prueba usan datos autorizados.
- **Pruebas necesarias** · Alta, restablecimiento, vencimiento, reuso y revisión estática de scripts sin mostrar valores.
- **Resultado de las pruebas** · Sin ejecutar.
- **Última actualización** · 2026-12-02

## Autenticación, sesiones y permisos

### AUT-01

- **Mejora** · Implementar sesiones revocables y autorización por rol y propiedad en HTTP y Socket.IO. Derivar identidad en el servidor y conservar cuentas, IDs y hashes bcrypt compatibles. Exigir sesión autenticada para operaciones protegidas y validar rol, pertenencia al viaje y alcance de cada evento Socket.IO.
- **Prioridad** · P0
- **Estado actual** · IMPLEMENTADO
- **Archivos afectados** · backend/index.js, web-operador/src/App.jsx, web-operador/src/pages/, pantallas de ambas apps
- **Dependencias** · PRU-01
- **Criterios de aceptación** · Pasajero, chofer, operador y administrador solo acceden a sus operaciones autorizadas. Cerrar sesión o revocar invalida el acceso. Las rutas protegidas y conexiones o eventos privados sin credenciales válidas se rechazan. Los enlaces públicos usan el contrato limitado de DAT-02.
- **Pruebas necesarias** · Matriz por rol y recurso, aislamiento entre cuentas, expiración, renovación y cierre de sesión. Web y Android · expiración, cierre y reconexión del socket con sesión válida o revocada. API · matriz de roles y pertenencia al viaje.
- **Resultado de las pruebas** · 50 comprobaciones HTTP y pruebas Socket.IO del canal principal con cuatro roles ficticios en PostgreSQL local. Se rechazaron sesiones ausentes, vencidas y revocadas, roles incorrectos, consultas y acciones de viaje ajeno y suplantación por socket. Los tres clientes web iniciaron sesión, consultaron rutas protegidas y conectaron Socket.IO en navegador. La sesión se conserva en memoria. Regresión del 2026-12-04 en Windows y PostgreSQL local: `node pruebas/pru-01/autorizacion.cjs` completó 151 comprobaciones HTTP, roles y autorización Socket.IO. El panel compiló con `npm.cmd run build -- --mode test`. Pendientes prueba Android física, persistencia segura AUT-02 y ensayo de actualización coordinada.
- **Última actualización** · 2026-12-04

### AUT-02

- **Mejora** · Mantener recordar usuario con almacenamiento seguro de la sesión y limpiar contraseñas históricas de AsyncStorage y del almacenamiento web donde corresponda. Prever nuevo inicio de sesión. En el panel, permitir la reapertura directa desde el perfil de navegador autorizado por el propietario tras un primer ingreso. Habilitar computadoras y tablets de los propietarios con un enlace privado de un solo uso por navegador y corregir el mensaje de acceso. Evitar que la comprobación de acceso quede esperando indefinidamente y ofrecer un reintento si falla el servicio. Permitir ingreso del operador con usuario y contraseña desde navegadores y dispositivos nuevos. Agregar enlaces privados reutilizables de propietario con vigencia hasta revocación y sin registro de dispositivo. Sustituir los enlaces privados por el acceso con la cuenta alberdi desde cualquier navegador y retirar su sección del panel. Mejorar la pantalla de ingreso con un diseño adaptable y el logo de Chofer.
- **Prioridad** · P0
- **Estado actual** · IMPLEMENTADO
- **Archivos afectados** · `backend/security-api.js`, módulos de sesión y bóveda, pantallas de ingreso y cierre, manifiestos y lockfiles de ambas apps, `backend/index.js`, `backend/session-store.js` y `web-operador/src/`
- **Dependencias** · AUT-01
- **Criterios de aceptación** · La actualización conserva datos funcionales, elimina la contraseña recordada y restaura la sesión según la política. El panel requiere autorización inicial por navegador y revoca el acceso recordado al cerrar sesión. Tras usar el enlace, la URL habitual vuelve a abrir el panel desde el mismo perfil sin pedir correo ni contraseña durante la vigencia de la autorización. Un navegador nuevo puede ingresar con una cuenta activa y los perfiles previamente autorizados conservan el ingreso directo. Cada enlace inicia sesión de administrador desde su fragmento, que se elimina de la URL. Solo el hash persistente se guarda en sesiones. Revocar un enlace invalida sus sesiones y desconecta sus sockets. Un rechazo de credenciales muestra un error visible y accesible que distingue el rechazo de los problemas de conexión.
- **Pruebas necesarias** · Actualizar desde versiones instaladas con recordar usuario activado, reiniciar y cerrar sesión. En el panel, comprobar recarga, reapertura, origen ajeno, vencimiento y revocación. Comprobar canje individual, rechazo del segundo uso y reapertura en Chrome de computadora y tablet Android. Probar credenciales válidas e inválidas, límite de intentos y reapertura en escritorio y tablet. Probar canje reiterado, revocación selectiva y reconexión por HTTP y Socket.IO, con navegadores nuevos y sin cookies.
- **Resultado de las pruebas** · Expo 58.0.25 admite SecureStore 58.0.3, instalado de forma exacta. Pasaron restauración y cierre en bóveda simulada tras recargar módulo, rechazo y limpieza de sesión revocada, validación HTTP del perfil y reconexión autenticada. Los tres clientes web pasaron login y Socket.IO con memoria. El cierre del chofer mantuvo el viaje en curso. Pendientes Keystore, reinicio físico y actualización Android. El panel admite autorización explícita por 30 días mediante cookie Secure, HttpOnly y particionada. En Windows y PostgreSQL de laboratorio pasaron 153 comprobaciones HTTP y Socket.IO, incluyendo restauración, rechazo desde otro origen, rechazo de la cookie como credencial Bearer y revocación. Pendiente comprobar reapertura en el navegador de cada propietario con los orígenes HTTPS de producción. El 2026-12-05 se retiró el formulario de ingreso. Un enlace privado de un solo uso autoriza el perfil de Chrome mediante la cookie segura existente. Se conservan el control de rol y la URL habitual. Build del panel satisfactorio. Pendiente validación en producción. Producción 2026-12-05. Se autorizó el perfil Chrome del propietario con el enlace de un solo uso y se comprobó la reapertura directa tras recargar la URL habitual. El backend rechazó con HTTP 401 el padrón y las finanzas sin sesión. Pendientes las comprobaciones físicas de autenticación Android. El 2026-12-07 se corrigieron los mensajes en App.jsx. En Windows, Vite compiló con --configLoader native tras spawn EPERM del cargador por defecto. Se confirmó el texto final en el bundle. Publicado el texto corregido. Pendientes cantidad de invitaciones y permiso para registrar únicamente esas sesiones en Supabase. Render desplegó e162274 para Operador. Sigue pendiente la cantidad de invitaciones y la autorización de sus registros de sesión. El 2026-12-08 el panel quedó esperando en producción. Respondieron HTTP 200 el panel y la portada del backend. Se agregó un plazo de 20 segundos por solicitud y un botón de reintento, con compilación Vite satisfactoria. Se agregó localmente el formulario que reutiliza la API de sesiones y el reconocimiento del navegador. Compilación Vite satisfactoria en Windows. Se publicó 6caa982 en GitHub main y se verificó por HTTPS que la URL de Render devolvió HTTP 200 y publicó los controles Entrar al panel y Reintentar. Se habilitó un formulario local protegido para preparar la contraseña nueva. Pendientes alta del usuario y prueba de ingreso en producción. En Windows con PostgreSQL 19 temporal, pasaron canje repetido, revocación individual, aislamiento de dos enlaces y compatibilidad de sesiones anteriores. La compilación Vite local pasó. Sin cambios de esquema ni de APK. El backend 0f69f21 quedó Live en Render. Desde la sesión administrativa existente se verificó en el panel productivo la sección Enlaces privados del operador y el botón Crear enlace privado. Se emitieron dos enlaces de propietario sin vencimiento en producción con la sesión administrativa. El panel mostró dos filas nuevas y dos botones Copiar enlace. Las credenciales quedaron en la pestaña de emisión sin registrarse en el plan ni en el chat. Pendiente probar el canje de los enlaces entregados en un navegador nuevo. Se retiró localmente el canje y la gestión de enlaces reutilizables. El 2026-12-08 se creó alberdi con rol administrador en Supabase y se comprobó que la cuenta esté activa y que el verificador coincida. El usuario confirmó el ingreso con alberdi en Chrome incógnito. Se revocaron los tres enlaces reutilizables activos en Supabase y se verificó que quedaron cero. Render publicó el backend 5bd1d5d y el bundle público del panel conserva el formulario de ingreso y omite el canje y la sección de enlaces. Se conservaron los archivos Android. Compilación local Vite satisfactoria. SHA-256 confirmó que el logo publicado en el paquete web coincide con el de Chofer. Un ensayo con API simulada confirmó 401, 429, 503 y 201. Publicado en Render desde 42cb8d4. La URL pública respondió HTTP 200 y sirvió la hoja de estilos nueva y el código del aviso. El SHA-256 del logo servido coincide con el de Chofer. Pendiente revisión visual en dispositivos físicos.
- **Última actualización** · 2026-12-08

### AUT-03

- **Mejora** · Reforzar recuperación de contraseña con generación criptográfica, persistencia del verificador en forma no reversible, vencimiento, consumo único y límites de intentos. Revisar límites de acceso y registro.
- **Prioridad** · P0
- **Estado actual** · IMPLEMENTADO
- **Archivos afectados** · `backend/index.js`, `backend/password-recovery.js`, `backend/.env.example` y pantalla `ForgotPasswordScreen.js` de pasajero.
- **Dependencias** · PRU-01
- **Criterios de aceptación** · El código vence, se usa una vez y la respuesta evita divulgar si existe una cuenta. El código jamás aparece en respuestas ni registros, incluso si falla el correo.
- **Pruebas necesarias** · Correo aislado, códigos vencidos o usados, reinicio del backend y límites de intentos.
- **Resultado de las pruebas** · HTTP y PostgreSQL local con reloj controlado y entrega en memoria: respuesta uniforme, ausencia de código en HTTP, vencimiento, consumo único concurrente, rechazo de reuso y bloqueo después de cinco intentos. Pendiente probar SMTP aislado y el recorrido del cliente. Hace falta configurar PASSWORD_RESET_KEY y comprobar longitud de reset_token en otros entornos.
- **Última actualización** · 2026-12-03

### AUT-04

- **Mejora** · Agregar visibilidad reversible de contraseñas, ajuste al teclado, desplazamiento y errores visibles en los formularios existentes de Chofer y Pasajero, en Android y web. Incluir el cambio en las próximas APK release online.
- **Prioridad** · P1
- **Estado actual** · IMPLEMENTADO
- **Archivos afectados** · Los dos app.json y src/AuthForm.js, los dos LoginScreen.js y RegisterScreen.js, ForgotPasswordScreen.js y ResetPasswordScreen.js de Pasajero.
- **Dependencias** · AUT-01, AUT-03 y PLAY-01. PIL-01 requiere incorporar el cambio antes de emitir las APK del piloto.
- **Criterios de aceptación** · Contraseñas ocultas al abrir, control accesible por campo y valor intacto al alternar. Formulario desplazable, foco visible, teclado descartable al tocar fuera y acciones y errores alcanzables en pantallas pequeñas. Mantener estilos, sesiones, contratos de autenticación y flujo de claves de Chofer gestionado por el operador.
- **Pruebas necesarias** · Chrome local a tamaño móvil y de escritorio, exportación Android con Hermes y prueba Android física de teclado, foco, desplazamiento y errores en ambas APK release online.
- **Resultado de las pruebas** · Windows, Chrome local a 320 × 450 y 1100 × 740: se comprobó en ambos inicios de sesión y en registro y cambio de Pasajero el ocultamiento inicial, la alternancia conservando valor y foco y las validaciones visibles. La transición de recuperación a cambio usó una respuesta simulada y no envió correo. Expo exportó ambos bundles Android con Hermes. Pendientes la comprobación interactiva en Android físico y la compilación release online de PIL-01.
- **Última actualización** · 2026-12-04

## Protección de datos personales

### DAT-01

- **Mejora** · Restringir eventos por rol y viaje. Minimizar DNI, ubicación, identidad y datos de pago en eventos, respuestas y logs. Restringir documentos, fotos y comprobantes de Supabase Storage, incluido el bucket de DNI documentado. Excluir el hash del alta de choferes y revisar altas y ediciones para omitir secretos y documentación innecesaria.
- **Prioridad** · P0
- **Estado actual** · IMPLEMENTADO
- **Archivos afectados** · backend/index.js, backend/schema.sql, pantallas de ambas apps, web-operador/src/
- **Dependencias** · AUT-01, BDD-01
- **Criterios de aceptación** · La documentación y comprobantes quedan disponibles para los roles autorizados, con acceso temporal donde corresponda. GPS de flota y datos de viaje se entregan solo a sus destinatarios autorizados. El alta y la edición conservan la operación y no devuelven claves, hashes ni documentación innecesaria.
- **Pruebas necesarias** · Acceso directo y vencido a archivos, verificación de roles, aislamiento de eventos y revisión de campos devueltos. API · regresión del alta y la edición con datos sintéticos y comprobación de campos sensibles en respuestas, eventos y logs.
- **Resultado de las pruebas** · Laboratorio: respuestas de alta y sesión sin hashes, listado de flota sin documentos, documentos accesibles para el equipo y comprobante disponible solo para participantes o equipo. El comprobante se excluye de eventos y listados generales. El pasajero ajeno no recibió ofertas, movimientos de viaje ni eventos de comprobante. Pendiente migración de adjuntos con acceso temporal en DAT-03 y regresión nativa. La recuperación autenticada del viaje ya omite el contenido del comprobante y conserva su estado. La regresión local confirmó acceso y aislamiento.
- **Última actualización** · 2026-12-04

### DAT-02

- **Mejora** · Mantener Compartir Viaje por WhatsApp con enlace revocable y con vencimiento, independiente del acceso autenticado del pasajero. Retirar el seguimiento público por ID y limitar los datos compartidos. Vincular cada enlace a un viaje, revocarlo o finalizar la entrega de ubicación al completar o cancelar, y mantener intacto el viaje del pasajero al compartir (VIA-02 y REC-01). MAP-01 cubre la visualización.
- **Prioridad** · P0
- **Estado actual** · IMPLEMENTADO
- **Archivos afectados** · backend/index.js, web-operador/src/pages/PublicTracking.jsx, app-pasajero/src/screens/MapScreen*.js
- **Dependencias** · AUT-01, DAT-01
- **Criterios de aceptación** · Una persona sin app puede seguir el viaje autorizado mientras el enlace esté vigente. Los enlaces históricos por ID dejan de dar acceso público. El enlace válido solo muestra el viaje autorizado y sus datos mínimos, sin acceso al GPS al vencer, revocarse, finalizar o cancelar.
- **Pruebas necesarias** · Enlace vigente, expirado y revocado, viaje finalizado y clientes anteriores que consumen seguimiento por ID. Web móvil y escritorio · enlace válido, vencido, revocado, cancelado y finalizado. Android · compartir por WhatsApp y volver al viaje activo.
- **Resultado de las pruebas** · Regresión HTTP y Socket.IO. Se agregó ruta por etapa y retorno al taxi. HTTP confirmó vigencia, cierre, GPS fresco y respuesta sin datos personales. Pendientes revisión visual y Android. Ver pruebas/pru-01/RUTAS.md. La página pública prioriza el punto aproximado de encuentro y encuadra el taxi durante la aproximación. Durante el traslado sigue la posición vigente del taxi y deja de consultar ante cierre. Verificación puntual de aproximación, destino y cierre con proveedor simulado. Pendiente recorrido visual en producción.
- **Última actualización** · 2026-12-04

### DAT-03

- **Mejora** · Inventariar fotos de DNI y comprobantes guardados en base64 y referencias históricas. Moverlos por etapas a almacenamiento privado con acceso temporal autorizado, delimitando tipos y tamaños.
- **Prioridad** · P0
- **Estado actual** · EN DESARROLLO
- **Archivos afectados** · `backend/index.js`, `backend/operational-access.js`, `backend/private-attachments.js`, consumidores de adjuntos en chofer y panel
- **Dependencias** · DAT-01, BDD-02
- **Criterios de aceptación** · Se preserva la lectura autorizada durante la transición. Las respuestas y eventos dejan de trasladar documentos completos y archivos fuera de política.
- **Pruebas necesarias** · Validar registros históricos sin foto, con base64 y con referencia, exportación de respaldo, adjuntos inválidos y reversión.
- **Resultado de las pruebas** · Proveedor local privado y lecturas explícitas con concesiones de 90 segundos vinculadas a sesión. Pasaron acceso autorizado, rechazo de sesión ajena, caducidad controlada y validación de formato y tamaño. Regresión integral de 60 comprobaciones HTTP y Socket.IO. Base64 histórico válido legible. Pendientes inventario de referencias remotas, importación con reversión y futuro adaptador Supabase. Sin DDL aplicado. El alta de pasajeros valida la foto con decodeImage y la guarda en la columna histórica dentro del mismo INSERT. Se conserva el formato base64 de PostgreSQL hasta disponer del proveedor privado. La regresión local del alta está documentada en PAS-01.
- **Última actualización** · 2026-12-07

## Base de datos Supabase y migraciones

### BDD-01

- **Mejora** · Inventariar esquema efectivo, tablas, relaciones, estados, políticas y buckets de Supabase. Reemplazar DDL de arranque por migraciones explícitas y versionadas con permisos separados.
- **Prioridad** · P0
- **Estado actual** · IMPLEMENTADO
- **Archivos afectados** · backend/index.js, backend/config/db.js, backend/migrations/001_ddl_extraido_del_arranque.sql, scripts auxiliares, CONFIGURACION_ENTORNOS.md
- **Dependencias** · PRU-01
- **Criterios de aceptación** · El arranque ordinario no cambia el esquema. Cada migración tiene orden, precondiciones y verificación.
- **Pruebas necesarias** · Levantar desde un respaldo de pruebas y desde el esquema base. Repetir la validación y comparar inventarios.
- **Resultado de las pruebas** · Extracción estática de 14 ALTER TABLE y un CREATE TABLE. El arranque simulado emitió solo el UPDATE operativo de presencia y ningún DDL. Pendientes inventario de esquema, permisos y ensayo de migración en una copia con datos, con autorización.
- **Última actualización** · 2026-12-02

### BDD-02

- **Mejora** · Diseñar migraciones aditivas con campos opcionales, relleno por lotes y compatibilidad de lecturas y escrituras. Preservar IDs, pasajeros, choferes, viajes, tarifas e importes históricos.
- **Prioridad** · P0
- **Estado actual** · PENDIENTE
- **Archivos afectados** · backend/schema.sql, backend/index.js, scripts de migración
- **Dependencias** · BDD-01, PRU-02
- **Criterios de aceptación** · Las versiones previstas operan durante la ventana compatible y los datos existentes mantienen relaciones y totales.
- **Pruebas necesarias** · Ensayar migración, interrupción y reanudación, verificación de registros históricos y reversión sin perder operaciones nuevas.
- **Resultado de las pruebas** · Sin ejecutar.
- **Última actualización** · 2026-12-02

### BDD-03

- **Mejora** · Unificar el esquema reproducible: columnas de registro y login, nombre y FK de destinos fijos, tipos y relaciones de calificaciones, unicidad por viaje, índices y estados válidos. Inventariar y reconciliar duplicados, huérfanos y variantes antes de aplicar restricciones.
- **Prioridad** · P0
- **Estado actual** · EN DESARROLLO
- **Archivos afectados** · `backend/migrations/`, `CONFIGURACION_ENTORNOS.md`, `pruebas/pru-01/GUIA.md` y este plan. Revisados sin cambios el esquema histórico, el backend y los scripts auxiliares.
- **Dependencias** · BDD-02
- **Criterios de aceptación** · Una base vacía soporta los flujos y la base histórica conserva sus referencias y agregados. Los registros conflictivos se revisan antes de imponer restricciones.
- **Pruebas necesarias** · Construcción limpia y actualización desde copias con ambos nombres de destino, FKs faltantes y calificaciones duplicadas.
- **Resultado de las pruebas** · PostgreSQL 19.0 aislado: 000–004 sobre base nueva, 001–004 sobre dos variantes sintéticas y rollback de 002 ante divergencia. El rol de ejecución aceptó 74 consultas sin permiso CREATE. Pasaron 18 comprobaciones HTTP de registro, acceso, choferes, tarifas, viaje, seguimiento e historial/finanzas. El cierre persistió monto 5300, comisión 795 y espera 300. Pendientes recuperación, validación explícita de FK ante huérfanos, decisión sobre calificaciones y ensayo en Supabase de pruebas. [Guía y evidencia](backend/migrations/README.md). Respaldo real de producción PostgreSQL 17.6: pg_restore confirmó integer en choferes.id, usuarios.id, viajes.id, tarifas.id y destinos_fijos.id y en las referencias de viajes. Las FK uuid de 005, 006 y 010 no son compatibles. Pendiente adaptar y ensayar la ruta de migración que preserve los identificadores y las credenciales anteriores.
- **Última actualización** · 2026-12-04

### BDD-04

- **Mejora** · Versionar roles, grants y políticas RLS y de Storage donde apliquen. Verificar el rol real de conexión y cualquier bypass para evitar presupuestos sobre la protección alojada.
- **Prioridad** · P0
- **Estado actual** · PENDIENTE
- **Archivos afectados** · backend/schema.sql, backend/config/db.js, migraciones versionadas previstas
- **Dependencias** · BDD-01, SEG-02
- **Criterios de aceptación** · La matriz documenta acceso directo, acceso del backend y permisos de migración. La protección de DNI y comprobantes se verifica con los roles efectivos.
- **Pruebas necesarias** · Pruebas por rol, acceso permitido y denegado, bypass y políticas de Storage en entorno aislado.
- **Resultado de las pruebas** · Sin ejecutar.
- **Última actualización** · 2026-12-02

## Aplicación del chofer

### CHO-01

- **Mejora** · Validar turno, disponibilidad, aviso sonoro y visual, datos de oferta, aceptación y rechazo, guiado, aviso de llegada y confirmación visual de DNI para tarifa de jubilado. Conservar marca Alberdi. Mostrar la dirección de destino desde la aceptación y permitir aceptar o rechazar únicamente ofertas vigentes conforme a VIA-01.
- **Prioridad** · P1
- **Estado actual** · EN DESARROLLO
- **Archivos afectados** · app-chofer/src/screens/MainScreen*.js, app-chofer/src/utils/guidedNavigation.js, app-chofer/assets/, backend/index.js
- **Dependencias** · AUT-01, VIA-01, MAP-01
- **Criterios de aceptación** · Los choferes reciben las ofertas correspondientes y completan el flujo, incluida confirmación para jubilados y aviso de llegada. El destino aparece al aceptar. Oferta vencida, retirada o ya adjudicada queda inhabilitada y el chofer ve el estado confirmado.
- **Pruebas necesarias** · Regresión en Android y web, cambio de turno, oferta rechazada y viaje de jubilado. Web · ofertas y destino tras aceptar. Android · aceptar o rechazar desde la app, incluso tras volver de una notificación.
- **Resultado de las pruebas** · 009 aplicada con respaldo previo. La llegada requiere chofer asignado y GPS reciente. Punto alternativo e idempotencia comprobados en HTTP y Socket.IO. Pendientes casos en Android físico. Ver pruebas/pru-01/RUTAS.md.
- **Última actualización** · 2026-12-03

### CHO-02

- **Mejora** · Validar espera y ticket desglosado, pagos en efectivo o transferencia, aviso interurbano, visualización, aprobación y rechazo de comprobantes, resumen de turno y calificaciones. Mostrar en Mis Ganancias el acumulado del día de Casilda por defecto y permitir consultar un período con fechas Desde y Hasta.
- **Prioridad** · P1
- **Estado actual** · EN DESARROLLO
- **Archivos afectados** · app-chofer/src/screens/MainScreen*.js, app-chofer/src/screens/ResumenScreen*.js, backend/index.js
- **Dependencias** · DAT-01, TAR-01, VIA-01
- **Criterios de aceptación** · El resumen concilia viajes, recaudación, medios de pago y reputación. El comprobante se revisa antes de la salida cuando corresponda. El historial, la recaudación, la comisión y la ganancia neta corresponden al mismo rango. Las dos fechas son inclusivas y las cancelaciones no suman dinero.
- **Pruebas necesarias** · Viaje urbano e interurbano, espera, comprobante rechazado y aprobado, efectivo y cierre de turno. Probar cortes de medianoche de Casilda, períodos sin viajes, fechas invertidas y viajes históricos sin hora de cierre. Validar uso del filtro en web y en Android físico.
- **Resultado de las pruebas** · Sin ejecutar. En Windows y PostgreSQL 19 temporal, la ruta de Chofer pasó pruebas de límites del día, rango inclusivo, historial de cierres sin hora, cancelaciones y compatibilidad con clientes anteriores. Metro exportó web y Android sin bytecode para prueba local. Se compiló y firmó Chofer versionCode 5 sin EAS. Se verificaron el nombre de paquete, la coincidencia de certificado con la APK distribuida y el filtro dentro del bundle. Se publicó el backend 0566ca7 en GitHub main y el portal público de Render respondió HTTP 200. Se reemplazó VERSION_ONLINE/Alberdi_Chofer.apk por la versión 5, se verificó el paquete y la copia por SHA-256 y se conservó un respaldo de la versión 4. Pendientes verificar la revisión activa en Render y probar el filtro en Android físico.
- **Última actualización** · 2026-12-08

## Aplicación del pasajero

### PAS-01

- **Mejora** · Validar registro y foto del DNI, acceso y recuperación, GPS, búsqueda de destinos, estimación, pedido al móvil disponible, datos del chofer y vehículo, ETA, seguimiento y calificación. Conservar marca Alberdi. Corregir el botón «Abrir mapa» superior izquierdo que muestra «No disponible» y exponer en el flujo de pedido la ruta, distancia, duración e importe antes de confirmar (MAP-01 y TAR-02).
- **Prioridad** · P1
- **Estado actual** · EN DESARROLLO
- **Archivos afectados** · app-pasajero/src/screens/, app-pasajero/assets/, backend/index.js
- **Dependencias** · AUT-01, AUT-03, DAT-02, MAP-01, TAR-01, VIA-01
- **Criterios de aceptación** · Se conserva el recorrido de registro a calificación, con ubicación y datos de asignación visibles según permisos. «Abrir mapa» abre la vista correspondiente con contexto del pedido o viaje. Cuando falte un requisito real, el mensaje identifica la causa y cómo continuar.
- **Pruebas necesarias** · Android y web con GPS concedido o denegado, pedido, cancelación, seguimiento compartido y calificación. Web y Android · abrir mapa antes de pedir y durante un viaje, con y sin permiso GPS.
- **Resultado de las pruebas** · Chrome comprobó que Abrir mapa solicita el enlace de ruta con coordenadas de origen y destino. Apertura externa interceptada, pendiente validar navegación real y Android. Ver pruebas/pru-01/VIAJES.md y PUSH.md. Incidencia del 2026-12-07: el registro con DNI devolvía HTTP 503 «Almacenamiento no configurado» fuera del laboratorio. Se corrigió el backend para validar la foto y guardarla con el alta en PostgreSQL, sin cambiar la API, las APK ni el esquema. En Windows con Node 24 y dependencias simuladas, el handler pasó cuatro casos: PNG válida guardada sin devolverla al cliente, alta sin foto, imagen inválida y DNI o correo duplicado. Pasó node --check backend/index.js. El 2026-12-07 se confirmó la cuenta autorizada en GitHub y Render, se publicó eddd57b en main y se revisó el diff de backend/index.js. Render inició el despliegue automático dep-dcba5uks728c739sup0g. Render marcó eddd57b como Live y como último commit desplegado correctamente. Se comprobó que el portal público cargó por HTTPS tras la activación. Pendiente probar el alta con foto desde Android con datos reales de un pasajero que deba registrarse.
- **Última actualización** · 2026-12-07

### PAS-02

- **Mejora** · Validar viajes interurbanos, copia de alias o CBU, envío de comprobante, estados de revisión y aprobación, y alternativa en efectivo.
- **Prioridad** · P1
- **Estado actual** · EN DESARROLLO
- **Archivos afectados** · app-pasajero/src/screens/MapScreen*.js, backend/index.js
- **Dependencias** · DAT-01, TAR-01, VIA-01
- **Criterios de aceptación** · El pasajero distingue cada estado de pago y puede completar el viaje con el medio elegido.
- **Pruebas necesarias** · Casilda y localidad vecina, efectivo, transferencia, subida interrumpida y comprobante rechazado.
- **Resultado de las pruebas** · Transferencia y efectivo se conservan al recuperar el viaje. La API local pasó envío, rechazo, reenvío y aprobación. Pendientes el recorrido completo y la reconexión en equipos físicos.
- **Última actualización** · 2026-12-04

### PAS-03

- **Mejora** · Verificar y corregir la paridad de pagos web y móvil: la variante web deriva el comprobante al operador por WhatsApp en el flujo revisado y la nativa lo adjunta. Acordar el comportamiento web y mantener validación manual y alternativa en efectivo.
- **Prioridad** · P1
- **Estado actual** · IMPLEMENTADO
- **Archivos afectados** · app-pasajero/src/screens/MapScreen.js y MapScreen.web.js, backend/index.js, pantallas MainScreen*
- **Dependencias** · PAS-02, DAT-03
- **Criterios de aceptación** · Ambas variantes permiten completar el pago previsto, con estado comprensible y diferencias documentadas. La validación manual queda asociada al viaje.
- **Pruebas necesarias** · Pago anticipado de punta a punta en web y móvil, rechazo, reenvío, efectivo y pérdida de red.
- **Resultado de las pruebas** · Pasajero web usa el mismo endpoint y la revisión del viaje que Android, con alternativa en efectivo. Windows y PostgreSQL local: 165 comprobaciones HTTP y Socket.IO, incluidas carga, rechazo, reenvío, aprobación, protección ante reemplazo y recuperación del estado. Expo exportó Chofer y Pasajero web con sus cambios de comprobantes. Pendiente recorrido interactivo y físico.
- **Última actualización** · 2026-12-04

### COB-01

- **Mejora** · Ampliar de 40 a 100 km el radio geográfico máximo de solicitudes alrededor de Casilda y permitir que un administrador lo configure mediante la API. Aplicar el límite en el backend. Conservar tarifas y pagos interurbanos. Mantener separados el radio de cobertura, la distancia por carretera y el radio de búsqueda de choferes.
- **Prioridad** · P1
- **Estado actual** · IMPLEMENTADO
- **Archivos afectados** · backend/index.js, backend/migrations/, web-operador/src/pages/Configuration.jsx y pantallas MapScreen de pasajero
- **Dependencias** · AUT-01, BDD-02, OPE-02
- **Criterios de aceptación** · El límite inicial es 100 km y puede cambiarlo un rol autorizado. La API admite solicitudes dentro y en el límite y rechaza las de fuera. El cambio de cobertura no modifica búsqueda de choferes, ruta ni reglas de tarifa o pago.
- **Pruebas necesarias** · API · 40 km, justo por debajo de 100 km, exactamente 100 km y justo por encima. Web · comprobar que Configuración omita el formulario de cobertura. API · configuración y permisos. Android y web pasajero · mensajes de cobertura y regresión interurbana con ruta vial distinta de la distancia geográfica.
- **Resultado de las pruebas** · 011 aplicada. La configuración cambió por administrador, persistió tras reiniciar y el backend rechazó coordenadas inválidas, fuera de radio y destinos fijos sin coordenadas verificadas. Pendiente validación de interfaz en Android. Ver pruebas/pru-01/MIGRACIONES-010-012.md. El 2026-12-08 se retiró el formulario de Configuración a pedido del usuario. Compilación local Vite en Windows satisfactoria. Pendiente publicación autorizada.
- **Última actualización** · 2026-12-08

## Panel del operador

### OPE-01

- **Mejora** · Preservar despacho telefónico automático y manual, control de estado, monitoreo y cierre manual. Validar altas y fichas de chofer, vehículo, documentos, vencimientos y suspensión.
- **Prioridad** · P1
- **Estado actual** · EN DESARROLLO
- **Archivos afectados** · web-operador/src/App.jsx, web-operador/src/pages/Drivers.jsx, web-operador/src/pages/NewUser.jsx, backend/index.js
- **Dependencias** · AUT-01, DAT-01, VIA-01, MAP-01
- **Criterios de aceptación** · La base puede operar el despacho y la flota. El panel distingue disponibilidad, viajes y desconexión. Los móviles suspendidos quedan fuera de asignación.
- **Pruebas necesarias** · Turnos, estados manuales, cierre manual, vencimientos al día y próximos a vencer, suspensión y permisos.
- **Resultado de las pruebas** · Despacho telefónico con prueba local documentada en OPE-03. Pendiente validar desde la computadora de la base, ficha, vencimientos y suspensión en el recorrido completo.
- **Última actualización** · 2026-12-04

### OPE-02

- **Mejora** · Preservar configuración de tarifas y destinos fijos, caja, filtros por chofer, comisiones, medios de pago y auditoría de comprobantes. Mantener períodos diario, semanal con corte dominical, quincenal, mensual e histórico.
- **Prioridad** · P1
- **Estado actual** · EN DESARROLLO
- **Archivos afectados** · web-operador/src/pages/Configuration.jsx, web-operador/src/pages/Finances.jsx, backend/index.js
- **Dependencias** · AUT-01, DAT-01, TAR-01
- **Criterios de aceptación** · Los reportes concilian con viajes históricos y nuevos. Las tarifas y destinos pueden configurarse por los roles habilitados.
- **Pruebas necesarias** · Límites semanal y quincenal, cambio de mes, filtros, totales, transferencia y acceso a comprobantes.
- **Resultado de las pruebas** · Los filtros y liquidaciones del panel se calcularon sobre el período completo. Ver OPE-05. Pendiente conciliación desde el panel real y revisión de configuración de tarifas.
- **Última actualización** · 2026-12-04

### OPE-03

- **Mejora** · Verificar y completar alta, despacho automático y asignación manual de pedidos telefónicos. El cambio de estado con origen base_telefonica cubre solo parte del flujo documentado. Rediseñar el formulario de pedidos telefónicos y ofrecer sugerencias de calles y alturas de Casilda en Origen y Destino.
- **Prioridad** · P1
- **Estado actual** · IMPLEMENTADO
- **Archivos afectados** · web-operador/src/App.jsx, web-operador/src/pages/PhoneDispatch.jsx, backend/index.js, backend/phone-dispatch.js, backend/migrations/014_despacho_telefonico.sql
- **Dependencias** · AUT-01, VIA-01
- **Criterios de aceptación** · Un operador autorizado carga y asigna el pedido con trazabilidad para consulta y cierre. Las sugerencias se pueden elegir con teclado o puntero y la selección conserva las coordenadas del catálogo. Sigue disponible la geocodificación manual.
- **Pruebas necesarias** · Pedido telefónico con móvil disponible, suspensión, reasignación, cierre manual y conciliación. Probar selección de origen y destino con teclado, puntero y pantalla táctil, así como la entrada manual y el catálogo sin resultados.
- **Resultado de las pruebas** · El panel compiló en modo test y el servidor local entregó el rótulo «Marcar ocupado por llamada». El control existente cambia la disponibilidad del móvil. Falta crear, asignar, recuperar y cerrar un pedido telefónico con registro persistente y auditoría. Migración aditiva 014. PostgreSQL local y API: alta automática y manual, idempotencia, rechazo, reasignación, cierre con importe real, cancelación y auditoría. Compiló el panel. Pendientes aplicación en Supabase y recorrido físico. Vite compiló el panel en Windows. El buscador local priorizó Casilda, devolvió las coordenadas al consultar el identificador seleccionado y rechazó el acceso sin sesión. Se publicó f9ba3ff. Render respondió HTTP 200 y sirvió el código para sugerencias y detalles de direcciones. Pendientes revisión visual e interacción con el formulario en dispositivos.
- **Última actualización** · 2026-12-08

### OPE-04

- **Mejora** · Inventariar y ajustar los paneles desplegables y plegables que afectan mapa y operación. Revisar menú lateral, ficha de móvil, filtros y formularios del operador, selector de destinos y paneles de viaje de las apps y el seguimiento. Conservar logo, colores y modo oscuro del chofer. Implementar panel inferior colapsable y expandible en chofer y pasajero. Priorizar el mapa, adaptar cámara y márgenes al área visible y mantener accesibles los controles esenciales. Ocultar por completo el panel inferior de Chofer y Pasajero y dejar un botón para expandirlo. En Pasajero el botón de compartir el viaje por WhatsApp queda dentro del panel.
- **Prioridad** · P1
- **Estado actual** · EN DESARROLLO
- **Archivos afectados** · web-operador/src/App.jsx, web-operador/src/App.css, web-operador/src/pages/, pantallas MainScreen* y MapScreen*
- **Dependencias** · Ninguna
- **Criterios de aceptación** · Los controles abren y cierran sin tapar acciones críticas ni perder la selección. Los estados y foco son legibles y previsibles. En ambos estados del panel, la cámara encuadra los elementos relevantes del viaje en el espacio libre. Los controles, marcadores y ruta no quedan tapados. Al ocultar el panel solo permanece el botón para expandirlo. Reabrirlo conserva el estado del viaje y restituye las acciones.
- **Pruebas necesarias** · Pantallas chicas y grandes, teclado en web, pantalla táctil, scroll, rotación, mapa y actualizaciones durante un viaje. Web móvil y escritorio · tamaños y redimensionamiento. Android · rotación, gestos, teclado e insets durante cada etapa del viaje. En un viaje activo, comprobar que WhatsApp, cancelación y controles reaparecen al expandir y que el mapa aprovecha el espacio libre.
- **Resultado de las pruebas** · Los paneles de ambas apps redujeron y expandieron en Chrome a 390 y 900 px. Se conservó el viaje y su destino. Pendientes cámara y rutas con mapas reales, teclado y Android. Ver pruebas/pru-01/VIAJES.md y PUSH.md. En Windows con Node 24 y Metro se exportaron ambas apps para web y Android en un perfil local. Android se exportó como JavaScript de prueba porque Hermes devolvió spawn EPERM al generar bytecode. Babel verificó en las cuatro pantallas la jerarquía de los controles de apertura y cierre y la ubicación del botón de WhatsApp dentro del panel del pasajero. Pendientes prueba visual, teclado, gestos y Android físico. El código está en GitHub main y se comprobó por HTTPS el nuevo panel en los bundles de ambas apps web. Las APK firmadas Chofer 4 y Pasajero 5 en VERSION_ONLINE contienen Ocultar panel y Expandir panel, y Pasajero contiene la acción de WhatsApp. Se ajustó el aspecto del formulario de despacho telefónico con diseño de una columna en pantallas chicas. Compiló en Windows. Render sirvió los estilos del formulario tras publicar f9ba3ff. Pendiente revisión visual en dispositivos.
- **Última actualización** · 2026-12-08

### OPE-05

- **Mejora** · Filtrar finanzas por fecha y chofer en el servidor, agregar totales sobre el período completo y paginar el detalle. Corregir el recorte actual de 500 viajes.
- **Prioridad** · P1
- **Estado actual** · IMPLEMENTADO
- **Archivos afectados** · backend/index.js, backend/schema.sql, web-operador/src/pages/Finances.jsx, pantallas ResumenScreen*
- **Dependencias** · AUT-01, BDD-02, OPE-02
- **Criterios de aceptación** · El detalle paginado y los totales concilian para períodos antiguos y recientes aunque el volumen exceda 500 viajes.
- **Pruebas necesarias** · Más de 500 viajes, cambios de semana, quincena y mes, filtros, pagos mixtos y conciliación.
- **Resultado de las pruebas** · Windows y PostgreSQL local: 502 viajes ficticios, 11 páginas, límites de quincena, filtros, pagos mixtos, acceso autenticado y totales conciliados. Compiló el panel. El historial del chofer mantiene su contrato. Pendiente validar controles del panel en uso real.
- **Última actualización** · 2026-12-04

### PUB-01

- **Mejora** · Incorporar una marquesina publicitaria pequeña en las apps de chofer y pasajero. Administrar anunciantes y piezas desde el panel del operador, con texto, imagen o logo, inicio, vencimiento, activación, desactivación, rotación y público por app. Publicar actualizaciones desde el backend sin regenerar APK o AAB. Usar una presentación estática sin animaciones y mantener visibles el mapa y los controles esenciales del chofer.
- **Prioridad** · P2
- **Estado actual** · IMPLEMENTADO
- **Archivos afectados** · backend/index.js, backend/migrations/, recursos configurados de almacenamiento, web-operador/src/pages/, pantallas MainScreen y MapScreen de las apps
- **Dependencias** · AUT-01, BDD-02, OPE-04
- **Criterios de aceptación** · Una persona autorizada gestiona piezas y vigencias. Cada app muestra solo piezas activas de su público dentro de la vigencia. La rotación no utiliza animaciones. El chofer conserva visibilidad y acceso a navegación y controles. Un cambio se refleja usando la misma versión instalada.
- **Pruebas necesarias** · Web · CRUD, acceso por rol, archivos válidos y rechazados, rotación, segmentación y límites de fecha. Android · aparición y retiro sin actualización, convivencia con mapa y panel colapsado o expandido y recorrido de chofer sin distracciones.
- **Resultado de las pruebas** · 013 aplicada con respaldo. Soluciones Casilda activa, enlace HTTPS persistido, entregado al pasajero y editable en Chrome. El backend ocultó el anuncio al chofer con viaje activo.
- **Última actualización** · 2026-12-04

## Visualización de mapas y rutas

### MAP-01

- **Mejora** · Validar mapas Google en las tres superficies, vista de flota, GPS, búsqueda y geocodificación, navegación al pasajero y destino, ETA y seguimiento. Preservar presentación e identidad Alberdi. Pasajero · trazar ruta por calles antes de confirmar, mostrar GPS del chofer en vivo y mantener la ruta por etapa hasta el cierre. Chofer · mostrar navegación por calles hasta el pasajero y luego hasta el destino, con recálculo ante desvíos. Seguimiento compartido · corregir el centrado en el vehículo asignado, distinguir aproximación y traslado, usar durante el traslado la ubicación del vehículo como referencia del pasajero, mostrar destino, ruta, distancia restante y ETA, actualizar posición y permitir volver a centrar. Terminar la actualización al finalizar o cancelar según DAT-02. Recalcular el espacio de cámara en Android cuando se oculta o expande el panel de Chofer y Pasajero. En web el mapa ocupa el espacio liberado. En Pasajero, «¿A dónde vas?» sugiere calles y alturas mientras se escribe, con prioridad para Casilda. El formulario muestra el crédito de OpenStreetMap dentro de las listas de búsqueda. Resolver el caso reportado de San Martín 3465 en Casilda como destino aproximado en el buscador y al ingresar el domicilio completo. Incorporar el respaldo de alturas ausentes en la APK de Pasajero para que San Martín 3465 pueda sugerirse aunque el servidor conserve la revisión anterior.
- **Prioridad** · P1
- **Estado actual** · EN DESARROLLO
- **Archivos afectados** · backend/index.js, ambos app.json, app-chofer/src/utils/guidedNavigation.js, pantallas MainScreen* y MapScreen*, web-operador/src/App.jsx, web-operador/src/pages/PublicTracking.jsx, app-pasajero/src/OpenStreetMapAttribution.js, app-pasajero/src/casilda-address.js y app-pasajero/src/casilda-addresses.json
- **Dependencias** · PRU-01
- **Criterios de aceptación** · Los mapas y rutas se muestran con las claves autorizadas, los estados son legibles y los fallos del proveedor producen un estado recuperable. Cada etapa usa la ruta y el destino correspondientes. Una actualización GPS válida mueve el vehículo y actualiza distancia y ETA. Los desvíos disparan el recálculo cuando corresponda. El centrado inicial y el botón de recentrado enfocan el vehículo asignado en seguimiento público. Al alternar el panel, la cámara sigue respetando el modo de seguimiento o exploración vigente. Al escribir una calle y el inicio de una altura, las coincidencias de Casilda aparecen primero. Elegir una opción fija sus coordenadas. Editar el destino invalida las coordenadas anteriores. Al cerrar la lista desaparece su crédito del formulario. La sugerencia local muestra el carácter aproximado, se puede seleccionar y conserva las coordenadas; al escribir el domicilio completo, la app usa el respaldo si la geocodificación del servidor no devuelve un resultado.
- **Pruebas necesarias** · GPS denegado o impreciso, cambios de ruta, direcciones y esquinas, fallas del proveedor, flota y tracking en Android y web. Web · panel, vista de pasajero y chofer, seguimiento compartido móvil y escritorio con posiciones simuladas, desvío y cierre. Android · navegación en ambas etapas y retorno al mapa tras pérdida de señal. Comprobar el encuadre durante aproximación y traslado con el panel abierto y oculto, incluyendo tablets y rotación. Probar selección, edición y confirmación del viaje en Android y web, con destinos de Casilda y de otra localidad, alturas parciales y ausentes, y visibilidad del crédito al abrir y cerrar la lista. Probar la APK con la versión actual del servidor: escribir, seleccionar y usar San Martín 3465 sin que aparezca el aviso de destino no encontrado.
- **Resultado de las pruebas** · Ubuntu WSL 2 operativo, OSRM v6.0.0 e imagen oficial. Recorte verificado y 14 trayectos reales de referencia con geometría y maniobras. Pasaron 12 aserciones locales para GPS ausente o inválido, estado en trayecto y llegada con distancia y ETA en cero, y 7 para recálculo con reloj simulado, cambio de etapa y posición desactualizada. El backend y OSRM respondieron en loopback. Pendientes verificación en campo, desvíos, mapas y Android físico. Rearranque de OSRM desde el contenedor existente en WSL 2. Consulta por loopback en Windows al puerto 5000 entre dos puntos de Casilda devolvió código Ok y 1886,9 m. Queda pendiente la prueba física. El mapa compartido encuadra el taxi manteniendo el punto de encuentro como centro durante la aproximación. Durante el traslado centra el taxi. Pendiente validación visual en producción. Las cuatro variantes se exportaron localmente según OPE-04. La validación visual del encuadre y de rutas reales sigue pendiente. Windows local, 2026-12-09. Babel validó el JSX de las pantallas Android y web y el componente de atribución. El código de la biblioteca instalada confirma que el pie se renderiza dentro de la lista. Pendientes prueba visual y selección de extremo a extremo en web y Android físico. El 2026-12-09 se reprodujo el domicilio reportado con el índice local y se verificó que sugerencia, detalle y geocodificación devuelven el mismo destino aproximado. Pendiente prueba en un teléfono con la APK v6 después del despliegue autorizado. El 2026-12-09, Node y Babel en Windows validaron las coordenadas equivalentes entre app y servidor, prefijo, direcciones fuera de rango y sintaxis JSX. Pendiente prueba física.
- **Última actualización** · 2026-12-09

### MAP-02

- **Mejora** · Separar y restringir claves de mapas por plataforma, aplicación, API o entorno según corresponda. Coordinar transición para las claves que usan instalaciones anteriores.
- **Prioridad** · P0
- **Estado actual** · EN DESARROLLO
- **Archivos afectados** · ambos app.json, app-pasajero/src/screens/MapScreen*.js, backend/index.js, web-operador/src/App.jsx
- **Dependencias** · SEG-01
- **Criterios de aceptación** · Las builds de prueba y lanzamiento usan la configuración prevista. La transición de claves tiene impacto documentado sobre APK anteriores.
- **Pruebas necesarias** · Verificar mapas en ambas apps antiguas y nuevas, panel y builds firmadas de prueba.
- **Resultado de las pruebas** · En Expo EAS no se vieron variables de proyecto en preview o production. Google Cloud mostró una clave existente con 35 APIs restringidas, sin reglas Android visibles para los dos paquetes y SHA-1 recuperados. No se reveló ni reutilizó esa clave. Falta configurar credenciales restringidas para Maps SDK Android y geocodificación y búsqueda, y validar contra las APK firmadas. Google Cloud: se crearon dos claves limitadas a Maps SDK for Android y a un paquete y SHA-1 por app. En EAS se verificó ALBERDI_GOOGLE_MAPS_ANDROID_API_KEY como variable sensible en production de cada proyecto. Se conservó la clave previa. La consola mostraba 20 días restantes de prueba. No se modificó la facturación. Pasajero mantiene una dependencia distinta para autocompletado y geocodificación.
- **Última actualización** · 2026-12-04

### MAP-03

- **Mejora** · Proteger el proxy de mapas con autorización, validación de operaciones y límites de uso. Inventariar Google Maps, OpenStreetMap, Nominatim y OSRM, sus cuotas y contingencias. Revisar los recursos remotos de tracking y navegación. Ordenar las sugerencias de calles y alturas del índice regional con Casilda primero y las alturas exactas antes de las parciales dentro de esa prioridad. Estimar alturas ausentes de Casilda cuando el índice contiene dos alturas de la misma cuadra y paridad que delimitan el domicilio. Identificar visualmente el resultado como aproximado.
- **Prioridad** · P0
- **Estado actual** · EN DESARROLLO
- **Archivos afectados** · backend/index.js, backend/maps-lookup.js, backend/.env.example, ambos app.json, app-chofer/src/utils/guidedNavigation.js, pantallas MapScreen*, web-operador/src/App.jsx y PublicTracking.jsx, backend/data/README.md y pruebas/pru-01/mapas-direcciones.cjs
- **Dependencias** · AUT-01, MAP-02
- **Criterios de aceptación** · El proxy aplica límites sin romper geocodificación, navegación o tracking. Cada proveedor tiene configuración y comportamiento ante fallos documentados. Conservar rutas, identificadores y formato de respuesta. Priorizar alturas registradas y permitir estimaciones identificadas en Casilda entre puntos de la misma cuadra y paridad. Fuera de ese rango se conserva la respuesta vacía si falta la altura.
- **Pruebas necesarias** · Solicitudes fuera de cuota, proveedor lento o caído, permisos, rutas, ETA y carga parcial de recursos remotos. Probar prefijos de calle y altura, nombres de calle con números, prioridad de Casilda, localidad explícita, detalle y geocodificación exacta. Reproducir San Martín 3465 y verificar las coordenadas contra las alturas vecinas, detalle autenticado, localidad explícita y rechazo de extrapolación.
- **Resultado de las pruebas** · Se restringió el adaptador a origen OSRM explícito en loopback. Evaluación de datos, recursos y aislamiento documentada. Pendientes límites operativos y proveedor real. Ver pruebas/pru-01/RUTAS.md. Android Pasajero usa una ruta autenticada del backend. En Node se verificaron lista de operaciones, validación de parámetros, retención del secreto en el servidor, cupo y cierre del servicio sin credencial. La prueba usó un proveedor simulado y no generó solicitudes externas. Se sustituyó el proveedor externo por un índice ODbL regional de OpenStreetMap. En HTTP local se verificaron autorización, autocompletado, detalle, altura conocida de Casilda y respuesta vacía para una altura ausente. Pendientes verificación física y despliegue. Windows y Node local, 2026-12-09. Nueve comprobaciones de createMapsLookup con el índice real pasaron. Se probaron «11 de nov» y «11 de nov 21», prioridad de Casilda sobre Timmerman, localidad explícita, altura 2101, coordenadas del detalle, geocodificación exacta y ausencia de altura 99999. Pendiente prueba integrada y despliegue autorizado. Windows y Node local, 2026-12-09. node pruebas/pru-01/mapas-direcciones.cjs pasó 15 comprobaciones con el índice real. San Martín 3465 se estima entre 3401 y 3499, mantiene el mismo punto al seleccionar o geocodificar y aparece como ubicación aproximada. Se conservan los IDs de domicilios registrados y el contrato usado por la APK v6. Pendientes despliegue autorizado y prueba física. La regresión node pruebas/pru-01/mapas-direcciones.cjs pasó 22 comprobaciones en Windows el 2026-12-09, incluidas siete del respaldo local de Android y su coincidencia con el resultado del backend. El despliegue del backend sigue pendiente.
- **Última actualización** · 2026-12-09

## Estimación y cálculo de tarifas

### TAR-01

- **Mejora** · Acordar fuente de distancia y contingencia frente a la aproximación actual, momento de fijación de tarifa, espera registrada por el servidor, zona America/Argentina/Buenos_Aires y reglas de redondeo. Versionar tarifa y guardar desglose calculado en el servidor.
- **Prioridad** · P1
- **Estado actual** · PENDIENTE
- **Archivos afectados** · backend/index.js, backend/schema.sql, pantallas de viaje de ambas apps, web-operador/src/pages/Configuration.jsx, web-operador/src/pages/Finances.jsx
- **Dependencias** · BDD-02, VIA-01
- **Criterios de aceptación** · Estimación, cobro y comisión son reproducibles. Se preservan importes históricos y se documenta la regla para viajes abiertos al corte.
- **Pruebas necesarias** · Comparación en paralelo con casos aprobados de bajada, tramos de 100 m, diurna, nocturna, domingo, jubilados, espera, fijo, rural, comisión, redondeo y cambio de tarifa.
- **Resultado de las pruebas** · Sin ejecutar.
- **Última actualización** · 2026-12-02

### TAR-02

- **Mejora** · Unificar la estimación previa al pedido y la información de oferta con las reglas versionadas del servidor. Distinguir distancia estimada por ruta y distancia de cierre, detallar espera no prevista y recargos si aplican. Mostrar al pasajero antes de confirmar la distancia por calles, duración prevista e importe estimado con las tarifas vigentes del backend. Mantener la coherencia con la oferta del chofer.
- **Prioridad** · P1
- **Estado actual** · EN DESARROLLO
- **Archivos afectados** · backend/index.js, pantallas MapScreen* y MainScreen*, web-operador/src/pages/Configuration.jsx
- **Dependencias** · TAR-01, MAP-01
- **Criterios de aceptación** · Chofer y pasajero ven la misma estimación para la misma solicitud. La interfaz distingue estimación y total definitivo y explica las diferencias con el desglose. Los tres valores aparecen antes de confirmar, se actualizan si cambia la ruta o tarifa aplicable y se contrastan con la respuesta del backend sin confundir estimación y cobro final.
- **Pruebas necesarias** · Paridad web y móvil, destino fijo, jubilado, interurbano, cambios de tarifa, redondeo y ruta no disponible. Web y Android · comparar ruta, duración e importe para viaje urbano e interurbano, edición de destino y cambio de tarifa.
- **Resultado de las pruebas** · Persistencia versionada conservada. Cotización de destinos fijos exige coincidencia con coordenadas verificadas. El catálogo local tiene cuatro destinos sin coordenadas. El panel compiló en modo test y marca los destinos que requieren coordenadas para cotizar. Quedan pendientes el relevamiento, la carga autorizada y los recorridos reales de ese catálogo.
- **Última actualización** · 2026-12-04

## Persistencia de viajes en segundo plano

### VIA-01

- **Mejora** · Hacer atómicas e idempotentes la asignación y las transiciones. Validar disponibilidad, identidad y estado previo. Persistir oferta y vencimiento para reconstruirlos al arranque. Unificar en_viaje y en_curso con compatibilidad de contrato. Aceptar o rechazar solo solicitudes vigentes y proteger la adjudicación de reintentos, carreras, duplicados y tiempos de espera agotados.
- **Prioridad** · P1
- **Estado actual** · EN DESARROLLO
- **Archivos afectados** · backend/index.js, backend/schema.sql, pantallas MainScreen* y MapScreen*, web-operador/src/App.jsx
- **Dependencias** · AUT-01, BDD-02
- **Criterios de aceptación** · Hay una sola asignación válida. Aceptar, iniciar, rechazar, vencer, cancelar y cerrar conservan un estado consistente y los reintentos no duplican efectos. Una misma solicitud tiene a lo sumo una asignación vigente. Reintentar o actuar sobre una oferta vencida devuelve el resultado autoritativo sin duplicar transición.
- **Pruebas necesarias** · Concurrencia entre choferes, aceptación contra cancelación o vencimiento, cierre repetido, reinicio y despacho telefónico. API y Socket.IO · dos choferes sobre la misma oferta, reintentos y eventos tardíos. Web y Android · estado confirmado tras aceptar o rechazar.
- **Resultado de las pruebas** · 130 comprobaciones HTTP y aserciones Socket.IO sobre 007, incluida la regresión anterior. Cierre repetido y conciliación de espera por $200, total $5.200 y comisión $780. Despacho telefónico depende de VIA-03 y DEP-01. Ver pruebas/pru-01/VIAJES.md.
- **Última actualización** · 2026-12-03

### VIA-02

- **Mejora** · Persistir el viaje activo y espera fuera del estado de pantalla. Recuperar al volver de segundo plano o reiniciar la app y mantener ubicación del chofer según permisos. Conservar el viaje de pasajero y chofer al minimizar, bloquear, desconectar o reabrir. El envío por WhatsApp no limpia el estado. En Android, verificar ubicación de chofer en segundo plano con pantalla bloqueada según permisos y comportamiento del sistema.
- **Prioridad** · P1
- **Estado actual** · EN DESARROLLO
- **Archivos afectados** · backend/index.js, backend/schema.sql, app-chofer/src/screens/MainScreen*.js, app-pasajero/src/screens/MapScreen*.js, app-chofer/app.json
- **Dependencias** · VIA-01
- **Criterios de aceptación** · Al regresar se reconstruyen viaje, estado y espera desde datos vigentes. Los viajes activos sobreviven a pantalla bloqueada y cierre del proceso. El viaje y su etapa se mantienen aunque se abandone la pantalla. Tras reabrir ambas apps se restaura el mismo viaje. El chofer transmite ubicación con pantalla bloqueada cuando Android y los permisos lo permiten.
- **Pruebas necesarias** · Dispositivos físicos con bloqueo, pausa, terminación del proceso, GPS con permisos revocados y reposición del estado. Web · cambio de pestaña, recarga, red interrumpida y vuelta desde WhatsApp Web. Android físico · minimizar, bloquear, abrir WhatsApp, volver, reiniciar la app y registrar pulsos GPS con permiso concedido, denegado y revocado.
- **Resultado de las pruebas** · 007 aplicada con respaldo previo. Los 78 viajes y sus importes y comisiones se conservaron. Direcciones, coordenadas y espera activa recuperadas por API después de reiniciar. Pendiente validar ciclo de vida en Android físico. Ver pruebas/pru-01/VIAJES.md.
- **Última actualización** · 2026-12-03

### VIA-03

- **Mejora** · Consolidar el despacho HTTP y el camino legado request_ride_direct. Suspender el camino legado cuando los clientes admitidos usen el flujo autorizado y persistente. Aplicar los estados unificados en ambos métodos de seguimiento.
- **Prioridad** · P1
- **Estado actual** · PENDIENTE
- **Archivos afectados** · backend/index.js, pantallas MapScreen* y MainScreen*, web-operador/src/pages/PublicTracking.jsx
- **Dependencias** · VIA-01, DEP-01
- **Criterios de aceptación** · Cada solicitud admitida tiene registro y vencimiento, y una sola oferta efectiva. La transición de clientes anteriores está documentada.
- **Pruebas necesarias** · Petición web y móvil antigua y nueva, reconexión, reintento, ofertas duplicadas y seguimiento activo.
- **Resultado de las pruebas** · Se revisó el despacho telefónico existente y se documentó el diseño de registro persistente ligado a asignación, recuperación y cierre. Implementación pendiente.
- **Última actualización** · 2026-12-04

## Reconexión y recuperación de viajes activos

### REC-01

- **Mejora** · Reconciliar con el servidor al reconectar HTTP o Socket.IO y al volver a primer plano. Separar presencia GPS, disponibilidad y estado de viaje. Evitar que sesiones antiguas, temporizadores o eventos atrasados cambien un viaje activo. Recuperar automáticamente el viaje activo de pasajero y chofer al regresar desde WhatsApp, recuperar red, reiniciar o reabrir la app. Reconstruir etapa, asignación, ruta y posición disponible desde el estado confirmado por servidor.
- **Prioridad** · P1
- **Estado actual** · EN DESARROLLO
- **Archivos afectados** · backend/index.js, backend/schema.sql, pantallas MainScreen* y MapScreen*, web-operador/src/App.jsx
- **Dependencias** · VIA-01, VIA-02
- **Criterios de aceptación** · Tras recuperar red o reiniciar Render, los tres clientes convergen al estado vigente sin reasignar ni cobrar dos veces. Regresar o reconectar recupera el mismo viaje y retoma sus actualizaciones. Un viaje finalizado o cancelado no reaparece como activo.
- **Pruebas necesarias** · Corte antes y después de aceptar, dos sesiones, eventos atrasados o duplicados, reconexión masiva, reinicio y viaje activo. Web · recarga, pérdida de red y eventos fuera de orden. Android · segundo plano, bloqueo, WhatsApp, reapertura y reconexión con viaje iniciado.
- **Resultado de las pruebas** · Chrome confirmó que los tres clientes conservaron el viaje tras eventos sintéticos vencidos o duplicados. El aviso GPS apareció y desapareció en pasajero. Pendientes comprobación visual en operador, Android físico y reconexión masiva.
- **Última actualización** · 2026-12-04

## Notificaciones push

### PUSH-01

- **Mejora** · Inventariar las notificaciones existentes y validar o completar push para oferta al chofer y avisos de aceptación y llegada al pasajero. Vincular los dispositivos a la sesión y limitar datos visibles. Implementar aviso push sonoro de nuevas solicitudes para chofer con la app minimizada, según permisos, canal de notificación y condiciones de Android. Al abrir el aviso, consultar vigencia antes de aceptar o rechazar.
- **Prioridad** · P1
- **Estado actual** · IMPLEMENTADO
- **Archivos afectados** · ambos app.json, ambos eas.json, ambos App.js, pantallas MainScreen* y MapScreen*, backend/index.js
- **Dependencias** · AUT-01, DAT-01, VIA-01, PRU-01
- **Criterios de aceptación** · Las alertas llegan a dispositivos autorizados cuando corresponde. Una alerta vencida no reactiva una oferta y su apertura consulta el viaje vigente. Una solicitud vigente activa aviso sonoro en Android compatible con permisos y canal habilitados. Al abrir se muestra el estado confirmado. Oferta vencida o adjudicada no admite acción duplicada.
- **Pruebas necesarias** · Primer y segundo plano, app cerrada, permiso denegado, renovación del registro push, cierre de sesión y eventos duplicados. Web · eventos Socket.IO en sesión activa y oferta vencida. Android físico · aplicación minimizada y teléfono bloqueado, permisos y canal, entrega sonora y apertura de oferta vigente o vencida.
- **Resultado de las pruebas** · 152 comprobaciones HTTP y Socket.IO. Llegada integrada al evento del pasajero y al simulador. Pendientes Expo y Firebase de prueba, entrega remota y Android físico. Ver pruebas/pru-01/RUTAS.md. Integración Expo lista para configuración, con vinculación autenticada, almacenamiento cifrado, vencimiento y canal sonoro del chofer. Pruebas con proveedor simulado y PostgreSQL local verificaron canal, sonido, vencimiento, cifrado, aislamiento de sesiones y respuesta de dispositivo inválido. Pendientes la configuración Firebase de Android en los proyectos existentes y el ensayo remoto en teléfonos. Cada compilación usa ALBERDI_GOOGLE_SERVICES_FILE y valida el paquete. Render requiere ALBERDI_PUSH_KEY y ALBERDI_EXPO_PUSH_ACCESS_TOKEN por canal protegido. El propietario autorizó un proyecto nuevo de Firebase Spark con FCM para los paquetes Android originales de Chofer y Pasajero e integración con Expo EAS, sin activar facturación, Analytics ni servicios de datos. El propietario creó DesarrolloAlberdi. Se verificaron la cuenta autorizada y el plan Spark de costo cero en la consola. Se completó el formulario de Chofer con su paquete original. La revisión automática exigió confirmación en el momento de registrar el recurso remoto. Backend: se habilitó el envío Expo para aceptación y llegada y pasaron las pruebas con proveedor simulado. Firebase confirmó el registro de Chofer. Se descargó su configuración a una ruta ignorada por Git y se validaron proyecto y paquete. Se verificó el registro de Pasajero y se descargaron las dos configuraciones Android. Ambas coinciden con DesarrolloAlberdi y los paquetes originales. La consola de Firebase confirmó FCM HTTP v1 habilitada en Spark. Se creó la cuenta de servicio Alberdi FCM Expo y Google Cloud confirmó la actualización de IAM con el rol exclusivo de la API de FCM. La clave JSON de la cuenta dedicada se generó y quedó en una ruta local ignorada por Git. Se verificó el identificador de Pasajero en EAS y se abrió su diálogo de credenciales. Pendientes la carga protegida en ambos proyectos EAS, la configuración de Render y la entrega en teléfonos. Se alinearon el nombre Android del sonido y el canal v2 entre la app y Expo, con prueba de proveedor simulado satisfactoria. Pendientes credenciales FCM en EAS y ensayo físico. Se verificó en Expo EAS la credencial FCM v1 de DesarrolloAlberdi asignada a los dos identificadores Android originales. El servicio gratuito de backend de Alberdi en Render aún carece de ALBERDI_PUSH_KEY y ALBERDI_EXPO_PUSH_ACCESS_TOKEN. Los binarios finales existentes se conservan. Pendientes la activación de push en Render y la prueba de entrega en teléfonos. El propietario confirmó que guardó ALBERDI_PUSH_KEY en Render y el servicio quedó Live. Sigue pendiente guardar ALBERDI_EXPO_PUSH_ACCESS_TOKEN por canal protegido y comprobar la entrega real tras el corte. Producción 2026-12-05. Ambas variables confirmadas en el servicio backend Render Free y migración 008 aplicada. Backend V2 Live. Pendiente comprobar el sonido con pantalla bloqueada en Chofer v3 y la entrega de los avisos de aceptación y llegada en Pasajero v4.
- **Última actualización** · 2026-12-05

## Estabilidad y rendimiento

### REN-01

- **Mejora** · Medir latencia de asignación, frecuencia GPS, polling, consultas y pool. Ajustar cadencias, índices y paginación. Reemplazar límite JSON global de 50 MB por límites por operación y verificar el flujo de archivos.
- **Prioridad** · P1
- **Estado actual** · PENDIENTE
- **Archivos afectados** · backend/index.js, backend/config/db.js, backend/schema.sql, pantallas operativas y páginas de historial
- **Dependencias** · BDD-02, VIA-01, REC-01
- **Criterios de aceptación** · Se documentan línea base y objetivos antes de optimizar. Las mejoras preservan tiempos de despacho, precisión operativa y subida autorizada.
- **Pruebas necesarias** · Carga representativa, consultas y pool, historiales, comprobantes en límites y reconexión simultánea.
- **Resultado de las pruebas** · Sin ejecutar.
- **Última actualización** · 2026-12-02

### REN-02

- **Mejora** · Verificar runtimes Node, Expo y Render, compatibilidad nativa y web, dependencias deprecadas y uso de Sequelize, Multer y ngrok. Retirar o actualizar paquetes según evidencia y evaluar avisos vigentes cuando haya autorización para consultas externas.
- **Prioridad** · P1
- **Estado actual** · PENDIENTE
- **Archivos afectados** · package.json y package-lock.json de backend, apps y web-operador, ambos app.json y eas.json
- **Dependencias** · DEP-03
- **Criterios de aceptación** · Los runtimes y lockfiles quedan reproducibles, y los paquetes obsoletos o no usados tienen una decisión registrada.
- **Pruebas necesarias** · Instalación reproducible, arranque aislado, lint y compilación web y nativa; registrar resultados de la revisión de dependencias.
- **Resultado de las pruebas** · Los cuatro `npm ci` completaron sin cambiar versiones. npm avisó sobre dependencias deprecadas `dottie` y `uuid`. La revisión de reemplazos y la compilación nativa siguen pendientes.
- **Última actualización** · 2026-12-02

## Pruebas y respaldo de información

### PRU-01

- **Mejora** · Preparar Supabase y Render aislados, con almacenamiento, correo, variables y builds de prueba separados. Usar datos sintéticos o anonimizados. Usar el cotejo documental completado como insumo para validar el entorno.
- **Prioridad** · P0
- **Estado actual** · EN DESARROLLO
- **Archivos afectados** · [Guía de PRU-01](pruebas/pru-01/GUIA.md), `pruebas/pru-01/env/`, `pruebas/pru-01/preflight.cjs`, `pruebas/pru-01/fixtures.json` y este plan. Se revisaron el esquema, las configuraciones de los cuatro componentes y los manifiestos Expo sin modificarlos.
- **Dependencias** · DEP-03
- **Criterios de aceptación** · El entorno de prueba está separado, sus apps se distinguen y conviven con producción. Se registra el inventario efectivo y su correspondencia con las fuentes cotejadas.
- **Pruebas necesarias** · Pruebas de separación de servicios y entornos, instalación paralela e inspección de documentación.
- **Resultado de las pruebas** · Preflight y destino SQL comprobados sobre `alberdi_pruebas` en 127.0.0.1:55432. Los cuatro `npm ci` completaron con los lockfiles. Backend, panel y ambos clientes web iniciaron en loopback. En navegador se comprobaron las llamadas HTTP al backend local desde los tres clientes. Se verificó conexión Socket.IO y eventos de viajes. Mapas externos excluidos del ensayo. Pendientes Supabase/Render de pruebas, prueba de correo e instalación paralela de apps. [Preparación local](pruebas/pru-01/GUIA.md). Rearranque en Windows del laboratorio para la primera prueba física. PostgreSQL aceptó conexiones en 55432, backend y las tres webs devolvieron HTTP 200 y se sirvió el JavaScript de cada web. Los tres perfiles ficticios obtuvieron HTTP 201 en la API de sesión. Los servicios quedaron activos. ADB no detectó teléfonos al verificar.
- **Última actualización** · 2026-12-04

### PRU-02

- **Mejora** · Definir respaldo de base y Storage, restauración aislada y reconciliación posterior al punto de respaldo. Ensayar reversión segura preservando viajes y pagos creados después del corte.
- **Prioridad** · P0
- **Estado actual** · EN DESARROLLO
- **Archivos afectados** · backend/migrations/auditar_choferes.sql, scripts de migración, configuración de Supabase y Render.
- **Dependencias** · PRU-01
- **Criterios de aceptación** · El respaldo se restaura y hay un procedimiento probado de reversión. La restauración completa se reserva para pérdida o corrupción de datos.
- **Pruebas necesarias** · Restauración con conteos, relaciones, muestras de archivos, viajes y liquidaciones. Ensayo de reversión con operaciones posteriores.
- **Resultado de las pruebas** · Windows, PostgreSQL remoto 17.6 y pg_dump por pooler de sesión con TLS verify-full y CA oficial. Respaldo lógico cifrado con DPAPI CurrentUser en .env.pg-local/alberdi-produccion-20261204-162743.dump.dpapi. Se verificaron SHA-256, descifrado, catálogo y extracción mediante pg_restore de 8 choferes con 8 IDs y 8 hashes bcrypt, 12 pasajeros, 35 viajes y 2 tarifas. storage.objects devolvió cero objetos. Pendientes ensayo completo de restauración y reversión. El 2026-12-05 se leyó el último respaldo cifrado (2026-12-04 18:55 ART): 8 choferes, 12 pasajeros, 35 viajes, 2 tarifas y 20 viajes activos o con cierre pendiente dentro del archivo. El archivo antecede a la regularización y es utilizable como respaldo histórico. Para usarlo en el corte debe cotejarse con la producción actual y preservar las cancelaciones ya auditadas. La conciliación de solo lectura del 2026-12-05 comparó el respaldo cifrado con Supabase. Coincidieron los 35 viajes y sus estados conciliados, relaciones, importes, comisiones y espera. Se confirmaron 0 activos y 20 cancelaciones auditadas. La primera comparación de hashes de Chofer fue inválida por acceder al miembro Item de la colección PowerShell. El verificador corregido obtiene la misma huella en ambos respaldos. El intento más reciente detectó falta de confianza en el certificado del pooler. Se corrigió el procedimiento para usar la CA de Supabase conservando verify-full, y se verificó el handshake real en 5432 sin autenticación. La consola confirma que el plan gratuito no ofrece descarga de respaldos. La copia cifrada del 2026-12-05 08:52 ART pasó descifrado, SHA-256, pg_restore, inventario y verificación de ocho hashes bcrypt. El respaldo contiene cero activos.
- **Última actualización** · 2026-12-05

### PRU-03

- **Mejora** · Ejecutar regresión integral y piloto de apps y panel. Validar paridad funcional y visual locales, privacidad, cobros, estabilidad y compatibilidad Android. Registrar por separado resultados web y nativos de Android. Un flujo web aprobado deja pendiente su equivalente nativo hasta su ensayo.
- **Prioridad** · P1
- **Estado actual** · PENDIENTE
- **Archivos afectados** · INFORME_SISTEMA_COMPLETO.md, PLAN_MEJORAS.md, backend/, app-chofer/, app-pasajero/, web-operador/
- **Dependencias** · SEG-02, AUT-02, DAT-02, CHO-01, CHO-02, PAS-01, PAS-02, OPE-01, OPE-02, MAP-02, REC-01, PUSH-01, REN-01, PLAY-02, OPE-03, OPE-04, OPE-05, PAS-03, MAP-03, TAR-02, VIA-03, REN-02, PRU-04, COB-01, PUB-01
- **Criterios de aceptación** · La versión candidata supera los recorridos funcionales y los criterios de permisos, asignación, reconexión, cobros y errores. El piloto documenta resultados diferenciados para web y Android y conserva la validación de APK, AAB y Play prevista.
- **Pruebas necesarias** · Piloto con chofer, pasajero y operador, dispositivos físicos, navegadores y comparación de datos antes y después. Web · panel, apps y seguimiento compartido. Android físico · ciclo de vida, GPS bloqueado, push sonoro, WhatsApp, mapas, panel inferior y publicidad sin distracciones.
- **Resultado de las pruebas** · Sin ejecutar.
- **Última actualización** · 2026-12-03

### PRU-04

- **Mejora** · Reemplazar el marcador de test del backend por verificaciones automatizadas de contratos y flujos críticos. Incorporar CI en GitHub con control de compilación, regresiones y destino seguro.
- **Prioridad** · P1
- **Estado actual** · PENDIENTE
- **Archivos afectados** · backend/package.json, suites de pruebas y flujos .github/workflows/ previstos, manifiestos de clientes
- **Dependencias** · DEP-03, PRU-01
- **Criterios de aceptación** · La CI falla ante una regresión y sus pruebas usan servicios de prueba o dobles locales.
- **Pruebas necesarias** · Ejecución limpia y casos fallidos controlados para permisos, concurrencia, tarifas, arranque y contratos de clientes.
- **Resultado de las pruebas** · Sin ejecutar.
- **Última actualización** · 2026-12-02

## Actualización de GitHub y Render

### DEP-01

- **Mejora** · Inventariar versiones instaladas, contratos HTTP y Socket.IO y revisión desplegada. Diseñar transición autenticada, actualización obligatoria donde haga falta, ventana de corte, atención desde base y reversión a una versión protegida.
- **Prioridad** · P0
- **Estado actual** · PENDIENTE
- **Archivos afectados** · backend/index.js, configuraciones de ambos clientes y web-operador, configuración de GitHub y Render
- **Dependencias** · PRU-01
- **Criterios de aceptación** · Cada versión tiene impacto documentado. Se prevé nuevo acceso, cambios de eventos, pérdida de enlaces históricos y manejo de viajes abiertos.
- **Pruebas necesarias** · Matriz cliente antiguo/nuevo con backend anterior/protegido en pruebas, recuperación de operadores y simulación del corte.
- **Resultado de las pruebas** · Sin ejecutar.
- **Última actualización** · 2026-12-02

### DEP-02

- **Mejora** · Con autorización expresa, actualizar sobre la infraestructura existente, registrar revisión de GitHub y despliegue de Render, aplicar migraciones aprobadas, rotar secretos y ampliar por etapas. Pausar ante incidentes y ejecutar reversión ensayada. Aplicar la regla permanente de cuenta autorizada de `AGENTS.md` a los servicios vinculados de Alberdi.
- **Prioridad** · P1
- **Estado actual** · PENDIENTE
- **Archivos afectados** · AGENTS.md, backend/, configuraciones de despliegue de GitHub, Render y Supabase
- **Dependencias** · SEG-01, BDD-02, PRU-02, PRU-03, DEP-01, SEG-03, BDD-03, BDD-04
- **Criterios de aceptación** · Cada cambio es trazable. Antes de modificar un servicio remoto se comprueban la cuenta activa y el proyecto de Alberdi. El despliegue mantiene operación y datos. El plan define cuándo detener ampliación por duplicados, falta de acceso o diferencias de liquidación.
- **Pruebas necesarias** · Verificación de cuenta y proyecto antes de cada cambio remoto, comprobaciones antes y después del corte, monitoreo de errores, asignación y reconciliación de cobros, ensayo de reversión.
- **Resultado de las pruebas** · Regla de cuenta registrada en AGENTS.md. DEP-02 sigue pendiente de ejecución y verificación en el corte.
- **Última actualización** · 2026-12-05

### DEP-03

- **Mejora** · Aislar la ejecución de Alberdi V2 antes del primer arranque. Centralizar destinos por entorno para HTTP, Socket.IO, tracking, portada, Supabase y correo. Quitar respaldos y conexiones incrustadas que puedan alcanzar producción por defecto. Mantener los destinos actuales en el perfil explícito de producción y configurar por separado contactos y recursos remotos pertinentes.
- **Prioridad** · P0
- **Estado actual** · IMPLEMENTADO
- **Archivos afectados** · index.html, backend/index.js, backend/config/, scripts auxiliares, migration.js, web-operador/src/config.js y consumidores, app.config.js y src/config.js de ambas apps, cuatro .env.example, CONFIGURACION_ENTORNOS.md
- **Dependencias** · Ninguna
- **Criterios de aceptación** · Con configuración ausente o incoherente, la ejecución se detiene antes de conectarse. La configuración local y de prueba usa destinos aislados. La identidad y los destinos de producción se preservan en el perfil explícito.
- **Pruebas necesarias** · Primero inspección estática y pruebas con destinos ficticios y transporte local simulado. Después, con autorización, pruebas integradas de aislamiento.
- **Resultado de las pruebas** · Validadores backend, Vite y Expo probados con destinos ficticios. Rechazaron falta de configuración, destinos remotos en pruebas e intentos sin habilitación de producción. Arranque y portada verificados con dobles locales. Pendientes builds reales y prueba integrada con servicios aislados. Los builds web de e162274 fallaron en Render por falta del perfil explícito de Expo. La exportación exclusiva web puede omitir la clave nativa Android. Se conserva la validación nativa. Los sitios usan el mapa público por coordenadas si no disponen de clave de navegador. Se publicaron ambas apps web en Render con f01b56a y comandos de build explícitos. En las dos URL públicas se comprobó HTTP 200 y el nuevo código en el bundle. El panel del operador también respondió HTTP 200 y sirvió el texto corregido.
- **Última actualización** · 2026-12-07

## Compilación y publicación en Google Play

La [propuesta PWA del pasajero](pruebas/pru-01/PWA-PASAJERO.md) queda como ampliación a evaluar fuera de las 47 tareas vigentes. En esta etapa se documentaron alcance, seguridad, instalación, GPS y notificaciones.


### PLAY-01

- **Mejora** · Inventariar APK instalados y sus certificados, titularidad de los proyectos EAS y las fichas de Play, firma de Play y clave de subida según corresponda. Conservar paquetes de producción y continuidad de firma.
- **Prioridad** · P0
- **Estado actual** · PENDIENTE
- **Archivos afectados** · app-chofer/app.json, app-pasajero/app.json, ambos eas.json
- **Dependencias** · PRU-01
- **Criterios de aceptación** · Los paquetes siguen siendo com.radiotaxisalberdi.chofer y com.radiotaxisalberdi.pasajero. La firma de distribución permite actualizar sin desinstalar.
- **Pruebas necesarias** · Comparar certificados y actualizar sobre APK representativos conservando datos locales.
- **Resultado de las pruebas** · En Windows se recuperaron los dos JKS de los proyectos personales de Expo EAS y se verificó el acceso a cada clave privada con keytool. Los ZIP de firma se guardaron cifrados con DPAPI CurrentUser en el directorio local ignorado. apksigner y aapt verificaron ambas APK preview de Expo: los certificados SHA-256 coinciden con los JKS, paquetes com.radiotaxisalberdi.chofer y com.radiotaxisalberdi.pasajero y versionCode 1 en ambos. Las APK de laboratorio mantienen sus paquetes y firmas independientes. Falta confirmar si existe una firma de Google Play e instalar las nuevas APK físicas.
- **Última actualización** · 2026-12-04

### PLAY-02

- **Mejora** · Preparar AAB firmados con versionCode superior al distribuido. Los perfiles production ya declaran app-bundle. Revisar requisitos vigentes de Play, permisos, ubicación en segundo plano y declaraciones de privacidad. Generar una APK de Pasajero con las mejoras de búsqueda y atribución de MAP-01 y un versionCode superior al de la APK anterior. Actualizar la APK de Pasajero a versionCode 7 con respaldo local de alturas de Casilda.
- **Prioridad** · P1
- **Estado actual** · EN DESARROLLO
- **Archivos afectados** · ambos app.json, ambos eas.json, ambos package.json, assets de ambas apps
- **Dependencias** · PLAY-01, MAP-02, REC-01, PUSH-01
- **Criterios de aceptación** · Ambos AAB conservan paquetes, identidad visual y firma. La actualización pasa el canal interno y conserva datos. La APK de Pasajero conserva paquete y certificado de la versión 5, contiene las mejoras del formulario y declara versionCode 6. La APK v7 conserva paquete y certificado de la v6 e incluye el subconjunto de Casilda para las sugerencias aproximadas.
- **Pruebas necesarias** · Instalación y actualización en equipos físicos, login, GPS con bloqueo, push, mapas, enlaces y recuperación de viaje.
- **Resultado de las pruebas** · Se generaron los cuatro archivos release en VERSION_ONLINE con versionCode 2, superior al 1 observable en EAS. En Windows se verificaron paquetes, firmas originales, APK con apksigner y AAB con jarsigner y bundletool, clave nativa restringida, origen HTTPS de Alberdi y tráfico HTTP en claro deshabilitado. Se reemplazaron APK y AAB de Pasajero por versionCode 3 para acreditar los datos OpenStreetMap. Chofer conserva versionCode 2. Se volvieron a verificar paquetes, firmas, HTTPS y bundletool. Pendientes verificación física y activación del backend V2. Sin publicación en Google Play. Se reservaron versionCode 3 para Chofer y 4 para Pasajero, superiores a los artefactos existentes. Los guiones locales validan paquete y proyecto Firebase antes de preparar Android. Se generaron las dos APK y los dos AAB definitivos en VERSION_ONLINE: Chofer 3 y Pasajero 4. Se verificaron paquetes, firmas originales, recursos Firebase, sonido de Chofer, HTTPS, manifiestos y validación de los AAB. Las versiones previas quedaron resguardadas localmente. Pendiente prueba física contra producción. El 2026-12-07 se reservaron los versionCode 4 de Chofer y 5 de Pasajero para el panel ocultable. Se completaron las compilaciones y verificaciones descritas a continuación. Chofer 4 y Pasajero 5 se compilaron y firmaron localmente sin EAS. Se compararon los certificados de las APK con las distribuidas, se comprobaron los paquetes y versionCode con aapt y la estructura y firma de ambos AAB. VERSION_ONLINE contiene los cuatro archivos, verificados al copiar, y se resguardaron los anteriores. Pendiente prueba física. Para el filtro de ganancias se compiló y firmó Chofer versionCode 5. Verificación de paquete y certificado original satisfactoria. APK versión 5 copiada a VERSION_ONLINE por autorización del usuario, con respaldo verificado de la anterior. Pendiente corroborar la activación del filtro en Render. El 2026-12-09 aapt confirmó que la APK anterior de Pasajero declara versionCode 5. Se reservó versionCode 6 para la nueva APK. Windows, Gradle offline y Android Build Tools 36.0.0. assembleRelease y lintVitalRelease finalizaron correctamente. La etapa final del guion heredado intentó verificar un AAB y se completó la verificación de la APK por separado. apksigner confirmó la firma original frente a la v5 y aapt confirmó com.radiotaxisalberdi.pasajero, versionCode 6, ARM64 y ARMv7 y tráfico HTTP en claro deshabilitado. Se comprobó el bundle nuevo con la atribución en la lista y la URL HTTPS de Alberdi. Entregada VERSION_ONLINE/Alberdi_Pasajero_v6.apk, SHA-256 2aa94f98b851f8d5920f67427b031b5b2ad86aa2571679e00dcc0032eec01f4f. Pendientes instalación de actualización en Android físico y despliegue del orden mejorado de direcciones de MAP-03. La APK conserva el contrato del servidor y el AAB de Pasajero continúa en versionCode 5. El 2026-12-09 se reservó versionCode 7. Compilación Gradle offline y lintVitalRelease satisfactorios en Windows. Android Build Tools 36.0.0 confirmó el mismo certificado SHA-256 de la APK v6, paquete com.radiotaxisalberdi.pasajero, versionCode 7, ARM64, ARMv7 y tráfico HTTP en claro deshabilitado. Se verificó el respaldo de Casilda dentro del bundle y la URL HTTPS existente. Entregada VERSION_ONLINE/Alberdi_Pasajero_v7.apk, SHA-256 e34fadb134b3dbd4adfe39dcfb85972d815eac102a67dc615f031772ed47d832. Pendientes instalación de actualización y prueba del flujo en Android físico.
- **Última actualización** · 2026-12-09

### PLAY-03

- **Mejora** · Publicar ambos AAB por etapas con autorización expresa y prever una compilación correctiva con versionCode superior, coordinada con la reversión independiente del backend.
- **Prioridad** · P1
- **Estado actual** · PENDIENTE
- **Archivos afectados** · ambos app.json, ambos eas.json, configuración de Google Play
- **Dependencias** · PLAY-02, PRU-03, DEP-02
- **Criterios de aceptación** · El despliegue oficial conserva la continuidad de actualización y tiene un procedimiento de pausa y corrección.
- **Pruebas necesarias** · Verificar elegibilidad de actualización, primeras instalaciones y métricas de piloto antes de ampliar.
- **Resultado de las pruebas** · Sin ejecutar.
- **Última actualización** · 2026-12-02

### PLAY-04

- **Mejora** · Incorporar los iconos definitivos de Alberdi Chofer y Alberdi Pasajero. Convertir ambos JPG a PNG de 1024 × 1024, conservar proporciones y colores, preparar iconos adaptativos con margen para la máscara de Android, distinguir las versiones de laboratorio y mantener los paquetes, certificados y APK anteriores.
- **Prioridad** · P1
- **Estado actual** · IMPLEMENTADO
- **Archivos afectados** · app.json, app.config.js y assets de ambas apps, recursos Android de laboratorio y pruebas/pru-01/ANDROID-LAB.md.
- **Dependencias** · PRU-01 y certificados persistentes del laboratorio documentados en PLAY-01.
- **Criterios de aceptación** · Los PNG conservan el diseño completo. Ambas APK release incluyen iconos heredados y adaptativos, nombres visibles con (Lab), paquetes independientes y la firma persistente correspondiente. Las APK anteriores se conservan.
- **Pruebas necesarias** · Verificar dimensiones, escala, margen para máscara, recursos del APK, nombre, paquete, versionCode y certificado. Comprobar el launcher en un dispositivo físico cuando esté disponible.
- **Resultado de las pruebas** · Ambas release ARM64 con versionCode 2 pasaron ensamblado, lint y firma. Se cotejaron 17 recursos de launcher por APK, el margen circular de ambos PNG adaptativos y las huellas de los respaldos. Pendiente comprobación visual en dispositivo físico. Ver pruebas/pru-01/ANDROID-LAB.md.
- **Última actualización** · 2026-12-04

### PIL-01

- **Mejora** · Preparar un piloto online aislado en GitHub, Render y Supabase y distribuir dos APK release mediante HTTPS, Wi-Fi y datos móviles. Preservar iconos, firmas, paquetes, datos históricos, publicidad y cobertura de 100 km.
- **Prioridad** · P0
- **Estado actual** · BLOQUEADO
- **Archivos afectados** · Este plan. En fases autorizadas, configuración de backend, panel y ambas apps y artefactos Android.
- **Dependencias** · SEG-01, SEG-02, SEG-03, AUT-04, DEP-03, BDD-03, BDD-04, PRU-01, PRU-02, DAT-02, DAT-03, MAP-01, MAP-02, PUSH-01, COB-01, PUB-01, PLAY-01 y PLAY-04.
- **Criterios de aceptación** · Inventario y respaldo restaurado y conciliado. Piloto aislado con panel y dos APK HTTPS, firmadas con los certificados de laboratorio y versionCode mayor. Sin USB ni cambios en Remises Ovidio Lagos. Migraciones, publicación y gastos sujetos a autorización expresa.
- **Pruebas necesarias** · Auditoría remota, restauración aislada, ensayo 000–013, TLS, roles, Socket.IO, ciclo de viaje con Wi-Fi y datos, OSRM, mapas, notificaciones, seguimiento por WhatsApp, campaña Soluciones Casilda, cobertura y actualización sobre las APK previas.
- **Resultado de las pruebas** · La autorización posterior reemplazó el piloto aislado por la actualización de los servicios existentes. La ejecución quedó registrada en DEP-04. Se conserva la evidencia del laboratorio y AUT-04 pasa a la release de producción.
- **Última actualización** · 2026-12-04

### DEP-04

- **Mejora** · Actualizar directamente la infraestructura existente de Radio Taxis Alberdi en GitHub, Supabase y Render. Conservar el padrón, IDs, accesos, datos personales, vehículos y documentación de los choferes y preservar pasajeros y operadores. Desplegar las mejoras de V2 con almacenamiento persistente, OSRM, mapas, Socket.IO, seguimiento, cobertura de 100 km y publicidad. Entregar APK y AAB release firmadas con los paquetes de distribución en VERSION_ONLINE y hacer un corte reversible sin viajes activos para probar Chofer, Pasajero y Operador. La publicación en Google Play se pospone a PLAY-03.
- **Prioridad** · P0
- **Estado actual** · IMPLEMENTADO
- **Archivos afectados** · .gitignore, configuración y migraciones del backend, servicios, panel, ambas apps y artefactos Android.
- **Dependencias** · SEG-01, SEG-02, AUT-04, BDD-03, BDD-04, DAT-03, PRU-02, DEP-02, MAP-01, MAP-02, PLAY-01 y PLAY-02.
- **Criterios de aceptación** · Commit limpio publicado, servicios de Alberdi operativos por HTTPS, respaldo restaurable, migraciones conciliadas sin pérdida de choferes ni datos ficticios, claves compatibles y cuatro artefactos con versión superior y firma verificada. Instalación directa de las APK firmadas para una prueba controlada. Ingreso directo al panel tras la autorización inicial desde el navegador de cada propietario. Sin cambios en Remises Ovidio Lagos ni gastos no autorizados.
- **Pruebas necesarias** · Inventario de recursos y cuentas, respaldo y restauración, auditoría antes y después, acceso de choferes existentes, TLS, CORS, Socket.IO, rutas, mapas, WhatsApp, cobertura, publicidad, recuperación, y actualización Android por Wi-Fi y datos móviles.
- **Orden del corte** · Confirmar con el operador la pausa y comprobar en Supabase que la admisión esté bloqueada y no haya viajes activos ni cierres manuales pendientes. Verificar el respaldo fresco, anotar las revisiones activas y la configuración previa de Render, y confirmar que las APK firmadas estén disponibles. Aplicar y conciliar las migraciones. Actualizar los servicios existentes y comprobar HTTPS, sesiones, padrón, ruta OSRM y funcionamiento del panel antes de levantar la pausa para la prueba. Ante un fallo previo a la reapertura, mantener la pausa y volver a las revisiones previas, restaurando la base si el esquema impide la reversión. Tras reabrir, reconciliar operaciones nuevas antes de cualquier restauración.
- **Resultado de las pruebas** · Se verificó GitHub CLI y se publicó 4f372fe en alberdi-v2-actualizacion. Se confirmó por Git que main sigue en a14a15f. Respaldo de producción cifrado y verificado según PRU-02. Los dos APK históricos de EAS corresponden a 5cd75bb y sus clientes no envían tokens para HTTP ni Socket.IO, requeridos por V2. El corte en Render y las migraciones siguen bloqueados hasta tener apps compatibles listas para una actualización coordinada. Se recuperaron y verificaron las claves originales EAS. Las claves nativas de Maps se crearon y quedaron en EAS sin cambiar la facturación. Los cuatro archivos release con versionCode 2 y firmas originales se generaron y verificaron según PLAY-02. Sin publicación en Google Play. El cambio en Supabase y Render queda pendiente de compatibilidad de esquema y clientes instalados. Las ramas de preparación quedaron publicadas hasta dd4d91e. Se inspeccionó el esquema del respaldo real y se confirmó el bloqueo de migración por IDs enteros. Se adaptaron 005, 006 y 010 al tipo de las PK y se corrigieron las consultas de sesiones y entidades. En PostgreSQL aislado se aplicaron 001–013 y se conciliaron todas las columnas históricas de 8 choferes, 12 pasajeros, 35 viajes y 2 tarifas, sin diferencias. En una base nueva se probaron 000–013 con UUID. En HTTP local se validaron acceso de operador, lista y documentos de chofer por ID entero y búsqueda regional. El usuario confirmó que los 8 choferes fueron informados y que las APK anteriores serán reemplazadas. En Supabase producción se verificaron 35 viajes, de los cuales 20 siguen abiertos: 12 solicitados, 2 en camino y 6 en viaje (uno con cierre manual). Son del 11 al 28 de noviembre de 2026. Con autorización expresa se generó y verificó un respaldo cifrado fresco, se cancelaron los 20 viajes abandonados y se protegió la auditoría con RLS. La conciliación confirmó 35 viajes preservados, 0 activos, 4 finalizados, importes y comisiones intactos, ningún chofer afectado en estado ocupado y coincidencia de los 8 IDs y hashes con el respaldo restaurado. Se preparó un contenedor para Node y OSRM con el grafo de Casilda. En prueba de arranque con límite de 512 MB y 0,1 CPU respondió una ruta real y el backend local respondió HTTP 200, con 234 MB de memoria observada. El usuario informó que el operador entra libre. En la copia V2 el panel solicita correo y contraseña y la regresión local de AUT-01 pasó. El propietario pidió acceso directo desde computadoras autorizadas. Se implementó autorización inicial por navegador en AUT-02, sin cambios en las APK ni en el esquema para esta incorporación. GitHub confirmó main en a14a15f y permiso de escritura. Se verificó acceso a la consola del panel de Render. Pendientes un respaldo fresco con conexión ingresada en el formulario protegido, comprobación de pausa y de cero viajes activos, cuenta inicial del administrador, migraciones V2, publicación controlada, actualización y validación de backend, OSRM y panel en Render. PUSH-01 remoto sigue pendiente y queda fuera de la aceptación de esta prueba. El reintento con Session pooler de 5432 falló en la consulta del padrón y no produjo un archivo. Se leyó el respaldo cifrado anterior con pg_restore y se confirmaron 8 choferes, 12 pasajeros, 35 viajes y 2 tarifas. El formulario se actualizó para informar una causa sin divulgar la conexión. El historial integrado se documenta en HIS-01. Las APK existentes no incluyen recursos Firebase. Queda pendiente obtener la URI del Session pooler del proyecto Alberdi y verificar el estado actual de producción. La regularización previa documentó 20 viajes cancelados y cero activos, con importes e historial preservados. La migración 014 de despacho requiere aplicación en el corte. Generar APK y AAB definitivas con las mejoras y las credenciales push del proyecto existente. El 2026-12-05 el formulario rechazó la URI durante validación de destino y no generó un archivo. El respaldo disponible es anterior a la regularización. Sigue pendiente el cotejo de solo lectura en Supabase para decidir si el respaldo existente alcanza para el corte y confirmar cero viajes activos. Sin mutaciones de producción. El 2026-12-05 el Editor SQL de Supabase confirmó de solo lectura 8 choferes, 12 pasajeros, 2 tarifas y 35 viajes, con 0 activos, 20 cancelaciones auditadas, admisión sin pausa y esquema V2 aún ausente. El respaldo conserva las cifras de inventario y antecede a las cancelaciones. El corte todavía requiere preservar la auditoría de cancelaciones y ejecutar la pausa justo antes de migrar. La consola mostró aviso de exceso de cuota del plan gratuito. Se verificaron ambos registros FCM en Expo EAS y el servicio de backend Node Free de Alberdi en Render. El cotejo previo al corte confirmó 35 viajes, 0 activos y 20 cancelaciones auditadas. Los datos e importes de viajes coinciden con el respaldo tras conciliar estados. La comparación inicial del padrón de Chofer fue inválida y se corrigió el verificador. El corte espera un respaldo que preserve las credenciales vigentes y las variables de notificaciones de Render. No se aplicaron migraciones. Filtro por pasajero y cámara de seguimiento integrados y probados localmente. Cambios exclusivos del panel y backend, compatibles con las APK firmadas Chofer 3 y Pasajero 4. Sin cambio de contraseña. Se verificó con SHA-256 y pg_restore el respaldo actualizado del 2026-12-05 08:52 ART. Contiene ocho choferes con sus hashes, 12 pasajeros, 35 viajes con cero activos y dos tarifas. Quedan la comprobación en vivo durante el corte, las variables push en Render y la cuenta inicial del panel antes de migrar y publicar. El 2026-12-05 se constató que GitHub main sigue en a14a15f y el endpoint de sesión V2 devuelve HTTP 404 en Render. El despliegue Live informado corresponde al servicio existente y no acredita el corte V2. Respaldo vigente verificado. Pendientes el token Expo en Render y la preparación protegida de la cuenta inicial del panel antes de migrar y publicar. El propietario confirmó ambas variables push en Render. Se reemplazó la preparación de una contraseña de operador por autorización del navegador con un enlace privado de un solo uso. Pendientes las migraciones, el despliegue coordinado y la autorización del Chrome del propietario. Producción 2026-12-05. Respaldo verificado y transacción ensayada contra su restauración local. Supabase concilió las migraciones 001 a 014, 8 choferes con credenciales preservadas, 12 pasajeros, 35 viajes, 20 cancelaciones históricas auditadas y 0 activos. Admisión reabierta tras las comprobaciones. GitHub main en 57c56ac, backend Docker y OSRM en Render Free con inicio comprobado y panel V2 por su URL habitual. Ingreso directo del Chrome autorizado comprobado; API administrativa sin sesión devuelve 401. Se conservaron Chofer v3 y Pasajero v4. Pendiente la prueba física de extremo a extremo.
- **Última actualización** · 2026-12-05

## Limpieza de archivos locales

### LIM-01

- **Mejora** · Reducir el tamaño de Alberdi_V2 y preservar el funcionamiento del Panel, Pasajero y Chofer.
- **Prioridad** · P2
- **Estado actual** · IMPLEMENTADO
- **Archivos afectados** · Diez directorios android/app/build/intermediates de compilaciones históricas y las carpetas wsl-osrm, osrm-mapas y data de .env.pg-local.
- **Dependencias** · Ninguna para retirar los intermediarios. DEP-04 da contexto para conservar entregables y material de firma.
- **Criterios de aceptación** · Retirar archivos regenerables y conservar los proyectos activos, las dependencias, los datos locales y los entregables firmados.
- **Pruebas necesarias** · Validar rutas y ausencia de enlaces, comprobar la eliminación y comparar SHA-256 de entregables y archivos operativos seleccionados.
- **Resultado de las pruebas** · PowerShell en Windows. Se confirmó la eliminación de diez directorios (11493183616 bytes) y la integridad SHA-256 de 8 archivos, incluidos los entregables de VERSION_ONLINE. La limpieza se limitó a archivos intermedios de Gradle. Se conservaron código, contratos de API, sesiones, paquetes y firmas. Pendiente prueba funcional de los tres perfiles. Retiro del laboratorio local autorizado. PowerShell confirmó la baja de Alberdi-OSRM, la ausencia de las tres carpetas (4538814194 bytes) y SHA-256 idéntico para 9 archivos activos y entregables. El perfil local requiere reconstruir PostgreSQL y OSRM para volver a usarse. Las pruebas seguirán en producción con celulares físicos tras cada publicación autorizada.
- **Última actualización** · 2026-12-09

## Desarrollo compartido

### DEP-05

- **Mejora** · Compartir en GitHub una rama que permita clonar y trabajar Alberdi V2 con configuración local.
- **Prioridad** · P1
- **Estado actual** · IMPLEMENTADO
- **Archivos afectados** · README.md, PLAN_MEJORAS.md y cambios locales de Chofer, Pasajero, backend y Panel.
- **Dependencias** · DEP-03 y guías de esquema de BDD-03.
- **Criterios de aceptación** · Rama clonable con código actualizado, manifiestos, ejemplos de entorno e instrucciones de arranque.
- **Pruebas necesarias** · Comparar la rama remota con el commit local, clonar y revisar los archivos requeridos para instalar y configurar los cuatro componentes.
- **Resultado de las pruebas** · Windows y Node.js. Pasaron 22 comprobaciones de direcciones de Casilda y la revisión de sintaxis del backend. La revisión del contenido excluyó archivos de entorno privados, credenciales, dependencias instaladas, laboratorio y compilaciones firmadas. Pendiente validación funcional en celulares físicos.
- **Última actualización** · 2026-12-09
