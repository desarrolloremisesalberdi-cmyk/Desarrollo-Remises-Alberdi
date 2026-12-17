function installPhoneDispatch(app, { db, transactional, emitOperational, validId, validEntityId, routePoint,
  coverageConfig, withinCoverage }) {
  async function ready() {
    const { rows: [row] } = await db.query("SELECT to_regclass('public.despacho_telefonico') IS NOT NULL AS ready");
    return row.ready;
  }

  async function record(tripId, operatorId, action, driverId = null) {
    await db.query(
      `UPDATE despacho_telefonico SET movimientos = movimientos || jsonb_build_array(
         jsonb_build_object('accion',$2::text,'operador_id',$3::uuid,'chofer_id',$4::text,'fecha',now()))
       WHERE viaje_id = $1`, [tripId, action, operatorId, driverId]
    );
  }

  async function selectDriver(candidate, origin, tripId = null) {
    const { rows } = await db.query(
      `SELECT c.id FROM choferes c
       WHERE c.id = coalesce($1, c.id) AND c.is_online AND c.estado = 'libre' AND c.suspendido IS NOT TRUE
         AND NOT EXISTS (
           SELECT FROM viajes v WHERE (v.id <> $2 OR $2 IS NULL) AND
             ((v.chofer_id = c.id AND v.estado IN ('en_camino','en_viaje','en_curso')) OR
              (v.oferta_chofer_id = c.id AND v.estado = 'solicitado' AND v.oferta_vence_en > clock_timestamp()))
         )
       ORDER BY power(c.lat - $3::double precision, 2) + power((c.lng - $4::double precision) * cos(radians($3)), 2)
         NULLS LAST, c.ultima_conexion DESC NULLS LAST, c.id
       LIMIT 1 FOR UPDATE OF c SKIP LOCKED`, [candidate, tripId, origin.lat, origin.lng]
    );
    return rows[0]?.id;
  }

  function offer(trip) {
    emitOperational('new_ride_request', {
      ...trip, pasajero_nombre: 'Pedido telefónico', chofer_destinado_id: trip.oferta_chofer_id,
    });
  }

  app.get('/api/viajes/telefonicos', async (_req, res) => {
    if (!await ready()) return res.status(503).json({ success: false, error: 'Despacho telefónico pendiente de activación' });
    const { rows } = await db.query(
      `SELECT v.id, v.estado, v.origen_direccion, v.destino_direccion, v.chofer_id,
              v.origen_lat, v.origen_lng, v.destino_lat, v.destino_lng,
              v.oferta_chofer_id, v.oferta_vence_en,
              (v.estado = 'solicitado' AND v.oferta_vence_en > now() AND v.oferta_chofer_id IS NOT NULL) AS oferta_vigente,
              c.numero_movil
       FROM despacho_telefonico p JOIN viajes v ON v.id = p.viaje_id
       LEFT JOIN choferes c ON c.id = coalesce(v.chofer_id, v.oferta_chofer_id)
       WHERE v.estado IN ('solicitado','en_camino','en_viaje','en_curso')
       ORDER BY v.created_at DESC, v.id DESC`
    );
    res.json({ success: true, viajes: rows });
  });

  app.post('/api/viajes/telefonicos', transactional(async (req, res) => {
    const { solicitud_clave: key, chofer_id: driverId = null } = req.body || {};
    const origin = routePoint(req.body?.origen);
    const destination = routePoint(req.body?.destino);
    const originLabel = req.body?.origen?.direccion;
    const destinationLabel = req.body?.destino?.direccion;
    const validLabel = label => typeof label === 'string' && label.trim() && label.length <= 160;
    if (!validId(key) || (driverId !== null && !validEntityId(driverId)) ||
        !origin || !destination || !validLabel(originLabel) || !validLabel(destinationLabel)) {
      return res.status(400).json({ success: false, error: 'Completá un origen y destino válidos' });
    }
    if (!await ready()) return res.status(503).json({ success: false, error: 'Despacho telefónico pendiente de activación' });
    await db.query('SELECT pg_advisory_xact_lock(hashtext($1)::bigint)', [key]);
    const { rows: [prior] } = await db.query(
      `SELECT v.id FROM despacho_telefonico p JOIN viajes v ON v.id = p.viaje_id
       WHERE p.solicitud_clave = $1 AND p.operador_id = $2`, [key, req.identity.id]
    );
    if (prior) return res.json({ success: true, viaje: prior });
    const coverage = await coverageConfig(db);
    if (!withinCoverage(origin, coverage) || !withinCoverage(destination, coverage)) {
      return res.status(422).json({ success: false, error: 'El origen y el destino deben estar dentro de la cobertura' });
    }
    const driver = await selectDriver(driverId, origin);
    if (!driver) return res.status(409).json({ success: false, error: 'No hay un móvil disponible para esa asignación' });
    const { rows: [trip] } = await db.query(
      `INSERT INTO viajes (origen_lat,origen_lng,destino_lat,destino_lng,origen_direccion,destino_direccion,
         estado,hora_inicio,oferta_chofer_id,oferta_vence_en,metodo_pago)
       VALUES ($1,$2,$3,$4,$5,$6,'solicitado',now(),$7,clock_timestamp()+interval '60 seconds','efectivo') RETURNING *`,
      [origin.lat, origin.lng, destination.lat, destination.lng, originLabel.trim(), destinationLabel.trim(), driver]
    );
    await db.query('INSERT INTO despacho_telefonico(viaje_id,operador_id,solicitud_clave) VALUES($1,$2,$3)',
      [trip.id, req.identity.id, key]);
    await record(trip.id, req.identity.id, driverId === null ? 'oferta_automatica' : 'oferta_manual', driver);
    offer(trip);
    res.status(201).json({ success: true, viaje: { id: trip.id } });
  }, false));

  app.post('/api/viajes/telefonicos/reasignar', transactional(async (req, res) => {
    const { viaje_id: id, chofer_id: driverId = null } = req.body || {};
    if (!validEntityId(id) || (driverId !== null && !validEntityId(driverId))) return res.status(400).json({ success: false });
    if (!await ready()) return res.status(503).json({ success: false, error: 'Despacho telefónico pendiente de activación' });
    const { rows: [trip] } = await db.query(
      `SELECT v.* FROM viajes v JOIN despacho_telefonico p ON p.viaje_id = v.id
       WHERE v.id=$1 AND v.estado='solicitado' AND (v.oferta_chofer_id IS NULL OR v.oferta_vence_en <= clock_timestamp())
       FOR UPDATE OF v`, [id]
    );
    if (!trip) return res.status(409).json({ success: false, error: 'El pedido tiene una oferta vigente o ya se asignó' });
    const driver = await selectDriver(driverId, { lat: trip.origen_lat, lng: trip.origen_lng }, id);
    if (!driver) return res.status(409).json({ success: false, error: 'No hay un móvil disponible para esa asignación' });
    const { rows: [updated] } = await db.query(
      `UPDATE viajes SET oferta_chofer_id=$2,oferta_vence_en=clock_timestamp()+interval '60 seconds'
       WHERE id=$1 RETURNING *`, [id, driver]
    );
    await record(id, req.identity.id, 'reasignacion', driver);
    offer(updated);
    res.json({ success: true, viaje: { id } });
  }, false));

  return { ready, record };
}

module.exports = { installPhoneDispatch };
