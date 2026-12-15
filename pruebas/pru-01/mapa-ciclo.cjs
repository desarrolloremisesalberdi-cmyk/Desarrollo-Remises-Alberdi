const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { parse } = require('../../app-pasajero/node_modules/@babel/parser');

function component(file) {
  const source = fs.readFileSync(file, 'utf8');
  const ast = parse(source, { sourceType: 'module', plugins: ['jsx'] });
  const body = ast.program.body.find(node => node.type === 'ExportDefaultDeclaration').declaration.body.body;
  return { source, body };
}

function code({ source }, node) {
  return source.slice(node.start, node.end);
}

function verifyPassenger(file, native) {
  const screen = component(file);
  const functions = screen.body.filter(node => node.type === 'FunctionDeclaration');
  const clear = functions.find(node => node.id.name === 'clearTripRoute');
  const confirmed = functions.find(node => node.id.name === 'applyTripEnd');
  const event = functions.find(node => node.id.name === 'applyTripEvent');
  const setters = {};
  const own = { coords: { lat: -33, lng: -61 }, label: 'Posición propia' };
  const ref = current => ({ current });
  const sandbox = {
    user: { id: 12 }, currentTrip: ref(native ? { id: 7, closed: false } : { id: 7, phase: 3 }),
    assignedDriver: ref({ id: 2, nombre: 'Chofer de ensayo', lat: -34, lng: -62 }),
    passengerLocation: ref(own), closedTrips: ref(new Set()), ratingAfterClose: ref(null),
    addressRevision: ref({ origen: 0, destino: 0 }), countdownIntervalRef: ref(41),
    clearInterval: id => assert.equal(id, 41),
  };
  for (const call of clear.body.body.map(node => node.expression).filter(node => /^set[A-Z]/.test(node?.callee?.name))) {
    const name = call.callee.name;
    sandbox[name] = value => { setters[name] = typeof value === 'function' ? value(0) : value; };
  }
  vm.createContext(sandbox);
  const terminal = vm.runInContext([
    code(screen, clear), event ? code(screen, event) : '', code(screen, confirmed), 'applyTripEnd',
  ].join('\n'), sandbox);
  assert.equal(terminal({ pasajero_id: 12, viaje_id: 6 }), false);
  assert.equal(terminal({ pasajero_id: 12, viaje_id: 7 }), true);
  assert.equal(terminal({ pasajero_id: 12, viaje_id: 7 }), false);
  assert.equal(setters.setCoordsOrigen, own.coords);
  assert.equal(setters.setOrigenTexto, own.label);
  assert.equal(setters.setCoordsDestino, null);
  assert.equal(setters.setDestinoTexto, '');
  assert.equal(setters.setChoferAsignado, null);
  assert.equal(setters.setTripStage, null);
  assert.equal(setters.setAddressInputKey, 1);
  assert.equal(sandbox.addressRevision.current.destino, 1);
  assert.equal(sandbox.closedTrips.current.has('7'), true);
  assert.equal(sandbox.ratingAfterClose.current.chofer.id, 2);
  assert.equal(sandbox.ratingAfterClose.current.chofer.lat, undefined);
  const snapshot = screen.body.find(node => (
    node.type === 'VariableDeclaration' && node.declarations[0].init?.callee?.name === 'useActiveTrip'
  )).declarations[0].init.arguments[1];
  const callback = vm.runInContext(code(screen, snapshot), sandbox);
  sandbox.currentTrip.current = native ? { id: 8, closed: false } : { id: 8, phase: 1 };
  callback({ viaje: { id: 7, estado: 'en_camino' }, chofer: { id: 2, lat: -33, lng: -61 } });
  assert.equal(sandbox.currentTrip.current.id, 8);
}

verifyPassenger('app-pasajero/src/screens/MapScreen.js', true);
verifyPassenger('app-pasajero/src/screens/MapScreen.web.js', false);

const driver = component('app-chofer/src/screens/MainScreen.js');
const effect = driver.body.map(node => node.expression)
  .find(node => node?.callee?.name === 'useEffect' && code(driver, node).includes('framedLeg.current = leg'));
const [fitCamera, dependencies] = effect.arguments;
assert.ok(!code(driver, dependencies).includes('panelBottomPadding'));
const cameras = [];
const trip = { id: 7, estado: 'en_camino' };
const routing = { leg: JSON.stringify([trip.id, trip.estado]), coordinates: [{}, {}] };
const camera = {
  activeTrip: trip, guidedRoute: routing, framedLeg: { current: null }, followMapRef: { current: true },
  mapRef: { current: { fitToCoordinates: coords => cameras.push(coords) } },
};
const update = vm.runInNewContext(code(driver, fitCamera), camera);
update();
assert.equal(cameras.length, 1);
camera.guidedRoute = { ...routing, coordinates: [{}, {}, {}] };
update();
assert.equal(cameras.length, 1);
trip.estado = 'en_viaje';
update();
assert.equal(cameras.length, 1);
camera.guidedRoute.leg = JSON.stringify([trip.id, trip.estado]);
update();
assert.equal(cameras.length, 2);
console.log('OK: limpieza de Pasajero Android/web, snapshot cerrado tardío y encuadre de Chofer por etapa.');
