const { createHmac, randomBytes, timingSafeEqual } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { bearerToken, isTripParticipant, tokenDigest } = require('./session-store');

const maxBytes = 5 * 1024 * 1024;
const office = ['operador', 'administrador'];
const documentFields = ['dni_foto_url', 'carnet_foto_url', 'vehiculo_foto_url'];
const objectPattern = /^private:v1:([a-f0-9]{64})\.(png|jpeg|webp)$/;
const encoding = 'base64url';
const invalidImage = () => Object.assign(new Error('Imagen inválida o superior a 5 MiB.'), { status: 400 });

function decodeImage(value) {
  if (typeof value !== 'string' || value.length > Math.ceil(maxBytes / 3) * 4 + 32) throw invalidImage();
  const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match) throw invalidImage();
  const [, type, base64] = match;
  const bytes = Buffer.from(base64, 'base64');
  if (bytes.length > maxBytes || bytes.toString('base64') !== base64) throw invalidImage();
  const png = bytes.length >= 45 && bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
    && bytes.toString('ascii', 12, 16) === 'IHDR' && bytes.toString('ascii', bytes.length - 8, bytes.length - 4) === 'IEND';
  const jpeg = bytes.length >= 4 && bytes[0] === 255 && bytes[1] === 216 &&
    bytes[bytes.length - 2] === 255 && bytes[bytes.length - 1] === 217;
  const webp = bytes.length >= 20 && bytes.toString('ascii', 0, 4) === 'RIFF' &&
    bytes.toString('ascii', 8, 12) === 'WEBP' && bytes.readUInt32LE(4) === bytes.length - 8 &&
    /^VP8[ LX]$/.test(bytes.toString('ascii', 12, 16));
  if (!({ png, jpeg, webp })[type]) throw invalidImage();
  return { type, bytes };
}

function normalizePassengerPhoto(value) {
  if (value == null || value === '') return null;
  // Older Passenger APKs label every image picked from Android as JPEG.
  let photo = value;
  if (typeof photo === 'string' && photo.startsWith('data:image/jpeg;base64,')) {
    const payload = photo.slice('data:image/jpeg;base64,'.length);
    if (payload.startsWith('iVBORw0KGgo')) photo = 'data:image/png;base64,' + payload;
    if (payload.startsWith('UklGR')) photo = 'data:image/webp;base64,' + payload;
  }
  if (typeof photo === 'string' && photo.length > Math.ceil(maxBytes / 3) * 4 + 32) {
    throw Object.assign(new Error('La foto del DNI supera los 5 MB.'), { status: 400, code: 'PHOTO_TOO_LARGE' });
  }
  try {
    decodeImage(photo);
  } catch (error) {
    if (error.status === 400) error.code = 'PHOTO_INVALID';
    throw error;
  }
  return photo;
}

// Provider contract: immutable random object names, bounded read, no filesystem URLs.
function localAttachmentStore(directory) {
  async function root() {
    await fs.mkdir(directory, { recursive: true, mode: 0o700 });
    const real = await fs.realpath(directory);
    if (path.relative(directory, real) !== '') throw new Error('Directorio privado inválido');
    return real;
  }
  return {
    async put({ type, bytes }) {
      const id = randomBytes(32).toString('hex');
      await fs.writeFile(path.join(await root(), id + '.' + type), bytes, { flag: 'wx', mode: 0o600 });
      return 'private:v1:' + id + '.' + type;
    },
    async get(reference) {
      const match = objectPattern.exec(reference);
      if (!match) return null;
      const filename = path.join(await root(), match[1] + '.' + match[2]);
      const stat = await fs.lstat(filename);
      if (!stat.isFile() || stat.size > maxBytes) return null;
      const bytes = await fs.readFile(filename);
      if (bytes.length > maxBytes) return null;
      return { type: match[2], bytes };
    },
  };
}

function createPrivateAttachments({ db, store, clock = Date.now, lifetime = 90_000 }) {
  const key = randomBytes(32);
  const mac = value => createHmac('sha256', key).update(value).digest();

  async function save(value) {
    if (value == null || value === '') return null;
    const image = decodeImage(value);
    if (!store) throw Object.assign(new Error('Almacenamiento no configurado.'), { status: 503 });
    return store.put(image);
  }

  function grant(req, kind, id, field, reference) {
    if (!reference) return null;
    const payload = Buffer.from(JSON.stringify({
      kind, id, field, exp: clock() + lifetime, owner: tokenDigest(bearerToken(req)),
    })).toString(encoding);
    return payload + '.' + mac(payload).toString(encoding);
  }

  async function read(req, access) {
    const match = typeof access === 'string' && /^([A-Za-z0-9_-]{1,512})\.([A-Za-z0-9_-]{43})$/.exec(access);
    if (!match || !timingSafeEqual(mac(match[1]), Buffer.from(match[2], encoding))) return null;
    const info = JSON.parse(Buffer.from(match[1], encoding).toString('utf8'));
    if (info.exp <= clock() || info.owner !== tokenDigest(bearerToken(req))) return null;
    let value;
    if (info.kind === 'chofer' && office.includes(req.identity.role) && documentFields.includes(info.field)) {
      const { rows } = await db.query(`SELECT ${info.field} AS image FROM choferes WHERE id = $1`, [info.id]);
      value = rows[0]?.image;
    } else if (info.kind === 'viaje') {
      const { rows } = await db.query(
        'SELECT usuario_id, chofer_id, comprobante_url FROM viajes WHERE id = $1', [info.id]
      );
      const trip = rows[0];
      if (trip && (office.includes(req.identity.role) || isTripParticipant(req.identity, trip))) value = trip.comprobante_url;
    }
    if (!value) return null;
    let image;
    try {
      image = objectPattern.test(value) ? await store?.get(value) : decodeImage(value);
    } catch (error) {
      if (error.status === 400 || error.code === 'ENOENT') return null;
      throw error;
    }
    return image ? 'data:image/' + image.type + ';base64,' + image.bytes.toString('base64') : null;
  }
  return { save, grant, read };
}

module.exports = { createPrivateAttachments, localAttachmentStore, documentFields, decodeImage, normalizePassengerPhoto };
