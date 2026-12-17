const { loadEnvironment, deployment, serverConfig } = require('./config/environment');
const env = loadEnvironment();
const mode = deployment(env);
const config = serverConfig(env, mode);
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const pool = require('./config/db').createDatabase(env, mode);
const { db, transactional, afterCommit } = require('./trip-transactions').tripTransactions(pool);
const bcrypt = require('bcrypt');
const nodemailer = require('nodemailer');
const transporter = config.mail ? nodemailer.createTransport({
  ...config.mail,
  connectionTimeout: 5000,
  greetingTimeout: 5000,
  socketTimeout: 5000
}) : null;

function logBackendError(context, error) {
  const code = error?.code;
  const safeCode = typeof code === 'string' && /^[0-9][A-Z0-9]{4}$/.test(code) ? code : undefined;
  console.error(context, safeCode || 'ERROR');
}

// Utils
let recoverySchema;
function hasRecoverySchema() {
  recoverySchema ??= db.query("SELECT count(*) = 3 AS ready FROM information_schema.columns WHERE table_schema = current_schema() AND ((table_name = 'viajes' AND column_name IN ('destino_direccion','espera_iniciada_en')) OR (table_name = 'choferes' AND column_name = 'gps_actualizado_en'))")
    .then(({ rows }) => rows[0].ready)
    .catch(error => { recoverySchema = undefined; throw error; });
  return recoverySchema;
}

const activeStates = ['solicitado', 'en_camino', 'en_viaje', 'en_curso'];
const { point: routePoint, createRouter, estimateFare } = require('./trip-routing');
const findRoute = createRouter(env, mode);
const { coverageConfig, withinCoverage, validCoverage } = require('./coverage');
const { quoteLifetime, quotesAvailable, issueQuote, quoteForRequest, acceptedQuote } = require('./trip-quotes');
const quoteSeconds = quoteLifetime(env.ALBERDI_QUOTE_TTL_SECONDS);

async function verifiedFixedDestination(id) {
  const { rows: [fixed] } = await db.query(
    "SELECT f.precio_fijo,to_jsonb(f)->>'lat' AS lat,to_jsonb(f)->>'lng' AS lng FROM destinos_fijos f WHERE id=$1", [id]);
  if (!fixed || fixed.lat == null || fixed.lng == null) return null;
  const destination = routePoint({ lat: Number(fixed.lat), lng: Number(fixed.lng) });
  return destination && { destination, price: fixed.precio_fijo };
}

function calculateDistance(lat1, lon1, lat2, lon2, factor = 1.3) {
  const R = 6371; // Radio de la Tierra en km
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
            Math.sin(dLon/2) * Math.sin(dLon/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return R * c * factor; // El factor histórico se conserva en el cierre y la asignación.
}

function getTarifaType() {
  const now = new Date();
  const day = now.getDay(); // 0 = Sunday, 1 = Monday, etc.
  const hour = now.getHours();
  // Domingo (0) todo el día es tarifa 3 (Nocturna)
  if (day === 0) return 'nocturna';
  // Lunes a Sábado: Nocturna es de 22 a 06
  if (hour >= 22 || hour < 6) return 'nocturna';
  // Resto es Diurna
  return 'diurna';
}



const app = express();
const server = http.createServer(app);

// Configuración de CORS
const operatorOrigin = new URL(config.links.OPERATOR_WEB_URL).origin;
app.use(cors((req, callback) => {
  const fromOperator = req.get('origin') === operatorOrigin;
  callback(null, {
    origin: fromOperator ? operatorOrigin : '*',
    credentials: fromOperator,
    methods: ['GET', 'POST', 'PUT', 'DELETE']
  });
}));

app.use('/api/users/register', (req, res, next) => {
  if (req.method === 'POST') {
    res.once('finish', () => {
      console.info('Registro de pasajero:', res.statusCode, res.locals.registrationCode || 'HTTP');
    });
  }
  next();
});
app.use(express.json({ limit: '50mb' }));

const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
});

const { createSessions, bearerToken, tokenDigest } = require('./session-store');
const { createTrackingLinks } = require('./tracking-links');
const { installSecurityApi } = require('./security-api');
function disconnectSession(digest) {
  io.in('sesion:' + digest).disconnectSockets(true);
  io.of('/seguridad').in('sesion:' + digest).disconnectSockets(true);
}
const sessions = createSessions(db, disconnectSession);
const { createDriverRemoval } = require('./driver-removal');
const removeDriver = createDriverRemoval({
  db, transactional, afterCommit,
  disconnect: (id, digests) => {
    for (const digest of digests) disconnectSession(digest.token_digest);
    emitOperational('driver_disconnected', { chofer_id: id });
  }
});
installSecurityApi(app, { db, bcrypt, sessions, operatorOrigin, removeDriver, links: createTrackingLinks(db, findRoute) });
const expoPushEnabled = mode === 'production' && Boolean(env.ALBERDI_EXPO_PUSH_ACCESS_TOKEN && env.ALBERDI_PUSH_KEY);
const pushDevices = (mode === 'test' || expoPushEnabled) && env.ALBERDI_PUSH_KEY &&
  require('./push-device-store').createPushDeviceStore(db, env.ALBERDI_PUSH_KEY);
const { createSimulatedPush, createExpoPushProvider } = require('./push-notifications');
const simulatedPush = mode === 'test' && createSimulatedPush({
  db, store: pushDevices, resolveDigest: sessions.resolveDigest, provider: { async send() {} },
});
const expoPush = expoPushEnabled && createSimulatedPush({
  db, store: pushDevices, resolveDigest: sessions.resolveDigest, providerName: 'expo',
  provider: createExpoPushProvider(env.ALBERDI_EXPO_PUSH_ACCESS_TOKEN),
});
if (expoPush) {
  app.post('/api/push/expo/vincular', sessions.requireRole('chofer', 'pasajero'), async (req, res) => {
    const token = req.body?.token;
    if (typeof token !== 'string' || !/^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{10,120}\]$/.test(token)) {
      return res.status(400).json({ success: false });
    }
    const hash = require('node:crypto').createHash('sha256').update('expo-device:' + token).digest('hex');
    const device = [hash.slice(0, 8), hash.slice(8, 12), hash.slice(12, 16), hash.slice(16, 20), hash.slice(20, 32)].join('-');
    const linked = await pushDevices.register(req.identity, tokenDigest(bearerToken(req)), device, token, 'expo');
    if (!linked) return res.status(409).json({ success: false });
    res.status(204).end();
  });
}
if (simulatedPush) {
  const participant = sessions.requireRole('chofer', 'pasajero');
  app.post('/api/push/simulado/vincular', participant, async (req, res) => {
    const device = req.body?.dispositivo;
    if (!validId(device)) return res.status(400).json({ success: false });
    const digest = tokenDigest(bearerToken(req));
    const linked = pushDevices ? await pushDevices.register(req.identity, digest, device, device, 'simulado')
      : simulatedPush.register(req.identity, digest, device);
    if (!linked) return res.status(400).json({ success: false });
    res.status(204).end();
  });
  app.post('/api/push/simulado/desvincular', participant, async (req, res) => {
    const device = req.body?.dispositivo;
    if (!validId(device)) return res.status(404).json({ success: false });
    const digest = tokenDigest(bearerToken(req));
    const removed = pushDevices ? await pushDevices.unlink(req.identity, digest, device, 'simulado')
      : simulatedPush.unlink(req.identity, digest, device);
    if (!removed) return res.status(404).json({ success: false });
    res.status(204).end();
  });
}
io.of('/seguridad').use(sessions.authenticateSocket);
io.use(sessions.authenticateSocket);
const { installOperationalAccess, validId, validEntityId, sameId, withoutReceipt } = require('./operational-access');
installOperationalAccess(app, { db, sessions });
require('./advertisements').installAdvertisements(app, db, validId);

const { resolve: resolvePath } = require('node:path');
const { createPrivateAttachments, localAttachmentStore, documentFields, decodeImage, normalizePassengerPhoto } = require('./private-attachments');
const attachments = createPrivateAttachments({
  db,
  store: mode === 'test' && localAttachmentStore(resolvePath(__dirname, '../.env.pg-local/private-attachments')),
});

app.get('/api/choferes/:id/documentos', async (req, res) => {
  if (!validEntityId(req.params.id)) return res.status(404).json({ success: false });
  const { rows } = await db.query(
    'SELECT dni_foto_url, carnet_foto_url, vehiculo_foto_url FROM choferes WHERE id = $1', [req.params.id]
  );
  if (!rows[0]) return res.status(404).json({ success: false });
  const accesos = Object.fromEntries(documentFields.map(field =>
    [field, attachments.grant(req, 'chofer', req.params.id, field, rows[0][field])]));
  res.json({ success: true, accesos });
});

app.get('/api/viajes/:id/comprobante', async (req, res) => {
  const { rows } = await db.query('SELECT comprobante_url FROM viajes WHERE id = $1', [req.params.id]);
  if (!rows[0]?.comprobante_url) return res.status(404).json({ success: false });
  res.json({ success: true, acceso: attachments.grant(req, 'viaje', req.params.id, null, rows[0].comprobante_url) });
});

app.post('/api/adjuntos/leer', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const dataUrl = await attachments.read(req, req.body?.acceso);
  if (!dataUrl) return res.status(404).json({ success: false, error: 'Adjunto no disponible' });
  res.json({ success: true, dataUrl });
});

const room = (role, id) => role + ':' + id;
const tripEvents = new Set(['ride_accepted','ride_started','ride_finished','ride_cancelled','driver_arrived',
  'ride_driver_timeout','ride_driver_rejected','comprobante_recibido','comprobante_validado','toggle_espera']);
function emitOperational(event, data) {
  afterCommit(() => deliverOperational(event, data));
}

function deliverOperational(event, data) {
  simulatedPush && simulatedPush.notify(event, data.viaje_id || data.id)
    .catch(error => logBackendError('Error en notificación simulada:', error));
  if (expoPush && ['new_ride_request', 'ride_accepted', 'driver_arrived'].includes(event)) {
    expoPush.notify(event, data.viaje_id || data.id)
      .catch(error => logBackendError('Error en notificación remota:', error));
  }
  if (data.viaje) data = { ...data, viaje: withoutReceipt(data.viaje) };
  let target = io.to('equipo');
  const driver = data.chofer_id || data.chofer?.id || data.chofer_destinado_id;
  const passenger = data.pasajero_id || data.usuario_id;
  if (event === 'new_ride_request') {
    if (data.chofer_destinado_id) io.to(room('chofer', data.chofer_destinado_id)).emit(event, withoutReceipt(data));
    return;
  }
  if (event === 'driver_status_changed' || event === 'driver_disconnected') {
    const { dni, ...status } = data;
    return (driver ? target.to(room('chofer', driver)) : target).emit(event, status);
  }
  if (driver) target = target.to(room('chofer', driver));
  if (tripEvents.has(event) && passenger) target = target.to(room('pasajero', passenger));
  target.emit(event, data);
}
async function publishLocation(data) {
  io.to('equipo').emit('driver_location', data);
  const result = await db.query(
    "SELECT DISTINCT usuario_id FROM viajes WHERE chofer_id = $1 AND estado IN ('en_camino','en_viaje','en_curso')",
    [data.chofer_id]
  );
  for (const { usuario_id } of result.rows) {
    if (usuario_id) io.to(room('pasajero', usuario_id)).emit('driver_location',
      { chofer_id: data.chofer_id, lat: data.lat, lng: data.lng, gps_actualizado_en: data.gps_actualizado_en });
  }
}

// Rutas básicas (Servir Dashboard Temporal)
const path = require('path');
app.get('/', (req, res) => {
  const html = require('node:fs').readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  res.type('html').send(html.replace(/\{\{([A-Z_]+)\}\}/g, (_, name) =>
    config.links[name].replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')));
});

app.use('/api/maps', require('./maps-lookup').createMapsLookup());

// Registro de Pasajero
app.post('/api/users/register', async (req, res) => {
  const { nombre, apellido, dni, telefono, email, clave, foto_base64 } = req.body || {};
  const reject = (status, code, error) => {
    res.locals.registrationCode = code;
    return res.status(status).json({ success: false, error, code });
  };
  const fields = [[nombre, 100], [apellido, 100], [dni, 20], [telefono, 50], [email, 255]];
  if (fields.some(([value, limit]) => typeof value !== 'string' || !value.trim() || [...value].length > limit)
      || typeof clave !== 'string' || !clave) {
    return reject(400, 'INVALID_FIELDS', 'Revisá que todos los campos estén completos y dentro del largo permitido.');
  }
  try {
    // 1. Verificar si ya existe el DNI o Email
    const { rows: [conflicts] } = await db.query(
      'SELECT EXISTS (SELECT 1 FROM usuarios WHERE dni = $1) AS dni, EXISTS (SELECT 1 FROM usuarios WHERE lower(email) = lower($2)) AS email',
      [dni.trim(), email.trim()]
    );
    if (conflicts.dni && conflicts.email) return reject(400, 'PASSENGER_EXISTS', 'El DNI y el correo electrónico ya están registrados.');
    if (conflicts.dni) return reject(400, 'DNI_EXISTS', 'El DNI ya está registrado.');
    if (conflicts.email) return reject(400, 'EMAIL_EXISTS', 'El correo electrónico ya está registrado.');

    // 2. Hashear la contraseña
    const saltRounds = 10;
    const hashedPassword = await bcrypt.hash(clave, saltRounds);

    // 3. Conservar el formato histórico y guardar la foto junto con el alta.
    const dni_foto_url = normalizePassengerPhoto(foto_base64);

    // 4. Guardar en Base de Datos
    const newUser = await db.query(
      'INSERT INTO usuarios (nombre, apellido, dni, telefono, email, clave, dni_foto_url) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, nombre, apellido, dni, telefono, email, es_jubilado',
      [nombre.trim(), apellido.trim(), dni.trim(), telefono.trim(), email.trim(), hashedPassword, dni_foto_url]
    );

    const user = newUser.rows[0];

    res.json({ success: true, user, message: 'Usuario registrado exitosamente.' });
  } catch (error) {
    if (error.status === 400 || error.status === 503) {
      return reject(error.status, error.code === 'PHOTO_TOO_LARGE' ? error.code : 'PHOTO_INVALID', error.message);
    }
    logBackendError('Error al registrar usuario:', error);
    return res.status(500).json({ success: false, error: 'El servidor no pudo crear la cuenta.', code: 'REGISTRATION_UNAVAILABLE' });
  }
});

// Login de Pasajero
app.post('/api/users/login', async (req, res) => {
  const { dni_o_email, clave } = req.body;
  try {
    const result = await db.query(
      'SELECT id, nombre, apellido, dni, telefono, email, es_jubilado, clave FROM usuarios WHERE dni = $1 OR email = $1',
      [dni_o_email]
    );
    if (result.rows.length === 0) {
      return res.status(401).json({ success: false, error: 'Credenciales incorrectas.' });
    }

    const user = result.rows[0];
    if (!user.clave) {
      return res.status(401).json({ success: false, error: 'La cuenta no tiene contraseña configurada. Por favor recupérela.' });
    }

    const match = await bcrypt.compare(clave, user.clave);
    if (!match) {
      return res.status(401).json({ success: false, error: 'Credenciales incorrectas.' });
    }

    delete user.clave;
    const session = await sessions.issue('pasajero', user.id);
    res.set('Cache-Control', 'no-store').json({ success: true, user, session });
  } catch (error) {
    logBackendError('Error en login:', error);
    res.status(500).json({ success: false, error: 'Error interno del servidor.' });
  }
});

// Recuperación de contraseña por el transporte configurado.
const { installRecovery } = require('./password-recovery');
const recoveryMail = require('./recovery-mail').createRecoveryMail({ env, smtp: transporter });
const recoveryKey = /^[a-f0-9]{64}$/i.test(env.PASSWORD_RESET_KEY || '')
  ? Buffer.from(env.PASSWORD_RESET_KEY, 'hex') : null;
if (!recoveryKey || !recoveryMail.send) {
  console.warn('Recuperación: envío deshabilitado', recoveryMail.provider, recoveryKey ? 'clave configurada' : 'falta clave');
} else {
  console.info('Recuperación: transporte configurado', recoveryMail.provider);
}
installRecovery(app, {
  db, bcrypt, key: recoveryKey,
  revokeSessions: id => sessions.revokeOwner('pasajero', id),
  deliver: recoveryMail.send
});

app.get('/api/choferes/cercanos', async (req, res) => {
  const { lat, lng, limit = 5 } = req.query;
  try {
    const originLat = parseFloat(lat) || -33.044167;
    const originLng = parseFloat(lng) || -61.168056;

    const result = await db.query(
      `SELECT id, nombre, apellido, numero_movil, vehiculo_modelo, vehiculo_color, vehiculo_patente, foto_url, lat, lng, estado, is_online,
              COALESCE(calificacion_promedio, 5.0) as calificacion_promedio,
              COALESCE(total_calificaciones, 0) as total_calificaciones
       FROM choferes 
       WHERE is_online = true AND estado = 'libre' AND (suspendido = false OR suspendido IS NULL) AND lat IS NOT NULL AND lng IS NOT NULL AND (ultima_conexion IS NULL OR ultima_conexion >= NOW() - INTERVAL '1 hour')`
    );

    const choferesConDistancia = result.rows.map(ch => {
      const dist = calculateDistance(originLat, originLng, parseFloat(ch.lat), parseFloat(ch.lng));
      const etaMin = Math.max(1, Math.round(dist * 2.5 + 1));
      return {
        ...ch,
        distancia_km: parseFloat(dist.toFixed(1)),
        distancia_metros: Math.round(dist * 1000),
        eta_minutos: etaMin
      };
    });

    choferesConDistancia.sort((a, b) => a.distancia_km - b.distancia_km);
    const topChoferes = choferesConDistancia.slice(0, parseInt(limit));

    res.json({ success: true, choferes: topChoferes });
  } catch (error) {
    logBackendError('Error al obtener choferes cercanos:', error);
    res.status(500).json({ success: false, error: 'Error al obtener choferes cercanos' });
  }
});

// Función para geocodificación inversa (obtener calle y altura en Casilda a partir de GPS)
async function resolverDireccionDesdeCoords(lat, lng) {
  if (!lat || !lng) return null;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json`, {
      headers: { 'User-Agent': 'RemisesAlberdiApp/1.0' },
      signal: controller.signal
    });
    clearTimeout(timeout);
    if (res.ok) {
      const data = await res.json();
      if (data && data.address) {
        const addr = data.address;
        const calle = addr.road || addr.pedestrian || addr.suburb || '';
        const altura = addr.house_number ? ` ${addr.house_number}` : '';
        const barrio = addr.neighbourhood || addr.suburb ? ` (${addr.neighbourhood || addr.suburb})` : '';
        const ciudad = addr.city || addr.town || addr.village || 'Casilda';
        if (calle) {
          return `${calle}${altura}${barrio}, ${ciudad}`;
        }
      }
      if (data && data.display_name) {
        return data.display_name.split(',').slice(0, 3).join(',').trim();
      }
    }
  } catch (err) {
    logBackendError('Error al resolver dirección inversa en backend:', err);
  }
  return null;
}

// Solicitar un viaje
app.post('/api/viajes/request', transactional(async (req, res) => {
  let { 
    usuario_id, origen_lat, origen_lng, destino_lat, destino_lng, 
    destino_fijo_id, costo_fijo, chofer_destinado_id,
    metodo_pago, origen_direccion, es_fuera_de_casilda 
  } = req.body;

  try {
    // Si no se proporcionó domicilio específico o es genérico/coordenadas, resolver por geocodificación inversa
    if (!origen_direccion || origen_direccion === 'Mi ubicación actual' || origen_direccion.trim() === '' || origen_direccion.startsWith('-')) {
      const dirGeocodificada = await resolverDireccionDesdeCoords(origen_lat, origen_lng);
      if (dirGeocodificada) {
        origen_direccion = dirGeocodificada;
      } else {
        origen_direccion = 'Ubicación seleccionada en Casilda';
      }
    }
    const requestKey = req.body.solicitud_clave ?? null;
    if (requestKey !== null && !validId(requestKey)) return res.status(400).json({ success: false });
    await db.query('SELECT id FROM usuarios WHERE id = $1 FOR UPDATE', [usuario_id]);
    const prior = await db.query(
      "SELECT * FROM viajes WHERE usuario_id = $1 AND (($2::uuid IS NOT NULL AND solicitud_clave = $2) OR (estado = ANY($3) AND (estado <> 'solicitado' OR oferta_vence_en > clock_timestamp()))) ORDER BY (solicitud_clave IS NOT DISTINCT FROM $2::uuid) DESC, created_at DESC LIMIT 1",
      [usuario_id, requestKey, activeStates]
    );
    if (prior.rowCount) return res.json({ success: true, viaje: prior.rows[0], reutilizado: true });
    const coverage = await coverageConfig(db);
    const origin = routePoint({ lat: origen_lat == null ? -33.044167 : Number(origen_lat), lng: origen_lng == null ? -61.168056 : Number(origen_lng) });
    const destination = destino_lat == null && destino_lng == null ? null : routePoint({
      lat: destino_lat == null ? NaN : Number(destino_lat), lng: destino_lng == null ? NaN : Number(destino_lng),
    });
    if (destino_fijo_id) {
      const fixed = await verifiedFixedDestination(destino_fijo_id);
      if (!fixed || !destination || fixed.destination.lat !== destination.lat || fixed.destination.lng !== destination.lng) {
        return res.status(422).json({ success: false, error: 'Este destino fijo necesita coordenadas verificadas en el catálogo.' });
      }
    }
    if (!origin || !withinCoverage(origin, coverage) ||
        ((destino_lat != null || destino_lng != null) && (!destination || !withinCoverage(destination, coverage)))) {
      return res.status(422).json({ success: false, error: 'El origen y el destino con coordenadas deben estar dentro de la cobertura.' });
    }
    const quoteId = req.body.cotizacion_id ?? null;
    if (quoteId !== null) {
      const quote = validId(quoteId) && await quotesAvailable(db)
        ? await quoteForRequest(db, quoteId, usuario_id, origin, destination, destino_fijo_id ? Number(destino_fijo_id) : null)
        : null;
      if (!quote) return res.status(409).json({ success: false, error: 'La cotización ya no coincide o venció. Volvé a calcularla.' });
      costo_fijo = quote.fixedPrice;
    }
    const candidate = validEntityId(chofer_destinado_id) ? chofer_destinado_id : null;
    if (chofer_destinado_id && !candidate) return res.status(400).json({ success: false, error: 'Móvil inválido' });
    const eligible = await db.query(
      "SELECT id FROM choferes WHERE id = COALESCE($1, id) AND is_online AND estado = 'libre' AND suspendido IS NOT TRUE AND NOT EXISTS (SELECT 1 FROM viajes v WHERE v.chofer_id = choferes.id AND v.estado IN ('en_camino','en_viaje','en_curso')) ORDER BY ultima_conexion DESC NULLS LAST LIMIT 1 FOR UPDATE",
      [candidate]
    );
    chofer_destinado_id = eligible.rows[0]?.id;
    if (!chofer_destinado_id) return res.status(409).json({ success: false, error: 'No hay móvil disponible' });
    const newViaje = await db.query(
      'INSERT INTO viajes (usuario_id, origen_lat, origen_lng, destino_lat, destino_lng, destino_fijo_id, costo_fijo, estado, hora_inicio, metodo_pago, es_fuera_de_casilda, origen_direccion, oferta_chofer_id, oferta_vence_en, solicitud_clave) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW(), $9, $10, $11, $12, clock_timestamp() + interval \'60 seconds\', $13) RETURNING *',
      [
        usuario_id, origin.lat, origin.lng, destination?.lat ?? null, destination?.lng ?? null,
        destino_fijo_id || null, costo_fijo || null, 'solicitado',
        metodo_pago || 'efectivo', es_fuera_de_casilda || false, origen_direccion || '', chofer_destinado_id, requestKey
      ]
    );
    let viaje = newViaje.rows[0];
    if (quoteId !== null) {
      const linked = await db.query('UPDATE viajes SET cotizacion_id = $1 WHERE id = $2 RETURNING *', [quoteId, viaje.id]);
      viaje = linked.rows[0];
    }
    if (await hasRecoverySchema()) {
      let destination = typeof req.body.destino_direccion === 'string' ? req.body.destino_direccion.trim().slice(0, 500) : '';
      if (!destination && destino_fijo_id) {
        const fixed = await db.query('SELECT nombre_destino FROM destinos_fijos WHERE id = $1', [destino_fijo_id]);
        destination = fixed.rows[0]?.nombre_destino || '';
      }
      if (destination) {
        const saved = await db.query('UPDATE viajes SET destino_direccion = $1 WHERE id = $2 RETURNING *', [destination, viaje.id]);
        viaje = saved.rows[0];
      }
    }
    
    // Asegurar compatibilidad
    viaje.metodo_pago = metodo_pago || 'efectivo';
    viaje.es_fuera_de_casilda = es_fuera_de_casilda || false;
    viaje.origen_direccion = origen_direccion || '';

    // Obtener información del usuario para saber si es jubilado
    const user = await db.query('SELECT es_jubilado, nombre, apellido FROM usuarios WHERE id = $1', [usuario_id]);
    if (user.rows.length > 0) {
      viaje.es_jubilado = user.rows[0].es_jubilado;
      viaje.pasajero_nombre = `${user.rows[0].nombre} ${user.rows[0].apellido}`;
    }

    if (chofer_destinado_id) {
      viaje.chofer_destinado_id = chofer_destinado_id;
      const choferQuery = await db.query('SELECT nombre, apellido, numero_movil FROM choferes WHERE id = $1', [chofer_destinado_id]);
      if (choferQuery.rows.length > 0) {
        viaje.chofer_destinado_movil = choferQuery.rows[0].numero_movil;
        viaje.chofer_destinado_nombre = `${choferQuery.rows[0].nombre} ${choferQuery.rows[0].apellido}`;
      }

    }
    
    // Emitir a todos los choferes conectados que hay un nuevo viaje
    emitOperational('new_ride_request', viaje);
    
    const { pasajero_nombre, ...publicTrip } = viaje;
    res.json({ success: true, viaje: publicTrip });
  } catch (error) {
    logBackendError('Error al solicitar viaje:', error);
    res.status(500).json({ success: false, error: 'Error interno del servidor' });
  }
}, false));

// Subir comprobante de pago anticipado (Pasajero)
app.post('/api/viajes/comprobante', transactional(async (req, res) => {
  const { viaje_id, comprobante_base64 } = req.body;
  try {
    const { rows: [current] } = await db.query('SELECT comprobante_estado FROM viajes WHERE id=$1', [viaje_id]);
    if (!current) return res.status(404).json({ success: false, error: 'Viaje no encontrado' });
    if (['enviado', 'aprobado'].includes(current.comprobante_estado)) {
      return res.status(409).json({ success: false, error: 'El comprobante ya está en revisión o aprobado' });
    }
    const result = await db.query(
      "UPDATE viajes SET comprobante_url = $1, comprobante_estado = 'enviado' WHERE id = $2 RETURNING *",
      [await attachments.save(comprobante_base64), viaje_id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Viaje no encontrado' });
    }
    const viaje = result.rows[0];
    emitOperational('comprobante_recibido', {
      viaje_id: viaje.id,
      pasajero_id: viaje.usuario_id,
      chofer_id: viaje.chofer_id
    });
    res.json({ success: true, viaje: { id: viaje.id, comprobante_estado: viaje.comprobante_estado } });
  } catch (error) {
    if (error.status === 400 || error.status === 503) return res.status(error.status).json({ success: false, error: error.message });
    logBackendError('Error al subir comprobante:', error);
    res.status(500).json({ success: false, error: 'Error al subir comprobante' });
  }
}));

// Validar comprobante de pago (Chofer)
app.post('/api/viajes/validar-comprobante', transactional(async (req, res) => {
  const { viaje_id, chofer_id, estado } = req.body;
  if (!['aprobado', 'rechazado'].includes(estado)) {
    return res.status(400).json({ success: false, error: 'Estado de comprobante inválido' });
  }
  try {
    const result = await db.query(
      "UPDATE viajes SET comprobante_estado = $1 WHERE id = $2 AND comprobante_url IS NOT NULL AND comprobante_estado IN ('enviado', $1) RETURNING *",
      [estado, viaje_id]
    );
    if (result.rows.length === 0) {
      return res.status(409).json({ success: false, error: 'El comprobante ya cambió de estado o no está disponible' });
    }
    const viaje = result.rows[0];
    emitOperational('comprobante_validado', {
      viaje_id: viaje.id,
      pasajero_id: viaje.usuario_id,
      chofer_id: chofer_id,
      estado: estado
    });
    res.json({ success: true, viaje });
  } catch (error) {
    logBackendError('Error al validar comprobante:', error);
    res.status(500).json({ success: false, error: 'Error al validar comprobante' });
  }
}));

// Chofer rechaza viaje asignado
app.post('/api/viajes/reject', transactional(async (req, res) => {
  const { viaje_id, chofer_id } = req.body;
  try {
    const viajeRes = await db.query("UPDATE viajes SET oferta_chofer_id = NULL, oferta_vence_en = now() WHERE id = $1 AND oferta_chofer_id = $2 AND estado = 'solicitado' AND oferta_vence_en > clock_timestamp() RETURNING usuario_id", [viaje_id, chofer_id]);
    if (!viajeRes.rowCount) return res.status(409).json({ success: false, error: 'Oferta no disponible' });
    const choferRes = await db.query('SELECT nombre, apellido, numero_movil FROM choferes WHERE id = $1', [chofer_id]);
    
    const movil = choferRes.rows.length > 0 ? choferRes.rows[0].numero_movil : 'N/A';
    const nombre = choferRes.rows.length > 0 ? `${choferRes.rows[0].nombre} ${choferRes.rows[0].apellido}` : 'El chofer';
    const pasajero_id = viajeRes.rows.length > 0 ? viajeRes.rows[0].usuario_id : null;

    emitOperational('ride_driver_rejected', {
      viaje_id,
      pasajero_id,
      chofer_id,
      numero_movil: movil,
      nombre_chofer: nombre
    });

    res.json({ success: true });
  } catch (error) {
    logBackendError('Error al rechazar viaje:', error);
    res.status(500).json({ success: false, error: 'Error interno al rechazar' });
  }
}));

// Cambiar estado de chofer (Operador: Libre / Ocupado por Viaje Telefónico)
app.post('/api/choferes/set-status', async (req, res) => {
  const { chofer_id, estado, origen } = req.body;
  if (!driverPresenceStates.includes(estado)) {
    return res.status(400).json({ success: false, error: 'Estado inválido' });
  }
  if (req.identity.role === 'chofer' && estado === 'ocupado') {
    return res.status(403).json({ success: false, error: 'El estado ocupado requiere un viaje o una acción de la base' });
  }
  try {
    const isOnline = estado === 'libre' || estado === 'ocupado';
    const result = await db.query(
      'UPDATE choferes SET estado = $1, is_online = $2, ultima_conexion = NOW() WHERE id = $3 RETURNING id, dni, numero_movil, estado, is_online',
      [estado, isOnline, chofer_id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Chofer no encontrado' });
    }

    const chofer = result.rows[0];

    // Emitir a todos en tiempo real
    emitOperational('driver_status_changed', {
      chofer_id: chofer.id,
      dni: chofer.dni,
      estado: estado,
      isOnline: isOnline,
      origen: origen || 'base_telefonica',
      numero_movil: chofer.numero_movil
    });

    if (!isOnline) {
      emitOperational('driver_disconnected', { chofer_id: chofer.id });
    }

    res.json({ success: true, chofer });
  } catch (error) {
    logBackendError('Error al cambiar estado de chofer:', error);
    res.status(500).json({ success: false, error: 'Error del servidor' });
  }
});

// ================= DESTINOS FIJOS =================
app.get('/api/destinos_fijos', async (req, res) => {
  try {
    const result = await db.query('SELECT * FROM destinos_fijos ORDER BY nombre_destino ASC');
    res.json({ success: true, destinos: result.rows });
  } catch (error) {
    logBackendError('Error al obtener destinos fijos:', error);
    res.status(500).json({ success: false, error: 'Error al obtener destinos' });
  }
});

app.post('/api/destinos_fijos', async (req, res) => {
  const { nombre, precio } = req.body;
  try {
    const result = await db.query(
      'INSERT INTO destinos_fijos (nombre_destino, precio_fijo) VALUES ($1, $2) RETURNING *',
      [nombre, precio]
    );
    res.json({ success: true, destino: result.rows[0] });
  } catch (error) {
    logBackendError('Error al agregar destino fijo:', error);
    res.status(500).json({ success: false, error: 'Error al agregar destino' });
  }
});

app.put('/api/destinos_fijos/:id', async (req, res) => {
  const { id } = req.params;
  const { nombre, precio } = req.body;
  try {
    const result = await db.query(
      'UPDATE destinos_fijos SET nombre_destino = $1, precio_fijo = $2 WHERE id = $3 RETURNING *',
      [nombre, precio, id]
    );
    res.json({ success: true, destino: result.rows[0] });
  } catch (error) {
    logBackendError('Error al actualizar destino fijo:', error);
    res.status(500).json({ success: false, error: 'Error al actualizar destino' });
  }
});

app.delete('/api/destinos_fijos/:id', async (req, res) => {
  const { id } = req.params;
  try {
    await db.query('DELETE FROM destinos_fijos WHERE id = $1', [id]);
    res.json({ success: true });
  } catch (error) {
    logBackendError('Error al eliminar destino fijo:', error);
    res.status(500).json({ success: false, error: 'Error al eliminar destino' });
  }
});

// ================= TARIFAS =================
app.get('/api/tarifas', async (req, res) => {
  try {
    const result = await db.query('SELECT * FROM tarifas ORDER BY id DESC LIMIT 1');
    res.json({ success: true, tarifas: result.rows[0] });
  } catch (error) {
    logBackendError('Error al obtener tarifas:', error);
    res.status(500).json({ success: false, error: 'Error al obtener tarifas' });
  }
});

app.post('/api/tarifas', async (req, res) => {
  const {
    bajada_bandera_diurna,
    precio_100m_diurna,
    bajada_bandera_nocturna,
    precio_100m_nocturna,
    bajada_bandera_jubilados,
    precio_100m_jubilados,
    porcentaje_comision_agencia,
    precio_espera_hora,
    precio_km_extra
  } = req.body;
  try {
    const result = await db.query(
      `INSERT INTO tarifas 
      (bajada_bandera_diurna, precio_100m_diurna, bajada_bandera_nocturna, precio_100m_nocturna, bajada_bandera_jubilados, precio_100m_jubilados, porcentaje_comision_agencia, precio_espera_hora, precio_km_extra, created_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW()) RETURNING *`,
      [bajada_bandera_diurna, precio_100m_diurna, bajada_bandera_nocturna, precio_100m_nocturna, bajada_bandera_jubilados, precio_100m_jubilados, porcentaje_comision_agencia, precio_espera_hora || 0, precio_km_extra || 1100]
    );
    res.json({ success: true, tarifas: result.rows[0] });
  } catch (error) {
    logBackendError('Error al actualizar tarifas:', error);
    res.status(500).json({ success: false, error: 'Error al actualizar tarifas' });
  }
});

// Registro de Chofer
app.post('/api/choferes/register', async (req, res) => {
  const { 
    nombre, apellido, email, telefono, domicilio, dni, 
    fecha_nacimiento, licencia_vencimiento, numero_movil, tipo_chofer, vehiculo_modelo, 
    vehiculo_color, vehiculo_patente, datos_cobro, 
    foto_perfil_base64, foto_carnet_base64, foto_dni_base64, foto_auto_base64, clave 
  } = req.body;
  
  try {
    const existing = await db.query('SELECT * FROM choferes WHERE dni = $1', [dni]);
    if (existing.rows.length > 0) {
      return res.status(400).json({ success: false, error: 'DNI ya registrado como chofer.' });
    }

    const saltRounds = 10;
    const initialPassword = clave || env.DRIVER_INITIAL_PASSWORD;
    if (typeof initialPassword !== 'string' || !initialPassword.trim() || initialPassword.includes('replace-me')) {
      return res.status(400).json({ success: false, error: 'Configurá una contraseña inicial para el chofer.' });
    }
    const defaultPassword = await bcrypt.hash(initialPassword, saltRounds);

    const fotoPerfilUrl = foto_perfil_base64 || null;
    const fotoCarnetUrl = await attachments.save(foto_carnet_base64);
    const fotoDniUrl = await attachments.save(foto_dni_base64);
    const fotoAutoUrl = await attachments.save(foto_auto_base64);

    const safeFechaNacimiento = (fecha_nacimiento && String(fecha_nacimiento).trim() !== '') ? String(fecha_nacimiento).trim() : null;
    const safeLicenciaVencimiento = (licencia_vencimiento && String(licencia_vencimiento).trim() !== '') ? String(licencia_vencimiento).trim() : null;
    const safeEmail = (email && String(email).trim() !== '') ? String(email).trim() : null;
    const safeNumeroMovil = (numero_movil !== undefined && numero_movil !== null && String(numero_movil).trim() !== '') ? parseInt(numero_movil, 10) : null;
    const safeTipoChofer = (tipo_chofer && String(tipo_chofer).trim() !== '') ? String(tipo_chofer).trim() : 'Titular';

    const result = await db.query(
      `INSERT INTO choferes 
       (nombre, apellido, email, clave, telefono, domicilio, dni, fecha_nacimiento, licencia_vencimiento, numero_movil, tipo_chofer, vehiculo_modelo, vehiculo_color, vehiculo_patente, datos_pago, foto_url, dni_foto_url, vehiculo_foto_url, carnet_foto_url, estado, created_at) 
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, 'inactivo', NOW())
       RETURNING id, nombre, apellido, numero_movil, estado`,
      [nombre, apellido, safeEmail, defaultPassword, telefono, domicilio, dni, safeFechaNacimiento, safeLicenciaVencimiento, safeNumeroMovil, safeTipoChofer, vehiculo_modelo, vehiculo_color, vehiculo_patente, datos_cobro, fotoPerfilUrl, fotoDniUrl, fotoAutoUrl, fotoCarnetUrl]
    );

    res.json({ success: true, chofer: result.rows[0] });
  } catch (error) {
    if (error.status === 400 || error.status === 503) return res.status(error.status).json({ success: false, error: error.message });
    logBackendError('Error registrando chofer:', error);
    res.status(500).json({ success: false, error: 'Error interno del servidor.' });
  }
});

// Login de Chofer
app.post('/api/choferes/login', async (req, res) => {
  const { dni, clave, lat, lng } = req.body;
  try {
    const result = await db.query(
      'SELECT id, nombre, apellido, dni, clave, numero_movil, vehiculo_modelo, vehiculo_patente, estado, foto_url, suspendido, lat, lng FROM choferes WHERE dni = $1',
      [dni]
    );
    
    if (result.rows.length > 0) {
      const chofer = result.rows[0];
      const match = await bcrypt.compare(clave, chofer.clave);
      if (match) {
        if (chofer.suspendido) {
          return res.json({ success: false, error: 'suspended' });
        }

        const hasValidCoords = lat != null && lng != null && !isNaN(parseFloat(lat)) && !isNaN(parseFloat(lng));
        if (hasValidCoords && !(await hasRecoverySchema())) {
          const parsedLat = parseFloat(lat);
          const parsedLng = parseFloat(lng);
          await db.query(
            "UPDATE choferes SET estado = 'libre', is_online = true, lat = $1, lng = $2, ultima_conexion = NOW() WHERE id = $3",
            [parsedLat, parsedLng, chofer.id]
          );
          chofer.lat = parsedLat;
          chofer.lng = parsedLng;
        } else {
          await db.query(
            "UPDATE choferes SET estado = 'libre', is_online = true, ultima_conexion = NOW() WHERE id = $1",
            [chofer.id]
          );
        }
        chofer.estado = 'libre';
        chofer.is_online = true;

        emitOperational('driver_status_changed', {
          chofer_id: chofer.id,
          dni: chofer.dni,
          numero_movil: chofer.numero_movil,
          estado: 'libre',
          isOnline: true,
          origen: 'auto_login'
        });

        if (hasValidCoords) {
          emitOperational('driver_location', {
            chofer_id: chofer.id,
            dni: chofer.dni,
            movil: chofer.numero_movil,
            lat: chofer.lat,
            lng: chofer.lng,
            isOnline: true,
            estado: 'libre',
            foto_url: chofer.foto_url || null
          });
        }

        // Eliminar la clave antes de enviarlo al cliente
        delete chofer.clave;
        const session = await sessions.issue('chofer', chofer.id);
        res.set('Cache-Control', 'no-store').json({ success: true, chofer, session });
      } else {
        res.json({ success: false, error: 'Credenciales incorrectas' });
      }
    } else {
      res.json({ success: false, error: 'Credenciales incorrectas' });
    }
  } catch (error) {
    logBackendError('Error en login de chofer:', error);
    res.status(500).json({ success: false, error: 'Error interno' });
  }
});

// Logout explícito de Chofer (Cierre de Sesión garantizado)
app.post('/api/choferes/logout', async (req, res) => {
  const { chofer_id, dni, numero_movil } = req.body;
  try {
    const result = await db.query(
      "UPDATE choferes SET is_online = false, estado = 'inactivo', ultima_conexion = NOW() WHERE id = $1 RETURNING id, dni, numero_movil, estado, is_online",
      [chofer_id]
    );

    const chofer = result.rows.length > 0 ? result.rows[0] : null;
    const targetId = chofer ? chofer.id : chofer_id;
    const targetDni = chofer ? chofer.dni : dni;
    const targetMovil = chofer ? chofer.numero_movil : numero_movil;

    if (targetId && driverDisconnectTimers[targetId]) {
      clearTimeout(driverDisconnectTimers[targetId]);
      delete driverDisconnectTimers[targetId];
    }

    // Emitir a todos los clientes (operador, pasajeros, choferes)
    emitOperational('driver_disconnected', { 
      chofer_id: targetId, 
      dni: targetDni, 
      movil: targetMovil, 
      numero_movil: targetMovil 
    });
    emitOperational('driver_status_changed', { 
      chofer_id: targetId, 
      dni: targetDni, 
      numero_movil: targetMovil, 
      estado: 'inactivo', 
      isOnline: false 
    });

    for (const [sId, cId] of Object.entries(connectedDrivers)) {
      if (cId == targetId || cId == targetDni) delete connectedDrivers[sId];
    }

    await sessions.revoke(require('./session-store').bearerToken(req));
    res.json({ success: true, chofer });
  } catch (err) {
    logBackendError('Error al cerrar sesión de chofer:', err);
    res.status(500).json({ success: false, error: 'Error al cerrar sesión' });
  }
});

const phoneDispatch = require('./phone-dispatch').installPhoneDispatch(app, {
  db, transactional, emitOperational, validId, validEntityId, routePoint, coverageConfig, withinCoverage,
});

// Aceptar un viaje (Chofer)
app.post('/api/viajes/accept', transactional(async (req, res) => {
  const { viaje_id, chofer_id } = req.body;
  try {
    const driver = await db.query("SELECT id FROM choferes WHERE id = $1 AND is_online AND estado = 'libre' AND suspendido IS NOT TRUE FOR UPDATE", [chofer_id]);
    if (!driver.rowCount) return res.status(409).json({ success: false, error: 'Móvil no disponible' });
    const result = await db.query(
      "UPDATE viajes SET chofer_id = $1, estado = 'en_camino' WHERE id = $2 AND estado = 'solicitado' AND chofer_id IS NULL AND oferta_chofer_id = $1 AND oferta_vence_en > clock_timestamp() AND NOT EXISTS (SELECT 1 FROM viajes v WHERE v.chofer_id = $1 AND v.estado IN ('en_camino','en_viaje','en_curso')) RETURNING *",
      [chofer_id, viaje_id]
    );

    if (!result.rowCount) return res.status(409).json({ success: false, error: 'Oferta no disponible' });

    // Actualizar estado del chofer automáticamente a ocupado (manteniendo is_online = true para monitoreo en mapa)
    await db.query(
      "UPDATE choferes SET estado = 'ocupado', is_online = true WHERE id = $1",
      [chofer_id]
    );
    
    if (result.rows.length === 0) {
      return res.json({ success: false, error: 'Viaje no encontrado' });
    }
    
    const viajeActualizado = result.rows[0];

    // 2. Buscar datos del chofer para avisarle al pasajero y al operador
    const choferQuery = await db.query(
      'SELECT id, nombre, apellido, numero_movil, vehiculo_modelo, vehiculo_patente, foto_url, datos_pago FROM choferes WHERE id = $1',
      [chofer_id]
    );
    
    const datosChofer = choferQuery.rows[0];

    // Emitir cambio automático a OCUPADO para el panel operador y el chofer
    emitOperational('driver_status_changed', {
      chofer_id: datosChofer ? datosChofer.id : chofer_id,
      dni: datosChofer ? datosChofer.dni : undefined,
      numero_movil: datosChofer ? datosChofer.numero_movil : undefined,
      estado: 'ocupado',
      isOnline: true,
      origen: 'viaje_app'
    });

    // 3. Emitir evento por socket para avisarle al pasajero
    emitOperational('ride_accepted', {
      viaje_id: viaje_id,
      pasajero_id: viajeActualizado.usuario_id,
      chofer: datosChofer,
      viaje: viajeActualizado
    });

    res.json({ success: true, viaje: viajeActualizado });
  } catch (error) {
    logBackendError('Error al aceptar viaje:', error);
    res.status(500).json({ success: false, error: 'Error interno del servidor' });
  }
}));

// Empezar un viaje (Chofer llega al pasajero)
app.post('/api/viajes/start', transactional(async (req, res) => {
  const { viaje_id, chofer_id } = req.body;
  try {
    const result = await db.query(
      "UPDATE viajes SET estado = 'en_viaje' WHERE id = $1 AND chofer_id = $2 AND estado = 'en_camino' RETURNING *",
      [viaje_id, chofer_id]
    );
    
    if (result.rows.length === 0) return res.status(409).json({ success: false, error: 'El viaje no se puede iniciar' });
    const viajeActualizado = result.rows[0];

    // Avisarle al pasajero que el viaje comenzó
    emitOperational('ride_started', {
      viaje_id: viaje_id,
      pasajero_id: viajeActualizado.usuario_id
    });

    res.json({ success: true, viaje: viajeActualizado });
  } catch (error) {
    logBackendError('Error al empezar viaje:', error);
    res.status(500).json({ success: false, error: 'Error interno del servidor' });
  }
}));

async function isOperatorDispatchedTrip(tripId) {
  if (!await phoneDispatch.ready()) return false;
  const { rows } = await db.query('SELECT 1 FROM despacho_telefonico WHERE viaje_id = $1', [tripId]);
  return rows.length > 0;
}

// Finalizar un viaje (Chofer pasa a Libre)
app.post('/api/viajes/finish', transactional(async (req, res) => {
  const { viaje_id, chofer_id, fin_lat, fin_lng } = req.body;
  let { espera_minutos = 0 } = req.body;
  try {
    // 1. Obtener viaje y pasajero
    const viajeRes = await db.query('SELECT * FROM viajes WHERE id = $1', [viaje_id]);
    if (viajeRes.rows.length === 0) return res.json({ success: false, error: 'Viaje no encontrado' });
    const viaje = viajeRes.rows[0];

    const userRes = viaje.usuario_id != null
      ? await db.query('SELECT es_jubilado FROM usuarios WHERE id = $1', [viaje.usuario_id])
      : { rows: [] };
    const esJubilado = userRes.rows.length > 0 ? userRes.rows[0].es_jubilado : false;

    const choferRes = await db.query('SELECT datos_pago FROM choferes WHERE id = $1', [chofer_id]);
    const datosPagoChofer = choferRes.rows.length > 0 ? choferRes.rows[0].datos_pago : '';

    // 2. Obtener Tarifas actuales
    const tarifasRes = await db.query('SELECT * FROM tarifas ORDER BY id DESC LIMIT 1');
    const tarifas = tarifasRes.rows[0];

    // 3. Calcular distancia
    const distanciaKm = calculateDistance(viaje.origen_lat, viaje.origen_lng, fin_lat, fin_lng);
    const distancia100m = distanciaKm * 10; // cuántos tramos de 100m

    // 4. Determinar Tarifa (Diurna, Nocturna, Jubilado)
    const tarifaType = getTarifaType();
    let bajada = parseFloat(tarifas.bajada_bandera_diurna);
    let precio100m = parseFloat(tarifas.precio_100m_diurna);

    if (esJubilado) {
      bajada = parseFloat(tarifas.bajada_bandera_jubilados);
      precio100m = parseFloat(tarifas.precio_100m_jubilados);
    } else if (tarifaType === 'nocturna') {
      bajada = parseFloat(tarifas.bajada_bandera_nocturna);
      precio100m = parseFloat(tarifas.precio_100m_nocturna);
    }

    if (Object.hasOwn(viaje, 'espera_iniciada_en')) {
      const elapsed = viaje.espera_iniciada_en ? Math.max(0, Math.floor((Date.now() - new Date(viaje.espera_iniciada_en).getTime()) / 60000)) : 0;
      espera_minutos = (viaje.espera_minutos || 0) + elapsed;
    }

    // 5. Calcular monto total y comisión
    const costoEspera = (espera_minutos / 60) * parseFloat(tarifas.precio_espera_hora || 0);
    let montoCalculado = bajada + (precio100m * distancia100m) + costoEspera;
    if (viaje.costo_fijo) {
      montoCalculado = parseFloat(viaje.costo_fijo) + costoEspera;
    }
    
    // Redondear el monto a entero (o 2 decimales, pero general es mejor entero para cobrar)
    montoCalculado = Math.round(montoCalculado);

    const esPedidoOperador = await isOperatorDispatchedTrip(viaje_id);
    const comisionAdmin = esPedidoOperador
      ? 0
      : Math.round(montoCalculado * (parseFloat(tarifas.porcentaje_comision_agencia) / 100));

    // 6. Actualizar Viaje
    const result = await db.query(
      `UPDATE viajes 
       SET estado = 'finalizado', 
           destino_lat = $1, 
           destino_lng = $2, 
           hora_fin = NOW(), 
           distancia_km = $3, 
           monto_calculado = $4, 
           comision_admin = $5,
           espera_minutos = $6,
           costo_espera = $7
       WHERE id = $8 AND chofer_id = $9 AND estado IN ('en_viaje','en_curso') RETURNING *`,
      [fin_lat, fin_lng, distanciaKm, montoCalculado, comisionAdmin, espera_minutos, costoEspera, viaje_id, chofer_id]
    );

    const viajeActualizado = result.rows[0];
    if (!viajeActualizado) return res.status(409).json({ success: false, error: 'El viaje no se puede finalizar' });

    // Volver a poner al chofer libre automáticamente
    await db.query(
      "UPDATE choferes SET estado = 'libre', is_online = true WHERE id = $1",
      [viajeActualizado.chofer_id]
    );

    emitOperational('driver_status_changed', {
      chofer_id: viajeActualizado.chofer_id,
      estado: 'libre',
      isOnline: true,
      origen: 'viaje_finalizado'
    });

    // Avisar al pasajero del costo final y los datos de pago
    emitOperational('ride_finished', {
      viaje_id: viaje_id,
      pasajero_id: viajeActualizado.usuario_id,
      chofer_id: viajeActualizado.chofer_id,
      monto: montoCalculado,
      distancia: distanciaKm,
      datos_pago: datosPagoChofer
    });

    res.json({ success: true, viaje: viajeActualizado });
  } catch (error) {
    logBackendError('Error al finalizar viaje:', error);
    res.status(500).json({ success: false, error: 'Error interno del servidor' });
  }
}));

// Cancelar un viaje (Chofer, Pasajero u Operador -> el chofer vuelve automáticamente a Libre)
app.post('/api/viajes/cancel', transactional(async (req, res) => {
  const { viaje_id, chofer_id, cancelado_por = 'usuario' } = req.body;
  try {

    const viajeRes = await db.query('SELECT * FROM viajes WHERE id = $1', [viaje_id]);
    if (viajeRes.rows.length === 0) {
      if (chofer_id) {
        await db.query("UPDATE choferes SET estado = 'libre', is_online = true WHERE id = $1 OR dni = $2", [chofer_id, String(chofer_id)]);
        emitOperational('driver_status_changed', {
          chofer_id,
          estado: 'libre',
          isOnline: true,
          origen: 'viaje_cancelado'
        });
      }
      return res.json({ success: true });
    }

    const viajeActual = viajeRes.rows[0];
    const targetChoferId = chofer_id || viajeActual.chofer_id;

    const result = await db.query(
      "UPDATE viajes SET estado = 'cancelado', hora_fin = NOW() WHERE id = $1 AND estado IN ('solicitado','en_camino','en_viaje','en_curso') RETURNING *",
      [viaje_id]
    );
    const viajeCancelado = result.rows[0];
    if (!viajeCancelado) return res.status(409).json({ success: false, error: 'El viaje no se puede cancelar' });
    if (viajeCancelado.usuario_id == null && ['operador', 'administrador'].includes(req.identity.role) &&
        await phoneDispatch.ready()) {
      await phoneDispatch.record(viaje_id, req.identity.id, 'cancelacion', targetChoferId || viajeActual.oferta_chofer_id);
    }

    if (targetChoferId) {
      const chRes = await db.query(
        "UPDATE choferes SET estado = 'libre', is_online = true WHERE id = $1 RETURNING id, dni, numero_movil",
        [targetChoferId]
      );
      const ch = chRes.rows[0];
      emitOperational('driver_status_changed', {
        chofer_id: ch ? ch.id : targetChoferId,
        dni: ch ? ch.dni : undefined,
        numero_movil: ch ? ch.numero_movil : undefined,
        estado: 'libre',
        isOnline: true,
        origen: 'viaje_cancelado'
      });
    }

    emitOperational('ride_cancelled', {
      viaje_id: viajeCancelado.id,
      pasajero_id: viajeCancelado.usuario_id,
      chofer_id: targetChoferId || viajeActual.oferta_chofer_id,
      cancelado_por
    });

    res.json({ success: true, viaje: viajeCancelado });
  } catch (error) {
    logBackendError('Error al cancelar viaje:', error);
    res.status(500).json({ success: false, error: 'Error interno al cancelar el viaje' });
  }
}));

// Endpoint para que el pasajero registre el método de pago y cierre el modal
app.post('/api/viajes/pay', transactional(async (req, res) => {
  const { viaje_id, metodo_pago } = req.body;
  try {
    const result = await db.query(
      `UPDATE viajes SET metodo_pago = $1 WHERE id = $2 RETURNING *`,
      [metodo_pago, viaje_id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Viaje no encontrado' });
    }
    res.json({ success: true, viaje: result.rows[0] });
  } catch (error) {
    logBackendError('Error al registrar pago:', error);
    res.status(500).json({ success: false, error: 'Error interno del servidor' });
  }
}));

// Endpoint para calificar al chofer con 1 a 5 estrellas al finalizar el viaje
app.post('/api/viajes/calificar', transactional(async (req, res) => {
  const { viaje_id, chofer_id, usuario_id, estrellas, comentario = '', etiquetas = [] } = req.body;
  
  if (!estrellas || estrellas < 1 || estrellas > 5) {
    return res.status(400).json({ success: false, error: 'La calificación debe ser de 1 a 5 estrellas' });
  }

  try {
    const etiquetasStr = Array.isArray(etiquetas) ? etiquetas.join(', ') : (etiquetas || '');
    
    // 1. Guardar en tabla de calificaciones
    try {
      await db.query(
        `INSERT INTO calificaciones (viaje_id, chofer_id, usuario_id, estrellas, comentario, etiquetas, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, NOW())`,
        [viaje_id ? String(viaje_id) : null, chofer_id ? String(chofer_id) : null, usuario_id ? String(usuario_id) : null, estrellas, comentario, etiquetasStr]
      );
    } catch (e) {
      logBackendError('Nota guardando en calificaciones:', e);
    }

    // 2. Actualizar el registro del viaje
    if (viaje_id) {
      try {
        await db.query(
          `UPDATE viajes 
           SET calificacion = $1, 
               calificacion_comentario = $2, 
               calificacion_etiquetas = $3, 
               calificacion_fecha = NOW() 
           WHERE id = $4`,
          [estrellas, comentario, etiquetasStr, viaje_id]
        );
      } catch (e) {
        logBackendError('Nota actualizando viaje:', e);
      }
    }

    // 3. Recalcular promedio del chofer
    if (chofer_id) {
      try {
        const avgRes = await db.query(
          `SELECT AVG(estrellas) as promedio, COUNT(*) as total 
           FROM calificaciones 
           WHERE chofer_id = $1`,
          [String(chofer_id)]
        );
        
        if (avgRes.rows.length > 0 && avgRes.rows[0].total > 0) {
          const promedio = parseFloat(avgRes.rows[0].promedio).toFixed(2);
          const total = parseInt(avgRes.rows[0].total);
          
          await db.query(
            `UPDATE choferes 
             SET calificacion_promedio = $1, total_calificaciones = $2 
             WHERE id = $3`,
            [promedio, total, chofer_id]
          );

          // Notificar vía socket para actualizar paneles en vivo
          emitOperational('driver_rated', {
            chofer_id,
            estrellas,
            promedio: parseFloat(promedio),
            total,
            comentario
          });
        }
      } catch (e) {
        logBackendError('Nota recalculando promedio chofer:', e);
      }
    }

    res.json({ success: true, message: '¡Muchas gracias por calificar tu viaje con Taxis Alberdi!' });
  } catch (error) {
    logBackendError('Error al calificar viaje:', error);
    res.status(500).json({ success: false, error: 'Error interno al registrar calificación' });
  }
}));

// Endpoint para consultar calificaciones de un chofer
app.get('/api/choferes/:id/calificaciones', async (req, res) => {
  const { id } = req.params;
  try {
    const choferRes = await db.query(
      `SELECT id, nombre, apellido, numero_movil, foto_url, 
              COALESCE(calificacion_promedio, 5.0) as calificacion_promedio, 
              COALESCE(total_calificaciones, 0) as total_calificaciones 
       FROM choferes 
       WHERE id = $1`,
      [id]
    );

    if (choferRes.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Chofer no encontrado' });
    }

    const reviewsRes = await db.query(
      `SELECT c.estrellas, c.comentario, c.etiquetas, c.created_at, u.nombre as pasajero_nombre 
       FROM calificaciones c
       LEFT JOIN usuarios u ON u.id::text = c.usuario_id
       WHERE c.chofer_id = $1
       ORDER BY c.created_at DESC
       LIMIT 20`,
      [String(id)]
    );

    res.json({
      success: true,
      chofer: choferRes.rows[0],
      calificaciones: reviewsRes.rows
    });
  } catch (error) {
    logBackendError('Error al obtener calificaciones:', error);
    res.status(500).json({ success: false, error: 'Error interno al consultar calificaciones' });
  }
});

// Solicitar cierre manual por falla de GPS (Chofer -> Operador)
app.post('/api/viajes/request-manual-close', transactional(async (req, res) => {
  const { viaje_id } = req.body;
  try {
    const result = await db.query(
      "UPDATE viajes SET requiere_cierre_manual = true WHERE id = $1 RETURNING *",
      [viaje_id]
    );
    if (result.rows.length === 0) return res.json({ success: false, error: 'Viaje no encontrado' });
    const viajeActualizado = result.rows[0];

    // Avisar al operador (y otros) que se necesita cierre manual
    emitOperational('manual_close_requested', {
      viaje_id: viaje_id,
      chofer_id: viajeActualizado.chofer_id
    });

    res.json({ success: true, viaje: viajeActualizado });
  } catch (error) {
    logBackendError('Error al solicitar cierre manual:', error);
    res.status(500).json({ success: false, error: 'Error interno del servidor' });
  }
}));

// Forzar cierre de viaje con monto manual (Operador -> Viaje)
app.post('/api/viajes/force-close', transactional(async (req, res) => {
  const { viaje_id, monto_manual } = req.body;
  if (typeof monto_manual !== 'number' || !Number.isFinite(monto_manual) || monto_manual < 0) {
    return res.status(400).json({ success: false, error: 'Ingresá el importe real del viaje' });
  }
  try {
    const viajeRes = await db.query('SELECT * FROM viajes WHERE id = $1', [viaje_id]);
    if (viajeRes.rows.length === 0) return res.json({ success: false, error: 'Viaje no encontrado' });
    const viaje = viajeRes.rows[0];

    const tarifasRes = await db.query('SELECT * FROM tarifas ORDER BY id DESC LIMIT 1');
    const tarifas = tarifasRes.rows[0];

    // Calcula comision (0% para pedidos generados por el operador / base telefónica)
    const esPedidoOperador = await isOperatorDispatchedTrip(viaje_id);
    const comisionAdmin = esPedidoOperador
      ? 0
      : monto_manual * (tarifas.porcentaje_comision_agencia / 100);

    const result = await db.query(
      `UPDATE viajes 
       SET estado = 'finalizado', 
           hora_fin = NOW(), 
           monto_calculado = $1, 
           comision_admin = $2,
           requiere_cierre_manual = false
       WHERE id = $3 AND estado IN ('en_camino','en_viaje','en_curso') RETURNING *`,
      [monto_manual, comisionAdmin, viaje_id]
    );

    const viajeActualizado = result.rows[0];
    if (!viajeActualizado) return res.status(409).json({ success: false, error: 'El viaje no se puede finalizar' });
    if (viajeActualizado.usuario_id == null && await phoneDispatch.ready()) {
      await phoneDispatch.record(viaje_id, req.identity.id, 'cierre_manual', viajeActualizado.chofer_id);
    }

    // Volver a poner al chofer libre automáticamente
    await db.query(
      "UPDATE choferes SET estado = 'libre', is_online = true WHERE id = $1",
      [viajeActualizado.chofer_id]
    );

    emitOperational('driver_status_changed', {
      chofer_id: viajeActualizado.chofer_id,
      estado: 'libre',
      isOnline: true,
      origen: 'viaje_finalizado'
    });

    // Avisar al pasajero del costo final
    emitOperational('ride_finished', {
      viaje_id: viaje_id,
      pasajero_id: viajeActualizado.usuario_id,
      chofer_id: viajeActualizado.chofer_id,
      monto: monto_manual,
      distancia: 0 // manual
    });

    res.json({ success: true, viaje: viajeActualizado });
  } catch (error) {
    logBackendError('Error al forzar cierre:', error);
    res.status(500).json({ success: false, error: 'Error interno' });
  }
}));

// Obtener tracking público en vivo de un viaje (Seguridad Pasajero)
app.get('/api/viajes/:id/track', (_req, res) => {
  res.set('Cache-Control', 'no-store').status(410).json({ success: false, error: 'Usá un enlace de seguimiento vigente' });
});

app.get('/track/:id', (_req, res) => {
  res.set('Cache-Control', 'no-store').status(410).send('Este enlace de seguimiento ya no es válido.');
});

app.get('/track', (_req, res) => {
  res.set('Cache-Control', 'no-store').set('Referrer-Policy', 'no-referrer')
    .redirect(302, new URL('/track/compartido', config.links.OPERATOR_WEB_URL).href);
});

app.get('/api/cobertura', async (req, res) => {
  const coverage = await coverageConfig(db);
  res.json({ success: true, cobertura: { ...coverage, editable: coverage.editable && req.identity.role === 'administrador' } });
});
app.post('/api/cobertura', async (req, res) => {
  const value = req.body;
  if (!validCoverage(value)) return res.status(400).json({ success: false, error: 'Centro o radio inválido.' });
  if (!(await coverageConfig(db)).editable) return res.status(503).json({ success: false, error: 'Configuración persistente pendiente.' });
  await db.query(`INSERT INTO public.cobertura_servicio (id, lat, lng, radio_km) VALUES (1, $1, $2, $3)
    ON CONFLICT (id) DO UPDATE SET lat = EXCLUDED.lat, lng = EXCLUDED.lng, radio_km = EXCLUDED.radio_km`,
  [value.lat, value.lng, value.radiusKm]);
  res.json({ success: true });
});

app.post('/api/viajes/ruta', async (req, res) => {
  const from = routePoint(req.body?.origen), to = routePoint(req.body?.destino);
  if (!from || !to) return res.status(400).json({ success: false, error: 'Coordenadas inválidas.' });
  const ruta = await findRoute(from, to);
  if (!ruta) return res.status(422).json({ success: false, error: 'No hay una ruta por calles disponible.' });
  res.json({ success: true, ruta });
});

app.post('/api/viajes/estimacion', async (req, res) => {
  const body = req.body || {};
  const isOffice = ['operador', 'administrador'].includes(req.identity.role);
  let from = routePoint(body.origen), to = routePoint(body.destino);
  let passenger = isOffice ? null : req.identity.id, fixedId = body.destino_fijo_id ?? null;
  if (req.identity.role === 'chofer') {
    if (!validEntityId(body.viaje_id)) return res.status(400).json({ success: false });
    const { rows: [trip] } = await db.query(
      `SELECT * FROM viajes WHERE id = $1 AND ((chofer_id = $2 AND estado IN ('en_camino','en_viaje','en_curso'))
       OR (oferta_chofer_id = $2 AND estado = 'solicitado' AND oferta_vence_en > clock_timestamp()))`, [body.viaje_id, req.identity.id]);
    if (!trip) return res.status(404).json({ success: false });
    if (trip.cotizacion_id) {
      const snapshot = await acceptedQuote(db, trip.cotizacion_id);
      if (snapshot) return res.json({ success: true, ...snapshot });
    }
    if ([trip.origen_lat, trip.origen_lng, trip.destino_lat, trip.destino_lng].some(value => value == null)) {
      return res.status(422).json({ success: false, error: 'El viaje no tiene un destino geocodificado.' });
    }
    from = routePoint({ lat: Number(trip.origen_lat), lng: Number(trip.origen_lng) });
    to = routePoint({ lat: Number(trip.destino_lat), lng: Number(trip.destino_lng) });
    passenger = trip.usuario_id;
    fixedId = trip.destino_fijo_id;
  }
  if (typeof fixedId === 'string' && /^[1-9][0-9]*$/.test(fixedId)) fixedId = Number(fixedId);
  if (!from || !to || (fixedId !== null && (!Number.isInteger(fixedId) || fixedId < 1 || fixedId > 2147483647))) {
    return res.status(400).json({ success: false, error: 'Origen o destino inválido.' });
  }
  const fixed = fixedId === null ? null : await verifiedFixedDestination(fixedId);
  if (fixedId !== null && (!fixed || fixed.destination.lat !== to.lat || fixed.destination.lng !== to.lng)) {
    return res.status(422).json({ success: false, error: 'Este destino fijo necesita coordenadas verificadas en el catálogo.' });
  }
  if (req.identity.role === 'pasajero' || isOffice) {
    const coverage = await coverageConfig(db);
    if (!withinCoverage(from, coverage) || !withinCoverage(to, coverage)) {
      return res.status(422).json({ success: false, error: 'El origen y el destino deben estar dentro de la cobertura.' });
    }
  }
  const ruta = await findRoute(from, to);
  if (!ruta) return res.status(422).json({ success: false, error: 'No hay una ruta por calles disponible.' });
  const [{ rows: [tariff] }, { rows: [user] }] = await Promise.all([
    db.query('SELECT * FROM tarifas ORDER BY id DESC LIMIT 1'),
    !isOffice && passenger != null
      ? db.query('SELECT es_jubilado FROM usuarios WHERE id = $1', [passenger])
      : Promise.resolve({ rows: [] }),
  ]);
  if (!tariff) return res.status(422).json({ success: false, error: 'Tarifa no disponible.' });
  const interurban = ruta.distanceMeters > 15000 || calculateDistance(from.lat, from.lng, -33.044167, -61.168056, 1) > 15;
  const waitingMinutes = (req.identity.role === 'pasajero' || isOffice) ? (body.espera_minutos ?? 0) : 0;
  if (!Number.isFinite(waitingMinutes) || waitingMinutes < 0 || waitingMinutes > 1440) {
    return res.status(400).json({ success: false, error: 'Tiempo de espera inválido.' });
  }
  const retired = isOffice ? body.es_jubilado === true : Boolean(user?.es_jubilado);
  const estimacion = estimateFare({ tariff, meters: ruta.distanceMeters, fixed: fixed?.price, retired, interurban, waitingMinutes });
  if (!estimacion) return res.status(422).json({ success: false, error: 'Tarifa no disponible.' });
  const cotizacion = req.identity.role === 'pasajero' && body.solo_simular !== true && waitingMinutes === 0 && await quotesAvailable(db)
    ? await issueQuote(db, passenger, { version: 1, from, to, fixedId, retired,
      waitingMinutes, tariff, fixedPrice: fixed?.price ?? null, route: ruta, estimate: estimacion }, quoteSeconds) : null;
  res.json({ success: true, ruta, estimacion, ...(cotizacion && { cotizacion }) });
});

app.post('/api/viajes/confirmar-llegada', transactional(async (req, res) => {
  const { viaje_id, chofer_id, punto_alternativo_confirmado } = req.body;
  const { rows: [trip] } = await db.query(
    `SELECT v.id, v.usuario_id, v.origen_lat, v.origen_lng,
      (to_jsonb(v)->>'oferta_aceptada_en')::timestamptz AS aceptada,
      (to_jsonb(v)->>'llegada_confirmada_en')::timestamptz AS llegada,
      c.lat, c.lng, to_jsonb(c)->>'gps_actualizado_en' AS gps
     FROM viajes v JOIN choferes c ON c.id = v.chofer_id
     WHERE v.id = $1 AND v.chofer_id = $2 AND v.estado = 'en_camino' FOR SHARE OF c`, [viaje_id, chofer_id]);
  if (!trip?.aceptada) return res.status(409).json({ success: false, error: 'La llegada todavía no está disponible para este viaje.' });
  if (trip.llegada) return res.json({ success: true, llegada: trip.llegada });
  const timestamp = Date.parse(trip.gps);
  if (!Number.isFinite(timestamp) || timestamp < Date.parse(trip.aceptada) || Date.now() - timestamp > 30_000 ||
      [trip.lat, trip.lng, trip.origen_lat, trip.origen_lng].some(value => value == null || !Number.isFinite(Number(value)))) {
    return res.status(409).json({ success: false, error: 'Esperá una ubicación GPS reciente e intentá otra vez.' });
  }
  const distance = calculateDistance(trip.lat, trip.lng, trip.origen_lat, trip.origen_lng, 1) * 1000;
  if (distance > 200 || (distance > 75 && punto_alternativo_confirmado !== true)) {
    return res.status(409).json({ success: false, error: 'Acercate al origen o confirmá con el pasajero un punto cercano.' });
  }
  const { rows: [updated] } = await db.query(
    'UPDATE viajes SET llegada_confirmada_en = clock_timestamp() WHERE id = $1 RETURNING llegada_confirmada_en', [viaje_id]);
  emitOperational('driver_arrived', { viaje_id, chofer_id, pasajero_id: trip.usuario_id });
  res.json({ success: true, llegada: updated.llegada_confirmada_en });
}));

app.get('/api/viajes/activo', async (req, res) => {
  const { id, role } = req.identity;
  const { rows } = await db.query(
    "SELECT v.*, u.nombre AS pasajero_nombre, c.id AS movil_id, c.nombre AS movil_nombre, c.apellido AS movil_apellido, c.numero_movil, c.vehiculo_modelo, c.vehiculo_patente, CASE WHEN $2 = 'pasajero' AND v.metodo_pago = 'transferencia' THEN c.datos_pago END AS datos_pago_chofer, c.lat, c.lng, c.ultima_conexion, to_jsonb(c)->>'gps_actualizado_en' AS gps_actualizado_en FROM viajes v LEFT JOIN usuarios u ON u.id = v.usuario_id LEFT JOIN choferes c ON c.id = v.chofer_id WHERE (CASE WHEN $2 = 'pasajero' THEN v.usuario_id = $1 ELSE v.chofer_id = $1 OR (v.estado = 'solicitado' AND v.oferta_chofer_id = $1) END) AND v.estado = ANY($3) AND (v.estado <> 'solicitado' OR v.oferta_vence_en > clock_timestamp()) ORDER BY (v.estado <> 'solicitado') DESC, v.created_at DESC LIMIT 1",
    [id, role, activeStates]
  );
  const row = rows[0];
  if (!row) return res.json({ success: true, viaje: null });
  const { movil_id, movil_nombre, movil_apellido, numero_movil, vehiculo_modelo, vehiculo_patente, lat, lng, ultima_conexion, gps_actualizado_en, solicitud_clave, datos_pago_chofer, ...viaje } = row;
  const chofer = movil_id ? { id: movil_id, nombre: movil_nombre, apellido: movil_apellido, numero_movil, vehiculo_modelo, vehiculo_patente, ...(datos_pago_chofer ? { datos_pago: datos_pago_chofer } : {}), lat, lng, ultima_conexion, gps_actualizado_en, ubicacion_desactualizada: !gps_actualizado_en || Date.now() - new Date(gps_actualizado_en).getTime() > 60_000 } : null;
  res.json({ success: true, viaje: withoutReceipt(viaje), chofer });
});

app.get('/api/viajes/pasajero/:id', async (req, res) => {
  try {
    const result = await db.query(
      `SELECT v.id, v.estado, v.hora_fin, v.created_at AS fecha, v.monto_calculado,
              v.metodo_pago, v.origen_direccion, to_jsonb(v)->>'destino_direccion' AS destino_direccion,
              c.nombre AS chofer_nombre, c.apellido AS chofer_apellido, c.vehiculo_modelo, c.vehiculo_patente
       FROM viajes v
       LEFT JOIN choferes c ON v.chofer_id = c.id
       WHERE v.usuario_id = $1 AND v.estado IN ('finalizado','cancelado')
       ORDER BY coalesce(v.hora_fin, v.created_at) DESC, v.id DESC`,
      [req.params.id]
    );
    res.json({ success: true, viajes: result.rows });
  } catch (error) {
    logBackendError('Error obteniendo historial de pasajero:', error);
    res.status(500).json({ success: false, error: 'Error interno del servidor' });
  }
});

// Obtener choferes activos (online)
app.get('/api/choferes/activos', async (req, res) => {
  try {
    const result = await db.query(
      'SELECT id, nombre, apellido, dni, numero_movil, lat, lng, is_online, foto_url FROM choferes WHERE is_online = true'
    );
    res.json({ success: true, choferes: result.rows });
  } catch (error) {
    logBackendError('Error:', error);
    res.status(500).json({ success: false, error: 'Error interno del servidor' });
  }
});

// Obtener todos los choferes (para el panel de gestión)
app.get('/api/choferes', async (req, res) => {
  try {
    const result = await db.query(
      "SELECT id, nombre, apellido, dni, numero_movil, COALESCE(tipo_chofer, 'Titular') as tipo_chofer, estado, vehiculo_modelo, vehiculo_patente, vehiculo_color, datos_pago, domicilio, telefono, email, fecha_nacimiento, is_online, lat, lng, to_jsonb(choferes)->>'gps_actualizado_en' AS gps_actualizado_en, (SELECT jsonb_build_object('id', v.id, 'estado', v.estado, 'destino_direccion', to_jsonb(v)->'destino_direccion') FROM viajes v WHERE v.chofer_id = choferes.id AND v.estado IN ('en_camino','en_viaje','en_curso') ORDER BY v.created_at DESC LIMIT 1) AS viaje_activo, foto_url, suspendido, licencia_vencimiento, created_at, COALESCE(calificacion_promedio, 5.0) as calificacion_promedio, COALESCE(total_calificaciones, 0) as total_calificaciones FROM choferes ORDER BY nombre ASC"
    );
    res.json({ success: true, choferes: result.rows });
  } catch (error) {
    logBackendError('Error al obtener choferes:', error);
    res.status(500).json({ success: false, error: 'Error al cargar choferes' });
  }
});

// Endpoint de Finanzas / Historial de Viajes para Admin
app.get('/api/finanzas/admin', async (req, res) => {
  const { desde, hasta, chofer, pasajero, origen, pagina = '1' } = req.query;
  const page = Number(pagina);
  const pageSize = 50;
  const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
  if (typeof pagina !== 'string' || !/^\d+$/.test(pagina) || !Number.isSafeInteger(page * pageSize) || page < 1 ||
      ((desde !== undefined || hasta !== undefined) && (!validDate(desde) || !validDate(hasta) || desde >= hasta)) ||
      (chofer !== undefined && chofer !== 'sin_asignar' && (typeof chofer !== 'string' || !validEntityId(chofer))) ||
      (pasajero !== undefined && (typeof pasajero !== 'string' || pasajero.length > 120)) ||
      (origen !== undefined && (typeof origen !== 'string' || !['app', 'operador'].includes(origen)))) {
    return res.status(400).json({ success: false, error: 'Filtros de finanzas inválidos' });
  }
  try {
    const hasPhoneDispatch = await phoneDispatch.ready();
    if (!hasPhoneDispatch && origen === 'operador') {
      return res.json({
        success: true, viajes: [], registros: 0, pagina: page, porPagina: pageSize,
        totales: { finalizados: 0, recaudacion: 0, comision: 0, digital: 0, efectivo: 0 },
      });
    }
    const operatorExpr = hasPhoneDispatch
      ? 'EXISTS (SELECT 1 FROM despacho_telefonico p WHERE p.viaje_id = viajes.id)'
      : 'FALSE';
    const originClause = hasPhoneDispatch
      ? "AND ($7::text IS NULL OR ($7 = 'operador' AND EXISTS (SELECT 1 FROM despacho_telefonico p WHERE p.viaje_id = viajes.id)) OR ($7 = 'app' AND NOT EXISTS (SELECT 1 FROM despacho_telefonico p WHERE p.viaje_id = viajes.id)))"
      : 'AND ($7::text IS NULL OR $7 = \'app\')';
    const result = await db.query(`
      WITH filtrados AS (
        SELECT viajes.*, (${operatorExpr}) AS es_operador FROM viajes
        WHERE ($1::timestamptz IS NULL OR created_at >= $1 AND created_at < $2::timestamptz)
          AND ($3::text IS NULL OR ($3 = 'sin_asignar' AND chofer_id IS NULL) OR chofer_id::text = $3)
          AND ($6::text IS NULL OR EXISTS (
            SELECT FROM usuarios u WHERE u.id = viajes.usuario_id
              AND strpos(lower(concat_ws(' ', u.nombre, u.apellido)), lower($6)) > 0
          ))
          ${originClause}
      ),
      detalle AS (
      SELECT v.id, v.chofer_id, v.usuario_id, v.estado, v.monto_calculado,
             CASE WHEN v.es_operador THEN 0 ELSE v.comision_admin END AS comision_admin,
             v.es_operador, v.distancia_km,
             v.origen_direccion, to_jsonb(v)->>'destino_direccion' AS destino_direccion,
             v.metodo_pago, (v.comprobante_url IS NOT NULL) AS tiene_comprobante, v.comprobante_estado, v.created_at as fecha,
             c.nombre as chofer_nombre, c.apellido as chofer_apellido, c.numero_movil,
             u.nombre as pasajero_nombre, u.apellido as pasajero_apellido
      FROM filtrados v
      LEFT JOIN choferes c ON v.chofer_id = c.id
      LEFT JOIN usuarios u ON v.usuario_id = u.id
      ORDER BY v.created_at DESC, v.id DESC
      LIMIT $4 OFFSET $5
      )
      SELECT (SELECT coalesce(json_agg(d ORDER BY d.fecha DESC, d.id DESC), '[]') FROM detalle d) AS viajes,
             count(*) AS registros,
             count(*) FILTER (WHERE estado = 'finalizado') AS finalizados,
             coalesce(sum(monto_calculado) FILTER (WHERE estado = 'finalizado'), 0) AS recaudacion,
             coalesce(sum(CASE WHEN es_operador THEN 0 ELSE comision_admin END) FILTER (WHERE estado = 'finalizado'), 0) AS comision,
             coalesce(sum(monto_calculado) FILTER (WHERE estado = 'finalizado'
               AND metodo_pago IN ('mercadopago', 'transferencia')), 0) AS digital,
             coalesce(sum(monto_calculado) FILTER (WHERE estado = 'finalizado'
               AND coalesce(metodo_pago, '') NOT IN ('mercadopago', 'transferencia')), 0) AS efectivo
      FROM filtrados
    `, [desde ?? null, hasta ?? null, chofer ?? null, pageSize, (page - 1) * pageSize, pasajero?.trim() || null, origen ?? null]);
    const { viajes, registros, finalizados, recaudacion, comision, digital, efectivo } = result.rows[0];
    res.json({ success: true, viajes, registros: Number(registros), pagina: page, porPagina: pageSize,
      totales: { finalizados: Number(finalizados), recaudacion, comision, digital, efectivo } });
  } catch (error) {
    logBackendError('Error al obtener finanzas:', error);
    res.status(500).json({ success: false, error: 'Error al obtener finanzas' });
  }
});

// Endpoint de Historial de Viajes para Chofer
app.get('/api/finanzas/chofer/:id', async (req, res) => {
  const choferId = req.params.id;
  const { desde, hasta } = req.query;
  const rangeRequested = desde !== undefined || hasta !== undefined;
  const validDay = value => {
    if (typeof value !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(value + 'T00:00:00Z');
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  };
  if (rangeRequested && (!validDay(desde) || !validDay(hasta) || desde > hasta)) {
    return res.status(400).json({ success: false, error: 'Ingresá un período de fechas válido.' });
  }
  try {
    const result = await db.query(`
      SELECT v.id, v.estado, v.monto_calculado, v.comision_admin, v.distancia_km,
             v.origen_direccion, to_jsonb(v)->>'destino_direccion' AS destino_direccion,
             v.metodo_pago, CASE WHEN $3::date IS NULL THEN v.created_at ELSE coalesce(v.hora_fin, v.created_at) END as fecha,
             u.nombre as pasajero_nombre, u.apellido as pasajero_apellido
      FROM viajes v
      LEFT JOIN usuarios u ON v.usuario_id = u.id
      WHERE v.chofer_id = $1 AND (v.estado = 'finalizado' OR ($2 AND v.estado = 'cancelado'))
        AND ($3::date IS NULL OR (
          coalesce(v.hora_fin, v.created_at) >= ($3::date::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires')
          AND coalesce(v.hora_fin, v.created_at) < (($4::date + 1)::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires')
        ))
      ORDER BY coalesce(v.hora_fin, v.created_at) DESC, v.id DESC
    `, [choferId, req.query.historial === '1', desde ?? null, hasta ?? null]);
    res.json({ success: true, viajes: result.rows, ...(rangeRequested ? { periodo: { desde, hasta } } : {}) });
  } catch (error) {
    logBackendError('Error al obtener viajes del chofer:', error);
    res.status(500).json({ success: false, error: 'Error al obtener viajes' });
  }
});

// Configuración de WebSockets para tiempo real
const connectedDrivers = {}; // socket.id -> chofer_id
const driverDisconnectTimers = {}; // chofer_id -> setTimeout timer
const driverPresenceStates = ['libre', 'ocupado', 'inactivo'];

// Los pulsos de ubicación no crean ni cierran una ocupación.
const locationPresence = `
  CASE
    WHEN choferes.estado = 'deshabilitado' THEN 'deshabilitado'
    WHEN choferes.estado = 'ocupado' OR EXISTS (
      SELECT 1 FROM viajes v WHERE v.chofer_id = choferes.id
        AND v.estado IN ('en_camino', 'en_curso', 'en_viaje')
    ) THEN 'ocupado'
    WHEN $2 = 'inactivo' THEN 'inactivo'
    ELSE 'libre'
  END`;

io.on('connection', (socket) => {
  const { id, role } = socket.data.identity;
  socket.join(room(role, id));
  const isOffice = role === 'operador' || role === 'administrador';
  if (isOffice) socket.join('equipo');

  function handle(event, allowed, action) {
    socket.on(event, async (data, respond) => {
      const ack = typeof respond === 'function' ? respond : () => {};
      if (!allowed || !data || typeof data !== 'object' || Array.isArray(data)) return ack({ success: false });
      try { ack({ success: Boolean(await action(data)) }); }
      catch (error) { logBackendError('Error en evento de operación:', error); ack({ success: false }); }
    });
  }

  const own = data => !data.chofer_id || sameId(data.chofer_id, id);
  async function setStatus(driver, state) {
    if (!validEntityId(driver) || !driverPresenceStates.includes(state)) return false;
    const online = state !== 'inactivo';
    const result = await db.query(
      'UPDATE choferes SET estado = $1, is_online = $2, ultima_conexion = now() WHERE id = $3',
      [state, online, driver]
    );
    if (result.rowCount !== 1) return false;
    emitOperational('driver_status_changed', { chofer_id: driver, estado: state, isOnline: online });
    if (!online) emitOperational('driver_disconnected', { chofer_id: driver });
    return true;
  }

  handle('update_location', role === 'chofer', async data => {
    if (!own(data) || !driverPresenceStates.includes(data.estado)) return false;
    const coordinates = data.lat != null && data.lng != null;
    const lat = coordinates ? Number(data.lat) : null;
    const lng = coordinates ? Number(data.lng) : null;
    if (coordinates && (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180)) return false;
    if (driverDisconnectTimers[id]) clearTimeout(driverDisconnectTimers[id]);
    delete driverDisconnectTimers[id];
    connectedDrivers[socket.id] = id;
    if (await hasRecoverySchema()) {
      await db.query(
        `UPDATE choferes SET estado = ${locationPresence},
           is_online = (${locationPresence}) IN ('libre', 'ocupado'), ultima_conexion = now() WHERE id = $1`,
        [id, data.estado]);
      const captured = data.gps_timestamp;
      if (!coordinates || typeof captured !== 'number' || !Number.isFinite(captured) ||
          captured <= 0 || captured > Date.now() + 5000) return true;
      const updated = await db.query(
        `UPDATE choferes SET lat = $2, lng = $3, gps_actualizado_en = $4
         WHERE id = $1 AND (gps_actualizado_en IS NULL OR gps_actualizado_en < $4)
         RETURNING estado, is_online, gps_actualizado_en`,
        [id, lat, lng, new Date(captured)]);
      const driver = updated.rows[0];
      if (driver) {
        await publishLocation({ chofer_id: id, estado: driver.estado, isOnline: driver.is_online, lat, lng, gps_actualizado_en: driver.gps_actualizado_en });
      }
      return true;
    }
    const updated = await db.query(
      `UPDATE choferes SET lat = COALESCE($3, lat), lng = COALESCE($4, lng), estado = ${locationPresence},
         is_online = (${locationPresence}) IN ('libre', 'ocupado'), ultima_conexion = now()
       WHERE id = $1 RETURNING estado, is_online`,
      [id, data.estado, lat, lng]
    );
    const driver = updated.rows[0];
    if (coordinates && driver) await publishLocation({ chofer_id: id, estado: driver.estado, isOnline: driver.is_online, lat, lng });
    return true;
  });
  handle('manual_disconnect', role === 'chofer', async data => own(data) && await setStatus(id, 'inactivo'));
  handle('operator_set_driver_status', isOffice || role === 'chofer', data =>
    isOffice ? setStatus(data.chofer_id, data.estado) : own(data) && data.estado !== 'ocupado' && setStatus(id, data.estado));
  handle('toggle_espera', role === 'chofer', async data => {
    if (!validEntityId(data.viaje_id) || typeof data.en_espera !== 'boolean' || !Number.isFinite(data.minutos)) return false;
    const result = await db.query(
      "SELECT id, usuario_id FROM viajes WHERE id = $1 AND chofer_id = $2 AND estado IN ('en_camino','en_viaje','en_curso')",
      [data.viaje_id, id]
    );
    if (!result.rowCount) return false;
    if (await hasRecoverySchema()) {
      const saved = await db.query(
        "UPDATE viajes SET espera_minutos = COALESCE(espera_minutos, 0) + CASE WHEN NOT $3 AND espera_iniciada_en IS NOT NULL THEN GREATEST(0, floor(extract(epoch FROM (clock_timestamp() - espera_iniciada_en)) / 60))::integer ELSE 0 END, espera_iniciada_en = CASE WHEN $3 THEN COALESCE(espera_iniciada_en, clock_timestamp()) ELSE NULL END WHERE id = $1 AND chofer_id = $2 AND estado IN ('en_camino','en_viaje','en_curso') RETURNING espera_iniciada_en",
        [data.viaje_id, id, data.en_espera]);
      if (!saved.rowCount) return false;
    }
    emitOperational('toggle_espera', { viaje_id: data.viaje_id, pasajero_id: result.rows[0].usuario_id,
      chofer_id: id, en_espera: data.en_espera, minutos: data.minutos });
    return true;
  });
  for (const event of ['request_ride_direct', 'subir_comprobante', 'validar_comprobante']) {
    handle(event, false); // These operations now run exclusively through authorized HTTP routes.
  }

  // Desconexión de socket (posible pérdida transitoria de red, bloqueo o minimización)
  socket.on('disconnect', async () => {

    const chofer_id = connectedDrivers[socket.id];
    if (chofer_id) {
      delete connectedDrivers[socket.id];

      // PERÍODO DE TOLERANCIA POR INACTIVIDAD TOTAL:
      // Si el socket cae por bloqueo de pantalla o cambio de antena, NO dar de baja al chofer.
      if (driverDisconnectTimers[chofer_id]) {
        clearTimeout(driverDisconnectTimers[chofer_id]);
      }
      driverDisconnectTimers[chofer_id] = setTimeout(async () => {
        try {
          // 1. REGLA FUNDAMENTAL: Si el chofer está en un viaje activo, NUNCA desconectarlo ni tocar su viaje.
          const checkTrip = await db.query(
            "SELECT id FROM viajes WHERE chofer_id = $1 AND estado IN ('solicitado', 'en_camino', 'en_curso', 'en_viaje')",
            [chofer_id]
          );
          if (checkTrip.rows.length > 0) {

            return;
          }

          // 2. Si está ocupado (ej. viaje telefónico asignado por la base), tampoco desconectar.
          const checkStatus = await db.query("SELECT estado FROM choferes WHERE id = $1", [chofer_id]);
          if (checkStatus.rows.length > 0 && checkStatus.rows[0].estado === 'ocupado') {

            return;
          }

          await db.query("UPDATE choferes SET is_online = false, estado = 'inactivo', ultima_conexion = NOW() WHERE id = $1 OR dni = $2", [chofer_id, String(chofer_id)]);
          emitOperational('driver_disconnected', { chofer_id });
          emitOperational('driver_status_changed', { chofer_id, estado: 'inactivo', isOnline: false });
        } catch (e) {
          logBackendError('Error al desconectar chofer tras período de inactividad:', e);
        } finally {
          delete driverDisconnectTimers[chofer_id];
        }
      }, 900000); // 15 minutos de inactividad continua sin pulsos de red
    }
  });
});

// Limpieza automática periódica: Desconectar choferes sin pulso GPS por más de 1 hora (Opción A)
async function limpiarChoferesInactivos() {
  try {
    const query = `
      UPDATE choferes
      SET is_online = false, estado = 'inactivo'
      WHERE is_online = true
        AND (ultima_conexion IS NULL OR ultima_conexion < NOW() - INTERVAL '1 hour')
        AND id NOT IN (
          SELECT chofer_id FROM viajes 
          WHERE chofer_id IS NOT NULL 
            AND estado IN ('solicitado', 'en_camino', 'en_curso', 'en_viaje')
        )
      RETURNING id, dni, numero_movil;
    `;
    const res = await db.query(query);
    if (res.rows && res.rows.length > 0) {
      res.rows.forEach(ch => {

        emitOperational('driver_disconnected', { chofer_id: ch.id });
        emitOperational('driver_status_changed', {
          chofer_id: ch.id,
          dni: ch.dni,
          numero_movil: ch.numero_movil,
          estado: 'inactivo',
          isOnline: false
        });
      });
    }
  } catch (err) {
    logBackendError('Error en limpieza automática de choferes inactivos:', err);
  }
}

const PORT = process.env.PORT || 3000;

server.listen(PORT, () => {
  console.log(`Servidor backend corriendo en http://localhost:${PORT}`);
  // 1. Limpieza inmediata al arrancar el backend (elimina choferes fantasmas acumulados)
  limpiarChoferesInactivos();
  // 2. Revisión automática continua cada 60 segundos
  setInterval(limpiarChoferesInactivos, 60000);
});

// Toggle suspension for a driver
app.post('/api/choferes/toggle-suspend', async (req, res) => {
  const { id, suspendido } = req.body;
  if (!validEntityId(id) || typeof suspendido !== 'boolean') {
    return res.status(400).json({ success: false, error: 'Datos de suspensión inválidos' });
  }
  try {
    const result = await db.query('UPDATE choferes SET suspendido = $1 WHERE id = $2 RETURNING id, suspendido', [suspendido, id]);
    if (result.rows.length === 0) return res.status(404).json({ success: false, error: 'Chofer no encontrado' });
    if (result.rows[0].suspendido) await sessions.revokeOwner('chofer', id);
    res.json({ success: true, chofer: result.rows[0] });
  } catch (error) {
    logBackendError('Error toggling suspension:', error);
    res.status(500).json({ success: false, error: 'Error del servidor' });
  }
});
// Restablecer / Cambiar clave del chofer desde el panel del operador
app.post('/api/choferes/:id/reset-password', async (req, res) => {
  const { id } = req.params;
  const { nueva_clave } = req.body;
  if (!nueva_clave || String(nueva_clave).trim().length < 4) {
    return res.status(400).json({ success: false, error: 'La nueva contraseña debe tener al menos 4 caracteres.' });
  }
  try {
    const safeId = isNaN(Number(id)) ? id : Number(id);
    const hashedPassword = await bcrypt.hash(String(nueva_clave).trim(), 10);
    const result = await db.query(
      'UPDATE choferes SET clave = $1 WHERE id = $2 RETURNING id, nombre, apellido, dni, numero_movil',
      [hashedPassword, safeId]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Chofer no encontrado.' });
    }
    await sessions.revokeOwner('chofer', safeId);
    res.json({
      success: true,
      message: 'Contraseña del chofer actualizada correctamente.',
      chofer: result.rows[0]
    });
  } catch (error) {
    logBackendError('Error restableciendo clave del chofer:', error);
    res.status(500).json({ success: false, error: 'Error interno al cambiar la contraseña.' });
  }
});

// Editing driver
app.put('/api/choferes/:id', async (req, res) => {
  const { id } = req.params;
  const { 
    nombre, 
    apellido, 
    dni, 
    numero_movil, 
    tipo_chofer,
    vehiculo_modelo, 
    vehiculo_patente, 
    vencimiento_carnet, 
    datos_pago, 
    domicilio, 
    telefono, 
    email, 
    fecha_nacimiento, 
    vehiculo_color, 
    foto_perfil_base64, 
    foto_dni_base64, 
    foto_auto_base64,
    foto_carnet_base64,
    nueva_clave
  } = req.body;

  try {
    const safeFechaNacimiento = (fecha_nacimiento && String(fecha_nacimiento).trim() !== '') ? String(fecha_nacimiento).trim() : null;
    const safeVencimientoCarnet = (vencimiento_carnet && String(vencimiento_carnet).trim() !== '') ? String(vencimiento_carnet).trim() : null;
    const safeEmail = (email && String(email).trim() !== '') ? String(email).trim() : null;
    const safeNumeroMovil = (numero_movil !== undefined && numero_movil !== null && String(numero_movil).trim() !== '') ? parseInt(numero_movil, 10) : null;
    const safeTipoChofer = (tipo_chofer && String(tipo_chofer).trim() !== '') ? String(tipo_chofer).trim() : 'Titular';
    const safeId = isNaN(Number(id)) ? id : Number(id);

    if (nueva_clave && String(nueva_clave).trim().length >= 4) {
      const hashed = await bcrypt.hash(String(nueva_clave).trim(), 10);
      await db.query('UPDATE choferes SET clave = $1 WHERE id = $2', [hashed, safeId]);
      await sessions.revokeOwner('chofer', safeId);
    }

    // Si viene la foto base64, la actualizamos, si no, mantenemos la existente.
    const updateQuery = `
      UPDATE choferes 
      SET nombre = $1, 
          apellido = $2, 
          dni = $3, 
          numero_movil = $4, 
          vehiculo_modelo = $5, 
          vehiculo_patente = $6, 
          licencia_vencimiento = $7, 
          datos_pago = $8, 
          domicilio = $9, 
          telefono = $10, 
          email = $11, 
          fecha_nacimiento = $12, 
          vehiculo_color = $13,
          foto_url = COALESCE($14, foto_url),
          dni_foto_url = COALESCE($15, dni_foto_url),
          vehiculo_foto_url = COALESCE($16, vehiculo_foto_url),
          carnet_foto_url = COALESCE($17, carnet_foto_url),
          tipo_chofer = $18
      WHERE id = $19 RETURNING id, nombre, apellido, numero_movil, estado
    `;
    const values = [
      nombre, 
      apellido, 
      dni, 
      safeNumeroMovil, 
      vehiculo_modelo || null, 
      vehiculo_patente || null, 
      safeVencimientoCarnet, 
      datos_pago || null, 
      domicilio || null, 
      telefono || null, 
      safeEmail, 
      safeFechaNacimiento, 
      vehiculo_color || null, 
      foto_perfil_base64 || null, 
      await attachments.save(foto_dni_base64), 
      await attachments.save(foto_auto_base64),
      await attachments.save(foto_carnet_base64),
      safeTipoChofer,
      safeId
    ];

    const result = await db.query(updateQuery, values);
    if (result.rows.length === 0) return res.status(404).json({ success: false, error: 'Chofer no encontrado' });
    res.json({ success: true, chofer: result.rows[0] });
  } catch (error) {
    if (error.status === 400 || error.status === 503) return res.status(error.status).json({ success: false, error: error.message });
    logBackendError('Error actualizando chofer:', error);
    res.status(500).json({ success: false, error: 'Error del servidor' });
  }
});
