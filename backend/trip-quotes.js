const { randomUUID } = require('node:crypto');

function quoteLifetime(raw = '300') {
  const seconds = Number(raw);
  if (!Number.isInteger(seconds) || seconds < 30 || seconds > 1800) throw new Error('Vigencia de cotización inválida');
  return seconds;
}

async function quotesAvailable(db) {
  const { rows: [row] } = await db.query("SELECT to_regclass('public.cotizaciones_viaje') IS NOT NULL AS enabled");
  return row.enabled;
}

async function issueQuote(db, passenger, data, seconds) {
  const id = randomUUID();
  const { rows: [row] } = await db.query(
    `INSERT INTO public.cotizaciones_viaje (id, pasajero_id, vence_en, datos)
     VALUES ($1, $2, now() + make_interval(secs => $3), $4) RETURNING creado_en, vence_en`,
    [id, passenger, seconds, data]);
  return { id, createdAt: row.creado_en, expiresAt: row.vence_en, version: data.version };
}

async function quoteForRequest(db, id, passenger, from, to, fixedId) {
  const { rows: [row] } = await db.query(
    `SELECT q.datos FROM public.cotizaciones_viaje q JOIN usuarios u ON u.id = q.pasajero_id
     WHERE q.id = $1 AND q.pasajero_id = $2 AND q.vence_en > clock_timestamp()
       AND to_jsonb(coalesce(u.es_jubilado, false)) = q.datos->'retired'
       AND NOT EXISTS (SELECT FROM viajes v WHERE v.cotizacion_id = q.id)`, [id, passenger]);
  const quote = row?.datos;
  const samePoint = (a, b) => a && b && a.lat === b.lat && a.lng === b.lng;
  return quote && samePoint(quote.from, from) && samePoint(quote.to, to) && quote.fixedId === fixedId && quote.waitingMinutes === 0
    ? quote : null;
}

async function acceptedQuote(db, id) {
  const { rows: [row] } = await db.query(
    'SELECT datos, creado_en, vence_en FROM public.cotizaciones_viaje WHERE id = $1', [id]);
  if (!row) return null;
  return { ruta: row.datos.route, estimacion: row.datos.estimate,
    cotizacion: { id, createdAt: row.creado_en, expiresAt: row.vence_en, version: row.datos.version } };
}

module.exports = { quoteLifetime, quotesAvailable, issueQuote, quoteForRequest, acceptedQuote };
