const { spawn } = require('node:child_process');
const { setTimeout: pause } = require('node:timers/promises');

async function verifyProductionDatabase() {
  const { loadEnvironment, deployment } = require('./config/environment');
  const env = loadEnvironment();
  const mode = deployment(env);
  if (mode !== 'production') return;
  const { createDatabase } = require('./config/db');
  const pool = createDatabase(env, mode);
  let result;
  try {
    ({ rows: [result] } = await pool.query(
      "SELECT EXISTS(SELECT FROM public.operadores WHERE rol = 'administrador' AND activo) AS ready"
    ));
  } catch (error) {
    const code = /^[A-Z0-9_]{3,48}$/.test(error.code || '') ? error.code : 'SIN_CODIGO';
    throw new Error(`No se pudo comprobar PostgreSQL (${code})`);
  } finally {
    await pool.end();
  }
  if (!result?.ready) throw new Error('No hay administrador habilitado');
}

async function start() {
  await verifyProductionDatabase();
  const origin = 'http://127.0.0.1:5000';
  if (process.env.ALBERDI_OSRM_ORIGIN !== origin) throw new Error('Origen OSRM incorrecto');
  const router = spawn('osrm-routed', [
    '--algorithm', 'mld', '--threads', '1', '--ip', '127.0.0.1', '--verbosity', 'WARNING',
    '/opt/alberdi-routing/casilda-lab.osrm',
  ], { stdio: 'inherit' });
  let stopping = false;
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => {
      stopping = true;
      router.kill(signal);
    });
  }
  router.on('error', () => process.exit(1));
  router.on('exit', () => process.exit(stopping ? 0 : 1));
  const healthUrl = origin + '/route/v1/driving/-61.168,-33.045;-61.155,-33.052?overview=false';
  for (let attempt = 0; attempt < 40; attempt++) {
    try {
      const response = await fetch(healthUrl, { signal: AbortSignal.timeout(1500) });
      if (response.ok && (await response.json()).code === 'Ok') {
        require('./index');
        return;
      }
    } catch {
      // The routing graph is still loading.
    }
    await pause(1000);
  }
  router.kill();
  throw new Error('OSRM no está listo');
}

start().catch(error => {
  console.error(error.message);
  process.exit(1);
});
