# BDD-03 · Esquema reproducible de Alberdi V2

Estos archivos se prepararon para revisión. Su aplicación requiere autorización explícita, incluso en pruebas. El backend sigue sin ejecutar DDL al iniciar. `backend/schema.sql` se conserva como referencia histórica y los scripts JavaScript antiguos quedan fuera de las dos rutas de instalación.

## Orden por tipo de base

| Orden | Archivo | Base sin tablas Alberdi | Base existente |
| --- | --- | --- | --- |
| 0 | `auditar_esquema.sql` | Confirmar ausencia de tablas Alberdi. | Inventariar tablas, tipos, nulabilidad, valores por defecto, claves e índices, y verificar el destino fuera de SQL. |
| 1 | `000_base_nueva.sql` | Aplicar. Crea `usuarios`, `choferes`, `viajes` y `tarifas`. | Omitir. El archivo aborta si encuentra alguna de las seis tablas de la aplicación. |
| 2 | `001_ddl_extraido_del_arranque.sql` | Aplicar. | Aplicar solo si esa versión todavía no se registró como aplicada. |
| 3 | `002_completar_contrato.sql` | Aplicar. | Aplicar solo sobre la variante inventariada y ensayada. |
| 4 | `auditar_esquema.sql` y `auditar_datos.sql` | Confirmar columnas y restricciones y que la base siga vacía. | Conciliar conteos e importes disponibles antes y después. Revisar huérfanos, duplicados y estados. |
| 5 | `003_relaciones_e_indices.sql` | Aplicar. | Requiere revisión de huérfanos, FKs existentes, borrado de destinos, espacio y bloqueos. Preserva FKs equivalentes y crea las faltantes con `NOT VALID`. |
| 6 | `004_validar_relaciones.sql` | Aplicar. | Aplicar cuando no queden huérfanos que impidan validar. Si falla, la transacción revierte la validación y los registros se conservan. |

Registrar cada archivo aplicado por destino y en orden. Ejecutar cada archivo completo y detenerse al primer error. Los SQL numerados abren y cierran su propia transacción. `002` y `003` crean objetos con nombres versionados y no deben relanzarse si ya se aplicaron. Los archivos `auditar_*.sql` son de solo lectura y se pueden repetir. `auditar_datos.sql` presupone las columnas del contrato completo. Antes de ampliar una base parcial, obtener conteos e importes con las columnas que ya existan y una herramienta autorizada.

## Contrato cruzado con el backend

| Tabla | Operaciones revisadas y decisiones |
| --- | --- |
| `usuarios` | Registro, acceso, recuperación y datos de pasajero. Se agregan DNI, email, clave y código de recuperación como columnas opcionales, sin completar cuentas históricas. Índices por DNI, email y `lower(email)`. Revisar duplicados antes de decidir reglas de unicidad que podrían afectar registros existentes. |
| `choferes` | Login y administración, licencias, suspensión, GPS, documentos, vehículo y agregados. Se completan licencia y suspensión preservando la asignación de campos y los valores previos. Vehículos siguen en esta tabla. Se mantienen UUID de chofer y tipos actuales de patente y móvil en la base nueva. |
| `viajes` | Solicitud, asignación, espera, pagos, estados, historial y seguimiento. Se agregan campos del destino fijo y espera. Se conservan UUID en base nueva y ambos estados usados por el servidor, `en_viaje` y `en_curso`. En base existente se conserva `metodo_pago` con su definición instalada. En base nueva se adopta `varchar(50)` con valor por defecto `efectivo`, según la intención del DDL 001. |
| `tarifas` | La API consulta la fila con mayor ID y escribe los campos de espera y kilómetro extra. Si faltan las columnas, se agregan con valores por defecto de 0 y 1100 respectivamente. Si existen, quedan con sus valores y definiciones actuales. Acordar los importes para el entorno antes de probar cierres. |
| `destinos_fijos` | El contrato actual usa `nombre_destino` y `precio_fijo`. La variante histórica con `nombre` y `precio` conserva sus columnas e IDs. Se completan nulos desde la columna equivalente de cada fila. Si ambos valores discrepan, la migración aborta. Un disparador mantiene compatibles las escrituras futuras por cualquiera de los dos nombres. |
| `calificaciones` | Se mantiene el contrato `TEXT` de referencias que usa el backend, incluido el JOIN con `usuarios.id::text`. La 001 define el rango de estrellas al crear la tabla. El índice soporta consultas por chofer y fecha. La auditoría cuenta referencias ausentes, estrellas inválidas y más de una calificación por viaje. Convertir a UUID o agregar unicidad ahora podría alterar los resultados de una recalificación. La decisión sobre restricciones queda pendiente hasta acordar el comportamiento del endpoint y revisar los datos. |
| Liquidaciones | Las consultas financieras agregan el historial existente de `viajes` y sus joins. Los índices cubren fecha e historial por chofer y estado. El importe, comisión, distancia, medio de pago y comprobante permanecen en `viajes`. La limitación de 500 filas del panel corresponde a OPE-05. |

Las migraciones quedan limitadas al esquema que consume el backend actual. La autenticación de operadores y las políticas RLS, roles y Storage se tratan en AUT-01/BDD-04. El acceso a la API de datos de Supabase debe permanecer cerrado para estas tablas mientras se definen y prueban los permisos.

## Scripts históricos revisados

- `backend/init_db.js` solo aplica el esquema inicial. `backend/script.js` inspecciona columnas y no debe usarse para elegir el destino.
- `migration.js` y `backend/migrate.js` discrepan en columnas, valor inicial de espera y FK de destino. La primera creación condiciona qué versión queda instalada.
- `backend/update_db.js` mezcla DDL e inserción de tarifas. `backend/update_db2.js` combina DDL con actualización de fotos. `backend/update_db3.js` duplica el agregado de cierre manual.
- `backend/seedRates.js` contiene DDL, reemplazo de importes y borrado de destinos. `backend/setup_chofer.js`, `backend/seed_choferes.js` e `insert_test_data.js` escriben datos o cuentas. Estas utilidades no se encadenan al esquema versionado.

## Protección de datos y compatibilidad

- En una actualización histórica **omitir 000**. Esta ruta no borra filas ni objetos, ni cambia tipos o IDs en el lugar. El único relleno explícito copia valores equivalentes a celdas nulas de destinos. Los valores de tarifas, montos, comisiones, calificaciones, componentes de cobro y campos de perfil existentes se conservan. Las nuevas columnas con un valor por defecto introducen ese valor cuando no existía la columna.
- Una FK nueva usa `NO ACTION`, igual que la definición relacional histórica. En una base que antes permitía borrar un destino referenciado, el backend podría rechazar ese borrado tras aplicar 003, incluso antes de validar la FK. Probar el contrato del panel y aprobar ese impacto antes de ejecutar 003 en esa variante. Si hay una FK equivalente con otra acción, se mantiene.
- Comparar tipos, PK, datos y secuencias en la base objetivo. Detenerse ante IDs no UUID en rutas que esperan UUID, longitudes o precisiones distintas, valores por defecto ausentes, columnas adicionales obligatorias sin valor o catálogos de estados restrictivos. El panel puede seguir enviando las formas antiguas de ID. La compatibilidad de aplicaciones queda pendiente del ensayo.
- Revisar triggers adicionales y concurrencia en destinos. Tomar respaldo y ensayar restauración y conciliación antes de la ventana de cambio. Las operaciones DDL y la creación de índices pueden bloquear escrituras. Medir duración en una copia representativa y coordinar una ventana. Las restricciones nuevas empiezan a regir para escrituras nuevas con `NOT VALID`. [ALTER TABLE de PostgreSQL](https://www.postgresql.org/docs/current/sql-altertable.html)
- Si hubiera que revertir una versión de la aplicación, conservar los cambios aditivos cuando la versión anterior tolere el esquema. La reversión de la base se prepara desde el respaldo y el registro de transacciones del entorno. No se propone un SQL que borre columnas con datos.

## Preparar los destinos de prueba

1. **PostgreSQL local.** Preparar un servidor en loopback, una base vacía `alberdi_pruebas` y credenciales exclusivas. Verificar la versión del motor y usar una versión mantenida que coincida con la del proyecto Supabase de pruebas cuando esté disponible. El DDL usa `gen_random_uuid()` del motor, PL/pgSQL y catálogo PostgreSQL. No requiere PostGIS. [Funciones UUID de PostgreSQL](https://www.postgresql.org/docs/current/functions-uuid.html)
2. **Roles.** Reservar un rol de migración con permisos sobre el esquema objetivo y un rol de ejecución para el backend. Documentar y probar los permisos del segundo antes de habilitar el servicio. La preparación detallada de variables y red está en la [guía PRU-01](../../pruebas/pru-01/GUIA.md).
3. **Ejecución futura autorizada.** Conectar `psql` al destino confirmado en una sesión independiente, usando la configuración de credenciales local y `-X -v ON_ERROR_STOP=1 -f <archivo>` para cada paso de la tabla. Verificar previamente el nombre de la base y host. Evitar poner la cadena de conexión en comandos, archivos compartidos o resultados.
4. **Datos de pruebas.** Tras aprobar el esquema y los permisos, cargar mediante el panel una tarifa sintética de [fixtures.json](../../pruebas/pru-01/fixtures.json) y crear el resto de los casos con ese conjunto. Las migraciones no insertan tarifas ni cuentas. El backend necesita al menos una tarifa para estimar y cerrar viajes.
5. **Supabase independiente.** Crear el proyecto de pruebas con referencia y credenciales propias según la guía. Comprobar en el panel el destino y la versión PostgreSQL antes de usar una sesión autorizada. Los SQL no requieren comandos exclusivos de `psql`; pueden ejecutarse como archivos completos en el editor SQL del proyecto de pruebas. El perfil local del backend sigue rechazando la URI remota.

## Ensayo local del 2026-12-02

Se comprobó PostgreSQL y psql 19.0 en un clúster nuevo que escucha exclusivamente en `127.0.0.1:55432`. Se verificaron el PID, la dirección de enlace y el directorio de datos dentro del proyecto. Los reportes SQL del ensayo se guardaron en el directorio local ignorado del clúster.

| Base sintética | Ejecución | Resultado |
| --- | --- | --- |
| `alberdi_pruebas` | 000–004, auditorías y carga | 93 columnas, 3 FKs validadas, 10 índices agregados, 2 pasajeros, 3 choferes y 3 viajes. Sin referencias huérfanas. |
| `alberdi_bdd03_legacy` | 001–004 y auditorías | 95 columnas con el puente histórico. Se probó edición en ambas direcciones y rechazo al borrar un destino referenciado. |
| `alberdi_bdd03_canonica` | 001–004 y auditorías | 93 columnas. Se agregó y validó la FK faltante de destino. |
| `alberdi_bdd03_conflicto` | 001 y prueba negativa de 002 | PostgreSQL rechazó la divergencia de nombres. Se verificó que el valor divergente, los 3 viajes y el total permanecieron y que el DDL de 002 revirtió. |

Las dos variantes válidas conservaron la instantánea de IDs, referencias y montos. En cada una quedaron 3 viajes, 2500,00 de importe, 375,00 de comisión y 300,00 de espera. También conservaron las 2 calificaciones sintéticas del mismo viaje. Con el rol del backend y sin permiso `CREATE`, PostgreSQL aceptó las 74 consultas mediante `PREPARE`.

En el primer arranque del clúster, el sandbox de Windows impidió a `pg_ctl` crear el token restringido. El segundo arranque, autorizado fuera del sandbox, funcionó. La primera comprobación automática del mensaje de conflicto fue sensible al salto de línea. La ejecución con salida detallada confirmó el rechazo esperado y la auditoría confirmó la reversión.

## Pruebas pendientes

En el segundo ensayo local pasaron 18 comprobaciones HTTP. Incluyeron alta y acceso de pasajero y chofer, rechazo de registro duplicado y clave incorrecta, lectura y guardado de tarifas, solicitud, aceptación, inicio, finalización, seguimiento y liquidaciones. Un viaje ficticio con costo fijo y tres minutos de espera quedó finalizado con 5300,00 de importe, 795,00 de comisión y 300,00 de espera. Se observaron los eventos Socket.IO de solicitud, aceptación, inicio y cierre.

Quedan pendientes recuperación y suspensión de punta a punta, validación de FK con huérfanos y decisiones sobre unicidad y referencias de calificaciones. Los SQL usan funciones y DDL estándar de PostgreSQL y no necesitan una extensión espacial. La ejecución en PostgreSQL 19.0 local no verifica la versión ni los roles, permisos y configuración de un futuro proyecto Supabase. Confirmar esos datos y repetir el ensayo en un proyecto independiente antes de considerar compatibilidad efectiva con esa infraestructura.
## Corte de producción de Alberdi V2

La copia aislada del respaldo de Supabase se ensayó el 4 de diciembre de 2026
con PostgreSQL 19 en loopback. Se aplicaron 001 a 013 sobre las tablas operativas
existentes y se comprobó igualdad de todas las columnas históricas de 8 choferes,
12 pasajeros, 35 viajes y 2 tarifas. La FK de profiles hacia auth.users requiere
el esquema administrado por Supabase y quedó fuera de la copia operativa.
Las migraciones 005, 006 y 010 toman el tipo de la PK referenciada. Identificadores
de operador, cotización, publicidad y solicitud continúan usando UUID.

### Ventana y orden

1. Confirmar aviso a los choferes y detener la recepción de solicitudes en los
   clientes y el panel. Desactivar el despliegue automático de ambos servicios
   durante el corte y registrar los identificadores de los despliegues vigentes.
2. Verificar el proyecto Supabase de Alberdi y capturar un respaldo cifrado
   actualizado. Comparar su inventario con producción y conservar el manifiesto
   de tablas, secuencias, restricciones y objetos de Storage.
3. Comprobar en la base que no quedan solicitudes o viajes activos. Ejecutar la
   comprobación inmediatamente antes del cambio, con la admisión detenida.

   ```sql
   SELECT count(*) AS viajes_activos
   FROM public.viajes
   WHERE estado IN ('solicitado', 'en_camino', 'en_viaje', 'en_curso')
      OR requiere_cierre_manual IS TRUE;
   ```

4. Verificar los orígenes HTTPS, el rol runtime y TLS con verificación del host.
   Proveer el administrador V2 con un hash bcrypt por un canal protegido y
   verificar el acceso. Verificar también el proveedor de rutas para el área,
   el almacenamiento de adjuntos y el enlace público de seguimiento.
5. Omitir 000. Ejecutar los archivos numerados 001 a 013 que falten, con
   ON_ERROR_STOP, y registrar cada transacción completada. Detener el corte si
   cambia un dato histórico o falla una restricción. Comparar filas existentes,
   hashes de contraseña, IDs y secuencias con el respaldo inmediatamente anterior.
6. Publicar el commit validado en main y desplegar primero el backend. Verificar
   HTTPS, sesiones con IDs enteros, Socket.IO, búsqueda y rutas. Desplegar el panel
   y verificar sesión de operador. Volver a habilitar admisión tras un viaje
   controlado y distribuir las APK firmadas. Google Play queda fuera del corte.

### Reversión

Ante un fallo antes de reabrir admisión, mantener la ventana cerrada y restaurar
los despliegues anteriores de Render junto con sus variables. Conservar el
esquema aditivo si la versión anterior funciona con él. Una migración fallida
revierte su propia transacción y las anteriores se identifican por el registro
de la ventana. Si el problema exige restaurar datos, restaurar el respaldo primero
en aislamiento, reconciliar cambios posteriores y validar el inventario antes
de sustituir datos de producción. Si la admisión ya volvió a habilitarse,
cerrarla nuevamente y respaldar los viajes nuevos antes de revertir.
