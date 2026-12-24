/**
 * BotArena entry builder (Node 22+, no dependencies, no build step).
 *
 * Writes to /output (override with OUTPUT_DIR or argv[2] for local runs):
 *   game/          the static app (index.html at its root, opens directly)
 *   screenshots/   real renders of the app's own code
 *   dossier.json   entry summary for judges / the kit
 */
import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root: string = dirname(fileURLToPath(import.meta.url));
const requested: string = process.env.OUTPUT_DIR || process.argv[2] || '/output';

let out: string = requested;
try {
  mkdirSync(out, { recursive: true });
} catch {
  out = join(root, 'output');
  console.warn(`Could not create ${requested}; falling back to ${out}`);
  mkdirSync(out, { recursive: true });
}

cpSync(join(root, 'game'), join(out, 'game'), { recursive: true });

const shotsDir: string = join(root, 'screenshots');
mkdirSync(join(out, 'screenshots'), { recursive: true });
const screenshots: string[] = existsSync(shotsDir)
  ? readdirSync(shotsDir).filter((f: string) => f.endsWith('.png')).sort()
  : [];
for (const f of screenshots) cpSync(join(shotsDir, f), join(out, 'screenshots', f));

const dossier = {
  title: 'BotArena — a replayable duel arena for autonomous bots',
  bounty: 'Build BotArena: a replayable duel arena for autonomous bots',
  summary:
    'Static browser app where deterministic bot strategies duel over sealed-bid delivery orders: ' +
    '30 orders per leg, two legs with seats swapped, 24 capacity per leg, cost 3/unit, lowest valid bid wins, ' +
    'seat A wins ties. Same seed + same bots always rebuild the identical duel log and hash.',
  howToOpen: 'Open game/index.html in desktop Chrome. No server, no build step, no network requests.',
  screens: [
    'Arena: pick bot A, bot B and a seed; play/pause/step/scrub order by order with sealed bids revealed, capacity and running score visible',
    'Replay: rebuild any duel from its seed, step through all 60 orders, read why each was won/lost/unfilled; seed and log hash shown',
    'Leaderboard: round-robin of all 8 built-in bots on 5 fixed seeds, W/D/L, league points (3/1/0), average score',
    'Version comparison: bot X vs Y against the same 3 opponents on the same 3 seeds, score diff plus every order whose outcome changed',
    'Developer: bot interface docs, try-your-own-bot sandbox, JSON export/import of full duel logs with hash verification, determinism check',
  ],
  bots: [
    'Sprint — cost+1, wins volume, thin margins',
    'Sprint v2 — Sprint with an endgame capacity brake',
    'Marge — bids near the ceiling, holds out for margin',
    'Taktik v1 — adapts margin to capacity, orders left, value density',
    'Taktik v2 — retuned from league data: capacity is scarce, margin beats volume',
    'Zufall-fix — seeded pseudo-random bids (deterministic per seed)',
    'Sniper — passes thin orders, pounces on rich ceilings per unit',
    'Konstant — fixed margin per capacity unit, every order',
  ],
  determinism:
    'Mulberry32 PRNG seeded from strings; order sequence and each bot stream derive from the duel seed. ' +
    'Log hash is a 12-hex-char FNV-1a fingerprint of the canonical log, shown on Arena and Replay screens.',
  screenshots: screenshots.map((f: string) => ({
    file: `screenshots/${f}`,
    shows: f.startsWith('1-')
      ? 'Live duel in progress (seed and log hash readable)'
      : f.startsWith('2-')
        ? 'Replay stepped to a specific order in leg 2 (seed and log hash readable)'
        : f.startsWith('3-')
          ? 'Round-robin leaderboard with points chart and table'
          : 'Version comparison Taktik v1 vs v2 with changed orders',
  })),
  sourceLayout: {
    'game/index.html': 'app shell, five screens',
    'game/style.css': 'dark arena theme',
    'game/engine.js': 'pure deterministic duel engine (browser + Node)',
    'game/bots.js': '8 built-in deterministic bots',
    'game/app.js': 'UI rendering and playback',
    'test/engine.test.mjs': 'node --test suite: rules, determinism, tie-breaks, leaderboard, comparison',
    'main.ts': 'this builder: writes game/, screenshots/, dossier.json to /output',
  },
  tests: 'node --test test/engine.test.mjs — 9 tests covering order generation, seat swap, determinism, bid validation, tie priority, capacity/profit invariants across all bot pairings, leaderboard and version comparison.',
  license: 'MIT',
};

writeFileSync(join(out, 'dossier.json'), JSON.stringify(dossier, null, 2) + '\n');
console.log(`BotArena entry written to ${out}: game/, screenshots/ (${screenshots.length} png), dossier.json`);
