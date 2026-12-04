/* =========================================================================
   Uvimmuwan beat · v7
   ---------------------------------------------------------------------------
   10 characters with hand-built SVG art, school-uniform default + hanbok +
   hidden skin, starter 2-pick, pre-play character select, per-character hit
   effects, boss battles with animated characters and per-boss note skins,
   STAGE 11 FINAL STAGE (all ten bosses at once), expanded gacha, titles,
   the `Uvimun` admin code and live player events.

   The engine (app.js) calls into this file through a small set of hooks:
     gate / onGameStart / onFinish / noteSkinFor / notePath / spawnHit /
     drawEffect / drawBossCall / suppressCanvasBoss / decorateBossGrid /
     handleCode.  Nothing here touches engine internals directly.
   ========================================================================= */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var fmt = function (n) { return Math.round(n || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ','); };
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); };

  function api() { return window.__rhythm || null; }
  function prog() {
    if (window.RhythmEngine && typeof window.RhythmEngine.progress === 'function') {
      try { return window.RhythmEngine.progress(); } catch (e) {}
    }
    return null;
  }
  function save() { try { if (window.__rhythm && window.__rhythm.saveProgress) window.__rhythm.saveProgress(); } catch (e) {} }
  function toast(msg, ms) {
    var el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove('show'); }, ms || 3200);
  }
  function openModal(id) { var el = document.getElementById(id); if (el) el.classList.add('show'); }
  function closeModal(id) { var el = document.getElementById(id); if (el) el.classList.remove('show'); }
  function screen(name) {
    var map = { intro: 'scrIntro', auth: 'scrAuth', home: 'scrHome', select: 'scrSelect', boss: 'scrBoss', game: 'scrGame', result: 'scrResult', room: 'scrRoom' };
    Object.keys(map).forEach(function (k) {
      var el = document.getElementById(map[k]);
      if (el) el.classList.toggle('is-active', k === name);
    });
  }

  /* ======================================================================
     1. THE TEN CHARACTERS
     ====================================================================== */
  var CHARACTERS = [
    { id: 'haru', name: '하루', en: 'HARU', stage: 1, alias: 'BEAT SLIME', quote: '박자만 믿어! 리듬은 친구야',
      c1: '#ffd166', c2: '#ff8a5c', hair: '#6b3f2a', hair2: '#8a5236', eye: '#ff9f1c',
      jacket: '#2b3350', jacket2: '#39456b', ribbon: '#ffd166', skin: '#ffe0c9', skin2: '#f6c8ab',
      style: 'short', acc: 'star', mouth: 'smile', shape: 'heart', effect: 'petal' },
    { id: 'mio', name: '미오', en: 'MIO', stage: 2, alias: 'NEON WYVERN', quote: '번개처럼 내려와, 한 번에 끝내줄게',
      c1: '#7bd1ff', c2: '#4b7bff', hair: '#2f6fb5', hair2: '#255a95', eye: '#2fe6ff',
      jacket: '#23324f', jacket2: '#31466b', ribbon: '#7bd1ff', skin: '#ffe3d0', skin2: '#f7cbb3',
      style: 'long', acc: 'phones', mouth: 'smirk', shape: 'bolt', effect: 'bolt' },
    { id: 'zero', name: '제로', en: 'ZERO', stage: 3, alias: 'GLITCH HOUND', quote: '오류? 그게 내 이름이야',
      c1: '#ff3b5c', c2: '#ff8a5c', hair: '#1c1c24', hair2: '#2c2c3a', eye: '#ff4b5c',
      jacket: '#2a2333', jacket2: '#3b3048', ribbon: '#ff3b5c', skin: '#ffe2cf', skin2: '#f4c6ac',
      style: 'messy', acc: 'glasses', mouth: 'flat', shape: 'pixel', effect: 'pixel' },
    { id: 'yuri', name: '유리', en: 'YURI', stage: 4, alias: 'MIRROR SHADE', quote: '거울 속의 나도 널 이길 거야',
      c1: '#9d8cff', c2: '#c8b6ff', hair: '#d9d6f0', hair2: '#b9b3e0', eye: '#7c5cff',
      jacket: '#2b2b45', jacket2: '#3a3a5e', ribbon: '#9d8cff', skin: '#ffe6d8', skin2: '#f5cfbc',
      style: 'bob', acc: 'mirror', mouth: 'smile', shape: 'prism', effect: 'shard' },
    { id: 'kai', name: '카이', en: 'KAI', stage: 5, alias: 'ORBITAL REAPER', quote: '궤도를 벗어날 생각은 없어',
      c1: '#ff5d8f', c2: '#ffb86b', hair: '#ff7aa2', hair2: '#e85c86', eye: '#ff5d8f',
      jacket: '#30263a', jacket2: '#432f4f', ribbon: '#ff5d8f', skin: '#ffe1cd', skin2: '#f6c8ae',
      style: 'twin', acc: 'ribbon', mouth: 'smirk', shape: 'ring', effect: 'orbit' },
    { id: 'byeol', name: '별이', en: 'BYEOL', stage: 6, alias: 'STAR CURRENT', quote: '별을 세는 동안 노래할게',
      c1: '#ffd93d', c2: '#ffe066', hair: '#3a2f1d', hair2: '#5a4526', eye: '#ffd93d',
      jacket: '#2f3350', jacket2: '#41466b', ribbon: '#ffd93d', skin: '#ffe4cf', skin2: '#f7cdb2',
      style: 'ponytail', acc: 'star', mouth: 'smile', shape: 'star', effect: 'stardust' },
    { id: 'noa', name: '노아', en: 'NOA', stage: 7, alias: 'BLACKHOLE CORE', quote: '끌어당길게, 내 리듬 속으로',
      c1: '#6a4cff', c2: '#a06bff', hair: '#241a3a', hair2: '#35264f', eye: '#7c5cff',
      jacket: '#1f2233', jacket2: '#2c3049', ribbon: '#6a4cff', skin: '#f3d8cd', skin2: '#e0b9ac',
      style: 'wavy', acc: 'moon', mouth: 'flat', shape: 'void', effect: 'void' },
    { id: 'sera', name: '세라', en: 'SERA', stage: 8, alias: 'PRISM QUEEN', quote: '무지개로 장식해 줄게, 무대 위에서',
      c1: '#ff5d9e', c2: '#7c8cff', hair: '#f7d6ff', hair2: '#dcb2ee', eye: '#ff7ab8',
      jacket: '#2c2a44', jacket2: '#3d3a5c', ribbon: '#ff5d9e', skin: '#ffe3d5', skin2: '#f7c9b7',
      style: 'long2', acc: 'flower', mouth: 'smile', shape: 'prism', effect: 'prism' },
    { id: 'ren', name: '렌', en: 'REN', stage: 9, alias: 'OVERDRIVE MASTER', quote: '풀 스로틀, 멈추는 법은 없어',
      c1: '#00e5ff', c2: '#00ffb3', hair: '#14161f', hair2: '#1f2330', eye: '#00e5ff',
      jacket: '#1c2330', jacket2: '#283244', ribbon: '#00e5ff', skin: '#ffdcc4', skin2: '#efbf9f',
      style: 'undercut', acc: 'choker', mouth: 'smirk', shape: 'cube', effect: 'neon' },
    { id: 'arin', name: '아린', en: 'ARIN', stage: 10, alias: 'FINAL PRISM', quote: '마지막 음까지, 함께 부를래',
      c1: '#ffe066', c2: '#fff6c9', hair: '#f3e6c8', hair2: '#d8c69b', eye: '#ffb400',
      jacket: '#26304a', jacket2: '#36425f', ribbon: '#ffe066', skin: '#ffe6d6', skin2: '#f6cfbb',
      style: 'bun', acc: 'binyeo', mouth: 'smile', shape: 'crown', effect: 'crown' }
  ];
  var CHAR_BY_ID = {};
  CHARACTERS.forEach(function (c) { CHAR_BY_ID[c.id] = c; });
  function charByStage(stage) { return CHARACTERS.filter(function (c) { return c.stage === stage; })[0] || null; }

  /* ----------------------------- SVG art -------------------------------- */
  var svgSeq = 0;
  var svgCache = {};
  var SHAPES_OK = { pill: 1, slim: 1, orb: 1, cube: 1, bolt: 1, pick: 1, flame: 1, petal: 1, ring: 1, star: 1, prism: 1, pixel: 1, rune: 1, heart: 1, skull: 1, crown: 1, plasma: 1 };

  function hairBack(c, v) {
    var h = 'url(#hair' + v.uid + ')';
    switch (c.style) {
      case 'short':
        return '<ellipse cx="100" cy="108" rx="53" ry="54" fill="' + h + '"/>' +
          '<path d="M47 118 q-6 46 10 62 q-2 -40 8 -54 z" fill="' + h + '"/>' +
          '<path d="M153 118 q6 46 -10 62 q2 -40 -8 -54 z" fill="' + h + '"/>';
      case 'long':
        return '<path d="M44 108 q0 -62 56 -62 q56 0 56 62 l4 104 q-16 10 -30 2 l-4 -78 l-8 6 l-6 -10 l-24 4 l-24 -4 l-6 10 l-8 -6 l-4 78 q-14 8 -30 -2 z" fill="' + h + '"/>';
      case 'bob':
        return '<path d="M46 110 q0 -58 54 -58 q54 0 54 58 q2 34 -8 48 q-8 -30 -18 -38 q-28 12 -56 0 q-10 8 -18 38 q-10 -14 -8 -48 z" fill="' + h + '"/>';
      case 'messy':
        return '<path d="M46 112 l-6 -30 l14 8 l-2 -26 l16 10 l4 -24 l14 14 l8 -22 l10 20 l12 -16 l6 24 l16 -12 l0 26 l14 -6 l-2 34 q0 22 -14 34 l-72 0 q-16 -14 -18 -34 z" fill="' + h + '"/>';
      case 'twin':
        return '<ellipse cx="58" cy="196" rx="20" ry="46" fill="' + h + '"/>' +
          '<ellipse cx="142" cy="196" rx="20" ry="46" fill="' + h + '"/>' +
          '<ellipse cx="100" cy="106" rx="54" ry="54" fill="' + h + '"/>';
      case 'ponytail':
        return '<path d="M146 86 q34 6 32 52 q-2 44 -22 70 q10 -46 0 -72 q-8 -26 -22 -34 z" fill="' + h + '"/>' +
          '<ellipse cx="100" cy="106" rx="53" ry="53" fill="' + h + '"/>';
      case 'wavy':
        return '<path d="M44 108 q0 -60 56 -60 q56 0 56 60 l2 86 q-8 14 -18 4 q-6 16 -16 6 q-8 14 -18 2 q-10 12 -18 -2 q-10 10 -16 -6 q-10 10 -18 -4 z" fill="' + h + '"/>';
      case 'long2':
        return '<path d="M42 112 q-4 -64 58 -64 q62 0 58 64 l6 92 q-14 8 -22 -4 l-8 10 q-6 -12 -14 -4 l-8 -66 l-24 0 l-8 66 q-8 -8 -14 4 l-8 -10 q-8 12 -22 4 z" fill="' + h + '"/>';
      case 'undercut':
        return '<path d="M48 104 q4 -52 52 -52 q48 0 52 52 l-4 16 q-24 -20 -48 -20 q-24 0 -48 20 z" fill="' + h + '"/>' +
          '<path d="M50 120 q50 -18 100 0 l0 10 q-50 -16 -100 0 z" fill="' + c.hair2 + '" opacity=".55"/>';
      case 'bun':
        return '<circle cx="100" cy="52" r="22" fill="' + h + '"/>' +
          '<ellipse cx="100" cy="108" rx="53" ry="53" fill="' + h + '"/>';
      default:
        return '<ellipse cx="100" cy="108" rx="53" ry="54" fill="' + h + '"/>';
    }
  }

  function hairFront(c, v) {
    var h = 'url(#hair' + v.uid + ')';
    switch (c.style) {
      case 'short':
        return '<path d="M52 96 q10 -46 48 -46 q40 0 48 46 q-16 -16 -34 -14 q-10 12 -22 12 q-14 0 -22 -12 q-10 2 -18 14 z" fill="' + h + '"/>' +
          '<path d="M64 82 q18 -22 40 -20 q-14 8 -18 22 q-12 2 -22 -2 z" fill="#fff" opacity=".12"/>';
      case 'long':
        return '<path d="M50 100 q6 -52 50 -52 q46 0 50 52 q-12 -24 -30 -26 q-8 12 -24 14 q-16 -2 -24 -14 q-14 4 -22 26 z" fill="' + h + '"/>' +
          '<path d="M74 62 q26 -12 52 2 q-24 -4 -52 -2 z" fill="#fff" opacity=".14"/>';
      case 'bob':
        return '<path d="M52 100 q4 -50 48 -50 q44 0 48 50 q-10 -20 -26 -24 q-10 10 -24 10 q-14 0 -24 -10 q-14 4 -22 24 z" fill="' + h + '"/>';
      case 'messy':
        return '<path d="M54 96 q6 -46 46 -46 q42 0 46 46 q-10 -18 -26 -20 l-10 12 l-10 -14 l-12 14 l-10 -12 q-16 2 -24 20 z" fill="' + h + '"/>';
      case 'twin':
        return '<path d="M52 100 q8 -50 48 -50 q42 0 48 50 q-14 -20 -30 -22 q-8 10 -20 10 q-12 0 -20 -10 q-14 2 -26 22 z" fill="' + h + '"/>';
      case 'ponytail':
        return '<path d="M52 98 q8 -48 48 -48 q40 0 48 48 q-14 -20 -30 -22 q-10 12 -22 12 q-12 0 -20 -12 q-14 2 -24 22 z" fill="' + h + '"/>' +
          '<path d="M146 88 q18 -4 28 8 q-16 0 -28 -8 z" fill="' + h + '"/>';
      case 'wavy':
        return '<path d="M50 102 q6 -54 50 -54 q46 0 50 54 q-10 -26 -28 -28 q-10 12 -22 12 q-12 0 -22 -12 q-16 4 -28 28 z" fill="' + h + '"/>';
      case 'long2':
        return '<path d="M48 104 q4 -56 52 -56 q50 0 52 56 q-12 -26 -30 -30 q-8 16 -22 16 q-16 0 -24 -16 q-16 6 -28 30 z" fill="' + h + '"/>';
      case 'undercut':
        return '<path d="M56 90 q10 -40 44 -40 q34 0 44 40 q-12 -18 -26 -18 q-10 8 -18 8 q-8 0 -18 -8 q-14 0 -26 18 z" fill="' + h + '"/>';
      case 'bun':
        return '<path d="M52 100 q6 -50 48 -50 q44 0 48 50 q-12 -22 -28 -24 q-10 10 -22 10 q-12 0 -20 -10 q-16 2 -26 24 z" fill="' + h + '"/>';
      default:
        return '<path d="M52 100 q6 -50 48 -50 q44 0 48 50 q-12 -22 -28 -24 q-10 10 -22 10 q-12 0 -20 -10 q-16 2 -26 24 z" fill="' + h + '"/>';
    }
  }

  function accessory(c, v) {
    switch (c.acc) {
      case 'star':
        return '<path d="M142 64 l4 10 l11 1 l-8 8 l2 11 l-9 -6 l-9 6 l2 -11 l-8 -8 l11 -1 z" fill="' + c.c1 + '" stroke="#fff" stroke-width="1.4"/>';
      case 'phones':
        return '<path d="M46 108 q0 -56 54 -56 q54 0 54 56" fill="none" stroke="' + c.c1 + '" stroke-width="7" stroke-linecap="round" opacity=".9"/>' +
          '<rect x="36" y="100" width="18" height="30" rx="8" fill="' + c.c1 + '"/>' +
          '<rect x="146" y="100" width="18" height="30" rx="8" fill="' + c.c1 + '"/>' +
          '<rect x="41" y="107" width="8" height="16" rx="4" fill="#0b1020" opacity=".55"/>' +
          '<rect x="151" y="107" width="8" height="16" rx="4" fill="#0b1020" opacity=".55"/>';
      case 'glasses':
        return '<g fill="none" stroke="' + c.c1 + '" stroke-width="2.4" opacity=".95">' +
          '<rect x="62" y="106" width="34" height="24" rx="8"/><rect x="104" y="106" width="34" height="24" rx="8"/>' +
          '<path d="M96 116 h8"/><path d="M62 112 l-10 -4"/><path d="M138 112 l10 -4"/></g>' +
          '<rect x="64" y="108" width="30" height="20" rx="7" fill="#9fe8ff" opacity=".10"/>' +
          '<rect x="106" y="108" width="30" height="20" rx="7" fill="#9fe8ff" opacity=".10"/>';
      case 'mirror':
        return '<path d="M148 78 l8 10 l-8 10 l-8 -10 z" fill="' + c.c2 + '" stroke="#fff" stroke-width="1.2" opacity=".95"/>' +
          '<path d="M56 90 l4 6 l-4 6 l-4 -6 z" fill="' + c.c1 + '" opacity=".8"/>';
      case 'ribbon':
        return '<g transform="translate(64 62)"><path d="M0 0 l-16 -8 l0 18 l16 -4 z" fill="' + c.c1 + '"/>' +
          '<path d="M0 0 l16 -8 l0 18 l-16 -4 z" fill="' + c.c2 + '"/>' +
          '<circle cx="0" cy="1" r="4" fill="#fff" opacity=".9"/></g>';
      case 'moon':
        return '<path d="M146 62 a12 12 0 1 0 8 20 a10 10 0 1 1 -8 -20 z" fill="' + c.c1 + '" stroke="#fff" stroke-width="1.2"/>';
      case 'flower':
        return '<g transform="translate(144 70)">' +
          '<circle cx="0" cy="-7" r="6" fill="' + c.c2 + '"/><circle cx="7" cy="0" r="6" fill="' + c.c1 + '"/>' +
          '<circle cx="0" cy="7" r="6" fill="' + c.c2 + '"/><circle cx="-7" cy="0" r="6" fill="' + c.c1 + '"/>' +
          '<circle cx="0" cy="0" r="4" fill="#fff"/></g>';
      case 'choker':
        return '<path d="M84 168 q16 8 32 0" fill="none" stroke="' + c.c1 + '" stroke-width="5" stroke-linecap="round"/>' +
          '<circle cx="100" cy="172" r="4" fill="#fff" opacity=".85"/>';
      case 'binyeo':
        return '<path d="M128 58 l30 -12" stroke="' + c.c1 + '" stroke-width="4" stroke-linecap="round"/>' +
          '<circle cx="130" cy="58" r="5" fill="' + c.c2 + '" stroke="#fff" stroke-width="1.2"/>';
      default:
        return '';
    }
  }

  function face(c, v) {
    var eye = 'url(#eye' + v.uid + ')';
    var lash = '#2a2230';
    var tilt = c.mouth === 'smirk' ? -3 : 0;
    function anEye(cx) {
      return '<g transform="translate(' + cx + ' 118)">' +
        '<ellipse cx="0" cy="2" rx="13.5" ry="15" fill="#fff"/>' +
        '<ellipse cx="0" cy="3" rx="12.5" ry="14" fill="' + eye + '"/>' +
        '<ellipse cx="0" cy="3" rx="7" ry="9" fill="#1b1630"/>' +
        '<circle cx="-3.5" cy="-2" r="4.2" fill="#fff" opacity=".95"/>' +
        '<circle cx="4" cy="8" r="2.2" fill="#fff" opacity=".65"/>' +
        '<path d="M-14 -6 q6 -12 14 -12 q9 0 14 10" fill="none" stroke="' + lash + '" stroke-width="3.2" stroke-linecap="round"/>' +
        '<path d="M-12 12 q6 6 12 6" fill="none" stroke="' + lash + '" stroke-width="1.4" opacity=".5"/>' +
        '</g>';
    }
    var mouth = '<path d="M92 148 q8 8 16 0" fill="none" stroke="#b4525c" stroke-width="2.6" stroke-linecap="round"/>';
    if (c.mouth === 'flat') mouth = '<path d="M93 149 q7 2 14 0" fill="none" stroke="#b4525c" stroke-width="2.4" stroke-linecap="round"/>';
    if (c.mouth === 'smirk') mouth = '<path d="M91 147 q9 7 18 -2" fill="none" stroke="#b4525c" stroke-width="2.6" stroke-linecap="round"/>';
    return anEye(76) + anEye(124) +
      '<path d="M62 98 q12 -7 24 -2" fill="none" stroke="' + c.hair2 + '" stroke-width="3" stroke-linecap="round"/>' +
      '<path d="M114 96 q12 -5 24 2" fill="none" stroke="' + c.hair2 + '" stroke-width="3" stroke-linecap="round"/>' +
      '<ellipse cx="66" cy="140" rx="10" ry="5" fill="#ff8fa8" opacity=".35"/>' +
      '<ellipse cx="134" cy="140" rx="10" ry="5" fill="#ff8fa8" opacity=".35"/>' +
      mouth +
      '<path d="M100 128 q-3 5 1 6" fill="none" stroke="' + c.skin2 + '" stroke-width="2" stroke-linecap="round"/>';
  }

  function outfit(c, variant, v) {
    if (variant === 'hanbok') {
      return '<path d="M28 240 q6 -30 30 -42 l42 -14 l42 14 q24 12 30 42 z" fill="url(#han' + v.uid + ')"/>' +
        '<path d="M40 240 q2 -26 20 -36 l8 14 q-8 12 -8 22 z" fill="#fff" opacity=".16"/>' +
        '<path d="M160 240 q-2 -26 -20 -36 l-8 14 q8 12 8 22 z" fill="#fff" opacity=".16"/>' +
        '<path d="M48 198 q8 -24 32 -30 l20 -5 l20 5 q24 6 32 30 q-6 12 -12 10 q-18 -10 -40 -10 q-22 0 -40 10 q-6 2 -12 -10 z" fill="' + c.c1 + '"/>' +
        '<path d="M48 198 q52 22 104 0 l-4 10 q-48 20 -96 0 z" fill="#fff" opacity=".9"/>' +
        '<path d="M78 170 l22 16 l22 -16 l6 8 l-28 22 l-28 -22 z" fill="#fff" opacity=".96"/>' +
        '<path d="M100 190 q-16 4 -22 20 q12 -8 22 -8 q10 0 22 8 q-6 -16 -22 -20 z" fill="' + c.c2 + '"/>' +
        '<path d="M100 196 q4 18 0 34 q-2 8 -6 10 q4 -16 2 -30 q-1 -8 4 -14 z" fill="' + c.c2 + '"/>' +
        '<circle cx="100" cy="199" r="4.6" fill="#ffe9a8" stroke="#fff" stroke-width="1.4"/>' +
        '<path d="M60 210 q14 6 22 4" stroke="' + c.c2 + '" stroke-width="2" opacity=".6" fill="none"/>' +
        '<path d="M140 210 q-14 6 -22 4" stroke="' + c.c2 + '" stroke-width="2" opacity=".6" fill="none"/>';
    }
    if (variant === 'hidden') {
      return '<path d="M34 240 q2 -38 36 -50 l30 -8 l30 8 q34 12 36 50 z" fill="url(#hid' + v.uid + ')"/>' +
        '<path d="M74 182 l26 22 l26 -22 l8 10 l-34 30 l-34 -30 z" fill="#fff" opacity=".85"/>' +
        '<path d="M100 190 l-6 10 l-10 2 l8 8 l-2 10 l10 -6 l10 6 l-2 -10 l8 -8 l-10 -2 z" fill="' + c.c1 + '" stroke="#fff" stroke-width="1.2"/>' +
        '<path d="M40 208 q60 -22 120 0" fill="none" stroke="#fff" stroke-width="2" opacity=".5"/>';
    }
    return '<path d="M32 240 q4 -38 36 -50 l32 -10 l32 10 q32 12 36 50 z" fill="url(#uni' + v.uid + ')"/>' +
      '<path d="M40 240 q0 -26 16 -40 l8 8 q-8 16 -8 32 z" fill="' + c.jacket2 + '" opacity=".85"/>' +
      '<path d="M160 240 q0 -26 -16 -40 l-8 8 q8 16 8 32 z" fill="' + c.jacket2 + '" opacity=".85"/>' +
      '<path d="M76 184 l24 26 l24 -26 l9 7 l-33 36 l-33 -36 z" fill="#f4f6ff"/>' +
      '<path d="M76 184 l24 26 l-10 11 l-22 -30 z" fill="' + c.jacket2 + '"/>' +
      '<path d="M124 184 l-24 26 l10 11 l22 -30 z" fill="' + c.jacket2 + '"/>' +
      '<path d="M100 210 l-11 10 l0 14 l11 -9 l11 9 l0 -14 z" fill="' + c.ribbon + '"/>' +
      '<circle cx="100" cy="219" r="3.4" fill="#fff" opacity=".9"/>' +
      '<path d="M55 224 h14" stroke="#fff" stroke-width="2" opacity=".22"/>' +
      '<path d="M131 224 h14" stroke="#fff" stroke-width="2" opacity=".22"/>';
  }

  function svgChar(id, opts) {
    var c = CHAR_BY_ID[id];
    if (!c) return '';
    opts = opts || {};
    var variant = opts.variant || 'uniform';
    if (variant === 'hanbok' && !opts.force) { /* allowed */ }
    /* every insert gets its own gradient ids: re-using a cached string would
       duplicate ids in the document and, once one copy was removed, the
       surviving SVG would lose its fills (they resolve to the first def). */
    var uid = 'c' + (++svgSeq) + '_' + id;
    var v = { uid: uid };
    var glow = variant === 'hidden' ? '#fff6c9' : c.c1;
    var svg = '<svg viewBox="0 0 200 248" xmlns="http://www.w3.org/2000/svg" class="v7-svg ' + (opts.cls || '') + '" role="img" aria-label="' + esc(c.name) + '">' +
      '<defs>' +
      '<linearGradient id="hair' + uid + '" x1="0" y1="0" x2="0.4" y2="1">' +
      '<stop offset="0" stop-color="' + c.hair + '"/><stop offset="1" stop-color="' + c.hair2 + '"/></linearGradient>' +
      '<radialGradient id="eye' + uid + '" cx="0.4" cy="0.32" r="0.75">' +
      '<stop offset="0" stop-color="#ffffff"/><stop offset="0.28" stop-color="' + c.eye + '"/>' +
      '<stop offset="1" stop-color="#2a1f52"/></radialGradient>' +
      '<linearGradient id="uni' + uid + '" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0" stop-color="' + c.jacket2 + '"/><stop offset="0.55" stop-color="' + c.jacket + '"/>' +
      '<stop offset="1" stop-color="' + c.jacket2 + '"/></linearGradient>' +
      '<linearGradient id="han' + uid + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="' + c.c1 + '"/><stop offset="1" stop-color="' + c.c2 + '"/></linearGradient>' +
      '<linearGradient id="hid' + uid + '" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0" stop-color="#ffffff"/><stop offset="0.5" stop-color="#ffeaa6"/><stop offset="1" stop-color="#ffffff"/></linearGradient>' +
      '<radialGradient id="skin' + uid + '" cx="0.4" cy="0.3" r="0.9">' +
      '<stop offset="0" stop-color="#fff3e9"/><stop offset="1" stop-color="' + c.skin + '"/></radialGradient>' +
      '<radialGradient id="aura' + uid + '" cx="0.5" cy="0.5" r="0.5">' +
      '<stop offset="0" stop-color="' + glow + '" stop-opacity="0.55"/><stop offset="1" stop-color="' + glow + '" stop-opacity="0"/></radialGradient>' +
      '</defs>' +
      '<ellipse cx="100" cy="140" rx="92" ry="104" fill="url(#aura' + uid + ')" opacity="' + (variant === 'hidden' ? '.85' : '.5') + '"/>' +
      hairBack(c, v) +
      '<path d="M90 150 h20 v34 h-20 z" fill="' + c.skin2 + '"/>' +
      '<path d="M88 152 q12 10 24 0 v-6 h-24 z" fill="' + c.skin2 + '" opacity=".7"/>' +
      '<ellipse cx="100" cy="112" rx="46" ry="50" fill="url(#skin' + uid + ')"/>' +
      '<ellipse cx="55" cy="120" rx="6" ry="9" fill="' + c.skin + '"/>' +
      '<ellipse cx="145" cy="120" rx="6" ry="9" fill="' + c.skin + '"/>' +
      face(c, v) +
      hairFront(c, v) +
      accessory(c, v) +
      outfit(c, variant, v) +
      (variant === 'hidden' ? '<g opacity=".9"><path d="M100 42 l4 9 l10 1 l-7 7 l2 10 l-9 -5 l-9 5 l2 -10 l-7 -7 l10 -1 z" fill="#fff" stroke="#ffe066" stroke-width="1"/></g>' : '') +
      '</svg>';
    return svg;
  }

  function portrait(id, opts) {
    opts = opts || {};
    var c = CHAR_BY_ID[id];
    if (!c) return '';
    var w = opts.w || 96;
    return '<span class="v7-portrait' + (opts.cls ? ' ' + opts.cls : '') + '" style="width:' + w + 'px">' +
      '<i class="v7-portrait-bg" style="--k1:' + c.c1 + ';--k2:' + c.c2 + '"></i>' +
      svgChar(id, { variant: opts.variant || 'uniform', cls: 'v7-svg-face' }) + '</span>';
  }

  /* ======================================================================
     2. SKINS, SHAPES, TITLES
     ====================================================================== */
  var CHAR_NOTE_SKINS = CHARACTERS.map(function (c) {
    return { id: 'cn_' + c.id, name: '노트 · ' + c.name, rarity: 'rare', genre: '*', shape: c.shape,
      c1: c.c1, c2: c.c2, glow: 22, desc: c.name + ' 전용 노트', char: c.id };
  });
  var TAEGEUK_SKIN = { id: 'taegeuk', name: '태극 문양', rarity: 'legend', genre: '*', shape: 'taegeuk',
    c1: '#3b6bff', c2: '#ff3b4e', glow: 30, desc: '태극 문양 노트 · 음양의 리듬' };
  var HANBOK_SKINS = CHARACTERS.map(function (c) {
    return { id: 'hanbok_' + c.id, name: c.name + ' · 한복', rarity: 'legend', char: c.id,
      c1: c.c1, c2: c.c2, desc: c.name + ' 한복 스킨' };
  });
  var BOSS_SHAPES = CHARACTERS.map(function (c) {
    return { id: 'bs_' + c.id, name: '보스 노트 · ' + c.name, rarity: 'rare', shape: c.shape,
      c1: c.c1, c2: c.c2, glow: 26, desc: c.alias + ' 노트 모양', stage: c.stage };
  });

  var MODES = [
    { id: 'solo', name: '솔로' }, { id: 'ranked', name: '랭킹전' }, { id: 'friendly', name: '친선전' },
    { id: 'item', name: '아이템전' }, { id: 'team2', name: '2대2' }, { id: 'team4', name: '4대4' },
    { id: 'coop', name: '협동' }
  ];
  function allTitles() {
    var out = [];
    for (var s = 1; s <= 11; s++) {
      out.push({ id: 'stage' + s, group: 'stage', name: s === 11 ? 'FINAL STAGE 정복자' : '스테이지 ' + s + ' 정복자', desc: 'STAGE ' + s + ' PERFECT GAME' });
    }
    MODES.forEach(function (m) {
      out.push({ id: 'mode_' + m.id, group: 'mode', name: m.name + ' 퍼펙트', desc: m.name + ' 모드 PERFECT GAME' });
    });
    var songs = (window.RHYTHM_SONGS || []);
    songs.forEach(function (sg) {
      if (sg.practice) return;
      out.push({ id: 'song_' + sg.key, group: 'song', name: '「' + sg.title + '」 퍼펙트', desc: sg.title + ' PERFECT GAME', song: sg.key });
    });
    return out;
  }
  var TITLES = allTitles();
  var TITLE_BY_ID = {};
  TITLES.forEach(function (t) { TITLE_BY_ID[t.id] = t; });

  /* ======================================================================
     3. PROGRESS
     ====================================================================== */
  function defaults() {
    return {
      starter: [], startersDone: false, chars: {}, charEq: '',
      charSkin: {}, variant: 'uniform', hidden: false,
      bossShape: {}, bossShapeEq: '',
      titles: {}, admin: false, eventsSeen: {}, claimedEvents: {},
      bossClearedAll: false
    };
  }
  function p7() {
    var p = prog();
    if (!p) return null;
    var v = p.v7;
    if (!v || typeof v !== 'object') v = p.v7 = {};
    var d = defaults();
    Object.keys(d).forEach(function (k) {
      if (v[k] === undefined) v[k] = (d[k] && typeof d[k] === 'object' && !Array.isArray(d[k])) ? JSON.parse(JSON.stringify(d[k])) : d[k];
    });
    ['chars', 'charSkin', 'bossShape', 'titles', 'claimedEvents'].forEach(function (k) {
      if (!v[k] || typeof v[k] !== 'object') v[k] = {};
    });
    if (!Array.isArray(v.starter)) v.starter = [];
    if (v.admin && (p.gems || 0) < 999999999) p.gems = 999999999;
    return v;
  }
  function hasChar(id) { var v = p7(); return !!(v && v.chars[id]); }
  function ownedChars() { var v = p7(); return CHARACTERS.filter(function (c) { return v && v.chars[c.id]; }); }
  function equipChar(id) {
    var v = p7(); if (!v || !v.chars[id]) return false;
    v.charEq = id; save(); return true;
  }
  function equippedChar() {
    var v = p7();
    if (!v) return CHARACTERS[0];
    return CHAR_BY_ID[v.charEq] || ownedChars()[0] || null;
  }
  function variantOf() {
    var v = p7();
    if (!v) return 'uniform';
    if (v.variant === 'hidden' && !v.hidden) return 'uniform';
    if (v.variant === 'hanbok' && equippedChar() && !v.charSkin['hanbok_' + equippedChar().id]) return 'uniform';
    return v.variant || 'uniform';
  }

  function ensureStarter() {
    var v = p7(); if (!v) return false;
    if (v.startersDone && v.starter.length) return true;
    openStarter(); return false;
  }

  /* ======================================================================
     4. MODALS: starter · characters · pre-play · titles · events
     ====================================================================== */
  function injectUI() {
    var app = $('#app');
    if (!app || $('#modalStarter')) return;

    var html = '';
    /* starter pick */
    html += '<div id="modalStarter" class="modal v7modal"><div class="sheet wide">' +
      '<h3>🎹 스타터 캐릭터 선택 <span class="v7step">1 / 1</span></h3>' +
      '<p class="sub">처음 시작하는 플레이어는 <b>10명 중 2명</b>을 고를 수 있어요. 나머지 8명은 보스 스테이지를 클리어하면 해금됩니다.</p>' +
      '<div class="v7chgrid" id="starterGrid"></div>' +
      '<div class="v7pickbar"><span id="starterCount">0 / 2 선택</span>' +
      '<button id="btnStarterGo" class="btn primary" disabled>선택 완료</button></div>' +
      '</div></div>';

    /* character gallery */
    html += '<div id="modalChars" class="modal v7modal"><div class="sheet wide">' +
      '<h3>🧑‍🎤 캐릭터 <span class="v7count" id="charCount">0/10</span></h3>' +
      '<p class="sub">보유 캐릭터를 장착하면 플레이 중 <b>전용 타격 이펙트</b>가 터져요. 스킨은 교복 · 한복 · 히든.</p>' +
      '<div class="v7variants" id="charVariants"></div>' +
      '<div class="v7chgrid" id="charGrid"></div>' +
      '<button class="btn close" id="btnCharsClose">닫기</button>' +
      '</div></div>';

    /* pre-play selector */
    html += '<div id="modalPick" class="modal v7modal"><div class="sheet wide">' +
      '<h3>🎭 캐릭터 선택</h3>' +
      '<p class="sub" id="pickSongLine">이번 곡을 함께할 캐릭터를 골라요.</p>' +
      '<div class="v7chgrid" id="pickGrid"></div>' +
      '<div class="v7pickbar"><button id="btnPickCancel" class="btn">취소</button>' +
      '<button id="btnPickGo" class="btn primary">이 캐릭터로 시작</button></div>' +
      '</div></div>';

    /* titles */
    html += '<div id="modalTitles" class="modal v7modal"><div class="sheet wide">' +
      '<h3>🏷 칭호 <span class="v7count" id="titleCount">0</span></h3>' +
      '<p class="sub">각 스테이지 · 곡 · 모드에서 <b>PERFECT GAME</b>을 달성하면 칭호를 얻어요. <b>모든 칭호</b>를 모으면 히든 스킨이 열립니다.</p>' +
      '<div class="v7hidden" id="hiddenCard"></div>' +
      '<div class="v7tabs" id="titleTabs"><button data-tgroup="stage" class="on">스테이지</button><button data-tgroup="song">곡</button><button data-tgroup="mode">모드</button></div>' +
      '<div class="v7titlelist" id="titleList"></div>' +
      '<button class="btn close" id="btnTitlesClose">닫기</button>' +
      '</div></div>';

    /* events */
    html += '<div id="modalEvents" class="modal v7modal"><div class="sheet">' +
      '<h3>🎉 이벤트</h3><p class="sub">관리자가 여는 라이브 이벤트예요. 기간 안에 보상을 받아가세요.</p>' +
      '<div id="eventList" class="v7events"><div class="lb-empty">불러오는 중…</div></div>' +
      '<button class="btn close" id="btnEventsClose">닫기</button>' +
      '</div></div>';

    app.insertAdjacentHTML('beforeend', html);

    $('#btnStarterGo').addEventListener('click', confirmStarter);
    $('#btnCharsClose').addEventListener('click', function () { closeModal('modalChars'); });
    $('#btnPickCancel').addEventListener('click', cancelPick);
    $('#btnPickGo').addEventListener('click', confirmPick);
    $('#btnTitlesClose').addEventListener('click', function () { closeModal('modalTitles'); });
    $('#btnEventsClose').addEventListener('click', function () { closeModal('modalEvents'); });
    $$('#titleTabs button').forEach(function (b) {
      b.addEventListener('click', function () {
        $$('#titleTabs button').forEach(function (x) { x.classList.remove('on'); });
        b.classList.add('on');
        renderTitles(b.dataset.tgroup);
      });
    });
    bindTiles();
  }

  function bindTiles() {
    var home = $('#scrHome');
    if (!home) return;
    var tiles = home.querySelector('.tiles');
    if (!tiles || $('#btnV7Chars')) return;
    var sect = document.createElement('div');
    sect.className = 'sect';
    sect.textContent = 'v7 · 캐릭터 & 칭호';
    var box = document.createElement('div');
    box.className = 'tiles v7tiles';
    box.innerHTML =
      '<button class="tile" id="btnV7Chars"><em>🧑‍🎤</em><span>캐릭터</span><i id="v7CharTag">10명</i></button>' +
      '<button class="tile" id="btnV7Titles"><em>🏷</em><span>칭호</span><i id="v7TitleTag">0</i></button>' +
      '<button class="tile" id="btnV7Events"><em>🎉</em><span>이벤트</span><i id="v7EventTag">보상</i></button>' +
      '<button class="tile" id="btnV7Final"><em>👑</em><span>FINAL STAGE</span><i>10 보스 총공격</i></button>';
    var anchor = home.querySelector('#btnRedeemOpen');
    var foot = home.querySelector('.homefoot');
    if (foot && foot.parentNode) {
      foot.parentNode.insertBefore(sect, foot);
      foot.parentNode.insertBefore(box, foot);
    } else if (anchor) {
      anchor.parentNode.insertBefore(box, anchor);
    }
    $('#btnV7Chars').addEventListener('click', openChars);
    $('#btnV7Titles').addEventListener('click', function () { openModal('modalTitles'); renderTitles('stage'); });
    $('#btnV7Events').addEventListener('click', openEvents);
    $('#btnV7Final').addEventListener('click', function () {
      var p = prog();
      if (p && window.__rhythm && window.__rhythm.startBoss) {
        if (!window.__rhythm.bossUnlocked(11)) { toast('STAGE 1~10을 모두 클리어하면 열려요'); return; }
        window.__rhythm.startBoss(11);
      }
    });
    refreshHomeBadges();
  }

  function refreshHomeBadges() {
    var v = p7(); if (!v) return;
    var cs = $('#v7CharTag');
    if (cs) cs.textContent = Object.keys(v.chars).length + '/10';
    var tt = $('#v7TitleTag');
    if (tt) tt.textContent = Object.keys(v.titles).length + '/' + TITLES.length;
    var et = $('#v7EventTag');
    if (et) et.textContent = v.lastEventCount ? (v.lastEventCount + '개') : '보상';
  }

  /* --------------------------- starter pick ----------------------------- */
  var starterSel = [];
  function openStarter() {
    var v = p7(); if (!v) return;
    starterSel = [];
    var grid = $('#starterGrid');
    if (!grid) return;
    grid.innerHTML = '';
    CHARACTERS.forEach(function (c) {
      var card = document.createElement('button');
      card.type = 'button';
      card.className = 'v7chcard';
      card.dataset.id = c.id;
      card.style.setProperty('--k1', c.c1);
      card.style.setProperty('--k2', c.c2);
      card.innerHTML = portrait(c.id, { w: 96 }) +
        '<b>' + c.name + ' <small>' + c.en + '</small></b>' +
        '<i>' + c.alias + '</i>' +
        '<em>' + c.quote + '</em>' +
        '<span class="v7tick">✓</span>';
      card.addEventListener('click', function () {
        var at = starterSel.indexOf(c.id);
        if (at >= 0) starterSel.splice(at, 1);
        else {
          if (starterSel.length >= 2) { toast('2명까지만 고를 수 있어요'); return; }
          starterSel.push(c.id);
        }
        $$('#starterGrid .v7chcard').forEach(function (el) {
          el.classList.toggle('on', starterSel.indexOf(el.dataset.id) >= 0);
        });
        $('#starterCount').textContent = starterSel.length + ' / 2 선택';
        $('#btnStarterGo').disabled = starterSel.length !== 2;
      });
      grid.appendChild(card);
    });
    $('#starterCount').textContent = '0 / 2 선택';
    $('#btnStarterGo').disabled = true;
    openModal('modalStarter');
  }
  function confirmStarter() {
    var v = p7(); if (!v || starterSel.length !== 2) return;
    v.starter = starterSel.slice();
    v.startersDone = true;
    starterSel.forEach(function (id) {
      v.chars[id] = true;
      v.charSkin['uni_' + id] = true;
    });
    v.charEq = v.charEq && v.chars[v.charEq] ? v.charEq : v.starter[0];
    save();
    closeModal('modalStarter');
    toast('스타터 캐릭터 ' + v.starter.map(function (id) { return CHAR_BY_ID[id].name; }).join(' · ') + ' 선택 완료!', 3800);
    refreshHomeBadges();
    renderChars();
  }

  /* ------------------------- character gallery -------------------------- */
  function openChars() {
    renderChars();
    openModal('modalChars');
  }
  function renderChars() {
    var real = p7();
    var v = real || { chars: {}, charSkin: {}, variant: 'uniform', hidden: false, starter: [], startersDone: false };
    var grid = $('#charGrid');
    if (!grid) return;
    var cc = $('#charCount');
    if (cc) cc.textContent = Object.keys(v.chars).length + '/10';
    var eq = equippedChar();
    var vr = $('#charVariants');
    if (vr) {
      var hasHan = eq && v.charSkin['hanbok_' + eq.id];
      vr.innerHTML =
        '<button data-v="uniform" class="' + (variantOf() === 'uniform' ? 'on' : '') + '">교복</button>' +
        '<button data-v="hanbok" class="' + (variantOf() === 'hanbok' ? 'on' : '') + (hasHan ? '' : ' off') + '">한복' + (hasHan ? '' : ' 🔒') + '</button>' +
        '<button data-v="hidden" class="' + (variantOf() === 'hidden' ? 'on' : '') + (v.hidden ? '' : ' off') + '">히든' + (v.hidden ? '' : ' 🔒') + '</button>';
      $$('#charVariants button').forEach(function (b) {
        b.addEventListener('click', function () {
          var want = b.dataset.v;
          if (want === 'hanbok' && !(eq && v.charSkin['hanbok_' + eq.id])) { toast('한복 스킨은 뽑기에서 얻을 수 있어요'); return; }
          if (want === 'hidden' && !v.hidden) { toast('모든 칭호를 모으면 히든 스킨이 열려요'); return; }
          v.variant = want; save(); renderChars(); toast('스킨 · ' + (want === 'uniform' ? '교복' : want === 'hanbok' ? '한복' : '히든'));
        });
      });
    }
    grid.innerHTML = '';
    CHARACTERS.forEach(function (c) {
      var owned = !!v.chars[c.id];
      var card = document.createElement('button');
      card.type = 'button';
      card.className = 'v7chcard' + (owned ? '' : ' locked') + (eq && eq.id === c.id ? ' on' : '');
      card.style.setProperty('--k1', c.c1);
      card.style.setProperty('--k2', c.c2);
      card.innerHTML = (owned ? portrait(c.id, { w: 96, variant: eq && eq.id === c.id ? variantOf() : 'uniform' })
        : '<span class="v7-lockportrait">🔒</span>') +
        '<b>' + (owned ? c.name : '???') + ' <small>' + c.en + '</small></b>' +
        '<i>' + c.alias + '</i>' +
        '<em>' + (owned ? c.quote : 'STAGE ' + c.stage + ' 클리어로 해금') + '</em>' +
        '<span class="v7tick">' + (eq && eq.id === c.id ? '장착' : '') + '</span>';
      card.addEventListener('click', function () {
        if (!owned) {
          if (c.stage <= 8) toast('STAGE ' + c.stage + '를 클리어하면 ' + c.name + '가 열려요');
          else toast('STAGE ' + c.stage + ' 클리어 보상으로 열려요');
          return;
        }
        if (!p7()) { toast('로그인하면 캐릭터를 사용할 수 있어요'); return; }
        equipChar(c.id);
        renderChars();
        toast(c.name + ' 장착! 타격 이펙트가 바뀌어요');
      });
      grid.appendChild(card);
    });
  }

  /* --------------------------- pre-play pick ---------------------------- */
  var pickCtx = null;
  var pickSel = '';
  function gate(song, diff, note, opts) {
    var v = p7(); if (!v) return false;
    if (!v.startersDone || !v.starter.length) { openStarter(); return true; }
    if (opts && opts.__charOk) return false;
    /* a room battle starts from its own lobby — no second character sheet there */
    var room = document.getElementById('scrRoom');
    if (room && room.classList.contains('is-active')) return false;
    pickCtx = { song: song, diff: diff, note: note, opts: opts || {} };
    pickSel = v.charEq && v.chars[v.charEq] ? v.charEq : (ownedChars()[0] || CHARACTERS[0]).id;
    renderPick();
    openModal('modalPick');
    return true;
  }
  function renderPick() {
    var v = p7(); if (!v || !pickCtx) return;
    var line = $('#pickSongLine');
    if (line) line.textContent = '「' + (pickCtx.song && pickCtx.song.title ? pickCtx.song.title : '이번 곡') + '」 · ' + (pickCtx.opts.mode === 'boss' ? '보스전' : '플레이') + '을 함께할 캐릭터';
    var grid = $('#pickGrid');
    if (!grid) return;
    grid.innerHTML = '';
    CHARACTERS.forEach(function (c) {
      var owned = !!v.chars[c.id];
      var card = document.createElement('button');
      card.type = 'button';
      card.className = 'v7chcard small' + (owned ? '' : ' locked') + (pickSel === c.id ? ' on' : '');
      card.style.setProperty('--k1', c.c1);
      card.style.setProperty('--k2', c.c2);
      card.innerHTML = (owned ? portrait(c.id, { w: 74, variant: c.id === (v.charEq || '') ? variantOf() : 'uniform' })
        : '<span class="v7-lockportrait">🔒</span>') +
        '<b>' + (owned ? c.name : '???') + '</b><i>' + c.alias + '</i>';
      card.addEventListener('click', function () {
        if (!owned) { toast('아직 잠긴 캐릭터예요'); return; }
        pickSel = c.id;
        $$('#pickGrid .v7chcard').forEach(function (el) { el.classList.toggle('on', el.dataset.pick === c.id); });
        renderPick();
      });
      card.dataset.pick = c.id;
      grid.appendChild(card);
    });
  }
  function cancelPick() {
    pickCtx = null;
    closeModal('modalPick');
  }
  function confirmPick() {
    var v = p7(); if (!v || !pickCtx) return;
    if (pickSel && v.chars[pickSel]) { v.charEq = pickSel; save(); }
    var ctx = pickCtx;
    pickCtx = null;
    closeModal('modalPick');
    var E = api();
    if (E && E.start) {
      var o = {};
      Object.keys(ctx.opts || {}).forEach(function (k) { o[k] = ctx.opts[k]; });
      o.__charOk = true;
      E.start(ctx.song, ctx.diff, ctx.note, o);
    }
  }

  /* ------------------------------ titles -------------------------------- */
  function renderTitles(group) {
    var v = p7(); if (!v) return;
    var list = $('#titleList');
    if (!list) return;
    group = group || 'stage';
    var cnt = $('#titleCount');
    if (cnt) cnt.textContent = Object.keys(v.titles).length + ' / ' + TITLES.length;
    var hc = $('#hiddenCard');
    if (hc) {
      hc.innerHTML = '<span class="v7hidden-ico">' + (v.hidden ? '✨' : '🔒') + '</span>' +
        '<div><b>히든 스킨</b><small>' + (v.hidden ? '해금 완료 · 캐릭터 화면에서 장착하세요' : '모든 칭호 ' + TITLES.length + '개를 모으면 자동 해금 (' + Object.keys(v.titles).length + '/' + TITLES.length + ')') + '</small></div>';
      hc.classList.toggle('on', !!v.hidden);
    }
    var rows = TITLES.filter(function (t) { return t.group === group; });
    list.innerHTML = '';
    rows.forEach(function (t) {
      var got = !!v.titles[t.id];
      var d = document.createElement('div');
      d.className = 'v7titlerow' + (got ? ' got' : '');
      d.innerHTML = '<b>' + (got ? '🏷 ' + esc(t.name) : '🔒 ???') + '</b><small>' + esc(got ? t.desc : (group === 'song' ? '해당 곡 PERFECT GAME' : t.desc)) + '</small>';
      list.appendChild(d);
    });
  }
  function awardTitle(id) {
    var v = p7(); if (!v || !id || v.titles[id]) return false;
    v.titles[id] = true;
    save();
    return true;
  }
  function checkHidden() {
    var v = p7(); if (!v || v.hidden) return false;
    if (Object.keys(v.titles).length >= TITLES.length) {
      v.hidden = true;
      CHARACTERS.forEach(function (c) { v.charSkin['hanbok_' + c.id] = true; });
      save();
      toast('🎉 모든 칭호 달성! 히든 스킨이 해금되었습니다', 5200);
      return true;
    }
    return false;
  }

  /* ------------------------------ events -------------------------------- */
  function apiFetch(path, body) {
    var opt = { method: body === undefined ? 'GET' : 'POST', headers: {} };
    try {
      var t = window.localStorage.getItem('rhythm.token') || window.sessionStorage.getItem('rhythm.token') || '';
      if (t) opt.headers['X-Session'] = t;
    } catch (e) {}
    if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
    return fetch('api/' + path, opt).then(function (r) { return r.json().catch(function () { return { ok: false }; }); });
  }
  var eventsCache = [];
  function openEvents() {
    openModal('modalEvents');
    loadEvents();
  }
  function loadEvents() {
    var box = $('#eventList');
    if (!box) return;
    apiFetch('events').then(function (j) {
      eventsCache = (j && j.events) || [];
      var v = p7(); if (v) { v.lastEventCount = eventsCache.filter(function (e) { return !e.claimed; }).length; }
      renderEvents();
      refreshHomeBadges();
    }).catch(function () {
      box.innerHTML = '<div class="lb-empty">이벤트를 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</div>';
    });
  }
  function renderEvents() {
    var box = $('#eventList');
    if (!box) return;
    if (!eventsCache.length) { box.innerHTML = '<div class="lb-empty">진행 중인 이벤트가 없어요.</div>'; return; }
    box.innerHTML = '';
    eventsCache.forEach(function (ev) {
      var d = document.createElement('div');
      d.className = 'v7event' + (ev.claimed ? ' done' : '');
      d.innerHTML = '<div class="v7event-top"><b>' + esc(ev.title) + '</b><span>' + esc(ev.period || '') + '</span></div>' +
        '<p>' + esc(ev.body || '') + '</p>' +
        '<div class="v7event-foot"><span class="v7rw">💎 ' + fmt(ev.reward_gems || 0) + (ev.reward_item ? ' · ' + esc(ev.reward_item) : '') + '</span>' +
        '<button class="btn small ' + (ev.claimed ? '' : 'primary') + '" ' + (ev.claimed ? 'disabled' : '') + '>' +
        (ev.claimed ? '수령 완료' : '보상 받기') + '</button></div>';
      var btn = d.querySelector('button');
      if (btn && !ev.claimed) {
        btn.addEventListener('click', function () { claimEvent(ev, btn); });
      }
      box.appendChild(d);
    });
  }
  function claimEvent(ev, btn) {
    btn.disabled = true;
    btn.textContent = '받는 중…';
    apiFetch('event/claim', { id: ev.id }).then(function (j) {
      if (!j || !j.ok) {
        btn.disabled = false;
        btn.textContent = '보상 받기';
        toast(j && j.error === 'already' ? '이미 받은 이벤트예요' : '보상을 받지 못했어요');
        return;
      }
      ev.claimed = true;
      var p = prog();
      var v = p7();
      if (p && j.user && typeof j.user.gems === 'number') p.gems = j.user.gems;
      if (p && j.progress && typeof j.progress === 'object') {
        Object.keys(j.progress).forEach(function (k) {
          if (k === 'gems' && v && v.admin) return;
          p[k] = j.progress[k];
        });
      }
      if (p && v && v.admin) p.gems = Math.max(p.gems || 0, 999999999);
      else if (p && !(j.user && typeof j.user.gems === 'number')) p.gems = (p.gems || 0) + (ev.reward_gems || 0);
      save();
      try { if (window.__rhythm && window.__rhythm.syncTopBar) window.__rhythm.syncTopBar(); } catch (e) {}
      renderEvents();
      toast('🎉 ' + ev.title + ' 보상 수령! 보석 +' + fmt(ev.reward_gems || 0), 4000);
    }).catch(function () {
      btn.disabled = false;
      btn.textContent = '보상 받기';
      toast('보상을 받지 못했어요 · 잠시 뒤 다시');
    });
  }

  /* ======================================================================
     5. GACHA (character skins + boss note shapes)
     ====================================================================== */
  function openGachaTab(tab) {
    var sheet = $('#modalGacha .sheet');
    if (!sheet) return;
    var pane = $('#v7gachaPane');
    if (!pane) return;
    var isNote = tab === 'note';
    ['#gachaGenres', '#gachaResult', '#gachaOwned'].forEach(function (sel) {
      var el = $(sel); if (el) el.style.display = isNote ? '' : 'none';
    });
    var h4 = sheet.querySelector('h4');
    if (h4) h4.style.display = isNote ? '' : 'none';
    var row = sheet.querySelector('.gacha-row');
    if (row) row.style.display = isNote ? '' : 'none';
    pane.style.display = isNote ? 'none' : '';
    $$('#v7gachaTabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.gtab === tab); });
    if (!isNote) renderV7Gacha(tab);
  }
  function injectGacha() {
    var sheet = $('#modalGacha .sheet');
    if (!sheet || $('#v7gachaTabs')) return;
    var sub = sheet.querySelector('p.sub');
    var tabs = document.createElement('div');
    tabs.className = 'v7tabs';
    tabs.id = 'v7gachaTabs';
    tabs.innerHTML = '<button data-gtab="note" class="on">노트 스킨</button><button data-gtab="char">캐릭터 스킨</button><button data-gtab="boss">보스 노트</button>';
    if (sub && sub.nextSibling) sheet.insertBefore(tabs, sub.nextSibling);
    else sheet.insertBefore(tabs, sheet.firstChild);
    var pane = document.createElement('div');
    pane.id = 'v7gachaPane';
    pane.style.display = 'none';
    pane.innerHTML =
      '<p class="sub" id="v7gachaDesc"></p>' +
      '<div class="gacha-row">' +
      '<button id="v7PullFree" class="btn primary">🎁 오늘의 무료 뽑기</button>' +
      '<button id="v7Pull1" class="btn">1회 · 100💎</button>' +
      '<button id="v7Pull10" class="btn">10회 · 1,000💎</button></div>' +
      '<div class="gacha-result" id="v7GachaResult"></div>' +
      '<h4 id="v7OwnHead">보유</h4><div class="skin-grid2" id="v7Owned"></div>';
    var close = sheet.querySelector('.btn.close');
    if (close) sheet.insertBefore(pane, close); else sheet.appendChild(pane);
    $$('#v7gachaTabs button').forEach(function (b) {
      b.addEventListener('click', function () { openGachaTab(b.dataset.gtab); });
    });
    $('#v7Pull1').addEventListener('click', function () { v7Pull(1); });
    $('#v7Pull10').addEventListener('click', function () { v7Pull(10); });
    $('#v7PullFree').addEventListener('click', function () { v7Pull(1, true); });
  }
  var gachaTab = 'char';
  function freeDrawAvailable() {
    var p = prog();
    var d = new Date();
    var key = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    return !p || p.gachaDay !== key;
  }
  function v7Pull(times, free) {
    var p = prog(); var v = p7();
    if (!p || !v) return;
    var tab = $('#v7gachaTabs .on') ? $('#v7gachaTabs .on').dataset.gtab : 'char';
    if (tab === 'note') { /* the v6 pane owns note pulls */ }
    var isFree = !!free && freeDrawAvailable();
    var cost = times === 10 ? 1000 : 100;
    if (!isFree && (p.gems || 0) < cost) { toast('보석이 부족해요 · 출석·퀘스트·이벤트로 모아보세요'); return; }
    if (isFree) {
      var d = new Date();
      p.gachaDay = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    } else p.gems = (p.gems || 0) - cost;
    var results = [];
    var gotGood = false;
    for (var i = 0; i < times; i++) {
      var item = null, dup = false;
      if (tab === 'char') {
        var pool = HANBOK_SKINS.filter(function (s) { return !v.charSkin[s.id]; });
        if (times === 10 && i === 9 && !gotGood) {
          if (!pool.length) pool = HANBOK_SKINS;
          item = pool[Math.floor(Math.random() * pool.length)];
        } else {
          var all = HANBOK_SKINS;
          item = all[Math.floor(Math.random() * all.length)];
        }
        dup = !!v.charSkin[item.id];
        if (dup) p.gems = (p.gems || 0) + 30;
        else { v.charSkin[item.id] = true; gotGood = true; }
      } else {
        item = BOSS_SHAPES[Math.floor(Math.random() * BOSS_SHAPES.length)];
        dup = !!v.bossShape[item.id];
        if (dup) p.gems = (p.gems || 0) + 30;
        else { v.bossShape[item.id] = true; gotGood = true; }
      }
      results.push({ item: item, dup: dup, tab: tab });
    }
    save();
    try { if (window.__rhythm && window.__rhythm.syncTopBar) window.__rhythm.syncTopBar(); } catch (e) {}
    renderV7Results(results);
    renderV7Gacha(tab);
    var news = results.filter(function (r) { return !r.dup; }).length;
    toast((isFree ? '무료 뽑기! ' : times + '회 뽑기! ') + '새 아이템 ' + news + '개 · 중복 보석 +' + ((times - news) * 30), 4200);
  }
  function renderV7Results(results) {
    var box = $('#v7GachaResult');
    if (!box) return;
    box.innerHTML = '';
    results.forEach(function (r, i) {
      var card = document.createElement('div');
      card.className = 'gcard ' + (r.item.rarity || 'rare');
      card.style.animationDelay = (i * 40) + 'ms';
      if (r.tab === 'char') card.innerHTML = portrait(r.item.char, { w: 58, variant: 'hanbok' });
      else {
        var cv = document.createElement('canvas');
        cv.width = 120; cv.height = 56;
        card.appendChild(cv);
        try { paintShape(cv, r.item.shape, r.item.c1, r.item.c2); } catch (e) {}
      }
      var b = document.createElement('b'); b.textContent = r.item.name; card.appendChild(b);
      var sm = document.createElement('small'); sm.textContent = r.dup ? '+30💎' : 'NEW'; card.appendChild(sm);
      var tag = document.createElement('span'); tag.className = r.dup ? 'dup' : 'new'; tag.textContent = r.dup ? '중복' : 'NEW'; card.appendChild(tag);
      if (!r.dup) {
        card.addEventListener('click', function () {
          if (r.tab === 'char') { v7Equip('char', r.item); }
          else v7Equip('boss', r.item);
        });
      }
      box.appendChild(card);
    });
  }
  function renderV7Gacha(tab) {
    var v = p7(); if (!v) return;
    gachaTab = tab;
    var free = freeDrawAvailable();
    var fb = $('#v7PullFree');
    if (fb) { fb.disabled = !free; fb.textContent = free ? '🎁 오늘의 무료 뽑기' : '오늘 무료 뽑기 완료 ✓'; }
    var desc = $('#v7gachaDesc');
    var head = $('#v7OwnHead');
    var own = $('#v7Owned');
    if (!own) return;
    if (tab === 'char') {
      if (desc) desc.innerHTML = '캐릭터 <b>한복 스킨</b>을 뽑아요 · 1회 <b>100💎</b> · 10회 <b>1,000💎</b> · 하루 1회 무료 · 중복 +30💎';
      if (head) head.innerHTML = '내 한복 스킨 <b>' + HANBOK_SKINS.filter(function (s) { return v.charSkin[s.id]; }).length + '/' + HANBOK_SKINS.length + '</b>';
      own.innerHTML = '';
      HANBOK_SKINS.forEach(function (s) {
        var got = !!v.charSkin[s.id];
        var d = document.createElement('div');
        d.className = 'sk2' + (got ? '' : ' locked') + (v.variant === 'hanbok' && equippedChar() && equippedChar().id === s.char ? ' on' : '');
        d.innerHTML = '<b>' + (got ? s.name : '???') + '</b><small>' + (got ? '눌러서 장착' : '뽑기로 획득') + '</small>' +
          (got ? portrait(s.char, { w: 54, variant: 'hanbok' }) : '<span class="v7-lockportrait small">🔒</span>');
        if (got) d.addEventListener('click', function () { v7Equip('char', s); });
        own.appendChild(d);
      });
    } else {
      if (desc) desc.innerHTML = '<b>보스전 노트 모양</b>을 뽑아요 · 보스전 응답 노트가 이 모양으로 바뀝니다 · 1회 <b>100💎</b> · 10회 <b>1,000💎</b> · 하루 1회 무료';
      if (head) head.innerHTML = '내 보스 노트 <b>' + BOSS_SHAPES.filter(function (s) { return v.bossShape[s.id]; }).length + '/' + BOSS_SHAPES.length + '</b>';
      own.innerHTML = '';
      BOSS_SHAPES.forEach(function (s) {
        var got = !!v.bossShape[s.id];
        var d = document.createElement('div');
        d.className = 'sk2' + (got ? '' : ' locked') + (v.bossShapeEq === s.id ? ' on' : '');
        var cv = document.createElement('canvas');
        cv.width = 110; cv.height = 50;
        d.appendChild(cv);
        var b = document.createElement('b'); b.textContent = got ? s.name : '???';
        var sm = document.createElement('small'); sm.textContent = v.bossShapeEq === s.id ? '장착 중' : got ? '눌러서 장착' : '뽑기로 획득';
        d.appendChild(b); d.appendChild(sm);
        try { paintShape(cv, got ? s.shape : 'pill', got ? s.c1 : '#556', got ? s.c2 : '#334'); } catch (e) {}
        if (got) d.addEventListener('click', function () { v7Equip('boss', s); });
        own.appendChild(d);
      });
    }
  }
  function v7Equip(kind, item) {
    var v = p7(); if (!v) return;
    if (kind === 'char') {
      v.charSkin[item.id] = true;
      if (!v.chars[item.char]) { toast(CHAR_BY_ID[item.char].name + ' 캐릭터를 먼저 해금해야 해요'); return; }
      v.charEq = item.char; v.variant = 'hanbok';
      save(); renderV7Gacha('char'); renderChars();
      toast(CHAR_BY_ID[item.char].name + ' 한복 스킨 장착!');
    } else {
      v.bossShapeEq = v.bossShapeEq === item.id ? '' : item.id;
      save(); renderV7Gacha('boss');
      toast(v.bossShapeEq ? '보스 노트 장착 · ' + item.name : '보스 노트 해제');
    }
  }
  function paintShape(cv, shape, c1, c2) {
    var c = cv.getContext('2d');
    var d = window.devicePixelRatio || 1;
    var W = cv.width / d, H = cv.height / d;
    c.setTransform(d, 0, 0, d, 0, 0);
    c.clearRect(0, 0, W, H);
    var w = W * 0.62, h = H * 0.46, cx = W / 2, cy = H / 2;
    var g = c.createLinearGradient(cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2);
    g.addColorStop(0, c1); g.addColorStop(0.55, c2); g.addColorStop(1, c1);
    c.save(); c.shadowColor = c1; c.shadowBlur = 14; c.fillStyle = g;
    if (shape === 'taegeuk') { drawTaegeuk(c, cx, cy, Math.min(w, h) * 0.62, c1, c2); }
    else shapePath(c, shape, cx, cy, w, h, 0.3);
    if (shape !== 'taegeuk') c.fill();
    c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 1.1;
    if (shape !== 'taegeuk') c.stroke();
    c.restore();
  }

  /* ======================================================================
     6. ENGINE HOOKS
     ====================================================================== */
  function suppressCanvasBoss() { return true; }

  function notePath(c, shape, cx, cy, w, h, rot) {
    if (shape === 'taegeuk') { drawTaegeuk(c, cx, cy, Math.min(w, h) * 0.62, '#2f6bff', '#ff3b4e'); return true; }
    if (shape === 'void') {
      c.arc(cx, cy, Math.min(w / 2, h / 2), 0, Math.PI * 2);
      return true;
    }
    if (shape === 'shard') {
      c.moveTo(cx, cy - h / 2); c.lineTo(cx + w * 0.42, cy); c.lineTo(cx, cy + h / 2); c.lineTo(cx - w * 0.42, cy);
      c.closePath(); return true;
    }
    return false;
  }
  function shapePath(c, shape, cx, cy, w, h, rot) {
    /* fallback mini path set for the canvas previews */
    var hw = w / 2, hh = h / 2;
    c.beginPath();
    if (shape === 'heart') {
      c.moveTo(cx, cy + hh);
      c.bezierCurveTo(cx - hw * 1.25, cy - hh * 0.1, cx - hw * 0.65, cy - hh * 1.15, cx, cy - hh * 0.35);
      c.bezierCurveTo(cx + hw * 0.65, cy - hh * 1.15, cx + hw * 1.25, cy - hh * 0.1, cx, cy + hh);
      return;
    }
    if (shape === 'star') {
      for (var i = 0; i < 10; i++) {
        var a = rot + i * Math.PI / 5 - Math.PI / 2;
        var r = i % 2 ? Math.min(hw, hh) * 0.5 : Math.min(hw * 1.1, hh);
        var px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r;
        if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
      }
      c.closePath(); return;
    }
    if (shape === 'crown') {
      c.moveTo(cx - hw, cy + hh * 0.7);
      for (var k = 0; k < 5; k++) {
        var x0 = cx - hw + (k * 2 * hw) / 5;
        c.lineTo(x0 + hw / 5, cy - hh);
        c.lineTo(x0 + (2 * hw) / 5, cy + hh * 0.1);
      }
      c.lineTo(cx + hw, cy + hh * 0.7); c.closePath(); return;
    }
    if (shape === 'ring' || shape === 'void' || shape === 'plasma') { c.arc(cx, cy, Math.min(hw, hh), 0, Math.PI * 2); return; }
    if (shape === 'pixel') {
      var u = w / 8, v = h / 4;
      var pts = [[-4, -2], [-2, -2], [-2, -1], [4, -1], [4, 1], [2, 1], [2, 2], [-4, 2]];
      pts.forEach(function (p, i) { var px = cx + p[0] * u, py = cy + p[1] * v; if (i === 0) c.moveTo(px, py); else c.lineTo(px, py); });
      c.closePath(); return;
    }
    if (shape === 'bolt') {
      c.moveTo(cx - hw * 0.1, cy - hh); c.lineTo(cx + hw, cy - hh * 0.45); c.lineTo(cx + hw * 0.15, cy - hh * 0.02);
      c.lineTo(cx + hw * 0.55, cy + hh); c.lineTo(cx - hw, cy + hh * 0.3); c.lineTo(cx - hw * 0.15, cy - hh * 0.12);
      c.closePath(); return;
    }
    if (shape === 'prism') {
      c.moveTo(cx + Math.cos(rot - Math.PI / 2) * hh, cy + Math.sin(rot - Math.PI / 2) * hh);
      c.lineTo(cx + Math.cos(rot + Math.PI * 0.66) * hh, cy + Math.sin(rot + Math.PI * 0.66) * hh);
      c.lineTo(cx + Math.cos(rot + Math.PI * 1.66) * hh, cy + Math.sin(rot + Math.PI * 1.66) * hh);
      c.closePath(); return;
    }
    if (shape === 'cube') {
      c.moveTo(cx - hw, cy - hh * 0.55); c.lineTo(cx - hw * 0.4, cy - hh); c.lineTo(cx + hw, cy - hh * 0.55);
      c.lineTo(cx + hw * 0.4, cy - hh * 0.05); c.closePath(); return;
    }
    if (shape === 'orb') { c.ellipse(cx, cy, hw, hh * 0.96, 0, 0, Math.PI * 2); return; }
    if (shape === 'pill' || shape === 'slim') {
      var rad = shape === 'slim' ? 3 : hh;
      var hh2 = shape === 'slim' ? hh * 0.52 : hh;
      var hw2 = hw, rx = Math.min(rad, hw2), ry = Math.min(rad, hh2);
      c.moveTo(cx - hw2 + rx, cy - hh2);
      c.lineTo(cx + hw2 - rx, cy - hh2); c.quadraticCurveTo(cx + hw2, cy - hh2, cx + hw2, cy - hh2 + ry);
      c.lineTo(cx + hw2, cy + hh2 - ry); c.quadraticCurveTo(cx + hw2, cy + hh2, cx + hw2 - rx, cy + hh2);
      c.lineTo(cx - hw2 + rx, cy + hh2); c.quadraticCurveTo(cx - hw2, cy + hh2, cx - hw2, cy + hh2 - ry);
      c.lineTo(cx - hw2, cy - hh2 + ry); c.quadraticCurveTo(cx - hw2, cy - hh2, cx - hw2 + rx, cy - hh2);
      return;
    }
    c.arc(cx, cy, Math.min(hw, hh), 0, Math.PI * 2);
  }
  function drawTaegeuk(c, cx, cy, r, c1, c2) {
    c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2);
    var g = c.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    g.addColorStop(0, c1); g.addColorStop(1, c2);
    c.fillStyle = g; c.fill();
    c.save();
    c.beginPath(); c.arc(cx, cy, r, -Math.PI / 2, Math.PI / 2); c.arc(cx, cy - r / 2, r / 2, Math.PI / 2, -Math.PI / 2, true);
    c.arc(cx, cy + r / 2, r / 2, Math.PI / 2, -Math.PI / 2); c.closePath();
    c.fillStyle = c1; c.fill();
    c.beginPath(); c.arc(cx, cy - r / 2, r / 6, 0, Math.PI * 2); c.fillStyle = c2; c.fill();
    c.beginPath(); c.arc(cx, cy + r / 2, r / 6, 0, Math.PI * 2); c.fillStyle = c1; c.fill();
    c.restore();
  }

  /* boss call visuals: the calling boss's own note skin falls down the lane */
  function noteSkinFor(G) {
    var v = p7();
    if (!v) return null;
    if (G && G.round && G.round.mode === 'boss' && v.bossShapeEq) {
      var sh = BOSS_SHAPES.filter(function (s) { return s.id === v.bossShapeEq; })[0];
      if (sh) return { id: sh.id, name: sh.name, shape: sh.shape, c1: sh.c1, c2: sh.c2, glow: sh.glow };
    }
    return null;
  }
  function currentCall(G) {
    var B = G && G.boss;
    if (!B || !B.data || !B.data.calls) return null;
    var ix = Math.min(B.callIx - 1, B.data.calls.length - 1);
    return ix >= 0 ? B.data.calls[ix] : null;
  }
  function bossSkinFor(G) {
    var call = currentCall(G);
    if (!call) return null;
    var stage = (call.bossIx != null ? call.bossIx + 1 : (G.round && G.round.boss ? G.round.boss.def.stage : 1));
    var c = charByStage(Math.max(1, (stage - 1) % 10 + 1));
    if (!c) return null;
    return { id: 'b_' + c.id, shape: c.shape, c1: c.c1, c2: c.c2, name: c.name };
  }
  function drawBossCall(ctx, lane, x, laneW, receptorY, a, G) {
    var sk = bossSkinFor(G);
    if (!sk) return;
    var cx = x + laneW / 2;
    var w = laneW * 0.52, h = Math.min(24, laneW * 0.36);
    var y = receptorY - (1 - a) * Math.min(160, receptorY * 0.55);
    ctx.save();
    ctx.globalAlpha = a * 0.95;
    ctx.shadowColor = sk.c1; ctx.shadowBlur = 26 * a;
    var g = ctx.createLinearGradient(cx - w / 2, y - h / 2, cx + w / 2, y + h / 2);
    g.addColorStop(0, sk.c1); g.addColorStop(0.55, sk.c2); g.addColorStop(1, sk.c1);
    ctx.fillStyle = g;
    if (sk.shape === 'taegeuk') drawTaegeuk(ctx, cx, y, Math.min(w, h) * 0.6, sk.c1, sk.c2);
    else if (shapePath(ctx, sk.shape, cx, y, w, h, a * 2)) ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 1.4;
    if (sk.shape !== 'taegeuk') ctx.stroke();
    ctx.restore();
  }

  /* per-character hit effects ------------------------------------------- */
  function spawnHit(effects, lane, cx, y, laneW, jr) {
    var c = equippedChar();
    if (!c) return false;
    var n = jr === 'perfect' ? 12 : jr === 'great' ? 8 : 6;
    var color = c.c1, color2 = c.c2;
    for (var i = 0; i < n; i++) {
      var ang = Math.random() * Math.PI * 2;
      var sp = 40 + Math.random() * 160;
      effects.push({
        v7: true, kind: c.effect, x: cx + (Math.random() - 0.5) * laneW * 0.6, y: y + (Math.random() - 0.5) * 12,
        vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 40,
        life: 0.42 + Math.random() * 0.34, max: 0.76, rot: Math.random() * Math.PI,
        size: 2.5 + Math.random() * 4.5, c1: color, c2: color2,
        char: c.id, big: false
      });
    }
    effects.push({ v7: true, kind: c.effect, x: cx, y: y, vx: 0, vy: 0, life: 0.5, max: 0.5,
      rot: Math.random() * Math.PI, size: laneW * 0.36, c1: color, c2: color2, char: c.id, big: true });
    if (effects.length > 120) effects.splice(0, effects.length - 120);
    return true;
  }
  function drawEffect(ctx, e, p) {
    var a = 1 - p;
    ctx.globalAlpha = a;
    var k = e.kind;
    if (k === 'petal') {
      ctx.fillStyle = p < 0.5 ? e.c1 : e.c2;
      ctx.save(); ctx.translate(e.x, e.y); ctx.rotate(e.rot + p * 4);
      ctx.beginPath(); ctx.ellipse(0, 0, e.size * (e.big ? 1.6 : 1), e.size * 0.55 * (1 - p * 0.3), 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    } else if (k === 'bolt') {
      ctx.strokeStyle = p < 0.5 ? e.c1 : '#fff'; ctx.lineWidth = 2; ctx.shadowColor = e.c1; ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.moveTo(e.x, e.y);
      ctx.lineTo(e.x - e.vx * 0.06 + (Math.random() - 0.5) * 6, e.y - e.vy * 0.06);
      ctx.lineTo(e.x - e.vx * 0.12, e.y - e.vy * 0.12);
      ctx.stroke();
    } else if (k === 'pixel') {
      ctx.fillStyle = p < 0.5 ? e.c1 : e.c2;
      var s = e.size * (e.big ? 2 : 1.2);
      ctx.fillRect(e.x - s / 2, e.y - s / 2, s, s);
      if (e.big) { ctx.globalAlpha = a * 0.4; ctx.strokeStyle = e.c2; ctx.strokeRect(e.x - s, e.y - s, s * 2, s * 2); }
    } else if (k === 'shard') {
      ctx.fillStyle = p < 0.5 ? e.c1 : e.c2;
      ctx.save(); ctx.translate(e.x, e.y); ctx.rotate(e.rot + p * 2);
      var q = e.size * (e.big ? 2.4 : 1.3);
      ctx.beginPath(); ctx.moveTo(0, -q); ctx.lineTo(q * 0.6, 0); ctx.lineTo(0, q); ctx.lineTo(-q * 0.6, 0); ctx.closePath(); ctx.fill();
      ctx.restore();
    } else if (k === 'orbit') {
      ctx.strokeStyle = p < 0.5 ? e.c1 : e.c2; ctx.lineWidth = e.big ? 2.4 : 1.5;
      ctx.beginPath(); ctx.ellipse(e.x, e.y, e.size * (1 + p * 3), e.size * 0.4 * (1 + p * 2), e.rot + p * 2, 0, Math.PI * 2); ctx.stroke();
    } else if (k === 'stardust') {
      ctx.fillStyle = e.c1; ctx.shadowColor = e.c2; ctx.shadowBlur = 12;
      starPath(ctx, e.x, e.y, e.size * (e.big ? 2.2 : 1.2) * (1 - p * 0.3), 5, e.rot + p * 2); ctx.fill();
    } else if (k === 'void') {
      ctx.fillStyle = 'rgba(20,10,40,0.9)'; ctx.strokeStyle = e.c2; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(e.x, e.y, e.size * (e.big ? 1.8 : 1) * (1 + p), 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = e.c1; ctx.globalAlpha = a * 0.7;
      ctx.beginPath(); ctx.arc(e.x, e.y, e.size * (e.big ? 2.6 : 1.4) * (1 + p), p * 6, p * 6 + 2); ctx.stroke();
    } else if (k === 'prism') {
      ctx.strokeStyle = e.c1; ctx.lineWidth = e.big ? 2.4 : 1.4; ctx.shadowColor = e.c2; ctx.shadowBlur = 10;
      ctx.beginPath();
      for (var i = 0; i < 6; i++) {
        var ang = e.rot + i * Math.PI / 3;
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(e.x + Math.cos(ang) * e.size * (1 + p * 3), e.y + Math.sin(ang) * e.size * (1 + p * 3));
      }
      ctx.stroke();
    } else if (k === 'neon') {
      ctx.fillStyle = p < 0.5 ? e.c1 : e.c2;
      ctx.fillRect(e.x - e.size * 3 * (1 + p), e.y - 1.6, e.size * 6 * (1 + p), 3.2);
      ctx.globalAlpha = a * 0.5;
      ctx.fillRect(e.x - 1.6, e.y - e.size * 2 * (1 + p), 3.2, e.size * 4 * (1 + p));
    } else if (k === 'crown') {
      ctx.fillStyle = e.c1; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1;
      var r = e.size * (e.big ? 1.6 : 1);
      ctx.beginPath();
      ctx.moveTo(e.x - r, e.y + r * 0.6);
      ctx.lineTo(e.x - r, e.y - r * 0.2); ctx.lineTo(e.x - r * 0.4, e.y + r * 0.2);
      ctx.lineTo(e.x, e.y - r * 0.7); ctx.lineTo(e.x + r * 0.4, e.y + r * 0.2);
      ctx.lineTo(e.x + r, e.y - r * 0.2); ctx.lineTo(e.x + r, e.y + r * 0.6);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    } else {
      ctx.fillStyle = e.c1;
      ctx.beginPath(); ctx.arc(e.x, e.y, e.size, 0, Math.PI * 2); ctx.fill();
    }
  }
  function starPath(c, x, y, r, n, rot) {
    c.beginPath();
    for (var i = 0; i < n * 2; i++) {
      var a = rot + i * Math.PI / n;
      var rr = i % 2 ? r * 0.45 : r;
      var px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
      if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
    }
    c.closePath();
  }

  /* boss stage art (DOM svg over the canvas) ----------------------------- */
  function bossDef(stage) {
    var B = (api() && api().bosses) || [];
    return B.filter(function (b) { return b.stage === stage; })[0] || null;
  }
  function onGameStart(G, song, opts) {
    removeBossArt();
    var v = p7();
    var me = equippedChar();
    var scr = document.getElementById('scrGame');
    if (scr) scr.classList.remove('v7-hasboss');
    if (me && v && v.startersDone && !(G && G.round && G.round.boss)) {
      var stage = $('#stage');
      if (stage) {
        var pv = document.createElement('div');
        pv.id = 'v7playerArt';
        pv.className = 'v7-player';
        pv.innerHTML = portrait(me.id, { w: 44, variant: variantOf(), cls: 'v7-player-p' });
        stage.appendChild(pv);
      }
    }
    if (!G || !G.round || !G.round.boss) return;
    var def = G.round.boss.def;
    var stageEl = $('#stage');
    if (!stageEl) return;
    if (scr) scr.classList.add('v7-hasboss');
    var wrap = document.createElement('div');
    wrap.id = 'v7bossArt';
    wrap.className = 'v7-bossart' + (def.multi ? ' final' : '');
    if (def.multi) {
      wrap.innerHTML = def.multi.map(function (st, i) {
        var c = charByStage(st);
        return '<span class="v7-final-boss" style="--i:' + i + ';--k1:' + c.c1 + ';--k2:' + c.c2 + '">' +
          svgChar(c.id, { w: 58, cls: 'v7-svg-boss' }) + '<i>' + c.name + '</i></span>';
      }).join('');
    } else {
      var c = charByStage(def.stage);
      if (!c) return;
      wrap.innerHTML = '<span class="v7-single-boss" style="--k1:' + c.c1 + ';--k2:' + c.c2 + '">' +
        svgChar(c.id, { w: 140, cls: 'v7-svg-boss' }) +
        '<i class="v7-boss-quote">' + esc(c.quote) + '</i></span>';
    }
    stageEl.appendChild(wrap);
    watchBossFx(wrap);
  }
  function removeBossArt() {
    ['v7bossArt', 'v7playerArt'].forEach(function (id) { var el = document.getElementById(id); if (el) el.remove(); });
    var scr = document.getElementById('scrGame');
    if (scr) scr.classList.remove('v7-hasboss');
    if (bossTimer) { clearInterval(bossTimer); bossTimer = 0; }
    if (fxObserver) { try { fxObserver.disconnect(); } catch (e) {} fxObserver = null; }
  }
  var bossTimer = 0, fxObserver = null;
  function watchBossFx(wrap) {
    var atk = $('#atkMsg');
    if (atk && window.MutationObserver) {
      fxObserver = new MutationObserver(function () {
        if (atk.classList.contains('show')) {
          wrap.classList.add('attacking');
          clearTimeout(wrap._atkT);
          wrap._atkT = setTimeout(function () { wrap.classList.remove('attacking'); }, 1300);
        }
      });
      fxObserver.observe(atk, { attributes: true, attributeFilter: ['class'] });
    }
    var bc = $('#bossCall');
    if (bc && window.MutationObserver) {
      new MutationObserver(function () {
        if (/BOSS DOWN/.test(bc.textContent || '')) wrap.classList.add('down');
      }).observe(bc, { childList: true, characterData: true, subtree: true });
    }
  }

  /* boss grid decoration: RPG-style portraits + stage 11 card ------------ */
  function decorateBossGrid(grid) {
    if (!grid) return;
    /* the engine already draws a plain STAGE 11 card once BOSSES has it —
       drop that one and keep the decorated FINAL card below */
    Array.prototype.slice.call(grid.querySelectorAll('.bcard[data-stage="11"]')).forEach(function (el) {
      if (el.id !== 'v7FinalCard') el.remove();
    });
    CHARACTERS.forEach(function (c) {
      var card = grid.querySelector('.bcard[data-stage="' + c.stage + '"]');
      if (!card) return;
      var cv = card.querySelector('canvas');
      if (cv) {
        var box = document.createElement('div');
        box.className = 'v7-bossmini';
        box.innerHTML = portrait(c.id, { w: 88 });
        cv.replaceWith(box);
      }
      var nm = card.querySelector('h4');
      if (nm) nm.textContent = c.name;
    });
    if (!grid.querySelector('#v7FinalCard')) {
      var def = bossDef(11);
      if (!def) {
        (api().bosses || []).push({
          stage: 11, key: 'piano_encore', name: '전원 집결 · ALL BOSSES', title: 'FINAL STAGE',
          art: 'final', color: '#ffe066', hp: 1.0, atk: 'mix', every: 6, diff: 'crazy', note: 'melody', call: 6,
          multi: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
        });
        def = bossDef(11);
      }
      var v = p7();
      var open = false;
      try { open = window.__rhythm.bossUnlocked(11); } catch (e) {}
      var cleared = !!(prog() && prog().bossCleared[11]);
      var card = document.createElement('button');
      card.type = 'button';
      card.id = 'v7FinalCard';
      card.className = 'bcard v7final' + (open ? '' : ' locked') + (cleared ? ' cleared' : '');
      card.dataset.stage = '11';
      card.innerHTML = '<span class="no">STAGE 11 · FINAL · CRAZY</span>' +
        '<div class="v7-final-strip">' + CHARACTERS.map(function (c) {
          return portrait(c.id, { w: 34, cls: 'mini' });
        }).join('') + '</div>' +
        '<h4>전원 집결 · ALL BOSSES</h4>' +
        '<p>10명의 보스가 동시에 몰려옵니다 · 연속 총공격</p>' +
        '<div class="bst"><span>HP 100%</span><span class="calltag">콜 6~10노트</span><span>멜로디 모드</span>' +
        (cleared ? '<span class="ok">클리어</span>' : open ? '<span>도전 가능</span>' : '<span class="lock">STAGE 1~10 클리어</span>') + '</div>';
      card.addEventListener('click', function () {
        if (!window.__rhythm.bossUnlocked(11)) { toast('STAGE 1~10을 모두 클리어해야 열려요'); return; }
        window.__rhythm.startBoss(11);
      });
      grid.appendChild(card);
    }
    var head = $('#scrBoss h2');
    if (head) head.textContent = '보스전 · STAGE 1–11';
    var sub = $('#scrBoss .res-top p');
    if (sub) sub.textContent = '각 보스의 고유 노트 스킨을 읽고 똑같이 응답 · STAGE 11은 10명 총공격';
  }

  /* finish: unlock characters, titles, hidden skin ----------------------- */
  function onFinish(G, grade, p) {
    var v = p7(); if (!v) return;
    var awarded = [];
    var isPG = grade === 'PG';
    var mode = G.round ? G.round.mode : 'solo';
    if (isPG) {
      if (G.song && G.song.key) {
        if (awardTitle('song_' + G.song.key)) { var t = TITLE_BY_ID['song_' + G.song.key]; if (t) awarded.push('🏷 ' + t.name); }
      }
      if (awardTitle('mode_' + mode)) { var tm = TITLE_BY_ID['mode_' + mode]; if (tm) awarded.push('🏷 ' + tm.name); }
      if (mode === 'boss' && G.round && G.round.boss) {
        var st = G.round.boss.def.stage;
        if (awardTitle('stage' + st)) { var ts = TITLE_BY_ID['stage' + st]; if (ts) awarded.push('🏷 ' + ts.name); }
      }
    }
    /* boss clear rewards */
    if (G.round && G.round.boss && p && p.bossCleared) {
      var stage = G.round.boss.def.stage;
      if (p.bossCleared[stage]) {
        if (stage >= 1 && stage <= 8) {
          var c = charByStage(stage);
          if (c) {
            if (!v.chars[c.id]) { v.chars[c.id] = true; v.charSkin['uni_' + c.id] = true; awarded.push('🧑‍🎤 ' + c.name + ' 해금'); }
            else if (!v['bonus' + stage]) { v['bonus' + stage] = true; p.gems = (p.gems || 0) + 300; awarded.push('💎 보너스 +300'); }
          }
        } else if (stage === 9 || stage === 10) {
          var c2 = charByStage(stage);
          if (c2 && !v.chars[c2.id]) { v.chars[c2.id] = true; v.charSkin['uni_' + c2.id] = true; awarded.push('🧑‍🎤 ' + c2.name + ' 해금'); }
          if (!v['bonus' + stage]) {
            v['bonus' + stage] = true;
            p.gems = (p.gems || 0) + 500;
            var reward = BOSS_SHAPES[(stage - 1) % BOSS_SHAPES.length];
            if (reward && !v.bossShape[reward.id]) { v.bossShape[reward.id] = true; awarded.push('🎯 ' + reward.name + ' 획득'); }
            awarded.push('💎 보너스 +500');
          }
        } else if (stage === 11) {
          var gained = 0;
          CHARACTERS.forEach(function (c3) {
            if (!v.chars[c3.id]) { v.chars[c3.id] = true; v.charSkin['uni_' + c3.id] = true; gained++; }
          });
          if (gained) awarded.push('🧑‍🎤 남은 캐릭터 ' + gained + '명 해금');
          if (!v.bossClearedAll) { v.bossClearedAll = true; p.gems = (p.gems || 0) + 1000; awarded.push('💎 FINAL 클리어 +1,000'); }
          BOSS_SHAPES.forEach(function (s) { v.bossShape[s.id] = true; });
          CHARACTERS.forEach(function (c4) { v.charSkin['hanbok_' + c4.id] = true; });
        }
      }
    }
    if (isPG) { checkHidden(); }
    save();
    if (awarded.length) {
      lastTags = awarded;
      setTimeout(function () { toast(awarded.join(' · '), 5200); }, 400);
    }
    refreshHomeBadges();
  }
  var lastTags = null;
  Object.defineProperty(window, '__v7_lastTags', { get: function () { return lastTags; } });

  /* Uvimun admin code ---------------------------------------------------- */
  function handleCode(code, msgEl) {
    var c = String(code || '').trim();
    if (c.toLowerCase() !== 'uvimun') return false;
    var p = prog(); var v = p7();
    if (!p || !v) return false;
    v.admin = true;
    v.startersDone = true;
    if (!v.starter.length) v.starter = [CHARACTERS[0].id, CHARACTERS[1].id];
    v.starter.forEach(function (id) { v.chars[id] = true; });
    CHARACTERS.forEach(function (ch) {
      v.chars[ch.id] = true;
      v.charSkin['uni_' + ch.id] = true;
      v.charSkin['hanbok_' + ch.id] = true;
      v.bossShape['bs_' + ch.id] = true;
    });
    if (!v.charEq) v.charEq = CHARACTERS[0].id;
    v.hidden = true;
    v.bossClearedAll = true;
    TITLES.forEach(function (t) { v.titles[t.id] = true; });
    /* every skin in the engine's note list is owned now */
    p.noteSkins = p.noteSkins || {};
    ((api() && api().noteSkins) || []).forEach(function (s) { p.noteSkins[s.id] = true; });
    p.noteSkinEq = 'taegeuk';
    p.skins = p.skins || {};
    ((api() && api().songs) || []).forEach(function (s) { p.skins[s.key] = true; });
    p.effects = p.effects || {};
    p.bossCleared = p.bossCleared || {};
    for (var st = 1; st <= 11; st++) p.bossCleared[st] = true;
    p.stats = p.stats || {};
    p.stats.bossClears = 11;
    p.gems = 999999999;
    save();
    try { if (window.__rhythm && window.__rhythm.syncTopBar) window.__rhythm.syncTopBar(); } catch (e) {}
    paintInfinity();
    if (msgEl) { msgEl.textContent = '👑 Uvimun 코드 확인 · 모든 캐릭터·스킨·칭호·보스 해금 + 무한 보석'; msgEl.style.color = '#7cf0d4'; msgEl.style.display = 'block'; }
    renderChars(); refreshHomeBadges();
    if ($('#modalStarter') && $('#modalStarter').classList.contains('show')) closeModal('modalStarter');
    if ($('#modalRedeem')) closeModal('modalRedeem');
    toast('👑 관리자 코드 Uvimun 적용! 모든 것이 해금되었습니다', 5000);
    return true;
  }
  var infTimer = 0;
  function paintInfinity() {
    var v = p7();
    if (!v || !v.admin) return;
    ['gemCount', 'gemCount2', 'gemCount3', 'gemCount5', 'gemCount6', 'gemCount7', 'gemCount8', 'gemCount9', 'gemCount10']
      .forEach(function (id) { var el = document.getElementById(id); if (el && el.textContent !== '∞') el.textContent = '∞'; });
    if (!infTimer) {
      infTimer = setInterval(function () {
        var vv = p7();
        if (!vv || !vv.admin) { clearInterval(infTimer); infTimer = 0; return; }
        ['gemCount', 'gemCount2', 'gemCount3', 'gemCount5', 'gemCount6', 'gemCount7', 'gemCount8', 'gemCount9', 'gemCount10']
          .forEach(function (id) { var el = document.getElementById(id); if (el && el.textContent !== '∞') el.textContent = '∞'; });
      }, 700);
    }
  }

  /* ======================================================================
     7. BOOT
     ====================================================================== */
  function registerNoteSkins() {
    var E = api();
    if (!E || !E.noteSkins) return;
    var have = {};
    E.noteSkins.forEach(function (s) { have[s.id] = true; });
    CHAR_NOTE_SKINS.concat([TAEGEUK_SKIN]).forEach(function (s) {
      if (!have[s.id]) { E.noteSkins.push(s); have[s.id] = true; }
    });
  }

  function enhanceIntro() {
    var h1 = $('#scrIntro h1');
    if (h1) {
      h1.innerHTML = 'Uvimmuwan beat<span>RHYTHM PRISM · 45 SONGS · 10 CHARACTERS</span>';
    }
    var p = $('#introLine');
    if (p) p.innerHTML = '4레인 리듬 게임 · 45곡 (오리지널 피아노 12곡) · 보스전 STAGE 1–11<br>10명의 캐릭터 · 전용 타격 이펙트 · 뽑기 · 칭호 · 히든 스킨';
    var brand = document.querySelector('#scrHome .brand-txt h1');
    if (brand) {
      brand.innerHTML = 'Uvimmuwan beat<span>RHYTHM PRISM</span>';
    }
    var help = $('#modalGuide h3');
    if (help) help.textContent = 'Uvimmuwan beat · 플레이 방법';
    var foot = $('#scrHome .homefoot') && $('#scrHome .homefoot').parentNode;
    var tiny = $('#scrHome > .home > p.tiny');
    if (tiny) tiny.innerHTML = '기록·보석·스킨·칭호는 계정에 저장돼요 · 유뷤무환(@유뷤무환11) · Uvimmuwan beat v7';
  }

  function bindRedeem() {
    var btn = document.getElementById('btnRedeemGo');
    if (!btn || btn.__v7) return;
    btn.__v7 = true;
    /* hub.js already bound its own handler; capture phase runs first */
    document.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || t.id !== 'btnRedeemGo') return;
      var inp = document.getElementById('inpCode');
      var msg = document.getElementById('redeemMsg');
      var code = (inp && inp.value || '').trim();
      if (!code) return;
      if (handleCode(code, msg)) {
        e.stopImmediatePropagation();
        e.preventDefault();
        if (inp) inp.value = '';
      }
    }, true);
  }

  var engineReady = false;
  function initEngine() {
    if (engineReady) return true;
    if (!window.__rhythm || !window.RhythmEngine || typeof window.RhythmEngine.progress !== 'function') return false;
    var p = null;
    try { p = window.RhythmEngine.progress(); } catch (e) { p = null; }
    if (!p) return false;
    engineReady = true;
    registerNoteSkins();
    var B = window.__rhythm.bosses || [];
    B.forEach(function (b) {
      var c = charByStage(b.stage);
      if (!c) return;
      b.cname = c.name;
      b.cid = c.id;
      b.name = c.name;
      b.title = c.alias;
      b.color = c.c1;
    });
    if (!B.filter(function (b) { return b.stage === 11; })[0]) {
      B.push({ stage: 11, key: 'piano_encore', name: '전원 집결 · ALL BOSSES', title: 'FINAL STAGE',
        art: 'final', color: '#ffe066', hp: 1.0, atk: 'mix', every: 6, diff: 'crazy', note: 'melody', call: 6,
        multi: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] });
    }
    try { if (window.__rhythm.renderBossGrid) window.__rhythm.renderBossGrid(); } catch (e) {}
    try { if (window.__rhythm.renderSongList) window.__rhythm.renderSongList(); } catch (e) {}
    var v = p7();
    if (v && v.admin) { paintInfinity(); }
    if (v) checkHome();
    return true;
  }

  function boot() {
    if (!document.getElementById('scrHome')) { setTimeout(boot, 300); return; }
    injectUI();
    injectGacha();
    enhanceIntro();
    bindRedeem();
    watchHome();
    loadEvents();
    var tries = 0;
    (function waitEngine() {
      tries++;
      if (initEngine()) return;
      if (tries < 120) setTimeout(waitEngine, 250);
    })();
  }

  var homeSeen = false;
  function checkHome() {
    var home = document.getElementById('scrHome');
    if (!home || !home.classList.contains('is-active')) return;
    var v = p7();
    if (!v) { setTimeout(checkHome, 300); return; }
    if (!initEngine()) { setTimeout(checkHome, 300); return; }
    if (!homeSeen) {
      homeSeen = true;
      refreshHomeBadges();
      loadEvents();
      if (window.__rhythm.renderSongList) { try { window.__rhythm.renderSongList(); } catch (e) {} }
      try { if (window.__rhythm.renderBossGrid) window.__rhythm.renderBossGrid(); } catch (e) {}
    }
    if (v.startersDone) {
      var st = document.getElementById('modalStarter');
      if (st && st.classList.contains('show')) closeModal('modalStarter');
    } else {
      var ms = document.getElementById('modalStarter');
      if (ms && !ms.classList.contains('show')) openStarter();
    }
    if (v.admin) paintInfinity();
  }

  function watchHome() {
    var home = document.getElementById('scrHome');
    if (!home) return;
    if (window.MutationObserver) {
      new MutationObserver(checkHome).observe(home, { attributes: true, attributeFilter: ['class'] });
    }
    checkHome();
  }

  /* public hooks used by app.js */
  window.__v7 = {
    version: '7.0',
    characters: CHARACTERS,
    charByStage: charByStage,
    titles: TITLES,
    noteSkins: CHAR_NOTE_SKINS.concat([TAEGEUK_SKIN]),
    hanbokSkins: HANBOK_SKINS,
    bossShapes: BOSS_SHAPES,
    gate: gate,
    onGameStart: onGameStart,
    onFinish: onFinish,
    noteSkinFor: noteSkinFor,
    notePath: notePath,
    spawnHit: spawnHit,
    drawEffect: drawEffect,
    drawBossCall: drawBossCall,
    suppressCanvasBoss: suppressCanvasBoss,
    decorateBossGrid: decorateBossGrid,
    handleCode: handleCode,
    openChars: openChars,
    openStarter: openStarter,
    renderTitles: renderTitles,
    openEvents: openEvents,
    svgChar: svgChar,
    portrait: portrait,
    p7: p7,
    get lastTags() { return lastTags; },
    set lastTags(v) { lastTags = v; },
    _boot: boot
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 80); });
  else setTimeout(boot, 80);
})();
