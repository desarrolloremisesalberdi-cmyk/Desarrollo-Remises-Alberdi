const operations = new Set(['/geocode/json', '/place/autocomplete/json', '/place/details/json']);
const normalize = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ').trim();
const tokens = value => normalize(value).split(' ').filter(word => word && !['argentina', 'santa', 'fe'].includes(word));
const addressOrder = new Intl.Collator('es-AR', { numeric: true });
const approximateLabel = ' (ubicación aproximada)';

function interpolateAddress(lower, upper, number) {
  const from = Number(lower.number);
  const to = Number(upper.number);
  const block = Math.floor(number / 100);
  if (!lower.casilda || !upper.casilda || !lower.streetKey || lower.streetKey !== upper.streetKey
      || !(from < number && number < to) || from % 2 !== number % 2 || to % 2 !== number % 2
      || Math.floor(from / 100) !== block || Math.floor(to / 100) !== block) return null;

  const { lat, lng } = lower.location;
  const latSpan = upper.location.lat - lat;
  const lngSpan = upper.location.lng - lng;
  const spanMeters = Math.hypot(latSpan, lngSpan * Math.cos(lat * Math.PI / 180)) * 111_320;
  if (spanMeters < 1 || spanMeters > 180) return null;

  const fraction = (number - from) / (to - from);
  return {
    place_id: `estimated-${lower.place_id}-${upper.place_id}-${number}`,
    label: `${lower.name} ${number}, Casilda${approximateLabel}`,
    location: { lat: lat + latSpan * fraction, lng: lng + lngSpan * fraction },
    approximate: true,
  };
}

function createMapsLookup() {
  const data = require('./data/casilda-addresses.json');
  const index = data.map(([name, number, town, lng, lat], i) => ({
    place_id: String(i),
    name,
    streetKey: town ? normalize(name) : '',
    label: [name + (number ? ' ' + number : ''), town].filter(Boolean).join(', '),
    words: tokens([name, number, town].join(' ')),
    nameWords: tokens(name),
    casilda: normalize(town || name) === 'casilda',
    number: normalize(number || ''),
    location: { lat, lng },
  }));
  const casildaStreets = new Map();
  for (const item of index) {
    if (!item.casilda || !item.streetKey || !/^\d{3,5}$/.test(item.number)) continue;
    if (!casildaStreets.has(item.streetKey)) casildaStreets.set(item.streetKey, []);
    casildaStreets.get(item.streetKey).push(item);
  }
  function estimate(number, streetWords, autocomplete) {
    if (!/^\d{3,5}$/.test(number || '') || !streetWords.length) return null;
    const streets = [...casildaStreets.values()].filter(([street]) => streetWords.every(word =>
      street.nameWords.some(candidate => autocomplete ? candidate.startsWith(word) : candidate === word)));
    if (streets.length !== 1) return null;

    const height = Number(number);
    let lower;
    let upper;
    for (const item of streets[0]) {
      const current = Number(item.number);
      if (current % 2 !== height % 2) continue;
      if (current < height && (!lower || current > Number(lower.number))) lower = item;
      if (current > height && (!upper || current < Number(upper.number))) upper = item;
    }
    return lower && upper ? interpolateAddress(lower, upper, height) : null;
  }

  const details = item => ({
    place_id: item.place_id,
    name: item.label,
    formatted_address: item.label,
    geometry: { location: item.location, ...(item.approximate && { location_type: 'RANGE_INTERPOLATED' }) },
  });

  return (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (req.method !== 'GET' || !operations.has(req.path)) {
      return res.status(404).json({ status: 'INVALID_REQUEST' });
    }
    if (!req.identity?.id) return res.status(401).json({ status: 'REQUEST_DENIED' });

    if (req.path === '/place/details/json') {
      const id = req.query.placeid;
      const estimated = typeof id === 'string' && /^estimated-(\d{1,8})-(\d{1,8})-(\d{3,5})$/.exec(id);
      const lower = estimated && index[Number(estimated[1])];
      const upper = estimated && index[Number(estimated[2])];
      const item = estimated
        ? lower && upper && interpolateAddress(lower, upper, Number(estimated[3]))
        : typeof id === 'string' && /^(0|[1-9][0-9]{0,7})$/.test(id) && index[Number(id)];
      return res.json(item ? { status: 'OK', result: details(item) } : { status: 'NOT_FOUND' });
    }

    const autocomplete = req.path === '/place/autocomplete/json';
    const text = autocomplete ? req.query.input : req.query.address;
    if (typeof text !== 'string' || text.length > 160) {
      return res.status(400).json({ status: 'INVALID_REQUEST' });
    }

    const words = tokens(text.trim().toLowerCase().endsWith(approximateLabel)
      ? text.trim().slice(0, -approximateLabel.length) : text);
    const numberIndex = words.findIndex((word, i) => /^\d+[a-z]?$/.test(word) && words[i + 1] !== 'de');
    const number = words[numberIndex];
    const matches = [];
    if (words.length && words.length <= 12 && normalize(text).length >= 3) {
      for (const item of index) {
        const exactNumber = Boolean(number && item.number === number);
        if (number && !exactNumber && !(autocomplete && (
          item.number.startsWith(number) || (!item.number && item.nameWords.includes(number))
        ))) continue;
        if (!number && item.number) continue;
        if (!words.every(word => item.words.some(candidate => autocomplete ? candidate.startsWith(word) : candidate === word))) continue;
        const nameMatches = words.filter(word => item.nameWords.includes(word)).length;
        matches.push({ item, exactNumber, nameMatches });
      }
    }
    matches.sort((a, b) => Number(b.item.casilda) - Number(a.item.casilda)
      || (autocomplete
        ? Number(b.exactNumber) - Number(a.exactNumber)
          || b.nameMatches - a.nameMatches
          || addressOrder.compare(a.item.label, b.item.label)
        : a.item.label.length - b.item.label.length));
    const top = matches.slice(0, 6).map(({ item }) => item);
    if (words.length <= 12 && !matches.some(({ item }) => item.casilda && item.number)) {
      const streetWords = words.filter((word, i) => i !== numberIndex && word !== 'casilda');
      const approximate = estimate(number, streetWords, autocomplete);
      if (approximate) {
        top.unshift(approximate);
        if (top.length > 6) top.pop();
      }
    }
    const status = top.length ? 'OK' : 'ZERO_RESULTS';
    if (!autocomplete) return res.json({ status, results: top.map(details) });
    return res.json({ status, predictions: top.map(item => ({
      place_id: item.place_id,
      description: item.label,
      structured_formatting: { main_text: item.label },
    })) });
  };
}

module.exports = { createMapsLookup };
