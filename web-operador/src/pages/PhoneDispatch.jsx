import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Calculator, Car, PhoneCall, RefreshCw } from 'lucide-react';
import { API_URL } from '../config';
import { apiFetch } from '../session';

const endpoint = API_URL + '/api/viajes/telefonicos';
const estimateEndpoint = API_URL + '/api/viajes/estimacion';

const bandLabels = {
  diurna: 'Diurna',
  nocturna: 'Nocturna / Domingo',
  jubilados: 'Jubilados',
  fijo: 'Destino fijo',
};

async function request(url, options) {
  const response = await apiFetch(url, options);
  const data = await response.json();
  if (!response.ok || data.success === false) throw new Error(data.error || 'No se pudo completar la operación');
  return data;
}

const emptyAddress = { text: '', placeId: null, coords: null };

async function locate({ text, placeId, coords }) {
  if (coords && Number.isFinite(coords.lat) && Number.isFinite(coords.lng)) {
    return { lat: coords.lat, lng: coords.lng, direccion: text.trim() };
  }
  if (placeId) {
    const params = new URLSearchParams({ placeid: placeId });
    const { result } = await request(API_URL + '/api/maps/place/details/json?' + params);
    if (!result?.geometry?.location) throw new Error('Volvé a seleccionar la dirección sugerida.');
    return { ...result.geometry.location, direccion: result.formatted_address };
  }
  const address = text.trim();
  const params = new URLSearchParams({ address });
  const { results } = await request(API_URL + '/api/maps/geocode/json?' + params);
  const exact = results?.find(item => item.formatted_address.toLowerCase() === address.toLowerCase());
  const match = exact ?? (results?.length === 1 ? results[0] : null);
  if (!match) throw new Error('Indicá calle, altura y localidad para «' + address + '».');
  return { ...match.geometry.location, direccion: match.formatted_address };
}

function AddressField({ label, hint, address, onChange }) {
  const id = useId();
  const query = address.text.trim();
  const [focused, setFocused] = useState(false);
  const [search, setSearch] = useState(null);
  const [active, setActive] = useState(-1);
  const canSearch = focused && !address.placeId && !address.coords && query.length >= 3;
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
    onChange({ text: option.description, placeId: option.place_id, coords: null });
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
          onChange({ text: event.target.value, placeId: null, coords: null });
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

export default function PhoneDispatch({ drivers: externalDrivers }) {
  const [loadedDrivers, setLoadedDrivers] = useState([]);
  const [trips, setTrips] = useState([]);
  const [fixedDestinations, setFixedDestinations] = useState([]);
  const [driverId, setDriverId] = useState('');
  const [origin, setOrigin] = useState(emptyAddress);
  const [destination, setDestination] = useState(emptyAddress);
  const [fixedDestinationId, setFixedDestinationId] = useState('');
  const [waitingMinutes, setWaitingMinutes] = useState('0');
  const [isRetired, setIsRetired] = useState(false);
  const [quote, setQuote] = useState(null);
  const [quoteError, setQuoteError] = useState('');
  const [quoting, setQuoting] = useState(false);
  const [tripQuotes, setTripQuotes] = useState({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const requestKey = useRef(null);

  const drivers = externalDrivers ?? loadedDrivers;

  // Cargar móviles disponibles y destinos fijos en la vista independiente
  useEffect(() => {
    if (externalDrivers) return;
    const abort = new AbortController();
    const loadDrivers = () => request(API_URL + '/api/choferes', { signal: abort.signal })
      .then(data => {
        if (!abort.signal.aborted && Array.isArray(data.choferes)) {
          setLoadedDrivers(data.choferes.map(ch => ({
            chofer_id: ch.id,
            movil: ch.numero_movil,
            nombre: `${ch.nombre || ''} ${ch.apellido || ''}`.trim(),
            isOnline: Boolean(ch.is_online),
            estado: ch.estado || (ch.is_online ? 'libre' : 'inactivo'),
          })));
        }
      })
      .catch(() => {});
    void loadDrivers();
    const interval = setInterval(loadDrivers, 10000);
    return () => { clearInterval(interval); abort.abort(); };
  }, [externalDrivers]);

  useEffect(() => {
    const abort = new AbortController();
    request(API_URL + '/api/destinos_fijos', { signal: abort.signal })
      .then(data => {
        if (!abort.signal.aborted && Array.isArray(data.destinos)) {
          setFixedDestinations(data.destinos);
        }
      })
      .catch(() => {});
    return () => abort.abort();
  }, []);

  useEffect(() => {
    const abort = new AbortController();
    const refresh = () => request(endpoint, { signal: abort.signal })
      .then(data => {
        if (!abort.signal.aborted) setTrips(data.viajes ?? []);
      })
      .catch(problem => { if (!abort.signal.aborted) setError(problem.message); });
    void refresh();
    const interval = setInterval(refresh, 5000);
    return () => { clearInterval(interval); abort.abort(); };
  }, []);

  const freeDrivers = useMemo(
    () => [...drivers]
      .filter(driver => driver.isOnline && driver.estado === 'libre')
      .sort((a, b) => Number(a.movil || 0) - Number(b.movil || 0)),
    [drivers]
  );

  const verifiedFixedDestinations = useMemo(
    () => fixedDestinations.filter(item =>
      item.lat != null && item.lng != null &&
      Number.isFinite(Number(item.lat)) && Number.isFinite(Number(item.lng))
    ),
    [fixedDestinations]
  );

  // Recalcular automáticamente usando el mismo endpoint /api/viajes/estimacion que Chofer y Pasajero
  // cuando tanto origen como destino fueron seleccionados (placeId o destino fijo verificado)
  useEffect(() => {
    const originReady = Boolean(origin.placeId || origin.coords);
    const destReady = Boolean(destination.placeId || destination.coords);
    if (!originReady || !destReady) {
      setQuote(null);
      setQuoteError('');
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setQuoting(true);
      setQuoteError('');
      try {
        const [origenLoc, destinoLoc] = await Promise.all([locate(origin), locate(destination)]);
        if (controller.signal.aborted) return;
        const espera = Math.max(0, Math.min(1440, Number(waitingMinutes) || 0));
        const body = {
          origen: { lat: origenLoc.lat, lng: origenLoc.lng },
          destino: { lat: destinoLoc.lat, lng: destinoLoc.lng },
          espera_minutos: espera,
          es_jubilado: isRetired,
          solo_simular: true,
          ...(fixedDestinationId ? { destino_fijo_id: Number(fixedDestinationId) } : {}),
        };
        const data = await request(estimateEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
        if (!controller.signal.aborted) setQuote(data);
      } catch (problem) {
        if (!controller.signal.aborted) {
          setQuote(null);
          setQuoteError(problem.message);
        }
      } finally {
        if (!controller.signal.aborted) setQuoting(false);
      }
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [origin, destination, fixedDestinationId, waitingMinutes, isRetired]);

  const post = (url, body) => request(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });

  const perform = async operation => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await operation();
      setTrips((await request(endpoint)).viajes ?? []);
    } catch (problem) {
      setError(problem.message);
    } finally {
      setBusy(false);
    }
  };

  async function calculateQuoteManual() {
    if (!origin.text.trim() || !destination.text.trim()) {
      setQuoteError('Completá origen y destino para calcular el costo estimado.');
      return;
    }
    setQuoting(true);
    setQuoteError('');
    try {
      const [origenLoc, destinoLoc] = await Promise.all([locate(origin), locate(destination)]);
      const espera = Math.max(0, Math.min(1440, Number(waitingMinutes) || 0));
      const data = await post(estimateEndpoint, {
        origen: { lat: origenLoc.lat, lng: origenLoc.lng },
        destino: { lat: destinoLoc.lat, lng: destinoLoc.lng },
        espera_minutos: espera,
        es_jubilado: isRetired,
        solo_simular: true,
        ...(fixedDestinationId ? { destino_fijo_id: Number(fixedDestinationId) } : {}),
      });
      setQuote(data);
    } catch (problem) {
      setQuote(null);
      setQuoteError(problem.message);
    } finally {
      setQuoting(false);
    }
  }

  async function calculateTripQuote(trip) {
    if (trip.origen_lat == null || trip.origen_lng == null || trip.destino_lat == null || trip.destino_lng == null) return;
    setTripQuotes(prev => ({ ...prev, [trip.id]: { loading: true } }));
    try {
      const data = await post(estimateEndpoint, {
        origen: { lat: Number(trip.origen_lat), lng: Number(trip.origen_lng) },
        destino: { lat: Number(trip.destino_lat), lng: Number(trip.destino_lng) },
        solo_simular: true,
      });
      setTripQuotes(prev => ({ ...prev, [trip.id]: { loading: false, data } }));
    } catch (problem) {
      setTripQuotes(prev => ({ ...prev, [trip.id]: { loading: false, error: problem.message } }));
    }
  }

  function handleFixedDestinationChange(value) {
    setFixedDestinationId(value);
    if (!value) return;
    const found = verifiedFixedDestinations.find(item => String(item.id) === String(value));
    if (found) {
      setDestination({
        text: found.nombre_destino,
        placeId: null,
        coords: { lat: Number(found.lat), lng: Number(found.lng) },
      });
    }
  }

  function create(event) {
    event.preventDefault();
    void perform(async () => {
      const [origen, destino] = await Promise.all([locate(origin), locate(destination)]);
      requestKey.current ??= crypto.randomUUID();
      const { viaje } = await post(endpoint, { origen, destino, chofer_id: driverId || null, solicitud_clave: requestKey.current });
      requestKey.current = null;
      setOrigin(emptyAddress);
      setDestination(emptyAddress);
      setFixedDestinationId('');
      setWaitingMinutes('0');
      setIsRetired(false);
      setQuote(null);
      setQuoteError('');
      setMessage('Pedido #' + viaje.id + ' registrado y ofrecido (0% comisión de app).');
    });
  }

  function close(event, tripId) {
    event.preventDefault();
    const amount = new FormData(event.currentTarget).get('importe');
    void perform(async () => {
      await post(API_URL + '/api/viajes/force-close', { viaje_id: tripId, monto_manual: Number(amount) });
      setMessage('Viaje telefónico #' + tripId + ' cerrado sin comisión de app (0%).');
    });
  }

  return (
    <div className="page-container">
      <header className="page-header" style={{ marginBottom: '18px' }}>
        <div>
          <h1 style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <PhoneCall size={26} color="#3b82f6" /> Pedidos Telefónicos
          </h1>
          <p style={{ color: '#94a3b8', fontSize: '13px', marginTop: '4px' }}>
            Despacho desde base (0% comisión de app) · Calculador de tarifa unificado con App Chofer y Pasajero
          </p>
        </div>
        <div className="phone-dispatch__badge">
          <Car size={15} /> {freeDrivers.length} {freeDrivers.length === 1 ? 'móvil libre' : 'móviles libres'}
        </div>
      </header>

      <section className="phone-dispatch phone-dispatch--page">
        <div className="phone-dispatch__panel">
          <h2>Nuevo pedido telefónico y calculador de tarifa</h2>
          <form className="phone-dispatch__form" onSubmit={create}>
            <AddressField
              label="Origen"
              hint="Calle y altura de partida (Casilda)"
              address={origin}
              onChange={setOrigin}
            />
            <AddressField
              label="Destino"
              hint="Calle y altura de llegada"
              address={destination}
              onChange={next => {
                setFixedDestinationId('');
                setDestination(next);
              }}
            />
            <label className="phone-dispatch__field">
              Móvil para asignar
              <select value={driverId} onChange={event => setDriverId(event.target.value)}>
                <option value="">Automático (más cercano libre)</option>
                {freeDrivers.map(driver => (
                  <option key={driver.chofer_id} value={driver.chofer_id}>
                    Móvil #{driver.movil} · {driver.nombre}
                  </option>
                ))}
              </select>
            </label>
            <div className="phone-dispatch__options">
              <label className="phone-dispatch__field">
                Espera estimada (min)
                <input
                  type="number"
                  min="0"
                  max="1440"
                  step="1"
                  value={waitingMinutes}
                  onChange={event => setWaitingMinutes(event.target.value)}
                />
              </label>
              {verifiedFixedDestinations.length > 0 && (
                <label className="phone-dispatch__field">
                  Destino fijo (opcional)
                  <select value={fixedDestinationId} onChange={event => handleFixedDestinationChange(event.target.value)}>
                    <option value="">Tarifa por recorrido</option>
                    {verifiedFixedDestinations.map(item => (
                      <option key={item.id} value={item.id}>
                        {item.nombre_destino} (${Number(item.precio_fijo).toLocaleString('es-AR')})
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="phone-dispatch__checkbox">
                <input
                  type="checkbox"
                  checked={isRetired}
                  onChange={event => setIsRetired(event.target.checked)}
                />
                <span>Tarifa jubilado</span>
              </label>
            </div>

            <div className="phone-dispatch__actions">
              <button
                type="button"
                className="btn phone-dispatch__calc-btn"
                onClick={calculateQuoteManual}
                disabled={quoting || busy}
              >
                <Calculator size={16} /> {quoting ? 'Calculando…' : 'Calcular costo estimado'}
              </button>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                Registrar y ofrecer
              </button>
            </div>
          </form>

          {/* Resultado del Calculador de Tarifa Unificado */}
          {quoting && (
            <div className="phone-dispatch__quote phone-dispatch__quote--loading" role="status">
              Calculando ruta por calles y tarifa vigente…
            </div>
          )}
          {!quoting && quoteError && (
            <p className="phone-dispatch__error" role="alert">{quoteError}</p>
          )}
          {!quoting && quote?.estimacion && (
            <div className="phone-dispatch__quote" role="status">
              <div className="phone-dispatch__quote-main">
                <div>
                  <span className="phone-dispatch__quote-label">Costo estimado (misma tarifa que App Chofer y Pasajero)</span>
                  <strong className="phone-dispatch__quote-price">
                    ${Number(quote.estimacion.amount).toLocaleString('es-AR')} ARS
                  </strong>
                </div>
                <span className="phone-dispatch__zero-commission">0% comisión app</span>
              </div>
              <div className="phone-dispatch__quote-meta">
                <span>
                  {quote.ruta?.simulated ? 'Ruta simulada · ' : ''}
                  {(Number(quote.ruta?.distanceMeters || 0) / 1000).toFixed(1)} km por calles
                </span>
                <span>~{Math.ceil(Number(quote.ruta?.durationSeconds || 0) / 60)} min</span>
                <span>Tarifa: {bandLabels[quote.estimacion.band] || quote.estimacion.band}</span>
                {quote.estimacion.interurban && <span>Interurbano</span>}
              </div>
            </div>
          )}

          {error && <p className="phone-dispatch__error" role="alert">{error}</p>}
          {message && <p className="phone-dispatch__success" role="status">{message}</p>}
        </div>

        <div className="phone-dispatch__panel">
          <div className="phone-dispatch__trips-header">
            <h2>Pedidos telefónicos activos ({trips.length})</h2>
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => void perform(async () => {})}
            >
              <RefreshCw size={14} /> Actualizar
            </button>
          </div>

          {trips.length === 0 ? (
            <p style={{ color: '#94a3b8', fontSize: '14px' }}>
              No hay pedidos telefónicos activos en este momento.
            </p>
          ) : (
            <ul className="phone-dispatch__trips">
              {trips.map(trip => {
                const tripQuote = tripQuotes[trip.id];
                return (
                  <li key={trip.id}>
                    <div className="phone-dispatch__trip-top">
                      <p>
                        <strong>#{trip.id}</strong> · {trip.origen_direccion} → {trip.destino_direccion} ·{' '}
                        <span className="status-badge status-pending">{trip.estado.replaceAll('_', ' ')}</span>
                        {trip.numero_movil ? ` · Móvil #${trip.numero_movil}` : ''}
                      </p>
                      {tripQuote?.data?.estimacion ? (
                        <small className="phone-dispatch__trip-estimate">
                          Estimado: ${Number(tripQuote.data.estimacion.amount).toLocaleString('es-AR')} ARS
                          {' '}({(Number(tripQuote.data.ruta?.distanceMeters || 0) / 1000).toFixed(1)} km)
                        </small>
                      ) : tripQuote?.error ? (
                        <small className="phone-dispatch__error">{tripQuote.error}</small>
                      ) : (
                        <button
                          type="button"
                          className="btn"
                          disabled={tripQuote?.loading}
                          onClick={() => void calculateTripQuote(trip)}
                        >
                          <Calculator size={13} /> {tripQuote?.loading ? 'Calculando…' : 'Ver estimado'}
                        </button>
                      )}
                    </div>

                    {trip.estado === 'solicitado' ? (
                      <div className="phone-dispatch__trip-actions">
                        {trip.oferta_vigente ? (
                          <small style={{ color: '#34d399', fontWeight: 600 }}>Oferta vigente</small>
                        ) : (
                          <button type="button" className="btn" disabled={busy} onClick={() => void perform(async () => {
                            await post(endpoint + '/reasignar', { viaje_id: trip.id, chofer_id: driverId || null });
                            setMessage('Oferta reenviada.');
                          })}>Reasignar</button>
                        )}
                        <button type="button" className="btn" disabled={busy} onClick={() => void perform(async () => {
                          await post(API_URL + '/api/viajes/cancel', { viaje_id: trip.id });
                          setMessage('Pedido cancelado.');
                        })}>Cancelar pedido</button>
                      </div>
                    ) : (
                      <form className="phone-dispatch__close-form" onSubmit={event => close(event, trip.id)}>
                        <label>
                          Importe real ($ ARS · 0% comisión)
                          <input
                            name="importe"
                            type="number"
                            min="0"
                            step="0.01"
                            defaultValue={tripQuote?.data?.estimacion?.amount ?? ''}
                            key={`${trip.id}-${tripQuote?.data?.estimacion?.amount ?? 'empty'}`}
                            required
                          />
                        </label>
                        <button className="btn btn-primary" disabled={busy}>Cerrar viaje</button>
                      </form>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
