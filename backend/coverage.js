const initialCoverage = Object.freeze({ lat: -33.044167, lng: -61.168056, radiusKm: 100 });

function validCoverage(value) {
  return value && [value.lat, value.lng, value.radiusKm].every(Number.isFinite) &&
    Math.abs(value.lat) <= 90 && Math.abs(value.lng) <= 180 &&
    value.radiusKm >= 1 && value.radiusKm <= 500;
}

function withinCoverage(point, coverage) {
  if (!validCoverage({ ...point, radiusKm: coverage.radiusKm })) return false;
  const rad = Math.PI / 180;
  const a = Math.sin((point.lat - coverage.lat) * rad / 2) ** 2 +
    Math.cos(coverage.lat * rad) * Math.cos(point.lat * rad) *
    Math.sin((point.lng - coverage.lng) * rad / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(Math.min(1, a))) <= coverage.radiusKm + 1e-8;
}

async function coverageConfig(db) {
  const { rows: [table] } = await db.query("SELECT to_regclass('public.cobertura_servicio') AS name");
  if (!table.name) return { ...initialCoverage, editable: false };
  const { rows: [stored] } = await db.query('SELECT lat, lng, radio_km AS "radiusKm" FROM public.cobertura_servicio WHERE id = 1');
  return { ...(stored || initialCoverage), editable: true };
}

module.exports = { initialCoverage, validCoverage, withinCoverage, coverageConfig };
