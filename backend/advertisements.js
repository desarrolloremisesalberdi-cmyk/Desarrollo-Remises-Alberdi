const { decodeImage } = require('./private-attachments');
const { randomUUID } = require('node:crypto');

function plainText(text, limit) {
  if (typeof text !== 'string') return null;
  const value = text.trim();
  return value.length > 0 && value.length <= limit && !/[<>\u0000-\u001f\u007f]/.test(value) ? value : null;
}

function validateAdvertisement(input) {
  if (!input || typeof input !== 'object') return null;
  const name = plainText(input.name, 120), text = plainText(input.text, 180);
  const from = Date.parse(input.startsAt);
  const until = input.endsAt === null ? Infinity : Date.parse(input.endsAt);
  const { priority, audience, active, rotationSeconds = 60 } = input;
  if (!name || !text || !Number.isFinite(from) || Number.isNaN(until) || until <= from ||
      !Number.isInteger(priority) || priority < 0 || priority > 1000 ||
      !Number.isInteger(rotationSeconds) || rotationSeconds < 15 || rotationSeconds > 3600 ||
      !['chofer', 'pasajero', 'ambas'].includes(audience) || typeof active !== 'boolean') return null;
  const image = input.image == null ? null : decodeImage(input.image);
  if (image?.bytes.length > 1024 * 1024) return null;
  let website = null;
  if (input.website != null && input.website !== '') {
    if (typeof input.website !== 'string' || input.website.length > 2048) return null;
    try {
      const url = new URL(input.website);
      if (url.protocol !== 'https:' || url.username || url.password || !url.hostname.includes('.')) return null;
      website = url.href;
    } catch { return null; }
  }
  return { name, text, from, until, priority, audience, active, image, rotationSeconds, website };
}

function selectAdvertisement(items, role, driving, now = Date.now()) {
  if (!['chofer', 'pasajero'].includes(role) || (role === 'chofer' && driving)) return null;
  const active = items.filter(item => item.active && item.advertiserActive &&
    (item.audience === role || item.audience === 'ambas') && item.from <= now && now < item.until);
  active.sort((a, b) => b.priority - a.priority || String(a.id).localeCompare(String(b.id)));
  if (!active.length) return null;
  const top = active.filter(item => item.priority === active[0].priority);
  const cadence = Math.min(...top.map(entry => entry.rotationSeconds || 60));
  return top[Math.floor(now / (cadence * 1000)) % top.length];
}

function installAdvertisements(app, db, validId) {
  const unavailable = res => res.status(503).json({ success: false, error: 'Publicidad no disponible.' });
  const invalid = res => res.status(400).json({ success: false, error: 'Revisá los datos o la imagen (PNG, JPEG o WebP de hasta 1 MiB).' });
  async function ready() {
    const { rows: [row] } = await db.query("SELECT to_regclass('public.anuncios') IS NOT NULL AS ready");
    return row.ready;
  }
  async function websiteAvailable() {
    const { rows: [row] } = await db.query(
      "SELECT EXISTS (SELECT FROM information_schema.columns WHERE table_schema='public' AND table_name='anuncios' AND column_name='sitio_web') AS enabled");
    return row.enabled;
  }
  app.get('/api/publicidad/gestion', async (_req, res) => {
    if (!await ready()) return unavailable(res);
    const [{ rows: advertisers }, { rows: campaigns }] = await Promise.all([
      db.query('SELECT * FROM anunciantes ORDER BY nombre_comercial'),
      db.query('SELECT * FROM anuncios ORDER BY inicia_en DESC LIMIT 500'),
    ]);
    res.json({ success: true, advertisers, campaigns, websiteSupported: await websiteAvailable() });
  });
  app.get('/api/publicidad/imagen/:id', async (req, res) => {
    if (!validId(req.params.id)) return res.status(404).json({ success: false });
    if (!await ready()) return unavailable(res);
    const { rows: [image] } = await db.query(
      'SELECT i.formato,i.datos FROM anuncios a JOIN anuncios_imagenes i ON i.id=a.imagen_id WHERE a.id=$1', [req.params.id]);
    res.json({ success: true, image: image ? 'data:image/' + image.formato + ';base64,' + image.datos.toString('base64') : null });
  });
  app.post('/api/publicidad/anunciantes', async (req, res) => {
    if (!await ready()) return unavailable(res);
    const { id, name, active } = req.body || {};
    const normalized = plainText(name, 120);
    if (!normalized || typeof active !== 'boolean' || (id != null && !validId(id))) return invalid(res);
    const { rows: [advertiser] } = await db.query(
      `INSERT INTO anunciantes (id, nombre_comercial, activo) VALUES ($1, $2, $3)
       ON CONFLICT (id) DO UPDATE SET nombre_comercial=EXCLUDED.nombre_comercial, activo=EXCLUDED.activo RETURNING *`,
      [id || randomUUID(), normalized, active]);
    res.json({ success: true, advertiser });
  });
  app.post('/api/publicidad/campanas', async (req, res) => {
    if (!await ready()) return unavailable(res);
    const payload = req.body || {};
    if (!validId(payload.advertiserId) || (payload.id != null && !validId(payload.id))) return invalid(res);
    const { rows: [owner] } = await db.query('SELECT nombre_comercial FROM anunciantes WHERE id=$1', [payload.advertiserId]);
    if (!owner) return invalid(res);
    let data;
    try { data = validateAdvertisement({ ...payload, name: owner.nombre_comercial }); }
    catch { return invalid(res); }
    if (!data) return invalid(res);
    const website = await websiteAvailable();
    if (!website && data.website) return res.status(409).json({ success: false, error: 'El sitio web requiere la migración de publicidad.' });
    const imageId = data.image ? randomUUID() : null;
    const parameters = [payload.id || randomUUID(), payload.advertiserId, data.text, new Date(data.from),
      Number.isFinite(data.until) ? new Date(data.until) : 'infinity', data.active, data.priority, imageId,
      data.image?.type ?? null, data.image?.bytes ?? null, data.audience, data.rotationSeconds];
    if (website) parameters.push(data.website);
    const { rows: [campaign] } = await db.query(
      `WITH uploaded AS (
         INSERT INTO anuncios_imagenes (id, formato, datos) SELECT $8::uuid, $9::text, $10::bytea WHERE $8::uuid IS NOT NULL RETURNING id
       )
       INSERT INTO anuncios (id, anunciante_id, texto, inicia_en, termina_en, activo, prioridad, imagen_id, publico, rotacion_segundos${website ? ', sitio_web' : ''})
       VALUES ($1,$2,$3,$4,$5,$6,$7,(SELECT id FROM uploaded),$11,$12${website ? ',$13' : ''})
       ON CONFLICT (id) DO UPDATE SET anunciante_id=EXCLUDED.anunciante_id, texto=EXCLUDED.texto,
         inicia_en=EXCLUDED.inicia_en, termina_en=EXCLUDED.termina_en, activo=EXCLUDED.activo, prioridad=EXCLUDED.prioridad,
         imagen_id=coalesce(EXCLUDED.imagen_id, anuncios.imagen_id), publico=EXCLUDED.publico, rotacion_segundos=EXCLUDED.rotacion_segundos
         ${website ? ', sitio_web=EXCLUDED.sitio_web' : ''}
       RETURNING *`,
      parameters);
    res.json({ success: true, campaign });
  });
  app.get('/api/publicidad/actual', async (req, res) => {
    if (!await ready()) return res.json({ success: true, advertisement: null });
    const { role, id } = req.identity;
    if (role === 'chofer') {
      const { rows } = await db.query(
        "SELECT 1 FROM viajes WHERE chofer_id=$1 AND estado IN ('en_camino','en_viaje','en_curso') LIMIT 1", [id]);
      if (rows.length) return res.json({ success: true, advertisement: null });
    }
    const { rows } = await db.query(
      `SELECT a.id,a.texto,a.publico AS audience,a.activo AS active,a.prioridad AS priority,a.inicia_en,a.termina_en,
       a.rotacion_segundos AS "rotationSeconds",a.imagen_id,n.nombre_comercial,n.activo AS "advertiserActive",to_jsonb(a)->>'sitio_web' AS website
       FROM anuncios a JOIN anunciantes n ON n.id=a.anunciante_id
       WHERE a.activo AND n.activo AND a.inicia_en<=now() AND a.termina_en>now() AND a.publico IN ($1,'ambas')
       ORDER BY a.prioridad DESC,a.id LIMIT 100`, [role]);
    const current = selectAdvertisement(rows.map(row => ({ ...row, from: +row.inicia_en,
      until: row.termina_en === 'infinity' ? Infinity : +row.termina_en })), role, false);
    if (!current) return res.json({ success: true, advertisement: null });
    const { rows: [image] } = current.imagen_id ? await db.query('SELECT formato,datos FROM anuncios_imagenes WHERE id=$1', [current.imagen_id]) : { rows: [] };
    res.json({ success: true, advertisement: { name: current.nombre_comercial, text: current.texto, website: current.website,
      image: image ? 'data:image/' + image.formato + ';base64,' + image.datos.toString('base64') : null } });
  });
}

module.exports = { validateAdvertisement, selectAdvertisement, installAdvertisements };
