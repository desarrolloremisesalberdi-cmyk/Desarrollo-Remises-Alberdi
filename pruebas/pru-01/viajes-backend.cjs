const net = require('node:net');
const { loadEnvironment, deployment } = require('../../backend/config/environment');
const env = loadEnvironment();
const destination = new URL(env.DATABASE_URL);
if (!process.send || deployment(env) !== 'test' || destination.host !== '127.0.0.1:55432' ||
    destination.pathname !== '/alberdi_pruebas' || env.EMAIL_USER || env.EMAIL_PASS) {
  throw new Error('El proceso de ensayo requiere el laboratorio local sin correo');
}

const listen = net.Server.prototype.listen;
net.Server.prototype.listen = function (_port, callback) {
  net.Server.prototype.listen = listen;
  return listen.call(this, 0, '127.0.0.1', () => {
    callback();
    process.send(this.address().port);
  });
};
globalThis.fetch = () => Promise.reject(new Error('Servicios externos deshabilitados'));
require('../../backend/index');
