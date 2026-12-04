const fs = require('node:fs');
const assert = require('node:assert/strict');
const { createRouter, point } = require('../../backend/trip-routing');

async function main() {
  const [manifest] = process.argv.slice(2);
  assert.ok(manifest, 'Indicá un manifiesto local JSON con puntos de referencia verificados.');
  assert.ok(process.env.ALBERDI_OSRM_ORIGIN, 'Configurá un origen OSRM en loopback.');
  const references = JSON.parse(fs.readFileSync(manifest, 'utf8'));
  assert.ok(Array.isArray(references) && references.length);
  const route = createRouter({ ALBERDI_ROUTE_PROVIDER: 'osrm', ALBERDI_OSRM_ORIGIN: process.env.ALBERDI_OSRM_ORIGIN }, 'test');
  let failures = 0;
  for (const reference of references) {
    const from = point(reference.from), to = point(reference.to);
    assert.ok(typeof reference.name === 'string' && from && to, 'Referencia inválida');
    for (const [direction, start, end] of [['ida', from, to], ['vuelta', to, from]]) {
      const result = await route(start, end);
      if (!result || result.simulated || result.distanceMeters <= 0 || result.durationSeconds <= 0 || result.coordinates.length < 2) {
        console.log(reference.name, direction, 'sin ruta válida');
        failures++;
      } else {
        console.log(JSON.stringify({ name: reference.name, direction, meters: result.distanceMeters,
          seconds: result.durationSeconds, vertices: result.coordinates.length, maneuvers: result.steps.length }));
      }
    }
  }
  if (failures) process.exitCode = 1;
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
