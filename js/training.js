/* training.js — puzzle deck, spaced repetition, daily plan, calendar export. */
(function (root) {
  'use strict';
  var DAY = 86400000;

  /* ---------------- endgame curriculum ----------------
     Starter set of theoretical positions. Descriptions are written here, not
     lifted from any book; extend it by adding an entry here (and its pin in
     test/rules.js). Each study is played out on the board. fen: the position;
     play: the side you take ('w' or 'b'; when it is not the side to move, the
     engine moves first); result: what your side is to get, 'win' or 'draw'
     (judgeStudy below reads the end of the game against it). Every position and
     its result were checked against the Lichess tablebase or Stockfish on
     12 October 2026 (notes/GUIDE.md). */
  var ENDGAMES = [
    { id: 'lucena', name: 'Lucena — building the bridge', tier: 1, family: 'rook',
      fen: '2K5/2P1k3/8/8/8/8/r7/3R4 w - - 0 1', play: 'w', result: 'win',
      goal: 'White to play and win.',
      idea: 'The pawn cannot queen while the enemy rook checks from behind. Post your rook on the fourth rank first, walk the king out, then interpose the rook to block the final check.' },
    { id: 'philidor', name: 'Philidor — third-rank defence', tier: 1, family: 'rook',
      fen: '4k3/R7/1r6/4PK2/8/8/8/8 b - - 0 1', play: 'b', result: 'draw',
      goal: 'Black to play and draw.',
      idea: 'Hold the rook on the sixth rank so the white king cannot advance. The instant the pawn steps to the sixth, drop the rook to the first rank and check from behind forever.' },
    { id: 'vancura', name: 'Vancura — drawing against the a-pawn', tier: 2, family: 'rook',
      fen: 'R7/7k/P4r2/8/4K3/8/8/8 b - - 0 1', play: 'b', result: 'draw',
      goal: 'Black to play and draw.',
      idea: 'Attack the rook pawn from the side along the sixth rank rather than blockading in front. The white rook stays tied to the pawn and the black king shelters near the h-file.' },
    { id: 'behind-passer', name: 'Rooks belong behind passed pawns', tier: 1, family: 'rook',
      fen: '1r3k2/8/8/1P6/8/8/8/1R4K1 w - - 0 1', play: 'w', result: 'draw',
      goal: 'White to play and draw. With best play it is a draw; the lesson is which rook stays active as the pawn runs, and which is tied down in front of it.',
      idea: 'The rook behind the pawn grows more active with every advance; the rook in front grows more passive. Trade this understanding for tempo, not material.' },
    { id: 'saavedra', name: 'Saavedra — underpromotion', tier: 2, family: 'rook vs pawn',
      fen: '8/8/1KP5/3r4/8/8/8/k7 w - - 0 1', play: 'w', result: 'win',
      goal: 'White to play and win.',
      idea: 'Queening allows a stalemate trick. Promote to a rook instead and the threat of mate on the a-file decides.' },
    { id: 'opposition', name: 'Opposition and key squares — White to move', tier: 1, family: 'pawn',
      fen: '8/8/8/4k3/8/4K3/4P3/8 w - - 0 1', play: 'b', result: 'draw',
      goal: 'White to move, and it is a draw. You have Black: keep the opposition and hold it.',
      idea: 'The result flips on whose turn it is: with Black to move the same position is lost. Learn the three key squares in front of the pawn and count distant opposition before you touch a piece.' },
    { id: 'opposition-b', name: 'Opposition and key squares — Black to move', tier: 1, family: 'pawn',
      fen: '8/8/8/4k3/8/4K3/4P3/8 b - - 0 1', play: 'w', result: 'win',
      goal: 'Black to move, and White wins. You have White: take the opposition, reach a key square and win.',
      idea: 'The result flips on whose turn it is: with White to move the same position is a draw. Learn the three key squares in front of the pawn and count distant opposition before you touch a piece.' },
    { id: 'breakthrough', name: 'The three-pawn breakthrough', tier: 1, family: 'pawn',
      fen: '6k1/ppp5/8/PPP5/8/8/8/6K1 w - - 0 1', play: 'w', result: 'win',
      goal: 'White to play and win.',
      idea: 'A pawn sacrifice in the centre of the trio creates an unstoppable passer. Calculate the race to the end rather than assessing by feel.' },
    { id: 'reti', name: 'Réti — the king that walks two ways at once', tier: 2, family: 'pawn',
      fen: '7K/8/k1P5/7p/8/8/8/8 w - - 0 1', play: 'w', result: 'draw',
      goal: 'White to play and draw.',
      idea: 'Diagonal king moves chase the enemy pawn and support your own simultaneously. Geometry on a chessboard is not Euclidean.' },
    { id: 'bn-mate', name: 'Bishop and knight mate', tier: 3, family: 'technique',
      fen: '8/8/8/4k3/8/8/8/3BKN2 w - - 0 1', play: 'w', result: 'win',
      goal: 'White to play and mate within fifty moves.',
      idea: 'Drive the king to a corner matching your bishop. The knight traces a W to cut escape squares while the bishop holds the long diagonal.' },
    { id: 'two-bishops', name: 'Two bishops mate', tier: 2, family: 'technique',
      fen: '8/8/8/4k3/8/8/8/2B1KB2 w - - 0 1', play: 'w', result: 'win',
      goal: 'White to play and mate efficiently.',
      idea: 'Bishops on adjacent diagonals build a wall; the king does the pushing. Any corner will do.' },
    { id: 'wrong-bishop', name: 'Rook pawn and the wrong bishop', tier: 2, family: 'minor piece',
      fen: '8/4k3/8/7P/2B3K1/8/8/8 b - - 0 1', play: 'b', result: 'draw',
      goal: 'Black to play and draw.',
      idea: 'The bishop does not control h8, the pawn\u2019s promotion square, so a king that reaches the corner can never be driven out: it is a draw. Recognise that before you calculate, then get there: only one first move reaches the corner in time.' },
    { id: 'opp-bishops', name: 'Opposite-coloured bishops: two pawns is often not enough', tier: 2, family: 'minor piece',
      fen: '2k5/6b1/6B1/4P3/5P2/8/8/6K1 b - - 0 1', play: 'b', result: 'draw',
      goal: 'Black to play and draw, two pawns down.',
      idea: 'Put the king in front of the pawns, on the light squares your bishop cannot reach, and let the bishop hold the dark ones. Connected pawns stopped that way do not win; pawns far apart, or pushed to the sixth with their king beside them, usually do. Decide before trading into it.' },
    { id: 'q-vs-pawn', name: 'Queen against a pawn on the seventh', tier: 2, family: 'queen',
      fen: 'K7/8/8/8/8/8/1pk5/7Q w - - 0 1', play: 'w', result: 'win',
      goal: 'White to play and win against the knight pawn.',
      idea: 'Centre and knight pawns lose: check until the king has to stand in front of its pawn, and spend each tempo that buys bringing your own king one square closer. Rook and bishop pawns draw when the defending king stands beside the pawn and the queen\u2019s king is far away: the king goes to the corner, where taking the pawn is stalemate.' },
    { id: 'short-side', name: 'Short-side defence in rook endings', tier: 3, family: 'rook',
      fen: '4k3/R7/4K3/4P3/8/8/8/1r6 b - - 0 1', play: 'b', result: 'draw',
      goal: 'Black to play and draw: rook and pawn down, with Philidor\u2019s defence no longer available.',
      idea: 'Put the king on the short side of the pawn and check from the long side. The checking distance of three files is what makes it hold.' }
  ];

  /* The verdict on a study once the game on its board is over. over: what
     Chess.gameOver() says; toMove: the side to move at the end, which after a
     checkmate is the side mated. A win is only a mate you give; a draw is any draw
     (stalemate, no mating material, threefold repetition, the fifty-move rule). */
  function judgeStudy(eg, over, toMove) {
    var mate = over === 'checkmate', won = mate && toMove !== eg.play;
    if (eg.result === 'win') {
      return won ? { solved: true, text: 'Solved: you won, as the study asks.' }
        : { solved: false, text: mate ? 'Failed: you were mated, and the study asks for a win.' : 'Failed: a draw, and the study asks for a win.' };
    }
    if (mate && !won) return { solved: false, text: 'Failed: you lost, and the study asks for a draw.' };
    return { solved: true, text: won ? 'Solved: you won, which is more than the draw the study asks for.' : 'Solved: a draw, as the study asks.' };
  }

  /* ---------------- spaced repetition (SM-2 variant) ---------------- */

  function newCard(id, meta) {
    return { id: id, ease: 2.4, interval: 0, reps: 0, lapses: 0,
      due: Date.now(), last: null, meta: meta || {}, history: [] };
  }

  // grade: 0 failed, 1 hard, 2 good, 3 instant
  function review(card, grade, now) {
    now = now || Date.now();
    card.history.push({ t: now, g: grade });
    if (card.history.length > 30) card.history.shift();
    if (grade === 0) {
      card.lapses++; card.reps = 0;
      card.ease = Math.max(1.3, card.ease - 0.25);
      card.interval = 0;
      card.due = now + 20 * 60 * 1000; // back today
    } else {
      card.reps++;
      card.ease = Math.max(1.3, Math.min(3.2, card.ease + (grade === 3 ? 0.12 : grade === 2 ? 0.02 : -0.14)));
      if (card.reps === 1) card.interval = grade === 1 ? 1 : 2;
      else if (card.reps === 2) card.interval = grade === 1 ? 3 : 6;
      else card.interval = Math.round(card.interval * card.ease * (grade === 1 ? 0.7 : 1));
      card.interval = Math.max(1, Math.min(240, card.interval));
      card.due = now + card.interval * DAY;
    }
    card.last = now;
    return card;
  }

  function retention(card) {
    if (!card.history.length) return null;
    var hits = card.history.filter(function (h) { return h.g > 0; }).length;
    return +(hits / card.history.length).toFixed(2);
  }

  /* ---------------- deck building ---------------- */

  /* Turn mined errors into puzzle cards. Only positions with a known refutation
     become puzzles; everything else becomes a "review" item instead. A stored best
     move that is no legal move in the position (a damaged line in the game's data)
     makes no card: nothing played could ever solve it. */
  function buildDeck(errors, existing) {
    existing = existing || {};
    var deck = [];
    errors.forEach(function (e) {
      if (!e.best) return;
      if (e.best === e.played) return;
      if (!new root.Chess(e.fen).moveFromSan(e.best)) return;
      var card = existing[e.key] || newCard(e.key);
      card.meta = {
        fen: e.fen, solution: e.best, solutionUci: e.bestUci, played: e.played,
        line: e.line, cpLoss: e.cpLoss, severity: e.severity, phase: e.phase,
        motifs: e.motifs, gameUrl: e.gameUrl, moveNo: e.moveNo, myColor: e.myColor,
        opening: e.opening, date: e.date, timePressure: e.timePressure
      };
      deck.push(card);
    });
    return deck;
  }

  function dueCards(deck, now) {
    now = now || Date.now();
    return deck.filter(function (c) { return c.due <= now; })
      .sort(function (a, b) { return (b.meta.cpLoss || 0) - (a.meta.cpLoss || 0); });
  }

  /* ---------------- daily plan ---------------- */

  function seededRandom(seed) {
    var s = 0;
    for (var i = 0; i < seed.length; i++) s = (s * 31 + seed.charCodeAt(i)) >>> 0;
    return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }

  function dateKey(d) {
    var x = new Date(d);
    return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
  }

  /* Weekly rhythm. Middlegame work is the backbone because that's where the
     errors are; endgame theory appears twice a week so it accumulates without
     eating the calendar. */
  var RHYTHM = {
    0: ['recall', 'sparring', 'review'],           // Sunday
    1: ['recall', 'motif', 'calculation'],          // Monday
    2: ['recall', 'endgame', 'motif'],              // Tuesday
    3: ['recall', 'sparring', 'review'],            // Wednesday
    4: ['recall', 'calculation', 'motif'],          // Thursday
    5: ['recall', 'sparring', 'calculation'],       // Friday
    6: ['recall', 'endgame', 'review']              // Saturday
  };

  var BLOCK_META = {
    recall: { label: 'Blunder recall', minutes: 10,
      note: 'Positions you have already got wrong, resurfaced on schedule.' },
    motif: { label: 'Motif drill', minutes: 15,
      note: 'Concentrated work on the pattern costing you the most rating.' },
    calculation: { label: 'Calculation set', minutes: 20,
      note: 'Sharp positions from your own games. Write the line before you move.' },
    endgame: { label: 'Endgame theory', minutes: 20,
      note: 'One theoretical position, learned to the point you could teach it.' },
    sparring: { label: 'Sparring games', minutes: 30,
      note: 'Games against the model of your own play, at your measured strength.' },
    review: { label: 'Game justification', minutes: 20,
      note: 'Replay a recent game and defend every move out loud before seeing the engine.' }
  };

  function planDay(date, profile, deck, opts) {
    opts = opts || {};
    var d = new Date(date);
    var key = dateKey(d);
    var rnd = seededRandom(key + (opts.salt || ''));
    var blocks = (opts.rhythm || RHYTHM)[d.getDay()].slice();
    if (opts.minutesBudget) {
      var used = 0, kept = [];
      blocks.forEach(function (b) {
        if (used + BLOCK_META[b].minutes <= opts.minutesBudget) { kept.push(b); used += BLOCK_META[b].minutes; }
      });
      blocks = kept.length ? kept : [blocks[0]];
    }

    // Due at any time on this day, not only by its first instant: a card graded at
    // 19:00 with a 2-day interval is due at 19:00 two days on, and that day lists it.
    var due = dueCards(deck, new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() - 1);
    var topMotifs = (profile && profile.motifs || []).filter(function (m) {
      return m.motif !== 'positional' && m.motif !== 'unclassified';
    }).slice(0, 6);
    var weakestPhase = null;
    if (profile && profile.phases) {
      weakestPhase = Object.keys(profile.phases).sort(function (a, b) {
        return profile.phases[b].acplInPhase - profile.phases[a].acplInPhase;
      })[0];
    }

    var items = blocks.map(function (b) {
      var meta = BLOCK_META[b];
      var item = { type: b, label: meta.label, minutes: meta.minutes, note: meta.note, payload: {} };
      if (b === 'recall') {
        item.payload.cardIds = due.slice(0, 12).map(function (c) { return c.id; });
        item.count = item.payload.cardIds.length;
        if (!item.count) item.note = 'Nothing due. Import newer games or take the day.';
      } else if (b === 'motif') {
        var m = topMotifs.length ? topMotifs[Math.floor(rnd() * Math.min(3, topMotifs.length))] : null;
        item.payload.motif = m ? m.motif : null;
        item.label = m ? 'Motif drill — ' + m.motif : 'Motif drill';
        item.payload.cardIds = deck.filter(function (c) {
          return m && (c.meta.motifs || []).indexOf(m.motif) > -1;
        }).slice(0, 10).map(function (c) { return c.id; });
        item.count = item.payload.cardIds.length;
      } else if (b === 'calculation') {
        var pool = deck.filter(function (c) {
          return c.meta.phase === (weakestPhase === 'opening' ? 'middlegame' : weakestPhase) &&
            (c.meta.cpLoss || 0) >= 150;
        });
        if (pool.length < 4) pool = deck.filter(function (c) { return (c.meta.cpLoss || 0) >= 200; });
        item.payload.cardIds = shuffle(pool, rnd).slice(0, 6).map(function (c) { return c.id; });
        item.count = item.payload.cardIds.length;
        item.payload.requireLine = true;
      } else if (b === 'endgame') {
        var tierPool = ENDGAMES.filter(function (e) { return e.tier <= (opts.endgameTier || 2); });
        if (!tierPool.length) tierPool = ENDGAMES;
        var pick = tierPool[Math.floor(rnd() * tierPool.length)];
        item.payload.endgameId = pick.id;
        item.label = 'Endgame — ' + pick.name;
        item.note = pick.goal;
      } else if (b === 'sparring') {
        item.payload.games = 2;
        item.payload.color = rnd() > 0.5 ? 'w' : 'b';
        item.note = 'Two games as ' + (item.payload.color === 'w' ? 'White' : 'Black') +
          ' against your mirror at ' + (profile && profile.calibration ? profile.calibration.trueStrength : '—') + '.';
      } else {   // 'review': every block type is one of the six above (BLOCK_META[b] is read first)
        item.note = 'Pick the most recent game you have not justified yet.';
      }
      return item;
    });

    return {
      date: key,
      weekday: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.getDay()],
      totalMinutes: items.reduce(function (s, i) { return s + i.minutes; }, 0),
      items: items
    };
  }

  function shuffle(arr, rnd) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rnd() * (i + 1));   // the plan's seeded generator: the same day, the same order
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  // Steps by calendar date, not by 24 hours: across a clock change a day is
  // 23 or 25 hours long, and midnight + 24h lands on the same date twice.
  function planRange(startDate, days, profile, deck, opts) {
    var out = [], s = new Date(startDate);
    for (var i = 0; i < days; i++) {
      out.push(planDay(new Date(s.getFullYear(), s.getMonth(), s.getDate() + i).getTime(), profile, deck, opts));
    }
    return out;
  }

  /* ---------------- calendar export ---------------- */

  function toICS(plans, opts) {
    opts = opts || {};
    // An hour that is not a whole number from 0 to 23 (a typo in Settings, a key
    // missing from an old backup) is the default, never NaN in the file.
    var hour = +opts.hour;
    if (opts.hour == null || opts.hour === '' || !(hour >= 0 && hour <= 23 && hour % 1 === 0)) hour = 19;
    // Floating times are wall-clock times, so they are formatted by arithmetic on
    // the date's own numbers. A local Date would move 02:00 on the night the clocks
    // go forward to 03:00, an hour that does not exist there.
    function stamp(dateKey, minutes) {
      var ymd = dateKey.split('-').map(Number);
      var x = new Date(Date.UTC(ymd[0], ymd[1] - 1, ymd[2] + Math.floor(minutes / 1440)));   // UTC: no clock changes
      var m = minutes % 1440;
      return x.getUTCFullYear() + String(x.getUTCMonth() + 1).padStart(2, '0') + String(x.getUTCDate()).padStart(2, '0') +
        'T' + String(Math.floor(m / 60)).padStart(2, '0') + String(m % 60).padStart(2, '0') + '00';
    }
    // Times are "floating" (no TZID): a study block at 19:00 means 19:00
    // wherever the calendar is opened, which is what a personal plan wants.
    var dtstamp = new Date(opts.now || Date.now()).toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
    var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Dvoretsky Lab//EN', 'CALSCALE:GREGORIAN'];
    plans.forEach(function (p) {
      var offset = 0;
      p.items.forEach(function (item, idx) {
        var from = hour * 60 + offset;
        offset += item.minutes;
        lines.push('BEGIN:VEVENT');
        lines.push('UID:' + p.date + '-' + idx + '@dvoretsky.lab');
        lines.push('DTSTAMP:' + dtstamp);
        lines.push('DTSTART:' + stamp(p.date, from));
        lines.push('DTEND:' + stamp(p.date, hour * 60 + offset));
        lines.push('SUMMARY:' + escapeICS(item.label));
        lines.push('DESCRIPTION:' + escapeICS(item.note + (item.count ? ' (' + item.count + ' positions)' : '')));
        lines.push('END:VEVENT');
      });
    });
    lines.push('END:VCALENDAR');
    return lines.map(foldICS).join('\r\n');
  }

  // RFC 5545 3.1: lines longer than 75 octets continue on the next line after
  // CRLF + one space. Counted in UTF-8 bytes, and never splitting a character.
  var UTF8 = new TextEncoder();   // in place of unescape(encodeURIComponent(ch)): unescape is deprecated
  function foldICS(line) {
    var out = '', len = 0;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i], code = line.charCodeAt(i);
      if (code >= 0xD800 && code <= 0xDBFF && i + 1 < line.length) ch += line[++i];   // keep surrogate pairs whole
      var bytes = UTF8.encode(ch).length;
      if (len + bytes > 75) { out += '\r\n '; len = 1; }
      out += ch; len += bytes;
    }
    return out;
  }

  function escapeICS(s) {
    return String(s || '').replace(/([,;\\])/g, '\\$1').replace(/\n/g, '\\n');
  }

  root.Training = {
    ENDGAMES: ENDGAMES, BLOCK_META: BLOCK_META, RHYTHM: RHYTHM,
    judgeStudy: judgeStudy, newCard: newCard, review: review, retention: retention,
    buildDeck: buildDeck, dueCards: dueCards,
    planDay: planDay, planRange: planRange, dateKey: dateKey, toICS: toICS
  };
})(typeof window !== 'undefined' ? window : globalThis);
