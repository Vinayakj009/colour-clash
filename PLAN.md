# Colour Clash: game plan

Dec 7, 2026 · Vinayak Shantaram Joshi · Draft for review

## Overview

Colour Clash is a fast attention game built on the Stroop effect: a colour word such as **BLUE** appears printed in a different ink, say red, and the player taps the ink colour, not the word. Right answers add time and build a streak; later levels add more colours, a shorter answer window and a rule that flips mid-round between "tap the ink" and "tap the word". It lives in its own repo at `vinayakj009.github.io/colour-clash/` and gets a card on the BrainGym hub.

- **Goal:** train selective attention, impulse control (stopping the automatic urge to read) and quick rule switching.
- **Audience:** children who can read simple colour words, and adults; levels 1 to 5 must feel easy for anyone.
- **Platforms:** phone (portrait, touch) and laptop (keyboard and mouse), installable as an offline app like ChaserRead, NumberCrunch and TurnSmith.
- **3D:** none. The sheet marks this game "No three.js"; it's plain HTML, CSS and JavaScript.
- **Pattern:** timer, 50 levels, level-up popup, settings, stats and install work like NumberCrunch. The streak and cheers work like Spelling Bee.

## Core gameplay

The player answers one card at a time and survives as long as the clock lasts.

**The card.**

1. A large colour word in the middle of the screen (for example **GREEN**), printed in an ink colour.
2. On early levels the word and ink sometimes match ("easy" cards) and sometimes clash. As levels rise, clashing cards become the large majority.
3. Above the word, a rule badge says what to tap: **🎨 INK** (the normal rule) or **🔤 WORD** (the flipped rule, from level 21). The badge and the card's border change colour and shape with the rule so it can't be missed.
4. A thin bar under the card shows the answer window on levels that have one. If it runs out, the card counts as wrong.

**Colours.** Up to six inks, chosen to stay clear on phones and for most colour-blind players: red, blue, green, yellow, purple, orange. Words are short and simple: RED, BLUE, GREEN, YELLOW, PURPLE, ORANGE. The ink shades are picked so neighbouring pairs differ in brightness as well as hue, and a **Colour help** setting adds a small symbol to each ink and button (● red, ■ blue, ▲ green, ★ yellow, ◆ purple, ⬟ orange) for anyone who needs it. (Open question 2.)

**Answer buttons.**

- One button per colour in play (2 to 6), in a grid at the bottom of the screen, each at least 56 px tall on phone.
- Levels 1 to 15: buttons are plain colour swatches in a fixed order.
- From level 16: buttons carry a colour word too, and from level 31 that word is printed in a clashing ink, so the buttons themselves tempt the wrong tap.
- From level 36: button positions reshuffle every few cards, so the player can't rely on finger memory.
- **Laptop keys:** 1 to 6 press the buttons by position (shown as small numbers on each button). Letter keys are not used, because typing R for red would let a player answer from the word.

**After a tap.**

- **Right:** the card flashes a green tick, a cheer plays, time and points are added, the streak goes up, and the next card appears about 250 ms later.
- **Wrong or too slow:** the card shakes, the right button glows for about 0.8 seconds, the streak resets to 0, time is cut if the level has a penalty, then the next card appears.

**Rule flips (from level 21).**

- The rule switches between INK and WORD after a run of cards whose length shrinks with level (about every 10 cards at level 21, every 3 to 5 at level 50, never on two cards in a row).
- When the rule flips, the badge pulses and a soft chime plays, and the first card after a flip gets an extra half second.
- From level 41 a third rule joins: **⇄ OPPOSITE**: tap the colour that is NOT the ink, chosen from just two buttons shown for that card. (Open question 3.)

**Timer.**

- A run starts with 45 seconds.
- A right answer adds time (about 1.5 s at level 1, shrinking slowly with level), plus a small extra for a fast answer.
- A wrong or late answer costs nothing on levels 1 to 5, then a penalty that grows with level.
- The clock is capped at 60 seconds to keep some tension.
- The run ends at zero, then a summary shows.

**Score.** Each right answer earns 10 × level points, with +50% for a clashing card answered in under the level's "fast" time. Wrong answers earn nothing.

**Streak (like Spelling Bee).** "🔥 N in a row" at the top. Every right answer gets a small star burst and a short cheer word. Doubling the streak, at 2, 4, 8, 16, 32 and so on, plays the horns and a big 🎺🎉🔥 burst. The streak lasts for the run; the best streak ever is saved.

## Levels and scoring

There are 50 levels; each unlocks after 20 right answers at the level below in one run, and every level stays beatable.

**Difficulty settings.** Each level mixes these settings, each moving between a level 1 value and a level 50 limit:

| Setting | Level 1 | Level 50 (limit) |
| --- | --- | --- |
| Colours in play | 2 | 6 |
| Share of clashing cards | 30% | 95% |
| Answer window per card | none (levels 1 to 10) | 1.2 s |
| Rules in play | INK only | INK, WORD and OPPOSITE |
| Cards between rule flips | no flips | 3 to 5 |
| Button labels | plain swatches | clashing coloured words |
| Button positions | fixed | reshuffle every 4 cards |
| Time bonus per right answer | 1.5 s | 0.9 s |
| Penalty for wrong or late | none (levels 1 to 5) | −3 s |

**Rough ladder** (the exact steps come from the formula below):

| Levels | What's new |
| --- | --- |
| 1 to 5 | 2 then 3 colours, many matching cards, INK rule only, no penalty, no answer window |
| 6 to 10 | 4 colours, clashing cards pass half, penalty starts at −0.5 s |
| 11 to 20 | 5 colours, answer window starts (generous, 3 s), buttons get word labels at 16 |
| 21 to 30 | WORD rule joins, flips about every 10 cards then more often; 6 colours |
| 31 to 40 | button words printed in clashing ink, buttons reshuffle from 36, shorter window |
| 41 to 50 | OPPOSITE rule joins, flips every 3 to 5 cards, 95% clashing, smallest bonus |

**The surprise mix (same as ChaserRead and NumberCrunch).** Overall difficulty rises steadily. At each level a fixed, seeded pseudo-random choice decides which one or two settings take that level's step, so one level adds a colour and the next shortens the window. The mix is the same on every play, no step is big, and all levels come from one formula plus the ladder above. The settings screen shows what each level changes.

**Keeping every level survivable.**

- Card order is generated so the same word or ink never repeats more than twice in a row, and a card's word and ink only match when the level's share of matching cards calls for it.
- The time bonus and penalty are tuned so a player getting about 85% right inside the window slowly gains time.
- The answer window never drops below 1.2 s (well above typical adult reaction times for this task, about 0.7 to 0.9 s).
- Levels 40 to 50 must be play-tested before release, on a phone and a laptop.

**Unlocking.** At level N, the next level unlocks after 20 right answers at level N in one run. Players can only pick unlocked levels; unlocks are saved.

**Level-up popup (same as ChaserRead).** The game pauses, shows "Level 7 unlocked!" and what changes, with **Go to level 7** (Enter) and **Stay on level 6** (Esc). Input is ignored for the first 0.5 s, and the answer buttons and 1 to 6 keys never trigger the popup buttons. Score, time and streak carry over. A small "↑ Level 7" button lets a player who stayed go up later. Levels 10, 20, 30, 40 and 50 get a bigger celebration, and level 21's popup explains the WORD rule with a two-card example (level 41 does the same for OPPOSITE).

## Screens and features

| Screen or feature | What it does |
| --- | --- |
| Home | Play (highest unlocked level), best score, highest level, best streak, today's practice time, ← All games, ⚙ settings |
| First-run setup | Short how-to ("tap the ink, not the word"), then 6 untimed practice cards; "Run setup again" in settings |
| Play | Timer, score, level and 🔥 streak at the top; rule badge; the card; answer window bar; colour buttons; 🏠 button |
| Level-up popup | As above |
| Run summary | Score, level reached, cards answered, accuracy, average reaction time, clash cost (see Stats), best streak this run, new-best markers, Play again |
| ⚙ Settings | Level picker (unlocked only, with what each level changes), sound on or off, Colour help symbols on or off, reset stats, run setup again, About with version and offline status |
| Stats | Best score, highest level, best streak, accuracy, average reaction time, **clash cost** (how much slower clashing cards are than matching ones, in ms; it should shrink with practice), **switch cost** (how much slower the first card after a rule flip is), accuracy for each rule, recent runs, 30-day practice chart with daily streak |
| Install app | Chrome on Android and computers; iPhone gets Share, then Add to Home Screen instructions |
| Offline | Service worker caches the app after the first visit; updates apply on the home screen |
| Pause and protect | Pauses when the app goes to the background; 🏠 and the phone back button ask "Stop playing?" with Keep playing as the big button |

**Reset stats** clears scores, history, streaks and unlocked levels after a confirm.

## Repo and hub

| Repo | Live address | Local folder |
| --- | --- | --- |
| `Vinayakj009/colour-clash` (new, public) | https://vinayakj009.github.io/colour-clash/ | `…/Programs/colour-clash` |
| `Vinayakj009/vinayakj009.github.io` (hub) | https://vinayakj009.github.io/ | `…/Programs/BrainGym` |

- Plain HTML, CSS and JavaScript, no framework, no build step beyond `scripts/build.mjs` (regenerates the service worker's cache list). GitHub Pages from `main` `/docs`.
- Own manifest and icons, own service worker with cache `colour-clash-<VERSION>`, own localStorage prefix `colourclash.`.
- No shared code with other repos; start from a copy of NumberCrunch's `docs/` (timer, levels, popups, settings, stats, install, streak, horns and burst).
- Back link "← All games" to https://vinayakj009.github.io/.
- Hub: one line in the `GAMES` list, emoji 🎨, "Tap the ink, not the word. Beat the clash." (Open question 1.)

## Build notes

- **Card generator tests:** a test script generates thousands of cards for every level and checks the share of clashing cards, no word or ink repeated more than twice in a row, rule flips spaced as the level says, OPPOSITE cards always offer exactly one right answer, and the right answer is always on screen.
- **Timing:** reaction times come from `performance.now()` between the card appearing (after paint, via `requestAnimationFrame`) and the tap, so stats are accurate to a few ms; timers use real elapsed time so pausing is exact.
- **Input:** buttons respond on `pointerdown`, not click, so phone taps aren't delayed; a tap during the 250 ms gap between cards is ignored, not counted wrong.
- **Contrast:** every ink is checked for readability on the card background, in light and dark mode.
- **Spelling Bee freeze:** its repo stays untouched until after 12 Dec 2026.
- **Publishing:** the public GitHub repo is created through Claude in Chrome and Pages turned on from `main` `/docs`; pushing uses the SSH remote on the Mac, so the build runs on the Mac.

**Done when:** Colour Clash is live at its address, the hub links to it, it installs and works offline on a phone, and levels 1 to 50 have been checked as beatable.

## Open questions (my default in bold)

1. **Name and spelling:** **Colour Clash, repo `colour-clash`** (British spelling, as in the roadmap) / Color Clash.
2. **Colour-blind support:** **careful palette plus an optional Colour help symbols setting, off by default** / symbols always on.
3. **OPPOSITE rule at levels 41 to 50:** **include it** / keep only INK and WORD, and make the top levels harder with speed alone.
