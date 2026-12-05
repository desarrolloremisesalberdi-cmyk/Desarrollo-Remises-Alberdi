const passengerEvents = {
  ride_accepted: ['en_camino', 'Tu solicitud fue aceptada. El chofer está en camino.'],
  driver_arrived: ['en_camino', 'Tu chofer confirmó que llegó al punto de encuentro.'],
  ride_started: ['en_viaje', 'Tu viaje comenzó.'],
  ride_cancelled: ['cancelado', 'Tu viaje fue cancelado.'],
  ride_finished: ['finalizado', 'Tu viaje finalizó.'],
};

function createSimulatedPush({ db, resolveDigest, provider, store, providerName = 'simulado' }) {
  const devices = new Map();
  const sent = new Map();
  const jobs = new Map();

  function register(identity, digest, device) {
    if (!['pasajero', 'chofer'].includes(identity.role) ||
        !digest || !/^[a-f0-9-]{36}$/i.test(device)) return false;
    const previous = devices.get(device);
    if (previous && (previous.id !== identity.id || previous.role !== identity.role)) return false;
    const now = Date.now();
    for (const [key, value] of devices) if (value.expires <= now) devices.delete(key);
    if (!previous && devices.size >= 1000) return false;
    devices.set(device, { id: identity.id, role: identity.role, digest, expires: Date.parse(identity.expiresAt) });
    return true;
  }

  function unlink(identity, digest, device) {
    const current = devices.get(device);
    if (!current || current.digest !== digest || current.id !== identity.id) return false;
    return devices.delete(device);
  }

  async function deliver(event, tripId) {
    const driverOffer = event === 'new_ride_request';
    if (!driverOffer && !Object.hasOwn(passengerEvents, event)) return;
    const { rows: [trip] } = await db.query(
      'SELECT estado, usuario_id, oferta_chofer_id, oferta_vence_en FROM viajes WHERE id = $1', [tripId]);
    if (!trip) return;

    const role = driverOffer ? 'chofer' : 'pasajero';
    const recipient = driverOffer ? trip.oferta_chofer_id : trip.usuario_id;
    const [expected, body] = driverOffer ? ['solicitado', 'Tenés una nueva solicitud. Abrí la app para ver los detalles.'] : passengerEvents[event];
    const expiration = driverOffer ? Date.parse(trip.oferta_vence_en) : Date.now() + 60_000;
    const state = trip.estado === 'en_curso' ? 'en_viaje' : trip.estado;
    if (!recipient || state !== expected || !Number.isFinite(expiration) || expiration <= Date.now()) return;
    for (const [key, until] of sent) if (until <= Date.now()) sent.delete(key);

    const targets = store ? await store.list(role, recipient, providerName) : devices;
    for (const [device, registered] of targets) {
      if (registered.id !== recipient || registered.role !== role) continue;
      const key = event + ':' + tripId + ':' + device;
      if (sent.has(key)) continue;
      const current = await resolveDigest(registered.digest);
      if (!current || current.id !== recipient || current.role !== role || (!store && devices.get(device) !== registered)) continue;
      if (expiration <= Date.now()) continue;
      const payload = { title: 'Radio Taxis Alberdi', body, event, expiresAt: new Date(expiration).toISOString() };
      if (driverOffer && providerName === 'expo') payload.offerId = String(tripId);
      const result = await provider.send(registered.token ?? device, payload);
      if (result?.invalidDevice) {
        if (store) await store.unlink(current, registered.digest, device, providerName);
        else if (devices.get(device) === registered) devices.delete(device);
      }
      sent.set(key, driverOffer ? expiration : Date.now() + 8 * 60 * 60 * 1000);
    }
  }

  function notify(event, tripId) {
    const key = event + ':' + tripId;
    if (!jobs.has(key)) jobs.set(key, deliver(event, tripId).finally(() => jobs.delete(key)));
    return jobs.get(key);
  }

  return { register, unlink, notify };
}

function createExpoPushProvider(accessToken) {
  return {
    async send(token, { title, body, event, expiresAt, offerId }) {
      const offer = event === 'new_ride_request';
      const response = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + accessToken },
        body: JSON.stringify({
          to: token, title, body, priority: 'high',
          expiration: Math.floor(Date.parse(expiresAt) / 1000),
          channelId: offer ? 'alberdi-ofertas-v2' : 'alberdi-viajes-v1',
          sound: offer ? 'oferta_alberdi.wav' : 'default',
          data: offer ? { offerId, expiresAt } : {},
        }),
      });
      if (!response.ok) throw new Error('Entrega push no disponible');
      const { data } = await response.json();
      if (data?.details?.error === 'DeviceNotRegistered') return { invalidDevice: true };
      if (data?.status !== 'ok') throw new Error('Entrega push rechazada');
      return {};
    },
  };
}

module.exports = { createSimulatedPush, createExpoPushProvider };
