const addresses = require('./casilda-addresses.json');
const normalize = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/([a-z])(\d)/g, '$1 $2').replace(/[^a-z0-9]+/g, ' ').trim();
const streetTypes = new Set(['calle', 'avenida', 'av', 'avda', 'bulevar', 'boulevard', 'bv', 'bvd', 'blvd']);
const approximate = ' (ubicación aproximada)';

// Keep the lookup restricted to the same street, block and side of the street.
function estimateCasildaAddress(text, prefix = false) {
  if (typeof text !== 'string' || text.length > 160) return null;
  const words = normalize(text.trim().replace(/ \(ubicación aproximada\)$/i, '')).split(' ')
    .filter(word => word && !['casilda', 'santa', 'fe', 'argentina'].includes(word));
  const heightIndex = words.findIndex((word, i) => /^\d{3,5}$/.test(word) && words[i + 1] !== 'de');
  if (heightIndex < 0 || words.length < 2 || words.length > 12) return null;
  const height = Number(words[heightIndex]);
  const streetWords = words.filter((word, i) => i !== heightIndex && !streetTypes.has(word));
  if (!streetWords.length) return null;
  const streets = Object.entries(addresses).filter(([street]) => {
    const candidates = normalize(street).split(' ');
    return streetWords.every(word => candidates.some(candidate => prefix ? candidate.startsWith(word) : candidate === word));
  });
  if (streets.some(([, points]) => points.some(([number]) => number === height))) return null;
  const candidates = streets.map(([street, points]) => {
    const block = points.filter(([number]) => Math.floor(number / 100) === Math.floor(height / 100));
    const sameSide = block.filter(([number]) => number % 2 === height % 2);
    return interpolate(sameSide, height, street) || interpolate(block, height, street);
  }).filter(Boolean);
  return candidates.length === 1 ? candidates[0] : null;
}

function interpolate(points, height, street) {
  const lower = points.reduce((best, point) => point[0] < height && (!best || point[0] > best[0]) ? point : best, null);
  const upper = points.reduce((best, point) => point[0] > height && (!best || point[0] < best[0]) ? point : best, null);
  if (!lower || !upper) return null;
  const [from, lng, lat] = lower;
  const [to, endLng, endLat] = upper;
  const span = Math.hypot(endLat - lat, (endLng - lng) * Math.cos(lat * Math.PI / 180)) * 111_320;
  if (span < 1 || span > 150) return null;

  const fraction = (height - from) / (to - from);
  return {
    formattedAddress: `${street} ${height}, Casilda${approximate}`,
    lat: lat + (endLat - lat) * fraction,
    lng: lng + (endLng - lng) * fraction,
  };
}

module.exports = { estimateCasildaAddress };
