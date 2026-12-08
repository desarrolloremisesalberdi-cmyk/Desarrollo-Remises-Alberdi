const { createHash, randomBytes } = require('node:crypto');

const lifetimeSeconds = 8 * 60 * 60;
const trustedBrowserSeconds = 30 * 24 * 60 * 60;
const owners = { pasajero: 'pasajero_id', chofer: 'chofer_id', operador: 'operador_id' };
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const bearerPattern = /^Bearer ([A-Za-z0-9_-]{43}(?:\.[a-f0-9]{64})?)$/i;

function tokenDigest(token) {
  return typeof token === 'string' && bearerPattern.test('Bearer ' + token)
    ? createHash('sha256').update(token).digest('hex') : null;
}

function newToken() {
  return randomBytes(32).toString('base64url');
}

function browserDigest(token) {
  return typeof token === 'string' && tokenPattern.test(token)
    ? createHash('sha256').update('panel-browser:' + token).digest('hex') : null;
}

function bearerToken(req) {
  return bearerPattern.exec(req.get('authorization') || '')?.[1] ?? null;
}

function createSessions(db, disconnect = () => {}) {
  async function enrollBrowser(invitation) {
    if (typeof invitation !== 'string' || !tokenPattern.test(invitation)) return null;
    const token = newToken();
    const { rows } = await db.query(
      `UPDATE sesiones s SET token_digest = $2, vence_en = now() + make_interval(secs => $3)
       FROM operadores o WHERE s.token_digest = $1 AND s.operador_id = o.id AND o.activo
         AND s.revocada_en IS NULL AND s.vence_en > now()
       RETURNING o.id, o.rol AS role`,
      [createHash('sha256').update('panel-enrollment:' + invitation).digest('hex'), browserDigest(token), trustedBrowserSeconds]
    );
    return rows[0] ? { ...rows[0], token } : null;
  }
  async function issue(kind, id) {
    if (!Object.hasOwn(owners, kind)) throw new Error('Tipo de sesión inválido');
    const token = newToken();
    const result = await db.query(
      `INSERT INTO sesiones (token_digest, ${owners[kind]}, vence_en)
       VALUES ($1, $2, now() + make_interval(secs => $3)) RETURNING vence_en`,
      [tokenDigest(token), id, lifetimeSeconds]
    );
    return { token, expiresAt: result.rows[0].vence_en };
  }

  async function resolve(token) {
    return resolveDigest(tokenDigest(token), typeof token === 'string' ? token.split('.')[1] : undefined);
  }

  async function createOperatorLink(operatorId) {
    const token = newToken();
    const id = createHash('sha256').update('panel-owner-link:' + token).digest('hex');
    await db.query(
      "INSERT INTO sesiones (token_digest, operador_id, vence_en) VALUES ($1, $2, 'infinity')",
      [id, operatorId]
    );
    return { id, token };
  }

  async function exchangeOperatorLink(secret) {
    if (typeof secret !== 'string' || !tokenPattern.test(secret)) return null;
    const id = createHash('sha256').update('panel-owner-link:' + secret).digest('hex');
    const token = newToken() + '.' + id;
    const { rows } = await db.query(
      `WITH owner AS (
         SELECT o.id, o.rol FROM sesiones s JOIN operadores o ON o.id = s.operador_id
         WHERE s.token_digest = $1 AND s.vence_en = 'infinity' AND s.revocada_en IS NULL
           AND o.activo AND o.rol = 'administrador'
       ), issued AS (
         INSERT INTO sesiones (token_digest, operador_id, vence_en)
         SELECT $2, id, now() + make_interval(secs => $3) FROM owner RETURNING vence_en
       )
       SELECT owner.id, owner.rol, issued.vence_en AS "expiresAt" FROM owner CROSS JOIN issued`,
      [id, tokenDigest(token), lifetimeSeconds]
    );
    const row = rows[0];
    return row ? { session: { token, expiresAt: row.expiresAt }, perfil: { id: row.id, rol: row.rol } } : null;
  }

  async function listOperatorLinks(operatorId) {
    const { rows } = await db.query(
      "SELECT token_digest AS id FROM sesiones WHERE operador_id = $1 AND vence_en = 'infinity' AND revocada_en IS NULL ORDER BY token_digest",
      [operatorId]
    );
    return rows;
  }

  async function revokeOperatorLink(operatorId, id) {
    if (typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id)) return false;
    const { rowCount } = await db.query(
      "UPDATE sesiones SET revocada_en = now() WHERE operador_id = $1 AND token_digest = $2 AND vence_en = 'infinity' AND revocada_en IS NULL",
      [operatorId, id]
    );
    if (rowCount) disconnect(id);
    return Boolean(rowCount);
  }

  async function trustBrowser(operatorId) {
    const token = newToken();
    await db.query(
      'INSERT INTO sesiones (token_digest, operador_id, vence_en) VALUES ($1, $2, now() + make_interval(secs => $3))',
      [browserDigest(token), operatorId, trustedBrowserSeconds]
    );
    return token;
  }

  async function forgetBrowser(token) {
    const digest = browserDigest(token);
    if (digest) await db.query('UPDATE sesiones SET revocada_en = now() WHERE token_digest = $1 AND revocada_en IS NULL', [digest]);
  }

  async function resolveDigest(digest, ownerLink = null) {
    if (!digest) return null;
    const result = await db.query(
      `SELECT coalesce(to_jsonb(s.pasajero_id), to_jsonb(s.chofer_id), to_jsonb(s.operador_id)) AS id,
              CASE WHEN s.pasajero_id IS NOT NULL THEN 'pasajero'
                   WHEN s.chofer_id IS NOT NULL THEN 'chofer' ELSE o.rol END AS role,
              s.vence_en AS "expiresAt"
       FROM sesiones s
       LEFT JOIN choferes c ON c.id = s.chofer_id
       LEFT JOIN operadores o ON o.id = s.operador_id
       WHERE s.token_digest = $1 AND s.revocada_en IS NULL AND s.vence_en > now() AND isfinite(s.vence_en)
         AND (s.chofer_id IS NULL OR c.suspendido IS NOT TRUE)
         AND (s.operador_id IS NULL OR o.activo IS TRUE)
         AND ($2::text IS NULL OR (o.rol = 'administrador' AND EXISTS (
           SELECT 1 FROM sesiones parent WHERE parent.token_digest = $2 AND parent.operador_id = s.operador_id
             AND parent.vence_en = 'infinity' AND parent.revocada_en IS NULL
         )))`,
      [digest, ownerLink]
    );
    const session = result.rows[0];
    return session && ownerLink ? { ...session, ownerLink } : session || null;
  }

  async function revoke(token) {
    const digest = tokenDigest(token);
    if (digest) {
      await db.query(
        'UPDATE sesiones SET revocada_en = now() WHERE token_digest = $1 AND revocada_en IS NULL', [digest]
      );
      disconnect(digest);
    }
  }

  async function revokeOwner(kind, id) {
    if (!Object.hasOwn(owners, kind)) return;
    const { rows } = await db.query(
      `UPDATE sesiones SET revocada_en = now() WHERE ${owners[kind]} = $1
       AND revocada_en IS NULL RETURNING token_digest`, [id]
    );
    for (const row of rows) disconnect(row.token_digest);
  }

  function requireRole(...roles) {
    return async (req, res, next) => {
      const session = await resolve(bearerToken(req));
      if (!session) return res.status(401).json({ success: false, error: 'Sesión no válida' });
      if (!roles.includes(session.role)) return res.status(403).json({ success: false, error: 'Acceso denegado' });
      req.identity = session;
      return next();
    };
  }

  async function authenticateSocket(socket, next) {
    try {
      const token = socket.handshake.auth?.token;
      const session = await resolve(token);
      if (!session) return next(new Error('Sesión no válida'));
      socket.data.identity = session;
      const expiration = setTimeout(() => socket.disconnect(true),
        Math.max(0, new Date(session.expiresAt).getTime() - Date.now()));
      expiration.unref();
      socket.once('disconnect', () => clearTimeout(expiration));
      socket.use(async (_packet, done) => {
        try {
          const current = await resolve(token);
          if (current && current.role === session.role && current.id === session.id) return done();
        } catch {
          // Database outages fail closed.
        }
        socket.disconnect(true);
        return done(new Error('Sesión no válida'));
      });
      await socket.join('sesion:' + tokenDigest(token));
      if (session.ownerLink) {
        await socket.join('sesion:' + session.ownerLink);
        if (!await resolve(token)) {
          socket.disconnect(true);
          return next(new Error('Sesión no válida'));
        }
      }
      return next();
    } catch {
      return next(new Error('Sesión no válida'));
    }
  }

  return { issue, resolve, resolveDigest, trustBrowser, forgetBrowser, enrollBrowser,
    createOperatorLink, exchangeOperatorLink, listOperatorLinks, revokeOperatorLink,
    resolveBrowser: token => resolveDigest(browserDigest(token)),
    revoke, revokeOwner, requireRole, authenticateSocket };
}

function isTripParticipant(identity, trip) {
  return Boolean(identity && trip && (
    (identity.role === 'pasajero' && identity.id === trip.usuario_id) ||
    (identity.role === 'chofer' && identity.id === trip.chofer_id)
  ));
}

module.exports = { bearerToken, createSessions, isTripParticipant, newToken, tokenDigest, trustedBrowserSeconds };
