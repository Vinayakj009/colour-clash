/* Colour Clash game engine: cards, rules, buttons, clock, score, streak and unlocks. No DOM here, so
 * the same code runs the page (app.js shows it) and the Node test scripts (scripts/test.mjs,
 * scripts/simulate.mjs).
 *
 * Time only moves when step(dt) is called, so pausing is exact: the page simply stops calling it.
 * The clock runs only while a card is waiting for an answer (not in the short gap after a right
 * answer, nor while the right button glows after a mistake).
 */
(function (root) {
  'use strict';

  const Levels = typeof module !== 'undefined' && module.exports ? require('./levels.js') : root.ClashLevels;

  // Colour order: the first N are in play at a level with N colours.
  const COLOURS = [
    { key: 'red', word: 'RED', name: 'Red', ink: '#FF5252', sym: '●' },
    { key: 'blue', word: 'BLUE', name: 'Blue', ink: '#4DA3FF', sym: '■' },
    { key: 'green', word: 'GREEN', name: 'Green', ink: '#2FD27A', sym: '▲' },
    { key: 'yellow', word: 'YELLOW', name: 'Yellow', ink: '#FFDA1A', sym: '★' },
    { key: 'purple', word: 'PURPLE', name: 'Purple', ink: '#C084FC', sym: '◆' },
    { key: 'orange', word: 'ORANGE', name: 'Orange', ink: '#FF9433', sym: '⬟' },
  ];
  const CARD_BG = '#1C2130';     // the card is dark in light and dark mode, so every ink reads well

  const RULES = ['ink', 'word', 'opp'];
  const START_CLOCK_S = 45;
  const MAX_CLOCK_S = 60;
  const UNLOCK_RIGHT = 20;       // next level unlocks after 20 right answers at level N in one run
  const POINTS_PER_LEVEL = 10;   // a right answer earns 10 x level points
  const FAST_POINTS = 0.5;       // +50% for a clashing card answered faster than the level's fast time
  const FAST_TIME_S = 0.3;       // extra seconds on the clock for any fast right answer
  const GAP_MS = 250;            // pause after a right answer before the next card
  const REVEAL_MS = 800;         // after a mistake the right button glows this long
  const FLIP_EXTRA_S = 0.5;      // the first card after a rule flip gets this much longer
  const MAX_REPEAT = 2;          // the same word or ink never shows more than twice in a row
  const PRACTICE_CARDS = 6;
  const PRACTICE_SPEC = { level: 0, colours: 3, clashPct: 60, windowS: 0, rules: 1, flipMin: 9, flipMax: 11, labels: 0,
    shuffle: 0, bonusS: 0, penaltyS: 0, fastS: 1.5, changes: [] };

  // ---------- Cards ----------
  // ctx keeps what the generator needs to remember between cards: recent words and inks, the rule
  // in force and how many cards are left before it flips.
  function newContext(spec, rand) {
    return { inks: [], words: [], rule: 'ink', left: spec.rules > 1 ? flipRun(spec, rand) : Infinity, cards: 0, owed: 0 };
  }
  function flipRun(spec, rand) { return spec.flipMin + Math.floor(rand() * (spec.flipMax - spec.flipMin + 1)); }
  const tooMany = (list, x) => list.length >= MAX_REPEAT && list.slice(-MAX_REPEAT).every((v) => v === x);

  // The rule for the next card: flips after a run of cards, never on two cards in a row.
  function nextRule(spec, ctx, rand) {
    const rules = RULES.slice(0, spec.rules);
    if (!rules.includes(ctx.rule)) { ctx.rule = 'ink'; ctx.left = Infinity; }
    if (rules.length < 2) { ctx.rule = 'ink'; ctx.left = Infinity; return false; }
    if (!Number.isFinite(ctx.left)) ctx.left = flipRun(spec, rand); // the level just gained a second rule
    let flipped = false;
    if (ctx.left <= 0) {
      const others = rules.filter((r) => r !== ctx.rule);
      ctx.rule = others[Math.floor(rand() * others.length)];
      ctx.left = flipRun(spec, rand);
      flipped = true;
    }
    ctx.left--;
    return flipped;
  }

  // One card: { word, ink, rule, answer, choices (colours on screen), clash, flipped, windowMs }.
  // Colours are numbers 0..5 (index into COLOURS).
  function makeCard(spec, ctx, rand) {
    const n = spec.colours;
    const randInt = (k) => Math.floor(rand() * k);
    const flipped = nextRule(spec, ctx, rand);
    const rule = ctx.rule;
    // The streak rules sometimes force the other kind of card; "owed" carries the difference forward
    // so the level's share of clashing cards still holds.
    const share = spec.clashPct / 100;
    let clash = rand() < Math.min(1, Math.max(0, share + ctx.owed * 0.5));
    let ink = 0, word = 0, found = false;
    for (let tries = 0; tries < 60 && !found; tries++) {
      if (tries === 30) clash = !clash; // nothing fits the streak rules: try the other kind of card
      ink = randInt(n);
      word = clash ? (ink + 1 + randInt(n - 1)) % n : ink;
      found = !tooMany(ctx.inks, ink) && !tooMany(ctx.words, word);
    }
    let answer, choices;
    if (rule === 'opp') {
      // Two buttons: the ink, and one other colour. The right one is the colour that is NOT the ink.
      const other = (ink + 1 + randInt(n - 1)) % n;
      choices = [ink, other];
      answer = other;
    } else {
      choices = Array.from({ length: n }, (_, i) => i);
      answer = rule === 'word' ? word : ink;
    }
    ctx.owed += share - (word !== ink ? 1 : 0);
    ctx.inks.push(ink); ctx.words.push(word);
    if (ctx.inks.length > 8) { ctx.inks.shift(); ctx.words.shift(); }
    ctx.cards++;
    const windowS = spec.windowS ? spec.windowS + (flipped ? FLIP_EXTRA_S : 0) : 0;
    return { word, ink, rule, answer, choices, clash: word !== ink, flipped, windowMs: Math.round(windowS * 1000) };
  }

  // Button order on screen: a list of colours by position. A reshuffle always changes something.
  function makeLayout(n, rand, shuffled, prev) {
    const order = Array.from({ length: n }, (_, i) => i);
    if (!shuffled) return order;
    for (let tries = 0; tries < 10; tries++) {
      for (let i = n - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
      if (!prev || prev.length !== n || order.some((c, i) => c !== prev[i])) return order;
    }
    return prev.slice(1).concat(prev[0]); // unlucky: move every button one place along instead
  }
  // Ink for the word printed on each button when labels clash: never the button's own colour.
  function makeLabelInks(layout, rand) {
    const n = layout.length;
    const shift = 1 + Math.floor(rand() * (n - 1));
    return layout.map((c) => (c + shift) % n);
  }

  // ---------- A run ----------
  function create(opts) {
    const rand = opts.rand || Math.random;
    const practice = !!opts.practice;
    const level = practice ? 1 : opts.level || 1;

    const g = {
      practice,
      level,
      spec: practice ? PRACTICE_SPEC : Levels.levelSpec(level),
      gt: 0,                         // game time in ms (only advances while playing)
      clock: START_CLOCK_S,          // seconds left (practice has no clock)
      score: 0,
      levelRight: 0,                 // right answers at the current level in this run
      readyFor: 0,                   // the next level this run has earned (0 = none yet)
      over: false,
      card: null,
      cardAge: 0,                    // ms the current card has been waiting (game time)
      phase: 'card',                 // 'card' (waiting for a tap), 'gap' (after a right answer), 'reveal' (after a mistake)
      phaseLeft: 0,
      reveal: null,                  // { answer } while the right button glows
      layout: [],
      labelInks: [],
      sinceShuffle: 0,
      streak: 0,
      practiceLeft: PRACTICE_CARDS,
      stats: { right: 0, wrong: 0, late: 0, rtSum: 0, secs: 0, maxLevel: level, bestStreak: 0,
        clash: [0, 0], match: [0, 0],      // [ms total, count] of right answers on clashing and matching cards
        switched: [0, 0], stayed: [0, 0],  // the same for the first card after a rule flip, and other cards (levels with flips)
        rules: { ink: [0, 0], word: [0, 0], opp: [0, 0] } }, // [right, total] per rule
    };
    let ctx = newContext(g.spec, rand);

    function relayout(force) {
      const n = g.spec.colours;
      if (force || g.layout.length !== n || (g.spec.shuffle && g.sinceShuffle >= g.spec.shuffle)) {
        g.layout = makeLayout(n, rand, !!g.spec.shuffle, g.layout);
        g.labelInks = makeLabelInks(g.layout, rand);
        g.sinceShuffle = 0;
      }
    }
    function next() {
      relayout(false);
      g.sinceShuffle++;
      g.card = makeCard(g.spec, ctx, rand);
      g.cardAge = 0;
      g.phase = 'card';
      g.reveal = null;
    }

    g.setLevel = function (n) {
      g.level = n;
      g.spec = Levels.levelSpec(n);
      g.levelRight = 0;
      g.readyFor = 0;
      g.stats.maxLevel = Math.max(g.stats.maxLevel, n);
      relayout(true);
      next(); // the next card comes from the new level
    };

    g.addClock = function (s) {
      if (practice) return;
      g.clock = Math.max(0, Math.min(MAX_CLOCK_S, g.clock + s));
    };

    g.canTap = () => !g.over && g.phase === 'card';

    // The player tapped a colour. took = reaction time in ms (the page measures it from the paint);
    // defaults to the card's age in game time. Returns what happened, or null if the tap is ignored.
    g.tap = function (colour, took) {
      if (!g.canTap() || !g.card.choices.includes(colour)) return null;
      return answer(colour === g.card.answer, false, took == null ? g.cardAge : took);
    };

    function answer(ok, late, took) {
      const c = g.card, st = g.stats;
      st.rules[c.rule][1]++;
      const events = [];
      let res;
      if (ok) {
        st.right++; st.rtSum += took; st.rules[c.rule][0]++;
        (c.clash ? st.clash : st.match)[0] += took; (c.clash ? st.clash : st.match)[1]++;
        if (g.spec.rules > 1) { const b = c.flipped ? st.switched : st.stayed; b[0] += took; b[1]++; }
        g.streak++;
        st.bestStreak = Math.max(st.bestStreak, g.streak);
        const fast = took < g.spec.fastS * 1000;
        const points = practice ? 0 : Math.round(POINTS_PER_LEVEL * g.level * (fast && c.clash ? 1 + FAST_POINTS : 1));
        const bonus = practice ? 0 : Math.round((g.spec.bonusS + (fast ? FAST_TIME_S : 0)) * 100) / 100;
        g.score += points;
        g.addClock(bonus);
        res = { type: 'right', took, bonus, points, fast, streak: g.streak, colour: c.answer,
          doubled: g.streak >= 2 && (g.streak & (g.streak - 1)) === 0 };
        if (!practice) {
          g.levelRight++;
          if (!g.readyFor && g.level < Levels.MAX_LEVEL && g.levelRight >= UNLOCK_RIGHT) {
            g.readyFor = g.level + 1;
            events.push({ type: 'ready', level: g.level + 1 });
          }
        }
        g.phase = 'gap'; g.phaseLeft = GAP_MS;
      } else {
        if (late) st.late++; else st.wrong++;
        const pen = practice ? 0 : g.spec.penaltyS;
        g.addClock(-pen);
        res = { type: late ? 'late' : 'wrong', answer: c.answer, rule: c.rule, penalty: pen, lostStreak: g.streak };
        g.streak = 0;
        g.phase = 'reveal'; g.phaseLeft = REVEAL_MS;
        g.reveal = { answer: c.answer };
      }
      if (practice) {
        g.practiceLeft--;
        if (g.practiceLeft <= 0) { g.over = true; events.push({ type: 'end' }); }
      }
      if (!practice && g.clock <= 0) { g.over = true; events.push({ type: 'end' }); }
      res.events = events;
      return res;
    }

    // Advance the game by dt milliseconds. Returns the things that happened.
    g.step = function (dt) {
      const events = [];
      if (g.over) return events;
      g.gt += dt;
      g.stats.secs += dt / 1000;
      if (g.phase !== 'card') {
        g.phaseLeft -= dt;
        if (g.phaseLeft <= 0) { next(); events.push({ type: 'next' }); }
        return events;
      }
      g.cardAge += dt;
      if (!practice) {
        g.clock = Math.max(0, g.clock - dt / 1000);
        if (g.clock <= 0) { g.over = true; events.push({ type: 'end' }); return events; }
      }
      if (g.card.windowMs && g.cardAge >= g.card.windowMs) {
        const res = answer(false, true, g.cardAge);
        events.push({ type: 'late', res }, ...res.events);
      }
      return events;
    };

    next();
    return g;
  }

  const api = { create, makeCard, makeLayout, makeLabelInks, newContext, COLOURS, CARD_BG, RULES, START_CLOCK_S, MAX_CLOCK_S,
    UNLOCK_RIGHT, POINTS_PER_LEVEL, FAST_POINTS, FAST_TIME_S, GAP_MS, REVEAL_MS, FLIP_EXTRA_S, MAX_REPEAT, PRACTICE_CARDS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ClashEngine = api;
})(typeof window !== 'undefined' ? window : this);
