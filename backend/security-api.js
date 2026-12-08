const { bearerToken, isTripParticipant, trustedBrowserSeconds } = require('./session-store');

const loginQueries = {
  pasajero: 'SELECT id, clave FROM usuarios WHERE dni = $1 OR lower(email) = lower($1) LIMIT 2',
  chofer: 'SELECT id, clave FROM choferes WHERE dni = $1 AND suspendido IS NOT TRUE LIMIT 2',
  operador: 'SELECT id, clave, rol FROM operadores WHERE lower(email) = lower($1) AND activo LIMIT 2'
};
const roles = ['pasajero', 'chofer', 'operador', 'administrador'];
const { validEntityId } = require('./operational-access');
const unavailable = { success: false, error: 'Servicio de seguridad no disponible' };
const missing = { success: false, error: 'Recurso no disponible' };
const badLogin = { success: false, error: 'Credenciales incorrectas' };

const browserCookie = '__Host-alberdi-operador';
const cookieOptions = { secure: true, httpOnly: true, sameSite: 'none', partitioned: true, path: '/' };

function readBrowserToken(req) {
  return new RegExp('(?:^|;\\s*)' + browserCookie + '=([A-Za-z0-9_-]{43})(?=;|$)')
    .exec(req.get('cookie') || '')?.[1];
}

function installSecurityApi(app, { db, bcrypt, sessions, links, operatorOrigin, logger = console }) {
  const attempts = new Map();
  const fallback = bcrypt.hashSync(require('node:crypto').randomBytes(32).toString('hex'), 10);

  function allowLogin(ip) {
    const now = Date.now();
    if (attempts.size >= 1024) {
      for (const [key, entry] of attempts) if (entry.until <= now) attempts.delete(key);
    }
    const existing = attempts.get(ip);
    if ((!existing || existing.until <= now) && (existing || attempts.size < 1024)) {
      attempts.set(ip, { count: 1, until: now + 600_000 });
      return true;
    }
    if (!existing || existing.count >= 15) return false;
    existing.count++;
    return true;
  }

  function run(handler) {
    return async (req, res) => {
      try {
        await handler(req, res);
      } catch {
        logger.error('Operación de seguridad no disponible');
        if (!res.headersSent) res.status(503).json(unavailable);
      }
    };
  }

  app.use('/api/seguridad', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    res.set('Referrer-Policy', 'no-referrer');
    next();
  });

  app.post('/api/seguridad/sesion', run(async (req, res) => {
    const { tipo, identificador, clave, autorizarNavegador } = req.body || {};
    if (!Object.hasOwn(loginQueries, tipo) || typeof identificador !== 'string' ||
        !identificador.trim() || identificador.length > 255 ||
        typeof clave !== 'string' || !clave || Buffer.byteLength(clave) > 72) {
      return res.status(401).json(badLogin);
    }
    if (!allowLogin(req.ip)) return res.status(429).json(badLogin);
    const { rows } = await db.query(loginQueries[tipo], [identificador.trim()]);
    const account = rows.length === 1 ? rows[0] : null;
    const match = await bcrypt.compare(clave, account?.clave || fallback);
    if (!account?.clave || !match) return res.status(401).json(badLogin);
    const session = await sessions.issue(tipo, account.id);
    if (tipo === 'operador' && autorizarNavegador === true && operatorOrigin && req.get('origin') === operatorOrigin) {
      await sessions.forgetBrowser(readBrowserToken(req));
      const token = await sessions.trustBrowser(account.id);
      res.cookie(browserCookie, token, { ...cookieOptions, maxAge: trustedBrowserSeconds * 1000 });
    }
    res.status(201).json({ success: true, session, perfil: { id: account.id, rol: account.rol || tipo } });
  }));

  function protectedRoute(allowed, handler) {
    // Express propagates errors from async middleware to the scoped error handler.
    return [sessions.requireRole(...allowed), run(handler)];
  }

  app.post('/api/seguridad/enlace-operador/canjear', run(async (req, res) => {
    if (!operatorOrigin || req.get('origin') !== operatorOrigin) return res.status(403).json(missing);
    if (!allowLogin(req.ip)) return res.status(429).json(badLogin);
    const access = await sessions.exchangeOperatorLink(req.body?.enlace);
    return access ? res.json(access) : res.status(401).json(badLogin);
  }));

  app.get('/api/seguridad/enlaces-operador', ...protectedRoute(['administrador'], async (req, res) => {
    if (!operatorOrigin || req.get('origin') !== operatorOrigin) return res.status(403).json(missing);
    res.json({ enlaces: await sessions.listOperatorLinks(req.identity.id), puedeCrear: !req.identity.ownerLink });
  }));

  app.post('/api/seguridad/enlaces-operador', ...protectedRoute(['administrador'], async (req, res) => {
    if (!operatorOrigin || req.get('origin') !== operatorOrigin || req.identity.ownerLink) return res.status(403).json(missing);
    res.status(201).json(await sessions.createOperatorLink(req.identity.id));
  }));

  app.delete('/api/seguridad/enlaces-operador/:id', ...protectedRoute(['administrador'], async (req, res) => {
    if (!operatorOrigin || req.get('origin') !== operatorOrigin || req.identity.ownerLink) return res.status(403).json(missing);
    const revoked = await sessions.revokeOperatorLink(req.identity.id, req.params.id);
    return revoked ? res.status(204).end() : res.status(404).json(missing);
  }));

  app.post('/api/seguridad/navegador-operador', run(async (req, res) => {
    if (!operatorOrigin || req.get('origin') !== operatorOrigin) return res.status(403).json({ success: false });
    const identity = await sessions.resolveBrowser(readBrowserToken(req));
    if (!identity || !['operador', 'administrador'].includes(identity.role)) {
      return res.status(401).json({ success: false });
    }
    const session = await sessions.issue('operador', identity.id);
    res.json({ success: true, session, perfil: { id: identity.id, rol: identity.role } });
  }));

  app.post('/api/seguridad/autorizar-navegador-operador', run(async (req, res) => {
    if (!operatorOrigin || req.get('origin') !== operatorOrigin) return res.status(403).json({ success: false });
    const enrollment = await sessions.enrollBrowser(req.body?.invitacion);
    if (!enrollment) return res.status(401).json({ success: false });
    await sessions.forgetBrowser(readBrowserToken(req));
    res.cookie(browserCookie, enrollment.token, { ...cookieOptions, maxAge: trustedBrowserSeconds * 1000 });
    res.status(204).end();
  }));

  app.get('/api/seguridad/sesion', ...protectedRoute(roles, async (req, res) => {
    const { id, role, expiresAt } = req.identity;
    const query = role === 'pasajero'
      ? 'SELECT id, nombre, apellido, es_jubilado FROM usuarios WHERE id = $1'
      : role === 'chofer'
        ? 'SELECT id, dni, nombre, apellido, numero_movil, vehiculo_modelo, vehiculo_patente, estado, foto_url, lat, lng FROM choferes WHERE id = $1'
        : null;
    const profile = query ? (await db.query(query, [id])).rows[0] : { id };
    if (!profile) return res.status(401).json({ success: false });
    res.json({ success: true, perfil: { ...profile, rol: role }, expiresAt });
  }));

  app.post('/api/seguridad/sesion/cerrar', ...protectedRoute(roles, async (req, res) => {
    if (!req.identity.ownerLink && operatorOrigin && req.get('origin') === operatorOrigin &&
        ['operador', 'administrador'].includes(req.identity.role)) {
      await sessions.forgetBrowser(readBrowserToken(req));
      res.clearCookie(browserCookie, cookieOptions);
    }
    await sessions.revoke(bearerToken(req));
    res.status(204).end();
  }));

  app.get('/api/seguridad/viajes/:id', ...protectedRoute(roles, async (req, res) => {
    if (!validEntityId(req.params.id)) return res.status(404).json(missing);
    const { rows } = await db.query(
      'SELECT id, usuario_id, chofer_id, estado FROM viajes WHERE id = $1', [req.params.id]
    );
    const trip = rows[0];
    if (!trip || (!isTripParticipant(req.identity, trip) &&
        !['operador', 'administrador'].includes(req.identity.role))) {
      return res.status(404).json(missing);
    }
    res.json({ success: true, viaje: { id: trip.id, estado: trip.estado } });
  }));

  app.post('/api/seguridad/viajes/:id/enlaces', ...protectedRoute(['pasajero'], async (req, res) => {
    const link = validEntityId(req.params.id) && await links.issue(req.identity.id, req.params.id);
    if (!link) return res.status(404).json(missing);
    res.status(201).json({ success: true, enlace: link });
  }));

  app.post('/api/seguridad/viajes/:id/enlaces/revocar', ...protectedRoute(['pasajero'], async (req, res) => {
    if (!validEntityId(req.params.id) || !await links.revoke(req.identity.id, req.params.id, req.body?.token)) {
      return res.status(404).json(missing);
    }
    res.status(204).end();
  }));

  app.get('/api/seguridad/seguimiento', run(async (req, res) => {
    const token = bearerToken(req);
    const trip = token && await links.resolve(token);
    if (!trip) return res.status(404).json(missing);
    res.json({ success: true, viaje: trip });
  }));

  app.use('/api/seguridad', (_error, _req, res, _next) => {
    logger.error('Operación de seguridad no disponible');
    if (!res.headersSent) res.status(503).json(unavailable);
  });
}

module.exports = { installSecurityApi };
