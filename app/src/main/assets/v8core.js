/* =========================================================================
   Uvimmuwan beat · v8.2 core
   ---------------------------------------------------------------------------
   Season pass (Lv.1–100 + 특수 회원권), the deterministic 3-week Saturday
   maintenance window, 4-week character waves / 5-week map waves, the 150-floor
   normal & skin boss towers with 11 stages each, the secret character
   `유뷤무환` (hidden note skin / ability / title, 5 awakenings), the 7-tier
   gacha table, difficulty base note speeds and the shared state for the
   music room.  DOM lives in v8ui.js, the gacha overlay in v8gacha.js and the
   sheet music viewer in v8sheet.js.
   ========================================================================= */
(function () {
  'use strict';

  var VERSION = '8.2';
  window.UBM_VERSION = VERSION;

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var fmt = function (n) { return Math.round(n || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ','); };
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); };
  var DAY = 86400000;

  function api() { return window.__rhythm || null; }
  function v7() { return window.__v7 || null; }
  function progress() { try { return api() && api().progress; } catch (e) { return null; } }
  function save() { try { if (api() && api().saveProgress) api().saveProgress(); } catch (e) {} }
  function toast(msg, ms) {
    var el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove('show'); }, ms || 3200);
  }
  function isAdmin() {
    if (window._uvmAdminSession && window._uvmAdminView) return true;
    try { var v = v7() && v7().p7 && v7().p7(); return !!(v && v.admin); } catch (e) { return false; }
  }
  function localDate(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  /* ======================================================================
     1. SAVED STATE (progress.v8)
     ====================================================================== */
  function defaults() {
    return {
      season: { key: '', xp: 0, level: 1, memberSeason: '', claimed: { free: {}, special: {} }, charEq: '' },
      quests: {},
      stats: { plays: 0, clears: 0, perfect: 0, great: 0, bossClears: 0, towerClears: 0, sheetPlays: 0, bestCombo: 0 },
      gachaFree: { note: '', char: '', skin: '', holiday: '' },
      gachaPulls: { note: 0, char: 0, skin: 0, holiday: 0 },
      tower: {
        normal: { cleared: {}, titles: {}, best: {} },
        skin: { cleared: {}, titles: {}, best: {} }
      },
      ubimuhwan: false,
      ubimuhwanSkin: false,
      awaken: {},
      titles: {},
      waveUnlocked: {},
      sheet: { last: '' },
      musicPlays: 0
    };
  }
  function fill(obj, def) {
    Object.keys(def).forEach(function (k) {
      var d = def[k];
      if (obj[k] === undefined) {
        obj[k] = (d && typeof d === 'object' && !Array.isArray(d)) ? JSON.parse(JSON.stringify(d)) : d;
      } else if (d && typeof d === 'object' && !Array.isArray(d) && obj[k] && typeof obj[k] === 'object') {
        fill(obj[k], d);
      }
    });
    return obj;
  }
  function s8() {
    var p = progress();
    if (!p) return null;
    if (!p.v8 || typeof p.v8 !== 'object') p.v8 = {};
    return fill(p.v8, defaults());
  }

  /* ======================================================================
     2. GACHA TIERS — the exact #4277 table
     ====================================================================== */
  var TIERS = [
    { id: 'basic', name: '기본', rate: 30, aura: '회색 아우라', bolt: '기본 열기', c1: '#c3c9d6', c2: '#7d8698', rainbow: false, glitch: '' },
    { id: 'rare', name: '희귀', rate: 30, aura: '초록색 아우라', bolt: '초록색 번개', c1: '#3ddc84', c2: '#0f8f4f', rainbow: false, glitch: '' },
    { id: 'rare2', name: '레어', rate: 15, aura: '보라색 아우라', bolt: '보라색 번개', c1: '#a06bff', c2: '#6a3cff', rainbow: false, glitch: '' },
    { id: 'legend', name: '전설', rate: 15, aura: '금색 아우라', bolt: '금색 번개', c1: '#ffd166', c2: '#ff9f1c', rainbow: false, glitch: '' },
    { id: 'ultra', name: '울트라 전설', rate: 8, aura: '무지개색 아우라', bolt: '무지개색 번개', c1: '#ff5d9e', c2: '#38f9d7', rainbow: true, glitch: '' },
    { id: 'special', name: '스페셜', rate: 1.99998, aura: '초록 글리치 아우라', bolt: '초록 글리치 번개', c1: '#22ff88', c2: '#003b1f', rainbow: false, glitch: 'green' },
    { id: 'hidden', name: '히든', rate: 0.00002, aura: '우주 글리치 아우라', bolt: '우주 글리치 번개', c1: '#b388ff', c2: '#05060c', rainbow: false, glitch: 'cosmic' }
  ];
  var TIER_BY_ID = {};
  TIERS.forEach(function (t, i) { t.order = i; TIER_BY_ID[t.id] = t; });
  var TIER_SUM = TIERS.reduce(function (a, t) { return a + t.rate; }, 0);

  function rollTier(rnd) {
    var r = (rnd == null ? Math.random() : rnd) * 100;
    var acc = 0;
    for (var i = 0; i < TIERS.length; i++) {
      acc += TIERS[i].rate;
      if (r < acc) return TIERS[i];
    }
    return TIERS[TIERS.length - 1];
  }
  /* deterministic boundary probe used by the stress test */
  function tierAt(pct) { return rollTier(pct / 100); }

  /* ======================================================================
     3. CHARACTER ROSTER — base, season, waves, the secret character
     ====================================================================== */
  var SECRET = {
    id: 'ubimuhwan', name: '유뷤무환', en: 'UVIMUHWAN', alias: 'HIDDEN PRISM',
    gender: 'm', tier7: 'hidden', hiddenTier: true, art: 'siwoo', style: 'm_swept',
    c1: '#b388ff', c2: '#38f9d7', hair: '#141024', hair2: '#2b1f4a', eye: '#b388ff',
    jacket: '#161022', jacket2: '#241a3a', ribbon: '#38f9d7', skin: '#ffe3d2', skin2: '#f5c9b2',
    shape: 'taegeuk', effect: 'prism', ability: 'all', tilt: 0,
    personality: '리듬 그 자체 · 숨은 최강', age: 999, mbti: 'INTJ', height: 191,
    quote: '나는 모든 박자를 기억해'
  };
  var SEASONS = [
    { idx: 0, id: 'sol', name: '라온', en: 'RAON', alias: 'SOLARIS', gender: 'f', art: 'seojin',
      c1: '#ffcf5c', c2: '#ff7a45', hair: '#4a3018', hair2: '#6d4826', eye: '#ffb400',
      shape: 'star', effect: 'stardust', style: 'f_pony', personality: '태양처럼 밝은 응원단', age: 18, mbti: 'ESFP', height: 164 },
    { idx: 1, id: 'mireu', name: '미르', en: 'MIREU', alias: 'TIDELINE', gender: 'm', art: 'chaewon',
      c1: '#38d9ff', c2: '#2b6bff', hair: '#1c2b4a', hair2: '#27406d', eye: '#38d9ff',
      shape: 'ring', effect: 'orbit', style: 'm_wavy', personality: '차분한 물결 · 관찰자', age: 19, mbti: 'INFJ', height: 179 },
    { idx: 2, id: 'noeul', name: '노을', en: 'NOEUL', alias: 'AURORA', gender: 'f', art: 'yuna',
      c1: '#ff8fb1', c2: '#9d8cff', hair: '#3a2040', hair2: '#5a3462', eye: '#ff8fb1',
      shape: 'heart', effect: 'petal', style: 'f_wavy', personality: '노을빛 몽상가', age: 17, mbti: 'INFP', height: 161 }
  ];
  function seasonCharFor(idx) { return SEASONS[((idx % SEASONS.length) + SEASONS.length) % SEASONS.length]; }
  function seasonCharId(idx) { return 'season_' + seasonCharFor(idx).id; }

  var WAVE_NAMES = [
    ['서린', '여울', '한별', '도하', '이든', '채운', '로아', '시온', '해든', '가온'],
    ['유진', '미르', '하람', '은호', '다인', '태오', '세라', '로운', '아린', '준서'],
    ['나래', '주원', '예준', '소율', '건우', '하윤', '지안', '태린', '이현', '서우'],
    ['별하', '도연', '시현', '유담', '한결', '미르내', '초아', '은율', '해원', '가람']
  ];
  var WAVE_ALIAS = ['NEON', 'PRISM', 'GLITCH', 'AURORA', 'CORE', 'BLOOM', 'ECHO', 'FLARE', 'NOVA', 'DRIFT'];
  var ART_KEYS = ['siwoo', 'seojin', 'doyun', 'harin', 'hyunwoo', 'yuna', 'taeyang', 'chaewon', 'jiho', 'ara'];
  var ART_DEFS = {
    siwoo: { style: 'm_short', gender: 'm' }, seojin: { style: 'f_long', gender: 'f' },
    doyun: { style: 'm_messy', gender: 'm' }, harin: { style: 'f_bob', gender: 'f' },
    hyunwoo: { style: 'm_swept', gender: 'm' }, yuna: { style: 'f_pony', gender: 'f' },
    taeyang: { style: 'm_wavy', gender: 'm' }, chaewon: { style: 'f_wavy', gender: 'f' },
    jiho: { style: 'm_undercut', gender: 'm' }, ara: { style: 'f_bun', gender: 'f' }
  };
  var WAVE_COLORS = [
    ['#7cff6b', '#00e5ff'], ['#ff6bd6', '#7c8cff'], ['#ffd166', '#ff5d8f'],
    ['#38f9d7', '#7c8cff'], ['#ff9f1c', '#ff3b5c'], ['#a06bff', '#38f9d7'],
    ['#00e5ff', '#0066ff'], ['#ffb3d1', '#8ab6ff'], ['#c8ff5c', '#22ff88'], ['#ff8a5c', '#ff2d95']
  ];

  /* 4-week character waves — wave 1 is the original ten, live now */
  var WAVES = (function () {
    var out = [];
    out.push({ n: 1, start: '2026-11-09', end: '2026-12-06', live: true, chars: [], label: '오리지널 10' });
    for (var w = 1; w < 4; w++) {
      var chars = [];
      for (var i = 0; i < 10; i++) {
        var art = ART_KEYS[(w * 3 + i) % ART_KEYS.length];
        var col = WAVE_COLORS[(w * 10 + i) % WAVE_COLORS.length];
        var tier = i < 3 ? 'rare' : i < 6 ? 'rare2' : i < 9 ? 'legend' : 'ultra';
        chars.push({
          id: 'wave' + (w + 1) + '_' + (i + 1), name: WAVE_NAMES[w][i], en: 'W' + (w + 1) + '-' + (i + 1),
          alias: WAVE_ALIAS[i] + ' ' + (w + 1), gender: ART_DEFS[art].gender, art: art,
          style: ART_DEFS[art].style, c1: col[0], c2: col[1], tier7: tier,
          personality: ['무대 체질', '새벽 연습생', '리듬 수집가', '박자 사냥꾼', '조용한 천재'][i % 5],
          age: 16 + (i % 4), mbti: ['ENFP', 'INTJ', 'ISFP', 'ENTP', 'INFJ', 'ESTJ'][i % 6], height: 158 + i * 2,
          shape: ['star', 'prism', 'bolt', 'ring', 'heart'][i % 5], effect: 'prism'
        });
      }
      out.push({ n: w + 1, start: addDaysStr('2026-11-09', (w) * 28), end: addDaysStr('2026-11-09', (w + 1) * 28 - 1), live: false, chars: chars, label: '웨이브 ' + (w + 1) });
    }
    return out;
  })();

  /* 5-week map waves — 2–3 stages each */
  var MAP_WAVES = [
    { n: 1, start: '2026-11-06', end: '2026-12-10', live: true, maps: [
      { id: 'map_neon_harbor', name: '네온 하버', c1: '#00e5ff', c2: '#ff2d95', theme: 'ocean' },
      { id: 'map_prism_city', name: '프리즘 시티', c1: '#ff5d9e', c2: '#7c8cff', theme: 'city' }] },
    { n: 2, start: '2026-12-11', end: '2027-01-14', live: false, maps: [
      { id: 'map_glitch_zone', name: '글리치 존', c1: '#22ff88', c2: '#05060c', theme: 'glitch' },
      { id: 'map_aurora_field', name: '오로라 평원', c1: '#38f9d7', c2: '#a06bff', theme: 'aurora' },
      { id: 'map_core_reactor', name: '코어 리액터', c1: '#ffd166', c2: '#ff3b5c', theme: 'core' }] },
    { n: 3, start: '2027-01-15', end: '2027-02-18', live: false, maps: [
      { id: 'map_lunar_station', name: '달 정거장', c1: '#c7d2fe', c2: '#7c8cff', theme: 'night' },
      { id: 'map_starlight_road', name: '별빛 도로', c1: '#ffd166', c2: '#ff8a5c', theme: 'night' }] }
  ];

  function parseDay(str) {
    var p = str.split('-');
    return new Date(+p[0], +p[1] - 1, +p[2], 0, 0, 0, 0);
  }
  function addDaysStr(str, n) {
    var d = parseDay(str);
    d.setDate(d.getDate() + n);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function waveState(now) {
    now = now || new Date();
    var today = localDate(now);
    var live = null, upcoming = null;
    WAVES.forEach(function (w) {
      if (today >= w.start && today <= w.end) live = w;
      if (!upcoming && w.start > today) upcoming = w;
    });
    if (!live) live = WAVES[WAVES.length - 1];
    var days = upcoming ? Math.ceil((parseDay(upcoming.start) - now) / DAY) : 0;
    return { current: live.n, live: live, upcoming: upcoming, daysToNext: days, waves: WAVES, today: today };
  }
  function mapWaveState(now) {
    now = now || new Date();
    var today = localDate(now);
    var live = null, upcoming = null;
    MAP_WAVES.forEach(function (w) {
      if (today >= w.start && today <= w.end) live = w;
      if (!upcoming && w.start > today) upcoming = w;
    });
    if (!live) live = MAP_WAVES[MAP_WAVES.length - 1];
    var days = upcoming ? Math.ceil((parseDay(upcoming.start) - now) / DAY) : 0;
    return { current: live.n, live: live, upcoming: upcoming, daysToNext: days, waves: MAP_WAVES, today: today };
  }
  function waveUnlocked(waveN) {
    var st = waveState();
    if (isAdmin() && (s8() && s8().waveUnlocked[waveN])) return true;
    if (isAdmin() && window.__v8PreviewWaves) return true;
    var w = WAVES.filter(function (x) { return x.n === waveN; })[0];
    return !!w && st.today >= w.start;
  }
  function allV8Characters() {
    var out = [];
    SEASONS.forEach(function (s) {
      var c = seasonCharFor(s.idx);
      var copy = {}; Object.keys(c).forEach(function (k) { copy[k] = c[k]; });
      copy.id = 'season_' + s.id;
      out.push(copy);
    });
    WAVES.forEach(function (w) {
      if (w.n === 1) return;
      w.chars.forEach(function (c) { out.push(c); });
    });
    out.push(SECRET);
    return out;
  }

  /* ======================================================================
     4. SEASON PASS
     ====================================================================== */
  var SEASON_MONTHS = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];
  function seasonInfo(now) {
    now = now || new Date();
    var y = now.getFullYear(), m = now.getMonth();
    var idx = Math.floor(m / 4);              /* Jan–Apr S1 · May–Aug S2 · Sep–Dec S3 */
    var key = y + '-S' + (idx + 1);
    var start = new Date(y, idx * 4, 1, 0, 0, 0, 0);
    var end = new Date(y, idx * 4 + 4, 1, 0, 0, 0, 0);
    var daysLeft = Math.max(0, Math.ceil((end - now) / DAY));
    var ch = seasonCharFor(idx);
    return {
      key: key, year: y, index: idx, start: start, end: end, daysLeft: daysLeft,
      char: ch, charId: 'season_' + ch.id, skinId: 'season_skin_' + ch.id,
      noteSkinId: 'season_note_' + ch.id, title: ch.name + ' 시즌 한정 칭호'
    };
  }
  function seasonXpNeed(level) { return 100; }  /* every level costs 100 XP (Lv.99→100 = 9,900 total) */
  function levelFromXp(xp) { return clamp(1 + Math.floor(Math.max(0, xp) / 100), 1, 100); }
  function syncSeason(st) {
    st = st || s8();
    if (!st) return null;
    var info = seasonInfo();
    if (st.season.key !== info.key) {
      /* a new 4-month season: keep the earned XP history, reset the track */
      st.season.key = info.key;
      st.season.xp = 0;
      st.season.level = 1;
      st.season.claimed = { free: {}, special: {} };
    }
    st.season.level = levelFromXp(st.season.xp);
    return info;
  }
  function seasonProgress() {
    var st = s8(); if (!st) return null;
    var info = syncSeason(st);
    return {
      key: info.key, xp: st.season.xp, level: st.season.level,
      into: st.season.xp % 100, need: 100,
      member: st.season.memberSeason === info.key,
      memberSeason: st.season.memberSeason,
      char: info.char, charId: info.charId, skinId: info.skinId, noteSkinId: info.noteSkinId,
      daysLeft: info.daysLeft, title: info.title
    };
  }
  function addSeasonXp(n) {
    var st = s8(); if (!st) return null;
    syncSeason(st);
    var before = st.season.level;
    st.season.xp = Math.max(0, Math.min(9900, (st.season.xp || 0) + (n || 0)));
    st.season.level = levelFromXp(st.season.xp);
    save();
    var up = st.season.level - before;
    if (up > 0) toast('🏅 시즌 패스 Lv.' + st.season.level + ' 달성!', 3200);
    return { level: st.season.level, xp: st.season.xp, up: up };
  }

  function seasonRewards(info, track) {
    info = info || seasonInfo();
    var out = [];
    for (var lv = 1; lv <= 100; lv++) {
      if (track === 'special') {
        var r = null;
        if (lv === 1) r = { kind: 'char', id: info.charId, amount: 0, label: '시즌 한정 캐릭터 · ' + info.char.name };
        else if (lv === 20) r = { kind: 'noteskin', id: info.noteSkinId, amount: 0, label: '시즌 노트 스킨' };
        else if (lv === 30) r = { kind: 'skin', id: info.skinId, amount: 0, label: '시즌 스페셜 스킨' };
        else if (lv === 50) r = { kind: 'gems', amount: 500, label: '보석 500' };
        else if (lv === 75) r = { kind: 'title', id: 'season_' + info.key + '_75', label: '시즌 칭호 · 빛의 수집가' };
        else if (lv === 100) r = { kind: 'gems', amount: 1500, label: '보석 1,500 + 시즌 왕관' };
        else if (lv % 5 === 0) r = { kind: 'gems', amount: 60 + lv * 4, label: '보석 ' + (60 + lv * 4) };
        else r = { kind: 'xp', amount: 0, label: '시즌 특별 보상 대기' };
        out.push({ lv: lv, reward: r, special: lv === 1 || lv === 20 || lv === 30 || lv === 100 });
      } else {
        if (lv % 25 === 0) out.push({ lv: lv, reward: { kind: 'item', amount: 1, label: '아이템 · 미스 실드' } });
        else if (lv % 10 === 0) out.push({ lv: lv, reward: { kind: 'gems', amount: 30 + lv * 3, label: '보석 ' + (30 + lv * 3) } });
        else out.push({ lv: lv, reward: { kind: 'gems', amount: 10 + Math.floor(lv / 2), label: '보석 ' + (10 + Math.floor(lv / 2)) } });
      }
    }
    return out;
  }
  function claimSeasonReward(lv, track) {
    var st = s8(); if (!st) return { ok: false, reason: 'no-progress' };
    var info = syncSeason(st);
    var sp = seasonProgress();
    if (lv < 1 || lv > 100) return { ok: false, reason: 'bad-level' };
    if (sp.level < lv) return { ok: false, reason: 'locked' };
    if (track === 'special' && !sp.member) return { ok: false, reason: 'member-only' };
    var bank = st.season.claimed[track] || (st.season.claimed[track] = {});
    if (bank[lv]) return { ok: false, reason: 'already-claimed' };
    var reward = seasonRewards(info, track).filter(function (x) { return x.lv === lv; })[0];
    if (!reward) return { ok: false, reason: 'no-reward' };
    bank[lv] = true;
    grantSeasonReward(reward.reward, info);
    save();
    return { ok: true, reward: reward.reward, level: lv };
  }
  function grantSkin(v, id) {
    if (!v || !id) return false;
    v.charSkin = v.charSkin || {};
    v.charSkin[id] = true;
    var cid = null;
    if (id.indexOf('season_skin_') === 0) cid = 'season_' + id.slice('season_skin_'.length);
    else if (id === 'skin_hidden_ubimuhwan') cid = 'ubimuhwan';
    if (cid) v.charSkin['hanbok_' + cid] = true;   /* a special skin is worn as the outfit variant */
    return true;
  }
  function grantSeasonReward(r, info) {
    var p = progress(), st = s8(), v = v7() && v7().p7();
    if (!p || !st) return false;
    info = info || seasonInfo();
    if (r.kind === 'gems') { p.gems = (p.gems || 0) + (r.amount || 0); }
    else if (r.kind === 'item') { p.items = p.items || {}; p.items.shield = (p.items.shield || 0) + 1; }
    else if (r.kind === 'char') { if (v) v.chars[r.id || info.charId] = true; st.season.charEq = r.id || info.charId; }
    else if (r.kind === 'skin') { if (v) grantSkin(v, r.id || info.skinId); }
    else if (r.kind === 'noteskin') { p.noteSkins[r.id || info.noteSkinId] = true; }
    else if (r.kind === 'title') { st.titles[r.id || ('season_' + info.key + '_75')] = true; }
    return true;
  }
  function buyMembership(now) {
    var p = progress(), st = s8();
    if (!p || !st) return { ok: false, reason: 'no-progress' };
    var info = syncSeason(st);
    if (st.season.memberSeason === info.key) {
      return { ok: false, reason: 'already-member', message: '이번 시즌 특수 회원권은 이미 구매했어요 (시즌당 1회)' };
    }
    if ((p.gems || 0) < 3000) return { ok: false, reason: 'gems', need: 3000, gems: p.gems || 0 };
    p.gems -= 3000;
    st.season.memberSeason = info.key;
    var v = v7() && v7().p7();
    if (v) v.chars[info.charId] = true;
    st.season.charEq = info.charId;
    p.noteSkins[info.noteSkinId] = true;
    save();
    return { ok: true, season: info.key, charId: info.charId, gems: p.gems };
  }

  /* season missions (XP from playing + quests) */
  var SEASON_QUESTS = [
    { id: 'sq_play', name: '시즌 곡 5회 플레이', need: 5, xp: 150, get: function (s) { return s.plays; } },
    { id: 'sq_perfect', name: 'PERFECT 300회', need: 300, xp: 120, get: function (s) { return s.perfect; } },
    { id: 'sq_clear', name: '보스/타워 3회 클리어', need: 3, xp: 180, get: function (s) { return s.bossClears + s.towerClears; } }
  ];
  function claimSeasonQuest(id) {
    var st = s8(); if (!st) return { ok: false };
    var q = SEASON_QUESTS.filter(function (x) { return x.id === id; })[0];
    if (!q) return { ok: false, reason: 'unknown' };
    if (st.quests[id]) return { ok: false, reason: 'already' };
    if (q.get(st.stats || {}) < q.need) return { ok: false, reason: 'not-done', at: q.get(st.stats || {}) };
    st.quests[id] = true;
    var r = addSeasonXp(q.xp);
    save();
    return { ok: true, xp: q.xp, season: r };
  }

  /* ======================================================================
     5. MAINTENANCE — deterministic 3-week Saturday 14:00–14:30 KST
     ====================================================================== */
  var MAINT_ANCHOR = Date.UTC(2026, 0, 3, 5, 0, 0, 0); /* 2026-01-03 14:00 KST (Saturday) */
  var MAINT_CYCLE = 21 * DAY;
  var MAINT_LEN = 30 * 60000;
  function maintenanceAt(now) {
    var t = (now == null ? Date.now() : +now);
    var k = Math.floor((t - MAINT_ANCHOR) / MAINT_CYCLE);
    var start = MAINT_ANCHOR + k * MAINT_CYCLE;
    var end = start + MAINT_LEN;
    var open = t >= start && t < end;
    var next = open ? start : (t < start ? start : start + MAINT_CYCLE);
    if (!open && next <= t) next = start + MAINT_CYCLE;
    var nextEnd = next + MAINT_LEN;
    var d = new Date(next);
    return {
      open: open, start: start, end: end, next: next, nextEnd: nextEnd,
      msToNext: Math.max(0, next - t), msLeft: open ? Math.max(0, end - t) : 0,
      kst: kstString(next), kstEnd: kstString(nextEnd), weekday: kstWeekday(next),
      cycleDays: 21, lengthMin: 30, bypass: isAdmin()
    };
  }
  function kstString(ts) {
    var d = new Date(ts + 9 * 3600000);
    return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0') +
      ' ' + String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
  }
  function kstWeekday(ts) { return ['일', '월', '화', '수', '목', '금', '토'][new Date(ts + 9 * 3600000).getUTCDay()]; }
  function maintenanceActive(now) { var m = maintenanceAt(now); return m.open && !m.bypass; }

  /* ======================================================================
     6. BOSS TOWERS — 150 floors × 11 stages, normal + skin (OVER-CRAZY)
     ====================================================================== */
  var TOWER_FLOORS = 150, TOWER_STAGES = 11;
  var TOWER_NAME_A = ['심연의', '균열의', '성운의', '특이점의', '메아리의', '환영의', '종말의', '서광의', '무한의', '태고의', '역전의', '백야의'];
  var TOWER_NAME_B = ['수문장', '군주', '기사', '환수', '지배자', '추격자', '집행자', '예언자', '파수꾼', '황제'];
  var TOWER_ARTS = ['slime', 'wyvern', 'hound', 'shade', 'reaper', 'comet', 'core', 'queen', 'skull', 'final'];
  var TOWER_COLORS = ['#ffd166', '#7bd1ff', '#ff3b5c', '#9d8cff', '#ff5d8f', '#ffd93d', '#6a4cff', '#ff5d9e', '#00e5ff', '#ffe066'];
  var SKIN_BOSS_NAMES = ['스킨 나이트', '프리즘 로드', '네온 퀸', '글리치 세이버', '오로라 로드'];
  var towerDefs = {};

  function towerDifficulty(kind, floor, stage) {
    if (kind === 'skin') return 'OVER-CRAZY';
    if (floor === 150) return '매우 어려움';
    if (floor >= 121) return '지옥';
    if (floor >= 71) return '매우 어려움';
    if (floor >= 31) return '어려움';
    return '보통';
  }
  function towerDef(kind, floor, stage) {
    floor = clamp(floor | 0, 1, TOWER_FLOORS);
    stage = clamp(stage | 0, 1, TOWER_STAGES);
    var key = kind + ':' + floor + ':' + stage;
    if (towerDefs[key]) return towerDefs[key];
    var artIx = (floor * 7 + stage * 3) % TOWER_ARTS.length;
    var col = TOWER_COLORS[(floor + stage) % TOWER_COLORS.length];
    var skin = kind === 'skin';
    var call = clamp(4 + Math.floor(stage / 2) + Math.floor(floor / 14) + (skin ? 2 : 0), 4, 12);
    var multi = null;
    if (skin) multi = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    var hp = clamp((skin ? 0.74 : 0.56) + floor * 0.0018, 0.55, 0.98);
    var every = Math.max(4, (skin ? 8 : 12) - Math.floor(floor / 24));
    var name = floor === 1
      ? ['비트 슬라임', '네온 와이번', '글리치 하운드', '미러 셰이드', '오비탈 리퍼', '스타 커런트', '블랙홀 코어', '프리즘 퀸', '오버드라이브', '파이널 프리즘', '전원 집결'][stage - 1]
      : (skin ? SKIN_BOSS_NAMES[(floor + stage) % SKIN_BOSS_NAMES.length] + ' ' + floor + 'F' :
        TOWER_NAME_A[(floor + stage) % TOWER_NAME_A.length] + ' ' + TOWER_NAME_B[(floor * 3 + stage) % TOWER_NAME_B.length]);
    var def = {
      stage: (skin ? 900000 : 9000) + floor * 100 + stage,
      key: '', name: name,
      title: (skin ? 'SKIN TOWER ' : 'BOSS TOWER ') + floor + 'F · STAGE ' + stage,
      art: TOWER_ARTS[artIx], color: col, hp: hp, atk: ['speed', 'fog', 'shake', 'mix'][(floor + stage) % 4],
      every: every, diff: 'crazy', note: (floor + stage) % 2 ? 'melody' : 'lyric', call: call,
      multi: multi, tower: { kind: kind, floor: floor, stage: stage }, difficulty: towerDifficulty(kind, floor, stage),
      overCrazy: skin
    };
    /* 1F keeps the original eleven boss stages (their art, colour and HP) */
    if (!skin && floor === 1) {
      var E = api();
      var base = E && E.bosses ? E.bosses.filter(function (b) { return b.stage === stage && !b.tower; })[0] : null;
      if (base) {
        def.name = base.name; def.art = base.art; def.color = base.color; def.hp = base.hp;
        def.atk = base.atk; def.every = base.every; def.call = base.call;
        def.note = base.note; def.multi = base.multi || null;
        if (base.cname) def.name = base.cname + ' · ' + base.title;
      }
    }
    towerDefs[key] = def;
    return def;
  }
  function towerState(kind) { var st = s8(); if (!st) return null; return st.tower[kind] || (st.tower[kind] = { cleared: {}, titles: {}, best: {} }); }
  function towerKey(floor, stage) { return floor + '-' + stage; }
  function towerCleared(kind, floor, stage) { var t = towerState(kind); return !!(t && t.cleared[towerKey(floor, stage)]); }
  function towerFloorCleared(kind, floor) {
    for (var s = 1; s <= TOWER_STAGES; s++) if (!towerCleared(kind, floor, s)) return false;
    return true;
  }
  function towerUnlocked(kind, floor, stage) {
    floor = floor | 0; stage = stage | 0;
    if (isAdmin()) return true;
    if (floor === 1 && stage === 1) return true;
    if (stage > 1) return towerCleared(kind, floor, stage - 1);
    return towerCleared(kind, floor - 1, TOWER_STAGES);
  }
  function towerFloorTitle(floor, kind) {
    kind = kind || 'normal';
    return kind === 'skin' ? '스킨 타워 ' + floor + 'F 정복자' : '타워 ' + floor + 'F 정복자';
  }
  function recordTower(kind, floor, stage, won) {
    var st = s8(); if (!st) return null;
    var t = towerState(kind);
    st.stats.towerClears = (st.stats.towerClears || 0) + 1;
    if (!won) { save(); return { cleared: false, floor: floor, stage: stage }; }
    t.cleared[towerKey(floor, stage)] = true;
    var out = { cleared: true, floor: floor, stage: stage, floorCleared: false, title: null, secret: null };
    if (kind === 'normal' && floor === TOWER_FLOORS && stage === TOWER_STAGES && !st.ubimuhwan) {
      /* the requirement: clearing 150F STAGE 11 opens the secret character */
      st.ubimuhwan = true;
      var sv = v7() && v7().p7();
      var sp = progress();
      if (sv) sv.chars.ubimuhwan = true;
      if (sp) { sp.noteSkins = sp.noteSkins || {}; sp.noteSkins.ns_hidden_ubimuhwan = true; }
      st.titles.tower_hidden = true;
      out.secret = 'character_any';
    }
    if (kind === 'skin' && floor === TOWER_FLOORS && stage === TOWER_STAGES && !st.ubimuhwanSkin) {
      st.ubimuhwanSkin = true;
      var sv2 = v7() && v7().p7();
      if (sv2) { sv2.charSkin['skin_hidden_ubimuhwan'] = true; sv2.charSkin['hanbok_ubimuhwan'] = true; }
      out.secret = 'skin_any';
    }
    if (stage === TOWER_STAGES && towerFloorCleared(kind, floor)) {
      out.floorCleared = true;
      var tid = (kind === 'skin' ? 'tower_skin_' : 'tower_') + floor;
      t.titles[floor] = towerFloorTitle(floor, kind);
      if (!st.titles[tid]) {
        st.titles[tid] = true;
        out.title = { id: tid, name: towerFloorTitle(floor, kind) };
      }
      if (kind === 'normal' && floor === TOWER_FLOORS) {
        st.ubimuhwan = true;
        var v = v7() && v7().p7();
        var p = progress();
        if (v) { v.chars[SECRET.id] = true; }
        if (p) { p.noteSkins = p.noteSkins || {}; p.noteSkins.ns_hidden_ubimuhwan = true; }
        st.titles.tower_hidden = true;
        out.secret = 'character';
      }
      if (kind === 'skin' && floor === TOWER_FLOORS) {
        st.ubimuhwanSkin = true;
        var v2 = v7() && v7().p7();
        if (v2) { v2.charSkin['skin_hidden_ubimuhwan'] = true; v2.charSkin['hanbok_ubimuhwan'] = true; }
        out.secret = 'skin';
      }
    }
    save();
    return out;
  }
  /* OVER-CRAZY tunables the engine reads through the tower options */
  function towerStart(kind, floor, stage) {
    var E = api(); if (!E) return { ok: false, reason: 'engine' };
    if (!towerUnlocked(kind, floor, stage)) return { ok: false, reason: 'locked' };
    var def = towerDef(kind, floor, stage);
    var songs = E.songs.filter(function (s) { return !s.custom; });
    var song = songs[(floor * 5 + stage) % songs.length];
    var B = E.bosses || [];
    if (!B.filter(function (b) { return b.stage === def.stage; }).length) B.push(def);
    else {
      for (var i = 0; i < B.length; i++) if (B[i].stage === def.stage) B[i] = def;
    }
    if (E.setSpeed) E.setSpeed(kind === 'skin' ? 5 : 5);
    save();
    var opts = { mode: 'boss', stage: def.stage, __charOk: true, tower: { kind: kind, floor: floor, stage: stage } };
    var ok = E.start(song, 'crazy', def.note, opts);
    return { ok: !!ok, floor: floor, stage: stage, key: song.key, def: def, difficulty: def.difficulty };
  }

  /* ======================================================================
     7. THE SECRET CHARACTER
     ====================================================================== */
  var SECRET_HIDDEN_TITLE = { id: 'hidden_uvimuhwan', name: '유뷤무환 · 숨은 리듬의 주인' };
  function secretState() {
    var st = s8(); if (!st) return null;
    var p = progress();
    return {
      unlocked: !!st.ubimuhwan, skinUnlocked: !!st.ubimuhwanSkin,
      awaken: st.awaken.ubimuhwan | 0, maxAwaken: 5,
      hiddenNoteSkin: 'ns_hidden_ubimuhwan',
      ownsNoteSkin: !!(p && p.noteSkins && p.noteSkins.ns_hidden_ubimuhwan),
      title: SECRET_HIDDEN_TITLE, titleOwned: !!st.titles.tower_hidden,
      normal150: towerCleared('normal', 150, 11), skin150: towerCleared('skin', 150, 11)
    };
  }
  function awakenSecret() {
    var st = s8(); if (!st) return { ok: false };
    if (!st.ubimuhwan) return { ok: false, reason: 'locked' };
    var p = progress(), v = v7() && v7().p7();
    var lv = st.awaken.ubimuhwan | 0;
    if (lv >= 5) return { ok: false, reason: 'max' };
    var charLv = (v && v.levels && v.levels.ubimuhwan) ? v.levels.ubimuhwan : 1;
    if (charLv < 10) return { ok: false, reason: 'level', level: charLv };
    var cost = 100;
    if ((v && v.tokens || 0) < cost) return { ok: false, reason: 'tokens', need: cost, tokens: (v && v.tokens) || 0 };
    v.tokens -= cost;
    st.awaken.ubimuhwan = lv + 1;
    v.awaken = v.awaken || {};
    v.awaken.ubimuhwan = true;
    save();
    return { ok: true, awaken: st.awaken.ubimuhwan };
  }
  function upgradeCharacter(id) {
    var v = v7() && v7().p7(); if (!v) return { ok: false };
    var lv = (v.levels && v.levels[id]) || 1;
    if (lv >= 10) return { ok: false, reason: 'max' };
    var cost = lv <= 3 ? 100 : lv <= 6 ? 200 : 500;
    if ((v.tokens || 0) < cost) return { ok: false, reason: 'tokens', need: cost };
    v.tokens -= cost;
    v.levels[id] = lv + 1;
    save();
    return { ok: true, level: lv + 1 };
  }

  /* ======================================================================
     8. DIFFICULTY BASE NOTE SPEEDS — EASY 1 · NORMAL 2 · DIFFICULT 3 · CRAZY 5
     ====================================================================== */
  var DIFF_SPEED = { easy: 1, normal: 2, difficult: 3, crazy: 5 };
  var speedAuto = true;
  function baseSpeedOf(diff) { return DIFF_SPEED[diff] || 1; }
  function applyBaseSpeed(diff) {
    var E = api(); if (!E) return 0;
    var s = baseSpeedOf(diff);
    /* v8.1: the engine owns the setting now — it writes the difficulty, the
       speed, the HUD badge and the slider in one go (EASY 1 · NORMAL 2 ·
       DIFFICULT 3 · CRAZY 5) */
    if (E.applyDiffSpeed) { E.applyDiffSpeed(diff); speedAuto = true; return s; }
    if (E.setSpeed) E.setSpeed(s, null, true);
    else E.settings.speed = s;
    speedAuto = true;
    if (E.saveSettings) E.saveSettings();
    return s;
  }
  function markSpeedCustom() {
    var E = api();
    if (E && E.markSpeedCustom) E.markSpeedCustom();
    else if (E) { E.settings.speedAuto = false; if (E.saveSettings) E.saveSettings(); }
    speedAuto = false;
  }
  function speedAutoOn() {
    var E = api();
    if (E && E.settings && typeof E.settings.speedAuto === 'boolean') return E.settings.speedAuto;
    return speedAuto;
  }
  function speedState() {
    var E = api();
    return { diff: E ? E.settings.diff : 'normal', speed: E ? E.settings.speed : 1,
      auto: speedAutoOn(), base: DIFF_SPEED };
  }
  function ensureBaseForStart(diff) {
    if (!speedAutoOn()) return false;
    return applyBaseSpeed(diff) > 0;
  }

  /* ======================================================================
     9. FINISH HOOK — XP, stats, tower records, secret unlock
     ====================================================================== */
  var hooked = false;
  function hookFinish() {
    var V = v7(); if (!V || hooked) return false;
    hooked = true;
    var orig = V.onFinish;
    V.onFinish = function (G, grade, p) {
      try { if (orig) orig(G, grade, p); } catch (e) {}
      try { afterFinish(G, grade, p); } catch (e) {}
    };
    return true;
  }
  function afterFinish(G, grade, p) {
    var st = s8(); if (!st || !G) return;
    var c = (G.counts || {});
    var perfect = c.perfect || 0;
    st.stats.plays = (st.stats.plays || 0) + 1;
    st.stats.perfect = (st.stats.perfect || 0) + perfect;
    st.stats.great = (st.stats.great || 0) + (c.great || 0);
    st.stats.bestCombo = Math.max(st.stats.bestCombo || 0, G.maxCombo || 0);
    var diffBonus = { easy: 0, normal: 10, difficult: 20, crazy: 30 }[G.diff] || 10;
    var xp = 20 + diffBonus + (grade === 'PG' ? 40 : grade === 'S' ? 20 : grade === 'SS' ? 30 : 0);
    var boss = G.round && G.round.boss;
    if (boss && boss.defeated) {
      st.stats.bossClears = (st.stats.bossClears || 0) + 1;
      if (boss.def && boss.def.tower) {
        var rec = recordTower(boss.def.tower.kind, boss.def.tower.floor, boss.def.tower.stage, true);
        if (rec && rec.secret && rec.secret.indexOf('character') === 0) {
          toast('🌌 비밀 캐릭터 「유뷤무환」 해금! 노말 타워 150F 정복', 6000);
        } else if (rec && rec.secret && rec.secret.indexOf('skin') === 0) {
          toast('🌌 「유뷤무환」 스페셜 스킨 해금! 스킨 타워 150F 정복', 6000);
        } else if (rec && rec.title) {
          toast('🏷 ' + rec.title.name + ' 칭호 획득!', 4200);
        }
      }
    }
    addSeasonXp(xp);
    save();
  }

  /* ======================================================================
     10. THE 7-TIER GACHA ENGINE
     ====================================================================== */
  var GACHA = {
    note: { id: 'note', name: '노트 스킨', icon: '🎨', cost1: 100, cost10: 1000 },
    char: { id: 'char', name: '캐릭터', icon: '🎴', cost1: 150, cost10: 1500 },
    skin: { id: 'skin', name: '캐릭터 스킨', icon: '👗', cost1: 100, cost10: 1000 },
    holiday: { id: 'holiday', name: '한정 스킨', icon: '🎁', cost1: 300, cost10: 2700 }
  };
  function charTierOf(id) {
    if (!id) return 'rare';
    if (id === 'ubimuhwan') return 'hidden';
    if (id.indexOf('season_') === 0) return 'special';
    if (id.indexOf('wave') === 0) {
      var found = null;
      allV8Characters().forEach(function (c) { if (c.id === id) found = c; });
      return (found && found.tier7) || 'rare2';
    }
    var V = v7();
    var c = V && V.characters ? V.characters.filter(function (x) { return x.id === id; })[0] : null;
    var stage = c ? c.stage : 1;
    return ['basic', 'basic', 'basic', 'rare', 'rare', 'rare2', 'rare2', 'legend', 'legend', 'ultra'][Math.max(0, (stage || 1) - 1) % 10] || 'rare';
  }
  function noteTier(id, rarity) {
    if (id === 'ns_hidden_ubimuhwan') return 'hidden';
    if (id.indexOf('season_note_') === 0) return 'special';
    if (id.indexOf('cn_') === 0) return charTierOf(id.slice(3));
    if (id === 'taegeuk') return 'special';
    if (rarity === 'legend') return 'ultra';
    if (rarity === 'standard') return id === 'std_round' ? 'rare' : 'basic';
    if (id.indexOf('el_') === 0 || id.indexOf('rk_pick') === 0) return 'rare';
    if (id.indexOf('lg_') === 0) return 'ultra';
    return 'rare2';
  }
  function notePool() {
    var E = api() || {};
    var list = (E.noteSkins || []).slice();
    var seen = {};
    var out = {};
    TIERS.forEach(function (t) { out[t.id] = []; });
    list.forEach(function (s) {
      if (!s || !s.id || seen[s.id]) return;
      seen[s.id] = true;
      var tier = noteTier(s.id, s.rarity);
      (out[tier] || out.rare2).push({ id: s.id, name: s.name, kind: 'note', rarity: tier, shape: s.shape, c1: s.c1, c2: s.c2, desc: s.desc });
    });
    /* guarantees every tier has something to show and draw */
    if (!out.basic.length) out.basic.push({ id: 'std_pill', name: '오리지널 캡슐', kind: 'note', rarity: 'basic', shape: 'pill', c1: '#ff5d8f', c2: '#ffd166' });
    if (!out.rare.length) out.rare.push({ id: 'el_bolt', name: '번개 캡슐', kind: 'note', rarity: 'rare', shape: 'bolt', c1: '#00e5ff', c2: '#7c8cff' });
    if (!out.rare2.length) out.rare2.push({ id: 'rk_flame', name: '파이어 스트라이프', kind: 'note', rarity: 'rare2', shape: 'flame', c1: '#ff6b1a', c2: '#ff2d95' });
    if (!out.legend.length) out.legend.push({ id: 'cn_star', name: '시네마 스타', kind: 'note', rarity: 'legend', shape: 'star', c1: '#ffd93d', c2: '#ff8a5c' });
    if (!out.ultra.length) out.ultra.push({ id: 'lg_iris', name: '아이리스 프리즘', kind: 'note', rarity: 'ultra', shape: 'prism', c1: '#ffffff', c2: '#ff5d9e' });
    if (!out.special.length) out.special.push({ id: 'taegeuk', name: '태극 문양', kind: 'note', rarity: 'special', shape: 'taegeuk', c1: '#3b6bff', c2: '#ff3b4e' });
    if (!out.hidden.length) out.hidden.push({ id: 'ns_hidden_ubimuhwan', name: '유뷤무환 · 히든 노트', kind: 'note', rarity: 'hidden', shape: 'taegeuk', c1: '#b388ff', c2: '#38f9d7' });
    return out;
  }
  function charBaseTier(id, idx) {
    if (id === 'ubimuhwan') return 'hidden';
    if (id && id.indexOf('season_') === 0) return 'special';
    if (id && id.indexOf('wave') === 0) return charTierOf(id);
    return ['basic', 'basic', 'basic', 'rare', 'rare', 'rare2', 'rare2', 'legend', 'legend', 'ultra'][idx % 10] || 'rare';
  }
  function charPool() {
    var out = {};
    TIERS.forEach(function (t) { out[t.id] = []; });
    var V = v7();
    var chars = (V && V.characters ? V.characters : []).filter(function (c) { return !c.v8only || allV8Characters().filter(function (x) { return x.id === c.id; }).length; });
    var seen = {};
    chars.forEach(function (c) {
      if (seen[c.id]) return;
      if (c.id.indexOf('wave') === 0) {
        var wn = parseInt(c.id.replace('wave', '').split('_')[0], 10);
        if (!waveUnlocked(wn)) return;      /* a wave joins the pool on its unlock date */
      }
      seen[c.id] = true;
      var tier = c.id === 'ubimuhwan' ? 'hidden' : charBaseTier(c.id, c.stage ? c.stage - 1 : (c.id.charCodeAt(0) + c.id.length) % 10);
      var item = { id: c.id, name: c.name, kind: 'char', rarity: tier, c1: c.c1, c2: c.c2, char: c.id, art: c.art, alias: c.alias, note: c.id === 'ubimuhwan' ? '타워 150F 전용 · 뽑기에서는 각성 파편' : '' };
      (out[tier] || out.rare2).push(item);
    });
    /* season characters always exist even before the roster catches up */
    SEASONS.forEach(function (s) {
      var id = 'season_' + s.id;
      if (!out.special.filter(function (x) { return x.id === id; }).length) {
        out.special.push({ id: id, name: s.name, kind: 'char', rarity: 'special', c1: s.c1, c2: s.c2, char: id, alias: s.alias });
      }
    });
    if (!out.hidden.length) {
      out.hidden.push({ id: 'frag_ubimuhwan', name: '유뷤무환 각성 파편', kind: 'frag', rarity: 'hidden', c1: '#b388ff', c2: '#05060c', note: '타워 전용 캐릭터의 각성 파편' });
    }
    return out;
  }
  function skinPool() {
    var out = {};
    TIERS.forEach(function (t) { out[t.id] = []; });
    var V = v7();
    (V && V.hanbokSkins ? V.hanbokSkins : []).forEach(function (s) {
      if (s.char && s.char.indexOf('wave') === 0) {
        var wn = parseInt(s.char.replace('wave', '').split('_')[0], 10);
        if (!waveUnlocked(wn)) return;
      }
      var tier = charTierOf(s.char);
      if (tier === 'hidden') tier = 'special';
      (out[tier] || out.rare2).push({ id: s.id, name: s.name, kind: 'skin', rarity: tier, c1: s.c1, c2: s.c2, char: s.char });
    });
    SEASONS.forEach(function (s) {
      out.special.push({ id: 'season_skin_' + s.id, name: s.name + ' · 시즌 스페셜', kind: 'skin', rarity: 'special', c1: s.c1, c2: s.c2, char: 'season_' + s.id, note: '특수 회원권 시즌 스킨' });
    });
    out.hidden.push({ id: 'skin_hidden_ubimuhwan', name: '유뷤무환 · 스페셜 스킨', kind: 'skin', rarity: 'hidden', c1: '#b388ff', c2: '#38f9d7', char: 'ubimuhwan', note: '스킨 타워 150F 전용' });
    /* every tier needs a card */
    ['basic', 'rare', 'rare2', 'legend', 'ultra'].forEach(function (t, i) {
      if (!out[t].length) {
        var s = (V && V.hanbokSkins ? V.hanbokSkins[i % V.hanbokSkins.length] : null);
        if (s) out[t].push({ id: s.id, name: s.name, kind: 'skin', rarity: t, c1: s.c1, c2: s.c2, char: s.char });
      }
    });
    return out;
  }
  function holidayPool() {
    var out = {};
    TIERS.forEach(function (t) { out[t.id] = []; });
    var V = v7();
    var hs = (V && V.holidays) || [];
    hs.forEach(function (h, i) {
      var tier = TIERS[3 + (i % 3)].id;
      out[tier].push({ id: 'hday_' + h.id + '_haru', name: h.emoji + ' ' + h.name + ' 한정', kind: 'holiday', rarity: tier, c1: h.c1, c2: h.c2, holiday: h.id });
    });
    if (!hs.length) {
      out.legend.push({ id: 'hday_default', name: '한정 스킨', kind: 'holiday', rarity: 'legend', c1: '#ffd166', c2: '#ff5d9e' });
    }
    ['basic', 'rare', 'rare2', 'ultra', 'special', 'hidden'].forEach(function (t) {
      if (!out[t].length) out[t] = out[t].concat(out.legend.length ? out.legend : []);
    });
    return out;
  }
  function poolFor(type) {
    if (type === 'char') return charPool();
    if (type === 'skin') return skinPool();
    if (type === 'holiday') return holidayPool();
    return notePool();
  }
  function pickFromTier(pool, tier) {
    var list = pool[tier.id] || [];
    if (!list.length) {
      for (var i = 0; i < TIERS.length; i++) { if (pool[TIERS[i].id] && pool[TIERS[i].id].length) { list = pool[TIERS[i].id]; break; } }
    }
    return list[Math.floor(Math.random() * list.length)];
  }
  function freeAvailable(type) {
    var st = s8(); if (!st) return false;
    return st.gachaFree[type] !== localDate();
  }
  function gachaRates() {
    return TIERS.map(function (t) {
      return { id: t.id, name: t.name, rate: t.rate, aura: t.aura, bolt: t.bolt, c1: t.c1, c2: t.c2, rainbow: t.rainbow, glitch: t.glitch };
    });
  }
  function gachaTable() {
    var np = notePool(), cp = charPool(), sp = skinPool();
    return TIERS.map(function (t) {
      return {
        id: t.id, name: t.name, rate: t.rate, aura: t.aura, bolt: t.bolt, c1: t.c1, c2: t.c2,
        note: np[t.id].map(function (x) { return x.name; }),
        char: cp[t.id].map(function (x) { return x.name; }),
        skin: sp[t.id].map(function (x) { return x.name; })
      };
    });
  }
  var lastPull = { type: '', results: [], tier: 'basic', at: 0 };
  function rollPull(type, times, free) {
    var p = progress(), st = s8();
    if (!p || !st) return { ok: false, reason: 'no-progress' };
    var meta = GACHA[type];
    if (!meta) return { ok: false, reason: 'unknown-type' };
    var cost = free ? 0 : (times === 10 ? meta.cost10 : meta.cost1);
    if (free) {
      if (!freeAvailable(type)) return { ok: false, reason: 'free-used', message: '오늘의 ' + meta.name + ' 무료 뽑기는 이미 사용했어요' };
    }
    if (!free && (p.gems || 0) < cost) return { ok: false, reason: 'gems', need: cost, gems: p.gems || 0 };
    if (free) st.gachaFree[type] = localDate();
    else p.gems = (p.gems || 0) - cost;
    var pool = poolFor(type);
    var results = [];
    var top = 0;
    var V = v7() && v7().p7();
    for (var i = 0; i < times; i++) {
      var tier = rollTier();
      var item = pickFromTier(pool, tier);
      var dup = false;
      if (type === 'char') {
        var id = item.id;
        if (item.kind === 'frag' || id === 'ubimuhwan' || id === 'frag_ubimuhwan') {
          /* 유뷤무환 itself is tower-only: a hidden pull pays out as its awakening fragment */
          dup = true;
          p.gems = (p.gems || 0) + 30;
          p.noteSkins.ns_hidden_ubimuhwan = p.noteSkins.ns_hidden_ubimuhwan || true;
          item = { id: 'frag_ubimuhwan', name: '유뷤무환 각성 파편', kind: 'frag', rarity: 'hidden', c1: '#b388ff', c2: '#05060c' };
        } else if (V && V.chars[id]) { dup = true; p.gems = (p.gems || 0) + 30; }
        else if (V) { V.chars[id] = true; }
      } else if (type === 'skin' || type === 'holiday') {
        var sid = item.id;
        if (V && V.charSkin[sid]) { dup = true; p.gems = (p.gems || 0) + 30; }
        else if (V) { grantSkin(V, sid); }
      } else {
        if (p.noteSkins[item.id]) { dup = true; p.gems = (p.gems || 0) + 30; }
        else p.noteSkins[item.id] = true;
      }
      if (item.id === 'skin_hidden_ubimuhwan') st.ubimuhwanSkin = true;
      if (item.id === 'ns_hidden_ubimuhwan') { if (V && V.p7) {} }
      var rank = TIER_BY_ID[tier.id] ? tier.order : 0;
      if (rank > top) top = rank;
      results.push({ item: item, dup: dup, tab: type, tier: tier.id, tierName: tier.name });
    }
    st.gachaPulls[type] = (st.gachaPulls[type] || 0) + times;
    lastPull = { type: type, results: results, tier: TIERS[top].id, at: Date.now(), free: !!free, cost: cost };
    save();
    return { ok: true, type: type, results: results, tier: TIERS[top].id, cost: cost, free: !!free, gems: p.gems };
  }
  function simulateGacha(n, rnd) {
    n = n || 100000;
    var counts = {};
    TIERS.forEach(function (t) { counts[t.id] = 0; });
    for (var i = 0; i < n; i++) {
      var t = rollTier(rnd ? rnd() : Math.random());
      counts[t.id]++;
    }
    return { n: n, counts: counts };
  }

  /* ======================================================================
     11. REGISTER EVERYTHING WITH v7 (characters, skins, lines, abilities)
     ====================================================================== */
  var registered = false;
  function registerAll() {
    var V = v7();
    if (!V || !V.registerCharacter || registered) return registered;
    registered = true;
    /* abilities */
    if (V.abilities && !V.abilities.potential) {
      V.abilities.potential = {
        name: '잠재 능력', icon: '🌌', desc: '3각성부터 시즌 한정 능력이 개화해요', stat: '잠재 개화', unit: '%', digits: 0,
        val: function (l, aw) { return (aw || 0) >= 3 ? (100 + 6 * ((aw || 3) - 3) + 2 * (l - 1)) : 0; }
      };
      V.abilities.hidden = {
        name: '히든 리듬', icon: '♾️', desc: '모든 능력이 게임 최강 · 5각성까지', stat: '히든 배율', unit: '%', digits: 0,
        val: function (l, aw) { return (200 + 20 * (aw || 1) + 6 * (l - 1)); }
      };
    }
    SEASONS.forEach(function (s, i) {
      V.registerCharacter({
        id: 'season_' + s.id, name: s.name, en: s.en, alias: s.alias, gender: s.gender, art: s.art,
        style: s.style, c1: s.c1, c2: s.c2, hair: s.hair, hair2: s.hair2, eye: s.eye,
        shape: s.shape, effect: s.effect, ability: 'potential', tilt: 0, v8only: true,
        personality: s.personality, age: s.age, mbti: s.mbti, height: s.height, season: s.id
      });
    });
    WAVES.forEach(function (w) {
      if (w.n === 1) return;
      w.chars.forEach(function (c) {
        V.registerCharacter({
          id: c.id, name: c.name, en: c.en, alias: c.alias, gender: c.gender, art: c.art,
          style: c.style, c1: c.c1, c2: c.c2, shape: c.shape, effect: c.effect, ability: 'all', v8only: true,
          personality: c.personality, age: c.age, mbti: c.mbti, height: c.height, tier7: c.tier7
        });
      });
    });
    V.registerCharacter({
      id: SECRET.id, name: SECRET.name, en: SECRET.en, alias: SECRET.alias, gender: SECRET.gender, art: SECRET.art,
      style: SECRET.style, c1: SECRET.c1, c2: SECRET.c2, hair: SECRET.hair, hair2: SECRET.hair2, eye: SECRET.eye,
      jacket: SECRET.jacket, jacket2: SECRET.jacket2, ribbon: SECRET.ribbon, shape: SECRET.shape,
      effect: SECRET.effect, ability: 'hidden', tilt: 0, v8only: true,
      personality: SECRET.personality, age: SECRET.age, mbti: SECRET.mbti, height: SECRET.height
    });
    /* note skins: season + hidden */
    SEASONS.forEach(function (s) {
      V.registerNoteSkin({ id: 'season_note_' + s.id, name: s.name + ' · 시즌 노트', rarity: 'special', genre: '*',
        shape: s.shape, c1: s.c1, c2: s.c2, glow: 34, desc: '시즌 한정 노트' });
    });
    V.registerNoteSkin({ id: 'ns_hidden_ubimuhwan', name: '유뷤무환 · 히든 노트', rarity: 'hidden', genre: '*',
      shape: 'taegeuk', c1: '#b388ff', c2: '#38f9d7', glow: 46, desc: '히든 티어 노트 스킨' });
    /* hanbok skins for the v8 roster so every new face can wear one */
    if (V.hanbokSkins) {
      var haveHan = {};
      V.hanbokSkins.forEach(function (s) { haveHan[s.id] = true; });
      allV8Characters().forEach(function (c) {
        var id = 'hanbok_' + c.id;
        if (haveHan[id]) return;
        haveHan[id] = true;
        V.hanbokSkins.push({ id: id, name: c.name + ' · 한복', rarity: 'legend', char: c.id, c1: c.c1, c2: c.c2, desc: c.name + ' 한복 스킨' });
      });
    }
    /* v8.1 — four signature stage actions for every character (male/female) */
    if (window.__V7Actions && window.__V7Actions.assignAll) {
      try { window.__V7Actions.assignAll(); } catch (e) {}
    }
    /* dialogue for every new character */
    addCharacterLines();
    hookFinish();
    return true;
  }
  var LINE_TAILS = ['리듬은 거짓말을 안 해.', '다음 무대도 같이 가자!', '박자 하나하나가 기억이 돼.', '오늘 손끝이 가벼워.',
    '너의 박수를 들었어.', '한 곡 더? 좋아.', '비트가 나를 부르고 있어.', '이 순간을 저장해 둘게.',
    '긴장 반, 설렘 반.', '무대 뒤에서도 연습했어.', '이 노래, 너를 닮았어.', '조명이 켜지면 시작이야.'];
  var LINE_INTROS = ['안녕, 나는', '무대 위의', '리듬을 맡은', '오늘도 달리는', '조용한 관찰자', '빛을 모으는', '박자를 세는', '새벽의', '무지개를 그리는', '끝까지 가는'];
  function makeLines(name, seed) {
    var out = [];
    for (var i = 0; i < 100; i++) {
      var a = LINE_INTROS[(i + seed) % LINE_INTROS.length] + ' ' + name + '. ';
      var b = LINE_TAILS[(Math.floor(i / LINE_INTROS.length) + seed) % LINE_TAILS.length];
      out.push(a + b);
    }
    return out;
  }
  function addCharacterLines() {
    var V = v7();
    window.UVIM_CHAR_LINES = window.UVIM_CHAR_LINES || {};
    window.UVIM_SKIN_LINES = window.UVIM_SKIN_LINES || {};
    SEASONS.forEach(function (s, i) {
      window.UVIM_CHAR_LINES['season_' + s.id] = { name: s.name, all: makeLines(s.name, i + 3) };
      window.UVIM_SKIN_LINES.hanbok = window.UVIM_SKIN_LINES.hanbok || {};
      window.UVIM_SKIN_LINES.hanbok['season_' + s.id] = [
        s.name + ' · 한복 스킨이야. 결이 바뀌었어.', s.name + ' · 이 옷이면 무대가 따뜻해.', s.name + ' · 한복 자락이 박자에 흩날려.',
        s.name + ' · 시즌과 어울리는 색이지?', s.name + ' · 오늘은 전통의 리듬으로.'
      ];
    });
    WAVES.forEach(function (w) {
      if (w.n === 1) return;
      w.chars.forEach(function (c, i) {
        window.UVIM_CHAR_LINES[c.id] = { name: c.name, all: makeLines(c.name, w.n * 11 + i) };
        window.UVIM_SKIN_LINES.hanbok = window.UVIM_SKIN_LINES.hanbok || {};
        window.UVIM_SKIN_LINES.hanbok[c.id] = [
          c.name + ' · 한복 스킨 장착.', c.name + ' · 이번 웨이브는 한복으로.', c.name + ' · 자락이 리듬을 그려.',
          c.name + ' · 색이 마음에 들어?', c.name + ' · 무대가 궁궐 같아.'
        ];
      });
    });
    var hiddenLines = [];
    var HID_IN = ['나는 모든 박자의 주인.', '숨은 무대에서 널 기다렸어.', '유뷤무환, 리듬의 끝에서.', '히든 티어의 문을 열게.', '아무도 못 본 악보를 읽어.',
      '우주의 박자를 세고 있어.', '너의 손끝을 기억해.', '이 곡의 마지막 소절은 내가.', '빛보다 빠른 비트로.', '조용히, 하지만 확실하게.'];
    for (var i = 0; i < 120; i++) {
      hiddenLines.push(HID_IN[i % HID_IN.length] + ' ' + LINE_TAILS[(Math.floor(i / HID_IN.length) + 1) % LINE_TAILS.length]);
    }
    window.UVIM_CHAR_LINES.ubimuhwan = { name: '유뷤무환', all: hiddenLines };
    window.UVIM_SKIN_LINES.hidden = window.UVIM_SKIN_LINES.hidden || {};
    window.UVIM_SKIN_LINES.hidden.ubimuhwan = hiddenLines.slice(0, 40).map(function (x) { return '🌌 ' + x; });
    /* season characters share the hidden family so a special skin line exists */
    SEASONS.forEach(function (s, i) {
      window.UVIM_SKIN_LINES.hidden['season_' + s.id] = [
        '🌌 ' + s.name + ' · 시즌의 빛이 열렸어.', '🌌 잠재 능력, 개화 직전이야.', '🌌 이번 시즌은 내가 끝낼게.'
      ];
    });
    WAVES.forEach(function (w) {
      if (w.n === 1) return;
      w.chars.forEach(function (c) {
        window.UVIM_SKIN_LINES.hidden[c.id] = ['🌌 ' + c.name + ' · 숨은 무대에 섰어.', '🌌 웨이브의 끝에서 만나.', '🌌 이 리듬은 아직 비밀이야.'];
      });
    });
  }
  /* hidden ability / potential bonuses read by the engine */
  function wrapMultipliers() {
    var V = v7(); if (!V || V.__v8wrapped) return;
    V.__v8wrapped = true;
    var sm = V.scoreMul, bm = V.bossMul, hm = V.holdMul;
    function secretEquipped() {
      try {
        var v = V.p7();
        return !!(v && v.charEq === 'ubimuhwan' && v.chars && v.chars.ubimuhwan);
      } catch (e) { return false; }
    }
    function seasonPotential() {
      try {
        var v = V.p7();
        if (!v || !v.charEq || v.charEq.indexOf('season_') !== 0) return 0;
        var st = s8();
        var aw = (st && st.awaken[v.charEq]) || 0;
        return aw >= 3 ? 1 + 0.06 * (aw - 2) : 0;
      } catch (e) { return 0; }
    }
    V.scoreMul = function () { var m = sm ? sm() : 1; if (secretEquipped()) m *= 1.5; var sp = seasonPotential(); if (sp) m *= sp; return m; };
    V.bossMul = function () { var m = bm ? bm() : 1; if (secretEquipped()) m *= 1.35; return m; };
    V.holdMul = function () { var m = hm ? hm() : 1; if (secretEquipped()) m *= 1.3; return m; };
  }

  /* ======================================================================
     12. BOOT
     ====================================================================== */
  var booted = false;
  function boot() {
    if (booted) return true;
    var E = api(), V = v7();
    if (!E || !V) { setTimeout(boot, 250); return false; }
    var p = E.progress && typeof E.progress === 'object' ? E.progress
      : (window.RhythmEngine && typeof window.RhythmEngine.progress === 'function' ? (function () { try { return window.RhythmEngine.progress(); } catch (e) { return null; } })() : null);
    if (!p) { setTimeout(boot, 250); return false; }
    booted = true;
    registerAll();
    wrapMultipliers();
    syncSeason(s8());
    try { if (window.__v8ui && window.__v8ui.init) window.__v8ui.init(); } catch (e) {}
    return true;
  }

  window.__v8 = {
    version: VERSION,
    boot: boot,
    s8: s8,
    save: save,
    toast: toast,
    isAdmin: isAdmin,
    fmt: fmt,
    esc: esc,
    clamp: clamp,
    tiers: TIERS,
    tierById: TIER_BY_ID,
    tierSum: TIER_SUM,
    rollTier: rollTier,
    tierAt: tierAt,
    rates: gachaRates,
    table: gachaTable,
    gacha: {
      meta: GACHA,
      pools: poolFor,
      roll: rollPull,
      freeAvailable: freeAvailable,
      last: function () { return lastPull; },
      simulate: simulateGacha,
      state: function () { return window.__v8gacha ? window.__v8gacha.state() : { open: false }; },
      drag: function (p) { return window.__v8gacha ? window.__v8gacha.drag(p) : null; },
      skip: function () { return window.__v8gacha ? window.__v8gacha.skip() : null; },
      open: function (res) { return window.__v8gacha ? window.__v8gacha.open(res) : null; }
    },
    season: {
      info: seasonInfo,
      progress: seasonProgress,
      rewards: seasonRewards,
      claim: claimSeasonReward,
      buyMembership: buyMembership,
      addXp: addSeasonXp,
      quests: SEASON_QUESTS,
      claimQuest: claimSeasonQuest,
      levelFromXp: levelFromXp,
      xpNeed: seasonXpNeed,
      chars: SEASONS
    },
    maintenance: { at: maintenanceAt, active: maintenanceActive, anchor: MAINT_ANCHOR, cycle: MAINT_CYCLE, length: MAINT_LEN },
    waves: { characters: function (now) { return waveState(now); }, maps: function (now) { return mapWaveState(now); }, all: WAVES, mapAll: MAP_WAVES, unlocked: waveUnlocked },
    tower: {
      floors: TOWER_FLOORS, stages: TOWER_STAGES,
      def: towerDef, difficulty: towerDifficulty, state: towerState, cleared: towerCleared,
      floorCleared: towerFloorCleared, unlocked: towerUnlocked, start: towerStart, record: recordTower,
      title: towerFloorTitle, all: function () { return towerDefs; }
    },
    secret: {
      def: SECRET, state: secretState, awaken: awakenSecret, title: SECRET_HIDDEN_TITLE,
      upgrade: upgradeCharacter
    },
    speed: { base: DIFF_SPEED, apply: applyBaseSpeed, markCustom: markSpeedCustom, state: speedState, ensure: ensureBaseForStart },
    characters: allV8Characters,
    afterFinish: afterFinish,
    registerAll: registerAll,
    localDate: localDate
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 160); });
  else setTimeout(boot, 160);
  /* the engine boots asynchronously too — retry quietly until it is there */
  var tries = 0;
  var timer = setInterval(function () {
    tries++;
    if (boot() || tries > 120) clearInterval(timer);
  }, 250);
})();
