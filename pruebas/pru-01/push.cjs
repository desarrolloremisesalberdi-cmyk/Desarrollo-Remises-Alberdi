const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createSimulatedPush, createExpoPushProvider } = require('../../backend/push-notifications');

async function main() {
  const tripId = randomUUID();
  const driver = { id: randomUUID(), role: 'chofer', expiresAt: new Date(Date.now() + 60_000) };
  const other = { ...driver, id: randomUUID() };
  const passenger = { ...driver, id: randomUUID(), role: 'pasajero' };
  const device = randomUUID(), otherDevice = randomUUID(), passengerDevice = randomUUID();
  const sessions = new Map([['driver', driver], ['other', other], ['passenger', passenger]]);
  const trip = { estado: 'solicitado', usuario_id: passenger.id, oferta_chofer_id: driver.id, oferta_vence_en: new Date(Date.now() + 30_000) };
  const messages = [];
  let invalidDevice;
  const push = createSimulatedPush({
    db: { async query() { return { rows: [trip] }; } },
    resolveDigest: async digest => sessions.get(digest),
    provider: { async send(target, message) {
      messages.push({ target, message });
      return { invalidDevice: target === invalidDevice };
    } },
  });
  assert.equal(push.register(driver, 'driver', device), true);
  assert.equal(push.register(other, 'other', device), false);
  assert.equal(push.register(other, 'other', otherDevice), true);
  assert.equal(push.register(passenger, 'passenger', passengerDevice), true);
  assert.equal(push.register({ ...driver, role: 'operador' }, 'office', randomUUID()), false);
  await Promise.all([push.notify('new_ride_request', tripId), push.notify('new_ride_request', tripId)]);
  await push.notify('new_ride_request', tripId);
  assert.deepEqual(messages.map(item => item.target), [device]);
  assert.deepEqual(Object.keys(messages[0].message).sort(), ['body', 'event', 'expiresAt', 'title']);
  const validUntil = trip.oferta_vence_en;
  trip.oferta_vence_en = new Date(Date.now() - 100);
  await push.notify('new_ride_request', randomUUID());
  trip.oferta_vence_en = validUntil;
  trip.estado = 'cancelado';
  await push.notify('new_ride_request', randomUUID());
  trip.estado = 'solicitado';
  sessions.delete('driver');
  await push.notify('new_ride_request', randomUUID());
  sessions.set('driver', driver);
  assert.equal(push.unlink(other, 'other', device), false);
  assert.equal(push.unlink(driver, 'driver', device), true);
  await push.notify('new_ride_request', randomUUID());
  assert.equal(messages.length, 1);
  trip.oferta_chofer_id = other.id;
  await push.notify('new_ride_request', randomUUID());
  assert.equal(messages.at(-1).target, otherDevice);
  for (const [event, status] of [['ride_accepted', 'en_camino'], ['driver_arrived', 'en_camino'], ['ride_started', 'en_viaje'], ['ride_finished', 'finalizado'], ['ride_cancelled', 'cancelado']]) {
    trip.estado = status;
    await push.notify(event, tripId);
    assert.equal(messages.at(-1).target, passengerDevice);
    assert.equal(messages.at(-1).message.event, event);
  }
  invalidDevice = passengerDevice;
  await push.notify('ride_cancelled', randomUUID());
  const countAfterInvalid = messages.length;
  await push.notify('ride_cancelled', randomUUID());
  assert.equal(messages.length, countAfterInvalid);
  const expo = createExpoPushProvider('credencial-ficticia');
  const realFetch = globalThis.fetch;
  try {
    let code = 'ok';
    let driverOffer = true;
    globalThis.fetch = async (url, options) => {
      assert.equal(url, 'https://exp.host/--/api/v2/push/send');
      const payload = JSON.parse(options.body);
      assert.deepEqual(payload.data, driverOffer ? { offerId: tripId, expiresAt: validUntil.toISOString() } : {});
      assert.equal(payload.expiration, Math.floor(validUntil.getTime() / 1000));
      assert.equal(payload.channelId, driverOffer ? 'alberdi-ofertas-v1' : 'alberdi-viajes-v1');
      assert.equal(payload.sound, driverOffer ? 'oferta-alberdi.wav' : 'default');
      assert.equal(payload.priority, 'high');
      return { ok: true, json: async () => ({ data: code === 'ok'
        ? { status: 'ok' } : { status: 'error', details: { error: code } } }) };
    };
    const offer = { title: 'Alberdi', body: 'Oferta', event: 'new_ride_request', offerId: tripId, expiresAt: validUntil.toISOString() };
    await expo.send('ExpoPushToken[solo-test]', offer);
    code = 'DeviceNotRegistered';
    assert.deepEqual(await expo.send('ExpoPushToken[solo-test]', offer), { invalidDevice: true });
    code = 'ok';
    driverOffer = false;
    for (const event of ['ride_accepted', 'driver_arrived']) {
      await expo.send('ExpoPushToken[solo-test]', { ...offer, event });
    }
  } finally {
    globalThis.fetch = realFetch;
  }
  console.log('OK push simulado: destinatario, deduplicación, vigencia, anulación, revocación, desvinculación y eventos de pasajero');
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
