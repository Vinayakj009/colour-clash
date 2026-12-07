/* Colour Clash app: screens, input, feedback, saving. The game rules live in engine.js and levels.js.
 * Plain JavaScript, no build step, works offline. */
(() => {
  'use strict';

  const Levels = window.ClashLevels, Engine = window.ClashEngine;
  const MAX_LEVEL = Levels.MAX_LEVEL;
  const C = Engine.COLOURS;
  const STORE = 'colourclash.v1';          // every key this app saves starts with "colourclash."
  const RUN_KEY = 'colourclash.run';       // the run in progress, so closing the app doesn't lose it
  const RELOADS_KEY = 'colourclash.update-reloads';
  const HISTORY_DAYS = 60;
  const MAX_RUNS = 20;
  const POPUP_GUARD_MS = 500;              // the level-up popup ignores input this long
  const BIG_LEVELS = [10, 20, 30, 40, 50];
  const MIN_SAMPLES = 3;                   // clash / switch cost needs at least this many answers of each kind
  const RULE_BADGE = { ink: '🎨 INK', word: '🔤 WORD', opp: '⇄ OPPOSITE' };
  const RULE_NAMES = { ink: '🎨 Ink', word: '🔤 Word', opp: '⇄ Opposite' };

  const $ = (id) => document.getElementById(id);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const dayKey = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const todayKey = () => dayKey(new Date());
  const shortDate = (d) => d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  const mins = (secs) => Math.round(secs / 60);
  const secsFmt = (x) => String(Number(x.toFixed(2))) + ' s';
  const playedFmt = (secs) => (secs <= 0 ? '0 min' : secs < 60 ? 'under 1 min' : mins(secs) + ' min');
  const numFmt = (n) => Number(n).toLocaleString('en-GB');
  const msFmt = (ms) => (ms == null ? '–' : (ms / 1000).toFixed(2) + ' s');
  const costFmt = (ms) => (ms == null ? '–' : (ms >= 0 ? '+' : '−') + Math.abs(Math.round(ms)) + ' ms');
  const avg = (b) => (b && b[1] ? b[0] / b[1] : null);
  const cost = (slow, fast) => (slow && fast && slow[1] >= MIN_SAMPLES && fast[1] >= MIN_SAMPLES ? avg(slow) - avg(fast) : null);

  // ---------- Saved state ----------
  const pairs = (keys) => Object.fromEntries(keys.map((k) => [k, [0, 0]]));
  function defaults() {
    return { v: 1, unlocked: 1, startLevel: null, best: 0, bestStreak: 0, runs: [], runCount: 0, dailySecs: {},
      right: 0, cards: 0, rt: pairs(['all', 'clash', 'match', 'switched', 'stayed']), rules: pairs(['ink', 'word', 'opp']),
      settings: { sound: true, help: false }, onboarded: false };
  }
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE));
      if (s && s.v === 1) {
        const d = defaults();
        return Object.assign(d, s, { settings: Object.assign(d.settings, s.settings), rt: Object.assign(d.rt, s.rt), rules: Object.assign(d.rules, s.rules) });
      }
    } catch (e) { /* fall through */ }
    return defaults();
  }
  let S = load();
  function save() { try { localStorage.setItem(STORE, JSON.stringify(S)); } catch (e) { /* storage full or blocked */ } }
  const startLevel = () => Math.min(S.unlocked, S.startLevel || S.unlocked);

  function pruneHistory() {
    const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - HISTORY_DAYS);
    const c = dayKey(cutoff);
    for (const k of Object.keys(S.dailySecs)) if (k < c) delete S.dailySecs[k];
  }

  // ---------- Screens and the phone's back button ----------
  // The app keeps one extra "guard" history entry, so "back" lands on our popstate handler instead
  // of closing the app. We never call history.back() ourselves; only the back button removes it.
  let navPushed = false;
  function pushNav() { if (!navPushed) { history.pushState({ cc: 1 }, ''); navPushed = true; } }
  function show(id) {
    document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
    if (id !== 'home') pushNav();
  }
  const isScreen = (id) => $(id).classList.contains('active');

  // ---------- Sound (generated, no files) ----------
  let actx = null;
  function audio() {
    if (!S.settings.sound) return null;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
      return actx;
    } catch (e) { return null; }
  }
  function tone(freq, start, dur, type = 'sine', vol = 0.16) {
    const a = audio(); if (!a) return;
    const t = a.currentTime + start;
    const o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(a.destination);
    o.start(t); o.stop(t + dur + 0.05);
  }
  // Brass-like note for the streak horns (as in Spelling Bee).
  function horn(freq, start, dur) {
    const a = audio(); if (!a) return;
    const t = a.currentTime + start;
    const f = a.createBiquadFilter(), g = a.createGain();
    f.type = 'lowpass'; f.frequency.setValueAtTime(600, t); f.frequency.linearRampToValueAtTime(2600, t + 0.08);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.14, t + 0.05);
    g.gain.setValueAtTime(0.14, t + dur - 0.08); g.gain.linearRampToValueAtTime(0, t + dur);
    f.connect(g).connect(a.destination);
    [1, 1.005, 0.5].forEach((m) => {
      const o = a.createOscillator();
      o.type = 'sawtooth'; o.frequency.value = freq * m;
      o.connect(f); o.start(t); o.stop(t + dur + 0.05);
    });
  }
  const sfx = {
    right: () => { tone(880, 0, 0.09, 'triangle'); tone(1320, 0.05, 0.12, 'triangle'); },
    wrong: () => tone(180, 0, 0.22, 'square', 0.08),
    tick: () => tone(1000, 0, 0.04, 'sine', 0.06),
    flip: () => { tone(1175, 0, 0.16, 'sine', 0.12); tone(1568, 0.09, 0.22, 'sine', 0.12); },
    level: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.18, 'triangle')),
    horns: () => { horn(392, 0, 0.22); horn(392, 0.25, 0.22); horn(523, 0.5, 0.6); },
    end: () => [523, 392, 330].forEach((f, i) => tone(f, i * 0.14, 0.25, 'triangle')),
  };

  // ---------- Feedback ----------
  function floatText(text, cls) {
    const el = document.createElement('span');
    el.className = cls; el.textContent = text;
    $('float').appendChild(el);
    setTimeout(() => el.remove(), 850);
  }
  function restartAnim(el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
  // Star burst from the middle of the play area (big one for a doubled streak), as in Spelling Bee.
  function celebrate(big) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const b = $('burst');
    b.innerHTML = '';
    const bits = big ? ['🎺', '🎉', '🔥', '⭐', '🏆'] : ['⭐', '🌟', '✨', '🎉', '🎨'];
    const n = big ? 24 : 12;
    for (let i = 0; i < n; i++) {
      const s = document.createElement('span');
      const ang = (Math.PI * 2 * i) / n;
      const dist = (big ? 130 : 90) + Math.random() * 60;
      s.textContent = pick(bits);
      s.style.setProperty('--dx', Math.cos(ang) * dist + 'px');
      s.style.setProperty('--dy', Math.sin(ang) * dist + 'px');
      s.style.setProperty('--rot', Math.random() * 360 - 180 + 'deg');
      b.appendChild(s);
    }
    clearTimeout(celebrate.t);
    celebrate.t = setTimeout(() => (b.innerHTML = ''), 1200);
  }
  function setMessage(text, cls) {
    const m = $('message');
    m.textContent = text;
    m.className = 'message ' + (cls || '');
    clearTimeout(setMessage.t);
    if (text) setMessage.t = setTimeout(() => { m.textContent = ''; }, cls === 'big' ? 2200 : 1200);
  }

  // ---------- A run ----------
  // RUN = { g: engine, practice, upTo: level the "↑" button goes to, popup: level being offered,
  //         popupAt: when it opened, newUnlocks: [levels], bestBefore, streakBefore, paintedAt }
  let RUN = null;

  function startRun(practice) {
    const lvl = practice ? 1 : startLevel();
    RUN = {
      g: Engine.create({ level: lvl, practice }),
      practice, upTo: 0, popup: 0, popupAt: 0, newUnlocks: [], bestBefore: S.best, streakBefore: S.bestStreak, paintedAt: 0,
    };
    $('upBtn').hidden = true;
    $('practiceNote').hidden = !practice;
    $('play').classList.toggle('practice', practice);
    $('float').innerHTML = ''; $('burst').innerHTML = '';
    setMessage('');
    show('play');
    lastFrame = performance.now();
    renderCard();
    renderHud(true);
  }

  const running = () => RUN && !RUN.g.over && isScreen('play') && !document.hidden && !popupOpen() && !askOpen();

  // Draws the current card and the buttons. Reaction time is measured from the frame after the card
  // is painted (two animation frames later), so stats are accurate to a few ms.
  function renderCard(redraw) {
    if (!RUN) return;
    const g = RUN.g, c = g.card;
    const card = $('card'), badge = $('ruleBadge');
    card.className = 'card rule-' + c.rule;
    badge.className = 'rule-badge rule-' + c.rule;
    badge.textContent = RULE_BADGE[c.rule];
    $('word').textContent = C[c.word].word;
    $('word').style.color = C[c.ink].ink;
    $('wordSym').textContent = S.settings.help ? C[c.ink].sym : '';
    $('wordSym').style.color = C[c.ink].ink;
    $('windowTrack').classList.toggle('off', !c.windowMs);
    renderWindow();
    renderButtons();
    if (c.flipped && !redraw) { restartAnim(badge, 'pulse'); sfx.flip(); }
    RUN.paintedAt = 0;
    const run = RUN;
    requestAnimationFrame(() => requestAnimationFrame((t) => { if (RUN === run && run.g.card === c) run.paintedAt = performance.now(); }));
  }
  function renderButtons() {
    const g = RUN.g, c = g.card, n = g.layout.length, labels = g.spec.labels;
    const box = $('btns');
    box.classList.toggle('c3', n === 3 || n > 4);
    box.innerHTML = g.layout.map((col, pos) => {
      const k = C[col];
      const on = c.choices.includes(col);
      let lbl = '';
      if (labels === 1) lbl = `<span class="lbl">${k.word}</span>`;
      else if (labels === 2) lbl = `<span class="lbl clash" style="color:${C[g.labelInks[pos]].ink}">${k.word}</span>`;
      const sym = S.settings.help ? `<span class="sym">${k.sym}</span>` : '';
      return `<button class="cbtn${on ? '' : ' off'}" data-colour="${col}" data-pos="${pos}" style="background:${k.ink}" aria-label="${k.name}"${on ? '' : ' tabindex="-1" aria-hidden="true"'}>` +
        `<span class="num">${pos + 1}</span>${sym}${lbl}</button>`;
    }).join('');
  }
  function renderWindow() {
    const g = RUN.g, c = g.card;
    if (!c.windowMs) return;
    const left = g.phase === 'card' ? Math.max(0, 1 - g.cardAge / c.windowMs) : 0;
    const bar = $('windowBar');
    bar.style.width = left * 100 + '%';
    bar.classList.toggle('low', left < 0.3);
  }

  // The player chose a colour (tap or key). Taps between cards are ignored, never counted wrong.
  function choose(colour) {
    if (!running()) return;
    const g = RUN.g;
    const took = RUN.paintedAt ? performance.now() - RUN.paintedAt : g.cardAge;
    const btn = document.querySelector(`.cbtn[data-colour="${colour}"]`);
    const res = g.tap(colour, Math.max(0, took));
    if (!res) return;
    if (btn) { btn.classList.add('down'); setTimeout(() => btn.classList.remove('down'), 120); }
    handle(res, btn);
  }
  function choosePos(pos) {
    if (!RUN) return;
    const col = RUN.g.layout[pos];
    if (col !== undefined) choose(col);
  }

  function handle(res, btn) {
    const card = $('card');
    if (res.type === 'right') {
      card.classList.remove('bad'); restartAnim(card, 'good');
      if (!RUN.practice) floatText('+' + secsFmt(res.bonus), 'good');
      if (res.points) floatText('+' + res.points, 'pts');
      if (!RUN.practice) restartAnim($('timerText'), 'bump');
      if (res.doubled) {
        sfx.horns(); celebrate(true);
        setMessage(`🎺 ${res.streak} in a row! 🎺`, 'big');
        restartAnim($('streak'), 'boom');
      } else {
        sfx.right(); celebrate(false);
        setMessage(res.fast && !RUN.practice ? pick(['Lightning!', 'So quick!', 'Speedy!']) : pick(['Great job!', 'Super!', 'You got it!', 'Well done!', 'Amazing!', 'Nice!', 'Brilliant!']), 'good');
      }
    } else {
      sfx.wrong();
      card.classList.remove('good'); card.classList.add('bad'); restartAnim(card, 'shake');
      if (btn) restartAnim(btn, 'miss');
      const right = document.querySelector(`.cbtn[data-colour="${res.answer}"]`);
      if (right) right.classList.add('glow');
      if (res.penalty) floatText('−' + secsFmt(res.penalty), 'bad');
      const name = C[res.answer].name;
      const why = res.rule === 'word' ? `The word said ${name}` : res.rule === 'opp' ? `Not the ink: ${name}` : `The ink was ${name}`;
      setMessage((res.type === 'late' ? 'Too slow! ' : '') + why + (res.lostStreak >= 2 ? ` (streak was ${res.lostStreak})` : ''), 'bad');
    }
    renderHud();
    onEvents(res.events);
  }

  function onEvents(events) {
    for (const e of events) {
      if (e.type === 'ready') onReady(e.level);
      else if (e.type === 'late') handle(e.res, null);
      else if (e.type === 'next') { $('card').classList.remove('good', 'bad'); renderCard(); }
      else if (e.type === 'end') { if (RUN && RUN.practice) setTimeout(() => finishRun('time'), 700); else finishRun('time'); }
    }
  }

  // The run has earned the next level.
  function onReady(level) {
    if (level > S.unlocked) {
      S.unlocked = level;
      if (S.startLevel && S.startLevel >= level - 1) S.startLevel = null; // keep starting at the top
      save();
      RUN.newUnlocks.push(level);
      openPopup(level);
    } else {
      RUN.upTo = level; // already unlocked before: offer it quietly
      renderHud(true);
    }
  }

  function goUp(level) {
    const g = RUN.g;
    g.setLevel(level);
    RUN.upTo = 0;
    if (g.phase === 'card') renderCard(); // otherwise the new level's card shows after the gap
    renderHud(true);
  }

  let lastShownSec = -1;
  function renderHud(force) {
    if (!RUN) return;
    const g = RUN.g;
    const sec = Math.ceil(g.clock);
    if (sec !== lastShownSec || force) {
      $('timerText').textContent = sec;
      if (!RUN.practice && sec <= 5 && sec > 0 && sec < lastShownSec) sfx.tick();
      lastShownSec = sec;
    }
    const bar = $('timerBar');
    bar.style.width = Math.max(0, Math.min(1, g.clock / Engine.MAX_CLOCK_S)) * 100 + '%';
    bar.classList.toggle('low', !RUN.practice && g.clock < 10 && g.clock >= 5);
    bar.classList.toggle('critical', !RUN.practice && g.clock < 5);
    bar.classList.toggle('paused', g.phase !== 'card');
    $('scoreText').textContent = numFmt(g.score);
    $('streakNum').textContent = g.streak;
    $('streak').classList.toggle('hot', g.streak >= 2);
    $('levelBadge').textContent = 'L' + g.level;
    const up = $('upBtn');
    up.hidden = !RUN.upTo;
    if (RUN.upTo) up.textContent = '↑ Level ' + RUN.upTo;
    let note = '';
    if (!RUN.practice) {
      if (g.level >= MAX_LEVEL) note = 'Top level!';
      else if (!g.readyFor) { const n = Engine.UNLOCK_RIGHT - g.levelRight; note = `L${g.level + 1} in ${n} right`; }
    } else note = `${Math.max(0, g.practiceLeft)} to go`;
    $('nextNote').textContent = note;
  }

  function runResult() {
    const g = RUN.g, st = g.stats;
    const total = st.right + st.wrong + st.late;
    return {
      at: Date.now(), score: g.score, level: st.maxLevel, right: st.right, total,
      avg: st.right ? Math.round(st.rtSum / st.right) : null, streak: st.bestStreak, secs: Math.round(st.secs),
      clashCost: cost(st.clash, st.match), switchCost: cost(st.switched, st.stayed),
      sums: { all: [st.rtSum, st.right], clash: st.clash, match: st.match, switched: st.switched, stayed: st.stayed }, rules: st.rules,
    };
  }
  function recordRun(r) {
    S.right += r.right; S.cards += r.total;
    if (r.sums) for (const k of Object.keys(S.rt)) if (r.sums[k]) { S.rt[k][0] += r.sums[k][0]; S.rt[k][1] += r.sums[k][1]; }
    if (r.rules) for (const k of Object.keys(S.rules)) if (r.rules[k]) { S.rules[k][0] += r.rules[k][0]; S.rules[k][1] += r.rules[k][1]; }
    const slim = Object.assign({}, r); delete slim.sums; delete slim.rules;
    if (slim.clashCost != null) slim.clashCost = Math.round(slim.clashCost);
    if (slim.switchCost != null) slim.switchCost = Math.round(slim.switchCost);
    S.runs.unshift(slim);
    S.runs.length = Math.min(S.runs.length, MAX_RUNS);
    S.runCount++;
    if (r.score > S.best) S.best = r.score;
    if (r.streak > S.bestStreak) S.bestStreak = r.streak;
    save();
  }
  // Keep the run in progress on the phone, so a closed app still counts its score.
  function saveRunSnapshot() {
    try {
      if (RUN && !RUN.practice && !RUN.g.over && RUN.g.stats.secs >= 1) localStorage.setItem(RUN_KEY, JSON.stringify(runResult()));
      else localStorage.removeItem(RUN_KEY);
    } catch (e) { /* ignore */ }
  }

  function finishRun(reason) {
    if (!RUN) return;
    const g = RUN.g;
    g.over = true;
    closePopup();
    const r = runResult();
    const { practice, bestBefore, streakBefore } = RUN;
    const newUnlocks = RUN.newUnlocks.slice();
    RUN = null;
    try { localStorage.removeItem(RUN_KEY); } catch (e) { /* ignore */ }
    if (practice) { S.onboarded = true; save(); }
    else recordRun(r);
    sfx.end();
    renderSummary(r, { practice, reason, newUnlocks,
      newBest: !practice && r.score > bestBefore && r.score > 0,
      newStreak: !practice && r.streak > streakBefore && r.streak >= 2 });
    show('summary');
  }

  function renderSummary(r, o) {
    $('summary').classList.toggle('practice', o.practice);
    $('sumEmoji').textContent = o.practice ? '👍' : o.newBest ? '🏆' : o.reason === 'stopped' ? '🛑' : '⏱';
    $('sumTitle').textContent = o.practice ? 'Practice done!' : o.reason === 'stopped' ? 'Run stopped' : "Time's up!";
    $('sumScore').textContent = numFmt(r.score);
    $('sumScore').parentElement.hidden = o.practice;
    const badges = [];
    if (o.newBest) badges.push('New best score!');
    if (o.newStreak) badges.push(`New best streak: ${r.streak}!`);
    for (const l of o.newUnlocks) badges.push(`Level ${l} unlocked`);
    if (o.practice) badges.push('You are ready to play');
    $('sumBadges').innerHTML = badges.map((b) => `<span>${b}</span>`).join('');
    $('sumLevel').textContent = r.level;
    $('sumLevel').parentElement.hidden = o.practice;
    $('sumCards').textContent = r.total ? `${r.total} (${r.right} right)` : '0';
    $('sumAcc').textContent = r.total ? Math.round((r.right / r.total) * 100) + '%' : '–';
    $('sumRt').textContent = msFmt(r.avg);
    $('sumClash').textContent = costFmt(r.clashCost);
    $('sumStreak').textContent = '🔥 ' + r.streak;
    $('againBtn').textContent = o.practice ? "Let's play ▶" : 'Play again ▶';
  }

  // ---------- Level-up popup ----------
  const popupOpen = () => $('levelOverlay').classList.contains('active');
  const chip = (col) => `<b class="chip" style="background:${C[col].ink}">${C[col].name}</b>`;
  const mini = (rule, word, ink, ans) => `<div class="mini"><div class="mini-card"><small>${RULE_BADGE[rule]}</small><span style="color:${C[ink].ink}">${C[word].word}</span></div><div class="mini-ans">${ans}</div></div>`;
  function openPopup(level) {
    RUN.popup = level;
    RUN.popupAt = performance.now();
    const big = BIG_LEVELS.includes(level);
    const cur = RUN.g.level;
    $('levelOverlay').classList.toggle('big', big);
    $('lvlEmoji').textContent = big ? '🎺🏆🎺' : '🎉';
    $('lvlTitle').textContent = big ? `Level ${level}! Amazing!` : `Level ${level} unlocked!`;
    const news = Levels.levelNews(level);
    let text = news ? `What's new: ${news}.` : '';
    let ex = '';
    if (level === Levels.WORD_LEVEL) {
      text = 'New rule: when the badge says 🔤 WORD, tap the colour the word says, not the ink. The rule flips now and then, so watch the badge.';
      ex = mini('ink', 1, 0, 'tap ' + chip(0)) + mini('word', 1, 0, 'tap ' + chip(1));
    } else if (level === Levels.OPP_LEVEL) {
      text = 'New rule: when the badge says ⇄ OPPOSITE, only two buttons show. Tap the one that is NOT the ink.';
      ex = mini('opp', 2, 0, chip(0) + ' or ' + chip(3) + ': tap ' + chip(3));
    }
    $('lvlText').textContent = text;
    $('lvlExample').innerHTML = ex;
    $('lvlExample').hidden = !ex;
    $('lvlGo').textContent = `Go to level ${level}`;
    $('lvlStay').textContent = `Stay on level ${cur}`;
    const ov = $('levelOverlay');
    ov.classList.add('active', 'wait');
    setTimeout(() => ov.classList.remove('wait'), POPUP_GUARD_MS);
    if (document.activeElement) document.activeElement.blur();
    if (big) sfx.horns(); else setTimeout(sfx.level, 150);
  }
  function closePopup() { $('levelOverlay').classList.remove('active', 'wait', 'big'); }
  function popupReady() { return popupOpen() && performance.now() - RUN.popupAt >= POPUP_GUARD_MS; }
  function popupChoose(go) {
    if (!popupReady()) return;
    const level = RUN.popup;
    closePopup();
    RUN.popup = 0;
    if (go) goUp(level);
    else { RUN.upTo = level; renderHud(true); } // stay: a small "↑ Level N" button lets them go later
    lastFrame = performance.now();
  }

  // ---------- Yes / No popup ----------
  let askCb = null;
  const askOpen = () => $('askOverlay').classList.contains('active');
  function ask({ emoji, title, text, yes, no }, cb) {
    $('askEmoji').textContent = emoji || '';
    $('askTitle').textContent = title;
    $('askText').textContent = text || '';
    $('askYes').textContent = yes;
    $('askNo').textContent = no || '';
    $('askNo').hidden = !no;
    askCb = cb || null;
    $('askOverlay').classList.add('active');
    if (document.activeElement) document.activeElement.blur();
  }
  function answer(yes) {
    $('askOverlay').classList.remove('active');
    lastFrame = performance.now();
    const cb = askCb; askCb = null;
    if (cb) cb(yes);
    if (RUN && RUN.g.phase === 'card') renderCard(true); // the card shows afresh, and its reaction time restarts
    if (updateReady) applyUpdate();
  }
  // Leaving a run always asks first ("Keep playing" is the big default).
  function confirmLeave() {
    if (askOpen()) return;
    if (!isScreen('play') || !RUN) { goHome(); return; }
    ask({
      emoji: '🛑', title: 'Stop playing?',
      text: RUN.practice ? 'The practice is paused.' : `The game is paused. ${Math.ceil(RUN.g.clock)} s left on the clock.`,
      yes: 'Keep playing', no: 'Stop',
    }, (keep) => {
      if (keep) return;
      if (RUN.practice) { RUN = null; S.onboarded = true; save(); goHome(); }
      else finishRun('stopped');
    });
  }

  // ---------- Main loop ----------
  let lastFrame = performance.now();
  let activeMs = 0, unsavedSecs = 0;
  function tick() {
    requestAnimationFrame(tick);
    const now = performance.now();
    const dt = Math.min(now - lastFrame, 100); // a long stall (e.g. a slow phone) never jumps the game
    lastFrame = now;
    if (!running()) return;
    // Daily play time: counts only while actually playing.
    activeMs += dt;
    if (activeMs >= 1000) {
      const whole = Math.floor(activeMs / 1000);
      activeMs -= whole * 1000;
      const k = todayKey();
      S.dailySecs[k] = (S.dailySecs[k] || 0) + whole;
      if ((unsavedSecs += whole) >= 5) { unsavedSecs = 0; save(); saveRunSnapshot(); }
    }
    onEvents(RUN.g.step(dt));
    if (RUN) { renderWindow(); renderHud(); }
  }

  document.addEventListener('visibilitychange', () => {
    lastFrame = performance.now();
    if (document.hidden) { save(); saveRunSnapshot(); return; }
    if (isScreen('play') && RUN && !RUN.g.over && !askOpen() && !popupOpen()) {
      // Back from the background in the middle of a run: wait until the player is ready.
      ask({ emoji: '⏸️', title: 'Paused', text: RUN.practice ? 'Ready when you are.' : `${Math.ceil(RUN.g.clock)} s left on the clock.`, yes: 'Continue ▶' });
    }
  });
  window.addEventListener('pagehide', () => { save(); saveRunSnapshot(); });

  // ---------- Home ----------
  function goHome() {
    closePopup();
    RUN = null;
    renderHome();
    show('home');
    if (updateReady) applyUpdate();
  }
  function renderHome() {
    const lvl = startLevel();
    $('homeLevel').textContent = lvl;
    $('homeLevelNote').textContent = lvl < S.unlocked ? `Chosen in settings · highest is ${S.unlocked}` : S.unlocked > 1 ? 'Your highest level' : '';
    $('statBest').textContent = numFmt(S.best);
    $('statHigh').textContent = S.unlocked;
    $('statStreak').textContent = S.bestStreak;
    $('statToday').textContent = 'Today: ' + playedFmt(S.dailySecs[todayKey()] || 0) + ' played';
  }

  // ---------- Settings ----------
  let pickShown = null;
  const ROWS = [
    ['colours', 'Colours in play', (v) => String(v)],
    ['clashPct', 'Clashing cards', (v) => v + '%'],
    ['windowS', 'Time per card', (v) => (v ? v + ' s' : 'no limit')],
    ['rules', 'Rules', (v) => ['INK', 'INK and WORD', 'INK, WORD and OPPOSITE'][v - 1]],
    ['flip', 'Rule flips', (v, s) => (s.rules > 1 ? `every ${s.flipMin} to ${s.flipMax} cards` : 'none')],
    ['labels', 'Buttons', (v) => ['plain colours', 'colour names', 'names in a clashing ink'][v]],
    ['shuffle', 'Buttons move', (v) => (v ? `every ${v} cards` : 'never')],
    ['bonusS', 'Time for a right answer', (v) => '+' + secsFmt(v)],
    ['penaltyS', 'Mistake or too slow', (v) => (v ? '−' + secsFmt(v) : 'no penalty')],
  ];
  function renderSettings() {
    const cur = startLevel();
    if (pickShown === null) pickShown = cur;
    let html = '';
    for (let n = 1; n <= MAX_LEVEL; n++) {
      const locked = n > S.unlocked;
      html += `<button data-level="${n}" class="${n === cur ? 'on' : ''}" ${locked ? 'disabled aria-label="Level ' + n + ', locked"' : 'aria-label="Level ' + n + '"'}>${n}</button>`;
    }
    $('levelGrid').innerHTML = html;
    $('levelPickInfo').textContent = `Play starts at level ${cur}` + (cur === S.unlocked ? ' (your highest).' : `. Your highest is ${S.unlocked}.`) +
      (S.unlocked < MAX_LEVEL ? ` Levels above ${S.unlocked} are locked.` : '');
    renderLevelDetail(pickShown);
    $('optSound').checked = !!S.settings.sound;
    $('optHelp').checked = !!S.settings.help;
    renderInstall();
    offlineStatus();
  }
  function renderLevelDetail(n) {
    const s = Levels.levelSpec(n);
    const news = Levels.levelNews(n);
    const changed = new Set(s.changes);
    if (n === Levels.PENALTY_FROM) changed.add('penaltyS');
    $('levelDetail').innerHTML = `<b>Level ${n}</b>${news ? ' · new: ' + news : ''}<table>` +
      ROWS.map(([k, label, f]) => `<tr class="${changed.has(k) ? 'new' : ''}"><td>${label}</td><td>${f(s[k], s)}</td></tr>`).join('') +
      `<tr><td>Points for a right answer</td><td>${Engine.POINTS_PER_LEVEL * n} · fast clash ${Engine.POINTS_PER_LEVEL * n * (1 + Engine.FAST_POINTS)}</td></tr>` +
      `<tr><td>Fast answer (+${secsFmt(Engine.FAST_TIME_S)})</td><td>under ${secsFmt(s.fastS)}</td></tr></table>`;
  }

  // ---------- Stats ----------
  function renderStats() {
    $('stBest').textContent = numFmt(S.best);
    $('stHigh').textContent = S.unlocked;
    $('stStreak').textContent = S.bestStreak;
    $('stRuns').textContent = S.runCount;
    $('stAcc').textContent = S.cards ? Math.round((S.right / S.cards) * 100) + '%' : '–';
    $('stRt').textContent = msFmt(avg(S.rt.all));
    $('stClash').textContent = costFmt(cost(S.rt.clash, S.rt.match));
    $('stSwitch').textContent = costFmt(cost(S.rt.switched, S.rt.stayed));
    $('ruleBars').innerHTML = ['ink', 'word', 'opp'].map((k) => {
      const [r, t] = S.rules[k];
      const pct = t ? Math.round((r / t) * 100) : 0;
      const from = k === 'word' ? Levels.WORD_LEVEL : k === 'opp' ? Levels.OPP_LEVEL : 1;
      return `<div class="op-row"><span class="op-name">${RULE_NAMES[k]}</span><span class="op-track"><span class="op-fill" style="width:${pct}%"></span></span>` +
        `<span class="op-num">${t ? pct + '%' : from > 1 ? 'L' + from + '+' : '–'}<small>${t ? ` ${r}/${t}` : ''}</small></span></div>`;
    }).join('');
    renderHistory();
    $('runRows').innerHTML = S.runs.slice(0, 10).map((r) => {
      const d = new Date(r.at);
      const when = dayKey(d) === todayKey() ? d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
      return `<tr><td>${when}</td><td>${numFmt(r.score)}</td><td>${r.level}</td><td>${r.total ? `${r.right}/${r.total}` : '–'}</td><td>${costFmt(r.clashCost)}</td></tr>`;
    }).join('');
    $('noRuns').hidden = S.runs.length > 0;
  }
  // "Last 30 days": a bar per day (oldest on the left, today on the right), plus totals.
  function renderHistory() {
    const today = new Date();
    const days = [];
    for (let i = 29; i >= 0; i--) { const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i); const k = dayKey(d); days.push({ d, s: S.dailySecs[k] || 0, i }); }
    const max = Math.max(60, ...days.map((x) => x.s));
    const chart = $('historyChart');
    chart.innerHTML = days.map((x, idx) => {
      const h = x.s ? Math.max(4, Math.round((x.s / max) * 100)) : 0;
      const label = x.i % 7 === 0 ? (x.i === 0 ? 'Today' : x.d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })) : '';
      return `<button class="hbar${x.i === 0 ? ' today' : ''}" data-idx="${idx}" aria-label="${shortDate(x.d)}: ${playedFmt(x.s)}">` +
        `<span class="hfill" style="height:${h}%"></span><span class="hlabel">${label}</span></button>`;
    }).join('');
    const showDay = (x) => { $('historyDetail').textContent = `${shortDate(x.d)}: ${playedFmt(x.s)} played`; };
    chart.onclick = (e) => {
      const b = e.target.closest('.hbar'); if (!b) return;
      chart.querySelectorAll('.hbar.sel').forEach((el) => el.classList.remove('sel'));
      b.classList.add('sel'); showDay(days[+b.dataset.idx]);
    };
    showDay(days[29]);
    const played = days.filter((x) => x.s > 0);
    const total = days.reduce((t, x) => t + x.s, 0);
    // Daily streak: days in a row with any play, counting back from today (or yesterday if today has none yet).
    let streak = 0;
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    if (!S.dailySecs[dayKey(d)]) d.setDate(d.getDate() - 1);
    while (S.dailySecs[dayKey(d)]) { streak++; d.setDate(d.getDate() - 1); }
    $('historyTotals').textContent = `Total: ${playedFmt(total)} in 30 days · Average: ${played.length ? playedFmt(total / played.length) : '0 min'} on days played (${played.length}) · Daily streak: ${streak} day${streak === 1 ? '' : 's'}`;
  }

  // ---------- Install as an app ----------
  let installPrompt = null, justInstalled = false;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; if (isScreen('settings')) renderInstall(); });
  window.addEventListener('appinstalled', () => { installPrompt = null; justInstalled = true; renderInstall(); });
  const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function renderInstall() {
    const b = $('installBtn'), h = $('installHint');
    if (isInstalled()) { b.disabled = true; b.textContent = '✓ Installed'; h.textContent = 'You are using the installed app.'; return; }
    if (justInstalled) { b.disabled = true; b.textContent = '✓ Installed'; h.textContent = 'Open Colour Clash from the home screen.'; return; }
    b.textContent = '📲 Install app';
    if (installPrompt) { b.disabled = false; h.textContent = 'Adds Colour Clash to the home screen, and it works without internet.'; return; }
    b.disabled = true;
    h.textContent = isIOS()
      ? 'On iPhone or iPad: tap the Share button in Safari, then "Add to Home Screen".'
      : 'Install is not offered here. Open the app in Chrome on Android (or Chrome/Edge on a computer), then try again, or use the browser menu: "Add to Home screen" / "Install app".';
  }
  async function installApp() {
    if (!installPrompt) return;
    installPrompt.prompt();
    try { await installPrompt.userChoice; } catch (e) { /* ignore */ }
    installPrompt = null;
    renderInstall();
  }

  // ---------- Offline status ----------
  function runningVersion() {
    const sw = navigator.serviceWorker && navigator.serviceWorker.controller;
    if (!sw) return Promise.resolve(null);
    return new Promise((res) => {
      const ch = new MessageChannel();
      const done = (v) => { clearTimeout(t); res(v); };
      const t = setTimeout(() => done(null), 1500);
      ch.port1.onmessage = (e) => done(e.data && e.data.version);
      sw.postMessage('version', [ch.port2]);
    });
  }
  async function offlineStatus() {
    const el = $('offlineState');
    if (!('serviceWorker' in navigator) || !window.caches) { el.textContent = 'This browser cannot save the app for offline use here.'; return; }
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg || !reg.active) { el.textContent = 'Not saved for offline use yet. Open the app once with internet (over https).'; return; }
    const v = await runningVersion();
    const keys = await caches.keys();
    const key = keys.find((k) => k.startsWith('colour-clash-'));
    const ver = v || (key && key.replace('colour-clash-', ''));
    el.textContent = ver ? `Ready to use offline. Version ${ver}.` : 'Saving for offline use…';
    if (updateReady || reg.waiting || reg.installing) el.textContent += ' A new version is downloading and will open on the home screen.';
  }

  // ---------- Keyboard ----------
  // 1 to 6 press the buttons by position. Letter keys are not used: typing R for red would let a
  // player answer from the word.
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key;
    if (popupOpen()) {
      // Only Enter (go) and Esc (stay) answer the level popup; number keys never do.
      e.preventDefault();
      if (!e.repeat && k === 'Enter') popupChoose(true);
      else if (!e.repeat && k === 'Escape') popupChoose(false);
      return;
    }
    if (askOpen()) {
      if (k === 'Enter' || k === 'Escape') { e.preventDefault(); if (!e.repeat) answer(true); }
      else if (/^\d$/.test(k) || k === ' ') e.preventDefault();
      return;
    }
    if (isScreen('play')) {
      if (/^[1-6]$/.test(k)) { e.preventDefault(); if (!e.repeat) choosePos(Number(k) - 1); }
      else if (k === 'Escape') { e.preventDefault(); confirmLeave(); }
      else if (k === ' ' || k === 'Enter') e.preventDefault();
      return;
    }
    if (isScreen('summary') && k === 'Enter' && !e.repeat) { e.preventDefault(); startRun(false); }
  });

  // ---------- Updates ----------
  // A new version takes over in the background (sw.js: skipWaiting + clients.claim). Reload straight
  // away if the player is on the home screen, otherwise the next time they get there.
  let updateReady = false;
  function canReloadNow() { return isScreen('home') && !RUN && !popupOpen() && !askOpen(); }
  function applyUpdate() {
    if (!canReloadNow()) { updateReady = true; return; }
    let recent = []; // loop guard: at most 3 update reloads in any minute
    try { recent = JSON.parse(sessionStorage.getItem(RELOADS_KEY) || '[]').filter((t) => Date.now() - t < 60000); } catch (e) { /* ignore */ }
    if (recent.length >= 3) { updateReady = false; return; }
    sessionStorage.setItem(RELOADS_KEY, JSON.stringify([...recent, Date.now()]));
    location.reload();
  }

  // ---------- Wire up ----------
  $('startBtn').onclick = () => startRun(false);
  $('againBtn').onclick = () => startRun(false);
  $('sumHome').onclick = goHome;
  $('homeBtn').onclick = confirmLeave;
  $('upBtn').onclick = () => { if (running() && RUN.upTo) goUp(RUN.upTo); };
  $('askYes').onclick = () => answer(true);
  $('askNo').onclick = () => answer(false);
  $('lvlGo').onclick = () => popupChoose(true);
  $('lvlStay').onclick = () => popupChoose(false);
  // Buttons answer on pointerdown, not click, so phone taps aren't delayed.
  $('btns').addEventListener('pointerdown', (e) => {
    const b = e.target.closest('.cbtn'); if (!b) return;
    e.preventDefault();
    choose(Number(b.dataset.colour));
  });
  const openSettings = () => { pickShown = null; renderSettings(); show('settings'); $('settings').querySelector('.settings-body').scrollTop = 0; };
  const openStats = () => { renderStats(); show('stats'); $('stats').querySelector('.settings-body').scrollTop = 0; };
  $('gearBtn').onclick = openSettings;
  $('settingsBack').onclick = goHome;
  let statsFrom = 'home'; // where the Stats back button returns to
  $('homeStats').onclick = () => { statsFrom = 'home'; openStats(); };
  $('openStats').onclick = () => { statsFrom = 'settings'; openStats(); };
  $('statsBack').onclick = () => { if (statsFrom === 'settings') { renderSettings(); show('settings'); } else goHome(); };
  $('levelGrid').onclick = (e) => {
    const b = e.target.closest('button[data-level]'); if (!b || b.disabled) return;
    const n = +b.dataset.level;
    S.startLevel = n >= S.unlocked ? null : n;
    pickShown = n;
    save(); renderSettings();
  };
  $('optSound').onchange = (e) => { S.settings.sound = e.target.checked; save(); };
  $('optHelp').onchange = (e) => { S.settings.help = e.target.checked; save(); };
  $('installBtn').onclick = installApp;
  $('resetBtn').onclick = () => {
    if (!confirm('Reset stats? This clears scores, streaks, run history, practice time and unlocked levels.')) return;
    S = Object.assign(defaults(), { settings: S.settings, onboarded: true });
    save(); pickShown = null; renderSettings();
  };
  $('rerunSetup').onclick = () => show('setup');
  $('setupPractice').onclick = () => startRun(true);
  $('setupSkip').onclick = () => { S.onboarded = true; save(); goHome(); };

  window.addEventListener('popstate', () => {
    navPushed = false; // the back button just removed our guard entry
    const screen = document.querySelector('.screen.active').id;
    if (screen === 'play') { pushNav(); if (popupOpen()) popupChoose(false); else confirmLeave(); } // one back press never leaves a run
    else if (screen === 'stats') $('statsBack').onclick();
    else if (screen === 'settings' || screen === 'summary') goHome();
    else if (screen === 'setup') { if (S.onboarded) goHome(); else pushNav(); } // finish the first setup first
  });
  document.addEventListener('contextmenu', (e) => e.preventDefault());

  // A run that was in progress when the app was closed still counts.
  try {
    const left = JSON.parse(localStorage.getItem(RUN_KEY) || 'null');
    localStorage.removeItem(RUN_KEY);
    if (left && typeof left.score === 'number') recordRun(left);
  } catch (e) { /* ignore */ }

  pruneHistory();
  renderHome();
  requestAnimationFrame(tick);
  if (!S.onboarded) show('setup');

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    const hadController = !!navigator.serviceWorker.controller; // false on the very first install
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) applyUpdate(); });
    let lastCheck = Date.now();
    navigator.serviceWorker.register('sw.js').then((reg) => {
      // An app left open in the background still looks for new versions (at most every 10 minutes).
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && Date.now() - lastCheck > 10 * 60000) {
          lastCheck = Date.now();
          reg.update().catch(() => {});
        }
      });
    }).catch(() => {});
  }

  // For automated tests only.
  window.__cc = { get state() { return S; }, get run() { return RUN; }, choose, choosePos, startRun, finishRun, openPopup: (l) => openPopup(l), Levels, Engine };
})();
