const operations = new Set(['/geocode/json', '/place/autocomplete/json', '/place/details/json']);
const normalize = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/([a-z])(\d)/g, '$1 $2').replace(/[^a-z0-9]+/g, ' ').trim();
const words = value => normalize(value).split(' ').filter(Boolean);
const streetTypes = new Set(['calle', 'avenida', 'av', 'avda', 'bulevar', 'boulevard', 'bv', 'bvd', 'blvd']);
const abbreviations = { gral: 'general', pte: 'presidente', pres: 'presidente', dr: 'doctor', sta: 'santa', sto: 'santo' };
const streetWords = value => words(value).filter(word => !streetTypes.has(word))
  .map(word => Object.hasOwn(abbreviations, word) ? abbreviations[word] : word);
const addressOrder = new Intl.Collator('es-AR', { numeric: true });
const approximateLabel = ' (ubicación aproximada)';

function oneEdit(a, b) {
  if (a.length > b.length) return oneEdit(b, a);
  if (b.length - a.length > 1 || a.length < 3 || b.length < 4) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length !== b.length) return a.slice(i) === b.slice(i + 1);
  return i < a.length && (a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2)));
}

function streetScore(query, name) {
  let score = 0;
  let typos = 0;
  for (const word of query) {
    if (name.includes(word)) continue;
    if (word.length >= 2 && name.some(part => part.startsWith(word))) score++;
    else if (typos === 0 && name.some(part => oneEdit(word, part))) { score += 3; typos++; }
    else return Infinity;
  }
  return score;
}

function interpolateAddress(lower, upper, number) {
  const from = Number(lower.number);
  const to = Number(upper.number);
  const block = Math.floor(number / 100);
  if (!lower.streetKey || lower.groupKey !== upper.groupKey || lower.number === '' || upper.number === '' ||
      !(from < number && number < to) || Math.floor(from / 100) !== block || Math.floor(to / 100) !== block) return null;
  const { lat, lng } = lower.location;
  const latSpan = upper.location.lat - lat;
  const lngSpan = upper.location.lng - lng;
  const span = Math.hypot(latSpan, lngSpan * Math.cos(lat * Math.PI / 180)) * 111_320;
  if (span < 1 || span > 150) return null;
  const fraction = (number - from) / (to - from);
  return {
    place_id: `estimated-${lower.place_id}-${upper.place_id}-${number}`,
    label: `${lower.name} ${number}, ${lower.town}${approximateLabel}`,
    location: { lat: lat + latSpan * fraction, lng: lng + lngSpan * fraction },
    accuracy: 'RANGE_INTERPOLATED',
  };
}

function estimate(entries, number) {
  const target = Number(number);
  if (!/^\d{1,5}$/.test(number) || target < 1) return null;
  const block = Math.floor(target / 100);
  const points = entries.filter(item => /^\d{1,5}$/.test(item.number) && Math.floor(Number(item.number) / 100) === block);
  for (const candidates of [points.filter(item => Number(item.number) % 2 === target % 2), points]) {
    const lower = candidates.findLast(item => Number(item.number) < target);
    const upper = candidates.find(item => Number(item.number) > target);
    const result = lower && upper && interpolateAddress(lower, upper, target);
    if (result) return result;
  }
  return null;
}

function createMapsLookup() {
  const data = require('./data/casilda-addresses.json');
  const index = data.map(([name, number, town, lng, lat], i) => ({
    place_id: String(i), name, town,
    streetKey: town ? normalize(name) : '',
    groupKey: normalize(name) + '|' + normalize(town),
    label: [name + (number ? ' ' + number : ''), town].filter(Boolean).join(', '),
    number: normalize(number || ''),
    location: { lat, lng },
    accuracy: number ? 'ADDRESS_POINT' : 'APPROXIMATE',
  }));
  const groups = new Map();
  const towns = new Set();
  for (const item of index) {
    const locality = normalize(item.town);
    if (locality) towns.add(locality);
    if (!groups.has(item.groupKey)) groups.set(item.groupKey, {
      locality, name: streetWords(item.name), addresses: [], street: null,
    });
    const group = groups.get(item.groupKey);
    if (item.number) group.addresses.push(item);
    else group.street ??= item;
  }
  for (const group of groups.values()) {
    group.addresses.sort((a, b) => Number.parseInt(a.number, 10) - Number.parseInt(b.number, 10));
  }
  const cache = new Map();
  const details = item => ({
    place_id: item.place_id,
    name: item.label,
    formatted_address: item.label,
    geometry: {
      location: item.location,
      ...(item.accuracy !== 'APPROXIMATE' && { location_type: item.accuracy }),
    },
    requires_map: item.accuracy === 'APPROXIMATE',
  });

  function search(text, autocomplete) {
    const cleaned = text.trim().replace(/ \(ubicación aproximada\)$/i, '');
    const [part, ...suffix] = cleaned.split(',');
    let address = words(part);
    const numberIndex = address.findLastIndex((word, i) => /^\d{1,5}[a-z]?$/.test(word) && address[i + 1] !== 'de');
    const number = address[numberIndex];
    const localityName = value => normalize(value).replace(/(?:^| )(?:santa fe|argentina)(?= |$)/g, '').trim();
    let locality = localityName(suffix.join(' '));
    if (!locality && number && numberIndex < address.length - 1 && numberIndex > 0) {
      locality = localityName(address.slice(numberIndex + 1).join(' '));
      address = address.slice(0, numberIndex + 1);
    }
    if (!locality && !number) {
      const suffixIndex = address.findIndex((_, i) => i > 0 && towns.has(address.slice(i).join(' ')));
      if (suffixIndex > 0) {
        locality = address.slice(suffixIndex).join(' ');
        address = address.slice(0, suffixIndex);
      }
    }
    const query = streetWords(address.filter((_, i) => i !== numberIndex).join(' '));
    const matches = [];
    const mapCandidates = [];
    if (query.length > 0 && query.length <= 10 && normalize(cleaned).length >= 3) {
      for (const group of groups.values()) {
        if (locality ? !group.locality || (group.locality !== locality &&
            !(autocomplete && group.locality.startsWith(locality))) :
            number && !autocomplete && group.locality !== 'casilda') continue;
        const score = streetScore(query, group.name);
        if (!Number.isFinite(score)) continue;
        const rank = { score, preference: Number(group.locality !== 'casilda' && !locality) };
        if (!number) {
          if (group.street) matches.push({ ...rank, item: group.street, kind: 0 });
          continue;
        }
        if (group.street) mapCandidates.push({ ...rank, item: group.street, kind: 0 });
        const exact = group.addresses.filter(item => item.number === number);
        if (exact.length) {
          for (const item of exact) matches.push({ ...rank, item, kind: 0 });
        } else {
          const interpolated = estimate(group.addresses, number);
          if (interpolated) matches.push({ ...rank, item: interpolated, kind: 1 });
        }
        if (autocomplete) {
          for (const item of group.addresses) {
            if (item.number !== number && item.number.startsWith(number)) matches.push({ ...rank, item, kind: 2 });
          }
        }
      }
    }
    const compareRank = (a, b) => a.preference - b.preference || a.score - b.score || a.kind - b.kind;
    const compare = (a, b) => compareRank(a, b) || addressOrder.compare(a.item.label, b.item.label);
    matches.sort(compare);
    mapCandidates.sort(compare);
    const [best, second] = matches;
    const resolved = number && best && (!second || compareRank(best, second) !== 0) ? details(best.item) : null;
    const suggestions = autocomplete && !resolved && number
      ? [...matches, ...mapCandidates.filter(candidate => candidate.preference === 0 || locality)].sort(compare)
      : matches;
    const top = suggestions.slice(0, 6).map(({ item }) => item);
    const status = top.length ? 'OK' : 'ZERO_RESULTS';
    if (!autocomplete) return {
      status, results: top.map(details), resolved,
      map_candidate: number && mapCandidates[0] ? details(mapCandidates[0].item) : null,
    };
    return { status, predictions: top.map(item => ({
      place_id: item.place_id,
      description: item.label,
      structured_formatting: { main_text: item.label },
    })) };
  }

  return (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (req.method !== 'GET' || !operations.has(req.path)) {
      return res.status(404).json({ status: 'INVALID_REQUEST' });
    }
    if (!req.identity?.id) return res.status(401).json({ status: 'REQUEST_DENIED' });
    if (req.path === '/place/details/json') {
      const id = req.query.placeid;
      const estimated = typeof id === 'string' && /^estimated-(\d{1,8})-(\d{1,8})-(\d{1,5})$/.exec(id);
      const lower = estimated && index[Number(estimated[1])];
      const upper = estimated && index[Number(estimated[2])];
      const candidate = lower && upper && lower.groupKey === upper.groupKey &&
        estimate(groups.get(lower.groupKey).addresses, estimated[3]);
      const item = estimated
        ? candidate?.place_id === id && candidate
        : typeof id === 'string' && /^(0|[1-9][0-9]{0,7})$/.test(id) && index[Number(id)];
      return res.json(item ? { status: 'OK', result: details(item) } : { status: 'NOT_FOUND' });
    }
    const autocomplete = req.path === '/place/autocomplete/json';
    const text = autocomplete ? req.query.input : req.query.address;
    if (typeof text !== 'string' || text.length > 160) {
      return res.status(400).json({ status: 'INVALID_REQUEST' });
    }
    const key = req.path + ':' + text.split(',').map(normalize).join(',');
    if (!cache.has(key)) {
      if (cache.size >= 512) cache.delete(cache.keys().next().value);
      cache.set(key, search(text, autocomplete));
    }
    return res.json(cache.get(key));
  };
}

module.exports = { createMapsLookup };
