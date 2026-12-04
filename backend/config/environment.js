const { resolve } = require('node:path');

const loopback = new Set(['localhost', '127.0.0.1', '[::1]']);

function required(env, name) {
  const value = env[name];
  if (typeof value !== 'string' || !value.trim() || value.includes('replace-me')) {
    throw new Error(`Configuración obligatoria: ${name}`);
  }
  return value;
}

function deployment(env, { maintenance = false } = {}) {
  const mode = required(env, 'ALBERDI_ENV');
  if (!['development', 'test', 'production'].includes(mode)) throw new Error('ALBERDI_ENV inválido');
  if (mode === 'production' && (maintenance || env.ALBERDI_ALLOW_PRODUCTION !== 'true')) {
    throw new Error('Producción requiere habilitación explícita y excluye los scripts auxiliares');
  }
  return mode;
}

function parseUrl(env, name) {
  try {
    return new URL(required(env, name));
  } catch {
    throw new Error(`URL inválida o sin configurar: ${name}`);
  }
}

function databaseConfig(env, mode) {
  const url = parseUrl(env, 'DATABASE_URL');
  if (!['postgresql:', 'postgres:'].includes(url.protocol) || !url.username || !url.password ||
      !url.hostname || !url.port || !/^\/[^/]+$/.test(url.pathname) || url.hash ||
      [...url.searchParams.keys()].some(key => key !== 'sslmode')) {
    throw new Error('DATABASE_URL debe identificar explícitamente host, puerto, usuario y base');
  }
  if (mode !== 'production' && !loopback.has(url.hostname)) {
    throw new Error('DATABASE_URL debe apuntar a un PostgreSQL local en desarrollo y pruebas');
  }
  const sslMode = url.searchParams.get('sslmode');
  if (mode === 'production' && sslMode !== null && sslMode !== 'verify-full') {
    throw new Error('PostgreSQL de producción requiere sslmode=verify-full');
  }
  // node-postgres reemplaza el objeto ssl si la URL define sslmode.
  if (mode === 'production') url.searchParams.delete('sslmode');
  const ca = env.DATABASE_TLS_CA?.trim();
  return {
    connectionString: url.href,
    ssl: mode === 'production' ? { rejectUnauthorized: true, ...(ca ? { ca } : {}) } : false
  };
}

function clientUrl(env, mode, name) {
  const url = parseUrl(env, name);
  const allowed = mode === 'production' ? url.protocol === 'https:'
    : loopback.has(url.hostname) && ['http:', 'https:'].includes(url.protocol);
  if (!allowed || url.username || url.password || url.hash || url.search) {
    throw new Error(`Destino incompatible con el entorno: ${name}`);
  }
  return url.href;
}

function serverConfig(env, mode) {
  const links = Object.fromEntries(
    ['OPERATOR_WEB_URL', 'PASSENGER_WEB_URL', 'DRIVER_WEB_URL'].map(name => [name, clientUrl(env, mode, name)])
  );
  if (Boolean(env.EMAIL_USER) !== Boolean(env.EMAIL_PASS)) throw new Error('Configurar EMAIL_USER y EMAIL_PASS juntos');
  let mail = null;
  if (env.EMAIL_USER || env.EMAIL_PASS) {
    const auth = { user: required(env, 'EMAIL_USER'), pass: required(env, 'EMAIL_PASS') };
    if (mode === 'production') {
      mail = { service: 'gmail', auth };
    } else {
      const host = required(env, 'SMTP_HOST');
      const port = Number(required(env, 'SMTP_PORT'));
      if (!loopback.has(host) || !Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error('El correo de desarrollo y pruebas requiere un SMTP local');
      }
      mail = { host: host === '[::1]' ? '::1' : host, port, auth };
    }
  }
  const supportPhone = env.ALBERDI_SUPPORT_PHONE || '';
  if ((mode === 'production' || supportPhone) && !/^\d{8,15}$/.test(supportPhone)) {
    throw new Error('Configurá ALBERDI_SUPPORT_PHONE con el número internacional');
  }
  return { links, mail, supportPhone };
}

function loadEnvironment() {
  require('dotenv').config({ path: resolve(__dirname, '../.env'), quiet: true });
  return process.env;
}

module.exports = { loadEnvironment, deployment, databaseConfig, serverConfig, required };
