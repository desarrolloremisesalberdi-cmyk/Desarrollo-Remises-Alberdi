const assert = require('node:assert/strict');
const { issueQuote, acceptedQuote } = require('../../backend/trip-quotes');
const { validateAdvertisement, selectAdvertisement } = require('../../backend/advertisements');

async function main() {
  let stored;
  const db = { async query(sql, parameters) {
    if (sql.startsWith('INSERT')) {
      stored = { id: parameters[0], datos: JSON.parse(JSON.stringify(parameters[3])),
        creado_en: '2026-12-04T15:00:00Z', vence_en: '2026-12-04T15:05:00Z' };
      return { rows: [stored] };
    }
    return { rows: stored.id === parameters[0] ? [stored] : [] };
  } };
  const source = { version: 1, estimate: { amount: 3100 }, tariff: { precio_100m_diurna: 100 }, route: { distanceMeters: 2100 } };
  const issued = await issueQuote(db, 'pasajero-ficticio', source, 300);
  source.tariff.precio_100m_diurna = 250;
  source.estimate.amount = 6250;
  const driver = await acceptedQuote(db, issued.id);
  assert.equal(driver.estimacion.amount, 3100);
  assert.equal(driver.cotizacion.version, 1);
  assert.equal(stored.datos.tariff.precio_100m_diurna, 100);
  const ad = { name: 'Comercio ficticio', text: 'Anuncio local', startsAt: '2026-12-04T15:00:00Z',
    endsAt: '2026-12-04T16:00:00Z', priority: 10, audience: 'pasajero', active: true };
  assert.equal(validateAdvertisement({ ...ad, text: '<img>' }), null);
  assert.throws(() => validateAdvertisement({ ...ad, image: 'data:image/svg+xml;base64,AAAA' }), /Imagen/);
  const entry = { ...validateAdvertisement(ad), id: 'ad-ficticio', advertiserActive: true };
  assert.equal(selectAdvertisement([entry], 'pasajero', false, entry.from).id, entry.id);
  assert.equal(selectAdvertisement([entry], 'pasajero', false, entry.until), null);
  assert.equal(selectAdvertisement([{ ...entry, audience: 'ambas' }], 'chofer', true, entry.from), null);
  console.log('OK 8 comprobaciones con almacenamiento simulado de cotización y publicidad');
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
