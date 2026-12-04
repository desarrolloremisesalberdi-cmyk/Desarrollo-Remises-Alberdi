# PRU-01 · Entorno aislado de Radio Taxis Alberdi V2

El circuito local usa PostgreSQL en loopback, un backend local y tres clientes locales. El proyecto Supabase alojado de pruebas se prepara por separado. El código actual rechaza hosts PostgreSQL remotos en `development` y `test`. Conservar esa protección y reservar el proyecto alojado para una fase posterior con configuración y autorización explícitas.

**Estado del laboratorio:** PostgreSQL 19.0 está disponible. El clúster aislado del proyecto usa `127.0.0.1:55432`. El servicio general en 5432 no se usa. El `.env` del backend ya contiene la conexión a `alberdi_pruebas` y pasó el preflight. Las migraciones autorizadas de este ensayo ya se aplicaron a las bases nuevas del laboratorio. Consultar el [registro de ejecución](../../backend/migrations/README.md) antes de cualquier repetición.

## 1. Preparar PostgreSQL local

El inventario del 2026-12-02 confirmó Node.js 24.16.0 y npm 11.13.0. No se detectaron PostgreSQL ni Docker en los comandos, servicios y rutas habituales de Windows. La enumeración de WSL devolvió acceso denegado. El camino recomendado es instalar PostgreSQL nativo con su cliente de línea de comandos `psql` y reservar un clúster dedicado para esta prueba. Docker y pgAdmin son opcionales. Elegir un puerto libre, por ejemplo 55432 si está disponible, y comprobar que el servidor escuche solo en loopback. [Instalador oficial de PostgreSQL para Windows](https://www.postgresql.org/download/windows/)

1. Usar una instancia local de PostgreSQL que escuche en loopback. Comprobar en la herramienta de administración que el servidor y el puerto sean los locales. Un túnel a un servidor remoto también puede escuchar en loopback, por lo que hay que comprobar de qué proceso es el puerto antes de usarlo.
2. Crear, cuando esté disponible la instancia local, una base vacía `alberdi_pruebas` desde la interfaz de administración. Elegir un rol de administración de esa instancia y reservar un usuario de aplicación `alberdi_pruebas` con contraseña local única. El usuario de ejecución necesita los permisos sobre tablas y secuencias que se definan al preparar el esquema. Evitar concederle DDL o reutilizar cuentas de otros entornos.
3. Dejar la base vacía hasta que se apruebe el esquema y se autorice explícitamente su aplicación. Repetir este circuito con otra base y credenciales si se necesita un entorno de desarrollo separado de pruebas.

## 2. Preparar las variables

Desde la raíz, si todavía no hay archivos `.env` en los destinos, copiar las plantillas siguientes. Si ya existe alguno, revisar su perfil sin imprimirlo y conservar sus valores fuera de la copia de pruebas.

En esta copia se prepararon los cuatro `.env` a partir de las plantillas. El del backend ya usa credenciales exclusivas del laboratorio. Los archivos de entorno quedan excluidos por `.gitignore`.

| Plantilla en `pruebas/pru-01/env/` | Destino | Qué completar |
| --- | --- | --- |
| `backend.env.example` | `backend/.env` | Mantener `ALBERDI_ENV=test` y `ALBERDI_ALLOW_PRODUCTION=false`. En `DATABASE_URL`, completar usuario, contraseña local codificada para URL y puerto. Mantener `127.0.0.1` y `alberdi_pruebas`. Mantener `PORT=3000` y los tres enlaces web, o ajustar los puertos en todos los consumidores. |
| `web-operador.env.example` | `web-operador/.env` | Mantener `VITE_ALBERDI_ENV=test`, `VITE_ALBERDI_ALLOW_PRODUCTION=false` y `VITE_ALBERDI_API_URL=http://127.0.0.1:3000`. Dejar `VITE_ALBERDI_SUPPORT_PHONE` vacío para la prueba básica y omitir acciones de contacto. |
| `app-chofer.env.example` | `app-chofer/.env` | Mantener `EXPO_PUBLIC_ALBERDI_ENV=test` y `EXPO_PUBLIC_ALBERDI_ALLOW_PRODUCTION=false`. Elegir `EXPO_PUBLIC_ALBERDI_API_URL` según dispositivo. Las claves de mapas quedan vacías en la prueba inicial. |
| `app-pasajero.env.example` | `app-pasajero/.env` | Usar la misma configuración de entorno y destino local que la app de chofer. |

- En el backend, `OPERATOR_WEB_URL`, `PASSENGER_WEB_URL` y `DRIVER_WEB_URL` apuntan a los puertos 5173, 8081 y 8082. Dejar `ALBERDI_SUPPORT_PHONE`, `DRIVER_INITIAL_PASSWORD` y `FIXTURE_DRIVER_PASSWORD` vacíos en la prueba básica. Para altas de chofer, ingresar una contraseña local descartable al crear cada cuenta.
- Para recuperación por correo, dejar `EMAIL_USER`, `EMAIL_PASS`, `SMTP_HOST` y `SMTP_PORT` vacíos hasta disponer de un capturador SMTP local con autenticación y sin reenvío. `SMTP_HOST` debe ser loopback. Si se prueba la recuperación sin SMTP, usar exclusivamente las cuentas ficticias y tratar el código devuelto por el flujo actual como un dato sensible.
- Usar `127.0.0.1` en el mismo equipo, `10.0.2.2` en el emulador Android o una IP privada del equipo anfitrión en un dispositivo de laboratorio. Verificar qué máquina escucha en esa IP. Para probar mapas funcionales más adelante, completar `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` y `ALBERDI_GOOGLE_MAPS_ANDROID_API_KEY` con claves restringidas y exclusivas de pruebas. El panel y el seguimiento pueden cargar teselas y otros recursos públicos aun sin esas claves. Mantener bloqueados esos destinos en un ensayo sin red.
- No agregar `SUPABASE_URL`, `SUPABASE_ANON_KEY` ni claves de Supabase al frontend. Esta versión usa PostgreSQL desde el backend y no consume Supabase Auth ni SDK de Storage. Ningún secreto de base, correo o firma pertenece a `EXPO_PUBLIC_*` ni `VITE_*`.

Ejecutar en una terminal local limpia `node pruebas/pru-01/preflight.cjs`. Revisa los cuatro archivos, rechaza perfiles ajenos a pruebas y detecta variables superpuestas. Con `--plantillas` inspecciona únicamente las plantillas ficticias. No imprime valores ni conecta servicios.

## 3. Crear manualmente el proyecto Supabase de pruebas

1. Entrar al panel de Supabase y elegir **New project** en la organización autorizada. Crear uno nuevo con un nombre inequívoco, por ejemplo `alberdi-v2-pruebas`. Elegir la región acordada con quien administre la cuenta.
2. Generar una contraseña nueva y exclusiva para ese proyecto y guardarla en el gestor autorizado. Registrar por separado el nombre y la referencia del proyecto nuevo. Comprobar la referencia en la cabecera del panel antes de cualquier operación posterior.
3. Abrir **Connect** dentro del proyecto nuevo. Registrar host, puerto, tipo de conexión y usuario previstos. Para una futura conexión PostgreSQL persistente, revisar la opción directa si hay conectividad compatible o **Session pooler** si se necesita IPv4. Si se usa el pooler, comparar también la referencia del proyecto en el usuario. Mantener la URI completa en el gestor de secretos y fuera de chats, documentación o plantillas. [Conexión a PostgreSQL en Supabase](https://supabase.com/docs/guides/database/connecting-to-postgres)
4. Dejar el proyecto sin datos de Alberdi, tablas de aplicación, buckets públicos, integraciones ni usuarios reales. Antes de aplicar un esquema, acordar permisos del rol de aplicación, migraciones y políticas RLS/Storage. Por ahora, no ejecutar SQL ni importar un respaldo.
5. Mantener la URI alojada fuera de los cuatro `.env` de esta guía. Si una fase posterior autoriza conectar la aplicación a ese proyecto, deberá diseñar una habilitación específica para la referencia exacta de pruebas y verificar TLS. No cambiar el modo a `production` ni usar un túnel para eludir el control actual.

## 4. Resultado de la revisión estática del esquema

El esquema histórico y la 001 por sí solos no reconstruyen una base utilizable. BDD-03 preparó una [secuencia versionada de instalación y actualización](../../backend/migrations/README.md), todavía pendiente de ensayo en PostgreSQL. Los puntos de la tabla describen los faltantes y variantes del esquema histórico que motivaron esa secuencia.

| Área | Inconsistencia o faltante | Impacto |
| --- | --- | --- |
| `usuarios` | El esquema y las migraciones revisadas no agregan `dni`, `email`, `clave` ni `reset_token`. | Fallan registro, acceso o recuperación. |
| `choferes` | Faltan `licencia_vencimiento` y `suspendido`. La 001 agrega foto de carnet, tipo de chofer y datos de calificaciones. | Fallan alta, login, suspensión o consultas del panel. |
| `destinos_fijos` | `migration.js` usa `nombre` y `precio`. `backend/migrate.js` usa `nombre_destino` y `precio_fijo`, que espera la API. `IF NOT EXISTS` deja la primera definición instalada. | Una tabla presente puede seguir siendo incompatible. |
| `viajes` | La FK de `destino_fijo_id` depende del orden de scripts. Los campos de costo fijo y espera quedan fuera del esquema base y de la 001. `metodo_pago` ya existe en base como `VARCHAR(20)` y la 001 no lo convierte a `VARCHAR(50)` ni cambia el valor por defecto si está presente. Los flujos también alternan `en_viaje` y `en_curso`. | Pueden fallar solicitudes y cierres, o quedar relaciones y estados inconsistentes. |
| `tarifas` | `precio_espera_hora` tiene valores por defecto distintos entre scripts. `precio_km_extra` se agrega desde `seedRates.js`, que también escribe datos. No hay tarifa inicial en el esquema. | Configuración, estimación y cierre requieren columnas y una tarifa inicial acordada. |
| `calificaciones` | La 001 incluye referencias `TEXT`, sin FK ni unicidad por viaje en el DDL. | Hay que evaluar datos y restricciones sin afectar agregados históricos. |
| Operadores y permisos | No hay tabla ni flujo de autenticación de operadores, ni políticas RLS/Storage versionadas en el SQL revisado. | Las identidades de operador son casos funcionales hasta AUT-01. El panel debe mantenerse aislado. |

La guía de BDD-03 define el orden reproducible. BDD-04 cubre los permisos. Primero probar instalación desde cero y luego actualización sobre esquemas históricos representativos, con autorización expresa.

## 5. Datos ficticios

[`fixtures.json`](fixtures.json) es un conjunto de datos de prueba sin conexión ni carga automática. Sus referencias legibles se convierten a identificadores reales de la base de pruebas cuando se apruebe un importador o se creen los datos desde las pantallas. Los vehículos se guardan con el chofer en el esquema actual. Las identidades de operador permiten describir pruebas de roles, pero no se pueden iniciar sesión todavía. Para datos de prueba autenticables, crear usuarios desde el flujo local con contraseñas descartables y sin reutilizar credenciales.

Escenarios incluidos: pasajero regular y jubilado, móvil libre, ocupado y suspendido, viaje finalizado con espera y comisión, viaje activo para recuperar y solicitud interurbana con tarifa fija. Al materializar los casos, asignar fechas relativas al ensayo, marcar `ultima_conexion` reciente para los móviles conectados y usar documentos sintéticos si una pantalla exige una imagen. El importe de un viaje histórico es un dato fijo para conciliación. Los montos esperados del cálculo nuevo se aprobarán en TAR-01/TAR-02.

## 6. Instalar y ejecutar después de superar los controles

Usar Node 24.3 o posterior de la rama 24 para este kit. Los lockfiles revisados admiten Node 24.16. En cada uno de los cuatro directorios, ejecutar `npm.cmd ci` en PowerShell, con acceso aprobado al registro de paquetes o un caché previamente preparado. `npm.cmd ci --offline` requiere un caché completo. Conservar los lockfiles y evitar actualizaciones de dependencias en esta tarea.

| Terminal | Directorio | Comando |
| --- | --- | --- |
| Backend | raíz del proyecto | `node pruebas/pru-01/backend-local.cjs`, después de pasar el preflight. El lanzador limita la escucha a loopback y deshabilita las solicitudes HTTP externas del backend. |
| Panel | `web-operador` | `npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort` |
| Pasajero web | `app-pasajero` | `node --env-file=.env node_modules/expo/bin/cli start --web --localhost --port 8081` |
| Chofer web | `app-chofer` | `node --env-file=.env node_modules/expo/bin/cli start --web --localhost --port 8082` |

Para Expo, activar `EXPO_OFFLINE=1` y `BROWSER=none` en la terminal que lance cada app. La CLI instalada considera incompatibles las opciones `--offline` y `--localhost`.

En el ensayo funcional, los cuatro `npm ci` completaron tras descargar los faltantes del caché desde el registro npm. El primer arranque de Vite falló con `spawn EPERM` dentro del sandbox. El reintento autorizado en loopback funcionó. Los cuatro servidores respondieron con HTTP 200.

Un navegador de laboratorio, con solicitudes externas bloqueadas, abrió el panel y los dos clientes Expo. Se comprobaron el listado de choferes, los dos inicios de sesión, las llamadas a finanzas, destinos y tarifas y la conexión Socket.IO de cada cliente contra el backend local. En este modo se pueden probar cuentas y viajes con datos ya disponibles. Geocodificación, teselas y autocompletado externo quedan fuera del ensayo.

Usar un navegador de pruebas limpio. Ya con la base preparada, abrir la portada de backend, comprobar los tres enlaces y probar el alta, ingreso y solicitud con datos ficticios. En el panel, comprobar disponibilidad, suspensión, seguimiento y finanzas de los viajes ficticios. Reiniciar un cliente durante el viaje activo y registrar cómo se recupera. Una discrepancia se registra como resultado, sin corregir lógica de negocio dentro de PRU-01.

Para Android, usar un emulador de laboratorio sin los APK de producción. Ajustar la URL al anfitrión, usar la cadena de herramientas Android local y comprobar compatibilidad de permisos y HTTP del build. La configuración actual conserva ambos paquetes productivos. La variante con identificador independiente y la prueba de instalación paralela siguen pendientes. Evitar instalar estos artefactos sobre las apps operativas.

## 7. Lista de comprobaciones antes de cada ejecución

- [ ] Los cuatro perfiles indican `test` y las tres opciones de habilitación de producción están en `false`. El preflight pasa en la misma sesión de terminal.
- [ ] El puerto de base corresponde al PostgreSQL local y a `alberdi_pruebas`. No hay túneles, proxies ni variables heredadas que apunten a producción.
- [ ] Las solicitudes HTTP, Socket.IO y tracking usan el backend local. El navegador, el emulador y, si corresponde, el firewall muestran solo los destinos de pruebas permitidos. Probar el rechazo de una URL remota **ficticia** en lugar de usar la de producción.
- [ ] No hay credenciales reales ni clientes productivos en el navegador o emulador. Se usan perfiles limpios, datos sintéticos y, si se habilita correo, un capturador SMTP aislado.
- [ ] Render, GitHub, EAS y Google Play quedan fuera de esta ejecución. No se ejecutan los scripts históricos `migrate.js`, `update_db*.js`, `seedRates.js` ni utilidades de carga contra bases remotas.
- [ ] Confirmar la autorización y el registro de migraciones antes de cada ensayo. Las bases ya creadas se conservan y no se reaplican sus migraciones.
- [ ] Se documentan fecha, perfiles, versión de Node, puertos, casos, resultado y evidencia redactada antes de marcar una tarea como verificada.
