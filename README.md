# Radio Taxis Alberdi V2

## Desarrollo local

1. Instalá Git, Node.js 24 con npm y PostgreSQL. Para compilar Android localmente, prepará Android Studio y el SDK de Android.
2. Ejecutá npm ci en backend, web-operador, app-pasajero y app-chofer.
3. Copiá .env.example a .env en cada componente y seguí la [guía de configuración](CONFIGURACION_ENTORNOS.md). Usá credenciales propias y una base local. La [guía de migraciones](backend/migrations/README.md) describe el esquema y la preparación de la base.
4. Abrí una terminal por componente. Ejecutá npm start en backend, npm run dev en web-operador y npm run web en cada app para usar Expo Web. Para probar Android en un celular de la misma red, configurá la dirección LAN del backend en el entorno Expo y seguí la configuración de Android del proyecto.

Los cambios de producción y la publicación de nuevas versiones se autorizan por separado.
