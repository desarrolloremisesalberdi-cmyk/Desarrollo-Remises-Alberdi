# Validación y publicación de los avisos de Alberdi V2

## Compatibilidad con producción · 2026-12-10

Se comparó el commit `9797498` con la revisión `84b2f96` de `main` observada en GitHub. El cambio no toca el código del backend, las migraciones, las rutas de las APK, los cuerpos de las solicitudes ni sus manejadores de sesión y recuperación. Las APK firmadas apuntan al backend HTTPS actual. Siguen vigentes las pruebas anteriores de firma y actualización.

Se consultó Render sin credenciales y sin ejecutar operaciones de escritura. La portada respondió HTTP 200 y Socket.IO respondió HTTP 200 al protocolo Engine.IO 4, con WebSocket anunciado. Sesión, viaje activo, tarifas, cobertura y destinos devolvieron HTTP 401 a un cliente sin sesión. Seguimiento sin token devolvió HTTP 404 con la respuesta JSON prevista. Esto comprueba el acceso y la protección de las rutas, con el viaje autenticado pendiente de comprobar en los dos teléfonos.

Las tres interfaces enlazadas desde la portada de Alberdi también respondieron HTTP 200. Estos enlaces identifican los portales públicos. El vínculo de cada servicio con su repositorio y rama se verifica en Render antes de desplegar. [Operador](https://remises-alberdi-sd51.onrender.com/) · [Chofer](https://remises-choferes-3lbn.onrender.com/) · [Pasajero](https://remises-clientes-1fu5.onrender.com/).

## Prueba desde los dos teléfonos

1. Coordiná una franja con la base y avisá que harán un solo viaje real de prueba en Casilda. Usá las cuentas de Chofer y Pasajero ya autorizadas para el viaje y un trayecto corto. La solicitud y el cierre quedarán en el historial habitual.
2. Instalá Chofer v6 sobre Chofer y Pasajero v8 sobre Pasajero desde `VERSION_ONLINE/Avisos-20261210`. En ambos teléfonos, iniciá sesión si hace falta y habilitá las notificaciones y la ubicación precisa. En Chofer, concedé ubicación en segundo plano cuando la app lo solicite. Confirmá que los dos mapas muestran su ubicación actual. [Permisos de ubicación en Android](https://support.google.com/android/answer/6179507?hl=es).
3. En Chofer, poné el móvil en servicio y volvé a Inicio o bloqueá la pantalla con la app en segundo plano. Desde Pasajero usá la ubicación actual, elegí un destino y pedí el móvil acordado. Verificá que al Chofer le llegue el aviso de oferta y que al abrirlo aparezca la solicitud vigente. Al aceptar, Pasajero debe ver al chofer en camino.
4. Con el vehículo detenido, abrí la navegación del Chofer y comprobá que guía al punto de encuentro. Durante un tramo seguro, dejá la app Chofer en segundo plano y comprobá desde Pasajero que la posición avanza. Al volver a Chofer debe seguir el mismo viaje y recuperar la posición sin duplicar el pedido.
5. En la llegada, dejá Pasajero en segundo plano y, con el vehículo detenido, confirmá la llegada desde Chofer. Anotá qué aviso recibe el Pasajero y si al abrir la app recupera el estado correcto. Marcá **Pasajero a bordo** y comprobá que la guía ahora apunta al destino. Durante otro tramo corto, probá el retorno desde la pantalla bloqueada. Si falla la señal durante el recorrido, el sistema debe recuperar el mismo viaje al reconectar.
6. En destino, con el vehículo detenido, finalizá desde Chofer y completá el pago que corresponda al viaje acordado. Comprobá el cierre, el importe y una sola entrada en el historial. Anotá hora, modelo y versión de Android, datos móviles o Wi-Fi, y qué pantalla o aviso falló si ocurre. Evitá incluir documentos, números de teléfono, contraseñas o enlaces privados en las evidencias.

## Corte en Render

La rama se puede respaldar en GitHub por separado de producción. Antes de desplegar, verificar en cada servicio la cuenta institucional, el nombre del servicio, el repositorio y el commit conectado. Registrar los despliegues activos para poder revertirlos. Continuar tras la prueba de teléfonos y en una ventana sin viajes activos, coordinada con la base. Publicar la revisión comprobada en los servicios que sirven las interfaces modificadas. Este cambio no requiere desplegar el backend ni ejecutar migraciones.

Después del despliegue comprobar que cada servicio muestra la revisión prevista, que el panel abre con la sesión institucional y que el portal responde a un enlace de seguimiento válido de prueba. Confirmar toasts y confirmaciones en los servicios actualizados. Si aparecen fallos de acceso, seguimiento, notificación o viaje, revertir el servicio afectado al despliegue previamente registrado.

## Resultado del corte · 2026-12-10

| Sitio | En vivo | Revisión anterior |
| --- | --- | --- |
| Operador y Seguimiento | [`bbfab75`](https://dashboard.render.com/static/srv-daqqnbnavr4c73971ju0/deploys/dep-dcdaetl6e07s73ethkf0) | `84b2f96` |
| Chofer web | [`bbfab75`](https://dashboard.render.com/static/srv-daqqmndg1s2s73ejgtgg/deploys/dep-dcdagv6tlv9c73b783ag) | `f01b56a` |
| Pasajero web | [`870bef7`](https://dashboard.render.com/static/srv-daqqlk7avr4c7396qfdg/deploys/dep-dcdaj73ncjis73a96j50) | `f01b56a` |

El propietario autorizó el corte con la prueba física pendiente y confirmó que no había viajes pendientes. La revisión se desplegó manualmente y Render desactivó Auto-Deploy en los tres sitios. El backend quedó en su despliegue vigente.

Se canceló antes de su publicación un intento de Pasajero que seleccionó `main`. El intento con `bbfab75` falló por una dependencia ausente en GitHub. `870bef7` agregó el componente de atribución y los archivos existentes de búsqueda aproximada de Casilda. La exportación web local y el nuevo build de Render pasaron. Los datos de direcciones proceden de OpenStreetMap y se distribuyen bajo ODbL. [Atribución y licencia](https://www.openstreetmap.org/copyright).

En Operador se configuró la regla Rewrite de `/track/*` a `/index.html`. La ruta directa devolvió HTTP 200 y un enlace sin token mostró el aviso de enlace inválido con opción de cierre. Las tres portadas y sus bundles respondieron HTTP 200. Los tres bundles contienen la interfaz nueva de avisos. Queda pendiente comprobar un enlace vigente durante el viaje de prueba.
