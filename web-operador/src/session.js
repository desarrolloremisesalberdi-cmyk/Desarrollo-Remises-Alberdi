import { API_URL } from './config';

let current;
let expiryTimer;
const listeners = new Set();

export function clearSession() {
  if (!current) return;
  current = undefined;
  clearTimeout(expiryTimer);
  for (const listener of listeners) listener();
}

export function keepSession(value) {
  clearTimeout(expiryTimer);
  current = value;
  if (value?.token) expiryTimer = setTimeout(clearSession, Math.max(0, Date.parse(value.expiresAt) - Date.now()));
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
  if (token) {
    const response = await fetch(API_URL + '/api/seguridad/sesion/cerrar', {
      method: 'POST', credentials: 'include', redirect: 'error',
      headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error('No se pudo cerrar la sesión.');
  }
  clearSession();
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
