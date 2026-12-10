// Ejecutar desde la raíz con PostgreSQL de laboratorio en 127.0.0.1:55440.
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { Pool } = require('../../backend/node_modules/pg');
const express = require('../../backend/node_modules/express');
const bcrypt = require('../../backend/node_modules/bcrypt');
const { tripTransactions } = require('../../backend/trip-transactions');
const { installSecurityApi } = require('../../backend/security-api');
const { createDriverRemoval } = require('../../backend/driver-removal');

async function main() {
  const pool = new Pool({ host: '127.0.0.1', port: 55440, user: 'postgres', max: 1, connectionTimeoutMillis: 3000 });
  let server;
  try {
    const { db, transactional, afterCommit } = tripTransactions(pool);
    await db.query(`
      CREATE TEMP TABLE operadores (id int, email text, clave text, rol text, activo boolean);
      CREATE TEMP TABLE choferes (id int PRIMARY KEY);
      CREATE TEMP TABLE viajes (id int, chofer_id int REFERENCES choferes, oferta_chofer_id int REFERENCES choferes,
        estado text, oferta_vence_en timestamptz, importe int);
      CREATE TEMP TABLE sesiones (token_digest text PRIMARY KEY, chofer_id int REFERENCES choferes);
      CREATE TEMP TABLE dispositivos_push (sesion_digest text REFERENCES sesiones);
      INSERT INTO choferes VALUES (2),(9),(10);
      INSERT INTO viajes VALUES (42,2,NULL,'finalizado',NULL,1500),(43,9,NULL,'en_camino',NULL,0),
        (44,NULL,10,'solicitado',now()+interval '5 minutes',0);
      INSERT INTO sesiones VALUES ('sesion-ficticia',2);
      INSERT INTO dispositivos_push VALUES ('sesion-ficticia');
    `);
    const clave = 'clave de ensayo sin uso en producción';
    const hash = await bcrypt.hash(clave, 4);
    await db.query(
      "INSERT INTO operadores VALUES (1,'operador-prueba',$1,'operador',true),(2,'otro-operador',$1,'administrador',true)", [hash]);
    const app = express();
    app.use(express.json());
    const disconnected = [];
    const removeDriver = createDriverRemoval({ db, transactional, afterCommit,
      disconnect: (id, digests) => disconnected.push([id, digests.map(digest => digest.token_digest)]) });
    const sessions = {
      requireRole: (...roles) => (req, res, next) => {
        const role = req.get('X-Test-Role');
        if (!roles.includes(role)) return res.status(role ? 403 : 401).json({ success: false });
        req.identity = { id: 1, role };
        next();
      },
    };
    installSecurityApi(app, { db, sessions, bcrypt, removeDriver });
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const confirm = async (id, body, role = 'operador') => fetch(
      `http://127.0.0.1:${server.address().port}/api/seguridad/choferes/${id}/eliminar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Test-Role': role },
        body: JSON.stringify(body),
      });
    const correct = { identificador: 'operador-prueba', clave };
    assert.equal((await confirm(2, correct, '')).status, 401);
    assert.equal((await confirm(2, correct, 'chofer')).status, 403);
    assert.equal((await confirm(2, { ...correct, clave: 'incorrecta' })).status, 403);
    assert.equal((await confirm(2, { ...correct, identificador: 'otro-operador' })).status, 403);
    assert.equal((await confirm(9, correct)).status, 409);
    assert.equal((await confirm(10, correct)).status, 409);
    assert.equal((await confirm(99, correct)).status, 404);

    await db.query('CREATE TEMP TABLE bloqueo (chofer_id int REFERENCES choferes); INSERT INTO bloqueo VALUES (2)');
    assert.equal((await confirm(2, correct)).status, 500);
    assert.equal((await db.query('SELECT chofer_id FROM viajes WHERE id=42')).rows[0].chofer_id, 2);
    assert.equal((await db.query('SELECT 1 FROM dispositivos_push')).rowCount, 1);
    assert.equal(disconnected.length, 0);
    await db.query('DROP TABLE bloqueo');

    assert.equal((await confirm(2, correct)).status, 200);
    assert.deepEqual(disconnected, [[2, ['sesion-ficticia']]]);
    assert.deepEqual((await db.query('SELECT id FROM choferes ORDER BY id')).rows, [{ id: 9 }, { id: 10 }]);
    assert.deepEqual((await db.query('SELECT chofer_id, estado, importe FROM viajes WHERE id=42')).rows,
      [{ chofer_id: null, estado: 'finalizado', importe: 1500 }]);
    assert.equal((await db.query('SELECT 1 FROM sesiones')).rowCount, 0);
    assert.equal((await db.query('SELECT 1 FROM dispositivos_push')).rowCount, 0);
    assert.equal((await confirm(2, correct)).status, 404);
    for (let i = 0; i < 8; i++) await confirm(99, correct);
    assert.equal((await confirm(99, correct)).status, 429);
    console.log('OK: reautenticación, viaje activo, oferta vigente, reversión, baja e historial.');
  } finally {
    if (server) server.close();
    await pool.end();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
