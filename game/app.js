/* BotArena UI: live arena, replayFromSeed, round-robin leaderboard, version comparison, developer bot sandbox, duel-log export/import. Renders engine logs; logic in engine.js, bots in bots.js. */
(function () {
  'use strict';
  var E = window.BotArena, B = window.BotArenaBots;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  /* ---------- hash params (also used to stage screenshots) ---------- */
  var params = {};
  location.hash.replace(/^#/, '').split('&').forEach(function (kv) {
    var p = kv.split('='); if (p[0]) params[p[0]] = decodeURIComponent(p[1] || '');
  });

  function fillBotSelect(sel, selectedId) {
    sel.innerHTML = B.BOTS.map(function (b) {
      return '<option value="' + b.id + '"' + (b.id === selectedId ? ' selected' : '') + '>' + esc(b.name) + '</option>';
    }).join('');
  }

  $('heroStats').innerHTML =
    '<div class="stat"><b>' + B.BOTS.length + '</b><span>built-in bots</span></div>' +
    '<div class="stat"><b>60</b><span>orders / duel</span></div>' +
    '<div class="stat"><b>24</b><span>capacity / leg</span></div>' +
    '<div class="stat"><b>0</b><span>network calls</span></div>';

  /* ---------- tabs ---------- */
  function showScreen(name) {
    document.querySelectorAll('.tab').forEach(function (t) {
      t.classList.toggle('active', t.dataset.screen === name);
    });
    document.querySelectorAll('.screen').forEach(function (s) {
      s.classList.toggle('active', s.id === 'screen-' + name);
    });
  }
  document.querySelectorAll('.tab').forEach(function (t) {
    t.addEventListener('click', function () { showScreen(t.dataset.screen); });
  });

  /* ---------- shared duel rendering ---------- */
  function botCard(bot, seatLabel, score, capacity, bidInfo, isWinner) {
    var bidHtml;
    if (!bidInfo) {
      bidHtml = '<div class="bid">🔒 sealed</div><div class="note">Bid hidden until the order is revealed.</div>';
    } else if (bidInfo.bid === null || bidInfo.bid === undefined) {
      bidHtml = '<div class="bid">pass</div><div class="note">' + esc(bidInfo.note) + '</div>';
    } else {
      bidHtml = '<div class="bid">' + bidInfo.bid + ' <small>pts</small></div>' +
        '<div class="note">' + (bidInfo.valid ? 'valid bid' : 'invalid — ' + esc(bidInfo.note)) +
        (bidInfo.profit ? ' · profit +' + bidInfo.profit : '') + '</div>';
    }
    return '<div class="botcard' + (isWinner ? ' winner' : '') + '" style="--bot:' + bot.color + '">' +
      '<div class="seat">' + esc(seatLabel) + '</div>' +
      '<div class="botname"><span class="dot"></span>' + esc(bot.name) + (isWinner ? ' 👑' : '') + '</div>' +
      '<div class="muted small">' + esc(bot.tagline) + '</div>' +
      '<div class="bigscore">' + score + '</div><div class="muted small">total points (both legs)</div>' +
      '<div class="barlabel"><span>Capacity this leg</span><span>' + capacity + ' / ' + E.START_CAPACITY + ' units</span></div>' +
      '<div class="bar cap"><i style="width:' + Math.round(capacity / E.START_CAPACITY * 100) + '%"></i></div>' +
      '<div class="bidbox' + (bidInfo && bidInfo.won ? ' won' : bidInfo ? ' lost' : '') + '">' + bidHtml + '</div></div>';
  }

  function renderDuel(viewEl, log, cursor) {
    var steps = E.timeline(log);
    var botA = B.botById(log.botA), botB = B.botById(log.botB);
    var done = cursor >= steps.length;
    var cur = cursor > 0 ? steps[cursor - 1] : null;
    var next = !done ? steps[cursor] : null;
    var focus = cur || next;
    var leg = focus ? focus.leg : 2;

    function identityState(botId) {
      if (!cur) return { score: 0, capacity: E.START_CAPACITY, bidInfo: null };
      var seat = cur.seatBotIds.indexOf(botId);
      return {
        score: botId === log.botA ? cur.runningA : cur.runningB,
        capacity: cur.capacityAfter[seat],
        bidInfo: {
          bid: cur.bids[seat], valid: cur.valid[seat], note: cur.bidNotes[seat],
          profit: cur.profit[seat], won: cur.winnerId === botId
        }
      };
    }
    var sa = identityState(log.botA), sb = identityState(log.botB);
    var seatOf = function (botId) {
      var ids = focus ? focus.seatBotIds : [log.botA, log.botB];
      return ids.indexOf(botId) === 0 ? 'Seat A · tie priority' : 'Seat B';
    };

    var orderHtml;
    if (done) {
      var winner = log.winnerId ? B.botById(log.winnerId) : null;
      orderHtml = '<div class="ordercard"><div class="leg">Final result</div>' +
        '<div class="size">' + log.totalA + ' : ' + log.totalB + '</div>' +
        '<div class="why">' + (winner
          ? '👑 <b>' + esc(winner.name) + '</b> wins the duel ' + Math.max(log.totalA, log.totalB) +
            '–' + Math.min(log.totalA, log.totalB) + ' over both legs.'
          : '🤝 Draw — equal totals over both legs.') +
        '<br>Seed <b>' + esc(log.seed) + '</b> · log hash <b>' + log.hash + '</b></div></div>';
    } else {
      var o = focus;
      orderHtml = '<div class="ordercard">' +
        '<div class="leg">Leg ' + leg + ' of 2' + (leg === 2 ? ' · seats swapped' : '') + '</div>' +
        '<div class="orderno">Order ' + (o.orderIndex + 1) + ' / 30 · step ' + cursor + ' / 60 revealed</div>' +
        '<div class="size">' + o.size + ' <small>capacity units</small></div>' +
        '<div class="kv"><span>Price ceiling</span><b>' + o.ceiling + ' pts</b></div>' +
        '<div class="kv"><span>Cost (3 / unit)</span><b>' + o.cost + ' pts</b></div>' +
        '<div class="kv"><span>Max profit</span><b>' + (o.ceiling - o.cost) + ' pts</b></div>' +
        '<div class="kv"><span>Seed</span><b>' + esc(log.seed) + '</b></div>' +
        '<div class="kv"><span>Log hash</span><b>' + log.hash + '</b></div>' +
        '<div class="why">' + (cur ? '⚖ ' + esc(cur.why) +
          (cur.winnerId ? ' — <b>' + esc(B.botById(cur.winnerId).name) + '</b> takes it.' : '.')
          : 'Press ▶ Play or Step to reveal the sealed bids.') + '</div></div>';
    }

    viewEl.innerHTML =
      (done ? '<div class="resultbanner">' + (log.winnerId
        ? '👑 ' + esc(B.botById(log.winnerId).name) + ' wins ' + log.totalA + ' : ' + log.totalB
        : '🤝 Draw ' + log.totalA + ' : ' + log.totalB) + ' · seed ' + esc(log.seed) + ' · hash ' + log.hash + '</div>' : '') +
      '<div class="duelgrid">' +
      botCard(botA, seatOf(log.botA), sa.score, sa.capacity, sa.bidInfo, done && log.winnerId === log.botA) +
      orderHtml +
      botCard(botB, seatOf(log.botB), sb.score, sb.capacity, sb.bidInfo, done && log.winnerId === log.botB) +
      '</div>';

    // Score-momentum sparkline (running A-B difference per revealed order).
    var pts = ['0,30'], maxAbs = 10;
    steps.slice(0, cursor).forEach(function (st) { maxAbs = Math.max(maxAbs, Math.abs(st.runningA - st.runningB)); });
    steps.slice(0, cursor).forEach(function (st, i) {
      pts.push(((i + 1) / 60 * 600).toFixed(1) + ',' + (30 - (st.runningA - st.runningB) / maxAbs * 26).toFixed(1));
    });
    viewEl.innerHTML += '<div class="panel momentum"><span class="muted small">Score momentum — ' +
      esc(botA.name) + ' minus ' + esc(botB.name) + ' (leg break at order 30)</span>' +
      '<svg viewBox="0 0 600 60" preserveAspectRatio="none" aria-label="Score momentum chart">' +
      '<line x1="0" y1="30" x2="600" y2="30" stroke="#3a4560" stroke-width="1"/>' +
      '<line x1="300" y1="4" x2="300" y2="56" stroke="#3a4560" stroke-dasharray="4 4"/>' +
      '<polyline fill="none" stroke="' + botA.color + '" stroke-width="2.5" points="' + pts.join(' ') + '"/></svg></div>';
    return steps;
  }

  function renderLogTable(el, log, cursor, showWhy) {
    var steps = E.timeline(log);
    var rows = steps.map(function (s, i) {
      var seatNames = s.seatBotIds.map(function (id) { return B.botById(id).name; });
      var bidCell = function (seat) {
        var bid = s.bids[seat];
        if (bid === null || bid === undefined) return '<span class="pill none">pass</span>';
        return bid + (s.valid[seat] ? '' : ' <span class="pill lose">invalid</span>');
      };
      var winner = s.winnerId
        ? '<span class="pill win">' + esc(B.botById(s.winnerId).name) + '</span>'
        : '<span class="pill none">unfilled</span>';
      return '<tr class="' + (i === cursor - 1 ? 'current' : i >= cursor ? 'future' : '') + '">' +
        '<td>' + s.leg + '.' + (s.orderIndex + 1) + '</td>' +
        '<td>' + s.size + 'u · ceil ' + s.ceiling + ' · cost ' + s.cost + '</td>' +
        '<td>' + esc(seatNames[0]) + ': ' + bidCell(0) + '</td>' +
        '<td>' + esc(seatNames[1]) + ': ' + bidCell(1) + '</td>' +
        '<td>' + winner + '</td>' +
        '<td>' + s.runningA + ' : ' + s.runningB + '</td>' +
        (showWhy ? '<td class="muted">' + esc(s.why) + '</td>' : '') + '</tr>';
    }).join('');
    el.innerHTML = '<div style="max-height:420px;overflow:auto"><table><thead><tr>' +
      '<th>Leg.order</th><th>Order</th><th>Seat A bid</th><th>Seat B bid</th><th>Winner</th><th>Running A:B</th>' +
      (showWhy ? '<th>Why</th>' : '') + '</tr></thead><tbody>' + rows + '</tbody></table></div>';
  }

  /* ---------- ARENA ---------- */
  var arena = { log: null, cursor: 0, timer: null };
  fillBotSelect($('arenaBotA'), params.a || 'apex');
  fillBotSelect($('arenaBotB'), params.b || 'orakel');
  if (params.seed) $('arenaSeed').value = params.seed;

  function arenaRender() {
    var steps = renderDuel($('arenaView'), arena.log, arena.cursor);
    $('arenaHash').textContent = 'seed ' + arena.log.seed + ' · hash ' + arena.log.hash;
    $('scrub').value = arena.cursor;
    $('stepLabel').textContent = 'Step ' + arena.cursor + ' / 60' +
      (arena.cursor === 30 ? ' — leg 1 done, seats swap' : '');
    $('timeline').innerHTML = steps.map(function (s, i) {
      var revealed = i < arena.cursor;
      var bg = revealed && s.winnerId ? B.botById(s.winnerId).color : '';
      return '<button class="tcell' + (s.leg === 2 ? ' leg2' : '') + (revealed ? ' done' : '') +
        (revealed && !s.winnerId ? ' unfilled' : '') + (i === arena.cursor - 1 ? ' current' : '') +
        '" data-step="' + (i + 1) + '" title="Leg ' + s.leg + ' order ' + (s.orderIndex + 1) +
        (revealed ? ' — ' + esc(s.why) : '') + '"' + (bg ? ' style="background:' + bg + '"' : '') + '>' +
        (s.orderIndex + 1) + '</button>';
    }).join('');
    document.querySelectorAll('.tcell').forEach(function (c) {
      c.addEventListener('click', function () { arenaStop(); arena.cursor = +c.dataset.step; arenaRender(); });
    });
    renderLogTable($('arenaLog'), arena.log, arena.cursor, false);
  }
  function arenaNew(cursor) {
    arenaStop();
    arena.log = E.playDuel($('arenaSeed').value.trim() || 'arena-42',
      B.botById($('arenaBotA').value), B.botById($('arenaBotB').value));
    arena.cursor = cursor || 0;
    arenaRender();
  }
  function arenaStop() {
    if (arena.timer) { clearInterval(arena.timer); arena.timer = null; $('btnPlay').textContent = '▶ Play'; }
  }
  $('arenaNew').addEventListener('click', function () { arenaNew(0); });
  $('arenaRandom').addEventListener('click', function () {
    $('arenaSeed').value = 'arena-' + Math.floor(Math.random() * 100000); arenaNew(0);
  });
  $('btnFwd').addEventListener('click', function () { arenaStop(); arena.cursor = Math.min(60, arena.cursor + 1); arenaRender(); });
  $('btnBack').addEventListener('click', function () { arenaStop(); arena.cursor = Math.max(0, arena.cursor - 1); arenaRender(); });
  $('btnReset').addEventListener('click', function () { arenaStop(); arena.cursor = 0; arenaRender(); });
  $('btnEnd').addEventListener('click', function () { arenaStop(); arena.cursor = 60; arenaRender(); });
  $('scrub').addEventListener('input', function () { arenaStop(); arena.cursor = +$('scrub').value; arenaRender(); });
  $('btnPlay').addEventListener('click', function () {
    if (arena.timer) { arenaStop(); return; }
    if (arena.cursor >= 60) arena.cursor = 0;
    $('btnPlay').textContent = '⏸ Pause';
    arena.timer = setInterval(function () {
      arena.cursor++;
      if (arena.cursor >= 60) { arena.cursor = 60; arenaRender(); arenaStop(); return; }
      arenaRender();
    }, +$('speed').value);
  });
  arenaNew(Math.min(60, Math.max(0, parseInt(params.step || '0', 10) || 0)));

  /* ---------- REPLAY ---------- */
  var replay = { log: null, cursor: 0 };
  fillBotSelect($('replayBotA'), params.a || 'apex');
  fillBotSelect($('replayBotB'), params.b || 'orakel');
  if (params.seed) $('replaySeed').value = params.seed;
  function replayRender() {
    renderDuel($('replayView'), replay.log, replay.cursor);
    $('replayHash').textContent = 'seed ' + replay.log.seed + ' · hash ' + replay.log.hash;
    var banner = $('replaySeedBanner');
    if (banner) banner.innerHTML = 'seed <b>' + esc(replay.log.seed) + '</b> · log hash <b>' + replay.log.hash + '</b>';
    $('rScrub').value = replay.cursor;
    $('rStepLabel').textContent = 'Step ' + replay.cursor + ' / 60';
    renderLogTable($('replayLog'), replay.log, replay.cursor, true);
  }
  function replayLoad(cursor, log) {
    replay.log = log || E.playDuel($('replaySeed').value.trim() || 'arena-42',
      B.botById($('replayBotA').value), B.botById($('replayBotB').value));
    replay.cursor = cursor || 0;
    replayRender();
  }
  $('replayLoad').addEventListener('click', function () { replayLoad(0); });
  $('rFwd').addEventListener('click', function () { replay.cursor = Math.min(60, replay.cursor + 1); replayRender(); });
  $('rBack').addEventListener('click', function () { replay.cursor = Math.max(0, replay.cursor - 1); replayRender(); });
  $('rScrub').addEventListener('input', function () { replay.cursor = +$('rScrub').value; replayRender(); });
  replayLoad(Math.min(60, Math.max(0, parseInt(params.rstep || params.step || '18', 10) || 0)));

  /* ---------- LEADERBOARD ---------- */
  var LEAGUE_SEEDS = ['league-1', 'league-2', 'league-3', 'league-4', 'league-5'];
  var league = E.leaderboard(B.BOTS, LEAGUE_SEEDS);
  $('leagueNote').textContent = 'Every pair of the ' + B.BOTS.length + ' built-in bots duels on ' +
    LEAGUE_SEEDS.length + ' fixed seeds (' + LEAGUE_SEEDS.join(', ') + '); each duel already plays both seat orders. ' +
    'League points: 3 per win, 1 per draw. Fully deterministic — reload and the table is identical.';
  var maxPts = Math.max.apply(null, league.map(function (r) { return r.points; }));
  $('leagueChart').innerHTML = league.map(function (r) {
    var bot = B.botById(r.id);
    return '<div class="chartrow"><span><span class="dot" style="display:inline-block;background:' + bot.color +
      ';box-shadow:none;width:11px;height:11px"></span> ' + esc(r.name) + '</span>' +
      '<span class="bar"><i style="width:' + Math.round(r.points / maxPts * 100) + '%;background:' + bot.color + '"></i></span>' +
      '<span class="muted">' + r.points + ' pts</span></div>';
  }).join('');
  $('leagueTable').innerHTML = '<table><thead><tr><th>#</th><th>Bot</th><th>Played</th><th>W</th><th>D</th><th>L</th>' +
    '<th>League pts</th><th>Avg score / duel</th></tr></thead><tbody>' +
    league.map(function (r, i) {
      return '<tr><td class="rank">' + (i === 0 ? '👑' : i + 1) + '</td><td><b>' + esc(r.name) + '</b></td>' +
        '<td>' + r.played + '</td><td>' + r.won + '</td><td>' + r.drawn + '</td><td>' + r.lost + '</td>' +
        '<td><b>' + r.points + '</b></td><td>' + r.avgScore + '</td></tr>';
    }).join('') + '</tbody></table>';
  $('botCards').innerHTML = B.BOTS.map(function (b) {
    return '<div class="botmini" style="--bot:' + b.color + '"><b>' + esc(b.name) + '</b><p>' + esc(b.tagline) + '</p></div>';
  }).join('');

  /* ---------- COMPARE ---------- */
  fillBotSelect($('cmpX'), params.x || 'orakel');
  fillBotSelect($('cmpY'), params.y || 'apex');
  function runCompare() {
    var x = B.botById($('cmpX').value), y = B.botById($('cmpY').value);
    var preferred = ['sprint', 'marge', 'sniper', 'konstant', 'zufall'];
    var opponents = preferred.map(B.botById).filter(function (b) {
      return b.id !== x.id && b.id !== y.id;
    }).slice(0, 3);
    var seeds = ['arena-1', 'arena-2', 'arena-3'];
    var c = E.compareVersions(x, y, opponents, seeds);
    var verdict = c.diff > 0
      ? '✅ <b>' + esc(y.name) + '</b> outscores <b>' + esc(x.name) + '</b> by ' + c.diff + ' points overall.'
      : c.diff < 0
        ? '⚠ <b>' + esc(y.name) + '</b> scores ' + (-c.diff) + ' points <i>less</i> than <b>' + esc(x.name) + '</b> — this version is a regression on these seeds.'
        : '🤝 Dead even on these seeds.';
    $('compareView').innerHTML =
      '<div class="resultbanner">' + esc(x.name) + ' ' + c.totalX + ' → ' + esc(y.name) + ' ' + c.totalY +
      ' (' + (c.diff >= 0 ? '+' : '') + c.diff + ')</div>' +
      '<div class="panel"><p>' + verdict + '</p>' +
      '<p class="muted small">Opponents: ' + opponents.map(function (o) { return esc(o.name); }).join(', ') +
      ' · seeds: ' + seeds.join(', ') + ' · ' + c.changed.length + ' of ' +
      (opponents.length * seeds.length * 60) + ' orders changed outcome or profit.</p>' +
      '<table><thead><tr><th>Opponent</th><th>' + esc(x.name) + ' score</th><th>vs opp</th>' +
      '<th>' + esc(y.name) + ' score</th><th>vs opp</th><th>Diff (Y−X)</th></tr></thead><tbody>' +
      c.rows.map(function (r) {
        return '<tr><td><b>' + esc(r.opponent) + '</b></td><td>' + r.xScore + '</td><td class="muted">' + r.xOppScore + '</td>' +
          '<td>' + r.yScore + '</td><td class="muted">' + r.yOppScore + '</td>' +
          '<td><b style="color:' + (r.diff >= 0 ? 'var(--good)' : 'var(--bad)') + '">' +
          (r.diff >= 0 ? '+' : '') + r.diff + '</b></td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<div class="panel"><h2>Orders where the result changed</h2>' +
      '<div style="max-height:420px;overflow:auto"><table><thead><tr><th>Opponent</th><th>Seed</th><th>Leg.order</th>' +
      '<th>Order</th><th>' + esc(x.name) + '</th><th>' + esc(y.name) + '</th></tr></thead><tbody>' +
      c.changed.slice(0, 60).map(function (ch) {
        return '<tr><td>' + esc(ch.opponent) + '</td><td>' + esc(ch.seed) + '</td>' +
          '<td>' + ch.leg + '.' + (ch.orderIndex + 1) + '</td>' +
          '<td>' + ch.size + 'u · ceil ' + ch.ceiling + '</td>' +
          '<td>' + ch.xOutcome + (ch.xProfit ? ' (+' + ch.xProfit + ')' : '') + '</td>' +
          '<td>' + ch.yOutcome + (ch.yProfit ? ' (+' + ch.yProfit + ')' : '') + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      (c.changed.length > 60 ? '<p class="muted small">Showing first 60 of ' + c.changed.length + ' changed orders.</p>' : '') +
      '</div>';
  }
  $('cmpRun').addEventListener('click', runCompare);
  runCompare();

  /* ---------- DEVELOPER ---------- */
  $('exportBtn').addEventListener('click', function () {
    var json = JSON.stringify(arena.log, null, 2);
    $('logJson').value = json;
    var blob = new Blob([json], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'botarena-duel-' + arena.log.seed + '-' + arena.log.hash + '.json';
    a.click();
    URL.revokeObjectURL(a.href);
  });
  $('copyBtn').addEventListener('click', function () {
    if (!$('logJson').value) $('logJson').value = JSON.stringify(arena.log, null, 2);
    $('logJson').select();
    if (navigator.clipboard) navigator.clipboard.writeText($('logJson').value);
  });
  $('importBtn').addEventListener('click', function () {
    try {
      var log = JSON.parse($('logJson').value);
      if (!log || log.app !== 'BotArena' || !log.legs || log.legs.length !== 2) {
        throw new Error('not a BotArena duel log');
      }
      // Rebuild from seed+bots and verify the imported hash matches.
      var rebuilt = E.playDuel(log.seed, B.botById(log.botA), B.botById(log.botB));
      var ok = rebuilt.hash === log.hash;
      replayLoad(18, rebuilt);
      showScreen('replay');
      $('importMsg').textContent = ok
        ? 'Imported ✔ hash verified against a fresh rebuild from the seed.'
        : 'Imported, but hash mismatch — showing the rebuilt duel from its seed instead.';
    } catch (err) {
      $('importMsg').textContent = 'Import failed: ' + err.message;
    }
  });
  $('determinismBtn').addEventListener('click', function () {
    var a = E.playDuel(arena.log.seed, B.botById(arena.log.botA), B.botById(arena.log.botB));
    var b = E.playDuel(arena.log.seed, B.botById(arena.log.botA), B.botById(arena.log.botB));
    var same = JSON.stringify(a) === JSON.stringify(b) && a.hash === arena.log.hash;
    $('determinismResult').innerHTML = '<div class="why">' + (same
      ? '✅ Deterministic: two fresh rebuilds from seed <b>' + esc(a.seed) + '</b> are byte-identical, hash <b>' + a.hash + '</b>.'
      : '❌ Mismatch detected — hashes ' + a.hash + ' vs ' + b.hash) + '</div>';
  });
  $('customRun').addEventListener('click', function () {
    try {
      var fn = new Function('state', $('customBot').value);
      var mine = { id: 'custom', name: 'YourBot', color: '#00c2a8', tagline: 'custom', bid: fn };
      var log = E.playDuel('arena-42', mine, B.botById('apex'));
      $('customResult').innerHTML = '<div class="why">' +
        (log.winnerId === 'custom' ? '👑 YourBot wins ' : log.winnerId ? 'Apex wins ' : '🤝 Draw ') +
        log.totalA + ' : ' + log.totalB + ' · hash ' + log.hash +
        '<br><span class="muted">Tip: capacity is scarce (24/leg) — margin per unit usually beats winning volume.</span></div>';
    } catch (err) {
      $('customResult').innerHTML = '<div class="why">❌ Bot error: ' + esc(err.message) + '</div>';
    }
  });

  document.addEventListener('keydown', function (e) {
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
    if (e.key === ' ') { e.preventDefault(); $('btnPlay').click(); }
    else if (e.key === 'ArrowRight') $('btnFwd').click();
    else if (e.key === 'ArrowLeft') $('btnBack').click();
    else if (e.key >= '1' && e.key <= '5') {
      showScreen(['arena', 'replay', 'leaderboard', 'compare', 'developer'][+e.key - 1]);
    }
  });
  if (params.screen) showScreen(params.screen);
})();
