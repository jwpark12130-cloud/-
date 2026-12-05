/* =========================================================================
   유뷤무환 리듬 게임 · RHYTHM PRISM v4
   Single-file HTML5 rhythm game for the @유뷤무환11 channel songs.

   v4: 2 note modes (melody / lyric), 4 difficulties, 7 play modes
       (solo, ranked, friendly, item, 2v2, 4v4, boss 1-10), 9 grades,
       quests/gems, shop with a 30-a-day item limit, note effects,
       per-song skins unlocked by a Perfect game, and a fixed long-note
       renderer (hold bodies no longer vanish mid-hold).
   ========================================================================= */
(function () {
  'use strict';

  /* ------------------------------ helpers ------------------------------ */
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.prototype.slice.call((root || document).querySelectorAll(sel));
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const perfNow = () => (window.performance && performance.now) ? performance.now() : Date.now();
  const fmtNum = (n) => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const fmtTime = (s) => {
    s = Math.max(0, Math.round(s));
    const m = Math.floor(s / 60), r = s % 60;
    return m + ':' + String(r).padStart(2, '0');
  };
  const midiToFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);

  function hash32(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hexA(hex, a) {
    const h = String(hex).replace('#', '');
    const v = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
    const num = parseInt(v, 16);
    const r = (num >> 16) & 255, g = (num >> 8) & 255, b = num & 255;
    return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
  }
  function shiftColor(hex, amt) {
    const h = String(hex).replace('#', '');
    const v = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
    const num = parseInt(v, 16);
    const f = (x) => Math.round(clamp(x + amt * 255, 0, 255));
    const r = f((num >> 16) & 255), g = f((num >> 8) & 255), b = f(num & 255);
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }

  /* ------------------------- embedded audio ---------------------------- */
  const AUDIO_ID = 'aud_';
  const CHART_DATA = window.RHYTHM_CHARTS || (window.RHYTHM_CHARTS = {});
  const SONGS = (window.RHYTHM_SONGS || []).slice();

  /* ---------------------------- difficulties ---------------------------- */
  const DIFFS = {
    easy:      { key: 'easy',      label: 'EASY',      color: '#ffd166', score: 1.0 },
    normal:    { key: 'normal',    label: 'NORMAL',    color: '#4be1c0', score: 1.6 },
    difficult: { key: 'difficult', label: 'DIFFICULT', color: '#ff6b9d', score: 2.2 },
    crazy:     { key: 'crazy',     label: 'CRAZY',     color: '#b388ff', score: 2.9 }
  };
  const DIFF_ORDER = ['easy', 'normal', 'difficult', 'crazy'];

  /* v8.3 — the player's note speed is the only note speed.
     Picking a difficulty no longer overwrites it: EASY/NORMAL/DIFFICULT/CRAZY
     change the chart only.  The −/＋ buttons, the slider and the 0.6x–10.0x
     setting stay exactly where the player left them, on every start. */
  const DIFF_BASE_SPEED = { easy: 1, normal: 2, difficult: 3, crazy: 5 }; /* legacy reference only */
  function baseSpeedOf(diff) { return DIFF_BASE_SPEED[diff] || 1; }

  const NOTE_MODES = {
    melody: { key: 'melody', label: '멜로디', long: '멜로디 모드', icon: '🎼' },
    lyric:  { key: 'lyric',  label: '가사',   long: '가사 모드',  icon: '🎤' }
  };

  const PLAY_MODES = {
    solo:     { key: 'solo',     label: '솔로',   long: '솔로(자유) 플레이', icon: '🎹' },
    ranked:   { key: 'ranked',   label: '랭킹전', long: '랭킹전',            icon: '🏆' },
    friendly: { key: 'friendly', label: '친선전', long: '친선전',            icon: '🤝' },
    item:     { key: 'item',     label: '아이템전', long: '아이템전',        icon: '⚡' },
    team2:    { key: 'team2',    label: '2대2',   long: '2대2 팀전',        icon: '👥' },
    team4:    { key: 'team4',    label: '4대4',   long: '4대4 팀전',        icon: '👥' },
    coop:     { key: 'coop',     label: '협동',   long: '협동 모드 (최대 2명)', icon: '💞' },
    stress:   { key: 'stress',   label: '연타',   long: '2분 스트레스 해소', icon: '⏱' },
    boss:     { key: 'boss',     label: '보스전', long: '보스전',            icon: '👑' }
  };

  /* ------------------------------- grades ------------------------------- */
  const GRADES = ['PG', 'SS', 'S', 'A', 'B', 'C', 'D', 'E', 'F'];
  const GRADE_LABEL = { PG: 'PERFECT', SS: 'SS', S: 'S', A: 'A', B: 'B', C: 'C', D: 'D', E: 'E', F: 'F' };
  function perfectGame(c) {
    const total = c.perfect + c.great + c.good + c.miss;
    return total > 0 && c.great === 0 && c.good === 0 && c.miss === 0 && (c.holdBreak || 0) === 0;
  }
  /* exact cut-offs from the brief */
  function gradeOf(acc, counts, holdBreak) {
    const c = counts || { perfect: 0, great: 0, good: 0, miss: 0, holdBreak: holdBreak || 0 };
    const judged = c.perfect + c.great + c.good + c.miss;
    if (judged === 0) return 'F';
    if (perfectGame(c)) return 'PG';
    if (acc >= 99.5) return 'SS';
    if (acc >= 99.0) return 'S';
    if (acc >= 90.0) return 'A';
    if (acc >= 85.0) return 'B';
    if (acc >= 80.0) return 'C';
    if (acc >= 70.0) return 'D';
    if (acc >= 50.0) return 'E';
    return 'F';
  }

  /* ------------------------------- shop -------------------------------- */
  const ITEMS = [
    { id: 'shield', name: '미스 가드', icon: '🛡', price: 120, desc: 'MISS 5회를 GOOD으로 막아줘요' },
    { id: 'fever',  name: '피버 x2',   icon: '🔥', price: 150, desc: '8초 동안 점수 2배' },
    { id: 'auto',   name: '오토 퍼펙트', icon: '✨', price: 260, desc: '다음 노트 10개를 자동 PERFECT' },
    { id: 'slow',   name: '라이벌 방해', icon: '🌀', price: 180, desc: '상대 점수를 10초간 45% 떨어뜨려요' }
  ];
  const EFFECTS = [
    { id: 'spark',  name: '네온 스파크', icon: '✦', price: 200, c1: '#00e5ff', c2: '#ffffff' },
    { id: 'star',   name: '스타버스트', icon: '★', price: 350, c1: '#ffd166', c2: '#ff8a5c' },
    { id: 'prism',  name: '프리즘 웨이브', icon: '◎', price: 500, c1: '#7c8cff', c2: '#ff5d9e' },
    { id: 'glitch', name: '사이버 글리치', icon: '▚', price: 700, c1: '#ff2d95', c2: '#00ffb3' },
    { id: 'cosmic', name: '코스믹 링', icon: '◯', price: 900, c1: '#a06bff', c2: '#38f9d7' }
  ];

  /* ------------------------------- quests ------------------------------- */
  const QUESTS = [
    { id: 'b_play',    group: 'basic', gem: 100, title: '첫 곡 완주', desc: '아무 곡이나 1곡 끝까지 플레이', need: 1,   get: (p) => p.stats.plays },
    { id: 'b_combo',   group: 'basic', gem: 100, title: '콤보 100', desc: '한 곡에서 100 콤보 달성', need: 1,    get: (p) => p.stats.combo100 },
    { id: 'b_perfect', group: 'basic', gem: 100, title: 'PERFECT 300', desc: 'PERFECT 판정 누적 300개', need: 300, get: (p) => p.stats.perfects },
    { id: 'b_normal',  group: 'basic', gem: 100, title: 'NORMAL 클리어', desc: 'NORMAL 이상 난이도로 1곡 완주', need: 1, get: (p) => p.stats.normalClears },
    { id: 'b_shop',    group: 'basic', gem: 100, title: '첫 구매', desc: '상점에서 아이템 1개 구매', need: 1,    get: (p) => p.stats.shopBuys },
    { id: 'b_friend',  group: 'basic', gem: 100, title: '친선전 한 판', desc: '친선전을 1회 플레이', need: 1,       get: (p) => p.stats.friendly },
    { id: 's_rank3',   group: 'special', gem: 200, title: '랭킹전 3승', desc: '랭킹전에서 3번 승리', need: 3,     get: (p) => p.stats.rankedWins },
    { id: 's_boss3',   group: 'special', gem: 200, title: '보스 3체', desc: '보스전 스테이지 3개 클리어', need: 3,  get: (p) => p.stats.bossClears },
    { id: 's_pg',      group: 'special', gem: 200, title: 'PERFECT GAME', desc: '한 곡을 전부 PERFECT로', need: 1, get: (p) => p.stats.pg },
    { id: 's_crazy',   group: 'special', gem: 200, title: 'CRAZY 클리어', desc: 'CRAZY 난이도로 1곡 완주', need: 1, get: (p) => p.stats.crazyClears },
    { id: 's_lyric',   group: 'special', gem: 200, title: '가사 모드 3곡', desc: '가사 모드로 3곡 플레이', need: 3, get: (p) => p.stats.lyricPlays }
  ];

  /* ------------------------------- bosses ------------------------------- */
  /* v6: every boss stage is a CRAZY-tier call & response battle. The boss
     plays a short beat (call), then the same beats fall for the player to
     answer (response). Each stage has its own character, HP curve and attack. */
  const BOSSES = [
    { stage: 1,  key: 'dalkom',    name: '비트 슬라임',   title: 'BEAT SLIME',      art: 'slime',  color: '#ffd166', hp: 0.56, atk: 'speed', every: 15, diff: 'crazy', note: 'melody', call: 4 },
    { stage: 2,  key: 'nagil',     name: '네온 와이번',   title: 'NEON WYVERN',     art: 'wyvern', color: '#7bd1ff', hp: 0.60, atk: 'fog',   every: 14, diff: 'crazy', note: 'lyric',  call: 4 },
    { stage: 3,  key: 'error0',    name: '글리치 하운드', title: 'GLITCH HOUND',    art: 'hound',  color: '#ff3b5c', hp: 0.63, atk: 'shake', every: 13, diff: 'crazy', note: 'melody', call: 5 },
    { stage: 4,  key: 'mirror',    name: '미러 셰이드',   title: 'MIRROR SHADE',    art: 'shade',  color: '#9d8cff', hp: 0.66, atk: 'fog',   every: 12, diff: 'crazy', note: 'lyric',  call: 5 },
    { stage: 5,  key: 'orbitout',  name: '오비탈 리퍼',   title: 'ORBITAL REAPER',  art: 'reaper', color: '#ff5d8f', hp: 0.70, atk: 'speed', every: 12, diff: 'crazy', note: 'melody', call: 6 },
    { stage: 6,  key: 'starcount', name: '스타 커런트',   title: 'STAR CURRENT',    art: 'comet',  color: '#ffd93d', hp: 0.73, atk: 'shake', every: 11, diff: 'crazy', note: 'lyric',  call: 6 },
    { stage: 7,  key: 'blackhole', name: '블랙홀 코어',   title: 'BLACKHOLE CORE',  art: 'core',   color: '#6a4cff', hp: 0.77, atk: 'fog',   every: 11, diff: 'crazy', note: 'melody', call: 8 },
    { stage: 8,  key: 'seven',     name: '프리즘 퀸',     title: 'PRISM QUEEN',     art: 'queen',  color: '#ff5d9e', hp: 0.81, atk: 'speed', every: 10, diff: 'crazy', note: 'lyric',  call: 8 },
    { stage: 9,  key: 'neonod',    name: '오버드라이브',  title: 'OVERDRIVE MASTER', art: 'skull', color: '#00e5ff', hp: 0.86, atk: 'mix',   every: 9,  diff: 'crazy', note: 'melody', call: 10 },
    { stage: 10, key: 'nextstage', name: '파이널 프리즘', title: 'FINAL PRISM',     art: 'final',  color: '#ffe066', hp: 0.90, atk: 'mix',   every: 8,  diff: 'crazy', note: 'lyric',  call: 12 }
  ];

  /* ---------------------------- note skins ------------------------------ */
  /* Genre id per song tag, so gacha can group songs and offer a rare skin
     for each type. Unknown tags fall back to a keyword guess. */
  const GENRES = [
    { id: 'electro', name: '일렉트로닉', icon: '⚡' },
    { id: 'rock',    name: '록/밴드',   icon: '🎸' },
    { id: 'ballad',  name: '감성/발라드', icon: '🌙' },
    { id: 'cinema',  name: '퓨전/시네마틱', icon: '🎬' },
    { id: 'chip',    name: '칩튠/네온', icon: '👾' }
  ];
  function genreOfSong(song) {
    const tag = (song && song.tag) || '';
    if (/글리치|하드|록|락|메탈|밴드|드라이브/.test(tag)) return 'rock';
    if (/칩|네온|8비트|아케이드|레트로/.test(tag)) return 'chip';
    if (/시네마|오케스트|프리즘|웅장|스페이스/.test(tag)) return 'cinema';
    if (/일렉|신스|하우스|테크노|EDM/.test(tag)) return 'electro';
    if (/발라드|어쿠스틱|서정|감성|팝|재즈|로파이/.test(tag)) return 'ballad';
    return 'electro';
  }

  /* Each skin changes the note shape / glow drawn on the canvas. */
  const NOTE_SKINS = [
    { id: 'std_pill',   name: '오리지널 캡슐', rarity: 'standard', genre: '*',       shape: 'pill',   c1: '#ff5d8f', c2: '#ffd166', glow: 12, desc: '기본 라운드 노트' },
    { id: 'std_slim',   name: '슬림 바',       rarity: 'standard', genre: '*',       shape: 'slim',   c1: '#4be1c0', c2: '#7c8cff', glow: 10, desc: '얇고 긴 노트' },
    { id: 'std_round',  name: '소프트 오브',   rarity: 'standard', genre: '*',       shape: 'orb',    c1: '#ffd166', c2: '#ff8a5c', glow: 16, desc: '동그란 발광 노트' },
    { id: 'el_bolt',    name: '번개 캡슐',     rarity: 'rare',     genre: 'electro', shape: 'bolt',   c1: '#00e5ff', c2: '#7c8cff', glow: 22, desc: '일렉트로닉 · 번개 노트' },
    { id: 'el_cube',    name: '네온 큐브',     rarity: 'rare',     genre: 'electro', shape: 'cube',   c1: '#00ffb3', c2: '#0066ff', glow: 20, desc: '일렉트로닉 · 입체 큐브' },
    { id: 'rk_pick',    name: '락 피크',       rarity: 'rare',     genre: 'rock',    shape: 'pick',   c1: '#ff3b5c', c2: '#ffd166', glow: 18, desc: '록 · 기타 피크 모양' },
    { id: 'rk_flame',   name: '파이어 스트라이프', rarity: 'rare', genre: 'rock',    shape: 'flame',  c1: '#ff6b1a', c2: '#ff2d95', glow: 24, desc: '록 · 불꽃 꼬리' },
    { id: 'bl_petal',   name: '달빛 페탈',     rarity: 'rare',     genre: 'ballad',  shape: 'petal',  c1: '#ffc2e0', c2: '#a78bfa', glow: 18, desc: '발라드 · 꽃잎 노트' },
    { id: 'bl_moon',    name: '문라이트 링',   rarity: 'rare',     genre: 'ballad',  shape: 'ring',   c1: '#c7d2fe', c2: '#f472b6', glow: 26, desc: '발라드 · 고리 노트' },
    { id: 'cn_star',    name: '시네마 스타',   rarity: 'rare',     genre: 'cinema',  shape: 'star',   c1: '#ffd93d', c2: '#ff8a5c', glow: 26, desc: '시네마 · 별 노트' },
    { id: 'cn_prism',   name: '프리즘 샤드',   rarity: 'rare',     genre: 'cinema',  shape: 'prism',  c1: '#a06bff', c2: '#38f9d7', glow: 24, desc: '시네마 · 삼각 크리스탈' },
    { id: 'ch_block',   name: '픽셀 블록',     rarity: 'rare',     genre: 'chip',    shape: 'pixel',  c1: '#7cff6b', c2: '#00e5ff', glow: 8,  desc: '칩튠 · 각진 픽셀' },
    { id: 'ch_arcade',  name: '아케이드 룬',   rarity: 'rare',     genre: 'chip',    shape: 'rune',   c1: '#ff2d95', c2: '#00ffb3', glow: 18, desc: '칩튠 · 네온 룬' },
    { id: 'lg_iris',    name: '아이리스 프리즘', rarity: 'legend', genre: 'cinema',  shape: 'prism',  c1: '#ffffff', c2: '#ff5d9e', glow: 34, desc: '전설 · 무지개 크리스탈' },
    { id: 'lg_heart',   name: '하트 비트',     rarity: 'legend',   genre: 'ballad',  shape: 'heart',  c1: '#ff5d9e', c2: '#ffd166', glow: 30, desc: '전설 · 하트 노트' },
    { id: 'lg_skull',   name: '네온 스컬',     rarity: 'legend',   genre: 'rock',    shape: 'skull',  c1: '#00e5ff', c2: '#ff2d95', glow: 28, desc: '전설 · 스컬 노트' },
    { id: 'lg_chip',    name: '8비트 왕관',    rarity: 'legend',   genre: 'chip',    shape: 'crown',  c1: '#ffd166', c2: '#7cff6b', glow: 24, desc: '전설 · 왕관 노트' },
    { id: 'lg_plasma',  name: '플라즈마 코어', rarity: 'legend',   genre: 'electro', shape: 'plasma', c1: '#7c8cff', c2: '#00ffb3', glow: 38, desc: '전설 · 회전 플라즈마' }
  ];
  function noteSkinById(id) { return NOTE_SKINS.filter((s) => s.id === id)[0] || holidayNoteSkin(id); }
  /* v8.3 — 기념일 한정 노트 스킨(hday_note_<기념일>)을 실제 노트 모양으로 그립니다 */
  function holidayNoteSkin(id) {
    const m = /^hday_note_(.+)$/.exec(id || '');
    if (!m) return null;
    const hs = (window.__v7 && window.__v7.holidays) || [];
    const h = hs.filter((x) => x.id === m[1])[0];
    if (!h) return null;
    return { id: id, name: h.emoji + ' ' + h.name + ' 한정 노트', rarity: 'legend', genre: '*',
      shape: h.shape || 'pill', c1: h.c1, c2: h.c2, glow: 30,
      desc: h.name + ' 기념일 한정 노트 스킨' };
  }

  const RIVAL_NAMES = ['네온', '루미', '체리', '제로', '아리', '카이', '유리'];
  const RIVAL_SKILL = [0.78, 0.87, 0.93, 0.97];
  const RIVAL_LABEL = ['초급', '중급', '고급', '최강'];
  const TIERS = [
    { at: 0,    name: 'BRONZE',   cls: 't-bronze' },
    { at: 500,  name: 'SILVER',   cls: 't-silver' },
    { at: 1000, name: 'GOLD',     cls: 't-gold' },
    { at: 1500, name: 'PLATINUM', cls: 't-plat' },
    { at: 2000, name: 'DIAMOND',  cls: 't-dia' },
    { at: 2600, name: 'MASTER',   cls: 't-master' }
  ];
  function tierOf(rp) {
    let t = TIERS[0];
    for (let i = 0; i < TIERS.length; i++) if (rp >= TIERS[i].at) t = TIERS[i];
    const idx = TIERS.indexOf(t);
    const next = TIERS[idx + 1];
    const span = (next ? next.at : t.at + 800) - t.at;
    const prog = clamp((rp - t.at) / Math.max(1, span), 0, 1);
    const roman = prog < 0.34 ? 'III' : prog < 0.67 ? 'II' : 'I';
    return { name: t.name + ' ' + roman, base: t.name, cls: t.cls, rp: rp };
  }

  /* ------------------------------ settings ----------------------------- */
  const LS_SET = 'ubimuhwan.rhythm.settings.v2';
  const LS_BEST = 'ubimuhwan.rhythm.best.v2';
  const LS_PROG = 'ubimuhwan.rhythm.progress.v4';

  const settings = {
    diff: 'normal', note: 'melody', play: 'solo', rival: 1,
    bpmTune: 0, offset: 0, speed: 1.0, speedAuto: false, volume: 0.8,
    sfx: 0.85, dim: 0.18, noteSize: 1, laneGuide: true,
    particles: true, voice: true, items: false, bgmMuted: false, sfxMuted: false
  };

  /* The three save blobs live on the player's account (server), handed in by
     hub.js as window.__RHYTHM_BOOT_DATA__ before this file is loaded. Other
     device-local keys fall back to localStorage, namespaced by account. */
  const BOOT = window.__RHYTHM_BOOT_DATA__ || {};
  function lsGet(key, fallback) {
    if (key === LS_SET && BOOT.settings) return BOOT.settings;
    if (key === LS_BEST && BOOT.best) return BOOT.best;
    if (key === LS_PROG && BOOT.progress) return BOOT.progress;
    try {
      const raw = window.localStorage.getItem((window.__RHYTHM_UID__ || 'anon') + '|' + key);
      if (!raw) return fallback;
      const v = JSON.parse(raw);
      return (v && typeof v === 'object') ? v : fallback;
    } catch (e) { return fallback; }
  }
  function lsSet(key, value) {
    if (key === LS_SET) { BOOT.settings = value; }
    else if (key === LS_BEST) { BOOT.best = value; }
    else if (key === LS_PROG) { BOOT.progress = value; }
    if (window.RhythmSync) window.RhythmSync.changed(key, value);
    return true;
  }

  const bestAll = lsGet(LS_BEST, {});
  /* v3 records were keyed `songId|diff` (one note mode existed). Bring them over
     as melody-mode records so a returning player keeps their best scores. */
  (function migrateBest() {
    const old = lsGet('ubimuhwan.rhythm.best.v1', null);
    if (!old) return;
    const map = { easy: 'easy', normal: 'normal', hard: 'difficult', difficult: 'difficult', crazy: 'crazy' };
    let added = 0;
    Object.keys(old).forEach((k) => {
      const parts = k.split('|');
      if (parts.length !== 2) return;
      const nk = parts[0] + '|melody|' + (map[parts[1]] || 'normal');
      if (!bestAll[nk] && old[k] && typeof old[k].score === 'number') {
        bestAll[nk] = Object.assign({}, old[k], { grade: old[k].grade || old[k].rank || 'C' });
        added++;
      }
    });
    if (added) lsSet(LS_BEST, bestAll);
  })();
  (function loadSettings() {
    let s = lsGet(LS_SET, null);
    if (!s) s = lsGet('ubimuhwan.rhythm.settings.v1', null);
    if (!s) return;
    if (DIFF_ORDER.indexOf(s.diff) >= 0) settings.diff = s.diff;
    if (s.diff === 'hard') settings.diff = 'difficult';
    if (NOTE_MODES[s.note]) settings.note = s.note;
    if (PLAY_MODES[s.play]) settings.play = s.play;
    /* v7.4: the bulky 아이템전 mode button became the ⚡아이템 pill, so a
       saved 'item' mode becomes "솔로 + 아이템 ON" instead of lighting no chip */
    if (settings.play === 'item') { settings.play = 'solo'; settings.items = true; }
    if (typeof s.items === 'boolean') settings.items = s.items;
    if (settings.play === 'item') settings.items = true;
    if (typeof s.rival === 'number') settings.rival = clamp(s.rival | 0, 0, 3);
    if (typeof s.bpmTune === 'number') settings.bpmTune = clamp(s.bpmTune, -20, 20);
    if (typeof s.offset === 'number') settings.offset = clamp(s.offset, -500, 500);
    if (typeof s.speed === 'number') settings.speed = clamp(s.speed, 0.6, 10);
    if (typeof s.volume === 'number') settings.volume = clamp(s.volume, 0, 1);
    if (typeof s.sfx === 'number') settings.sfx = clamp(s.sfx, 0, 1);
    if (typeof s.bgmMuted === 'boolean') settings.bgmMuted = s.bgmMuted;
    if (typeof s.sfxMuted === 'boolean') settings.sfxMuted = s.sfxMuted;
    if (typeof s.dim === 'number') settings.dim = clamp(s.dim, 0, 0.8);
    if (typeof s.noteSize === 'number') settings.noteSize = clamp(s.noteSize, 0.7, 1.4);
    if (typeof s.laneGuide === 'boolean') settings.laneGuide = s.laneGuide;
    if (typeof s.particles === 'boolean') settings.particles = s.particles;
    if (typeof s.voice === 'boolean') settings.voice = s.voice;
    /* v8.3: 난이도는 노트 속도를 덮어쓰지 않아요 — 내가 정한 배속 그대로 */
    settings.speedAuto = false;
  })();
  function saveSettings() {
    const payload = {
      diff: settings.diff, note: settings.note, play: settings.play, rival: settings.rival,
      bpmTune: settings.bpmTune, offset: settings.offset, speed: settings.speed, volume: settings.volume,
      speedAuto: false,
      sfx: settings.sfx, dim: settings.dim, noteSize: settings.noteSize, laneGuide: settings.laneGuide,
      items: !!settings.items, particles: settings.particles !== false, voice: settings.voice !== false,
      bgmMuted: !!settings.bgmMuted, sfxMuted: !!settings.sfxMuted
    };
    lsSet(LS_SET, payload);
    /* v7.8: the two new toggles also live in localStorage so they survive an
       offline APK restart even when the account sync is unreachable */
    try {
      const raw = JSON.stringify(payload);
      window.localStorage.setItem((window.__RHYTHM_UID__ || 'anon') + '|' + LS_SET, raw);
      window.localStorage.setItem(LS_SET, raw);
    } catch (e) {}
  }
  const recKey = (song, note, diff) => song.id + '|' + note + '|' + diff;
  function getRecord(song, note, diff) { return bestAll[recKey(song, note, diff)] || null; }
  function saveRecord(song, note, diff, rec) { bestAll[recKey(song, note, diff)] = rec; lsSet(LS_BEST, bestAll); }

  /* ------------------------------ progress ------------------------------ */
  function freshProgress() {
    return {
      gems: 200, rp: 0,
      quests: {}, skins: {}, skinEq: '',
      effects: {}, effectEq: '',
      items: { shield: 0, fever: 0, auto: 0, slow: 0 },
      shopDay: '', shopCount: 0,
      bossCleared: {},
      gachaDay: '', gachaPulls: 0, noteSkins: {}, noteSkinEq: '',
      attend: { last: '', streak: 0, total: 0 },
      playlists: [], mySongIds: [],
      stats: { plays: 0, perfects: 0, combo100: 0, normalClears: 0, shopBuys: 0, friendly: 0,
               rankedWins: 0, bossClears: 0, crazyClears: 0, lyricPlays: 0, pg: 0,
               coopPlays: 0, stressPlays: 0, customSongs: 0 }
    };
  }
  const progress = (function () {
    const p = lsGet(LS_PROG, null) || freshProgress();
    const base = freshProgress();
    Object.keys(base).forEach((k) => { if (p[k] === undefined) p[k] = base[k]; });
    ['items', 'stats', 'quests', 'skins', 'effects', 'bossCleared', 'noteSkins', 'attend'].forEach((k) => {
      if (!p[k] || typeof p[k] !== 'object') p[k] = base[k];
      Object.keys(base[k]).forEach((kk) => { if (p[k][kk] === undefined) p[k][kk] = base[k][kk]; });
    });
    if (!Array.isArray(p.playlists)) p.playlists = [];
    return p;
  })();
  function saveProgress() { lsSet(LS_PROG, progress); syncTopBar(); }

  function todayKey() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function shopLeft() {
    if (progress.shopDay !== todayKey()) return 30;
    return Math.max(0, 30 - (progress.shopCount || 0));
  }
  function questReady() {
    return QUESTS.filter((q) => !progress.quests[q.id] && q.get(progress) >= q.need).length;
  }
  function addGems(n) { progress.gems = Math.max(0, (progress.gems || 0) + n); saveProgress(); }

  /* -------------------------------- theme ------------------------------- */
  function equippedSkin() {
    if (!progress.skinEq) return null;
    return SONGS.filter((s) => s.key === progress.skinEq)[0] || null;
  }
  function applyTheme(song) {
    const sk = equippedSkin();
    const src = sk || song || SONGS[0];
    if (!src) return;
    const root = document.documentElement.style;
    root.setProperty('--c1', src.c1);
    root.setProperty('--c2', src.c2);
  }
  function laneColors() {
    const sk = equippedSkin();
    if (!sk) return ['#ff5d8f', '#ffc857', '#4be1c0', '#7c8cff'];
    return [sk.c1, shiftColor(sk.c1, 0.22), shiftColor(sk.c2, 0.18), sk.c2];
  }

  /* ------------------------------- toast -------------------------------- */
  let toastTimer = 0;
  function toast(msg, ms) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), ms || 3200);
  }

  function openModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.add('show');
  }
  function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove('show');
  }

  /* ------------------------------- screens ------------------------------ */
  const SCREENS = {
    intro: 'scrIntro', auth: 'scrAuth', home: 'scrHome', select: 'scrSelect',
    boss: 'scrBoss', game: 'scrGame', result: 'scrResult', room: 'scrRoom'
  };
  /* v8.5: a play in progress owns the screen. Any other code path that tries
     to switch screens while G.active (a stray timer, a hook, a resumed render)
     is refused here instead of silently throwing the player back to the home
     screen. Only quitGame() (G.leaving) and finish() may leave the stage. */
  function show(name) {
    if (name !== 'game' && G.active && !G.leaving) {
      try { console.warn('[v8.5] blocked screen switch to "' + name + '" during play'); } catch (e) {}
      return;
    }
    Object.keys(SCREENS).forEach((k) => {
      const el = document.getElementById(SCREENS[k]);
      if (!el) return;
      el.classList.toggle('is-active', k === name);
    });
  }

  /* ---------------------------- chart builder --------------------------- */
  const chartCache = Object.create(null);

  function songNoteCount(song, diffKey, noteKey) {
    const c = (song.counts || {})[noteKey];
    if (!c) return 0;
    return c[diffKey] || c[diffKey === 'difficult' ? 'hard' : diffKey] || 0;
  }

  /* Charts ship as one script per song and are loaded the first time a song is
     played, so the page opens without carrying 2 MB of note data. */
  const chartLoads = Object.create(null);
  function chartReady(song) {
    return !!(CHART_DATA[song.key] && CHART_DATA[song.key].charts);
  }
  function loadChart(song) {
    if (chartReady(song)) return Promise.resolve(true);
    if (chartLoads[song.key]) return chartLoads[song.key];
    chartLoads[song.key] = new Promise((resolve) => {
      const el = document.createElement('script');
      el.src = 'charts/' + song.key + '.js';
      el.async = true;
      el.onload = () => resolve(chartReady(song));
      el.onerror = () => resolve(false);
      document.head.appendChild(el);
      setTimeout(() => resolve(chartReady(song)), 12000);
    });
    return chartLoads[song.key];
  }

  function makeChart(song, diffKey, noteKey) {
    if (diffKey === 'hard') diffKey = 'difficult';
    const nk = NOTE_MODES[noteKey] ? noteKey : 'melody';
    const mkey = song.key + '|' + nk + '|' + diffKey;
    if (chartCache[mkey]) return chartCache[mkey];
    if (!chartReady(song)) return null;
    const d = CHART_DATA[song.key] || {};
    const modes = d.charts || d.notes || {};
    let set = modes[nk] || modes.melody || {};
    let raw = set[diffKey] || set[(diffKey === 'difficult' ? 'hard' : diffKey)] || [];
    /* v8.5: a mode that carries no chart for this difficulty falls back to the
       melody chart instead of handing the player an empty stage */
    if ((!raw || !raw.length) && nk !== 'melody') {
      set = modes.melody || {};
      raw = set[diffKey] || set[(diffKey === 'difficult' ? 'hard' : diffKey)] || [];
    }
    const notes = raw.map((n) => ({ t: n[0], lane: n[1], hold: n[2] || 0, hit: false, state: 0 }));
    const chart = {
      notes: notes, start: notes.length ? notes[0].t : 2.6,
      end: Math.max(6, song.dur - 0.6), bars: 0, bpm: song.bpm, diff: diffKey, note: nk, mp3: true
    };
    chartCache[mkey] = chart;
    return chart;
  }

  /* --------------------------- song list render ------------------------- */
  function renderSongList() {
    const list = $('#songList');
    if (!list) return;
    list.innerHTML = '';
    const note = settings.note, diff = settings.diff;
    SONGS.forEach((song, idx) => {
      const rec = getRecord(song, note, diff);
      const nCount = songNoteCount(song, diff, note);
      const card = document.createElement('div');
      card.className = 'card audio';
      card.setAttribute('role', 'button');
      card.setAttribute('tabindex', '0');
      card.setAttribute('aria-label', song.title + ' 플레이');
      card.dataset.idx = String(idx);
      card.style.setProperty('--k1', song.c1);
      card.style.setProperty('--k2', song.c2);
      const skin = (progress.skins[song.key] || progress.skinsAll) ? '<span class="skintag">✦</span>' : '';
      card.innerHTML =
        '<span class="thumb">' + song.badge + '</span>' +
        '<span class="meta"><h3></h3><p><span>' + fmtTime(song.dur) + '</span><i>·</i><span>BPM ' + Math.round(song.bpm) + '</span><i>·</i><span>노트 ' + nCount + '</span></p></span>' +
        '<span class="rec">' + (rec
          ? '<span class="rk ' + rec.grade + '">' + (rec.grade === 'PG' ? 'PG' : rec.grade) + '</span>' +
            '<span class="bs">' + fmtNum(rec.score) + '</span>' +
            '<span class="bc">콤보 ' + rec.combo + '</span>'
          : '<span class="bs none">미기록</span>') +
          '<span class="rankbtn" role="button" tabindex="0" aria-label="' + song.title + ' 곡 랭킹">🏆 곡 랭킹</span>' +
        '</span>';
      const h3 = card.querySelector('h3');
      h3.textContent = song.title;
      if (skin) h3.insertAdjacentHTML('beforeend', skin);
      const mt = document.createElement('span');
      mt.className = 'mp3tag';
      mt.textContent = song.custom ? '내 노래' : song.practice ? '연습곡' : '원곡';
      h3.appendChild(mt);
      if (window.__v7 && window.__v7.recoChips) {
        const reco = document.createElement('div');
        reco.className = 'v78-reco';
        reco.innerHTML = window.__v7.recoChips(song);
        reco.addEventListener('click', (e) => {
          const b = e.target.closest && e.target.closest('[data-reco]');
          if (!b) return;
          e.preventDefault(); e.stopPropagation();
          window.__v7.equipRecommended(b.dataset.reco, song);
        });
        card.querySelector('.meta').appendChild(reco);
      }
      card.addEventListener('click', () => { onPickSong(song); });
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPickSong(song); }
      });
      const rb = card.querySelector('.rankbtn');
      if (rb) {
        rb.addEventListener('click', (e) => {
          e.stopPropagation();
          if (window.RhythmV6) window.RhythmV6.openSongRank(song.key);
          else toast('랭킹을 여는 중이에요');
        });
        rb.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.stopPropagation(); e.preventDefault(); if (window.RhythmV6) window.RhythmV6.openSongRank(song.key); } });
      }
      list.appendChild(card);
    });
    const count = $('#songCount');
    if (count) count.textContent = String(SONGS.length);
    ['totalCount', 'totalCount2', 'totalCount3', 'totalCount4'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.textContent = String(SONGS.length);
    });
    const mp3Total = document.getElementById('mp3Total');
    if (mp3Total) mp3Total.textContent = SONGS.length + '곡 전곡';
    const tileCount = document.getElementById('tileSongCount');
    if (tileCount) tileCount.textContent = SONGS.length + '곡';
    const brandSongs = document.getElementById('brandSongs');
    if (brandSongs) brandSongs.textContent = String(SONGS.length);
    ['newCount', 'newCount2'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.textContent = String(Math.max(0, SONGS.length - 15));
    });
    const tag = $('#bestTag');
    if (tag) tag.textContent = '최고 기록 · ' + NOTE_MODES[note].label + ' · ' + DIFFS[diff].label;
  }

  function syncTopBar() {
    const tier = tierOf(progress.rp || 0);
    const set = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
    ['gemCount', 'gemCount2', 'gemCount3', 'gemCount5', 'gemCount6', 'gemCount7', 'gemCount8', 'gemCount9'].forEach((id) => set(id, fmtNum(progress.gems || 0)));
    set('statPlays', String(progress.stats.plays || 0));
    set('statPerfects', fmtNum(progress.stats.perfects || 0));
    set('statBoss', Object.keys(progress.bossCleared || {}).length + '/11');
    set('statTier', tierOf(progress.rp || 0).base);
    set('homeNoteTag', NOTE_MODES[settings.note].label + ' · ' + DIFFS[settings.diff].label);
    const hero = $('#heroMeta');
    if (hero) hero.textContent = DIFFS[settings.diff].label + ' · ' + NOTE_MODES[settings.note].long + ' · 노트 ' + (window.RHYTHM_SONGS || []).length + '곡';
    const chip = $('#tierChip');
    if (chip) { chip.textContent = tier.name; chip.className = 'tier ' + tier.cls; }
    set('rpVal', Math.round(progress.rp || 0) + ' RP');
    set('playStat', '플레이 ' + (progress.stats.plays || 0) + ' · 퍼펙트 ' + (progress.stats.perfects || 0));
    const badge = $('#questBadge');
    if (badge) {
      const n = questReady();
      badge.textContent = n ? String(n) : '';
    }
  }

  /* ------------------------------ wiring ------------------------------- */
  function speedStr(v) { return (Math.round(v * 10) / 10).toFixed(1) + 'x'; }

  function syncSpeedUI() {
    const s = speedStr(settings.speed);
    ['lblSpd', 'hudSpeedVal', 'pcSpeedVal'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.textContent = s;
    });
    const r1 = document.getElementById('rngSpd');
    if (r1 && Math.abs(parseFloat(r1.value) - settings.speed) > 0.001) r1.value = String(settings.speed);
    const r2 = document.getElementById('pcSpdRange');
    if (r2 && Math.abs(parseFloat(r2.value) - settings.speed) > 0.001) r2.value = String(settings.speed);
  }

  function setSpeed(v, btn, keepAuto) {
    const nv = clamp(Math.round(v * 10) / 10, 0.6, 10);
    settings.speed = nv;
    if (!keepAuto) settings.speedAuto = false;
    saveSettings();
    syncSpeedUI();
    if (btn) {
      btn.classList.remove('bump');
      void btn.offsetWidth;
      btn.classList.add('bump');
    }
  }

  /* 게임 중 음악/효과음 토글 + 일시정지 창의 토글을 같은 상태로 맞춘다 */
  function syncSoundButtons() {
    const bgmOn = !settings.bgmMuted;
    const sfxOn = !settings.sfxMuted;
    [['btnHudBgm', 'v8SoundBtn'], ['btnPauseBgm', 'v8SoundBtn']].forEach(([id, cls]) => {
      const b = document.getElementById(id);
      if (!b) return;
      b.classList.toggle('on', bgmOn);
      b.classList.toggle('off', !bgmOn);
      b.textContent = bgmOn ? '🎵' : '🔇';
      b.setAttribute('aria-label', bgmOn ? '음악 끄기' : '음악 켜기');
      b.setAttribute('aria-pressed', bgmOn ? 'true' : 'false');
    });
    [['btnHudSfx', 'v8SoundBtn'], ['btnPauseSfx', 'v8SoundBtn']].forEach(([id, cls]) => {
      const b = document.getElementById(id);
      if (!b) return;
      b.classList.toggle('on', sfxOn);
      b.classList.toggle('off', !sfxOn);
      b.textContent = sfxOn ? '🔔' : '🔕';
      b.setAttribute('aria-label', sfxOn ? '효과음 끄기' : '효과음 켜기');
      b.setAttribute('aria-pressed', sfxOn ? 'true' : 'false');
    });
  }

  function syncSettingsUI() {
    $$('#segDiff button').forEach((b) => b.classList.toggle('on', b.dataset.diff === settings.diff));
    $$('#segNote button').forEach((b) => b.classList.toggle('on', b.dataset.note === settings.note));
    $$('#segPlay .mchip').forEach((b) => b.classList.toggle('on', b.dataset.play === settings.play));
    $$('#segRival button').forEach((b) => b.classList.toggle('on', (b.dataset.rival | 0) === settings.rival));
    const row = $('#rowRival');
    if (row) row.classList.toggle('show', settings.play === 'friendly');
    const itemBtn = $('#btnItems');
    if (itemBtn) {
      const itemsOn = !!(settings.items || settings.play === 'item');
      const playable = settings.play !== 'solo' && settings.play !== 'boss' && settings.play !== 'stress';
      itemBtn.classList.toggle('on', itemsOn);
      itemBtn.classList.toggle('off', !itemsOn);
      itemBtn.setAttribute('aria-pressed', itemsOn ? 'true' : 'false');
      itemBtn.disabled = false;
      const lbl = $('#lblItems');
      if (lbl) lbl.textContent = itemsOn ? 'ON' : 'OFF';
      const rowItems = $('#rowItems');
      if (rowItems) rowItems.classList.toggle('dim', !playable);
    }
    const bpm = $('#rngBpm'), off = $('#rngOff'), vol = $('#rngVol');
    if (bpm) { bpm.value = String(settings.bpmTune); $('#lblBpm').textContent = (settings.bpmTune > 0 ? '+' : '') + settings.bpmTune; }
    if (off) { off.value = String(settings.offset); $('#lblOff').textContent = (settings.offset > 0 ? '+' : '') + settings.offset + 'ms'; }
    if (vol) { vol.value = String(Math.round(settings.volume * 100)); $('#lblVol').textContent = Math.round(settings.volume * 100) + '%'; }
    const sfx = $('#rngSfx'), dim = $('#rngDim'), size = $('#rngSize');
    if (sfx) { sfx.value = String(Math.round((settings.sfx === undefined ? 0.85 : settings.sfx) * 100)); $('#lblSfx').textContent = Math.round((settings.sfx === undefined ? 0.85 : settings.sfx) * 100) + '%'; }
    syncSoundButtons();
    if (dim) { dim.value = String(Math.round((settings.dim || 0) * 100)); $('#lblDim').textContent = Math.round((settings.dim || 0) * 100) + '%'; }
    if (size) { size.value = String(Math.round((settings.noteSize || 1) * 100)); $('#lblSize').textContent = Math.round((settings.noteSize || 1) * 100) + '%'; }
    const guide = $('#btnLaneGuide');
    if (guide) {
      const on = settings.laneGuide !== false;
      guide.classList.toggle('on', on);
      guide.textContent = on ? '켜짐' : '꺼짐';
      guide.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    [['btnParticles', settings.particles !== false], ['btnVoice', settings.voice !== false]].forEach(([id, on]) => {
      const b = $('#' + id);
      if (!b) return;
      b.classList.toggle('on', on);
      b.textContent = on ? '켜짐' : '꺼짐';
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const skName = $('#setSkinName');
    if (skName) {
      const ns = noteSkinById(progress.noteSkinEq);
      skName.textContent = ns ? ns.name : '오리지널 캡슐 (기본)';
    }
    const prev = document.getElementById('setSkinPrev');
    if (prev) paintSkinPreview(prev, progress.noteSkinEq || 'std_pill');
    syncSpeedUI();
    syncTopBar();
  }

  /* v8.3: 난이도를 골라도 노트 속도는 그대로 — 난이도는 채보만 바꿉니다. */
  function applyDiffSpeed(diff) {
    const d = DIFF_ORDER.indexOf(diff) >= 0 ? diff : settings.diff;
    settings.diff = d;
    settings.speedAuto = false;
    saveSettings();
    syncSpeedUI();
    syncSettingsUI();
    return settings.speed;
  }
  function markSpeedCustom() {
    settings.speedAuto = false;
    saveSettings();
  }

  function wireSelectScreen() {
    $$('#segDiff button').forEach((b) => {
      b.addEventListener('click', () => {
        applyDiffSpeed(b.dataset.diff);
        renderSongList();
      });
    });
    $$('#segNote button').forEach((b) => {
      b.addEventListener('click', () => {
        settings.note = b.dataset.note;
        saveSettings(); syncSettingsUI(); renderSongList();
        toast(NOTE_MODES[settings.note].long + ' · 같은 곡도 다른 채보로 진행됩니다');
      });
    });
    $$('#segPlay .mchip').forEach((b) => {
      b.addEventListener('click', () => {
        settings.play = b.dataset.play;
        if (settings.play === 'item') settings.items = true;
        saveSettings(); syncSettingsUI();
        if (settings.play === 'boss') { show('boss'); renderBossGrid(); return; }
        if (settings.play === 'friendly') toast('친선전 · 아래에서 상대 강도를 골라요');
        else if (settings.play === 'item') toast('아이템전 · 상점에서 아이템을 준비하세요');
        else if (settings.play === 'ranked') toast('랭킹전 · 이기면 RP가 올라가요 (' + tierOf(progress.rp).name + ')');
        renderSongList();
      });
    });
    $$('#segRival button').forEach((b) => {
      b.addEventListener('click', () => {
        settings.rival = b.dataset.rival | 0;
        saveSettings(); syncSettingsUI();
        toast('상대 강도 · ' + RIVAL_LABEL[settings.rival]);
      });
    });
    const on = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener('click', fn); };
    on('btnItems', () => {
      const playable = settings.play !== 'solo' && settings.play !== 'boss' && settings.play !== 'stress';
      const next = !(settings.items || settings.play === 'item');
      settings.items = next;
      if (next && !playable) settings.play = 'friendly';
      if (settings.play === 'item' && !next) settings.play = 'friendly';
      saveSettings(); syncSettingsUI(); renderSongList();
      toast(next ? '아이템전 ON · 1대1 · 2대2 · 4대4 · 친선전 · 랭킹전에서 상점 아이템을 씁니다'
                 : '아이템전 OFF · 아이템 없이 플레이해요');
    });
    on('rngBpm', null);
    const bpm = $('#rngBpm');
    if (bpm) bpm.addEventListener('input', (e) => {
      settings.bpmTune = parseInt(e.target.value, 10) || 0;
      $('#lblBpm').textContent = (settings.bpmTune > 0 ? '+' : '') + settings.bpmTune;
      saveSettings();
    });
    const off = $('#rngOff');
    if (off) off.addEventListener('input', (e) => {
      settings.offset = parseInt(e.target.value, 10) || 0;
      $('#lblOff').textContent = (settings.offset > 0 ? '+' : '') + settings.offset + 'ms';
      saveSettings();
    });
    const spd = $('#rngSpd');
    if (spd) spd.addEventListener('input', (e) => setSpeed(parseFloat(e.target.value) || 1));
    const vol = $('#rngVol');
    if (vol) vol.addEventListener('input', (e) => {
      settings.volume = (parseInt(e.target.value, 10) || 0) / 100;
      $('#lblVol').textContent = Math.round(settings.volume * 100) + '%';
      saveSettings(); setVolume(settings.volume);
    });
    const sfx = $('#rngSfx');
    if (sfx) sfx.addEventListener('input', (e) => {
      settings.sfx = (parseInt(e.target.value, 10) || 0) / 100;
      $('#lblSfx').textContent = Math.round(settings.sfx * 100) + '%';
      saveSettings(); setSfxVolume(settings.sfx);
    });
    const dim = $('#rngDim');
    if (dim) dim.addEventListener('input', (e) => {
      settings.dim = clamp((parseInt(e.target.value, 10) || 0) / 100, 0, 0.8);
      $('#lblDim').textContent = Math.round(settings.dim * 100) + '%';
      saveSettings();
    });
    const nsz = $('#rngSize');
    if (nsz) nsz.addEventListener('input', (e) => {
      settings.noteSize = clamp((parseInt(e.target.value, 10) || 100) / 100, 0.7, 1.4);
      $('#lblSize').textContent = Math.round(settings.noteSize * 100) + '%';
      saveSettings();
    });
    on('btnLaneGuide', () => {
      settings.laneGuide = settings.laneGuide === false;
      saveSettings(); syncSettingsUI();
      toast(settings.laneGuide ? '레인 가이드 켜짐' : '레인 가이드 꺼짐');
    });
    on('btnParticles', () => {
      settings.particles = settings.particles === false;
      if (!settings.particles) G.particles.length = 0;
      saveSettings(); syncSettingsUI();
      toast(settings.particles ? '노트 파티클 이펙트 켜짐' : '노트 파티클 이펙트 꺼짐');
    });
    on('btnVoice', () => {
      settings.voice = settings.voice === false;
      saveSettings(); syncSettingsUI();
      if (window.__v7 && window.__v7.stopVoice) window.__v7.stopVoice();
      toast(settings.voice ? '캐릭터 목소리 켜짐' : '캐릭터 목소리 꺼짐');
    });
    on('btnSettingsReset', () => {
      settings.speed = 1; settings.offset = 0; settings.bpmTune = 0;
      settings.volume = 0.8; settings.sfx = 0.85; settings.dim = 0.18;
      settings.noteSize = 1; settings.laneGuide = true;
      settings.particles = true; settings.voice = true;
      saveSettings(); syncSettingsUI(); setVolume(settings.volume);
      toast('게임 설정을 기본값으로 되돌렸어요');
    });
    on('btnHelp', () => openModal('modalGuide'));
    on('btnGuideClose', () => closeModal('modalGuide'));
    ['modalGuide', 'modalSettings', 'modalGrades', 'modalRank', 'modalUpload', 'modalAddSong',
     'modalRedeem', 'modalAdmin', 'modalRoomSong', 'modalUserSong'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('click', (e) => { if (e.target.id === id) closeModal(id); });
    });
    on('btnSettingsClose', () => closeModal('modalSettings'));
    on('btnGradesClose', () => closeModal('modalGrades'));
    on('btnQuests', () => { renderQuests(); $('#modalQuests').classList.add('show'); });
    on('btnQuestsClose', () => $('#modalQuests').classList.remove('show'));
    on('btnShop', () => { renderShop(); $('#modalShop').classList.add('show'); });
    on('btnShopClose', () => $('#modalShop').classList.remove('show'));
    on('btnSkins', () => { renderSkins(); $('#modalSkins').classList.add('show'); });
    on('btnSkinsClose', () => $('#modalSkins').classList.remove('show'));
    on('btnSkinClear', () => { progress.skinEq = ''; saveProgress(); applyTheme(null); renderSkins(); renderSongList(); toast('스킨을 해제했어요'); });
    on('btnBossBack', () => { settings.play = 'solo'; saveSettings(); syncSettingsUI(); show('select'); renderSongList(); });
    ['modalQuests', 'modalShop', 'modalSkins'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('click', (e) => { if (e.target.id === id) el.classList.remove('show'); });
    });
  }

  /* ------------------------------ quests UI ---------------------------- */
  function renderQuests() {
    const basic = $('#questBasic'), spec = $('#questSpecial');
    if (!basic || !spec) return;
    basic.innerHTML = ''; spec.innerHTML = '';
    QUESTS.forEach((q) => {
      const got = q.get(progress);
      const done = got >= q.need;
      const claimed = !!progress.quests[q.id];
      const row = document.createElement('div');
      row.className = 'qitem';
      row.dataset.qid = q.id;
      row.innerHTML =
        '<div class="qi"><b>' + q.title + '</b><small>' + q.desc + ' · ' + Math.min(got, q.need) + '/' + q.need + '</small>' +
        '<div class="qprog"><i style="width:' + Math.round(clamp(got / q.need, 0, 1) * 100) + '%"></i></div></div>' +
        '<button class="qbtn' + (claimed ? ' done' : '') + '" data-claim="' + q.id + '"' + (claimed || !done ? ' disabled' : '') + '>' +
        (claimed ? '완료' : '💎 ' + q.gem + ' 받기') + '</button>';
      (q.group === 'basic' ? basic : spec).appendChild(row);
    });
    $$('#modalQuests [data-claim]').forEach((btn) => {
      btn.addEventListener('click', () => claimQuest(btn.dataset.claim));
    });
    syncTopBar();
  }

  function claimQuest(id) {
    const q = QUESTS.filter((x) => x.id === id)[0];
    if (!q || progress.quests[id]) return false;
    if (q.get(progress) < q.need) return false;
    progress.quests[id] = Date.now();
    addGems(q.gem);
    toast(q.title + ' 완료! 보석 ' + q.gem + '개를 받았어요 💎');
    renderQuests();
    return true;
  }

  /* ------------------------------- shop UI ----------------------------- */
  function renderShop() {
    const box = $('#shopItems'), fx = $('#shopEffects');
    if (!box || !fx) return;
    box.innerHTML = ''; fx.innerHTML = '';
    const left = shopLeft();
    const leftEl = $('#shopDayLeft');
    if (leftEl) leftEl.textContent = String(left);
    const dayEl = $('#shopDay');
    if (dayEl) dayEl.textContent = todayKey();
    ITEMS.forEach((it) => {
      const row = document.createElement('div');
      row.className = 'shopItem';
      row.dataset.item = it.id;
      row.innerHTML =
        '<div class="si">' + it.icon + '</div>' +
        '<div class="sn"><b>' + it.name + '<span class="owned">보유 ' + (progress.items[it.id] || 0) + '</span></b>' +
        '<small>' + it.desc + '</small></div>' +
        '<button class="buy" data-buy="' + it.id + '"' + (left <= 0 ? ' disabled' : '') + '>💎 ' + it.price + '</button>';
      box.appendChild(row);
    });
    EFFECTS.forEach((ef) => {
      const owned = !!progress.effects[ef.id];
      const eq = progress.effectEq === ef.id;
      const row = document.createElement('div');
      row.className = 'shopItem';
      row.dataset.effect = ef.id;
      row.innerHTML =
        '<div class="si" style="background:linear-gradient(140deg,' + ef.c1 + ',' + ef.c2 + ');color:#08101a">' + ef.icon + '</div>' +
        '<div class="sn"><b>' + ef.name + (owned ? '<span class="owned">보유</span>' : '') + '</b>' +
        '<small>노트 판정 순간 캔버스에 그려지는 이펙트</small></div>' +
        '<button class="buy' + (owned ? ' eq' : '') + '" data-effect="' + ef.id + '">' +
        (owned ? (eq ? '장착됨' : '장착') : '💎 ' + ef.price) + '</button>';
      fx.appendChild(row);
    });
    $$('#modalShop [data-buy]').forEach((b) => b.addEventListener('click', () => buyItem(b.dataset.buy)));
    $$('#modalShop [data-effect]').forEach((b) => b.addEventListener('click', () => buyEffect(b.dataset.effect)));
    syncTopBar();
  }

  function buyItem(id) {
    const it = ITEMS.filter((x) => x.id === id)[0];
    if (!it) return false;
    if (shopLeft() <= 0) { toast('오늘은 아이템을 30개까지 살 수 있어요'); return false; }
    if ((progress.gems || 0) < it.price) { toast('보석이 부족해요 · 퀘스트로 모아보세요'); return false; }
    if (progress.shopDay !== todayKey()) { progress.shopDay = todayKey(); progress.shopCount = 0; }
    progress.gems -= it.price;
    progress.items[id] = (progress.items[id] || 0) + 1;
    progress.shopCount = (progress.shopCount || 0) + 1;
    progress.stats.shopBuys = (progress.stats.shopBuys || 0) + 1;
    saveProgress();
    toast(it.name + ' 구매 완료 · 오늘 ' + shopLeft() + '/30 남음');
    renderShop();
    return true;
  }

  function buyEffect(id) {
    const ef = EFFECTS.filter((x) => x.id === id)[0];
    if (!ef) return false;
    if (progress.effects[id]) {
      progress.effectEq = progress.effectEq === id ? '' : id;
      saveProgress();
      toast(progress.effectEq === id ? ef.name + ' 장착' : '노트 이펙트 해제');
      renderShop();
      return true;
    }
    if ((progress.gems || 0) < ef.price) { toast('보석이 부족해요 · 퀘스트로 모아보세요'); return false; }
    progress.gems -= ef.price;
    progress.effects[id] = true;
    progress.effectEq = id;
    saveProgress();
    toast(ef.name + ' 구매 · 바로 장착했어요');
    renderShop();
    return true;
  }

  /* ------------------------------ skins UI ----------------------------- */
  function effectRows(box) {
    if (!box) return;
    box.innerHTML = '';
    EFFECTS.forEach((ef) => {
      const owned = !!progress.effects[ef.id];
      const eq = progress.effectEq === ef.id;
      const row = document.createElement('div');
      row.className = 'shopItem';
      row.dataset.effect = ef.id;
      const iconEl = document.createElement('div');
      iconEl.className = 'si';
      iconEl.style.background = 'linear-gradient(140deg,' + ef.c1 + ',' + ef.c2 + ')';
      iconEl.style.color = '#08101a';
      iconEl.textContent = ef.icon;
      const nameEl = document.createElement('div');
      nameEl.className = 'sn';
      const nb = document.createElement('b');
      nb.textContent = ef.name;
      if (owned) { const ow = document.createElement('span'); ow.className = 'owned'; ow.textContent = '보유'; nb.appendChild(ow); }
      const sm = document.createElement('small');
      sm.textContent = '노트 판정 순간 캔버스에 그려지는 이펙트';
      nameEl.appendChild(nb); nameEl.appendChild(sm);
      const btn = document.createElement('button');
      btn.className = 'buy' + (owned ? ' eq' : '');
      btn.dataset.effect = ef.id;
      btn.textContent = owned ? (eq ? '장착됨' : '장착') : '💎 ' + ef.price;
      btn.addEventListener('click', () => buyEffect(ef.id));
      row.appendChild(iconEl); row.appendChild(nameEl); row.appendChild(btn);
      box.appendChild(row);
    });
  }

  function renderSkins() {
    effectRows($('#skinEffects'));
    const box = $('#skinGrid');
    if (!box) return;
    box.innerHTML = '';
    SONGS.forEach((s) => {
      const unlocked = !!progress.skins[s.key] || !!progress.skinsAll;
      const eq = progress.skinEq === s.key;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'skcard' + (unlocked ? '' : ' locked') + (eq ? ' on' : '');
      card.dataset.skin = s.key;
      card.innerHTML =
        '<div class="pre" style="background:linear-gradient(120deg,' + s.c1 + ',' + s.c2 + ')"></div>' +
        '<b>' + s.title + '</b>' +
        '<small>' + (unlocked ? (eq ? '장착 중' : '장착 가능') : 'PERFECT GAME으로 해금') + '</small>' +
        (eq ? '<span class="eq">ON</span>' : '');
      if (unlocked) {
        card.addEventListener('click', () => {
          progress.skinEq = progress.skinEq === s.key ? '' : s.key;
          saveProgress(); applyTheme(null); renderSkins(); renderSongList();
          toast(progress.skinEq ? '스킨 장착 · ' + s.title : '스킨 해제');
        });
      }
      box.appendChild(card);
    });
  }

  /* ---------------------------- boss select UI ------------------------- */
  function bossUnlocked(n) {
    if (n === 11) return BOSSES.filter((b) => b.stage < 11).every((b) => !!progress.bossCleared[b.stage]);
    return n === 1 || !!(progress.bossCleared[n - 1]) || !!progress.bossCleared[n];
  }
  function renderBossGrid() {
    const grid = $('#bossGrid');
    if (!grid) return;
    grid.innerHTML = '';
    BOSSES.forEach((b) => {
      const song = SONGS.filter((s) => s.key === b.key)[0];
      const cleared = !!progress.bossCleared[b.stage];
      const open = bossUnlocked(b.stage);
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'bcard' + (open ? '' : ' locked') + (cleared ? ' cleared' : '');
      card.dataset.stage = String(b.stage);
      card.innerHTML =
        '<span class="no">STAGE ' + b.stage + ' · CRAZY</span>' +
        '<canvas width="150" height="84"></canvas>' +
        '<h4>' + b.name + '</h4>' +
        '<p>' + b.title + (song ? ' · ' + song.title : '') + '</p>' +
        '<div class="bst"><span>HP ' + Math.round(b.hp * 100) + '%</span>' +
        '<span class="calltag">콜 ' + b.call + '노트</span>' +
        '<span>' + NOTE_MODES[b.note].label + ' 모드</span>' +
        (cleared ? '<span class="ok">클리어</span>' : open ? '<span>도전 가능</span>' : '<span class="lock">잠김</span>') +
        '</div>';
      card.addEventListener('click', () => {
        if (!open) { toast('이전 스테이지를 먼저 클리어해야 해요'); return; }
        startBoss(b.stage);
      });
      grid.appendChild(card);
      const cv2 = card.querySelector('canvas');
      if (cv2 && cv2.getContext) {
        const c = cv2.getContext('2d');
        try { drawBoss(c, b.art, 75, 46, 0.55, 0, b.color); } catch (e) {}
      }
    });
    const g2 = $('#gemCount2');
    if (g2) g2.textContent = fmtNum(progress.gems || 0);
    try { if (window.__v7 && window.__v7.decorateBossGrid) window.__v7.decorateBossGrid(grid); } catch (e) {}
  }

  /* =====================================================================
     Part 2: audio
     ===================================================================== */
  const STYLES = {
    prism:  { root: 57, prog: [[0, 'm'], [8, 'M'], [3, 'M'], [10, 'M']], kick: 'x..x..x.x..x..x.', snare: '....x.......x...', hat: '..x...x...x...x.', arp: 1, pad: 0.10, pluck: 0.05 },
    glitch: { root: 50, prog: [[0, 'm'], [0, 'm'], [10, 'M'], [8, 'M']], kick: 'x.....x...x.....', snare: '....x.......x..x', hat: 'x.x.x.x.x.x.x.x.', arp: 1, pad: 0.05, pluck: 0.045 },
    warm:   { root: 60, prog: [[0, 'M'], [7, 'M'], [9, 'm'], [5, 'M']], kick: 'x.......x.......', snare: '....x.......x...', hat: '..x...x...x...x.', arp: 0, pad: 0.12, pluck: 0.06 },
    dream:  { root: 55, prog: [[0, 'm'], [5, 'm'], [8, 'M'], [10, 'M']], kick: 'x.....x.........', snare: '....x.......x...', hat: '..x.....x.......', arp: 1, pad: 0.13, pluck: 0.05 },
    drive:  { root: 52, prog: [[0, 'm'], [10, 'M'], [8, 'M'], [7, 'M']], kick: 'x..x..x.x..x..x.', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', arp: 1, pad: 0.08, pluck: 0.055 },
    digital:{ root: 58, prog: [[0, 'm'], [3, 'M'], [8, 'M'], [10, 'M']], kick: 'x...x...x...x...', snare: '....x.......x...', hat: '.x.x.x.x.x.x.x.x', arp: 1, pad: 0.07, pluck: 0.05 },
    soft:   { root: 57, prog: [[0, 'M'], [9, 'm'], [5, 'M'], [7, 'M']], kick: 'x.......x.......', snare: '........x.......', hat: '..x...x...x...x.', arp: 0, pad: 0.13, pluck: 0.045 },
    dawn:   { root: 53, prog: [[0, 'M'], [5, 'M'], [9, 'm'], [7, 'M']], kick: 'x.......x.x.....', snare: '....x.......x...', hat: '..x.x.x...x.x.x.', arp: 1, pad: 0.11, pluck: 0.05 }
  };
  const CHORDS = { m: [0, 3, 7], M: [0, 4, 7] };

  const Sound = {
    ctx: null, master: null, noise: null, /* master = BGM bus */
    sfxGain: null, nodes: [],
    playing: false, startAt: 0, stepDur: 0, stepIndex: 0, nextT: 0, timer: 0,
    bpm: 120, style: null, song: null, gain: 0.8,

    ensure() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        try { this.ctx = new AC(); } catch (e) { return null; }
        this.master = this.ctx.createGain();
        this.master.gain.value = this.musicLevel();
        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -16; comp.knee.value = 18; comp.ratio.value = 5;
        comp.attack.value = 0.004; comp.release.value = 0.22;
        this.master.connect(comp); comp.connect(this.ctx.destination);
        /* 효과음은 BGM과 다른 버스로 보내야 음악만 끄거나 효과음만 끌 수 있다 */
        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = this.sfxLevel();
        this.sfxGain.connect(comp);
        const len = Math.floor(this.ctx.sampleRate * 0.6);
        const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        this.noise = buf;
      }
      if (this.ctx.state === 'suspended') { this.ctx.resume().catch(() => {}); }
      return this.ctx;
    },
    musicLevel() {
      var v = clamp(settings.volume == null ? 0.8 : settings.volume, 0, 1);
      return settings.bgmMuted ? 0 : v;
    },
    sfxLevel() {
      var v = clamp(settings.sfx == null ? 0.85 : settings.sfx, 0, 1);
      return settings.sfxMuted ? 0 : v;
    },
    setVolume(v) {
      this.gain = clamp(v, 0, 1);
      if (this.master) this.master.gain.value = this.musicLevel();
    },
    setSfxVolume(v) {
      if (this.sfxGain) this.sfxGain.gain.value = this.sfxLevel();
    },
    /* HUD 토글: 곡은 계속 흐르되 이 버스만 0으로 — 누르는 즉시 무음 */
    setBgmMuted(m) {
      settings.bgmMuted = !!m;
      if (this.master) this.master.gain.value = this.musicLevel();
      Mp3.setMuted(!!m);
    },
    setSfxMuted(m) {
      settings.sfxMuted = !!m;
      if (this.sfxGain) this.sfxGain.gain.value = this.sfxLevel();
    },
    _track(node) {
      if (!node) return node;
      this.nodes.push(node);
      node.onended = () => {
        var i = this.nodes.indexOf(node);
        if (i >= 0) this.nodes.splice(i, 1);
      };
      return node;
    },
    /* 이미 스케줄된(앞으로 0.3~3.4초 뒤에 울릴) 오실레이터까지 전부 즉시 끈다 */
    hush() {
      var now = this.ctx ? this.ctx.currentTime : 0;
      var list = this.nodes.slice();
      this.nodes.length = 0;
      for (var i = 0; i < list.length; i++) {
        try { list[i].onended = null; list[i].stop(now); } catch (e) {}
        try { list[i].disconnect(); } catch (e) {}
      }
      if (this.master) { try { this.master.gain.cancelScheduledValues(now); } catch (e) {} }
    },
    play(song, bpm, fromSec) {
      /* v8.3 — 기념일 피아노 곡: song.melody 를 그대로 WebAudio 피아노로 연주한다
         (오디오 파일 없이 실제 소리가 나고, 같은 이벤트로 만든 채보와 정확히 맞음) */
      if (song && song.melody && song.melody.length) return this.playPiano(song, bpm, fromSec);
      const ctx = this.ensure();
      if (!ctx) return false;
      this.stop();
      this.pianoMode = false;
      this.song = song; this.bpm = bpm;
      this.style = STYLES[song.style] || STYLES.prism;
      this.stepDur = (60 / bpm) / 4;
      const from = Math.max(0, fromSec || 0);
      this.startAt = ctx.currentTime + 0.10 - from;
      this.stepIndex = Math.max(0, Math.floor(from / this.stepDur));
      this.nextT = this.startAt + this.stepIndex * this.stepDur;
      this.playing = true;
      this.timer = setInterval(() => this.tick(), 25);
      this.tick();
      return true;
    },
    stop() {
      this.playing = false; this.pianoMode = false;
      if (this.timer) { clearInterval(this.timer); this.timer = 0; }
      this.hush();
    },
    /* ---------------- v8.3 · 기념일 피아노 연주 엔진 -------------------- */
    piano(midi, t, dur, vel) {
      const ctx = this.ctx;
      if (!ctx || !this.master) return;
      const f = 440 * Math.pow(2, ((midi || 60) - 69) / 12);
      if (!isFinite(f) || f < 20 || f > 12000) return;
      const t0 = Math.max(t, ctx.currentTime + 0.001);
      const d = Math.max(0.12, Math.min(3.4, dur || 0.4));
      const amp = 0.15 * (vel == null ? 0.7 : vel);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(amp, t0 + 0.007);
      g.gain.exponentialRampToValueAtTime(0.0006, t0 + d);
      const parts = [[1, 1], [2, 0.30], [3, 0.12], [4.02, 0.05]];
      for (let i = 0; i < parts.length; i++) {
        const o = ctx.createOscillator(), pg = ctx.createGain();
        o.type = i === 0 ? 'triangle' : 'sine';
        o.frequency.value = f * parts[i][0];
        pg.gain.value = parts[i][1];
        o.connect(pg); pg.connect(g);
        this._track(o);
        o.start(t0); o.stop(t0 + d + 0.06);
      }
      g.connect(this.master);
    },
    playPiano(song, bpm, fromSec) {
      const ctx = this.ensure();
      if (!ctx) return false;
      this.stop();
      this.song = song; this.bpm = bpm || song.bpm || 120; this.pianoMode = true;
      const from = Math.max(0, fromSec || 0);
      this.startAt = ctx.currentTime + 0.10 - from;
      this.mel = song.melody || [];
      this.chords2 = song.chords || [];
      this.melIdx = 0;
      while (this.melIdx < this.mel.length && this.mel[this.melIdx][0] < from - 0.05) this.melIdx++;
      this.chIdx = 0;
      while (this.chIdx < this.chords2.length && this.chords2[this.chIdx][0] < from - 0.05) this.chIdx++;
      this.scheduled = 0;
      this.playing = true;
      this.timer = setInterval(() => this.pianoTick(), 25);
      this.pianoTick();
      return true;
    },
    pianoTick() {
      if (!this.playing || !this.ctx || !this.pianoMode) return;
      const ahead = this.ctx.currentTime + 0.30;
      const beat = 60 / (this.bpm || 120);
      let guard = 0;
      while (this.melIdx < this.mel.length && this.startAt + this.mel[this.melIdx][0] < ahead && guard++ < 240) {
        const n = this.mel[this.melIdx++];
        this.piano(n[1], this.startAt + n[0], n[2], n[3]);
        this.scheduled++;
      }
      guard = 0;
      while (this.chIdx < this.chords2.length && this.startAt + this.chords2[this.chIdx][0] < ahead && guard++ < 32) {
        const c = this.chords2[this.chIdx++];
        const t0 = this.startAt + c[0];
        const tones = c[1] || [];
        const dur = c[2] || beat * 4;
        if (!tones.length) continue;
        /* 왼손: 근음 베이스 + 부드러운 화음 */
        this.piano(tones[0] - 24, t0, Math.min(dur, 2.4), 0.5);
        for (let i = 1; i < tones.length; i++) this.piano(tones[i] - 12, t0, dur * 0.96, 0.20);
        /* 아르페지오: 8분음표로 화음을 굴린다 */
        const n8 = Math.max(4, Math.min(16, Math.round(dur / (beat / 2))));
        for (let i = 0; i < n8; i++) {
          const tone = tones[i % tones.length] + (i >= tones.length ? 12 : 0);
          this.piano(tone, t0 + i * (beat / 2), beat * 0.85, 0.13);
        }
      }
    },
    tick() {
      if (!this.playing || !this.ctx) return;
      const ahead = this.ctx.currentTime + 0.18;
      let guard = 0;
      while (this.nextT < ahead && guard++ < 96) {
        this.step(this.stepIndex, this.nextT);
        this.stepIndex++;
        this.nextT = this.startAt + this.stepIndex * this.stepDur;
      }
    },
    step(i, t) {
      const st = ((i % 16) + 16) % 16;
      const bar = Math.floor(i / 16);
      const style = this.style;
      if (!style) return;
      const chorus = (bar % 8) >= 4;
      const prog = style.prog[bar % style.prog.length];
      const root = style.root + prog[0];
      const chord = CHORDS[prog[1]].map((v) => root + v);
      if (style.kick[st] === 'x') this.kick(t);
      if (style.snare[st] === 'x') this.snare(t);
      if (style.hat[st] === 'x') this.hat(t, chorus && st % 8 === 0);
      if (st === 0 || st === 8) this.bass(t, root - 12, this.stepDur * (st === 0 ? 7 : 3.2));
      if (st === 0) this.pad(t, chord.map((m) => m + 12), this.stepDur * 15.5, style.pad * (chorus ? 1.15 : 0.85));
      if (style.arp && chorus && st % 2 === 0) {
        const tones = chord.map((m) => m + 24);
        const note = tones[(i / 2) % tones.length | 0];
        this.pluck(t, note, style.pluck, this.stepDur * 1.6);
      }
    },
    kick(t) {
      const c = this.ctx, o = c.createOscillator(), g = c.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(165, t);
      o.frequency.exponentialRampToValueAtTime(46, t + 0.15);
      g.gain.setValueAtTime(0.85, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.27);
      o.connect(g); g.connect(this.master);
      this._track(o);
      o.start(t); o.stop(t + 0.3);
    },
    snare(t) {
      const c = this.ctx;
      const s = c.createBufferSource(); s.buffer = this.noise;
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1850; f.Q.value = 0.8;
      const g = c.createGain();
      g.gain.setValueAtTime(0.42, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
      s.connect(f); f.connect(g); g.connect(this.master);
      this._track(s);
      s.start(t); s.stop(t + 0.2);
      const o = c.createOscillator(), og = c.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(195, t);
      o.frequency.exponentialRampToValueAtTime(120, t + 0.09);
      og.gain.setValueAtTime(0.16, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      o.connect(og); og.connect(this.master);
      this._track(o);
      o.start(t); o.stop(t + 0.13);
    },
    hat(t, open) {
      const c = this.ctx;
      const s = c.createBufferSource(); s.buffer = this.noise;
      const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7600;
      const g = c.createGain();
      const d = open ? 0.11 : 0.042;
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + d);
      s.connect(f); f.connect(g); g.connect(this.master);
      this._track(s);
      s.start(t); s.stop(t + d + 0.02);
    },
    bass(t, midi, dur) {
      const c = this.ctx;
      const o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
      o.type = 'triangle'; o.frequency.value = midiToFreq(midi);
      f.type = 'lowpass'; f.frequency.value = 520;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.30, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + Math.max(0.08, dur));
      o.connect(f); f.connect(g); g.connect(this.master);
      this._track(o);
      o.start(t); o.stop(t + Math.max(0.1, dur) + 0.02);
    },
    pad(t, notes, dur, level) {
      const c = this.ctx;
      notes.forEach((m, idx) => {
        const o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
        o.type = 'triangle'; o.frequency.value = midiToFreq(m);
        o.detune.value = (idx - 1) * 7;
        f.type = 'lowpass'; f.frequency.value = 1150;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(level, t + dur * 0.22);
        g.gain.linearRampToValueAtTime(0.0001, t + dur);
        o.connect(f); f.connect(g); g.connect(this.master);
        this._track(o);
        o.start(t); o.stop(t + dur + 0.05);
      });
    },
    pluck(t, midi, level, dur) {
      const c = this.ctx;
      const o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
      o.type = 'square'; o.frequency.value = midiToFreq(midi);
      f.type = 'lowpass'; f.frequency.value = 2600;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(level, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0008, t + Math.max(0.06, dur));
      o.connect(f); f.connect(g); g.connect(this.master);
      this._track(o);
      o.start(t); o.stop(t + dur + 0.03);
    },
    hit(lane) {
      const c = this.ensure();
      if (!c) return;
      const vol = clamp(settings.sfx === undefined ? 0.85 : settings.sfx, 0, 1);
      if (vol <= 0.01) return;
      const t = c.currentTime + 0.001;
      const base = [523.25, 587.33, 659.25, 783.99][lane] || 523.25;
      const o = c.createOscillator(), g = c.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(base * 1.06, t);
      o.frequency.exponentialRampToValueAtTime(base * 1.5, t + 0.05);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.11 * (0.4 + vol * 0.6), t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0006, t + 0.085);
      o.connect(g); g.connect(this.sfxGain || this.master);
      o.start(t); o.stop(t + 0.1);
    },
    /* 성공적인 콜 비트용 낮은 퍼커션 */
    cue(lane, pitch) {
      const c = this.ensure();
      if (!c) return;
      const vol = clamp(settings.sfx === undefined ? 0.85 : settings.sfx, 0, 1);
      if (vol <= 0.01) return;
      const t = c.currentTime + 0.001;
      const base = [196, 220, 247, 294][lane] || 220;
      const o = c.createOscillator(), g = c.createGain();
      o.type = 'square';
      o.frequency.setValueAtTime(base * (pitch || 1), t);
      o.frequency.exponentialRampToValueAtTime(base * 0.72, t + 0.09);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.16 * (0.4 + vol * 0.6), t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0005, t + 0.16);
      o.connect(g); g.connect(this.sfxGain || this.master);
      o.start(t); o.stop(t + 0.18);
    }
  };

  function setVolume(v) {
    settings.volume = clamp(v, 0, 1);
    Sound.setVolume(settings.volume); Mp3.setVolume(settings.volume);
  }
  function setSfxVolume(v) { settings.sfx = clamp(v, 0, 1); Sound.setSfxVolume(settings.sfx); }
  function setBgmMuted(m) {
    settings.bgmMuted = !!m;
    Sound.setBgmMuted(!!m);
    /* 끌 때는 정지하지 않고 무음만 — 다시 켜면 곡이 그 자리에서 이어진다 */
    Mp3.setMuted(!!m);
    saveSettings();
    syncSoundButtons();
  }
  function setSfxMuted(m) {
    settings.sfxMuted = !!m;
    Sound.setSfxMuted(!!m);
    saveSettings();
    syncSoundButtons();
  }

  /* --------------------------- MP3 원곡 audio ---------------------------- */
  const Mp3 = {
    el: null, id: null, key: null, playing: false, failed: false, onError: null, url: null, muted: false,

    block(key) { return true; },

    /* every song is a file next to the page: <audio src="audio/<key>.m4a">.
       A user uploaded song brings its own blob/data URL in song.url. */
    makeUrl(key) { return 'audio/' + key + '.m4a'; },
    release() {
      if (this.url) { try { URL.revokeObjectURL(this.url); } catch (e) {} this.url = null; }
    },
    waitBlock(key, ms) {
      if (this.block(key)) return Promise.resolve(true);
      return new Promise((resolve) => {
        let done = false;
        const finish2 = (v) => {
          if (done) return;
          done = true;
          clearInterval(iv);
          window.removeEventListener('load', check);
          resolve(v);
        };
        const check = () => { if (this.block(key)) finish2(true); };
        const iv = setInterval(check, 100);
        window.addEventListener('load', check);
        setTimeout(() => finish2(!!this.block(key)), ms || 8000);
      });
    },
    ensure(song) {
      if (!this.el) {
        const el = document.createElement('audio');
        el.preload = 'auto';
        el.setAttribute('playsinline', '');
        el.setAttribute('webkit-playsinline', '');
        el.style.display = 'none';
        el.addEventListener('error', () => {
          this.failed = true;
          if (typeof this.onError === 'function') this.onError();
        });
        el.addEventListener('ended', () => {
          this.playing = false;
          /* An MP3 song ends here: its audio clock stops at `duration`, which is
             always short of chart.end + 1.2, so the loop's test can never fire. */
          if (G.mode === 'mp3' && G.active && !G.finished && G.song && this.key === (G.song.url || G.song.key)) finish();
        });
        document.body.appendChild(el);
        this.el = el;
      }
      const el = this.el;
      const srcKey = song.url || song.key;
      if (this.key !== srcKey || el.dataset.key !== srcKey || !el.getAttribute('src')) {
        const url = song.url || this.makeUrl(song.key);
        if (!url) return null;
        this.release();
        this.url = url;
        this.key = srcKey;
        this.failed = false;
        el.dataset.key = srcKey;
        el.src = url;
        try { el.load(); } catch (e) {}
      }
      this.id = song.id;
      el.volume = clamp(settings.volume, 0, 1);
      el.muted = !!this.muted;
      return el;
    },
    prime(song) {
      const el = this.ensure(song);
      if (!el) return;
      try {
        el.muted = true;
        const p = el.play();
        if (p && p.then) {
          p.then(() => {
            if (!this.playing) { try { el.pause(); el.currentTime = 0; } catch (e) {} }
            el.muted = !!this.muted;
          }).catch(() => { el.muted = !!this.muted; });
        } else {
          el.muted = !!this.muted;
        }
      } catch (e) { el.muted = !!this.muted; }
    },
    play(song, from) {
      const start = () => {
        const el = this.ensure(song);
        if (!el) return Promise.resolve(false);
        el.muted = !!this.muted;
        const at = clamp(from || 0, 0, Math.max(0, (song.dur || 0) - 0.4));
        try { el.currentTime = at; } catch (e) {}
        el.volume = clamp(settings.volume, 0, 1);
        this.playing = true;
        let p;
        try { p = el.play(); } catch (e) { this.playing = false; return Promise.resolve(false); }
        if (!p || !p.then) return Promise.resolve(true);
        return p.then(() => true).catch(() => { this.playing = false; return false; });
      };
      return start();
    },
    pause() { if (this.el) { try { this.el.pause(); } catch (e) {} } this.playing = false; },
    stop() {
      this.playing = false;
      if (this.el) { try { this.el.pause(); this.el.currentTime = 0; } catch (e) {} }
    },
    /* v8.5: 완전히 내려놓기 — 남은 음원이 다시 흘러나올 수 없게 한다 */
    unload() {
      this.playing = false;
      if (this.el) {
        try { this.el.pause(); } catch (e) {}
        try { this.el.removeAttribute('src'); this.el.load(); } catch (e) {}
        try { this.el.dataset.key = ''; } catch (e) {}
      }
      this.key = null; this.id = null; this.failed = false;
    },
    setMuted(m) {
      this.muted = !!m;
      if (this.el) this.el.muted = !!m;
    },
    time() { return this.el ? (this.el.currentTime || 0) : 0; },
    duration() { return this.el && isFinite(this.el.duration) ? this.el.duration : 0; },
    setVolume(v) { if (this.el) this.el.volume = clamp(v, 0, 1); }
  };

  function modeLabel(m) { return m === 'mp3' ? 'MP3 원곡' : m === 'yt' ? '유튜브 원곡' : '신스 비트'; }

  /* ---------------------------- YouTube (kept) -------------------------- */
  const YT = {
    player: null, ready: false, apiPromise: null, playing: false, onError: null, blocked: false, errorCode: null,
    /* every song ships as a local file, so the player never needs YouTube */
    loadApi() {
      if (!this.apiPromise) this.apiPromise = Promise.resolve(false);
      return this.apiPromise;
    },
    async prepare() { return false; },
    play() { return false; },
    time() { return 0; },
    pause() {}, resume() {}, stop() {}
  };

  /* ------------------------------ canvas -------------------------------- */
  const cv = document.getElementById('cv');
  const ctx2d = cv ? cv.getContext('2d') : null;
  let W = 0, H = 0, DPR = 1, laneW = 0, receptorY = 0, padH = 100, padLift = 0;

  /* the phone's bottom safe area (home indicator / gesture pill), read once */
  let _safeBottom = null;
  function safeBottom() {
    if (_safeBottom != null) return _safeBottom;
    let v = 0;
    try {
      const probe = document.createElement('div');
      probe.style.cssText = 'position:fixed;left:0;bottom:0;width:1px;height:env(safe-area-inset-bottom,0px);' +
        'pointer-events:none;opacity:0;visibility:hidden';
      document.body.appendChild(probe);
      v = probe.getBoundingClientRect().height || 0;
      probe.remove();
    } catch (e) { v = 0; }
    _safeBottom = Math.max(0, Math.min(60, Math.round(v)));
    return _safeBottom;
  }

  function layout() {
    const stage = document.getElementById('stage');
    if (!stage || !cv) return;
    const r = stage.getBoundingClientRect();
    if (!r.width || !r.height) return;
    W = r.width; H = r.height;
    DPR = Math.min(window.devicePixelRatio || 1, 2.5);
    cv.width = Math.round(W * DPR);
    cv.height = Math.round(H * DPR);
    cv.style.width = W + 'px';
    cv.style.height = H + 'px';
    ctx2d.setTransform(DPR, 0, 0, DPR, 0, 0);
    padH = clamp(H * 0.17, 88, 142);
    /* v7.7: the pad row is lifted off the bottom edge so thumbs sit above the
       system navigation bar / gesture pill instead of on it.  receptorY (the
       judgement line) moves up with it — notes still land on the pad centres. */
    padLift = Math.round(clamp(H * 0.055, 30, 54) + safeBottom());
    const pads = document.getElementById('pads');
    if (pads) {
      pads.style.height = padH + 'px';
      pads.style.setProperty('--padH', padH + 'px');
      pads.style.setProperty('--padLift', padLift + 'px');
    }
    const root = document.documentElement;
    if (root) {
      root.style.setProperty('--padH', padH + 'px');
      root.style.setProperty('--padLift', padLift + 'px');
    }
    const bar = document.getElementById('itemBar');
    if (bar) bar.style.setProperty('--padH', (padH + padLift) + 'px');
    /* v7.5 touch fix: the judgement line sits at the middle of the pad row, so
       the note lands exactly where the thumb rests. It used to sit one pad-height
       above the pads — a tap at the pad letters was ~70px (≈0.19s at 1x) late and
       read as a broken touch. */
    receptorY = H - padLift - padH * 0.5;
    laneW = W / 4;
    paintPadShapes();
  }

  function rr(c, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + rad, y);
    c.lineTo(x + w - rad, y);
    c.quadraticCurveTo(x + w, y, x + w, y + rad);
    c.lineTo(x + w, y + h - rad);
    c.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    c.lineTo(x + rad, y + h);
    c.quadraticCurveTo(x, y + h, x, y + h - rad);
    c.lineTo(x, y + rad);
    c.quadraticCurveTo(x, y, x + rad, y);
    c.closePath();
  }

  /* ------------------------------- game --------------------------------- */
  const G = {
    active: false, paused: false, finished: false,
    song: null, diff: 'normal', note: 'melody', bpm: 120, mode: 'synth',
    chart: null, notes: [], laneNotes: [[], [], [], []], cursor: [0, 0, 0, 0],
    time: 0, startPerf: 0, score: 0, combo: 0, maxCombo: 0,
    counts: { perfect: 0, great: 0, good: 0, miss: 0, holdBreak: 0 },
    accW: 0, accN: 0, heads: 0, total: 0, scan: 0,
    pressed: [0, 0, 0, 0], flash: [0, 0, 0, 0], holdActive: [null, null, null, null],
    keyHeld: [false, false, false, false], pointerHeld: new Map(),
    particles: [], rings: [], renderSpeed: 1, raf: 0, lastFrame: 0, lyricIdx: -2, pauseAt: 0, frame: 0,
    speedMul: 1, shake: 0, fog: 0, holdDraws: 0, effects: [],
    round: null, item: { shield: 0, feverUntil: 0, auto: 0, autoCursor: 0, slowUntil: 0 },
    itemUsed: 0, boss: null, grade: null, reward: '', leaving: false
  };

  function accuracy() {
    if (!G.accN) return 100;
    return (G.accW / G.accN) * 100;
  }

  function songTime() {
    const off = settings.offset / 1000;
    if (G.mode === 'mp3') {
      const mt = Mp3.time();
      if (mt > 0.02) return mt + off;
      return Math.max(0, (perfNow() - G.startPerf) / 1000) + off;
    }
    if (G.mode === 'yt' && YT.ready) {
      const t = YT.time();
      if (t > 0.02) return t + off;
    }
    if (Sound.ctx && Sound.playing) return (Sound.ctx.currentTime - Sound.startAt) + off;
    return (perfNow() - G.startPerf) / 1000 + off;
  }

  function laneHeld(lane) {
    if (G.keyHeld[lane]) return true;
    let held = false;
    G.pointerHeld.forEach((l) => { if (l === lane) held = true; });
    return held;
  }
  function updatePad(lane, on) {
    const pads = $$('#pads .pad');
    if (pads[lane]) pads[lane].classList.toggle('on', !!on);
  }
  function clearPressed() {
    for (let i = 0; i < 4; i++) { G.pressed[i] = 0; updatePad(i, 0); }
  }

  /* --------------------------- judgement -------------------------------- */
  const JUDGE = { perfect: 0.095, great: 0.155, good: 0.215, miss: 0.245 };
  const HOLD_GRACE = 0.40;

  let judgeTimer = 0, jbarTimer = 0;
  function showJudge(text, cls, offSec) {
    const el = document.getElementById('judge');
    if (!el) return;
    let html = text;
    if (typeof offSec === 'number' && isFinite(offSec) && Math.abs(offSec) > 0.025 && cls !== 'perfect' && cls !== 'miss') {
      html += '<em>' + (offSec > 0 ? 'LATE' : 'EARLY') + '</em>';
    }
    el.innerHTML = html;
    el.className = 'judge ' + cls;
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(judgeTimer);
    judgeTimer = setTimeout(() => { el.classList.remove('show'); }, cls === 'perfect' ? 340 : 420);

    const bar = document.getElementById('jbar');
    const dot = document.getElementById('jdot');
    if (!bar || !dot) return;
    if (typeof offSec === 'number' && isFinite(offSec) && cls !== 'miss') {
      const r = clamp(offSec / JUDGE.good, -1, 1);
      dot.style.transform = 'translateX(' + (r * 33).toFixed(1) + 'px)';
      bar.className = 'jbar show ' + cls;
      clearTimeout(jbarTimer);
      jbarTimer = setTimeout(() => { bar.classList.remove('show'); }, 520);
    } else {
      bar.classList.remove('show');
    }
  }

  function ring(lane, cls) {
    const lc = laneColors();
    G.rings.push({
      lane: lane, life: cls === 'miss' ? 0.22 : 0.3, max: cls === 'miss' ? 0.22 : 0.3,
      color: cls === 'miss' ? '#ff6b7f' : lc[lane]
    });
    if (G.rings.length > 30) G.rings.shift();
  }

  function updateCombo() {
    const wrap = document.getElementById('comboWrap');
    const num = document.getElementById('comboNum');
    if (!wrap || !num) return;
    num.textContent = String(G.combo);
    wrap.classList.toggle('show', G.combo >= 2);
    wrap.classList.remove('pop');
    void wrap.offsetWidth;
    wrap.classList.add('pop');
  }

  /* note effects (canvas) ------------------------------------------------- */
  function effectBurst(lane, jr) {
    if (window.__v7 && window.__v7.spawnHit) {
      try {
        if (window.__v7.spawnHit(G.effects, lane, laneW * (lane + 0.5), receptorY, laneW, jr)) return;
      } catch (e) {}
    }
    const id = progress.effectEq;
    if (!id) return;
    const ef = EFFECTS.filter((e) => e.id === id)[0];
    if (!ef) return;
    const cx = laneW * (lane + 0.5);
    const n = ef.id === 'star' ? 7 : ef.id === 'glitch' ? 9 : 6;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 40 + Math.random() * 150;
      G.effects.push({
        type: ef.id, x: cx + (Math.random() - 0.5) * laneW * 0.4, y: receptorY + (Math.random() - 0.5) * 8,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 30,
        life: 0.4 + Math.random() * 0.3, max: 0.7, c1: ef.c1, c2: ef.c2,
        rot: Math.random() * Math.PI, size: 3 + Math.random() * 4
      });
    }
    if (ef.id === 'prism' || ef.id === 'cosmic') {
      G.effects.push({ type: ef.id, x: cx, y: receptorY, life: 0.55, max: 0.55, c1: ef.c1, c2: ef.c2, size: 10 });
    }
    if (G.effects.length > 90) G.effects.splice(0, G.effects.length - 90);
  }

  function burst(lane, jr) {
    if (settings.particles === false) return;
    const lc = laneColors();
    const cx = laneW * (lane + 0.5);
    const n = jr === 'perfect' ? 10 : jr === 'great' ? 7 : 5;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 60 + Math.random() * 170;
      G.particles.push({
        x: cx + (Math.random() - 0.5) * laneW * 0.5,
        y: receptorY + (Math.random() - 0.5) * 10,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40,
        life: 0.45 + Math.random() * 0.35, max: 0.8,
        size: 1.6 + Math.random() * 2.6, color: lc[lane]
      });
    }
    if (G.particles.length > 220) G.particles.splice(0, G.particles.length - 220);
    effectBurst(lane, jr);
  }

  function scoreMult() {
    let m = 1 + Math.min(G.combo, 120) * 0.005;
    if (G.item.feverUntil > G.time) m *= 2;
    return m;
  }

  function addScore(jr) {
    const base = jr === 'perfect' ? 300 : jr === 'great' ? 200 : 100;
    const v7m = (window.__v7 && window.__v7.scoreMul) ? window.__v7.scoreMul() : 1;
    G.score += Math.round(base * scoreMult() * (DIFFS[G.diff] ? DIFFS[G.diff].score : 1) * v7m);
    /* a long combo hits the boss harder (up to +30 %) */
    const comboBoost = 1 + Math.min(G.combo, 100) * 0.003;
    bossDamage((jr === 'perfect' ? 1 : jr === 'great' ? 0.72 : jr === 'good' ? 0.4 : 0) * comboBoost);
    /* a perfect answer restores a little of the player's HP */
    if (G.boss && jr === 'perfect') G.boss.playerHp = Math.min(100, G.boss.playerHp + 1);
  }

  function applyJudgement(jr, lane, offSec) {
    G.combo++;
    if (G.combo > G.maxCombo) G.maxCombo = G.combo;
    G.counts[jr]++;
    G.accW += jr === 'perfect' ? 1 : jr === 'great' ? 0.72 : 0.4;
    G.accN++;
    G.heads++;
    addScore(jr);
    showJudge(jr.toUpperCase(), jr, offSec);
    burst(lane, jr);
    ring(lane, jr);
    G.flash[lane] = 1;
    updateCombo();
  }

  function registerMiss(lane, label) {
    if (window.__v7 && window.__v7.consumeShield && window.__v7.consumeShield()) {
      G.counts.good++;
      G.accN++;
      G.accW += 0.4;
      G.heads++;
      G.score += Math.round(100 * scoreMult() * (DIFFS[G.diff] ? DIFFS[G.diff].score : 1));
      showJudge('실드', 'good');
      ring(lane, 'good');
      return;
    }
    if (G.item.shield > 0) {
      G.item.shield--;
      G.counts.good++;
      G.accN++;
      G.accW += 0.4;
      G.heads++;
      G.score += Math.round(100 * scoreMult() * (DIFFS[G.diff] ? DIFFS[G.diff].score : 1));
      showJudge('GUARD', 'good');
      ring(lane, 'good');
      renderItemBar();
      return;
    }
    G.counts.miss++;
    if (G.combo > 0) { G.combo = 0; updateCombo(); }
    G.accN++;
    G.heads++;
    if (G.boss && !G.boss.defeated) {
      const v7d = (window.__v7 && window.__v7.dmgTakenMul) ? window.__v7.dmgTakenMul() : 1;
      G.boss.playerHp = Math.max(0, G.boss.playerHp - 4 * v7d);
      if (G.frame % 3 === 0) renderBossBar();
    }
    showJudge(label || 'MISS', 'miss');
    ring(lane, 'miss');
    G.flash[lane] = Math.max(G.flash[lane], 0.55);
    bossDamage(0);
  }

  /* ---------------------------- input ----------------------------------- */
  function pressLane(lane) {
    if (!G.active || G.paused || G.finished) return;
    if (lane < 0 || lane > 3) return;
    G.pressed[lane] = 1;
    G.flash[lane] = 1;
    updatePad(lane, 1);
    Sound.hit(lane);
    tryHit(lane);
  }
  function releaseLane(lane) {
    if (lane < 0 || lane > 3) return;
    if (!laneHeld(lane)) { G.pressed[lane] = 0; updatePad(lane, 0); }
    const hn = G.holdActive[lane];
    if (hn && G.active && !G.paused) {
      const endT = hn.t + hn.hold;
      if (G.time >= endT - HOLD_GRACE) completeHold(lane, hn, true);
      else completeHold(lane, hn, false);
    }
  }
  function laneFromClientX(cx) {
    const stage = document.getElementById('stage');
    const r = stage.getBoundingClientRect();
    return clamp(Math.floor((cx - r.left) / (r.width / 4)), 0, 3);
  }
  function tryHit(lane) {
    if (!G.playStarted) return;
    const t = G.time;
    const arr = G.laneNotes[lane];
    let best = null, bestAbs = 1e9;
    for (let i = G.cursor[lane]; i < arr.length; i++) {
      const n = arr[i];
      if (n.hit) continue;
      const d = n.t - t;
      if (d < -JUDGE.miss) continue;
      if (d > JUDGE.miss) break;
      const a = Math.abs(d);
      if (a < bestAbs) { bestAbs = a; best = n; }
    }
    if (!best || bestAbs > JUDGE.good) return;
    best.hit = true;
    const jr = bestAbs <= JUDGE.perfect ? 'perfect' : bestAbs <= JUDGE.great ? 'great' : 'good';
    applyJudgement(jr, lane, t - best.t);
    if (best.hold > 0) { best.state = 1; G.holdActive[lane] = best; }
  }

  function completeHold(lane, note, onTime) {
    if (G.holdActive[lane] === note) G.holdActive[lane] = null;
    if (note.state === 3 || note.state === 4) return;
    note.state = onTime ? 3 : 4;
    G.accN++;
    if (onTime) {
      G.combo++;
      if (G.combo > G.maxCombo) G.maxCombo = G.combo;
      G.counts.perfect++;
      G.accW += 1;
      const v7h = (window.__v7 && window.__v7.holdMul) ? window.__v7.holdMul() : 1;
      G.score += Math.round(180 * scoreMult() * (DIFFS[G.diff] ? DIFFS[G.diff].score : 1) * v7h);
      bossDamage(0.8);
      showJudge('HOLD +', 'perfect');
      burst(lane, 'perfect');
      ring(lane, 'perfect');
    } else {
      G.counts.good++;
      G.counts.holdBreak++;
      G.accW += 0.45;
      showJudge('HOLD BREAK', 'good');
    }
    updateCombo();
  }

  /* ---------------------------- play setup ------------------------------ */
  function onPickSong(song) {
    Sound.ensure();
    /* v8.5: a preview (music room / studio / voice) ends before the pick sheet */
    hushEverything();
    if (settings.play === 'boss') { show('boss'); renderBossGrid(); return; }
    if (song.src !== 'synth') Mp3.prime(song);
    loadChart(song).then((ok) => {
      if (!ok) { toast('채보를 불러오지 못했어요'); return; }
      startGame(song, settings.diff, settings.note, { mode: settings.play, items: !!(settings.items || settings.play === 'item') });
    });
  }

  function stopAll() {
    Sound.stop();
    YT.stop();
    Mp3.stop();
    if (G.raf) { cancelAnimationFrame(G.raf); G.raf = 0; }
    countTimers.forEach(clearTimeout);
    countTimers = [];
    clearTimeout(resCountTimer);
    if (Mp3.onError) Mp3.onError = null;
  }

  /* v8.5 · 하나의 판에 하나의 음원 -------------------------------------------------
     Every player in the page (the game MP3 element, the music-room <audio>,
     the studio preview, a shared-song preview, the WebAudio synth / holiday
     piano, character voice lines) is stopped here before a song starts, so two
     songs can never be heard at the same time. */
  function hushEverything() {
    try { Sound.stop(); } catch (e) {}
    try { YT.stop(); } catch (e) {}
    try { Mp3.stop(); } catch (e) {}
    try {
      const list = document.querySelectorAll('audio');
      for (let i = 0; i < list.length; i++) {
        const el = list[i];
        try { el.pause(); } catch (e) {}
        try { if (el.currentTime) el.currentTime = 0; } catch (e) {}
      }
    } catch (e) {}
    try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) {}
    try { if (window.__v8sheet && window.__v8sheet.stop) window.__v8sheet.stop(); } catch (e) {}
    try { if (window.__fest && window.__fest.stopAudio) window.__fest.stopAudio(); } catch (e) {}
  }
  window.__hushAudio = hushEverything;

  /* how many songs are audible right now — 0 or 1 is the only valid answer */
  function audibleSources() {
    const out = [];
    try {
      if (Mp3.el && !Mp3.el.paused && !Mp3.el.ended && Mp3.el.currentTime > 0) out.push('mp3:' + (Mp3.el.dataset.key || ''));
    } catch (e) {}
    try {
      const list = document.querySelectorAll('audio');
      for (let i = 0; i < list.length; i++) {
        const el = list[i];
        if (el === Mp3.el) continue;
        if (!el.paused && !el.ended && el.currentTime > 0) out.push('audio:' + (el.id || el.getAttribute('src') || '?'));
      }
    } catch (e) {}
    try { if (Sound.playing) out.push('synth'); } catch (e) {}
    try { if (window.__v8sheet && window.__v8sheet.playing && window.__v8sheet.playing()) out.push('sheet'); } catch (e) {}
    return out;
  }
  window.__audible = audibleSources;

  function makeRival(name, skill, team, seed) {
    return {
      name: name, skill: skill, team: team || 0,
      score: 0, combo: 0, maxCombo: 0, cursor: 0, accW: 0, accN: 0,
      rng: mulberry32(seed >>> 0), slowUntil: 0
    };
  }

  function buildRound(opts) {
    const mode = (opts && opts.mode) || 'solo';
    const round = { mode: mode, rivals: [], mates: [], playerTeam: 0, boss: null, seed: hash32(G.song.id + '|' + mode + '|' + Date.now()) };
    round.items = !!(opts && opts.items) || mode === 'item';
    const seed = round.seed;
    if (mode === 'ranked') {
      const skill = clamp(0.72 + clamp((progress.rp || 0) / 3000, 0, 1) * 0.24, 0.7, 0.97);
      round.rivals.push(makeRival(RIVAL_NAMES[seed % RIVAL_NAMES.length], skill, 1, seed + 11));
    } else if (mode === 'friendly') {
      round.rivals.push(makeRival(RIVAL_NAMES[(seed + 3) % RIVAL_NAMES.length], RIVAL_SKILL[settings.rival], 1, seed + 17));
    } else if (mode === 'item') {
      round.rivals.push(makeRival(RIVAL_NAMES[(seed + 5) % RIVAL_NAMES.length], 0.9, 1, seed + 23));
    } else if (mode === 'team2') {
      round.mates.push(makeRival(RIVAL_NAMES[(seed + 1) % RIVAL_NAMES.length], 0.86, 0, seed + 31));
      round.rivals.push(makeRival(RIVAL_NAMES[(seed + 2) % RIVAL_NAMES.length], 0.88, 1, seed + 37));
      round.rivals.push(makeRival(RIVAL_NAMES[(seed + 4) % RIVAL_NAMES.length], 0.84, 1, seed + 41));
    } else if (mode === 'coop') {
      /* 협동: 최대 2명 — 나와 파트너의 점수를 합쳐 팀 점수를 만든다 */
      round.mates.push(makeRival(RIVAL_NAMES[(seed + 6) % RIVAL_NAMES.length], 0.90, 0, seed + 71));
    } else if (mode === 'team4') {
      for (let i = 0; i < 3; i++) round.mates.push(makeRival(RIVAL_NAMES[(seed + i) % 7], 0.82 + i * 0.03, 0, seed + 51 + i));
      for (let i = 0; i < 4; i++) round.rivals.push(makeRival(RIVAL_NAMES[(seed + 3 + i) % 7], 0.85 + (i % 2) * 0.05, 1, seed + 61 + i));
    }
    if (mode === 'boss' && opts.stage) {
      const def = BOSSES.filter((b) => b.stage === opts.stage)[0];
      round.boss = { def: def, hp: 0, max: 1, dmg: 0, defeated: false };
    }
    return round;
  }

  /* ---------------------- boss: call & response -------------------------- */
  /* The boss plays a short beat (call): its lanes light up and a percussion
     cue sounds. Those exact lanes then fall for the player (response). Every
     cycle is stored so the banner and the cues can follow the song clock. */
  function buildBossChart(def, song) {
    const rnd = mulberry32(hash32('bossv6|' + def.stage + '|' + song.key + '|' + (Date.now() % 1e7)));
    const multi = def.multi && def.multi.length ? def.multi : null;
    const n = clamp(def.call || 5, 4, 12);
    /* one call note per eighth note of the song, so the boss stays on the beat */
    const beat = 60 / (song.bpm || 120);
    const step = clamp(beat / 2, 0.15, 0.3);
    const dur = (song.dur || 60) - 2.5;
    const notes = [];
    const cycles = [];
    const calls = [];
    let t = Math.max(3.0, Math.ceil(3.2 / beat) * beat);
    let guard = 0;
    while (t < dur && guard++ < 60) {
      const lanes = [];
      let last = -1, last2 = -1;
      const stair = rnd() < 0.35;
      const cycN = multi ? (cycles.length % 4 === 3 ? 10 : 6) : n;
      for (let i = 0; i < cycN; i++) {
        let lane;
        if (stair && i % 4 === 0) lane = 0;
        else if (stair && i % 4 === 1) lane = 1;
        else if (stair && i % 4 === 2) lane = 2;
        else if (stair && i % 4 === 3) lane = 3;
        else {
          lane = Math.floor(rnd() * 4);
          if (lane === last && rnd() < 0.75) lane = (lane + 1 + Math.floor(rnd() * 3)) % 4;
          if (lane === last2 && rnd() < 0.4) lane = (lane + 2) % 4;
        }
        lanes.push(lane);
        last2 = last; last = lane;
      }
      const callStart = t;
      const callEnd = t + (n - 1) * step;
      const respStart = callEnd + Math.max(1.25, beat * 2);
      const respEnd = respStart + (n - 1) * step;
      for (let i = 0; i < cycN; i++) {
        calls.push({ t: callStart + i * step, lane: lanes[i], cycle: cycles.length,
          bossIx: multi ? (cycles.length % multi.length) : (def.stage - 1) });
        const hold = (i === cycN - 1 && def.stage >= 5 && cycles.length % 3 === 0) ? 0.45 : 0;
        notes.push([+(respStart + i * step).toFixed(3), lanes[i], hold]);
      }
      cycles.push({ callStart: callStart, callEnd: callEnd, respStart: respStart, respEnd: respEnd });
      t = respEnd + 1.35;
    }
    return { notes: notes, cycles: cycles, calls: calls, end: Math.min(dur + 1.2, (notes.length ? notes[notes.length - 1][0] : dur) + 2) };
  }

  function startBoss(stage) {
    const def = BOSSES.filter((b) => b.stage === stage)[0];
    if (!def) return false;
    if (!bossUnlocked(stage)) { toast('이전 스테이지를 먼저 클리어해야 해요'); return false; }
    const song = SONGS.filter((s) => s.key === def.key)[0];
    if (!song) return false;
    startGame(song, 'crazy', def.note, { mode: 'boss', stage: stage });
    return true;
  }

  function startGame(song, diffKey, noteKey, opts) {
    if (window.__v7 && window.__v7.gate && !(opts && opts.__charOk)) {
      try { if (window.__v7.gate(song, diffKey, noteKey, opts || {})) return true; } catch (e) {}
    }
    if (diffKey === 'hard') diffKey = 'difficult';
    if (!DIFFS[diffKey]) diffKey = 'normal';
    if (!NOTE_MODES[noteKey]) noteKey = settings.note || 'melody';
    const mode = (opts && opts.mode) || 'solo';
    G.leaving = false;
    /* v8.5: nothing else in the page may keep singing while this song starts */
    hushEverything();
    stopAll();
    G.song = song;
    G.diff = diffKey;
    G.note = noteKey;
    G.mode = song.src === 'synth' ? 'synth' : 'mp3';
    G.bpm = song.bpm;
    G.bossData = null;
    if (mode === 'boss' && opts && opts.stage) {
      const def0 = BOSSES.filter((b) => b.stage === opts.stage)[0];
      const bc = buildBossChart(def0, song);
      G.bossData = bc;
      G.chart = { notes: bc.notes, start: bc.notes.length ? bc.notes[0][0] : 3, end: bc.end,
        bars: 0, bpm: song.bpm, diff: 'crazy', note: def0.note, mp3: true };
    } else {
      G.chart = makeChart(song, diffKey, noteKey);
      if (!G.chart) { toast('채보를 아직 불러오지 못했어요 · 잠시 뒤 다시'); return false; }
    }
    /* v8: tower stages ship their own generated chart (opts.chart) */
    if (opts && opts.chart && opts.chart.notes && opts.chart.notes.length) {
      G.chart = opts.chart;
      if (!G.chart.end) G.chart.end = G.chart.notes[G.chart.notes.length - 1][0] + 2 || (song.dur || 60);
    }
    G.notes = G.chart.notes.map((n) => (Array.isArray(n)
      ? { t: n[0], lane: n[1], hold: n[2] || 0, hit: false, state: 0 }
      : { t: n.t, lane: n.lane, hold: n.hold || 0, hit: false, state: 0 }));
    G.laneNotes = [[], [], [], []];
    G.notes.forEach((n, i) => { n.id = i; G.laneNotes[n.lane].push(n); });
    G.cursor = [0, 0, 0, 0];
    G.total = G.notes.length;
    G.scan = 0;
    G.time = 0;
    G.score = 0; G.combo = 0; G.maxCombo = 0;
    G.counts = { perfect: 0, great: 0, good: 0, miss: 0, holdBreak: 0 };
    G.accW = 0; G.accN = 0; G.heads = 0;
    G.particles = [];
    G.rings = [];
    G.effects = [];
    /* v8.3: a start keeps the player's own note speed exactly as set */
    if (DIFF_ORDER.indexOf(diffKey) >= 0 && settings.diff !== diffKey) settings.diff = diffKey;
    G.renderSpeed = settings.speed;
    G.holdActive = [null, null, null, null];
    G.pressed = [0, 0, 0, 0];
    G.flash = [0, 0, 0, 0];
    G.pointerHeld = new Map();
    G.keyHeld = [false, false, false, false];
    G.lyricIdx = -2;
    G.paused = false; G.finished = false; G.active = true;
    G.lastFrame = 0;
    G.speedMul = 1; G.speedTarget = 1; G.shake = 0; G.fog = 0; G.holdDraws = 0;
    G.scrollDist = 0; G.pxPerSec = 0; G.dtLast = 0; G.scrollT = undefined;
    G.leadIn = 0; G.audioStarted = false;
    G.grade = null; G.reward = '';
    G.item = { shield: 0, feverUntil: 0, auto: 0, autoCursor: 0, slowUntil: 0 };
    G.itemUsed = 0;
    G.round = buildRound({ mode: mode, stage: opts && opts.stage, items: opts && opts.items });

    if (G.round.boss) {
      const def = G.round.boss.def;
      G.round.boss.max = Math.max(20, Math.round(G.total * def.hp));
      G.round.boss.hp = G.round.boss.max;
      G.round.boss.nextAtk = Math.max(9, (song.dur || 60) * 0.08);
      G.round.boss.playerHp = 100;
    }
    G.boss = G.bossData ? {
      data: G.bossData, callIx: 0, playerHp: 100, callFlash: [0, 0, 0, 0], lastBanner: ''
    } : null;
    paintPadShapes();   /* v7.6: pads take the note shape of this round */
    const bcEl = document.getElementById('bossCall');
    if (bcEl) { bcEl.textContent = ''; bcEl.classList.remove('show'); }

    applyTheme(song);
    const hudSong = document.getElementById('hudSong');
    const hudDiff = document.getElementById('hudDiff');
    const hudNote = document.getElementById('hudNote');
    const hudMode = document.getElementById('hudMode');
    const pauseVeil = document.getElementById('pauseVeil');
    if (hudSong) hudSong.textContent = song.title;
    if (hudDiff) {
      hudDiff.textContent = DIFFS[diffKey].label;
      hudDiff.style.color = DIFFS[diffKey].color;
      hudDiff.style.background = hexA(DIFFS[diffKey].color, 0.16);
    }
    if (hudNote) hudNote.textContent = NOTE_MODES[noteKey].label;
    if (hudMode) hudMode.textContent = PLAY_MODES[mode].label;
    if (pauseVeil) pauseVeil.classList.remove('show');
    const gsSt = document.getElementById('scrGame');
    if (gsSt) gsSt.classList.remove('paused');
    clearPressed();
    updateCombo();
    document.getElementById('hudScore').textContent = '0';
    document.getElementById('hudAcc').textContent = '100.0%';
    document.getElementById('hudProg').style.width = '0%';
    const lyric = document.getElementById('lyric');
    if (lyric) { lyric.classList.remove('show'); lyric.innerHTML = ''; }
    const fogv = document.getElementById('fogVeil');
    if (fogv) fogv.classList.remove('show');
    const atk = document.getElementById('atkMsg');
    if (atk) atk.classList.remove('show');

    renderOppo();
    renderItemBar();
    renderBossBar();

    show('game');
    layout();

    /* v7.4: nothing may play or fall until the countdown ends. The clock sits
       at -1 and draw() leaves every note out until G.playStarted is set, so
       the stage is empty under the 3·2·1·GO overlay. */
    G.playStarted = false;
    G.time = -1;
    G.drawnNotes = 0;
    G.startPerf = perfNow();
    G.raf = requestAnimationFrame(loop);
    try { if (window.__v7 && window.__v7.onGameStart) window.__v7.onGameStart(G, song, opts || {}); } catch (e) {}
    runCountdown(() => {
      if (!G.active || G.finished || G.song !== song) return;
      G.startPerf = perfNow();
      G.scrollT = undefined;
      G.playStarted = true;
      /* v7.5 note-entry fix: many charts (every piano song, the boss charts …)
         have their first note at t = 0. With the clock at 0 that note popped into
         existence halfway down the stage — and was judged late or missed before
         the player could move. The scroll clock now starts one fall-time early:
         the first note enters at the TOP edge, slides down through the lead-in,
         and the audio starts exactly when the clock reaches 0. */
      G.leadIn = leadInFor();
      G.time = -G.leadIn;
      G.audioStarted = false;
    });
    return true;
  }

  /* how long notes fall before the song clock reaches 0 */
  function leadInFor() {
    const speed = (G.renderSpeed || 1) * (G.speedMul || 1);
    const fallTime = 1.55 / Math.max(0.2, speed);
    let first = fallTime;
    for (let i = 0; i < G.notes.length; i++) {
      if (G.notes[i].t < first) first = G.notes[i].t;
      if (G.notes[i].t <= 0) { first = 0; break; }
    }
    const need = fallTime - Math.max(0, Math.min(first, fallTime));
    return clamp(Math.max(0.35, need), 0.35, 3.2);
  }

  /* the song starts only when the countdown is over */
  function startSongAudio(song) {
    if (G.mode === 'mp3') {
      const sng = song, bpm0 = G.bpm;
      Mp3.onError = () => {
        if (G.active && !G.finished && G.song === sng && G.mode === 'mp3') {
          fallbackToSynth(sng, bpm0, 'MP3 음원을 읽지 못해 신스 비트로 이어갑니다');
        }
      };
      Mp3.play(sng, 0).then((ok) => {
        if (ok) return;
        if (G.active && !G.finished && G.song === sng && G.mode === 'mp3') {
          fallbackToSynth(sng, bpm0, 'MP3 음원을 시작하지 못해 신스 비트로 이어갑니다');
        }
      });
      return;
    }
    if (G.mode === 'synth') {
      const ok = Sound.play(song, G.bpm, 0);
      if (!ok) toast('오디오를 시작할 수 없어 무음으로 진행됩니다', 3000);
    }
  }

  function scheduleMp3Fallback() {
    const song = G.song, bpm = G.bpm;
    setTimeout(() => {
      if (!G.active || G.finished || G.paused || G.mode !== 'mp3' || G.song !== song) return;
      if (Mp3.time() > 0.05) return;
      if (Mp3.el && !Mp3.el.paused && !Mp3.failed && Mp3.el.readyState >= 1) return;
      fallbackToSynth(song, bpm, '오디오 재생이 제한된 환경이라 신스 비트로 이어갑니다');
    }, 5000);
  }

  let countTimers = [];
  function runCountdown(done) {
    countTimers.forEach(clearTimeout);
    countTimers = [];
    const big = document.getElementById('big');
    if (!big) { if (done) done(); return; }
    big.className = 'big';
    ['3', '2', '1', 'GO!'].forEach((s, i) => {
      countTimers.push(setTimeout(() => {
        big.textContent = s;
        big.classList.remove('show');
        void big.offsetWidth;
        big.classList.add('show');
      }, i * 560));
    });
    countTimers.push(setTimeout(() => big.classList.remove('show'), 4 * 560 + 350));
    /* GO! has been on screen for one beat — gameplay starts right here */
    if (done) countTimers.push(setTimeout(done, 3 * 560 + 420));
  }

  function fallbackToSynth(song, bpm, msg) {
    const from = Math.max(0, G.time);
    YT.stop();
    Mp3.pause();
    G.mode = 'synth';
    if (Sound.play(song, bpm, from)) { G.startPerf = perfNow() - from * 1000; toast(msg, 4200); }
    else toast('오디오 재생이 막혀 신스 비트로 전환했습니다', 3600);
  }

  /* --------------------------- opponents (AI) ---------------------------- */
  function aiQuality(r, t) {
    let A = r.skill;
    if (r.slowUntil > t) A *= 0.55;
    const pPerfect = clamp(A * 1.02 - 0.02, 0, 1);
    const rest = 1 - pPerfect;
    const roll = r.rng();
    if (roll < pPerfect) return 'perfect';
    if (roll < pPerfect + rest * 0.6) return 'great';
    if (roll < pPerfect + rest * 0.9) return 'good';
    return 'miss';
  }

  function aiAdvance(r, t) {
    while (r.cursor < G.notes.length && G.notes[r.cursor].t <= t) {
      const n = G.notes[r.cursor];
      r.cursor++;
      const jr = aiQuality(r, t);
      if (jr === 'miss') {
        r.combo = 0;
        r.accN++;
        continue;
      }
      r.combo++;
      if (r.combo > r.maxCombo) r.maxCombo = r.combo;
      const base = jr === 'perfect' ? 300 : jr === 'great' ? 200 : 100;
      const mult = 1 + Math.min(r.combo, 120) * 0.005;
      r.score += Math.round(base * mult * (DIFFS[G.diff] ? DIFFS[G.diff].score : 1));
      r.accW += jr === 'perfect' ? 1 : jr === 'great' ? 0.72 : 0.4;
      r.accN++;
      if (n.hold > 0) {
        const hq = aiQuality(r, t);
        if (hq !== 'miss') {
          r.score += Math.round(120 * mult * (DIFFS[G.diff] ? DIFFS[G.diff].score : 1));
          r.accW += hq === 'perfect' ? 1 : 0.6;
          r.accN++;
        }
      }
    }
  }

  function teamScore(team) {
    const round = G.round;
    if (!round) return 0;
    let s = team === 0 ? G.score : 0;
    round.mates.forEach((m) => { if (m.team === team) s += m.score; });
    round.rivals.forEach((r) => { if (r.team === team) s += r.score; });
    return s;
  }

  function playerRank() {
    const round = G.round;
    if (!round) return 1;
    const all = [{ s: G.score }].concat(round.mates, round.rivals);
    all.sort((a, b) => b.score - a.score);
    return all.findIndex((x) => x.s === G.score && !x.name) + 1;
  }

  /* ------------------------------ boss ---------------------------------- */
  function updateBossCalls(t) {
    const B = G.boss;
    if (!B || !B.data) return;
    const calls = B.data.calls;
    while (B.callIx < calls.length && calls[B.callIx].t <= t) {
      const c = calls[B.callIx++];
      B.callFlash[c.lane] = 1;
      G.flash[c.lane] = Math.max(G.flash[c.lane], 0.6);
      G.rings.push({ lane: c.lane, life: 0.28, max: 0.28, color: '#ff3b7f' });
      try { Sound.cue(c.lane, 1 + (c.cycle % 3) * 0.07); } catch (e) {}
    }
    /* v7.1: no turn banners or boss chatter during play. The call/response
       is read from the notes themselves; only the victory message shows. */
    const dt = G.dtLast || 0.016;
    for (let i = 0; i < 4; i++) B.callFlash[i] = Math.max(0, B.callFlash[i] - dt * 0.95);
  }

  function bossDamage(d) {
    const b = G.round && G.round.boss;
    if (!b || b.defeated || !d) return;
    const v7b = (window.__v7 && window.__v7.bossMul) ? window.__v7.bossMul() : 1;
    b.dmg += d * v7b;
    b.hp = Math.max(0, b.max - b.dmg);
    if (b.hp <= 0) {
      b.defeated = true;
      const big = document.getElementById('big');
      if (big) {
        big.className = 'big win';
        big.textContent = 'BOSS DOWN!';
        big.classList.remove('show');
        void big.offsetWidth;
        big.classList.add('show');
        clearTimeout(judgeTimer);
        setTimeout(() => big.classList.remove('show'), 1800);
      }
      G.fog = 0;
      G.speedMul = 1;
      G.shake = 0;
      const fv = document.getElementById('fogVeil');
      if (fv) fv.classList.remove('show');
      toast('보스를 쓰러뜨렸어요! ' + b.def.name, 4200);
      const bcEl = document.getElementById('bossCall');
      if (bcEl) { bcEl.textContent = '🏆 BOSS DOWN!'; bcEl.classList.add('show'); }
      /* HP 0 ends the battle early, as the brief asks */
      setTimeout(() => { if (G.active && !G.finished) finish(); }, 1600);
    }
    if (G.frame % 3 === 0) renderBossBar();
  }

  function bossAttack(type) {
    const b = G.round && G.round.boss;
    if (!b || b.defeated) return;
    const atk = document.getElementById('atkMsg');
    let t = type;
    if (t === 'mix') t = ['speed', 'fog', 'shake'][Math.floor(Math.random() * 3)];
    if (t === 'speed') {
      G.speedTarget = 1.5;
      setTimeout(() => { if (G.active && !G.finished && G.round && G.round.boss) G.speedTarget = 1; }, 4000);
      if (atk) atk.className = 'atk';
    } else if (t === 'fog') {
      G.fog = 1;
      const fv = document.getElementById('fogVeil');
      if (fv) fv.classList.add('show');
      setTimeout(() => {
        G.fog = 0;
        if (fv) fv.classList.remove('show');
      }, 4500);
      if (atk) atk.className = 'atk fog';
    } else {
      G.shake = 1;
      setTimeout(() => { G.shake = 0; }, 2600);
      if (atk) atk.className = 'atk shake';
    }
    if (atk) setTimeout(() => { atk.className = 'atk'; }, 2400);
  }

  function renderBossBar() {
    const bar = document.getElementById('bossBar');
    if (!bar) return;
    const b = G.round && G.round.boss;
    if (!b) { bar.classList.remove('show'); return; }
    bar.classList.add('show');
    const name = document.getElementById('bossName');
    const title = document.getElementById('bossTitle');
    const hp = document.getElementById('bossHp');
    const fill = document.getElementById('bossFill');
    if (name) name.textContent = b.def.name;
    if (title) title.textContent = b.def.title;
    const pct = clamp(b.hp / b.max, 0, 1);
    if (hp) hp.textContent = b.defeated ? 'DOWN' : Math.ceil(pct * 100) + '%';
    if (fill) { fill.style.width = (pct * 100).toFixed(1) + '%'; fill.classList.toggle('low', pct < 0.3); }
    const php = document.getElementById('bossPhp');
    if (php) {
      const p2 = clamp((b.playerHp === undefined ? 100 : b.playerHp) / 100, 0, 1);
      php.textContent = '내 HP ' + Math.round(p2 * 100) + '%';
      php.classList.toggle('low', p2 < 0.3);
    }
  }

  /* -------------------------- in-game panels ---------------------------- */
  function renderOppo() {
    const box = $('#oppo');
    if (!box) return;
    const round = G.round;
    box.innerHTML = '';
    if (!round || (!round.rivals.length && !round.mates.length)) {
      box.classList.add('hide');
      return;
    }
    box.classList.remove('hide');
    if (round.mode === 'coop') {
      const a = document.createElement('span');
      a.className = 'side me';
      a.innerHTML = '<i>나</i><b data-me="1">0</b>';
      const b2 = document.createElement('span');
      b2.className = 'side rv';
      const mate = round.mates[0];
      b2.innerHTML = '<i>' + (mate ? mate.name : '파트너') + '</i><b data-mate="1">0</b>';
      box.appendChild(a); box.appendChild(b2);
      const pos = document.createElement('span');
      pos.className = 'pos';
      pos.textContent = '합계 0';
      pos.dataset.pos = '1';
      box.appendChild(pos);
      return;
    }
    if (round.mode === 'team2' || round.mode === 'team4') {
      const a = document.createElement('span');
      a.className = 'side me';
      a.innerHTML = '<i>우리 팀</i><b data-team="0">0</b>';
      const b = document.createElement('span');
      b.className = 'side rv';
      b.innerHTML = '<i class="team b">상대 팀</i><b data-team="1">0</b>';
      box.appendChild(a); box.appendChild(b);
      const pos = document.createElement('span');
      pos.className = 'pos';
      pos.textContent = '1위';
      pos.dataset.pos = '1';
      box.appendChild(pos);
      return;
    }
    const me = document.createElement('span');
    me.className = 'side me';
    me.innerHTML = '<i>나</i><b data-me="1">0</b>';
    box.appendChild(me);
    round.rivals.forEach((r, i) => {
      const el = document.createElement('span');
      el.className = 'side rv';
      el.innerHTML = '<i>' + r.name + ' ' + Math.round(r.skill * 100) + '</i><b data-rival="' + i + '">0</b>';
      box.appendChild(el);
    });
    const pos = document.createElement('span');
    pos.className = 'pos';
    pos.textContent = '1위';
    pos.dataset.pos = '1';
    box.appendChild(pos);
  }

  function updateOppo() {
    const round = G.round;
    if (!round) return;
    const box = $('#oppo');
    if (!box || box.classList.contains('hide')) return;
    if (round.mode === 'coop') {
      const mate = round.mates[0];
      const me2 = box.querySelector('[data-me="1"]');
      const mt2 = box.querySelector('[data-mate="1"]');
      if (me2) me2.textContent = fmtNum(G.score);
      if (mt2) mt2.textContent = fmtNum(mate ? mate.score : 0);
      const pos = box.querySelector('[data-pos]');
      if (pos) pos.textContent = '합계 ' + fmtNum(G.score + (mate ? mate.score : 0));
      return;
    }
    if (round.mode === 'team2' || round.mode === 'team4') {
      const a = box.querySelector('[data-team="0"]');
      const b = box.querySelector('[data-team="1"]');
      if (a) a.textContent = fmtNum(teamScore(0));
      if (b) b.textContent = fmtNum(teamScore(1));
      const pos = box.querySelector('[data-pos]');
      if (pos) pos.textContent = teamScore(0) >= teamScore(1) ? '리드' : '열세';
      return;
    }
    const me = box.querySelector('[data-me="1"]');
    if (me) me.textContent = fmtNum(G.score);
    round.rivals.forEach((r, i) => {
      const el = box.querySelector('[data-rival="' + i + '"]');
      if (el) el.textContent = fmtNum(r.score);
    });
    const pos = box.querySelector('[data-pos]');
    if (pos) {
      const ahead = round.rivals.filter((r) => r.score > G.score).length;
      pos.textContent = (ahead + 1) + '위';
    }
  }

  function renderItemBar() {
    const bar = $('#itemBar');
    if (!bar) return;
    const round = G.round;
    bar.innerHTML = '';
    if (!round || !round.items) { bar.classList.remove('show'); return; }
    bar.classList.add('show');
    ITEMS.forEach((it) => {
      const n = (progress.items[it.id] || 0);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ibtn' + (n <= 0 ? ' none' : '');
      btn.dataset.item = it.id;
      const active = (it.id === 'fever' && G.item.feverUntil > G.time) ||
                     (it.id === 'slow' && G.item.slowUntil > G.time) ||
                     (it.id === 'shield' && G.item.shield > 0) ||
                     (it.id === 'auto' && G.item.auto > 0);
      if (active) btn.classList.add('on');
      btn.innerHTML = '<em>' + it.icon + '</em><span>' + it.name.replace(' ', '') + '</span><b>x' + n + '</b>';
      btn.addEventListener('click', () => useItem(it.id));
      bar.appendChild(btn);
    });
  }

  function useItem(id) {
    const round = G.round;
    if (!round || !round.items || !G.active || G.finished) return false;
    if ((progress.items[id] || 0) <= 0) { toast('상점에서 먼저 구매하세요'); return false; }
    progress.items[id]--;
    G.itemUsed = (G.itemUsed || 0) + 1;
    saveProgress();
    if (id === 'shield') { G.item.shield += 5; toast('미스 가드 · MISS 5회를 막아요'); }
    else if (id === 'fever') { G.item.feverUntil = G.time + 8; toast('피버 x2 · 8초간 점수 2배!'); }
    else if (id === 'auto') { G.item.auto += 10; toast('오토 퍼펙트 · 다음 10개 자동 PERFECT'); }
    else if (id === 'slow') {
      G.item.slowUntil = G.time + 10;
      round.rivals.forEach((r) => { r.slowUntil = G.time + 10; });
      toast('라이벌 방해 · 10초간 상대 점수 45% 감소');
    }
    renderItemBar();
    return true;
  }

  /* ------------------------------ loop ---------------------------------- */
  function loop(ts) {
    if (!G.active) { G.raf = 0; return; }
    G.raf = requestAnimationFrame(loop);
    const dt = G.lastFrame ? Math.min(0.06, (ts - G.lastFrame) / 1000) : 0.016;
    G.lastFrame = ts;
    G.dtLast = dt;
    G.frame++;

    if (!G.paused) {
      if (G.playStarted) {
        if (!G.audioStarted) {
          /* lead-in: the stage clock runs from -leadIn up to 0 on the wall clock */
          const lt = (perfNow() - G.startPerf) / 1000 - (G.leadIn || 0);
          if (lt >= 0) {
            G.audioStarted = true;
            G.time = 0;
            G.startPerf = perfNow();
            G.scrollT = undefined;
            startSongAudio(G.song);
            if (G.mode === 'mp3') scheduleMp3Fallback();
          } else {
            G.time = lt;
          }
        } else {
          const nt = songTime();
          /* a stale audio clock must never drag the playhead backwards */
          if (nt >= G.time - 0.35) G.time = nt;
        }
        update(dt);
      }
    }
    decay(dt);
    draw(dt);
  }

  function update(dt) {
    const t = G.time;
    const round = G.round;

    while (G.scan < G.notes.length && G.notes[G.scan].t < t - JUDGE.miss) {
      const n = G.notes[G.scan];
      if (!n.hit && n.state === 0) registerMiss(n.lane, 'MISS');
      G.scan++;
    }
    for (let i = 0; i < 4; i++) {
      const arr = G.laneNotes[i];
      while (G.cursor[i] < arr.length && arr[G.cursor[i]].t < t - JUDGE.miss) G.cursor[i]++;
    }

    /* holds: finish on time, break early, keep drawing until the tail passes */
    for (let lane = 0; lane < 4; lane++) {
      const hn = G.holdActive[lane];
      if (!hn) continue;
      const endT = hn.t + hn.hold;
      if (G.time >= endT) completeHold(lane, hn, laneHeld(lane));
      else if (!laneHeld(lane) && G.time < endT - HOLD_GRACE) completeHold(lane, hn, false);
    }

    /* auto-perfect item */
    if (G.item.auto > 0) {
      for (let lane = 0; lane < 4 && G.item.auto > 0; lane++) {
        const arr = G.laneNotes[lane];
        for (let i = G.cursor[lane]; i < arr.length; i++) {
          const n = arr[i];
          if (n.hit) continue;
          const d = n.t - t;
          if (d > 0.02) break;
          if (d > -0.12) {
            n.hit = true;
            applyJudgement('perfect', lane, 0);
            if (n.hold > 0) { n.state = 1; G.holdActive[lane] = n; }
            G.item.auto--;
          }
          break;
        }
      }
      if (G.item.auto <= 0) renderItemBar();
    }

    if (round && round.rivals.length) {
      round.rivals.forEach((r) => aiAdvance(r, t));
      round.mates.forEach((r) => aiAdvance(r, t));
    }

    if (round && round.boss && !round.boss.defeated && t > round.boss.nextAtk) {
      bossAttack(round.boss.def.atk);
      round.boss.nextAtk = t + round.boss.def.every;
    }

    updateLyric();
    if (G.boss) updateBossCalls(t);
    if (G.frame % 3 === 0) { updateHUD(); updateOppo(); }
    if (round && round.boss && G.frame % 4 === 0) renderBossBar();

    if (t > G.chart.end + 1.2) finish();
  }

  function updateLyric() {
    const box = document.getElementById('lyric');
    if (!box) return;
    if (G.note !== 'lyric' || !G.song.lyrics || !G.song.lyrics.length) {
      if (box.classList.contains('show')) box.classList.remove('show');
      return;
    }
    const lines = G.song.lyrics;
    let idx = -1;
    for (let i = 0; i < lines.length; i++) {
      /* v8.5: 가사는 그 줄의 첫 노트와 같은 시각에 바뀐다(채보를 가사 타임라인에서
         만들었으므로 지연 0). 예전의 0.2초 선행은 자막만 먼저 뜨게 했다. */
      if (lines[i][0] <= G.time + 0.001) idx = i; else break;
    }
    if (idx < 0) { box.classList.remove('show'); return; }
    if (idx !== G.lyricIdx) {
      G.lyricIdx = idx;
      box.innerHTML = '<b>가사</b>';
      box.appendChild(document.createTextNode(lines[idx][1]));
    }
    const age = G.time - lines[idx][0];
    const nextIn = idx + 1 < lines.length ? lines[idx + 1][0] - G.time : 99;
    box.classList.toggle('show', age < 7.5 && nextIn > -0.1);
  }

  function updateHUD() {
    const s = document.getElementById('hudScore');
    const a = document.getElementById('hudAcc');
    const p = document.getElementById('hudProg');
    if (s) s.textContent = fmtNum(G.score);
    if (a) a.textContent = accuracy().toFixed(1) + '%';
    if (p) {
      const prog = clamp((G.time - G.chart.start) / Math.max(1, G.chart.end - G.chart.start), 0, 1);
      p.style.width = (prog * 100).toFixed(1) + '%';
    }
  }

  function decay(dt) {
    for (let i = 0; i < 4; i++) {
      G.flash[i] = Math.max(0, G.flash[i] - dt * 2.6);
      if (!laneHeld(i)) G.pressed[i] = Math.max(0, G.pressed[i] - dt * 8);
    }
    if (G.speedTarget !== undefined && Math.abs((G.speedMul || 1) - G.speedTarget) > 0.002) {
      G.speedMul = (G.speedMul || 1) + (G.speedTarget - (G.speedMul || 1)) * (1 - Math.exp(-dt / 0.13));
    }
    if (G.renderSpeed !== settings.speed) {
      G.renderSpeed += (settings.speed - G.renderSpeed) * (1 - Math.exp(-dt / 0.12));
      if (Math.abs(G.renderSpeed - settings.speed) < 0.003) G.renderSpeed = settings.speed;
    }
    for (let i = G.rings.length - 1; i >= 0; i--) {
      G.rings[i].life -= dt;
      if (G.rings[i].life <= 0) G.rings.splice(i, 1);
    }
    for (let i = G.particles.length - 1; i >= 0; i--) {
      const p = G.particles[i];
      p.life -= dt;
      if (p.life <= 0) { G.particles.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vy += 420 * dt; p.vx *= 0.985;
    }
    for (let i = G.effects.length - 1; i >= 0; i--) {
      const e = G.effects[i];
      e.life -= dt;
      if (e.life <= 0) { G.effects.splice(i, 1); continue; }
      e.x += (e.vx || 0) * dt; e.y += (e.vy || 0) * dt;
      if (e.vy) e.vy += 200 * dt;
      e.rot += dt * 3;
    }
  }

  /* ------------------------------ render -------------------------------- */
  function draw(dt) {
    if (!ctx2d || !W || !G.song) return;
    const t = G.time;
    const skin = equippedSkin();
    const c1 = (skin || G.song).c1, c2 = (skin || G.song).c2;
    const lc = laneColors();
    ctx2d.clearRect(0, 0, W, H);
    ctx2d.save();
    if (G.shake > 0) {
      const s = G.shake * 4;
      ctx2d.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
    }

    /* v7.5: the opaque backdrop lives in CSS (.stage) so the centre-stage
       character can stand *behind* this canvas. The lanes, notes and judgement
       line stay 100% crisp because nothing is drawn above the canvas. */

    if (skin) {
      const sg = ctx2d.createRadialGradient(W / 2, receptorY, 20, W / 2, receptorY, H);
      sg.addColorStop(0, hexA(c1, 0.10));
      sg.addColorStop(1, hexA(c2, 0));
      ctx2d.fillStyle = sg;
      ctx2d.fillRect(0, 0, W, H);
    }

    /* 배경 어둡기 (게임 설정) — 노트는 그대로 밝게 남는다 */
    /* v7.4 theme backdrop (밤하늘 · 우주 · 바다 …) drawn under the notes */
    try { if (window.__v7 && window.__v7.paintStage) window.__v7.paintStage(ctx2d, W, H, t, receptorY); } catch (e) {}

    if (settings.dim > 0.01) {
      ctx2d.fillStyle = 'rgba(0,0,0,' + settings.dim.toFixed(2) + ')';
      ctx2d.fillRect(0, 0, W, H);
    }

    if (G.round && G.round.boss && !G.round.boss.defeated
        && !(window.__v7 && window.__v7.suppressCanvasBoss && window.__v7.suppressCanvasBoss())) {
      const b = G.round.boss.def;
      const bob = Math.sin(t * 1.7) * 6;
      const scale = clamp(W / 420, 0.7, 1.15);
      ctx2d.save();
      ctx2d.globalAlpha = 0.30 + 0.06 * Math.sin(t * 3);
      drawBoss(ctx2d, b.art, W / 2, H * 0.20 + bob, scale, t, b.color);
      ctx2d.restore();
    }

    const halo = ctx2d.createRadialGradient(W / 2, receptorY, 10, W / 2, receptorY, H * 0.9);
    halo.addColorStop(0, 'rgba(255,255,255,0.05)');
    halo.addColorStop(1, 'rgba(255,255,255,0)');
    ctx2d.fillStyle = halo;
    ctx2d.fillRect(0, 0, W, H);

    for (let i = 0; i < 4; i++) {
      const x = i * laneW;
      if (settings.laneGuide !== false) {
        ctx2d.fillStyle = i % 2 ? 'rgba(255,255,255,0.011)' : 'rgba(255,255,255,0.004)';
        ctx2d.fillRect(x, 0, laneW, receptorY);
        ctx2d.fillStyle = 'rgba(150,170,255,0.10)';
        ctx2d.fillRect(x, 0, 1, receptorY);
      }
    }
    if (settings.laneGuide !== false) {
      ctx2d.fillStyle = 'rgba(150,170,255,0.10)';
      ctx2d.fillRect(W - 1, 0, 1, receptorY);
    }

    for (let i = 0; i < 4; i++) {
      const a = G.flash[i];
      if (a <= 0.01) continue;
      const x = i * laneW;
      const g = ctx2d.createLinearGradient(0, receptorY - H * 0.5, 0, receptorY);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(1, hexA(lc[i], 0.20 * a));
      ctx2d.fillStyle = g;
      ctx2d.fillRect(x + 1, receptorY - H * 0.36, laneW - 2, H * 0.36);
    }

    /* 보스 콜 비트: 레인이 강하게 번쩍이고 판정선에 고스트 노트가 박힌다 */
    if (G.boss) {
      for (let i = 0; i < 4; i++) {
        const a = G.boss.callFlash[i];
        if (a <= 0.02) continue;
        const x = i * laneW;
        const g2 = ctx2d.createLinearGradient(0, 0, 0, receptorY);
        g2.addColorStop(0, hexA(lc[i], 0));
        g2.addColorStop(0.65, hexA(lc[i], 0.18 * a));
        g2.addColorStop(1, hexA(lc[i], 0.55 * a));
        ctx2d.fillStyle = g2;
        ctx2d.fillRect(x, 0, laneW, receptorY);
        ctx2d.save();
        ctx2d.globalAlpha = a;
        ctx2d.shadowColor = lc[i];
        ctx2d.shadowBlur = 26 * a;
        ctx2d.strokeStyle = '#fff';
        ctx2d.lineWidth = 2.4;
        const cx0 = x + laneW / 2;
        if (window.__v7 && window.__v7.drawBossCall) {
          try { window.__v7.drawBossCall(ctx2d, i, x, laneW, receptorY, a, G); } catch (e) {}
        }
        ctx2d.beginPath();
        ctx2d.arc(cx0, receptorY, laneW * 0.22 * (1.25 - a * 0.3), 0, Math.PI * 2);
        ctx2d.stroke();
        ctx2d.fillStyle = hexA(lc[i], 0.9 * a);
        ctx2d.beginPath();
        ctx2d.arc(cx0, receptorY, laneW * 0.15 * a + 4, 0, Math.PI * 2);
        ctx2d.fill();
        ctx2d.restore();
      }
    }

    const beat = 60 / (G.bpm || 120);
    const phase = ((t % beat) / beat + 1) % 1;
    const pulse = Math.pow(1 - phase, 3);
    ctx2d.save();
    ctx2d.globalAlpha = 0.16 + pulse * 0.18;
    const lineG = ctx2d.createLinearGradient(0, 0, W, 0);
    lineG.addColorStop(0, 'rgba(255,255,255,0)');
    lineG.addColorStop(0.5, 'rgba(255,255,255,0.85)');
    lineG.addColorStop(1, 'rgba(255,255,255,0)');
    ctx2d.fillStyle = lineG;
    ctx2d.fillRect(0, receptorY - 1, W, 2);
    ctx2d.restore();

    const speed = (G.renderSpeed || 1) * (G.speedMul || 1);
    const fallTime = 1.55 / speed;
    const pxPerSec = receptorY / fallTime;
    /* v5 boss-surge fix: every note rides one monotonic scroll distance. A
       speed surge only changes how fast that distance grows, so a note can
       never be re-projected upward when the multiplier jumps. */
    G.pxPerSec = pxPerSec;
    /* advance by the SONG clock, not the wall clock: the audio buffer starts a
       little late, and notes must stay tied to the music, not to frame time */
    if (G.scrollT === undefined || t < G.scrollT - 0.25) G.scrollT = t;
    G.scrollDist = (G.scrollDist || 0) + Math.max(0, t - G.scrollT) * pxPerSec;
    G.scrollT = t;

    G.drawnNotes = 0;
    if (G.playStarted && G.boss && G.boss.data && G.boss.data.calls) {
      const calls = G.boss.data.calls;
      const bw = laneW * 0.62 * (settings.noteSize || 1);
      const bh = 20;
      for (let i = 0; i < calls.length; i++) {
        const c = calls[i];
        const cdt = c.t - t;
        if (cdt > fallTime + 0.2) continue;
        if (cdt < -0.06) continue;
        const cy = noteY(c, t, pxPerSec);
        if (cy < -60 || cy > receptorY + 14) continue;
        const cx = c.lane * laneW + laneW * 0.5;
        ctx2d.save();
        ctx2d.globalAlpha = clamp((cy + 40) / 110, 0.2, 0.95);
        ctx2d.shadowColor = '#ff3b7f';
        ctx2d.shadowBlur = 14;
        const bg = ctx2d.createLinearGradient(cx - bw / 2, cy - bh / 2, cx + bw / 2, cy + bh / 2);
        bg.addColorStop(0, '#ff3b7f');
        bg.addColorStop(1, '#ffb86b');
        ctx2d.fillStyle = bg;
        rr(ctx2d, cx - bw / 2, cy - bh / 2, bw, bh, bh / 2);
        ctx2d.fill();
        ctx2d.lineWidth = 2;
        ctx2d.strokeStyle = '#ffffff';
        ctx2d.stroke();
        ctx2d.restore();
      }
    }

    G.holdDraws = 0;
    for (let i = 0; G.playStarted && i < G.notes.length; i++) {
      const n = G.notes[i];
      if (n.state === 3 || n.state === 4) continue;
      const dt2 = n.t - t;
      if (dt2 > fallTime + 0.2) continue;
      /* the v3 bug: this used n.t only, so a held long note was dropped
         0.28 s after its head passed the receptor — the body vanished while
         the player was still holding. Keep it while the tail is on screen. */
      const tail = n.t + (n.hold || 0);
      if (tail < t - 0.35) continue;
      G.drawnNotes++;
      drawNote(n, t, pxPerSec);
    }

    for (let i = 0; i < 4; i++) drawReceptor(i, pulse);

    for (let i = 0; i < G.rings.length; i++) {
      const rg = G.rings[i];
      const p = 1 - rg.life / rg.max;
      const cx = laneW * (rg.lane + 0.5);
      const w = laneW * 0.74 * (1 + p * 0.55) + 8 * p;
      const h = 15 + p * 26;
      ctx2d.save();
      ctx2d.globalAlpha = (1 - p) * 0.85;
      ctx2d.strokeStyle = rg.color;
      ctx2d.lineWidth = 2.2 * (1 - p) + 0.6;
      ctx2d.shadowColor = rg.color;
      ctx2d.shadowBlur = 14 * (1 - p);
      notePath(ctx2d, PAD_ART.shape || 'pill', cx, receptorY, w, h, 0);
      ctx2d.stroke();
      ctx2d.restore();
    }

    for (let i = 0; i < G.particles.length; i++) {
      const p = G.particles[i];
      const a = clamp(p.life / p.max, 0, 1);
      ctx2d.globalAlpha = a;
      ctx2d.fillStyle = p.color;
      ctx2d.beginPath();
      ctx2d.arc(p.x, p.y, p.size * (0.5 + a), 0, Math.PI * 2);
      ctx2d.fill();
    }
    ctx2d.globalAlpha = 1;

    drawEffects();

    const cg = ctx2d.createLinearGradient(0, receptorY - 34, 0, receptorY + 34);
    cg.addColorStop(0, hexA(c1, 0));
    cg.addColorStop(0.5, hexA(c2, 0.12));
    cg.addColorStop(1, hexA(c1, 0));
    ctx2d.fillStyle = cg;
    ctx2d.fillRect(0, receptorY - 34, W, 68);
    ctx2d.restore();
  }

  function drawEffects() {
    for (let i = 0; i < G.effects.length; i++) {
      const e = G.effects[i];
      const p = 1 - e.life / e.max;
      ctx2d.save();
      ctx2d.globalAlpha = clamp(1 - p, 0, 1);
      if (e.v7 && window.__v7 && window.__v7.drawEffect) {
        try { window.__v7.drawEffect(ctx2d, e, p); } catch (err) {}
        ctx2d.restore();
        continue;
      }
      if (e.type === 'spark') {
        ctx2d.strokeStyle = e.c1;
        ctx2d.lineWidth = 2;
        ctx2d.shadowColor = e.c1; ctx2d.shadowBlur = 12;
        ctx2d.beginPath();
        ctx2d.moveTo(e.x, e.y);
        ctx2d.lineTo(e.x - e.vx * 0.05, e.y - e.vy * 0.05);
        ctx2d.stroke();
      } else if (e.type === 'star') {
        ctx2d.fillStyle = p < 0.5 ? e.c1 : e.c2;
        ctx2d.shadowColor = e.c2; ctx2d.shadowBlur = 10;
        star(e.x, e.y, e.size * (1 - p * 0.4), 5, e.rot);
        ctx2d.fill();
      } else if (e.type === 'prism' && e.size > 6) {
        ctx2d.strokeStyle = e.c1; ctx2d.lineWidth = 2.4;
        ctx2d.globalAlpha = (1 - p) * 0.7;
        ctx2d.beginPath();
        ctx2d.arc(e.x, e.y, 8 + p * 70, 0, Math.PI * 2);
        ctx2d.stroke();
      } else if (e.type === 'glitch') {
        ctx2d.fillStyle = p < 0.5 ? e.c1 : e.c2;
        ctx2d.globalAlpha = (1 - p) * 0.8;
        ctx2d.fillRect(e.x - e.size, e.y, e.size * 2 + p * 8, 3);
      } else if (e.type === 'cosmic' && e.size > 6) {
        ctx2d.strokeStyle = e.c2; ctx2d.lineWidth = 2;
        ctx2d.globalAlpha = (1 - p) * 0.8;
        ctx2d.beginPath();
        ctx2d.ellipse(e.x, e.y, 10 + p * 60, 4 + p * 26, e.rot, 0, Math.PI * 2);
        ctx2d.stroke();
      } else {
        ctx2d.fillStyle = e.c1;
        ctx2d.beginPath();
        ctx2d.arc(e.x, e.y, e.size * 0.6, 0, Math.PI * 2);
        ctx2d.fill();
      }
      ctx2d.restore();
    }
    ctx2d.globalAlpha = 1;
  }

  function star(x, y, r, n, rot) {
    ctx2d.beginPath();
    for (let i = 0; i < n * 2; i++) {
      const a = rot + (i * Math.PI) / n;
      const rr2 = i % 2 ? r * 0.44 : r;
      const px = x + Math.cos(a) * rr2, py = y + Math.sin(a) * rr2;
      if (i === 0) ctx2d.moveTo(px, py); else ctx2d.lineTo(px, py);
    }
    ctx2d.closePath();
  }

  function drawReceptor(i, pulse) {
    const lc = laneColors();
    const cx = laneW * (i + 0.5);
    const w = laneW * 0.74, h = 15;
    const press = G.pressed[i] ? 1 : 0;
    /* v7.6: the judgement marker wears the same silhouette as the notes and
       the pads below it — no pill outline under a star note. */
    const sk = PAD_ART.skin;
    const shape = PAD_ART.shape || 'pill';
    const col = sk ? sk.c1 : lc[i];
    ctx2d.save();
    ctx2d.shadowColor = col;
    ctx2d.shadowBlur = 12 + pulse * 10 + press * 22;
    ctx2d.strokeStyle = col;
    ctx2d.lineWidth = 1.8;
    ctx2d.globalAlpha = 0.5 + press * 0.5;
    notePath(ctx2d, shape, cx, receptorY, w, h, 0);
    ctx2d.stroke();
    ctx2d.globalAlpha = 0.10 + press * 0.35;
    ctx2d.fillStyle = col;
    ctx2d.fill();
    ctx2d.restore();
  }

  /* Screen Y of a note: distance stamped once, then measured against the
     monotonic scroll distance. Strictly non-decreasing while G.scrollDist grows. */
  function noteDist(n, t, pps) {
    if (n.dist === undefined) {
      n.dist = (G.scrollDist || 0) + (n.t - t) * pps;
    }
    return n.dist;
  }

  function noteY(n, t, pxPerSec) {
    const pps = pxPerSec || G.pxPerSec || (receptorY / (1.55 / ((G.renderSpeed || 1) * (G.speedMul || 1))));
    const dist = noteDist(n, t, pps);
    let y = receptorY - (dist - (G.scrollDist || 0));
    if (n.y !== undefined && y < n.y) y = n.y;
    n.y = y;
    return y;
  }

  /* Geometry of a long note at time t, shared by the renderer and the tests. */
  function holdGeom(n, t, pxPerSec) {
    const pps = pxPerSec || (receptorY / (1.55 / ((G.renderSpeed || 1) * (G.speedMul || 1))));
    const yHead = noteY(n, t, pps);
    const yTail = yHead - Math.max(0, (n.hold || 0)) * pps;
    if (n.state === 1) {
      /* held: the body runs from the trailing tail down to the judgement line */
      const top = Math.min(receptorY, yTail);
      const bot = Math.max(receptorY, yTail);
      return { yHead: yHead, yTail: yTail, top: top, bot: bot,
               visible: yTail < receptorY + 2 && (t < n.t + n.hold) };
    }
    return { yHead: yHead, yTail: yTail, top: Math.min(yHead, yTail), bot: Math.max(yHead, yTail),
             visible: Math.max(yHead, yTail) > -20 && Math.min(yHead, yTail) < receptorY + 18 };
  }

  function equippedNoteSkin() { return noteSkinById(progress.noteSkinEq) || null; }

  /* ---------------- v7.6 · the touch pads wear the active note shape -------
     The four bottom pads are the player's hands, so they show the very shape
     that is falling: the same notePath() silhouette, the same skin gradient
     and glow, drawn into a small canvas inside each pad. A boss stage or a
     character note skin therefore changes the pads too, and the pads' accent
     colour follows the skin through --sk1/--sk2. */
  const PAD_ART = { shape: '', skin: null };
  function activeNoteSkin() {
    try {
      if (window.__v7 && window.__v7.noteSkinFor) {
        const s2 = window.__v7.noteSkinFor(G);
        if (s2) return s2;
      }
    } catch (e) {}
    return equippedNoteSkin();
  }
  function paintPadShapes() {
    const wrap = document.getElementById('pads');
    if (!wrap) return null;
    const pads = wrap.querySelectorAll('.pad');
    if (!pads.length) return null;
    const sk = activeNoteSkin();
    const shape = sk ? sk.shape : 'pill';
    const laneC = laneColors();
    PAD_ART.shape = shape;
    PAD_ART.skin = sk;
    wrap.dataset.shape = shape;
    if (sk) {
      wrap.style.setProperty('--sk1', sk.c1);
      wrap.style.setProperty('--sk2', sk.c2);
    } else {
      wrap.style.removeProperty('--sk1');
      wrap.style.removeProperty('--sk2');
    }
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    Array.prototype.forEach.call(pads, (pad, lane) => {
      const r = pad.getBoundingClientRect();
      const cw = Math.round(clamp(r.width - 14, 26, 84));
      const ch = Math.round(clamp(r.height - 16, 18, 38));
      if (!r.width || !r.height) return;
      let cvEl = pad.querySelector('canvas.pad-shape');
      if (!cvEl) {
        cvEl = document.createElement('canvas');
        cvEl.className = 'pad-shape';
        cvEl.setAttribute('aria-hidden', 'true');
        pad.insertBefore(cvEl, pad.firstChild);
      }
      cvEl.style.width = cw + 'px';
      cvEl.style.height = ch + 'px';
      cvEl.width = Math.round(cw * dpr);
      cvEl.height = Math.round(ch * dpr);
      const c = cvEl.getContext('2d');
      if (!c) return;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, cw, ch);
      const c1 = sk ? sk.c1 : laneC[lane];
      const c2 = sk ? sk.c2 : shiftColor(laneC[lane], -0.18);
      const g = c.createLinearGradient(0, 0, cw, ch);
      g.addColorStop(0, c1); g.addColorStop(0.55, c2); g.addColorStop(1, c1);
      c.save();
      c.globalAlpha = 0.38;
      c.shadowColor = c1;
      c.shadowBlur = 12;
      c.fillStyle = g;
      notePath(c, shape, cw / 2, ch / 2, cw, ch, 0);
      c.fill();
      c.restore();
      c.save();
      c.globalAlpha = 0.85;
      c.strokeStyle = 'rgba(255,255,255,.6)';
      c.lineWidth = 1.2;
      notePath(c, shape, cw / 2, ch / 2, cw, ch, 0);
      c.stroke();
      c.restore();
      pad.dataset.shape = shape;
    });
    return { shape: shape, skin: sk ? sk.id : null };
  }

  function drawNote(n, t, pxPerSec) {
    const lc = laneColors();
    const ns = (window.__v7 && window.__v7.noteSkinFor ? (window.__v7.noteSkinFor(G) || equippedNoteSkin()) : equippedNoteSkin());
    const sizeMul = settings.noteSize || 1;
    const w = laneW * 0.66 * sizeMul;
    const h = (laneW > 70 ? 22 : 20) * (0.82 + 0.18 * sizeMul);
    const x = n.lane * laneW + (laneW - w) / 2;
    const y = noteY(n, t, pxPerSec);
    const cx = x + w / 2;
    const color = lc[n.lane];
    const fill1 = ns ? ns.c1 : color;
    const fill2 = ns ? ns.c2 : shiftColor(color, -0.18);
    const glow = ns ? ns.glow : 14;
    const shape = ns ? ns.shape : 'pill';

    if (n.hold > 0) {
      const gm = holdGeom(n, t, pxPerSec);
      const top = gm.top, bot = gm.bot;
      if (bot > -40 && top < H + 40 && bot - top > 0.5) {
        const bx = x + w * 0.26, bw = w * 0.48;
        if (n.state === 1) G.holdDraws++;
        ctx2d.globalAlpha = n.state === 1 ? 0.55 : 0.34;
        const hg = ctx2d.createLinearGradient(0, top, 0, bot);
        hg.addColorStop(0, hexA(fill2, 0.9));
        hg.addColorStop(1, hexA(fill1, 0.75));
        ctx2d.fillStyle = hg;
        rr(ctx2d, bx, top, bw, Math.max(2, bot - top), bw * 0.2);
        ctx2d.fill();
        ctx2d.globalAlpha = 1;
        ctx2d.strokeStyle = hexA(color, 0.65);
        ctx2d.lineWidth = 1.5;
        rr(ctx2d, bx, top, bw, Math.max(2, bot - top), bw * 0.2);
        ctx2d.stroke();
        if (n.state === 1) {
          /* glowing tail cap at the top end of the held body */
          ctx2d.save();
          ctx2d.globalAlpha = 0.9;
          ctx2d.fillStyle = '#fff';
          rr(ctx2d, bx, top + 2, bw, 4, 2);
          ctx2d.fill();
          ctx2d.restore();
        }
      }
    }

    if (y < -60 || y > receptorY + 18) return;

    const near = y > receptorY * 0.35;
    const alpha = clamp((y + 40) / 110, 0.15, 1);
    const rot = (shape === 'prism' || shape === 'star' || shape === 'rune') ? t * 0.9 + (n.id || 0) : 0;
    ctx2d.save();
    ctx2d.globalAlpha = alpha;
    if (near) { ctx2d.shadowColor = fill1; ctx2d.shadowBlur = glow; }
    const grad = ctx2d.createLinearGradient(cx - w / 2, y - h / 2, cx + w / 2, y + h / 2);
    grad.addColorStop(0, fill1);
    grad.addColorStop(0.55, fill2);
    grad.addColorStop(1, fill1);
    ctx2d.fillStyle = grad;
    notePath(ctx2d, shape, cx, y, w, h, rot);
    ctx2d.fill();
    ctx2d.lineWidth = shape === 'pixel' ? 1.2 : 1.6;
    ctx2d.strokeStyle = hexA(color, 0.75);
    ctx2d.stroke();
    if (shape === 'ring' || shape === 'plasma') {
      ctx2d.globalAlpha = alpha * 0.75;
      ctx2d.strokeStyle = 'rgba(255,255,255,.7)';
      ctx2d.lineWidth = 1.2;
      ctx2d.beginPath();
      ctx2d.ellipse(cx, y, w * 0.22, h * 0.34, rot, 0, Math.PI * 2);
      ctx2d.stroke();
    }
    if (shape === 'pill' || shape === 'slim') {
      ctx2d.globalAlpha = alpha * 0.8;
      ctx2d.fillStyle = 'rgba(255,255,255,0.9)';
      rr(ctx2d, x + 5, y - h / 2 + 3.5, w - 10, 2, 1);
      ctx2d.fill();
    }
    ctx2d.restore();
  }

  /* Note silhouettes. Every one is a closed path the caller fills. */
  function notePath(c, shape, cx, cy, w, h, rot) {
    /* never hand the canvas a negative radius (a transient 0-size lane or a
       scaled-down note skin used to reach Math.min(hw, hh) < 0) */
    w = Math.max(0.5, w || 0); h = Math.max(0.5, h || 0);
    const hw = w / 2, hh = h / 2;
    c.beginPath();
    if (shape === 'pill') { rr(c, cx - hw, cy - hh, w, h, hh); return; }
    if (shape === 'slim') { rr(c, cx - hw, cy - hh * 0.52, w, h * 0.52, 3); return; }
    if (shape === 'orb') { c.ellipse(cx, cy, hw, hh * 0.96, 0, 0, Math.PI * 2); return; }
    if (shape === 'cube') {
      c.moveTo(cx - hw, cy - hh * 0.55); c.lineTo(cx - hw * 0.4, cy - hh); c.lineTo(cx + hw, cy - hh * 0.55);
      c.lineTo(cx + hw * 0.4, cy - hh * 0.05); c.closePath(); return;
    }
    if (shape === 'bolt') {
      c.moveTo(cx - hw * 0.1, cy - hh); c.lineTo(cx + hw, cy - hh * 0.45); c.lineTo(cx + hw * 0.15, cy - hh * 0.02);
      c.lineTo(cx + hw * 0.55, cy + hh); c.lineTo(cx - hw, cy + hh * 0.3); c.lineTo(cx - hw * 0.15, cy - hh * 0.12);
      c.closePath(); return;
    }
    if (shape === 'pick') {
      c.moveTo(cx - hw, cy - hh * 0.5); c.quadraticCurveTo(cx, cy - hh * 1.15, cx + hw, cy - hh * 0.5);
      c.quadraticCurveTo(cx + hw * 0.2, cy + hh * 0.6, cx, cy + hh);
      c.quadraticCurveTo(cx - hw * 0.2, cy + hh * 0.6, cx - hw, cy - hh * 0.5); c.closePath(); return;
    }
    if (shape === 'flame') {
      c.moveTo(cx, cy - hh); c.bezierCurveTo(cx + hw, cy - hh * 0.4, cx + hw * 0.75, cy + hh * 0.4, cx + hw * 0.1, cy + hh);
      c.lineTo(cx - hw * 0.15, cy + hh * 0.45); c.bezierCurveTo(cx - hw * 0.9, cy + hh * 0.2, cx - hw * 0.7, cy - hh * 0.6, cx, cy - hh);
      c.closePath(); return;
    }
    if (shape === 'petal') {
      c.moveTo(cx - hw, cy);
      c.bezierCurveTo(cx - hw * 0.4, cy - hh * 1.1, cx + hw * 0.4, cy - hh * 1.1, cx + hw, cy);
      c.bezierCurveTo(cx + hw * 0.4, cy + hh * 1.1, cx - hw * 0.4, cy + hh * 1.1, cx - hw, cy);
      c.closePath(); return;
    }
    if (shape === 'ring') { c.arc(cx, cy, Math.min(hw, hh * 1.15), 0, Math.PI * 2); return; }
    if (shape === 'star') {
      for (let i = 0; i < 10; i++) {
        const a = rot + (i * Math.PI) / 5 - Math.PI / 2;
        const r = i % 2 ? Math.min(hw, hh) * 0.5 : Math.min(hw * 1.1, hh);
        const px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r;
        if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
      }
      c.closePath(); return;
    }
    if (shape === 'prism') {
      c.moveTo(cx + Math.cos(rot - Math.PI / 2) * hh, cy + Math.sin(rot - Math.PI / 2) * hh);
      c.lineTo(cx + Math.cos(rot + Math.PI * 0.66) * hh, cy + Math.sin(rot + Math.PI * 0.66) * hh);
      c.lineTo(cx + Math.cos(rot + Math.PI * 1.66) * hh, cy + Math.sin(rot + Math.PI * 1.66) * hh);
      c.closePath(); return;
    }
    if (shape === 'pixel') {
      const u = w / 8, v = h / 4;
      const pts = [[-4, -2], [-2, -2], [-2, -1], [4, -1], [4, 1], [2, 1], [2, 2], [-4, 2]];
      pts.forEach((p, i) => { const px = cx + p[0] * u, py = cy + p[1] * v; if (i === 0) c.moveTo(px, py); else c.lineTo(px, py); });
      c.closePath(); return;
    }
    if (shape === 'rune') {
      c.moveTo(cx, cy - hh); c.lineTo(cx + hw, cy - hh * 0.1); c.lineTo(cx + hw * 0.45, cy + hh);
      c.lineTo(cx - hw * 0.45, cy + hh); c.lineTo(cx - hw, cy - hh * 0.1); c.closePath(); return;
    }
    if (shape === 'heart') {
      c.moveTo(cx, cy + hh);
      c.bezierCurveTo(cx - hw * 1.25, cy - hh * 0.1, cx - hw * 0.65, cy - hh * 1.15, cx, cy - hh * 0.35);
      c.bezierCurveTo(cx + hw * 0.65, cy - hh * 1.15, cx + hw * 1.25, cy - hh * 0.1, cx, cy + hh);
      c.closePath(); return;
    }
    if (shape === 'skull') {
      c.arc(cx, cy - hh * 0.2, Math.min(hw, hh) * 0.95, 0, Math.PI * 2); return;
    }
    if (shape === 'crown') {
      const n = 5;
      c.moveTo(cx - hw, cy + hh * 0.7);
      for (let i = 0; i < n; i++) {
        const x0 = cx - hw + (i * 2 * hw) / n;
        c.lineTo(x0 + hw / n, cy - hh);
        c.lineTo(x0 + (2 * hw) / n, cy + hh * 0.1);
      }
      c.lineTo(cx + hw, cy + hh * 0.7);
      c.closePath(); return;
    }
    if (shape === 'plasma') {
      c.arc(cx, cy, Math.min(hw, hh), 0, Math.PI * 2); return;
    }
    if (window.__v7 && window.__v7.notePath && window.__v7.notePath(c, shape, cx, cy, w, h, rot)) return;
    rr(c, cx - hw, cy - hh, w, h, hh);
  }

  /* Small preview of a note skin, used by the gacha screen. */
  function paintSkinPreview(cvEl, skinId) {
    if (!cvEl || !cvEl.getContext) return;
    const c = cvEl.getContext('2d');
    const d = window.devicePixelRatio || 1;
    const W2 = cvEl.width / d, H2 = cvEl.height / d;
    c.setTransform(d, 0, 0, d, 0, 0);
    c.clearRect(0, 0, W2, H2);
    const sk = noteSkinById(skinId) || noteSkinById('std_pill');
    const w = W2 * 0.62, h = H2 * 0.44;
    const cx = W2 / 2, cy = H2 / 2;
    const g = c.createLinearGradient(cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2);
    g.addColorStop(0, sk.c1); g.addColorStop(0.55, sk.c2); g.addColorStop(1, sk.c1);
    c.save();
    c.shadowColor = sk.c1; c.shadowBlur = 16;
    c.fillStyle = g;
    notePath(c, sk.shape, cx, cy, w, h, 0.3);
    c.fill();
    c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = 1.2; c.stroke();
    c.restore();
  }

  /* ----------------------------- boss art ------------------------------- */
  /* Procedural characters: every stage has its own silhouette. */
  function drawBoss(c, art, x, y, s, t, color) {
    const tt = t || 0;
    c.save();
    c.translate(x, y);
    c.scale(s, s);
    c.lineWidth = 2;
    c.shadowColor = color;
    c.shadowBlur = 18;
    const body = hexA(color, 0.85);
    const dark = hexA(color, 0.28);
    c.strokeStyle = body;
    c.fillStyle = dark;

    if (art === 'slime') {
      const wob = Math.sin(tt * 2.2) * 4;
      c.beginPath();
      c.moveTo(-46, 26 + wob);
      c.bezierCurveTo(-52, -10, -22, -40, 0, -38 - wob);
      c.bezierCurveTo(24, -42, 52, -8, 46, 26 + wob);
      c.quadraticCurveTo(0, 40 + wob, -46, 26 + wob);
      c.fill(); c.stroke();
      c.fillStyle = '#fff';
      c.beginPath(); c.arc(-15, -6, 6, 0, Math.PI * 2); c.arc(15, -6, 6, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#0a0c16';
      c.beginPath(); c.arc(-15 + Math.sin(tt) * 2, -6, 2.6, 0, Math.PI * 2); c.arc(15 + Math.sin(tt) * 2, -6, 2.6, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.arc(0, 8, 9, 0.2, Math.PI - 0.2); c.stroke();
    } else if (art === 'wyvern') {
      const flap = Math.sin(tt * 2.6) * 10;
      c.beginPath();
      c.moveTo(-8, -4); c.lineTo(-58, -26 - flap); c.lineTo(-44, 6); c.lineTo(-54, 24); c.lineTo(-10, 12);
      c.moveTo(8, -4); c.lineTo(58, -26 - flap); c.lineTo(44, 6); c.lineTo(54, 24); c.lineTo(10, 12);
      c.fill(); c.stroke();
      c.beginPath(); c.ellipse(0, 4, 14, 30, 0, 0, Math.PI * 2); c.fill(); c.stroke();
      c.beginPath(); c.moveTo(0, -24); c.lineTo(-10, -44); c.lineTo(0, -38); c.lineTo(10, -46); c.lineTo(6, -24);
      c.fill(); c.stroke();
      c.fillStyle = '#fff';
      c.beginPath(); c.arc(-5, -30, 2.6, 0, Math.PI * 2); c.arc(5, -30, 2.6, 0, Math.PI * 2); c.fill();
    } else if (art === 'hound') {
      c.beginPath();
      c.moveTo(-34, -18); c.lineTo(-46, -44); c.lineTo(-20, -28); c.lineTo(20, -28); c.lineTo(46, -44); c.lineTo(34, -18);
      c.lineTo(30, 10); c.lineTo(10, 34); c.lineTo(-10, 34); c.lineTo(-30, 10); c.closePath();
      c.fill(); c.stroke();
      c.fillStyle = '#ff3b5c';
      c.beginPath(); c.moveTo(-18, -8); c.lineTo(-4, 0); c.lineTo(-18, 6); c.closePath();
      c.moveTo(18, -8); c.lineTo(4, 0); c.lineTo(18, 6); c.closePath(); c.fill();
      c.strokeStyle = hexA(color, 0.9);
      for (let i = -12; i <= 12; i += 8) { c.beginPath(); c.moveTo(i, 18); c.lineTo(i + 4, 26); c.stroke(); }
    } else if (art === 'shade') {
      c.beginPath();
      c.moveTo(0, -46); c.lineTo(26, -24); c.lineTo(20, 10); c.lineTo(34, 40); c.lineTo(0, 26); c.lineTo(-34, 40);
      c.lineTo(-20, 10); c.lineTo(-26, -24); c.closePath();
      c.fill(); c.stroke();
      c.strokeStyle = '#fff';
      c.beginPath(); c.moveTo(0, -46); c.lineTo(0, 26); c.stroke();
      c.fillStyle = '#fff';
      c.beginPath(); c.ellipse(-12, -16, 5, 8, 0.2, 0, Math.PI * 2); c.fill();
      c.globalAlpha = 0.7;
      c.beginPath(); c.ellipse(12, -16, 5, 8, -0.2, 0, Math.PI * 2); c.fill();
      c.globalAlpha = 1;
    } else if (art === 'reaper') {
      c.beginPath();
      c.moveTo(0, -50); c.bezierCurveTo(30, -40, 30, -4, 18, 34); c.lineTo(-18, 34); c.bezierCurveTo(-30, -4, -30, -40, 0, -50);
      c.fill(); c.stroke();
      c.fillStyle = '#05060c';
      c.beginPath(); c.ellipse(0, -18, 18, 22, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = color;
      c.beginPath(); c.arc(-7, -20, 3.4, 0, Math.PI * 2); c.arc(7, -20, 3.4, 0, Math.PI * 2); c.fill();
      c.strokeStyle = hexA(color, 0.9);
      c.lineWidth = 3;
      c.beginPath(); c.arc(38, -6, 34, Math.PI * 1.12, Math.PI * 1.92); c.stroke();
      c.beginPath(); c.moveTo(44, 40); c.lineTo(44, -22); c.stroke();
    } else if (art === 'comet') {
      for (let i = 0; i < 4; i++) {
        c.globalAlpha = 0.16 * (4 - i);
        c.beginPath(); c.arc(-i * 16 + Math.sin(tt * 2 + i) * 4, i * 6, 26 - i * 3, 0, Math.PI * 2); c.fill();
      }
      c.globalAlpha = 1;
      c.beginPath(); c.arc(8, -6, 26, 0, Math.PI * 2); c.fill(); c.stroke();
      c.fillStyle = '#fff';
      c.beginPath(); c.arc(0, -14, 4, 0, Math.PI * 2); c.arc(16, -10, 4, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#ffd93d';
      c.beginPath(); c.arc(8, 4, 8, 0.2, Math.PI - 0.2); c.stroke();
    } else if (art === 'core') {
      c.fillStyle = 'rgba(0,0,0,0.85)';
      c.beginPath(); c.arc(0, 0, 30, 0, Math.PI * 2); c.fill();
      c.strokeStyle = body;
      for (let i = 0; i < 3; i++) {
        c.save();
        c.rotate(tt * (0.6 + i * 0.3) + i);
        c.beginPath(); c.ellipse(0, 0, 52 - i * 8, 16 + i * 4, 0.4, 0, Math.PI * 2); c.stroke();
        c.restore();
      }
      c.fillStyle = color;
      c.beginPath(); c.arc(0, 0, 8 + Math.sin(tt * 3) * 2, 0, Math.PI * 2); c.fill();
    } else if (art === 'queen') {
      c.beginPath();
      c.moveTo(-30, -22); c.lineTo(-30, -44); c.lineTo(-14, -32); c.lineTo(0, -50); c.lineTo(14, -32); c.lineTo(30, -44); c.lineTo(30, -22);
      c.closePath(); c.fill(); c.stroke();
      c.beginPath(); c.moveTo(0, -20); c.lineTo(22, 4); c.lineTo(0, 36); c.lineTo(-22, 4); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = '#fff';
      c.beginPath(); c.arc(-7, -2, 3.4, 0, Math.PI * 2); c.arc(7, -2, 3.4, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#fff';
      c.beginPath(); c.moveTo(-8, 16); c.quadraticCurveTo(0, 22, 8, 16); c.stroke();
    } else if (art === 'skull') {
      c.beginPath(); c.arc(0, -8, 30, 0, Math.PI * 2); c.fill(); c.stroke();
      c.beginPath(); c.moveTo(-16, 16); c.lineTo(-12, 34); c.lineTo(12, 34); c.lineTo(16, 16); c.closePath(); c.fill(); c.stroke();
      c.strokeStyle = '#00e5ff';
      c.lineWidth = 3;
      c.beginPath(); c.moveTo(-14, -14); c.lineTo(-4, -4); c.moveTo(-4, -14); c.lineTo(-14, -4); c.stroke();
      c.beginPath(); c.moveTo(14, -14); c.lineTo(4, -4); c.moveTo(4, -14); c.lineTo(14, -4); c.stroke();
      c.beginPath(); c.moveTo(0, 2); c.lineTo(-4, 10); c.lineTo(4, 10); c.closePath(); c.fillStyle = '#00e5ff'; c.fill();
    } else {
      /* final prism */
      const spin = tt * 0.8;
      c.save();
      c.rotate(spin);
      c.beginPath();
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 - Math.PI / 2;
        const px = Math.cos(a) * 40, py = Math.sin(a) * 40;
        if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
      }
      c.closePath(); c.fill(); c.stroke();
      c.restore();
      for (let i = 0; i < 3; i++) {
        const a = tt * 1.4 + i * 2.1;
        c.strokeStyle = hexA(i % 2 ? '#ff5d9e' : '#4be1c0', 0.9);
        c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a) * 60, Math.sin(a) * 44); c.stroke();
      }
      c.fillStyle = '#fff';
      c.beginPath(); c.arc(0, 0, 6, 0, Math.PI * 2); c.fill();
    }
    c.restore();
  }

  /* ---------------------------- finish / result -------------------------- */
  function finish() {
    if (!G.active || G.finished) return;
    G.finished = true;
    G.active = false;
    if (G.raf) { cancelAnimationFrame(G.raf); G.raf = 0; }
    Sound.stop();
    YT.stop();
    Mp3.stop();
    clearPressed();
    const acc = accuracy();
    const grade = gradeOf(acc, G.counts, G.counts.holdBreak);
    G.grade = grade;
    const prev = getRecord(G.song, G.note, G.diff);
    const isBest = !prev || G.score > prev.score;
    if (isBest) {
      saveRecord(G.song, G.note, G.diff, {
        score: G.score, combo: G.maxCombo, acc: Math.round(acc * 10) / 10,
        grade: grade, date: Date.now()
      });
    }
    progress.stats.plays = (progress.stats.plays || 0) + 1;
    progress.stats.perfects = (progress.stats.perfects || 0) + G.counts.perfect;
    if (G.maxCombo >= 100) progress.stats.combo100 = 1;
    if (G.diff !== 'easy') progress.stats.normalClears = 1;
    if (G.diff === 'crazy') progress.stats.crazyClears = 1;
    if (G.note === 'lyric') progress.stats.lyricPlays = (progress.stats.lyricPlays || 0) + 1;
    if (grade === 'PG') progress.stats.pg = 1;
    if (G.round && G.round.mode === 'friendly') progress.stats.friendly = 1;
    if (G.round && G.round.mode === 'coop') progress.stats.coopPlays = (progress.stats.coopPlays || 0) + 1;

    const outcome = resolveMatch(grade, acc);
    applyOutcome(outcome);
    if (window.RhythmSync) {
      window.RhythmSync.submitScore(G.song, G.note, G.diff, G.score, G.maxCombo, acc, grade,
        G.round ? G.round.mode : 'solo');
    }
    if (window.RhythmRoom && window.RhythmRoom.active()) {
      window.RhythmRoom.submitScore(G.score, acc, G.maxCombo);
    }
    saveProgress();
    fillResult(acc, grade, isBest, prev, outcome);
    if (grade === 'PG') {
      if (!progress.skins[G.song.key]) {
        progress.skins[G.song.key] = true;
        saveProgress();
      }
    }
    try { if (window.__v7 && window.__v7.onFinish) window.__v7.onFinish(G, grade, progress); } catch (e) {}
    renderSongList();
    show('result');
  }

  function resolveMatch(grade, acc) {
    const round = G.round;
    const out = { mode: round ? round.mode : 'solo', win: true, detail: [], rp: 0, reward: '', boss: null, team: null,
      items: !!(round && round.items) };
    if (!round) return out;
    if (round.mode === 'ranked' || round.mode === 'friendly' || round.mode === 'item') {
      const r = round.rivals[0];
      out.rival = r;
      out.win = G.score >= (r ? r.score : 0);
      out.detail.push(['나', fmtNum(G.score) + ' · ' + acc.toFixed(1) + '%']);
      if (r) out.detail.push([r.name, fmtNum(r.score) + ' · ' + (r.accN ? ((r.accW / r.accN) * 100).toFixed(1) : '0.0') + '%']);
    } else if (round.mode === 'team2' || round.mode === 'team4') {
      const a = teamScore(0), b = teamScore(1);
      out.team = [a, b];
      out.win = a >= b;
      out.detail.push(['우리 팀', fmtNum(a)]);
      out.detail.push(['상대 팀', fmtNum(b)]);
    } else if (round.mode === 'coop') {
      const mate = round.mates[0];
      const total = G.score + (mate ? mate.score : 0);
      out.team = [G.score, mate ? mate.score : 0];
      out.win = true;
      out.total = total;
      out.detail.push(['나', fmtNum(G.score) + ' · ' + acc.toFixed(1) + '%']);
      if (mate) out.detail.push([mate.name + ' (파트너)', fmtNum(mate.score) + ' · ' + (mate.accN ? ((mate.accW / mate.accN) * 100).toFixed(1) : '0.0') + '%']);
      out.detail.push(['협동 팀 점수', fmtNum(total)]);
    } else if (round.mode === 'boss') {
      const bs = round.boss;
      out.boss = { def: bs.def, pct: bs.max ? clamp(bs.dmg / bs.max, 0, 1) : 0, cleared: bs.defeated };
      out.win = bs.defeated;
      out.detail.push(['보스', bs.def.name + ' · HP ' + Math.round(clamp(bs.hp / bs.max, 0, 1) * 100) + '%']);
      out.detail.push(['가한 피해', Math.round(clamp(bs.dmg / bs.max, 0, 1) * 100) + '%']);
    }
    return out;
  }

  function applyOutcome(out) {
    if (out.mode === 'ranked') {
      const delta = out.win ? 42 + Math.round((G.maxCombo / Math.max(1, G.total)) * 18) : -22;
      progress.rp = Math.max(0, Math.round((progress.rp || 0) + delta));
      out.rp = delta;
      if (out.win) progress.stats.rankedWins = (progress.stats.rankedWins || 0) + 1;
    }
    if (out.mode === 'boss') {
      const b = out.boss;
      if (b && b.cleared) {
        const first = !progress.bossCleared[b.def.stage];
        progress.bossCleared[b.def.stage] = true;
        progress.stats.bossClears = Object.keys(progress.bossCleared).length;
        if (first) {
          const gems = 120 + b.def.stage * 30;
          addGems(gems);
          out.reward = '보스 최초 클리어 보석 +' + gems + ' 💎';
        }
      }
    }
  }

  let resCountTimer = 0;
  function fillResult(acc, grade, isBest, prev, out) {
    document.getElementById('resTitle').textContent = G.song.title;
    document.getElementById('resMeta').textContent =
      DIFFS[G.diff].label + ' · ' + NOTE_MODES[G.note].long + ' · ' + PLAY_MODES[G.round ? G.round.mode : 'solo'].long + ' · 노트 ' + G.total;
    const badge = document.getElementById('resRank');
    badge.className = 'rank-badge ' + grade;
    badge.querySelector('span').textContent = GRADE_LABEL[grade];

    const scoreEl = document.getElementById('resScore');
    const target = G.score;
    clearInterval(resCountTimer);
    let shown = 0;
    const steps = 22;
    let k = 0;
    resCountTimer = setInterval(() => {
      k++;
      shown = Math.round(target * Math.min(1, k / steps));
      scoreEl.textContent = fmtNum(shown);
      if (k >= steps) { clearInterval(resCountTimer); scoreEl.textContent = fmtNum(target); }
    }, 24);
    scoreEl.textContent = '0';

    document.getElementById('resSub').textContent =
      '정확도 ' + acc.toFixed(1) + '% · 최고 콤보 ' + G.maxCombo;
    document.getElementById('resPerfect').textContent = String(G.counts.perfect);
    document.getElementById('resGreat').textContent = String(G.counts.great);
    document.getElementById('resGood').textContent = String(G.counts.good);
    document.getElementById('resMiss').textContent = String(G.counts.miss);
    document.getElementById('resHoldBreak').textContent = String(G.counts.holdBreak);
    document.getElementById('resAcc2').textContent = acc.toFixed(1) + '%';
    document.getElementById('resNew').style.display = (isBest && G.score > 0) ? 'inline-block' : 'none';

    const tags = document.getElementById('resTags');
    tags.innerHTML = '';
    const tagList = [DIFFS[G.diff].label, NOTE_MODES[G.note].label + ' 모드', PLAY_MODES[G.round ? G.round.mode : 'solo'].label, '노트 ' + G.total];
    if (prev) tagList.push('이전 최고 ' + fmtNum(prev.score));
    if (window.__v7 && window.__v7.lastTags && window.__v7.lastTags.length) {
      window.__v7.lastTags.forEach((t) => tagList.push(t));
      window.__v7.lastTags = null;
    }
    tagList.forEach((txt) => {
      const s = document.createElement('span');
      s.textContent = txt;
      tags.appendChild(s);
    });

    const mo = document.getElementById('resMode');
    mo.innerHTML = '';
    const mode = out ? out.mode : 'solo';
    if (mode !== 'solo') {
      mo.classList.add('show');
      const head = document.createElement('div');
      head.className = 'row';
      let label = '';
      if (mode === 'ranked') label = out.win ? '승리!' : '패배';
      else if (mode === 'friendly') label = out.win ? '승리!' : '패배';
      else if (mode === 'item') label = out.win ? '승리!' : '패배';
      else if (mode === 'team2' || mode === 'team4') label = out.win ? '팀 승리!' : '팀 패배';
      else if (mode === 'coop') label = '협동 완주! 팀 점수 ' + fmtNum(out.total || 0);
      else if (mode === 'boss') label = out.boss && out.boss.cleared ? '보스 클리어!' : '보스 실패';
      const cls = out.win ? 'w' : 'l';
      head.innerHTML = '<span class="win ' + cls + '">' + label + '</span>' +
        '<small>' + (mode === 'ranked' ? 'RP ' + (out.rp >= 0 ? '+' : '') + out.rp + ' · ' + tierOf(progress.rp).name
          : mode === 'boss' ? 'STAGE ' + out.boss.def.stage + ' · ' + out.boss.def.title
          : mode === 'team2' ? '2대2 팀전' : mode === 'team4' ? '4대4 팀전'
          : mode === 'coop' ? '협동 모드 · 최대 2명'
          : mode === 'item' ? '아이템전' : '친선전') +
          (out.items && mode !== 'item' ? ' · ⚡아이템전' : '') + '</small>';
      mo.appendChild(head);
      const xr = document.createElement('div');
      xr.className = 'xrow';
      (out.detail || []).forEach((d) => {
        const sp = document.createElement('span');
        sp.textContent = d[0] + ' ' + d[1];
        xr.appendChild(sp);
      });
      mo.appendChild(xr);
      const pos = document.createElement('div');
      pos.className = 'xrow';
      if (mode === 'ranked') pos.innerHTML = '<span>티어 ' + tierOf(progress.rp).name + '</span><span>RP ' + Math.round(progress.rp) + '</span>';
      if (out.items) pos.innerHTML = '<span>⚡ 아이템전 · 사용 아이템 ' + (G.itemUsed || 0) + '</span>';
      if (pos.children.length) mo.appendChild(pos);
    } else {
      mo.classList.remove('show');
    }

    const rw = document.getElementById('resReward');
    rw.innerHTML = '';
    const lines = [];
    if (out && out.reward) lines.push(out.reward);
    if (grade === 'PG') lines.push('✦ PERFECT GAME! 「' + G.song.title + '」 스킨이 열렸어요');
    if (lines.length) { rw.classList.add('show'); rw.innerHTML = lines.join('<br>'); }
    else rw.classList.remove('show');

    const lyr = document.getElementById('resLyric');
    if (G.song.signature) {
      lyr.style.display = 'block';
      lyr.innerHTML = '<b>이 곡의 한 소절</b>';
      lyr.appendChild(document.createTextNode('“' + G.song.signature + '”'));
    } else {
      lyr.style.display = 'none';
    }
  }

  /* ---------------------------- pause / quit ---------------------------- */
  function pauseGame() {
    if (!G.active || G.paused || G.finished) return;
    G.paused = true;
    /* during the lead-in nothing is playing yet, so the stage clock is the truth */
    G.pauseAt = (G.audioStarted && G.mode === 'mp3') ? Mp3.time() : G.time;
    /* v8.4: 스케줄된 피아노·드럼 오실레이터까지 전부 즉시 끊는다 */
    Sound.stop();
    if (G.mode === 'yt') YT.pause();
    if (G.mode === 'mp3') Mp3.pause();
    syncSpeedUI();
    const gameScreen = document.getElementById('scrGame');
    if (gameScreen) gameScreen.classList.add('paused');
    document.getElementById('pcScore').textContent = fmtNum(G.score);
    document.getElementById('pcCombo').textContent = String(G.maxCombo);
    document.getElementById('pcAcc').textContent = accuracy().toFixed(1) + '%';
    document.getElementById('pauseVeil').classList.add('show');
    clearPressed();
  }

  function resumeGame() {
    if (!G.active || !G.paused) return;
    G.paused = false;
    document.getElementById('pauseVeil').classList.remove('show');
    const gameScreen = document.getElementById('scrGame');
    if (gameScreen) gameScreen.classList.remove('paused');
    G.lastFrame = 0;
    if (!G.audioStarted) {
      /* paused inside the lead-in: carry on from the same spot */
      G.startPerf = perfNow() - (G.time + (G.leadIn || 0)) * 1000;
      return;
    }
    if (G.mode === 'yt') {
      YT.resume();
    } else if (G.mode === 'mp3') {
      Mp3.play(G.song, Math.max(0, G.pauseAt));
    } else Sound.play(G.song, G.bpm, Math.max(0, G.pauseAt));
  }

  function quitGame() {
    /* v8.4: 나가면 곡·효과음·예약된 오실레이터·카운트다운 타이머를 모두 즉시 멈추고
       곡 목록이 아니라 메인(홈) 화면으로 돌아간다
       v8.5: 이 함수만이 플레이 중 화면을 홈으로 돌려놓을 수 있다(show() 가드) */
    G.leaving = true;
    hushEverything();
    stopAll();
    G.active = false;
    G.paused = false;
    G.playStarted = false;
    G.finished = true;
    try { if (window.__v7 && window.__v7.hideCenterChar) window.__v7.hideCenterChar(); } catch (e) {}
    try { if (window.__v7 && window.__v7.removeBossArt) window.__v7.removeBossArt(); } catch (e) {}
    var pv = document.getElementById('pauseVeil');
    if (pv) pv.classList.remove('show');
    const gsEl = document.getElementById('scrGame');
    if (gsEl) gsEl.classList.remove('paused');
    const fv = document.getElementById('fogVeil');
    if (fv) fv.classList.remove('show');
    const big = document.getElementById('big');
    if (big) { big.classList.remove('show'); big.textContent = ''; }
    clearPressed();
    settings.play = settings.play === 'boss' ? 'solo' : settings.play;
    saveSettings(); syncSettingsUI();
    renderSongList();
    applyTheme(null);
    if (typeof show === 'function') show('home');
    syncTopBar();
    try { if (window.__v7 && window.__v7.refreshHomeBadges) window.__v7.refreshHomeBadges(); } catch (e) {}
    try { if (window.__v8 && window.__v8.refreshHome) window.__v8.refreshHome(); } catch (e) {}
    try { if (window.__v8ui && window.__v8ui.syncHome) window.__v8ui.syncHome(); } catch (e) {}
    G.leaving = false;
  }

  /* ------------------------------ wiring -------------------------------- */
  function wireGame() {
    const stage = document.getElementById('stage');
    if (stage) {
      stage.addEventListener('pointerdown', (e) => {
        if (!G.active || G.paused || G.finished) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        e.preventDefault();
        const lane = laneFromClientX(e.clientX);
        /* v7.5: capture the pointer so a fast two-thumb tap that slips a few
           pixels can never lose its pointerup (the note would stay "held") */
        try { stage.setPointerCapture(e.pointerId); } catch (e2) {}
        G.pointerHeld.set(e.pointerId, lane);
        pressLane(lane);
      }, { passive: false });
      const up = (e) => {
        const lane = G.pointerHeld.get(e.pointerId);
        if (lane === undefined) return;
        G.pointerHeld.delete(e.pointerId);
        let stillHeld = G.keyHeld[lane];
        if (!stillHeld) {
          G.pointerHeld.forEach((l) => { if (l === lane) stillHeld = true; });
        }
        if (!stillHeld) releaseLane(lane);
      };
      stage.addEventListener('pointerup', up);
      stage.addEventListener('pointercancel', up);
      stage.addEventListener('lostpointercapture', up);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
      /* Android WebView safety net: if a touch is cancelled by the system (an
         incoming call, a gesture, the app going background) pointer events can
         stop mid-flight. Drop every held lane instead of sticking. */
      const dropAll = () => {
        if (!G.pointerHeld.size) return;
        const lanes = new Set();
        G.pointerHeld.forEach((l) => lanes.add(l));
        G.pointerHeld.clear();
        lanes.forEach((lane) => { if (!G.keyHeld[lane]) releaseLane(lane); });
      };
      stage.addEventListener('touchend', (e) => { if (!e.touches || e.touches.length === 0) dropAll(); }, { passive: true });
      stage.addEventListener('touchcancel', dropAll, { passive: true });
      stage.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    document.addEventListener('keydown', (e) => {
      const k = (e.key || '').toLowerCase();
      if (Object.prototype.hasOwnProperty.call(KEYMAP, k)) {
        e.preventDefault();
        const lane = KEYMAP[k];
        if (e.repeat) return;
        if (!G.keyHeld[lane]) { G.keyHeld[lane] = true; pressLane(lane); }
        return;
      }
      if (k === 'escape' && G.active) {
        if (G.paused) resumeGame(); else pauseGame();
      } else if (k === ' ' && G.active) {
        e.preventDefault();
        if (G.paused) resumeGame(); else pauseGame();
      }
    });
    document.addEventListener('keyup', (e) => {
      const k = (e.key || '').toLowerCase();
      const lane = KEYMAP[k];
      if (lane === undefined) return;
      if (G.keyHeld[lane]) { G.keyHeld[lane] = false; releaseLane(lane); }
    });
    window.addEventListener('blur', () => {
      G.keyHeld = [false, false, false, false];
      G.pointerHeld = new Map();
      clearPressed();
      if (G.active && !G.paused) pauseGame();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && G.active && !G.paused) pauseGame();
    });

    const bind = (id, fn) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('click', fn);
    };
    bind('btnPause', pauseGame);
    /* v8.5: a always-visible 나가기 in the HUD (the pause sheet's 나가기 too) */
    bind('btnHudQuit', quitGame);
    bind('btnPauseSettings', () => { openModal('modalSettings'); syncSettingsUI(); });
    bind('btnResume', resumeGame);
    bind('btnHudBgm', (e) => { if (e) { e.preventDefault(); e.stopPropagation(); } setBgmMuted(!settings.bgmMuted); });
    bind('btnHudSfx', (e) => { if (e) { e.preventDefault(); e.stopPropagation(); } setSfxMuted(!settings.sfxMuted); });
    bind('btnPauseBgm', (e) => { if (e) { e.preventDefault(); e.stopPropagation(); } setBgmMuted(!settings.bgmMuted); });
    bind('btnPauseSfx', (e) => { if (e) { e.preventDefault(); e.stopPropagation(); } setSfxMuted(!settings.sfxMuted); });
    bind('btnRestart', () => { document.getElementById('pauseVeil').classList.remove('show'); startGame(G.song, G.diff, G.note, { mode: G.round ? G.round.mode : 'solo', stage: G.round && G.round.boss ? G.round.boss.def.stage : undefined, __charOk: true }); });
    bind('btnQuit', quitGame);
    bind('btnAgain', () => startGame(G.song, G.diff, G.note, { mode: G.round ? G.round.mode : 'solo', stage: G.round && G.round.boss ? G.round.boss.def.stage : undefined, __charOk: true }));
    const toSelect = () => {
      if (settings.play === 'boss') { settings.play = 'solo'; saveSettings(); syncSettingsUI(); }
      applyTheme(null); show('select'); renderSongList(); syncTopBar();
    };
    bind('btnBackList', toSelect);
    bind('btnResBack', toSelect);

    bind('spdDown', (e) => setSpeed(settings.speed - 0.1, e.currentTarget));
    bind('spdUp', (e) => setSpeed(settings.speed + 0.1, e.currentTarget));
    bind('pcSpdDown', (e) => setSpeed(settings.speed - 0.1, e.currentTarget));
    bind('pcSpdUp', (e) => setSpeed(settings.speed + 0.1, e.currentTarget));
    const pcRange = document.getElementById('pcSpdRange');
    if (pcRange) pcRange.addEventListener('input', (e) => setSpeed(parseFloat(e.target.value) || 1));
    syncSpeedUI();
    syncSoundButtons();
  }

  /* A user picked a local audio file: it becomes a song with a JS-built chart. */
  function registerCustomSong(meta) {
    const key = 'mine_' + (meta.id || Date.now().toString(36));
    const charts = meta.charts;
    CHART_DATA[key] = { dur: meta.dur, bpm: meta.bpm, phase: 0, charts: charts };
    const counts = {};
    Object.keys(charts).forEach((m) => {
      counts[m] = {};
      Object.keys(charts[m]).forEach((d) => { counts[m][d] = charts[m][d].length; });
    });
    const song = {
      key: key, id: key, title: meta.title, c1: meta.c1 || '#00e5ff', c2: meta.c2 || '#ff2d95',
      badge: meta.badge || '내', tag: meta.tag || '내 노래', style: 'prism', dur: meta.dur, bpm: meta.bpm,
      counts: counts, lyrics: meta.lyrics || [], signature: meta.signature || null, url: meta.url, custom: true,
      practice: !!meta.practice
    };
    const at = SONGS.findIndex((x) => x.key === key);
    if (at >= 0) SONGS[at] = song; else SONGS.unshift(song);
    chartLoads[key] = Promise.resolve(true);
    renderSongList();
    return song;
  }

  const KEYMAP = { d: 0, f: 1, j: 2, k: 3, arrowleft: 0, arrowdown: 1, arrowup: 2, arrowright: 3 };

  /* -------------------------------- init -------------------------------- */
  function init() {
    syncSettingsUI();
    Mp3.setMuted(!!settings.bgmMuted);
    Sound.setSfxMuted(!!settings.sfxMuted);
    applyTheme(SONGS[0]);
    renderSongList();
    wireSelectScreen();
    wireGame();
    syncTopBar();
    layout();
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(() => layout());
      const st = document.getElementById('stage');
      if (st) ro.observe(st);
    }
    window.addEventListener('resize', layout);
    window.__rhythm = {
      game: G, songs: SONGS, settings: settings, start: startGame, finish: finish,
      quit: quitGame,
      hush: hushEverything, audible: audibleSources,
      get leaving() { return G.leaving; },
      now: songTime, pause: pauseGame, resume: resumeGame, accuracy: accuracy,
      makeChart: makeChart, sound: Sound, mp3: Mp3, judge: JUDGE, setSpeed: setSpeed, burst: burst,
      speedStr: speedStr, chartData: CHART_DATA, holdGeom: holdGeom,
      baseSpeedOf: baseSpeedOf, diffBaseSpeed: DIFF_BASE_SPEED,
      applyDiffSpeed: applyDiffSpeed, markSpeedCustom: markSpeedCustom,
      diffs: DIFFS, diffOrder: DIFF_ORDER, noteModes: NOTE_MODES, playModes: PLAY_MODES,
      bosses: BOSSES, items: ITEMS, effects: EFFECTS, quests: QUESTS,
      noteSkins: NOTE_SKINS, genres: GENRES, genreOfSong: genreOfSong,
      noteSkinById: noteSkinById, equippedNoteSkin: equippedNoteSkin,
      paintPadShapes: paintPadShapes, padArt: PAD_ART,
      paintSkinPreview: paintSkinPreview, saveSettings: saveSettings,
      progress: progress, saveProgress: saveProgress, gradeOf: gradeOf,
      tierOf: tierOf, startBoss: startBoss, bossUnlocked: bossUnlocked,
      useItem: useItem, buyItem: buyItem, buyEffect: buyEffect, claimQuest: claimQuest,
      shopLeft: shopLeft, renderShop: renderShop, renderQuests: renderQuests, renderSkins: renderSkins,
      renderSongList: renderSongList, renderBossGrid: renderBossGrid, syncTopBar: syncTopBar,
      syncSettingsUI: syncSettingsUI,
      addGems: addGems, teamScore: teamScore, laneColors: laneColors,
      equippedSkin: equippedSkin, applyTheme: applyTheme,
      noteY: noteY, loadChart: loadChart, registerCustomSong: registerCustomSong,
      pressLane: pressLane, releaseLane: releaseLane, tryHit: tryHit, finish: finish,
      setBgmMuted: setBgmMuted, setSfxMuted: setSfxMuted, syncSoundButtons: syncSoundButtons,
      stopAll: stopAll, hushAudio: () => { try { Sound.stop(); Mp3.stop(); } catch (e) {} },
      songNoteCount: songNoteCount, songsRef: SONGS,
      geom: () => ({ W, H, laneW, receptorY, padLift, padH, dpr: DPR }),
      ui: { show: show, openModal: openModal, closeModal: closeModal }
    };
  }

  window.RhythmEngine = {
    boot: init, songs: () => SONGS, openModal: openModal, closeModal: closeModal,
    registerCustomSong: registerCustomSong, loadChart: loadChart,
    startGame: startGame, startBoss: startBoss, renderSongList: renderSongList,
    renderBossGrid: renderBossGrid, renderShop: renderShop, renderQuests: renderQuests,
    renderSkins: renderSkins, syncTopBar: syncTopBar, show: show,
    settings: settings, saveSettings: saveSettings, progress: () => progress,
    get api() { return window.__rhythm; }
  };

})();
