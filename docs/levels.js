/* Colour Clash levels: every level's settings come from one formula, nothing is written by hand.
 *
 * Eight settings move in small fixed steps ("units") from their level 1 value to their level 50
 * limit. There are 49 units in all, so each level from 2 to 50 takes exactly one step. Each unit
 * has a window of levels it may be taken in (the "ladder" in PLAN.md: 4 colours by level 10, the
 * WORD rule at 21, and so on). Inside those windows a seeded pseudo-random choice decides WHICH
 * setting takes each level's step, so the mix is a surprise but the same on every play.
 * The penalty for a wrong answer and the "fast" time follow their own straight lines.
 *
 * Works in the browser (window.ClashLevels) and in Node (module.exports) for the test scripts.
 */
(function (root) {
  'use strict';

  const MAX_LEVEL = 50;
  const SEED = 20261207;

  // values: what the setting is after 0, 1, 2 … units. win[i]: the levels unit i+1 may be taken in.
  const SETTINGS = [
    { key: 'colours', values: [2, 3, 4, 5, 6], win: [[2, 5], [6, 10], [11, 20], [21, 30]] },
    // Share of cards whose word and ink differ, in %.
    { key: 'clashPct', values: [30, 40, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95],
      win: [[2, 5], [4, 8], [6, 10], [11, 50], [11, 50], [11, 50], [11, 50], [11, 50], [11, 50], [11, 50], [11, 50]] },
    // Seconds to answer each card (0 = no limit).
    { key: 'windowS', values: [0, 3.0, 2.7, 2.5, 2.3, 2.1, 1.9, 1.75, 1.6, 1.5, 1.4, 1.3, 1.2],
      win: [[11, 14], ...Array(11).fill([15, 50])] },
    // 1 = INK only, 2 = INK and WORD, 3 = INK, WORD and OPPOSITE.
    { key: 'rules', values: [1, 2, 3], win: [[21, 21], [41, 41]] },
    // Cards between rule flips (a random length in this range each time).
    { key: 'flip', values: [[9, 11], [8, 10], [7, 9], [6, 8], [5, 7], [4, 6], [3, 5]], win: Array(6).fill([22, 50]) },
    // 0 = plain swatches, 1 = the colour's name on each button, 2 = that name printed in a clashing ink.
    { key: 'labels', values: [0, 1, 2], win: [[16, 16], [31, 31]] },
    // Buttons change places every N cards (0 = never).
    { key: 'shuffle', values: [0, 8, 6, 4], win: [[36, 36], [37, 50], [37, 50]] },
    // Seconds added to the clock for a right answer.
    { key: 'bonusS', values: [1.5, 1.48, 1.46, 1.44, 1.42, 1.4, 1.38, 1.36, 1.33, 1.3], win: Array(9).fill([3, 50]) },
  ];
  SETTINGS.forEach((s) => {
    s.units = s.values.length - 1;
    if (s.win.length !== s.units) throw new Error('levels: ' + s.key + ' needs a window for every unit');
    s.start = s.win[0][0]; s.end = s.win[s.units - 1][1];
  });

  const PENALTY_FROM = 6;                // no penalty below this level
  const PENALTY_START = 0.5, PENALTY_END = 1.5;
  const FAST_START = 1.5, FAST_END = 0.9; // an answer quicker than this is "fast"
  const WORD_LEVEL = 21, OPP_LEVEL = 41;

  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // steps[n] = the setting key that takes a step at level n; units[n] = units done at level n.
  const steps = [], units = [];
  (function build() {
    const rand = rng(SEED);
    const total = SETTINGS.reduce((t, s) => t + s.units, 0);
    if (total !== MAX_LEVEL - 1) throw new Error('levels: units must add up to ' + (MAX_LEVEL - 1) + ', got ' + total);
    const done = {};
    SETTINGS.forEach((s) => (done[s.key] = 0));
    units[1] = Object.assign({}, done);
    for (let n = 2; n <= MAX_LEVEL; n++) {
      const open = SETTINGS.filter((s) => done[s.key] < s.units && s.win[done[s.key]][0] <= n);
      const due = open.filter((s) => s.win[done[s.key]][1] === n);
      if (due.length > 1) throw new Error('levels: ' + due.map((s) => s.key).join(' and ') + ' are both due at level ' + n);
      let pick = due[0];
      if (!pick) {
        // Each setting should be about as far along its own window as the level is. The one furthest
        // behind (or closest to its next deadline) takes the step, with a seeded shuffle on top.
        const score = (s) => {
          const behind = ((n - s.start + 1) / (s.end - s.start + 1)) * s.units - done[s.key];
          const slack = s.win[done[s.key]][1] - n;
          return behind + 2 / (slack + 1) + rand() * 0.9;
        };
        pick = open.map((s) => ({ s, v: score(s) })).sort((a, b) => b.v - a.v)[0];
        pick = pick && pick.s;
      }
      if (!pick) throw new Error('levels: nothing can step at level ' + n);
      done[pick.key]++;
      steps[n] = [pick.key];
      units[n] = Object.assign({}, done);
    }
    SETTINGS.forEach((s) => { if (done[s.key] !== s.units) throw new Error('levels: ' + s.key + ' did not reach its limit'); });
  })();

  const round = (x, step) => Math.round(x / step) * step;
  const line = (n, from, a, b) => a + ((b - a) * (n - from)) / (MAX_LEVEL - from);

  function levelSpec(n) {
    n = Math.max(1, Math.min(MAX_LEVEL, Math.round(n) || 1));
    const u = units[n];
    const at = (key) => SETTINGS.find((x) => x.key === key).values[u[key]];
    const penaltyS = n < PENALTY_FROM ? 0 : round(line(n, PENALTY_FROM, PENALTY_START, PENALTY_END), 0.1);
    const windowS = at('windowS');
    let fastS = round(line(n, 1, FAST_START, FAST_END), 0.05);
    if (windowS) fastS = Math.min(fastS, round(windowS * 0.7, 0.05));
    const flip = at('flip');
    return {
      level: n,
      colours: at('colours'),
      clashPct: at('clashPct'),
      windowS,
      rules: at('rules'),
      flipMin: flip[0],
      flipMax: flip[1],
      labels: at('labels'),
      shuffle: at('shuffle'),
      bonusS: at('bonusS'),
      penaltyS: Number(penaltyS.toFixed(1)),
      fastS: Number(fastS.toFixed(2)),
      changes: n === 1 ? [] : steps[n].slice(),
    };
  }

  const NEWS = {
    colours: (s) => `${s.colours} colours`,
    clashPct: (s) => `more clashing cards (${s.clashPct}%)`,
    windowS: (s, p) => (p.windowS ? `less time per card (${s.windowS} s)` : `a ${s.windowS} s limit on each card`),
    rules: (s) => (s.rules === 2 ? 'the WORD rule' : 'the OPPOSITE rule'),
    flip: (s) => `rules flip more often (every ${s.flipMin} to ${s.flipMax} cards)`,
    labels: (s) => (s.labels === 1 ? 'colour names on the buttons' : 'button names printed in a clashing ink'),
    shuffle: (s, p) => (p.shuffle ? `buttons move more often (every ${s.shuffle} cards)` : `buttons change places every ${s.shuffle} cards`),
    bonusS: (s) => `a little less time per right answer (${s.bonusS} s)`,
  };
  // What is new at level n, in words.
  function levelNews(n) {
    if (n <= 1) return '';
    const s = levelSpec(n), p = levelSpec(n - 1);
    const parts = s.changes.map((k) => NEWS[k](s, p));
    if (n === PENALTY_FROM) parts.push('wrong answers now cost time');
    return parts.join(', ');
  }

  const api = { MAX_LEVEL, PENALTY_FROM, WORD_LEVEL, OPP_LEVEL, SETTINGS, levelSpec, levelNews, rng };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ClashLevels = api;
})(typeof window !== 'undefined' ? window : this);
