# Propuesta de PWA del pasajero

La PWA se plantea como un cliente adicional de la API. La demostración y las APK nativas mantienen su planificación. Esta etapa cubre diagnóstico y estrategia.

- Publicar un manifiesto con identidad Alberdi, iconos 192 y 512 px, variante maskable, ámbito y URL de arranque. Usar `display: standalone` y comprobar que la navegación, el teclado y los márgenes seguros funcionan sin la barra del navegador.
- Servir desde HTTPS para el piloto. El service worker guardaría solo recursos estáticos versionados de la aplicación. Sesiones, perfiles, datos de viajes, GPS y seguimiento compartido seguirían por red, con caché deshabilitada. Evitar embutir credenciales o material sensible en JavaScript, almacenamiento web o consultas URL.
- Antes de activar una nueva versión, comprobar si hay un viaje en curso y ofrecer la actualización con el estado ya sincronizado. La recuperación consultaría el viaje autorizado después de iniciar sesión y al volver de desconexión. Mantener el contrato web de sesión mientras una nueva persistencia segura no esté diseñada y probada.
- Mostrar instrucciones de instalación del navegador cuando corresponda. En iOS usar el flujo de agregar a la pantalla de inicio. Probar Android y iOS reales, incluyendo la instalación, revocación de permisos, salida a WhatsApp y vuelta, recarga, caché y recuperación.
- El GPS del navegador se debe tratar como disponibilidad de primer plano. Evitar prometer captura constante en segundo plano. Web Push tiene soporte condicionado por plataforma, permisos e instalación. En iOS y iPadOS se debe validar desde la app web instalada en la pantalla de inicio. [Web Push en WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)
