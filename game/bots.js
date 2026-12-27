/*
 * Built-in BotArena bots. Every bot is a deterministic function:
 *   bid(state) -> integer bid | null (pass)
 * state: { seed, leg, seat, orderIndex, ordersLeft,
 *          order: { size, ceiling, cost }, capacityLeft, score,
 *          opponentScore, startCapacity, costPerUnit, rng, history }
 * `rng` is a seeded PRNG stream (same seed + bots => same duel, always).
 * A bid only counts if cost < bid <= ceiling and capacity suffices;
 * the engine validates and explains every bid in the duel log.
 */
(function (global) {
  'use strict';

  function clampBid(state, bid) {
    var o = state.order;
    if (state.capacityLeft < o.size) return null;
    bid = Math.round(bid);
    if (bid <= o.cost) bid = o.cost + 1;
    if (bid > o.ceiling) bid = o.ceiling;
    return bid > o.cost ? bid : null;
  }

  var BOTS = [
    {
      id: 'sprint', name: 'Sprint', color: '#ff7a59',
      tagline: 'Bids cost+1 to win volume. Fills its truck fast, earns thin margins.',
      bid: function (s) { return clampBid(s, s.order.cost + 1); }
    },
    {
      id: 'marge', name: 'Marge', color: '#ffd166',
      tagline: 'Holds out for margin: bids near the ceiling and only wins rich orders.',
      bid: function (s) {
        var o = s.order;
        if (o.ceiling - o.cost < 3) return null; // not worth the capacity
        return clampBid(s, o.ceiling - 2);
      }
    },
    {
      id: 'taktik', name: 'Taktik v1', color: '#4cc9f0',
      tagline: 'Adapts its margin to remaining capacity, orders left and order value density.',
      bid: function (s) {
        var o = s.order;
        var headroom = o.ceiling - o.cost;
        if (headroom <= 0) return null;
        // Capacity pressure: how much truck is left per remaining order.
        var perOrder = s.capacityLeft / Math.max(1, s.ordersLeft);
        var frac = 0.45;
        if (perOrder > 1.4) frac = 0.25;        // plenty of capacity: bid to win
        else if (perOrder < 0.7) frac = 0.65;   // scarce: demand more margin
        // Rich orders (high ceiling per unit) are worth bidding keener for.
        var density = o.ceiling / o.size;
        if (density >= 7) frac -= 0.12;
        else if (density <= 4.5) frac += 0.12;
        // Save scarce capacity for better orders later.
        if (perOrder < 0.7 && headroom / o.size < 1 && s.ordersLeft > 8) return null;
        return clampBid(s, o.cost + Math.max(1, Math.round(headroom * frac)));
      }
    },
    {
      id: 'taktik2', name: 'Taktik v2', color: '#4361ee',
      tagline: 'Taktik, retuned after league data: capacity is scarce, so margin beats volume.',
      bid: function (s) {
        var o = s.order;
        var headroom = o.ceiling - o.cost;
        if (headroom <= 0) return null;
        var perOrder = s.capacityLeft / Math.max(1, s.ordersLeft);
        var frac = 0.72;
        if (perOrder > 1.4) frac = 0.55;
        else if (perOrder < 0.7) frac = 0.82;
        var density = o.ceiling / o.size;
        if (density >= 7) frac -= 0.08;
        else if (density <= 4.5) frac += 0.08;
        if (perOrder < 1 && headroom / o.size < 1.2 && s.ordersLeft > 6) return null;
        // Endgame: unused capacity is worthless, bid to fill the truck.
        if (s.ordersLeft <= 4 && s.capacityLeft >= o.size) frac = Math.min(frac, 0.3);
        return clampBid(s, o.cost + Math.max(1, Math.round(headroom * frac)));
      }
    },
    {
      id: 'zufall', name: 'Zufall-fix', color: '#b388ff',
      tagline: 'Seeded pseudo-random bids between cost+1 and the ceiling. Same seed, same chaos.',
      bid: function (s) {
        var o = s.order;
        if (s.capacityLeft < o.size) return null;
        if (s.rng() < 0.12) return null; // occasionally sits one out
        var span = o.ceiling - o.cost;
        return clampBid(s, o.cost + 1 + Math.floor(s.rng() * span));
      }
    },
    {
      id: 'sniper', name: 'Sniper', color: '#06d6a0',
      tagline: 'Passes on thin orders, pounces only when the ceiling is rich per unit.',
      bid: function (s) {
        var o = s.order;
        var headroomPerUnit = (o.ceiling - o.cost) / o.size;
        if (headroomPerUnit < 2 && s.ordersLeft > 5) return null;
        return clampBid(s, o.cost + Math.max(1, Math.ceil(o.size * 1.5)));
      }
    },
    {
      id: 'konstant', name: 'Konstant', color: '#f72585',
      tagline: 'One rule, every order: cost plus a fixed margin per capacity unit.',
      bid: function (s) {
        return clampBid(s, s.order.cost + Math.max(1, Math.ceil(s.order.size * 1.2)));
      }
    },
    {
      id: 'sprint2', name: 'Sprint v2', color: '#fb8500',
      tagline: 'Sprint with a brake: cost+1 early, protects capacity in the endgame.',
      bid: function (s) {
        var o = s.order;
        if (s.ordersLeft <= 10 && s.capacityLeft <= 8 && o.ceiling - o.cost < 4) return null;
        return clampBid(s, o.cost + (s.ordersLeft <= 10 ? 2 : 1));
      }
    }
,
    {
      id: 'orakel', name: 'Orakel', color: '#00c2a8',
      tagline: 'Opponent-modelling EV optimiser: learns your bid habits from history, prices scarce capacity, bids the expected-value maximum.',
      bid: function (s) {
        var o = s.order, headroom = o.ceiling - o.cost;
        if (headroom <= 0 || s.capacityLeft < o.size) return null;
        // Shadow price of one capacity unit: rises as the truck empties
        // relative to the orders still to come (tuned by round-robin search).
        var perOrder = s.capacityLeft / Math.max(1, s.ordersLeft);
        var lambda = 3 * Math.max(0, 1.3 - perOrder);
        // Empirical distribution of the opponent's margin fraction so far.
        var fracs = [];
        (s.history || []).forEach(function (x) {
          if (x.oppBid !== null && x.oppBid !== undefined) {
            fracs.push((x.oppBid - 3 * x.size) / Math.max(1, x.ceiling - 3 * x.size));
          }
        });
        var best = null, bestValue = 0;
        for (var b = o.cost + 1; b <= o.ceiling; b++) {
          var f = (b - o.cost) / headroom, pWin;
          if (fracs.length >= 4) {
            var above = 0;
            fracs.forEach(function (x) { if (x > f) above++; });
            pWin = above / fracs.length;
          } else {
            pWin = Math.max(0, 1 - f); // uniform prior before enough history
          }
          var value = (b - o.cost - lambda * o.size) * pWin;
          if (value > bestValue) { bestValue = value; best = b; }
        }
        return best; // null = pass: no bid beats the capacity shadow price
      }
    },
    {
      id: 'apex', name: 'Apex', color: '#ffd166',
      tagline: 'Orakel v2: tie-aware EV optimiser — models opponent bid fractions and pass rate, prices scarce capacity harder, bids the expected-value maximum.',
      bid: function (s) {
        var o = s.order, headroom = o.ceiling - o.cost;
        if (headroom <= 0 || s.capacityLeft < o.size) return null;
        // Capacity shadow price per unit (round-robin tuned, fresh-seed verified).
        var perOrder = s.capacityLeft / Math.max(1, s.ordersLeft);
        var lambda = 1.5 * Math.max(0, 2.1 - perOrder);
        var fracs = [], passes = 0, seen = 0;
        (s.history || []).forEach(function (x) {
          seen++;
          if (x.oppBid !== null && x.oppBid !== undefined) {
            fracs.push((x.oppBid - 3 * x.size) / Math.max(1, x.ceiling - 3 * x.size));
          } else passes++;
        });
        var best = null, bestValue = 0;
        for (var b = o.cost + 1; b <= o.ceiling; b++) {
          var f = (b - o.cost) / headroom, pWin;
          if (fracs.length >= 4) {
            var above = 0, tie = 0;
            fracs.forEach(function (x) { if (x > f) above++; else if (x === f) tie++; });
            // Seat A (seat 0) wins equal bids, so ties count only there.
            pWin = (above + (s.seat === 0 ? tie : 0) + 5 * (1 - f)) / (fracs.length + 5);
            // Opponents who pass often leave rich orders uncontested.
            if (seen >= 4) pWin = Math.min(1, pWin + (passes / seen) * 0.3 * (1 - pWin));
          } else {
            pWin = Math.pow(Math.max(0, 1 - f), 1.4); // prior before enough history
          }
          var value = (b - o.cost - lambda * o.size) * pWin;
          if (value > bestValue) { bestValue = value; best = b; }
        }
        return best; // null = pass: no bid beats the capacity shadow price
      }
    }
  ];

  function botById(id) {
    for (var i = 0; i < BOTS.length; i++) if (BOTS[i].id === id) return BOTS[i];
    return BOTS[0];
  }

  var api = { BOTS: BOTS, botById: botById };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.BotArenaBots = api;
})(typeof window !== 'undefined' ? window : globalThis);
