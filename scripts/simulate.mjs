// Plays every level with simulated players to check that each level stays survivable: a player who
// gets about 85% right inside the answer window should slowly gain time, and anyone reasonable
// should reach the 20 right answers that unlock the next level.
//
//   node scripts/simulate.mjs            (85% right, typical adult speed)
//   node scripts/simulate.mjs 0.75 1.2   (75% right, 20% slower)
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const Levels = require('../docs/levels.js');
const Engine = require('../docs/engine.js');

const ACC = Number(process.argv[2] || 0.85);
const SLOW = Number(process.argv[3] || 1);
const RUNS = 300, MAX_CARDS = 150;

// Reaction time model (ms): typical adult Stroop answers are 0.6 to 0.9 s with a few colours; each
// extra colour, a clash, a rule flip, the harder rules and moving buttons all add a little.
function reaction(g, rand) {
  const c = g.card, s = g.spec;
  let ms = 480 + 45 * s.colours;
  if (c.clash) ms += 110;
  if (c.flipped) ms += 220;
  if (c.rule === 'word') ms += 60;
  if (c.rule === 'opp') ms += 120;
  if (s.labels === 2) ms += 40;
  if (s.shuffle) ms += 60;
  // Log-normal spread.
  const z = Math.sqrt(-2 * Math.log(rand() || 1e-9)) * Math.cos(2 * Math.PI * rand());
  return ms * SLOW * Math.exp(0.22 * z - 0.024);
}

const rows = [];
let worst = Infinity;
for (let n = 1; n <= Levels.MAX_LEVEL; n++) {
  const rand = Levels.rng(5000 + n);
  let drift = 0, cards = 0, unlocked = 0, lateSum = 0, rightSum = 0, rtSum = 0;
  for (let r = 0; r < RUNS; r++) {
    const g = Engine.create({ level: n, rand });
    let cleared = false, k = 0;
    const startClock = g.clock;
    let clockSpent = 0;
    while (!g.over && k < MAX_CARDS) {
      const rt = reaction(g, rand);
      const win = g.card.windowMs || Infinity;
      if (rt >= win) {
        const before = g.clock;
        const ev = g.step(win + 1);
        clockSpent += before - g.clock;
        lateSum++;
      } else {
        const before = g.clock;
        g.step(rt);
        const ok = rand() < ACC;
        const pick = ok ? g.card.answer : g.card.choices.find((x) => x !== g.card.answer);
        const res = g.tap(pick, rt);
        clockSpent += before - g.clock;
        if (res && res.type === 'right') { rightSum++; rtSum += rt; }
        if (res && res.events.some((e) => e.type === 'ready')) cleared = true;
      }
      k++;
      // Wait out the gap or the glow.
      while (!g.over && g.phase !== 'card') g.step(50);
    }
    cards += k;
    if (cleared || n === Levels.MAX_LEVEL && rightSum) unlocked++;
    drift += (g.clock - startClock) / k;
  }
  const d = drift / RUNS;
  worst = Math.min(worst, d);
  const s = Levels.levelSpec(n);
  rows.push({ level: n, window: s.windowS || '-', bonus: s.bonusS, penalty: s.penaltyS, 'avg rt ms': Math.round(rtSum / rightSum),
    'late %': ((lateSum / cards) * 100).toFixed(1), 'clock per card s': d.toFixed(2), 'cards per run': (cards / RUNS).toFixed(0),
    'unlock %': ((unlocked / RUNS) * 100).toFixed(0) });
}
console.log(`Simulated player: ${Math.round(ACC * 100)}% right when in time, speed x${SLOW}`);
console.table(rows);
console.log(`Worst clock change per card: ${worst.toFixed(2)} s`);
