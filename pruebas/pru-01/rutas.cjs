const assert = require('node:assert/strict');
const { createRouter, estimateFare, point } = require('../../backend/trip-routing');
const { initialCoverage, withinCoverage } = require('../../backend/coverage');
const { quoteLifetime } = require('../../backend/trip-quotes');

async function main() {
  const from = { lat: -33.04, lng: -61.16 };
  const to = { lat: -33.05, lng: -61.17 };
  assert.equal(point({ lat: 100, lng: 0 }), null);
  assert.equal(await createRouter({}, 'test')(from, to), null);
  assert.equal(await createRouter({ ALBERDI_ROUTE_FIXTURES: 'true' }, 'production')(from, to), null);
  assert.throws(() => createRouter({ ALBERDI_OSRM_ORIGIN: 'https://example.test' }, 'test'), /loopback/);
  const route = await createRouter({ ALBERDI_ROUTE_FIXTURES: 'true' }, 'test')(from, to);
  assert.equal(route.simulated, true);
  assert.equal(route.distanceMeters, 2100);
  const tariff = {
    bajada_bandera_diurna: '1000', precio_100m_diurna: '100',
    bajada_bandera_nocturna: '1500', precio_100m_nocturna: '200',
    bajada_bandera_jubilados: '500', precio_100m_jubilados: '50',
    precio_km_extra: '1100', precio_espera_hora: '6000',
  };
  const base = { tariff, meters: route.distanceMeters, now: new Date('2026-12-03T16:00:00Z') };
  assert.equal(estimateFare(base).amount, 3100);
  assert.equal(estimateFare({ ...base, now: new Date('2026-12-04T02:00:00Z') }).amount, 5700);
  assert.equal(estimateFare({ ...base, now: new Date('2026-12-06T16:00:00Z') }).amount, 5700);
  assert.equal(estimateFare({ ...base, retired: true }).amount, 1550);
  assert.equal(estimateFare({ ...base, meters: 16000, interurban: true }).amount, 18600);
  assert.equal(estimateFare({ ...base, fixed: '5000', waitingMinutes: 2 }).amount, 5200);
  const atKm = km => ({ lat: initialCoverage.lat + km * 180 / (6371 * Math.PI), lng: initialCoverage.lng });
  assert.equal(withinCoverage(atKm(40), initialCoverage), true);
  assert.equal(withinCoverage(atKm(99.999), initialCoverage), true);
  assert.equal(withinCoverage(atKm(100), initialCoverage), true);
  assert.equal(withinCoverage(atKm(100.001), initialCoverage), false);
  assert.equal(quoteLifetime(), 300);
  assert.throws(() => quoteLifetime('9000'), /Vigencia/);
  console.log('OK 18 comprobaciones de rutas, tarifas, cobertura y vigencia');
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
