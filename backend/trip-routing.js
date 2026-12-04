function point(value) {
  if (!value || !Number.isFinite(value.lat) || !Number.isFinite(value.lng) ||
      Math.abs(value.lat) > 90 || Math.abs(value.lng) > 180) return null;
  return { lat: value.lat, lng: value.lng };
}

function createRouter(env, mode) {
  const rawOrigin = env.ALBERDI_OSRM_ORIGIN;
  const provider = env.ALBERDI_ROUTE_PROVIDER || (rawOrigin ? 'osrm' : mode === 'test' && env.ALBERDI_ROUTE_FIXTURES === 'true' ? 'simulated' : 'disabled');
  if (!['osrm', 'simulated', 'disabled'].includes(provider) || (provider === 'simulated' && mode !== 'test') ||
      (provider === 'osrm' && !rawOrigin)) throw new Error('Proveedor de rutas inválido para el entorno');
  const origin = rawOrigin && new URL(rawOrigin);
  if (origin && (origin.origin !== origin.href.slice(0, -1) || origin.username ||
      origin.password || !['http:', 'https:'].includes(origin.protocol) ||
      !['127.0.0.1', '[::1]'].includes(origin.hostname))) {
    throw new Error('OSRM debe ser una instancia explícita en loopback');
  }
  const cache = new Map();
  async function fetchRoute(from, to) {
    if (provider !== 'osrm') {
      if (provider !== 'simulated' ||
          [from, to].some(({ lat, lng }) => Math.abs(lat + 33.044167) > 0.12 || Math.abs(lng + 61.168056) > 0.12)) return null;
      return { simulated: true, distanceMeters: 2100, durationSeconds: 360,
        coordinates: [from, { lat: from.lat, lng: to.lng }, to], steps: [] };
    }
    try {
      const response = await fetch(new URL(
        `/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson&steps=true`, origin),
      { signal: AbortSignal.timeout(4000), redirect: 'error' });
      if (!response.ok) return null;
      const data = await response.json();
      const route = data.routes?.[0];
      if (data.code !== 'Ok' || !route || !Number.isFinite(route.distance) || route.distance < 0 ||
          !Number.isFinite(route.duration) || route.duration < 0) return null;
      const coordinates = route.geometry?.coordinates?.map(([lng, lat]) => point({ lat, lng }));
      if (!coordinates || coordinates.length < 2 || !coordinates.every(Boolean)) return null;
      return { simulated: false, distanceMeters: Math.round(route.distance), durationSeconds: Math.round(route.duration),
        coordinates, steps: route.legs?.[0]?.steps || [] };
    } catch {
      return null;
    }
  }
  return async (from, to) => {
    const key = [from.lat, from.lng, to.lat, to.lng].map(value => value.toFixed(5)).join(',');
    const now = Date.now();
    const existing = cache.get(key);
    if (existing?.until > now) return existing.result;
    if (cache.size >= 250) cache.delete(cache.keys().next().value);
    const entry = { until: now + 30_000, result: fetchRoute(from, to) };
    cache.set(key, entry);
    const route = await entry.result;
    if (!route && cache.get(key) === entry) entry.until = now + 3000;
    return route;
  };
}

const localTime = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Argentina/Buenos_Aires', weekday: 'short', hour: '2-digit', hourCycle: 'h23',
});

function estimateFare({ tariff, meters, fixed, retired, interurban, waitingMinutes = 0, now = new Date() }) {
  const time = Object.fromEntries(localTime.formatToParts(now).map(part => [part.type, part.value]));
  const hour = Number(time.hour);
  const band = retired ? 'jubilados' : time.weekday === 'Sun' || hour >= 22 || hour < 6 ? 'nocturna' : 'diurna';
  const waiting = waitingMinutes * Number(tariff.precio_espera_hora ?? 0) / 60;
  const flag = Number(tariff['bajada_bandera_' + band]);
  const price = interurban ? Number(tariff.precio_km_extra) * (meters / 1000)
    : Number(tariff['precio_100m_' + band]) * (meters / 100);
  const total = fixed == null ? flag + price + waiting : Number(fixed) + waiting;
  return Number.isFinite(total) && total >= 0 ? { amount: Math.round(total), currency: 'ARS',
    band: fixed == null ? band : 'fijo', interurban, estimated: true } : null;
}

module.exports = { point, createRouter, estimateFare };
