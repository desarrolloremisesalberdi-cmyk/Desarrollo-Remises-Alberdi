const fs = require('fs');

const pool = require('./config/db').createMaintenanceDatabase();

async function runSchema() {
  try {
    const schemaSql = fs.readFileSync('schema.sql', 'utf8');
    console.log('Connecting to new DB and creating tables...');
    await pool.query(schemaSql);
    console.log('Tables created successfully!');
  } catch (err) {
    console.error('Error creating tables:', err);
  } finally {
    await pool.end();
  }
}

runSchema();
