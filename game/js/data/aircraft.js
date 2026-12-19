// Flyable mail planes with paint schemes and handling tradeoffs.
export const AIRCRAFT = [
  { id: 'sparrow', name: 'Sparrow', paint: { body: '#d9534f', wing: '#f2c14e', trim: '#fff3d6' }, turnMul: 1.0, speedMul: 1.0, unlockStars: 0, desc: 'The faithful first mail plane. Honest in every attitude.' },
  { id: 'kestrel', name: 'Kestrel', paint: { body: '#2e7d6b', wing: '#e8e3d3', trim: '#f2c14e' }, turnMul: 1.08, speedMul: 0.97, unlockStars: 2, desc: 'Quick to bank, a touch slower on the straight. Loves tight rings.' },
  { id: 'albatross', name: 'Albatross', paint: { body: '#3a5a8c', wing: '#dfe9f5', trim: '#d9534f' }, turnMul: 0.95, speedMul: 1.08, unlockStars: 6, desc: 'Long wings, long legs. Fast between islands, ponderous in turns.' },
  { id: 'firefly', name: 'Firefly', paint: { body: '#5b3a8c', wing: '#ffd94d', trim: '#fff3d6' }, turnMul: 1.12, speedMul: 0.95, unlockStars: 11, desc: 'A lantern with wings. The sharpest turner in the postal fleet.' },
  { id: 'comet', name: 'Comet', paint: { body: '#20242e', wing: '#e8e3d3', trim: '#7fd4ff' }, turnMul: 0.97, speedMul: 1.12, unlockStars: 18, desc: 'Built for the night mail. Blisteringly quick, mind the stall.' },
  { id: 'lanternwing', name: 'Lanternwing', paint: { body: '#8c3a5a', wing: '#ffb84d', trim: '#ffe9b8' }, turnMul: 1.06, speedMul: 1.06, unlockStars: 28, desc: 'The flagship of the archipelago post. Fast, nimble, unmistakable.' },
];
export const AIRCRAFT_BY_ID = Object.fromEntries(AIRCRAFT.map((a) => [a.id, a]));
