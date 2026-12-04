const provider = 'https://maps.googleapis.com';
const operations = {
  '/geocode/json': {
    required: 'address',
    allowed: ['address', 'language', 'region', 'components'],
  },
  '/place/autocomplete/json': {
    required: 'input',
    allowed: ['input', 'language', 'components', 'location', 'radius', 'strictbounds', 'types', 'sessiontoken'],
  },
  '/place/details/json': {
    required: 'placeid',
    allowed: ['placeid', 'language', 'sessiontoken'],
    defaults: { fields: 'name,geometry,formatted_address' },
  },
};

function createMapsLookup(env, { fetchImpl = fetch, now = Date.now } = {}) {
  const key = env.GOOGLE_MAPS_LOOKUP_API_KEY?.trim();
  const dailyLimit = Number(env.GOOGLE_MAPS_LOOKUP_DAILY_LIMIT);
  const expiresAt = Date.parse(env.GOOGLE_MAPS_LOOKUP_EXPIRES_AT || '');
  const enabled = /^AIza[0-9A-Za-z_-]{35}$/.test(key || '') &&
    Number.isSafeInteger(dailyLimit) && dailyLimit > 0 && Number.isFinite(expiresAt);
  let day = -1;
  let used = 0;
  const clients = new Map();

  return async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const operation = operations[req.path];
    if (req.method !== 'GET' || !Object.hasOwn(operations, req.path)) {
      return res.status(404).json({ status: 'INVALID_REQUEST' });
    }
    if (!req.identity?.id) return res.status(401).json({ status: 'REQUEST_DENIED' });
    const time = now();
    if (!enabled || time >= expiresAt) return res.status(503).json({ status: 'UNKNOWN_ERROR' });
    const text = req.query[operation.required];
    if (typeof text !== 'string' || !text.trim() || text.length > 250) {
      return res.status(400).json({ status: 'INVALID_REQUEST' });
    }
    const target = new URL('/maps/api' + req.path, provider);
    for (const field of operation.allowed) {
      const value = req.query[field];
      if (value === undefined) continue;
      if (typeof value !== 'string' || value.length > 250) {
        return res.status(400).json({ status: 'INVALID_REQUEST' });
      }
      target.searchParams.set(field, value);
    }
    for (const [field, value] of Object.entries(operation.defaults || {})) {
      target.searchParams.set(field, value);
    }
    const utcDay = Math.floor(time / 86_400_000);
    if (utcDay !== day) {
      day = utcDay;
      used = 0;
      clients.clear();
    }
    const minute = Math.floor(time / 60_000);
    const previous = clients.get(req.identity.id);
    const requests = previous?.minute === minute ? previous.requests : 0;
    if (used >= dailyLimit || requests >= 20) {
      return res.status(429).json({ status: 'OVER_QUERY_LIMIT' });
    }
    clients.set(req.identity.id, { minute, requests: requests + 1 });
    used++;
    target.searchParams.set('key', key);
    try {
      const response = await fetchImpl(target, { redirect: 'error', signal: AbortSignal.timeout(5000) });
      if (!response.ok) return res.status(502).json({ status: 'UNKNOWN_ERROR' });
      const data = await response.json();
      return res.json({
        status: data.status,
        ...(data.predictions && { predictions: data.predictions }),
        ...(data.result && { result: data.result }),
        ...(data.results && { results: data.results }),
      });
    } catch {
      return res.status(502).json({ status: 'UNKNOWN_ERROR' });
    }
  };
}

module.exports = { createMapsLookup };
