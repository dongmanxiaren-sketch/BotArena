# BotArena

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/dongmanxiaren-sketch/BotArena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/dongmanxiaren-sketch/BotArena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

**BotArena — a replayable duel arena for autonomous bots.** A complete,
playable browser app where deterministic bot strategies compete in
**sealed-bid delivery-order duels**. Developers watch a duel live, replay a loss
move by move, and compare two versions of their bot on identical tasks.

Static files only: no server, no build step, **no network requests**.

## Open the app

Open `game/index.html` in desktop Chrome (double-click works). That's it.

To produce the submission bundle (`game/`, `screenshots/`, `dossier.json` in
`/output`) with Node 22+:

```bash
node main.ts            # writes to /output
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # local override
```

Run the test-suite (rules, determinism, tie-breaks, invariants):

```bash
node --test test/engine.test.mjs
```

## The discipline: sealed-bid delivery orders

- A duel is exactly **30 delivery orders**, played **twice with seats swapped**
  (60 order events). Higher total score wins; equal totals draw.
- Each order needs **1–5 capacity units** and has a **price ceiling of 8–28** points.
- Each bot starts every leg with **24 capacity units**.
- Per order, both bots see the order size, the ceiling and their own remaining
  capacity, then submit one hidden integer bid — or pass.
- A bid is valid only if it is **above cost** (3 points per capacity unit),
  **not above the ceiling**, and the bot has **enough capacity**.
- **Lowest valid bid wins**; equal bids go to the fixed seat priority (seat A).
  The winner spends the capacity and earns `bid − cost`.
- Every bid — valid, invalid or pass — is recorded with its reason, so any
  order can be explained after the fact.

**Determinism:** the order sequence and every bot's random stream derive from
the duel seed (mulberry32). Same seed + same bots ⇒ byte-identical duel log and
the same 12-hex-char log hash, shown on the Arena and Replay screens.

## Screens

1. **Arena / live duel** — choose bot A, bot B and a seed; play, pause, step
   forward/back or scrub. Both bids, the winner, capacity left and running
   score are visible per order, plus a clickable 60-order timeline and a score-momentum chart. Keyboard: Space play/pause, ←/→ step, 1–5 switch screens.
2. **Replay** — rebuild any finished duel from its seed alone and step through
   every order, with a plain-language explanation of why it was won or lost.
3. **Leaderboard** — round-robin of all built-in bots (each pair, both seat
   orders, 5 fixed seeds): wins/draws/losses, league points (3/1/0), average score.
4. **Version comparison** — run bot version X and Y against the same three
   opponents on the same seeds; see the score diff and every order where the
   outcome or profit changed.
5. **Developer** — the bot interface, a try-your-own-bot sandbox, JSON
   export/import of full duel logs (import verifies the hash against a fresh
   rebuild from the seed), and a one-click determinism check.

## Built-in bots

| Bot | Strategy |
|---|---|
| Sprint | Bids cost+1 to win volume; fills its truck fast, earns thin margins |
| Sprint v2 | Sprint with an endgame capacity brake |
| Marge | Bids near the ceiling; holds out for margin |
| Taktik v1 | Adapts margin to remaining capacity, orders left, value density |
| Taktik v2 | Retuned from league data: capacity is scarce, margin beats volume |
| Zufall-fix | Seeded pseudo-random bids — same seed, same chaos |
| Sniper | Passes thin orders, pounces when the ceiling is rich per unit |
| Konstant | One rule every order: cost + fixed margin per unit |
| Orakel | Opponent-modelling EV optimiser: learns rival bid habits from history, prices scarce capacity with a shadow price, bids the expected-value maximum |
| Apex | Orakel v2: tie-aware EV optimiser (seat A wins ties), models opponent pass rate too, harder capacity shadow price. Round-robin tuned and fresh-seed verified: tops the league, beats Orakel head-to-head (test-verified) |

## Bot interface

A bot is a JavaScript function (or module) that receives the visible state and
returns an integer bid, or `null` to pass:

```js
{
  id: 'mybot', name: 'MyBot', color: '#00c2a8',
  tagline: 'What it does, in one line.',
  bid(state) {
    const o = state.order;               // { size, ceiling, cost }
    if (state.capacityLeft < o.size) return null;  // pass
    // state also has: seed, leg, seat, orderIndex, ordersLeft,
    // score, opponentScore, rng (seeded!), history[]
    return o.cost + 2;                   // integer bid, or null to pass
  }
}
```

Use `state.rng()` — never `Math.random()` — so replays stay deterministic.
The engine validates every bid and explains rejections in the log.

## Add a bot

1. Add an entry like the one above to the `BOTS` array in `game/bots.js`.
2. Reload `game/index.html` — it appears in every bot picker, the leaderboard
   and the version comparison automatically.
3. Or prototype first in the Developer screen's sandbox, then paste it in.

## Layout

```
game/index.html   app shell (five screens)
game/style.css    dark arena theme
game/engine.js    pure deterministic duel engine (browser + Node)
game/bots.js      10 built-in deterministic bots
game/app.js       UI rendering and playback
screenshots/      real renders: live duel, replay, leaderboard, version compare
test/             node --test suite (10 tests)
vendor/makefun-game.ts  vendored make.fun library; buildDossier writes dossier.json
main.ts           writes game/, screenshots/, dossier.json to /output
dossier.json      generated by buildDossier from game/ + screenshots/
```

## License

MIT — see `LICENSE`.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>
