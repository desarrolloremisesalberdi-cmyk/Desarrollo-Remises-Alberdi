const office = ['operador', 'administrador'];
const participants = ['pasajero', 'chofer'];
const all = [...participants, ...office];
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const validId = value => typeof value === 'string' && uuid.test(value);

const validEntityId = value => validId(value) ||
  ((typeof value === 'number' || (typeof value === 'string' && /^[1-9][0-9]{0,9}$/.test(value))) &&
   Number.isInteger(Number(value)) && Number(value) > 0 && Number(value) <= 2147483647);
const sameId = (left, right) => validEntityId(left) && validEntityId(right) &&
  String(left).toLowerCase() === String(right).toLowerCase();

function withoutReceipt(record) {
  if (!record) return record;
  const { comprobante_url, ...view } = record;
  return view;
}

function installOperationalAccess(app, { db, sessions }) {
  const rules = [];
  function allow(method, paths, roles, check) {
    for (const path of paths) rules.push({
      method, pattern: new RegExp('^' + path.replace(':id', '([^/]+)') + '/?$'), roles, check
    });
  }
  const deny = (res, status = 404) => res.status(status).json({ success: false, error: 'Recurso no disponible' });
  const self = (req, id) => sameId(req.identity.id, id);
  const staff = req => office.includes(req.identity.role);
  const bindDriver = req => {
    if (req.body?.chofer_id && !self(req, req.body.chofer_id)) return false;
    req.body = { ...req.body, chofer_id: req.identity.id };
    return true;
  };
  const trip = async (req, key, mode) => {
    const id = key || req.body?.viaje_id;
    if (!validEntityId(id)) return false;
    const { rows: [row] } = await db.query(
      'SELECT id, usuario_id, chofer_id, estado, oferta_chofer_id, oferta_vence_en > clock_timestamp() AS oferta_vigente FROM viajes WHERE id = $1', [id]
    );
    if (!row) return false;
    if (mode === 'offer') {
      if (row.estado !== 'solicitado' || !row.oferta_vigente || !sameId(row.oferta_chofer_id, req.identity.id)) return false;
    } else if (!staff(req) && !sameId(req.identity.role === 'pasajero' ? row.usuario_id : row.chofer_id, req.identity.id)) {
      return false;
    }
    if (req.body && (req.body.chofer_id && !sameId(req.body.chofer_id, mode === 'offer' ? req.identity.id : row.chofer_id) ||
        req.body.usuario_id && !sameId(req.body.usuario_id, row.usuario_id))) return false;
    if (req.method === 'POST') {
      req.body = { ...req.body, viaje_id: row.id, usuario_id: row.usuario_id,
        pasajero_id: row.usuario_id, chofer_id: mode === 'offer' ? req.identity.id : row.chofer_id,
        cancelado_por: req.identity.role === 'pasajero' ? 'usuario' : req.identity.role };
    }
    return true;
  };

  allow('POST', ['/api/users/login', '/api/users/register', '/api/users/forgot-password',
    '/api/users/reset-password', '/api/choferes/login'], null);
  allow('GET', ['/api/viajes/:id/track'], null); // Retired, always 410.
  allow('GET', ['/api/destinos_fijos', '/api/tarifas'], all);
  allow('GET', ['/api/cobertura'], all);
  allow('POST', ['/api/cobertura'], ['administrador']);
  allow('GET', ['/api/publicidad/gestion', '/api/publicidad/imagen/:id'], office);
  allow('POST', ['/api/publicidad/anunciantes', '/api/publicidad/campanas'], office);
  allow('GET', ['/api/publicidad/actual'], participants);
  allow('GET', ['/api/choferes/cercanos'], ['pasajero', ...office]);
  allow('GET', ['/api/choferes', '/api/choferes/activos', '/api/finanzas/admin',
    '/api/choferes/:id/documentos'], office);
  allow('GET', ['/api/maps/(?:geocode|place/(?:autocomplete|details))/json'], all);
  allow('POST', ['/api/choferes/register', '/api/choferes/toggle-suspend'], office);
  allow('POST', ['/api/tarifas', '/api/destinos_fijos', '/api/choferes/:id/reset-password'], ['administrador']);
  allow('PUT', ['/api/destinos_fijos/:id'], ['administrador']);
  allow('DELETE', ['/api/destinos_fijos/:id'], ['administrador']);
  allow('PUT', ['/api/choferes/:id'], office, req => !req.body?.nueva_clave || req.identity.role === 'administrador');
  allow('POST', ['/api/choferes/logout'], ['chofer'], bindDriver);
  allow('POST', ['/api/choferes/set-status'], ['chofer', ...office],
    req => staff(req) ? validEntityId(req.body?.chofer_id) : bindDriver(req));
  allow('GET', ['/api/finanzas/chofer/:id'], ['chofer', ...office], (req, id) => staff(req) || self(req, id));
  allow('GET', ['/api/viajes/pasajero/:id'], ['pasajero'], self);
  allow('GET', ['/api/viajes/activo'], participants);
  allow('GET', ['/api/viajes/telefonicos'], office);
  allow('POST', ['/api/viajes/telefonicos', '/api/viajes/telefonicos/reasignar'], office);
  allow('POST', ['/api/viajes/ruta'], participants);
  allow('POST', ['/api/viajes/estimacion'], all);
  allow('GET', ['/api/choferes/:id/calificaciones'], ['chofer', ...office], (req, id) => staff(req) || self(req, id));
  allow('POST', ['/api/viajes/request'], ['pasajero'], req => {
    if (req.body?.usuario_id && !self(req, req.body.usuario_id)) return false;
    req.body = { ...req.body, usuario_id: req.identity.id };
    return true;
  });
  allow('POST', ['/api/viajes/accept', '/api/viajes/reject'], ['chofer'], req => trip(req, null, 'offer'));
  allow('POST', ['/api/viajes/start', '/api/viajes/finish', '/api/viajes/validar-comprobante',
    '/api/viajes/request-manual-close', '/api/viajes/confirmar-llegada'], ['chofer'], trip);
  allow('POST', ['/api/viajes/force-close'], office, trip);
  allow('POST', ['/api/viajes/cancel'], all, trip);
  allow('POST', ['/api/viajes/pay', '/api/viajes/calificar', '/api/viajes/comprobante'], ['pasajero'], trip);
  allow('GET', ['/api/viajes/:id/comprobante'], all, trip);
  allow('POST', ['/api/adjuntos/leer'], all);

  app.use(async (req, res, next) => {
    if (!/^\/api(?:\/|$)/i.test(req.path)) return next();
    const verb = req.method === 'HEAD' ? 'GET' : req.method;
    const rule = rules.find(candidate => candidate.method === verb && candidate.pattern.test(req.path));
    if (!rule) return deny(res);
    res.set('Cache-Control', 'no-store');
    const json = res.json.bind(res);
    res.json = payload => {
      if (payload?.viaje) return json({ ...payload, viaje: withoutReceipt(payload.viaje) });
      if (Array.isArray(payload?.viajes)) return json({ ...payload, viajes: payload.viajes.map(withoutReceipt) });
      return json(payload);
    };
    if (!rule.roles) return next();
    try {
      await sessions.requireRole(...rule.roles)(req, res, async () => {
        if (rule.check && !await rule.check(req, rule.pattern.exec(req.path)?.[1])) {
          return deny(res);
        }
        next();
      });
    } catch {
      return deny(res, 503);
    }
  });
}

module.exports = { installOperationalAccess, validId, validEntityId, sameId, withoutReceipt };
