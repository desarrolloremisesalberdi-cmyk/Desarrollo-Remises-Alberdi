const { createHmac, randomInt, timingSafeEqual } = require('node:crypto');

const lifetime = 10 * 60_000;
const maxAttempts = 5;
const accepted = { success: true, message: 'Si existe una cuenta para ese correo, recibirás instrucciones.' };
const invalid = { success: false, error: 'Código incorrecto o vencido.' };

function decode(value) {
  const match = /^v1:(\d{13}):([0-5]):([a-f0-9]{64})$/.exec(value || '');
  if (match) return { expiry: Number(match[1]), attempts: Number(match[2]), digest: match[3] };
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{50}$/.test(value)) return null;
  const packed = Buffer.from(value, 'base64url');
  if (packed.toString('base64url') !== value) return null;
  const header = packed.readUIntBE(0, 5);
  const attempts = header % 8;
  if (attempts > maxAttempts) return null;
  return { expiry: Math.floor(header / 8) * 1000, attempts, digest: packed.subarray(5).toString('hex') };
}

function encode({ expiry, attempts, digest }) {
  // Five bytes hold the expiry in Unix seconds and the remaining attempts.
  // With the full 32-byte HMAC this takes 50 characters in PostgreSQL.
  const packed = Buffer.alloc(37);
  packed.writeUIntBE(Math.ceil(expiry / 1000) * 8 + attempts, 0, 5);
  packed.write(digest, 5, 'hex');
  return packed.toString('base64url');
}

function installRecovery(app, { db, bcrypt, key, deliver, revokeSessions, clock = Date.now, code = () => String(randomInt(100000, 1000000)) }) {
  // Both limiter maps have a fixed ceiling and discard expired buckets.
  const windows = new Map();
  let cleanupAt = 0;
  function limit(bucket, maximum) {
    const now = clock();
    if (now >= cleanupAt) {
      for (const [id, state] of windows) if (state.until <= now) windows.delete(id);
      cleanupAt = now + 60_000;
    }
    const state = windows.get(bucket);
    if (state && state.until > now) {
      if (state.count >= maximum) return false;
      state.count += 1;
      return true;
    }
    if (!state && windows.size >= 4096) return false;
    windows.set(bucket, { count: 1, until: now + lifetime });
    return true;
  }

  const emailOf = value => typeof value === 'string' && value.length <= 255
    ? value.trim().toLowerCase() : '';
  const digestOf = (id, token) => createHmac('sha256', key).update(id + ':' + token).digest('hex');
  const find = async email => (await db.query(
    'SELECT id, reset_token FROM usuarios WHERE lower(email) = $1 LIMIT 2', [email]
  )).rows;
  const compareAndSet = (id, previous, next) => db.query(
    'UPDATE usuarios SET reset_token = $1 WHERE id = $2 AND reset_token IS NOT DISTINCT FROM $3',
    [next, id, previous]
  );

  app.post('/api/users/forgot-password', (req, res) => {
    const email = emailOf(req.body?.email);
    const permitted = key && deliver && email && limit('issue:ip:' + req.ip, 10) && limit('issue:email:' + email, 3);
    res.status(200).json(accepted);
    if (!permitted) return;
    // The HTTP response is independent of database state and mail delivery.
    void (async () => {
      const rows = await find(email);
      if (rows.length !== 1) return;
      const user = rows[0];
      const previous = decode(user.reset_token);
      const now = clock();
      if (previous && previous.expiry - lifetime + 60_000 > now) return;
      const token = code();
      const state = { expiry: now + lifetime, attempts: maxAttempts, digest: digestOf(user.id, token) };
      if ((await compareAndSet(user.id, user.reset_token, encode(state))).rowCount === 1) {
        try {
          await deliver(email, token);
          console.info('Recuperación: solicitud de correo aceptada por el transporte.');
        } catch (error) {
          const stage = ['gmail_oauth', 'gmail_send'].includes(error.mailStage) ? error.mailStage : 'transporte';
          const status = Number.isInteger(error.httpStatus) ? error.httpStatus : 'ERROR';
          console.error('Recuperación: envío fallido', stage, status);
        }
      }
    })().catch(error => {
      const code = /^[0-9A-Z]{5}$/.test(error.code) ? error.code : 'ERROR';
      console.error('Recuperación: no se pudo preparar el envío', code);
    });
  });

  app.post('/api/users/reset-password', async (req, res) => {
    const email = emailOf(req.body?.email);
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    const password = req.body?.nueva_clave;
    if (!key || !email || !/^\d{6}$/.test(token) || typeof password !== 'string' ||
        password.length < 6 || Buffer.byteLength(password) > 72 || !limit('reset:ip:' + req.ip, 30)) {
      return res.status(400).json(invalid);
    }
    try {
      const rows = await find(email);
      if (rows.length !== 1) return res.status(400).json(invalid);
      const user = rows[0];
      const state = decode(user.reset_token);
      if (!state || state.expiry <= clock() || state.attempts === 0) return res.status(400).json(invalid);
      const claimed = encode({ ...state, attempts: state.attempts - 1 });
      if ((await compareAndSet(user.id, user.reset_token, claimed)).rowCount !== 1) {
        return res.status(400).json(invalid);
      }
      const proposed = digestOf(user.id, token);
      const matches = timingSafeEqual(Buffer.from(state.digest, 'hex'), Buffer.from(proposed, 'hex'));
      if (!matches) return res.status(400).json(invalid);
      const hashed = await bcrypt.hash(password, 10);
      if (state.expiry <= clock()) return res.status(400).json(invalid);
      const result = await db.query(
        'UPDATE usuarios SET clave = $1, reset_token = NULL WHERE id = $2 AND reset_token = $3',
        [hashed, user.id, claimed]
      );
      if (result.rowCount !== 1) return res.status(400).json(invalid);
      await revokeSessions?.(user.id);
      return res.json({ success: true, message: 'Contraseña actualizada correctamente.' });
    } catch {
      console.error('No se pudo completar una recuperación');
      return res.status(500).json({ success: false, error: 'Error interno al procesar la solicitud.' });
    }
  });
}

module.exports = { installRecovery };
