import { useEffect, useState } from 'react';
import { API_URL } from './config';
import { apiFetch } from './session';

export function useTripQuote(origin, destination, { routeOnly = false, enabled = true, waiting = 0, simulateOnly = false, scope = 0 } = {}) {
  const [value, setValue] = useState(null);
  const [generation, setGeneration] = useState(0);
  const lat = origin?.lat, lng = origin?.lng, toLat = destination?.lat, toLng = destination?.lng;
  const key = enabled && [lat, lng, toLat, toLng].every(Number.isFinite)
    ? JSON.stringify([lat, lng, toLat, toLng, routeOnly, waiting, simulateOnly, scope]) : null;
  useEffect(() => {
    const controller = new AbortController();
    let renewal;
    setValue(null);
    if (!key) return;
    const timer = setTimeout(async () => {
      try {
        const response = await apiFetch(API_URL + '/api/viajes/' + (routeOnly ? 'ruta' : 'estimacion'), {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal,
          body: JSON.stringify({ origen: { lat, lng }, destino: { lat: toLat, lng: toLng }, espera_minutos: waiting, solo_simular: simulateOnly }),
        });
        if (controller.signal.aborted) return;
        const payload = await response.json();
        if (!controller.signal.aborted) {
          setValue({ key, payload: response.ok ? payload : { unavailable: true } });
          const expiresAt = Date.parse(payload.cotizacion?.expiresAt);
          if (response.ok && Number.isFinite(expiresAt)) {
            renewal = setTimeout(() => setGeneration(value => value + 1), Math.max(500, expiresAt - Date.now()));
          }
        }
      } catch {
        if (!controller.signal.aborted) setValue({ key, payload: { unavailable: true } });
      }
    }, 400);
    return () => { controller.abort(); clearTimeout(timer); clearTimeout(renewal); };
  }, [lat, lng, toLat, toLng, key, routeOnly, waiting, simulateOnly, generation]);
  return key && value?.key === key ? value.payload : null;
}
