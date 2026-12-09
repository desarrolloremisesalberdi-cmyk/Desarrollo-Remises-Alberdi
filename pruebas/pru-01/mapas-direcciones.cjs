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

console.log('22 comprobaciones de búsqueda, interpolación y permisos satisfactorias');
