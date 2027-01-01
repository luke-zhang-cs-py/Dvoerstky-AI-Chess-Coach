/* ui.js — application shell and the five workspaces. */
(function () {
  'use strict';
  var Chess = window.Chess, Engine = window.Engine, Data = window.Data,
      Analysis = window.Analysis, Training = window.Training, Coach = window.Coach,
      Sparring = window.Sparring, Board = window.Board, Store = Data.Store,
      StockfishReader = window.StockfishReader, Titled = window.Titled;

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

  /* ---------- what comes back from storage or a backup file is untrusted ----------
     A backup is a file anyone can edit, and the fields below reach innerHTML
     and href. Coerce each to the shape the app itself would have written. */
  var RESULT_OK = /^(1-0|0-1|1\/2-1\/2|\*)$/;
  function numOrNull(v) { if (v == null || v === '') return null; v = +v; return isFinite(v) ? v : null; }
  function strOrNull(v) { return v == null ? null : String(v); }
  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function cleanGame(g) {
    g.result = RESULT_OK.test(g.result) ? g.result : '*';
    g.myColor = g.myColor === 'b' ? 'b' : 'w';
    // a game with no result ("*") has no score, so results maths leaves it out
    g.score = g.result === '*' && g.score == null ? null : [0, 0.5, 1].indexOf(+g.score) > -1 ? +g.score : 0.5;
    ['myRating', 'oppRating', 'ratingDiff', 'acpl', 'oppAcpl', 'accuracy', 'clockInitial',
     'clockIncrement', 'openingPly'].forEach(function (k) { g[k] = numOrNull(g[k]); });
    ['id', 'myName', 'oppName', 'eco', 'openingName', 'status', 'speed', 'perf', 'source', 'judgmentText']
      .forEach(function (k) { g[k] = strOrNull(g[k]); });
    g.date = numOrNull(g.date) || Date.now();
    g.endedAt = numOrNull(g.endedAt) || g.date;
    g.url = typeof g.url === 'string' && /^https?:\/\//i.test(g.url) ? g.url : null;   // no javascript: links
    g.analysed = !!g.analysed;
    if (!g.id) g.id = 'g' + Math.random().toString(36).slice(2, 10);
    return g;
  }
  // 'YYYY-MM-DD' that is a day on the calendar: "2026-13-01" and "2026-02-31" are not, and would make dates NaN.
  function isRealDay(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var t = Date.parse(s);
    return isFinite(t) && new Date(t).toISOString().slice(0, 10) === s;
  }
  function cleanTrack(list) {
    return (Array.isArray(list) ? list : []).filter(function (p) {
      return isObj(p) && isRealDay(p.day) && isFinite(+p.measured);
    }).map(function (p) {
      return { day: p.day, measured: +p.measured, moe: numOrNull(p.moe) || 0, rating: numOrNull(p.rating),
               acpl: numOrNull(p.acpl), n: numOrNull(p.n) || 0 };
    });
  }
  function cleanCards(cards) {
    var out = {};
    if (!isObj(cards)) return out;
    Object.keys(cards).forEach(function (k) {
      var c = cards[k];
      if (!isObj(c)) return;
      out[k] = { id: String(c.id || k), ease: numOrNull(c.ease) || 2.5, interval: numOrNull(c.interval) || 0,
        reps: numOrNull(c.reps) || 0, lapses: numOrNull(c.lapses) || 0, due: numOrNull(c.due) || 0,
        last: numOrNull(c.last), history: Array.isArray(c.history) ? c.history.slice(-10) : [] };
    });
    return out;
  }
  // What a justification the Review tab wrote looks like; the rubric numbers and
  // the notes reach innerHTML, and a missing notes list would throw on render.
  var RUBRIC_NUMBERS = ['words', 'lines', 'concreteness', 'candidates', 'opponentAwareness', 'evaluation', 'quality'];
  var RUBRIC_FLAGS = ['hedging', 'sawBest', 'sawRefutation'];
  function cleanTranscripts(all) {
    var out = {};
    if (!isObj(all)) return out;
    Object.keys(all).forEach(function (id) {
      if (!isObj(all[id])) return;
      var game = out[id] = {};
      Object.keys(all[id]).forEach(function (ply) {
        var e = all[id][ply];
        if (!/^\d+$/.test(ply) || !isObj(e)) return;
        var raw = isObj(e.score) ? e.score : {}, score = {};
        RUBRIC_NUMBERS.forEach(function (k) { score[k] = numOrNull(raw[k]) || 0; });
        RUBRIC_FLAGS.forEach(function (k) { score[k] = !!raw[k]; });
        game[ply] = { text: String(e.text == null ? '' : e.text), san: String(e.san == null ? '' : e.san),
          score: score, cpLoss: numOrNull(e.cpLoss) || 0, best: strOrNull(e.best),
          notes: Array.isArray(e.notes) ? e.notes.map(String) : [], at: numOrNull(e.at) };
      });
    });
    return out;
  }
  // Days logged as done: read as day -> truthy, and written to, so anything but an object is none.
  function cleanCompleted(v) { return isObj(v) ? v : {}; }
  // Settings reach innerHTML too (the window's label, the speed in a sync notice):
  // keep each key the app knows, as the value the app itself would have stored.
  var PERFS = ['all', 'ultraBullet', 'bullet', 'blitz', 'rapid', 'classical', 'correspondence'];
  var WINDOW_STEPS = [7, 14, 30, 60, 90, 180, 365, 730, 1095, 0];   // days, for sync, strength and scout; 0 = all time
  var UI_SCALES = ['1', '1.12', '1.25', '1.4'];   // the text sizes the list beside Sync offers
  var SETTINGS_DEFAULTS = { minutes: 60, endgameTier: 2, hour: 19, apiKey: '', perf: 'all',
    boardTheme: 'cyan', pieceSet: 'glyph', showCoords: true, uiScale: '1', windowDays: 0 };
  // A session hour is a whole hour of the day; a budget is a positive number of minutes.
  function validHour(v) { v = numOrNull(v); return v != null && v >= 0 && v <= 23 && v % 1 === 0 ? v : null; }
  function validMinutes(v) { v = numOrNull(v); return v != null && v > 0 && v <= 1440 ? v : null; }
  function validTier(v) { v = numOrNull(v); return [1, 2, 3].indexOf(v) > -1 ? v : null; }
  // Stored or restored settings, every key the app knows, over the defaults: a blob
  // missing a key (or holding a bad one) still gives the app a whole set.
  function cleanSettings(v) { return Object.assign({}, SETTINGS_DEFAULTS, pickSettings(v)); }
  // Only the keys present in v, each as the app itself would have stored it.
  function pickSettings(v) {
    var out = {};
    if (!isObj(v)) return out;
    if (validMinutes(v.minutes) != null) out.minutes = validMinutes(v.minutes);
    if (validTier(v.endgameTier) != null) out.endgameTier = validTier(v.endgameTier);
    if (validHour(v.hour) != null) out.hour = validHour(v.hour);
    ['apiKey', 'model'].forEach(function (k) { if (typeof v[k] === 'string') out[k] = v[k]; });
    if ('perf' in v) out.perf = PERFS.indexOf(v.perf) > -1 ? v.perf : 'all';
    if ('boardTheme' in v) out.boardTheme = /^[a-z]+(-[a-z]+)?$/.test(v.boardTheme) ? v.boardTheme : 'cyan';
    if ('pieceSet' in v) out.pieceSet = v.pieceSet === 'letters' ? 'letters' : 'glyph';
    if ('showCoords' in v) out.showCoords = v.showCoords !== false;
    // only a size the list has: any number would scale every rem on the page by it (a hand-edited 50 is unusable)
    if ('uiScale' in v) out.uiScale = UI_SCALES.indexOf(String(+v.uiScale)) > -1 ? String(+v.uiScale) : '1';
    if ('windowDays' in v) out.windowDays = WINDOW_STEPS.indexOf(+v.windowDays) > -1 ? +v.windowDays : 0;
    return out;
  }

  var S = {
    handle: Store.get('handle', ''),
    games: [],
    profile: null,
    deck: {},
    cardState: cleanCards(Store.get('cards', {})),
    track: cleanTrack(Store.get('track', [])),
    transcripts: cleanTranscripts(Store.get('transcripts', {})),
    completed: cleanCompleted(Store.get('completed', {})),
    settings: cleanSettings(Store.get('settings', null)),
    engine: new Engine(),
    spar: null,
    review: null,
    drill: null,
    scout: null
  };

  // Settings saved before the window existed were on the old default of rapid
  // games from the last 90 days. Move them to the new default once: every
  // standard speed, all time. A speed picked after this sticks.
  (function () {
    var stored = Store.get('settings', null);
    if (isObj(stored) && !('windowDays' in stored)) {
      S.settings.windowDays = 0;
      if (S.settings.perf === 'rapid') S.settings.perf = 'all';
      Store.set('settings', S.settings);
    }
  })();

  /* ---------- how far back: one window for sync, strength and scout ---------- */
  function windowLabel(days) {
    if (!days) return 'All time';
    if (days % 365 === 0) return 'Last ' + (days === 365 ? 'year' : days / 365 + ' years');
    return 'Last ' + days + ' days';
  }
  function windowPhrase(days) { return days ? 'in the last ' + windowLabel(days).slice(5).toLowerCase() : 'across the whole history'; }
  function perfLabel(perf) { return !perf || perf === 'all' ? '' : perf + ' '; }
  // The speed most of these games were played at: the rating to anchor to when syncing "all".
  function mainPerf(games) {
    var n = {};
    games.forEach(function (g) { if (g.perf) n[g.perf] = (n[g.perf] || 0) + 1; });
    return Object.keys(n).sort(function (a, b) { return n[b] - n[a]; })[0] || 'rapid';
  }
  function ratingFor(prof, perf, games) {
    var key = perf && perf !== 'all' ? perf : mainPerf(games);
    return prof && prof.perfs && prof.perfs[key] ? prof.perfs[key].rating : null;
  }

  /* ---------- compact persistence (localStorage is small; FENs are recomputable) ---------- */
  function compact(games) {
    return games.map(function (g) {
      var c = {};
      ['id','source','url','speed','perf','rated','date','endedAt','status','myColor','myName','oppName',
       'myRating','oppRating','score','result','eco','openingName','openingPly','analysed','acpl','oppAcpl',
       'accuracy','clockInitial','clockIncrement','ratingDiff','counts'].forEach(function (k) { c[k] = g[k]; });
      c.m = g.moves.map(function (mv) {
        return [mv.san, mv.evalAfter == null ? '' : mv.evalAfter, mv.judgment || '',
                mv.serverBest || '', mv.clock == null ? '' : Math.round(mv.clock), mv.serverLine || '',
                mv.mateAfter == null ? '' : mv.mateAfter];
      });
      // a game set up from a position (a PGN with a [FEN] tag) is replayed from that position
      var start = g.moves[0] && g.moves[0].fenBefore;
      if (start && start !== Chess.START) c.fen = start;
      return c;
    });
  }
  function hydrate(compacted) {
    return compacted.map(function (c) {
      var g = startPosition(c.fen), moves = [];
      (Array.isArray(c.m) ? c.m : []).every(function (row, i) {
        var before = g.fen();
        // Only SAN text is replayed by the rules: Chess.move() plays an object as it stands, unchecked.
        var mv = Array.isArray(row) && typeof row[0] === 'string' && g.move(row[0]);
        if (!mv) return false;   // the rest of the game no longer follows from this position
        moves.push({
          san: mv.san, ply: i + 1, color: mv.color === Chess.WHITE ? 'w' : 'b',
          fenBefore: before, fenAfter: g.fen(),
          evalAfter: numOrNull(row[1]),   // '' (none), or a number: never NaN, which a save would turn into 0
          judgment: row[2] || null, serverBest: typeof row[3] === 'string' && row[3] ? row[3] : null,
          clock: numOrNull(row[4]), serverLine: row[5] || null,
          mateAfter: numOrNull(row[6])
        });
        return true;
      });
      var out = Object.assign({}, c); delete out.m; delete out.fen; out.moves = moves;
      return cleanGame(out);
    });
  }
  // A stored start position is untrusted like the rest: one that does not load is the initial one.
  function startPosition(fen) {
    if (typeof fen === 'string') { try { return new Chess(fen); } catch (e) { /* fall through */ } }
    return new Chess();
  }

  function saveGames() {
    var ok = Store.set('games', compact(S.games));
    if (!ok) flash('Local storage is full. Reduce the sync window in Settings.', 'bad');
    return ok;
  }
  // Everything else written as the user works (grades, justifications, days done):
  // a write the browser refuses says so, instead of being lost without a word.
  var SAVE_WHAT = { cards: 'drill progress', track: 'strength trajectory', completed: 'days done',
                    transcripts: 'written justification' };
  function save(key, value) {
    var ok = Store.set(key, value);
    if (!ok) flash('Local storage is full, so your ' + SAVE_WHAT[key] + ' was not saved. ' +
      'Export a backup in Settings, then free some space (a shorter sync window keeps fewer games).', 'bad');
    return ok;
  }
  function loadGames() {
    var raw = Store.get('games', null);
    if (raw) { try { S.games = hydrate(raw); } catch (e) { S.games = []; } }
  }

  /* ---------- masthead + tabs ---------- */
  function tabNames() { return $$('.tab').map(function (t) { return t.dataset.tab; }); }
  function initTabs() {
    var tabs = $$('.tab');
    tabs.forEach(function (t, i) {
      t.id = 'tab-' + t.dataset.tab;
      t.setAttribute('aria-controls', 'panel-' + t.dataset.tab);
      var panel = $('#panel-' + t.dataset.tab);
      if (panel) panel.setAttribute('aria-labelledby', t.id);
      t.addEventListener('click', function () { selectTab(t.dataset.tab); });
      // the tablist pattern: arrows move between tabs (and select them), Home and End jump
      t.addEventListener('keydown', function (e) {
        var to = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : null;
        if (to == null) return;
        e.preventDefault();
        var next = tabs[(to + tabs.length) % tabs.length];
        selectTab(next.dataset.tab);
        next.focus();
      });
    });
    // an old bookmark or a typo in the hash is not a tab: show the first one
    var asked = location.hash.slice(1);
    selectTab(tabNames().indexOf(asked) > -1 ? asked : 'strength');
  }
  function selectTab(name) {   // always a tab's own name: initTabs turns an unknown hash into 'strength'
    $$('.tab').forEach(function (t) {
      var on = t.dataset.tab === name;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;   // one tab stop for the whole list; arrows do the rest
    });
    $$('.panel').forEach(function (p) { p.classList.toggle('active', p.id === 'panel-' + name); });
    history.replaceState(null, '', '#' + name);
    if (name === 'calendar') renderCalendar();
    if (name === 'drills') renderDrillHome();
    if (name === 'review') renderReviewHome();
  }

  var flashTimer = null;
  function flash(msg, kind) {
    var el = $('#flash');
    clearTimeout(flashTimer);   // an older notice's timer must not hide this one
    el.className = 'notice ' + (kind || '');
    el.innerHTML = msg;
    el.classList.remove('hidden');
    if (kind !== 'bad') flashTimer = setTimeout(function () { el.classList.add('hidden'); }, 6000);
  }

  /* ---------- sync ---------- */
  var GAME_CAP = 1000;   // games kept at once: sync's largest request, and the import's limit
  function sync() {
    // One at a time. The button is disabled while one runs, but Enter in the handle box still gets here: a second
    // sync kept " Syncing" as the label to put back, and the first, ending, enabled the button mid-sync.
    var btn = $('#sync');
    if (btn.disabled) return;
    var raw = $('#handle').value;
    var user = Data.parseHandle(raw);
    if (!user) { flash('That does not look like a Lichess username or profile link.', 'bad'); return; }
    S.handle = user; Store.set('handle', user);
    btn.disabled = true;
    var orig = btn.textContent; btn.innerHTML = '<span class="spin"></span> Syncing';

    var days = S.settings.windowDays || 0, perf = S.settings.perf;
    Promise.all([
      Data.fetchProfile(user).catch(function () { return null; }),
      // 300 games are plenty for a window of up to 90 days; a longer one, or all time,
      // asks for GAME_CAP, the most games the app keeps (an import keeps as many)
      Data.fetchGames({ user: user, days: days, max: days && days <= 90 ? 300 : GAME_CAP, perfType: perf })
    ]).then(function (res) {
      var prof = res[0], games = res[1];
      if (!games.length) {
        // Leave whatever is already loaded (an imported PGN, say) rather than replace it with nothing.
        flash('No rated ' + perfLabel(perf) + 'games found for <b>' + esc(user) +
              '</b> ' + windowPhrase(days) + '. Try a wider window on the Strength tab, another time control in Settings, or import a PGN.' +
              (S.games.length ? ' Your ' + S.games.length + ' loaded games are unchanged.' : ''), 'warn');
        return;
      }
      S.games = games;
      Store.set('syncedDays', days);
      var stored = saveGames();
      var rating = ratingFor(prof, perf, games);
      Store.set('lichessRating', rating);
      rememberMyRatings(user, prof);
      rebuild(rating);
      if (!stored) return;   // keep the storage-full warning on screen
      var an = games.filter(function (g) { return g.analysed; }).length;
      flash('Loaded ' + games.length + ' games, ' + an + ' with server analysis.' +
        (an < games.length * 0.5 ? ' Games without analysis contribute to results but not to the error mining — request computer analysis on Lichess for the rest.' : ''),
        an ? '' : 'warn');
    }).catch(function (err) {
      flash('Could not reach Lichess: ' + esc(err.message) +
        ' If the browser is blocking the request, use <b>Import PGN</b> instead.', 'bad');
    }).finally(function () {
      btn.disabled = false; btn.textContent = orig;
    });
  }

  /* opts.windowOnly: only the window moved, so the games are the same and the
     expensive parts (mining errors, the opening book) can be reused. The drill
     deck and the book always use every loaded game: narrowing the window must not
     throw away what is due for review, or a repertoire. */
  function rebuild(rating, opts) {
    opts = opts || {};
    rating = rating != null ? rating : storedRating();
    if (!opts.windowOnly || !S.allErrors) {
      S.allErrors = Analysis.mineErrors(S.games);
      S.book = Analysis.buildBook(S.games);
    }
    if (!opts.windowOnly) S.adopted = null;   // new games of your own: a scouted profile no longer stands in
    if (S.adopted) {
      // A scouted profile loaded as yours stays theirs as the window moves: their
      // games measured over the new window, and their repertoire for the mirror.
      var a = S.adopted;
      S.profile = Analysis.buildProfile(a.games, a.rating, undefined,
        { windowDays: S.settings.windowDays || 0, errors: a.errors });
      S.book = a.book;
    } else {
      S.profile = Analysis.buildProfile(S.games, rating, undefined,
        { windowDays: S.settings.windowDays || 0, errors: S.allErrors });
    }
    var cards = Training.buildDeck(S.allErrors, S.cardState);
    S.deck = {};
    cards.forEach(function (c) { S.deck[c.id] = c; });
    persistCards();
    if (!opts.windowOnly) recordSnapshot();   // the trajectory tracks syncs, not slider moves
    renderWindowNote();
    renderRuler();
    renderStrength();
    renderCalendar();
    renderDrillHome();
    renderReviewHome();
  }

  // The rating saved at the last sync reaches innerHTML (the ruler, the calibration card): a number or nothing.
  function storedRating() { return numOrNull(Store.get('lichessRating', null)); }

  // Every card's review history is kept, not only the deck's: a card whose game is not
  // loaded now (a narrower sync, say) has its schedule back when the game returns.
  // also: cards to keep that the deck may no longer hold (one graded after its game went, by a restore mid-drill).
  function persistCards(also) {
    var slim = Object.assign({}, S.cardState);
    Object.keys(S.deck).map(function (k) { return S.deck[k]; }).concat(also || []).forEach(function (c) {
      slim[c.id] = { id: c.id, ease: c.ease, interval: c.interval, reps: c.reps,
        lapses: c.lapses, due: c.due, last: c.last, history: c.history.slice(-10) };
    });
    S.cardState = slim;
    save('cards', slim);
  }

  /* ---------- trajectory ----------
     Every sync leaves a dated mark. Over weeks these marks answer the only
     question that matters: is the measured strength moving, and how fast. */
  function recordSnapshot() {   // called by rebuild(), just after it has built the profile
    var cal = S.profile.calibration;
    if (!cal.sample) return;
    var track = S.track.slice();   // cleaned on load and on import; storage itself is not re-read raw
    var day = Training.dateKey(new Date());   // the local day: an evening sync is not tomorrow's mark
    var entry = { day: day, measured: cal.trueStrength, moe: cal.marginOfError,
      rating: cal.lichessRating || null, acpl: cal.acpl || null, n: cal.sample };
    var last = track[track.length - 1];
    if (last && last.day === day) track[track.length - 1] = entry;
    else track.push(entry);
    if (track.length > 400) track = track.slice(-400);
    S.track = track;
    save('track', track);
  }

  function daysBetween(a, b) {
    return (Date.parse(b) - Date.parse(a)) / 86400000;
  }

  /* Ordinary least squares on measured strength against elapsed days. */
  function trend(track) {
    if (track.length < 3) return null;
    var span = daysBetween(track[0].day, track[track.length - 1].day);
    if (span < 14) return null;
    var n = track.length, sx = 0, sy = 0, sxx = 0, sxy = 0;
    track.forEach(function (p) {
      var x = daysBetween(track[0].day, p.day), y = p.measured;
      sx += x; sy += y; sxx += x * x; sxy += x * y;
    });
    // Above 0, so no guard: the first mark is at x = 0 and the last at x = span >= 14 (days are real calendar
    // days, cleaned on load), so the x are not all equal and denom = sum over pairs of (xi - xj)^2 > 0.
    var denom = n * sxx - sx * sx;
    var slope = (n * sxy - sx * sy) / denom;        // elo per day
    var intercept = (sy - slope * sx) / n;
    var fitted = intercept + slope * span;
    return { slope: slope, per30: slope * 30, span: span, fitted: fitted, n: n };
  }

  function trajectoryCard() {
    var track = S.track;
    if (track.length < 2) {
      return '<p class="soft">One mark so far. Sync again after a week or two of play and this becomes a line: ' +
        'measured strength over time, next to the rating, with an estimate of when the two reach 2200. ' +
        'A single reading cannot tell you whether you are improving.</p>';
    }
    var lo = 1700, hi = 2300;
    track.forEach(function (p) {
      lo = Math.min(lo, p.measured - 60, p.rating ? p.rating - 60 : 9999);
      hi = Math.max(hi, p.measured + 60, p.rating ? p.rating + 60 : 0);
    });
    var W = 640, H = 190, padL = 46, padR = 12, padT = 12, padB = 24;
    var total = Math.max(1, daysBetween(track[0].day, track[track.length - 1].day));
    var X = function (d) { return padL + (daysBetween(track[0].day, d) / total) * (W - padL - padR); };
    var Y = function (v) { return padT + (1 - (v - lo) / (hi - lo)) * (H - padT - padB); };

    var s = ['<svg viewBox="0 0 ' + W + ' ' + H + '" class="traj" role="img" aria-label="Measured strength over time against the 2200 line">'];
    [1800, 1900, 2000, 2100, 2200, 2300].forEach(function (v) {   // all inside: lo starts at 1700, hi at 2300
      var goal = v === 2200;
      s.push('<line x1="' + padL + '" y1="' + Y(v) + '" x2="' + (W - padR) + '" y2="' + Y(v) +
        '" stroke="' + (goal ? 'var(--color-accent)' : 'var(--color-border)') + '" stroke-width="1"' +
        (goal ? ' stroke-dasharray="5 3"' : '') + '/>');
      s.push('<text x="' + (padL - 6) + '" y="' + (Y(v) + 3.5) + '" text-anchor="end" class="traj-lab">' + v + '</text>');
    });

    var ratePts = track.filter(function (p) { return p.rating; });
    if (ratePts.length > 1) {
      s.push('<polyline fill="none" stroke="var(--color-text-subtle)" stroke-width="1.5" stroke-dasharray="3 3" points="' +
        ratePts.map(function (p) { return X(p.day) + ',' + Y(p.rating); }).join(' ') + '"/>');
    }
    s.push('<polyline fill="none" stroke="var(--color-success)" stroke-width="2" points="' +
      track.map(function (p) { return X(p.day) + ',' + Y(p.measured); }).join(' ') + '"/>');
    track.forEach(function (p) {
      s.push('<circle cx="' + X(p.day) + '" cy="' + Y(p.measured) + '" r="3" fill="var(--color-success)"><title>' +
        esc(p.day) + ': ' + esc(p.measured) + ' ± ' + esc(p.moe) + ' from ' + esc(p.n) + ' games</title></circle>');
    });
    s.push('<text x="' + padL + '" y="' + (H - 6) + '" class="traj-lab">' + esc(track[0].day) + '</text>');
    s.push('<text x="' + (W - padR) + '" y="' + (H - 6) + '" text-anchor="end" class="traj-lab">' +
      esc(track[track.length - 1].day) + '</text>');
    s.push('</svg>');

    var t = trend(track), note;
    var cur = track[track.length - 1].measured;
    if (!t) {
      note = '<p class="soft tiny">Trend needs at least three marks spanning two weeks. ' +
        (track.length) + ' so far.</p>';
    } else if (t.per30 <= 1.5) {
      note = '<p>Over ' + Math.round(t.span) + ' days the measured strength is flat ' +
        '(' + (t.per30 >= 0 ? '+' : '') + t.per30.toFixed(0) + ' per month). ' +
        'Hours played are not the constraint. The drills below are aimed at the specific leak; ' +
        'volume without them will keep the line horizontal.</p>';
    } else {
      var need = 2200 - cur;
      var months = need / t.per30;
      note = '<p>Measured strength is rising about <b>' + t.per30.toFixed(0) + ' points a month</b> ' +
        'over the last ' + Math.round(t.span) + ' days. ' +
        (need <= 0
          ? 'You are already measuring at or above 2200; the rating should follow if you keep playing rated games.'
          : 'At that rate 2200 arrives in roughly <b>' + (months < 1 ? 'under a month' :
             months.toFixed(months < 3 ? 1 : 0) + ' months') + '</b> — around ' +
             Training.dateKey(new Date(Date.now() + months * 30 * 86400000)).slice(0, 7) + '. ') +
        '<span class="soft tiny">Extrapolation from ' + t.n + ' readings. Improvement is rarely linear; treat this as a direction, not a date.</span></p>';
    }
    var legend = '<p class="tiny soft"><span class="key olive"></span> measured strength' +
      (ratePts.length > 1 ? ' &nbsp; <span class="key faint"></span> Lichess rating' : '') +
      ' &nbsp; <span class="key blue"></span> Candidate Master line</p>';
    return s.join('') + legend + note;
  }

  /* ---------- strength ruler ---------- */
  function renderRuler() {
    var track = $('#ruler'); track.innerHTML = '';
    var lo = 1600, hi = 2400;
    var pos = function (r) { return Math.max(0, Math.min(100, (r - lo) / (hi - lo) * 100)); };

    for (var v = lo; v <= hi; v += 50) {
      var tick = document.createElement('div');
      tick.className = 'ruler-tick' + (v % 200 === 0 ? ' major' : '');
      tick.style.left = pos(v) + '%';
      track.appendChild(tick);
      if (v % 200 === 0) {
        var lab = document.createElement('div');
        lab.className = 'ruler-tick-label'; lab.style.left = pos(v) + '%'; lab.textContent = v;
        track.appendChild(lab);
      }
    }

    var cal = S.profile && S.profile.calibration;
    var goal = document.createElement('div');
    goal.className = 'ruler-pin goal'; goal.style.left = pos(2200) + '%';
    goal.innerHTML = '<div class="head">CM 2200</div><div class="stem"></div>';
    track.appendChild(goal);

    if (!cal) { $('#rulerCaption').innerHTML = '<span class="soft">Sync a Lichess account to measure your strength.</span>'; return; }

    if (cal.lichessRating) {
      var lp = document.createElement('div');
      lp.className = 'ruler-pin hollow'; lp.style.left = pos(cal.lichessRating) + '%';
      lp.innerHTML = '<div class="head">Lichess ' + cal.lichessRating + '</div><div class="stem"></div>';
      track.appendChild(lp);
    }
    var band = document.createElement('div');
    band.className = 'ruler-band';
    band.style.left = pos(cal.trueStrength - cal.marginOfError) + '%';
    band.style.width = (pos(cal.trueStrength + cal.marginOfError) - pos(cal.trueStrength - cal.marginOfError)) + '%';
    track.appendChild(band);

    var pin = document.createElement('div');
    pin.className = 'ruler-pin'; pin.style.left = '0%';
    pin.innerHTML = '<div class="head">Measured ' + cal.trueStrength + '</div><div class="stem"></div>';
    track.appendChild(pin);
    requestAnimationFrame(function () { pin.style.left = pos(cal.trueStrength) + '%'; });

    var gap = 2200 - cal.trueStrength;
    $('#rulerCaption').innerHTML =
      '<span>' + windowLabel(cal.windowDays) + ': <b>' + cal.windowGames + '</b> games</span>' +
      '<span>Performance rating: <b>' + (cal.performanceRating || '—') + '</b></span>' +
      '<span>Move quality: <b>' + (cal.moveQualityElo || '—') + '</b> at <b>' + (cal.acpl || '—') + '</b> acpl</span>' +
      '<span>' + (gap > 0 ? 'Gap to Candidate Master: <b>' + gap + '</b>' : 'Above the CM line on this measure') + '</span>';
  }

  /* ---------- strength panel ---------- */
  function renderStrength() {
    var host = $('#strengthBody');
    if (!S.profile) {
      host.innerHTML = '<div class="empty">Nothing measured yet. Enter a Lichess username or profile link above and choose <b>Sync games</b>. Everything is computed in this page; no data leaves your machine except the request to Lichess.</div>';
      return;
    }
    var p = S.profile, cal = p.calibration;
    var h = [];

    h.push('<div class="grid3">');
    h.push(calCard(cal));
    h.push(phaseCard(p));
    h.push(clockCard(p));
    h.push('</div>');
    h.push(titledSheet());

    h.push('<div class="grid2">');
    h.push('<div class="sheet"><h3>What the mistakes have in common</h3><div class="tablewrap">' + motifTable(p) + '</div></div>');
    h.push('<div class="sheet"><h3>Openings by result and leakage</h3><div class="tablewrap">' + openingTable(p) + '</div></div>');
    h.push('</div>');

    h.push('<div class="sheet"><h3>Opening tree — how the positions you reach tend to evolve</h3>' +
      '<p class="tiny soft">Move-by-move, both colours. Score is your result from that point on; the cp figure is the average evaluation swing over your next ten moves from there — the number that finds a structure you keep entering and then misplaying, as opposed to a bad opening move itself.</p>' +
      openingTree(p) + '</div>');
    h.push('<div class="sheet"><h3>Trajectory towards 2200</h3>' + trajectoryCard() + '</div>');
    h.push('<div class="sheet"><h3>Where in the game it goes wrong</h3>' + timingChart(p) + '</div>');
    h.push('<div class="sheet"><h3>Your ten most expensive moves</h3><div class="tablewrap">' + worstTable(p) + '</div></div>');
    host.innerHTML = h.join('');
    $$('[data-jump]', host).forEach(function (b) {
      b.addEventListener('click', function () { openErrorInDrill(b.dataset.jump); });
    });
    renderTitled();
  }

  /* ---------- compared with titled players ---------- */
  var SPEED_LABEL = { all: 'All speeds', bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapid', classical: 'Classical' };
  var SPEED_KEY = { bullet: 'B', blitz: 'Z', rapid: 'R', classical: 'C' };
  var ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
  var AXIS_WIDE = 1200;    // a scale wider than this is labelled every 200 points, not every 100
  var MIN_BAR = 0.6;       // % of the track: a single rating still draws as a visible bar
  var titledFetch = null;  // { count } while a refresh is reading Lichess: a re-render must not start a second one

  function titledPicks() {
    var known = Titled.PLAYERS.map(function (p) { return p.user; });
    var saved = Store.get('titledPicks', null);
    return Array.isArray(saved) ? saved.filter(function (u) { return known.indexOf(u) > -1; }) : Titled.DEFAULT_PICKS.slice();
  }
  function titledSpeed() {
    var v = Store.get('titledSpeed', 'all');
    return v === 'all' || Titled.SPEEDS.indexOf(v) > -1 ? v : 'all';
  }
  function titledLive() {
    var v = Store.get('titledLive', null);
    return isObj(v) && typeof v.date === 'string' && ISO_DAY.test(v.date) && isObj(v.players) ? v : null;
  }
  // Your Lichess ratings from the last sync, when they belong to the account now in the box.
  // Ratings left from another account (a later sync whose profile lookup failed, a restored
  // backup with another handle) are not yours.
  function myRatings() {
    var v = Store.get('myRatings', null);
    if (!isObj(v) || !isObj(v.rows) || typeof v.user !== 'string') return null;
    if (!v.user || v.user.toLowerCase() !== String(S.handle || '').toLowerCase()) return null;
    return { user: v.user, rows: Titled.cleanRows(v.rows) };
  }

  // Your established ratings and 12-month ranges, kept beside the games after each sync.
  function rememberMyRatings(user, prof) {
    if (!prof || !prof.perfs) return;
    var rows = Titled.rowsFromPerfs(prof.perfs);
    Store.set('myRatings', { user: user, rows: rows });
    Data.fetchRatingHistory(user).then(function (hist) {
      var now = Store.get('myRatings', null);
      if (!isObj(now) || now.user !== user) return;   // a later sync, for another account, replaced them
      Store.set('myRatings', { user: user, rows: Titled.withHistory(rows, Titled.historyRanges(hist)) });
      renderTitled();
    });
  }

  function titledSheet() {
    return '<div class="sheet" id="titledSheet"><h3>Compared with titled players</h3>' +
      '<p class="tiny soft">Well-known CMs, FMs, IMs and GMs on Lichess, on the same scale as your own Lichess ratings. Choose who to show, and one speed or all of them.</p>' +
      '<div id="titledBody"></div></div>';
  }

  function rangeText(r) { return !r ? '—' : r.lo === r.hi ? String(r.lo) : r.lo + '–' + r.hi; }

  // Everything the sheet shows, read once from storage and the profile.
  function titledView() {
    var speed = titledSpeed(), picks = titledPicks(), live = titledLive(), mine = myRatings();
    var all = Titled.players(live);
    var shown = all.filter(function (p) { return picks.indexOf(p.user) > -1; });
    var cal = S.profile.calibration;   // the sheet is only drawn by renderStrength, with a profile
    var measured = { lo: cal.trueStrength - cal.marginOfError, hi: cal.trueStrength + cal.marginOfError,
      rating: cal.trueStrength, moe: cal.marginOfError };
    var yours = mine ? Titled.range(mine.rows, speed) : null;
    var ranges = shown.map(function (p) { return Titled.range(p.rows, speed); });
    return { speed: speed, picks: picks, live: live, mine: mine, all: all, shown: shown, ranges: ranges,
      measured: measured, yours: yours,
      you: yours || measured,   // the gap is measured from your Lichess range, else your measured strength
      scale: Titled.scale(ranges.concat([yours, measured])) };
  }

  // Where the numbers come from: the snapshot, a refresh, or some of each.
  function titledStatus(v) {
    if (titledFetch) return 'Reading ' + titledFetch.count + ' players from Lichess, one at a time…';
    if (!v.live) return 'Ratings as of ' + Titled.SNAPSHOT.date + '.';
    var fresh = v.shown.filter(function (p) { return p.live; }).length;
    if (!v.shown.length || fresh === v.shown.length) return 'Live ratings, fetched ' + v.live.date + '.';
    if (!fresh) return 'Ratings as of ' + Titled.SNAPSHOT.date + '.';
    return 'Live ratings for ' + fresh + ' of ' + v.shown.length + ' players, fetched ' + v.live.date +
      '; the rest as of ' + Titled.SNAPSHOT.date + '.';
  }

  // One bar on the shared scale. A range across speeds has a dot per speed; one speed, or the
  // measured band, has one dot at the current value.
  function titledRow(sc, row) {
    var r = row.range;
    var h = '<li class="cmp-row ' + (row.cls || '') + '"><div class="cmp-who"><span class="cmp-name">' + row.label + '</span>' +
      '<span class="tiny soft">' + row.sub + '</span></div>';
    h += '<div class="cmp-track" aria-hidden="true">';
    // the FIDE floors run down through every row, so a bar can be read against them
    Titled.TITLE_FLOORS.forEach(function (f) { h += '<span class="cmp-guide" style="left:' + sc.pos(f.rating) + '%"></span>'; });
    if (r) {
      h += '<span class="cmp-bar" style="left:' + sc.pos(r.lo) + '%;width:' + Math.max(MIN_BAR, sc.pos(r.hi) - sc.pos(r.lo)) + '%"></span>';
      if (r.points) {
        r.points.forEach(function (p) {
          h += '<span class="cmp-dot" style="left:' + sc.pos(p.rating) + '%" title="' + SPEED_LABEL[p.speed] + ' ' + p.rating + '">' + SPEED_KEY[p.speed] + '</span>';
        });
      } else {
        h += '<span class="cmp-dot now" style="left:' + sc.pos(r.rating) + '%" title="Current ' + r.rating + '"></span>';
      }
    }
    h += '</div><div class="cmp-val mono">' + rangeText(r) + '</div></li>';
    return h;
  }

  function titledControls(v) {
    return '<div class="cmp-controls">' +
      '<label for="cmpSpeed" class="tiny">Speed</label> <select id="cmpSpeed">' + ['all'].concat(Titled.SPEEDS).map(function (k) {
        return '<option value="' + k + '"' + (k === v.speed ? ' selected' : '') + '>' + SPEED_LABEL[k] + '</option>'; }).join('') + '</select>' +
      '<button type="button" id="cmpRefresh"' + (titledFetch ? ' disabled' : '') + '>Refresh from Lichess</button>' +
      '<span class="tiny soft" id="cmpStatus" role="status" aria-live="polite">' + esc(titledStatus(v)) + '</span>' +
      '</div>';
  }

  function titledPicker(v) {
    var h = ['<fieldset class="cmp-picks"><legend class="tiny">Players</legend>'];
    // a live title outside CM to GM (or none) still gets a checkbox, so the player can be unchecked
    Titled.TITLE_ORDER.concat(['Other']).forEach(function (t) {
      var group = v.all.filter(function (p) { return t === 'Other' ? Titled.TITLE_ORDER.indexOf(p.title) < 0 : p.title === t; });
      if (!group.length) return;
      h.push('<div class="cmp-group"><span class="tag">' + t + '</span>');
      group.forEach(function (p) {
        h.push('<label class="cmp-pick"><input type="checkbox" data-pick="' + esc(p.user) + '"' + (v.picks.indexOf(p.user) > -1 ? ' checked' : '') + '> ' + esc(p.name) + '</label>');
      });
      h.push('</div>');
    });
    h.push('</fieldset>');
    return h.join('');
  }

  function titledChart(v) {
    var sc = v.scale, step = sc.hi - sc.lo > AXIS_WIDE ? 200 : 100;
    var h = ['<div class="cmp-chart"><div class="cmp-axis" aria-hidden="true">'];
    for (var x = sc.lo; x <= sc.hi; x += step) h.push('<span class="cmp-tick" style="left:' + sc.pos(x) + '%">' + x + '</span>');
    Titled.TITLE_FLOORS.forEach(function (f) {
      h.push('<span class="cmp-floor" style="left:' + sc.pos(f.rating) + '%"><b>' + f.title + '</b></span>');
    });
    h.push('</div><ul class="cmp-rows">');
    h.push(titledRow(sc, { label: '<b>You</b>', sub: v.mine ? 'Lichess, ' + esc(v.mine.user) : 'sync to add your Lichess ratings',
      range: v.yours, cls: 'you' }));
    h.push(titledRow(sc, { label: 'Measured strength', sub: '± ' + v.measured.moe, range: v.measured, cls: 'measured' }));
    var missing = [];
    v.shown.forEach(function (p, i) {
      if (!v.ranges[i]) { missing.push(p); return; }
      h.push(titledRow(sc, { label: '<span class="tag">' + esc(p.title || '?') + '</span> ' + esc(p.name),
        sub: '<a href="https://lichess.org/@/' + encodeURIComponent(p.user) + '" target="_blank" rel="noopener">@' + esc(p.user) + '</a>',
        range: v.ranges[i] }));
    });
    h.push('</ul></div>');
    if (missing.length) {
      h.push('<p class="tiny soft">No established ' + (v.speed === 'all' ? '' : SPEED_LABEL[v.speed].toLowerCase() + ' ') + 'rating on Lichess: ' +
        missing.map(function (p) { return esc(p.name); }).join(', ') + '.</p>');
    }
    return h.join('');
  }

  // The same numbers as a table, with how far each sits from you.
  function titledTable(v) {
    var h = ['<div class="tablewrap" tabindex="0" role="region" aria-label="Titled players compared with you"><table><thead><tr><th>Player</th><th>Title</th><th class="num">' +
      (v.speed === 'all' ? 'Range across speeds' : SPEED_LABEL[v.speed] + ' (12-month range)') + '</th><th class="num">Gap above you</th></tr></thead><tbody>'];
    v.shown.forEach(function (p, i) {
      var r = v.ranges[i], g = Titled.gap(v.you, r);
      var detail = r && v.speed !== 'all' ? (r.history ? ' <span class="tiny soft">now ' + r.rating + (r.last ? ', last played ' + r.last : '') + '</span>'
        : ' <span class="tiny soft">history not public</span>') : '';
      h.push('<tr><td>' + esc(p.name) + '</td><td>' + esc(p.title || '?') + '</td><td class="num">' + rangeText(r) + detail + '</td>' +
        '<td class="num">' + (g == null ? '—' : g > 0 ? '+' + g : 'overlaps you') + '</td></tr>');
    });
    h.push('</tbody></table></div>');
    h.push('<p class="tiny soft">Gap: from the top of ' + (v.yours ? 'your Lichess range' : 'your measured strength (sync to use your Lichess ratings)') +
      ' to the bottom of theirs.</p>');
    h.push('<p class="tiny soft">Ranges use established ratings only (not provisional, at least ' + Titled.MIN_GAMES +
      ' games), so a GM who never plays rapid on Lichess is not shown at a placeholder 1500. One speed shows the current rating and, where the player\'s rating history is public, the low and high over their most recent 12 months there. The dashed lines are FIDE\'s rating floors for each title; Lichess ratings run higher than FIDE, so treat them as context, not a conversion. Letters on the bars: B bullet, Z blitz, R rapid, C classical.</p>');
    return h.join('');
  }

  // Called only once renderStrength has drawn the sheet: by it, by the sheet's own controls, and by
  // rememberMyRatings, which a sync with games calls just before rebuild draws it (and a profile, once
  // there, is never taken away).
  function renderTitled() {
    var host = $('#titledBody');
    var v = titledView();
    host.innerHTML = titledControls(v) + titledPicker(v) + titledChart(v) + titledTable(v);
    bindTitled(host, v);
  }

  function bindTitled(host, v) {
    $('#cmpSpeed', host).addEventListener('change', function (e) { Store.set('titledSpeed', e.target.value); renderTitled(); });
    $$('[data-pick]', host).forEach(function (cb) {
      cb.addEventListener('change', function () {
        var next = $$('[data-pick]', host).filter(function (x) { return x.checked; }).map(function (x) { return x.dataset.pick; });
        Store.set('titledPicks', next);
        renderTitled();
        $('[data-pick="' + cb.dataset.pick + '"]', host).focus();   // the picker draws every player, so it is there again
      });
    });
    // Never while a refresh runs: renderTitled replaces this button at once with a disabled one.
    $('#cmpRefresh', host).addEventListener('click', function () {
      var users = v.picks.length ? v.picks : Titled.DEFAULT_PICKS;
      titledFetch = { count: users.length };
      renderTitled();
      Titled.refresh(users).then(function (got) {
        var prev = titledLive();
        Store.set('titledLive', { date: got.date, players: Object.assign({}, prev ? prev.players : {}, got.players) });
        titledFetch = null;
        renderTitled();
      }, function (e) {
        titledFetch = null;
        renderTitled();   // which draws the status line this says it in
        $('#cmpStatus').textContent = 'Could not reach Lichess (' + e.message + '). Showing the ' +
          (titledLive() ? 'last fetched' : Titled.SNAPSHOT.date) + ' ratings.';
      });
    });
  }

  function calCard(cal) {
    var w = cal.weights;
    return '<div class="sheet"><h3>Calibrated strength</h3>' +
      '<p class="tiny soft">Blended from three estimates. Results carry the most weight once there are enough of them; move quality is steadier but blind to practical skill.</p>' +
      '<table><tbody>' +
      row('Measured strength', '<b>' + cal.trueStrength + ' ± ' + cal.marginOfError + '</b>') +
      row('Lichess rating', cal.lichessRating || '—') +
      row('Performance, ' + windowLabel(cal.windowDays).toLowerCase(), (cal.performanceRating || '—') + (cal.avgOpp ? ' <span class="soft tiny">vs ' + cal.avgOpp + ' avg, ' + cal.scorePct + '%</span>' : '')) +
      row('Move-quality estimate', (cal.moveQualityElo || '—') + (cal.acpl ? ' <span class="soft tiny">' + cal.acpl + ' acpl</span>' : '')) +
      row('Weighting', '<span class="tiny mono">results ' + w.results + ' / quality ' + w.moveQuality + ' / anchor ' + w.anchor + '</span>') +
      row('Sample', cal.sample + ' rated, ' + cal.analysedSample + ' analysed') +
      '</tbody></table></div>';
  }
  function row(k, v) { return '<tr><td>' + k + '</td><td class="ta-right">' + v + '</td></tr>'; }

  function phaseCard(p) {
    var max = Math.max(1, Math.max(p.phases.opening.acplInPhase, p.phases.middlegame.acplInPhase, p.phases.endgame.acplInPhase));
    var h = '<div class="sheet"><h3>Cost by phase</h3><table><thead><tr><th>Phase</th><th class="num">acpl</th><th class="num">errors</th><th style="width:34%"></th></tr></thead><tbody>';
    ['opening', 'middlegame', 'endgame'].forEach(function (k) {
      var x = p.phases[k];
      h += '<tr><td>' + k + '</td><td class="num">' + x.acplInPhase + '</td><td class="num">' + x.errors + '</td>' +
        '<td><span class="bar ' + (x.acplInPhase === max ? 'red' : '') + '" style="width:' + Math.round(x.acplInPhase / max * 100) + '%"></span></td></tr>';
    });
    h += '</tbody></table><p class="tiny soft" style="margin-top:var(--space-2)">Centipawns lost per move you made in that phase, so the phases are comparable even though they differ in length.</p></div>';
    return h;
  }

  function clockCard(p) {
    var c = p.clock;
    return '<div class="sheet"><h3>Clock</h3><table><tbody>' +
      row('Errors under time pressure', c.pressureRate == null ? '—' : c.pressureRate + '%') +
      row('Errors with clock data', c.withClockData) +
      row('Blunders', p.counts.blunders) +
      row('Mistakes', p.counts.mistakes) +
      row('Games analysed', p.counts.analysed + ' of ' + p.counts.games) +
      '</tbody></table>' +
      (c.pressureRate > 25 ? '<p class="tiny" style="color:var(--color-danger);margin-top:var(--space-2)">More than a quarter of your errors arrive with under fifteen percent of the clock. That is a time-management problem wearing a tactics costume.</p>' : '') +
      '</div>';
  }

  function motifTable(p) {
    var list = p.motifs.slice(0, 12);
    if (!list.length) return '<div class="empty">No classified errors yet. Error mining needs games with Lichess computer analysis.</div>';
    var max = list[0].cpLost;
    var h = '<table><thead><tr><th>Pattern</th><th class="num">times</th><th class="num">avg cost</th><th style="width:28%"></th></tr></thead><tbody>';
    list.forEach(function (m) {
      h += '<tr><td>' + esc(m.motif) + (m.blunders ? ' <span class="tag red">' + m.blunders + ' blunders</span>' : '') + '</td>' +
        '<td class="num">' + m.count + '</td><td class="num">' + m.avgCost + '</td>' +
        '<td><span class="bar red" style="width:' + Math.round(m.cpLost / max * 100) + '%"></span></td></tr>';
    });
    return h + '</tbody></table>';
  }

  function openingTable(p) {
    if (!p.openings.length) return '<div class="empty">Not enough repeated openings yet.</div>';
    var h = '<table><thead><tr><th>Opening</th><th>as</th><th class="num">n</th><th class="num">score</th><th class="num">cp lost</th></tr></thead><tbody>';
    p.openings.slice(0, 12).forEach(function (o) {
      var bad = o.scorePct != null && o.scorePct < 42;   // null: no finished game to score
      h += '<tr><td>' + esc(o.name) + '</td><td class="soft">' + (o.color === 'w' ? 'White' : 'Black') + '</td>' +
        '<td class="num">' + o.games + '</td>' +
        '<td class="num"' + (bad ? ' style="color:var(--color-danger)"' : '') + '>' + (o.scorePct == null ? '—' : o.scorePct + '%') + '</td>' +
        '<td class="num">' + o.cpLost + '</td></tr>';
    });
    return h + '</tbody></table>';
  }

  // Renders p.openingTree (built in analysis.js's buildOpeningTree): a tree of
  // literal move sequences, each node showing how often you reached it, your
  // score from there, and the average eval swing over the following ten
  // moves. Not filtered to any specific opening — the busiest lines (usually
  // a player's actual repertoire, e.g. Caro-Kann / QGD) simply sort first,
  // since children are already frequency-sorted by buildOpeningTree.
  var OPENING_TREE_LEAK_CP = 50;      // highlight threshold for the eval-swing stat
  var OPENING_TREE_MAX_CHILDREN = 8;  // per level, so a wide root doesn't swamp the panel

  function openingTree(p) {
    var kids = p.openingTree.childList;
    if (!kids.length) return '<div class="empty">Not enough repeated lines yet — needs a handful of analysed games sharing the same opening moves.</div>';
    return '<ul class="opening-tree">' + kids.slice(0, OPENING_TREE_MAX_CHILDREN).map(openingTreeNode).join('') + '</ul>';
  }

  function openingTreeNode(node) {
    var label = Math.ceil(node.ply / 2) + (node.ply % 2 === 1 ? '.' : '…');
    var scoreBad = node.scorePct != null && node.scorePct < 42;
    var dropLabel, dropBad = false;
    if (node.evalDrop == null) {
      dropLabel = 'no eval data';
    } else if (node.evalDrop > 0) {
      dropLabel = '−' + node.evalDrop + ' cp/10mv';
      dropBad = node.evalDrop >= OPENING_TREE_LEAK_CP;
    } else {
      dropLabel = '+' + (-node.evalDrop) + ' cp/10mv';
    }
    var h = '<li><div class="node">' +
      '<span class="san">' + label + ' ' + esc(node.san) + '</span>' +
      '<span class="stat">' + node.games + ' games</span>' +
      '<span class="stat' + (scoreBad ? ' bad' : '') + '">' + (node.scorePct == null ? 'no result' : node.scorePct + '% score') + '</span>' +
      '<span class="stat' + (dropBad ? ' bad' : '') + '">' + dropLabel + '</span>' +
      '</div>';
    var kids = node.childList;
    if (kids.length) h += '<ul>' + kids.slice(0, OPENING_TREE_MAX_CHILDREN).map(openingTreeNode).join('') + '</ul>';
    return h + '</li>';
  }

  function timingChart(p) {
    var b = p.errorTiming, max = Math.max(1, Math.max.apply(null, b));
    var labels = ['first fifth', 'second', 'middle', 'fourth', 'final fifth'];
    var h = '<table><tbody>';
    b.forEach(function (v, i) {
      h += '<tr><td style="width:9rem">' + labels[i] + '</td><td class="num" style="width:3rem">' + v + '</td>' +
        '<td><span class="bar ' + (v === max ? 'red' : '') + '" style="width:' + Math.round(v / max * 100) + '%"></span></td></tr>';
    });
    return h + '</tbody></table>';
  }

  function worstTable(p) {
    var list = p.errors.slice(0, 10);
    if (!list.length) return '<div class="empty">No errors mined. Request computer analysis on a few Lichess games and sync again.</div>';
    var h = '<table><thead><tr><th>Game</th><th>Move</th><th>Played</th><th>Best</th><th class="num">cost</th><th>Pattern</th><th></th></tr></thead><tbody>';
    list.forEach(function (e) {
      h += '<tr><td class="tiny">' + new Date(e.date).toLocaleDateString() +
        (e.gameUrl ? ' <a href="' + esc(e.gameUrl) + '" target="_blank" rel="noopener">↗</a>' : '') + '</td>' +
        '<td class="mono tiny">' + e.moveNo + (e.myColor === 'w' ? '.' : '…') + '</td>' +
        '<td class="mono" style="color:var(--color-danger)">' + esc(e.played) + '</td>' +
        '<td class="mono" style="color:var(--color-success)">' + esc(e.best || '—') + '</td>' +
        '<td class="num">' + (e.cpLoss / 100).toFixed(1) + '</td>' +
        '<td class="tiny">' + e.motifs.slice(0, 2).map(function (m) { return '<span class="tag">' + esc(m) + '</span>'; }).join('') + '</td>' +
        '<td><button class="quiet" data-jump="' + esc(e.key) + '">Drill</button></td></tr>';
    });
    return h + '</tbody></table>';
  }

  /* ---------- sparring ---------- */
  var sparBoard = null;
  function initSparring() {
    sparBoard = new Board($('#sparBoard'), boardOpts({
      onMove: onSparMove,
      allowedColor: 'w'
    }));
    $('#sparStart').addEventListener('click', function () { startSpar($('#sparColor').value); });
    $('#sparFlip').addEventListener('click', function () { sparBoard.flip(); });
    $('#sparHint').addEventListener('click', function () { refreshAdvice(true); });
    $('#sparTakeback').addEventListener('click', takeback);
    $('#sparResign').addEventListener('click', function () { if (S.spar && !S.spar.over) endSpar('You resigned.'); });
    $('#sfOn').addEventListener('change', function () {
      if (!this.checked) sfClear();
      readPosition();
    });
    renderSf();
  }

  function startSpar(color) {
    if (!S.profile) { flash('Sync your games first — the opponent is built from them.', 'warn'); return; }
    var myColor = color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : color;
    S.spar = {
      game: new Chess(),
      myColor: myColor,
      mirror: new Sparring.Mirror(S.profile, {
        book: S.book,
        targetElo: +$('#sparElo').value || S.profile.calibration.trueStrength,
        budgetMs: +$('#sparThink').value
      }),
      history: [], advice: null, thinking: false, over: false
    };
    sparBoard.allowedColor = myColor;
    sparBoard.flipped = myColor === 'b';
    sparBoard.interactive = true;   // endSpar turned it off for the last game
    sparBoard.setGame(S.spar.game);
    $('#sparStatus').textContent = 'Playing as ' + (myColor === 'w' ? 'White' : 'Black') +
      ' against your mirror at ' + S.spar.mirror.targetElo + '.';
    renderSparMoves();
    sfClear();   // the last game's positions no longer need reading
    readPosition();
    var sp = S.spar;
    if (myColor === 'b') setTimeout(function () { mirrorMove(sp); }, 250);
    else refreshAdvice();
  }

  function onSparMove(move, game) {
    if (!S.spar || S.spar.thinking || S.spar.over) return;
    var san = game.san(move), before = game.fen();
    game.makeMove(move);
    S.spar.history.push({ san: san, color: move.color === Chess.WHITE ? 'w' : 'b',
                          fenBefore: before, fenAfter: game.fen(), uci: uciOf(move) });
    sparBoard.setGame(game, { from: move.fromSq, to: move.toSq });
    renderSparMoves();
    readPosition();
    if (checkSparEnd()) return;
    var sp = S.spar;
    sp.thinking = true;   // closed from now, not from when the timer fires: no takeback in the gap
    setTimeout(function () { mirrorMove(sp); }, 120);
  }

  // An engine answer is only good for the game and position it was asked about.
  function stillCurrent(sp, fen) { return S.spar === sp && !sp.over && sp.game.fen() === fen; }

  /* The mirror's move in game sp, the game it was scheduled for. A timer from a game
     since replaced (a restart within the delay) must not move on the new board, and
     the mirror never moves for the user. */
  function mirrorMove(sp) {
    if (!sp || S.spar !== sp || sp.over) return;
    if (sp.game.turnColor() === sp.myColor) { sp.thinking = false; return; }
    sp.thinking = true;
    var fen = sp.game.fen();
    $('#sparStatus').innerHTML = '<span class="spin"></span> Your mirror is thinking.';
    sp.mirror.chooseMove(sp.game, sp.history.length + 1).then(function (res) {
      if (!stillCurrent(sp, fen)) return;   // a new game was started, or this one ended, meanwhile
      sp.thinking = false;   // never asked in a finished game (onSparMove checks first), so there is a move
      var san = res.san;
      sp.game.makeMove(res.move);
      sp.history.push({ san: san, color: res.move.color === Chess.WHITE ? 'w' : 'b',
        fromBook: res.fromBook, loss: res.intendedLoss, blunderTurn: res.blunderTurn,
        fenBefore: fen, fenAfter: sp.game.fen(), uci: uciOf(res.move) });
      sparBoard.setGame(sp.game, { from: res.move.fromSq, to: res.move.toSq });
      renderSparMoves();
      readPosition();
      $('#sparStatus').textContent = res.fromBook ? res.note :
        'Played ' + san + (res.blunderTurn ? ' — and that one was a deliberate lapse, at the rate you lapse.' :
          res.intendedLoss > 60 ? ' (giving up ' + res.intendedLoss + ' centipawns, within your own error band)' : '');
      if (checkSparEnd()) return;
      refreshAdvice();
    });
  }

  function takeback() {
    var sp = S.spar; if (!sp || sp.thinking) return;
    for (var i = 0; i < 2 && sp.history.length; i++) { sp.game.undoMove(); sp.history.pop(); }
    sp.over = false; sp.result = null;
    sparBoard.interactive = true;
    sparBoard.setGame(sp.game);
    renderSparMoves();
    readPosition();
    // Taking back the mirror's only move as Black leaves it the mirror's turn again.
    if (sp.game.turnColor() !== sp.myColor) { sp.thinking = true; setTimeout(function () { mirrorMove(sp); }, 120); }
    else refreshAdvice();
  }

  function checkSparEnd() {
    var sp = S.spar, over = sp.game.gameOver();
    if (!over) return false;
    var msg = overMessage(over) + (over === 'checkmate' ? (sp.game.turnColor() === sp.myColor ? ' You lost.' : ' You won.') : '');
    endSpar(msg, over === 'checkmate' ? (sp.game.turnColor() === 'w' ? '0-1' : '1-0') : '1/2-1/2');
    return true;
  }

  // How a game that is over reads, from what Chess.gameOver() says: in sparring and in the endgame studies.
  function overMessage(over) {
    return over === 'checkmate' ? 'Checkmate.' : over === 'stalemate' ? 'Stalemate.' : over === 'fifty' ? 'Drawn by the fifty-move rule.'
      : over === 'repetition' ? 'Drawn by threefold repetition.' : 'Drawn: neither side can mate.';
  }

  // result: the PGN result; none given is a resignation by the user
  function endSpar(msg, result) {
    S.spar.over = true;
    S.spar.result = result || (S.spar.myColor === 'w' ? '0-1' : '1-0');
    renderSparMoves();
    $('#sparStatus').textContent = msg + ' Export the game to review it in the Review tab.';
    sparBoard.interactive = false;
  }

  function renderSparMoves() {   // only ever called with a game on
    var sp = S.spar;
    var h = '';
    sp.history.forEach(function (m, i) {
      if (i % 2 === 0) h += '<span class="num">' + (i / 2 + 1) + '.</span> ';
      // text, not buttons: a move here is read, not pressed
      h += '<span class="mv' + (m.blunderTurn ? ' blunder' : m.fromBook ? ' inacc' : '') + '">' + esc(m.san) + '</span> ';
    });
    $('#sparMoves').innerHTML = h || '<span class="soft">No moves yet.</span>';
    // With its players and result, so importing this text knows which side was yours
    // and does not count an unfinished game as a result.
    var me = String(S.handle || 'You').replace(/[^A-Za-z0-9_ .-]/g, ''), result = sp.result || '*';
    $('#sparPgn').value = '[Event "Sparring against the mirror"]\n' +
      '[White "' + (sp.myColor === 'w' ? me : Data.MIRROR_NAME) + '"]\n' +
      '[Black "' + (sp.myColor === 'b' ? me : Data.MIRROR_NAME) + '"]\n' +
      '[Result "' + result + '"]\n\n' +
      sp.history.map(function (m, i) { return (i % 2 === 0 ? (i / 2 + 1) + '. ' : '') + m.san; })
        .concat([result]).join(' ');
  }

  function refreshAdvice(force) {
    var sp = S.spar;
    if (!sp || sp.over) return;
    if (!force && !$('#sparCoach').checked) { $('#sparAdvice').innerHTML = '<p class="soft tiny">Live advice is off. Turn it on above, or ask for a single hint.</p>'; return; }
    $('#sparAdvice').innerHTML = '<p class="soft tiny"><span class="spin"></span> Reading the position for both sides.</p>';
    var fen = sp.game.fen();
    Sparring.dualAdvice(S.engine, sp.game, { depth: 3, budget: 800 }).then(function (adv) {
      if (!stillCurrent(sp, fen)) return;   // advice for a position no longer on the board
      adv.fen = fen;
      sp.advice = adv;
      renderAdvice(adv);
      renderSf();   // the house engine's number, next to Stockfish's
    });
  }

  /* ---------- Stockfish, reading the sparring game ----------
     Every position the game passes through is read once, in order, in a worker.
     A move's verdict needs the position before it and the one after; both are
     read anyway, since each is some move's "after". */
  // gen: bumped by every clear(), so a read asked for before it is ignored when it lands
  var sf = { reader: null, cache: {}, cacheKeys: [], pending: {}, failed: null, gen: 0 };
  var SF_CACHE_MAX = 400;   // reads kept: a few long games' worth; the oldest go first
  function uciOf(m) { return m.fromSq + m.toSq + (m.promo ? Chess.SYM[m.promo] : ''); }
  // Centipawns lost on a board clamped to +-10 pawns, at fixed thresholds. Lichess grades
  // by winning chances instead, so near a decided position the two can disagree.
  var SF_CLASSES = [[300, 'blunder'], [100, 'mistake'], [50, 'inaccuracy'], [0, 'good']];

  // Drop every read queued or running. Nothing asked for before this counts as on its
  // way any more, so the next game's first position is asked for afresh.
  function sfClear() {
    if (sf.reader) sf.reader.clear();
    sf.pending = {};
    sf.gen++;
  }
  // Each key is remembered once: sfRead asks only for a key neither cached nor on its way.
  function sfRemember(key, res) {
    sf.cacheKeys.push(key);
    sf.cache[key] = res;
    while (sf.cacheKeys.length > SF_CACHE_MAX) delete sf.cache[sf.cacheKeys.shift()];
  }

  function sfOn() { return !!$('#sfOn') && $('#sfOn').checked && !sf.failed; }

  function sfReader() {
    if (!sf.reader) {
      if (!StockfishReader || !StockfishReader.Reader.available()) {
        sf.failed = 'This browser cannot start a Web Worker here, so Stockfish is not available.';
        return null;
      }
      sf.reader = new StockfishReader.Reader(window.STOCKFISH_SOURCE, window.STOCKFISH_WASM);
    }
    return sf.reader;
  }

  /* Two kinds of read, cached by key:
       fen          -- a full search of a position: Stockfish's best move and score;
       fen|uciMove  -- the same position searched for that one move only, which is
                       how the move actually played is scored. Comparing the two
                       from one position is steadier than comparing the scores of
                       the positions before and after it, which are separate
                       searches that reach different depths. */
  function sfRead(key, fen, opts) {
    if (sf.cache[key] || sf.pending[key]) return;
    var r = sfReader();
    if (!r) return;
    sf.pending[key] = true;
    var gen = sf.gen;
    r.start().then(function () { return gen === sf.gen ? r.read(fen, Object.assign({ movetime: +$('#sfTime').value }, opts)) : null; })
      .then(function (res) {
        // Asked for before a clear(): a newer request owns this key now. Only clear() resolves a read with
        // null, and a new game (the only thing that replaces S.spar) clears, so past this line res is a
        // reading of the game still on.
        if (gen !== sf.gen) return;
        delete sf.pending[key];
        sfRemember(key, res);
        renderSf();
      }).catch(function (err) {
        if (gen !== sf.gen) return;
        delete sf.pending[key];
        sf.failed = err.message;
        renderSf();
      });
  }

  // After each move: score the move just played, then read where it left the board.
  function readPosition() {
    var sp = S.spar;
    if (sp && sfOn()) {
      var last = sp.history[sp.history.length - 1];
      var known = last && sf.cache[last.fenBefore];
      // Stockfish's own choice needs no second look: its score is already the full search's
      if (last && last.fenBefore && last.uci && !(known && known.best === last.uci)) {
        sfRead(last.fenBefore + '|' + last.uci, last.fenBefore, { searchmoves: [last.uci] });
      }
      sfRead(sp.game.fen(), sp.game.fen(), {});
    }
    renderSf();
  }

  // One mate score must not swamp an average: judge on a board clamped to ±10 pawns.
  function sfCp(res) { return Math.max(-1000, Math.min(1000, res.cp)); }

  function sfVerdict(m) {
    var best = sf.cache[m.fenBefore];
    if (!best) return null;
    var played = best.best === m.uci ? best : sf.cache[m.fenBefore + '|' + m.uci];
    if (!played) return null;
    var a = best, b = played;
    var loss = Math.max(0, Math.round((m.color === 'w' ? 1 : -1) * (sfCp(a) - sfCp(b))));
    var cls = SF_CLASSES.filter(function (c) { return loss >= c[0]; })[0][1];
    var preferred = null;
    if (a.best) {
      var g = new Chess(m.fenBefore), mv = g.moveFromSan(a.best);
      if (mv) preferred = g.san(mv);
    }
    var same = preferred && preferred.replace(/[+#]/g, '') === m.san.replace(/[+#]/g, '');
    return { loss: loss, cls: cls, preferred: same ? null : preferred };
  }

  function sanLine(fen, uciList, n) {
    var g = new Chess(fen), out = [];
    uciList.slice(0, n).forEach(function (u) {
      var mv = g.moveFromSan(u);
      if (!mv) return;
      out.push(g.san(mv)); g.makeMove(mv);
    });
    return out;
  }

  function renderSf() {
    var host = $('#sfNow'), log = $('#sfLog');
    if (!host) return;
    var sp = S.spar;
    if (sf.failed) { host.innerHTML = '<p class="tiny soft">' + esc(sf.failed) + '</p>'; log.innerHTML = ''; return; }
    if (!$('#sfOn').checked) {
      host.innerHTML = '<p class="tiny soft">Stockfish is off. Tick the box to have it read every position.</p>'; log.innerHTML = ''; return;
    }
    if (!sp) {
      host.innerHTML = '<p class="tiny soft">Start a game and Stockfish reads every position alongside the house engine.</p>';
      log.innerHTML = ''; return;
    }

    var fen = sp.game.fen(), res = sf.cache[fen], h;
    if (!res) h = '<p class="tiny soft"><span class="spin"></span> Stockfish is reading this position.</p>';
    else {
      var line = sanLine(fen, res.pv.length ? res.pv : (res.best ? [res.best] : []), 6);
      h = '<div class="sf-now"><span class="sf-eval">' + Sparring.cpDisplay(res.cp) + '</span>' +
        '<span class="tiny soft">White\u2019s view \u00b7 depth ' + res.depth + '</span></div>' +
        (line.length ? '<p class="tiny">Stockfish plays <b class="mono">' + esc(line[0]) + '</b> ' +
          '<span class="mono soft">' + esc(line.slice(1).join(' ')) + '</span></p>'
          : res.best ? '' : '<p class="tiny soft">No legal moves: the game is over.</p>');
      if (sp.advice && sp.advice.fen === fen) {
        var diff = Math.round(sp.advice.evalCp - sfCp(res));
        h += '<p class="tiny soft">House engine: ' + Sparring.cpDisplay(sp.advice.evalCp) + ' \u2014 ' +
          (Math.abs(diff) < 30 ? 'agrees with Stockfish.' :
            'more hopeful for ' + (diff > 0 ? 'White' : 'Black') + ' by ' + (Math.abs(diff) / 100).toFixed(2) + '.') + '</p>';
      }
    }
    host.innerHTML = h;

    var rows = [], lost = { you: [], mirror: [] }, intended = [];
    sp.history.forEach(function (m, i) {   // every move is recorded with the position it was played from
      var v = sfVerdict(m), mine = m.color === sp.myColor;
      if (v && mine) lost.you.push(v.loss);
      if (v && !mine && !m.fromBook) {   // an engine move of the mirror's: it always says what it meant to give up
        lost.mirror.push(v.loss);
        intended.push(m.loss);
      }
      rows.push('<tr class="' + (v ? 'sf-' + v.cls : '') + '"><td class="mono tiny">' + (Math.floor(i / 2) + 1) +
        (m.color === 'w' ? '.' : '\u2026') + '</td><td class="mono">' + esc(m.san) + '</td><td class="tiny">' +
        (mine ? 'you' : 'mirror' + (m.fromBook ? ' (book)' : '')) + '</td><td class="num">' +
        (v ? (v.loss ? '\u2212' + (v.loss / 100).toFixed(2) : '0.00') : '<span class="soft">\u2026</span>') + '</td><td class="tiny">' +
        (v ? v.cls + (v.preferred ? ' \u00b7 Stockfish: <span class="mono">' + esc(v.preferred) + '</span>' : '') : '') + '</td></tr>');
    });
    function avg(a) { return Math.round(a.reduce(function (s, x) { return s + x; }, 0) / a.length); }
    var summary = [];
    if (lost.mirror.length) {
      summary.push('Mirror, engine moves: ' + avg(lost.mirror) + ' cp lost per move over ' + lost.mirror.length + ' read' +
        ', where it meant to give up ' + avg(intended) + '. ' +
        (Math.abs(avg(lost.mirror) - avg(intended)) <= 15 ? 'The house engine reads the position about as Stockfish does.'
          : 'The gap is the house engine misjudging what its own moves cost.'));
    }
    if (lost.you.length) summary.push('You: ' + avg(lost.you) + ' cp lost per move over ' + lost.you.length + ' read.');
    log.innerHTML = rows.length
      ? '<p class="tiny">' + summary.map(esc).join('<br>') + '</p><div class="tablewrap sf-log"><table><thead><tr><th></th><th>move</th><th>by</th>' +
        '<th class="num">cost</th><th>Stockfish says</th></tr></thead><tbody>' + rows.reverse().join('') + '</tbody></table></div>'
      : '';
  }

  function renderAdvice(adv) {
    function col(side, label) {
      var list = adv[side], isMover = adv.sideToMove === (side === 'white' ? 'w' : 'b');
      var h = '<div class="side"><div class="side-head"><h4>' + label + '</h4>' +
        (isMover ? '<span class="tomove">to move</span>' : '') + '</div>';
      if (!list || !list.length) { h += '<p class="tiny soft">No candidates.</p></div>'; return h; }
      list.forEach(function (c, i) {
        h += '<div class="cand' + (i === 0 ? ' top' : '') + '"><span class="mv">' + esc(c.san) + '</span>' +
          '<span class="cp">' + Sparring.cpDisplay(side === 'white' ? (adv.sideToMove === 'w' ? c.cp : -c.cp) : (adv.sideToMove === 'b' ? c.cp : -c.cp)) + '</span>' +
          (c.delta ? '<span class="dl">−' + c.delta + '</span>' : '') + '</div>';
      });
      return h + '</div>';
    }
    var pct = Math.max(2, Math.min(98, 50 + adv.evalCp / 16));
    $('#sparAdvice').innerHTML =
      '<div class="sides">' + col('white', 'White') + col('black', 'Black') + '</div>' +
      '<div class="evalbar" title="white advantage"><i style="width:' + pct + '%"></i></div>' +
      '<p class="tiny soft" style="margin-top:var(--space-2)">Sharpness ' + adv.complexity + '/100. ' +
      (adv.onlyMove ? '<b>' + esc(adv.onlyMove) + '</b> looks like the only move. ' : '') +
      (adv.threatNote ? esc(adv.threatNote) : '') + '</p>';
  }

  /* ---------- drills ---------- */
  function renderDrillHome() {
    var host = $('#drillHome');
    if (!S.profile) { host.innerHTML = '<div class="empty">Drills are built from your own mistakes. Sync first.</div>'; return; }
    var all = Object.keys(S.deck).map(function (k) { return S.deck[k]; });
    var due = Training.dueCards(all);
    var motifs = {};
    all.forEach(function (c) { c.meta.motifs.forEach(function (m) { motifs[m] = (motifs[m] || 0) + 1; }); });
    var h = '<div class="row" style="margin-bottom:var(--space-4)">' +
      '<button class="primary" data-start="due">Start today\'s recall (' + due.length + ')</button>' +
      '<button data-start="all">Everything (' + all.length + ')</button>' +
      '<select id="drillMotif"><option value="">Filter by pattern</option>' +
      Object.keys(motifs).sort(function (a, b) { return motifs[b] - motifs[a]; }).map(function (m) {
        return '<option value="' + esc(m) + '">' + esc(m) + ' (' + motifs[m] + ')</option>';
      }).join('') + '</select>' +
      '<button data-start="motif">Drill that pattern</button>' +
      '<span style="flex:1"></span>' +
      '<select id="egPick">' + Training.ENDGAMES.map(function (e) {
        return '<option value="' + e.id + '">' + esc(e.name) + '</option>';
      }).join('') + '</select><button data-start="endgame">Set up endgame</button>' +
      '</div>';
    if (!all.length) h += '<div class="empty">No puzzles yet. They are generated from positions where you lost 80 centipawns or more, so you need games with Lichess computer analysis.</div>';
    host.innerHTML = h;
    $$('[data-start]', host).forEach(function (b) {
      b.addEventListener('click', function () { startDrill(b.dataset.start); });
    });
  }

  var drillBoard = null;
  // ids: the cards to run, in order, when a calendar block has already chosen them
  function startDrill(mode, ids) {
    var all = Object.keys(S.deck).map(function (k) { return S.deck[k]; });
    var queue;
    if (mode === 'endgame') { startEndgame($('#egPick').value); return; }
    if (ids) queue = ids.map(function (id) { return S.deck[id]; }).filter(Boolean);
    else if (mode === 'due') queue = Training.dueCards(all).slice(0, 25);
    else if (mode === 'motif') {
      var m = $('#drillMotif').value;
      queue = all.filter(function (c) { return c.meta.motifs.indexOf(m) > -1; });
    } else queue = all.slice(0, 40);
    if (!queue.length) { flash('Nothing in that queue right now.', 'warn'); return; }
    S.drill = { queue: queue, index: 0, revealed: false, attempts: 0 };
    $('#drillHome').classList.add('hidden');
    $('#drillStage').classList.remove('hidden');
    if (!drillBoard) drillBoard = new Board($('#drillBoard'), boardOpts({ onMove: onDrillMove }));
    drillBoard.opts.onMove = onDrillMove;   // an endgame study may have left its handler behind
    showCard();
  }

  function showCard() {
    var d = S.drill, c = d.queue[d.index];
    if (!c) { finishDrill(); return; }
    d.revealed = false; d.attempts = 0; d.check = null;
    $('#drillRestart').classList.add('hidden');   // a study's control: a card is not restarted
    var g = new Chess(c.meta.fen);
    drillBoard.allowedColor = g.turnColor();
    drillBoard.flipped = g.turnColor() === 'b';
    drillBoard.interactive = true;
    drillBoard.setGame(g);
    $('#drillProgress').textContent = (d.index + 1) + ' of ' + d.queue.length;
    $('#drillPrompt').innerHTML =
      '<h3>' + (g.turnColor() === 'w' ? 'White' : 'Black') + ' to move. Find what you missed.</h3>' +
      '<p class="tiny soft">Your game, move ' + c.meta.moveNo + ', ' + new Date(c.meta.date).toLocaleDateString() +
      (c.meta.opening ? ' · ' + esc(c.meta.opening) : '') + '. You played <span class="mono" style="color:var(--color-danger)">' + esc(c.meta.played) + '</span> here and it cost ' +
      (c.meta.cpLoss / 100).toFixed(1) + ' pawns.' + (c.meta.timePressure ? ' You were short of time.' : '') + '</p>' +
      '<p>' + c.meta.motifs.map(function (m) { return '<span class="tag">' + esc(m) + '</span>'; }).join('') + '</p>';
    $('#drillFeedback').innerHTML = '';
    $('#drillGrades').classList.add('hidden');
    $('#drillReveal').classList.remove('hidden');
  }

  /* A move on a card. The stored move is right, however it was written (Lichess's SAN,
     a different disambiguation, castling with zeros): moves are compared, not text.
     So is any other mate when the stored move mates, and any move the house engine
     scores as well as the stored one in this position (within 30 cp; when the stored
     move leads to a mate, as short a mate). The engine's look is short (depth 3, at
     most 0.8 s), and the board takes no move until it is in. */
  var DRILL_MARGIN = 30;
  function sameMove(a, b) { return a.fromSq === b.fromSq && a.toSq === b.toSq && a.promo === b.promo; }
  function mates(game, m) { game.makeMove(m); var over = game.gameOver(); game.undoMove(); return over === 'checkmate'; }

  function onDrillMove(move, game) {
    var d = S.drill, c = d.queue[d.index];
    var san = game.san(move).replace(/[+#]/g, '');
    var want = game.moveFromSan(c.meta.solution);   // every card's stored move is a move here (buildDeck sees to it)
    d.attempts++;
    if (sameMove(move, want)) { drillSolved(d, c, move, game, 'Correct: <b class="mono">' + esc(c.meta.solution) + '</b>. '); return; }
    if (mates(game, want) && mates(game, move)) {
      drillSolved(d, c, move, game, 'Also correct: <b class="mono">' + esc(game.san(move)) + '</b> mates as well. The stored move was <b class="mono">' +
        esc(c.meta.solution) + '</b>. ');
      return;
    }
    var check = d.check = {};   // this look; a reveal, the next card or quitting replaces or drops it
    drillBoard.interactive = false;   // no second move until this one is judged
    drillBoard.setGame(game);
    $('#drillFeedback').innerHTML = '<span class="spin"></span> Checking ' + esc(san) + '.';
    S.engine.rankAsync(game, 3, 800).then(function (ranked) {
      return function () {
        var score = function (m) { return ranked.filter(function (r) { return sameMove(r.move, m); })[0].score; };
        var mine = score(move), best = score(want);
        if (Engine.mateIn(best) !== null ? mine >= best : mine >= best - DRILL_MARGIN) {
          drillSolved(d, c, move, game, 'Also correct: <b class="mono">' + esc(game.san(move)) + '</b> is as good, by the engine’s look. ' +
            'The stored move was <b class="mono">' + esc(c.meta.solution) + '</b>. ');
          return;
        }
        drillBoard.interactive = true;
        drillBoard.setGame(game);
        $('#drillFeedback').innerHTML = '<div class="coach-note">Not ' + esc(san) + '. ' +
          (d.attempts >= 2 ? 'Look at what your opponent is allowed to do after it.' : 'Try again — or show the move, and grade the card Missed it or Hard.') + '</div>';
      };
    }, function (err) {   // the engine failed: say so, and give the board back
      return function () {
        drillBoard.interactive = true;
        drillBoard.setGame(game);
        $('#drillFeedback').innerHTML = '<div class="coach-note">' + esc(san) + ' could not be checked (' + esc(err.message) +
          '). Try a move again, or show the move.</div>';
      };
    }).then(function (land) {   // only on the card still showing, not revealed meanwhile
      if (S.drill === d && d.check === check) { d.check = null; land(); }
    });
  }

  // The card is solved by move: it goes on the board, with the stored line, and the grades open as before.
  function drillSolved(d, c, move, game, said) {
    game.makeMove(move);
    drillBoard.interactive = false;
    drillBoard.setGame(game, { from: move.fromSq, to: move.toSq });
    $('#drillFeedback').innerHTML = '<div class="coach-note ok">' + said +
      (c.meta.line ? 'The line continues <span class="mono">' + esc(c.meta.line) + '</span>.' : '') + '</div>';
    revealGrades(d.attempts === 1 ? 3 : 2, false);
  }

  /* The grades on offer, with the one the attempt points to marked. After "Show the
     move" the card was not solved, so only "Missed it" and "Hard" are open: a revealed
     answer cannot be graded as found. "Missed it" starts the card's interval again;
     "Hard" keeps it and lets it grow more slowly, for a move that was nearly found. */
  function revealGrades(suggested, shown) {
    S.drill.revealed = true;
    $('#drillReveal').classList.add('hidden');
    var g = $('#drillGrades');
    g.classList.remove('hidden');
    $$('[data-grade]', g).forEach(function (b) {
      var grade = +b.dataset.grade;
      b.disabled = !!shown && grade > 1;
      b.classList.toggle('primary', grade === suggested);
    });
    var pick = $('[data-grade="' + suggested + '"]', g);
    if (pick && document.activeElement && document.activeElement.id === 'drillReveal') pick.focus();
  }

  function initDrillControls() {
    $('#drillReveal').addEventListener('click', function () {
      var c = S.drill.queue[S.drill.index];
      S.drill.check = null;   // an engine look at a move still on its way is answered by this
      var g = new Chess(c.meta.fen);
      var mv = g.moveFromSan(c.meta.solution);   // a move here: buildDeck makes no card of one that is not
      g.makeMove(mv);
      drillBoard.setGame(g, { from: mv.fromSq, to: mv.toSq });
      drillBoard.interactive = false;
      $('#drillFeedback').innerHTML = '<div class="coach-note">The move was <b class="mono">' + esc(c.meta.solution) + '</b>. ' +
        (c.meta.line ? '<span class="mono">' + esc(c.meta.line) + '</span>' : '') + '</div>';
      revealGrades(0, true);
    });
    $$('[data-grade]').forEach(function (b) {
      b.addEventListener('click', function () {
        // Only the card whose grades are showing. A second Enter on a grade button, landing before the
        // page has redrawn, still reaches it once the grade has hidden it: it must not grade the next
        // card unseen, nor a queue already finished. (A disabled button gets no click at all.)
        var d = S.drill;
        if (!d || !d.revealed) return;
        var c = d.queue[d.index], card = S.deck[c.id] || c;   // the card itself if its game has gone meanwhile
        Training.review(card, +b.dataset.grade);
        persistCards([card]);
        d.practised = true;
        d.index++;
        showCard();
      });
    });
    $('#drillQuit').addEventListener('click', finishDrill);
    // Shown only while a study is on: the same study again from its first position. The day's practice carries over.
    $('#drillRestart').addEventListener('click', function () { startEndgame(S.drill.endgame.id, S.drill.practised); });
  }

  function finishDrill() {
    var d = S.drill;
    S.drill = null;   // any engine reply still on its way now has nowhere to land
    $('#drillStage').classList.add('hidden');
    $('#drillHome').classList.remove('hidden');
    renderDrillHome();
    if (d && d.practised) markDone();   // quitting before a single card is not a day's work
  }

  /* ---------- endgame studies ----------
     A study is played out from its position against an engine: Stockfish while it is
     switched on (the Sparring tab's "Read every move", on unless unticked), else the
     house engine, which also answers whenever Stockfish cannot. You play eg.play; when
     that is not the side to move, the engine moves first. The game ends on a mate or
     any draw, and is judged against the study's goal (Training.judgeStudy). */
  var STUDY_SF = 'Stockfish 19 answers your moves, at the time per position set on the Sparring tab; if it cannot, the house engine does.';
  var STUDY_HOUSE = 'The house engine answers your moves. It is club strength, searching four plies (half-moves) ahead in at most 1.4 seconds, ' +
    'so it can miss a defence a strong player would find: tick “Read every move with Stockfish 19” on the Sparring tab to have Stockfish answer instead.';

  // practised: carried over by Restart, so a study restarted still counts as the day's practice
  function startEndgame(id, practised) {
    var eg = Training.ENDGAMES.filter(function (e) { return e.id === id; })[0];
    var g = new Chess(eg.fen);
    var d = S.drill = { queue: [], index: 0, endgame: eg, game: g, practised: !!practised };
    $('#drillHome').classList.add('hidden');
    $('#drillStage').classList.remove('hidden');
    if (!drillBoard) drillBoard = new Board($('#drillBoard'), boardOpts({ onMove: onEndgameMove }));
    drillBoard.opts.onMove = onEndgameMove;
    drillBoard.allowedColor = eg.play;   // your side, which is not always the side to move
    drillBoard.flipped = eg.play === 'b';
    drillBoard.interactive = true;
    drillBoard.setGame(g);
    $('#drillProgress').textContent = 'Endgame study';
    $('#drillPrompt').innerHTML = '<h3>' + esc(eg.name) + '</h3><p>' + esc(eg.goal) + '</p>' +
      '<p class="tiny soft">' + esc(eg.idea) + '</p>' +
      '<p class="tiny soft">You play ' + (eg.play === 'w' ? 'White' : 'Black') + '. ' + (sfOn() ? STUDY_SF : STUDY_HOUSE) + '</p>';
    $('#drillFeedback').innerHTML = '';
    $('#drillGrades').classList.add('hidden');
    $('#drillReveal').classList.add('hidden');
    $('#drillRestart').classList.remove('hidden');
    if (g.turnColor() !== eg.play) studyReply(d);
  }

  function onEndgameMove(move, game) {   // a move on the study's board, which is only on screen while the study is on
    var d = S.drill;
    d.practised = true;
    game.makeMove(move);
    drillBoard.allowedColor = d.endgame.play;   // yours again, after a move made for an engine that could not answer
    drillBoard.setGame(game, { from: move.fromSq, to: move.toSq });
    var over = game.gameOver();
    if (over) { endStudy(d, over); return; }
    if (game.turnColor() !== d.endgame.play) studyReply(d);
    else $('#drillFeedback').innerHTML = '<div class="coach-note">Your move.</div>';
  }

  // The engine's move in a study. The board takes no move until it lands; if the study was
  // quit or restarted meanwhile, it lands nowhere. If no engine could answer, the board is
  // yours for its side too, so the study is never left stuck.
  function studyReply(d) {
    var game = d.game;
    drillBoard.interactive = false;
    drillBoard.render();
    $('#drillFeedback').innerHTML = '<span class="spin"></span> Engine replying.';
    studyAnswer(game).then(function (a) {
      return function () {
        var san = game.san(a.move);
        game.makeMove(a.move);
        drillBoard.interactive = true;
        drillBoard.setGame(game, { from: a.move.fromSq, to: a.move.toSq });
        var o = game.gameOver();
        if (o) { endStudy(d, o); return; }
        $('#drillFeedback').innerHTML = '<div class="coach-note">' + a.by + ' plays <b class="mono">' + esc(san) + '</b>. Evaluation ' +
          Sparring.cpDisplay(a.cp) + ' (White’s view).' + a.note + '</div>';
      };
    }, function (err) {
      return function () {
        drillBoard.allowedColor = null;
        drillBoard.interactive = true;
        drillBoard.setGame(game);
        $('#drillFeedback').innerHTML = '<div class="coach-note">The engine could not answer (' + esc(err.message) +
          '). Make its move yourself, or press Restart.</div>';
      };
    }).then(function (land) { if (S.drill === d) land(); });
  }

  /* The reply to the position in game: {move, by, cp (White's view), note}. Stockfish's,
     when it is on and gives a legal move; otherwise the house engine's. Whichever answers,
     only a legal move in this position is played. */
  function studyAnswer(game) {
    var white = game.turnColor() === 'w';
    function house(note) {
      return S.engine.rankAsync(game, 4, 1400).then(function (r) {   // the position has moves: a game over is caught first
        return { uci: r[0].uci, cp: white ? r[0].score : -r[0].score, by: 'Engine', note: note };
      });
    }
    var r = sfOn() && sfReader();
    var answer = !r ? house('') : r.start().then(function () { return r.read(game.fen(), { movetime: +$('#sfTime').value }); }).then(function (res) {
      return res && res.best && game.moveFromSan(res.best) ? { uci: res.best, cp: res.cp, by: 'Stockfish', note: '' }
        : house(' Stockfish gave no legal move, so the house engine answered.');
    }, function (err) {
      sf.failed = err.message;
      renderSf();
      return house(' Stockfish could not answer (' + esc(err.message) + '), so the house engine did.');
    });
    return answer.then(function (a) {
      a.move = game.moveFromSan(a.uci);
      if (!a.move) throw new Error(a.by + ' offered ' + a.uci + ', not a legal move here');
      return a;
    });
  }

  // The study's game is over: say how, and whether that meets its goal. No more moves; Restart plays it again.
  function endStudy(d, over) {
    var v = Training.judgeStudy(d.endgame, over, d.game.turnColor());
    drillBoard.interactive = false;
    drillBoard.render();
    $('#drillFeedback').innerHTML = '<div class="coach-note' + (v.solved ? ' ok' : '') + '">' + overMessage(over) + ' <b>' + v.text +
      '</b> Press Restart to play it again.</div>';
  }

  function openErrorInDrill(key) {
    var c = S.deck[key];
    if (!c) { flash('That position has no known refutation stored, so it cannot be a puzzle.', 'warn'); return; }
    selectTab('drills');
    S.drill = { queue: [c], index: 0 };
    $('#drillHome').classList.add('hidden');
    $('#drillStage').classList.remove('hidden');
    if (!drillBoard) drillBoard = new Board($('#drillBoard'), boardOpts({ onMove: onDrillMove }));
    drillBoard.opts.onMove = onDrillMove;
    showCard();
  }

  /* ---------- calendar ---------- */
  function renderCalendar() {
    var host = $('#calBody');
    if (!S.profile) { host.innerHTML = '<div class="empty">The schedule is generated from your blind spots. Sync first.</div>'; return; }
    var deck = Object.keys(S.deck).map(function (k) { return S.deck[k]; });
    var start = new Date(); start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - start.getDay());
    var plans = Training.planRange(start, 28, S.profile, deck,
      { minutesBudget: +S.settings.minutes, endgameTier: +S.settings.endgameTier });
    S.plans = plans;

    var todayKey = Training.dateKey(new Date());
    var h = '<div class="grid2 cal-layout">';
    h += '<div><div class="row" style="margin-bottom:var(--space-2)"><h3 style="margin:0">Next four weeks</h3>' +
      '<span style="flex:1"></span><button id="icsBtn">Download .ics</button></div><div class="calgrid">';
    ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].forEach(function (d) {
      h += '<div class="tiny soft">' + d + '</div>';
    });
    plans.forEach(function (p) {
      var done = S.completed[p.date];
      h += '<button class="day' + (p.date === todayKey ? ' today' : '') + (done ? ' done' : '') + '" data-day="' + p.date + '">' +
        '<span class="dnum">' + p.date.slice(5) + '</span><ul>' +
        p.items.map(function (i) { return '<li class="' + i.type + '">' + esc(i.label.split(' — ')[0]) + '</li>'; }).join('') +
        '</ul></button>';
    });
    h += '</div></div>';

    var today = plans.filter(function (p) { return p.date === todayKey; })[0];
    h += '<div id="dayDetail">' + dayDetail(today) + '</div>';
    h += '</div>';
    host.innerHTML = h;

    $('#icsBtn').addEventListener('click', function () {
      var ics = Training.toICS(plans, { hour: S.settings.hour });   // toICS falls back to 19 for a bad hour
      download('dvoretsky-lab-' + todayKey + '.ics', ics, 'text/calendar');
    });
    $$('[data-day]', host).forEach(function (b) {
      b.addEventListener('click', function () {
        var p = plans.filter(function (x) { return x.date === b.dataset.day; })[0];
        $('#dayDetail').innerHTML = dayDetail(p);
        bindDayDetail(p);
      });
    });
    bindDayDetail(today);
  }

  function dayDetail(p) {   // p is one of the plans just drawn: the day buttons are made from them
    var h = '<div class="sheet"><h3>' + p.weekday + ' ' + p.date + '</h3>' +
      '<p class="tiny soft">' + p.totalMinutes + ' minutes planned' +
      (S.completed[p.date] ? ' · logged as done' : '') + '</p>';
    p.items.forEach(function (i, n) {
      // the drill blocks run the very cards the plan counted (data-item: which block)
      var run = '<button class="quiet" data-run="cards" data-item="' + n + '">Run it</button>';
      h += '<div class="block ' + i.type + '"><h4>' + esc(i.label) + '</h4>' +
        '<p>' + esc(i.note) + (i.count ? ' <span class="mono">' + i.count + ' positions</span>' : '') + '</p>' +
        ((i.type === 'recall' || i.type === 'motif' || i.type === 'calculation') && i.count ? run : '') +
        (i.type === 'endgame' ? '<button class="quiet" data-run="eg" data-eg="' + esc(i.payload.endgameId) + '">Set up</button>' : '') +
        (i.type === 'sparring' ? '<button class="quiet" data-run="spar" data-color="' + i.payload.color + '">Play</button>' : '') +
        (i.type === 'review' ? '<button class="quiet" data-run="review">Open review</button>' : '') +
        '</div>';
    });
    h += '<button id="markDone">' + (S.completed[p.date] ? 'Unmark' : 'Mark the day done') + '</button></div>';
    return h;
  }

  function bindDayDetail(p) {
    var host = $('#dayDetail');   // drawn by renderCalendar just before, with p one of its plans
    $$('[data-run]', host).forEach(function (b) {
      b.addEventListener('click', function () {
        var r = b.dataset.run;
        if (r === 'cards') { selectTab('drills'); startDrill('plan', p.items[+b.dataset.item].payload.cardIds); }
        if (r === 'eg') { selectTab('drills'); renderDrillHome(); startEndgame(b.dataset.eg); }
        if (r === 'spar') { selectTab('sparring'); $('#sparColor').value = b.dataset.color; startSpar(b.dataset.color); }
        if (r === 'review') selectTab('review');
      });
    });
    $('#markDone', host).addEventListener('click', function () {   // dayDetail always draws it
      if (S.completed[p.date]) delete S.completed[p.date]; else S.completed[p.date] = Date.now();
      save('completed', S.completed);
      renderCalendar();
    });
  }

  function markDone() {
    var k = Training.dateKey(new Date());
    S.completed[k] = Date.now();
    save('completed', S.completed);
  }

  /* ---------- review (justification transcript) ---------- */
  var revBoard = null;
  function renderReviewHome() {
    var sel = $('#revGame');
    if (!S.games.length) { sel.innerHTML = '<option>No games loaded</option>'; return; }
    sel.innerHTML = S.games.slice(0, 60).map(function (g, i) {
      var done = S.transcripts[g.id] ? ' ✓' : '';
      return '<option value="' + i + '">' + new Date(g.date).toLocaleDateString() + ' · ' +
        (g.myColor === 'w' ? 'W' : 'B') + ' vs ' + esc(g.oppName) + ' (' + esc(g.oppRating || '?') + ') · ' +
        esc(g.result) + ' · ' + esc((g.openingName || '').slice(0, 34)) + done + '</option>';
    }).join('');
  }

  function startReview() {
    var idx = +$('#revGame').value;
    var game = S.games[idx];
    if (!game) return;
    var myPlies = game.moves.map(function (m, i) { return m.color === game.myColor ? i : -1; })
      .filter(function (i) { return i >= 0; });
    S.review = {
      game: game, plies: myPlies, cursor: 0,
      transcript: S.transcripts[game.id] || {},
      // every mined error, not the window's: a game older than the window is still reviewed against the engine
      errors: S.allErrors.filter(function (e) { return e.gameId === game.id; })
    };
    $('#revStage').classList.remove('hidden');
    $('#revText').disabled = false;   // the last review's end locked it
    if (!revBoard) revBoard = new Board($('#revBoard'), boardOpts({ interactive: false }));
    revBoard.flipped = game.myColor === 'b';
    renderReviewStep();
  }

  function renderReviewStep() {
    var r = S.review;   // its callers have a review on
    if (r.cursor >= r.plies.length) { finishReview(); return; }
    var ply = r.plies[r.cursor];
    var mv = r.game.moves[ply];
    revBoard.setFen(mv.fenBefore);
    var err = r.errors.filter(function (e) { return e.ply === ply + 1; })[0];
    r.current = { ply: ply, mv: mv, err: err };

    $('#revProgress').textContent = 'Move ' + Math.ceil((ply + 1) / 2) + ' · ' + (r.cursor + 1) + ' of ' + r.plies.length;
    $('#revPrompt').innerHTML = '<h3>You are about to play your ' + ordinal(r.cursor + 1) + ' move.</h3>' +
      '<p class="tiny soft">Do not scroll ahead. Write what you calculated: your candidate moves, the lines, what your opponent was threatening, and your evaluation at the end of the line.</p>';
    var prior = r.transcript[ply];
    $('#revText').value = prior ? prior.text : '';
    $('#revFeedback').innerHTML = prior ? renderFeedback(prior) : '';
    $('#revMoves').innerHTML = moveListHtml(r.game, ply);
  }

  function ordinal(n) {
    var s = ['th', 'st', 'nd', 'rd'], v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }

  function moveListHtml(game, uptoPly) {
    var h = '';
    game.moves.forEach(function (m, i) {
      if (i > uptoPly) return;
      if (m.color === 'w') h += '<span class="num">' + Math.ceil((i + 1) / 2) + '.</span> ';
      var cls = m.judgment === 'Blunder' ? 'blunder' : m.judgment === 'Mistake' ? 'mistake' : m.judgment === 'Inaccuracy' ? 'inacc' : '';
      h += '<span class="mv ' + cls + '"' + (i === uptoPly ? ' aria-current="true"' : '') + '>' + esc(m.san) + '</span> ';
    });
    return h;
  }

  function submitJustification() {
    var r = S.review; if (!r || !r.current) return;
    var text = $('#revText').value;
    var c = r.current;
    var ctx = {
      best: c.err ? c.err.best : null,
      cpLoss: c.err ? c.err.cpLoss : 0,
      refutation: c.err && c.err.line ? String(c.err.line).split(/\s+/)[1] : null
    };
    var score = Coach.scoreJustification(text, ctx);
    var entry = { text: text, san: c.mv.san, score: score, cpLoss: ctx.cpLoss, best: ctx.best, at: Date.now() };
    entry.notes = Coach.respond(entry, ctx);
    // Into the game's justifications as stored now, not the ones the review started with: a backup restored
    // meanwhile replaced those, and writing the old set back would undo the restore for this game.
    r.transcript = S.transcripts[r.game.id] || {};
    r.transcript[c.ply] = entry;
    S.transcripts[r.game.id] = r.transcript;
    save('transcripts', S.transcripts);
    $('#revFeedback').innerHTML = renderFeedback(entry);
    var g = new Chess(c.mv.fenBefore);
    var mv = g.moveFromSan(c.mv.san);
    if (mv) { g.makeMove(mv); revBoard.setFen(g.fen(), { from: mv.fromSq, to: mv.toSq }); }
  }

  function renderFeedback(entry) {
    var s = entry.score;
    var h = '<div class="sheet" style="margin-top:var(--space-2)">';
    h += '<div class="row tiny mono" style="gap:var(--space-4);margin-bottom:var(--space-2)">' +
      '<span>concrete ' + s.concreteness + '</span><span>candidates ' + s.candidates + '</span>' +
      '<span>opponent ' + s.opponentAwareness + '</span><span>evaluation ' + s.evaluation + '</span>' +
      '<span>' + s.lines + ' variations</span></div>';
    entry.notes.forEach(function (n) {
      h += '<div class="coach-note' + (entry.cpLoss < 30 ? ' ok' : '') + '">' + esc(n) + '</div>';
    });
    if (entry.cpLoss >= 80) {
      h += '<p class="tiny">You played <span class="mono" style="color:var(--color-danger)">' + esc(entry.san) + '</span>' +
        (entry.best ? ', the engine wanted <span class="mono" style="color:var(--color-success)">' + esc(entry.best) + '</span>' : '') +
        ', cost ' + (entry.cpLoss / 100).toFixed(1) + ' pawns.</p>';
    } else {
      h += '<p class="tiny">You played <span class="mono">' + esc(entry.san) + '</span>. The engine has no complaint about the move.</p>';
    }
    return h + '</div>';
  }

  function finishReview() {
    var r = S.review;
    r.current = null;   // no move is asked about now: Commit, Next and Skip stay on screen but have nothing to act on
    var summary = Coach.summarizeGame(r.game, r.transcript, S.allErrors, S.profile);
    var h = '<div class="sheet"><h3>Session summary</h3>';
    summary.narrative.forEach(function (n) { h += '<p>' + esc(n) + '</p>'; });
    h += '<h4 style="margin-top:var(--space-4)">Homework</h4><ul>';
    summary.homework.forEach(function (x) { h += '<li>' + esc(x) + '</li>'; });
    h += '</ul>';
    h += '<div class="row" style="margin-top:var(--space-4)"><button id="llmBtn">Ask the coach for a written verdict</button>' +
      '<button id="revRestart">Review another game</button></div>';
    h += '<div id="llmOut"></div></div>';
    $('#revPrompt').innerHTML = '<h3>Game complete.</h3>';
    $('#revFeedback').innerHTML = h;
    $('#revText').value = ''; $('#revText').disabled = true;
    $('#llmBtn').addEventListener('click', function () { askLLM(r, summary); });
    $('#revRestart').addEventListener('click', function () {
      $('#revText').disabled = false; S.review = null; $('#revStage').classList.add('hidden'); renderReviewHome();
    });
  }

  function askLLM(r, summary) {
    var prompt = Coach.buildPrompt(r.game, r.transcript, summary, S.profile);
    var out = $('#llmOut');
    if (!S.settings.apiKey) {
      out.innerHTML = '<div class="notice warn" style="margin-top:var(--space-2)">No API key set, so here is the prompt instead. Paste it into any assistant.' +
        '<textarea rows="10" style="margin-top:var(--space-2)">' + esc(prompt) + '</textarea></div>';
      return;
    }
    out.innerHTML = '<p class="tiny soft"><span class="spin"></span> Writing.</p>';
    Coach.callLLM(prompt, { apiKey: S.settings.apiKey, model: S.settings.model })
      .then(function (text) {
        out.innerHTML = '<div class="notice" style="margin-top:var(--space-2);white-space:pre-wrap">' + esc(text) + '</div>';
      })
      .catch(function (e) { out.innerHTML = '<div class="notice bad">' + esc(e.message) + '</div>'; });
  }

  /* ---------- scout any profile ---------- */
  function scout() {
    var user = Data.parseHandle($('#scoutHandle').value);
    if (!user) { flash('Paste a Lichess profile link or username to scout.', 'bad'); return; }
    var out = $('#scoutOut');
    out.innerHTML = '<p class="soft"><span class="spin"></span> Reading ' + esc(user) + '.</p>';
    Promise.all([
      Data.fetchProfile(user).catch(function () { return null; }),
      Data.fetchGames({ user: user, days: S.settings.windowDays || 0, max: 500, perfType: $('#scoutPerf').value })
    ]).then(function (res) {
      var prof = res[0], games = res[1];
      if (!games.length) { out.innerHTML = '<div class="empty">No rated games for ' + esc(user) + ' in that time control ' + windowPhrase(S.settings.windowDays) + '.</div>'; return; }
      var rating = ratingFor(prof, $('#scoutPerf').value, games);
      var errors = Analysis.mineErrors(games);
      var p = Analysis.buildProfile(games, rating, undefined, { windowDays: S.settings.windowDays || 0, errors: errors });
      S.scout = { user: user, profile: p, games: games, rating: rating, errors: errors };
      out.innerHTML = scoutReport(user, p);
    }).catch(function (e) {
      out.innerHTML = '<div class="notice bad">' + esc(e.message) + '</div>';
    });
  }

  function scoutReport(user, p) {
    var cal = p.calibration;
    var top = p.motifs.filter(function (m) { return m.motif !== 'positional' && m.motif !== 'unclassified'; }).slice(0, 4);
    var worstPhase = ['opening', 'middlegame', 'endgame'].sort(function (a, b) {
      return p.phases[b].acplInPhase - p.phases[a].acplInPhase; })[0];
    var weakOpenings = p.openings.filter(function (o) { return o.games >= 3 && o.scorePct != null && o.scorePct < 45; }).slice(0, 3);

    var h = '<div class="sheet"><h3>' + esc(user) + '</h3>' +
      '<p>Measured at <b>' + cal.trueStrength + ' ± ' + cal.marginOfError + '</b>' +
      (cal.lichessRating ? ' against a listed rating of ' + cal.lichessRating : '') +
      ', from ' + cal.windowGames + ' games ' + windowPhrase(cal.windowDays) +
      (cal.analysedSample ? ' (' + cal.analysedSample + ' with engine analysis)' : '') + '.</p>';
    h += '<p>Most expensive phase: <b>' + worstPhase + '</b> at ' + p.phases[worstPhase].acplInPhase + ' centipawns lost per move.</p>';
    if (top.length) {
      h += '<p>Recurring weaknesses: ' + top.map(function (m) {
        return '<span class="tag red">' + esc(m.motif) + ' ×' + m.count + '</span>'; }).join(' ') + '</p>';
    }
    if (weakOpenings.length) {
      h += '<p>Openings under water: ' + weakOpenings.map(function (o) {
        return esc(o.name) + ' as ' + (o.color === 'w' ? 'White' : 'Black') + ' (' + o.scorePct + '%)'; }).join('; ') + '.</p>';
    }
    if (p.clock.pressureRate > 25) h += '<p>' + p.clock.pressureRate + '% of their errors come with under fifteen percent of the clock left.</p>';
    h += '<h4 style="margin-top:var(--space-4)">What this player should work on</h4><ol>';
    if (top[0]) h += '<li>Pattern work on ' + esc(top[0].motif) + ', which alone has cost ' + Math.round(top[0].cpLost / 100) + ' pawns.</li>';
    h += '<li>Concentrate calculation training in the ' + worstPhase + ', where the loss per move is highest.</li>';
    if (p.clock.pressureRate > 25) h += '<li>Clock discipline before anything else; a third of the damage is self-inflicted by the clock.</li>';
    if (weakOpenings[0]) h += '<li>Repair or replace ' + esc(weakOpenings[0].name) + '.</li>';
    h += '</ol>';
    h += '<button id="scoutAdopt">Load this profile as mine</button></div>';
    return h;
  }

  /* ---------- settings + io ---------- */
  // Every control that shows a setting, set from S.settings: the Settings form, the speed beside Sync, the
  // text size and the window. At boot, and again when a backup restores the settings: a form left on the old
  // values would put them back at the next Save, and Sync would ask for a speed its list does not show.
  function showSettings() {
    var s = S.settings;
    $('#setMinutes').value = s.minutes; $('#setTier').value = s.endgameTier;
    $('#setHour').value = s.hour; $('#setKey').value = s.apiKey || '';
    $('#setBoardTheme').value = s.boardTheme;
    $('#setPieceSet').value = s.pieceSet;
    $('#setShowCoords').checked = s.showCoords !== false;
    $('#syncPerf').value = s.perf;   // cleanSettings keeps only the speeds this list has
    $('#uiScale').value = s.uiScale;
    applyScale(s.uiScale);
    $('#winDays').value = String(WINDOW_STEPS.indexOf(s.windowDays));
    showWindow();
  }

  function initSettings() {
    $('#saveSettings').addEventListener('click', function () {
      // A value that does not read as one (an hour of "7pm" or 25, minutes of 0) keeps
      // the one saved before, and the notice says which.
      var hour = validHour($('#setHour').value.trim()), minutes = validMinutes($('#setMinutes').value.trim());
      var kept = [];
      if (hour == null) { kept.push('the session hour (a whole hour from 0 to 23)'); $('#setHour').value = S.settings.hour; }
      if (minutes == null) { kept.push('the minutes a day (a number above 0)'); $('#setMinutes').value = S.settings.minutes; }
      S.settings = Object.assign({}, S.settings, {
        minutes: minutes == null ? S.settings.minutes : minutes,
        endgameTier: validTier($('#setTier').value),
        hour: hour == null ? S.settings.hour : hour,
        apiKey: $('#setKey').value,
        boardTheme: $('#setBoardTheme').value, pieceSet: $('#setPieceSet').value,
        showCoords: $('#setShowCoords').checked });
      var ok = Store.set('settings', S.settings);
      applyBoardSettings();
      if (!ok) flash('Local storage is full, so the settings were not saved.', 'bad');
      else if (kept.length) flash('Settings saved, but kept the old value for ' + kept.join(' and ') + '.', 'warn');
      else flash('Settings saved.');
      renderCalendar();
    });
    $('#exportAll').addEventListener('click', function () {
      // The API key stays on this machine: a backup file gets emailed and synced around.
      var settings = Object.assign({}, S.settings); delete settings.apiKey;
      download('dvoretsky-lab-backup.json', JSON.stringify({
        handle: S.handle, games: compact(S.games), cards: S.cardState,
        transcripts: S.transcripts, completed: S.completed, settings: settings,
        track: S.track, lichessRating: storedRating()
      }), 'application/json');
    });
    $('#importFile').addEventListener('change', function (e) {
      var f = e.target.files[0]; if (!f) return;
      var fr = new FileReader();
      fr.onload = function () {
        var txt = fr.result;
        if (/^\s*\{/.test(txt)) {
          try {
            var d = JSON.parse(txt);   // text starting with "{" parses to an object, or throws
            if (Array.isArray(d.games)) { S.games = hydrate(d.games.filter(isObj)); saveGames(); }
            if (isObj(d.cards)) { S.cardState = cleanCards(d.cards); Store.set('cards', S.cardState); }
            if (d.track) { S.track = cleanTrack(d.track); Store.set('track', S.track); }
            if (isObj(d.transcripts)) { S.transcripts = cleanTranscripts(d.transcripts); Store.set('transcripts', S.transcripts); }
            if (isObj(d.completed)) { S.completed = d.completed; Store.set('completed', d.completed); }
            if (typeof d.handle === 'string') { S.handle = d.handle; Store.set('handle', d.handle); $('#handle').value = d.handle; }
            if (isObj(d.settings)) {
              var keep = S.settings.apiKey;   // never in a backup; keep the one already here
              S.settings = Object.assign({}, S.settings, pickSettings(d.settings), { apiKey: keep });
              Store.set('settings', S.settings); applyBoardSettings(); showSettings();
            }
            if (d.lichessRating != null) Store.set('lichessRating', numOrNull(d.lichessRating));
            rebuild();
            flash('Backup restored.');
          } catch (err) { flash('That JSON did not parse.', 'bad'); }
        } else {
          var user = Data.parseHandle($('#handle').value) || '';
          var games = Data.importPGN(txt, user);
          var skippedNote = importSkipNote(games.skipped);
          if (!games.length) { flash('No games found in that PGN.' + skippedNote, 'bad'); return; }
          // the same file imported twice must not count every game twice
          var have = {};
          S.games.forEach(function (g) { have[g.id] = true; });
          var fresh = games.filter(function (g) { return !have[g.id]; });
          // Imported and synced games together, newest first, up to the same cap sync
          // uses: what goes is the oldest, whichever way it came in.
          var all = fresh.map(cleanGame).concat(S.games).sort(function (a, b) { return b.date - a.date; });
          var dropped = Math.max(0, all.length - GAME_CAP);
          S.games = all.slice(0, GAME_CAP);
          var guessed = fresh.filter(function (g) { return g.colourGuessed; }).length;
          var stored = saveGames(); rebuild();
          if (!stored) return;   // keep the storage-full warning on screen
          flash('Imported ' + fresh.length + ' games from PGN' +
            (fresh.length < games.length ? ' (' + (games.length - fresh.length) + ' already loaded)' : '') + '.' +
            (dropped ? ' ' + dropped + ' of the oldest games were dropped to stay within ' + GAME_CAP + '.' : '') +
            (guessed ? ' ' + guessed + ' name' + (guessed === 1 ? 's' : '') + ' no player, so ' + (guessed === 1 ? 'it was' : 'they were') +
              ' read as played with White; put your username in the box above and import again to match by name.' : '') +
            skippedNote +
            (games.some(function (g) { return g.analysed; }) ? '' : ' None carry engine evaluations, so error mining will be empty — export from Lichess with analysis included.'),
            dropped || skippedNote ? 'warn' : '');
        }
      };
      fr.readAsText(f);
      e.target.value = '';
    });
    $('#wipe').addEventListener('click', function () {
      if (!confirm('Delete all local data for this app?')) return;
      if (!Store.wipe()) { flash('Could not delete everything: this browser refused to clear its stored data.', 'bad'); return; }
      // A reload that was cancelled leaves this page running; late saves stay held back until the page is used again.
      // Not a timer: a timer also fires in a reload that is only slow, and its saves wrote the deleted data back.
      ['pointerdown', 'keydown'].forEach(function (t) { document.addEventListener(t, Store.resume, { capture: true, once: true }); });
      location.reload();
    });
  }

  // What the PGN import left out, and why, for the notice.
  function importSkipNote(skipped) {
    var variants = {}, unreadable = 0;
    skipped.forEach(function (s) {
      if (s.reason === 'variant') variants[s.variant] = (variants[s.variant] || 0) + 1;
      else unreadable++;
    });
    var names = Object.keys(variants), n = names.reduce(function (t, k) { return t + variants[k]; }, 0);
    return (n ? ' Left out ' + n + ' game' + (n === 1 ? '' : 's') + ' in ' + names.map(esc).join(', ') +
        ': only standard chess is analysed, since other variants have other rules.' : '') +
      (unreadable ? ' Left out ' + unreadable + ' game' + (unreadable === 1 ? '' : 's') + ' whose moves could not be read.' : '');
  }

  function download(name, text, mime) {
    var blob = new Blob([text], { type: mime });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  /* ---------- boot ---------- */
  /* ---------- reading comfort ----------
     One scale on <html>; every size in the stylesheet is in rem, so the whole
     interface grows together instead of the body text outrunning its boxes. */
  function applyScale(v) {
    document.documentElement.style.setProperty('--ui-scale', v);
    measureMasthead();
  }

  /* The board sticks under the masthead, so it needs the masthead's real height
     rather than a guess that breaks as soon as the type size changes. */
  function measureMasthead() {
    var m = document.querySelector('.masthead');
    if (!m) return;
    document.documentElement.style.setProperty('--mast-h', m.offsetHeight + 'px');
  }

  // Which games Sync asks for: all of them, or one Lichess format. Kept beside the button.
  function initSyncPerf() {
    var sel = $('#syncPerf');
    sel.addEventListener('change', function () {
      S.settings.perf = sel.value;
      Store.set('settings', S.settings);
    });
  }

  function initWindow() {
    var range = $('#winDays');
    range.max = String(WINDOW_STEPS.length - 1);
    range.addEventListener('input', showWindow);      // the label follows the thumb
    range.addEventListener('change', function () {    // the analysis follows the release
      S.settings.windowDays = showWindow();
      Store.set('settings', S.settings);
      if (S.games.length || S.adopted) rebuild(undefined, { windowOnly: true });
      else renderWindowNote();
    });
  }

  // The window's label for where the slider's thumb is; returns its days.
  function showWindow() {
    var range = $('#winDays'), d = WINDOW_STEPS[+range.value];
    $('#winLabel').textContent = windowLabel(d);
    range.setAttribute('aria-valuetext', windowLabel(d));
    return d;
  }

  // Games only reach back as far as the last sync asked for.
  function renderWindowNote() {
    var el = $('#winNote'); if (!el) return;
    var want = S.settings.windowDays || 0, have = Store.get('syncedDays', null);
    var short = have != null && have !== 0 && (want === 0 || want > have);
    el.textContent = short
      ? 'Loaded games only go back ' + have + ' days. Press Sync to fetch the rest of this window.'
      : S.games.length ? S.profile.calibration.windowGames + ' of ' + S.games.length + ' loaded games are in this window.' : '';
  }

  function initChrome() {
    var sel = $('#uiScale');
    sel.addEventListener('change', function () {
      S.settings.uiScale = sel.value;
      Store.set('settings', S.settings);
      applyScale(sel.value);
    });

    var mast = document.querySelector('.masthead');
    if (!mast) return;   // a page without one (an edited or older index.html) has nothing to fold or measure
    var folded = false;
    function onScroll() {
      var y = window.scrollY || 0;
      if (!folded && y > 170) { folded = true; mast.classList.add('compact'); measureMasthead(); }
      else if (folded && y < 60) { folded = false; mast.classList.remove('compact'); measureMasthead(); }
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', measureMasthead);
    if (window.ResizeObserver) new ResizeObserver(measureMasthead).observe(mast);
    measureMasthead();
  }

  // Board display options (colour theme, piece style, coordinates) live in
  // S.settings and apply globally: boardTheme via a data-attribute on <html>
  // that css/app.css keys its board-square variables off of, the rest via
  // Board.prototype.setDisplayOptions on whichever boards currently exist.
  // A theme taken from a chess site draws its pieces solid, as that site does.
  function siteTheme(theme) { return /^(lichess|chesscom)-/.test(theme || ''); }
  function boardOpts(extra) {
    return Object.assign({ pieceSet: S.settings.pieceSet, showCoords: S.settings.showCoords !== false,
                           solidPieces: siteTheme(S.settings.boardTheme) }, extra);
  }
  function applyBoardSettings() {
    document.documentElement.setAttribute('data-board-theme', S.settings.boardTheme || 'cyan');
    var opts = boardOpts();
    [sparBoard, drillBoard, revBoard].forEach(function (b) { if (b) b.setDisplayOptions(opts); });
  }

  function boot() {
    applyBoardSettings();
    initChrome();
    initWindow();
    initSyncPerf();
    initTabs();
    initSparring();
    initDrillControls();
    initSettings();
    showSettings();
    $('#handle').value = S.handle;
    $('#sync').addEventListener('click', sync);
    $('#handle').addEventListener('keydown', function (e) { if (e.key === 'Enter') sync(); });
    $('#scoutBtn').addEventListener('click', scout);
    $('#revStart').addEventListener('click', startReview);
    $('#revSubmit').addEventListener('click', submitJustification);
    $('#revNext').addEventListener('click', function () {
      if (!S.review || !S.review.current) return;
      if (!S.review.transcript[S.review.current.ply]) { flash('Write your justification first. That is the exercise.', 'warn'); return; }
      S.review.cursor++; renderReviewStep();
    });
    $('#revSkip').addEventListener('click', function () { if (S.review && S.review.current) { S.review.cursor++; renderReviewStep(); } });
    $('#sparCoach').addEventListener('change', function () { refreshAdvice(); });
    document.addEventListener('click', function (e) {
      if (e.target && e.target.id === 'scoutAdopt' && S.scout) {
        // Kept as a whole, so moving the window re-measures their games, not yours, and
        // the mirror keeps their repertoire (see rebuild).
        S.adopted = { user: S.scout.user, games: S.scout.games, rating: S.scout.rating,
                      errors: S.scout.errors, book: Analysis.buildBook(S.scout.games) };
        S.profile = Analysis.buildProfile(S.adopted.games, S.adopted.rating, undefined,
          { windowDays: S.settings.windowDays || 0, errors: S.adopted.errors });
        S.book = S.adopted.book;   // so the sparring mirror plays their repertoire too
        renderRuler(); renderStrength(); renderCalendar();
        flash('Loaded ' + esc(S.scout.user) + '\u2019s profile into the workspace: strength, calendar and the sparring opponent\u2019s ' +
              'openings are theirs now; your drill deck stays yours. Sync your own account to switch back.');
      }
    });

    loadGames();
    if (S.games.length) rebuild();
    else { renderRuler(); renderStrength(); }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
