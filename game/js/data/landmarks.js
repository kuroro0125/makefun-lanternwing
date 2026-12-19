// Archipelago landmarks placed near courses as visual waypoints.
export const LANDMARKS = [
  { id: 'ember-light', name: 'Ember Light', glyph: '♜', kind: 'lighthouse', desc: 'The home lighthouse; its lamp is lit for every returning pilot.' },
  { id: 'gull-spire', name: 'Gull Spire Light', glyph: '♜', kind: 'lighthouse', desc: 'Gulls nest in the gallery and complain about the mail plane.' },
  { id: 'old-miller', name: 'The Old Miller', glyph: '✳', kind: 'windmill', desc: 'Four great sails, turning since before the post office existed.' },
  { id: 'twin-sails', name: 'Twin Sails Mill', glyph: '✳', kind: 'windmill', desc: 'Two mills that argue about whose flour is finer.' },
  { id: 'shrine-steps', name: 'Shrine of Safe Returns', glyph: '⛩', kind: 'shrine', desc: 'Pilots leave a paper crane here after every storm route.' },
  { id: 'tide-shrine', name: 'Tide Shrine', glyph: '⛩', kind: 'shrine', desc: 'Half drowned at high tide, ringed with floating lanterns.' },
  { id: 'bellharbour-docks', name: 'Bellharbour Docks', glyph: '⚓', kind: 'harbor', desc: 'Fishing boats, rope coils, and the famous harbour bell.' },
  { id: 'galehaven-port', name: 'Galehaven Port', glyph: '⚓', kind: 'harbor', desc: 'A storm port built like a fist against the weather.' },
  { id: 'cindervale-peak', name: 'Cindervale Peak', glyph: '▲', kind: 'volcano', desc: 'It smoulders politely and has never once missed a delivery.' },
  { id: 'the-longbridge', name: 'The Longbridge', glyph: '⌒', kind: 'bridge', desc: 'A lantern-strung span joining two islands and a dozen villages.' },
  { id: 'starwatch-dome', name: 'Starwatch Dome', glyph: '◎', kind: 'observatory', desc: 'Astronomers wave at the night mail as it crosses the moon.' },
  { id: 'tidemarket-stalls', name: 'Tidemarket Stalls', glyph: '⌂', kind: 'market', desc: 'Striped awnings and the smell of grilled fish at dawn.' },
];
export const LANDMARK_BY_ID = Object.fromEntries(LANDMARKS.map((l) => [l.id, l]));
