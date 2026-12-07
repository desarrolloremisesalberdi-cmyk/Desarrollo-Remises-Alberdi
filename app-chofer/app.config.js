const { apiOrigin } = require('./src/validateEnvironment');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');

module.exports = ({ config }) => {
  const mode = process.env.EXPO_PUBLIC_ALBERDI_ENV;
  if (process.env.ALBERDI_ANDROID_LAB === 'true') {
    if (mode !== 'test' || process.env.EXPO_PUBLIC_ALBERDI_API_URL !== 'http://127.0.0.1:3000' ||
        process.env.EXPO_PUBLIC_ALBERDI_ALLOW_PRODUCTION !== 'false') {
      throw new Error('El perfil Android de laboratorio requiere el backend local y producción desactivada');
    }
    config = {
      ...config,
      name: config.name + ' (Lab)',
      android: { ...config.android, package: config.android.package + '.laboratorio', versionCode: 2 },
    };
  }
  apiOrigin(mode, process.env.EXPO_PUBLIC_ALBERDI_API_URL, process.env.EXPO_PUBLIC_ALBERDI_ALLOW_PRODUCTION, false);
  const googleServicesFile = process.env.ALBERDI_GOOGLE_SERVICES_FILE;
  if (mode === 'production' && googleServicesFile) {
    const firebasePath = resolve(__dirname, googleServicesFile);
    let clients;
    try {
      clients = JSON.parse(readFileSync(firebasePath, 'utf8')).client;
    } catch {
      throw new Error('No se pudo leer la configuración Android de Firebase');
    }
    if (!Array.isArray(clients) || !clients.some(client =>
      client.client_info?.android_client_info?.package_name === config.android.package)) {
      throw new Error('La configuración Firebase no corresponde al paquete Android de Alberdi');
    }
    config = { ...config, android: { ...config.android, googleServicesFile: firebasePath } };
  }
  const androidKey = process.env.ALBERDI_GOOGLE_MAPS_ANDROID_API_KEY;
  const webExport = process.argv[2] === 'export' &&
    process.argv.slice(3).some((arg, index, args) => ['--platform', '-p'].includes(arg) && args[index + 1] === 'web');
  if (mode === 'production' && !webExport && (!androidKey || androidKey === 'replace-me')) {
    throw new Error('Configurá la clave de Maps SDK Android para la compilación de producción');
  }
  const mapsKey = androidKey === 'replace-me' ? '' : androidKey;
  if (!mapsKey) return config;
  return {
    ...config,
    android: { ...config.android, config: { ...config.android.config, googleMaps: { apiKey: mapsKey } } },
    plugins: config.plugins.map(plugin => Array.isArray(plugin) && plugin[0] === 'react-native-maps'
      ? [plugin[0], { ...plugin[1], androidGoogleMapsApiKey: mapsKey }] : plugin)
  };
};
