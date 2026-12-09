const addresses = require('./casilda-addresses.json');
const normalize = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ').trim();
const approximate = ' (ubicación aproximada)';

// Keep the lookup restricted to the same street, block and side of the street.
function estimateCasildaAddress(text, prefix = false) {
  if (typeof text !== 'string' || text.length > 160) return null;
  const words = normalize(text.trim().replace(/ \(ubicación aproximada\)$/i, '')).split(' ')
    .filter(word => word && !['casilda', 'santa', 'fe', 'argentina'].includes(word));
  const heightIndex = words.findIndex((word, i) => /^\d{3,5}$/.test(word) && words[i + 1] !== 'de');
  if (heightIndex < 0 || words.length < 2 || words.length > 12) return null;
  const height = Number(words[heightIndex]);
  const streetWords = words.filter((_, i) => i !== heightIndex);
  const streets = Object.entries(addresses).filter(([street]) => {
    const candidates = normalize(street).split(' ');
    return streetWords.every(word => candidates.some(candidate => prefix ? candidate.startsWith(word) : candidate === word));
  });
  if (streets.length !== 1) return null;
  const [[street, points]] = streets;
  if (points.some(([number]) => number === height)) return null;

  let lower;
  let upper;
  const block = Math.floor(height / 100);
  for (const point of points) {
    const [number] = point;
    if (number % 2 !== height % 2 || Math.floor(number / 100) !== block) continue;
    if (number < height && (!lower || number > lower[0])) lower = point;
    if (number > height && (!upper || number < upper[0])) upper = point;
  }
  if (!lower || !upper) return null;
  const [from, lng, lat] = lower;
  const [to, endLng, endLat] = upper;
  const span = Math.hypot(endLat - lat, (endLng - lng) * Math.cos(lat * Math.PI / 180)) * 111_320;
  if (span < 1 || span > 180) return null;

  const fraction = (height - from) / (to - from);
  return {
    formattedAddress: `${street} ${height}, Casilda${approximate}`,
    lat: lat + (endLat - lat) * fraction,
    lng: lng + (endLng - lng) * fraction,
  };
}

module.exports = { estimateCasildaAddress };
