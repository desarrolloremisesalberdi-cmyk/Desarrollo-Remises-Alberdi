const pool = require('./config/db').createMaintenanceDatabase();

async function run() {
  try {
    await pool.query('ALTER TABLE choferes ADD COLUMN IF NOT EXISTS foto_url TEXT;');
    await pool.query("UPDATE choferes SET foto_url = 'https://i.pravatar.cc/150?u=' || id::text;");
    console.log('Database updated successfully');
  } catch(e) {
    console.error(e);
  } finally {
    process.exit(0);
  }
}
run();
