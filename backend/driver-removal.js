function createDriverRemoval({ db, transactional, afterCommit, disconnect }) {
  return transactional(async (req, res) => {
    const id = req.params.id;
    const driver = await db.query('SELECT id FROM choferes WHERE id = $1 FOR UPDATE', [id]);
    if (!driver.rowCount) return res.status(404).json({ success: false, error: 'Chofer no encontrado' });

    const pending = await db.query(
      `SELECT 1 FROM viajes
       WHERE (chofer_id = $1 AND estado IN ('solicitado','en_camino','en_viaje','en_curso'))
          OR (oferta_chofer_id = $1 AND estado = 'solicitado' AND oferta_vence_en > clock_timestamp())
       LIMIT 1`, [id]);
    if (pending.rowCount) {
      return res.status(409).json({ success: false, error: 'El chofer tiene un viaje activo o una oferta vigente.' });
    }

    await db.query(
      `UPDATE viajes SET chofer_id = CASE WHEN chofer_id = $1 THEN NULL ELSE chofer_id END,
                          oferta_chofer_id = CASE WHEN oferta_chofer_id = $1 THEN NULL ELSE oferta_chofer_id END
       WHERE chofer_id = $1 OR oferta_chofer_id = $1`, [id]);
    await db.query('DELETE FROM dispositivos_push WHERE sesion_digest IN (SELECT token_digest FROM sesiones WHERE chofer_id = $1)', [id]);
    const sessions = await db.query('DELETE FROM sesiones WHERE chofer_id = $1 RETURNING token_digest', [id]);
    await db.query('DELETE FROM choferes WHERE id = $1', [id]);
    afterCommit(() => disconnect(driver.rows[0].id, sessions.rows));
    res.json({ success: true });
  }, false);
}

module.exports = { createDriverRemoval };
