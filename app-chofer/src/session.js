import { readVault, writeVault, eraseVault } from './session-vault';
import { API_URL } from './config';

let current;
let expiryTimer;
const listeners = new Set();
let vaultQueue = Promise.resolve();
let generation = 0;

function queueVault(action) {
  vaultQueue = vaultQueue.catch(() => {}).then(action);
  return vaultQueue;
}

export function clearSession() {
  generation++;
  const hadSession = Boolean(current);
  current = undefined;
  const removal = queueVault(eraseVault);
  void removal.catch(() => {});
  clearTimeout(expiryTimer);
  if (hadSession) for (const listener of listeners) listener();
  return removal;
}

export function keepSession(value, persist = true) {
  generation++;
  clearTimeout(expiryTimer);
  current = value;
  if (!value?.token) return;
  expiryTimer = setTimeout(clearSession, Math.max(0, Date.parse(value.expiresAt) - Date.now()));
  if (persist) return queueVault(() => writeVault(value.token)).catch(() => {});
}

export async function restoreSession() {
  const expected = generation;
  await vaultQueue.catch(() => {});
  const token = sessionToken() || await readVault();
  if (!token || expected !== generation) return null;
  const response = await fetch(API_URL + '/api/seguridad/sesion', {
    headers: { Authorization: 'Bearer ' + token }, redirect: 'error',
  });
  if (expected !== generation) return null;
  if (response.status === 401 || response.status === 403) { await clearSession(); return null; }
  if (!response.ok) return null;
  const { perfil, expiresAt } = await response.json();
  if (expected !== generation) return null;
  if (perfil?.rol !== 'chofer' || !(Date.parse(expiresAt) > Date.now())) { await clearSession(); return null; }
  keepSession({ token, expiresAt }, false);
  return perfil;
}
export function sessionToken() {
  return current?.token && Date.parse(current.expiresAt) > Date.now() ? current.token : null;
}

export function onSessionLost(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function sessionHeaders() {
  const token = sessionToken();
  return token ? { Authorization: 'Bearer ' + token } : {};
}

export async function apiFetch(url, options = {}) {
  if (typeof url !== 'string' || !url.startsWith(API_URL + '/api/')) throw new Error('Destino de API inválido');
  const token = sessionToken();
  const response = await fetch(url, { ...options, redirect: 'error',
    headers: { ...options.headers, ...sessionHeaders() } });
  if (response.status === 401 && token && token === sessionToken()) clearSession();
  return response;
}

export async function closeSession() {
  const token = sessionToken();
  const removal = clearSession();
  if (token) await fetch(API_URL + '/api/seguridad/sesion/cerrar', {
    method: 'POST', redirect: 'error', headers: { Authorization: 'Bearer ' + token },
  }).catch(() => {});
  await removal;
}
export function attachSessionSocket(socket) {
  socket.on('connect_error', error => {
    if (error.message === 'Sesión no válida') clearSession();
  });
  socket.on('disconnect', reason => {
    if (reason === 'io server disconnect') clearSession();
  });
  return socket;
}

export async function readAttachment(access) {
  if (!access) return null;
  const response = await apiFetch(API_URL + '/api/adjuntos/leer', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acceso: access }),
  });
  if (!response.ok) return null;
  return (await response.json()).dataUrl;
}

export async function readTripReceipt(tripId) {
  const response = await apiFetch(API_URL + '/api/viajes/' + encodeURIComponent(tripId) + '/comprobante');
  if (!response.ok) return null;
  return readAttachment((await response.json()).acceso);
}
