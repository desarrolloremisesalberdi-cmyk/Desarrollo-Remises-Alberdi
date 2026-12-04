const { AsyncLocalStorage } = require('node:async_hooks');

function tripTransactions(pool) {
  const local = new AsyncLocalStorage();
  const db = { query: (...args) => (local.getStore()?.client || pool).query(...args) };

  function afterCommit(effect) {
    const active = local.getStore();
    if (active) active.effects.push(effect);
    else effect();
  }

  function transactional(handler, lockTrip = true) {
    return async (req, res) => {
      const client = await pool.connect();
      const json = res.json;
      let payload;
      const effects = [];
      try {
        await client.query('BEGIN');
        res.json = value => { payload = value; return res; };
        await local.run({ client, effects }, async () => {
          if (lockTrip) await db.query('SELECT id FROM viajes WHERE id = $1 FOR UPDATE', [req.body.viaje_id]);
          await handler(req, res);
        });
        const committed = res.statusCode < 400 && payload?.success === true;
        await client.query(committed ? 'COMMIT' : 'ROLLBACK');
        if (committed) for (const effect of effects) effect();
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        res.status(500);
        payload = { success: false, error: 'No se pudo completar la operación del viaje' };
      } finally {
        res.json = json;
        client.release();
      }
      return res.json(payload);
    };
  }
  return { db, transactional, afterCommit };
}

module.exports = { tripTransactions };
