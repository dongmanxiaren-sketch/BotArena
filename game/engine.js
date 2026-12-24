/*
 * BotArena engine — sealed-bid delivery-order duels.
 * Pure, deterministic, dependency-free. Runs in the browser (window.BotArena)
 * and in Node (module.exports) so the exact same code can be unit-tested.
 *
 * Rules (from the bounty brief):
 *  - A duel is a sequence of exactly 30 delivery orders, played twice with
 *    the seats swapped (60 order events in total).
 *  - Each order needs 1..5 capacity units and has a price ceiling of 8..28.
 *  - Each bot starts every leg with 24 capacity units.
 *  - Per order both bots see the order size, the price ceiling and their own
 *    remaining capacity, then submit one hidden integer bid or pass.
 *  - A bid is valid only if it is above the bot's cost (3 points per
 *    capacity unit), not above the ceiling, and the bot has enough capacity.
 *  - The lowest valid bid wins; on equal bids the fixed seat priority
 *    (seat 0) decides. The winner spends the capacity and earns bid - cost.
 *  - Higher total score over both legs wins the duel; equal totals draw.
 */
(function (global) {
  'use strict';

  var ORDERS_PER_LEG = 30;
  var START_CAPACITY = 24;
  var COST_PER_UNIT = 3;

  /* ---------- deterministic PRNG (mulberry32) + string seeding ---------- */
  function hashString(str) {
    var h = 2166136261 >>> 0;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function rngFromString(str) { return mulberry32(hashString(String(str))); }

  /* Short stable hash of any JSON-serialisable value (FNV-1a, 12 hex chars
   * from two passes so screenshots can show a readable fingerprint). */
  function shortHash(value) {
    var s = typeof value === 'string' ? value : JSON.stringify(value);
    var h1 = hashString(s);
    var h2 = hashString(s + '::botarena');
    function hex(h) { return ('0000000' + h.toString(16)).slice(-8); }
    return (hex(h1) + hex(h2)).slice(0, 12);
  }

  /* ---------- order sequence ---------- */
  function generateOrders(seed) {
    var rng = rngFromString('orders:' + seed);
    var orders = [];
    for (var i = 0; i < ORDERS_PER_LEG; i++) {
      var size = 1 + Math.floor(rng() * 5);            // 1..5 units
      var cost = COST_PER_UNIT * size;
      // Ceiling within 8..28 and always above cost, so a valid bid exists.
      var lo = Math.max(8, cost + 1);
      var ceiling = lo + Math.floor(rng() * (28 - lo + 1));
      orders.push({ index: i, size: size, ceiling: ceiling, cost: cost });
    }
    return orders;
  }

  /* ---------- bid validation ---------- */
  function validateBid(bid, order, capacityLeft) {
    if (bid === null || bid === undefined || bid === 'pass') {
      return { valid: false, pass: true, reason: 'passed' };
    }
    if (typeof bid !== 'number' || !isFinite(bid) || Math.floor(bid) !== bid) {
      return { valid: false, pass: false, reason: 'bid is not an integer' };
    }
    if (capacityLeft < order.size) {
      return { valid: false, pass: false, reason: 'not enough capacity (' + capacityLeft + ' left, needs ' + order.size + ')' };
    }
    if (bid <= order.cost) {
      return { valid: false, pass: false, reason: 'bid ' + bid + ' is not above cost ' + order.cost };
    }
    if (bid > order.ceiling) {
      return { valid: false, pass: false, reason: 'bid ' + bid + ' exceeds ceiling ' + order.ceiling };
    }
    return { valid: true, pass: false, reason: 'valid' };
  }

  /*
   * Play one leg. seatBots[0] holds seat priority on tied bids.
   * Each bot gets a fresh deterministic rng stream derived from
   * seed + bot id + leg + seat, so replays are bit-identical.
   */
  function playLeg(seed, leg, orders, seatBots) {
    var capacity = [START_CAPACITY, START_CAPACITY];
    var score = [0, 0];
    var rngs = seatBots.map(function (bot, seat) {
      return rngFromString('bot:' + seed + ':' + leg + ':' + seat + ':' + bot.id);
    });
    var events = [];

    orders.forEach(function (order, i) {
      var bids = seatBots.map(function (bot, seat) {
        var state = {
          seed: seed,
          leg: leg,
          seat: seat,
          orderIndex: i,
          ordersLeft: ORDERS_PER_LEG - i, // including this order
          order: { size: order.size, ceiling: order.ceiling, cost: order.cost },
          capacityLeft: capacity[seat],
          score: score[seat],
          opponentScore: score[1 - seat],
          startCapacity: START_CAPACITY,
          costPerUnit: COST_PER_UNIT,
          rng: rngs[seat],
          history: events.map(function (e) {
            return {
              orderIndex: e.orderIndex, size: e.size, ceiling: e.ceiling,
              myBid: e.bids[seat], oppBid: e.bids[1 - seat],
              winnerSeat: e.winnerSeat
            };
          })
        };
        var bid;
        try { bid = bot.bid(state); } catch (err) { bid = null; }
        return (bid === undefined ? null : bid);
      });

      var checks = bids.map(function (bid, seat) {
        return validateBid(bid, order, capacity[seat]);
      });

      var winnerSeat = null;
      var why;
      if (checks[0].valid && checks[1].valid) {
        if (bids[0] < bids[1]) { winnerSeat = 0; why = 'lowest valid bid (' + bids[0] + ' < ' + bids[1] + ')'; }
        else if (bids[1] < bids[0]) { winnerSeat = 1; why = 'lowest valid bid (' + bids[1] + ' < ' + bids[0] + ')'; }
        else { winnerSeat = 0; why = 'equal bids (' + bids[0] + ') — fixed seat priority decides for seat A'; }
      } else if (checks[0].valid) {
        winnerSeat = 0;
        why = 'only valid bid (opponent ' + checks[1].reason + ')';
      } else if (checks[1].valid) {
        winnerSeat = 1;
        why = 'only valid bid (opponent ' + checks[0].reason + ')';
      } else {
        why = 'no valid bid — order unfilled (A: ' + checks[0].reason + '; B: ' + checks[1].reason + ')';
      }

      var profit = [0, 0];
      if (winnerSeat !== null) {
        capacity[winnerSeat] -= order.size;
        profit[winnerSeat] = bids[winnerSeat] - order.cost;
        score[winnerSeat] += profit[winnerSeat];
      }

      events.push({
        leg: leg,
        orderIndex: i,
        size: order.size,
        ceiling: order.ceiling,
        cost: order.cost,
        bids: bids,
        valid: [checks[0].valid, checks[1].valid],
        bidNotes: [checks[0].reason, checks[1].reason],
        winnerSeat: winnerSeat,
        winnerId: winnerSeat === null ? null : seatBots[winnerSeat].id,
        profit: profit,
        capacityAfter: capacity.slice(),
        scoreAfter: score.slice(),
        why: why
      });
    });

    return { leg: leg, seatBotIds: seatBots.map(function (b) { return b.id; }),
             events: events, score: score.slice(), capacityLeft: capacity.slice() };
  }

  /*
   * Full duel: same order sequence twice, seats swapped in leg 2.
   * Totals are reported per bot identity (botA / botB as chosen), not per seat.
   */
  function playDuel(seed, botA, botB) {
    seed = String(seed);
    var orders = generateOrders(seed);
    var leg1 = playLeg(seed, 1, orders, [botA, botB]);
    var leg2 = playLeg(seed, 2, orders, [botB, botA]);

    // leg1 score is [A, B]; leg2 score is [B, A] because seats swapped.
    var totalA = leg1.score[0] + leg2.score[1];
    var totalB = leg1.score[1] + leg2.score[0];
    var winnerId = totalA > totalB ? botA.id : (totalB > totalA ? botB.id : null);

    var log = {
      app: 'BotArena', version: 1, seed: seed,
      botA: botA.id, botB: botB.id,
      orders: orders,
      legs: [leg1, leg2],
      totals: {}, winnerId: winnerId, draw: winnerId === null
    };
    log.totals[botA.id] = (log.totals[botA.id] || 0) + totalA;
    log.totals[botB.id] = (log.totals[botB.id] || 0) + totalB;
    log.totalA = totalA; log.totalB = totalB;
    log.hash = shortHash({
      seed: seed, botA: botA.id, botB: botB.id, orders: orders,
      legs: [leg1, leg2], totalA: totalA, totalB: totalB
    });
    return log;
  }

  /* Flatten a duel log into a single 60-step timeline for playback.
   * Each step carries running totals per bot identity. */
  function timeline(log) {
    var steps = [];
    var runA = 0, runB = 0;
    log.legs.forEach(function (leg) {
      leg.events.forEach(function (e) {
        // profit is per seat; map back to identities.
        var seatIds = leg.seatBotIds;
        var profitById = {};
        profitById[seatIds[0]] = (profitById[seatIds[0]] || 0) + e.profit[0];
        profitById[seatIds[1]] = (profitById[seatIds[1]] || 0) + e.profit[1];
        runA += profitById[log.botA] || 0;
        runB += profitById[log.botB] || 0;
        steps.push({
          leg: e.leg, orderIndex: e.orderIndex, size: e.size,
          ceiling: e.ceiling, cost: e.cost, bids: e.bids, valid: e.valid,
          bidNotes: e.bidNotes, winnerSeat: e.winnerSeat, winnerId: e.winnerId,
          seatBotIds: seatIds, profit: e.profit, why: e.why,
          capacityAfter: e.capacityAfter, scoreAfter: e.scoreAfter,
          runningA: runA, runningB: runB
        });
      });
    });
    return steps;
  }

  /* Round-robin leaderboard over a fixed seed set (disclosed in the UI). */
  function leaderboard(bots, seeds) {
    var table = {};
    bots.forEach(function (b) {
      table[b.id] = { id: b.id, name: b.name, played: 0, won: 0, drawn: 0,
                      lost: 0, points: 0, totalScore: 0 };
    });
    for (var i = 0; i < bots.length; i++) {
      for (var j = i + 1; j < bots.length; j++) {
        seeds.forEach(function (seed) {
          var log = playDuel(seed, bots[i], bots[j]);
          var a = table[bots[i].id], b = table[bots[j].id];
          a.played++; b.played++;
          a.totalScore += log.totalA; b.totalScore += log.totalB;
          if (log.winnerId === bots[i].id) { a.won++; b.lost++; a.points += 3; }
          else if (log.winnerId === bots[j].id) { b.won++; a.lost++; b.points += 3; }
          else { a.drawn++; b.drawn++; a.points += 1; b.points += 1; }
        });
      }
    }
    return Object.keys(table).map(function (k) {
      var r = table[k];
      r.avgScore = r.played ? Math.round((r.totalScore / r.played) * 10) / 10 : 0;
      return r;
    }).sort(function (x, y) {
      return y.points - x.points || y.avgScore - x.avgScore || x.name.localeCompare(y.name);
    });
  }

  /*
   * Version comparison: focal bots X and Y each face the same opponents on
   * the same seeds. Returns per-opponent totals plus every order where the
   * outcome (focal win/loss/unfilled or focal profit) changed between X and Y.
   */
  function compareVersions(botX, botY, opponents, seeds) {
    var rows = [], changed = [], totalX = 0, totalY = 0;
    opponents.forEach(function (opp) {
      var sumX = 0, sumY = 0, oppX = 0, oppY = 0;
      seeds.forEach(function (seed) {
        var logX = playDuel(seed, botX, opp);
        var logY = playDuel(seed, botY, opp);
        sumX += logX.totalA; oppX += logX.totalB;
        sumY += logY.totalA; oppY += logY.totalB;
        var stepsX = timeline(logX), stepsY = timeline(logY);
        stepsX.forEach(function (sx, idx) {
          var sy = stepsY[idx];
          function focalOutcome(step, focalId) {
            if (step.winnerId === focalId) return 'won';
            if (step.winnerId === null) return 'unfilled';
            return 'lost';
          }
          function focalProfit(step, focalId) {
            var seat = step.seatBotIds.indexOf(focalId);
            return seat >= 0 ? step.profit[seat] : 0;
          }
          var ox = focalOutcome(sx, botX.id), oy = focalOutcome(sy, botY.id);
          var px = focalProfit(sx, botX.id), py = focalProfit(sy, botY.id);
          if (ox !== oy || px !== py) {
            changed.push({
              opponent: opp.name, seed: seed, leg: sx.leg,
              orderIndex: sx.orderIndex, size: sx.size, ceiling: sx.ceiling,
              xOutcome: ox, yOutcome: oy, xProfit: px, yProfit: py
            });
          }
        });
      });
      totalX += sumX; totalY += sumY;
      rows.push({ opponent: opp.name, xScore: sumX, xOppScore: oppX,
                  yScore: sumY, yOppScore: oppY, diff: sumY - sumX });
    });
    return { rows: rows, changed: changed, totalX: totalX, totalY: totalY,
             diff: totalY - totalX };
  }

  var api = {
    ORDERS_PER_LEG: ORDERS_PER_LEG, START_CAPACITY: START_CAPACITY,
    COST_PER_UNIT: COST_PER_UNIT, generateOrders: generateOrders,
    validateBid: validateBid, playLeg: playLeg, playDuel: playDuel,
    timeline: timeline, leaderboard: leaderboard,
    compareVersions: compareVersions, shortHash: shortHash,
    rngFromString: rngFromString
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.BotArena = api;
})(typeof window !== 'undefined' ? window : globalThis);
