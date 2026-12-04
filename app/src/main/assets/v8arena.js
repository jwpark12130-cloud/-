/* =========================================================================
   Uvimmuwan beat · v8.3 — ⚔️ U Beat 아레나
   -------------------------------------------------------------------------
   A Brawl-Stars-style team arena that lives inside Uvimmuwan beat.

   · 100 distinct maps (12 themes) with walls, bushes, jump pads, speed tiles
     and gem / star objective zones — all generated deterministically.
   · Every playable character (10 core + season + waveform + 유뷤무환) gets an
     arena role: 원거리 · 근접 · 탱커 · 서포터, each with its own HP / damage /
     reload / range profile and per-character tuning.
   · 3-ammo basic attack with per-character reload, Super (궁극기), Gadget,
     U Special (Star Power), Mythic Gear, 6 shared common gears and the
     Lv.11 `U Wonderful` hypercharge.
   · Arena level Lv.1–Lv.11 per character, persisted in progress.v8.arena
     (localStorage + the mini-app backend / APK offline store).
   · 1v1 … 5v5 team battles with AI bots, and room codes for cross-device play.

   The DOM/UI half lives in v8arena_ui.js; this file is data + rules + the
   deterministic match simulation so every rule can be stress-tested headless.
   ========================================================================= */
(function () {
  'use strict';

  var VERSION = '8.3';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  var fmt = function (n) { return Math.round(n || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ','); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); };
  var round = function (v, d) { var p = Math.pow(10, d || 0); return Math.round(v * p) / p; };

  function hash(s) {
    var h = 2166136261, str = String(s || '');
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function rng(seed) {
    var t = seed >>> 0;
    return function () {
      t += 0x6D2B79F5;
      var r = Math.imul(t ^ (t >>> 15), 1 | t);
      r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
  }
  function pick(list, r) { return list[Math.floor(r() * list.length) % list.length]; }

  function v7() { return window.__v7 || null; }
  function api() { return window.__rhythm || null; }
  function progress() { try { return api() ? api().progress : null; } catch (e) { return null; } }
  function save() { try { if (window.__v8 && window.__v8.save) window.__v8.save(); else if (api() && api().saveProgress) api().saveProgress(); } catch (e) {} }
  function toast(msg, ms) { try { if (window.__v8 && window.__v8.toast) window.__v8.toast(msg, ms); } catch (e) {} }
  function localDate(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  /* ======================================================================
     1. ROLES
     ====================================================================== */
  var ROLES = {
    ranged: {
      id: 'ranged', name: '원거리', en: 'MARKSMAN', icon: '🎯', color: '#5ad1ff',
      hp: 168, damage: 34, speed: 3.55, reload: 1.05, range: 5.6, projSpeed: 9.5,
      desc: '긴 사거리 투사체 · 체력은 낮고 재장전이 빠른 편'
    },
    melee: {
      id: 'melee', name: '근접', en: 'ASSASSIN', icon: '⚔️', color: '#ff6b8f',
      hp: 195, damage: 64, speed: 4.15, reload: 0.62, range: 1.75, projSpeed: 0,
      desc: '짧은 사거리 고위력 참격 · 가장 빠른 이동'
    },
    tanker: {
      id: 'tanker', name: '탱커', en: 'TANKER', icon: '🛡️', color: '#ffc44d',
      hp: 268, damage: 57, speed: 2.95, reload: 1.8, range: 2.4, projSpeed: 0,
      desc: '높은 체력 · 짧은 사거리의 충격파 · 느린 재장전'
    },
    support: {
      id: 'support', name: '서포터', en: 'SUPPORT', icon: '✴️', color: '#a06bff',
      hp: 175, damage: 25, speed: 3.35, reload: 1.2, range: 4.6, projSpeed: 8.6,
      desc: '중거리 광역/치유 투사체 · 아군을 살린다'
    }
  };
  var ROLE_ORDER = ['ranged', 'melee', 'tanker', 'support'];

  /* core ten + named extras keep a hand-picked role */
  var NAMED_ROLE = {
    haru: 'melee', mio: 'ranged', zero: 'ranged', yuri: 'support', kai: 'melee',
    byeol: 'support', noa: 'tanker', sera: 'ranged', ren: 'tanker', arin: 'support',
    season_sol: 'ranged', season_mireu: 'support', season_noeul: 'ranged',
    ubimuhwan: 'melee'
  };

  /* ======================================================================
     2. ROSTER (every playable character in Uvimmuwan beat)
     ====================================================================== */
  var FALLBACK = [
    { id: 'haru', name: '강시우', gender: 'm', c1: '#7cff6b', c2: '#00e5ff' },
    { id: 'mio', name: '윤서진', gender: 'f', c1: '#ff6bd6', c2: '#7c8cff' },
    { id: 'zero', name: '한도윤', gender: 'm', c1: '#ffd166', c2: '#ff5d8f' },
    { id: 'yuri', name: '서하린', gender: 'f', c1: '#38f9d7', c2: '#7c8cff' },
    { id: 'kai', name: '백현우', gender: 'm', c1: '#ff9f1c', c2: '#ff3b5c' },
    { id: 'byeol', name: '정유나', gender: 'f', c1: '#a06bff', c2: '#38f9d7' },
    { id: 'noa', name: '최태양', gender: 'm', c1: '#00e5ff', c2: '#0066ff' },
    { id: 'sera', name: '임채원', gender: 'f', c1: '#ffb3d1', c2: '#8ab6ff' },
    { id: 'ren', name: '박지호', gender: 'm', c1: '#c8ff5c', c2: '#22ff88' },
    { id: 'arin', name: '송아라', gender: 'f', c1: '#ff8a5c', c2: '#ff2d95' }
  ];
  var rosterCache = { key: '', list: [] };
  function roster() {
    var V = v7();
    var src = (V && V.characters && V.characters.length) ? V.characters : FALLBACK;
    var key = src.length + ':' + (src[src.length - 1] && src[src.length - 1].id);
    if (rosterCache.key === key) return rosterCache.list;
    var out = [], seen = {};
    src.forEach(function (c) {
      if (!c || !c.id || seen[c.id]) return;
      seen[c.id] = true;
      out.push({
        id: c.id, name: c.name, en: c.en || c.id, gender: c.gender || 'm',
        c1: c.c1 || '#7c8cff', c2: c.c2 || '#38f9d7', alias: c.alias || '',
        role: roleOf(c.id), secret: c.id === 'ubimuhwan'
      });
    });
    rosterCache = { key: key, list: out };
    return out;
  }
  function charById(id) {
    return roster().filter(function (c) { return c.id === id; })[0] || roster()[0] || null;
  }
  function roleOf(id) {
    if (NAMED_ROLE[id]) return NAMED_ROLE[id];
    if (String(id).indexOf('wave') === 0) {
      var tail = String(id).replace(/^wave\d+_/, '');
      var n = parseInt(tail, 10) || hash(id);
      return ROLE_ORDER[n % 4];
    }
    return ROLE_ORDER[hash(id) % 4];
  }
  function statsFor(id) {
    var role = roleOf(id), base = ROLES[role], h = hash(id);
    var hpMul = 0.92 + ((h >>> 3) % 17) / 100;
    var dmgMul = 0.92 + ((h >>> 7) % 17) / 100;
    var spdMul = 0.97 + ((h >>> 11) % 7) / 100;
    var relMul = 0.90 + ((h >>> 13) % 21) / 100;
    if (id === 'ubimuhwan') { hpMul = 1.12; dmgMul = 1.10; spdMul = 1.04; relMul = 0.92; }
    return {
      role: role, roleName: base.name, roleIcon: base.icon, color: base.color,
      hp: Math.round(base.hp * hpMul), damage: round(base.damage * dmgMul, 1),
      speed: round(base.speed * spdMul, 2), reload: round(base.reload * relMul, 2),
      range: base.range, projSpeed: base.projSpeed, ammo: 3, en: base.en, desc: base.desc
    };
  }

  /* ======================================================================
     3. LOADOUT CATALOGS — 2 gadgets / 2 U Specials / 2 mythic gears per char
     ====================================================================== */
  var GADGET_DEFS = {
    ammo: { id: 'ammo', icon: '💥', name: '속사 탄창', desc: '즉시 탄창 3칸을 채운다', cd: 9, uses: 2 },
    dash: { id: 'dash', icon: '💨', name: '질풍 돌진', desc: '조준 방향으로 돌진 · 0.35초 무적', cd: 9, uses: 2 },
    heal: { id: 'heal', icon: '💚', name: '응급 붕대', desc: '최대 체력의 35%를 회복한다', cd: 11, uses: 2 },
    shield: { id: 'shield', icon: '🛡️', name: '강철 방벽', desc: '3초 동안 피해 40을 흡수한다', cd: 10, uses: 2 },
    slow: { id: 'slow', icon: '🕸️', name: '둔화 장판', desc: '주변 적을 2초 둔화시킨다', cd: 10, uses: 2 },
    blast: { id: 'blast', icon: '💣', name: '충격 폭발', desc: '주변 적에게 45 피해', cd: 10, uses: 2 },
    stealth: { id: 'stealth', icon: '🌫️', name: '연막 은신', desc: '2.2초 동안 모습을 감춘다', cd: 12, uses: 2 },
    boost: { id: 'boost', icon: '🔥', name: '분노 부스트', desc: '4초 동안 피해 +25%', cd: 11, uses: 2 }
  };
  var GADGET_POOL = {
    ranged: ['ammo', 'dash', 'shield', 'stealth'],
    melee: ['dash', 'heal', 'stealth', 'blast'],
    tanker: ['shield', 'heal', 'blast', 'slow'],
    support: ['heal', 'shield', 'slow', 'boost']
  };
  var SPECIAL_DEFS = {
    regen: { id: 'regen', icon: '🌱', name: '생명의 리듬', desc: '3초마다 최대 체력 2% 회복' },
    damage: { id: 'damage', icon: '⚡', name: '파괴의 박자', desc: '모든 피해 +12%' },
    speed: { id: 'speed', icon: '🌀', name: '질주의 비트', desc: '이동 속도 +10%' },
    reload: { id: 'reload', icon: '🔄', name: '연속 장전', desc: '재장전 속도 +20%' },
    supercharge: { id: 'supercharge', icon: '🔆', name: '궁극 충전', desc: '궁극기 게이지 충전 +25%' },
    vampire: { id: 'vampire', icon: '🩸', name: '흡혈의 선율', desc: '적중 시 체력 5% 회복' },
    longshot: { id: 'longshot', icon: '🔭', name: '저격의 시선', desc: '사거리 +15%' },
    thorns: { id: 'thorns', icon: '🌵', name: '반격의 화음', desc: '피격 시 적에게 10 반사 피해' }
  };
  var SPECIAL_IDS = ['regen', 'damage', 'speed', 'reload', 'supercharge', 'vampire', 'longshot', 'thorns'];
  var MYTHIC_DEFS = {
    mythic_super: { id: 'mythic_super', icon: '🌟', name: '각성의 서곡', desc: '매치 시작 시 궁극기 40% 충전' },
    mythic_wonder: { id: 'mythic_wonder', icon: '🌈', name: '무한의 앙코르', desc: 'U Wonderful 지속 +2초' },
    mythic_revive: { id: 'mythic_revive', icon: '🕊️', name: '부활의 하모니', desc: '첫 사망 시 50% 체력으로 1회 부활' },
    mythic_pierce: { id: 'mythic_pierce', icon: '🏹', name: '관통의 아리아', desc: '투사체가 적 1명을 추가 관통' },
    mythic_berserk: { id: 'mythic_berserk', icon: '😤', name: '역전의 크레셴도', desc: '체력 30% 이하일 때 피해 +30%' },
    mythic_gem: { id: 'mythic_gem', icon: '💎', name: '보석의 세레나데', desc: '보석을 주울 때 3번에 1번 +1개' },
    mythic_cdr: { id: 'mythic_cdr', icon: '⏱️', name: '가젯의 즉흥연주', desc: '명중 시 가젯 쿨다운 -0.3초' },
    mythic_shield: { id: 'mythic_shield', icon: '🔰', name: '수호의 코러스', desc: '8초마다 피해 15 보호막' }
  };
  var MYTHIC_IDS = ['mythic_super', 'mythic_wonder', 'mythic_revive', 'mythic_pierce', 'mythic_berserk', 'mythic_gem', 'mythic_cdr', 'mythic_shield'];

  var COMMON_GEARS = [
    { id: 'speed', icon: '👟', name: '스피드 기어', desc: '이동 속도 +8%', cost: 100 },
    { id: 'heal', icon: '💗', name: '회복 기어', desc: '5초마다 체력 1.5% 회복', cost: 100 },
    { id: 'damage', icon: '🗡️', name: '피해 기어', desc: '모든 피해 +8%', cost: 100 },
    { id: 'vision', icon: '👁️', name: '시야 기어', desc: '숨은 적을 더 멀리서 발견', cost: 100 },
    { id: 'shield', icon: '🧿', name: '보호막 기어', desc: '매치 시작 시 20 보호막', cost: 100 },
    { id: 'gadgetcd', icon: '⚙️', name: '가젯 쿨감 기어', desc: '가젯 쿨다운 -20%', cost: 100 }
  ];
  var GEAR_BY_ID = {};
  COMMON_GEARS.forEach(function (g) { GEAR_BY_ID[g.id] = g; });

  function gadgetList(charId) {
    var role = roleOf(charId), pool = GADGET_POOL[role], h = hash(charId);
    var a = pool[h % pool.length], b = pool[(h >>> 5) % pool.length];
    if (b === a) b = pool[(pool.indexOf(a) + 1) % pool.length];
    return [a, b].map(function (id, i) {
      var d = GADGET_DEFS[id];
      return { slot: 'g' + (i + 1), id: id, name: d.name, icon: d.icon, desc: d.desc, cd: d.cd, uses: d.uses };
    });
  }
  function specialList(charId) {
    var h = hash('sp' + charId);
    var a = SPECIAL_IDS[h % SPECIAL_IDS.length], b = SPECIAL_IDS[(h >>> 6) % SPECIAL_IDS.length];
    if (b === a) b = SPECIAL_IDS[(SPECIAL_IDS.indexOf(a) + 3) % SPECIAL_IDS.length];
    return [a, b].map(function (id, i) {
      var d = SPECIAL_DEFS[id];
      return { slot: 's' + (i + 1), id: id, name: d.name, icon: d.icon, desc: d.desc };
    });
  }
  function mythicList(charId) {
    var h = hash('my' + charId);
    var a = MYTHIC_IDS[h % MYTHIC_IDS.length], b = MYTHIC_IDS[(h >>> 8) % MYTHIC_IDS.length];
    if (b === a) b = MYTHIC_IDS[(MYTHIC_IDS.indexOf(a) + 5) % MYTHIC_IDS.length];
    return [a, b].map(function (id, i) {
      var d = MYTHIC_DEFS[id];
      return { slot: 'm' + (i + 1), id: id, name: d.name, icon: d.icon, desc: d.desc };
    });
  }
  var WONDER_WORDS = ['앵콜', '프리즘', '오버드라이브', '스타라이트', '글리치', '코스믹', '네온', '오로라'];
  function wonderfulOf(charId) {
    var c = charById(charId) || { name: charId };
    var w = WONDER_WORDS[hash('wo' + charId) % WONDER_WORDS.length];
    return {
      id: 'wonder', char: charId, name: c.name + ' · U WONDERFUL',
      title: 'U WONDERFUL · ' + w,
      desc: '8초 동안 이동 +25% · 피해 +25% · 재장전 +40% · 받는 피해 -20%',
      duration: 8, gauge: 100
    };
  }

  /* arena skins — wearing any of them is unlocked at Lv.9 */
  var SKINS = [
    { id: 'default', name: '기본 의상', c1: null, c2: null, need: 1 },
    { id: 'neon', name: '네온 아레나', c1: '#22ff88', c2: '#00e5ff', need: 9 },
    { id: 'gold', name: '골드 챔피언', c1: '#ffd166', c2: '#ff8a5c', need: 9 },
    { id: 'prism', name: '프리즘 챔피언', c1: '#b388ff', c2: '#38f9d7', need: 9 }
  ];

  /* ======================================================================
     4. PROGRESSION (progress.v8.arena)
     ====================================================================== */
  var COSTS = { gadget: 150, gear: 100, special: 200, mythic: 300, wonderful: 400 };
  var MAX_LEVEL = 11;
  /* v8.3 — 아레나 캐릭터 레벨업 비용(보석) · Lv.1→2 부터 Lv.10→11 까지 100~900 계단식 */
  var LEVEL_GEM_COSTS = [100, 150, 200, 300, 400, 500, 600, 700, 800, 900];
  var XP_TABLE = [0, 80, 200, 360, 560, 800, 1080, 1400, 1760, 2160, 2600]; /* index 0 → Lv.1 */
  var UNLOCK = { gadget: 5, gear: 6, special: 7, gear2: 8, skin: 9, mythic: 10, wonderful: 11 };
  var HOLIDAY_PRICES = { character: 1000, skin: 1500, note: 1500 };

  function defaultArena() {
    return {
      lv: {},            /* charId → {xp, level} */
      owned: { gadget: {}, gear: {}, special: {}, mythic: {}, wonderful: {} },
      load: {},          /* charId → {gadget,gear1,gear2,special,mythic,skin} */
      stats: { matches: 0, wins: 0, losses: 0, draws: 0, kills: 0, gems: 0, bestGems: 0 },
      selectedChar: '',
      teamSize: 5,
      lastMap: 0,
      firstWinDay: '',
      holidayOwned: {},
      rooms: { lastCode: '' }
    };
  }
  function fillArena(a) {
    var d = defaultArena();
    Object.keys(d).forEach(function (k) {
      if (a[k] === undefined || a[k] === null) a[k] = (d[k] && typeof d[k] === 'object' && !Array.isArray(d[k])) ? JSON.parse(JSON.stringify(d[k])) : d[k];
      else if (d[k] && typeof d[k] === 'object' && !Array.isArray(d[k]) && typeof a[k] === 'object') {
        Object.keys(d[k]).forEach(function (k2) { if (a[k][k2] === undefined) a[k][k2] = JSON.parse(JSON.stringify(d[k][k2])); });
      }
    });
    return a;
  }
  function state() {
    var p = progress();
    if (!p) return null;
    if (!p.v8 || typeof p.v8 !== 'object') p.v8 = {};
    if (!p.v8.arena || typeof p.v8.arena !== 'object') p.v8.arena = {};
    return fillArena(p.v8.arena);
  }
  function charLevel(charId) {
    var st = state(); if (!st) return 1;
    var rec = st.lv[charId];
    return rec && rec.level ? clamp(rec.level | 0, 1, MAX_LEVEL) : 1;
  }
  function charXp(charId) {
    var st = state(); if (!st) return 0;
    var rec = st.lv[charId];
    return rec && rec.xp ? Math.max(0, rec.xp | 0) : 0;
  }
  function levelFromXp(xp) {
    xp = Math.max(0, xp | 0);
    var lv = 1;
    for (var i = 0; i < XP_TABLE.length; i++) if (xp >= XP_TABLE[i]) lv = i + 1;
    return clamp(lv, 1, MAX_LEVEL);
  }
  function xpNeed(level) {
    if (level >= MAX_LEVEL) return 0;
    return XP_TABLE[clamp(level, 1, MAX_LEVEL - 1)] || 0;
  }
  function xpInto(charId) {
    var lv = charLevel(charId), xp = charXp(charId);
    return Math.max(0, xp - (XP_TABLE[lv - 1] || 0));
  }
  function xpToNext(charId) {
    var lv = charLevel(charId);
    if (lv >= MAX_LEVEL) return 0;
    return (XP_TABLE[lv] || 0) - (XP_TABLE[lv - 1] || 0);
  }
  function levelGemCost(level) {
    var lv = clamp(level | 0, 1, MAX_LEVEL);
    return lv >= MAX_LEVEL ? 0 : LEVEL_GEM_COSTS[lv - 1];
  }
  function addXp(charId, xp) {
    var st = state();
    if (!st || !charId || !xp) return { ok: false };
    var rec = st.lv[charId] || (st.lv[charId] = { xp: 0, level: 1 });
    if (!rec.level) rec.level = 1;
    /* v8.3: XP only fills the bar — 레벨업은 보석을 내고 직접 눌러요 */
    rec.xp = Math.max(0, Math.min(XP_TABLE[MAX_LEVEL - 1], (rec.xp || 0) + (xp | 0)));
    save();
    return { ok: true, level: rec.level, xp: rec.xp, up: 0, gained: [], gainedGems: 0 };
  }
  /* 다음 레벨에 필요한 XP 와 보석을 한 번에 알려줍니다 */
  function levelUpInfo(charId) {
    var lv = charLevel(charId);
    if (lv >= MAX_LEVEL) return { level: lv, max: true, next: lv, cost: 0, needXp: 0, haveXp: 0, xpLeft: 0, xpOk: true, can: false, unlock: '' };
    var needXp = (XP_TABLE[lv] || 0) - (XP_TABLE[lv - 1] || 0);
    var haveXp = Math.max(0, charXp(charId) - (XP_TABLE[lv - 1] || 0));
    var cost = levelGemCost(lv);
    var p = progress();
    var gems = p ? (p.gems || 0) : 0;
    var unlock = Object.keys(UNLOCK).filter(function (k) { return UNLOCK[k] === lv + 1; })[0] || '';
    return {
      level: lv, max: false, next: lv + 1, cost: cost, gems: gems, needXp: needXp, haveXp: haveXp,
      xpLeft: Math.max(0, needXp - haveXp), xpOk: haveXp >= needXp, gemsOk: gems >= cost,
      can: haveXp >= needXp && gems >= cost, unlock: unlock
    };
  }
  /* 레벨업: XP 조건을 채우고 보석을 내면 한 단계 오릅니다 */
  function levelUp(charId) {
    var st = state(), p = progress();
    if (!st || !p) return { ok: false, reason: 'no-state' };
    var info = levelUpInfo(charId);
    if (info.max) return { ok: false, reason: 'max', level: info.level };
    if (!info.xpOk) return { ok: false, reason: 'xp', need: info.xpLeft, level: info.level };
    if (!info.gemsOk) return { ok: false, reason: 'gems', need: info.cost, gems: p.gems || 0, level: info.level };
    var rec = st.lv[charId] || (st.lv[charId] = { xp: 0, level: 1 });
    p.gems = (p.gems || 0) - info.cost;
    rec.level = info.next;
    var unlock = Object.keys(UNLOCK).filter(function (k) { return UNLOCK[k] === info.next; })[0] || '';
    save();
    return { ok: true, level: rec.level, cost: info.cost, gems: p.gems, unlock: unlock };
  }
  function unlocked(charId, kind) {
    var lv = charLevel(charId);
    if (kind === 'gear1') return lv >= UNLOCK.gear;
    if (kind === 'gear2') return lv >= UNLOCK.gear2;
    if (kind === 'skin') return lv >= UNLOCK.skin;
    return lv >= (UNLOCK[kind] || 1);
  }

  /* ---------------------------------------------------------------- loadout */
  function loadOf(charId) {
    var st = state(); if (!st) return { gadget: '', gear1: '', gear2: '', special: '', mythic: '', skin: 'default' };
    var l = st.load[charId] || (st.load[charId] = {});
    ['gadget', 'gear1', 'gear2', 'special', 'mythic'].forEach(function (k) { if (l[k] === undefined) l[k] = ''; });
    if (!l.skin) l.skin = 'default';
    return l;
  }
  function equip(charId, kind, id) {
    var st = state(); if (!st) return { ok: false, reason: 'no-state' };
    var l = loadOf(charId);
    if (kind === 'skin') {
      if (charLevel(charId) < UNLOCK.skin) return { ok: false, reason: 'level', need: UNLOCK.skin };
      var sk = SKINS.filter(function (s) { return s.id === id; })[0];
      if (!sk) return { ok: false, reason: 'unknown' };
      if (id !== 'default') {
        var v = v7() && v7().p7();
        if (id === 'hanbok' && !(v && v.charSkin['hanbok_' + charId])) return { ok: false, reason: 'not-owned' };
      }
      l.skin = id; save(); return { ok: true, skin: id };
    }
    if (kind === 'gear1' || kind === 'gear2') {
      if (!unlocked(charId, kind)) return { ok: false, reason: 'level', need: UNLOCK[kind === 'gear1' ? 'gear' : 'gear2'] };
      var gears = (st.owned.gear[charId] || {});
      if (id && !gears[id]) return { ok: false, reason: 'not-owned' };
      if (id && l.gear1 === id) l.gear2 = l.gear2 === id ? '' : l.gear2;
      l[kind] = id || ''; save(); return { ok: true, slot: kind, gear: id || '' };
    }
    var map = { gadget: 'gadget', special: 'special', mythic: 'mythic' };
    var cat = map[kind];
    if (!cat) return { ok: false, reason: 'unknown-kind' };
    if (!unlocked(charId, cat)) return { ok: false, reason: 'level', need: UNLOCK[cat] };
    if (id) {
      var own = st.owned[cat][charId] || {};
      if (!own[id]) return { ok: false, reason: 'not-owned' };
    }
    var other = cat === 'gadget' ? l.gadget : cat === 'special' ? l.special : l.mythic;
    if (id && other === id) { /* same item cannot occupy both slots — nothing else to swap */ }
    l[cat] = id || '';
    save();
    return { ok: true, kind: cat, id: id || '' };
  }

  /* ------------------------------------------------------------------ shop */
  function shopItems(charId, kind) {
    var st = state(); if (!st) return [];
    var own = st.owned[kind] && st.owned[kind][charId] ? st.owned[kind][charId] : {};
    var lv = charLevel(charId);
    var need = UNLOCK[kind] || 1;
    if (kind === 'gadget') return gadgetList(charId).map(function (g) { return { id: g.slot, def: g.id, name: g.name, icon: g.icon, desc: g.desc, cost: COSTS.gadget, owned: !!own[g.slot], level: need, levelOk: lv >= need }; });
    if (kind === 'special') return specialList(charId).map(function (s) { return { id: s.slot, def: s.id, name: s.name, icon: s.icon, desc: s.desc, cost: COSTS.special, owned: !!own[s.slot], level: need, levelOk: lv >= need }; });
    if (kind === 'mythic') return mythicList(charId).map(function (m) { return { id: m.slot, def: m.id, name: m.name, icon: m.icon, desc: m.desc, cost: COSTS.mythic, owned: !!own[m.slot], level: need, levelOk: lv >= need }; });
    if (kind === 'gear') return COMMON_GEARS.map(function (g) { return { id: g.id, def: g.id, name: g.name, icon: g.icon, desc: g.desc, cost: COSTS.gear, owned: !!own[g.id], level: need, levelOk: lv >= need }; });
    if (kind === 'wonderful') return [{ id: 'wonder', def: 'wonder', name: wonderfulOf(charId).title, icon: '🌈', desc: wonderfulOf(charId).desc, cost: COSTS.wonderful, owned: !!own.wonder, level: need, levelOk: lv >= need }];
    return [];
  }
  function buy(kind, charId, itemId, st2) {
    var st = st2 || state(), p = progress();
    if (!st || !p) return { ok: false, reason: 'no-state' };
    var need = UNLOCK[kind] || 1;
    var lv = charLevel(charId);
    if (lv < need) return { ok: false, reason: 'level', need: need, level: lv };
    var cost = kind === 'gear' ? COSTS.gear : COSTS[kind] || 0;
    if (!cost) return { ok: false, reason: 'unknown-kind' };
    var bank = st.owned[kind] || (st.owned[kind] = {});
    var own = bank[charId] || (bank[charId] = {});
    var key = itemId;
    if (kind === 'gadget' || kind === 'special' || kind === 'mythic') {
      var list = kind === 'gadget' ? gadgetList(charId) : kind === 'special' ? specialList(charId) : mythicList(charId);
      var found = list.filter(function (x) { return x.slot === itemId || x.id === itemId; })[0];
      if (!found) return { ok: false, reason: 'unknown-item' };
      key = found.slot;
    } else if (kind === 'gear') {
      if (!GEAR_BY_ID[itemId]) return { ok: false, reason: 'unknown-item' };
    } else if (kind === 'wonderful') {
      key = 'wonder';
      if (charId !== 'ubimuhwan' && !charById(charId)) return { ok: false, reason: 'unknown-char' };
    } else {
      return { ok: false, reason: 'unknown-kind' };
    }
    if (own[key]) return { ok: false, reason: 'owned' };
    if ((p.gems || 0) < cost) return { ok: false, reason: 'gems', need: cost, gems: p.gems || 0 };
    p.gems -= cost;
    own[key] = true;
    /* the shared 6 common gears: buying once on a character covers both slots */
    if (kind === 'gear') {
      var l = loadOf(charId);
      if (!l.gear1) l.gear1 = key;
      else if (!l.gear2 && unlocked(charId, 'gear2')) l.gear2 = key;
    }
    if (kind === 'gadget' && !loadOf(charId).gadget) loadOf(charId).gadget = key;
    if (kind === 'special' && !loadOf(charId).special) loadOf(charId).special = key;
    if (kind === 'mythic' && !loadOf(charId).mythic) loadOf(charId).mythic = key;
    save();
    return { ok: true, kind: kind, id: key, cost: cost, gems: p.gems };
  }
  function ownsItem(charId, kind, itemId) {
    var st = state(); if (!st) return false;
    var b = st.owned[kind] && st.owned[kind][charId];
    return !!(b && b[itemId]);
  }
  function reqLevel(kind) { return UNLOCK[kind] || 1; }

  /* --------------------------------------------------------- effective kit */
  function kitFor(charId) {
    var st = state(), l = loadOf(charId), lv = charLevel(charId);
    var base = statsFor(charId);
    var out = {
      charId: charId, level: lv, base: base, role: base.role,
      hp: base.hp, damage: base.damage, speed: base.speed, reload: base.reload, range: base.range,
      ammo: 3, dmgMul: 1, spdMul: 1, relMul: 1, rangeMul: 1, superMul: 1, healOnHit: 0,
      thorns: 0, shieldStart: 0, visionMul: 1, gadgetCdMul: 1, gemBonus: 0,
      startSuper: 0, wonderBonus: 0, revive: false, pierce: 0, berserk: false,
      regen: 0, cdrOnHit: 0, shieldCycle: 0,
      gadget: '', gadgetDef: null, special: '', specialDef: null, mythic: '', mythicDef: null,
      wonderful: null, skin: l.skin || 'default', gears: [l.gear1, l.gear2].filter(Boolean)
    };
    /* U Special (always active) */
    var spList = specialList(charId);
    var sp = spList.filter(function (x) { return x.slot === l.special; })[0];
    if (sp && ownsItem(charId, 'special', sp.slot) && lv >= UNLOCK.special) {
      out.special = sp.id; out.specialDef = sp;
      if (sp.id === 'damage') out.dmgMul += 0.12;
      if (sp.id === 'speed') out.spdMul += 0.10;
      if (sp.id === 'reload') out.relMul -= 0.20;
      if (sp.id === 'supercharge') out.superMul += 0.25;
      if (sp.id === 'vampire') out.healOnHit = 0.05;
      if (sp.id === 'longshot') out.rangeMul += 0.15;
      if (sp.id === 'thorns') out.thorns = 10;
      if (sp.id === 'regen') out.regen = 0.02;
    }
    /* gadget */
    var gList = gadgetList(charId);
    var g = gList.filter(function (x) { return x.slot === l.gadget; })[0];
    if (g && ownsItem(charId, 'gadget', g.slot) && lv >= UNLOCK.gadget) { out.gadget = g.slot; out.gadgetDef = g; }
    /* mythic gear */
    var mList = mythicList(charId);
    var m = mList.filter(function (x) { return x.slot === l.mythic; })[0];
    if (m && ownsItem(charId, 'mythic', m.slot) && lv >= UNLOCK.mythic) {
      out.mythic = m.slot; out.mythicDef = m;
      if (m.id === 'mythic_super') out.startSuper = 40;
      if (m.id === 'mythic_wonder') out.wonderBonus = 2;
      if (m.id === 'mythic_revive') out.revive = true;
      if (m.id === 'mythic_pierce') out.pierce = 1;
      if (m.id === 'mythic_berserk') out.berserk = true;
      if (m.id === 'mythic_gem') out.gemBonus = 3;
      if (m.id === 'mythic_cdr') out.cdrOnHit = 0.3;
      if (m.id === 'mythic_shield') out.shieldCycle = 15;
    }
    /* 6 common gears — either slot, bought once, both slots use the same pool */
    var gears = [];
    if (lv >= UNLOCK.gear) {
      [l.gear1, l.gear2].forEach(function (gid, i) {
        if (!gid) return;
        if (i === 1 && lv < UNLOCK.gear2) return;
        if (!ownsItem(charId, 'gear', gid)) return;
        if (gears.indexOf(gid) >= 0) return;   /* same gear twice has no extra effect */
        gears.push(gid);
      });
    }
    gears.forEach(function (gid) {
      if (gid === 'speed') out.spdMul += 0.08;
      if (gid === 'heal') out.regen += 0.015;
      if (gid === 'damage') out.dmgMul += 0.08;
      if (gid === 'vision') out.visionMul += 0.20;
      if (gid === 'shield') out.shieldStart += 20;
      if (gid === 'gadgetcd') out.gadgetCdMul -= 0.20;
    });
    out.gears = gears;
    /* U Wonderful — Lv.11 */
    if (lv >= UNLOCK.wonderful && ownsItem(charId, 'wonderful', 'wonder')) {
      out.wonderful = wonderfulOf(charId);
    }
    out.hp = Math.round(base.hp);
    out.damage = round(base.damage * out.dmgMul, 2);
    out.speed = round(base.speed * out.spdMul, 3);
    out.reload = round(base.reload * Math.max(0.35, out.relMul), 3);
    out.range = round(base.range * out.rangeMul, 3);
    out.gadgetCdMul = clamp(out.gadgetCdMul, 0.5, 1);
    return out;
  }

  /* ======================================================================
     5. MAPS — 100 deterministic arenas
     ====================================================================== */
  var MAP_W = 26, MAP_H = 38, TILE = 32;
  var THEMES = [
    { id: 'neon', name: '네온 사이버', c1: '#00e5ff', c2: '#ff2bd1', ground: '#0a1230', grid: '#12224d', wall: '#1b3a7a', wallTop: '#2b5cc4', bush: '#0f5f5a' },
    { id: 'star', name: '스타라이트 플라자', c1: '#ffd166', c2: '#7c8cff', ground: '#101030', grid: '#1d1d55', wall: '#2c2a6e', wallTop: '#4b47b0', bush: '#1f5a5a' },
    { id: 'gem', name: '젬 동굴', c1: '#38f9d7', c2: '#a06bff', ground: '#0b1f22', grid: '#123338', wall: '#1c5257', wallTop: '#2b7d84', bush: '#14524a' },
    { id: 'boss', name: '보스 콜로세움', c1: '#ff3b5c', c2: '#ffb400', ground: '#2a0f16', grid: '#43161f', wall: '#6b1f2c', wallTop: '#a3303f', bush: '#4a2418' },
    { id: 'ice', name: '아이스 링크', c1: '#9fe8ff', c2: '#5b8cff', ground: '#0d1b2e', grid: '#16304d', wall: '#25568a', wallTop: '#3b7fc4', bush: '#1b4f5e' },
    { id: 'lava', name: '라바 코어', c1: '#ff6b1a', c2: '#ffd166', ground: '#2a0d05', grid: '#45160a', wall: '#6e2a10', wallTop: '#a8451b', bush: '#5a2a12' },
    { id: 'space', name: '스페이스 스테이션', c1: '#c7d2fe', c2: '#6a4cff', ground: '#080a1c', grid: '#141735', wall: '#2a3066', wallTop: '#454fa8', bush: '#1c2a4a' },
    { id: 'hanok', name: '한옥 마당', c1: '#ffb3a7', c2: '#8a5a3b', ground: '#1e150f', grid: '#33241a', wall: '#5b3b26', wallTop: '#8a5a3b', bush: '#2f4a22' },
    { id: 'glitch', name: '글리치 존', c1: '#22ff88', c2: '#05060c', ground: '#050f0a', grid: '#0c2216', wall: '#123a24', wallTop: '#22ff88', bush: '#12402a' },
    { id: 'aurora', name: '오로라 평원', c1: '#38f9d7', c2: '#ff8fd1', ground: '#0a1424', grid: '#122238', wall: '#1d4156', wallTop: '#2c6f7e', bush: '#175c4b' },
    { id: 'jungle', name: '정글 유적', c1: '#7cff6b', c2: '#2f7d32', ground: '#0f1a0c', grid: '#1a2c15', wall: '#2d4a20', wallTop: '#4b7a2f', bush: '#1d4a1d' },
    { id: 'candy', name: '캔디 파크', c1: '#ff8fb1', c2: '#ffe066', ground: '#22101c', grid: '#3a1c2e', wall: '#5c2a44', wallTop: '#8a4266', bush: '#3f2a4a' }
  ];
  var MAP_SFX = ['아레나', '광장', '회랑', '성채', '정원', '관문', '심장부', '미로', '결전장'];

  function protectedAt(x, y, w, h) {
    var cx = MAP_W / 2, cy = MAP_H / 2;
    if (x < cx + 3.4 && x + w > cx - 3.4 && y < cy + 3.4 && y + h > cy - 3.4) return true;
    if (y + h > MAP_H - 5 && Math.abs(x + w / 2 - cx) < 6) return true;   /* team A spawn */
    if (y < 5 && Math.abs(x + w / 2 - cx) < 6) return true;               /* team B spawn */
    return false;
  }

  var mapCache = {};
  function mapDef(n) {
    n = clamp(n | 0, 1, 100);
    if (mapCache[n]) return mapCache[n];
    var theme = THEMES[(n - 1) % THEMES.length];
    var variant = Math.floor((n - 1) / THEMES.length);
    var name = theme.name + ' ' + MAP_SFX[variant % MAP_SFX.length];
    var R = rng((n * 2654435761) >>> 0 ^ (n * 97 + 11));
    var walls = [], bushes = [], speed = [], pads = [], star = [];
    var cx = MAP_W / 2, cy = MAP_H / 2;

    function mirrorRect(x, y, w, h) {
      [[x, y], [MAP_W - x - w, y], [x, MAP_H - y - h], [MAP_W - x - w, MAP_H - y - h]].forEach(function (pt) {
        walls.push({ x: pt[0], y: pt[1], w: w, h: h });
      });
    }
    function mirrorCircle(x, y, r) {
      [[x, y], [MAP_W - x, y], [x, MAP_H - y], [MAP_W - x, MAP_H - y]].forEach(function (pt) {
        bushes.push({ x: pt[0], y: pt[1], r: r });
      });
    }

    var wallCount = 6 + (n % 5);
    for (var i = 0; i < wallCount; i++) {
      var w = 1 + Math.floor(R() * 3), h = 1 + Math.floor(R() * 3);
      var x = 1 + Math.floor(R() * (11 - w)), y = 3 + Math.floor(R() * (14 - h));
      if (protectedAt(x, y, w, h)) continue;
      mirrorRect(x, y, w, h);
    }
    /* a mid-lane cover block, always symmetric */
    mirrorRect(cx - 5.2, cy - 6.2, 1.4, 1.4);
    mirrorRect(cx + 3.8, cy + 4.8, 1.4, 1.4);

    var bushCount = 7 + (n % 5);
    for (var b = 0; b < bushCount; b++) {
      var bx = 1.4 + R() * 10.5, by = 3 + R() * 14, br = 0.9 + R() * 1.1;
      if (protectedAt(bx - br, by - br, br * 2, br * 2)) continue;
      mirrorCircle(bx, by, br);
    }

    /* speed tiles along the side lanes */
    var sy = 6 + Math.floor(R() * 8);
    [[2.2, sy, 1.6, 4], [MAP_W - 3.8, sy, 1.6, 4], [2.2, MAP_H - sy - 4, 1.6, 4], [MAP_W - 3.8, MAP_H - sy - 4, 1.6, 4]]
      .forEach(function (s) { speed.push({ x: s[0], y: s[1], w: s[2], h: s[3] }); });

    /* jump pads — mirrored about the horizontal midline so both teams meet
       exactly the same pads, and kept off the central corridor */
    var jy = 8 + Math.floor(R() * 6);
    var padL = cx - 4.6, padR = cx + 4.6;
    [padL, padR].forEach(function (px) {
      pads.push({ x: px, y: MAP_H - 10, tx: px, ty: 10 });
      pads.push({ x: px, y: 10, tx: px, ty: MAP_H - 10 });
    });
    [3.4, MAP_W - 3.4].forEach(function (px) {
      pads.push({ x: px, y: jy, tx: px, ty: MAP_H - jy });
      pads.push({ x: px, y: MAP_H - jy, tx: px, ty: jy });
    });

    /* star battle zones */
    star.push({ x: 4.2, y: cy, r: 1.9 });
    star.push({ x: MAP_W - 4.2, y: cy, r: 1.9 });

    var spawnA = [], spawnB = [];
    for (var s = 0; s < 5; s++) {
      spawnA.push({ x: cx + (s - 2) * 2.1, y: MAP_H - 3.0 });
      spawnB.push({ x: cx + (s - 2) * 2.1, y: 3.0 });
    }

    var def = {
      n: n, name: name, theme: theme, themeId: theme.id, variant: variant,
      w: MAP_W, h: MAP_H,
      walls: walls, bushes: bushes, speed: speed, pads: pads, star: star,
      gem: { x: cx, y: cy, r: 2.35 },
      spawns: [spawnA, spawnB],
      seed: (n * 2654435761) >>> 0
    };
    /* keep only reachable layouts: drop blockers until spawn ↔ centre walks */
    var guard = 0;
    while (!reachable(def) && guard < 12) {
      def.walls = def.walls.filter(function (w, i) { return i % (guard + 3) !== 0; });
      guard++;
    }
    def.wallCount = def.walls.length;
    mapCache[n] = def;
    return def;
  }

  function blockedAt(map, x, y, pad) {
    pad = pad || 0;
    if (x < 0.5 + pad || y < 0.5 + pad || x > map.w - 0.5 - pad || y > map.h - 0.5 - pad) return true;
    for (var i = 0; i < map.walls.length; i++) {
      var w = map.walls[i];
      if (x > w.x - pad && x < w.x + w.w + pad && y > w.y - pad && y < w.y + w.h + pad) return true;
    }
    return false;
  }
  function reachable(map) {
    var step = 0.5, cols = Math.ceil(map.w / step), rows = Math.ceil(map.h / step);
    var seen = new Uint8Array(cols * rows);
    var start = [Math.round(map.spawns[0][0].x / step), Math.round(map.spawns[0][0].y / step)];
    var q = [start], head = 0;
    seen[start[1] * cols + start[0]] = 1;
    var goalX = Math.round(map.gem.x / step), goalY = Math.round(map.gem.y / step);
    var found = false;
    while (head < q.length) {
      var cur = q[head++];
      if (Math.abs(cur[0] - goalX) <= 2 && Math.abs(cur[1] - goalY) <= 2) { found = true; break; }
      var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      for (var d = 0; d < 4; d++) {
        var nx = cur[0] + dirs[d][0], ny = cur[1] + dirs[d][1];
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
        var idx = ny * cols + nx;
        if (seen[idx]) continue;
        if (blockedAt(map, nx * step, ny * step, 0.35)) continue;
        seen[idx] = 1;
        q.push([nx, ny]);
      }
      if (q.length > 60000) break;
    }
    return found;
  }
  function mapList() {
    var out = [];
    for (var i = 1; i <= 100; i++) {
      var t = THEMES[(i - 1) % THEMES.length];
      out.push({ n: i, name: t.name + ' ' + MAP_SFX[Math.floor((i - 1) / THEMES.length) % MAP_SFX.length], theme: t.id, c1: t.c1, c2: t.c2 });
    }
    return out;
  }
  function randomMap(r) { return 1 + Math.floor((r ? r() : Math.random()) * 100); }

  /* ======================================================================
     6. MATCH SIMULATION
     ====================================================================== */
  var BOT_NAMES = ['네온', '루미', '체리', '제로', '아리', '카이', '유리', '별이', '새벽', '모래'];
  var MATCH_TIME = 150, GEM_NEED = 10, GEM_HOLD = 15, RESPAWN = 3;
  var GEM_SPAWN_EVERY = 2.4, GEM_MAX_GROUND = 8;

  function makeFighter(o) {
    var kit = o.kit || kitFor(o.charId);
    var f = {
      id: o.id, charId: o.charId, name: o.name, team: o.team, bot: !!o.bot, human: !!o.human,
      role: kit.role, kit: kit,
      x: o.x, y: o.y, r: 0.42, aim: o.team === 0 ? -Math.PI / 2 : Math.PI / 2,
      hp: kit.hp, maxHp: kit.hp, ammo: 3, reloadT: 0, atkCd: 0,
      gems: 0, alive: true, respawnT: 0, kills: 0, deaths: 0, dealt: 0,
      superG: kit.startSuper, wonderG: 0, hyper: 0, hyperMax: 0,
      gadgetUses: kit.gadgetDef ? kit.gadgetDef.uses : 0, gadgetCd: 0,
      shield: kit.shieldStart, shieldT: 0, starBuff: 0, boost: 0, slowT: 0, stealth: 0,
      jumpT: 0, jumpFrom: null, jumpTo: null, invuln: 0,
      reviveLeft: kit.revive ? 1 : 0, cdrAcc: 0, regenT: 0, shieldCycleT: 0, gemAcc: 0,
      lastHitBy: null, buffShieldCycle: 0
    };
    return f;
  }

  function teamChars(exclude) {
    var list = roster().filter(function (c) { return c.id !== exclude; });
    return list.length ? list : roster();
  }
  function createMatch(opts) {
    opts = opts || {};
    var size = clamp((opts.size | 0) || 5, 1, 5);
    var mapN = clamp((opts.map | 0) || randomMap(opts.rng), 1, 100);
    var map = mapDef(mapN);
    var myChar = opts.charId || selectedChar();
    var humanCount = clamp(opts.humans == null ? 1 : opts.humans, 0, size * 2);
    var match = {
      map: map, mapN: mapN, size: size, time: MATCH_TIME, elapsed: 0, over: false, winner: -1,
      fighters: [], projectiles: [], gems: [], particles: [], events: [],
      gemTimer: 0.6, countdown: { team: -1, t: 0 }, starState: [], teamGems: [0, 0],
      input: { mx: 0, my: 0, ax: 0, ay: 0, fire: false, super: false, gadget: false, wonder: false, aimMode: false },
      stats: { shots: 0, hits: 0, gems: 0, kills: 0, deaths: 0 }, server: null, id: 0
    };
    map.star.forEach(function () { match.starState.push({ cd: 0, charge: 0 }); });

    var chars = teamChars(myChar);
    var used = {};
    /* both teams get the same role spread so neither side starts with a
       composition advantage: slot 0 ranged · 1 melee · 2 tanker · 3 support */
    var roleBag = {};
    ROLE_ORDER.forEach(function (r) { roleBag[r] = []; });
    chars.forEach(function (c) { (roleBag[roleOf(c.id)] || roleBag.ranged).push(c); });
    var roleIx = { ranged: 0, melee: 0, tanker: 0, support: 0 };
    function charFor(role, seed) {
      var list = roleBag[role] && roleBag[role].length ? roleBag[role] : chars;
      for (var i = 0; i < list.length; i++) {
        var c = list[(seed + i) % list.length];
        if (!used[c.id] || i === list.length - 1) { used[c.id] = true; return c; }
      }
      return list[0];
    }
    var id = 0;
    for (var t = 0; t < 2; t++) {
      for (var s = 0; s < size; s++) {
        var isHuman = (t === 0 && s < humanCount);
        var role = ROLE_ORDER[s % ROLE_ORDER.length];
        var c = isHuman ? charById(myChar) : charFor(role, s * 3 + mapN + roleIx[role]++);
        var sp = map.spawns[t][s % 5];
        var kit = isHuman ? kitFor(myChar) : kitFor(c.id);
        var f = makeFighter({
          id: 'f' + (id++), charId: c.id, team: t, bot: !isHuman, human: isHuman,
          name: isHuman ? (opts.playerName || '나') : BOT_NAMES[(t * 5 + s + mapN) % BOT_NAMES.length],
          x: sp.x, y: sp.y, kit: kit
        });
        f.isMe = isHuman;
        f.invuln = 1.5;   /* spawn protection for everyone at the opening bell */
        if (!isHuman) {
          /* bots get a fair kit: same rules, no gems spent */
          f.botSkill = 0.62 + ((hash(c.id + s) % 22) / 100);   /* .62 – .83 */
        }
        match.fighters.push(f);
      }
    }
    match.me = match.fighters.filter(function (f) { return f.isMe; })[0];
    recountGems(match);
    return match;
  }

  function recountGems(m) {
    var a = 0, b = 0;
    m.fighters.forEach(function (f) { if (f.team === 0) a += f.gems; else b += f.gems; });
    m.teamGems = [a, b];
    return m.teamGems;
  }

  function visible(m, f, other) {
    if (other.stealth > 0) return false;
    var inBush = inBushAt(m, other.x, other.y);
    if (!inBush) return true;
    var d = Math.hypot(other.x - f.x, other.y - f.y);
    var range = 1.9 * (f.kit.visionMul || 1);
    return d < range;
  }
  function inBushAt(m, x, y) {
    for (var i = 0; i < m.map.bushes.length; i++) {
      var b = m.map.bushes[i];
      if ((x - b.x) * (x - b.x) + (y - b.y) * (y - b.y) < b.r * b.r) return true;
    }
    return false;
  }
  function onSpeed(m, x, y) {
    for (var i = 0; i < m.map.speed.length; i++) {
      var s = m.map.speed[i];
      if (x > s.x && x < s.x + s.w && y > s.y && y < s.y + s.h) return true;
    }
    return false;
  }

  function collide(f, map) {
    for (var i = 0; i < map.walls.length; i++) {
      var w = map.walls[i];
      var cx = clamp(f.x, w.x, w.x + w.w), cy = clamp(f.y, w.y, w.y + w.h);
      var dx = f.x - cx, dy = f.y - cy, d2 = dx * dx + dy * dy;
      if (d2 < f.r * f.r) {
        if (d2 > 1e-8) {
          var d = Math.sqrt(d2);
          f.x = cx + (dx / d) * f.r;
          f.y = cy + (dy / d) * f.r;
        } else {
          /* inside the rect: push out through the nearest edge */
          var left = f.x - w.x, right = w.x + w.w - f.x, top = f.y - w.y, bottom = w.y + w.h - f.y;
          var min = Math.min(left, right, top, bottom);
          if (min === left) f.x = w.x - f.r;
          else if (min === right) f.x = w.x + w.w + f.r;
          else if (min === top) f.y = w.y - f.r;
          else f.y = w.y + w.h + f.r;
        }
      }
    }
    f.x = clamp(f.x, 0.5 + f.r, map.w - 0.5 - f.r);
    f.y = clamp(f.y, 0.5 + f.r, map.h - 0.5 - f.r);
  }

  function damageOf(f, target) {
    var dmg = f.kit.damage;
    if (f.boost > 0) dmg *= 1.25;
    if (f.starBuff > 0) dmg *= 1.15;
    if (f.hyper > 0) dmg *= 1.25;
    if (f.kit.berserk && f.hp < f.maxHp * 0.3) dmg *= 1.30;
    return dmg;
  }

  function addParticles(m, x, y, color, n) {
    for (var i = 0; i < (n || 4); i++) {
      if (m.particles.length > 160) break;
      var a = Math.random() * Math.PI * 2, sp = 1.5 + Math.random() * 3;
      m.particles.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.45 + Math.random() * 0.3, max: 0.75, color: color });
    }
  }

  function applyDamage(m, target, amount, src) {
    if (!target.alive || amount <= 0) return 0;
    if (target.invuln > 0) return 0;
    var dmg = amount;
    if (target.hyper > 0) dmg *= 0.8;
    if (target.shield > 0) {
      var used = Math.min(target.shield, dmg);
      target.shield -= used;
      dmg -= used;
      if (used > 0) addParticles(m, target.x, target.y, '#8fe3ff', 2);
    }
    target.hp -= dmg;
    target.lastHitBy = src || null;
    if (src) {
      src.dealt += amount;
      src.superG = clamp(src.superG + amount * 0.18 * (src.kit.superMul || 1) + 2, 0, 100);
      src.wonderG = clamp(src.wonderG + amount * 0.07, 0, 100);
      if (src.kit.healOnHit) src.hp = Math.min(src.maxHp, src.hp + src.maxHp * src.kit.healOnHit);
      if (src.kit.cdrOnHit) src.cdrAcc += src.kit.cdrOnHit;
      if (src.team !== target.team) m.stats.hits += (src.isMe ? 1 : 0);
    }
    if (target.kit.thorns && src && src.team !== target.team) {
      src.hp -= target.kit.thorns;
      if (src.hp <= 0) kill(m, src, target);
    }
    addParticles(m, target.x, target.y, '#ffd166', 3);
    if (target.hp <= 0) kill(m, target, src);
    return amount;
  }

  function kill(m, f, by) {
    if (!f.alive) return;
    f.alive = false;
    f.hp = 0;
    f.deaths++;
    f.respawnT = RESPAWN;
    if (by && by.team !== f.team) { by.kills++; if (by.isMe) m.stats.kills++; }
    if (f.isMe) m.stats.deaths++;
    /* drop carried gems */
    for (var i = 0; i < f.gems; i++) {
      var a = Math.random() * Math.PI * 2, d = 0.4 + Math.random() * 0.9;
      m.gems.push({ x: clamp(f.x + Math.cos(a) * d, 0.8, m.map.w - 0.8), y: clamp(f.y + Math.sin(a) * d, 0.8, m.map.h - 0.8), delay: 0.55, bob: Math.random() * 6 });
    }
    f.gems = 0;
    if (f.kit.revive && f.reviveLeft > 0) {
      f.reviveLeft--;
      f.alive = true; f.hp = Math.round(f.maxHp * 0.5); f.respawnT = 0; f.invuln = 1.2;
      m.events.push({ type: 'revive', id: f.id, name: f.name });
    }
    recountGems(m);
    addParticles(m, f.x, f.y, '#ff5d8f', 14);
    m.events.push({ type: 'ko', id: f.id, by: by ? by.id : null, name: f.name, team: f.team });
  }

  function respawn(m, f) {
    var sp = m.map.spawns[f.team][0];
    f.x = sp.x + (Math.random() - 0.5) * 1.2;
    f.y = sp.y + (Math.random() - 0.5) * 0.6;
    f.hp = f.maxHp; f.alive = true; f.ammo = 3; f.reloadT = 0; f.atkCd = 0;
    f.shield = f.kit.shieldStart; f.invuln = 1.0; f.gems = 0;
    f.hyper = 0; f.boost = 0; f.starBuff = 0; f.slowT = 0; f.stealth = 0;
    f.gadgetCd = 0;
    collide(f, m.map);
  }

  function fireBasic(m, f, ax, ay) {
    if (f.atkCd > 0 || f.ammo <= 0) return false;
    var len = Math.hypot(ax, ay) || 1;
    ax /= len; ay /= len;
    f.aim = Math.atan2(ay, ax);
    f.ammo--;
    f.atkCd = 0.30;
    f.reloadT = Math.min(f.reloadT, f.kit.reload * 0.65);
    m.stats.shots += f.isMe ? 1 : 0;
    var kit = f.kit;
    if (kit.role === 'melee') {
      /* arc slash in front — at most two targets, the second takes 60% */
      var reach = kit.range, cand = [];
      m.fighters.forEach(function (o) {
        if (!o.alive || o.team === f.team) return;
        var dx = o.x - f.x, dy = o.y - f.y, d = Math.hypot(dx, dy);
        if (d > reach + o.r) return;
        var dot = (dx / (d || 1)) * ax + (dy / (d || 1)) * ay;
        if (dot < 0.15) return;
        cand.push({ o: o, d: d });
      });
      cand.sort(function (a, b) { return a.d - b.d; });
      cand.slice(0, 2).forEach(function (c, i) {
        applyDamage(m, c.o, damageOf(f, c.o) * (i ? 0.6 : 1), f);
      });
      addParticles(m, f.x + ax * 1.1, f.y + ay * 1.1, '#ff9db3', 6);
      m.events.push({ type: 'slash', x: f.x + ax * 1.1, y: f.y + ay * 1.1, a: f.aim });
      return true;
    }
    if (kit.role === 'tanker') {
      var cand2 = [];
      m.fighters.forEach(function (o) {
        if (!o.alive || o.team === f.team) return;
        var dx = o.x - f.x, dy = o.y - f.y, d = Math.hypot(dx, dy);
        if (d > kit.range + o.r) return;
        var dot = (dx / (d || 1)) * ax + (dy / (d || 1)) * ay;
        if (dot < 0.25) return;
        cand2.push({ o: o, d: d });
      });
      cand2.sort(function (a, b) { return a.d - b.d; });
      cand2.slice(0, 3).forEach(function (c, i) {
        applyDamage(m, c.o, damageOf(f, c.o) * (i ? 0.65 : 1), f);
        c.o.slowT = Math.max(c.o.slowT, 0.6);
      });
      addParticles(m, f.x + ax * 1.4, f.y + ay * 1.4, '#ffd166', 8);
      m.events.push({ type: 'wave', x: f.x + ax * 1.2, y: f.y + ay * 1.2, a: f.aim });
      return true;
    }
    /* ranged + support projectiles */
    var support = kit.role === 'support';
    m.projectiles.push({
      x: f.x + ax * 0.55, y: f.y + ay * 0.55,
      vx: ax * kit.projSpeed, vy: ay * kit.projSpeed,
      team: f.team, owner: f, dmg: damageOf(f, null), traveled: 0, max: kit.range,
      pierce: kit.pierce || 0, heal: support ? 12 : 0, hit: {}, r: support ? 0.26 : 0.22,
      color: ROLES[kit.role].color, support: support
    });
    return true;
  }

  function useSuper(m, f) {
    if (f.superG < 100 || !f.alive) return false;
    f.superG = 0;
    var kit = f.kit, ax = Math.cos(f.aim), ay = Math.sin(f.aim);
    if (kit.role === 'ranged') {
      for (var i = -2; i <= 2; i++) {
        var a = f.aim + i * 0.16;
        m.projectiles.push({
          x: f.x + Math.cos(a) * 0.5, y: f.y + Math.sin(a) * 0.5,
          vx: Math.cos(a) * kit.projSpeed * 1.15, vy: Math.sin(a) * kit.projSpeed * 1.15,
          team: f.team, owner: f, dmg: kit.damage * 1.15, traveled: 0, max: kit.range * 1.15,
          pierce: 1 + (kit.pierce || 0), hit: {}, r: 0.26, color: '#ffe066', superShot: true
        });
      }
    } else if (kit.role === 'melee') {
      f.x = clamp(f.x + ax * 2.1, 1, m.map.w - 1);
      f.y = clamp(f.y + ay * 2.1, 1, m.map.h - 1);
      collide(f, m.map);
      f.invuln = 0.45;
      m.fighters.forEach(function (o) {
        if (!o.alive || o.team === f.team) return;
        if (Math.hypot(o.x - f.x, o.y - f.y) < 2.4) applyDamage(m, o, kit.damage * 2.1, f);
      });
      addParticles(m, f.x, f.y, '#ff6b8f', 16);
    } else if (kit.role === 'tanker') {
      m.fighters.forEach(function (o) {
        if (!o.alive || o.team === f.team) return;
        var d = Math.hypot(o.x - f.x, o.y - f.y);
        if (d < 3.1) {
          applyDamage(m, o, kit.damage * 2.0, f);
          o.slowT = Math.max(o.slowT, 2.0);
          var ang = Math.atan2(o.y - f.y, o.x - f.x);
          o.x = clamp(o.x + Math.cos(ang) * 0.9, 1, m.map.w - 1);
          o.y = clamp(o.y + Math.sin(ang) * 0.9, 1, m.map.h - 1);
          collide(o, m.map);
        }
      });
      addParticles(m, f.x, f.y, '#ffc44d', 20);
    } else {
      m.fighters.forEach(function (o) {
        var d = Math.hypot(o.x - f.x, o.y - f.y);
        if (d > 3.2) return;
        if (o.team === f.team) o.hp = Math.min(o.maxHp, o.hp + o.maxHp * 0.35);
        else applyDamage(m, o, kit.damage * 1.4, f);
      });
      addParticles(m, f.x, f.y, '#a06bff', 20);
    }
    m.events.push({ type: 'super', x: f.x, y: f.y, role: kit.role, team: f.team });
    return true;
  }

  function useGadget(m, f) {
    if (!f.kit.gadgetDef || f.gadgetUses <= 0 || f.gadgetCd > 0) return false;
    var def = f.kit.gadgetDef;
    f.gadgetUses--;
    f.gadgetCd = def.cd * (f.kit.gadgetCdMul || 1);
    var ax = Math.cos(f.aim), ay = Math.sin(f.aim);
    var enemies = m.fighters.filter(function (o) { return o.alive && o.team !== f.team; });
    if (def.id === 'ammo') f.ammo = 3;
    if (def.id === 'dash') {
      f.x = clamp(f.x + ax * 1.8, 1, m.map.w - 1);
      f.y = clamp(f.y + ay * 1.8, 1, m.map.h - 1);
      f.invuln = 0.35; collide(f, m.map);
    }
    if (def.id === 'heal') f.hp = Math.min(f.maxHp, f.hp + f.maxHp * 0.35);
    if (def.id === 'shield') { f.shield = Math.max(f.shield, 40); f.shieldT = 3; }
    if (def.id === 'slow') enemies.forEach(function (o) { if (Math.hypot(o.x - f.x, o.y - f.y) < 3.2) o.slowT = Math.max(o.slowT, 2); });
    if (def.id === 'blast') enemies.forEach(function (o) { if (Math.hypot(o.x - f.x, o.y - f.y) < 2.6) applyDamage(m, o, 45, f); });
    if (def.id === 'stealth') f.stealth = 2.2;
    if (def.id === 'boost') f.boost = 4;
    addParticles(m, f.x, f.y, ROLES[f.role].color, 10);
    m.events.push({ type: 'gadget', id: def.id, x: f.x, y: f.y, name: f.name });
    return true;
  }

  function useWonder(m, f) {
    if (!f.kit.wonderful || f.wonderG < 100 || f.hyper > 0) return false;
    f.wonderG = 0;
    f.hyper = f.kit.wonderful.duration + (f.kit.wonderBonus || 0);
    f.hyperMax = f.hyper;
    m.events.push({ type: 'wonder', x: f.x, y: f.y, name: f.name });
    addParticles(m, f.x, f.y, '#ff5d9e', 24);
    return true;
  }

  function pickupGem(m, f, g) {
    f.gems++;
    m.stats.gems += f.isMe ? 1 : 0;
    if (f.isMe) f.kit.gemBonus && f.kit.gemBonus > 0 ? 0 : 0;
    if (f.kit.mythic === 'mythic_gem') {
      f.gemAcc = (f.gemAcc || 0) + 1;
      if (f.gemAcc % 3 === 0) f.gems++;
    }
    f.wonderG = clamp(f.wonderG + 4, 0, 100);
    recountGems(m);
  }

  function starZoneAt(m, f) {
    for (var i = 0; i < m.map.star.length; i++) {
      var s = m.map.star[i], st = m.starState[i];
      if (st.cd > 0) continue;
      if (Math.hypot(f.x - s.x, f.y - s.y) < s.r) return i;
    }
    return -1;
  }

  function endMatch(m, why) {
    if (m.over) return m;
    m.over = true;
    m.why = why || 'time';
    if (m.winner === -1) {
      var g = m.teamGems;
      m.winner = g[0] > g[1] ? 0 : g[1] > g[0] ? 1 : -1;
    }
    return m;
  }

  function stepMatch(m, dt) {
    if (!m || m.over) return m;
    dt = Math.min(Math.max(dt || 0, 0), 0.05);
    if (dt === 0) return m;
    m.time -= dt; m.elapsed += dt;
    if (m.time <= 0) { m.time = 0; endMatch(m, 'time'); return m; }

    /* gem spawns */
    m.gemTimer -= dt;
    var groundCount = m.gems.filter(function (g) { return g.delay <= 0; }).length;
    if (m.gemTimer <= 0 && groundCount < GEM_MAX_GROUND) {
      m.gemTimer = GEM_SPAWN_EVERY;
      var ang = Math.random() * Math.PI * 2, rad = Math.random() * (m.map.gem.r - 0.5);
      m.gems.push({ x: m.map.gem.x + Math.cos(ang) * rad, y: m.map.gem.y + Math.sin(ang) * rad, delay: 0.25, bob: Math.random() * 6 });
    }

    var i, f;
    for (i = 0; i < m.fighters.length; i++) {
      f = m.fighters[i];
      if (f.invuln > 0) f.invuln = Math.max(0, f.invuln - dt);
      if (f.gadgetCd > 0) f.gadgetCd = Math.max(0, f.gadgetCd - dt);
      if (f.cdrAcc > 0 && f.gadgetCd > 0) { f.gadgetCd = Math.max(0, f.gadgetCd - f.cdrAcc); f.cdrAcc = 0; }
      if (f.atkCd > 0) f.atkCd = Math.max(0, f.atkCd - dt);
      if (f.hyper > 0) { f.hyper = Math.max(0, f.hyper - dt); if (f.hyper === 0) f.hyperMax = 0; }
      if (f.boost > 0) f.boost = Math.max(0, f.boost - dt);
      if (f.starBuff > 0) f.starBuff = Math.max(0, f.starBuff - dt);
      if (f.slowT > 0) f.slowT = Math.max(0, f.slowT - dt);
      if (f.stealth > 0) f.stealth = Math.max(0, f.stealth - dt);
      if (f.shieldT > 0) { f.shieldT = Math.max(0, f.shieldT - dt); if (f.shieldT === 0) f.shield = 0; }
      if (!f.alive) {
        f.respawnT -= dt;
        if (f.respawnT <= 0) respawn(m, f);
        continue;
      }
      /* sustaining effects */
      if (f.kit.regen) {
        f.regenT += dt;
        if (f.regenT >= 3) { f.regenT -= 3; f.hp = Math.min(f.maxHp, f.hp + f.maxHp * f.kit.regen); }
      }
      if (f.kit.shieldCycle) {
        f.shieldCycleT += dt;
        if (f.shieldCycleT >= 8) { f.shieldCycleT -= 8; f.shield = Math.max(f.shield, f.kit.shieldCycle); }
      }
      /* reload */
      if (f.ammo < 3) {
        f.reloadT += dt * (f.hyper > 0 ? 1 / 0.6 : 1);
        if (f.reloadT >= f.kit.reload) { f.reloadT -= f.kit.reload; f.ammo = Math.min(3, f.ammo + 1); }
      } else { f.reloadT = 0; }
      if (f.ammo === 0 && f.reloadT === 0) f.reloadT = 0.0001;
      /* jump pad */
      if (f.jumpT > 0) {
        f.jumpT -= dt;
        var k = 1 - Math.max(0, f.jumpT) / 0.55;
        f.x = f.jumpFrom.x + (f.jumpTo.x - f.jumpFrom.x) * k;
        f.y = f.jumpFrom.y + (f.jumpTo.y - f.jumpFrom.y) * k;
        if (f.jumpT <= 0) { f.jumpT = 0; collide(f, m.map); }
        continue;
      }
      var ctl = f.human ? m.input : aiThink(m, f, dt);
      var spd = f.kit.speed * (f.slowT > 0 ? 0.6 : 1) * (onSpeed(m, f.x, f.y) ? 1.5 : 1) * (f.hyper > 0 ? 1.25 : 1);
      var mx = ctl.mx || 0, my = ctl.my || 0, ml = Math.hypot(mx, my);
      if (ml > 1) { mx /= ml; my /= ml; ml = 1; }
      if (ml > 0.02) {
        f.x += mx * spd * dt;
        f.y += my * spd * dt;
        collide(f, m.map);
      }
      if (ctl.aimMode) {
        var al = Math.hypot(ctl.ax || 0, ctl.ay || 0);
        if (al > 0.01) f.aim = Math.atan2(ctl.ay / al, ctl.ax / al);
      }
      if (ctl.fire) fireBasic(m, f, Math.cos(f.aim), Math.sin(f.aim));
      /* remote humans from a room: ease toward the last synced snapshot */
      if (f.net && typeof f.netX === 'number' && isFinite(f.netX) && isFinite(f.netY)) {
        var lerp = Math.min(1, dt * 6);
        f.x += (f.netX - f.x) * lerp;
        f.y += (f.netY - f.y) * lerp;
        collide(f, m.map);
      }
      if (ctl.super) useSuper(m, f);
      if (ctl.gadget) useGadget(m, f);
      if (ctl.wonder) useWonder(m, f);
      /* jump pads */
      for (var p = 0; p < m.map.pads.length; p++) {
        var pad = m.map.pads[p];
        if (Math.hypot(f.x - pad.x, f.y - pad.y) < 0.55) {
          f.jumpT = 0.55; f.jumpFrom = { x: f.x, y: f.y }; f.jumpTo = { x: pad.tx, y: pad.ty };
          m.events.push({ type: 'jump', id: f.id, x: pad.x, y: pad.y });
          break;
        }
      }
      /* gems */
      for (var gi = m.gems.length - 1; gi >= 0; gi--) {
        var g = m.gems[gi];
        if (g.delay > 0) { g.delay -= dt; continue; }
        if (Math.hypot(f.x - g.x, f.y - g.y) < 0.75) { m.gems.splice(gi, 1); pickupGem(m, f, g); }
      }
      /* star zone */
      var sz = starZoneAt(m, f);
      if (sz >= 0) {
        m.starState[sz].charge += dt;
        if (m.starState[sz].charge >= 1.2) {
          m.starState[sz].charge = 0; m.starState[sz].cd = 18;
          f.starBuff = 12;
          m.events.push({ type: 'star', id: f.id, name: f.name, team: f.team });
        }
      }
    }
    for (i = 0; i < m.starState.length; i++) {
      if (m.starState[i].cd > 0) m.starState[i].cd = Math.max(0, m.starState[i].cd - dt);
      else if (m.starState[i].charge > 0 && !m.fighters.some(function (ff) { return ff.alive && Math.hypot(ff.x - m.map.star[i].x, ff.y - m.map.star[i].y) < m.map.star[i].r; })) m.starState[i].charge = 0;
    }

    /* projectiles */
    for (var pi = m.projectiles.length - 1; pi >= 0; pi--) {
      var pr = m.projectiles[pi];
      var sdt = dt;
      pr.x += pr.vx * sdt; pr.y += pr.vy * sdt;
      pr.traveled += Math.hypot(pr.vx, pr.vy) * sdt;
      var dead = pr.traveled > pr.max || blockedAt(m.map, pr.x, pr.y, 0);
      if (!dead) {
        for (var fi = 0; fi < m.fighters.length; fi++) {
          var o = m.fighters[fi];
          if (!o.alive || pr.hit[o.id]) continue;
          if (Math.hypot(o.x - pr.x, o.y - pr.y) > o.r + pr.r) continue;
          if (o.team === pr.team) {
            if (pr.support && o.hp < o.maxHp) {
              o.hp = Math.min(o.maxHp, o.hp + pr.heal);
              addParticles(m, o.x, o.y, '#7cff9a', 3);
            }
            continue;
          }
          pr.hit[o.id] = true;
          applyDamage(m, o, pr.dmg, pr.owner);
          if (pr.pierce > 0) pr.pierce--;
          else { dead = true; break; }
        }
      }
      if (dead) {
        addParticles(m, pr.x, pr.y, pr.color || '#8fd3ff', 3);
        m.projectiles.splice(pi, 1);
      }
    }
    /* particles */
    for (var qi = m.particles ? m.particles.length - 1 : -1; qi >= 0; qi--) {
      var q = m.particles[qi];
      q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 0.94; q.vy *= 0.94; q.life -= dt;
      if (q.life <= 0) m.particles.splice(qi, 1);
    }

    recountGems(m);
    /* win countdown */
    var lead = m.teamGems[0] >= GEM_NEED ? 0 : m.teamGems[1] >= GEM_NEED ? 1 : -1;
    if (lead === -1) { m.countdown.team = -1; m.countdown.t = 0; }
    else {
      if (m.countdown.team !== lead) { m.countdown.team = lead; m.countdown.t = GEM_HOLD; m.events.push({ type: 'countdown', team: lead }); }
      m.countdown.t -= dt;
      if (m.countdown.t <= 0) { m.winner = lead; endMatch(m, 'gems'); }
    }
    if (m.events.length > 40) m.events.splice(0, m.events.length - 40);
    return m;
  }

  /* ------------------------------------------------------------------- AI */
  function nearestEnemy(m, f, visibleOnly) {
    var best = null, bd = 1e9;
    for (var i = 0; i < m.fighters.length; i++) {
      var o = m.fighters[i];
      if (!o.alive || o.team === f.team) continue;
      if (visibleOnly && !visible(m, f, o)) continue;
      var d = Math.hypot(o.x - f.x, o.y - f.y);
      if (d < bd) { bd = d; best = o; }
    }
    return best ? { f: best, d: bd } : null;
  }
  function nearestGem(m, f) {
    var best = null, bd = 1e9;
    for (var i = 0; i < m.gems.length; i++) {
      var g = m.gems[i];
      if (g.delay > 0) continue;
      var d = Math.hypot(g.x - f.x, g.y - f.y);
      /* only ignore a gem that is deep in enemy hands — nearby gems are contested */
      var e = nearestEnemy(m, f, false);
      if (e) { var ed = Math.hypot(g.x - e.f.x, g.y - e.f.y); if (ed + 4 < d && d > 7) continue; }
      if (d < bd) { bd = d; best = g; }
    }
    return best ? { g: best, d: bd } : null;
  }
  function steer(map, f, mx, my) {
    var len = Math.hypot(mx, my), a = Math.atan2(my, mx);
    var sgn = (f.ai && f.ai.strafe < 0) ? -1 : 1;
    var tries = [0, 0.45 * sgn, -0.45 * sgn, 0.9 * sgn, -0.9 * sgn, 1.4 * sgn, -1.4 * sgn, 2.0 * sgn, -2.0 * sgn, 2.7 * sgn, -2.7 * sgn];
    for (var i = 0; i < tries.length; i++) {
      var aa = a + tries[i];
      var nx = Math.cos(aa), ny = Math.sin(aa);
      if (!blockedAt(map, f.x + nx * 0.9, f.y + ny * 0.9, 0.22)) return { x: nx * len, y: ny * len };
    }
    return { x: mx, y: my };
  }

  /* --------------------------------------------------------- flow fields */
  /* A 0.5-tile BFS distance field from a goal cell: bots descend the gradient
     so a wall between spawn and the centre never traps them. */
  function buildField(map, gx, gy) {
    var step = 0.5, cols = Math.ceil(map.w / step), rows = Math.ceil(map.h / step);
    var dist = new Int16Array(cols * rows);
    var parent = new Int32Array(cols * rows);
    dist.fill(-1); parent.fill(-1);
    var gcx = clamp(Math.round(gx / step), 0, cols - 1), gcy = clamp(Math.round(gy / step), 0, rows - 1);
    var q = [[gcx, gcy]];
    dist[gcy * cols + gcx] = 0;
    var head = 0;
    while (head < q.length) {
      var cur = q[head++], curIdx = cur[1] * cols + cur[0], cd = dist[curIdx];
      for (var dx = -1; dx <= 1; dx++) {
        for (var dy = -1; dy <= 1; dy++) {
          if (!dx && !dy) continue;
          var nx = cur[0] + dx, ny = cur[1] + dy;
          if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
          var idx = ny * cols + nx;
          if (dist[idx] !== -1) continue;
          if (blockedAt(map, nx * step, ny * step, 0.3)) continue;
          if (dx && dy && (blockedAt(map, (cur[0] + dx) * step, cur[1] * step, 0.3) ||
            blockedAt(map, cur[0] * step, (cur[1] + dy) * step, 0.3))) continue;
          dist[idx] = cd + 1;
          parent[idx] = curIdx;
          q.push([nx, ny]);
        }
      }
    }
    return { step: step, cols: cols, rows: rows, dist: dist, parent: parent };
  }
  function nearestCell(field, x, y) {
    var cx = clamp(Math.round(x / field.step), 0, field.cols - 1);
    var cy = clamp(Math.round(y / field.step), 0, field.rows - 1);
    if (field.dist[cy * field.cols + cx] >= 0) return cy * field.cols + cx;
    for (var r = 1; r <= 4; r++) {
      for (var dx = -r; dx <= r; dx++) {
        for (var dy = -r; dy <= r; dy++) {
          var nx = cx + dx, ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= field.cols || ny >= field.rows) continue;
          if (field.dist[ny * field.cols + nx] >= 0) return ny * field.cols + nx;
        }
      }
    }
    return -1;
  }
  function fieldDir(field, x, y) {
    var idx = nearestCell(field, x, y);
    if (idx < 0) return null;
    var p = field.parent[idx];
    if (p < 0) return null;
    var px = (p % field.cols) * field.step, py = Math.floor(p / field.cols) * field.step;
    var dx = px - x, dy = py - y, l = Math.hypot(dx, dy) || 1;
    return { x: dx / l, y: dy / l };
  }
  /* walk the BFS parent chain and keep the furthest point still in a straight line */
  function fieldWaypoint(field, map, x, y) {
    var idx = nearestCell(field, x, y);
    if (idx < 0) return null;
    var best = null, cur = idx;
    for (var i = 0; i < 10; i++) {
      var p = field.parent[cur];
      if (p < 0) break;
      cur = p;
      var wx = (cur % field.cols) * field.step, wy = Math.floor(cur / field.cols) * field.step;
      if (clearPath(map, x, y, wx, wy)) best = { x: wx, y: wy };
      else break;
    }
    if (!best) {
      var d = fieldDir(field, x, y);
      if (!d) return null;
      best = { x: x + d.x * 1.2, y: y + d.y * 1.2 };
    }
    return best;
  }
  function fieldsFor(map) {
    var c = buildField(map, map.gem.x, map.gem.y);
    return { center: c, spawn: [buildField(map, map.spawns[0][0].x, map.spawns[0][0].y), buildField(map, map.spawns[1][0].x, map.spawns[1][0].y)] };
  }
  function clearPath(map, x0, y0, x1, y1) {
    var dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy);
    if (len < 0.01) return true;
    var steps = Math.ceil(len / 0.4);
    for (var i = 1; i <= steps; i++) {
      var t = i / steps;
      if (blockedAt(map, x0 + dx * t, y0 + dy * t, 0.22)) return false;
    }
    return true;
  }
  function fieldsFor(map) {
    var c = buildField(map, map.gem.x, map.gem.y);
    return { center: c, spawn: [buildField(map, map.spawns[0][0].x, map.spawns[0][0].y), buildField(map, map.spawns[1][0].x, map.spawns[1][0].y)] };
  }

  function aiThink(m, f, dt) {
    f.ai = f.ai || { t: 0, strafe: Math.random() < 0.5 ? 1 : -1, jumpAt: 0 };
    f.ai.t += dt;
    var ctl = { mx: 0, my: 0, ax: 0, ay: 0, aimMode: false, fire: false, super: false, gadget: false, wonder: false };
    if (f.ai.t > 0.35) {
      f.ai.t = 0;
      f.ai.strafe = Math.random() < 0.5 ? 1 : -1;
      f.ai.jumpAt = Math.random() < 0.18 ? 1 : 0;
    }
    if (!m.fields) m.fields = fieldsFor(m.map);
    var en = nearestEnemy(m, f, true);
    var gem = nearestGem(m, f);
    var tx = m.map.gem.x, ty = m.map.gem.y, retreat = false, chasingGem = false;
    var hpFrac = f.hp / f.maxHp;
    var range = f.kit.range;

    if (en && hpFrac < 0.3 && en.d < range * 0.9 + 1.2) {
      var sp = m.map.spawns[f.team][0];
      tx = sp.x; ty = sp.y; retreat = true;
    } else if (gem && (m.teamGems[f.team] < GEM_NEED || gem.d < 4.5)) {
      /* contest the gems — walking to them is what starts the fight */
      tx = gem.g.x; ty = gem.g.y; chasingGem = true;
    } else if (en) {
      var want = Math.max(1.6, range * 0.72);
      var ang = Math.atan2(f.y - en.f.y, f.x - en.f.x);
      tx = en.f.x + Math.cos(ang) * want;
      ty = en.f.y + Math.sin(ang) * want;
    }

    var dx = tx - f.x, dy = ty - f.y, d = Math.hypot(dx, dy);
    if (d > 0.35) {
      if (clearPath(m.map, f.x, f.y, tx, ty)) { ctl.mx = dx / d; ctl.my = dy / d; }
      else {
        /* follow the flow field, smoothing the path with a clear-line waypoint */
        f.ai.wpT = (f.ai.wpT || 0) - dt;
        var field = retreat ? m.fields.spawn[f.team] : m.fields.center;
        if (!f.ai.wp || f.ai.wpT <= 0 || Math.hypot(f.ai.wp.x - f.x, f.ai.wp.y - f.y) < 0.5) {
          f.ai.wp = fieldWaypoint(field, m.map, f.x, f.y);
          f.ai.wpT = 0.3;
        }
        if (f.ai.wp) {
          var wd = Math.hypot(f.ai.wp.x - f.x, f.ai.wp.y - f.y) || 1;
          ctl.mx = (f.ai.wp.x - f.x) / wd; ctl.my = (f.ai.wp.y - f.y) / wd;
        } else {
          var st = steer(m.map, f, dx / d, dy / d); ctl.mx = st.x; ctl.my = st.y;
        }
      }
    }
    if (en) {
      var lead = en.d / Math.max(1, f.kit.projSpeed || 10);
      var px = en.f.x + (en.f.vx || 0) * lead, py = en.f.y + (en.f.vy || 0) * lead;
      /* bots aim with a small human error so trades are not deterministic */
      var jitter = f.bot ? (Math.random() - 0.5) * (0.05 + Math.min(0.06, en.d * 0.012)) : 0;
      var aim = Math.atan2(py - f.y, px - f.x) + jitter;
      ctl.ax = Math.cos(aim); ctl.ay = Math.sin(aim); ctl.aimMode = true;
      if (en.d <= range * 0.98) {
        ctl.fire = true;
        f.aim = aim;
        if (!retreat && !chasingGem && f.kit.role !== 'tanker') {
          ctl.mx += -Math.sin(aim) * f.ai.strafe * 0.55;
          ctl.my += Math.cos(aim) * f.ai.strafe * 0.55;
        }
      }
      if (f.superG >= 100 && en.d < range + 1.6) ctl.super = true;
      if (f.kit.gadgetDef && f.gadgetUses > 0 && f.gadgetCd <= 0 && (hpFrac < 0.45 || en.d < 2.2)) ctl.gadget = true;
      if (f.kit.wonderful && f.wonderG >= 100 && en.d < range + 2) ctl.wonder = true;
    } else {
      ctl.ax = Math.cos(f.aim); ctl.ay = Math.sin(f.aim); ctl.aimMode = true;
    }
    /* stuck against geometry: slide sideways for a moment */
    if ((ctl.mx || ctl.my) && d > 1 &&
      Math.abs(f.px - f.x) < 0.004 && Math.abs(f.py - f.y) < 0.004 && m.elapsed > 1) {
      f.ai.strafe *= -1;
      var pa = Math.atan2(ctl.my, ctl.mx) + (Math.PI / 2) * f.ai.strafe;
      ctl.mx = Math.cos(pa); ctl.my = Math.sin(pa);
    }
    f.px = f.x; f.py = f.y;
    var ml = Math.hypot(ctl.mx, ctl.my);
    if (ml > 1) { ctl.mx /= ml; ctl.my /= ml; }
    f.vx = (ctl.mx || 0) * f.kit.speed;
    f.vy = (ctl.my || 0) * f.kit.speed;
    return ctl;
  }

  /* -------------------------------------------------- headless simulation */
  function simulate(opts) {
    opts = opts || {};
    var m = createMatch(opts);
    var frames = opts.frames || Math.round(MATCH_TIME * 60);
    var dt = opts.dt || 1 / 60;
    for (var i = 0; i < frames && !m.over; i++) stepMatch(m, dt);
    return {
      over: m.over, winner: m.winner, time: round(m.time, 2), teamGems: m.teamGems.slice(),
      kills: m.fighters.reduce(function (a, f) { return a + f.kills; }, 0),
      shots: m.stats.shots, hits: m.stats.hits,
      nan: m.fighters.some(function (f) { return !isFinite(f.x) || !isFinite(f.y) || !isFinite(f.hp); }),
      mapN: m.mapN, size: m.size, fighters: m.fighters.length
    };
  }

  /* ======================================================================
     7. ROOM NETWORK (mini-app backend / APK offline store)
     ====================================================================== */
  function charName() {
    try { var v = v7() && v7().p7(); var p = progress(); return (p && p.nickname) || (v && v.nickname) || '나'; } catch (e) { return '나'; }
  }
  function ajax(path, body) {
    if (typeof fetch !== 'function') return Promise.reject(new Error('no-fetch'));
    var opts = { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin' };
    try {
      var tok = window.sessionStorage && window.sessionStorage.getItem('rhythm.token');
      if (tok) opts.headers['X-Session'] = tok;
    } catch (e) {}
    if (body !== undefined) opts.body = JSON.stringify(body);
    return fetch(path, opts).then(function (r) { return r.json(); });
  }
  var room = {
    code: '',
    create: function (size, mapN) {
      var me = { charId: selectedChar(), name: charName(), teamSize: size, map: mapN };
      return ajax('api/arena/create', me).then(function (r) {
        if (r && r.ok && r.room) { room.code = r.room.code; return r; }
        throw new Error((r && r.error) || 'create-failed');
      });
    },
    join: function (code) {
      return ajax('api/arena/join', { code: String(code || '').toUpperCase(), charId: selectedChar(), name: charName() })
        .then(function (r) { if (r && r.ok && r.room) { room.code = r.room.code; return r; } throw new Error((r && r.error) || 'join-failed'); });
    },
    poll: function (code) { return ajax('api/arena/room/' + encodeURIComponent(String(code || room.code).toUpperCase()), undefined); },
    bots: function (code) { return ajax('api/arena/bots', { code: String(code || room.code).toUpperCase() }); },
    start: function (code) { return ajax('api/arena/start', { code: String(code || room.code).toUpperCase() }); },
    leave: function (code) { return ajax('api/arena/leave', { code: String(code || room.code).toUpperCase() }); },
    tick: function (code, payload) {
      payload = payload || {}; payload.code = String(code || room.code).toUpperCase();
      return ajax('api/arena/tick', payload);
    },
    finish: function (code, payload) {
      payload = payload || {}; payload.code = String(code || room.code).toUpperCase();
      return ajax('api/arena/finish', payload);
    }
  };

  /* ======================================================================
     8. HOLIDAY LIMITED SHOP (exact prices)
     ====================================================================== */
  function holidayCalendar() {
    var V = v7();
    if (V && V.holidayCalendar) { try { return V.holidayCalendar(); } catch (e) {} }
    var hs = (V && V.holidays) || [];
    return hs.map(function (h) {
      var md = h.md || [1, 1];
      return { id: h.id, name: h.name, emoji: h.emoji, md: md, date: md[0] + '/' + md[1], off: 0,
        gems: h.gems || 0, body: h.body || '', theme: h.theme || '', c1: h.c1, c2: h.c2, active: false, lunar: !!h.lunar };
    });
  }
  function activeHolidays() {
    var V = v7();
    if (V && V.holidayActive) { try { return V.holidayActive(); } catch (e) {} }
    return [];
  }
  function holidayItems() {
    var V = v7(), out = [];
    var hs = (V && V.holidays) || [];
    var cal = {};
    holidayCalendar().forEach(function (c) { cal[c.id] = c; });
    var chars = roster();
    var usedC = {}, usedS = {};
    function takeChar(seed, skip) {
      for (var i = 0; i < chars.length; i++) {
        var c = chars[(seed + i) % chars.length];
        if (skip && skip[c.id]) continue;
        if (!usedC[c.id] || i === chars.length - 1) { usedC[c.id] = true; return c; }
      }
      return chars[seed % chars.length];
    }
    hs.forEach(function (h, hi) {
      var ch = takeChar(hi * 3 + 1);
      var cn = cal[h.id] || {};
      var dateTxt = cn.date || ((h.md || [1, 1]).join('/'));
      out.push({
        id: 'hchar_' + h.id, kind: 'character', holiday: h.id, emoji: h.emoji,
        name: h.emoji + ' ' + h.name + ' 한정 캐릭터 · ' + ch.name, cost: HOLIDAY_PRICES.character,
        c1: h.c1, c2: h.c2, charId: ch.id, value: { charId: ch.id },
        date: dateTxt, dday: cn.off, theme: h.theme || '', active: !!cn.active
      });
      var sc = takeChar(hi * 5 + 3);
      out.push({
        id: 'hskin_' + h.id, kind: 'skin', holiday: h.id, emoji: h.emoji,
        name: h.emoji + ' ' + h.name + ' 한정 스킨 · ' + sc.name, cost: HOLIDAY_PRICES.skin,
        c1: h.c1, c2: h.c2, charId: sc.id, value: { skinId: 'hday_' + h.id + '_' + sc.id },
        date: dateTxt, dday: cn.off, theme: h.theme || '', active: !!cn.active
      });
      out.push({
        id: 'hnote_' + h.id, kind: 'note', holiday: h.id, emoji: h.emoji,
        name: h.emoji + ' ' + h.name + ' 한정 노트 스킨', cost: HOLIDAY_PRICES.note,
        c1: h.c1, c2: h.c2, value: { noteId: 'hday_note_' + h.id },
        date: dateTxt, dday: cn.off, theme: h.theme || '', active: !!cn.active
      });
    });
    return out;
  }
  function buyHoliday(itemId) {
    var st = state(), p = progress(), V = v7();
    if (!st || !p) return { ok: false, reason: 'no-state' };
    var item = holidayItems().filter(function (x) { return x.id === itemId; })[0];
    if (!item) return { ok: false, reason: 'unknown' };
    if (st.holidayOwned[itemId]) return { ok: false, reason: 'owned' };
    if ((p.gems || 0) < item.cost) return { ok: false, reason: 'gems', need: item.cost, gems: p.gems || 0 };
    p.gems -= item.cost;
    st.holidayOwned[itemId] = true;
    var v = V && V.p7 ? V.p7() : null;
    if (item.kind === 'character' && v) v.chars[item.value.charId] = true;
    if (item.kind === 'skin' && v) { v.charSkin[item.value.skinId] = true; v.charSkin['hday_' + item.holiday] = true; }
    if (item.kind === 'note') {
      p.noteSkins = p.noteSkins || {};
      p.noteSkins[item.value.noteId] = true;
      /* v8.3: 산 직후 바로 장착해 노트 모양이 눈에 보이게 */
      p.noteSkinEq = item.value.noteId;
    }
    save();
    return { ok: true, item: item, cost: item.cost, gems: p.gems };
  }

  /* ======================================================================
     9. SELECTION
     ====================================================================== */
  function selectedChar() {
    var st = state(); if (!st) return 'haru';
    var v = v7() && v7().p7();
    var want = st.selectedChar;
    if (want && (!v || !v.chars || v.chars[want])) return want;
    if (v && v.charEq) return v.charEq;
    var owned = roster().filter(function (c) { return !v || !v.chars || v.chars[c.id]; });
    return (owned[0] && owned[0].id) || 'haru';
  }
  function selectChar(id) {
    var st = state(); if (!st) return { ok: false };
    var v = v7() && v7().p7();
    if (v && v.chars && !v.chars[id]) return { ok: false, reason: 'locked' };
    if (!charById(id)) return { ok: false, reason: 'unknown' };
    st.selectedChar = id; save();
    return { ok: true, charId: id };
  }
  function setTeamSize(n) { var st = state(); n = clamp(n | 0, 1, 5); if (st) { st.teamSize = n; save(); } return n; }
  function recordMatch(result) {
    var st = state(); if (!st) return null;
    var r = { win: 130, draw: 90, loss: 60, kills: 8 };
    var xp = (result.win === true ? r.win : result.draw ? r.draw : r.loss) + (result.kills || 0) * r.kills;
    var p = progress();
    var firstWin = false;
    if (result.win === true) {
      st.stats.wins++;
      st.stats.bestGems = Math.max(st.stats.bestGems || 0, result.gems || 0);
      if (st.firstWinDay !== localDate()) { st.firstWinDay = localDate(); xp += 120; firstWin = true; }
      if (p) p.gems = (p.gems || 0) + 30;
    } else if (result.draw) st.stats.draws++;
    else st.stats.losses++;
    st.stats.matches++;
    st.stats.kills += result.kills || 0;
    st.stats.gems += result.gems || 0;
    var lv = addXp(result.charId || selectedChar(), xp);
    save();
    return { xp: xp, firstWin: firstWin, level: lv, gemsReward: result.win === true ? 30 : 0 };
  }

  /* ======================================================================
     10. EXPORTS
     ====================================================================== */
  var api2 = {
    version: VERSION,
    roles: ROLES, roleOrder: ROLE_ORDER, roleOf: roleOf, statsFor: statsFor,
    roster: roster, charById: charById,
    maps: { count: 100, def: mapDef, list: mapList, random: randomMap, reachable: reachable, blockedAt: blockedAt, themes: THEMES, w: MAP_W, h: MAP_H, tile: TILE, cache: mapCache },
    fields: { build: buildField, dir: fieldDir, clear: clearPath, all: fieldsFor, waypoint: fieldWaypoint },
    gadgetList: gadgetList, specialList: specialList, mythicList: mythicList, wonderfulOf: wonderfulOf,
    gadgets: GADGET_DEFS, specials: SPECIAL_DEFS, mythics: MYTHIC_DEFS, commonGears: COMMON_GEARS, skins: SKINS,
    costs: COSTS, unlock: UNLOCK, maxLevel: MAX_LEVEL, xpTable: XP_TABLE, holidayPrices: HOLIDAY_PRICES,
    state: state, save: save,
    level: { of: charLevel, xp: charXp, need: xpNeed, into: xpInto, toNext: xpToNext, add: addXp, fromXp: levelFromXp, unlocked: unlocked,
      cost: levelGemCost, costs: LEVEL_GEM_COSTS, info: levelUpInfo, up: levelUp },
    kit: kitFor, load: loadOf, equip: equip, buy: buy, shop: shopItems, owns: ownsItem, reqLevel: reqLevel,
    selected: selectedChar, select: selectChar, teamSize: function () { var st = state(); return st ? st.teamSize : 5; }, setTeamSize: setTeamSize,
    match: { create: createMatch, step: stepMatch, simulate: simulate, end: endMatch, constants: { MATCH_TIME: MATCH_TIME, GEM_NEED: GEM_NEED, GEM_HOLD: GEM_HOLD, RESPAWN: RESPAWN } },
    room: room,
    holiday: { items: holidayItems, buy: buyHoliday, prices: HOLIDAY_PRICES, calendar: holidayCalendar, active: activeHolidays },
    record: recordMatch,
    botNames: BOT_NAMES,
    util: { hash: hash, rng: rng, clamp: clamp, fmt: fmt, esc: esc, round: round, inBushAt: inBushAt, onSpeed: onSpeed, damageOf: damageOf, fireBasic: fireBasic, useSuper: useSuper, useGadget: useGadget, useWonder: useWonder, applyDamage: applyDamage, kill: kill, respawn: respawn, visible: visible, GEM_NEED: GEM_NEED }
  };

  window.__arena = api2;
  window.__arena.version = VERSION;

  /* keep the exported object fresh after the roster registers late */
  setTimeout(function () { try { roster(); } catch (e) {} }, 900);
})();
