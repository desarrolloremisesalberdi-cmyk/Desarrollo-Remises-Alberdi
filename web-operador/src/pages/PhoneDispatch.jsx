import { useEffect, useRef, useState } from 'react';
import { API_URL } from '../config';
import { apiFetch } from '../session';

const endpoint = API_URL + '/api/viajes/telefonicos';

async function request(url, options) {
  const response = await apiFetch(url, options);
  const data = await response.json();
  if (!response.ok || data.success === false) throw new Error(data.error || 'No se pudo completar la operación');
  return data;
}

async function locate(address) {
  const params = new URLSearchParams({ address });
  const { results } = await request(API_URL + '/api/maps/geocode/json?' + params);
  const exact = results?.find(item => item.formatted_address.toLowerCase() === address.toLowerCase());
  const match = exact ?? (results?.length === 1 ? results[0] : null);
  if (!match) throw new Error('Indicá calle, altura y localidad para «' + address + '».');
  return { ...match.geometry.location, direccion: match.formatted_address };
}

export default function PhoneDispatch({ drivers }) {
  const [open, setOpen] = useState(false);
  const [trips, setTrips] = useState([]);
  const [driverId, setDriverId] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const requestKey = useRef(null);

  useEffect(() => {
    if (!open) return;
    const abort = new AbortController();
    const refresh = () => request(endpoint, { signal: abort.signal })
      .then(data => setTrips(data.viajes))
      .catch(problem => { if (!abort.signal.aborted) setError(problem.message); });
    void refresh();
    const interval = setInterval(refresh, 5000);
    return () => { clearInterval(interval); abort.abort(); };
  }, [open]);

  const perform = async operation => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await operation();
      setTrips((await request(endpoint)).viajes);
    } catch (problem) {
      setError(problem.message);
    } finally {
      setBusy(false);
    }
  };

  const post = (url, body) => request(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });

  function create(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    void perform(async () => {
      const [origen, destino] = await Promise.all([locate(fields.get('origen').trim()), locate(fields.get('destino').trim())]);
      requestKey.current ??= crypto.randomUUID();
      const { viaje } = await post(endpoint, { origen, destino, chofer_id: driverId || null, solicitud_clave: requestKey.current });
      requestKey.current = null;
      form.reset();
      setMessage('Pedido ' + viaje.id + ' registrado.');
    });
  }

  function close(event, tripId) {
    event.preventDefault();
    const amount = new FormData(event.currentTarget).get('importe');
    void perform(async () => {
      await post(API_URL + '/api/viajes/force-close', { viaje_id: tripId, monto_manual: Number(amount) });
      setMessage('Viaje cerrado.');
    });
  }

  return (
    <section>
      <button type="button" className="btn" aria-expanded={open} onClick={() => setOpen(value => !value)}>
        Pedidos telefónicos
      </button>
      {open && (
        <>
          <label>Móvil para asignar{' '}
            <select value={driverId} onChange={event => setDriverId(event.target.value)}>
              <option value="">Automático</option>
              {drivers.filter(driver => driver.isOnline && driver.estado === 'libre').map(driver => (
                <option key={driver.chofer_id} value={driver.chofer_id}>Móvil {driver.movil} · {driver.nombre}</option>
              ))}
            </select>
          </label>
          <form onSubmit={create}>
            <label>Origen <input name="origen" required maxLength={160} /></label>
            <label>Destino <input name="destino" required maxLength={160} /></label>
            <button className="btn" disabled={busy}>Registrar y ofrecer</button>
          </form>
          {error && <p role="alert">{error}</p>}
          {message && <p role="status">{message}</p>}
          <ul>
            {trips.map(trip => (
              <li key={trip.id}>
                <p>{trip.origen_direccion} → {trip.destino_direccion} · {trip.estado.replaceAll('_', ' ')}
                  {trip.numero_movil ? ' · Móvil ' + trip.numero_movil : ''}</p>
                {trip.estado === 'solicitado' ? (
                  <>
                    {trip.oferta_vigente ? <small>Oferta vigente</small> : (
                      <button type="button" className="btn" disabled={busy} onClick={() => void perform(async () => {
                        await post(endpoint + '/reasignar', { viaje_id: trip.id, chofer_id: driverId || null });
                        setMessage('Oferta reenviada.');
                      })}>Reasignar</button>
                    )}
                    <button type="button" className="btn" disabled={busy} onClick={() => void perform(async () => {
                      await post(API_URL + '/api/viajes/cancel', { viaje_id: trip.id });
                      setMessage('Pedido cancelado.');
                    })}>Cancelar pedido</button>
                  </>
                ) : (
                  <form onSubmit={event => close(event, trip.id)}>
                    <label>Importe real <input name="importe" type="number" min="0" step="0.01" required /></label>
                    <button className="btn" disabled={busy}>Cerrar viaje</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
