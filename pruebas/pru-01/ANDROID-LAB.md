# Preparación Android del laboratorio

Ambas apps tienen el perfil EAS interno `laboratorio-push`. Al resolver la configuración, los paquetes quedan en `com.radiotaxisalberdi.chofer.laboratorio` y `com.radiotaxisalberdi.pasajero.laboratorio`. Sus datos, sesiones y firma de laboratorio deben quedar separados de las versiones instaladas. Conservar los identificadores y la firma de producción.

## Red de pruebas

La opción preferida es USB. Instalar Android SDK Platform-Tools, habilitar depuración USB en un teléfono de ensayo y aceptar la huella del equipo. Ejecutar `adb devices` y luego `adb reverse tcp:3000 tcp:3000` para el dispositivo elegido. Con más de un teléfono, usar `adb -s SERIAL reverse tcp:3000 tcp:3000`. De este modo, `http://127.0.0.1:3000` en la app se redirige al backend de la computadora. Probar con la red móvil y Wi-Fi desconectadas si el escenario lo permite. El backend, PostgreSQL y OSRM pueden permanecer en loopback. Al terminar, retirar la redirección con `adb reverse --remove tcp:3000`. [Documentación ADB](https://developer.android.com/tools/adb)

Para un ensayo por Wi-Fi, usar una red privada dedicada y un perfil de prueba distinto y explícito. Requerirá aprobar un cambio al validador del perfil actual para permitir únicamente el origen privado de la laptop y configurar una escucha restringida en el backend, un certificado confiable de prueba si se usa HTTPS y una regla de firewall acotada a los teléfonos. No abrir los puertos 55432 ni el de OSRM. No se hicieron esos cambios.

## Compilación futura

1. Verificar Android Studio o las herramientas CLI del SDK, JDK compatible con Expo y disponibilidad de ADB. ADB no se detectó en el PATH en este ensayo.
2. Resolver el perfil en ambos proyectos y comprobar paquete, backend, modo `test`, desactivación de producción, permiso de red y excepción de HTTP exclusivamente en el perfil local si Android la exige. Comprobar la conexión por USB antes de iniciar el piloto.
3. Preparar un cliente de desarrollo y una firma de prueba por aplicación. La compilación local es la vía más simple para conservar un backend sin acceso desde Internet. Cualquier build remoto requiere primero autorizar los proyectos EAS de laboratorio.
4. Para push real, utilizar dos apps Android de Firebase con los paquetes de laboratorio, credenciales FCM v1 y la configuración en dos proyectos Expo/EAS de prueba. Verificar sonido propio, canal de alta importancia, permisos revocados y apertura en frío. Mantener el simulador hasta tener autorización y configuración en esos proyectos. [Expo Notifications](https://docs.expo.dev/versions/v58.0.0/sdk/notifications/)
5. En el piloto comprobar coexistencia, GPS real, bloqueo, segundo plano, force stop, vuelta de WhatsApp y recuperación sin duplicar el viaje. No usar usuarios ni direcciones reales.

No se generaron APK ni AAB.

## Prueba release local del 4 de diciembre

La copia de ensayo se preparó en `.env.pg-local/android-release-20261204-081049`. El wrapper generado arranca Gradle 9.4.1 con Java 17. React Native declara SDK de compilación 37 y objetivo 36. `:app:compileReleaseJavaWithJavac` llegó a la configuración de ambas apps y las dos se detuvieron porque falta **NDK 28.2.13676358**. No se encontraron Command-Line Tools con `sdkmanager` en el SDK revisado. No se puede dar por aprobada la compilación release de ninguna de las dos apps.

Hay dos certificados persistentes RSA de 2048 bits, separados por app, en el directorio ignorado `.env.pg-local/firma-android`. Se verificaron con `keytool`. Antes de un ensamblado, vincular la firma de laboratorio al perfil correcto, suministrar contraseñas a Gradle desde almacenamiento local y comprobar que el template no use la firma de depuración. EAS CLI y Expo Dev Client no son requisitos de una release Gradle local. Dev Client aplica al flujo de desarrollo. [Release local de Expo](https://docs.expo.dev/guides/local-app-production/) · [Instalación del NDK](https://developer.android.com/studio/projects/install-ndk)

La metadata oficial de Google identifica el NDK solicitado como `android-ndk-r28c-windows.zip`, de 748.118.221 bytes. Instalar mediante Android Studio, SDK Manager, SDK Tools, NDK (Side by side), mostrando el detalle de paquetes y eligiendo `28.2.13676358`. Si se usa SDK Manager por línea de comandos, instalar antes las Command-Line Tools y usar `sdkmanager "ndk;28.2.13676358"` con el SDK autorizado. [SDK Manager](https://developer.android.com/tools/sdkmanager)

Se intentó obtener el archivo oficial dentro del proyecto. La descarga venció a los 120 s tras recibir 58.174.089 bytes. Se conservó el archivo parcial para reanudar. El NDK aún no está instalado y queda pendiente repetir la compilación.

## Inventario actualizado del 4 de diciembre

Java y javac 17.0.21 LTS, Android SDK con plataforma `android-37.0`, Build-Tools 36.0.0 con `apksigner`, y Platform-Tools 37.0.3 con ADB disponible por ruta absoluta. No se detectó un teléfono en estado autorizado. Hay distribuciones Gradle 9.2.0, 9.4.1 y 9.7.1 en caché. El proyecto aún no tiene wrapper nativo generado y no se encontró Gradle global ni EAS CLI en PATH.

Expo 58 resolvió correctamente ambos paquetes `.laboratorio`. Los perfiles existentes son de desarrollo y requieren instalar o integrar `expo-dev-client` si se usa ese modo. Falta definir y ensayar un perfil release interno con APK firmada de laboratorio, validar el acceso HTTP a loopback en un dispositivo y disponer de un certificado de firma de laboratorio comprobado. No se inspeccionaron claves privadas ni se probaron credenciales de producción.

La página pública de Taxi Casilda devolvió un manifiesto web `standalone` y el JavaScript servido escucha `beforeinstallprompt`. En los recursos revisados no apareció un enlace directo a un APK. Esto documenta un flujo de instalación web, sin atribuirle una distribución de binarios que no se pudo verificar. [Página pública](https://www.taxicasilda.com.ar/cliente/)

Para una APK de laboratorio, cuando se autorice generarla, usar un paquete independiente, firma exclusiva del laboratorio, verificación con `apksigner verify --print-certs`, huella SHA-256 y distribución a un grupo de prueba por USB o desde un origen HTTPS controlado. Mantener Google Play Protect activo. Ante un bloqueo, investigar la firma y el motivo del aviso y seguir el canal oficial correspondiente. [Google Play Protect](https://support.google.com/googleplay/answer/2812853)

## APK preliminares verificadas el 4 de diciembre de 2026

Se ensamblaron ambas release ARM64 con Java 17, Gradle 9.4.1, NDK 28.2.13676358, Build Tools 36.0.0 y CMake 3.22.1. Gradle descargó dependencias públicas faltantes. Para regenerar en Windows fue necesario usar rutas relativas al directorio de búsqueda en el paso de reorganización de paquetes de Expo. Para CMake se usó una unidad temporal que acortó las rutas de objetos, retirada al terminar cada compilación. El recurso sonoro de Chofer se llamó oferta_alberdi.wav en la copia de laboratorio.

| Archivo en .env.pg-local/android-release-20261204-lab | Paquete | SHA-256 del archivo |
| --- | --- | --- |
| alberdi-chofer-laboratorio-arm64.apk | com.radiotaxisalberdi.chofer.laboratorio | FC5C67B9637BFE8FC09E51F8E1D5589CCD25B150E988A6ED2B7BF845EF23C94F |
| alberdi-pasajero-laboratorio-arm64.apk | com.radiotaxisalberdi.pasajero.laboratorio | 6759C154F8DF741E67674925DF8ABF6A573C07F6AC1BF7C5387A80B0A50E6C46 |

Ambas pasaron lint de release, comprobación de alineación y verificación de firma con los certificados persistentes respectivos. El bundle configura el backend en http://127.0.0.1:3000 y el manifiesto limita la excepción HTTP a esa IP. Usar ADB reverse según la guía. La vista de mapa nativo quedó desactivada solo en estas compilaciones de laboratorio por falta de una clave autorizada. Quedan pendientes instalación en Android físico, conectividad por USB, mapas nativos y pruebas de campo.

## Iconos definitivos y APK de laboratorio v2

Cada JPG de ICONOS se escaló uniformemente a un lienzo PNG de 1024 × 1024. Se conservó íntegro el rectángulo del original. El primer plano adaptativo usa margen transparente y un fondo del color tomado del original. El radio máximo medido de los píxeles visibles fue menor a 295 px en ambos primeros planos, dentro del círculo seguro de 313 px en el lienzo de 1024 px. Los JPG originales son de 228 × 213 (Pasajero) y 153 × 157 (Chofer).

| Nombre visible | APK en android-release-20261204-lab/iconos-v2 | SHA-256 |
| --- | --- | --- |
| Alberdi Chofer (Lab) | alberdi-chofer-laboratorio-arm64-v2.apk | 5A6992C9F8D04692AE4638132596986A16D6DFED1D51E4EEB8B8D47078FA1FD7 |
| Alberdi Pasajero (Lab) | alberdi-pasajero-laboratorio-arm64-v2.apk | 5E62A5F32AB4F6975F8458F17BA82C9BD2C5784F7B57441FDE8CE559887D4724 |

Se conservaron los identificadores .laboratorio y los certificados persistentes de cada app. Los recursos del APK coinciden con los generados para las cinco densidades, incluidos los iconos redondos y los dos XML adaptativos por app. Las APK anteriores siguen en la carpeta padre y conservan las huellas de la sección anterior. El versionCode 2 solo se aplica al perfil Android de laboratorio. La visualización en un launcher físico sigue pendiente.
