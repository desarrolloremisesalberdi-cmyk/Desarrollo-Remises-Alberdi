const fs = require('node:fs');
const path = require('node:path');
const { parseEnv } = require('node:util');
const { deployment, databaseConfig, serverConfig } = require('../../backend/config/environment');

const root = path.resolve(__dirname, '../..');
const templates = process.argv[2] === '--plantillas';

function insist(condition, message) {
  if (!condition) throw new Error(message);
}

function readEnv(component) {
  if (!templates) {
    const directory = path.join(root, component);
    const overrides = fs.readdirSync(directory).some(name => /^\.env\.(?!example$)/.test(name));
    insist(!overrides, `${component} tiene archivos .env adicionales. Revisá su precedencia antes de seguir.`);
    insist(fs.existsSync(path.join(directory, '.env')), `Falta ${component}/.env.`);
  }
  const file = templates
    ? path.join(__dirname, 'env', `${component}.env.example`)
    : path.join(root, component, '.env');
  const env = parseEnv(fs.readFileSync(file, 'utf8'));
  const conflicting = Object.keys(process.env).find(name =>
    Object.keys(env).some(key => key.toUpperCase() === name.toUpperCase())
    || /^(?:PG[A-Z_]+|EXPO_NO_DOTENV)$/i.test(name));
  insist(templates || !conflicting, `${component}: limpiá variables de la terminal que puedan sobreescribir el perfil.`);
  return env;
}

try {
  insist(process.argv.length === (templates ? 3 : 2), 'Uso: node pruebas/pru-01/preflight.cjs [--plantillas]');
  const backend = readEnv('backend');
  const panel = readEnv('web-operador');
  insist(backend.ALBERDI_ENV === 'test' && backend.ALBERDI_ALLOW_PRODUCTION === 'false',
    'El backend debe usar test y tener deshabilitada la producción.');
  // En modo plantillas se valida el formato con una contraseña inventada en memoria.
  const dbEnv = templates
    ? { ...backend, DATABASE_URL: backend.DATABASE_URL.replace('replace-me', 'solo-estructura-local') }
    : backend;
  const mode = deployment(backend);
  databaseConfig(dbEnv, mode);
  serverConfig(backend, mode);
  const database = new URL(dbEnv.DATABASE_URL);
  insist(database.hostname === '127.0.0.1' && database.pathname === '/alberdi_pruebas',
    'El perfil de este kit exige una base local dedicada llamada alberdi_pruebas.');
  insist(/^\d+$/.test(backend.PORT || '') && Number(backend.PORT) > 0 && Number(backend.PORT) <= 65535,
    'Configurá un puerto explícito del backend.');
  insist(panel.VITE_ALBERDI_ENV === 'test' && panel.VITE_ALBERDI_ALLOW_PRODUCTION === 'false' &&
    panel.VITE_ALBERDI_API_URL === `http://127.0.0.1:${backend.PORT}`,
  'El panel debe usar el puerto local del backend y producción deshabilitada.');
  for (const app of ['app-chofer', 'app-pasajero']) {
    const env = readEnv(app);
    insist(env.EXPO_PUBLIC_ALBERDI_ENV === 'test' && env.EXPO_PUBLIC_ALBERDI_ALLOW_PRODUCTION === 'false',
      `${app}: usá test con producción deshabilitada.`);
    const { apiOrigin } = require(path.join(root, app, 'src/validateEnvironment.js'));
    const origin = apiOrigin('test', env.EXPO_PUBLIC_ALBERDI_API_URL, 'false', true);
    insist(origin.split(':').pop() === backend.PORT, `${app}: el puerto debe coincidir con el backend.`);
  }
  console.log(templates ? 'Plantillas coherentes. La base y los servicios aún requieren configuración.' :
    'Archivos de entorno coherentes. Este control no verifica servicios en ejecución.');
} catch (error) {
  // No imprimir errores de parseo o sistema que puedan contener valores del archivo.
  const message = error instanceof TypeError || error.code ? 'Revisá los archivos del perfil de pruebas.' : error.message;
  console.error(message);
  process.exitCode = 1;
}
