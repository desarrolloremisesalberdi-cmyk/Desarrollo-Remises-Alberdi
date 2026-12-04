import React from 'react';

export function RoutePreview({ coordinates, simulated }) {
  const pairs = coordinates?.map(point => [point.lng ?? point.longitude, point.lat ?? point.latitude]);
  if (!pairs || pairs.length < 2) return null;
  const longitudes = pairs.map(p => p[0]), latitudes = pairs.map(p => p[1]);
  const minX = Math.min(...longitudes), minY = Math.min(...latitudes);
  const scale = Math.max((Math.max(...longitudes) - minX) / 260, (Math.max(...latitudes) - minY) / 145) || 1;
  const points = pairs.map(([x, y]) => [20 + (x - minX) / scale, 165 - (y - minY) / scale]);
  const [first, last] = [points[0], points.at(-1)];
  return (
    <svg role="img" aria-label={simulated ? 'Trazado simulado' : 'Esquema del recorrido'} viewBox="0 0 300 185"
      style={{ width: '100%', height: '100%', minHeight: 120, background: '#0b1320' }}>
      <polyline points={points.map(point => point.join(',')).join(' ')} stroke="#38bdf8" strokeWidth="5" strokeLinejoin="round" fill="none" />
      <circle cx={first[0]} cy={first[1]} r="6" fill="#f8fafc" />
      <circle cx={last[0]} cy={last[1]} r="6" fill="#10b981" />
      <text x="8" y="180" fill="#f8fafc" fontSize="10">{simulated ? 'Ruta simulada · sin mapa real' : 'Esquema del recorrido · sin mapa base'}</text>
    </svg>
  );
}
