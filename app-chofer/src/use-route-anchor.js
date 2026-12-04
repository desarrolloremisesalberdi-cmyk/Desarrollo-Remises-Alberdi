import { useEffect, useState } from 'react';
import { calcularDistanciaMetros } from './utils/guidedNavigation';

function distanceFromRoute(lat, lng, coordinates) {
  const xScale = 111_000 * Math.cos(lat * Math.PI / 180);
  const segments = coordinates.map(p => [(p.longitude - lng) * xScale, (p.latitude - lat) * 111_000]);
  let min = Infinity;
  for (let index = 1; index < segments.length; index++) {
    const [ax, ay] = segments[index - 1], [bx, by] = segments[index];
    const dx = bx - ax, dy = by - ay;
    const norm = dx * dx + dy * dy;
    const t = norm ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / norm)) : 0;
    min = Math.min(min, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return min;
}

export function useRouteAnchor(trip, gps, route) {
  const [anchor, setAnchor] = useState(null);
  const id = trip?.id, phase = trip?.estado;
  const lat = gps && !gps.ubicacion_desactualizada && gps.lat != null ? Number(gps.lat) : null;
  const lng = gps && !gps.ubicacion_desactualizada && gps.lng != null ? Number(gps.lng) : null;
  useEffect(() => {
    if (!id || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      setAnchor(null);
      return;
    }
    const now = Date.now();
    setAnchor(previous => {
      if (!previous || id !== previous.id || phase !== previous.phase) return { id, phase, lat, lng, now };
      const traveled = calcularDistanciaMetros(previous.lat, previous.lng, lat, lng);
      const diverted = traveled >= 75 && route?.coordinates?.length > 1 &&
        distanceFromRoute(lat, lng, route.coordinates) >= 100;
      if ((diverted && now - previous.now >= 15_000) || (traveled >= 250 && now - previous.now >= 25_000)) {
        return { id, phase, lat, lng, now };
      }
      return previous;
    });
  }, [id, phase, lat, lng, route]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || anchor?.id !== id || anchor?.phase !== phase) return null;
  return anchor;
}
