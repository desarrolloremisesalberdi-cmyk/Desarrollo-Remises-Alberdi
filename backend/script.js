const pool = require('./config/db').createMaintenanceDatabase();
pool.query(`SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'usuarios'`).then(res => console.log(res.rows)).catch(console.error).finally(() => pool.end());
