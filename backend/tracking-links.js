const { newToken, tokenDigest } = require('./session-store');

const active = "v.estado IN ('en_camino', 'en_viaje', 'en_curso')";
const lifetimeSeconds = 2 * 60 * 60;

function createTrackingLinks(db, findRoute) {
  async function issue(passengerId, tripId) {
    const token = newToken();
    const result = await db.query(
      `INSERT INTO enlaces_seguimiento (token_digest, viaje_id, vence_en)
       SELECT $1, v.id, now() + make_interval(secs => $4) FROM viajes v
       WHERE v.id = $2 AND v.usuario_id = $3 AND ${active} AND v.chofer_id IS NOT NULL
       RETURNING vence_en`,
      [tokenDigest(token), tripId, passengerId, lifetimeSeconds]
    );
    return result.rowCount === 1 ? { token, expiresAt: result.rows[0].vence_en } : null;
  }

  async function resolve(token) {
    const digest = tokenDigest(token);
    if (!digest) return null;
    const result = await db.query(
      `SELECT v.estado, v.destino_lat, v.destino_lng, v.origen_lat, v.origen_lng,
       c.lat AS vehiculo_lat, c.lng AS vehiculo_lng, to_jsonb(c)->>'gps_actualizado_en' AS gps_actualizado_en
       FROM enlaces_seguimiento e
       JOIN viajes v ON v.id = e.viaje_id
       JOIN choferes c ON c.id = v.chofer_id
       WHERE e.token_digest = $1 AND e.revocado_en IS NULL AND e.vence_en > now() AND ${active}`,
      [digest]
    );
    const row = result.rows[0];
    if (!row) return null;
    const { origen_lat, origen_lng, ...view } = row;
    const stale = !row.gps_actualizado_en || Date.now() - Date.parse(row.gps_actualizado_en) > 60_000;
    const targetLat = row.estado === 'en_camino' ? origen_lat : row.destino_lat;
    const targetLng = row.estado === 'en_camino' ? origen_lng : row.destino_lng;
    if (row.estado === 'en_camino' &&
        [origen_lat, origen_lng].every(value => value != null && Number.isFinite(Number(value)))) {
      view.encuentro = {
        lat: Math.round(Number(origen_lat) * 1000) / 1000,
        lng: Math.round(Number(origen_lng) * 1000) / 1000,
      };
    }
    if (!stale && findRoute && [row.vehiculo_lat, row.vehiculo_lng, targetLat, targetLng].every(value => value != null && Number.isFinite(Number(value)))) {
      const route = await findRoute(
        { lat: Math.round(Number(row.vehiculo_lat) * 1000) / 1000, lng: Math.round(Number(row.vehiculo_lng) * 1000) / 1000 },
        { lat: Number(targetLat), lng: Number(targetLng) });
      if (route) view.ruta = { coordinates: route.coordinates, distanceMeters: route.distanceMeters,
        durationSeconds: route.durationSeconds, simulated: route.simulated };
    }
    return { ...view, ubicacion_desactualizada: stale };
  }

  async function revoke(passengerId, tripId, token) {
    const digest = tokenDigest(token);
    if (!digest) return false;
    const result = await db.query(
      `UPDATE enlaces_seguimiento e SET revocado_en = now()
       FROM viajes v WHERE e.viaje_id = v.id AND v.id = $2 AND v.usuario_id = $3
         AND e.token_digest = $1 AND e.revocado_en IS NULL`,
      [digest, tripId, passengerId]
    );
    return result.rowCount === 1;
  }

  return { issue, resolve, revoke };
}

module.exports = { createTrackingLinks };
