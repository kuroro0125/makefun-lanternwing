// Weather definitions: turbulence and visibility factors for each sky.
export const WEATHERS = [
  { id: 'clear', name: 'Clear', glyph: '☀', turbulence: 0.0, visibility: 1.0, desc: 'Still air and a clean horizon. The post office\'s favourite.' },
  { id: 'breeze', name: 'Breeze', glyph: '≋', turbulence: 0.15, visibility: 0.95, desc: 'A friendly push from the sea. Watch your drift between rings.' },
  { id: 'haze', name: 'Haze', glyph: '░', turbulence: 0.1, visibility: 0.55, desc: 'Sea mist softens the islands. Rings and lanterns still shine through.' },
  { id: 'gusts', name: 'Gusts', glyph: '≫', turbulence: 0.45, visibility: 0.9, desc: 'Uneven wind off headlands and bridges. Small, early corrections.' },
  { id: 'rain', name: 'Rain', glyph: '☂', turbulence: 0.35, visibility: 0.6, desc: 'Steady rain on the canopy. The mailbags are waxed; fly on.' },
  { id: 'squall', name: 'Squall', glyph: '⚡', turbulence: 0.8, visibility: 0.45, desc: 'A marching wall of wind and rain. Keep speed up, never stall.' },
  { id: 'moonlit', name: 'Moonlit', glyph: '☾', turbulence: 0.1, visibility: 0.7, desc: 'Silver light on dark water. Lantern rings carry you home.' },
  { id: 'aurora', name: 'Aurora', glyph: '✦', turbulence: 0.2, visibility: 0.85, desc: 'Green fire overhead. Beautiful, and the compass feels poetic.' },
];
export const WEATHER_BY_ID = Object.fromEntries(WEATHERS.map((w) => [w.id, w]));
