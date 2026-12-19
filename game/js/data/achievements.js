// Achievement definitions; predicates are evaluated by the save system.
export const ACHIEVEMENTS = [
  { id: 'first-ring', name: 'First Ring', desc: 'Thread your first lantern ring.', glyph: '◎' },
  { id: 'first-landing', name: 'Wheels Down', desc: 'Land safely for the first time.', glyph: '🛬' },
  { id: 'greased', name: 'Greased It', desc: 'Earn a GREASED landing grade.', glyph: '✦' },
  { id: 'rings-50', name: 'Fifty Lanterns', desc: 'Pass 50 rings in total.', glyph: '✧' },
  { id: 'chapter-1', name: 'First Rounds Done', desc: 'Clear every contract in chapter 1.', glyph: '✉' },
  { id: 'all-routes', name: 'The Whole Archipelago', desc: 'Clear all 16 postal contracts.', glyph: '🗺' },
  { id: 'daily-clear', name: 'Daily Postmark', desc: 'Clear a daily seeded route.', glyph: '☀' },
  { id: 'combo-8', name: 'Eight in a Row', desc: 'Reach a ring combo of x8.', glyph: '∞' },
  { id: 'no-miss', name: 'Clean Sheet', desc: 'Clear a route without missing a single ring.', glyph: '✔' },
  { id: 'night-clear', name: 'Night Mail', desc: 'Clear a night-palette route.', glyph: '☾' },
  { id: 'storm-clear', name: 'Through the Squall', desc: 'Clear a storm-palette route.', glyph: '⚡' },
  { id: 'three-stars', name: 'Triple Postmark', desc: 'Earn 3 stars on any contract.', glyph: '★★★' },
  { id: 'stars-30', name: 'Thirty Stars', desc: 'Collect 30 stars across all contracts.', glyph: '★' },
  { id: 'landings-10', name: 'Seasoned Hand', desc: 'Complete 10 safe landings.', glyph: '⚓' },
  { id: 'free-3000', name: 'Free as the Wind', desc: 'Score 3000 points on a free flight route.', glyph: '≋' },
  { id: 'all-aircraft', name: 'Full Hangar', desc: 'Unlock every aircraft in the fleet.', glyph: '✈' },
];
export const ACHIEVEMENT_BY_ID = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a]));
