import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const E = require('../game/engine.js');
const B = require('../game/bots.js');
const by = (id) => B.botById(id);

test('order sequence: exactly 30 orders, size 1..5, ceiling 8..28 above cost', () => {
  for (const seed of ['arena-42', 'x', 'league-1', '12345']) {
    const orders = E.generateOrders(seed);
    assert.equal(orders.length, 30);
    for (const o of orders) {
      assert.ok(o.size >= 1 && o.size <= 5, `size ${o.size}`);
      assert.ok(o.ceiling >= 8 && o.ceiling <= 28, `ceiling ${o.ceiling}`);
      assert.equal(o.cost, 3 * o.size);
      assert.ok(o.ceiling > o.cost, 'a valid bid must exist');
    }
  }
});

test('duel: 60 events, seats swapped in leg 2, totals add up', () => {
  const log = E.playDuel('arena-42', by('taktik2'), by('sniper'));
  assert.equal(log.legs.length, 2);
  assert.deepEqual(log.legs[0].seatBotIds, ['taktik2', 'sniper']);
  assert.deepEqual(log.legs[1].seatBotIds, ['sniper', 'taktik2']);
  const steps = E.timeline(log);
  assert.equal(steps.length, 60);
  assert.equal(steps[59].runningA, log.totalA);
  assert.equal(steps[59].runningB, log.totalB);
  // Same order sequence in both legs.
  assert.deepEqual(
    log.legs[0].events.map((e) => [e.size, e.ceiling]),
    log.legs[1].events.map((e) => [e.size, e.ceiling]));
});

test('determinism: same seed + bots => identical log and hash', () => {
  const a = E.playDuel('arena-42', by('zufall'), by('taktik'));
  const b = E.playDuel('arena-42', by('zufall'), by('taktik'));
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.equal(a.hash, b.hash);
  const c = E.playDuel('arena-43', by('zufall'), by('taktik'));
  assert.notEqual(a.hash, c.hash);
});

test('rules hold in every event of every built-in pairing', () => {
  for (const a of B.BOTS) for (const b of B.BOTS) {
    if (a.id === b.id) continue;
    const log = E.playDuel('rules-seed', a, b);
    for (const leg of log.legs) {
      let capacity = [24, 24];
      for (const e of leg.events) {
        e.bids.forEach((bid, seat) => {
          if (e.valid[seat]) {
            assert.ok(Number.isInteger(bid));
            assert.ok(bid > e.cost && bid <= e.ceiling, `bid ${bid} cost ${e.cost} ceil ${e.ceiling}`);
            assert.ok(capacity[seat] >= e.size);
          }
        });
        if (e.winnerSeat !== null) {
          assert.ok(e.valid[e.winnerSeat]);
          const loser = 1 - e.winnerSeat;
          if (e.valid[loser]) assert.ok(e.bids[e.winnerSeat] <= e.bids[loser], 'lowest valid bid wins');
          assert.equal(e.profit[e.winnerSeat], e.bids[e.winnerSeat] - e.cost);
          capacity[e.winnerSeat] -= e.size;
        } else {
          assert.ok(!e.valid[0] && !e.valid[1], 'unfilled only when no valid bid');
        }
        assert.deepEqual(e.capacityAfter, capacity);
        assert.ok(capacity[0] >= 0 && capacity[1] >= 0);
      }
    }
    const expectedWinner = log.totalA > log.totalB ? a.id : log.totalB > log.totalA ? b.id : null;
    assert.equal(log.winnerId, expectedWinner);
  }
});

test('tie-break: equal valid bids go to fixed seat priority (seat A)', () => {
  const flat = (id) => ({ id, name: id, bid: (s) => Math.min(s.order.ceiling, s.order.cost + 2) });
  const log = E.playDuel('tie-seed', flat('aaa'), flat('bbb'));
  for (const leg of log.legs) {
    for (const e of leg.events) {
      if (e.valid[0] && e.valid[1] && e.bids[0] === e.bids[1]) {
        assert.equal(e.winnerSeat, 0);
        assert.match(e.why, /seat priority/);
      }
    }
  }
});

test('invalid bids are rejected with reasons, passes are passes', () => {
  const order = { size: 2, ceiling: 20, cost: 6 };
  assert.equal(E.validateBid(null, order, 24).pass, true);
  assert.equal(E.validateBid(6, order, 24).valid, false);   // not above cost
  assert.equal(E.validateBid(21, order, 24).valid, false);  // above ceiling
  assert.equal(E.validateBid(10.5, order, 24).valid, false); // not integer
  assert.equal(E.validateBid(10, order, 1).valid, false);   // capacity
  assert.equal(E.validateBid(10, order, 24).valid, true);
});

test('at least four deterministic built-in bots ship with the app', () => {
  assert.ok(B.BOTS.length >= 4);
  const names = B.BOTS.map((b) => b.name);
  for (const required of ['Sprint', 'Marge', 'Zufall-fix']) assert.ok(names.includes(required));
  assert.ok(names.some((n) => n.startsWith('Taktik')));
});

test('leaderboard: round-robin points and averages are consistent', () => {
  const seeds = ['league-1', 'league-2', 'league-3', 'league-4', 'league-5'];
  const table = E.leaderboard(B.BOTS, seeds);
  assert.equal(table.length, B.BOTS.length);
  for (const r of table) {
    assert.equal(r.played, (B.BOTS.length - 1) * seeds.length);
    assert.equal(r.won + r.drawn + r.lost, r.played);
    assert.equal(r.points, r.won * 3 + r.drawn);
  }
  for (let i = 1; i < table.length; i++) assert.ok(table[i - 1].points >= table[i].points);
});

test('version comparison: same opponents/seeds, diff and changed orders', () => {
  const c = E.compareVersions(by('taktik'), by('taktik2'),
    [by('sprint'), by('marge'), by('sniper')], ['arena-1', 'arena-2', 'arena-3']);
  assert.equal(c.rows.length, 3);
  assert.equal(c.diff, c.totalY - c.totalX);
  assert.equal(c.rows.reduce((s, r) => s + r.diff, 0), c.diff);
  assert.ok(c.changed.length > 0);
  for (const ch of c.changed) {
    assert.ok(ch.xOutcome !== ch.yOutcome || ch.xProfit !== ch.yProfit);
  }
});

test('Orakel: opponent-modelling EV bot tops the league on fresh seeds', () => {
  const seeds = Array.from({ length: 20 }, (_, i) => 'fresh-' + i);
  const table = E.leaderboard(B.BOTS, seeds);
  assert.equal(B.BOTS.length, 9);
  assert.equal(table[0].id, 'orakel');
  const orakel = B.botById('orakel'), taktik2 = B.botById('taktik2');
  let diff = 0;
  for (const seed of seeds) {
    const log = E.playDuel(seed, orakel, taktik2);
    diff += log.totalA - log.totalB;
  }
  assert.ok(diff > 0, 'Orakel outscores Taktik v2 head-to-head, diff=' + diff);
});
