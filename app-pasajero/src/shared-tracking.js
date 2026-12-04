import { API_URL } from './config';
import { apiFetch, sessionToken } from './session';
export { closeSession as closePassengerSession } from './session';

export async function shareTrackingMessage(tripId) {
  if (!sessionToken()) throw new Error('Volvé a iniciar sesión para compartir el viaje.');
  if (!tripId) throw new Error('El viaje todavía no está listo para compartir.');
  const response = await apiFetch(`${API_URL}/api/seguridad/viajes/${encodeURIComponent(tripId)}/enlaces`, {
    method: 'POST',
  });
  if (response.status === 401) {
    throw new Error('Tu sesión venció. Volvé a iniciar sesión para compartir el viaje.');
  }
  if (!response.ok) throw new Error('No se pudo compartir el viaje. Verificá que siga activo.');
  const { enlace } = await response.json();
  if (!/^[A-Za-z0-9_-]{43}$/.test(enlace?.token || '')) throw new Error('El enlace de seguimiento no está disponible.');
  return `Seguimiento de Radio Taxi Alberdi: ${API_URL}/track#${enlace.token}`;
}
