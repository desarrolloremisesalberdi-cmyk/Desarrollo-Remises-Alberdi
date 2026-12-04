const { loadEnvironment, deployment, databaseConfig } = require('./environment');

function createDatabase(env, mode) {
  const options = databaseConfig(env, mode);
  const { Pool } = require('pg');
  return new Pool(options);
}

function createMaintenanceDatabase() {
  const env = loadEnvironment();
  return createDatabase(env, deployment(env, { maintenance: true }));
}

module.exports = { createDatabase, createMaintenanceDatabase };
