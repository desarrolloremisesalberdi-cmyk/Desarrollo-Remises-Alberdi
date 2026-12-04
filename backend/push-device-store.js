const { createCipheriv, createDecipheriv, createHash, randomBytes } = require('node:crypto');

function createPushDeviceStore(db, key) {
  if (!/^[a-f0-9]{64}$/i.test(key || '')) throw new Error('Clave de cifrado push inválida');
  const secret = Buffer.from(key, 'hex');

  async function register(identity, digest, device, token, provider) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', secret, iv);
    const ciphertext = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
    const encrypted = Buffer.concat([iv, cipher.getAuthTag(), ciphertext]);
    const fingerprint = createHash('sha256').update(provider + ':' + token).digest('hex');
    try {
      const result = await db.query(
        `INSERT INTO dispositivos_push (id, sesion_digest, proveedor, token_huella, token_cifrado)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (id) DO UPDATE SET sesion_digest = EXCLUDED.sesion_digest,
           proveedor = EXCLUDED.proveedor, token_huella = EXCLUDED.token_huella,
           token_cifrado = EXCLUDED.token_cifrado, actualizado_en = now(), desvinculado_en = NULL
         WHERE dispositivos_push.proveedor = EXCLUDED.proveedor AND EXISTS (
           SELECT FROM sesiones s WHERE s.token_digest = dispositivos_push.sesion_digest
           AND (s.revocada_en IS NOT NULL OR s.vence_en <= now()
             OR CASE WHEN $6 = 'chofer' THEN s.chofer_id = $7 ELSE s.pasajero_id = $7 END)
         )`, [device, digest, provider, fingerprint, encrypted, identity.role, identity.id]);
      return result.rowCount === 1;
    } catch (error) {
      if (error.code === '23505') return false;
      throw error;
    }
  }

  async function unlink(_identity, digest, device, provider) {
    const result = await db.query(
      'UPDATE dispositivos_push SET desvinculado_en = now() WHERE id = $1 AND sesion_digest = $2 AND proveedor = $3 AND desvinculado_en IS NULL',
      [device, digest, provider]);
    return result.rowCount === 1;
  }

  async function list(role, recipient, provider = 'simulado') {
    const result = await db.query(
      `SELECT d.id, d.sesion_digest AS digest, d.token_cifrado AS encrypted
       FROM dispositivos_push d JOIN sesiones s ON s.token_digest = d.sesion_digest
       WHERE d.desvinculado_en IS NULL AND d.proveedor = $3 AND s.revocada_en IS NULL AND s.vence_en > now()
       AND CASE WHEN $1 = 'chofer' THEN s.chofer_id = $2 ELSE s.pasajero_id = $2 END`, [role, recipient, provider]);
    return result.rows.map(({ id, digest, encrypted }) => {
      let token;
      if (provider === 'expo') {
        const decipher = createDecipheriv('aes-256-gcm', secret, encrypted.subarray(0, 12));
        decipher.setAuthTag(encrypted.subarray(12, 28));
        token = Buffer.concat([decipher.update(encrypted.subarray(28)), decipher.final()]).toString('utf8');
      }
      return [id, { digest, id: recipient, role, token }];
    });
  }

  return { register, unlink, list };
}

module.exports = { createPushDeviceStore };
