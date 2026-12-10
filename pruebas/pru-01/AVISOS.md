# Avisos y confirmaciones de Radio Taxis Alberdi V2

Cambio UX-01 · 2026-12-10

| Interfaz | Hallazgos y tratamiento |
| --- | --- |
| Operador | Alertas de cierre manual, alta y edición de chofer, credenciales, destinos y comprobantes. Confirmaciones de suspensión y eliminación de destino. Se añadieron toasts a operaciones de publicidad y despacho telefónico. Se conservó el diálogo de baja de chofer con su comprobación escrita. |
| Chofer web y Android | Avisos de GPS, asignación, cancelación, llegada, comprobantes y cierre. Se mantienen la confirmación para cancelar y la confirmación del punto de encuentro alternativo. |
| Pasajero web y Android | Avisos de GPS, registro, solicitud, comprobantes, pago, viaje y calificación. En Android se conservan las opciones para elegir otro chofer y para cancelar. La recuperación continúa a la siguiente pantalla en el momento en que la operación tiene éxito. |
| Seguimiento | El enlace inválido o vencido y la pérdida de conexión usan un toast de error. Ante un corte temporal, el portal conserva el mapa y retira la posición del móvil hasta recibir una ubicación vigente. |
| Avisos del sistema operativo | Se conservaron los permisos de GPS y fotos, los avisos push, el sonido de oferta y los mecanismos de segundo plano. Los estados de viaje, los mensajes de validación junto a campos y los errores dentro del diálogo de baja conservan su contexto. |

Los toasts indican el tipo con texto, símbolo y color. Los éxitos duran cinco segundos y los avisos informativos y advertencias duran ocho. Los errores quedan hasta que el usuario los cierra o, en Seguimiento, se restablece la conexión o se abandona la pantalla. Las confirmaciones web conservan el foco y admiten cancelar con Escape. Android permite cancelar con Atrás.

Los errores de operación usan mensajes definidos en el cliente. La actualización conserva API, sesiones, paquetes Android, tarifas y estructura de datos. Chofer reserva versionCode 6 y Pasajero versionCode 8 sobre las APK previas 5 y 7.

## Pruebas

| Entorno | Comprobación | Resultado |
| --- | --- | --- |
| Windows, Vite | Compilación del panel y ruta de seguimiento | Correcta con `vite build --configLoader native`. |
| Windows, Expo y Hermes | Exportación de los bundles web y Android de Chofer y Pasajero | Correcta con `expo export --platform android --platform web`. |
| Chrome local, 390 × 844 y 1280 × 900 | Variantes, deduplicación, ancho, transparencia a los eventos fuera del toast, desaparición del éxito, cierre manual del error, texto sin HTML, foco inicial y restaurado, cancelar, confirmar y cierre del diálogo | PASS en ambos tamaños con `node pruebas/pru-01/avisos-chrome.cjs`. |
| Chrome local, panel compilado y respuestas simuladas | Enlace inválido y viaje en curso seguido de un HTTP 503. Se comprobó el toast, el indicador «Reconectando», la permanencia del mapa y la retirada del marcador del móvil. | PASS en ambos escenarios. Sin solicitudes a producción. |
| Auditoría estática | Búsqueda de `alert`, `confirm`, `prompt`, `Alert.alert` y `ToastAndroid` en los puntos de entrada y el código fuente de las cuatro superficies | Cero llamadas restantes. |
| Windows, Gradle offline y Android Build Tools 36.0.0 | Compilación, alineación y firma de las APK. Comparación con las versiones distribuidas mediante `apksigner` y `aapt`. | Chofer 6 y Pasajero 8 conservan paquete, certificado de distribución y configuración nativa de Maps. Se comprobaron HTTPS, tráfico HTTP en claro deshabilitado y las arquitecturas ARM previas. Esta compilación incluye también x86 y x86_64. |
| Emulador Android 37.0 sin conexión | Actualización mediante `adb install -r` desde Chofer 5 y Pasajero 7. Arranque, paso a segundo plano desde la pantalla inicial y retorno. | Ambas instalaciones dieron `Success`. Las actividades iniciaron con `Status: ok` y conservaron el proceso al volver a primer plano. |

APK locales en `VERSION_ONLINE/Avisos-20261210`.

| APK | SHA-256 |
| --- | --- |
| `Alberdi_Chofer_v6.apk` | `51739b693350e642e40f0c2cf187ccbc5d7034215739e1d90f7e1dcede2f0551` |
| `Alberdi_Pasajero_v8.apk` | `8e7f5f2690c78b6561b1b968435ea5bd070068cfb5923d1881b72c735a6eab7f` |

Quedan pendientes las pruebas de viaje real, navegación, GPS y avisos push con Android en segundo plano. La publicación requiere verificar identidad y proyecto activo en los servicios correspondientes.
