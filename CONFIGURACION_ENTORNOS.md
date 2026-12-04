# Configuración de Alberdi V2

Cada componente tiene un `.env.example`. Usar el ejemplo como referencia para crear un `.env` local o configurar el entorno de compilación. Los valores ficticios se reemplazan con los del entorno correspondiente. Las variables de Render y EAS se configuran en esos servicios cuando se autorice el despliegue.

| Componente | Variables |
| --- | --- |
| Backend | `ALBERDI_ENV`, `DATABASE_URL`, `OPERATOR_WEB_URL`, `PASSENGER_WEB_URL`, `DRIVER_WEB_URL`, `PORT`. Producción requiere `ALBERDI_ALLOW_PRODUCTION=true` y `ALBERDI_SUPPORT_PHONE` en formato internacional sin signo. |
| Correo y recuperación | `EMAIL_USER` y `EMAIL_PASS` juntos habilitan correo. En desarrollo y pruebas también se exige `SMTP_HOST` en loopback y `SMTP_PORT`. `PASSWORD_RESET_KEY` debe ser un secreto estable de 32 bytes en hexadecimal. Sin clave o transporte, la solicitud responde de forma uniforme y no emite un código. |
| Panel | `VITE_ALBERDI_ENV`, `VITE_ALBERDI_API_URL`, `VITE_ALBERDI_SUPPORT_PHONE` y, solo para un build productivo, `VITE_ALBERDI_ALLOW_PRODUCTION=true`. |
| Apps | `EXPO_PUBLIC_ALBERDI_ENV`, `EXPO_PUBLIC_ALBERDI_API_URL` y, solo para un build productivo, `EXPO_PUBLIC_ALBERDI_ALLOW_PRODUCTION=true`. Las claves cliente de Maps se toman de `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` y `ALBERDI_GOOGLE_MAPS_ANDROID_API_KEY`. Ambas se incorporan al artefacto que las usa. |

Los perfiles válidos son `development`, `test` y `production`. Para desarrollo y pruebas, separar bases y servicios aunque compartan host. El backend acepta PostgreSQL y enlaces de portada en loopback. El panel usa un backend en loopback. Las apps además aceptan IP privada para el emulador o un equipo de la LAN. Usar `10.0.2.2` solo en el emulador Android. Para Expo Web en la misma máquina, configurar `127.0.0.1`. Los perfiles productivos de los clientes requieren HTTPS y habilitación explícita. Los servidores de desarrollo del panel y de Expo no deben operar contra producción.

Pasar las variables de ambos proyectos Expo al proceso que evalúa `app.config.js` y al bundler. En builds remotos, declarar el entorno EAS correspondiente. Las claves distribuidas en apps se restringen por cliente y API. Nunca colocar contraseñas PostgreSQL, SMTP o de firma en variables `VITE_*` ni `EXPO_PUBLIC_*`.

Para rutas, `ALBERDI_ROUTE_FIXTURES=true` habilita recorridos ficticios únicamente en modo `test`. `ALBERDI_OSRM_ORIGIN` permite configurar un OSRM propio en loopback. Sin una fuente de rutas disponible, la consulta devuelve un error de ruta no disponible. [Guía de rutas](pruebas/pru-01/RUTAS.md)

Para altas de chofer, enviar una contraseña explícita en el flujo existente. Si un consumidor histórico omite el campo, se requiere `DRIVER_INITIAL_PASSWORD` configurada para conservar ese comportamiento durante la transición. La sustitución del mecanismo de contraseña inicial compartida corresponde a SEG-03. Las utilidades de datos de prueba que necesitan una contraseña exigen `FIXTURE_DRIVER_PASSWORD` y quedan limitadas a una base local. El backend enviará a los servicios externos de mapas o recursos públicos cuando se usen las funciones que los requieren. En pruebas sin red, simular esos servicios.

## Migración y compatibilidad

En el laboratorio, DAT-03 guarda los adjuntos privados nuevos bajo `.env.pg-local/private-attachments` y referencia los objetos en las columnas existentes. Incluir ese directorio junto con la base en un respaldo del laboratorio. Los entornos alojados requieren su propio adaptador privado antes de habilitar cargas. Consultar la [guía de seguridad](pruebas/pru-01/SEGURIDAD.md).

`backend/migrations/001_ddl_extraido_del_arranque.sql` contiene el DDL que existía en el arranque. Requiere `public.viajes` y `public.choferes`. Agrega las columnas ausentes y crea `public.calificaciones` si falta, en una transacción. Mantiene tipos, valores predeterminados y filas existentes. Con autorización y respaldo, verificar el esquema real y aplicar solo con el rol de migración. Registrar versión y resultado fuera del proceso web. Si una estructura existente difiere de lo esperado, resolver la diferencia antes del despliegue. El arranque conserva la limpieza operativa de presencia, que escribe datos de estado.

Los scripts históricos quedan separados del servidor y solo aceptan bases en loopback. La migración 001 por sí sola no reconstruye la base. La [guía de migraciones BDD-03](backend/migrations/README.md) define rutas separadas para una instalación nueva y una actualización aditiva. Ambas requieren verificación en una base de pruebas y autorización antes de ejecutarse. Para rollback de la aplicación, conservar el esquema aditivo cuando sea compatible para evitar borrar datos nuevos.

## Rotaciones pendientes de autorización

- PostgreSQL de Supabase. Identificar las cuentas expuestas por las tres cadenas históricas, comprobar su alcance, actualizar consumidores autorizados y revocar las credenciales reemplazadas. Revisar el historial con acceso autorizado.
- Google Maps. Identificar las claves antes embebidas y sus restricciones, preparar los reemplazos y comprobar las apps antiguas antes de revocar. Los APK instalados conservan las claves y destinos con los que se compilaron.
- Contraseñas estáticas históricas de choferes. Confirmar qué cuentas reales pudieron recibirlas e invalidarlas coordinadamente. Las utilidades de prueba deben usar credenciales ficticias distintas.
- SMTP y Supabase SDK. Revisar inventario e historial autorizados. Rotar solo contraseñas o claves privadas cuya exposición se confirme. El SDK de Supabase del backend se retiró de la inicialización porque no tenía consumidores directos en el código revisado.
