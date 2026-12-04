/* =========================================================================
   유뷤무환 리듬 마스터 · hub
   Intro / login / home shell, account sync, ranking, room battles,
   local-audio melody analyser, coupon redemption and the live admin panel.
   The game engine itself (app.js) is loaded only after the account is known.
   ========================================================================= */
(function () {
  'use strict';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var fmt = function (n) { return Math.round(n || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ','); };
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };

  /* ------------------------------------------------------------ session -- */
  var SESSION_KEY = 'rhythm.token';
  var NICK_KEY = 'rhythm.nickname';
  var token = '';
  /* v7: the session survives app reopens — localStorage first, sessionStorage
     as the fallback for browsers that refuse persistent storage. */
  try { token = window.localStorage.getItem(SESSION_KEY) || window.sessionStorage.getItem(SESSION_KEY) || ''; } catch (e) {
    try { token = window.sessionStorage.getItem(SESSION_KEY) || ''; } catch (e2) { token = ''; }
  }
  var me = null;              // {id, nickname, gems, rp, best:{...}, progress:{...}}

  function setToken(t) {
    token = t || '';
    try {
      if (token) window.localStorage.setItem(SESSION_KEY, token);
      else window.localStorage.removeItem(SESSION_KEY);
    } catch (e) { /* storage may be closed */ }
    try {
      if (token) window.sessionStorage.setItem(SESSION_KEY, token);
      else window.sessionStorage.removeItem(SESSION_KEY);
    } catch (e) { /* storage may be closed */ }
  }

  function api(path, body, extra) {
    var opts = { method: body === undefined ? 'GET' : 'POST', headers: {} };
    if (token) opts.headers['X-Session'] = token;
    if (body !== undefined) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    if (extra) Object.keys(extra).forEach(function (k) { opts.headers[k] = extra[k]; });
    return fetch('api/' + path, opts).then(function (r) {
      return r.json().catch(function () { return { ok: false, error: 'bad_json' }; })
        .then(function (j) { j.status = r.status; return j; });
    });
  }

  function toast(msg, ms) {
    var el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove('show'); }, ms || 3000);
  }

  /* --------------------------------------------------- account sync ------ */
  var Sync = {
    data: { settings: null, best: null, progress: null },
    dirty: false,
    timer: 0,
    init: function (state) {
      this.data.settings = (state && state.settings) || null;
      this.data.best = (state && state.best) || null;
      this.data.progress = (state && state.progress) || null;
    },
    changed: function (key, value) {
      if (key === 'ubimuhwan.rhythm.settings.v2') this.data.settings = value;
      else if (key === 'ubimuhwan.rhythm.best.v2') this.data.best = value;
      else if (key === 'ubimuhwan.rhythm.progress.v4') this.data.progress = value;
      else return;
      this.dirty = true;
      var self = this;
      clearTimeout(this.timer);
      this.timer = setTimeout(function () { self.flush(); }, 900);
    },
    flush: function (force) {
      if (!token) return Promise.resolve(false);
      if (!this.dirty && !force) return Promise.resolve(true);
      this.dirty = false;
      return api('save', this.data).then(function (r) {
        if (!r.ok) { Sync.dirty = true; return false; }
        /* keep the gems the player just changed locally: this answer was made
           before those changes were saved */
        if (r.user) applyUser(r.user, true);
        return true;
      }).catch(function () { Sync.dirty = true; return false; });
    },
    submitScore: function (song, note, diff, score, combo, acc, grade, mode) {
      if (!token) return Promise.resolve(false);
      var body = {
        song: song.key, title: song.title, note: note, diff: diff, score: Math.round(score),
        combo: combo, acc: Math.round(acc * 10) / 10, grade: grade, mode: mode || 'solo'
      };
      return this.flush(true).then(function () { return api('score', body); })
        .then(function (r) {
          if (r.ok && r.user) applyUser(r.user);
          if (r.ok && r.best) {
            // keep the engine's in-memory best table in step with the server
            if (window.__rhythm && window.__rhythm.game) {
              var g = window.__rhythm.game;
              g.grade = g.grade;
            }
          }
          return r;
        }).catch(function () { return { ok: false }; });
    }
  };
  window.RhythmSync = Sync;

  function applyUser(u, keepGems) {
    if (!u) return;
    me = u;
    var name = $('#userName'); if (name) name.textContent = u.nickname;
    var av = $('#userAv'); if (av) av.textContent = (u.nickname || '♪').slice(0, 1);
    if (!keepGems) {
      var gem = $('#gemCount'); if (gem) gem.textContent = fmt(u.gems);
      if (window.RhythmEngine) {
        try { window.RhythmEngine.progress().gems = u.gems; } catch (e) {}
      }
    }
    if (window.RhythmEngine) {
      if (keepGems) {
        try { me.gems = window.RhythmEngine.progress().gems; } catch (e) {}
      }
      try { window.RhythmEngine.syncTopBar(); } catch (e) {}
    }
  }

  /* ------------------------------------------------------------ screens -- */
  function screen(name) {
    var map = {
      intro: 'scrIntro', auth: 'scrAuth', home: 'scrHome', select: 'scrSelect',
      boss: 'scrBoss', game: 'scrGame', result: 'scrResult', room: 'scrRoom'
    };
    Object.keys(map).forEach(function (k) {
      var el = document.getElementById(map[k]);
      if (el) el.classList.toggle('is-active', k === name);
    });
    window.__screen = name;
  }
  window.RhythmScreen = screen;

  /* ------------------------------------------------------------- engine -- */
  var engineLoaded = false;
  var engineWaiters = [];

  function loadEngine(cb) {
    if (engineLoaded && window.RhythmEngine) { cb(); return; }
    engineWaiters.push(cb);
    if (engineLoaded) return;
    engineLoaded = true;
    /* app.js reads these while its script body runs, so they must be set
       before the tag is appended — setting them in `onload` is too late and
       the account's saved settings/progress would be lost on reload. */
    window.__RHYTHM_BOOT_DATA__ = Sync.data;
    window.__RHYTHM_UID__ = (me && me.id) || 'anon';
    var s = document.createElement('script');
    s.src = 'app.js';
    s.async = true;
    s.onload = function () {
      window.__RHYTHM_BOOT_DATA__ = Sync.data;
      window.__RHYTHM_UID__ = (me && me.id) || 'anon';
      try {
        window.RhythmEngine.boot();
      } catch (e) {
        console.error('engine boot failed', e);
        toast('게임을 시작하지 못했어요: ' + e.message, 5000);
      }
      try {
        if (window.RhythmV6 && window.RhythmV6.boot) window.RhythmV6.boot();
      } catch (e) {
        console.error('v6 boot failed', e);
      }
      var list = engineWaiters.splice(0);
      list.forEach(function (fn) { try { fn(); } catch (e) { console.error(e); } });
    };
    s.onerror = function () { toast('게임 파일을 불러오지 못했어요', 4000); };
    document.head.appendChild(s);
  }

  /* ------------------------------------------------------------ account -- */
  function showAuth(mode) {
    var tab = mode === 'register' ? 'register' : 'login';
    setAuthTab(tab);
    $('#authMsg').textContent = '';
    $('#authMsg').className = 'msg';
    screen('auth');
    setTimeout(function () { var n = $('#inpNick'); if (n) n.focus(); }, 120);
  }

  var authTab = 'login';
  function setAuthTab(tab) {
    authTab = tab;
    $$('#authTabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.authtab === tab); });
    $('#authTitle').textContent = tab === 'register' ? '회원가입' : '로그인';
    $('#btnAuthGo').textContent = tab === 'register' ? '계정 만들기' : '로그인';
    $('#authMsg').textContent = '';
    $('#authMsg').className = 'msg';
  }

  function pinValue() {
    var v = '';
    for (var i = 0; i < 4; i++) {
      var el = document.getElementById('pin' + i);
      v += el && el.value ? el.value.replace(/\D/g, '').slice(-1) : '';
    }
    return v;
  }

  function authSubmit() {
    var nick = ($('#inpNick').value || '').trim();
    var pin = pinValue();
    var msg = $('#authMsg');
    if (nick.length < 2 || nick.length > 12) {
      msg.textContent = '닉네임은 2~12자로 정해주세요';
      msg.className = 'msg';
      return;
    }
    if (!/^\d{4}$/.test(pin)) {
      msg.textContent = 'PIN은 숫자 4자리예요';
      msg.className = 'msg';
      return;
    }
    $('#btnAuthGo').disabled = true;
    api(authTab === 'register' ? 'register' : 'login', { nickname: nick, pin: pin })
      .then(function (r) {
        $('#btnAuthGo').disabled = false;
        if (!r.ok) {
          msg.textContent = r.error === 'nickname_taken' ? '이미 쓰는 닉네임이에요'
            : r.error === 'bad_login' ? '닉네임이나 PIN이 맞지 않아요'
            : r.error === 'rate' ? '잠시 뒤에 다시 시도해주세요'
            : '로그인하지 못했어요 (' + (r.error || r.status) + ')';
          msg.className = 'msg';
          return;
        }
        onLoggedIn(r);
      })
      .catch(function () {
        $('#btnAuthGo').disabled = false;
        msg.textContent = '서버에 연결하지 못했어요';
        msg.className = 'msg';
      });
  }

  function onLoggedIn(r) {
    setToken(r.token);
    try { window.localStorage.setItem(NICK_KEY, r.user.nickname); } catch (e) {}
    me = r.user;
    Sync.init(r.state || {});
    $('#authMsg').textContent = '';
    enterHome(true);
  }

  function tryResume() {
    if (!token) return Promise.resolve(false);
    return api('me').then(function (r) {
      if (!r.ok) { setToken(''); return false; }
      me = r.user;
      Sync.init(r.state || {});
      return true;
    }).catch(function () { return false; });
  }

  function logout() {
    setToken('');
    me = null;
    try { window.localStorage.removeItem(NICK_KEY); } catch (e) {}
    location.reload();
  }

  /* --------------------------------------------------------------- home -- */
  /* ------------------------------------------------------------- season --
     Four-month seasons shared by the home header, the ranking table and the
     server (YYYY-S1 Jan–Apr · S2 May–Aug · S3 Sep–Dec). */
  function seasonNow(ts) {
    var d = new Date(ts || Date.now());
    var y = d.getFullYear(), m = d.getMonth();
    var idx = Math.floor(m / 4) + 1;
    var startM = (idx - 1) * 4;
    var end = new Date(y, startM + 4, 1, 0, 0, 0, 0).getTime();
    var label = idx === 1 ? '1–4월' : idx === 2 ? '5–8월' : '9–12월';
    return { id: y + '-S' + idx, name: 'SEASON ' + y + '-S' + idx,
             label: y + '년 ' + label,
             daysLeft: Math.max(0, Math.ceil((end - Date.now()) / 86400000)) };
  }
  function seasonLine(s) {
    s = s || seasonNow();
    return s.name + ' · ' + s.label + ' · 초기화까지 D-' + s.daysLeft;
  }
  window.RhythmSeason = seasonNow;

  function enterHome(withEngine) {
    screen('home');
    paintHome();
    loadAnnouncements();
    var start = function () {
      paintHome();
      bindEngineTiles();
    };
    if (withEngine) loadEngine(start); else start();
  }

  function paintHome() {
    if (!me) return;
    var p = (window.RhythmEngine && window.RhythmEngine.progress()) || (Sync.data.progress) || {};
    var stats = p.stats || {};
    var tiers = ['BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'DIAMOND', 'MASTER'];
    var rp = p.rp || 0;
    var ti = 0;
    [0, 500, 1000, 1500, 2000, 2600].forEach(function (at, i) { if (rp >= at) ti = i; });
    var chip = $('#tierChip');
    if (chip) chip.textContent = (window.RhythmEngine ? window.RhythmEngine.api.tierOf(rp).name : tiers[ti] + ' III');
    $('#rpVal').textContent = Math.round(rp) + ' RP';
    var schip = $('#seasonChip');
    if (schip) {
      var sn = seasonNow();
      schip.textContent = '🏁 ' + sn.name + ' · D-' + sn.daysLeft;
      schip.title = '4개월 시즌 · ' + sn.label + ' · 시즌이 바뀌면 RP 순위가 초기화됩니다';
    }
    $('#statPlays').textContent = String(stats.plays || 0);
    $('#statPerfects').textContent = fmt(stats.perfects || 0);
    $('#statCombo').textContent = String(maxCombo() || 0);
    $('#statBoss').textContent = Object.keys(p.bossCleared || {}).length + '/10';
    $('#statTier').textContent = tiers[ti];
    var gem = $('#gemCount');
    if (gem) gem.textContent = fmt((me && me.gems) || p.gems || 0);
    var av = $('#userAv');
    if (av) av.textContent = (me.nickname || '♪').slice(0, 1);
    $('#userName').textContent = me.nickname || '-';

    var lastKey = null;
    try { lastKey = window.localStorage.getItem('rhythm.lastSong'); } catch (e) {}
    var songs = (window.RhythmEngine ? window.RhythmEngine.api.songs : window.RHYTHM_SONGS) || [];
    var song = songs.filter(function (s) { return s.key === lastKey; })[0] || songs[0];
    if (song) {
      $('#heroSong').textContent = song.title;
      var note = (window.RhythmEngine && window.RhythmEngine.settings.note) || 'melody';
      var diff = (window.RhythmEngine && window.RhythmEngine.settings.diff) || 'normal';
      var rec = null;
      try {
        var best = (window.__rhythm && window.__rhythm.game) ? null : null;
        var bb = (Sync.data.best || {});
        rec = bb[song.id + '|' + note + '|' + diff] || null;
      } catch (e) {}
      $('#heroMeta').textContent = (diff === 'difficult' ? 'DIFFICULT' : diff.toUpperCase()) + ' · '
        + (note === 'lyric' ? '가사 모드' : '멜로디 모드') + ' · ' + (rec ? '최고 ' + fmt(rec.score) : '기록 없음');
    }
    var q = 0;
    try {
      if (window.RhythmEngine) {
        var pr = window.RhythmEngine.progress();
        q = window.RhythmEngine.api.quests.filter(function (x) {
          return !pr.quests[x.id] && x.get(pr) >= x.need;
        }).length;
      }
    } catch (e) {}
    var badge = $('#questBadge');
    if (badge) badge.textContent = q ? String(q) : '';
  }

  function maxCombo() {
    var best = Sync.data.best || {};
    var m = 0;
    Object.keys(best).forEach(function (k) { m = Math.max(m, best[k].combo || 0); });
    return m;
  }

  function loadAnnouncements() {
    api('load').then(function (r) {
      if (!r.ok) return;
      var box = $('#announceBox');
      var at = $('#announceAt');
      var list = r.announcements || [];
      if (!list.length) {
        box.textContent = '공지가 없어요';
        if (at) at.textContent = '';
        return;
      }
      box.innerHTML = '';
      list.slice(0, 3).forEach(function (a) {
        var div = document.createElement('div');
        div.style.marginBottom = '4px';
        div.textContent = '· ' + a.text;
        box.appendChild(div);
      });
      if (at) at.textContent = list[0].at || '';
    }).catch(function () {});
  }

  function bindEngineTiles() {
    var api2 = window.__rhythm;
    if (!api2) return;
    // tiles that open a modal by handler below
    bindTile('btnQuests', function () { api2.renderQuests(); window.RhythmEngine.openModal('modalQuests'); });
    bindTile('btnShop', function () { api2.renderShop(); window.RhythmEngine.openModal('modalShop'); });
    bindTile('btnSkins', function () { api2.renderSkins(); window.RhythmEngine.openModal('modalSkins'); });
    bindTile('btnHelp', function () { window.RhythmEngine.openModal('modalGuide'); });
    bindTile('btnHomeGuide', function () { window.RhythmEngine.openModal('modalGuide'); });
    bindTile('btnSettings', function () { window.RhythmEngine.openModal('modalSettings'); });
    bindTile('btnGrades', function () { window.RhythmEngine.openModal('modalGrades'); });
    bindTile('btnGoSelect', function () { screen('select'); api2.renderSongList(); api2.syncTopBar(); });
    bindTile('btnGoBoss', function () { screen('boss'); api2.renderBossGrid(); });
    bindTile('btnRanking', function () { openRanking(); });
    bindTile('btnRoom', function () { openRoom(); });
    bindTile('btnUpload', function () { openUpload(); });
    bindTile('btnAddSong', function () { openAddSong(); });
    bindTile('btnRedeemOpen', function () { window.RhythmEngine.openModal('modalRedeem'); });
    bindTile('btnAdminOpen', function () { openAdmin(); });
    bindTile('btnLogout', logout);
    bindTile('btnSelectBack', function () { screen('home'); paintHome(); });
    bindTile('btnRoomBack', function () { screen('home'); Room.leave(); paintHome(); });
    bindTile('btnQuick', function () {
      var songs = api2.songs;
      var lastKey = null;
      try { lastKey = window.localStorage.getItem('rhythm.lastSong'); } catch (e) {}
      var song = songs.filter(function (s) { return s.key === lastKey; })[0] || songs[0];
      if (!song) return;
      window.RhythmEngine.loadChart(song).then(function (ok) {
        if (!ok) { toast('채보를 불러오지 못했어요'); return; }
        window.__rhythm.start(song, api2.settings.diff, api2.settings.note, { mode: 'solo' });
      });
    });
    // remember the song the player actually starts
    var origStart = window.__rhythm.start;
    window.__rhythm.start = function (song, d, n, o) {
      try { window.localStorage.setItem('rhythm.lastSong', song.key); } catch (e) {}
      return origStart(song, d, n, o);
    };
    // speed presets in the settings sheet
    $$('#speedPresets button').forEach(function (b) {
      b.addEventListener('click', function () {
        window.__rhythm.setSpeed(parseFloat(b.dataset.spd));
        $$('#speedPresets button').forEach(function (x) { x.classList.toggle('on', x === b); });
      });
    });
    // engine hooks that need the hub
    bindTile('btnQuestsClose', null);
  }

  function bindTile(id, fn) {
    var el = document.getElementById(id);
    if (!el || el.__bound) return;
    el.__bound = true;
    if (fn) el.addEventListener('click', fn);
  }

  /* ------------------------------------------------------------ ranking -- */
  var lbMode = 'rp';
  function openRanking() {
    window.RhythmEngine.openModal('modalRank');
    loadRanking();
  }
  function loadRanking() {
    var box = $('#lbBody');
    box.innerHTML = '<div class="lb-empty">불러오는 중…</div>';
    var seasonBox = document.getElementById('lbSeason');
    if (seasonBox) seasonBox.textContent = '🏁 ' + seasonLine();
    api('leaderboard?by=' + lbMode).then(function (r) {
      if (!r.ok) { box.innerHTML = '<div class="lb-empty">순위를 불러오지 못했어요</div>'; return; }
      if (seasonBox && r.season) seasonBox.textContent = '🏁 ' + seasonLine(r.season);
      var rows = r.rows || [];
      if (!rows.length) { box.innerHTML = '<div class="lb-empty">이번 시즌 기록이 아직 없어요.<br>첫 곡을 플레이해 순위를 남겨보세요!</div>'; return; }
      box.innerHTML = '';
      rows.forEach(function (row, i) {
        var el = document.createElement('div');
        el.className = 'lb-row' + (me && row.id === me.id ? ' me' : '');
        var no = document.createElement('span');
        no.className = 'no' + (i < 3 ? ' top' : '');
        no.textContent = String(i + 1);
        var nm = document.createElement('span');
        nm.className = 'nm';
        nm.textContent = row.nickname;
        var sub = document.createElement('small');
        sub.textContent = (row.tier || '') + (me && row.id === me.id ? ' · 나' : '');
        nm.appendChild(sub);
        var vl = document.createElement('span');
        vl.className = 'vl';
        vl.textContent = lbMode === 'rp' ? fmt(row.rp) + ' RP' : fmt(row.score);
        var sub2 = document.createElement('small');
        sub2.textContent = lbMode === 'rp' ? (row.games || 0) + '판' : (row.song || '');
        vl.appendChild(sub2);
        el.appendChild(no); el.appendChild(nm); el.appendChild(vl);
        box.appendChild(el);
      });
    }).catch(function () { box.innerHTML = '<div class="lb-empty">순위를 불러오지 못했어요</div>'; });
  }
  $$('#lbTabs button').forEach(function (b) {
    b.addEventListener('click', function () {
      lbMode = b.dataset.lb;
      $$('#lbTabs button').forEach(function (x) { x.classList.toggle('on', x === b); });
      loadRanking();
    });
  });
  bindTileDoc('btnRankClose', function () { window.RhythmEngine.closeModal('modalRank'); });

  function bindTileDoc(id, fn) {
    var el = document.getElementById(id);
    if (!el || el.__bound) return;
    el.__bound = true;
    el.addEventListener('click', fn);
  }

  /* -------------------------------------------------------------- rooms -- */
  var Room = {
    code: '',
    data: null,
    poll: 0,
    joined: false,
    started: false,
    mode: 'friendly',
    items: false,
    active: function () { return !!(this.data && this.data.status === 'playing'); },
    create: function () {
      var self = this;
      api('room/create', { mode: this.mode, items: !!self.items }).then(function (r) {
        if (!r.ok) { toast('방을 만들지 못했어요'); return; }
        self.code = r.room.code;
        self.data = r.room;
        self.joined = true;
        self.render();
        self.startPoll();
      });
    },
    join: function (code) {
      var self = this;
      api('room/join', { code: code }).then(function (r) {
        if (!r.ok) {
          $('#roomHint').textContent = r.error === 'no_room' ? '그 코드의 방이 없어요'
            : r.error === 'full' ? '방이 꽉 찼어요' : '참가하지 못했어요';
          return;
        }
        self.code = r.room.code;
        self.data = r.room;
        self.joined = true;
        self.render();
        self.startPoll();
      });
    },
    startPoll: function () {
      var self = this;
      clearInterval(this.poll);
      this.poll = setInterval(function () { self.refresh(); }, 1700);
      this.refresh();
    },
    refresh: function () {
      var self = this;
      if (!this.code) return;
      api('room/' + this.code).then(function (r) {
        if (!r.ok) {
          if (r.status === 404) { self.leaveLocal('방이 사라졌어요'); }
          return;
        }
        var prev = self.data;
        self.data = r.room;
        self.render();
        if (r.room.status === 'playing' && (!prev || prev.status !== 'playing')) self.autoStart();
        if (r.room.status === 'done' && (!prev || prev.status !== 'done')) self.showResult();
      }).catch(function () {});
    },
    autoStart: function () {
      if (this.started) return;
      this.started = true;
      var room = this.data;
      if (!window.__rhythm || room.status !== 'playing') return;
      var songs = window.__rhythm.songs;
      var song = songs.filter(function (s) { return s.key === room.song; })[0];
      if (!song) { toast('방 곡을 찾지 못했어요'); return; }
      var self = this;
      window.RhythmEngine.loadChart(song).then(function (ok) {
        if (!ok) return;
        toast('방 대전 시작! ' + song.title, 2600);
        window.__rhythm.start(song, room.diff, room.note,
          { mode: room.mode === 'friendly' ? 'friendly' : room.mode, items: !!room.items });
      });
    },
    showResult: function () {
      var room = this.data;
      if (!room || !room.members) return;
      clearInterval(this.poll);
      if (room.mode === 'coop') {
        var total = 0;
        room.members.forEach(function (m) { total += m.score || 0; });
        toast('협동 결과 · 팀 점수 ' + fmt(total) + ' · ' + room.members.length + '/2명', 5200);
        this.render();
        return;
      }
      var ranked = room.members.slice().sort(function (a, b) { return (b.score || 0) - (a.score || 0); });
      var mine = room.members.filter(function (m) { return m.me; })[0];
      var pos = ranked.findIndex(function (m) { return m.me; }) + 1;
      toast('방 대전 결과 · ' + (pos ? pos + '위' : '참가') + (mine ? ' · ' + fmt(mine.score) + '점' : ''), 5000);
      this.render();
    },
    submitScore: function (score, acc, combo) {
      if (!this.code) return;
      api('room/score', { code: this.code, score: Math.round(score), acc: Math.round(acc * 10) / 10, combo: combo });
    },
    selectSong: function (song, diff, note) {
      api('room/select_song', { code: this.code, song: song.key, diff: diff, note: note })
        .then(function (r) { if (r.ok && r.room) { Room.data = r.room; Room.render(); } });
    },
    fillBots: function () {
      api('room/bots', { code: this.code }).then(function (r) {
        if (r.ok && r.room) { Room.data = r.room; Room.render(); }
        else toast(r.error === 'full' ? '자리가 없어요' : 'AI를 채우지 못했어요');
      });
    },
    start: function () {
      api('room/start', { code: this.code }).then(function (r) {
        if (!r.ok) {
          toast(r.error === 'no_song' ? '먼저 곡을 골라주세요' : '시작하지 못했어요');
          return;
        }
        Room.data = r.room;
        Room.started = false;
        Room.render();
        Room.autoStart();
      });
    },
    leave: function () {
      if (this.code) api('room/leave', { code: this.code }).catch(function () {});
      this.leaveLocal();
    },
    leaveLocal: function (msg) {
      clearInterval(this.poll);
      this.code = ''; this.data = null; this.joined = false; this.started = false;
      var view = $('#roomView'); var lobby = $('#roomLobby');
      if (view) view.classList.add('hidden');
      if (lobby) lobby.classList.remove('hidden');
      if (msg) toast(msg);
    },
    render: function () {
      var room = this.data;
      var view = $('#roomView'); var lobby = $('#roomLobby');
      if (!room) { if (view) view.classList.add('hidden'); if (lobby) lobby.classList.remove('hidden'); return; }
      if (view) view.classList.remove('hidden');
      if (lobby) lobby.classList.add('hidden');
      $('#roomCode').textContent = room.code;
      var modeLabel = room.mode === 'coop' ? '협동 모드 (최대 2명)' : room.mode === 'team2' ? '2대2 팀전' : room.mode === 'team4' ? '4대4 팀전' : '친선전';
      if (room.items) modeLabel += ' · ⚡아이템전';
      var songs = (window.RHYTHM_SONGS || []);
      var song = songs.filter(function (s) { return s.key === room.song; })[0];
      $('#roomMeta').textContent = modeLabel + ' · ' + (song ? song.title + ' · ' + room.diff.toUpperCase() + ' · ' + (room.note === 'lyric' ? '가사' : '멜로디') : '곡 선택 대기');
      var cap = room.cap || (room.mode === 'team2' ? 4 : room.mode === 'team4' ? 8 : 2);
      $('#roomCount').textContent = (room.members || []).length + '/' + cap;
      var box = $('#roomSeats');
      box.innerHTML = '';
      (room.members || []).forEach(function (m) {
        var row = document.createElement('div');
        row.className = 'seat' + (m.me ? ' me' : '') + (m.bot ? ' bot' : '');
        var av = document.createElement('div'); av.className = 'sav'; av.textContent = (m.nickname || '?').slice(0, 1);
        var nm = document.createElement('div'); nm.className = 'sn'; nm.textContent = m.nickname + (m.host ? ' 👑' : '');
        var sm = document.createElement('small');
        sm.textContent = (m.bot ? 'AI 봇' : (m.me ? '나' : '참가자')) + (room.status === 'done' ? '' : m.ready ? ' · 준비' : '');
        nm.appendChild(sm);
        if (room.mode === 'coop') {
          var cb = document.createElement('span');
          cb.className = 'teambadge a';
          cb.textContent = '협동';
          row.appendChild(cb);
        }
        if (room.mode === 'team2' || room.mode === 'team4') {
          var tb = document.createElement('span');
          tb.className = 'teambadge' + (m.team === 0 ? ' a' : '');
          tb.textContent = m.team === 0 ? 'A팀' : 'B팀';
          row.appendChild(tb);
        }
        row.appendChild(av); row.appendChild(nm);
        if (room.status !== 'idle' || m.score) {
          var sc = document.createElement('span'); sc.className = 'ss';
          sc.textContent = m.score ? fmt(m.score) : '—';
          row.appendChild(sc);
        }
        box.appendChild(row);
      });
      for (var i = (room.members || []).length; i < cap; i++) {
        var empty = document.createElement('div');
        empty.className = 'seat empty';
        var e1 = document.createElement('div'); e1.className = 'sav'; e1.textContent = '+';
        var e2 = document.createElement('div'); e2.className = 'sn'; e2.textContent = '빈 자리';
        empty.appendChild(e1); empty.appendChild(e2);
        box.appendChild(empty);
      }
      var itemBtn = $('#btnRoomItems');
      if (itemBtn) {
        itemBtn.classList.toggle('on', !!room.items);
        itemBtn.classList.toggle('off', !room.items);
        itemBtn.setAttribute('aria-pressed', room.items ? 'true' : 'false');
        var itemLbl = $('#lblRoomItems');
        if (itemLbl) itemLbl.textContent = room.items ? 'ON' : 'OFF';
        itemBtn.classList.toggle('hidden', room.status === 'playing');
        itemBtn.disabled = !isHost || room.status === 'playing';
      }
      var isHost = room.host;
      $('#btnRoomStart').classList.toggle('hidden', !isHost || room.status === 'playing');
      $('#btnRoomBots').classList.toggle('hidden', !isHost || room.status === 'playing');
      $('#btnRoomSong').classList.toggle('hidden', !isHost || room.status === 'playing');
      $('#roomStatus').textContent = room.status === 'playing' ? '게임 진행 중… 모두 끝나면 순위가 나와요'
        : room.status === 'done' ? (room.mode === 'coop'
            ? '협동 결과 · 팀 점수 ' + fmt((room.members || []).reduce(function (a, m) { return a + (m.score || 0); }, 0))
            : '결과가 나왔어요 · 다시 시작하려면 방장이 시작을 눌러요')
        : isHost ? '방장이에요 · 곡을 고르고 시작을 누르세요' : '방장이 시작하기를 기다리는 중…';
      if (room.status === 'done') {
        var win = $('#roomWin');
      }
    }
  };
  window.RhythmRoom = Room;

  function openRoom() {
    screen('room');
    if (Room.code) Room.render();
  }
  function syncRoomItemBtn() {
    var btn = $('#btnRoomItems');
    if (!btn) return;
    btn.classList.toggle('on', !!Room.items);
    btn.classList.toggle('off', !Room.items);
    btn.setAttribute('aria-pressed', Room.items ? 'true' : 'false');
    var lbl = $('#lblRoomItems');
    if (lbl) lbl.textContent = Room.items ? 'ON' : 'OFF';
  }
  bindTileDoc('btnRoomItems', function () {
    if (Room.code && Room.data) {
      if (!Room.data.host) { toast('방장만 아이템전을 바꿀 수 있어요'); return; }
      toast('방을 만든 뒤에는 아이템전을 바꿀 수 없어요 · 새 방에서 설정해 주세요');
      return;
    }
    Room.items = !Room.items;
    syncRoomItemBtn();
    toast(Room.items ? '⚡ 아이템전 ON · 이 방에서 상점 아이템을 씁니다' : '아이템전 OFF');
  });
  bindTileDoc('btnRoomCreate', function () {
    Room.mode = currentRoomMode();
    Room.create();
  });
  bindTileDoc('btnRoomJoin', function () {
    var code = ($('#inpRoomCode').value || '').trim().toUpperCase();
    if (code.length !== 6) { toast('6자리 방 코드를 넣어주세요'); return; }
    Room.join(code);
  });
  bindTileDoc('btnCopyCode', function () {
    var code = Room.code;
    if (!code) return;
    var done = function () {
      var b = $('#btnCopyCode'); b.textContent = '복사됨!'; b.classList.add('copyflash');
      setTimeout(function () { b.textContent = '복사'; b.classList.remove('copyflash'); }, 1400);
      toast('방 코드 ' + code + ' 복사했어요');
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code).then(done).catch(fallback);
    } else fallback();
    function fallback() {
      /* this screen has no clipboard API: select the code so a long press can
         copy it, and say so */
      try {
        var el = document.getElementById('roomCode');
        if (el && window.getSelection && document.createRange) {
          var r = document.createRange();
          r.selectNodeContents(el);
          var sel = window.getSelection();
          sel.removeAllRanges();
          sel.addRange(r);
        }
      } catch (e) {}
      try { document.execCommand('copy'); } catch (e) {}
      toast('방 코드 ' + code + ' 를 길게 눌러 복사하세요', 6000);
    }
  });
  bindTileDoc('btnRoomLeave', function () { Room.leave(); });
  bindTileDoc('btnRoomBots', function () { Room.fillBots(); });
  bindTileDoc('btnRoomStart', function () { Room.start(); });
  bindTileDoc('btnRoomSong', function () { openRoomSong(); });
  $$('#roomMode button').forEach(function (b) {
    b.addEventListener('click', function () {
      $$('#roomMode button').forEach(function (x) { x.classList.toggle('on', x === b); });
    });
  });
  function currentRoomMode() {
    var on = $('#roomMode button.on');
    return on ? on.dataset.rmode : 'friendly';
  }

  var roomPick = { diff: 'normal', note: 'melody' };
  function openRoomSong() {
    window.RhythmEngine.openModal('modalRoomSong');
    renderRoomSongList();
  }
  function renderRoomSongList() {
    var box = $('#roomSongList');
    box.innerHTML = '';
    (window.RHYTHM_SONGS || []).forEach(function (s) {
      var row = document.createElement('div');
      row.className = 'mycard';
      var ic = document.createElement('div'); ic.className = 'mi'; ic.textContent = s.badge || '♪';
      ic.style.background = 'linear-gradient(140deg,' + s.c1 + ',' + s.c2 + ')';
      var nm = document.createElement('div'); nm.className = 'mn';
      var b = document.createElement('b'); b.textContent = s.title;
      var sm = document.createElement('small');
      sm.textContent = s.tag + ' · ' + Math.round(s.dur / 60) + '분 · BPM ' + Math.round(s.bpm);
      nm.appendChild(b); nm.appendChild(sm);
      var go = document.createElement('button'); go.textContent = '선택';
      go.addEventListener('click', function () {
        Room.selectSong(s, roomPick.diff, roomPick.note);
        window.RhythmEngine.closeModal('modalRoomSong');
        toast('방 곡을 ' + s.title + '로 바꿨어요');
      });
      row.appendChild(ic); row.appendChild(nm); row.appendChild(go);
      box.appendChild(row);
    });
  }
  bindTileDoc('btnRoomSongClose', function () { window.RhythmEngine.closeModal('modalRoomSong'); });
  $$('#segRoomDiff button').forEach(function (b) {
    b.addEventListener('click', function () {
      roomPick.diff = b.dataset.diff;
      $$('#segRoomDiff button').forEach(function (x) { x.classList.toggle('on', x === b); });
    });
  });
  $$('#segRoomNote button').forEach(function (b) {
    b.addEventListener('click', function () {
      roomPick.note = b.dataset.note;
      $$('#segRoomNote button').forEach(function (x) { x.classList.toggle('on', x === b); });
    });
  });

  /* --------------------------------------------------- local analyser ---- */
  function fftFactory(N) {
    var bits = Math.log2(N) | 0;
    var rev = new Uint16Array(N);
    for (var i = 0; i < N; i++) {
      var r = 0;
      for (var b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
      rev[i] = r;
    }
    var cos = new Float32Array(N / 2), sin = new Float32Array(N / 2);
    for (var k = 0; k < N / 2; k++) { cos[k] = Math.cos(-2 * Math.PI * k / N); sin[k] = Math.sin(-2 * Math.PI * k / N); }
    return function (re, im) {
      for (var i = 0; i < N; i++) {
        var j = rev[i];
        if (j > i) { var t = re[i]; re[i] = re[j]; re[j] = t; var t2 = im[i]; im[i] = im[j]; im[j] = t2; }
      }
      for (var size = 2; size <= N; size <<= 1) {
        var half = size >> 1, step = N / size;
        for (var s = 0; s < N; s += size) {
          for (var k2 = 0; k2 < half; k2++) {
            var wr = cos[k2 * step], wi = sin[k2 * step];
            var a = s + k2, b2 = a + half;
            var xr = re[b2] * wr - im[b2] * wi;
            var xi = re[b2] * wi + im[b2] * wr;
            re[b2] = re[a] - xr; im[b2] = im[a] - xi;
            re[a] += xr; im[a] += xi;
          }
        }
      }
    };
  }

  function bandOf(sr, N, lo, hi) {
    var out = [];
    for (var i = 1; i < N / 2; i++) {
      var f = i * sr / N;
      if (f >= lo && f <= hi) out.push(i);
    }
    return out;
  }

  /* Decode the picked file and read its melody / vocal onsets, entirely here. */
  function analyseAudio(file, onProgress) {
    return new Promise(function (resolve, reject) {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) { reject(new Error('이 기기에서는 오디오 분석을 할 수 없어요')); return; }
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('파일을 읽지 못했어요')); };
      reader.onload = function () {
        var ctx;
        try { ctx = new Ctx(); } catch (e) { reject(new Error('오디오를 열지 못했어요')); return; }
        var p = ctx.decodeAudioData(reader.result.slice(0));
        var done = function (audio) {
          try {
            var out = analyseBuffer(audio, onProgress);
            resolve(out);
          } catch (e) { reject(e); }
          setTimeout(function () { try { ctx.close(); } catch (err) {} }, 2000);
        };
        var failed = function () { reject(new Error('이 파일의 형식을 읽지 못했어요 (mp3·m4a·wav·ogg)')); };
        if (p && p.then) p.then(done).catch(failed); else done(p);
      };
      reader.readAsArrayBuffer(file);
    });
  }

  function analyseBuffer(audio, onProgress) {
    var sr0 = audio.sampleRate;
    var target = 22050;
    var ratio = sr0 / target;
    var n = Math.floor(audio.length / ratio);
    var chs = [];
    for (var c = 0; c < audio.numberOfChannels; c++) chs.push(audio.getChannelData(c));
    var mono = new Float32Array(n);
    for (var i = 0; i < n; i++) {
      var s0 = Math.floor(i * ratio);
      var v = 0;
      for (var ci = 0; ci < chs.length; ci++) v += chs[ci][s0] || 0;
      mono[i] = v / chs.length;
    }
    var N = 512, HOP = 220;
    var frames = Math.max(0, Math.floor((n - N) / HOP));
    var win = new Float32Array(N);
    for (var w = 0; w < N; w++) win[w] = 0.5 - 0.5 * Math.cos(2 * Math.PI * w / N);
    var fft = fftFactory(N);
    var melBins = bandOf(target, N, 220, 2600);
    var lyrBins = bandOf(target, N, 300, 3400);
    var melFlux = new Float32Array(frames);
    var lyrFlux = new Float32Array(frames);
    var re = new Float32Array(N), im = new Float32Array(N);
    var prevMel = new Float32Array(melBins.length);
    var prevLyr = new Float32Array(lyrBins.length);
    var ref = 0;
    var mags = new Float32Array(frames * 64);   // coarse spectrum for the melodic peak mask
    var peakW = [];
    for (var pi = 0; pi < 64; pi++) peakW.push(1);

    function frameAt(f) {
      var off = f * HOP;
      for (var k = 0; k < N; k++) { re[k] = mono[off + k] * win[k]; im[k] = 0; }
      fft(re, im);
    }

    // first pass: scale reference
    for (var f0 = 0; f0 < frames; f0 += 40) {
      frameAt(f0);
      for (var b0 = 1; b0 < N / 2; b0++) {
        var m0 = Math.sqrt(re[b0] * re[b0] + im[b0] * im[b0]);
        if (m0 > ref) ref = m0;
      }
    }
    ref = ref || 1;

    var CHUNK = 1200;
    var f = 0;
    function step() {
      var end = Math.min(frames, f + CHUNK);
      for (; f < end; f++) {
        frameAt(f);
        var pm = 0, pl = 0;
        for (var mi = 0; mi < melBins.length; mi++) {
          var bi = melBins[mi];
          var mag = Math.log1p(60 * Math.sqrt(re[bi] * re[bi] + im[bi] * im[bi]) / ref);
          var d = mag - prevMel[mi];
          if (d > 0) pm += d;
          prevMel[mi] = mag;
        }
        for (var li = 0; li < lyrBins.length; li++) {
          var bj = lyrBins[li];
          var mag2 = Math.log1p(60 * Math.sqrt(re[bj] * re[bj] + im[bj] * im[bj]) / ref);
          var d2 = mag2 - prevLyr[li];
          if (d2 > 0) pl += d2;
          prevLyr[li] = mag2;
        }
        melFlux[f] = pm;
        lyrFlux[f] = pl;
      }
      if (onProgress) onProgress(Math.min(1, f / Math.max(1, frames)));
      if (f < frames) { setTimeout(step, 0); return; }
      finish();
    }

    function norm(arr) {
      var out = new Float32Array(arr.length);
      var mx = 0;
      for (var i2 = 0; i2 < arr.length; i2++) if (arr[i2] > mx) mx = arr[i2];
      mx = mx || 1;
      for (var j = 0; j < arr.length; j++) out[j] = arr[j] / mx;
      return out;
    }

    function pick(env, minGap) {
      var n2 = env.length, w = 25;
      var out = [];
      for (var i3 = 1; i3 < n2 - 1; i3++) {
        var a = env[i3];
        if (a <= env[i3 - 1] || a < env[i3 + 1]) continue;
        var from = Math.max(0, i3 - w), to = Math.min(n2, i3 + w), sum = 0;
        for (var q = from; q < to; q++) sum += env[q];
        var local = sum / Math.max(1, to - from);
        if (a < local * 1.35 + 0.03) continue;
        if (out.length && (i3 - out[out.length - 1]) / 100 < minGap) {
          if (a > env[out[out.length - 1]]) out[out.length - 1] = i3;
          continue;
        }
        out.push(i3);
      }
      return out.map(function (idx) { return { t: +(idx / 100).toFixed(3), s: env[idx] }; });
    }

    function buildCharts(env, mode) {
      var conf = {
        easy: { gap: 0.36, thr: 0.34 }, normal: { gap: 0.22, thr: 0.20 },
        difficult: { gap: 0.135, thr: 0.10 }, crazy: { gap: 0.085, thr: 0.05 }
      };
      var charts = {};
      Object.keys(conf).forEach(function (d) {
        var onsets = pick(env, conf[d].gap).filter(function (o) { return o.t > 1.4 && o.t < (n / target) - 1.4; });
        var notes = [];
        var lastLane = -1, lastT = -9;
        var seed = 1234567;
        onsets.forEach(function (o) {
          if (o.s < conf[d].thr) return;
          seed = (seed * 1103515245 + 12345) & 0x7fffffff;
          var lane = seed % 4;
          if (lane === lastLane && o.t - lastT < 0.9) lane = (lane + 1) % 4;
          if (lane === lastLane) lane = (lane + 2) % 4;
          notes.push([o.t, lane, 0]);
          lastLane = lane; lastT = o.t;
        });
        // a few holds where a lane stays free for a while
        var byLane = {};
        notes.forEach(function (nn, idx) { (byLane[nn[1]] = byLane[nn[1]] || []).push(idx); });
        Object.keys(byLane).forEach(function (ln) {
          var arr = byLane[ln];
          for (var i4 = 0; i4 < arr.length - 1; i4++) {
            var cur = notes[arr[i4]], nxt = notes[arr[i4 + 1]];
            if (nxt[0] - cur[0] > 1.5) {
              seed = (seed * 48271) % 2147483647;
              if (seed % 100 < 18) cur[2] = +(1.0 + (seed % 40) / 100).toFixed(2);
            }
          }
        });
        charts[d] = notes;
      });
      return charts;
    }

    function finish() {
      var envM = norm(melFlux), envL = norm(lyrFlux);
      var dur = n / target;
      var charts = { melody: buildCharts(envM, 'melody'), lyric: buildCharts(envL, 'lyric') };
      var counts = {};
      Object.keys(charts).forEach(function (m) {
        counts[m] = {};
        Object.keys(charts[m]).forEach(function (d) { counts[m][d] = charts[m][d].length; });
      });
      resolve2({ dur: dur, charts: charts, counts: counts, bpm: 120 });
    }
    var resolve2 = null;
    return new Promise(function (res) { resolve2 = res; step(); });
  }

  var pendingUpload = null;

  function handleFile(file, target) {
    if (!file) return;
    var bar = $(target === 'add' ? '#anBar2' : '#anBar');
    var st = $(target === 'add' ? '#addStatus' : '#anStatus');
    bar.classList.add('show');
    st.textContent = '음원을 분석하는 중…';
    analyseAudio(file, function (p) {
      bar.querySelector('i').style.width = Math.round(p * 100) + '%';
    }).then(function (res) {
      bar.querySelector('i').style.width = '100%';
      var url = URL.createObjectURL(file);
      var title = file.name.replace(/\.[a-z0-9]+$/i, '').slice(0, 40) || '내 노래';
      if (target === 'add') {
        var typed = ($('#addTitle').value || '').trim();
        if (typed) title = typed;
        var bpmIn = parseInt($('#addBpm').value, 10);
        if (bpmIn >= 40 && bpmIn <= 240) res.bpm = bpmIn;
        st.textContent = '『' + title + '』 분석 완료 · ' + Math.round(res.dur) + '초 · 노트 ' + res.counts.melody.normal + '개 (NORMAL)';
        var song = registerSong(title, url, res, file);
        pendingUpload = null;
        toast('라이브러리에 추가했어요 · 곡 목록 맨 앞에 있어요', 3500);
        renderMyList();
      } else {
        pendingUpload = { title: title, url: url, res: res, file: file };
        st.textContent = '『' + title + '』 분석 완료 · ' + Math.round(res.dur) + '초';
        showUploadResult(pendingUpload);
      }
    }).catch(function (e) {
      bar.classList.remove('show');
      st.textContent = e.message || '분석하지 못했어요';
    });
  }

  function showUploadResult(u) {
    window.RhythmEngine.openModal('modalUserSong');
    $('#usTitle').textContent = u.title;
    $('#usMeta').textContent = '길이 ' + Math.round(u.res.dur) + '초 · 멜로디 NORMAL 노트 ' + u.res.counts.melody.normal
      + '개 · 가사 NORMAL 노트 ' + u.res.counts.lyric.normal + '개';
    var tags = $('#usTags');
    tags.innerHTML = '';
    ['easy', 'normal', 'difficult', 'crazy'].forEach(function (d) {
      var sp = document.createElement('span');
      sp.textContent = d.toUpperCase() + ' ' + u.res.counts.melody[d];
      tags.appendChild(sp);
    });
    $('#btnUsPlay').onclick = function () {
      var song = registerSong(u.title, u.url, u.res, u.file);
      window.RhythmEngine.closeModal('modalUserSong');
      window.RhythmEngine.closeModal('modalUpload');
      window.RhythmEngine.loadChart(song).then(function () {
        window.__rhythm.start(song, window.RhythmEngine.settings.diff, window.RhythmEngine.settings.note, { mode: 'solo' });
      });
    };
    $('#btnUsSave').onclick = function () {
      registerSong(u.title, u.url, u.res, u.file);
      window.RhythmEngine.closeModal('modalUserSong');
      toast('내 라이브러리에 저장했어요');
      renderMyList();
    };
  }

  function registerSong(title, url, res, file) {
    var song = window.RhythmEngine.registerCustomSong({
      id: 'u' + Date.now().toString(36),
      title: title, dur: res.dur, bpm: res.bpm || 120, url: url, charts: res.charts,
      c1: '#00e5ff', c2: '#ff2d95'
    });
    saveLibrary({ id: song.key, title: title, bpm: res.bpm || 120, dur: res.dur, charts: res.charts, file: file });
    return song;
  }

  /* --------------------------------------------------- local library ----- */
  var DB_NAME = 'rhythm_mine', STORE = 'songs';
  function dbOpen() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) { reject(new Error('no-idb')); return; }
      var req = window.indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }
  function saveLibrary(rec) {
    if (!mySongs.some(function (x) { return x.id === rec.id; })) mySongs.unshift(rec);
    dbOpen().then(function (db) {
      var tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(rec);
    }).catch(function () {});
  }
  function loadLibrary() {
    return dbOpen().then(function (db) {
      return new Promise(function (resolve) {
        var tx = db.transaction(STORE, 'readonly');
        var req = tx.objectStore(STORE).getAll();
        req.onsuccess = function () { resolve(req.result || []); };
        req.onerror = function () { resolve([]); };
      });
    }).catch(function () { return []; });
  }
  function deleteLibrary(id) {
    dbOpen().then(function (db) {
      var tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(id);
    }).catch(function () {});
  }

  var mySongs = [];
  function bootLibrary() {
    loadLibrary().then(function (rows) {
      mySongs = rows || [];
      rows.forEach(function (r) {
        if (!r.file) return;
        var url = URL.createObjectURL(r.file);
        window.RhythmEngine.registerCustomSong({
          id: r.id.replace(/^mine_/, ''), title: r.title, dur: r.dur, bpm: r.bpm,
          url: url, charts: r.charts
        });
      });
      renderMyList();
    });
  }

  function renderMyList() {
    ['#myList', '#myList2'].forEach(function (sel) {
      var box = $(sel);
      if (!box) return;
      box.innerHTML = '';
      if (!mySongs.length) {
        box.innerHTML = '<div class="tiny">아직 추가한 노래가 없어요.</div>';
        return;
      }
      mySongs.forEach(function (s) {
        var row = document.createElement('div');
        row.className = 'mycard';
        var ic = document.createElement('div'); ic.className = 'mi'; ic.textContent = '♪';
        var nm = document.createElement('div'); nm.className = 'mn';
        var b = document.createElement('b'); b.textContent = s.title;
        var sm = document.createElement('small');
        sm.textContent = Math.round(s.dur) + '초 · BPM ' + Math.round(s.bpm) + ' · 노트 ' + (s.charts.melody.normal || []).length;
        nm.appendChild(b); nm.appendChild(sm);
        var play = document.createElement('button'); play.textContent = '플레이';
        play.addEventListener('click', function () {
          var songs = window.RhythmEngine.songs();
          var song = songs.filter(function (x) { return x.key === s.id; })[0];
          if (!song) { toast('이 기기에서 다시 불러오는 중이에요'); return; }
          window.RhythmEngine.closeModal('modalUpload');
          window.RhythmEngine.closeModal('modalAddSong');
          window.RhythmEngine.loadChart(song).then(function () {
            window.__rhythm.start(song, window.RhythmEngine.settings.diff, window.RhythmEngine.settings.note, { mode: 'solo' });
          });
        });
        var del = document.createElement('button'); del.className = 'ghost'; del.textContent = '삭제';
        del.addEventListener('click', function () {
          deleteLibrary(s.id);
          mySongs = mySongs.filter(function (x) { return x.id !== s.id; });
          renderMyList();
          toast('삭제했어요');
        });
        row.appendChild(ic); row.appendChild(nm); row.appendChild(play); row.appendChild(del);
        box.appendChild(row);
      });
    });
  }

  function openUpload() {
    window.RhythmEngine.openModal('modalUpload');
    $('#anStatus').textContent = '파일을 고르면 분석을 시작해요.';
    $('#anBar').classList.remove('show');
    renderMyList();
  }
  function openAddSong() {
    window.RhythmEngine.openModal('modalAddSong');
    renderMyList();
  }

  bindTileDoc('btnUploadClose', function () { window.RhythmEngine.closeModal('modalUpload'); });
  bindTileDoc('btnAddSongClose', function () { window.RhythmEngine.closeModal('modalAddSong'); });
  bindTileDoc('btnUsClose', function () { window.RhythmEngine.closeModal('modalUserSong'); });

  /* ------------------------------------------------------------ redeem --- */
  bindTileDoc('btnRedeemGo', function () {
    var code = ($('#inpCode').value || '').trim();
    if (!code) return;
    var msg = $('#redeemMsg');
    msg.textContent = '확인하는 중…';
    api('redeem', { code: code }).then(function (r) {
      if (!r.ok) {
        msg.textContent = r.error === 'used' ? '이미 사용한 코드예요'
          : r.error === 'bad_code' ? '코드가 맞지 않아요' : '등록하지 못했어요';
        return;
      }
      if (r.admin) {
        msg.textContent = '관리자 권한이 열렸어요';
        adminToken = r.admin_token;
        window.RhythmEngine.closeModal('modalRedeem');
        openAdminPanel();
        return;
      }
      msg.textContent = r.message || '등록 완료!';
      if (r.user) applyUser(r.user);
      if (r.state) { Sync.init(r.state); }
      if (window.__rhythm && r.user) {
        var p = window.RhythmEngine.progress();
        p.gems = r.user.gems;
        if (r.boss) p.bossCleared[r.boss] = true;
        if (r.skins) (window.__rhythm.songs || []).forEach(function (s) { p.skins[s.key] = true; });
        window.__rhythm.saveProgress();
      }
      $('#inpCode').value = '';
      paintHome();
    }).catch(function (e) { console.error('redeem failed', e); msg.textContent = '등록하지 못했어요'; });
  });
  bindTileDoc('btnRedeemClose', function () { window.RhythmEngine.closeModal('modalRedeem'); });

  /* ------------------------------------------------------------- admin --- */
  var adminToken = '';
  function openAdmin() {
    window.RhythmEngine.openModal('modalAdmin');
    if (adminToken) openAdminPanel();
  }
  bindTileDoc('btnAdminLogin', function () {
    var code = ($('#inpAdminCode').value || '').trim();
    if (!code) return;
    api('redeem', { code: code }).then(function (r) {
      if (r.ok && r.admin) {
        adminToken = r.admin_token;
        window.__admintok = adminToken;
        openAdminPanel();
      } else {
        $('#adminMsg').textContent = '관리자 코드가 맞지 않아요';
      }
    }).catch(function () { $('#adminMsg').textContent = '확인하지 못했어요'; });
  });
  function openAdminPanel() {
    $('#adminGate').classList.add('hidden');
    $('#adminBody').classList.remove('hidden');
    loadAdminData();
  }
  function adminHeaders() { return { 'X-Admin': adminToken }; }
  function loadAdminData() {
    var box = $('#admUsers');
    box.innerHTML = '<div class="tiny">불러오는 중…</div>';
    api('admin/users', undefined, adminHeaders()).then(function (r) {
      if (!r.ok) { box.innerHTML = '<div class="tiny">관리자 세션이 끝났어요</div>'; return; }
      box.innerHTML = '';
      (r.users || []).forEach(function (u) {
        var row = document.createElement('div');
        row.className = 'arow';
        var nm = document.createElement('div'); nm.className = 'an';
        nm.textContent = u.nickname;
        var sm = document.createElement('small');
        sm.textContent = 'RP ' + fmt(u.rp) + ' · ' + (u.plays || 0) + '판 · #' + u.id;
        nm.appendChild(sm);
        var gemIn = document.createElement('input');
        gemIn.type = 'number'; gemIn.value = u.gems; gemIn.min = '0';
        gemIn.setAttribute('aria-label', '보석');
        var rpIn = document.createElement('input');
        rpIn.type = 'number'; rpIn.value = u.rp; rpIn.min = '0';
        rpIn.setAttribute('aria-label', 'RP');
        var save = document.createElement('button'); save.textContent = '저장';
        save.addEventListener('click', function () {
          api('admin/user', { id: u.id, gems: parseInt(gemIn.value, 10) || 0, rp: parseInt(rpIn.value, 10) || 0 },
            adminHeaders()).then(function (rr) {
            toast(rr.ok ? u.nickname + ' 저장했어요' : '저장하지 못했어요');
          });
        });
        row.appendChild(nm); row.appendChild(gemIn); row.appendChild(rpIn); row.appendChild(save);
        box.appendChild(row);
      });
      var rooms = $('#admRooms');
      rooms.textContent = (r.rooms || []).map(function (x) {
        return '#' + x.code + ' · ' + x.mode + ' · ' + x.members + '명 · ' + x.status;
      }).join('\n') || '방이 없어요';
    }).catch(function () { box.innerHTML = '<div class="tiny">불러오지 못했어요</div>'; });
  }
  bindTileDoc('btnAdminRefresh', function () { loadAdminData(); });
  bindTileDoc('btnAdminReset', function () {
    api('admin/reset_leaderboard', {}, adminHeaders()).then(function (r) {
      toast(r.ok ? '랭킹을 초기화했어요' : '실패했어요');
      loadAdminData();
    });
  });
  bindTileDoc('btnAdminClearRooms', function () {
    api('admin/clear_rooms', {}, adminHeaders()).then(function (r) {
      toast(r.ok ? '방을 모두 정리했어요' : '실패했어요');
      loadAdminData();
    });
  });
  bindTileDoc('btnAnnounceSave', function () {
    var text = ($('#inpAnnounce').value || '').trim();
    if (!text) return;
    api('admin/announce', { text: text }, adminHeaders()).then(function (r) {
      toast(r.ok ? '공지를 올렸어요' : '실패했어요');
      if (r.ok) { $('#inpAnnounce').value = ''; loadAnnouncements(); }
    });
  });
  bindTileDoc('btnAdminClose', function () { window.RhythmEngine.closeModal('modalAdmin'); });

  /* ------------------------------------------------------------ boot ----- */
  function bootIntro() {
    var nick = '';
    try { nick = window.localStorage.getItem(NICK_KEY) || ''; } catch (e) {}
    $('#introWho').textContent = nick
      ? nick + ' 님, 이어서 하시겠어요?'
      : '닉네임과 4자리 PIN으로 기록을 서버에 저장해요';
    if (nick) $('#btnIntroLogin').textContent = nick + ' · 로그인 / 계정 전환';
    screen('intro');
  }

  bindTileDoc('btnIntroStart', function () {
    if (token && me) { enterHome(true); return; }
    tryResume().then(function (ok) {
      if (ok) enterHome(true);
      else showAuth('login');
    });
  });
  bindTileDoc('btnIntroLogin', function () { showAuth('login'); });
  bindTileDoc('btnAuthBack', function () { bootIntro(); });
  bindTileDoc('btnAuthGo', authSubmit);
  $$('#authTabs button').forEach(function (b) {
    b.addEventListener('click', function () { setAuthTab(b.dataset.authtab); });
  });
  Array.prototype.forEach.call(document.querySelectorAll('.pin-row input'), function (inp, i, all) {
    inp.addEventListener('input', function () {
      inp.value = (inp.value || '').replace(/\D/g, '').slice(-1);
      if (inp.value && all[i + 1]) all[i + 1].focus();
      if (pinValue().length === 4) {
        var nickEl = $('#inpNick');
        if (nickEl && nickEl.value.trim().length >= 2) $('.pin-row input:last-child').blur();
      }
    });
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'Backspace' && !inp.value && all[i - 1]) all[i - 1].focus();
      if (e.key === 'Enter') authSubmit();
    });
  });
  bindTileDoc('inpNick', null);
  var nickEl = $('#inpNick');
  if (nickEl) {
    try { nickEl.value = window.localStorage.getItem(NICK_KEY) || ''; } catch (e) {}
    nickEl.addEventListener('keydown', function (e) { if (e.key === 'Enter') authSubmit(); });
  }

  /* ---- v7.6 glitch splash: circular progress + ▶ 게임 시작 gate -------
     The splash markup is in the HTML, so it is on screen from the first paint
     and cannot be beaten by a slow boot: the neon U.M emblem glitches while the
     SVG ring fills 0% -> 100% over ~1.5s (at most ~4.2s even when the network
     hangs). The ▶ 게임 시작 button stays hidden/disabled until the ring is
     full, and the splash leaves ONLY when the player taps it. */
  var splashEl = document.getElementById('v7Splash');
  var splRing = document.getElementById('v7SpRing');
  var splPct = document.getElementById('v7SpPct');
  var splMsg = document.getElementById('v7SpMsg');
  var splTip = document.getElementById('v7SpTip');
  var splGo = document.getElementById('v7SpGo');
  var splT0 = (window.performance && performance.now) ? performance.now() : Date.now();
  var nowFn = function () { return (window.performance && performance.now) ? performance.now() : Date.now(); };
  var SPL_MS = 1500;          /* ring 0 -> ~100% in this time */
  var SPL_BOOT_CAP = 92;      /* held here until the app has actually booted */
  var SPL_HARD = 4200;        /* never let a stuck boot keep the door shut */
  var splC = splRing ? (parseFloat(splRing.getAttribute('stroke-dasharray')) || 427.26) : 427.26;
  var splBooted = false, splReady = false, splLeaving = false, splRaf = 0;
  try {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) SPL_MS = 500;
  } catch (e) {}

  function splMsgFor(p) {
    if (p >= 92) return '거의 다 됐어요...';
    if (p >= 66) return '캐릭터 · 스킨 준비 중...';
    if (p >= 32) return '곡 데이터 불러오는 중...';
    return '리듬 엔진 불러오는 중...';
  }
  function splSet(p, msg) {
    p = Math.max(0, Math.min(100, p));
    if (splRing) splRing.setAttribute('stroke-dashoffset', (splC * (1 - p / 100)).toFixed(2));
    if (splPct) splPct.textContent = Math.round(p) + '%';
    if (msg && splMsg && splMsg.textContent !== msg) splMsg.textContent = msg;
    window.__splashPct = Math.round(p);
  }
  function splComplete() {
    if (splReady || !splashEl) return;
    splReady = true;
    splSet(100, '로딩 완료!');
    splashEl.classList.add('is-ready');
    splashEl.setAttribute('aria-label', 'Uvimmuwan beat 로딩 완료 · 게임 시작 버튼을 누르세요');
    if (splGo) {
      splGo.disabled = false;
      splGo.removeAttribute('aria-disabled');
      splGo.setAttribute('aria-label', '▶ 게임 시작');
    }
    if (splTip) splTip.textContent = '▶ 게임 시작을 눌러 주세요';
    window.__splashReady = true;
  }
  function splTick() {
    if (!splashEl || splReady) return;
    var el = Math.max(0, nowFn() - splT0);
    if (!splBooted && el >= SPL_HARD) splBooted = true;   /* a stuck boot may not lock the player out */
    var t = Math.min(1, el / SPL_MS);
    var eased = 1 - Math.pow(1 - t, 3);
    var p = Math.min(splBooted ? 100 : SPL_BOOT_CAP, eased * 100);
    if (p >= 100) { splComplete(); return; }
    splSet(p, splMsgFor(p));
    splRaf = requestAnimationFrame(splTick);
  }
  function splBootDone() {
    splBooted = true;
    if (!splashEl) return;
    if (!splRaf && !splReady) splRaf = requestAnimationFrame(splTick);
  }
  function leaveSplash() {
    if (!splashEl || splLeaving || !splReady) return;
    splLeaving = true;
    if (splRaf) { try { cancelAnimationFrame(splRaf); } catch (e) {} splRaf = 0; }
    var el = splashEl;
    splashEl = null;
    el.classList.add('out');
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 480);
    window.__splashDone = true;
  }
  if (splGo) {
    splGo.addEventListener('click', function (ev) { if (ev && ev.preventDefault) ev.preventDefault(); leaveSplash(); });
  }
  if (splashEl) {
    /* a safety net in case requestAnimationFrame is throttled (background tab) */
    setTimeout(splComplete, SPL_HARD + 900);
    splRaf = requestAnimationFrame(splTick);
  } else {
    splReady = true;
    window.__splashReady = true;
    window.__splashDone = true;
  }
  function start() {
    var files = $('#fileSong'), fileAdd = $('#fileAdd');
    if (files) files.addEventListener('change', function () { handleFile(files.files[0], 'upload'); });
    if (fileAdd) fileAdd.addEventListener('change', function () { handleFile(fileAdd.files[0], 'add'); });
    window.addEventListener('beforeunload', function () { Sync.flush(true); });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) Sync.flush(true);
    });
    /* the app boots behind the splash; the ring fills and ▶ 게임 시작 opens it */
    if (token) {
      tryResume().then(function (ok) {
        if (ok) enterHome(true);
        else bootIntro();
        splBootDone();
      }).catch(function () { bootIntro(); splBootDone(); });
    } else {
      bootIntro();
      splBootDone();
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
