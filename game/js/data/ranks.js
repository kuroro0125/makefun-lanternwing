// Postal rank ladder, landing grade info and the help-screen score table.
export const RANKS = [
  { minStars: 0, title: 'Postie-in-Training' },
  { minStars: 3, title: 'Lantern Runner' },
  { minStars: 8, title: 'Ring Threader' },
  { minStars: 15, title: 'Dusk Courier' },
  { minStars: 24, title: 'Storm Postmaster' },
  { minStars: 34, title: 'Grand Circuit Pilot' },
  { minStars: 45, title: 'Keeper of the Lantern Post' },
];

export const GRADE_INFO = {
  GREASED: { label: 'GREASED', desc: 'A whisper of a touchdown. Passengers would applaud, if mailbags could.' },
  GOOD: { label: 'GOOD', desc: 'Firm, centred and honest. The post office nods approvingly.' },
  FIRM: { label: 'FIRM', desc: 'You arrived with emphasis. The undercarriage has opinions.' },
  ROUGH: { label: 'ROUGH', desc: 'Down is down. The mail survived; the paint nearly did not.' },
};

export const SCORE_TABLE = [
  { label: 'Ring pass', points: '100', note: 'Base score for threading a lantern ring' },
  { label: 'Combo bonus', points: '+25 per streak', note: 'Each consecutive ring adds more; a miss resets it' },
  { label: 'Centre bonus', points: '0-50', note: 'Closer to the middle of the ring, closer to 50' },
  { label: 'Missed ring', points: '0', note: 'Combo resets, but the route goes on' },
  { label: 'EXPRESS ring', points: 'x3', note: 'One tighter golden ring per route, triple score' },
  { label: 'Fuel splash', points: '+4 fuel', note: 'Every ring passed tops up the tank a little' },
  { label: 'Landing', points: '0-100 x5', note: 'Touchdown zone, centreline, sink and alignment' },
  { label: 'Stars', points: '1-3', note: 'Clear, beat the target, then beat it fast' },
];
