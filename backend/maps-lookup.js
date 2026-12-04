const operations = new Set(['/geocode/json', '/place/autocomplete/json', '/place/details/json']);
const normalize = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ').trim();
const tokens = value => normalize(value).split(' ').filter(word => word && !['argentina', 'santa', 'fe'].includes(word));

function createMapsLookup() {
  const data = require('./data/casilda-addresses.json');
  const index = data.map(([name, number, town, lng, lat], i) => ({
    place_id: String(i),
    label: [name + (number ? ' ' + number : ''), town].filter(Boolean).join(', '),
    words: tokens([name, number, town].join(' ')),
    casilda: normalize(town || name) === 'casilda',
    number,
    location: { lat, lng },
  }));
  const details = item => ({
    place_id: item.place_id,
    name: item.label,
    formatted_address: item.label,
    geometry: { location: item.location },
  });

  return (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (req.method !== 'GET' || !operations.has(req.path)) {
      return res.status(404).json({ status: 'INVALID_REQUEST' });
    }
    if (!req.identity?.id) return res.status(401).json({ status: 'REQUEST_DENIED' });

    if (req.path === '/place/details/json') {
      const id = req.query.placeid;
      const item = typeof id === 'string' && /^(0|[1-9][0-9]{0,7})$/.test(id) && index[Number(id)];
      return res.json(item ? { status: 'OK', result: details(item) } : { status: 'NOT_FOUND' });
    }

    const autocomplete = req.path === '/place/autocomplete/json';
    const text = autocomplete ? req.query.input : req.query.address;
    if (typeof text !== 'string' || text.length > 160) {
      return res.status(400).json({ status: 'INVALID_REQUEST' });
    }

    const words = tokens(text);
    const number = words.find((word, i) => /^\d+[a-z]?$/.test(word) && words[i + 1] !== 'de');
    const matches = [];
    if (words.length && words.length <= 12 && normalize(text).length >= 3) {
      for (const item of index) {
        if (number && !(autocomplete ? normalize(item.number).startsWith(number) : normalize(item.number) === number)) continue;
        if (!number && item.number) continue;
        if (!words.every(word => item.words.some(candidate => autocomplete ? candidate.startsWith(word) : candidate === word))) continue;
        matches.push(item);
      }
    }
    matches.sort((a, b) => Number(b.casilda) - Number(a.casilda) || a.label.length - b.label.length);
    const top = matches.slice(0, 6);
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
