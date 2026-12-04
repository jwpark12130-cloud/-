/* =========================================================================
   유뷤무환 리듬 마스터 · v6 additions
   - 7일 출석 선물 (출석 체크 · 매일 자동 안내)
   - 노트 스킨 뽑기 (1회/10회/하루 1회 무료, 중복 +30보석)
   - 자작곡 스튜디오 (WAV 합성 · 듣기 · 플레이 · 다운로드 · 공유 · 플레이리스트)
   - 곡별 랭킹
   - 게임 설정 보조 (스킨 미리보기)
   - 2분 스트레스 해소 자유 연타 모드
   기존 엔진(app.js)은 window.__rhythm 으로만 건드린다.
   ========================================================================= */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  var fmt = function (n) { return Math.round(n || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ','); };
  var E = null;                 // engine api (window.__rhythm)
  var booted = false;

  /* ------------------------------------------------------------ helpers -- */
  function engine() { return window.__rhythm || null; }
  function P() {
    if (!E) return null;
    if (typeof E.progress === 'function') return E.progress();
    if (E.progress) return E.progress;
    return (window.RhythmEngine && window.RhythmEngine.progress) ? window.RhythmEngine.progress() : null;
  }
  function save() { if (E) E.saveProgress(); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function dayStr(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function yesterdayStr() { return dayStr(new Date(Date.now() - 86400000)); }

  function sessionToken() {
    try { return window.localStorage.getItem('rhythm.token') || window.sessionStorage.getItem('rhythm.token') || ''; } catch (e) { return ''; }
  }
  function api(path, body, method) {
    var opt = { method: method || (body === undefined ? 'GET' : 'POST'), headers: {} };
    var t = sessionToken();
    if (t) opt.headers['X-Session'] = t;
    if (body !== undefined) {
      opt.headers['Content-Type'] = 'application/json';
      opt.body = JSON.stringify(body);
    }
    return fetch('api/' + path, opt).then(function (r) {
      return r.json().catch(function () { return { ok: false }; })
        .then(function (j) { j.status = r.status; return j; });
    });
  }
  function toast(msg, ms) {
    var el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove('show'); }, ms || 3200);
  }
  function showScreen(id) {
    $$('.screen').forEach(function (s) { s.classList.toggle('is-active', s.id === id); });
  }
  function openModal(id) { var el = document.getElementById(id); if (el) el.classList.add('show'); }
  function closeModal(id) { var el = document.getElementById(id); if (el) el.classList.remove('show'); }

  /* ======================================================================
     1. 출석 선물 (7일 사이클)
     ====================================================================== */
  var ATTEND_REWARDS = [
    { gems: 50,  icon: '💎', label: '50' },
    { gems: 80,  icon: '💎', label: '80' },
    { gems: 100, icon: '🛡', label: '100', item: 'shield', itemName: '미스 가드' },
    { gems: 120, icon: '💎', label: '120' },
    { gems: 150, icon: '🔥', label: '150', item: 'fever', itemName: '피버 x2' },
    { gems: 200, icon: '💎', label: '200' },
    { gems: 300, icon: '✨', label: '300', item: 'auto', itemName: '오토 퍼펙트' }
  ];

  function attendInfo() {
    var p = P();
    if (!p.attend || typeof p.attend !== 'object') p.attend = { last: '', streak: 0, total: 0 };
    var a = p.attend;
    var t = dayStr(), y = yesterdayStr();
    var claimedToday = a.last === t;
    var alive = claimedToday || a.last === y;
    var streak = alive ? (a.streak || 0) : 0;
    return { claimedToday: claimedToday, streak: streak, nextIdx: streak % 7, total: a.total || 0 };
  }

  function renderAttend() {
    var p = P();
    var info = attendInfo();
    var grid = $('#attendGrid');
    if (!grid) return;
    grid.innerHTML = '';
    ATTEND_REWARDS.forEach(function (rw, i) {
      var cell = document.createElement('div');
      cell.className = 'att';
      var done = i < info.nextIdx;
      if (done) cell.classList.add('done');
      if (!info.claimedToday && i === info.nextIdx) cell.classList.add('today');
      cell.innerHTML =
        '<div class="d">DAY ' + (i + 1) + '</div>' +
        '<div class="r">' + rw.icon + '</div>' +
        '<div class="g">+' + rw.label + '</div>' +
        '<div class="i">' + (rw.itemName ? rw.itemName : '💎') + '</div>';
      grid.appendChild(cell);
    });
    var dt = $('#attendDate');
    if (dt) dt.textContent = dayStr();
    var btn = $('#btnAttendClaim');
    if (btn) {
      btn.disabled = info.claimedToday;
      btn.textContent = info.claimedToday ? '오늘 선물 완료 ✓ (내일 또!)' : '오늘의 선물 받기 (+' + ATTEND_REWARDS[info.nextIdx].label + '💎)';
    }
    var msg = $('#attendMsg');
    if (msg) {
      msg.textContent = info.claimedToday
        ? '연속 ' + info.streak + '일째 · 7일 사이클 ' + ((info.streak - 1) % 7 + 1) + '/7'
        : (info.streak ? '연속 ' + info.streak + '일째예요 · 오늘 받으면 ' + (info.streak + 1) + '일' : '오늘부터 7일 연속 도전!');
    }
    var badge = $('#attendBadge');
    if (badge) badge.textContent = info.claimedToday ? '완료' : '받기';
    var g8 = $('#gemCount8');
    if (g8) g8.textContent = fmt(p.gems || 0);
  }

  function claimAttend() {
    var p = P();
    var info = attendInfo();
    if (info.claimedToday) { toast('오늘 출석은 이미 받았어요'); return false; }
    var rw = ATTEND_REWARDS[info.nextIdx];
    var a = p.attend;
    var y = yesterdayStr();
    a.streak = (a.last === y ? (a.streak || 0) : 0) + 1;
    a.last = dayStr();
    a.total = (a.total || 0) + 1;
    p.gems = (p.gems || 0) + rw.gems;
    if (rw.item) p.items[rw.item] = (p.items[rw.item] || 0) + 1;
    save();
    if (E) E.syncTopBar();
    renderAttend();
    toast('출석 ' + a.streak + '일째! 보석 +' + rw.gems + (rw.item ? ' · ' + rw.itemName + ' 1개' : '') + ' 💎', 4200);
    return true;
  }

  /* ======================================================================
     2. 노트 스킨 뽑기
     ====================================================================== */
  function rollSkin(onlyGood) {
    var skins = E.noteSkins;
    var pool = skins.filter(function (s) {
      return onlyGood ? s.rarity !== 'standard' : true;
    });
    var bag = [];
    pool.forEach(function (s) {
      var w = s.rarity === 'legend' ? 3 : s.rarity === 'rare' ? 9 : 16;
      for (var i = 0; i < w; i++) bag.push(s);
    });
    return bag[Math.floor(Math.random() * bag.length)];
  }

  function freeDrawAvailable() {
    var p = P();
    return p.gachaDay !== dayStr();
  }

  function drawGacha(times) {
    var p = P();
    times = times === 10 ? 10 : 1;
    var cost = times === 10 ? 1000 : 100;
    var isFree = times === 1 && freeDrawAvailable();
    if (!isFree && (p.gems || 0) < cost) {
      toast('보석이 부족해요 · 퀘스트나 출석으로 모아보세요');
      return false;
    }
    if (isFree) p.gachaDay = dayStr();
    else p.gems = (p.gems || 0) - cost;
    p.gachaPulls = (p.gachaPulls || 0) + times;

    var results = [];
    var gotGood = false;
    for (var i = 0; i < times; i++) {
      var last = (times === 10 && i === 9 && !gotGood);
      var s = rollSkin(last);
      if (s.rarity !== 'standard') gotGood = true;
      var dup = !!p.noteSkins[s.id];
      if (dup) p.gems = (p.gems || 0) + 30;
      else p.noteSkins[s.id] = true;
      results.push({ skin: s, dup: dup, free: isFree });
    }
    save();
    if (E) E.syncTopBar();
    renderGachaResults(results);
    renderGacha();
    var news = results.filter(function (r) { return !r.dup; }).length;
    toast((isFree ? '무료 뽑기! ' : times + '회 뽑기! ') + '새 스킨 ' + news + '개 · 중복 보석 +' + ((times - news) * 30), 4200);
    return true;
  }

  function renderGachaResults(results) {
    var box = $('#gachaResult');
    if (!box) return;
    box.innerHTML = '';
    results.forEach(function (r, i) {
      var card = document.createElement('div');
      card.className = 'gcard ' + r.skin.rarity;
      card.style.animationDelay = (i * 40) + 'ms';
      var cv = document.createElement('canvas');
      cv.width = 120; cv.height = 60;
      card.appendChild(cv);
      var b = document.createElement('b');
      b.textContent = r.skin.name;
      card.appendChild(b);
      var sm = document.createElement('small');
      sm.textContent = r.dup ? '+30💎' : (r.skin.rarity === 'legend' ? '전설' : r.skin.rarity === 'rare' ? '레어' : '기본');
      card.appendChild(sm);
      var tag = document.createElement('span');
      tag.className = r.dup ? 'dup' : 'new';
      tag.textContent = r.dup ? '중복' : 'NEW';
      card.appendChild(tag);
      card.addEventListener('click', function () {
        if (r.dup) return;
        equipSkin(r.skin.id);
      });
      box.appendChild(card);
      try { E.paintSkinPreview(cv, r.skin.id); } catch (e) {}
    });
  }

  function equipSkin(id) {
    var p = P();
    if (!p.noteSkins[id]) { toast('아직 보유하지 않은 스킨이에요'); return; }
    p.noteSkinEq = p.noteSkinEq === id ? '' : id;
    save();
    if (E) { E.syncSettingsUI(); E.syncTopBar(); }
    renderGacha();
    var sk = E.noteSkinById(p.noteSkinEq);
    toast(p.noteSkinEq ? '노트 스킨 장착 · ' + sk.name : '노트 스킨 해제');
  }

  function renderGacha() {
    var p = P();
    var free = freeDrawAvailable();
    var fb = $('#btnGachaFree');
    if (fb) {
      fb.disabled = !free;
      fb.textContent = free ? '🎁 오늘의 무료 뽑기' : '오늘 무료 뽑기 완료 ✓';
    }
    var g9 = $('#gemCount9');
    if (g9) g9.textContent = fmt(p.gems || 0);
    var gbox = $('#gachaGenres');
    if (gbox) {
      gbox.innerHTML = '';
      var songs = allSongs();
      E.genres.forEach(function (g) {
        var n = songs.filter(function (s) { return E.genreOfSong(s) === g.id; }).length;
        var sk = E.noteSkins.filter(function (s) { return s.genre === g.id && s.rarity !== 'standard'; }).length;
        var chip = document.createElement('span');
        chip.className = 'gchip';
        chip.innerHTML = '<b>' + g.icon + ' ' + g.name + '</b><small>' + n + '곡 · 전용 스킨 ' + sk + '종</small>';
        gbox.appendChild(chip);
      });
    }
    var cnt = $('#gachaCount');
    var ownedN = Object.keys(p.noteSkins || {}).length;
    if (cnt) cnt.textContent = ownedN + '/' + E.noteSkins.length;

    var grid = $('#gachaOwned');
    if (!grid) return;
    grid.innerHTML = '';
    E.noteSkins.forEach(function (s) {
      var owned = !!p.noteSkins[s.id];
      var eq = p.noteSkinEq === s.id;
      var card = document.createElement('div');
      card.className = 'sk2' + (eq ? ' on' : '') + (owned ? '' : ' locked');
      card.innerHTML =
        '<div class="rarn ' + s.rarity + '">' + (s.rarity === 'legend' ? 'LEGEND' : s.rarity === 'rare' ? 'RARE' : 'BASIC') + '</div>' +
        '<b>' + (owned ? s.name : '???') + '</b>' +
        '<small>' + (eq ? '장착 중' : owned ? '눌러서 장착' : E.genres.filter(function (g) { return g.id === s.genre; })[0] ? E.genres.filter(function (g) { return g.id === s.genre; })[0].name : '공용') + '</small>';
      var cv = document.createElement('canvas');
      cv.width = 110; cv.height = 50;
      card.insertBefore(cv, card.firstChild.nextSibling);
      if (owned) {
        card.addEventListener('click', function () { equipSkin(s.id); });
      }
      grid.appendChild(card);
      try { E.paintSkinPreview(cv, owned ? s.id : 'std_pill'); } catch (e) {}
    });
  }

  /* ======================================================================
     3. 자작곡 스튜디오 — WAV 합성 · 차트 생성
     ====================================================================== */
  var SR = 22050;

  var STUDIO_STYLES = {
    synthwave: { label: 'Synthwave', bpm: 104, bars: 16, root: 45, prog: [0, 5, 3, 7], scale: [0, 2, 3, 5, 7, 8, 10], lead: 'saw', bass: 'saw', kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...x.', pad: 0.10, arp: true, drive: 0.5, c1: '#ff2d95', c2: '#00e5ff' },
    edm: { label: 'EDM', bpm: 128, bars: 20, root: 45, prog: [0, 5, 8, 3], scale: [0, 2, 3, 5, 7, 8, 10], lead: 'square', bass: 'saw', kick: 'x...x...x...x...', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', pad: 0.07, arp: true, drive: 0.7, c1: '#7c5cff', c2: '#00ffb3' },
    rock: { label: 'Rock', bpm: 140, bars: 18, root: 40, prog: [0, 5, 3, 7], scale: [0, 2, 4, 5, 7, 9, 11], lead: 'saw', bass: 'square', kick: 'x.x.x.x.x.x.x.x.', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', pad: 0.03, drive: 0.9, c1: '#ff3b5c', c2: '#ffd166' },
    lofi: { label: 'Lo-fi', bpm: 76, bars: 12, root: 45, prog: [0, 3, 5, 7], scale: [0, 2, 3, 5, 7, 8, 10], lead: 'sine', bass: 'triangle', kick: 'x.......x.......', snare: '....x.......x...', hat: '..x...x...x..x..', pad: 0.16, swing: 0.13, drive: 0.18, c1: '#c7a17a', c2: '#7c8cff' },
    ballad: { label: 'Ballad', bpm: 72, bars: 12, root: 48, prog: [0, 5, 3, 7], scale: [0, 2, 3, 5, 7, 8, 10], lead: 'sine', bass: 'triangle', kick: 'x.......x.......', snare: '........x.......', hat: '..x.......x.....', pad: 0.2, drive: 0.1, c1: '#ffc2e0', c2: '#a78bfa' },
    chiptune: { label: 'Chiptune', bpm: 150, bars: 20, root: 48, prog: [0, 5, 3, 7], scale: [0, 2, 3, 5, 7, 8, 10], lead: 'square', bass: 'square', kick: 'x...x...x...x...', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', pad: 0.02, arp: true, drive: 0.3, c1: '#7cff6b', c2: '#00e5ff' }
  };
  var STYLE_KEYS = Object.keys(STUDIO_STYLES);

  function hashStr(s) {
    var h = 2166136261 >>> 0;
    s = String(s || '');
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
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
  var NOISE = (function () {
    var r = mulberry32(20261203), b = new Float32Array(SR);
    for (var i = 0; i < SR; i++) b[i] = r() * 2 - 1;
    return b;
  })();

  function waveAt(type, phase) {
    var p = phase - Math.floor(phase);
    if (type === 'sine') return Math.sin(p * Math.PI * 2);
    if (type === 'square') return p < 0.5 ? 0.8 : -0.8;
    if (type === 'saw') return 2 * p - 1;
    return 1 - 4 * Math.abs(p - 0.5);
  }

  function addTone(buf, t, dur, freq, amp, wave, decay, vib) {
    var s0 = Math.floor(t * SR), n = Math.floor(dur * SR);
    if (n <= 0) return;
    for (var i = 0; i < n; i++) {
      var idx = s0 + i;
      if (idx < 0 || idx >= buf.length) continue;
      var tt = i / SR;
      var env = Math.min(1, tt / 0.006) * Math.pow(1 - i / n, decay || 1.2);
      var f = freq * (1 + (vib ? Math.sin(tt * 26) * 0.0025 : 0)) * (1 - tt * 0.03);
      buf[idx] += waveAt(wave, f * tt) * amp * env;
    }
  }
  function addKick(buf, t, amp) {
    var s0 = Math.floor(t * SR), n = Math.floor(0.28 * SR);
    for (var i = 0; i < n; i++) {
      var idx = s0 + i;
      if (idx < 0 || idx >= buf.length) continue;
      var tt = i / SR;
      var ph = 2 * Math.PI * (44 * tt + (150 - 44) * (1 - Math.exp(-tt * 20)) / 20);
      buf[idx] += Math.sin(ph) * amp * Math.exp(-tt * 8.5);
    }
  }
  function addSnare(buf, t, amp) {
    var s0 = Math.floor(t * SR), n = Math.floor(0.2 * SR);
    for (var i = 0; i < n; i++) {
      var idx = s0 + i;
      if (idx < 0 || idx >= buf.length) continue;
      var tt = i / SR;
      var nz = NOISE[(i * 7 + s0) % SR];
      buf[idx] += (nz * 0.7 + Math.sin(2 * Math.PI * 185 * tt) * 0.3) * amp * Math.exp(-tt * 22);
    }
  }
  function addHat(buf, t, amp) {
    var s0 = Math.floor(t * SR), n = Math.floor(0.06 * SR);
    for (var i = 0; i < n; i++) {
      var idx = s0 + i;
      if (idx < 0 || idx >= buf.length) continue;
      var tt = i / SR;
      var nz = NOISE[(i * 13 + s0 * 3) % SR];
      buf[idx] += nz * amp * Math.exp(-tt * 70);
    }
  }

  function splitLyrics(txt) {
    return String(txt || '').split(/\r?\n/).map(function (l) { return l.trim(); })
      .filter(function (l) { return l.length; }).slice(0, 12);
  }
  function syllableCount(line) {
    var m = String(line).replace(/[\s\.,!?~"'()\-]/g, '');
    return Math.max(1, Math.min(40, m.length));
  }
  var freqOf = function (midi) { return 440 * Math.pow(2, (midi - 69) / 12); };

  var renderCache = {};
  function makeSong(spec) {
    var key = [spec.seed, spec.style, spec.bars, spec.bpm].join('|');
    if (renderCache[key]) return renderCache[key];
    var st = STUDIO_STYLES[spec.style] || STUDIO_STYLES.synthwave;
    var bpm = clamp(spec.bpm || st.bpm, 50, 190);
    var bars = clamp(spec.bars || st.bars, 4, 48);
    var spb = 60 / bpm;
    var dur = bars * 4 * spb + 1.4;
    var n = Math.ceil(dur * SR);
    var buf = new Float32Array(n);
    var R = mulberry32(hashStr(spec.seed + '|' + spec.style + '|' + bars));
    var lines = splitLyrics(spec.lyrics);
    var syll = lines.reduce(function (a, l) { return a + syllableCount(l); }, 0) || (bars * 6);
    var steps = bars * 8;
    var density = clamp((syll / Math.max(1, steps)) * 1.6, 0.34, 0.95);

    var melody = [];
    var motif = [];
    var motifBar = -1;

    for (var bar = 0; bar < bars; bar++) {
      var chord = st.prog[bar % st.prog.length];
      var rootMidi = st.root + chord;
      if (bar % 2 === 0 || !motif.length) {
        /* 새 2마디 모티프: 8분음표 16칸 중 density만큼 */
        motif = [];
        for (var s = 0; s < 16; s++) {
          var pick = R() < density * (s % 2 === 0 ? 1.45 : 0.75);
          if (pick) {
            var deg = Math.floor(R() * st.scale.length);
            var oct = R() < 0.28 ? 12 : 0;
            motif.push({ step: s, deg: deg, oct: oct, len: R() < 0.24 ? 2 : 1 });
          }
        }
        if (!motif.length) motif.push({ step: 0, deg: 0, oct: 0, len: 2 });
        motifBar = bar;
      }
      for (var m = 0; m < motif.length; m++) {
        var mo = motif[m];
        var t = bar * 4 * spb + mo.step * spb * 0.5;
        var midi = rootMidi + 12 + st.scale[mo.deg % st.scale.length] + mo.oct;
        var len = mo.len * spb * 0.5;
        melody.push({ t: t, midi: midi, dur: len });
        /* 또렷한 보컬 리드 라인 + 따뜻한 배음 코러스 */
        addTone(buf, t, len * 0.96, freqOf(midi), 0.28, st.lead, 1.25, true);
        addTone(buf, t, len * 0.94, freqOf(midi) * 1.004, 0.11, 'sine', 0.9, true);
        addTone(buf, t, len * 0.90, freqOf(midi + 12), 0.06, 'triangle', 1.8, false);
      }
      /* 베이스 */
      var bassSteps = st.label === 'Rock' ? [0, 3, 4, 6, 7] : [0, 4];
      bassSteps.forEach(function (bs) {
        var bt = bar * 4 * spb + bs * spb * 0.5;
        addTone(buf, bt, spb * 0.85, freqOf(rootMidi - 12), 0.24, st.bass, 1.4, false);
      });
      /* 패드 (발라드/로파이 중심) */
      if (st.pad > 0.03) {
        var tones = [0, 3, 7].map(function (v) {
          return st.prog[bar % st.prog.length] % 2 === 0 ? v : v - 1;
        });
        [0, 4, 7].forEach(function (v) {
          addTone(buf, bar * 4 * spb, spb * 3.9, freqOf(rootMidi + 12 + v), st.pad * 0.5, 'sine', 0.6, false);
        });
      }
      /* 아르페지오 (후반부) */
      if (st.arp && bar >= bars * 0.45) {
        for (var a = 0; a < 8; a++) {
          var at = bar * 4 * spb + a * spb * 0.5;
          var an = rootMidi + 24 + [0, 3, 7, 12][a % 4];
          addTone(buf, at, spb * 0.42, freqOf(an), 0.045, 'square', 2.4, false);
        }
      }
      /* 드럼 (16분 스텝) */
      for (var d = 0; d < 16; d++) {
        var dt2 = bar * 4 * spb + d * spb * 0.25 + (st.swing && d % 2 ? st.swing * spb * 0.25 : 0);
        if (st.kick.charAt(d) === 'x') addKick(buf, dt2, 0.55);
        if (st.snare.charAt(d) === 'x') addSnare(buf, dt2, 0.30);
        if (st.hat.charAt(d) === 'x') addHat(buf, dt2, 0.14);
      }
    }

    /* 정규화 + 소프트 클리핑 */
    var peak = 0;
    for (var i2 = 0; i2 < n; i2++) { var av = Math.abs(buf[i2]); if (av > peak) peak = av; }
    var norm = peak > 0 ? 0.92 / peak : 1;
    var out = new Int16Array(n);
    for (var i3 = 0; i3 < n; i3++) {
      var x = buf[i3] * norm;
      x = Math.tanh(x * 1.25);
      out[i3] = Math.max(-32767, Math.min(32767, Math.round(x * 32767)));
    }

    var timedLyrics = [];
    if (lines.length) {
      var t0 = 2.4, span = Math.max(2, dur - 4.4);
      lines.forEach(function (line, i) {
        timedLyrics.push([+(t0 + (span * i) / lines.length).toFixed(2), line]);
      });
    }

    var charts = buildStudioCharts(melody, spb, dur, st);
    var result = {
      dur: +dur.toFixed(2), bpm: bpm, bars: bars, style: spec.style, seed: spec.seed,
      samples: out, lyrics: timedLyrics, lines: lines, charts: charts,
      c1: st.c1, c2: st.c2, label: st.label
    };
    renderCache[key] = result;
    return result;
  }

  function buildStudioCharts(melody, spb, dur, st) {
    var notes = melody.slice().sort(function (a, b) { return a.t - b.t; });
    function mk(list) {
      var out = [];
      var lastLane = -1, lastT = -9;
      list.forEach(function (mn) {
        if (mn.t < 1.2 || mn.t > dur - 1.2) return;
        var pc = ((mn.midi % 12) + 12) % 12;
        var lane = pc % 4;
        if (lane === lastLane && mn.t - lastT < 0.22) lane = (lane + 1) % 4;
        if (lane === lastLane) lane = (lane + 2) % 4;
        var hold = mn.dur > spb * 0.85 ? +(Math.min(1.2, mn.dur * 0.9)).toFixed(2) : 0;
        out.push([+mn.t.toFixed(3), lane, hold]);
        lastLane = lane; lastT = mn.t;
      });
      return out;
    }
    var all = mk(notes);
    var bassNotes = [];
    for (var bt = 2.8; bt < dur - 1.5; bt += spb * 2) {
      bassNotes.push([+bt.toFixed(3), Math.floor(bt / spb) % 4, 0]);
    }
    var easy = all.filter(function (x, i) { return i % 4 === 0; });
    /* easy는 너무 성겨도 최소 12개는 남긴다 */
    if (easy.length < 12) easy = all.filter(function (x, i) { return i % 2 === 0; });
    var normal = all.filter(function (x, i) { return i % 3 !== 2; }).concat(bassNotes.filter(function (x, i) { return i % 2 === 0; }));
    var difficult = all.concat(bassNotes);
    var crazy = all.concat(bassNotes);
    /* crazy: 마디 사이에 오프비트를 더한다 */
    var beat = spb;
    for (var t = 2; t < dur - 2; t += beat) {
      crazy.push([+(t + beat * 0.5).toFixed(3), (Math.floor(t / beat) + 2) % 4, 0]);
    }
    [easy, normal, difficult, crazy].forEach(function (arr) { arr.sort(function (a, b) { return a[0] - b[0]; }); });
    [easy, normal, difficult, crazy].forEach(function (arr) {
      var lastT = -9, lastL = -1;
      for (var i = 0; i < arr.length; i++) {
        if (Math.abs(arr[i][0] - lastT) < 0.055 && arr[i][1] === lastL) arr[i][1] = (arr[i][1] + 2) % 4;
        lastT = arr[i][0]; lastL = arr[i][1];
      }
    });
    return {
      melody: { easy: easy, normal: normal, difficult: difficult, crazy: crazy },
      lyric: {
        easy: easy.slice(), normal: normal.slice(), difficult: difficult.slice(), crazy: crazy.slice()
      }
    };
  }

  function encodeWav(int16, sampleRate) {
    var bytes = 44 + int16.length * 2;
    var ab = new ArrayBuffer(bytes);
    var dv = new DataView(ab);
    function str(o, s) { for (var i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); }
    str(0, 'RIFF'); dv.setUint32(4, bytes - 8, true); str(8, 'WAVE');
    str(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true);
    dv.setUint16(22, 1, true); dv.setUint32(24, sampleRate, true);
    dv.setUint32(28, sampleRate * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
    str(36, 'data'); dv.setUint32(40, int16.length * 2, true);
    for (var i = 0; i < int16.length; i++) dv.setInt16(44 + i * 2, int16[i], true);
    return new Blob([ab], { type: 'audio/wav' });
  }

  function downloadBlob(blob, name) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      try { document.body.removeChild(a); URL.revokeObjectURL(url); } catch (e) {}
    }, 5000);
  }

  var studio = { spec: null, song: null, blobUrl: null, wavBlob: null, raf: 0, tts: {}, spoken: {} };

  /* ---- v7.5 · 가사 TTS + 노래방 싱크 -----------------------------------
     The melody is always the real synthesized WAV.  Optionally each lyric line
     is also read out by the device voice (speechSynthesis) in time with the
     audio, and the line being sung is highlighted like karaoke.  Everything is
     feature-detected: a WebView without speechSynthesis (or a headless test
     browser) simply stays silent instead of throwing. */
  function ttsSupported() {
    try { return !!(window.speechSynthesis && window.SpeechSynthesisUtterance); } catch (e) { return false; }
  }
  function ttsOn() {
    var cb = $('#stTts');
    return !!(cb && cb.checked);
  }
  function ttsStop() {
    if (!ttsSupported()) return;
    try { window.speechSynthesis.cancel(); } catch (e) {}
    studio.spoken = {};
  }
  function ttsSay(text) {
    if (!ttsSupported() || !text) return false;
    try {
      var u = new window.SpeechSynthesisUtterance(String(text).slice(0, 180));
      u.lang = 'ko-KR';
      u.rate = 0.98;
      u.pitch = 1.06;
      u.volume = 1;
      window.speechSynthesis.speak(u);
      return true;
    } catch (e) { return false; }
  }


  function readStudioSpec() {
    var title = ($('#stTitle').value || '').trim() || '나의 자작곡';
    var style = $('#stStyle').value || 'synthwave';
    var lyrics = ($('#stLyrics').value || '').slice(0, 600);
    var st = STUDIO_STYLES[style] || STUDIO_STYLES.synthwave;
    return { title: title.slice(0, 40), style: style, lyrics: lyrics, bpm: st.bpm, bars: st.bars,
             seed: 'cs_' + hashStr(title + '|' + style + '|' + lyrics + '|' + (studio.salt || 1)).toString(36) };
  }

  function studioStatus(msg, cls) {
    var el = $('#studioStatus');
    if (!el) return;
    el.textContent = msg;
    el.className = 'studio-status' + (cls ? ' ' + cls : '');
  }

  function buildStudio(forceNew) {
    if (forceNew) studio.salt = Date.now() % 100000;
    var spec = readStudioSpec();
    studio.spec = spec;
    var res = makeSong(spec);
    studio.res = res;
    studio.songKey = 'studio_' + spec.seed;
    if (studio.blobUrl) { try { URL.revokeObjectURL(studio.blobUrl); } catch (e) {} }
    studio.wavBlob = encodeWav(res.samples, SR);
    studio.blobUrl = URL.createObjectURL(studio.wavBlob);
    var au = $('#studioAudio');
    if (au) { au.src = studio.blobUrl; au.classList.add('show'); }
    studioStatus('🎵 ' + spec.title + ' · ' + res.label + ' · ' + Math.round(res.dur) + '초 · ' +
      '노트 EASY ' + res.charts.melody.easy.length + ' / CRAZY ' + res.charts.melody.crazy.length, 'ok');
    renderStudioLyrics(res);
    return res;
  }

  function renderStudioLyrics(res) {
    var box = $('#studioLyrics');
    if (!box) return;
    box.innerHTML = '';
    if (!res.lyrics.length) {
      box.innerHTML = '<div class="tiny">가사를 넣으면 이곳에 시간에 맞춰 표시됩니다.</div>';
      return;
    }
    res.lyrics.forEach(function (ln, i) {
      var d = document.createElement('div');
      d.className = 'ln';
      d.dataset.i = String(i);
      var em = document.createElement('em');
      em.textContent = Math.floor(ln[0] / 60) + ':' + pad2(Math.floor(ln[0] % 60));
      d.appendChild(em);
      d.appendChild(document.createTextNode(ln[1]));
      box.appendChild(d);
    });
  }

  function karaokeLoop() {
    var au = $('#studioAudio');
    if (!au || !studio.res) return;
    var box = $('#studioLyrics');
    if (box) {
      var t = au.currentTime;
      var idx = -1;
      var lines = studio.res.lyrics || [];
      lines.forEach(function (ln, i) { if (ln[0] <= t + 0.15) idx = i; });
      $$('#studioLyrics .ln').forEach(function (el, i) {
        el.classList.toggle('on', i === idx);
        if (i === idx) {
          var from = lines[i][0];
          var to = (i + 1 < lines.length) ? lines[i + 1][0] : Math.max(from + 1.2, (studio.res.dur || from + 2));
          var prog = Math.max(0, Math.min(1, (t - from) / Math.max(0.4, to - from)));
          el.style.setProperty('--k', prog.toFixed(3));
        } else {
          el.style.removeProperty('--k');
        }
      });
      /* optional voice: read each line when its turn comes */
      if (idx >= 0 && au.playing && ttsOn() && ttsSupported() && !studio.spoken[idx]) {
        studio.spoken[idx] = 1;
        ttsSay(lines[idx][1]);
      }
    }
    if (!au.paused && !au.ended) studio.raf = requestAnimationFrame(karaokeLoop);
  }

  function studioSong() {
    var res = studio.res;
    if (!res) return null;
    var spec = studio.spec;
    var song = E.registerCustomSong({
      id: studio.songKey.replace(/^studio_/, ''),
      title: spec.title, dur: res.dur, bpm: res.bpm, url: studio.blobUrl,
      charts: res.charts, lyrics: res.lyrics, c1: res.c1, c2: res.c2,
      badge: '자', tag: res.label + ' · 자작곡'
    });
    studio.song = song;
    return song;
  }

  function playStudioSong() {
    if (!studio.res) buildStudio(false);
    var song = studioSong();
    if (!song) { toast('곡을 만들지 못했어요'); return; }
    closeModal('modalStudio');
    var diff = (E.settings.diff || 'normal');
    var note = (E.settings.note || 'melody');
    E.loadChart(song).then(function () {
      E.start(song, diff, note, { mode: 'solo' });
    });
  }

  function saveStudioSong() {
    var p = P();
    if (!studio.res) return false;
    var spec = studio.spec;
    if (!p.mySongs) p.mySongs = [];
    var id = 'cs_' + hashStr(spec.title + spec.style + spec.lyrics).toString(36);
    var rec = { id: id, title: spec.title, style: spec.style, seed: spec.seed, bpm: studio.res.bpm,
                bars: studio.res.bars, lyrics: spec.lyrics, dur: studio.res.dur, at: Date.now() };
    var at = -1;
    p.mySongs.forEach(function (x, i) { if (x.id === id) at = i; });
    if (at >= 0) p.mySongs[at] = rec; else p.mySongs.unshift(rec);
    p.mySongs = p.mySongs.slice(0, 20);
    p.stats.customSongs = (p.stats.customSongs || 0) + (at >= 0 ? 0 : 1);
    save();
    renderStudioMine();
    toast('내 자작곡에 저장했어요 · ' + spec.title);
    return true;
  }

  function renderStudioMine() {
    var box = $('#studioMine');
    if (!box) return;
    var p = P();
    var list = p.mySongs || [];
    box.innerHTML = '';
    if (!list.length) { box.innerHTML = '<div class="tiny">아직 저장한 자작곡이 없어요.</div>'; return; }
    list.forEach(function (rec) {
      var row = document.createElement('div');
      row.className = 'mycard';
      var ic = document.createElement('div');
      ic.className = 'mi';
      ic.textContent = '자';
      var nm = document.createElement('div');
      nm.className = 'mn';
      var b = document.createElement('b');
      b.textContent = rec.title;
      var sm = document.createElement('small');
      sm.textContent = (STUDIO_STYLES[rec.style] || {}).label + ' · ' + Math.round(rec.dur) + '초 · BPM ' + Math.round(rec.bpm);
      nm.appendChild(b); nm.appendChild(sm);
      var play = document.createElement('button');
      play.textContent = '플레이';
      play.addEventListener('click', function () {
        studio.spec = { title: rec.title, style: rec.style, lyrics: rec.lyrics, bpm: rec.bpm, bars: rec.bars, seed: rec.seed };
        studio.salt = null;
        studio.res = makeSong(studio.spec);
        studio.songKey = 'studio_' + rec.seed;
        if (studio.blobUrl) { try { URL.revokeObjectURL(studio.blobUrl); } catch (e) {} }
        studio.wavBlob = encodeWav(studio.res.samples, SR);
        studio.blobUrl = URL.createObjectURL(studio.wavBlob);
        playStudioSong();
      });
      var del = document.createElement('button');
      del.className = 'ghost';
      del.textContent = '삭제';
      del.addEventListener('click', function () {
        var pp = P();
        pp.mySongs = (pp.mySongs || []).filter(function (x) { return x.id !== rec.id; });
        save();
        renderStudioMine();
        toast('자작곡을 지웠어요');
      });
      row.appendChild(ic); row.appendChild(nm); row.appendChild(play); row.appendChild(del);
      box.appendChild(row);
    });
  }

  function shareStudioSong() {
    if (!studio.res) buildStudio(false);
    var spec = studio.spec;
    api('custom_songs', {
      title: spec.title, style: spec.style, seed: spec.seed, bpm: studio.res.bpm,
      bars: studio.res.bars, lyrics: spec.lyrics, dur: studio.res.dur
    }).then(function (r) {
      if (!r.ok) {
        studioStatus(r.error === 'no_session' ? '공유하려면 로그인이 필요해요' : '공유하지 못했어요 (' + (r.error || r.status) + ')', 'err');
        return;
      }
      studioStatus('🌐 공유 완료! 「' + spec.title + '」 이제 누구나 공유 곡에서 듣고 플레이할 수 있어요.', 'ok');
      toast('자작곡을 공유했어요 🌐');
      loadShared();
    }).catch(function () { studioStatus('공유하지 못했어요', 'err'); });
  }

  function playShared(rec) {
    var spec = { title: rec.title, style: rec.style, lyrics: rec.lyrics || '', bpm: rec.bpm, bars: rec.bars, seed: rec.seed };
    var res = makeSong(spec);
    studio.spec = spec; studio.res = res; studio.salt = null;
    studio.songKey = 'studio_' + rec.seed;
    if (studio.blobUrl) { try { URL.revokeObjectURL(studio.blobUrl); } catch (e) {} }
    studio.wavBlob = encodeWav(res.samples, SR);
    studio.blobUrl = URL.createObjectURL(studio.wavBlob);
    var song = studioSong();
    closeModal('modalStudio');
    E.loadChart(song).then(function () {
      E.start(song, E.settings.diff || 'normal', E.settings.note || 'melody', { mode: 'solo' });
    });
  }

  function listenShared(rec) {
    var spec = { title: rec.title, style: rec.style, lyrics: rec.lyrics || '', bpm: rec.bpm, bars: rec.bars, seed: rec.seed };
    var res = makeSong(spec);
    var blob = encodeWav(res.samples, SR);
    var url = URL.createObjectURL(blob);
    if (studio.blobUrl) { try { URL.revokeObjectURL(studio.blobUrl); } catch (e) {} }
    studio.blobUrl = url; studio.wavBlob = blob; studio.res = res; studio.spec = spec;
    var au = $('#studioAudio');
    if (au) { au.src = url; au.classList.add('show'); au.play().then(function () { karaokeLoop(); }).catch(function () {}); }
    toast('공유 곡 재생 · ' + rec.title);
  }

  function loadShared() {
    var box = $('#sharedList');
    var st = $('#sharedStatus');
    if (!box) return;
    box.innerHTML = '<div class="tiny">불러오는 중…</div>';
    api('custom_songs').then(function (r) {
      if (!r.ok) { box.innerHTML = '<div class="tiny">공유 곡을 불러오지 못했어요</div>'; return; }
      var list = r.songs || [];
      if (st) st.textContent = list.length ? list.length + '곡이 공유되어 있어요' : '아직 공유된 곡이 없어요 · 첫 곡을 공유해보세요!';
      box.innerHTML = '';
      list.forEach(function (rec) {
        var row = document.createElement('div');
        row.className = 'mycard';
        var ic = document.createElement('div');
        ic.className = 'mi';
        ic.textContent = '🌐';
        var nm = document.createElement('div');
        nm.className = 'mn';
        var b = document.createElement('b');
        b.textContent = rec.title;
        var sm = document.createElement('small');
        sm.textContent = (STUDIO_STYLES[rec.style] || {}).label + ' · ' + rec.by + (rec.mine ? ' (나)' : '') + ' · ' + Math.round(rec.dur) + '초';
        nm.appendChild(b); nm.appendChild(sm);
        var listen = document.createElement('button');
        listen.textContent = '듣기';
        listen.addEventListener('click', function () { listenShared(rec); });
        var play = document.createElement('button');
        play.textContent = '플레이';
        play.addEventListener('click', function () { playShared(rec); });
        var dl = document.createElement('button');
        dl.className = 'ghost';
        dl.textContent = 'WAV';
        dl.addEventListener('click', function () {
          var res = makeSong({ title: rec.title, style: rec.style, lyrics: rec.lyrics || '', bpm: rec.bpm, bars: rec.bars, seed: rec.seed });
          downloadBlob(encodeWav(res.samples, SR), rec.title.replace(/[\\/:*?"<>|]/g, '_') + '.wav');
          toast('WAV 다운로드를 시작했어요');
        });
        row.appendChild(ic); row.appendChild(nm); row.appendChild(listen); row.appendChild(play); row.appendChild(dl);
        box.appendChild(row);
      });
    }).catch(function () { box.innerHTML = '<div class="tiny">공유 곡을 불러오지 못했어요</div>'; });
  }

  /* ------------------------------------------------------------ playlists -- */
  function allSongs() {
    return (E && E.songs) ? E.songs : (window.RHYTHM_SONGS || []);
  }
  function songTitle(key) {
    var s = allSongs().filter(function (x) { return x.key === key; })[0];
    if (s) return s.title;
    var p = P();
    var mine = (p.mySongs || []).filter(function (x) { return x.key === key || x.id === key; })[0];
    return mine ? mine.title : key;
  }
  function ensurePlaylists() {
    var p = P();
    if (!Array.isArray(p.playlists)) p.playlists = [];
    return p.playlists;
  }
  function renderPlaylists() {
    var box = $('#plList');
    if (!box) return;
    var pls = ensurePlaylists();
    box.innerHTML = '';
    if (!pls.length) { box.innerHTML = '<div class="tiny">아직 플레이리스트가 없어요.</div>'; }
    pls.forEach(function (pl) {
      var card = document.createElement('div');
      card.className = 'plcard';
      var head = document.createElement('div');
      head.className = 'phead';
      var b = document.createElement('b');
      b.textContent = '🎧 ' + pl.name + ' (' + (pl.songs || []).length + ')';
      var del = document.createElement('button');
      del.textContent = '삭제';
      del.addEventListener('click', function () {
        var p = P();
        p.playlists = ensurePlaylists().filter(function (x) { return x.id !== pl.id; });
        save(); renderPlaylists();
        toast('플레이리스트를 지웠어요');
      });
      head.appendChild(b); head.appendChild(del);
      card.appendChild(head);
      (pl.songs || []).forEach(function (key) {
        var row = document.createElement('div');
        row.className = 'psong';
        var nm = document.createElement('span');
        nm.textContent = songTitle(key);
        var play = document.createElement('button');
        play.className = 'pp';
        play.textContent = '▶';
        play.addEventListener('click', function () {
          var song = allSongs().filter(function (x) { return x.key === key; })[0];
          if (!song) { toast('이 기기에서 찾지 못한 곡이에요 (자작곡은 스튜디오에서 재생)'); return; }
          closeModal('modalStudio');
          E.loadChart(song).then(function () {
            E.start(song, E.settings.diff || 'normal', E.settings.note || 'melody', { mode: 'solo' });
          });
        });
        var rm = document.createElement('button');
        rm.textContent = '✕';
        rm.addEventListener('click', function () {
          var p = P();
          var target = ensurePlaylists().filter(function (x) { return x.id === pl.id; })[0];
          if (target) target.songs = target.songs.filter(function (x) { return x !== key; });
          save(); renderPlaylists();
        });
        row.appendChild(nm); row.appendChild(play); row.appendChild(rm);
        card.appendChild(row);
      });
      box.appendChild(card);
    });
    /* selects */
    var selPl = $('#plTarget');
    if (selPl) {
      var cur = selPl.value;
      selPl.innerHTML = '';
      pls.forEach(function (pl) {
        var o = document.createElement('option');
        o.value = pl.id; o.textContent = pl.name;
        selPl.appendChild(o);
      });
      if (cur) selPl.value = cur;
    }
    var selS = $('#plSongSel');
    if (selS && !selS.dataset.filled) {
      selS.dataset.filled = '1';
      allSongs().forEach(function (s) {
        var o = document.createElement('option');
        o.value = s.key; o.textContent = s.title + ' · ' + (s.custom ? '내 노래' : s.practice ? '연습곡' : '원곡');
        selS.appendChild(o);
      });
      (P().mySongs || []).forEach(function (s) {
        var o = document.createElement('option');
        o.value = s.key || s.id; o.textContent = s.title + ' · 자작곡';
        selS.appendChild(o);
      });
    }
  }

  /* ======================================================================
     4. 곡별 랭킹
     ====================================================================== */
  function fillRankSongSelect() {
    var sel = $('#rankSongSel');
    if (!sel || sel.dataset.filled) return;
    sel.dataset.filled = '1';
    allSongs().forEach(function (s) {
      var o = document.createElement('option');
      o.value = s.key;
      o.textContent = (s.practice ? '🎯 ' : '') + s.title;
      sel.appendChild(o);
    });
  }

  function loadSongRank(key) {
    var box = $('#songRankBody');
    if (!box) return;
    box.innerHTML = '<div class="lb-empty">불러오는 중…</div>';
    api('song_leaderboard/' + encodeURIComponent(key)).then(function (r) {
      if (!r.ok) { box.innerHTML = '<div class="lb-empty">랭킹을 불러오지 못했어요</div>'; return; }
      var rows = r.rows || [];
      if (!rows.length) {
        box.innerHTML = '<div class="lb-empty">「' + songTitle(key) + '」 기록이 아직 없어요.<br>첫 기록을 남겨보세요!</div>';
        return;
      }
      box.innerHTML = '';
      var head = document.createElement('div');
      head.className = 'lb-empty';
      head.style.padding = '4px 6px';
      head.textContent = '참가자 ' + (r.total || rows.length) + '명 · ' + songTitle(key);
      box.appendChild(head);
      rows.forEach(function (row, i) {
        var el = document.createElement('div');
        el.className = 'lb-row';
        var no = document.createElement('span');
        no.className = 'no' + (i < 3 ? ' top' : '');
        no.textContent = String(i + 1);
        var nm = document.createElement('span');
        nm.className = 'nm';
        nm.textContent = row.nickname;
        var sub = document.createElement('small');
        sub.textContent = (row.diff || '').toUpperCase() + ' · ' + (row.grade || '') + ' · ' + (row.acc || 0) + '%';
        nm.appendChild(sub);
        var vl = document.createElement('span');
        vl.className = 'vl';
        vl.textContent = fmt(row.score);
        var s2 = document.createElement('small');
        s2.textContent = '콤보 ' + (row.combo || 0);
        vl.appendChild(s2);
        el.appendChild(no); el.appendChild(nm); el.appendChild(vl);
        box.appendChild(el);
      });
    }).catch(function () { box.innerHTML = '<div class="lb-empty">랭킹을 불러오지 못했어요</div>'; });
  }

  function openSongRank(key) {
    fillRankSongSelect();
    var sel = $('#rankSongSel');
    if (sel && key) {
      var has = $$('#rankSongSel option').some(function (o) { return o.value === key; });
      if (has) sel.value = key;
    }
    openModal('modalSongRank');
    if (sel) loadSongRank(sel.value);
  }

  /* ======================================================================
     5. 2분 스트레스 해소 (자유 연타)
     ====================================================================== */
  var Stress = {
    on: false, raf: 0, endAt: 0, startedAt: 0, hits: 0, combo: 0, maxCombo: 0,
    flash: [0, 0, 0, 0], parts: [], rings: [], c: null, cv: null, W: 0, H: 0, DPR: 1,
    last: 0, finished: false,

    start: function () {
      var cv = $('#cvStress');
      if (!cv) return;
      this.cv = cv;
      this.c = cv.getContext('2d');
      this.resize();
      this.on = true; this.finished = false;
      this.hits = 0; this.combo = 0; this.maxCombo = 0;
      this.flash = [0, 0, 0, 0]; this.parts = []; this.rings = [];
      this.startedAt = performance.now();
      this.endAt = this.startedAt + 120000;
      this.last = 0;
      $('#stressSummary').classList.remove('show');
      $('#stressMsg').textContent = 'D F J K · 화면을 마구 눌러보세요';
      this.updateHud();
      showScreen('scrStress');
      var self = this;
      cancelAnimationFrame(this.raf);
      var loop = function (ts) {
        if (!self.on) return;
        self.raf = requestAnimationFrame(loop);
        var dt = self.last ? Math.min(0.06, (ts - self.last) / 1000) : 0.016;
        self.last = ts;
        self.draw(dt);
        var left = Math.max(0, self.endAt - performance.now());
        var tEl = $('#stressTimer');
        if (tEl) tEl.textContent = Math.floor(left / 60000) + ':' + pad2(Math.floor((left % 60000) / 1000));
        if (left <= 0) self.finish();
      };
      this.raf = requestAnimationFrame(loop);
      if (E && E.sound && E.sound.ensure) { try { E.sound.ensure(); } catch (e) {} }
    },

    resize: function () {
      if (!this.cv) return;
      var st = $('#stressStage');
      var r = st.getBoundingClientRect();
      this.DPR = Math.min(window.devicePixelRatio || 1, 2.5);
      this.W = Math.max(60, r.width);
      this.H = Math.max(60, r.height);
      this.cv.width = Math.round(this.W * this.DPR);
      this.cv.height = Math.round(this.H * this.DPR);
      this.cv.style.width = this.W + 'px';
      this.cv.style.height = this.H + 'px';
      this.c.setTransform(this.DPR, 0, 0, this.DPR, 0, 0);
    },

    laneOf: function (clientX) {
      var r = this.cv.getBoundingClientRect();
      return clamp(Math.floor((clientX - r.left) / Math.max(1, r.width / 4)), 0, 3);
    },

    hit: function (lane) {
      if (!this.on || this.finished) return;
      this.hits++;
      this.combo++;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;
      this.flash[lane] = 1;
      var cx = this.W * (lane + 0.5) / 4;
      var cy = this.H * 0.62;
      var colors = ['#ff5d8f', '#ffd166', '#4be1c0', '#7c8cff'];
      for (var i = 0; i < 9; i++) {
        var a = Math.random() * Math.PI * 2;
        var sp = 70 + Math.random() * 260;
        this.parts.push({
          x: cx + (Math.random() - 0.5) * 26, y: cy + (Math.random() - 0.5) * 20,
          vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60,
          life: 0.5 + Math.random() * 0.5, max: 1, size: 2 + Math.random() * 4,
          color: colors[(lane + Math.floor(Math.random() * 2)) % 4]
        });
      }
      this.rings.push({ x: cx, y: cy, life: 0.42, max: 0.42, color: colors[lane] });
      if (this.parts.length > 260) this.parts.splice(0, this.parts.length - 260);
      if (this.rings.length > 24) this.rings.splice(0, this.rings.length - 24);
      if (E && E.sound) {
        try { E.sound.hit(lane); } catch (e) {}
        if (this.hits % 8 === 0) { try { E.sound.cue(lane, 1 + (this.hits % 5) * 0.1); } catch (e) {} }
      }
      this.updateHud();
      var msg = $('#stressMsg');
      if (msg) {
        msg.textContent = this.combo >= 100 ? '🔥 ' + this.combo + ' 콤보! 손이 뜨거워요'
          : this.combo >= 50 ? '⚡ ' + this.combo + ' 연속!'
          : this.combo >= 20 ? '좋아요! 계속 눌러보세요' : 'D F J K · 화면을 마구 눌러보세요';
      }
    },

    updateHud: function () {
      var h = $('#stressHits'), c = $('#stressCombo'), b = $('#stressBest');
      if (h) h.textContent = fmt(this.hits);
      if (c) c.textContent = fmt(this.combo);
      if (b) b.textContent = fmt(this.maxCombo);
    },

    draw: function (dt) {
      if (!this.c) return;
      var c = this.c, W = this.W, H = this.H;
      c.clearRect(0, 0, W, H);
      var bg = c.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#0a0b18');
      bg.addColorStop(1, '#05060c');
      c.fillStyle = bg;
      c.fillRect(0, 0, W, H);
      var colors = ['#ff5d8f', '#ffd166', '#4be1c0', '#7c8cff'];
      for (var i = 0; i < 4; i++) {
        var x = i * W / 4;
        var a = this.flash[i];
        c.fillStyle = 'rgba(255,255,255,' + (0.02 + a * 0.16) + ')';
        c.fillRect(x + 2, 0, W / 4 - 4, H);
        c.fillStyle = 'rgba(150,170,255,0.12)';
        c.fillRect(x, 0, 1, H);
        if (a > 0.02) {
          var g = c.createLinearGradient(0, H, 0, H * 0.2);
          g.addColorStop(0, 'rgba(255,255,255,' + (0.34 * a) + ')');
          g.addColorStop(1, 'rgba(255,255,255,0)');
          c.fillStyle = g;
          c.fillRect(x + 2, 0, W / 4 - 4, H);
        }
        this.flash[i] = Math.max(0, a - dt * 3.2);
      }
      /* 중앙 글자 */
      c.save();
      c.globalAlpha = 0.92;
      c.fillStyle = '#fff';
      c.font = '900 ' + Math.round(Math.min(W, H) * 0.3) + 'px system-ui, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(String(this.combo), W / 2, H * 0.42);
      c.font = '800 ' + Math.round(Math.min(W, H) * 0.045) + 'px system-ui, sans-serif';
      c.fillStyle = 'rgba(255,255,255,.55)';
      c.fillText('COMBO', W / 2, H * 0.42 + Math.min(W, H) * 0.17);
      c.restore();
      /* 링 */
      for (var r = this.rings.length - 1; r >= 0; r--) {
        var rg = this.rings[r];
        var p = 1 - rg.life / rg.max;
        c.save();
        c.globalAlpha = (1 - p) * 0.9;
        c.strokeStyle = rg.color;
        c.lineWidth = 2.5;
        c.beginPath();
        c.arc(rg.x, rg.y, 8 + p * 90, 0, Math.PI * 2);
        c.stroke();
        c.restore();
        rg.life -= dt;
        if (rg.life <= 0) this.rings.splice(r, 1);
      }
      /* 파티클 */
      for (var k = this.parts.length - 1; k >= 0; k--) {
        var pt = this.parts[k];
        pt.life -= dt;
        if (pt.life <= 0) { this.parts.splice(k, 1); continue; }
        pt.x += pt.vx * dt; pt.y += pt.vy * dt;
        pt.vy += 460 * dt; pt.vx *= 0.985;
        c.globalAlpha = clamp(pt.life / pt.max, 0, 1);
        c.fillStyle = pt.color;
        c.beginPath();
        c.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        c.fill();
      }
      c.globalAlpha = 1;
    },

    finish: function () {
      if (this.finished) return;
      this.finished = true;
      var p = P();
      p.stats.stressPlays = (p.stats.stressPlays || 0) + 1;
      if (this.hits >= 300) {
        p.gems = (p.gems || 0) + 30;
        save();
        if (E) E.syncTopBar();
      } else save();
      var sH = $('#ssHits'), sC = $('#ssCombo'), sP = $('#ssPer');
      if (sH) sH.textContent = fmt(this.hits);
      if (sC) sC.textContent = fmt(this.maxCombo);
      if (sP) sP.textContent = (Math.round(this.hits / 120 * 10) / 10).toFixed(1);
      var m = $('#ssMsg');
      if (m) m.textContent = this.hits >= 900 ? '🔥 전설적인 연타! 스트레스 완전 해소!'
        : this.hits >= 600 ? '💪 엄청난 연타! 기분 좋아졌죠?'
        : this.hits >= 300 ? '🎉 300연타 돌파! 보석 +30 보너스!'
        : '머리 식히기 성공 · 언제든 다시 오세요!';
      $('#stressSummary').classList.add('show');
      var tEl = $('#stressTimer');
      if (tEl) tEl.textContent = '0:00';
    },

    stop: function () {
      this.on = false;
      cancelAnimationFrame(this.raf);
      showScreen('scrHome');
      if (E) { try { E.syncTopBar(); } catch (e) {} }
    }
  };

  /* ======================================================================
     6. 부트 · 바인딩
     ====================================================================== */
  function bindTiles() {
    var on = function (id, fn) {
      var el = document.getElementById(id);
      if (!el || el.__v6) return;
      el.__v6 = true;
      el.addEventListener('click', fn);
    };

    on('btnAttend', function () { renderAttend(); openModal('modalAttend'); });
    on('btnAttendClose', function () { closeModal('modalAttend'); });
    on('btnAttendClaim', function () { claimAttend(); });

    on('btnGacha', function () { renderGacha(); openModal('modalGacha'); });
    on('btnGachaClose', function () { closeModal('modalGacha'); });
    on('btnGacha1', function () { drawGacha(1); });
    on('btnGacha10', function () { drawGacha(10); });
    on('btnGachaFree', function () {
      if (!freeDrawAvailable()) { toast('오늘 무료 뽑기는 이미 사용했어요'); return; }
      drawGacha(1);
    });

    on('btnStudio', function () {
      openModal('modalStudio');
      renderStudioMine();
      renderPlaylists();
      loadShared();
    });
    on('btnStudioClose', function () {
      closeModal('modalStudio');
      var au = $('#studioAudio'); if (au) au.pause();
      ttsStop();
    });
    on('btnStudioListen', function () {
      var res = buildStudio(false);
      var au = $('#studioAudio');
      studio.spoken = {};
      ttsStop();
      if (au && res) {
        au.play().then(function () { karaokeLoop(); }).catch(function () {});
        if (ttsOn() && ttsSupported()) {
          var note = $('#stTtsNote');
          if (note) note.textContent = '🎤 TTS 준비됨 · 기기 음성으로 멜로디에 맞춰 가사를 읽어줘요. 진짜 보컬은 Suno에서 만들 수 있어요.';
        }
      }
    });
    on('btnStudioPlay', function () { playStudioSong(); });
    on('btnStudioDownload', function () {
      if (!studio.res) buildStudio(false);
      if (!studio.res) return;
      downloadBlob(studio.wavBlob || encodeWav(studio.res.samples, SR),
        (studio.spec.title || '자작곡').replace(/[\\/:*?"<>|]/g, '_') + '.wav');
      toast('WAV 파일을 내려받아요 (' + Math.round(studio.res.dur) + '초)');
    });
    on('btnStudioShare', function () { shareStudioSong(); });
    on('btnStudioSave', function () { if (!studio.res) buildStudio(false); saveStudioSong(); });
    on('btnSharedRefresh', function () { loadShared(); });
    on('btnPlCreate', function () {
      var name = ($('#plName').value || '').trim();
      if (!name) { toast('플레이리스트 이름을 넣어주세요'); return; }
      var pls = ensurePlaylists();
      pls.unshift({ id: 'pl_' + Date.now().toString(36), name: name.slice(0, 20), songs: [], at: Date.now() });
      save();
      $('#plName').value = '';
      renderPlaylists();
      toast('플레이리스트 「' + name + '」 만들었어요');
    });
    on('btnPlAdd', function () {
      var pls = ensurePlaylists();
      var pl = pls.filter(function (x) { return x.id === ($('#plTarget').value || ''); })[0];
      if (!pl) { toast('먼저 플레이리스트를 만들어주세요'); return; }
      var key = $('#plSongSel').value;
      if (!key) return;
      if (pl.songs.indexOf(key) >= 0) { toast('이미 들어 있어요'); return; }
      pl.songs.push(key);
      save();
      renderPlaylists();
      toast('「' + pl.name + '」에 ' + songTitle(key) + ' 추가');
    });

    on('btnSongRankClose', function () { closeModal('modalSongRank'); });
    var sel = $('#rankSongSel');
    if (sel) sel.addEventListener('change', function () { loadSongRank(sel.value); });
    on('btnRankSongOpen', function () {
      var cur = null;
      try { cur = window.localStorage.getItem('rhythm.lastSong'); } catch (e) {}
      openSongRank(cur || (allSongs()[0] || {}).key);
    });

    /* 스튜디오 탭 */
    $$('#studioTabs button').forEach(function (b) {
      if (b.__v6) return;
      b.__v6 = true;
      b.addEventListener('click', function () {
        $$('#studioTabs button').forEach(function (x) { x.classList.toggle('on', x === b); });
        $$('#modalStudio .studio-pane').forEach(function (p) {
          p.classList.toggle('hidden', p.dataset.pane !== b.dataset.stab);
        });
        if (b.dataset.stab === 'shared') loadShared();
        if (b.dataset.stab === 'plist') renderPlaylists();
      });
    });

    /* 스트레스 모드 */
    on('btnStress', function () { Stress.start(); });
    on('btnStressBack', function () { Stress.on = false; cancelAnimationFrame(Stress.raf); showScreen('scrHome'); });
    on('btnStressHome', function () { Stress.on = false; cancelAnimationFrame(Stress.raf); showScreen('scrHome'); });
    on('btnStressAgain', function () { Stress.start(); });

    var cv = $('#cvStress');
    if (cv && !cv.__v6) {
      cv.__v6 = true;
      cv.addEventListener('pointerdown', function (e) {
        if (!Stress.on || Stress.finished) return;
        e.preventDefault();
        Stress.hit(Stress.laneOf(e.clientX));
      }, { passive: false });
    }
    $$('#stressPads .pad').forEach(function (pad) {
      if (pad.__v6) return;
      pad.__v6 = true;
      pad.addEventListener('pointerdown', function (e) {
        if (!Stress.on || Stress.finished) return;
        e.preventDefault();
        pad.classList.add('on');
        Stress.hit(parseInt(pad.dataset.lane, 10) || 0);
      }, { passive: false });
      var off = function () { pad.classList.remove('on'); };
      pad.addEventListener('pointerup', off);
      pad.addEventListener('pointercancel', off);
      pad.addEventListener('pointerleave', off);
    });

    /* 설정 · 스킨 미리보기 */
    on('btnSettings', function () {
      setTimeout(function () { if (E) { try { E.syncSettingsUI(); } catch (e) {} } }, 0);
    });

    /* 모달 바깥을 누르면 닫기 */
    ['modalAttend', 'modalGacha', 'modalStudio', 'modalSongRank'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el && !el.__v6) {
        el.__v6 = true;
        el.addEventListener('click', function (e) { if (e.target.id === id) closeModal(id); });
      }
    });
  }

  var stressKeys = false;
  function bindKeys() {
    if (stressKeys) return;
    stressKeys = true;
    document.addEventListener('keydown', function (e) {
      var scr = document.getElementById('scrStress');
      if (!scr || !scr.classList.contains('is-active')) return;
      var k = (e.key || '').toLowerCase();
      var map = { d: 0, f: 1, j: 2, k: 3 };
      if (map[k] === undefined) return;
      e.preventDefault();
      if (e.repeat) return;
      Stress.hit(map[k]);
    });
  }

  function autoPrompt() {
    try {
      var p = P();
      if (!p) return;
      var info = attendInfo();
      if (!info.claimedToday) {
        setTimeout(function () {
          var homeEl = document.getElementById('scrHome');
          if (!homeEl || !homeEl.classList.contains('is-active')) return;
          renderAttend();
          openModal('modalAttend');
          toast('🎁 오늘의 출석 선물이 준비됐어요!', 3800);
        }, 1200);
      }
      if (freeDrawAvailable()) {
        var badge = $('#gachaBadge');
        if (badge) badge.textContent = '무료';
      }
    } catch (e) { console.error('attend prompt failed', e); }
  }

  function boot() {
    if (booted) return;
    E = engine();
    if (!E) { console.error('v6: engine missing'); return; }
    booted = true;
    bindTiles();
    bindKeys();
    renderAttend();
    renderGacha();
    renderStudioMine();
    renderPlaylists();
    window.addEventListener('resize', function () {
      if (Stress.on) Stress.resize();
    });
    /* 홈을 다시 그릴 때 배지/구성을 최신으로 */
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) { try { renderAttend(); } catch (e) {} }
    });
    autoPrompt();
  }

  window.RhythmV6 = {
    boot: boot,
    openSongRank: openSongRank,
    attendance: function () { return attendInfo(); },
    claimAttend: claimAttend,
    drawGacha: drawGacha,
    renderGacha: renderGacha,
    studio: function () { return studio; },
    makeSong: makeSong,
    encodeWav: encodeWav,
    stress: Stress,
    renderPlaylists: renderPlaylists,
    loadShared: loadShared,
    buildStudio: buildStudio,
    saveStudio: saveStudioSong,
    playStudio: playStudioSong
  };
})();
