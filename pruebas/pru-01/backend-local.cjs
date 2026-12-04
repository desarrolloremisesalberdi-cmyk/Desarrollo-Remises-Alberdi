const net = require('node:net');
const { loadEnvironment, deployment } = require('../../backend/config/environment');

const env = loadEnvironment();
const destination = new URL(env.DATABASE_URL);
if (deployment(env) !== 'test' || env.ALBERDI_ALLOW_PRODUCTION !== 'false' ||
    destination.host !== '127.0.0.1:55432' || destination.pathname !== '/alberdi_pruebas' ||
    env.PORT !== '3000' || env.EMAIL_USER || env.EMAIL_PASS) {
  throw new Error('El lanzador requiere el perfil local de Alberdi y correo desactivado');
}

const listen = net.Server.prototype.listen;
net.Server.prototype.listen = function (port, callback) {
  if (String(port) !== '3000' || typeof callback !== 'function') {
    throw new Error('El laboratorio solo admite el listener local del backend');
  }
  return listen.call(this, 3000, '127.0.0.1', callback);
};

const fetchLocal = globalThis.fetch;
const routingOrigin = env.ALBERDI_OSRM_ORIGIN ? new URL(env.ALBERDI_OSRM_ORIGIN) : null;
if (routingOrigin && (!['http:', 'https:'].includes(routingOrigin.protocol) || !['127.0.0.1', '[::1]'].includes(routingOrigin.hostname))) {
  throw new Error('OSRM del laboratorio debe estar en loopback');
}
globalThis.fetch = (input, options) => {
  const target = new URL(input instanceof Request ? input.url : input);
  if (target.origin !== 'http://127.0.0.1:3000' &&
      !(routingOrigin && target.origin === routingOrigin.origin && target.pathname.startsWith('/route/v1/driving/'))) {
    return Promise.reject(new Error('Recursos externos deshabilitados en el laboratorio'));
  }
  return fetchLocal(input, { ...options, redirect: 'error' });
};

const fs = require('node:fs');
if (fs.existsSync('.env.pg-local/push-key.secret')) {
  process.env.ALBERDI_PUSH_KEY = fs.readFileSync('.env.pg-local/push-key.secret', 'utf8').trim();
}

require('../../backend/index');
