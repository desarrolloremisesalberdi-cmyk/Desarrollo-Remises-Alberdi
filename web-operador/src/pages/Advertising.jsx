import React, { useEffect, useState } from 'react';
import { API_URL } from '../config';
import { apiFetch } from '../session';

const advertiserInitial = { name: '', active: true };
const campaignInitial = { advertiserId: '', text: '', startsAt: '', endsAt: '', active: false, priority: 0, rotationSeconds: 60, audience: 'ambas' };
const localDate = value => {
  const date = new Date(value);
  return new Date(+date - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

export default function Advertising() {
  const [lists, setLists] = useState({ advertisers: [], campaigns: [] });
  const [advertiser, setAdvertiser] = useState(advertiserInitial);
  const [campaign, setCampaign] = useState(campaignInitial);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    setPreview(null);
    if (campaign.id) {
      apiFetch(API_URL + '/api/publicidad/imagen/' + campaign.id, { signal: controller.signal })
        .then(response => response.ok ? response.json() : null)
        .then(data => { if (!controller.signal.aborted) setPreview(data?.image || null); })
        .catch(() => {});
    }
    return () => controller.abort();
  }, [campaign.id]);

  async function refresh() {
    const response = await apiFetch(API_URL + '/api/publicidad/gestion');
    if (!response.ok) throw new Error('No se pudo cargar la publicidad.');
    setLists(await response.json());
  }
  useEffect(() => { refresh().catch(error => setMessage(error.message)); }, []);

  async function save(event, path, value, clear) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      const response = await apiFetch(API_URL + '/api/publicidad/' + path, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'No se pudo guardar.');
      clear();
      await refresh();
      setMessage('Cambios guardados.');
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  function upload(event) {
    const file = event.target.files[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 1024 * 1024) {
      setMessage('Elegí una imagen PNG, JPEG o WebP de hasta 1 MiB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setCampaign(previous => ({ ...previous, image: reader.result }));
    reader.readAsDataURL(file);
  }

  const field = (key, value) => setCampaign(previous => ({ ...previous, [key]: value }));
  const now = Date.now();
  return (
    <section>
      <h1>Publicidad</h1>
      {message && <p role="status">{message}</p>}
      <form className="card" onSubmit={event => save(event, 'anunciantes', advertiser, () => setAdvertiser(advertiserInitial))}>
        <h2>{advertiser.id ? 'Editar anunciante' : 'Nuevo anunciante'}</h2>
        <label>Nombre comercial <input required maxLength={120} value={advertiser.name} onChange={e => setAdvertiser({ ...advertiser, name: e.target.value })} /></label>
        <label><input type="checkbox" checked={advertiser.active} onChange={e => setAdvertiser({ ...advertiser, active: e.target.checked })} /> Activo</label>
        <button disabled={busy}>Guardar anunciante</button>
      </form>
      <ul>{lists.advertisers.map(row => <li key={row.id}><button type="button" onClick={() => setAdvertiser({ id: row.id, name: row.nombre_comercial, active: row.activo })}>{row.nombre_comercial}</button></li>)}</ul>
      <form className="card" onSubmit={event => save(event, 'campanas', {
        ...campaign, startsAt: new Date(campaign.startsAt).toISOString(),
        endsAt: campaign.endsAt ? new Date(campaign.endsAt).toISOString() : null,
      }, () => setCampaign(campaignInitial))}>
        <h2>{campaign.id ? 'Editar campaña' : 'Nueva campaña'}</h2>
        <label>Anunciante <select required value={campaign.advertiserId} onChange={e => field('advertiserId', e.target.value)}>
          <option value="">Elegir anunciante</option>
          {lists.advertisers.map(row => <option key={row.id} value={row.id}>{row.nombre_comercial}</option>)}
        </select></label>
        <label>Texto <input required maxLength={180} value={campaign.text} onChange={e => field('text', e.target.value)} /></label>
        {lists.websiteSupported && <label>Sitio web <input type="url" maxLength={2048} value={campaign.website || ''} onChange={e => field('website', e.target.value)} /></label>}
        <label>Logo o imagen <input type="file" accept="image/png,image/jpeg,image/webp" onChange={upload} /></label>
        <label>Inicio <input type="datetime-local" required value={campaign.startsAt} onChange={e => field('startsAt', e.target.value)} /></label>
        <label>Finalización (opcional) <input type="datetime-local" value={campaign.endsAt} onChange={e => field('endsAt', e.target.value)} /></label>
        <label>Prioridad <input type="number" min="0" max="1000" required value={campaign.priority} onChange={e => field('priority', Number(e.target.value))} /></label>
        <label>Rotación en segundos <input type="number" min="15" max="3600" required value={campaign.rotationSeconds} onChange={e => field('rotationSeconds', Number(e.target.value))} /></label>
        <label>Aplicación <select value={campaign.audience} onChange={e => field('audience', e.target.value)}>
          <option value="ambas">Ambas</option><option value="chofer">Chofer</option><option value="pasajero">Pasajero</option>
        </select></label>
        <label><input type="checkbox" checked={campaign.active} onChange={e => field('active', e.target.checked)} /> Activa</label>
        <div aria-label="Vista previa de la marquesina">
          {(campaign.image || preview) && <img src={campaign.image || preview} alt="" width="40" height="40" />}
          <p>{campaign.text}</p>
          {campaign.website && <p>{campaign.website}</p>}
        </div>
        <button disabled={busy}>Guardar campaña</button>
      </form>
      <h2>Campañas</h2>
      <ul>{lists.campaigns.map(row => {
        const open = row.termina_en == null || row.termina_en === 'infinity';
        const state = !open && +new Date(row.termina_en) <= now ? 'Finalizada' : !row.activo ? 'Inactiva' : +new Date(row.inicia_en) > now ? 'Futura' : 'Activa';
        return <li key={row.id}><button type="button" onClick={() => setCampaign({
          id: row.id, advertiserId: row.anunciante_id, text: row.texto, startsAt: localDate(row.inicia_en),
          endsAt: open ? '' : localDate(row.termina_en), active: row.activo, priority: row.prioridad,
          rotationSeconds: row.rotacion_segundos, audience: row.publico,
          website: row.sitio_web || '',
        })}>{row.texto} · {state}</button></li>;
      })}</ul>
    </section>
  );
}
