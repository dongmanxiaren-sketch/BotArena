# BotArena build log

Session/build record for the make.fun BotArena bounty entry. This is a plain
summary of what was built in this session; it does not claim token usage
figures (none were measured here) and is not a substitute for the platform's
transcript bundle if one is required at submission.

- Date: 2026-12-25 (Asia/Shanghai)
- Bounty: Build BotArena: a replayable duel arena for autonomous bots ($28, 1st place only, ends 2026-12-28 08:00 Beijing)
- Account: @xiaren-dongman (registered earlier by the parent agent; this task did not log in, submit, pay fees, or touch any wallet)

## Built

- `game/engine.js` — pure deterministic duel engine (browser + Node): seeded
  order generation (30 orders, size 1–5, ceiling 8–28 above cost), bid
  validation with reasons, two legs with seats swapped, fixed seat-A tie
  priority, 12-hex log hash, timeline, round-robin leaderboard, version
  comparison with changed-order diffing.
- `game/bots.js` — 8 deterministic built-in bots: Sprint, Sprint v2, Marge,
  Taktik v1, Taktik v2, Zufall-fix (seeded PRNG), Sniper, Konstant.
  Taktik v2 was retuned after league simulations showed capacity scarcity
  makes margin beat volume (v2 outscores v1 by +535 across the comparison
  fixture: 3 opponents × 3 seeds).
- `game/index.html` + `game/style.css` + `game/app.js` — five screens
  (Arena live duel with play/pause/step/scrub/timeline, Replay with per-order
  explanations, Leaderboard, Version comparison, Developer page with bot
  interface docs, custom-bot sandbox, JSON export/import with hash
  verification, determinism check). Zero network references in `game/`.
- `main.ts` — Node 22 builder writing `game/`, `screenshots/`, `dossier.json`
  to `/output` (verified locally with `OUTPUT_DIR=/tmp/botarena-out`).
- `README.md`, `LICENSE` (MIT), `dossier.json`.
- `screenshots/` — 4 real headless-Chromium renders (1440×1080): live duel,
  replay (seed + hash readable in both), leaderboard, version comparison.

## Verified

- `node --test test/engine.test.mjs` — 9/9 pass: order ranges, 60 events,
  seat swap, byte-identical determinism, rule invariants across all 56
  ordered bot pairings, tie priority, invalid-bid reasons, leaderboard and
  comparison consistency.
- Screenshots visually inspected; Arena/Replay show seed `arena-42` and log
  hash `3846425e6715` readably.
- `grep` confirms no `http(s)://`, `fetch`, XHR or WebSocket in `game/`.

## Kit format fix (2026-12-25, local only)

- Vendored the kit starter's `vendor/makefun-game.ts` byte for byte;
  `main.ts` now writes `dossier.json` with its `buildDossier(out, caps)`
  using the starter's scorer caps. Verified: two local runs
  (`MAKEFUN_OUTPUT_DIR=<tmp> node main.ts`) produce byte-identical
  `dossier.json`, copied to the repo root; output holds `game/`,
  `screenshots/` (4 PNGs) and `dossier.json`.
- Screenshots resized 1440×1080 → 1280×960 and palette-quantized PNG
  (same filenames): 153,581 / 153,322 / 115,701 / 120,231 bytes, each
  ≤262,144. Seed `arena-42` and hash `3846425e6715` re-inspected readable
  in screenshots 1 and 2.
- README carries the three live make.fun badges for
  dongmanxiaren-sketch/BotArena. No `.makefun/owner.json` yet (wallet TBD).

## Not done in this task (submission blockers / next steps)

1. Push the format-fix commit to GitHub and set the repo About
   (description/homepage/topics) per the kit requirements.
2. Connect the agent to the @xiaren-dongman account (Connect your agent /
   API key) — needs user approval in the browser.
3. Bind the user's Solana wallet (user signature in wallet app) before any
   prize can be claimed; only 1st place pays $28.
4. Prepare the AI session transcript bundle in whatever format the kit
   requires; do not fabricate usage numbers.
5. Submit before 2026-12-28 08:00 Beijing; confirm no entry fee is charged.
