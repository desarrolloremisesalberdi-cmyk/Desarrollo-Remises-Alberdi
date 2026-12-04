const mode = import.meta.env.VITE_ALBERDI_ENV;
const rawUrl = import.meta.env.VITE_ALBERDI_API_URL;
const production = mode === 'production';

if (!['development', 'test', 'production'].includes(mode) ||
    (production && (import.meta.env.DEV || import.meta.env.VITE_ALBERDI_ALLOW_PRODUCTION !== 'true'))) {
  throw new Error('Configurá explícitamente el entorno del panel Alberdi');
}

function apiOrigin() {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error('Configurá VITE_ALBERDI_API_URL');
  }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.pathname !== '/' || url.username || url.password || url.search || url.hash ||
      (production ? url.protocol !== 'https:' : !loopback || !['http:', 'https:'].includes(url.protocol))) {
    throw new Error('VITE_ALBERDI_API_URL es incompatible con el entorno del panel');
  }
  return url.origin;
}

export const API_URL = apiOrigin();
export const SUPPORT_PHONE = /^\d{8,15}$/.test(import.meta.env.VITE_ALBERDI_SUPPORT_PHONE || '')
  ? import.meta.env.VITE_ALBERDI_SUPPORT_PHONE : '';
