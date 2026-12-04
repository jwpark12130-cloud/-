/* =========================================================================
   유뷤무환 리듬 마스터 · offline API
   ---------------------------------------------------------------------------
   The web version of this game talks to a small server through
   `fetch('api/...')`.  Inside the Android APK there is no server at all, so
   this file stands in for it: it replaces window.fetch for the `api/...`
   URLs and answers every call from localStorage.

   Everything a player owns (accounts, PINs, settings, best scores, progress,
   gems, shared songs, battle rooms) lives on the phone.  Several local
   profiles can exist side by side and each keeps its own records.
   The PIN hash below is only a device-local gate so a 4-digit PIN does not
   sit in storage as plain text - it is not, and cannot be, real security.
   ========================================================================= */
(function () {
  'use strict';

  /* this shim only ships inside the Android APK page */
  window.__UVM_APK = true;

  var DB_KEY = 'rhythm.offline.v1';
  var TOKEN_KEY = 'rhythm.offline.token';
  var SCHEMA = 1;
  var MAX_STATE = 170 * 1024;
  var ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var ROOM_TTL = 3 * 3600 * 1000;
  var CAP = { friendly: 2, coop: 2, team2: 4, team4: 8 };
  var BOT_NAMES = ['네온', '루미', '체리', '제로', '아리', '카이', '유리'];
  var STYLES = ['synthwave', 'edm', 'rock', 'lofi', 'ballad', 'chiptune'];
  var DIFF_MULT = { easy: 1.0, normal: 1.6, difficult: 2.2, crazy: 2.9 };

  /* friendly AI rivals so the ranking screens have somebody to beat while the
     phone is offline - names, not real players, with fixed habits. */
  var RIVALS = [
    { id: 'ai_neon', name: '네온', rp: 3180, games: 142, diff: 'crazy', skill: 0.93, best: 486300 },
    { id: 'ai_lumi', name: '루미', rp: 2860, games: 118, diff: 'crazy', skill: 0.88, best: 431900 },
    { id: 'ai_cherry', name: '체리', rp: 2410, games: 96, diff: 'difficult', skill: 0.90, best: 288400 },
    { id: 'ai_zero', name: '제로', rp: 2050, games: 84, diff: 'difficult', skill: 0.82, best: 245600 },
    { id: 'ai_ari', name: '아리', rp: 1690, games: 71, diff: 'normal', skill: 0.93, best: 118700 },
    { id: 'ai_kai', name: '카이', rp: 1320, games: 58, diff: 'normal', skill: 0.84, best: 96400 },
    { id: 'ai_yuri', name: '유리', rp: 980, games: 47, diff: 'normal', skill: 0.72, best: 71800 },
    { id: 'ai_byeol', name: '별이', rp: 640, games: 33, diff: 'easy', skill: 0.95, best: 42300 },
    { id: 'ai_dawn', name: '새벽', rp: 380, games: 21, diff: 'easy', skill: 0.82, best: 31100 },
    { id: 'ai_morae', name: '모래', rp: 150, games: 9, diff: 'easy', skill: 0.65, best: 17600 }
  ];

  /* ------------------------------------------------------------ storage -- */
  var LS = null, SS = null;
  try { LS = window.localStorage; } catch (e) { LS = null; }
  try { SS = window.sessionStorage; } catch (e) { SS = null; }

  var nativeFetch = (typeof window.fetch === 'function') ? window.fetch.bind(window) : null;

  /* --------------------------------------------------------- supabase ---- */
  /* v7.3: live server. Only the PUBLIC publishable key ships in the app; the
     secret key never appears in any asset. Every call falls back to the
     on-device data when the server is unreachable, so the game keeps working
     with no internet at all. */
  var SB_URL = 'https://lzhfccqzbgjyqbsxadql.supabase.co';
  var SB_KEY = 'sb_publishable_1xMjSjccvKiUup-EAa1JGw_0Kiz3Sgd';
  var SB_TTL = 7000;
  var sbState = { ok: null, at: 0, calls: 0, errors: 0 };

  function sbHeaders(extra) {
    /* Supabase의 새 publishable 키는 `apikey` 헤더로만 보낸다. Authorization:
       Bearer 에 실으면 JWT가 아니라고 거부당한다(401). */
    var h = {
      apikey: SB_KEY,
      Accept: 'application/json',
      'Content-Type': 'application/json'
    };
    if (extra) {
      for (var k in extra) if (Object.prototype.hasOwnProperty.call(extra, k)) h[k] = extra[k];
    }
    return h;
  }

  function sbNote(ok) {
    sbState.ok = !!ok;
    sbState.at = now();
    sbState.calls += 1;
    if (!ok) sbState.errors += 1;
  }

  /* One REST call against `/rest/v1/<path>`. Resolves `{ ok, status, data }`
     and never rejects: a timeout, a network error or a non-2xx answer is just
     `ok:false`, which is what makes the local fallback below possible. */
  function sbRest(path, opt) {
    if (!nativeFetch) return Promise.resolve({ ok: false, status: 0, data: null });
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return Promise.resolve({ ok: false, status: 0, data: null, offline: true });
    }
    opt = opt || {};
    var init = { method: opt.method || 'GET', headers: sbHeaders(opt.headers), cache: 'no-store', mode: 'cors' };
    if (opt.body !== undefined) init.body = JSON.stringify(opt.body);
    var ctl = null, timer = 0;
    try {
      if (typeof AbortController === 'function') {
        ctl = new AbortController();
        init.signal = ctl.signal;
        timer = setTimeout(function () { try { ctl.abort(); } catch (e) {} }, SB_TTL);
      }
    } catch (e) { ctl = null; }
    var pending;
    try {
      pending = nativeFetch(SB_URL + '/rest/v1/' + path, init);
    } catch (e) {
      if (timer) clearTimeout(timer);
      sbNote(false);
      return Promise.resolve({ ok: false, status: 0, data: null });
    }
    function done(res) {
      if (timer) clearTimeout(timer);
      var ok = !!(res && res.ok && res.status >= 200 && res.status < 300);
      var reader = (res && typeof res.text === 'function') ? res.text() : Promise.resolve('');
      return reader.then(function (raw) {
        var data = null;
        if (raw) { try { data = JSON.parse(raw); } catch (e) { data = null; } }
        sbNote(ok);
        return { ok: ok, status: (res && res.status) || 0, data: data };
      }, function () {
        sbNote(false);
        return { ok: false, status: (res && res.status) || 0, data: null };
      });
    }
    return pending.then(done, function () {
      if (timer) clearTimeout(timer);
      sbNote(false);
      return { ok: false, status: 0, data: null };
    }).catch(function () {
      if (timer) clearTimeout(timer);
      sbNote(false);
      return { ok: false, status: 0, data: null };
    });
  }

  /* remote() resolves the answer, or null when the server could not give a
     usable one - then local() answers from this phone instead. */
  function withFallback(remote, local) {
    var p;
    try { p = remote(); } catch (e) { p = null; }
    return Promise.resolve(p).then(function (r) { return r || local(); })
      .catch(function () { return local(); });
  }

  function sbAt(iso) {
    var t = Date.parse(iso || '');
    return isFinite(t) ? Math.round(t / 1000) : Math.round(now() / 1000);
  }
  function sbTime(iso) {
    var t = Date.parse(iso || '');
    if (!isFinite(t)) return '';
    var d = new Date(t);
    return pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function sbEnc(v) { return encodeURIComponent(String(v == null ? '' : v)); }
  function sbUid(u) { return u ? String(u.id) : ''; }
  function sbRoomKey(room) { return String(room || '').toUpperCase().slice(0, 12) || 'LOBBY'; }

  function now() { return Date.now(); }
  function round1(n) { return Math.round((n || 0) * 10) / 10; }
  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function fnv(str) {
    var h = 2166136261 >>> 0;
    str = String(str);
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function randToken() {
    var s = '';
    for (var i = 0; i < 4; i++) s += fnv(now() + ':' + Math.random() + ':' + i).toString(36);
    return 'of' + s.slice(0, 30);
  }
  function hashPin(salt, pin) { return fnv(salt + '::' + pin + '::' + salt); }

  var db = null;
  function load() {
    if (db) return db;
    var raw = null;
    try { raw = LS ? LS.getItem(DB_KEY) : null; } catch (e) { raw = null; }
    var parsed = null;
    if (raw) { try { parsed = JSON.parse(raw); } catch (e) { parsed = null; } }
    if (!parsed || typeof parsed !== 'object') parsed = {};
    if (!Array.isArray(parsed.users)) parsed.users = [];
    if (!Array.isArray(parsed.rooms)) parsed.rooms = [];
    if (!Array.isArray(parsed.custom)) parsed.custom = [];
    if (!Array.isArray(parsed.chatRooms)) parsed.chatRooms = [];
    if (!parsed.arenaRooms || typeof parsed.arenaRooms !== 'object') parsed.arenaRooms = {};
    if (!parsed.sessions || typeof parsed.sessions !== 'object') parsed.sessions = {};
    if (typeof parsed.nextUid !== 'number') parsed.nextUid = 1;
    if (typeof parsed.nextSongId !== 'number') parsed.nextSongId = 1;
    parsed.v = SCHEMA;
    parsed.users.forEach(function (u) {
      if (!Array.isArray(u.scores)) u.scores = [];
      if (typeof u.gems !== 'number') u.gems = 0;
      if (typeof u.rp !== 'number') u.rp = 0;
      if (typeof u.plays !== 'number') u.plays = 0;
    });
    db = parsed;
    return db;
  }
  function save() {
    if (!db) return false;
    try {
      if (LS) LS.setItem(DB_KEY, JSON.stringify(db));
      return true;
    } catch (e) {
      return false;
    }
  }

  /* ------------------------------------------------------------- helpers -- */
  function cleanNick(name) {
    name = String(name == null ? '' : name).replace(/\s+/g, ' ').trim();
    if (name.length < 2 || name.length > 12) return null;
    return name;
  }
  function nickKey(name) { return String(name || '').toLowerCase(); }
  function findById(id) {
    for (var i = 0; i < db.users.length; i++) if (db.users[i].id === id) return db.users[i];
    return null;
  }
  function findByNick(name) {
    var k = nickKey(name);
    for (var i = 0; i < db.users.length; i++) if (db.users[i].nickKey === k) return db.users[i];
    return null;
  }
  function userPublic(u) {
    return { id: u.id, nickname: u.nickname, gems: u.gems, rp: u.rp, plays: u.plays };
  }
  function userState(u) {
    return { settings: u.settings || null, best: u.best || null, progress: u.progress || null };
  }
  function tierOf(rp) {
    var steps = [[0, 'BRONZE'], [500, 'SILVER'], [1000, 'GOLD'], [1500, 'PLATINUM'], [2000, 'DIAMOND'], [2600, 'MASTER']];
    var name = steps[0][1];
    for (var i = 0; i < steps.length; i++) if (rp >= steps[i][0]) name = steps[i][1];
    return name;
  }
  function gradeOf(acc) {
    if (acc >= 99.5) return 'SS';
    if (acc >= 99.0) return 'S';
    if (acc >= 90.0) return 'A';
    if (acc >= 85.0) return 'B';
    if (acc >= 80.0) return 'C';
    if (acc >= 70.0) return 'D';
    if (acc >= 50.0) return 'E';
    return 'F';
  }
  function headerVal(headers, name) {
    if (!headers) return '';
    var want = name.toLowerCase();
    if (typeof headers.get === 'function') { try { return headers.get(name) || ''; } catch (e) { return ''; } }
    for (var k in headers) {
      if (Object.prototype.hasOwnProperty.call(headers, k) && k.toLowerCase() === want) {
        var v = headers[k];
        return v == null ? '' : String(v);
      }
    }
    return '';
  }
  function sessionUser(headers) {
    var t = headerVal(headers, 'x-session');
    if (!t) return null;
    var id = db.sessions[t];
    if (id == null) return null;
    return findById(id);
  }
  function newSession(uid) {
    var t = randToken();
    db.sessions[t] = uid;
    /* keep the token table from growing forever */
    var keys = Object.keys(db.sessions);
    if (keys.length > 24) keys.slice(0, keys.length - 24).forEach(function (k) { delete db.sessions[k]; });
    return t;
  }
  function bytesOf(str) {
    try { return new Blob([str]).size; } catch (e) { return str.length * 3; }
  }
  function tooBig(v) {
    try { return bytesOf(JSON.stringify(v)) > MAX_STATE; } catch (e) { return true; }
  }
  function queryParam(q, name) {
    if (!q) return '';
    var parts = q.split('&');
    for (var i = 0; i < parts.length; i++) {
      var kv = parts[i].split('=');
      if (decodeURIComponent(kv[0] || '') === name) return decodeURIComponent((kv[1] || '').replace(/\+/g, ' '));
    }
    return '';
  }

  /* song metadata straight from the game's own list, so an offline ranking
     can scale with the length of the chart. */
  function songInfo(key) {
    var list = window.RHYTHM_SONGS || [];
    for (var i = 0; i < list.length; i++) if (list[i].key === key) return list[i];
    return null;
  }
  function noteCount(key, note, diff) {
    var s = songInfo(key);
    if (!s || !s.counts) return 0;
    var c = s.counts[note] || s.counts.melody || {};
    return c[diff] || c.normal || 0;
  }
  function bestOnSong(u, key) {
    var best = null;
    (u.scores || []).forEach(function (s) {
      if (s.song !== key) return;
      if (!best || s.score > best.score) best = s;
    });
    return best;
  }
  /* ------------------------------------------------------------- season ---
     Four-month seasons (Jan–Apr, May–Aug, Sep–Dec).  Seasonal RP starts again
     the first time an account is seen inside a new season id. */
  function seasonAt(ts) {
    var d = new Date(ts || Date.now());
    var y = d.getFullYear(), m = d.getMonth();            /* 0-11 */
    var idx = Math.floor(m / 4) + 1;                      /* 1..3 */
    var startM = (idx - 1) * 4;
    var start = new Date(y, startM, 1, 0, 0, 0, 0).getTime();
    var end = new Date(y, startM + 4, 1, 0, 0, 0, 0).getTime();
    var label = idx === 1 ? '1–4월' : idx === 2 ? '5–8월' : '9–12월';
    return {
      id: y + '-S' + idx, name: 'SEASON ' + y + '-S' + idx, label: y + '년 ' + label,
      start: Math.floor(start / 1000), end: Math.floor(end / 1000),
      daysLeft: Math.max(0, Math.ceil((end - Date.now()) / 86400000))
    };
  }
  function ensureSeason() {
    load();
    var s = seasonAt();
    var dirty = false;
    db.users.forEach(function (u) {
      if (u.season !== s.id) { u.season = s.id; u.seasonBase = u.rp || 0; dirty = true; }
    });
    if (dirty) save();
    return s;
  }
  function seasonRp(u) {
    if (!u) return 0;
    return Math.max(0, (u.rp || 0) - (u.seasonBase || 0));
  }

  function bestScore(u) {
    var m = 0;
    (u.scores || []).forEach(function (s) { if (s.score > m) m = s.score; });
    return m;
  }

  /* a rival's result on one song: fixed by song key + name, so it never
     changes between screens or app launches */
  function rivalSong(r, key) {
    var n = noteCount(key, 'melody', r.diff);
    var rng = mulberry32(fnv(key + '|' + r.id));
    var base = n ? n * 360 * (DIFF_MULT[r.diff] || 1) : 62000;
    var score = Math.round(base * (r.skill * 0.86 + rng() * 0.16));
    var acc = round1(86 + r.skill * 12 - rng() * 2.4);
    return {
      nickname: r.name,
      score: score,
      acc: acc,
      grade: gradeOf(acc),
      diff: r.diff,
      note: 'melody',
      combo: Math.round((n || 120) * (0.82 + rng() * 0.18)),
      at: 1760000000 - Math.round(rng() * 900000)
    };
  }

  /* ------------------------------------------------------------- accounts */
  /* 공지: 관리자 APK가 발행한 admin_events(kind='notice')를 서버에서 먼저 읽고,
     서버에 닿지 않으면 이 기기의 값으로 답한다. */
  function sbNotices() {
    return sbRest('admin_events?select=id,kind,title,body,created_at&active=eq.true&kind=eq.notice&order=created_at.desc&limit=5')
      .then(function (r) { return (r.ok && Array.isArray(r.data)) ? r.data : null; })
      .catch(function () { return null; });
  }
  function apiLoad() {
    return withFallback(function () {
      return sbNotices().then(function (rows) {
        if (rows === null) return null;
        return [200, {
          ok: true,
          announcements: rows.map(function (n) {
            var head = String(n.title || '').trim();
            var tail = String(n.body || '').trim();
            return { id: n.id, text: tail && tail !== head ? head + ' · ' + tail : head, at: sbTime(n.created_at) };
          }),
          has_users: db.users.length > 0,
          server: today(),
          live: true
        }];
      });
    }, function () {
      return [200, {
        ok: true,
        announcements: [],
        has_users: db.users.length > 0,
        server: today()
      }];
    });
  }

  function apiRegister(body) {
    var nick = cleanNick(body && body.nickname);
    var pin = String(body && body.pin != null ? body.pin : '');
    if (!nick) return [400, { ok: false, error: 'bad_nickname' }];
    if (!/^\d{4}$/.test(pin)) return [400, { ok: false, error: 'bad_pin' }];
    if (findByNick(nick)) return [409, { ok: false, error: 'nickname_taken' }];
    var u = {
      id: db.nextUid++, nickname: nick, nickKey: nickKey(nick),
      salt: fnv(now() + ':' + Math.random()).toString(36), pinHash: '',
      gems: 200, rp: 0, plays: 0, created: now(), seen: now(),
      settings: null, best: null, progress: null, scores: []
    };
    u.pinHash = hashPin(u.salt, pin);
    db.users.push(u);
    var token = newSession(u.id);
    save();
    return [200, { ok: true, token: token, user: userPublic(u), state: userState(u) }];
  }

  function apiLogin(body) {
    var nick = cleanNick(body && body.nickname);
    var pin = String(body && body.pin != null ? body.pin : '');
    if (!nick || !/^\d{4}$/.test(pin)) return [400, { ok: false, error: 'bad_login' }];
    var u = findByNick(nick);
    if (!u || u.pinHash !== hashPin(u.salt, pin)) return [401, { ok: false, error: 'bad_login' }];
    u.seen = now();
    var token = newSession(u.id);
    save();
    return [200, { ok: true, token: token, user: userPublic(u), state: userState(u) }];
  }

  function apiMe(headers) {
    var u = sessionUser(headers);
    if (!u) return [401, { ok: false, error: 'no_session' }];
    return [200, { ok: true, user: userPublic(u), state: userState(u) }];
  }

  function apiSave(body, headers) {
    var u = sessionUser(headers);
    if (!u) return [401, { ok: false, error: 'no_session' }];
    body = body || {};
    var touched = false;
    if (body.settings !== undefined && body.settings !== null) { u.settings = body.settings; touched = true; }
    if (body.best !== undefined && body.best !== null) {
      if (tooBig(body.best)) return [413, { ok: false, error: 'too_large' }];
      u.best = body.best; touched = true;
    }
    if (body.progress !== undefined && body.progress !== null) {
      if (tooBig(body.progress)) return [413, { ok: false, error: 'too_large' }];
      u.progress = body.progress; touched = true;
      var p = (body.progress && typeof body.progress === 'object') ? body.progress : {};
      if (typeof p.gems === 'number' && isFinite(p.gems)) u.gems = Math.max(0, Math.min(Math.round(p.gems), 10000000));
      if (typeof p.rp === 'number' && isFinite(p.rp)) u.rp = Math.max(0, Math.min(Math.round(p.rp), 1000000));
    }
    u.seen = now();
    if (touched) save();
    return [200, { ok: true, user: userPublic(u) }];
  }

  /* 서버 랭킹 표(player_scores)에 개인 최고 기록을 올린다(같은 곡·모드·난이도는
     더 높은 점수만 남긴다). 실패는 게임 진행을 막지 않는다. */
  function sbScoreRow(u, body) {
    body = body || {};
    return {
      user_id: sbUid(u),
      nickname: String(u.nickname || '').slice(0, 24),
      song_id: String(body.song || body.song_id || '').slice(0, 80),
      mode: String(body.mode || 'solo').slice(0, 20),
      diff: String(body.diff || 'normal').slice(0, 16),
      score: Math.max(0, Math.min(Math.round(Number(body.score) || 0), 10000000)),
      acc: round1(Number(body.acc) || 0),
      grade: String(body.grade || 'F').slice(0, 4),
      updated_at: new Date().toISOString()
    };
  }
  function sbScoreUpsert(u, body) {
    var row = sbScoreRow(u, body);
    if (!row.song_id) return Promise.resolve(false);
    /* 이미 서버에 더 높은 기록이 있으면 덮어쓰지 않는다(업서트는 값을 그대로 넣기 때문에). */
    var probe = 'player_scores?select=score&user_id=eq.' + sbEnc(row.user_id) +
      '&song_id=eq.' + sbEnc(row.song_id) + '&mode=eq.' + sbEnc(row.mode) + '&diff=eq.' + sbEnc(row.diff);
    return sbRest(probe).then(function (r) {
      if (r.ok && Array.isArray(r.data) && r.data.length && (Number(r.data[0].score) || 0) >= row.score) {
        return true;
      }
      return sbRest('player_scores?on_conflict=user_id,song_id,mode,diff', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: row
      }).then(function (x) { return x.ok; });
    }).catch(function () { return false; });
  }

  function apiScore(body, headers, isFinish) {
    var u = sessionUser(headers);
    if (!u) return [401, { ok: false, error: 'no_session' }];
    body = body || {};
    var value = Math.round(Number(body.score) || 0);
    value = Math.max(0, Math.min(value, 10000000));
    u.scores.push({
      song: String(body.song || '').slice(0, 60),
      title: String(body.title || '').slice(0, 80),
      note: String(body.note || '').slice(0, 10),
      diff: String(body.diff || '').slice(0, 12),
      score: value,
      combo: Math.round(Number(body.combo) || 0),
      acc: round1(Number(body.acc) || 0),
      grade: String(body.grade || 'F').slice(0, 4),
      mode: String(body.mode || 'solo').slice(0, 12),
      at: now()
    });
    if (u.scores.length > 600) u.scores = u.scores.slice(-600);
    u.plays += 1;
    u.seen = now();
    save();
    var local = [200, { ok: true }];
    return withFallback(function () {
      return sbScoreUpsert(u, body).then(function (ok) { return ok ? local : null; });
    }, function () { return local; });
  }

  /* ------------------------------------------ rankings (live + local) ---- */
  /* 서버 top 기록을 한 사람당 하나로 줄여 25줄까지 돌려준다. */
  function sbTopScores() {
    return sbRest('player_scores?select=user_id,nickname,score,updated_at&order=score.desc&limit=120')
      .then(function (r) {
        if (!r.ok || !Array.isArray(r.data) || !r.data.length) return null;
        var seen = {}, rows = [];
        r.data.forEach(function (s) {
          var key = String(s.user_id || '');
          if (!key || seen[key]) return;
          seen[key] = 1;
          rows.push({
            id: /^\d+$/.test(key) ? Number(key) : key,
            uid: key,
            nickname: String(s.nickname || '플레이어'),
            rp: 0, tier: '',
            score: Number(s.score) || 0,
            games: 1, song: '', live: true
          });
        });
        return rows.slice(0, 25);
      })
      .catch(function () { return null; });
  }

  function localLeaderboard(q) {
    var by = queryParam(q, 'by') === 'score' ? 'score' : 'rp';
    var season = ensureSeason();
    var rows = [];
    /* only this device's real accounts — AI rivals never enter a ranking */
    db.users.forEach(function (u) {
      var best = bestScore(u);
      if (by === 'score' && !best) return;
      var srp = seasonRp(u);
      rows.push({
        id: u.id, nickname: u.nickname, rp: srp, tier: tierOf(srp),
        score: best, games: by === 'score' ? u.scores.length : u.plays, song: ''
      });
    });
    rows.sort(function (a, b) {
      if (by === 'score') return (b.score - a.score) || (b.games - a.games);
      return (b.rp - a.rp) || (b.games - a.games);
    });
    return [200, { ok: true, season: season, rows: rows.slice(0, 25) }];
  }

  function apiLeaderboard(q) {
    var by = queryParam(q, 'by') === 'score' ? 'score' : 'rp';
    /* RP 순위는 이 휴대폰 계정에만 있는 값이라 서버에 없다.
       점수 순위만 실제 플레이어 기록(player_scores)으로 계산한다. */
    if (by !== 'score') return localLeaderboard(q);
    return withFallback(function () {
      return sbTopScores().then(function (rows) {
        if (rows === null) return null;
        /* 내 기기 기록 중 서버에 아직 안 올라간 것이 있으면 같이 보여준다 */
        var have = {};
        rows.forEach(function (r) { have[r.uid] = 1; });
        db.users.forEach(function (u) {
          if (have[String(u.id)]) return;
          var best = bestScore(u);
          if (!best) return;
          rows.push({ id: u.id, uid: String(u.id), nickname: u.nickname, rp: u.rp, tier: tierOf(u.rp), score: best, games: u.scores.length, song: '', mine: true });
        });
        rows.sort(function (a, b) { return (b.score - a.score) || (b.games - a.games); });
        return [200, { ok: true, live: true, season: seasonAt(), rows: rows.slice(0, 25) }];
      });
    }, function () { return localLeaderboard(q); });
  }

  function localSongLeaderboard(key) {
    var rows = [];
    var season = ensureSeason();
    var since = season.start;   /* seasonal: only runs from this season count */
    db.users.forEach(function (u) {
      var b = bestOnSongSince(u, key, since);
      if (!b) return;
      rows.push({
        nickname: u.nickname, score: b.score, acc: round1(b.acc), grade: b.grade,
        diff: b.diff, note: b.note, combo: b.combo, at: b.at, mine: true
      });
    });
    rows.sort(function (a, b) { return (b.score - a.score) || (a.at - b.at); });
    var info = songInfo(key);
    var title = info ? info.title : '';
    if (!title) {
      for (var i = 0; i < db.users.length && !title; i++) {
        var arr = db.users[i].scores || [];
        for (var j = 0; j < arr.length; j++) if (arr[j].song === key && arr[j].title) { title = arr[j].title; break; }
      }
    }
    return [200, { ok: true, season: season, song: key, title: title, total: rows.length, rows: rows.slice(0, 25) }];
  }

  function bestOnSongSince(u, key, since) {
    var arr = (u && u.scores) || [];
    var best = null;
    for (var i = 0; i < arr.length; i++) {
      var s = arr[i];
      if (s.song !== key) continue;
      if (since && (s.at || 0) < since) continue;
      if (!best || s.score > best.score) best = s;
    }
    return best;
  }

  function apiSongLeaderboard(rawKey, headers) {
    var key = String(rawKey || '');
    var u = sessionUser(headers);
    var myUid = sbUid(u);
    if (!key) return [400, { ok: false, error: 'bad_song' }];
    return withFallback(function () {
      return sbRest('player_scores?select=user_id,nickname,score,acc,grade,diff,mode,updated_at' +
        '&song_id=eq.' + sbEnc(key) + '&order=score.desc&limit=25')
        .then(function (r) {
          if (!r.ok || !Array.isArray(r.data) || !r.data.length) return null;
          var rows = r.data.map(function (s) {
            return {
              nickname: String(s.nickname || '플레이어'),
              score: Number(s.score) || 0,
              acc: round1(Number(s.acc) || 0),
              grade: String(s.grade || 'F'),
              diff: String(s.diff || ''),
              note: String(s.mode || ''),
              combo: 0,
              at: sbAt(s.updated_at),
              mine: !!myUid && myUid === String(s.user_id)
            };
          });
          var info = songInfo(key);
          return [200, { ok: true, live: true, season: seasonAt(), song: key, title: info ? info.title : '', total: rows.length, rows: rows }];
        });
    }, function () { return localSongLeaderboard(key); });
  }

  /* --------------------------------------------------------- shared songs */
  function sharedSong(rec, uid) {
    return {
      id: rec.id, title: rec.title, style: rec.style, bpm: rec.bpm, bars: rec.bars,
      seed: rec.seed, lyrics: rec.lyrics || '', dur: rec.dur, by: rec.nickname,
      mine: rec.userId != null && rec.userId === uid
    };
  }
  function apiCustomSongsList(headers) {
    var u = sessionUser(headers);
    var uid = u ? u.id : null;
    var list = db.custom.slice().sort(function (a, b) { return b.id - a.id; }).slice(0, 40);
    return [200, { ok: true, songs: list.map(function (r) { return sharedSong(r, uid); }) }];
  }
  function apiCustomSongsAdd(body, headers) {
    var u = sessionUser(headers);
    if (!u) return [401, { ok: false, error: 'no_session' }];
    body = body || {};
    var title = String(body.title || '').trim().slice(0, 40);
    var style = String(body.style || '').trim().toLowerCase();
    var seed = String(body.seed || '').trim();
    var lyrics = String(body.lyrics || '').slice(0, 2000);
    if (!title) return [400, { ok: false, error: 'bad_title' }];
    if (STYLES.indexOf(style) < 0) return [400, { ok: false, error: 'bad_style' }];
    if (!/^[A-Za-z0-9_\-]{4,40}$/.test(seed)) return [400, { ok: false, error: 'bad_seed' }];
    var bpm = Number(body.bpm) || 120;
    var bars = parseInt(body.bars, 10) || 16;
    var dur = Number(body.dur) || 0;
    bpm = Math.max(50, Math.min(bpm, 200));
    bars = Math.max(4, Math.min(bars, 64));
    dur = Math.max(4, Math.min(dur, 300));
    var rec = {
      id: db.nextSongId++, userId: u.id, nickname: u.nickname, title: title, style: style,
      bpm: bpm, bars: bars, seed: seed, lyrics: lyrics, dur: dur, at: now()
    };
    db.custom.push(rec);
    if (db.custom.length > 400) db.custom = db.custom.slice(-400);
    save();
    return [200, { ok: true, song: sharedSong(rec, u.id) }];
  }
  function apiCustomSongsDelete(id, headers) {
    var u = sessionUser(headers);
    if (!u) return [401, { ok: false, error: 'no_session' }];
    db.custom = db.custom.filter(function (r) { return !(r.id === id && r.userId === u.id); });
    save();
    return [200, { ok: true }];
  }

  /* ----------------------------------------------------------------- rooms */
  function purgeRooms() {
    var cut = now() - ROOM_TTL;
    var before = db.rooms.length;
    db.rooms = db.rooms.filter(function (r) { return r.updated >= cut; });
    return db.rooms.length !== before;
  }
  function findRoom(code) {
    code = String(code || '').toUpperCase();
    for (var i = 0; i < db.rooms.length; i++) if (db.rooms[i].code === code) return db.rooms[i];
    return null;
  }
  function newRoomCode() {
    for (var tries = 0; tries < 60; tries++) {
      var code = '';
      for (var i = 0; i < 6; i++) code += ROOM_CHARS.charAt(Math.floor(Math.random() * ROOM_CHARS.length));
      if (!findRoom(code)) return code;
    }
    return 'ROOM' + String(now()).slice(-2);
  }
  function roomMember(uid) {
    return { userId: uid, nickname: '', team: 0, score: 0, acc: 0, combo: 0, bot: false, ready: true, finished: false, seen: now() };
  }
  function roomPayload(room, uid) {
    var members = room.members.slice().sort(function (a, b) {
      var ab = a.bot ? 1 : 0, bb = b.bot ? 1 : 0;
      if (ab !== bb) return ab - bb;
      if (a.team !== b.team) return a.team - b.team;
      return a.nickname < b.nickname ? -1 : a.nickname > b.nickname ? 1 : 0;
    }).map(function (m) {
      return {
        nickname: m.nickname, team: m.team, score: m.score, acc: m.acc, combo: m.combo,
        bot: !!m.bot, ready: !!m.ready,
        me: m.userId != null && m.userId === uid,
        host: m.userId != null && m.userId === room.hostId
      };
    });
    var a = 0, b = 0;
    members.forEach(function (m) { if (m.team === 0) a += m.score || 0; else b += m.score || 0; });
    return {
      code: room.code, mode: room.mode, items: !!room.items, song: room.song || '', diff: room.diff || 'normal',
      note: room.note || 'melody', status: room.status, host: room.hostId === uid,
      members: members, cap: CAP[room.mode] || 2, teamScore: [a, b], teamTotal: a + b
    };
  }
  function humanCount(room) {
    var n = 0;
    room.members.forEach(function (m) { if (!m.bot) n++; });
    return n;
  }

  function apiRoomCreate(body, headers) {
    var u = sessionUser(headers);
    if (!u) return [401, { ok: false, error: 'no_session' }];
    if (purgeRooms()) save();
    var mode = (body && CAP[body.mode]) ? body.mode : 'friendly';
    var room = {
      code: newRoomCode(), hostId: u.id, mode: mode, items: !!(body && body.items), song: '', diff: 'normal', note: 'melody',
      status: 'idle', created: now(), updated: now(), members: []
    };
    var m = roomMember(u.id);
    m.nickname = u.nickname;
    room.members.push(m);
    db.rooms.push(room);
    save();
    return [200, { ok: true, room: roomPayload(room, u.id) }];
  }

  function apiRoomJoin(body, headers) {
    var u = sessionUser(headers);
    if (!u) return [401, { ok: false, error: 'no_session' }];
    if (purgeRooms()) save();
    var room = findRoom(body && body.code);
    if (!room) return [404, { ok: false, error: 'no_room' }];
    var mine = null;
    room.members.forEach(function (m) { if (!m.bot && m.userId === u.id) mine = m; });
    if (!mine) {
      if (room.members.length >= (CAP[room.mode] || 2)) return [409, { ok: false, error: 'full' }];
      var m = roomMember(u.id);
      m.nickname = u.nickname;
      m.team = room.members.length % 2;
      room.members.push(m);
      room.updated = now();
      save();
    }
    return [200, { ok: true, room: roomPayload(room, u.id) }];
  }

  function apiRoomState(code, headers) {
    var u = sessionUser(headers);
    if (purgeRooms()) save();
    var room = findRoom(code);
    if (!room) return [404, { ok: false, error: 'no_room' }];
    return [200, { ok: true, room: roomPayload(room, u ? u.id : null) }];
  }

  function hostCheck(room, u) {
    if (!room) return [404, { ok: false, error: 'no_room' }];
    if (room.hostId !== u.id) return [403, { ok: false, error: 'not_host' }];
    return null;
  }

  function apiRoomSelect(body, headers) {
    var u = sessionUser(headers);
    if (!u) return [401, { ok: false, error: 'no_session' }];
    var room = findRoom(body && body.code);
    var err = hostCheck(room, u);
    if (err) return err;
    var diff = ['easy', 'normal', 'difficult', 'crazy'].indexOf(body.diff) >= 0 ? body.diff : 'normal';
    var note = ['melody', 'lyric'].indexOf(body.note) >= 0 ? body.note : 'melody';
    room.song = String(body.song || '').slice(0, 60);
    room.diff = diff;
    room.note = note;
    room.status = 'idle';
    room.updated = now();
    room.members.forEach(function (m) { m.score = 0; m.acc = 0; m.combo = 0; m.finished = false; });
    save();
    return [200, { ok: true, room: roomPayload(room, u.id) }];
  }

  function apiRoomBots(body, headers) {
    var u = sessionUser(headers);
    if (!u) return [401, { ok: false, error: 'no_session' }];
    var room = findRoom(body && body.code);
    var err = hostCheck(room, u);
    if (err) return err;
    var cap = CAP[room.mode] || 2;
    var i = 0;
    while (room.members.length < cap && i < BOT_NAMES.length) {
      var nm = BOT_NAMES[i] + '봇';
      var taken = false;
      room.members.forEach(function (m) { if (m.nickname === nm) taken = true; });
      if (!taken) {
        var bm = roomMember(null);
        bm.nickname = nm;
        bm.team = room.members.length % 2;
        bm.bot = true;
        bm.ready = true;
        room.members.push(bm);
      }
      i++;
    }
    room.updated = now();
    save();
    return [200, { ok: true, room: roomPayload(room, u.id) }];
  }

  function apiRoomStart(body, headers) {
    var u = sessionUser(headers);
    if (!u) return [401, { ok: false, error: 'no_session' }];
    var room = findRoom(body && body.code);
    var err = hostCheck(room, u);
    if (err) return err;
    if (!room.song) return [400, { ok: false, error: 'no_song' }];
    room.status = 'playing';
    room.updated = now();
    room.members.forEach(function (m) {
      if (!m.bot) { m.score = 0; m.acc = 0; m.combo = 0; m.finished = false; return; }
      /* a bot's result is fixed by room code + its name, so a replay of the
         same room gives the same rivals a fair, repeatable score */
      var rng = mulberry32(fnv(room.code + '|' + m.nickname));
      m.score = Math.round(120000 * (0.45 + rng() * 0.5));
      m.acc = round1(80 + rng() * 19);
      m.combo = Math.round(40 + rng() * 120);
      m.finished = true;
    });
    save();
    return [200, { ok: true, room: roomPayload(room, u.id) }];
  }

  function apiRoomScore(body, headers) {
    var u = sessionUser(headers);
    if (!u) return [401, { ok: false, error: 'no_session' }];
    var room = findRoom(body && body.code);
    if (!room) return [404, { ok: false, error: 'no_room' }];
    room.members.forEach(function (m) {
      if (m.bot || m.userId !== u.id) return;
      m.score = Math.max(0, Math.round(Number(body.score) || 0));
      m.acc = round1(Number(body.acc) || 0);
      m.combo = Math.max(0, Math.round(Number(body.combo) || 0));
      m.finished = true;
      m.seen = now();
    });
    room.updated = now();
    var pending = 0;
    room.members.forEach(function (m) { if (!m.bot && !m.finished) pending++; });
    if (!pending) room.status = 'done';
    save();
    return [200, { ok: true, room: roomPayload(room, u.id) }];
  }

  function apiRoomLeave(body, headers) {
    var u = sessionUser(headers);
    if (!u) return [401, { ok: false, error: 'no_session' }];
    var room = findRoom(body && body.code);
    if (!room) return [200, { ok: true }];
    room.members = room.members.filter(function (m) { return m.bot || m.userId !== u.id; });
    var humans = room.members.filter(function (m) { return !m.bot; });
    if (!humans.length) {
      db.rooms = db.rooms.filter(function (r) { return r !== room; });
    } else {
      if (room.hostId === u.id) {
        humans.sort(function (a, b) { return (a.seen || 0) - (b.seen || 0); });
        room.hostId = humans[0].userId;
      }
      room.updated = now();
    }
    save();
    return [200, { ok: true }];
  }

  /* ------------------------------------------------------- live events ---- */
  /* v7: the admin app is a server feature, so the offline build ships one
     permanent welcome event and keeps claims per local profile. */
  function ensureEvents() {
    if (!Array.isArray(db.events) || !db.events.length) {
      db.events = [{
        id: 1,
        title: 'Uvimmuwan beat v7 오픈 기념',
        body: '10명의 캐릭터와 12곡의 오리지널 피아노, STAGE 11 FINAL까지!\n오프라인 앱에서도 보상을 받아가세요.',
        reward_gems: 300, reward_item: '', starts: 0, ends: 0, active: 1, created: now()
      }];
      save();
    }
  }
  function eventJson(e, claimed) {
    return { id: e.id, title: e.title, body: e.body || '', reward_gems: e.reward_gems || 0,
             reward_item: e.reward_item || '', period: '상시 진행', starts: e.starts || 0,
             ends: e.ends || 0, claimed: !!claimed };
  }
  function localEvents(u) {
    var out = [];
    db.events.forEach(function (e) {
      if (!e.active) return;
      var claimed = !!(u && u.claims && u.claims[e.id]);
      out.push(eventJson(e, claimed));
    });
    return out;
  }
  /* 관리자 APK가 올린 이벤트(admin_events, kind='event') */
  function sbEvents() {
    return sbRest('admin_events?select=id,kind,title,body,gems,tokens,active,created_at&active=eq.true&kind=eq.event&order=created_at.desc&limit=20')
      .then(function (r) { return (r.ok && Array.isArray(r.data)) ? r.data : null; })
      .catch(function () { return null; });
  }
  function apiEvents(headers) {
    load(); ensureEvents();
    var u = sessionUser(headers);
    return withFallback(function () {
      return sbEvents().then(function (rows) {
        if (rows === null) return null;
        var out = localEvents(u);
        rows.forEach(function (e) {
          if (!e.id) return;
          var claimed = !!(u && u.claims && u.claims[String(e.id)]);
          out.push({
            id: String(e.id), title: String(e.title || '이벤트'), body: String(e.body || ''),
            reward_gems: Number(e.gems) || 0, reward_item: '', period: '상시 진행',
            starts: 0, ends: 0, claimed: claimed, live: true
          });
        });
        return [200, { ok: true, offline: false, live: true, server: 'supabase', events: out }];
      });
    }, function () {
      return [200, { ok: true, events: localEvents(u), offline: true }];
    });
  }

  /* 보상 지급: 이 기기의 계정(progress/localStorage)에 보석·아이템을 더하고
     받은 이벤트 id를 계정별로 기록해 두 번 받지 못하게 한다. */
  function applyClaim(u, ev) {
    var eid = String(ev.id);
    if (!u.claims) u.claims = {};
    if (u.claims[eid]) return false;
    u.claims[eid] = now();
    var p = (u.progress && typeof u.progress === 'object') ? u.progress : {};
    var pg = typeof p.gems === 'number' ? p.gems : (typeof u.gems === 'number' ? u.gems : 0);
    pg = Math.max(0, Math.min(Math.round(pg) + (Number(ev.reward_gems) || 0), 10000000));
    p.gems = pg;
    u.progress = p;
    u.gems = pg;
    if (ev.reward_item) {
      p.items = (p.items && typeof p.items === 'object') ? p.items : {};
      p.items[ev.reward_item] = (parseInt(p.items[ev.reward_item], 10) || 0) + 1;
    }
    save();
    return true;
  }

  function apiEventClaim(body, headers) {
    load(); ensureEvents();
    var u = sessionUser(headers);
    if (!u) return [401, { ok: false, error: 'no_session' }];
    var raw = (body && body.id != null) ? String(body.id) : '';
    if (!raw) return [404, { ok: false, error: 'no_event' }];
    var ev = null;
    db.events.forEach(function (e) { if (String(e.id) === raw && e.active) ev = e; });
    if (ev) {
      if (!applyClaim(u, ev)) return [409, { ok: false, error: 'already' }];
      return [200, { ok: true, user: userPublic(u), progress: u.progress, event: eventJson(ev, true) }];
    }
    /* 서버 이벤트 수령 */
    return withFallback(function () {
      return sbRest('admin_events?select=id,title,body,gems,tokens,active&id=eq.' + sbEnc(raw) + '&active=eq.true')
        .then(function (r) {
          if (!r.ok || !Array.isArray(r.data)) return null;
          var row = r.data[0];
          if (!row) return [404, { ok: false, error: 'no_event' }];
          var live = { id: String(row.id), title: String(row.title || '이벤트'), body: String(row.body || ''),
                       reward_gems: Number(row.gems) || 0, reward_item: '', starts: 0, ends: 0 };
          if (!applyClaim(u, live)) {
            return [409, { ok: false, error: 'already', user: userPublic(u), progress: u.progress }];
          }
          return [200, { ok: true, live: true, user: userPublic(u), progress: u.progress, event: eventJson(live, true) }];
        });
    }, function () {
      return [404, { ok: false, error: 'no_event' }];
    });
  }

  /* ------------------------------------------------- awakening tokens ---- */
  function isoWeek() {
    var d = new Date();
    var t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    var day = t.getUTCDay() || 7;
    t.setUTCDate(t.getUTCDate() + 4 - day);
    var y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
    var w = Math.ceil(((t - y0) / 86400000 + 1) / 7);
    return t.getUTCFullYear() + '-W' + (w < 10 ? '0' : '') + w;
  }
  function tokenState(u) {
    var week = isoWeek();
    var p = (u.progress && typeof u.progress === 'object') ? u.progress : {};
    var v7 = (p.v7 && typeof p.v7 === 'object') ? p.v7 : {};
    var tokens = typeof v7.tokens === 'number' ? v7.tokens
      : (typeof u.tokens === 'number' ? u.tokens : 0);
    if (typeof u.tokens !== 'number' || u.tokens < tokens) u.tokens = tokens;
    if (u.tokenWeek !== week) { u.tokenWeek = week; u.tokenBought = 0; }
    if (!u.tokenBought) u.tokenBought = 0;
    return { week: week, bought: u.tokenBought, tokens: tokens };
  }
  function apiTokensInfo(headers) {
    var u = sessionUser(headers);
    if (!u) return [401, { ok: false, error: 'no_session' }];
    var t = tokenState(u);
    save();
    return [200, { ok: true, week: t.week, bought: t.bought, left: Math.max(0, 3 - t.bought),
                   tokens: t.tokens, pack: 100, price: 10 }];
  }
  function apiTokensBuy(headers) {
    var u = sessionUser(headers);
    if (!u) return [401, { ok: false, error: 'no_session' }];
    var t = tokenState(u);
    if (t.bought >= 3) return [200, { ok: false, error: 'limit', week: t.week, bought: t.bought }];
    var gems = typeof u.gems === 'number' ? u.gems : 0;
    if (gems < 10) return [200, { ok: false, error: 'gems', week: t.week, bought: t.bought }];
    u.gems = gems - 10;
    u.tokens = Math.max(t.tokens, u.tokens || 0) + 100;
    u.tokenBought = t.bought + 1;
    var p = (u.progress && typeof u.progress === 'object') ? u.progress : {};
    p.gems = u.gems;
    var v7 = (p.v7 && typeof p.v7 === 'object') ? p.v7 : {};
    v7.tokens = u.tokens;
    p.v7 = v7;
    u.progress = p;
    save();
    return [200, { ok: true, week: t.week, bought: u.tokenBought, left: Math.max(0, 2 - t.bought),
                   tokens: u.tokens, user: userPublic(u), progress: p }];
  }

  /* ------------------------------------------------------------- chat ---- */
  var CHAT_CHAR = ['haru', 'mio', 'zero', 'yuri', 'kai', 'byeol', 'noa', 'sera', 'ren', 'arin'];
  var CHAT_LINES = ['ㅋㅋ 좋다!', '나도 그 곡 좋아해', '이번 판은 내가 이길게', '콤보 몇까지 갔어?',
    '각성했어? 나도 모으는 중', '리듬 감 좋은데?', '한 판 더 하자', '오늘 보스 깼다!',
    'NEON GALAXY 어려워 ㅠㅠ', '같이 방 만들래?'];

  /* ------------------------------------------------ chat · supabase ------ */
  /* chat_rooms = 방 목록, chat_messages = 메시지. 방 코드가 없으면 전체 로비로
     보고 'LOBBY' 방에 모은다. */
  function sbChatList(room, after, u) {
    var code = sbRoomKey(room);
    var uid = sbUid(u);
    var base = 'chat_messages?select=id,room_code,user_id,nickname,char_id,message,created_at' +
      '&room_code=eq.' + sbEnc(code) + '&limit=60';
    var path = base + (after ? '&id=gt.' + Math.round(after) + '&order=id.asc' : '&order=id.desc');
    return sbRest(path).then(function (r) {
      if (!r.ok || !Array.isArray(r.data)) return null;
      var rows = r.data.slice();
      if (!after) rows.reverse();
      return [200, {
        ok: true, offline: false, live: true, server: 'supabase', room: String(room || ''),
        messages: rows.map(function (m) {
          return {
            id: Number(m.id) || 0, nickname: String(m.nickname || ''), char_id: String(m.char_id || ''),
            message: String(m.message || ''), at: sbAt(m.created_at),
            mine: !!uid && String(m.user_id) === uid
          };
        })
      }];
    }).catch(function () { return null; });
  }

  function sbChatSend(u, room, charId, text) {
    var row = {
      room_code: sbRoomKey(room), user_id: sbUid(u), nickname: String(u.nickname || '').slice(0, 24),
      char_id: String(charId || 'siwoo').slice(0, 20), message: String(text).slice(0, 200)
    };
    return sbRest('chat_messages', {
      method: 'POST', headers: { Prefer: 'return=representation' }, body: row
    }).then(function (r) {
      if (!r.ok) return null;
      var m = Array.isArray(r.data) ? r.data[0] : null;
      if (!m) return null;
      return [200, {
        ok: true, offline: false, live: true, server: 'supabase', reply: null,
        message: { id: Number(m.id) || 0, nickname: String(m.nickname || ''), char_id: String(m.char_id || ''),
                   message: String(m.message || ''), at: sbAt(m.created_at), mine: true }
      }];
    }).catch(function () { return null; });
  }

  function sbRoomRow(r, uid) {
    return {
      code: r.code, title: r.title || '', created_at: sbAt(r.created_at),
      mine: !!uid && String(r.creator) === uid,
      last_at: 0, last_text: '', messages: 0, live: true
    };
  }
  function sbChatRoom(codeWanted, u) {
    var uid = sbUid(u);
    return sbRest('chat_rooms?select=code,title,creator,created_at&code=eq.' + sbEnc(codeWanted))
      .then(function (r) {
        if (!r.ok || !Array.isArray(r.data)) return null;
        var row = r.data[0] || null;
        if (row) {
          return [200, { ok: true, offline: false, live: true, server: 'supabase', exists: true, room: sbRoomRow(row, uid) }];
        }
        return [200, { ok: true, offline: false, live: true, server: 'supabase', exists: false, room: null }];
      }).catch(function () { return null; });
  }

  function sbChatRooms(u) {
    var uid = sbUid(u);
    if (!uid) return Promise.resolve([200, { ok: true, offline: false, live: true, server: 'supabase', rooms: [] }]);
    return sbRest('chat_rooms?select=code,title,creator,created_at&order=created_at.desc&limit=30')
      .then(function (r) {
        if (!r.ok || !Array.isArray(r.data)) return null;
        var rows = r.data.map(function (x) { return sbRoomRow(x, uid); });
        if (!rows.length) return [200, { ok: true, offline: false, live: true, server: 'supabase', rooms: [] }];
        var codes = rows.map(function (x) { return x.code; });
        return sbRest('chat_messages?select=room_code,message,created_at&order=id.desc&limit=200&room_code=in.(' +
          codes.map(sbEnc).join(',') + ')')
          .then(function (m) {
            var last = {};
            if (m.ok && Array.isArray(m.data)) {
              m.data.slice().reverse().forEach(function (msg) {
                last[msg.room_code] = { at: sbAt(msg.created_at), text: String(msg.message || '').slice(0, 60), n: (last[msg.room_code] ? last[msg.room_code].n : 0) + 1 };
              });
            }
            rows.forEach(function (row) {
              var l = last[row.code];
              if (l) { row.last_at = l.at; row.last_text = l.text; row.messages = l.n; }
            });
            rows.sort(function (a, b) { return (b.last_at - a.last_at) || (b.created_at - a.created_at); });
            return [200, { ok: true, offline: false, live: true, server: 'supabase', rooms: rows }];
          }).catch(function () {
            return [200, { ok: true, offline: false, live: true, server: 'supabase', rooms: rows }];
          });
      }).catch(function () { return null; });
  }

  function sbInsertRoom(u, code, title) {
    return sbRest('chat_rooms', {
      method: 'POST', headers: { Prefer: 'return=representation' },
      body: { code: code, title: String(title || (u.nickname + '의 방')).slice(0, 30), creator: sbUid(u) }
    });
  }

  function sbChatPost(u, body) {
    var wanted = String((body && body.code) || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    var title = String((body && body.title) || '').trim().slice(0, 30);
    if (wanted) {
      return sbChatRoom(wanted, u).then(function (found) {
        if (!found) return null;
        if (found[1].room) {
          found[1].created = false;
          return found;
        }
        if (!(body && body.create)) {
          return [200, { ok: false, offline: false, live: true, error: 'not_found' }];
        }
        return sbCreateRoom(u, wanted, title);
      }).catch(function () { return null; });
    }
    return sbCreateRoom(u, '', title);
  }

  function sbCreateRoom(u, code, title) {
    var tries = code ? 1 : 6;
    var uid = sbUid(u);
    function attempt(n) {
      var pick = code;
      if (!pick) {
        pick = '';
        for (var i = 0; i < 6; i++) pick += ROOM_CHARS.charAt(Math.floor(Math.random() * ROOM_CHARS.length));
      }
      return sbInsertRoom(u, pick, title).then(function (r) {
        if (r.ok) {
          var row = Array.isArray(r.data) ? r.data[0] : null;
          var room = row ? sbRoomRow(row, uid) : { code: pick, title: title || (u.nickname + '의 방'), created_at: Math.round(now() / 1000), mine: true, last_at: 0, last_text: '', messages: 0, live: true };
          return [200, { ok: true, offline: false, live: true, server: 'supabase', created: true, room: room }];
        }
        /* 409 = 이미 있는 코드 → 새 코드로 한 번 더 */
        if (r.status === 409 && !code && n < tries) return attempt(n + 1);
        return null;
      }).catch(function () { return null; });
    }
    return attempt(0);
  }

  function chatList(q, headers) {
    load();
    var room = queryParam(q, 'room') || '';
    var after = parseInt(queryParam(q, 'after') || '0', 10) || 0;
    var u = sessionUser(headers);
    return withFallback(function () { return sbChatList(room, after, u); }, function () {
      return localChatList(room, after, u);
    });
  }

  function localChatList(room, after, u) {
    if (!Array.isArray(db.chat)) db.chat = [];
    var rows = db.chat.filter(function (m) { return m.room === room && m.id > after; })
      .sort(function (a, b) { return a.id - b.id; }).slice(-60);
    return [200, { ok: true, offline: true, room: room, messages: rows.map(function (m) {
      return { id: m.id, nickname: m.nick, char_id: m.char, message: m.text, at: m.at, mine: !!(u && m.uid === u.id) };
    }) }];
  }

  function chatPush(uid, nick, charId, text, room, at) {
    if (!Array.isArray(db.chat)) db.chat = [];
    var id = (db.nextChatId = (db.nextChatId || 0) + 1);
    var m = { id: id, room: room, uid: uid, nick: nick, char: charId || '', text: text, at: at || now() };
    db.chat.push(m);
    if (db.chat.length > 400) db.chat = db.chat.slice(-400);
    return m;
  }

  function localChatSend(u, charId, text, room) {
    var m = chatPush(u.id, u.nickname, charId, text, room);
    /* v7.5: no AI ever talks in chat — only real players' messages are stored */
    save();
    return [200, { ok: true, offline: true,
      message: { id: m.id, nickname: m.nick, char_id: m.char, message: m.text, at: m.at, mine: true },
      reply: null }];
  }

  function apiChatSend(body, headers) {
    load();
    var u = sessionUser(headers);
    if (!u) return [401, { ok: false, error: 'no_session' }];
    var text = String((body && body.message) || '').trim().slice(0, 200);
    if (!text) return [400, { ok: false, error: 'empty' }];
    var room = String((body && body.room) || '').slice(0, 12);
    var charId = String((body && body.char_id) || '').slice(0, 20);
    return withFallback(function () {
      return sbChatSend(u, room, charId, text);
    }, function () {
      return localChatSend(u, charId, text, room);
    });
  }

  /* chat rooms (create / join / recent) — mirrors GET|POST api/chat/rooms */
  var ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  function chatRoomPublic(r, uid) {
    var last = null, count = 0;
    (db.chat || []).forEach(function (m) {
      if (m.room !== r.code) return;
      count++;
      if (!last || m.id > last.id) last = m;
    });
    return { code: r.code, title: r.title || '', created_at: Math.round(r.at), mine: r.creator === uid,
      last_at: last ? last.at : 0, last_text: last ? String(last.text).slice(0, 60) : '', messages: count };
  }

  function localChatRoomsList(q, u) {
    var code = (queryParam(q, 'code') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    if (code) {
      var hit = (db.chatRooms || []).filter(function (r) { return r.code === code; })[0];
      return [200, { ok: true, offline: true, exists: !!hit, room: hit ? chatRoomPublic(hit, u && u.id) : null }];
    }
    if (!u) return [200, { ok: true, offline: true, rooms: [] }];
    var rooms = (db.chatRooms || []).filter(function (r) {
      return (r.members || []).indexOf(u.id) >= 0;
    }).map(function (r) { return chatRoomPublic(r, u.id); })
      .sort(function (a, b) { return (b.last_at - a.last_at) || (b.created_at - a.created_at); });
    return [200, { ok: true, offline: true, rooms: rooms.slice(0, 30) }];
  }

  function chatRoomsList(q, headers) {
    load();
    var u = sessionUser(headers);
    var code = (queryParam(q, 'code') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    return withFallback(function () {
      return code ? sbChatRoom(code, u) : sbChatRooms(u);
    }, function () {
      return localChatRoomsList(q, u);
    });
  }

  function localChatRoomsPost(body, u) {
    var code = String((body && body.code) || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    var title = String((body && body.title) || '').trim().slice(0, 30);
    var r = null;
    if (code) {
      if (code.length < 4) return [400, { ok: false, error: 'bad_code' }];
      r = (db.chatRooms || []).filter(function (x) { return x.code === code; })[0] || null;
      if (r) {
        if (!Array.isArray(r.members)) r.members = [];
        if (r.members.indexOf(u.id) < 0) r.members.push(u.id);
        save();
        return [200, { ok: true, offline: true, created: false, room: chatRoomPublic(r, u.id) }];
      }
      if (!(body && body.create)) return [404, { ok: false, error: 'not_found' }];
    } else {
      code = '';
      for (var i = 0; i < 40; i++) {
        var pick = '';
        for (var j = 0; j < 6; j++) pick += ROOM_CHARS.charAt(Math.floor(Math.random() * ROOM_CHARS.length));
        if (!(db.chatRooms || []).some(function (x) { return x.code === pick; })) { code = pick; break; }
      }
      if (!code) return [500, { ok: false, error: 'no_code' }];
    }
    r = { code: code, title: title || (u.nickname + '의 방'), creator: u.id, at: now(), members: [u.id] };
    db.chatRooms.push(r);
    save();
    return [200, { ok: true, offline: true, created: true, room: chatRoomPublic(r, u.id) }];
  }

  function chatRoomsPost(body, headers) {
    load();
    var u = sessionUser(headers);
    if (!u) return [401, { ok: false, error: 'no_session' }];
    return withFallback(function () {
      return sbChatPost(u, body);
    }, function () {
      return localChatRoomsPost(body, u);
    });
  }

  /* ---------------------------------------------------------- sync codes -- */
  function fnv1a(str) {
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return ('0000000' + (h >>> 0).toString(16)).slice(-8);
  }
  function b64Json(b64) {
    try {
      var raw = atob(b64.replace(/-/g, '+').replace(/_/g, '/'));
      try { return JSON.parse(decodeURIComponent(escape(raw))); } catch (e) { return JSON.parse(raw); }
    } catch (e) { return null; }
  }
  function apiRedeem(body, headers) {
    load();
    var code = String((body && body.code) || '').trim();
    var parts = code.split('.');
    if (parts.length !== 3 || parts[0] !== 'UBM1') {
      return [200, { ok: false, error: 'offline', message: '오프라인 앱에서는 이 코드를 등록할 수 없어요' }];
    }
    if (fnv1a('UVM_SYNC_2026:' + parts[1]) !== parts[2].toLowerCase()) return [200, { ok: false, error: 'bad_code' }];
    var payload = b64Json(parts[1]);
    if (!payload || !payload.id) return [200, { ok: false, error: 'bad_code' }];
    var u = sessionUser(headers);
    if (!u) return [401, { ok: false, error: 'no_session' }];
    var p = (u.progress && typeof u.progress === 'object') ? u.progress : {};
    var v = (p.v7 && typeof p.v7 === 'object') ? p.v7 : (p.v7 = {});
    v.syncIds = v.syncIds || {};
    if (v.syncIds[payload.id]) return [409, { ok: false, error: 'used', message: '이미 사용한 연동 코드예요' }];
    v.syncIds[payload.id] = now();
    var gems = Math.max(0, parseInt(payload.gems || 0, 10) || 0);
    var tokens = Math.max(0, parseInt(payload.tokens || 0, 10) || 0);
    if (gems) {
      var cur = typeof p.gems === 'number' ? p.gems : (u.gems || 0);
      p.gems = Math.min(10000000, cur + gems);
      u.gems = p.gems;
    }
    if (tokens) v.tokens = (parseInt(v.tokens, 10) || 0) + tokens;
    var kind = String(payload.kind || '');
    var title = String(payload.title || (kind === 'notice' ? '공지' : '이벤트')).slice(0, 60);
    if (kind === 'event' || kind === 'notice') {
      v.syncEvents = v.syncEvents || [];
      v.syncEvents.unshift({ id: payload.id, title: title, body: String(payload.msg || payload.body || '').slice(0, 400),
        kind: kind, at: now(), gems: gems, tokens: tokens });
      if (v.syncEvents.length > 20) v.syncEvents = v.syncEvents.slice(0, 20);
    }
    u.progress = p;
    save();
    var msg = '「' + title + '」 연동 완료!' + (gems ? ' · 💎 +' + gems : '') + (tokens ? ' · 🔮 +' + tokens : '');
    return [200, { ok: true, offline: true, sync: true, message: msg, user: userPublic(u),
      progress: p, rewards: { gems: gems, tokens: tokens } }];
  }

  /* ------------------------------------------------------------- arena --- */
  /* ⚔️ U Beat 아레나 rooms. The whole room lives on this phone; the lobby
     header of every room is also mirrored to Supabase `chat_messages` with
     the `UBM_ARENA_<CODE>` room code so another device can join the same
     code while the app is online. */
  function arenaRooms() {
    if (!db.arenaRooms || typeof db.arenaRooms !== 'object') db.arenaRooms = {};
    return db.arenaRooms;
  }
  function arenaRoom(code) { return arenaRooms()[String(code || '').toUpperCase()] || null; }
  function arenaPublic(r, uid) {
    var members = (r.members || []).map(function (m) {
      var copy = {};
      Object.keys(m).forEach(function (k) { copy[k] = m[k]; });
      copy.me = !!(uid != null && m.uid === uid);
      return copy;
    });
    return { code: r.code, mode: 'arena', size: r.size, map: r.map, status: r.status,
      host: !!(uid != null && r.hostId === uid), members: members, state: r.state || {},
      cap: r.size * 2 };
  }
  function arenaCode() {
    var chars = ROOM_CHARS, out = '';
    for (var i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
    return out;
  }
  function arenaPurge() {
    var rooms = arenaRooms(), now2 = now();
    Object.keys(rooms).forEach(function (k) {
      if (now2 - (rooms[k].updated || 0) > 3 * 3600 * 1000) delete rooms[k];
    });
  }
  function sbPublishArena(r, u) {
    var uid = sbUid(u);
    return sbRest('chat_messages', {
      method: 'POST',
      headers: { 'Prefer': 'return=minimal' },
      body: { room_code: ('UBM_ARENA_' + r.code).slice(0, 32), user_id: uid,
        nickname: String((u && u.nickname) || '아레나').slice(0, 24), char_id: 'arena',
        message: JSON.stringify({ code: r.code, size: r.size, map: r.map,
          status: r.status, host: (r.members[0] && r.members[0].nickname) || '', members: r.members.length || 0 }).slice(0, 200) }
    });
  }
  function sbFindArena(code) {
    return sbRest('chat_messages?select=message,created_at&room_code=eq.UBM_ARENA_' +
      encodeURIComponent(code) + '&order=id.desc&limit=1').then(function (res) {
      if (!res || !res.ok || !Array.isArray(res.data) || !res.data.length) return null;
      try {
        var info = JSON.parse(res.data[0].message || '{}');
        if (!info || info.code !== code) return null;
        return info;
      } catch (e) { return null; }
    });
  }
  function arenaSbPush(code, row, u) {
    return sbRest('chat_messages', {
      method: 'POST', headers: { 'Prefer': 'return=minimal' },
      body: { room_code: ('UBM_ARENA_' + code).slice(0, 32), user_id: sbUid(u),
        nickname: String((u && u.nickname) || '아레나').slice(0, 24), char_id: 'arena',
        message: JSON.stringify(row).slice(0, 200) }
    });
  }
  function arenaSbRead(code) {
    var p = sbRest('chat_messages?select=nickname,message,created_at&room_code=eq.UBM_ARENA_' +
      encodeURIComponent(String(code || '').toUpperCase()) + '&order=id.desc&limit=40')
      .then(function (res) {
        if (!res || !res.ok || !Array.isArray(res.data)) return [];
        var out = [];
        res.data.forEach(function (r) {
          try { out.push({ nick: String(r.nickname || ''), at: Number(r.created_at) * 1000 || 0, body: JSON.parse(r.message || '{}') }); } catch (e) {}
        });
        return out;
      });
    return Promise.race([p, new Promise(function (res) { setTimeout(function () { res([]); }, 1600); })]);
  }

  function apiArenaCreate(body, headers) {
    var u = sessionUser(headers);
    if (!u) return [401, { ok: false, error: 'no_session' }];
    arenaPurge();
    var size = Math.max(1, Math.min(5, parseInt((body && (body.teamSize || body.size)) || 5, 10) || 5));
    var mapN = Math.max(1, Math.min(100, parseInt((body && body.map) || 1, 10) || 1));
    var code = arenaCode();
    while (arenaRoom(code)) code = arenaCode();
    var r = {
      code: code, size: size, map: mapN, hostId: u.id, status: 'lobby',
      members: [{ uid: u.id, name: u.nickname, nickname: u.nickname, team: 0, bot: 0,
        char: String((body && body.charId) || '').slice(0, 32), ready: 1 }],
      state: { players: {}, hits: [] }, created: now(), updated: now()
    };
    arenaRooms()[code] = r;
    save();
    try { sbPublishArena(r, u); } catch (e) {}
    return [200, { ok: true, room: arenaPublic(r, u.id) }];
  }
  function apiArenaJoin(body, headers) {
    var u = sessionUser(headers);
    if (!u) return [401, { ok: false, error: 'no_session' }];
    var code = String((body && body.code) || '').toUpperCase();
    var r = arenaRoom(code);
    if (!r) {
      /* another device may have created it — ask Supabase for the code */
      return sbFindArena(code).then(function (info) {
        if (!info) return [404, { ok: false, error: 'no_room' }];
        r = arenaRooms()[code] || { code: code, size: info.size || 5, map: info.map || 1,
          hostId: null, status: 'lobby', members: [], state: { players: {}, hits: [] },
          created: now(), updated: now() };
        arenaRooms()[code] = r;
        return joinMember(r, u, body);
      });
    }
    return joinMember(r, u, body);
  }
  function joinMember(r, u, body) {
    var cap = r.size * 2;
    var mine = (r.members || []).filter(function (m) { return m.uid === u.id; })[0];
    if (!mine) {
      var humans = (r.members || []).filter(function (m) { return !m.bot; }).length;
      if (humans >= cap) return [409, { ok: false, error: 'full' }];
      var a = (r.members || []).filter(function (m) { return m.team === 0; }).length;
      var b = (r.members || []).filter(function (m) { return m.team === 1; }).length;
      r.members.push({ uid: u.id, name: u.nickname, nickname: u.nickname, team: a <= b ? 0 : 1,
        bot: 0, char: String((body && body.charId) || '').slice(0, 32), ready: 1 });
    }
    r.updated = now();
    save();
    try {
      sbPublishArena(r, u);
      arenaSbPush(r.code, { t: 'j', n: u.nickname, tm: mine ? mine.team : 0,
        c: String((body && body.charId) || '').slice(0, 16) }, u);
    } catch (e) {}
    return [200, { ok: true, room: arenaPublic(r, u.id) }];
  }
  function apiArenaState(code, headers) {
    var u = sessionUser(headers);
    var r = arenaRoom(code);
    if (!r) return [404, { ok: false, error: 'no_room' }];
    function local() { return [200, { ok: true, room: arenaPublic(r, u ? u.id : null) }]; }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return local();
    return arenaSbRead(code).then(function (rows) {
      if (!rows.length) return local();
      var names = r.members.map(function (m) { return m.nickname; });
      rows.forEach(function (x) {
        var b = x.body || {};
        if (b.t === 'j' && b.n && names.indexOf(b.n) < 0) {
          names.push(b.n);
          r.members.push({ uid: null, name: b.n, nickname: b.n, team: b.tm === 1 ? 1 : 0,
            bot: 0, char: String(b.c || '').slice(0, 32), ready: 1 });
        }
      });
      var humans = r.members.filter(function (m) { return !m.bot; }).length;
      if (humans > r.size * 2) {
        r.members = r.members.filter(function (m) { return m.bot; }).slice(0, r.size * 2);
      }
      return local();
    }).catch(local);
  }
  function apiArenaBots(body, headers) {
    var u = sessionUser(headers);
    if (!u) return [401, { ok: false, error: 'no_session' }];
    var r = arenaRoom(body && body.code);
    if (!r) return [404, { ok: false, error: 'no_room' }];
    var names = BOT_NAMES, used = (r.members || []).map(function (m) { return m.nickname; });
    var cap = r.size * 2, i = 0;
    while (r.members.length < cap && i < names.length) {
      var nm = names[i] + '봇'; i++;
      if (used.indexOf(nm) >= 0) continue;
      var a = r.members.filter(function (m) { return m.team === 0; }).length;
      var b = r.members.filter(function (m) { return m.team === 1; }).length;
      r.members.push({ uid: null, name: nm, nickname: nm, team: a <= b ? 0 : 1, bot: 1, char: '', ready: 1 });
    }
    r.updated = now(); save();
    try { sbPublishArena(r, u); } catch (e) {}
    return [200, { ok: true, room: arenaPublic(r, u.id) }];
  }
  function apiArenaStart(body, headers) {
    var u = sessionUser(headers);
    if (!u) return [401, { ok: false, error: 'no_session' }];
    var r = arenaRoom(body && body.code);
    if (!r) return [404, { ok: false, error: 'no_room' }];
    if (r.hostId != null && r.hostId !== u.id) return [403, { ok: false, error: 'not_host' }];
    r.status = 'playing'; r.state = { players: {}, hits: [] }; r.updated = now();
    save();
    return [200, { ok: true, room: arenaPublic(r, u.id) }];
  }
  function apiArenaTick(body, headers) {
    var u = sessionUser(headers);
    if (!u) return [401, { ok: false, error: 'no_session' }];
    var code = String((body && body.code) || '').toUpperCase();
    var r = arenaRoom(code);
    if (!r) return [404, { ok: false, error: 'no_room' }];
    var t = now();
    var st = r.state || (r.state = { players: {}, hits: [] });
    st.players = st.players || {};
    var name = String((body && body.name) || u.nickname).slice(0, 24);
    st.players[name] = { name: name, team: body.team, char: String(body.charId || '').slice(0, 32),
      x: body.x, y: body.y, hp: body.hp, gems: body.gems, alive: !!body.alive, score: body.score, at: t };
    st.hits = (st.hits || []).filter(function (h) { return t - (h.at || 0) < 2000; });
    (body.hits || []).slice(0, 6).forEach(function (h) {
      st.hits.push({ from: name, target: String(h.target || '').slice(0, 24), damage: Number(h.damage) || 0, at: t });
    });
    Object.keys(st.players).forEach(function (k) { if (t - (st.players[k].at || 0) > 8000) delete st.players[k]; });
    st.hits = st.hits.slice(-40);
    r.updated = t; save();
    function localAnswer() {
      var others = Object.keys(st.players).filter(function (k) { return k !== name; }).map(function (k) { return st.players[k]; });
      var mine = st.hits.filter(function (h) { return h.target === name; });
      return [200, { ok: true, others: others, hits: mine, code: r.code, live: false }];
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return localAnswer();
    /* cross-device: publish this snapshot and read everyone else's */
    arenaSbPush(code, { t: 's', n: name, tm: body.team, c: String(body.charId || '').slice(0, 16),
      x: Math.round((Number(body.x) || 0) * 10) / 10, y: Math.round((Number(body.y) || 0) * 10) / 10,
      hp: Math.round(Number(body.hp) || 0), g: Number(body.gems) || 0, a: body.alive ? 1 : 0,
      sc: Number(body.score) || 0 }, u);
    (body.hits || []).slice(0, 4).forEach(function (h) {
      arenaSbPush(code, { t: 'h', f: name, tg: String(h.target || '').slice(0, 20), d: Math.round(Number(h.damage) || 0) }, u);
    });
    return arenaSbRead(code).then(function (rows) {
      if (!rows.length) return localAnswer();
      var seen = {}, remote = [], hits = [];
      rows.forEach(function (x) {
        var b = x.body || {};
        if (b.t === 's' && b.n && b.n !== name && !seen[b.n]) {
          seen[b.n] = true;
          remote.push({ name: b.n, team: b.tm, char: b.c, x: b.x, y: b.y, hp: b.hp, gems: b.g, alive: !!b.a, score: b.sc, remote: true });
        }
        if (b.t === 'h' && b.tg === name && Date.now() - x.at < 2500) hits.push({ from: b.f, target: name, damage: b.d, at: x.at });
      });
      return [200, { ok: true, others: remote, hits: hits, code: r.code, live: true }];
    }).catch(localAnswer);
  }

  function apiArenaFinish(body, headers) {
    var u = sessionUser(headers);
    if (!u) return [401, { ok: false, error: 'no_session' }];
    var r = arenaRoom(body && body.code);
    if (!r) return [404, { ok: false, error: 'no_room' }];
    var st = r.state || (r.state = {});
    st.results = st.results || {};
    st.results[u.nickname] = { score: parseInt(body.score || 0, 10) || 0, win: !!body.win, at: now() };
    r.updated = now(); save();
    return [200, { ok: true, results: st.results }];
  }
  function apiArenaLeave(body, headers) {
    var u = sessionUser(headers);
    if (!u) return [401, { ok: false, error: 'no_session' }];
    var code = String((body && body.code) || '').toUpperCase();
    var r = arenaRoom(code);
    if (!r) return [200, { ok: true }];
    r.members = (r.members || []).filter(function (m) { return m.uid !== u.id; });
    var humans = r.members.filter(function (m) { return !m.bot; });
    if (!humans.length) delete arenaRooms()[code];
    else { if (r.hostId === u.id) r.hostId = humans[0].uid; r.updated = now(); }
    save();
    return [200, { ok: true }];
  }

  /* ------------------------------------------------------------- routing -- */
  function handle(method, path, body, headers) {
    var q = '';
    var qi = path.indexOf('?');
    if (qi >= 0) { q = path.slice(qi + 1); path = path.slice(0, qi); }

    if (path === 'load') return apiLoad();
    if (path === 'register' && method === 'POST') return apiRegister(body);
    if (path === 'login' && method === 'POST') return apiLogin(body);
    if (path === 'logout') {
      var t = headerVal(headers, 'x-session');
      if (t && db.sessions[t] != null) { delete db.sessions[t]; save(); }
      return [200, { ok: true }];
    }
    if (path === 'me') return apiMe(headers);
    if (path === 'save' && method === 'POST') return apiSave(body, headers);
    if (path === 'score' && method === 'POST') return apiScore(body, headers);
    if (path === 'finish' && method === 'POST') return apiScore(body, headers, true);
    if (path === 'leaderboard' || path === 'rank') return apiLeaderboard(q);
    if (path.indexOf('song_leaderboard/') === 0) {
      return apiSongLeaderboard(decodeURIComponent(path.slice('song_leaderboard/'.length)), headers);
    }
    if (path === 'song_leaderboard' || path === 'song_rank') {
      return apiSongLeaderboard(queryParam(q, 'song') || queryParam(q, 'key'), headers);
    }
    if (path.indexOf('song_rank/') === 0) {
      return apiSongLeaderboard(decodeURIComponent(path.slice('song_rank/'.length)), headers);
    }
    if (path === 'custom_songs') {
      if (method === 'POST') return apiCustomSongsAdd(body, headers);
      return apiCustomSongsList(headers);
    }
    if (path.indexOf('custom_songs/') === 0) {
      var sid = parseInt(path.slice('custom_songs/'.length), 10);
      if (method === 'DELETE') return apiCustomSongsDelete(sid, headers);
      return [405, { ok: false, error: 'method' }];
    }
    if (path === 'arena/create' && method === 'POST') return apiArenaCreate(body, headers);
    if (path === 'arena/join' && method === 'POST') return apiArenaJoin(body, headers);
    if (path === 'arena/bots' && method === 'POST') return apiArenaBots(body, headers);
    if (path === 'arena/start' && method === 'POST') return apiArenaStart(body, headers);
    if (path === 'arena/tick' && method === 'POST') return apiArenaTick(body, headers);
    if (path === 'arena/hit' && method === 'POST') return apiArenaTick(body, headers);
    if (path === 'arena/finish' && method === 'POST') return apiArenaFinish(body, headers);
    if (path === 'arena/leave' && method === 'POST') return apiArenaLeave(body, headers);
    if (path.indexOf('arena/room/') === 0) return apiArenaState(decodeURIComponent(path.slice('arena/room/'.length)), headers);
    if (path === 'room/create' && method === 'POST') return apiRoomCreate(body, headers);
    if (path === 'room/join' && method === 'POST') return apiRoomJoin(body, headers);
    if (path === 'room/select_song' && method === 'POST') return apiRoomSelect(body, headers);
    if (path === 'room/bots' && method === 'POST') return apiRoomBots(body, headers);
    if (path === 'room/start' && method === 'POST') return apiRoomStart(body, headers);
    if (path === 'room/score' && method === 'POST') return apiRoomScore(body, headers);
    if (path === 'room/leave' && method === 'POST') return apiRoomLeave(body, headers);
    if (path.indexOf('room/') === 0) return apiRoomState(path.slice('room/'.length), headers);
    if (path === 'chat/rooms') {
      if (method === 'POST') return chatRoomsPost(body, headers);
      return chatRoomsList(q, headers);
    }
    if (path === 'chat') {
      if (method === 'POST') return apiChatSend(body, headers);
      return chatList(q, headers);
    }
    if (path === 'tokens/info') return apiTokensInfo(headers);
    if (path === 'tokens/buy' && method === 'POST') return apiTokensBuy(headers);
    if (path === 'events') return apiEvents(headers);
    if (path === 'event/claim' && method === 'POST') return apiEventClaim(body, headers);
    if (path === 'redeem') {
      /* Admin sync codes (UBM1.*) verify locally; other coupons need a server */
      if (method === 'POST') return apiRedeem(body, headers);
      return [405, { ok: false, error: 'method' }];
    }
    if (path.indexOf('admin/') === 0) return [403, { ok: false, error: 'offline' }];
    if (path === 'health') {
      return [200, { ok: true, offline: sbState.ok !== true, live: sbState.ok === true, server: 'supabase', sb: sbState }];
    }
    return [404, { ok: false, error: 'not_found' }];
  }

  function respond(status, obj) {
    var text = JSON.stringify(obj);
    if (typeof window.Response === 'function') {
      try {
        return new window.Response(text, {
          status: status,
          headers: { 'Content-Type': 'application/json; charset=utf-8' }
        });
      } catch (e) { /* fall through to the plain shim */ }
    }
    return {
      ok: status >= 200 && status < 300,
      status: status,
      json: function () { return Promise.resolve(obj); },
      text: function () { return Promise.resolve(text); }
    };
  }

  function apiPath(url) {
    url = String(url || '');
    if (/^api\//.test(url)) return url.slice(4);
    if (/^\.\/api\//.test(url)) return url.slice(6);
    var i = url.indexOf('/api/');
    if (i >= 0) return url.slice(i + 5);
    return null;
  }

  /* Install the fetch stand-in.  Only `api/...` calls are answered here; any
     other URL (audio files, charts, images) is left to the browser. */
  window.fetch = function (input, init) {
    var url = (typeof input === 'string') ? input : ((input && input.url) || '');
    var path = apiPath(url);
    if (path === null) {
      if (nativeFetch) return nativeFetch(input, init);
      return Promise.reject(new Error('offline: ' + url));
    }
    var method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
    var headers = (init && init.headers) || (input && input.headers) || null;
    var body = null;
    if (init && typeof init.body === 'string' && init.body) {
      try { body = JSON.parse(init.body); } catch (e) { body = null; }
    }
    var out;
    try {
      out = handle(method, path, body, headers);
    } catch (e) {
      out = [500, { ok: false, error: 'internal', message: String((e && e.message) || e) }];
    }
    /* handlers answer either directly or with a promise (a Supabase round trip
       that falls back to the device copy), so resolve before building the
       Response. */
    return Promise.resolve(out).then(function (res) {
      if (!res || typeof res[0] !== 'number') return respond(500, { ok: false, error: 'internal' });
      return respond(res[0], res[1]);
    }).catch(function (e) {
      return respond(500, { ok: false, error: 'internal', message: String((e && e.message) || e) });
    });
  };

  /* A player should come back to their own profile when they reopen the app,
     so the account token the hub keeps in sessionStorage is remembered here
     and restored on the next launch.  Logging out removes it. */
  function remember(token) {
    try {
      if (!LS) return;
      if (token) LS.setItem(TOKEN_KEY, token);
      else LS.removeItem(TOKEN_KEY);
    } catch (e) {}
  }
  try {
    if (SS) {
      if (!SS.getItem('rhythm.token') && LS) {
        var savedTok = LS.getItem(TOKEN_KEY);
        if (savedTok && db.sessions[savedTok] != null) SS.setItem('rhythm.token', savedTok);
      }
      var rawSet = SS.setItem.bind(SS);
      var rawRemove = SS.removeItem.bind(SS);
      SS.setItem = function (k, v) {
        if (k === 'rhythm.token') remember(v || '');
        return rawSet(k, v);
      };
      SS.removeItem = function (k) {
        if (k === 'rhythm.token') remember('');
        return rawRemove(k);
      };
    }
  } catch (e2) {}

  load();

  /* small hook so other scripts (and the test harness) can look at the local
     account file without digging through localStorage */
  window.RhythmOffline = {
    version: '7.3',
    supabase: function () {
      return { url: SB_URL, key: SB_KEY, ok: sbState.ok, at: sbState.at, calls: sbState.calls, errors: sbState.errors };
    },
    db: function () { return db; },
    reset: function () {
      db = null;
      try { if (LS) LS.removeItem(DB_KEY); } catch (e) {}
      try { if (SS) SS.removeItem('rhythm.token'); } catch (e) {}
      load();
      return true;
    }
  };
})();
