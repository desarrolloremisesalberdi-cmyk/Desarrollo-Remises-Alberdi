const assert = require('node:assert/strict');
const fs = require('node:fs');
const { parseEnv } = require('node:util');

async function main() {
  const settings = parseEnv(fs.readFileSync('backend/.env', 'utf8'));
  const target = new URL(settings.DATABASE_URL);
  assert.equal(settings.ALBERDI_ENV, 'test');
  assert.equal(settings.ALBERDI_ALLOW_PRODUCTION, 'false');
  assert.equal(target.host, '127.0.0.1:55432');
  assert.equal(target.pathname, '/alberdi_pruebas');
  const fixture = JSON.parse(fs.readFileSync('.env.pg-local/browser-007-fixture.json', 'utf8'));
  const [email, password] = fixture.operator;
  let token;
  async function call(path, payload) {
    const response = await fetch('http://127.0.0.1:3000' + path, {
      method: payload ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(5000),
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
      body: payload ? JSON.stringify(payload) : undefined,
    });
    assert.ok(response.ok, path + ' HTTP ' + response.status);
    return response.json();
  }
  const auth = await call('/api/seguridad/sesion', { tipo: 'operador', identificador: email, clave: password });
  token = auth.session.token;
  const name = 'Soluciones Casilda';
  const text = 'Diseño de Sistemas y Páginas Web a Medida';
  const lists = await call('/api/publicidad/gestion');
  const prior = lists.advertisers.find(item => item.nombre_comercial === name);
  const { advertiser } = await call('/api/publicidad/anunciantes', { id: prior?.id, name, active: true });
  const priorCampaign = lists.campaigns.find(item => item.anunciante_id === advertiser.id && item.texto === text);
  const { campaign } = await call('/api/publicidad/campanas', {
    id: priorCampaign?.id, advertiserId: advertiser.id, text, priority: 1000, rotationSeconds: 60,
    active: true, audience: 'ambas', startsAt: priorCampaign?.inicia_en || new Date().toISOString(), endsAt: null,
    ...(lists.websiteSupported && { website: 'https://www.solucionescasilda.com.ar' }),
  });
  assert.equal(campaign.publico, 'ambas');
  assert.equal(campaign.activo, true);
  assert.equal(campaign.prioridad, 1000);
  assert.ok(campaign.termina_en === null || campaign.termina_en === 'infinity');
  if (lists.websiteSupported) assert.equal(campaign.sitio_web, 'https://www.solucionescasilda.com.ar/');
  const [passengerEmail, passengerPassword] = fixture.passenger;
  token = (await call('/api/users/login', { dni_o_email: passengerEmail, clave: passengerPassword })).session.token;
  const visible = (await call('/api/publicidad/actual')).advertisement;
  assert.equal(visible?.text, text);
  if (lists.websiteSupported) assert.equal(visible.website, campaign.sitio_web);
  const [driverDni, driverPassword] = fixture.driver;
  token = (await call('/api/choferes/login', { dni: driverDni, clave: driverPassword })).session.token;
  assert.equal((await call('/api/publicidad/actual')).advertisement, null);
  console.log('OK Soluciones Casilda: ambas aplicaciones, activa, prioridad 1000 y sin vencimiento; sitio web ' +
    (campaign.sitio_web ? 'registrado' : 'pendiente de la 013'));
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
