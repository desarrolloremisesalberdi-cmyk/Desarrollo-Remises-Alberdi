import { useEffect, useId, useRef, useState } from 'react';
import { API_URL } from '../config';
import { apiFetch } from '../session';
import { confirmAction, notify } from '../feedback';

const endpoint = API_URL + '/api/viajes/telefonicos';

async function request(url, options) {
  const response = await apiFetch(url, options);
  const data = await response.json();
  if (!response.ok || data.success === false) throw new Error('No se pudo completar la operación.');
  return data;
}

const emptyAddress = { text: '', placeId: null };
class AddressError extends Error {}

async function locate({ text, placeId }) {
  if (placeId) {
    const params = new URLSearchParams({ placeid: placeId });
    const { result } = await request(API_URL + '/api/maps/place/details/json?' + params);
    if (!result?.geometry?.location) throw new AddressError('Volvé a seleccionar la dirección sugerida.');
    return { ...result.geometry.location, direccion: result.formatted_address };
  }
  const address = text.trim();
  const params = new URLSearchParams({ address });
  const { results } = await request(API_URL + '/api/maps/geocode/json?' + params);
  const exact = results?.find(item => item.formatted_address.toLowerCase() === address.toLowerCase());
  const match = exact ?? (results?.length === 1 ? results[0] : null);
  if (!match) throw new AddressError('Indicá calle, altura y localidad para «' + address + '».');
  return { ...match.geometry.location, direccion: match.formatted_address };
}

function AddressField({ label, hint, address, onChange }) {
  const id = useId();
  const query = address.text.trim();
  const [focused, setFocused] = useState(false);
  const [search, setSearch] = useState(null);
  const [active, setActive] = useState(-1);
  const canSearch = focused && !address.placeId && query.length >= 3;
  const options = canSearch && search?.query === query ? search.options : [];
  const listId = id + '-options';

  useEffect(() => {
    if (!canSearch) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ input: query });
        const { predictions } = await request(API_URL + '/api/maps/place/autocomplete/json?' + params, { signal: controller.signal });
        if (!controller.signal.aborted) setSearch({ query, options: predictions ?? [] });
      } catch {
        if (!controller.signal.aborted) setSearch({ query, options: [], failed: true });
      }
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [canSearch, query]);

  function select(option) {
    onChange({ text: option.description, placeId: option.place_id });
    setFocused(false);
    setActive(-1);
  }

  function handleKey(event) {
    if (event.key === 'Escape') {
      setFocused(false);
      setActive(-1);
    } else if (options.length && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
      event.preventDefault();
      const last = options.length - 1;
      setActive(index => event.key === 'ArrowDown' ? (index >= last ? 0 : index + 1) : (index <= 0 ? last : index - 1));
    } else if (event.key === 'Enter' && options[active]) {
      event.preventDefault();
      select(options[active]);
    }
  }

  return (
    <div className="phone-dispatch__field">
      <label htmlFor={id}>{label}</label>
      <input id={id} role="combobox" aria-autocomplete="list" aria-expanded={options.length > 0}
        aria-controls={options.length ? listId : undefined}
        aria-activedescendant={options[active] ? listId + '-' + active : undefined}
        autoComplete="off" placeholder={hint} required maxLength={160} value={address.text}
        onFocus={() => setFocused(true)} onBlur={() => { setFocused(false); setActive(-1); }} onKeyDown={handleKey}
        onChange={event => {
          setActive(-1);
          setFocused(true);
          onChange({ text: event.target.value, placeId: null });
        }} />
      {options.length > 0 && (
        <ul className="phone-dispatch__suggestions" id={listId} role="listbox" aria-label={label}>
          {options.map((option, index) => (
            <li key={option.place_id} id={listId + '-' + index} role="option" aria-selected={active === index}
              onPointerDown={event => event.preventDefault()} onClick={() => select(option)}>{option.description}</li>
          ))}
        </ul>
      )}
      {canSearch && search?.query === query && search.failed && (
        <small role="status">Sugerencias no disponibles. Podés completar la dirección manualmente.</small>
      )}
    </div>
  );
}

export default function PhoneDispatch({ drivers }) {
  const [open, setOpen] = useState(false);
  const [trips, setTrips] = useState([]);
  const [driverId, setDriverId] = useState('');
  const [origin, setOrigin] = useState(emptyAddress);
  const [destination, setDestination] = useState(emptyAddress);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const requestKey = useRef(null);

  useEffect(() => {
    if (!open) return;
    const abort = new AbortController();
    const refresh = () => request(endpoint, { signal: abort.signal })
      .then(data => setTrips(data.viajes))
      .catch(() => { if (!abort.signal.aborted) setError('No se pudo completar la operación.'); });
    void refresh();
    const interval = setInterval(refresh, 5000);
    return () => { clearInterval(interval); abort.abort(); };
  }, [open]);

  const perform = async operation => {
    setBusy(true);
    setError('');
    try {
      await operation();
      setTrips((await request(endpoint)).viajes);
    } catch (problem) {
      if (problem instanceof AddressError) {
        notify('warning', problem.message);
      } else {
        notify('error', 'No se pudo completar la operación.');
      }
    } finally {
      setBusy(false);
    }
  };

  const post = (url, body) => request(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });

  function create(event) {
    event.preventDefault();
    void perform(async () => {
      const [origen, destino] = await Promise.all([locate(origin), locate(destination)]);
      requestKey.current ??= crypto.randomUUID();
      await post(endpoint, { origen, destino, chofer_id: driverId || null, solicitud_clave: requestKey.current });
      requestKey.current = null;
      setOrigin(emptyAddress);
      setDestination(emptyAddress);
      notify('success', 'Pedido registrado.');
    });
  }

  async function close(event, tripId) {
    event.preventDefault();
    const amount = new FormData(event.currentTarget).get('importe');
    if (!await confirmAction('¿Querés cerrar el viaje con el importe ingresado?', 'Cerrar viaje')) return;
    void perform(async () => {
      await post(API_URL + '/api/viajes/force-close', { viaje_id: tripId, monto_manual: Number(amount) });
      notify('success', 'Viaje cerrado.');
    });
  }

  return (
    <section className="phone-dispatch">
      <button type="button" className="btn" aria-expanded={open} onClick={() => setOpen(value => !value)}>
        Pedidos telefónicos
      </button>
      {open && (
        <div className="phone-dispatch__panel">
          <h2>Nuevo pedido telefónico</h2>
          <form className="phone-dispatch__form" onSubmit={create}>
            <AddressField label="Origen" hint="Calle y altura de partida" address={origin} onChange={setOrigin} />
            <AddressField label="Destino" hint="Calle y altura de llegada" address={destination} onChange={setDestination} />
            <label className="phone-dispatch__field">Móvil para asignar
              <select value={driverId} onChange={event => setDriverId(event.target.value)}>
                <option value="">Automático</option>
                {drivers.filter(driver => driver.isOnline && driver.estado === 'libre').map(driver => (
                  <option key={driver.chofer_id} value={driver.chofer_id}>Móvil {driver.movil} · {driver.nombre}</option>
                ))}
              </select>
            </label>
            <button className="btn btn-primary" disabled={busy}>Registrar y ofrecer</button>
          </form>
          {error && <p className="phone-dispatch__error" role="alert">{error}</p>}
          <ul className="phone-dispatch__trips">
            {trips.map(trip => (
              <li key={trip.id}>
                <p>{trip.origen_direccion} → {trip.destino_direccion} · {trip.estado.replaceAll('_', ' ')}
                  {trip.numero_movil ? ' · Móvil ' + trip.numero_movil : ''}</p>
                {trip.estado === 'solicitado' ? (
                  <>
                    {trip.oferta_vigente ? <small>Oferta vigente</small> : (
                      <button type="button" className="btn" disabled={busy} onClick={() => void perform(async () => {
                        await post(endpoint + '/reasignar', { viaje_id: trip.id, chofer_id: driverId || null });
                        notify('success', 'Oferta reenviada.');
                      })}>Reasignar</button>
                    )}
                    <button type="button" className="btn" disabled={busy} onClick={async () => {
                      if (!await confirmAction('¿Querés cancelar este pedido?', 'Cancelar pedido')) return;
                      await perform(async () => {
                        await post(API_URL + '/api/viajes/cancel', { viaje_id: trip.id });
                        notify('success', 'Pedido cancelado.');
                      });
                    }}>Cancelar pedido</button>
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
        </div>
      )}
    </section>
  );
}
