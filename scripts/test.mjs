// Checks the levels and the card generator at every level: generates thousands of cards per level
// and makes sure each follows the rules. Also checks every ink is readable on the card.
// Exits with an error if anything breaks a rule.
//
//   node scripts/test.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const Levels = require('../docs/levels.js');
const Engine = require('../docs/engine.js');

const PER_LEVEL = 20000;
let bad = 0;
const fail = (lvl, why) => { if (bad++ < 30) console.error(`Level ${lvl}: ${why}`); };

// ---------- Ink contrast on the card (WCAG contrast ratio, large text needs 3, we ask for 4.5) ----------
const lum = (hex) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
console.log('Ink contrast on the card ' + Engine.CARD_BG + ':');
for (const c of Engine.COLOURS) {
  const r = contrast(c.ink, Engine.CARD_BG);
  // Button text is the card colour printed on the ink swatch: same ratio.
  console.log(`  ${c.name.padEnd(7)} ${c.ink}  ${r.toFixed(2)}:1  brightness ${lum(c.ink).toFixed(3)}`);
  if (r < 4.5) fail(0, `${c.name} ink contrast ${r.toFixed(2)} is under 4.5`);
}

// ---------- Level ladder (PLAN.md) ----------
const S = Levels.levelSpec;
const expect = (n, ok, why) => { if (!ok) fail(n, why); };
for (let n = 1; n <= 5; n++) expect(n, S(n).penaltyS === 0 && S(n).windowS === 0 && S(n).rules === 1 && S(n).colours <= 3, 'levels 1 to 5 must stay easy');
expect(5, S(5).colours === 3, '3 colours by level 5');
expect(10, S(10).colours === 4 && S(10).clashPct > 50, '4 colours and over half clashing by level 10');
expect(11, S(10).windowS === 0, 'no answer window up to level 10');
expect(20, S(20).colours === 5 && S(20).windowS > 0, '5 colours and a window by level 20');
expect(16, S(16).labels === 1 && S(15).labels === 0, 'word labels at 16');
expect(21, S(21).rules === 2 && S(20).rules === 1, 'WORD rule at 21');
expect(30, S(30).colours === 6, '6 colours by 30');
expect(31, S(31).labels === 2 && S(30).labels === 1, 'clashing labels at 31');
expect(36, S(36).shuffle > 0 && S(35).shuffle === 0, 'buttons reshuffle from 36');
expect(41, S(41).rules === 3 && S(40).rules === 2, 'OPPOSITE rule at 41');
const top = S(50);
expect(50, top.clashPct === 95 && top.windowS === 1.2 && top.flipMin === 3 && top.flipMax === 5 && top.shuffle === 4 && top.colours === 6, 'level 50 limits');
for (let n = 2; n <= 50; n++) {
  const a = S(n - 1), b = S(n);
  expect(n, b.changes.length >= 1 && b.changes.length <= 2, 'each level takes one or two steps');
  for (const k of ['colours', 'clashPct', 'rules', 'labels', 'shuffle']) if (k !== 'shuffle' ? b[k] < a[k] : b[k] && a[k] && b[k] > a[k]) fail(n, k + ' got easier');
  if (a.windowS && b.windowS > a.windowS) fail(n, 'window got longer');
  if (b.windowS && b.windowS < 1.2) fail(n, 'window under 1.2 s');
  if (b.bonusS > a.bonusS || b.penaltyS < a.penaltyS) fail(n, 'time got easier');
}

// ---------- Cards ----------
const rows = [];
for (let n = 1; n <= Levels.MAX_LEVEL; n++) {
  const s = S(n);
  const rand = Levels.rng(1000 + n);
  const ctx = Engine.newContext(s, rand);
  let clash = 0, flips = 0, runLen = 0, minRun = Infinity, maxRun = 0, opp = 0, word = 0, firstRun = true;
  let prev = null, run = 1, wrun = 1;
  for (let i = 0; i < PER_LEVEL; i++) {
    const c = Engine.makeCard(s, ctx, rand);
    if (c.clash !== (c.word !== c.ink)) fail(n, 'clash flag wrong');
    if (c.word >= s.colours || c.ink >= s.colours) fail(n, 'colour not in play');
    if (!c.choices.includes(c.answer)) fail(n, 'right answer not on screen');
    if (new Set(c.choices).size !== c.choices.length) fail(n, 'a colour shown twice');
    if (c.rule === 'opp') {
      opp++;
      if (c.choices.length !== 2 || !c.choices.includes(c.ink) || c.answer === c.ink) fail(n, 'OPPOSITE card must show the ink and exactly one other colour, the right answer');
      if (c.choices.filter((x) => x !== c.ink).length !== 1) fail(n, 'OPPOSITE card has more than one right answer');
    } else {
      if (c.choices.length !== s.colours) fail(n, 'not every colour on screen');
      if (c.answer !== (c.rule === 'word' ? c.word : c.ink)) fail(n, 'wrong answer for the rule');
    }
    if (c.rule === 'word') word++;
    if (Engine.RULES.indexOf(c.rule) >= s.rules) fail(n, `rule ${c.rule} not in play yet`);
    if (c.clash) clash++;
    if (prev) {
      run = c.ink === prev.ink ? run + 1 : 1;
      wrun = c.word === prev.word ? wrun + 1 : 1;
      if (run > Engine.MAX_REPEAT) fail(n, 'same ink more than twice in a row');
      if (wrun > Engine.MAX_REPEAT) fail(n, 'same word more than twice in a row');
      if (c.flipped) {
        flips++;
        if (c.rule === prev.rule) fail(n, 'flip kept the same rule');
        if (!firstRun) { minRun = Math.min(minRun, runLen); maxRun = Math.max(maxRun, runLen); }
        firstRun = false; runLen = 0;
      } else if (c.rule !== prev.rule) fail(n, 'rule changed without a flip');
    }
    if (c.flipped && prev && prev.flipped) fail(n, 'flips on two cards in a row');
    const expectWin = s.windowS ? Math.round((s.windowS + (c.flipped ? Engine.FLIP_EXTRA_S : 0)) * 1000) : 0;
    if (c.windowMs !== expectWin) fail(n, 'answer window wrong');
    runLen++;
    prev = c;
  }
  const share = (clash / PER_LEVEL) * 100;
  if (Math.abs(share - s.clashPct) > 3) fail(n, `clashing share ${share.toFixed(1)}% instead of ${s.clashPct}%`);
  if (s.rules > 1) {
    if (minRun < s.flipMin || maxRun > s.flipMax) fail(n, `rule runs ${minRun} to ${maxRun}, level says ${s.flipMin} to ${s.flipMax}`);
  } else if (flips) fail(n, 'flips before the WORD rule');
  rows.push({ level: n, colours: s.colours, clash: `${share.toFixed(1)}% (${s.clashPct})`, window: s.windowS || '-',
    rules: s.rules, runs: s.rules > 1 ? `${minRun}-${maxRun}` : '-', word: (word / PER_LEVEL * 100).toFixed(0) + '%',
    opp: (opp / PER_LEVEL * 100).toFixed(0) + '%', labels: s.labels, shuffle: s.shuffle || '-', bonus: s.bonusS, penalty: s.penaltyS });
}
console.table(rows);

// ---------- Layouts ----------
for (let n = 2; n <= 6; n++) {
  const rand = Levels.rng(n);
  let prev = null;
  for (let i = 0; i < 2000; i++) {
    const l = Engine.makeLayout(n, rand, true, prev);
    if ([...l].sort().join() !== Array.from({ length: n }, (_, k) => k).join()) fail(0, 'layout is not a reordering');
    if (prev && l.join() === prev.join()) fail(0, 'reshuffle left the buttons where they were');
    const inks = Engine.makeLabelInks(l, rand);
    inks.forEach((ink, p) => { if (ink === l[p] || ink >= n) fail(0, 'button label ink matches its own colour'); });
    prev = l;
  }
}

// ---------- A run: unlocking, clock, timeouts ----------
{
  const g = Engine.create({ level: 1, rand: Levels.rng(7) });
  let ready = 0;
  for (let i = 0; i < 25; i++) {
    g.step(300);
    const r = g.tap(g.card.answer, 300);
    if (!r || r.type !== 'right') fail(1, 'a right tap was not right');
    if (g.tap(g.card.answer, 10)) fail(1, 'a tap during the gap counted');
    if (r.events.some((e) => e.type === 'ready')) ready = i + 1;
    g.step(Engine.GAP_MS);
  }
  if (ready !== Engine.UNLOCK_RIGHT) fail(1, `level 2 unlocked after ${ready} right, not ${Engine.UNLOCK_RIGHT}`);
  if (g.clock > Engine.MAX_CLOCK_S) fail(1, 'clock above its cap');
  const h = Engine.create({ level: 30, rand: Levels.rng(8) });
  const before = h.clock;
  const ev = h.step(h.card.windowMs + 5);
  const late = ev.find((e) => e.type === 'late');
  if (!late) fail(30, 'no timeout when the window ran out');
  else if (Math.abs(before - h.clock - (h.card.windowMs + 5) / 1000 - Levels.levelSpec(30).penaltyS) > 0.02) fail(30, 'timeout penalty wrong');
  if (h.tap(h.card.answer)) fail(30, 'a tap while the right button glows counted');
}

if (bad) { console.error(`${bad} checks failed`); process.exit(1); }
console.log(`All ${PER_LEVEL * Levels.MAX_LEVEL} cards follow the rules.`);
