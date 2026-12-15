// Requiere una instancia desechable de PostgreSQL en 127.0.0.1:55441.
// Usa tablas de ensayo, rutas simuladas y sesiones ficticias. No ejecuta migraciones.
const assert = require('node:assert/strict');
const { fork } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { Client } = require('../../backend/node_modules/pg');
const { io } = require('../../app-chofer/node_modules/socket.io-client');
const { createSessions } = require('../../backend/session-store');
const connection = { host: '127.0.0.1', port: 55441, user: 'postgres', connectionTimeoutMillis: 2000 };

if (process.argv[2] === 'backend') {
  const database = process.argv[3];
  assert.match(database, /^direccion_lab_[0-9a-f]{32}$/);
  assert.ok(process.send);
  const config = require('../../backend/config/environment');
  config.loadEnvironment = () => ({
    ALBERDI_ENV: 'test', ALBERDI_ROUTE_PROVIDER: 'simulated',
    DATABASE_URL: 'postgres://postgres:fixture@127.0.0.1:55441/' + database,
    OPERATOR_WEB_URL: 'http://127.0.0.1:5173', PASSENGER_WEB_URL: 'http://127.0.0.1:8082',
    DRIVER_WEB_URL: 'http://127.0.0.1:8081',
  });
  const { Server } = require('node:net');
  const listen = Server.prototype.listen;
  Server.prototype.listen = function (_port, callback) {
    Server.prototype.listen = listen;
    return listen.call(this, 0, '127.0.0.1', () => {
      callback();
      process.send(this.address().port);
    });
  };
  globalThis.fetch = () => Promise.reject(new Error('Servicios externos deshabilitados'));
  require('../../backend/index');
} else {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}

async function main() {
  const admin = new Client({ ...connection, database: 'postgres' });
  await admin.connect();
  const { rows: [instance] } = await admin.query("SELECT inet_server_port() AS port, current_setting('data_directory') AS root");
  assert.equal(instance.port, 55441);
  assert.match(instance.root.replaceAll('\\', '/'), /\/\.env\.pg-local\/address-lab-20261210$/);
  const database = 'direccion_lab_' + randomUUID().replaceAll('-', '');
  await admin.query('CREATE DATABASE ' + database);
  const db = new Client({ ...connection, database });
  let backend;
  const sockets = [];
  try {
    await db.connect();
    await db.query(readFileSync('backend/schema.sql', 'utf8'));
    await db.query(`
      ALTER TABLE choferes ADD suspendido boolean DEFAULT false, ADD gps_actualizado_en timestamptz;
      ALTER TABLE viajes ADD origen_direccion text, ADD destino_direccion text, ADD oferta_chofer_id uuid,
        ADD oferta_vence_en timestamptz, ADD solicitud_clave uuid, ADD destino_fijo_id integer,
        ADD costo_fijo numeric, ADD es_fuera_de_casilda boolean, ADD espera_minutos integer,
        ADD espera_iniciada_en timestamptz, ADD costo_espera numeric, ADD cotizacion_id uuid;
      CREATE TABLE operadores (id uuid PRIMARY KEY, rol text, activo boolean);
      CREATE TABLE sesiones (token_digest text PRIMARY KEY, pasajero_id uuid, chofer_id uuid, operador_id uuid,
        vence_en timestamptz, revocada_en timestamptz);
      CREATE TABLE despacho_telefonico (viaje_id uuid PRIMARY KEY, operador_id uuid, solicitud_clave uuid UNIQUE,
        movimientos jsonb DEFAULT '[]'::jsonb);
      CREATE TABLE cotizaciones_viaje (id uuid PRIMARY KEY, pasajero_id uuid, vence_en timestamptz,
        datos jsonb, creado_en timestamptz DEFAULT now());
      CREATE TABLE cobertura_servicio (id int PRIMARY KEY, lat double precision, lng double precision, radio_km double precision);
      INSERT INTO cobertura_servicio VALUES (1,-33.044167,-61.168056,40);
      INSERT INTO tarifas (bajada_bandera_diurna,precio_100m_diurna,bajada_bandera_jubilados,precio_100m_jubilados,
                           bajada_bandera_nocturna,precio_100m_nocturna) VALUES (1000,100,1000,100,1000,100);
    `);
    const operator = randomUUID(), passenger = randomUUID(), near = randomUUID(), far = randomUUID();
    await db.query("INSERT INTO operadores VALUES ($1,'operador',true)", [operator]);
    await db.query("INSERT INTO usuarios (id,nombre,apellido,telefono) VALUES ($1,'Pasajero','Ensayo','0')", [passenger]);
    await db.query(`INSERT INTO choferes (id,nombre,apellido,is_online,estado,lat,lng,numero_movil) VALUES
      ($1,'Chofer','Cercano',true,'libre',-33.0475,-61.189,101),
      ($2,'Chofer','Lejano',true,'libre',-33.066,-61.16,102)`, [near, far]);
    const sessions = createSessions(db);
    const office = (await sessions.issue('operador', operator)).token;
    const rider = (await sessions.issue('pasajero', passenger)).token;
    const driverTokens = new Map();
    for (const id of [near, far]) driverTokens.set(id, (await sessions.issue('chofer', id)).token);
    backend = fork(__filename, ['backend', database]);
    const port = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('El backend local no inició')), 5000);
      backend.once('message', value => { clearTimeout(timer); resolve(value); });
      backend.once('exit', () => { clearTimeout(timer); reject(new Error('El backend local se detuvo')); });
    });
    const base = 'http://127.0.0.1:' + port;
    async function call(path, token, status, body) {
      const response = await fetch(base + path, {
        method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(4000),
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body),
      });
      assert.equal(response.status, status, path);
      return response.json();
    }
    const offers = new Map();
    for (const [id, token] of driverTokens) {
      const socket = io(base, { auth: { token }, reconnection: false, transports: ['websocket'] });
      sockets.push(socket);
      offers.set(id, []);
      socket.on('new_ride_request', offer => offers.get(id).push(offer));
      await new Promise((resolve, reject) => {
        socket.once('connect', resolve);
        socket.once('connect_error', reject);
      });
    }
    async function locate(address, token) {
      const result = await call('/api/maps/geocode/json?address=' + encodeURIComponent(address), token, 200);
      assert.ok(result.resolved, address);
      return { ...result.resolved.geometry.location, direccion: result.resolved.formatted_address };
    }
    async function confirmOffer(id, assigned) {
      const other = assigned === near ? far : near;
      const token = driverTokens.get(assigned);
      const snapshot = await call('/api/viajes/activo', token, 200);
      assert.equal(snapshot.viaje.id, id);
      assert.equal(snapshot.viaje.oferta_chofer_id, assigned);
      assert.equal((await call('/api/viajes/activo', driverTokens.get(other), 200)).viaje, null);
      const limit = Date.now() + 2000;
      while (!offers.get(assigned).some(offer => offer.id === id) && Date.now() < limit) {
        await new Promise(resolve => setTimeout(resolve, 20));
      }
      assert.ok(offers.get(assigned).some(offer => offer.id === id), 'Oferta Socket.IO');
      assert.ok(!offers.get(other).some(offer => offer.id === id));
      return snapshot.viaje;
    }
    async function complete(id, assigned, destination) {
      const token = driverTokens.get(assigned);
      const body = { viaje_id: id, chofer_id: assigned };
      await call('/api/viajes/accept', token, 200, body);
      await call('/api/viajes/start', token, 200, body);
      const closed = await call('/api/viajes/finish', token, 200, {
        ...body, fin_lat: destination.lat, fin_lng: destination.lng,
      });
      assert.equal(closed.success, true);
      assert.equal((await db.query('SELECT estado FROM viajes WHERE id=$1', [id])).rows[0].estado, 'finalizado');
      assert.equal((await db.query('SELECT estado FROM choferes WHERE id=$1', [assigned])).rows[0].estado, 'libre');
    }
    const origin = await locate('argentino 2894', office);
    const dest = await locate('mitre 2510', office);
    const neighbor = await locate('mitre 2399, Chabás', office);
    for (const [manual, assigned, destination] of [[false, near, dest], [true, far, neighbor]]) {
      const body = { origen: origin, destino: destination, chofer_id: manual ? assigned : null, solicitud_clave: randomUUID() };
      const { viaje } = await call('/api/viajes/telefonicos', office, 201, body);
      assert.equal((await call('/api/viajes/telefonicos', office, 200, body)).viaje.id, viaje.id);
      const offer = await confirmOffer(viaje.id, assigned);
      assert.equal(offer.pasajero_nombre, 'Pedido telefónico');
      assert.equal(offer.destino_direccion, destination.direccion);
      await complete(viaje.id, assigned, destination);
    }
    await call('/api/viajes/telefonicos', office, 422, {
      origen: origin, destino: { ...dest, lat: -34 }, solicitud_clave: randomUUID(),
    });
    const pinned = { lat: dest.lat, lng: dest.lng, direccion: 'Punto de ensayo confirmado en el mapa' };
    const { viaje: mapped } = await call('/api/viajes/telefonicos', office, 201, {
      origen: origin, destino: pinned, solicitud_clave: randomUUID(),
    });
    assert.equal((await confirmOffer(mapped.id, near)).destino_direccion, pinned.direccion);
    await complete(mapped.id, near, pinned);
    const from = await locate('BV ARGETNINO 2894', rider);
    const to = await locate('Mitre1250', rider);
    assert.deepEqual(to, await locate('Bartolomé Mitre 1250', rider));
    const { cotizacion } = await call('/api/viajes/estimacion', rider, 200, { origen: from, destino: to });
    const request = {
      origen_lat: from.lat, origen_lng: from.lng, origen_direccion: from.direccion,
      destino_lat: to.lat, destino_lng: to.lng, destino_direccion: to.direccion,
      chofer_destinado_id: near, cotizacion_id: cotizacion.id,
    };
    const { viaje } = await call('/api/viajes/request', rider, 200, request);
    assert.equal((await confirmOffer(viaje.id, near)).destino_direccion, to.direccion);
    await complete(viaje.id, near, to);
    assert.equal((await call('/api/viajes/activo', rider, 200)).viaje, null);
    const secondQuote = (await call('/api/viajes/estimacion', rider, 200, { origen: to, destino: from })).cotizacion;
    const { viaje: next } = await call('/api/viajes/request', rider, 200, {
      origen_lat: to.lat, origen_lng: to.lng, origen_direccion: to.direccion,
      destino_lat: from.lat, destino_lng: from.lng, destino_direccion: from.direccion,
      chofer_destinado_id: near, cotizacion_id: secondQuote.id,
    });
    assert.notEqual(next.id, viaje.id);
    assert.equal((await call('/api/viajes/activo', rider, 200)).viaje.id, next.id);
    await call('/api/viajes/cancel', rider, 200, { viaje_id: next.id, cancelado_por: 'pasajero' });
    assert.equal((await call('/api/viajes/activo', rider, 200)).viaje, null);
    assert.equal((await db.query('SELECT estado FROM viajes WHERE id=$1', [viaje.id])).rows[0].estado, 'finalizado');
    console.log('OK: telefonico automatico y manual, Chabas, cobertura, Socket.IO, pedido cotizado de Pasajero, cierre, nuevo viaje y cancelación.');
  } finally {
    for (const socket of sockets) socket.disconnect();
    if (backend && backend.exitCode === null && backend.signalCode === null) {
      await new Promise(resolve => { backend.once('exit', resolve); backend.kill(); });
    }
    await db.end();
    await admin.end();
  }
}
