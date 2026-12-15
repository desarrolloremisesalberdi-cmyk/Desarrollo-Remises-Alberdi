const assert = require('node:assert/strict');
const { createMapsLookup } = require('../../backend/maps-lookup');
const { estimateCasildaAddress } = require('../../app-pasajero/src/casilda-address');

const lookup = createMapsLookup();
function request(path, query, identity = { id: 1 }) {
  const response = {
    statusCode: 200,
    set() {},
    status(code) { this.statusCode = code; return this; },
    json(body) { return { statusCode: this.statusCode, ...body }; },
  };
  return lookup({ method: 'GET', path, query, identity }, response);
}

const suggest = input => request('/place/autocomplete/json', { input });
const geocode = address => request('/geocode/json', { address });
const details = placeid => request('/place/details/json', { placeid });
const known = geocode('San Martín 3401, Casilda').results[0];
const upper = geocode('San Martín 3499, Casilda').results[0];
const estimate = geocode('San Martín 3465').results[0];
const prediction = suggest('San Martin 3465').predictions[0];

assert.match(known.place_id, /^\d+$/);
assert.match(estimate.formatted_address, /San Martín 3465, Casilda \(ubicación aproximada\)$/);
assert.equal(estimate.geometry.location_type, 'RANGE_INTERPOLATED');
assert.equal(prediction.description, estimate.formatted_address);
assert.equal(prediction.place_id, estimate.place_id);
assert.deepEqual(details(prediction.place_id).result, estimate);
assert.deepEqual(geocode(prediction.description).results[0], estimate);
assert.match(suggest('San Mar').predictions[0].description, /San Martín, Casilda$/);
assert.ok(suggest('San Martín 34').predictions.some(place => place.place_id === known.place_id));
assert.ok(estimate.geometry.location.lat > known.geometry.location.lat);
assert.ok(estimate.geometry.location.lat < upper.geometry.location.lat);
assert.equal(geocode('San Martín 99999').status, 'ZERO_RESULTS');
assert.ok(!geocode('San Martín 3465, Rosario').results.some(result => result.geometry.location_type));
assert.equal(details(estimate.place_id.replace(/3465$/, '3466')).status, 'NOT_FOUND');
assert.equal(request('/place/details/json', { placeid: prediction.place_id }, null).statusCode, 401);

const local = estimateCasildaAddress('San Martin 3465');
assert.equal(local.formattedAddress, estimate.formatted_address);
assert.deepEqual({ lat: local.lat, lng: local.lng }, estimate.geometry.location);
assert.deepEqual(estimateCasildaAddress('San Mar 3465', true), local);
assert.deepEqual(estimateCasildaAddress(local.formattedAddress), local);
assert.equal(estimateCasildaAddress('San Martín 3401'), null);
assert.equal(estimateCasildaAddress('San Martín 99999'), null);
assert.equal(estimateCasildaAddress('San Martín 3465, Rosario'), null);

const argentino = geocode('argentino 2894').resolved;
const mitre = geocode('mitre 2510').resolved;
assert.match(argentino.formatted_address, /^Bulevar Argentino 2894, Casilda/);
assert.match(mitre.formatted_address, /^Bartolomé Mitre 2510, Casilda/);
assert.equal(argentino.geometry.location_type, 'RANGE_INTERPOLATED');
assert.equal(mitre.geometry.location_type, 'RANGE_INTERPOLATED');
assert.deepEqual(geocode('BV. ARGETNINO 2894').resolved, argentino);
assert.deepEqual(geocode('Bart. Mirte 2510').resolved, mitre);
assert.deepEqual(details(argentino.place_id).result, argentino);
assert.deepEqual(details(mitre.place_id).result, mitre);
assert.equal(suggest('arGen 289').predictions[0].description.includes('Casilda'), true);
assert.equal(suggest('miRte 2510').predictions[0].place_id, mitre.place_id);
const chabas = geocode('MITRE 2399, Chabás, Santa Fe').resolved;
assert.match(chabas.formatted_address, /2399, Chabás$/);
assert.deepEqual(geocode('mitre 2399 chabas').resolved, chabas);
assert.notEqual(geocode('mitre 2399').resolved.place_id, chabas.place_id);
assert.equal(geocode('Mitre 99999').resolved, null);
assert.equal(geocode('Mitre 99999').map_candidate.requires_map, true);
assert.equal(geocode('Mitre 2510, Localidad Inexistente').resolved, null);

const mitre1250 = geocode('Mitre 1250').resolved;
assert.equal(mitre1250.geometry.location_type, 'RANGE_INTERPOLATED');
for (const [query, expected] of [
  ['Mitre 1250', mitre1250], ['Mitre1250', mitre1250], ['mitre 1250', mitre1250],
  ['Bartolomé Mitre 1250', mitre1250], ['Mitre 2510', mitre],
  ['Boulevard Argentino 2894', argentino],
]) {
  assert.deepEqual(geocode(query).resolved, expected, query);
  assert.equal(suggest(query).predictions[0].place_id, expected.place_id, query);
  assert.deepEqual(details(expected.place_id).result, expected, query);
}
assert.deepEqual(estimateCasildaAddress('Mitre1250', true), estimateCasildaAddress('Mitre 1250', true));
assert.deepEqual(estimateCasildaAddress('Mitre 1250').lat, mitre1250.geometry.location.lat);
assert.ok(estimateCasildaAddress('Boulevard Argentino 2894', true));
assert.equal(geocode('Mitre 99999').resolved, null);
const manual = suggest('Mitre 99999').predictions[0];
assert.match(manual.description, /Mitre, Casilda$/);
assert.equal(details(manual.place_id).result.requires_map, true);

console.log('Búsqueda, interpolación, selección, localidades, alturas informadas y confirmación manual: OK');
