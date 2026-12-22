// config.js — alles, was man einstellen kann: Formationen, Teams, Spielregeln.

export const RULES = [
  { id: 'g1', type: 'goals', target: 1 },
  { id: 'g2', type: 'goals', target: 2 },
  { id: 'g3', type: 'goals', target: 3 },
  { id: 't3', type: 'time', ms: 180000 },
  { id: 'g4', type: 'goals', target: 4, liga: true },         // nur in den Ligen
];
export const ruleById = (id) => RULES.find((r) => r.id === id) || RULES[1];

export const TURN_SECONDS = [10, 15, 30, 60, 0];   // 0 = ohne Limit
export const PLAN_SECONDS = [15, 30, 60, 0];       // Mindbreaker: Planungszeit

// Formationen für die eigene Hälfte: x quer (0..1), y von der eigenen Torlinie (0) zur Mittellinie (1).
// Alle stehen außerhalb des Mittelkreises, der erste Eintrag ist der Torwart.
export const FORMATIONS = [
  { id: 'diamond', name: '1-2-1', pos: [[.5, .09], [.5, .38], [.2, .54], [.8, .54], [.5, .73]] },
  { id: 'square', name: '2-2', pos: [[.5, .09], [.36, .34], [.64, .34], [.27, .74], [.73, .74]] },
  { id: 'tower', name: '2-1-1', pos: [[.5, .09], [.2, .3], [.8, .3], [.5, .47], [.5, .73]] },
  { id: 'wall', name: '3-1', pos: [[.5, .09], [.24, .34], [.5, .42], [.76, .34], [.5, .73]] },
  { id: 'attack', name: '1-3', pos: [[.5, .09], [.5, .36], [.17, .72], [.5, .73], [.83, .72]] },
  { id: 'bolt', name: '4-0', pos: [[.5, .09], [.14, .3], [.38, .32], [.62, .32], [.86, .3]] },
];
export const formationById = (id) => FORMATIONS.find((f) => f.id === id) || FORMATIONS[0];

// Fantasie-Teams. base = Korken, rim = gezackter Rand, ink = Wappen/Ring.
export const TEAMS = [
  { id: 'crown', base: '#E23B3B', rim: '#A81F2A', ink: '#FFF6E5' },
  { id: 'lemon', base: '#FFD23A', rim: '#D79A00', ink: '#3A2A00' },
  { id: 'bolt', base: '#2F6BFF', rim: '#1741B8', ink: '#FFFFFF' },
  { id: 'anchor', base: '#12305E', rim: '#081B39', ink: '#7FE3F2' },
  { id: 'comet', base: '#8A46E8', rim: '#5B22AB', ink: '#FFE08A' },
  { id: 'pine', base: '#F7F3E8', rim: '#C9C1AA', ink: '#0F6B4A' },
  { id: 'rocket', base: '#FF7A2B', rim: '#C44E08', ink: '#2B1206' },
  { id: 'moon', base: '#22252E', rim: '#0B0C11', ink: '#F3F0FF' },
];
export const teamById = (id) => TEAMS.find((t) => t.id === id) || TEAMS[0];

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export function colorDistance(a, b) {
  const x = rgb(a), y = rgb(b);
  return Math.sqrt(2 * (x[0] - y[0]) ** 2 + 4 * (x[1] - y[1]) ** 2 + 3 * (x[2] - y[2]) ** 2);
}

// Auswärtstrikot: heller bzw. dunkler Korken mit Wappen in der Vereinsfarbe.
export function awayKit(team) {
  const light = rgb(team.base).reduce((s, v) => s + v, 0) > 480;
  return light
    ? { ...team, base: '#22252E', rim: '#0B0C11', ink: team.id === 'pine' ? '#8FE0BD' : team.base }
    : { ...team, base: '#F7F3E8', rim: '#C9C1AA', ink: team.base };
}

// Zwei Teams müssen sich auf dem Feld immer unterscheiden.
export function kitsFor(idA, idB) {
  const a = teamById(idA), b = teamById(idB);
  return colorDistance(a.base, b.base) < 190 ? [a, awayKit(b)] : [a, b];
}

// Sichtbar in den Einstellungen. Muss zu package.json und sw.js passen (Test).
export const VERSION = '0.5.0';
