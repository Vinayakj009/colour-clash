# Colour Clash

A fast attention game built on the Stroop effect: a colour word such as **BLUE** appears printed in a different ink, and you tap the ink colour, not the word. Right answers add time and build a 🔥 streak; later levels add more colours, a time limit on each card, and a rule that flips between "tap the ink" and "tap the word". It works offline once opened and installs on a phone like an app.

**Live app:** https://vinayakj009.github.io/colour-clash/ · **All games:** https://vinayakj009.github.io/

## How to play

- A colour word appears in an ink colour. The badge above it says the rule: **🎨 INK** (tap the ink), **🔤 WORD** (tap the colour the word says, from level 21) or **⇄ OPPOSITE** (two buttons show; tap the one that is NOT the ink, from level 41).
- Tap the coloured button, or press 1 to 6 for the buttons by position. Letter keys are not used, so you can't answer from the word.
- **Right:** time is added (more for a fast answer), you earn 10 × level points (+50% for a fast answer on a clashing card), and the streak grows. Streaks of 2, 4, 8, 16 … play the horns with a big burst, as in Spelling Bee.
- **Wrong or too slow:** the right button glows for 0.8 s (the clock waits), the streak resets, and from level 6 some time is taken away.
- A run starts with 45 seconds (never more than 60) and ends at zero. The clock only runs while a card is waiting for you.

## Levels

50 levels, all from one formula in `docs/levels.js` (`levelSpec`). Eight settings move in small fixed steps from level 1 to their level 50 limit; each level takes exactly one step. Each step has a range of levels it can happen in (the ladder below), and a seeded pseudo-random choice decides which setting steps at each level (the same on every play).

| Setting | Level 1 | Level 50 |
|---|---|---|
| Colours in play | 2 | 6 (red, blue, green, yellow, purple, orange) |
| Clashing cards (word and ink differ) | 30% | 95% |
| Time per card | none (to level 10) | 1.2 s |
| Rules | INK | INK, WORD (from 21) and OPPOSITE (from 41) |
| Cards between rule flips | no flips | 3 to 5 |
| Buttons | plain colours | names (from 16), printed in a clashing ink (from 31) |
| Buttons move | never | every 4 cards (from 36) |
| Time for a right answer | 1.5 s | 1.3 s (+0.3 s if fast) |
| Mistake or too slow | no penalty (to level 5) | −1.5 s |

The first card after a rule flip gets an extra 0.5 s. The same word or ink never shows more than twice in a row.

**Unlocking:** 20 right answers at level N in one run unlock level N+1. The game pauses and offers **Go to level N+1** (Enter) or **Stay** (Esc); the popup ignores input for 0.5 s and number keys never answer it.

## Stats

Best score, highest level, best streak, accuracy, average reaction time, **clash cost** (how much slower clashing cards are than matching ones) and **switch cost** (how much slower the first card after a rule flip is), accuracy for each rule, recent runs and a 30-day practice chart. Reaction times are measured from the frame the card is painted.

## Files

- `docs/` is the whole app, served by GitHub Pages from `main` `/docs`. Plain HTML, CSS and JavaScript, no dependencies.
  - `levels.js`: the level formula. `engine.js`: cards, rules, clock, score, streak and unlocks (no DOM). `app.js`: screens, input, saving.
  - `sw.js`: service worker, scoped to `/colour-clash/`, cache named `colour-clash-<version>`.
  - Everything saved uses keys starting with `colourclash.`.
- `scripts/test.mjs`: checks the level ladder, the ink contrast on the card, and 20,000 cards per level (clashing share, no word or ink three times in a row, rule flips spaced as the level says, OPPOSITE cards with exactly one right answer, the right answer always on screen).
- `scripts/simulate.mjs`: plays every level with simulated players and reports how the clock moves (`node scripts/simulate.mjs 0.85 1` = 85% right at typical speed).
- `scripts/build.mjs`: refreshes the offline file list and version in `docs/sw.js`.
- `scripts/icons.mjs`: draws the app icons.
- `server.js`: tiny local server (`node server.js`, then http://localhost:8085/).

**After changing anything in `docs/`, run `node scripts/build.mjs`**, otherwise installed apps keep the old cached version.
