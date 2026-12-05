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
  function openModal(id) {
    var el = document.getElementById(id);
    if (el) { el.classList.add('show'); installBackArrow(el); }
  }
  function closeModal(id) { var el = document.getElementById(id); if (el) el.classList.remove('show'); }
  /* ----------------------------------------------------------------------
     v7.5 · one ← button in the top-left of every modal sheet
     Tapping it leaves the window immediately (no need to scroll to 닫기).
     ---------------------------------------------------------------------- */
  function installBackArrow(modal) {
    var m = modal || null;
    if (!m) return;
    var sheet = m.querySelector('.sheet') || m;
    if (!sheet) return;
    if (m.querySelector('.v7-back')) return;
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'v7-back';
    b.setAttribute('aria-label', '뒤로 가기');
    b.textContent = '←';
    b.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      var onBack = m.__v7back;
      m.classList.remove('show');
      if (typeof m.__v7onclose === 'function') { try { m.__v7onclose(); } catch (err) {} }
      if (typeof onBack === 'function') { try { onBack(); } catch (err) {} }
    });
    /* in the title row when there is one, otherwise at the top of the sheet */
    var title = sheet.querySelector('h3');
    if (title) title.insertBefore(b, title.firstChild);
    else { b.classList.add('floating'); sheet.insertBefore(b, sheet.firstChild); }
  }
  function installBackArrows() {
    $$('.modal').forEach(function (m) { installBackArrow(m); });
  }
  function screen(name) {
    var map = { intro: 'scrIntro', auth: 'scrAuth', home: 'scrHome', select: 'scrSelect', boss: 'scrBoss', game: 'scrGame', result: 'scrResult', room: 'scrRoom' };
    /* v8.5: 같은 가드 — 플레이 중에는 나가기/결과 화면 말고는 화면을 뺏지 않는다 */
    var G = window.__rhythm && window.__rhythm.game;
    if (name !== 'game' && name !== 'result' && G && G.active && !G.leaving) {
      try { console.warn('[v8.5] v7 screen("' + name + '") blocked during play'); } catch (e) {}
      return;
    }
    Object.keys(map).forEach(function (k) {
      var el = document.getElementById(map[k]);
      if (el) el.classList.toggle('is-active', k === name);
    });
  }

  /* ======================================================================
     1. THE TEN CHARACTERS
     ====================================================================== */
  var CHARACTERS = [
    { id: 'haru', name: '강시우', en: 'SIWOO', gender: 'm', stage: 1, alias: 'BEAT SLIME', quote: '박자만 믿어! 리듬은 친구야',
      c1: '#ffd166', c2: '#ff8a5c', hair: '#2f2119', hair2: '#4d3527', eye: '#ff9f1c',
      jacket: '#2b3350', jacket2: '#39456b', ribbon: '#ffd166', skin: '#ffe0c9', skin2: '#f6c8ab',
      style: 'm_short', acc: 'phones', mouth: 'smile', shape: 'heart', effect: 'petal', ability: 'perfect', tilt: -2 },
    { id: 'mio', name: '윤서진', en: 'SEOJIN', gender: 'f', stage: 2, alias: 'NEON WYVERN', quote: '번개처럼 내려와, 한 번에 끝내줄게',
      c1: '#7bd1ff', c2: '#4b7bff', hair: '#2f6fb5', hair2: '#255a95', eye: '#2fe6ff',
      jacket: '#23324f', jacket2: '#31466b', ribbon: '#7bd1ff', skin: '#ffe3d0', skin2: '#f7cbb3',
      style: 'f_long', acc: 'star', mouth: 'smirk', shape: 'bolt', effect: 'bolt', eyeStyle: 'sharp', ability: 'score', tilt: 2 },
    { id: 'zero', name: '한도윤', en: 'DOYOON', gender: 'm', stage: 3, alias: 'GLITCH HOUND', quote: '오류? 그게 내 이름이야',
      c1: '#ff3b5c', c2: '#ff8a5c', hair: '#1c1c24', hair2: '#2c2c3a', eye: '#ff4b5c',
      jacket: '#2a2333', jacket2: '#3b3048', ribbon: '#ff3b5c', skin: '#ffe2cf', skin2: '#f4c6ac',
      style: 'm_messy', acc: 'glasses', mouth: 'flat', shape: 'pixel', effect: 'pixel', ability: 'boss', tilt: -3 },
    { id: 'yuri', name: '서하린', en: 'HARIN', gender: 'f', stage: 4, alias: 'MIRROR SHADE', quote: '거울 속의 나도 널 이길 거야',
      c1: '#9d8cff', c2: '#c8b6ff', hair: '#e3e0f5', hair2: '#b9b3e0', eye: '#7c5cff',
      jacket: '#2b2b45', jacket2: '#3a3a5e', ribbon: '#9d8cff', skin: '#ffe6d8', skin2: '#f5cfbc',
      style: 'f_bob', acc: 'mirror', mouth: 'smile', shape: 'prism', effect: 'shard', eyeStyle: 'round', ability: 'shield', tilt: 0 },
    { id: 'kai', name: '백현우', en: 'HYUNWOO', gender: 'm', stage: 5, alias: 'ORBITAL REAPER', quote: '궤도를 벗어날 생각은 없어',
      c1: '#ff5d8f', c2: '#ffb86b', hair: '#ff7aa2', hair2: '#d95c86', eye: '#ff5d8f',
      jacket: '#30263a', jacket2: '#432f4f', ribbon: '#ff5d8f', skin: '#ffe1cd', skin2: '#f6c8ae',
      style: 'm_swept', acc: 'earring', mouth: 'smirk', shape: 'ring', effect: 'orbit', ability: 'gem', tilt: 3 },
    { id: 'byeol', name: '정유나', en: 'YUNA', gender: 'f', stage: 6, alias: 'STAR CURRENT', quote: '별을 세는 동안 노래할게',
      c1: '#ffd93d', c2: '#ffe066', hair: '#4a3720', hair2: '#6b4f2c', eye: '#ffd93d',
      jacket: '#2f3350', jacket2: '#41466b', ribbon: '#ffd93d', skin: '#ffe4cf', skin2: '#f7cdb2',
      style: 'f_pony', acc: 'ribbon', mouth: 'smile', shape: 'star', effect: 'stardust', eyeStyle: 'droop', ability: 'hold', tilt: -2 },
    { id: 'noa', name: '최태양', en: 'TAEYANG', gender: 'm', stage: 7, alias: 'BLACKHOLE CORE', quote: '끌어당길게, 내 리듬 속으로',
      c1: '#6a4cff', c2: '#a06bff', hair: '#241a3a', hair2: '#382a55', eye: '#8c6bff',
      jacket: '#1f2233', jacket2: '#2c3049', ribbon: '#6a4cff', skin: '#f3d8cd', skin2: '#e0b9ac',
      style: 'm_wavy', acc: 'choker', mouth: 'flat', shape: 'void', effect: 'void', ability: 'great', tilt: 1 },
    { id: 'sera', name: '임채원', en: 'CHAEWON', gender: 'f', stage: 8, alias: 'PRISM QUEEN', quote: '무지개로 장식해 줄게, 무대 위에서',
      c1: '#ff5d9e', c2: '#7c8cff', hair: '#e8c8ff', hair2: '#c9a2e6', eye: '#ff7ab8',
      jacket: '#2c2a44', jacket2: '#3d3a5c', ribbon: '#ff5d9e', skin: '#ffe3d5', skin2: '#f7c9b7',
      style: 'f_wavy', acc: 'flower', mouth: 'smile', shape: 'prism', effect: 'prism', eyeStyle: 'cat', ability: 'token', tilt: 2 },
    { id: 'ren', name: '박지호', en: 'JIHO', gender: 'm', stage: 9, alias: 'OVERDRIVE MASTER', quote: '풀 스로틀, 멈추는 법은 없어',
      c1: '#00e5ff', c2: '#00ffb3', hair: '#14161f', hair2: '#232a3a', eye: '#00e5ff',
      jacket: '#1c2330', jacket2: '#283244', ribbon: '#00e5ff', skin: '#ffdcc4', skin2: '#efbf9f',
      style: 'm_undercut', acc: 'headband', mouth: 'smirk', shape: 'cube', effect: 'neon', ability: 'guard', tilt: -3 },
    { id: 'arin', name: '송아라', en: 'ARA', gender: 'f', stage: 10, alias: 'FINAL PRISM', quote: '마지막 음까지, 함께 부를래',
      c1: '#ffe066', c2: '#fff6c9', hair: '#f3e6c8', hair2: '#d8c69b', eye: '#ffb400',
      jacket: '#26304a', jacket2: '#36425f', ribbon: '#ffe066', skin: '#ffe6d6', skin2: '#f6cfbb',
      style: 'f_bun', acc: 'binyeo', mouth: 'smile', shape: 'crown', effect: 'crown', eyeStyle: 'soft', ability: 'all', tilt: 1 }
  ];
  var CHAR_BY_ID = {};
  CHARACTERS.forEach(function (c) { CHAR_BY_ID[c.id] = c; });
  function charByStage(stage) { return CHARACTERS.filter(function (c) { return c.stage === stage; })[0] || null; }

  /* ======================================================================
     v7.8 · profiles, dialogue, voice, vocal recommendations
     ====================================================================== */
  var PROFILES = {
    haru: { personality: '에너지 폭발 · 긍정 대장', age: 18, mbti: 'ENFP', height: 178 },
    mio: { personality: '쿨한 츤데레 · 승부욕', age: 17, mbti: 'INTJ', height: 166 },
    zero: { personality: '무심한 글리치 · 관찰자', age: 18, mbti: 'INTP', height: 181 },
    yuri: { personality: '우아한 거울 · 완벽주의', age: 18, mbti: 'INFJ', height: 168 },
    kai: { personality: '든든한 선배 · 느긋함', age: 19, mbti: 'ISTP', height: 183 },
    byeol: { personality: '몽환적 아이돌 · 낭만', age: 17, mbti: 'INFP', height: 162 },
    noa: { personality: '오만한 중력 · 자신감', age: 19, mbti: 'ENTJ', height: 185 },
    sera: { personality: '화려한 프리즘 · 자존심', age: 18, mbti: 'ESFP', height: 170 },
    ren: { personality: '질주 본능 · 무모한 열정', age: 18, mbti: 'ESTP', height: 180 },
    arin: { personality: '따뜻한 피날레 · 공감', age: 19, mbti: 'ISFJ', height: 165 }
  };
  CHARACTERS.forEach(function (c) {
    var p = PROFILES[c.id] || {};
    c.personality = p.personality || '밝고 씩씩함';
    c.age = p.age || 18;
    c.mbti = p.mbti || 'ENFP';
    c.height = p.height || 170;
    c.genderLabel = c.gender === 'm' ? '남' : '여';
  });
  function profileChips(c) {
    return '<span class="v78-prof"><i>성격</i>' + esc(c.personality) + '</span>' +
      '<span class="v78-prof"><i>나이</i>' + c.age + '세</span>' +
      '<span class="v78-prof"><i>MBTI</i>' + c.mbti + '</span>' +
      '<span class="v78-prof"><i>성별</i>' + c.genderLabel + '</span>' +
      '<span class="v78-prof"><i>키</i>' + c.height + 'cm</span>';
  }

  /* ---- voice profiles (Web Speech, per gender/personality) ------------- */
  var VOICE = {
    haru: { pitch: 1.16, rate: 1.14, gender: 'm' }, mio: { pitch: 1.34, rate: 1.04, gender: 'f' },
    zero: { pitch: 0.82, rate: 0.92, gender: 'm' }, yuri: { pitch: 1.28, rate: 0.90, gender: 'f' },
    kai: { pitch: 0.96, rate: 0.94, gender: 'm' }, byeol: { pitch: 1.46, rate: 1.06, gender: 'f' },
    noa: { pitch: 0.78, rate: 0.88, gender: 'm' }, sera: { pitch: 1.40, rate: 1.10, gender: 'f' },
    ren: { pitch: 1.06, rate: 1.18, gender: 'm' }, arin: { pitch: 1.32, rate: 0.96, gender: 'f' }
  };
  var voiceState = { spoken: 0, lastMode: '', lastText: '', lastChar: '', lastSkin: '', ac: null, voices: [] };

  function linesFor(id) {
    var B = window.UVIM_CHAR_LINES || {};
    var c = B[id];
    return c && c.all ? c.all : [];
  }
  function skinLinesFor(skinKey, id) {
    var B = window.UVIM_SKIN_LINES || {};
    return (B[skinKey] && B[skinKey][id]) || [];
  }
  /* which special skin is on the stage right now (null = default uniform) */
  function skinKeyFor(id, variant) {
    var v = variant || variantOf();
    if (v === 'hidden') return 'hidden';
    if (v === 'hanbok') {
      var h = null;
      try { h = holidayNow(); } catch (e) {}
      var vv = p7();
      if (h && vv && vv.charSkin && vv.charSkin['hday_' + h.id + '_' + id]) return 'hday_' + h.id;
      return 'hanbok';
    }
    if (isAwake(id)) return 'awake';
    return null;
  }
  function skinMeta(key) {
    var M = window.UVIM_SKIN_META || {};
    return M[key] || { label: '스페셜', emoji: '✨', badge: '✨ 스킨 전용 대사' };
  }
  /* Uniform random over the full 100-line pool; a worn special skin mixes its
     own lines in (about one in three) and tags them. */
  function pickLineEntry(id, opts) {
    opts = opts || {};
    var base = linesFor(id);
    if (!base.length) return { text: '...', skin: false, skinKey: null };
    var key = opts.skinKey !== undefined ? opts.skinKey : skinKeyFor(id, opts.variant);
    var skin = key ? skinLinesFor(key, id) : [];
    var useSkin = skin.length && (opts.forceSkin || Math.random() < (opts.skinChance == null ? 0.34 : opts.skinChance));
    if (useSkin) {
      var s = skin[Math.floor(Math.random() * skin.length)];
      return { text: s, skin: true, skinKey: key, label: skinMeta(key).label };
    }
    return { text: base[Math.floor(Math.random() * base.length)], skin: false, skinKey: null };
  }

  function koVoices() {
    try {
      var vs = window.speechSynthesis ? window.speechSynthesis.getVoices() : [];
      return (vs || []).filter(function (v) { return /^ko/i.test(v.lang || ''); });
    } catch (e) { return []; }
  }
  function pickVoice(gender) {
    var ko = koVoices();
    if (!ko.length) return null;
    var fem = /female|woman|여성|yuna|sora|heami|jiyun|seul|gyuri|nara|sumi|eun/i;
    var male = /male|man|남성|minjun|jinho|hyun|gyeong|jun|young|seong/i;
    var want = gender === 'f' ? fem : male;
    var other = gender === 'f' ? male : fem;
    var pick = ko.filter(function (v) { return want.test(v.name || ''); })[0];
    if (pick) return pick;
    pick = ko.filter(function (v) { return !other.test(v.name || ''); })[0];
    return pick || ko[0];
  }
  function voiceAllowed() {
    var E = api();
    return !(E && E.settings && E.settings.voice === false);
  }
  function chimeFallback(id) {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      if (!voiceState.ac) voiceState.ac = new AC();
      var ac = voiceState.ac;
      if (ac.state === 'suspended' && ac.resume) ac.resume();
      var hash = 0, s = String(id || 'haru');
      for (var i = 0; i < s.length; i++) hash = (hash * 31 + s.charCodeAt(i)) % 997;
      var scale = [523.25, 587.33, 659.25, 698.46, 783.99, 880.0];
      var t0 = ac.currentTime + 0.02;
      for (var n = 0; n < 3; n++) {
        var osc = ac.createOscillator(), g = ac.createGain();
        osc.type = 'sine';
        osc.frequency.value = scale[(hash + n * 2) % scale.length];
        g.gain.setValueAtTime(0.0001, t0 + n * 0.11);
        g.gain.exponentialRampToValueAtTime(0.16, t0 + n * 0.11 + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + n * 0.11 + 0.30);
        osc.connect(g); g.connect(ac.destination);
        osc.start(t0 + n * 0.11); osc.stop(t0 + n * 0.11 + 0.32);
      }
      return true;
    } catch (e) { return false; }
  }
  function stopVoice() {
    try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) {}
  }
  function speakLine(id, text, opts) {
    opts = opts || {};
    var c = CHAR_BY_ID[id] || CHARACTERS[0];
    var vp = VOICE[c.id] || VOICE.haru;
    var entry = typeof text === 'string' ? { text: text, skin: !!opts.skin, skinKey: opts.skinKey || null }
      : pickLineEntry(c.id, opts);
    voiceState.lastText = entry.text;
    voiceState.lastChar = c.id;
    voiceState.lastSkin = entry.skin ? (entry.skinKey || '') : '';
    if (!voiceAllowed() && !opts.force) { voiceState.lastMode = 'muted'; return { mode: 'muted', text: entry.text, entry: entry }; }
    var mode = 'chime';
    var spoke = false;
    try {
      if (window.speechSynthesis && window.SpeechSynthesisUtterance) {
        stopVoice();
        var u = new window.SpeechSynthesisUtterance(entry.text);
        u.lang = 'ko-KR';
        u.pitch = vp.pitch;
        u.rate = vp.rate;
        u.volume = 0.9;
        var vv = pickVoice(vp.gender);
        if (vv) u.voice = vv;
        window.speechSynthesis.speak(u);
        mode = 'tts';
        spoke = true;
      }
    } catch (e) { spoke = false; }
    if (!spoke) {
      var ok = chimeFallback(c.id);
      mode = ok ? 'chime' : 'none';
    }
    voiceState.spoken++;
    voiceState.lastMode = mode;
    return { mode: mode, text: entry.text, entry: entry, voice: vp };
  }

  /* ---- per-song vocal tag + recommended character ---------------------- */
  var SONG_VOCAL = {
    practice: 'duet', piano_starlight: 'duet', piano_dawnwaltz: 'duet', piano_glass: 'duet',
    piano_comet: 'duet', piano_moon: 'duet', piano_firstsnow: 'duet', piano_waves: 'duet',
    piano_drawer: 'duet', piano_lullaby: 'duet', piano_fireworks: 'duet',
    piano_winterletter: 'duet', piano_encore: 'duet',
    dalkom: 'female', nagil: 'female', seven: 'female', error0: 'male', ubimuhwan: 'male',
    hidden: 'female', turnbless: 'male', zeroone: 'male', rewind: 'female', update: 'female',
    believe: 'male', dontgive: 'male', anything: 'duet', life: 'male', lightend: 'female',
    trace: 'female', welive: 'duet', mirror: 'female', npcdream: 'male', orbitout: 'male',
    myorbit: 'female', totalref: 'female', nosignal: 'male', nextstage: 'duet',
    countdown: 'duet', nextpage: 'duet', blueplanet: 'female', lastpage: 'duet',
    blackhole: 'male', orbitout2: 'male', starcount: 'female', neonod: 'male', neongalaxy: 'duet'
  };
  var SONG_RECO = {
    practice: ['haru', 'byeol'], piano_starlight: ['byeol', 'noa'], piano_dawnwaltz: ['sera', 'kai'],
    piano_glass: ['yuri', 'zero'], piano_comet: ['sera', 'ren'], piano_moon: ['yuri', 'noa'],
    piano_firstsnow: ['arin', 'kai'], piano_waves: ['byeol', 'haru'], piano_drawer: ['sera', 'zero'],
    piano_lullaby: ['arin', 'noa'], piano_fireworks: ['byeol', 'ren'],
    piano_winterletter: ['yuri', 'kai'], piano_encore: ['arin', 'haru'],
    dalkom: ['byeol'], nagil: ['yuri'], seven: ['sera'], error0: ['zero'], ubimuhwan: ['kai'],
    hidden: ['byeol'], turnbless: ['haru'], zeroone: ['zero'], rewind: ['yuri'], update: ['sera'],
    believe: ['kai'], dontgive: ['ren'], anything: ['ren', 'byeol'], life: ['noa'],
    lightend: ['arin'], trace: ['yuri'], welive: ['haru', 'arin'], mirror: ['yuri'],
    npcdream: ['zero'], orbitout: ['ren'], myorbit: ['byeol'], totalref: ['sera'],
    nosignal: ['noa'], nextstage: ['ren', 'arin'], countdown: ['haru', 'sera'],
    nextpage: ['kai', 'yuri'], blueplanet: ['arin'], lastpage: ['noa', 'arin'],
    blackhole: ['noa'], orbitout2: ['ren'], starcount: ['byeol'], neonod: ['ren'],
    neongalaxy: ['zero', 'sera']
  };
  var VOCAL_LABEL = { female: '여성 보컬', male: '남성 보컬', duet: '듀엣 · 혼성' };
  function vocalOf(song) {
    if (!song) return 'duet';
    return song.vocal || SONG_VOCAL[song.key] || 'duet';
  }
  function recoFor(song) {
    var r = (song && SONG_RECO[song.key]) || null;
    if (r && r.length) return r;
    var v = vocalOf(song);
    if (v === 'female') return ['byeol'];
    if (v === 'male') return ['haru'];
    return ['haru', 'byeol'];
  }
  function recoChips(song, opts) {
    opts = opts || {};
    var ids = recoFor(song);
    var v = vocalOf(song);
    var html = '<span class="v78-reco-lbl">⭐ 추천</span>';
    ids.forEach(function (id) {
      var c = CHAR_BY_ID[id];
      if (!c) return;
      var owned = hasChar(id);
      html += '<button type="button" class="v78-reco-chip' + (owned ? '' : ' locked') + '"' +
        ' data-reco="' + id + '" style="--k1:' + c.c1 + ';--k2:' + c.c2 + '"' +
        ' title="' + esc(c.name + ' · ' + c.mbti + ' · ' + v) + '">' +
        '<i></i>' + esc(c.name) + (owned ? '' : ' 🔒') + '</button>';
    });
    html += '<span class="v78-vocal v78-vocal-' + v + '">' + VOCAL_LABEL[v] + '</span>';
    return html;
  }
  function equipRecommended(id, song) {
    var c = CHAR_BY_ID[id];
    if (!c) return false;
    if (!hasChar(id)) {
      toast(c.name + '는 STAGE ' + c.stage + '를 클리어하면 열려요');
      return false;
    }
    equipChar(id);
    toast('⭐ ' + c.name + ' 장착! · ' + c.mbti + ' · ' + (song ? ('「' + song.title + '」 추천') : '추천 캐릭터'));
    try { renderChars(); refreshHomeBadges(); updateHomeCharBar(); } catch (e) {}
    return true;
  }

  /* ---- v7.8 UI: home / select character buttons, previews, result bubble */
  var lastResultEntry = null;
  function updateHomeCharBar() {
    var bar = $('#v78HomeBar');
    if (!bar) return;
    var me = equippedChar();
    if (!me) { bar.innerHTML = ''; return; }
    var vr = variantOf();
    bar.innerHTML = portrait(me.id, { w: 62, variant: vr }) +
      '<span class="v78-hb-txt"><b>' + esc(me.name) + ' <small>' + me.en + '</small></b>' +
      '<i>' + esc(me.personality) + ' · ' + me.age + '세 · ' + me.mbti + ' · ' + me.genderLabel + ' · ' + me.height + 'cm</i></span>' +
      '<span class="v78-hb-go" aria-hidden="true">프로필 →</span>';
    bar.addEventListener('click', function () { openChars(); });
  }
  function ensureV78Bars() {
    var home = $('#scrHome .home');
    if (home && !$('#v78HomeBar')) {
      var hero = home.querySelector('.hero');
      var bar = document.createElement('div');
      bar.id = 'v78HomeBar';
      bar.className = 'v78-homebar';
      if (hero && hero.parentNode) hero.parentNode.insertBefore(bar, hero.nextSibling);
      else home.insertBefore(bar, home.firstChild);
      var pick = document.createElement('button');
      pick.type = 'button';
      pick.id = 'btnV78CharPick';
      pick.className = 'v78-homepick';
      pick.innerHTML = '<em>🎭</em><b>캐릭터 선택</b><i>10명의 프로필 · 대사 · 목소리</i>';
      pick.addEventListener('click', function () { openChars(); });
      bar.parentNode.insertBefore(pick, bar);
      updateHomeCharBar();
    }
    var top = $('#scrSelect .res-top');
    if (top && !$('#btnSelectChars')) {
      var sb = document.createElement('button');
      sb.type = 'button';
      sb.id = 'btnSelectChars';
      sb.className = 'v78-selchar';
      sb.innerHTML = '🎭 캐릭터';
      sb.addEventListener('click', function () { openChars(); });
      var gem = top.querySelector('.gem');
      if (gem && gem.parentNode) gem.parentNode.insertBefore(sb, gem);
      else top.appendChild(sb);
    }
  }

  function ensureCharVoiceBar() {
    var sheet = $('#modalChars .sheet');
    if (!sheet || $('#v78CharVoice')) return;
    var box = document.createElement('div');
    box.id = 'v78CharVoice';
    box.className = 'v78-charvoice';
    box.innerHTML =
      '<div class="v78-cv-line"><div class="v78-cv-top"><b id="v78CharVoiceName">캐릭터</b>' +
      '<span id="v78SkinBadge" class="v78-skinbadge" hidden>✨ 스킨 전용 대사</span></div>' +
      '<p id="v78CharLine">「🔊 대사 듣기」를 눌러 목소리를 들어 보세요.</p></div>' +
      '<button type="button" id="btnVoicePreview" class="v78-voicebtn">🔊 대사 듣기</button>';
    var grid = $('#charGrid');
    if (grid && grid.parentNode) grid.parentNode.insertBefore(box, grid);
    else sheet.insertBefore(box, sheet.querySelector('.btn.close'));
    var b = $('#btnVoicePreview');
    if (b) b.addEventListener('click', function () {
      var me = equippedChar() || CHARACTERS[0];
      previewVoice(me.id, {});
    });
  }
  function previewVoice(id, opts) {
    opts = opts || {};
    var c = CHAR_BY_ID[id];
    if (!c) return null;
    var key = opts.skinKey !== undefined ? opts.skinKey : skinKeyFor(id, opts.variant);
    var entry = pickLineEntry(id, { skinKey: key, forceSkin: !!opts.skin });
    var res = speakLine(id, entry.text, { force: true, skin: entry.skin, skinKey: entry.skinKey });
    var line = $('#v78CharLine');
    var name = $('#v78CharVoiceName');
    var badge = $('#v78SkinBadge');
    if (name) name.textContent = c.name + ' · ' + c.mbti + ' · ' + c.age + '세';
    if (line) line.textContent = (entry.skin ? '✨ ' : '') + entry.text;
    if (badge) {
      badge.hidden = !entry.skin;
      badge.textContent = entry.skin ? skinMeta(entry.skinKey).badge : '';
    }
    return res;
  }
  function previewSkinVoice(id, key) {
    var c = CHAR_BY_ID[id];
    if (!c || !key) return null;
    var entry = pickLineEntry(id, { skinKey: key, forceSkin: true });
    speakLine(id, entry.text, { force: true, skin: true, skinKey: key });
    toast(skinMeta(key).emoji + ' ' + skinMeta(key).label + ' 전용 대사 · ' + entry.text, 3800);
    return entry;
  }
  function voiceButtonFor(c) {
    return '<button type="button" class="v78-cardvoice" data-voice="' + c.id + '" aria-label="' + esc(c.name) + ' 대사 듣기">🔊</button>';
  }
  function bindCardVoices(scope) {
    Array.prototype.forEach.call((scope || document).querySelectorAll('.v78-cardvoice'), function (b) {
      if (b.__v78) return;
      b.__v78 = true;
      b.addEventListener('click', function (e) {
        e.preventDefault(); e.stopPropagation();
        previewVoice(b.dataset.voice, {});
      });
    });
  }

  function ensureResultBubble() {
    var b = $('#v78Bubble');
    if (!b || b.__v78) return;
    b.__v78 = true;
    var r = $('#v78BReplay');
    if (r) r.addEventListener('click', function () {
      if (!lastResultEntry) return;
      var me = equippedChar();
      if (me) speakLine(me.id, lastResultEntry.text, { force: true, skin: lastResultEntry.skin, skinKey: lastResultEntry.skinKey });
    });
  }
  function showResultLine(G, grade) {
    ensureResultBubble();
    var box = $('#v78Bubble');
    var me = equippedChar();
    if (!box || !me) return null;
    var variant = variantOf();
    var entry = pickLineEntry(me.id, { variant: variant });
    lastResultEntry = entry;
    var portraitEl = $('#v78BPortrait');
    if (portraitEl) portraitEl.innerHTML = portrait(me.id, { w: 64, variant: variant });
    var nameEl = $('#v78BName');
    if (nameEl) nameEl.textContent = me.name + ' · ' + me.mbti;
    var tag = $('#v78BTag');
    if (tag) {
      tag.hidden = !entry.skin;
      tag.textContent = entry.skin ? '✨ 스페셜 스킨 대사 · ' + skinMeta(entry.skinKey).label : '';
    }
    var line = $('#v78BLine');
    if (line) line.textContent = entry.text;
    box.hidden = false;
    box.classList.toggle('skin', !!entry.skin);
    if (voiceAllowed()) {
      setTimeout(function () {
        try { speakLine(me.id, entry.text, { skin: entry.skin, skinKey: entry.skinKey }); } catch (e) {}
      }, 420);
    }
    return entry;
  }

  function ensurePickReco() {
    var sheet = $('#modalPick .sheet');
    if (!sheet || $('#v78PickReco')) return;
    var box = document.createElement('div');
    box.id = 'v78PickReco';
    box.className = 'v78-pickreco';
    var grid = $('#pickGrid');
    if (grid && grid.parentNode) grid.parentNode.insertBefore(box, grid);
    box.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-pick-reco]');
      if (!b || !pickCtx) return;
      e.preventDefault();
      var id = b.dataset.pickReco;
      if (!hasChar(id)) { toast(CHAR_BY_ID[id].name + '는 아직 잠긴 캐릭터예요'); return; }
      pickSel = id;
      renderPick();
    });
  }
  function renderPickReco() {
    ensurePickReco();
    var box = $('#v78PickReco');
    if (!box) return;
    if (!pickCtx || !pickCtx.song) { box.innerHTML = ''; return; }
    box.innerHTML = '<div class="v78-pickreco-row">' + recoChips(pickCtx.song) + '</div>' +
      '<small>⭐ 추천을 누르면 그 캐릭터로 바로 선택돼요 · ' + VOCAL_LABEL[vocalOf(pickCtx.song)] + '</small>';
  }

  /* ======================================================================
     v7.8 · gacha opening: charging orb, tier effects, clean skip
     ====================================================================== */
  var gachaShow = { open: false, timers: [], results: [], tier: 'rare' };
  function gachaTierOf(item) {
    if (!item) return 'common';
    if (item.holiday || item.rarity === 'legend') return 'legend';
    if (item.rarity === 'epic' || item.rarity === 'unique') return 'epic';
    if (item.rarity === 'rare') return 'rare';
    return 'common';
  }
  var TIER_LABEL = { common: 'COMMON', rare: 'RARE', epic: 'EPIC', legend: 'LEGENDARY' };
  function clearGachaTimers() {
    (gachaShow.timers || []).forEach(function (t) { clearTimeout(t); });
    gachaShow.timers = [];
  }
  function ensureGachaOpenUI() {
    if ($('#v7GachaOpen')) return;
    var d = document.createElement('div');
    d.id = 'v7GachaOpen';
    d.className = 'v78-gacha-open';
    d.hidden = true;
    d.innerHTML =
      '<div class="v78-go-veil"></div>' +
      '<div class="v78-go-stage">' +
      '<div class="v78-go-orb" id="v78GoOrb"><i class="r1"></i><i class="r2"></i><i class="r3"></i><b>🎁</b></div>' +
      '<div class="v78-go-title" id="v78GoTitle">뽑기 오픈!</div>' +
      '<div class="v78-go-cards" id="v78GoCards"></div>' +
      '</div>' +
      '<button type="button" class="v78-go-skip" id="v78GoSkip">⏭️ 스킵</button>';
    document.body.appendChild(d);
    var sk = $('#v78GoSkip');
    if (sk) sk.addEventListener('click', function (e) { e.preventDefault(); gachaSkip(); });
  }
  function gachaCardHTML(r, i) {
    var item = r.item || {};
    var tier = gachaTierOf(item);
    var inner = '';
    if (r.tab === 'char' || item.char) inner = portrait(item.char || 'haru', { w: 92, variant: 'hanbok' });
    else inner = '<canvas width="120" height="56" data-shape="' + esc(item.shape || 'pill') + '" data-c1="' + (item.c1 || '#889') + '" data-c2="' + (item.c2 || '#556') + '"></canvas>';
    return '<div class="v78-go-card tier-' + tier + '" data-i="' + i + '" style="animation-delay:' + (i * 40) + 'ms">' +
      '<span class="v78-go-beam"></span><span class="v78-go-ring"></span>' +
      '<span class="v78-go-confetti">' + '<i></i><i></i><i></i><i></i><i></i><i></i>' + '</span>' +
      inner +
      '<b>' + esc(item.name || '아이템') + '</b>' +
      '<small>' + TIER_LABEL[tier] + (r.dup ? ' · +30💎' : ' · NEW') + '</small>' +
      '</div>';
  }
  function gachaReveal(results, opts) {
    opts = opts || {};
    ensureGachaOpenUI();
    var box = $('#v7GachaOpen');
    var cards = $('#v78GoCards');
    var orb = $('#v78GoOrb');
    var title = $('#v78GoTitle');
    if (!box || !cards) return false;
    clearGachaTimers();
    results = results || [];
    gachaShow.results = results.slice();
    var top = 'common';
    results.forEach(function (r) {
      var t = gachaTierOf(r.item);
      if (t === 'legend' || (t === 'epic' && top !== 'legend') || (t === 'rare' && top === 'common')) top = t;
    });
    gachaShow.tier = top;
    gachaShow.open = true;
    box.hidden = false;
    box.className = 'v78-gacha-open open tier-' + top;
    if (title) title.textContent = top === 'legend' ? '전설의 무대!' : top === 'epic' ? '빛이 터진다!' : '뽑기 오픈!';
    cards.innerHTML = results.map(gachaCardHTML).join('');
    /* paint note-shape canvases */
    Array.prototype.forEach.call(cards.querySelectorAll('canvas[data-shape]'), function (cv) {
      try { paintShape(cv, cv.dataset.shape, cv.dataset.c1, cv.dataset.c2); } catch (e) {}
    });
    if (orb) { orb.classList.remove('burst'); void orb.offsetWidth; orb.classList.add('charge'); }
    if (opts.instant) {
      cards.classList.add('all');
      Array.prototype.forEach.call(cards.children, function (c) { c.classList.add('show'); });
      return true;
    }
    gachaShow.timers.push(setTimeout(function () {
      if (orb) { orb.classList.remove('charge'); orb.classList.add('burst'); }
      if (title) title.textContent = TIER_LABEL[top] + '!';
      cards.classList.add('all');
      Array.prototype.forEach.call(cards.children, function (c, i) {
        gachaShow.timers.push(setTimeout(function () { c.classList.add('show'); }, 80 + i * 105));
      });
      gachaShow.timers.push(setTimeout(function () { gachaClose(true); }, 80 + results.length * 105 + 900));
    }, opts.chargeMs == null ? 620 : opts.chargeMs));
    return true;
  }
  function gachaClose(fade) {
    var box = $('#v7GachaOpen');
    gachaShow.open = false;
    clearGachaTimers();
    if (!box) return;
    if (fade) {
      box.classList.add('closing');
      setTimeout(function () {
        box.hidden = true;
        box.classList.remove('closing', 'open');
      }, 220);
    } else {
      box.hidden = true;
      box.classList.remove('closing', 'open');
    }
  }
  function gachaSkip() {
    var box = $('#v7GachaOpen');
    var cards = $('#v78GoCards');
    clearGachaTimers();
    if (cards) {
      Array.prototype.forEach.call(cards.children, function (c) { c.classList.add('show'); });
      cards.classList.add('all');
    }
    gachaShow.open = false;
    if (box) {
      box.hidden = true;
      box.classList.remove('open', 'closing', 'burst');
    }
    var grid = $('#v7GachaResult');
    if (grid) grid.classList.add('revealed');
    return gachaShow.results.length;
  }


  /* --------------------------- character abilities ---------------------- */
  var ABILITY_DEFS = {
    perfect: { name: '퍼펙트 존', icon: '🎯', desc: 'PERFECT 판정 시간이 넓어져요', stat: 'PERFECT 판정', unit: 'ms', digits: 1,
      val: function (l, aw) { return 95 * (1 + 0.03 * (l - 1)) * (aw ? 1.15 : 1); } },
    score: { name: '콤보 배율', icon: '🔥', desc: '노트 점수 배율이 올라가요', stat: '점수 배율', unit: '%', digits: 0,
      val: function (l, aw) { return (1 + 0.02 * (l - 1) + (aw ? 0.10 : 0)) * 100; } },
    boss: { name: '보스 킬러', icon: '👑', desc: '보스에게 주는 피해가 커져요', stat: '보스 피해', unit: '%', digits: 0,
      val: function (l, aw) { return (1 + 0.05 * (l - 1) + (aw ? 0.25 : 0)) * 100; } },
    shield: { name: '미스 실드', icon: '🛡', desc: '한 곡에서 MISS를 GOOD으로 막아줘요', stat: '미스 방어', unit: '회', digits: 0,
      val: function (l, aw) { return 1 + Math.floor((l - 1) / 2) + (aw ? 2 : 0); } },
    gem: { name: '보석 수집', icon: '💎', desc: '곡을 끝낼 때 보너스 보석을 받아요', stat: '클리어 보너스', unit: '💎', digits: 0,
      val: function (l, aw) { return 2 * (l - 1) + (aw ? 10 : 0); } },
    hold: { name: '롱노트 장인', icon: '🎼', desc: '홀드 노트 점수가 올라가요', stat: '홀드 점수', unit: '%', digits: 0,
      val: function (l, aw) { return (1 + 0.06 * (l - 1) + (aw ? 0.30 : 0)) * 100; } },
    great: { name: '그레이트 존', icon: '✨', desc: 'GREAT 판정 시간이 넓어져요', stat: 'GREAT 판정', unit: 'ms', digits: 1,
      val: function (l, aw) { return 155 * (1 + 0.04 * (l - 1)) * (aw ? 1.10 : 1); } },
    token: { name: '각성 수집가', icon: '🔮', desc: '곡을 끝낼 때 각성 토큰을 더 받아요', stat: '토큰 보너스', unit: '개', digits: 0,
      val: function (l, aw) { return 10 + Math.floor((l - 1) * 0.5) + (aw ? 5 : 0); } },
    guard: { name: '가디언', icon: '🛡', desc: '보스전에서 내 HP가 덜 줄어요', stat: '받는 피해', unit: '%', digits: 0,
      val: function (l, aw) { return (1 - 0.04 * (l - 1) - (aw ? 0.10 : 0)) * 100; } },
    all: { name: '올라운드', icon: '🌈', desc: '모든 점수가 조금씩 올라가요', stat: '전체 점수', unit: '%', digits: 0,
      val: function (l, aw) { return (1 + 0.015 * (l - 1) + (aw ? 0.10 : 0)) * 100; } }
  };
  var MAX_LEVEL = 10, AWAKEN_COST = 100, TOKEN_PACK = 100, TOKEN_PACK_GEMS = 10, TOKEN_WEEK_CAP = 3;
  function upgradeCost(lv) { return lv <= 3 ? 100 : lv <= 6 ? 200 : 500; }

  /* ----------------------------- SVG art -------------------------------- */
  var svgSeq = 0;

  function hairBack(c, v) {
    var h = 'url(#hair' + v.uid + ')';
    switch (c.style) {
      case 'm_short':
        return '<path d="M52 118 q-2 -56 48 -56 q50 0 48 56 q-3 -20 -17 -29 q-15 8 -31 3 q-17 -5 -31 3 q-14 9 -17 23 z" fill="' + h + '"/>' +
          '<path d="M54 112 l-2 16 l7 -3 z" fill="' + h + '"/>' +
          '<path d="M146 112 l2 16 l-7 -3 z" fill="' + h + '"/>';
      case 'm_messy':
        return '<path d="M50 116 l-6 -22 l14 5 l-3 -22 l15 9 l3 -23 l12 15 l6 -22 l9 19 l12 -16 l3 24 l14 -9 l-1 24 l13 -4 l-5 30 q-1 16 -13 24 l-58 0 q-13 -8 -15 -24 z" fill="' + h + '"/>';
      case 'm_swept':
        return '<path d="M52 116 q-2 -54 48 -54 q50 0 48 54 q-4 -22 -19 -30 q-22 10 -46 4 q-16 -2 -26 12 z" fill="' + h + '"/>' +
          '<path d="M148 100 q14 10 12 32 q-6 -18 -16 -26 z" fill="' + h + '"/>';
      case 'm_wavy':
        return '<path d="M50 116 q-2 -54 50 -54 q52 0 50 54 l-2 14 q-8 -26 -22 -32 q-16 8 -34 4 q-18 -4 -30 6 q-10 8 -12 22 z" fill="' + h + '"/>' +
          '<path d="M56 126 q-4 14 4 18 q2 -12 0 -18 z" fill="' + h + '"/>' +
          '<path d="M144 126 q4 14 -4 18 q-2 -12 0 -18 z" fill="' + h + '"/>';
      case 'm_undercut':
        return '<path d="M54 112 q2 -50 46 -50 q44 0 46 50 l-4 4 q-6 -18 -18 -24 q-14 6 -28 2 q-14 -4 -26 4 q-10 6 -12 20 z" fill="' + h + '"/>' +
          '<path d="M52 114 q0 12 3 16 l4 -14 z" fill="' + c.hair2 + '" opacity=".55"/>' +
          '<path d="M148 114 q0 12 -3 16 l-4 -14 z" fill="' + c.hair2 + '" opacity=".55"/>';
      case 'f_long':
        return '<path d="M44 108 q0 -62 56 -62 q56 0 56 62 l4 104 q-16 10 -30 2 l-4 -78 l-8 6 l-6 -10 l-24 4 l-24 -4 l-6 10 l-8 -6 l-4 78 q-14 8 -30 -2 z" fill="' + h + '"/>';
      case 'f_bob':
        return '<path d="M46 110 q0 -58 54 -58 q54 0 54 58 q2 34 -8 48 q-8 -30 -18 -38 q-28 12 -56 0 q-10 8 -18 38 q-10 -14 -8 -48 z" fill="' + h + '"/>';
      case 'f_pony':
        return '<path d="M146 86 q34 6 32 52 q-2 44 -22 70 q10 -46 0 -72 q-8 -26 -22 -34 z" fill="' + h + '"/>' +
          '<ellipse cx="100" cy="106" rx="53" ry="53" fill="' + h + '"/>';
      case 'f_wavy':
        return '<path d="M44 108 q0 -60 56 -60 q56 0 56 60 l2 86 q-8 14 -18 4 q-6 16 -16 6 q-8 14 -18 2 q-10 12 -18 -2 q-10 10 -16 -6 q-10 10 -18 -4 z" fill="' + h + '"/>';
      case 'f_bun':
        return '<circle cx="100" cy="50" r="23" fill="' + h + '"/>' +
          '<ellipse cx="100" cy="108" rx="53" ry="53" fill="' + h + '"/>';
      default:
        return '<ellipse cx="100" cy="108" rx="53" ry="54" fill="' + h + '"/>';
    }
  }

  function hairFront(c, v) {
    var h = 'url(#hair' + v.uid + ')';
    switch (c.style) {
      case 'm_short':
        return '<path d="M56 104 q-1 -48 44 -48 q45 0 44 48 q-6 -12 -17 -10 q-5 9 -13 11 l-7 -13 l-10 13 l-8 -13 q-17 -1 -26 12 z" fill="' + h + '"/>' +
          '<path d="M64 88 q16 -20 36 -20 q-14 8 -18 22 q-10 2 -18 -2 z" fill="#fff" opacity=".10"/>';
      case 'm_messy':
        return '<path d="M54 102 q0 -50 46 -50 q46 0 46 50 q-4 -10 -12 -8 l-4 14 l-10 -18 l-8 18 l-10 -16 l-10 14 l-8 -12 q-12 -4 -18 8 z" fill="' + h + '"/>';
      case 'm_swept':
        return '<path d="M54 104 q-1 -50 46 -50 q47 0 46 50 q-8 -18 -24 -22 q-30 14 -54 8 q-8 4 -14 14 z" fill="' + h + '"/>' +
          '<path d="M62 82 q30 -14 62 0 q-32 -6 -62 0 z" fill="#fff" opacity=".14"/>';
      case 'm_wavy':
        return '<path d="M54 104 q-1 -50 46 -50 q47 0 46 50 q-6 -12 -18 -10 q-6 10 -14 10 q-8 0 -14 -10 q-12 -2 -18 10 z" fill="' + h + '"/>';
      case 'm_undercut':
        return '<path d="M56 102 q0 -46 44 -46 q44 0 44 46 q-6 -10 -16 -10 q-6 8 -14 9 q-8 1 -14 -9 q-10 0 -16 8 z" fill="' + h + '"/>' +
          '<path d="M58 98 q10 -8 20 -8 l0 5 q-10 1 -20 3 z" fill="' + c.c1 + '" opacity=".8"/>';
      case 'f_long':
        return '<path d="M50 100 q6 -52 50 -52 q46 0 50 52 q-14 -24 -32 -26 q-10 14 -26 14 q-16 0 -24 -14 q-12 4 -18 26 z" fill="' + h + '"/>' +
          '<path d="M74 62 q26 -12 52 2 q-24 -4 -52 -2 z" fill="#fff" opacity=".16"/>';
      case 'f_bob':
        return '<path d="M52 100 q4 -50 48 -50 q44 0 48 50 q-10 -20 -26 -24 q-10 10 -24 10 q-14 0 -24 -10 q-14 4 -22 24 z" fill="' + h + '"/>';
      case 'f_pony':
        return '<path d="M52 98 q8 -48 48 -48 q40 0 48 48 q-14 -20 -30 -22 q-10 12 -22 12 q-12 0 -20 -12 q-14 2 -24 22 z" fill="' + h + '"/>' +
          '<path d="M144 86 q16 -4 26 6 q-14 0 -26 -6 z" fill="' + h + '"/>';
      case 'f_wavy':
        return '<path d="M48 104 q4 -56 52 -56 q50 0 52 56 q-12 -26 -30 -30 q-8 16 -22 16 q-16 0 -24 -16 q-16 6 -28 30 z" fill="' + h + '"/>';
      case 'f_bun':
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
      case 'earring':
        return '<circle cx="146" cy="132" r="3" fill="' + c.c1 + '" stroke="#fff" stroke-width="1"/>' +
          '<path d="M146 136 l0 8" stroke="' + c.c1 + '" stroke-width="1.6"/>' +
          '<circle cx="146" cy="146" r="2.4" fill="#fff" opacity=".9"/>';
      case 'headband':
        return '<path d="M54 84 q46 -26 92 0" fill="none" stroke="' + c.c1 + '" stroke-width="6" stroke-linecap="round" opacity=".9"/>' +
          '<rect x="126" y="76" width="18" height="9" rx="4" fill="#0b1020" opacity=".55"/>';
      default:
        return '';
    }
  }

  function face(c, v) {
    var eye = 'url(#iris' + v.uid + ')';
    var lash = '#241d2b';
    var male = c.gender === 'm';
    var es = c.eyeStyle || (male ? 'sharp' : 'round');
    var rx = male ? 13.4 : 15.6;
    var ry = male ? 10 : (es === 'sharp' ? 15.6 : 16.8);
    var outer = es === 'sharp' ? 2.8 : es === 'cat' ? 4.2 : es === 'droop' ? -2.6 : 0.6;
    function anEye(cx, dir) {
      var rot = (male ? 1.6 : outer) * dir;
      return '<g transform="translate(' + cx + ' 118) rotate(' + rot + ')">' +
        '<ellipse cx="0" cy="1.5" rx="' + (rx + 1.2) + '" ry="' + (ry + 1.3) + '" fill="#fffdfa" stroke="' + lash + '" stroke-width="1.5"/>' +
        '<ellipse cx="0" cy="2.6" rx="' + rx + '" ry="' + ry + '" fill="' + eye + '"/>' +
        '<ellipse cx="0" cy="2.6" rx="' + rx + '" ry="' + ry + '" fill="none" stroke="' + c.eye + '" stroke-width="1.3" opacity=".8"/>' +
        '<ellipse cx="0" cy="3.2" rx="' + (male ? 5.2 : 6.6) + '" ry="' + (male ? 6.4 : 9.8) + '" fill="#120c22"/>' +
        '<ellipse cx="0" cy="' + (male ? 6.6 : 8.6) + '" rx="' + (rx - 1.4) + '" ry="' + (male ? 2.4 : 3.2) + '" fill="' + c.eye + '" opacity=".55"/>' +
        '<circle cx="-' + (male ? 3 : 4.2) + '" cy="-2.6" r="' + (male ? 3.2 : 4.8) + '" fill="#fff"/>' +
        '<circle cx="' + (male ? 4 : 5.2) + '" cy="-4.6" r="' + (male ? 1.3 : 1.9) + '" fill="#fff" opacity=".92"/>' +
        '<circle cx="' + (male ? 2.6 : 3.4) + '" cy="' + (male ? 6.2 : 7.8) + '" r="' + (male ? 1.2 : 1.7) + '" fill="#fff" opacity=".55"/>' +
        (male ? '' : '<path d="M-2 9.8 q3 2.4 7 1.2" stroke="#fff" stroke-width="1.3" opacity=".6" fill="none"/>') +
        '<path d="M-' + (rx + 1.6) + ' 0.6 q' + (rx * 0.5) + ' -' + (male ? 9.8 : 14) + ' ' + (rx + 2.2) + ' -3.8 q-' + (rx * 0.5) + ' ' + (male ? 5.6 : 8.6) + ' -' + (rx + 1.8) + ' 5.6 z" fill="' + lash + '"/>' +
        '<path d="M-' + (rx + 2.6) + ' -3.6 q-2.8 -1.6 -4.6 -4.4" stroke="' + lash + '" stroke-width="2.1" stroke-linecap="round" fill="none"/>' +
        '<path d="M-' + (rx - 1) + ' -' + (ry * 0.55) + ' q' + (rx * 0.6) + ' -5 ' + (rx - 1) + ' -2.6" stroke="' + lash + '" stroke-width="1.2" opacity=".33" fill="none"/>' +
        '<path d="M-' + (rx - 1.4) + ' ' + (ry * 0.78) + ' q' + (rx * 0.55) + ' 4.4 ' + (rx - 2) + ' 2.4" stroke="' + lash + '" stroke-width="1.3" opacity=".55" fill="none"/>' +
        (male ? '' : '<path d="M' + (rx - 2) + ' -' + (ry * 0.22) + ' l3.6 -2.6" stroke="' + lash + '" stroke-width="1.8" stroke-linecap="round"/>') +
        '</g>';
    }
    var browY = male ? 94 : 96;
    var browW = male ? 4.8 : 3;
    var browTilt = male ? 5.4 : 3.4;
    var mouth = '<path d="M92 148 q8 8 16 0" fill="none" stroke="#b4525c" stroke-width="2.6" stroke-linecap="round"/>' +
      '<path d="M96 151 q4 2.4 8 0" fill="none" stroke="#fff" stroke-width="1" opacity=".35" stroke-linecap="round"/>';
    if (c.mouth === 'flat') mouth = '<path d="M92 149 q8 3 16 -1" fill="none" stroke="#b4525c" stroke-width="2.4" stroke-linecap="round"/>';
    if (c.mouth === 'smirk') mouth = '<path d="M91 147 q9 7 18 -2" fill="none" stroke="#b4525c" stroke-width="2.6" stroke-linecap="round"/>';
    return anEye(74, 1) + anEye(126, -1) +
      '<path d="M56 ' + browY + ' q15 -' + browTilt + ' 29 1" fill="none" stroke="' + c.hair2 + '" stroke-width="' + browW + '" stroke-linecap="round"/>' +
      '<path d="M115 ' + (browY + 1) + ' q14 -' + (browTilt + 2) + ' 29 -1" fill="none" stroke="' + c.hair2 + '" stroke-width="' + browW + '" stroke-linecap="round"/>' +
      (male ? '' :
        '<ellipse cx="64" cy="141" rx="11" ry="5.4" fill="#ff8fa8" opacity=".34"/>' +
        '<ellipse cx="136" cy="141" rx="11" ry="5.4" fill="#ff8fa8" opacity=".34"/>' +
        '<ellipse cx="62" cy="139" rx="5" ry="2.2" fill="#fff" opacity=".18"/>') +
      mouth +
      '<path d="M100 127 q-3.4 6 1.4 7" fill="none" stroke="' + c.skin2 + '" stroke-width="2" stroke-linecap="round"/>' +
      '<path d="M96 134 q4 2 8 0" fill="none" stroke="#000" stroke-width="1.6" opacity=".10" stroke-linecap="round"/>' +
      '<path d="M94 147 q6 5 12 0 q-3 7 -6 7 q-3 0 -6 -7 z" fill="#6b3530" opacity=".14"/>' +
      '<path d="M124 94 q14 26 2 48 q-3 -24 -11 -37 z" fill="#6b3530" opacity=".2"/>' +
      '<path d="M58 100 q-4 24 8 40 q-12 -10 -13 -26 q-1 -10 5 -14 z" fill="#ffffff" opacity=".10"/>' +
      (male ? '<path d="M84 154 q16 6 32 0" fill="none" stroke="#6b3530" stroke-width="1.6" opacity=".22"/>' : '');
  }

  function outfit(c, variant, v) {
    var male = c.gender === 'm';
    if (variant === 'hanbok') {
      if (male) {
        return '<path d="M36 240 q4 -34 32 -44 l32 -10 l32 10 q28 10 32 44 z" fill="#232b44"/>' +
          '<path d="M78 240 l22 -34 l22 34 z" fill="#2f3a5c"/>' +
          '<path d="M46 196 q8 -24 30 -30 l24 -6 l24 6 q22 6 30 30 l-8 10 q-22 -10 -46 -10 q-24 0 -46 10 z" fill="' + c.c1 + '"/>' +
          '<path d="M78 170 l22 16 l22 -16 l6 8 l-28 22 l-28 -22 z" fill="#fff" opacity=".95"/>' +
          '<path d="M100 190 q-16 4 -22 18 q12 -8 22 -8 q10 0 22 8 q-6 -14 -22 -18 z" fill="' + c.c2 + '"/>' +
          '<path d="M100 196 q4 16 0 30 q-2 7 -6 9 q4 -14 2 -26 q-1 -8 4 -13 z" fill="' + c.c2 + '"/>' +
          '<circle cx="100" cy="199" r="4.4" fill="#ffe9a8" stroke="#fff" stroke-width="1.3"/>';
      }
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
    if (male) {
      return '<path d="M30 240 q4 -38 38 -50 l32 -10 l32 10 q34 12 38 50 z" fill="url(#uni' + v.uid + ')"/>' +
        '<path d="M38 240 q0 -28 18 -42 l8 8 q-8 16 -8 34 z" fill="' + c.jacket2 + '" opacity=".85"/>' +
        '<path d="M162 240 q0 -28 -18 -42 l-8 8 q8 16 8 34 z" fill="' + c.jacket2 + '" opacity=".85"/>' +
        '<path d="M74 182 l26 26 l26 -26 l10 7 l-36 38 l-36 -38 z" fill="#f4f6ff"/>' +
        '<path d="M74 182 l26 26 l-10 12 l-24 -32 z" fill="' + c.jacket2 + '"/>' +
        '<path d="M126 182 l-26 26 l10 12 l24 -32 z" fill="' + c.jacket2 + '"/>' +
        '<path d="M100 196 l8 10 l-7 5 l7 6 l-8 7 l-9 -7 l7 -6 l-7 -5 z" fill="' + c.ribbon + '"/>' +
        '<circle cx="52" cy="222" r="2.2" fill="#fff" opacity=".45"/>' +
        '<circle cx="148" cy="222" r="2.2" fill="#fff" opacity=".45"/>';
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

  function aura(c, v) {
    var o = .55;
    var col = c.c1;
    switch (c.effect) {
      case 'petal':
        return '<g opacity="' + o + '"><circle cx="100" cy="140" r="86" fill="none" stroke="' + col + '" stroke-width="1.5" stroke-dasharray="3 9"/>' +
          '<circle cx="100" cy="140" r="70" fill="none" stroke="' + c.c2 + '" stroke-width="1" opacity=".6"/></g>';
      case 'bolt':
        return '<g opacity="' + o + '" stroke="' + col + '" fill="none" stroke-width="2">' +
          '<path d="M26 60 l18 20 l-10 4 l20 24"/><path d="M176 70 l-16 22 l10 2 l-18 22"/></g>';
      case 'pixel':
        return '<g opacity="' + o + '" fill="' + col + '">' +
          '<rect x="24" y="58" width="8" height="8"/><rect x="168" y="92" width="6" height="6"/>' +
          '<rect x="38" y="170" width="5" height="5"/><rect x="156" y="182" width="8" height="8"/></g>';
      case 'shard':
        return '<g opacity="' + o + '" fill="' + col + '">' +
          '<path d="M30 70 l10 14 l-10 14 l-10 -14 z"/><path d="M172 96 l9 12 l-9 12 l-9 -12 z" opacity=".7"/></g>';
      case 'orbit':
        return '<g opacity="' + o + '" fill="none" stroke="' + col + '" stroke-width="1.6">' +
          '<ellipse cx="100" cy="130" rx="88" ry="26"/><ellipse cx="100" cy="130" rx="74" ry="18" stroke="' + c.c2 + '" opacity=".7"/></g>';
      case 'stardust':
        return '<g opacity="' + o + '" fill="' + col + '">' +
          '<path d="M40 60 l3 8 l8 3 l-8 3 l-3 8 l-3 -8 l-8 -3 l8 -3 z"/>' +
          '<path d="M164 76 l2 6 l6 2 l-6 2 l-2 6 l-2 -6 l-6 -2 l6 -2 z" opacity=".8"/></g>';
      case 'void':
        return '<g opacity="' + o + '"><circle cx="100" cy="128" r="88" fill="none" stroke="' + col + '" stroke-width="2" opacity=".6"/>' +
          '<circle cx="100" cy="128" r="94" fill="none" stroke="' + c.c2 + '" stroke-width="1" opacity=".4"/></g>';
      case 'prism':
        return '<g opacity="' + o + '" stroke="' + col + '" stroke-width="1.4">' +
          '<path d="M100 40 l52 108 l-104 0 z" fill="none" opacity=".5"/>' +
          '<path d="M100 40 l0 108" opacity=".4"/></g>';
      case 'neon':
        return '<g opacity="' + o + '" stroke="' + col + '" stroke-width="2">' +
          '<path d="M18 100 h24"/><path d="M158 120 h24"/><path d="M30 180 h16"/></g>';
      case 'crown':
        return '<g opacity="' + o + '" fill="' + col + '">' +
          '<path d="M100 34 l5 12 l13 1 l-10 9 l3 13 l-11 -7 l-11 7 l3 -13 l-10 -9 l13 -1 z" opacity=".8"/></g>';
      default:
        return '';
    }
  }

  function hairDetail(c, v) {
    var long = c.gender !== 'm';
    return '<g fill="none" stroke="' + c.hair2 + '" stroke-linecap="round" opacity=".55">' +
      '<path d="M66 70 q10 26 8 48" stroke-width="1.7"/>' +
      '<path d="M86 60 q7 30 4 52" stroke-width="1.3"/>' +
      '<path d="M112 58 q-6 32 -2 54" stroke-width="1.4"/>' +
      '<path d="M134 70 q-10 26 -8 46" stroke-width="1.6"/>' +
      (long ? '<path d="M58 110 q-4 34 2 62" stroke-width="1.5"/><path d="M142 110 q4 34 -2 62" stroke-width="1.5"/>' : '') +
      '</g>' +
      '<g fill="none" stroke="#ffffff" stroke-linecap="round" opacity=".3">' +
      '<path d="M72 68 q24 -14 54 -6" stroke-width="4.6"/>' +
      '<path d="M80 82 q16 -7 34 -4" stroke-width="2.2" opacity=".8"/>' +
      '</g>' +
      '<path d="M120 62 q28 24 24 66 q-6 -30 -26 -48 z" fill="#08040f" opacity=".18"/>' +
      '<path d="M122 68 q22 32 15 72" fill="none" stroke="#08040f" stroke-width="12" opacity=".14" stroke-linecap="round"/>';
  }

  function outfitDetail(c, variant, v) {
    var rim = 'url(#rim' + v.uid + ')';
    var shadow = '<path d="M44 236 q6 -26 26 -38" fill="none" stroke="#0b0714" stroke-width="10" opacity=".16" stroke-linecap="round"/>' +
      '<path d="M156 236 q-6 -26 -26 -38" fill="none" stroke="#0b0714" stroke-width="10" opacity=".16" stroke-linecap="round"/>';
    var folds = '<g fill="none" stroke="#0b0714" stroke-width="1.3" opacity=".22" stroke-linecap="round">' +
      '<path d="M82 210 q4 14 2 26"/><path d="M118 210 q-4 14 -2 26"/><path d="M100 214 v20"/></g>';
    var rimL = '<path d="M40 232 q4 -30 24 -42" fill="none" stroke="' + rim + '" stroke-width="5" opacity=".8" stroke-linecap="round"/>' +
      '<path d="M60 196 q12 -8 24 -10" fill="none" stroke="#fff" stroke-width="2.2" opacity=".35" stroke-linecap="round"/>' +
      '<path d="M156 226 q-3 -22 -18 -36" fill="none" stroke="#fff" stroke-width="2.4" opacity=".22" stroke-linecap="round"/>';
    var collarShadow = '<path d="M76 182 l24 26 l24 -26 q6 4 4 8 l-28 28 l-28 -28 q-2 -4 4 -8 z" fill="#000" opacity=".18"/>';
    var sparkle = variant === 'hidden'
      ? '<g fill="#fff" opacity=".85"><path d="M36 150 l2.6 7 l7 2.6 l-7 2.6 l-2.6 7 l-2.6 -7 l-7 -2.6 l7 -2.6 z"/></g>' : '';
    return shadow + folds + rimL + collarShadow + sparkle;
  }

  function svgChar(id, opts) {
    var c = CHAR_BY_ID[id];
    if (!c) return '';
    opts = opts || {};
    var variant = opts.variant || 'uniform';
    var uid = 'c' + (++svgSeq) + '_' + id;
    var v = { uid: uid };
    var glow = variant === 'hidden' ? '#fff6c9' : c.c1;
    var tilt = c.tilt || 0;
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
      '<radialGradient id="iris' + uid + '" cx="0.42" cy="0.26" r="0.9">' +
      '<stop offset="0" stop-color="#ffffff"/><stop offset="0.20" stop-color="' + c.eye + '"/>' +
      '<stop offset="0.58" stop-color="' + c.eye + '"/><stop offset="0.86" stop-color="#1b1233"/>' +
      '<stop offset="1" stop-color="#0d0a1b"/></radialGradient>' +
      '<linearGradient id="rim' + uid + '" x1="0" y1="0" x2="1" y2="0.35">' +
      '<stop offset="0" stop-color="#ffffff" stop-opacity="0.9"/>' +
      '<stop offset="0.42" stop-color="#ffffff" stop-opacity="0.12"/>' +
      '<stop offset="1" stop-color="#ffffff" stop-opacity="0"/></linearGradient>' +
      '<linearGradient id="cel' + uid + '" x1="0" y1="0" x2="0.8" y2="1">' +
      '<stop offset="0" stop-color="#1a1024" stop-opacity="0.42"/>' +
      '<stop offset="0.55" stop-color="#1a1024" stop-opacity="0.05"/>' +
      '<stop offset="1" stop-color="#ffffff" stop-opacity="0.10"/></linearGradient>' +
      '</defs>' +
      '<ellipse cx="100" cy="140" rx="92" ry="104" fill="url(#aura' + uid + ')" opacity="' + (variant === 'hidden' ? '.85' : '.5') + '"/>' +
      aura(c, v) +
      '<ellipse cx="104" cy="240" rx="60" ry="11" fill="#05060c" opacity=".5"/>' +
      '<g transform="rotate(' + tilt + ' 100 160)">' +
      '<g class="v7-body">' +
      '<g stroke="#1c1428" stroke-width="1.15" stroke-opacity=".5" stroke-linejoin="round">' + hairBack(c, v) + '</g>' +
      '<path d="M118 62 q30 24 24 62 q-8 -26 -30 -44 z" fill="#140c22" opacity=".22"/>' +
      '<ellipse cx="100" cy="112" rx="46" ry="50" fill="url(#skin' + uid + ')" stroke="#2a1c34" stroke-width="1.1" stroke-opacity=".35"/>' +
      '<path d="M88 152 q12 12 24 0 v6 q-12 12 -24 0 z" fill="#000" opacity=".2"/>' +
      '<path d="M90 150 h20 v34 h-20 z" fill="' + c.skin2 + '"/>' +
      '<path d="M56 104 q-4 32 12 48 q-16 -8 -19 -26 q-3 -16 7 -22 z" fill="url(#cel' + uid + ')" opacity=".55"/>' +
      '<ellipse cx="55" cy="120" rx="6" ry="9" fill="' + c.skin + '" stroke="#2a1c34" stroke-width="1" stroke-opacity=".4"/>' +
      '<ellipse cx="145" cy="120" rx="6" ry="9" fill="' + c.skin + '" stroke="#2a1c34" stroke-width="1" stroke-opacity=".4"/>' +
      face(c, v) +
      '<g stroke="#1c1428" stroke-width="1.2" stroke-opacity=".5" stroke-linejoin="round">' + hairFront(c, v) + '</g>' +
      '<path d="M57 96 q-7 ' + (c.gender === 'm' ? 26 : 52) + ' 3 ' + (c.gender === 'm' ? 34 : 66) + ' q7 -8 5 -' + (c.gender === 'm' ? 26 : 46) + ' z" fill="url(#hair' + v.uid + ')" stroke="#1c1428" stroke-width="1.1" stroke-opacity=".45"/>' +
      '<path d="M143 96 q7 ' + (c.gender === 'm' ? 26 : 52) + ' -3 ' + (c.gender === 'm' ? 34 : 66) + ' q-7 -8 -5 -' + (c.gender === 'm' ? 26 : 46) + ' z" fill="url(#hair' + v.uid + ')" stroke="#1c1428" stroke-width="1.1" stroke-opacity=".45"/>' +
      '<path d="M118 70 q26 30 18 78" fill="none" stroke="#0d0818" stroke-width="12" opacity=".16" stroke-linecap="round"/>' +
      hairDetail(c, v) +
      '<path d="M60 78 q-13 24 -9 52" fill="none" stroke="url(#rim' + uid + ')" stroke-width="6" stroke-linecap="round" opacity=".85"/>' +
      accessory(c, v) +
      outfit(c, variant, v) +
      outfitDetail(c, variant, v) +
      '</g>' +
      '<g class="v7-arm v7-arm-l"><path d="M52 188 q-14 22 -9 44 q5 5 11 1 q-1 -20 8 -36 z" fill="' + (variant === 'hanbok' ? c.c1 : c.jacket2) + '" stroke="#1c1428" stroke-width="1.1" stroke-opacity=".45"/><path d="M50 196 q-8 16 -6 30" fill="none" stroke="url(#rim' + uid + ')" stroke-width="3" opacity=".7"/><circle cx="50" cy="236" r="5.4" fill="' + c.skin + '" stroke="#2a1c34" stroke-width=".9" stroke-opacity=".4"/></g>' +
      '<g class="v7-arm v7-arm-r"><path d="M148 188 q14 22 9 44 q-5 5 -11 1 q1 -20 -8 -36 z" fill="' + (variant === 'hanbok' ? c.c2 : c.jacket2) + '" stroke="#1c1428" stroke-width="1.1" stroke-opacity=".45"/><path d="M150 196 q8 16 6 30" fill="none" stroke="#fff" stroke-width="2.4" opacity=".28"/><circle cx="150" cy="236" r="5.4" fill="' + c.skin + '" stroke="#2a1c34" stroke-width=".9" stroke-opacity=".4"/>' +
        '<g class="v7-mic" transform="rotate(-18 150 236)"><rect x="146.5" y="208" width="7" height="24" rx="3.5" fill="#2b3046" stroke="#0f1220" stroke-width="1"/>' +
        '<circle cx="150" cy="206" r="7.5" fill="' + c.c1 + '" stroke="#0f1220" stroke-width="1.2"/>' +
        '<circle cx="147.6" cy="203.4" r="2.2" fill="#fff" opacity=".85"/>' +
        '<path d="M143 216 h14" stroke="#0f1220" stroke-width="1" opacity=".5"/></g></g>' +
      (variant === 'hidden' ? '<g opacity=".9"><path d="M100 42 l4 9 l10 1 l-7 7 l2 10 l-9 -5 l-9 5 l2 -10 l-7 -7 l10 -1 z" fill="#fff" stroke="#ffe066" stroke-width="1"/></g>' : '') +
      '</g></svg>';
    return svg;
  }

  /* ---- v7.4 anime character art ---------------------------------------
     Every character now stands as a full-body illustration (chars/<id>.webp,
     transparent).  The .v7-pose-wrap carries the idle groove and the four
     hit poses, so the art moves like the old vector rig did. */
  var ART_FILE = { haru: 'siwoo', mio: 'seojin', zero: 'doyun', yuri: 'harin', kai: 'hyunwoo',
    byeol: 'yuna', noa: 'taeyang', sera: 'chaewon', ren: 'jiho', arin: 'ara' };
  function artFile(id) {
    var c = CHAR_BY_ID[id];
    return ART_FILE[id] || (c && c.art) || id;
  }
  function charArt(id, opts) {
    opts = opts || {};
    var c = CHAR_BY_ID[id];
    if (!c) return '';
    var variant = opts.variant || 'uniform';
    var awake = opts.awake;
    if (awake === undefined) { try { awake = isAwake(id); } catch (e) { awake = false; } }
    var cls = 'v7-pose-wrap var-' + variant + (awake ? ' awake' : '') + (opts.cls ? ' ' + opts.cls : '');
    return '<span class="' + cls + '"' + (opts.w ? ' style="width:' + opts.w + 'px"' : '') + '>' +
      '<i class="v7-art-halo" aria-hidden="true"></i>' +
      '<span class="v7-art-crop"><img class="v7-char-art" src="chars/' + artFile(id) + '.webp" alt="' +
        esc(c.name) + '" draggable="false" decoding="async"></span>' +
      '<i class="v7-art-glow" aria-hidden="true"></i>' +
      (awake ? '<i class="v7-art-badge" aria-hidden="true">✦</i>' : '') +
      (variant === 'hanbok' ? '<i class="v7-art-tag" aria-hidden="true">한복</i>' : '') +
      '</span>';
  }

  function portrait(id, opts) {
    opts = opts || {};
    var c = CHAR_BY_ID[id];
    if (!c) return '';
    var w = opts.w || 96;
    var awake = false;
    try { awake = isAwake(id); } catch (e) {}
    return '<span class="v7-portrait' + (opts.tall ? ' tall' : '') + (opts.cls ? ' ' + opts.cls : '') + '" ' +
      'style="width:' + w + 'px' + (opts.tall ? ';height:' + Math.round(w * 1.3) + 'px' : '') + '">' +
      '<i class="v7-portrait-bg" style="--k1:' + c.c1 + ';--k2:' + c.c2 + '"></i>' +
      charArt(id, { variant: opts.variant || 'uniform', awake: awake }) + '</span>';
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

  /* ----------------------------------------------------------------------
     v8 hook: characters, note skins and titles registered by a later module
     (season characters, wave characters, the secret `유뷤무환`). Registered
     characters live in the same roster as the original ten, so the pre-play
     picker, the gameplay center character, abilities and dialogue all work
     unchanged; `v8only` keeps the larger roster out of the v7 char sheet.
     ---------------------------------------------------------------------- */
  function registerCharacter(c) {
    if (!c || !c.id) return null;
    if (CHAR_BY_ID[c.id]) return CHAR_BY_ID[c.id];
    var def = {
      id: c.id, name: c.name || c.id, en: c.en || String(c.id).toUpperCase(),
      gender: c.gender || 'f', stage: c.stage || 0, alias: c.alias || 'NEW FACE',
      quote: c.quote || '리듬으로 말할게', c1: c.c1 || '#7c8cff', c2: c.c2 || '#ff5d9e',
      hair: c.hair || '#2f2119', hair2: c.hair2 || '#4d3527', eye: c.eye || c.c1 || '#7c8cff',
      jacket: c.jacket || '#2b3350', jacket2: c.jacket2 || '#39456b', ribbon: c.ribbon || c.c1 || '#7c8cff',
      skin: c.skin || '#ffe0c9', skin2: c.skin2 || '#f6c8ab', style: c.style || 'f_long',
      acc: c.acc || '', mouth: c.mouth || 'smile', shape: c.shape || 'prism', effect: c.effect || 'prism',
      ability: c.ability || 'all', tilt: c.tilt || 0, art: c.art || '', v8only: !!c.v8only,
      personality: c.personality, age: c.age, mbti: c.mbti, height: c.height,
      genderLabel: c.genderLabel || ((c.gender || 'f') === 'm' ? '남' : '여'),
      season: c.season, tier7: c.tier7, hiddenTier: !!c.hiddenTier
    };
    CHARACTERS.push(def);
    CHAR_BY_ID[def.id] = def;
    PROFILES[def.id] = { personality: def.personality || '수수께끼 · 비밀스러움',
      age: def.age || 18, mbti: def.mbti || 'ISTP', height: def.height || 170 };
    var skin = { id: 'cn_' + def.id, name: '노트 · ' + def.name, rarity: 'rare', genre: '*',
      shape: def.shape, c1: def.c1, c2: def.c2, glow: 22, desc: def.name + ' 전용 노트', char: def.id };
    CHAR_NOTE_SKINS.push(skin);
    var E = window.__rhythm;
    if (E && E.noteSkins && !E.noteSkins.filter(function (s) { return s.id === skin.id; }).length) {
      E.noteSkins.push(skin);
    }
    return def;
  }
  function registerNoteSkin(s) {
    if (!s || !s.id) return null;
    var E = window.__rhythm;
    var list = (E && E.noteSkins) || [];
    if (list.filter(function (x) { return x.id === s.id; }).length) return s;
    list.push(s);
    return s;
  }
  function registerTitle(t) {
    if (!t || !t.id || TITLE_BY_ID[t.id]) return null;
    TITLES.push(t);
    TITLE_BY_ID[t.id] = t;
    return t;
  }

  /* ======================================================================
     3. PROGRESS
     ====================================================================== */
  function defaults() {
    return {
      starter: [], startersDone: false, chars: {}, charEq: '',
      levels: {}, tokens: 0, awaken: {}, tokenWeek: '', tokenBought: 0,
      charSkin: {}, variant: 'uniform', hidden: false,
      bossShape: {}, bossShapeEq: '',
      titles: {}, admin: false, eventsSeen: {}, claimedEvents: {},
      bossClearedAll: false
    };
  }
  function fillV7(v) {
    var d = defaults();
    Object.keys(d).forEach(function (k) {
      if (v[k] === undefined) v[k] = (d[k] && typeof d[k] === 'object' && !Array.isArray(d[k])) ? JSON.parse(JSON.stringify(d[k])) : d[k];
    });
    ['chars', 'charSkin', 'bossShape', 'titles', 'claimedEvents', 'levels', 'awaken'].forEach(function (k) {
      if (!v[k] || typeof v[k] !== 'object') v[k] = {};
    });
    if (typeof v.tokens !== 'number') v.tokens = 0;
    if (!Array.isArray(v.starter)) v.starter = [];
    return v;
  }
  function savedV7() {
    var p = prog();
    if (!p) return null;
    var v = p.v7;
    if (!v || typeof v !== 'object') v = p.v7 = {};
    return fillV7(v);
  }
  /* While `Uvimun` is on, every reader sees the in-memory overlay instead of
     the player's saved record.  window._uvmAdminView is never assigned to
     p.v7, so the account keeps its real save. */
  function p7() {
    if (window._uvmAdminSession && window._uvmAdminView) return window._uvmAdminView;
    return savedV7();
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
  function holidayOwnedFor(charId) {
    var v = p7();
    if (!v || !v.charSkin) return false;
    var keys = Object.keys(v.charSkin);
    for (var i = 0; i < keys.length; i++) {
      if (keys[i].indexOf('hday_') === 0 && keys[i].slice(-charId.length - 1) === '_' + charId) return true;
    }
    return false;
  }
  function variantOf() {
    var v = p7();
    if (!v) return 'uniform';
    if (v.variant === 'hidden' && !v.hidden) return 'uniform';
    if (v.variant === 'hanbok' && equippedChar() && !v.charSkin['hanbok_' + equippedChar().id]
        && !holidayOwnedFor(equippedChar().id)) return 'uniform';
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
      '<h3>🎭 캐릭터 선택 <span class="v7count" id="charCount">0/10</span></h3>' +
      '<p class="sub">10명 모두 <b>성격 · 나이 · MBTI · 성별 · 키</b> 프로필이 있어요. 카드를 눌러 프로필과 <b>100개 대사</b>를 확인하고, 🔊 대사 듣기로 목소리를 들어 보세요.</p>' +
      '<div class="v7tokline"><span id="charTokens">🔮 각성 토큰 0개</span><span>강화 100/200/500💎</span></div>' +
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

    /* character detail (levels · abilities · awakening) */
    html += '<div id="modalCharDetail" class="modal v7modal"><div class="sheet">' +
      '<div id="charDetailBody"></div>' +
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

    /* chat */
    html += '<button id="v7ChatFab" class="v7-chatfab" type="button" aria-label="채팅">💬<i id="v7ChatDot"></i></button>' +
      '<div id="v7ChatDrawer" class="v7-chatdrawer">' +
      '<div class="v7-chat-head"><b>💬 채팅</b><span id="v7ChatRoom">전체 로비</span>' +
      '<button id="v7ChatClose" class="v7-chat-x" type="button" aria-label="닫기">✕</button></div>' +
      '<div class="v7tabs" id="v7ChatTabs"><button data-ctab="all" class="on">전체</button>' +
      '<button data-ctab="room" id="v7ChatTabRoom">방 채팅</button></div>' +
      '<div class="v7chat-rbar" id="v7ChatRoomBar" style="display:none">' +
      '<b id="v7ChatRoomName">방</b>' +
      '<button id="v7ChatCopy" class="v7chat-code" type="button" title="방 코드 복사">코드</button>' +
      '<button id="v7ChatMore" class="v7chat-mini" type="button">방 목록</button>' +
      '</div>' +
      '<div class="v7chat-panel" id="v7ChatPanel" style="display:none">' +
      '<div class="v7chat-row"><input id="v7ChatTitleInput" type="text" maxlength="30" autocomplete="off" placeholder="방 이름 (선택)">' +
      '<button id="v7ChatCreate" type="button">방 만들기</button></div>' +
      '<div class="v7chat-row"><input id="v7ChatCodeInput" type="text" maxlength="8" autocomplete="off" autocapitalize="characters" placeholder="방 코드 입력">' +
      '<button id="v7ChatJoin" type="button">입장</button></div>' +
      '<div class="v7chat-recent" id="v7ChatRoomList"></div>' +
      '</div>' +
      '<p class="v7-chat-note" id="v7ChatNote" style="display:none">📴 오프라인 · 서버에 연결되면 같은 방 코드를 넣은 친구와 실시간으로 대화돼요.</p>' +
      '<div class="v7-chat-list" id="v7ChatList"></div>' +
      '<div class="v7-chat-input"><input id="v7ChatInput" type="text" maxlength="200" autocomplete="off" placeholder="메시지를 입력하세요">' +
      '<button id="v7ChatSend" type="button">보내기</button></div>' +
      '</div>';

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
    $('#v7ChatFab').addEventListener('click', function () { chat.open ? closeChat() : openChat(); });
    $('#v7ChatClose').addEventListener('click', closeChat);
    $('#v7ChatSend').addEventListener('click', sendChat);
    $('#v7ChatInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') sendChat(); });
    $('#v7ChatCreate').addEventListener('click', createChatRoom);
    $('#v7ChatJoin').addEventListener('click', function () {
      var i = $('#v7ChatCodeInput');
      joinChatRoom(i ? i.value : '');
    });
    $('#v7ChatCodeInput').addEventListener('input', function () {
      this.value = String(this.value || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    });
    $('#v7ChatCodeInput').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') joinChatRoom(this.value);
    });
    $('#v7ChatTitleInput').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') createChatRoom();
    });
    $('#v7ChatCopy').addEventListener('click', function () { copyChatCode(chat.room); });
    $('#v7ChatMore').addEventListener('click', function () {
      chat.panel = !chat.panel;
      chatRoomBar();
      if (chat.panel) loadChatRooms();
    });
    $('#v7ChatRoomList').addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('button[data-code]') : null;
      if (!b) return;
      var act = b.dataset.act || 'join';
      if (act === 'copy') copyChatCode(b.dataset.code);
      else if (act === 'game') joinChatRoom(b.dataset.code, true);
      else joinChatRoom(b.dataset.code);
    });
    $$('#v7ChatTabs button').forEach(function (b) {
      b.addEventListener('click', function () { setChatTab(b.dataset.ctab); });
    });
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
      '<button class="tile" id="btnV7Chat"><em>💬</em><span>채팅</span><i>플레이어</i></button>' +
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
    $('#btnV7Chat').addEventListener('click', openChat);
    document.addEventListener('click', function (e) {
      var t = e.target;
      if (t && (t.id === 'btnShop' || (t.closest && t.closest('#btnShop')))) {
        setTimeout(ensureShopCard, 350);
      }
    }, true);
    $('#btnV7Final').addEventListener('click', function () {
      var p = prog();
      if (p && window.__rhythm && window.__rhythm.startBoss) {
        if (!window.__rhythm.bossUnlocked(11)) { toast('STAGE 1~10을 모두 클리어하면 열려요'); return; }
        window.__rhythm.startBoss(11);
      }
    });
    refreshHomeBadges();
    ensureV78Bars();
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
      card.innerHTML = portrait(c.id, { w: 132 }) +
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
    var v = real || { chars: {}, charSkin: {}, variant: 'uniform', hidden: false, starter: [], startersDone: false, levels: {} };
    var grid = $('#charGrid');
    if (!grid) return;
    var cc = $('#charCount');
    if (cc) cc.textContent = Object.keys(v.chars).length + '/' + CHARACTERS.filter(function (c) { return !c.v8only; }).length;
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
    var tokLine = $('#charTokens');
    if (tokLine) tokLine.textContent = '🔮 각성 토큰 ' + fmt((v.tokens) || 0) + '개';
    grid.innerHTML = '';
    CHARACTERS.forEach(function (c) {
      if (c.v8only) return;
      var owned = !!v.chars[c.id];
      var lv = levelOf(c.id), aw = isAwake(c.id);
      var card = document.createElement('button');
      card.type = 'button';
      card.className = 'v7chcard' + (owned ? '' : ' locked') + (eq && eq.id === c.id ? ' on' : '') + (aw ? ' awakened' : '');
      card.style.setProperty('--k1', c.c1);
      card.style.setProperty('--k2', c.c2);
      card.innerHTML = (owned ? portrait(c.id, { w: 132, variant: eq && eq.id === c.id ? variantOf() : 'uniform' })
        : '<span class="v7-lockportrait">🔒</span>') +
        '<b>' + (owned ? c.name : '???') + ' <small>' + c.en + '</small></b>' +
        '<i>' + c.alias + '</i>' +
        '<em>' + (owned ? (ABILITY_DEFS[c.ability] ? ABILITY_DEFS[c.ability].icon + ' ' + ABILITY_DEFS[c.ability].name : '') : 'STAGE ' + c.stage + ' 클리어로 해금') + '</em>' +
        '<span class="v78-cardprof">' + profileChips(c) + '</span>' +
        (owned ? '<span class="v7lv">Lv.' + lv + (aw ? ' ✦' : '') + '</span>' : '') +
        '<span class="v7tick">' + (eq && eq.id === c.id ? '장착' : '') + '</span>';
      card.addEventListener('click', function () {
        if (!owned) {
          if (c.stage <= 8) toast('STAGE ' + c.stage + '를 클리어하면 ' + c.name + '가 열려요');
          else toast('STAGE ' + c.stage + ' 클리어 보상으로 열려요');
          return;
        }
        openCharDetail(c.id);
      });
      grid.appendChild(card);
    });
    ensureCharVoiceBar();
    bindCardVoices(grid);
    updateHomeCharBar();
    var vb = $('#v78CharVoiceName');
    if (vb) {
      var eql = equippedChar();
      if (eql) vb.textContent = eql.name + ' · ' + eql.mbti + ' · ' + eql.age + '세';
      var bg = $('#v78SkinBadge');
      var sk = eql ? skinKeyFor(eql.id) : null;
      if (bg) { bg.hidden = !sk; bg.textContent = sk ? skinMeta(sk).badge : ''; }
    }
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
      if (c.v8only && !v.chars[c.id]) return;   /* v8 roster shows only the ones you own */
      var owned = !!v.chars[c.id];
      var card = document.createElement('button');
      card.type = 'button';
      card.className = 'v7chcard small' + (owned ? '' : ' locked') + (pickSel === c.id ? ' on' : '');
      card.style.setProperty('--k1', c.c1);
      card.style.setProperty('--k2', c.c2);
      card.innerHTML = (owned ? portrait(c.id, { w: 96, variant: c.id === (v.charEq || '') ? variantOf() : 'uniform' })
        : '<span class="v7-lockportrait">🔒</span>') +
        '<b>' + (owned ? c.name : '???') + '</b><i>' + c.alias + '</i>' +
        '<span class="v78-pickprof">' + c.mbti + ' · ' + c.age + '세 · ' + c.genderLabel + ' · ' + c.height + 'cm</span>';
      card.addEventListener('click', function () {
        if (!owned) { toast('아직 잠긴 캐릭터예요'); return; }
        pickSel = c.id;
        $$('#pickGrid .v7chcard').forEach(function (el) { el.classList.toggle('on', el.dataset.pick === c.id); });
        renderPick();
      });
      card.dataset.pick = c.id;
      grid.appendChild(card);
    });
    renderPickReco();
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

  /* ======================================================================
     v7.5 · 기간 한정 기념일 — holiday events + limited gacha
     v8.3 · 한국 기념일 · 국경일 · 계절 이벤트 전체 목록
     신정·설날·발렌타인·삼일절·화이트데이·만우절·식목일·어린이날·어버이날·
     스승의날·현충일·제헌절·광복절·추석·국군의날·개천절·한글날·할로윈·
     빼빼로데이·크리스마스·연말 카운트다운까지 21개.  Nothing is fetched:
     the schedule is part of the build, so it works offline and in the APK.
     Each entry is active for ±3 days around its date (lunar holidays ±4).
     ====================================================================== */
  var HOLIDAYS = [
    { id: 'newyear', name: '신정 새해', emoji: '🎍', md: [1, 1], gems: 400, c1: '#7c8cff', c2: '#4be1c0', shape: 'pill',
      theme: '새해 첫 해돋이', body: '새해를 여는 첫 리듬! 기간 한정 스킨과 보석을 받아가세요.' },
    { id: 'seollal', name: '설날', emoji: '🧧', lunar: 'newyear', win: 4, gems: 800, c1: '#e8493a', c2: '#ffd166', shape: 'orb',
      theme: '세배 · 떡국 · 윷놀이', body: '음력 1월 1일 설날 · 세배하고 윷놀이 리듬으로 한 해를 열어요.' },
    { id: 'valentine', name: '발렌타인데이', emoji: '💝', md: [2, 14], gems: 500, c1: '#ff5d9e', c2: '#ffd166', shape: 'heart',
      theme: '초콜릿 · 하트 노트', body: '초콜릿보다 달콤한 하트 노트로 플레이해 보세요.' },
    { id: 'samil', name: '삼일절', emoji: '🇰🇷', md: [3, 1], gems: 600, c1: '#2b57a5', c2: '#cd2e3a', shape: 'slim',
      theme: '태극기 · 만세', body: '1919년 3월 1일 · 태극기 물결 노트로 대한독립 만세를 불러 보세요.' },
    { id: 'whiteday', name: '화이트데이', emoji: '🍬', md: [3, 14], gems: 500, c1: '#7cf0d4', c2: '#fff3b0', shape: 'orb',
      theme: '사탕 · 캔디 노트', body: '사탕처럼 반짝이는 화이트데이 한정 노트 스킨.' },
    { id: 'aprilfool', name: '만우절', emoji: '🃏', md: [4, 1], gems: 400, c1: '#ffd166', c2: '#7c8cff', shape: 'pixel',
      theme: '장난 · 글리치 노트', body: '4월 1일은 거짓말이 리듬이 되는 날 · 글리치 노트로 놀아 보세요.' },
    { id: 'planting', name: '식목일', emoji: '🌱', md: [4, 5], gems: 400, c1: '#4be1c0', c2: '#7cff6b', shape: 'petal',
      theme: '새싹 · 나무 심기', body: '4월 5일 식목일 · 새싹처럼 자라는 콤보를 심어 보세요.' },
    { id: 'children', name: '어린이날', emoji: '🎈', md: [5, 5], gems: 500, c1: '#ffd166', c2: '#ff8a4c', shape: 'star',
      theme: '풍선 · 동심', body: '누구나 어린이! 오늘만큼은 마음껏 리듬을 타요.' },
    { id: 'parents', name: '어버이날', emoji: '💐', md: [5, 8], gems: 500, c1: '#ff8fb1', c2: '#ffd166', shape: 'petal',
      theme: '카네이션 · 감사', body: '5월 8일 어버이날 · 카네이션 노트로 고마운 마음을 전해요.' },
    { id: 'teacher', name: '스승의 날', emoji: '🍎', md: [5, 15], gems: 400, c1: '#ff3b5c', c2: '#ffd166', shape: 'orb',
      theme: '사과 · 칠판', body: '5월 15일 스승의 날 · 칠판 위 사과 노트로 감사를 담아요.' },
    { id: 'memorial', name: '현충일', emoji: '🕯️', md: [6, 6], gems: 600, c1: '#dfe7ff', c2: '#7c8cff', shape: 'pill',
      theme: '조기 · 추모', body: '6월 6일 현충일 · 순국선열을 기리는 차분한 노트로 묵념해요.' },
    { id: 'constitution', name: '제헌절', emoji: '📜', md: [7, 17], gems: 500, c1: '#2b57a5', c2: '#ffd166', shape: 'slim',
      theme: '헌법 · 태극', body: '7월 17일 제헌절 · 헌법을 지키는 태극 물결 노트.' },
    { id: 'liberation', name: '광복절', emoji: '🇰🇷', md: [8, 15], gems: 800, c1: '#cd2e3a', c2: '#2b57a5', shape: 'star',
      theme: '광복 · 태극기 · 불꽃', body: '1945년 8월 15일 광복절 · 태극기 별 노트로 빛나는 자유를 연주해요.' },
    { id: 'chuseok', name: '추석', emoji: '🌕', lunar: 'chuseok', win: 4, gems: 800, c1: '#ffd166', c2: '#ff8a5c', shape: 'ring',
      theme: '보름달 · 송편 · 강강술래', body: '음력 8월 15일 추석 · 보름달 노트로 둥글게 이어지는 콤보를 만들어요.' },
    { id: 'army', name: '국군의 날', emoji: '🎖️', md: [10, 1], gems: 500, c1: '#5a6b4a', c2: '#ffd166', shape: 'pick',
      theme: '의장대 · 퍼레이드', body: '10월 1일 국군의 날 · 씩씩한 행진 리듬으로 박자를 맞춰요.' },
    { id: 'gaecheon', name: '개천절', emoji: '🏔️', md: [10, 3], gems: 600, c1: '#2b57a5', c2: '#7c8cff', shape: 'prism',
      theme: '단군 · 하늘 열림', body: '10월 3일 개천절 · 하늘이 열린 날의 웅장한 노트.' },
    { id: 'hangeul', name: '한글날', emoji: '📖', md: [10, 9], gems: 600, c1: '#ffffff', c2: '#7c8cff', shape: 'cube',
      theme: '한글 · 세종대왕', body: '10월 9일 한글날 · 가사 모드로 한글의 소리를 따라 불러 보세요.' },
    { id: 'halloween', name: '할로윈', emoji: '🎃', md: [10, 31], gems: 600, c1: '#ff8a4c', c2: '#a06bff', shape: 'skull',
      theme: '호박 · 유령', body: '유령 노트가 떠다니는 할로윈 나이트 · 한정 스킨 해금!' },
    { id: 'pepero', name: '빼빼로 데이', emoji: '🍫', md: [11, 11], gems: 500, c1: '#c98a55', c2: '#ff5d9e', shape: 'slim',
      theme: '빼빼로 · 초콜릿', body: '11월 11일 빼빼로 데이 · 하나 둘 셋 넷, 빼빼로처럼 길게 이어지는 콤보 도전!' },
    { id: 'xmas', name: '크리스마스', emoji: '🎄', md: [12, 25], gems: 700, c1: '#ff3b5c', c2: '#4be1c0', shape: 'crown',
      theme: '산타 · 트리', body: '산타 노트와 함께하는 크리스마스 · 한정 스킨과 보석 선물!' },
    { id: 'countdown', name: '연말 카운트다운', emoji: '🎆', md: [12, 31], gems: 700, c1: '#7c8cff', c2: '#ff2d95', shape: 'plasma',
      theme: '불꽃 · 새해 카운트다운', body: '12월 31일 · 3, 2, 1! 불꽃 노트와 함께 새해를 맞이해요.' }
  ];
  /* 음력 기념일의 양력 날짜 (2024–2030 실측 · 범위 밖은 가장 가까운 해로 근사) */
  var LUNAR_DATES = {
    newyear: { 2024: [2, 10], 2025: [1, 29], 2026: [2, 17], 2027: [2, 7], 2028: [1, 26], 2029: [2, 13], 2030: [2, 3] },
    chuseok: { 2024: [9, 17], 2025: [10, 6], 2026: [9, 25], 2027: [9, 15], 2028: [10, 3], 2029: [9, 22], 2030: [9, 12] }
  };
  function dayIndex(d) {
    return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
  }
  function dayOfYearSpan(y) {
    return dayIndex(new Date(y + 1, 0, 1)) - dayIndex(new Date(y, 0, 1));
  }
  function lunarMd(key, year) {
    var t = LUNAR_DATES[key];
    if (!t) return [1, 1];
    if (t[year]) return t[year];
    var best = null;
    Object.keys(t).forEach(function (k) {
      var y = parseInt(k, 10);
      if (best === null || Math.abs(y - year) < Math.abs(best - year)) best = y;
    });
    return t[best] || [1, 1];
  }
  function holidayMd(h, year) {
    var y = year || new Date().getFullYear();
    return h.lunar ? lunarMd(h.lunar, y) : h.md;
  }
  function holidayTarget(h, now) {
    var d = now || new Date();
    var y = d.getFullYear();
    var md = holidayMd(h, y);
    var t = new Date(y, md[0] - 1, md[1]);
    var diff = dayIndex(t) - dayIndex(d);
    /* 이미 지난 기념일은 다음 해 것으로 — 단, 기간(±window) 안이면 그대로 둔다 */
    if (diff < -holidayWindow(h)) {
      md = holidayMd(h, y + 1);
      t = new Date(y + 1, md[0] - 1, md[1]);
    }
    return t;
  }
  function holidayOffset(h, now) {
    return dayIndex(holidayTarget(h, now)) - dayIndex(now || new Date());
  }
  function holidayWindow(h) { return h.win || 3; }
  function holidayActive(now) {
    var d = now || new Date();
    return HOLIDAYS.filter(function (h) { return Math.abs(holidayOffset(h, d)) <= holidayWindow(h); });
  }
  function holidayNow(now) {
    var list = holidayActive(now);
    if (!list.length) return null;
    /* on ties prefer the exact date */
    list.sort(function (a, b) { return Math.abs(holidayOffset(a, now)) - Math.abs(holidayOffset(b, now)); });
    return list[0];
  }
  function holidayUpcoming(n) {
    var out = HOLIDAYS.map(function (h) { return { h: h, off: holidayOffset(h) }; })
      .filter(function (x) { return x.off > holidayWindow(x.h); })
      .sort(function (a, b) { return a.off - b.off; });
    return out.slice(0, n || 3);
  }
  /* full year calendar — every anniversary with its date and D-day */
  function holidayCalendar(now) {
    var d = now || new Date();
    return HOLIDAYS.map(function (h) {
      var t = holidayTarget(h, d);
      var off = dayIndex(t) - dayIndex(d);
      return {
        id: h.id, name: h.name, emoji: h.emoji, lunar: !!h.lunar, theme: h.theme || '',
        md: [t.getMonth() + 1, t.getDate()], date: (t.getMonth() + 1) + '/' + t.getDate(),
        year: t.getFullYear(), off: off, gems: h.gems || 0, body: h.body || '',
        c1: h.c1, c2: h.c2, shape: h.shape || 'pill',
        active: Math.abs(off) <= holidayWindow(h), today: off === 0
      };
    }).sort(function (a, b) {
      /* 다가오는 기념일이 먼저, 지난 기념일은 뒤에 (최근 것부터) */
      var aa = a.off < 0 ? 1000 - a.off : a.off;
      var bb = b.off < 0 ? 1000 - b.off : b.off;
      return aa - bb;
    });
  }
  function holidayKey(h) {
    var d = new Date();
    return 'hday_' + h.id + '_' + d.getFullYear();
  }
  function holidaySkin(h) {
    var me = equippedChar() || CHARACTERS[0];
    return { id: 'hday_' + h.id + '_' + me.id, name: h.emoji + ' ' + h.name + ' 한정 · ' + me.name,
      rarity: 'legend', c1: h.c1, c2: h.c2, char: me.id, holiday: h.id };
  }
  function holidayEventRows(now) {
    var v = p7(); if (!v) return [];
    /* v8.3: every anniversary inside its window gets its own row */
    var list = holidayActive(now);
    if (!list.length) return [];
    return list.map(function (h) {
      var key = holidayKey(h);
      var claimed = !!(v.claimedEvents && v.claimedEvents[key]);
      var off = holidayOffset(h, now);
      return {
        id: key, holiday: true, holidayId: h.id, title: h.emoji + ' ' + h.name + ' 한정 이벤트',
        body: (h.theme ? '🎨 ' + h.theme + ' · ' : '') + h.body + '\n한정 상점·한정 뽑기에서 ' + h.name + ' 캐릭터 · 스킨 · 노트 스킨도 만나보세요.',
        period: off === 0 ? '오늘 · D-DAY' : (off < 0 ? 'D+' + (-off) : 'D-' + off),
        reward_gems: h.gems, reward_item: '한정 스킨 뽑기권', claimed: claimed
      };
    });
  }
  function claimHolidayEvent(ev, btn) {
    var p = prog(); var v = p7();
    if (!p || !v) return;
    if (!v.claimedEvents) v.claimedEvents = {};
    if (v.claimedEvents[ev.id]) { toast('이미 받은 이벤트예요'); return; }
    v.claimedEvents[ev.id] = Date.now();
    p.gems = (p.gems || 0) + (ev.reward_gems || 0);
    save();
    try { if (window.__rhythm && window.__rhythm.syncTopBar) window.__rhythm.syncTopBar(); } catch (e) {}
    ev.claimed = true;
    if (btn) { btn.disabled = true; btn.textContent = '수령 완료'; }
    renderEvents();
    toast('🎉 ' + ev.title + ' 보상 수령! 보석 +' + fmt(ev.reward_gems || 0), 4000);
  }

  function openEvents() {
    openModal('modalEvents');
    loadEvents();
  }
  function loadEvents() {
    var box = $('#eventList');
    if (!box) return;
    apiFetch('events').then(function (j) {
      eventsCache = holidayEventRows().concat(syncEventRows()).concat((j && j.events) || []);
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
    if (!eventsCache.length) { box.innerHTML = '<div class="lb-empty">진행 중인 이벤트가 없어요.</div>'; }
    box.innerHTML = '';
    eventsCache.forEach(function (ev) {
      var d = document.createElement('div');
      d.className = 'v7event' + (ev.claimed ? ' done' : '') + (ev.holiday ? ' holiday' : '');
      d.innerHTML = '<div class="v7event-top"><b>' + esc(ev.title) + '</b><span>' + esc(ev.period || '') + '</span></div>' +
        '<p>' + esc(ev.body || '') + '</p>' +
        '<div class="v7event-foot"><span class="v7rw">💎 ' + fmt(ev.reward_gems || 0) + (ev.reward_item ? ' · ' + esc(ev.reward_item) : '') + '</span>' +
        '<button class="btn small ' + (ev.claimed ? '' : 'primary') + '" ' + (ev.claimed ? 'disabled' : '') + '>' +
        (ev.local ? '🔗 연동됨' : ev.claimed ? '수령 완료' : '보상 받기') + '</button></div>';
      var btn = d.querySelector('button');
      if (btn && !ev.claimed) {
        btn.addEventListener('click', function () {
          if (ev.holiday) claimHolidayEvent(ev, btn);
          else claimEvent(ev, btn);
        });
      }
      box.appendChild(d);
    });
    /* complete anniversary calendar — every Korean anniversary, always visible */
    var cal = holidayRowsAll();
    var head = document.createElement('h4');
    head.className = 'v7soon-head';
    head.textContent = '📅 기념일 · 국경일 달력 (' + cal.length + '개) · 다가오는 순';
    box.appendChild(head);
    var wrap = document.createElement('div');
    wrap.className = 'v7soon v7cal';
    if (!cal.length) wrap.innerHTML = '<div class="tiny">등록된 기념일이 없어요.</div>';
    cal.forEach(function (x) {
      var row = document.createElement('div');
      row.className = 'v7soon-row' + (x.active ? ' now' : '') + (x.dday === '오늘' ? ' dday' : '');
      row.style.setProperty('--h1', x.c1 || '#ffd166');
      row.style.setProperty('--h2', x.c2 || '#7c8cff');
      row.innerHTML = '<b>' + esc(x.emoji) + ' ' + esc(x.name) + (x.lunar ? ' <i class="v7cal-lunar">음력</i>' : '') + '</b>' +
        '<span>' + esc(x.date) + ' · ' + esc(x.dday) + '</span>' +
        '<small>💎 ' + fmt(x.gems) + (x.theme ? ' · ' + esc(x.theme) : '') + '</small>';
      wrap.appendChild(row);
    });
    box.appendChild(wrap);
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
    renderV7Limited();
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
      '<div id="v7Limited"></div>' +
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
    try { renderV7Limited(); } catch (e) {}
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
    try { gachaReveal(results); } catch (e) {}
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
  function renderV7Limited() {
    var box = $('#v7Limited');
    if (!box) return;
    var h = holidayNow();
    if (h) {
      var off = holidayOffset(h);
      box.innerHTML = '<div class="v7lim on" style="--k1:' + h.c1 + ';--k2:' + h.c2 + '">' +
        '<div class="v7lim-top"><b>' + h.emoji + ' ' + esc(h.name) + ' 한정 뽑기</b>' +
        '<span>' + (off === 0 ? 'D-DAY' : off < 0 ? 'D+' + (-off) : 'D-' + off) + ' 마감</span></div>' +
        '<p>' + esc(h.body) + '</p>' +
        '<div class="v7lim-row">' +
        '<button id="v7LimPull1" class="btn primary small" type="button">한정 뽑기 · 300💎</button>' +
        '<button id="v7LimPull10" class="btn small" type="button">10회 · 2,700💎</button></div></div>';
      var b1 = $('#v7LimPull1'), b10 = $('#v7LimPull10');
      if (b1) b1.addEventListener('click', function () { v7LimitedPull(1); });
      if (b10) b10.addEventListener('click', function () { v7LimitedPull(10); });
    } else {
      var soon = holidayUpcoming(2);
      var rows = soon.map(function (x) {
        return '<div class="v7lim-row2"><b>' + x.h.emoji + ' ' + esc(x.h.name) + '</b>' +
          '<span>D-' + x.off + '</span><small>한정 스킨 · 💎' + fmt(x.h.gems) + '</small></div>';
      }).join('');
      box.innerHTML = '<div class="v7lim"><div class="v7lim-top"><b>🎁 한정 뽑기</b><span>준비 중</span></div>' +
        '<p>기념일마다 그날만 열리는 한정 스킨 뽑기가 찾아와요.</p>' + rows + '</div>';
    }
  }
  function v7LimitedPull(times) {
    var p = prog(); var v = p7();
    var h = holidayNow();
    if (!p || !v) return;
    if (!h) { toast('지금은 열린 한정 뽑기가 없어요 · 일정을 확인해 보세요'); return; }
    var cost = times === 10 ? 2700 : 300;
    if ((p.gems || 0) < cost) { toast('보석이 부족해요 · 한정 뽑기는 ' + cost + '💎'); return; }
    p.gems = (p.gems || 0) - cost;
    var owned = ownedChars();
    var got = [];
    for (var i = 0; i < times; i++) {
      var c = (owned.length ? owned[Math.floor(Math.random() * owned.length)] : CHARACTERS[0]);
      var item = { id: 'hday_' + h.id + '_' + c.id, name: h.emoji + ' ' + h.name + ' 한정 · ' + c.name,
        rarity: 'legend', c1: h.c1, c2: h.c2, char: c.id, holiday: h.id };
      var dup = !!v.charSkin[item.id];
      if (dup) p.gems = (p.gems || 0) + 60;
      else v.charSkin[item.id] = true;
      got.push({ item: item, dup: dup, tab: 'char' });
    }
    if (!v.limitedPulls) v.limitedPulls = {};
    v.limitedPulls[holidayKey(h)] = (v.limitedPulls[holidayKey(h)] || 0) + times;
    save();
    try { if (window.__rhythm && window.__rhythm.syncTopBar) window.__rhythm.syncTopBar(); } catch (e) {}
    renderV7Results(got);
    try { gachaReveal(got); } catch (e) {}
    renderV7Gacha('char');
    var news = got.filter(function (r) { return !r.dup; }).length;
    toast(h.emoji + ' ' + h.name + ' 한정 뽑기! 새 스킨 ' + news + '개' + (times - news ? ' · 중복 +' + ((times - news) * 60) + '💎' : ''), 4200);
  }
  function renderV7Gacha(tab) {
    var v = p7(); if (!v) return;
    gachaTab = tab;
    renderV7Limited();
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
        d.innerHTML = '<b>' + (got ? s.name : '???') + '</b><small>' + (got ? '눌러서 장착' : '뽑기로 획득') +'</small>' +
          (got ? portrait(s.char, { w: 54, variant: 'hanbok' }) : '<span class="v7-lockportrait small">🔒</span>') +
          (got ? '<button type="button" class="v78-skinvoice" data-skinvoice="hanbok">🔊 스킨 대사</button>' : '');
        if (got) d.addEventListener('click', function () { v7Equip('char', s); });
        var sv = d.querySelector('.v78-skinvoice');
        if (sv) sv.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); previewSkinVoice(s.char, 'hanbok'); });
        own.appendChild(d);
      });
      /* holiday skins won from a limited banner */
      Object.keys(v.charSkin || {}).forEach(function (id) {
        if (id.indexOf('hday_') !== 0) return;
        var cid = id.slice(id.lastIndexOf('_') + 1);
        var ch = CHAR_BY_ID[cid];
        if (!ch) return;
        var bits = id.split('_');
        var hid = bits[1];
        var hh = HOLIDAYS.filter(function (x) { return x.id === hid; })[0];
        var d2 = document.createElement('div');
        d2.className = 'sk2 hday' + (equippedChar() && equippedChar().id === cid && v.variant === 'hanbok' ? ' on' : '');
        d2.innerHTML = '<b>' + (hh ? hh.emoji : '🎁') + ' ' + (hh ? hh.name : '한정') + ' · ' + ch.name + '</b>' +
          '<small>눌러서 장착</small>' + portrait(cid, { w: 54, variant: 'hanbok' }) +
          '<button type="button" class="v78-skinvoice" data-skinvoice="hday_' + hid + '">🔊 스킨 대사</button>';
        var sv2 = d2.querySelector('.v78-skinvoice');
        if (sv2) sv2.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); previewSkinVoice(cid, 'hday_' + hid); });
        d2.addEventListener('click', function () {
          v.charEq = cid; v.variant = 'hanbok'; save();
          renderV7Gacha('char'); renderChars();
          toast(ch.name + ' · ' + (hh ? hh.name : '한정') + ' 스킨 장착!');
        });
        own.appendChild(d2);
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
     5b. CHARACTER LEVELS · ABILITIES · AWAKENING
     ====================================================================== */
  function levelOf(id) {
    var v = p7();
    return (v && v.levels && v.levels[id]) ? Math.max(1, Math.min(MAX_LEVEL, v.levels[id] | 0)) : 1;
  }
  function isAwake(id) { var v = p7(); return !!(v && v.awaken && v.awaken[id]); }
  function abilityFor(id) { var c = CHAR_BY_ID[id]; return c ? ABILITY_DEFS[c.ability] : null; }
  function abilityValue(id, level, awake) {
    var ab = abilityFor(id);
    if (!ab) return 0;
    return ab.val(level == null ? levelOf(id) : level, awake == null ? isAwake(id) : awake);
  }
  function fmtStat(ab, val) {
    return (ab.digits === 1 ? (Math.round(val * 10) / 10).toFixed(1) : Math.round(val)) + ' ' + ab.unit;
  }
  function fmtUnit(ab, val) {
    return ab.unit === '%' ? Math.round(val) + '%' : ab.unit === 'ms' ? (Math.round(val * 10) / 10) + 'ms'
      : ab.unit === '💎' || ab.unit === '개' ? Math.round(val) + ab.unit : Math.round(val) + ' ' + ab.unit;
  }

  /* the equipped character's live gameplay modifiers */
  function mods() {
    var c = equippedChar();
    var out = { id: '', name: '', level: 1, awake: false, ability: null,
      perfectMul: 1, greatMul: 1, scoreMul: 1, bossMul: 1, holdMul: 1,
      dmgTakenMul: 1, shield: 0, gemBonus: 0, tokenBonus: 10, allMul: 1 };
    if (!c) return out;
    var v = p7();
    if (!v || !v.chars[c.id]) return out;
    var lv = levelOf(c.id), aw = isAwake(c.id);
    out.id = c.id; out.name = c.name; out.level = lv; out.awake = aw;
    out.ability = ABILITY_DEFS[c.ability];
    var a = c.ability;
    if (a === 'perfect') out.perfectMul = abilityValue(c.id, lv, aw) / 95;
    else if (a === 'great') out.greatMul = abilityValue(c.id, lv, aw) / 155;
    else if (a === 'score') out.scoreMul = abilityValue(c.id, lv, aw) / 100;
    else if (a === 'all') out.allMul = abilityValue(c.id, lv, aw) / 100;
    else if (a === 'boss') out.bossMul = abilityValue(c.id, lv, aw) / 100;
    else if (a === 'hold') out.holdMul = abilityValue(c.id, lv, aw) / 100;
    else if (a === 'guard') out.dmgTakenMul = abilityValue(c.id, lv, aw) / 100;
    else if (a === 'shield') out.shield = abilityValue(c.id, lv, aw);
    else if (a === 'gem') out.gemBonus = abilityValue(c.id, lv, aw);
    else if (a === 'token') out.tokenBonus = abilityValue(c.id, lv, aw);
    return out;
  }
  function scoreMul() { var m = mods(); return m.scoreMul * m.allMul; }
  function bossMul() { return mods().bossMul; }
  function holdMul() { return mods().holdMul * mods().allMul; }
  function dmgTakenMul() { return mods().dmgTakenMul; }
  var shieldLeft = 0;
  function resetShield() { shieldLeft = mods().shield; }
  function consumeShield() {
    if (shieldLeft > 0) { shieldLeft--; updateAbilityBadge(); return true; }
    return false;
  }

  function applyJudgeWindows() {
    var E = api();
    if (!E || !E.judge) return;
    var m = mods();
    E.judge.perfect = 0.095 * m.perfectMul;
    E.judge.great = 0.155 * m.greatMul;
    E.judge.good = 0.215 * Math.min(2.2, Math.max(m.greatMul, m.perfectMul));
    E.judge.miss = 0.245 * Math.min(2.2, Math.max(m.greatMul, m.perfectMul));
    var hint = document.getElementById('hudJudgeHint');
    if (hint) {
      hint.textContent = 'PERFECT ±' + Math.round(E.judge.perfect * 1000) + 'ms · GREAT ±' +
        Math.round(E.judge.great * 1000) + 'ms';
    }
  }

  function updateAbilityBadge() {
    var el = document.getElementById('v7abilityBadge');
    if (!el) return;
    var m = mods();
    if (!m.ability) { el.style.display = 'none'; return; }
    var val = abilityValue(m.id, m.level, m.awake);
    el.style.display = '';
    el.className = 'v7-ab' + (m.awake ? ' awake' : '');
    el.innerHTML = '<b>' + m.ability.icon + ' ' + m.ability.name + '</b>' +
      '<span>Lv.' + m.level + (m.awake ? ' ✦각성' : '') + '</span>' +
      '<i>' + m.ability.stat + ' ' + fmtUnit(m.ability, val) + '</i>' +
      (m.shield ? '<em>실드 ' + shieldLeft + '/' + m.shield + '</em>' : '') +
      (m.gemBonus ? '<em>보석 +' + m.gemBonus + '</em>' : '');
  }

  function upgradeChar(id) {
    var v = p7(), p = prog();
    if (!v || !p || !v.chars[id]) return;
    var lv = levelOf(id);
    if (lv >= MAX_LEVEL) { toast('이미 Lv.10 · 각성할 수 있어요'); return; }
    var cost = upgradeCost(lv);
    if ((p.gems || 0) < cost) { toast('보석이 부족해요 · 필요 ' + fmt(cost) + '💎'); return; }
    p.gems -= cost;
    v.levels = v.levels || {};
    v.levels[id] = lv + 1;
    save();
    try { if (window.__rhythm.syncTopBar) window.__rhythm.syncTopBar(); } catch (e) {}
    var c = CHAR_BY_ID[id], ab = ABILITY_DEFS[c.ability];
    toast(c.name + ' Lv.' + (lv + 1) + ' 달성! ' + ab.stat + ' ' +
      fmtUnit(ab, ab.val(lv, isAwake(id))) + ' → ' + fmtUnit(ab, ab.val(lv + 1, isAwake(id))), 4200);
    renderCharDetail(id);
    renderChars();
    updateAbilityBadge();
  }

  function awakenChar(id) {
    var v = p7();
    if (!v || !v.chars[id]) return;
    if (levelOf(id) < MAX_LEVEL) { toast('Lv.10을 먼저 달성해 주세요'); return; }
    if (isAwake(id)) { toast('이미 각성한 캐릭터예요'); return; }
    if ((v.tokens || 0) < AWAKEN_COST) { toast('각성 토큰이 부족해요 · 필요 ' + AWAKEN_COST + '개 (보유 ' + (v.tokens || 0) + ')'); return; }
    v.tokens -= AWAKEN_COST;
    v.awaken = v.awaken || {};
    v.awaken[id] = true;
    save();
    var c = CHAR_BY_ID[id];
    toast('✦ ' + c.name + ' 각성! 능력이 한 단계 더 강해졌어요', 4600);
    renderCharDetail(id);
    renderChars();
    updateAbilityBadge();
  }

  /* ------------------------- character detail --------------------------- */
  var detailId = '';
  function openCharDetail(id) {
    detailId = id;
    renderCharDetail(id);
    openModal('modalCharDetail');
  }
  var FX_NAMES = { petal: '꽃잎', bolt: '번개', pixel: '픽셀', shard: '유리조각', orbit: '궤도',
    stardust: '별가루', void: '블랙홀', prism: '프리즘', neon: '네온', crown: '왕관' };
  function renderCharDetail(id) {
    var body = $('#charDetailBody');
    if (!body) return;
    var c = CHAR_BY_ID[id];
    var v = p7();
    var owned = !!(v && v.chars[id]);
    var lv = levelOf(id), aw = isAwake(id);
    var ab = ABILITY_DEFS[c.ability];
    var cur = ab.val(lv, aw);
    var nxt = lv < MAX_LEVEL ? ab.val(lv + 1, aw) : cur;
    var diff = nxt - cur;
    var isEq = equippedChar() && equippedChar().id === id;
    var nextCost = lv < MAX_LEVEL ? upgradeCost(lv) : 0;
    var seg = '';
    for (var i = 1; i <= MAX_LEVEL; i++) seg += '<i class="' + (i <= lv ? 'on' : '') + '"></i>';
    var html = '<div class="v7d-top">' +
      portrait(id, { w: 186, tall: true, variant: variantOf() }) +
      '<div class="v7d-id"><b>' + c.name + '</b><small>' + c.en + ' · ' + c.genderLabel + '</small>' +
      '<i>' + c.alias + '</i><em>' + esc(c.quote) + '</em></div></div>';
    var dkey = skinKeyFor(id);
    html += '<div class="v78-detailprof">' + profileChips(c) + '</div>' +
      '<div class="v78-detailvoice">' +
      '<div class="v78-dv-top"><b>🎙 ' + esc(c.name) + '의 목소리</b>' +
      '<span class="v78-skinbadge" id="v78DetailBadge"' + (dkey ? '' : ' hidden') + '>' +
      (dkey ? skinMeta(dkey).badge : '') + '</span></div>' +
      '<p id="v78DetailLine">🔊 대사 듣기를 누르면 이 캐릭터의 목소리로 대사를 들려줘요.</p>' +
      '<div class="v78-dv-btns"><button type="button" id="btnDetailVoice" class="v78-voicebtn">🔊 대사 듣기</button>' +
      '<button type="button" id="btnDetailSkinVoice" class="v78-voicebtn skin">✨ 스킨 전용 대사</button></div></div>';
    if (!owned) {
      html += '<p class="sub" style="margin-top:12px">STAGE ' + c.stage + '를 클리어하면 해금됩니다.</p>' +
        '<button class="btn close" id="btnCharDetailClose2">닫기</button>';
      body.innerHTML = html;
      var cl = $('#btnCharDetailClose2');
      if (cl) cl.addEventListener('click', function () { closeModal('modalCharDetail'); });
      return;
    }
    html += '<div class="v7d-ability' + (aw ? ' awake' : '') + '">' +
      '<div class="v7d-ab-head"><b>' + ab.icon + ' ' + ab.name + '</b>' +
      '<span class="v7d-lv">Lv.' + lv + (aw ? ' ✦각성' : '') + '</span></div>' +
      '<p>' + ab.desc + (aw ? ' · <b style="color:#ffe066">각성 보너스 적용 중</b>' : '') + '</p>' +
      '<div class="v7d-stat"><span>' + ab.stat + '</span>' +
      '<b>' + fmtUnit(ab, cur) + '</b>' +
      (lv < MAX_LEVEL ? '<i>→</i><b class="up">' + fmtUnit(ab, nxt) + '</b>' +
        '<em>(' + (diff >= 0 ? '+' : '') + (ab.unit === '%' ? Math.round(diff) : Math.round(diff * 10) / 10) +
        (ab.unit === '%' ? '%p' : ' ' + ab.unit) + ')</em>' : '<em>최대</em>') +
      '</div>' +
      '<div class="v7d-bar">' + seg + '</div>' +
      '<div class="v7d-next">' + (lv < MAX_LEVEL
        ? '다음 강화 <b>' + fmt(nextCost) + '💎</b> · Lv.' + lv + ' → Lv.' + (lv + 1)
        : '최대 레벨 · 각성 가능') + '</div>' +
      (lv < MAX_LEVEL
        ? '<button id="btnCharUpgrade" class="btn primary v7d-btn">강화하기 · ' + fmt(nextCost) + '💎</button>'
        : '') +
      '</div>';
    html += '<div class="v7d-fx' + (aw ? ' on' : '') + '"><b>✦ 타격 이펙트</b><span>' +
      (aw ? FX_NAMES[c.effect] + ' 이펙트 사용 중 · 노트를 칠 때마다 터져요'
          : '각성하면 ' + FX_NAMES[c.effect] + ' 이펙트가 켜져요') + '</span></div>';
    /* awakening */
    var tokens = (p7() && p7().tokens) || 0;
    html += '<div class="v7d-awakebox' + (aw ? ' on' : '') + '">' +
      '<div class="v7d-ab-head"><b>✦ 각성</b><span>토큰 ' + AWAKEN_COST + '개</span></div>';
    if (aw) html += '<p>각성 완료! 전용 오라와 함께 능력이 최종 강화되었습니다.</p>';
    else if (lv < MAX_LEVEL) html += '<p>Lv.10을 달성하면 각성할 수 있어요. (현재 Lv.' + lv + ')</p>';
    else html += '<p>각성하면 능력이 한 번 더 강해지고 전용 오라가 켜집니다.</p>' +
      '<div class="v7d-tokens">보유 토큰 <b>' + fmt(tokens) + '</b> / ' + AWAKEN_COST + '개</div>' +
      '<button id="btnCharAwaken" class="btn v7d-btn ' + (tokens >= AWAKEN_COST ? 'primary' : '') + '" ' +
      (tokens >= AWAKEN_COST ? '' : 'disabled') + '>각성하기 · 토큰 ' + AWAKEN_COST + '개</button>';
    html += '</div>';
    /* skins */
    html += '<div class="v7variants">' +
      '<button data-dv="uniform" class="' + (variantOf() === 'uniform' ? 'on' : '') + '">교복</button>' +
      '<button data-dv="hanbok" class="' + (variantOf() === 'hanbok' ? 'on' : '') + ((p7().charSkin['hanbok_' + id]) ? '' : ' off') + '">한복</button>' +
      '<button data-dv="hidden" class="' + (variantOf() === 'hidden' ? 'on' : '') + (p7().hidden ? '' : ' off') + '">히든</button>' +
      '</div>';
    html += '<button id="btnCharEquip" class="btn ' + (isEq ? '' : 'primary') + ' v7d-btn">' +
      (isEq ? '장착 중' : '이 캐릭터 장착') + '</button>';
    html += '<button class="btn close" id="btnCharDetailClose2">닫기</button>';
    body.innerHTML = html;
    var up = $('#btnCharUpgrade');
    if (up) up.addEventListener('click', function () { upgradeChar(id); });
    var awb = $('#btnCharAwaken');
    if (awb) awb.addEventListener('click', function () { awakenChar(id); });
    var eqb = $('#btnCharEquip');
    if (eqb) eqb.addEventListener('click', function () {
      equipChar(id);
      renderCharDetail(id);
      renderChars();
      toast(c.name + ' 장착! ' + ab.name + ' Lv.' + lv);
    });
    var dv = $('#btnDetailVoice');
    if (dv) dv.addEventListener('click', function () {
      var res = previewVoice(id, {});
      var ln = $('#v78DetailLine');
      var bg = $('#v78DetailBadge');
      if (ln && res) ln.textContent = (res.entry.skin ? '✨ ' : '') + res.entry.text;
      if (bg) { bg.hidden = !(res && res.entry.skin); bg.textContent = res && res.entry.skin ? skinMeta(res.entry.skinKey).badge : ''; }
    });
    var dsv = $('#btnDetailSkinVoice');
    if (dsv) dsv.addEventListener('click', function () {
      var k = dkey || skinKeyFor(id);
      if (!k) { toast('한복 · 히든 · 한정 스킨을 착용하면 전용 대사가 열려요'); return; }
      var entry = previewSkinVoice(id, k);
      var ln = $('#v78DetailLine');
      var bg = $('#v78DetailBadge');
      if (ln && entry) ln.textContent = '✨ ' + entry.text;
      if (bg) { bg.hidden = false; bg.textContent = skinMeta(k).badge; }
    });
    $$('#charDetailBody .v7variants button').forEach(function (b) {
      b.addEventListener('click', function () {
        var want = b.dataset.dv;
        if (want === 'hanbok' && !p7().charSkin['hanbok_' + id]) { toast('한복 스킨은 뽑기에서 얻을 수 있어요'); return; }
        if (want === 'hidden' && !p7().hidden) { toast('모든 칭호를 모으면 히든 스킨이 열려요'); return; }
        p7().variant = want; save(); renderCharDetail(id); renderChars();
      });
    });
    var cd = $('#btnCharDetailClose2');
    if (cd) cd.addEventListener('click', function () { closeModal('modalCharDetail'); });
  }

  /* ----------------------------- token shop ----------------------------- */
  function weekKey() {
    var d = new Date();
    var t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    var day = t.getUTCDay() || 7;
    t.setUTCDate(t.getUTCDate() + 4 - day);
    var y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
    var week = Math.ceil(((t - y0) / 86400000 + 1) / 7);
    return t.getUTCFullYear() + '-W' + (week < 10 ? '0' : '') + week;
  }
  function tokenWeek() {
    var v = p7();
    if (!v) return { week: weekKey(), bought: 0 };
    if (v.tokenWeek !== weekKey()) { v.tokenWeek = weekKey(); v.tokenBought = 0; }
    return { week: v.tokenWeek, bought: v.tokenBought || 0 };
  }
  function renderTokenCard() {
    var box = $('#v7TokenCard');
    if (!box) return;
    var v = p7();
    var tw = tokenWeek();
    var left = Math.max(0, TOKEN_WEEK_CAP - tw.bought);
    box.innerHTML = '<h2>🔮 각성 토큰</h2>' +
      '<p class="sub">Lv.10 캐릭터를 각성시키는 토큰. 100개 · <b>10💎</b> · 주 3회 제한.</p>' +
      '<div class="v7tok-row"><span>이번 주 구매</span><b>' + tw.bought + ' / ' + TOKEN_WEEK_CAP + '</b></div>' +
      '<div class="v7tok-row"><span>보유 토큰</span><b>' + fmt((v && v.tokens) || 0) + '개</b></div>' +
      '<button id="btnBuyTokens" class="btn primary" ' + (left ? '' : 'disabled') + '>' +
      (left ? '각성 토큰 100개 사기 · 10💎 (' + left + '회 남음)' : '이번 주 구매 완료 (3/3)') + '</button>' +
      '<p class="tiny">매주 월요일 초기화 · 곡을 끝낼 때마다 각성 토큰 +10</p>';
    var b = $('#btnBuyTokens');
    if (b) b.addEventListener('click', buyTokens);
  }
  function ensureShopCard() {
    var sheet = $('#modalShop .sheet');
    if (!sheet) return;
    if (!$('#v7TokenCard')) {
      var card = document.createElement('div');
      card.id = 'v7TokenCard';
      card.className = 'v7tokcard';
      var close = sheet.querySelector('.btn.close');
      if (close) sheet.insertBefore(card, close); else sheet.appendChild(card);
    }
    renderTokenCard();
    loadTokenInfo();
  }
  function loadTokenInfo() {
    apiFetch('tokens/info').then(function (j) {
      if (!j || !j.ok) return;
      var v = p7();
      if (!v) return;
      if (j.week) v.tokenWeek = j.week;
      if (typeof j.bought === 'number') v.tokenBought = j.bought;
      if (typeof j.tokens === 'number') v.tokens = j.tokens;
      save();
      renderTokenCard();
    }).catch(function () {});
  }
  function buyTokens() {
    var v = p7(), p = prog();
    if (!v || !p) return;
    var btn = $('#btnBuyTokens');
    if (btn) btn.disabled = true;
    apiFetch('tokens/buy', {}).then(function (j) {
      if (!j || !j.ok) {
        if (j && j.error === 'limit') { toast('이번 주 구매 한도(3/3)를 모두 썼어요'); }
        else if (j && j.error === 'gems') { toast('보석이 부족해요 · 10💎 필요'); }
        else { localBuyTokens(); }
        renderTokenCard();
        return;
      }
      if (j.user && typeof j.user.gems === 'number') p.gems = j.user.gems;
      /* merge, never replace: the server's copy does not carry the local
         week counter and would wipe levels/characters with it */
      if (j.progress && j.progress.v7) {
        var srv = j.progress.v7;
        Object.keys(srv).forEach(function (k) { v[k] = srv[k]; });
      } else {
        v.tokens = (v.tokens || 0) + TOKEN_PACK;
      }
      if (j.week) v.tokenWeek = j.week;
      if (typeof j.bought === 'number') v.tokenBought = j.bought;
      if (typeof j.tokens === 'number') v.tokens = j.tokens;
      save();
      try { if (window.__rhythm.syncTopBar) window.__rhythm.syncTopBar(); } catch (e) {}
      renderTokenCard();
      toast('🔮 각성 토큰 +' + TOKEN_PACK + '개 · 보유 ' + fmt(v.tokens) + '개', 3600);
    }).catch(function () { localBuyTokens(); renderTokenCard(); });
  }
  function localBuyTokens() {
    var v = p7(), p = prog();
    if (!v || !p) return false;
    var tw = tokenWeek();
    if (tw.bought >= TOKEN_WEEK_CAP) { toast('이번 주 구매 한도(3/3)를 모두 썼어요'); return false; }
    if ((p.gems || 0) < TOKEN_PACK_GEMS) { toast('보석이 부족해요 · 10💎 필요'); return false; }
    p.gems -= TOKEN_PACK_GEMS;
    v.tokens = (v.tokens || 0) + TOKEN_PACK;
    v.tokenBought = tw.bought + 1;
    save();
    try { if (window.__rhythm.syncTopBar) window.__rhythm.syncTopBar(); } catch (e) {}
    toast('🔮 각성 토큰 +' + TOKEN_PACK + '개 (오프라인) · 보유 ' + fmt(v.tokens) + '개', 3600);
    return true;
  }

  /* ======================================================================
     5c. PLAYER CHAT — text-message bubbles (lobby + room)
     ====================================================================== */
  var chat = { open: false, tab: 'all', room: '', roomTitle: '', lastId: 0, timer: 0,
    busy: false, offline: false, seen: {}, rooms: [], panel: false };

  var CHAT_ROOM_KEY = 'rhythm.chat.room';
  var CHAT_ROOMS_KEY = 'rhythm.chat.rooms';

  function chatSavedRoom() {
    try {
      var raw = localStorage.getItem(CHAT_ROOM_KEY);
      if (!raw) return null;
      var o = JSON.parse(raw);
      return (o && o.code) ? o : null;
    } catch (e) { return null; }
  }
  function chatRememberRoom(code, title) {
    try {
      if (code) localStorage.setItem(CHAT_ROOM_KEY, JSON.stringify({ code: code, title: title || '' }));
      else localStorage.removeItem(CHAT_ROOM_KEY);
    } catch (e) {}
  }
  function gameRoomCode() {
    var R = window.RhythmRoom;
    return (R && R.code) ? String(R.code).toUpperCase() : '';
  }
  function chatTime(ts) {
    var d = new Date((ts || 0) * 1000);
    if (!ts) return '';
    return (d.getHours() < 10 ? '0' : '') + d.getHours() + ':' + (d.getMinutes() < 10 ? '0' : '') + d.getMinutes();
  }
  function chatAvatar(id) {
    var c = CHAR_BY_ID[id];
    if (!c) return '<span class="v7ava v7ava-x">?</span>';
    return '<span class="v7ava" style="--k1:' + c.c1 + ';--k2:' + c.c2 + '">' + portrait(id, { w: 26 }) + '</span>';
  }
  function chatBubble(m) {
    var mine = !!m.mine;
    return '<div class="v7msg' + (mine ? ' mine' : '') + '" data-id="' + m.id + '">' +
      (mine ? '' : chatAvatar(m.char_id)) +
      '<div class="v7msg-body">' +
      (mine ? '' : '<b class="v7nick">' + esc(m.nickname) + '</b>') +
      '<div class="v7bubble">' + esc(m.message) + '</div>' +
      '<small class="v7time">' + chatTime(m.at) + '</small>' +
      '</div></div>';
  }
  function chatScroll() {
    var list = $('#v7ChatList');
    if (list) list.scrollTop = list.scrollHeight;
  }
  function chatEmpty(text) {
    var list = $('#v7ChatList');
    if (list) list.innerHTML = '<div class="v7chat-empty">' + text + '</div>';
  }
  function chatHead() {
    var span = $('#v7ChatRoom');
    if (!span) return;
    if (chat.tab !== 'room') { span.textContent = '전체 로비'; return; }
    if (!chat.room) { span.textContent = '방 채팅'; return; }
    span.textContent = (chat.roomTitle ? chat.roomTitle + ' · ' : '') + chat.room;
  }
  function chatRoomBar() {
    var inRoom = chat.tab === 'room' && !!chat.room;
    var bar = $('#v7ChatRoomBar');
    if (bar) bar.style.display = inRoom ? '' : 'none';
    var panel = $('#v7ChatPanel');
    if (panel) panel.style.display = (chat.tab === 'room' && (!inRoom || chat.panel)) ? '' : 'none';
    var name = $('#v7ChatRoomName');
    if (name) name.textContent = chat.roomTitle || (chat.room ? '방 ' + chat.room : '방 채팅');
    var codeBtn = $('#v7ChatCopy');
    if (codeBtn) codeBtn.textContent = chat.room ? chat.room + ' ⧉' : '코드';
    var input = $('#v7ChatInput');
    if (input) input.placeholder = (chat.tab === 'room' && chat.room) ? '방에 메시지를 보내세요' : '메시지를 입력하세요';
  }
  function chatPoll(on) {
    if (chat.timer) { clearInterval(chat.timer); chat.timer = 0; }
    if (on) chat.timer = setInterval(loadChat, 3000);
  }
  function chatRoomsCached() {
    try {
      var raw = localStorage.getItem(CHAT_ROOMS_KEY);
      var arr = raw ? JSON.parse(raw) : null;
      if (Array.isArray(arr)) chat.rooms = arr;
    } catch (e) {}
  }
  function renderRoomList() {
    var box = $('#v7ChatRoomList');
    if (!box) return;
    var html = '';
    var g = gameRoomCode();
    if (g && g !== chat.room) {
      html += '<button type="button" class="v7chat-game" data-code="' + esc(g) + '" data-act="game">' +
        '게임 방 ' + esc(g) + ' 채팅으로 입장</button>';
    }
    var rooms = chat.rooms || [];
    if (!rooms.length) {
      html += '<div class="v7chat-empty2">아직 만든 방이 없어요.<br>방을 만들거나 <b>6자리 코드</b>로 입장해 보세요.</div>';
    }
    rooms.forEach(function (r) {
      html += '<div class="v7chat-room' + (r.code === chat.room ? ' on' : '') + '">' +
        '<button type="button" class="v7chat-rjoin" data-code="' + esc(r.code) + '" data-act="join">' +
        '<b>' + esc(r.title || '이름 없는 방') + '</b>' +
        '<small>' + esc(r.code) + (r.last_text ? ' · ' + esc(String(r.last_text).slice(0, 16)) : ' · 새 방') + '</small>' +
        '</button>' +
        '<button type="button" class="v7chat-rcopy" data-code="' + esc(r.code) + '" data-act="copy">복사</button>' +
        '</div>';
    });
    box.innerHTML = html;
  }
  function loadChatRooms() {
    apiFetch('chat/rooms').then(function (j) {
      if (!j || !j.ok) return;
      chat.rooms = j.rooms || [];
      try { localStorage.setItem(CHAT_ROOMS_KEY, JSON.stringify(chat.rooms)); } catch (e) {}
      if (chat.room) {
        chat.rooms.forEach(function (r) {
          if (r.code === chat.room && r.title && r.title !== chat.roomTitle) {
            chat.roomTitle = r.title;
            chatRememberRoom(r.code, r.title);
            chatHead(); chatRoomBar();
          }
        });
      }
      renderRoomList();
    }).catch(function () {});
  }
  function openChat() {
    var box = $('#v7ChatDrawer');
    if (!box) return;
    chat.open = true;
    box.classList.add('show');
    var fab = $('#v7ChatFab');
    if (fab) fab.classList.add('on');
    if (chat.tab !== 'room') chat.tab = chat.tab || 'all';
    if (chat.tab === 'room' && !chat.room) {
      var saved = chatSavedRoom();
      if (saved) { chat.room = saved.code; chat.roomTitle = saved.title || ''; }
    }
    chatRoomsCached();
    setChatTab(chat.tab || 'all');
  }
  function closeChat() {
    chat.open = false;
    var box = $('#v7ChatDrawer');
    if (box) box.classList.remove('show');
    var fab = $('#v7ChatFab');
    if (fab) fab.classList.remove('on');
    chatPoll(false);
  }
  function setChatTab(tab) {
    chat.tab = tab;
    if (tab === 'all') { chat.room = ''; chat.roomTitle = ''; }
    else if (!chat.room) {
      var saved = chatSavedRoom();
      if (saved) { chat.room = saved.code; chat.roomTitle = saved.title || ''; }
    }
    chat.lastId = 0;
    chat.seen = {};
    $$('#v7ChatTabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.ctab === tab); });
    var list = $('#v7ChatList');
    if (list) list.innerHTML = '';
    chat.panel = tab === 'room' ? !chat.room : false;
    chatHead();
    chatRoomBar();
    if (tab === 'room') {
      renderRoomList();
      loadChatRooms();
      if (!chat.room) {
        chatPoll(false);
        chatEmpty('방을 만들거나 <b>코드</b>로 입장해 보세요.<br>방을 만들면 6자리 코드가 생겨요.');
        return;
      }
    }
    loadChat();
    chatPoll(true);
  }
  function chatEnterRoom(code, title) {
    code = String(code || '').toUpperCase();
    if (!code) return;
    chat.room = code;
    chat.roomTitle = title || '';
    chat.tab = 'room';
    chat.panel = false;
    chat.lastId = 0;
    chat.seen = {};
    chatRememberRoom(code, chat.roomTitle);
    $$('#v7ChatTabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.ctab === 'room'); });
    var list = $('#v7ChatList');
    if (list) list.innerHTML = '';
    chatHead();
    chatRoomBar();
    renderRoomList();
    loadChat();
    chatPoll(true);
  }
  function chatExitRoom() {
    chat.room = '';
    chat.roomTitle = '';
    chat.panel = true;
    chat.lastId = 0;
    chat.seen = {};
    chatRememberRoom('', '');
    var list = $('#v7ChatList');
    if (list) list.innerHTML = '';
    chatHead();
    chatRoomBar();
    renderRoomList();
    chatPoll(false);
    chatEmpty('방에서 나왔어요. 다른 방을 만들거나 <b>코드</b>로 입장해 보세요.');
    toast('방에서 나왔어요');
  }
  function copyChatCode(code) {
    if (!code) return;
    var done = function () { toast('방 코드 ' + code + ' 를 복사했어요'); };
    var fallback = function () {
      try {
        var ta = document.createElement('textarea');
        ta.value = code;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) done(); else toast('복사할 수 없어요 · 코드 ' + code);
      } catch (e) { toast('복사할 수 없어요 · 코드 ' + code); }
    };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(code).then(done, fallback);
        return;
      }
    } catch (e) {}
    fallback();
  }
  function createChatRoom() {
    if (chat.busy) return;
    var inp = $('#v7ChatTitleInput');
    var title = inp ? String(inp.value || '').trim().slice(0, 30) : '';
    chat.busy = true;
    apiFetch('chat/rooms', { title: title }).then(function (j) {
      chat.busy = false;
      if (!j || !j.ok || !j.room) {
        toast(j && j.error === 'no_session' ? '먼저 로그인해 주세요' : '방을 만들지 못했어요');
        return;
      }
      if (inp) inp.value = '';
      chatEnterRoom(j.room.code, j.room.title);
      toast('채팅방 ' + j.room.code + ' 를 만들었어요! 코드를 친구에게 알려주세요', 3600);
      loadChatRooms();
    }).catch(function () { chat.busy = false; toast('방을 만들지 못했어요'); });
  }
  function joinChatRoom(code, makeIfMissing) {
    code = String(code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!code) { toast('방 코드를 입력해 주세요'); return; }
    if (chat.busy) return;
    chat.busy = true;
    var body = { code: code };
    if (makeIfMissing) { body.create = true; body.title = '게임 방'; }
    apiFetch('chat/rooms', body).then(function (j) {
      chat.busy = false;
      if (!j || !j.ok) {
        toast(j && j.error === 'not_found' ? '그 코드의 방이 없어요' : '입장하지 못했어요');
        return;
      }
      var inp = $('#v7ChatCodeInput');
      if (inp) inp.value = '';
      chatEnterRoom(j.room.code, j.room.title);
      toast('채팅방 ' + j.room.code + ' 에 입장했어요' + (j.created ? ' (새로 만들었어요)' : ''));
      loadChatRooms();
    }).catch(function () { chat.busy = false; toast('입장하지 못했어요'); });
  }
  function loadChat() {
    if (!chat.open) return;
    if (chat.tab === 'room' && !chat.room) return;
    var room = chat.room || '';
    var url = 'chat?room=' + encodeURIComponent(room) + (chat.lastId ? '&after=' + chat.lastId : '');
    apiFetch(url).then(function (j) {
      if (!j || !j.ok) return;
      chat.offline = !!j.offline;
      var list = $('#v7ChatList');
      if (!list) return;
      var msgs = j.messages || [];
      if (!msgs.length && !chat.lastId) {
        chatEmpty('아직 메시지가 없어요.<br>첫 메시지를 남겨보세요!');
      }
      msgs.forEach(function (m) {
        if (chat.seen[m.id]) return;
        chat.seen[m.id] = true;
        if (chat.lastId === 0 || !$('#v7ChatList .v7chat-empty')) {
          var empty = $('#v7ChatList .v7chat-empty');
          if (empty) empty.remove();
        }
        list.insertAdjacentHTML('beforeend', chatBubble(m));
        chat.lastId = Math.max(chat.lastId, m.id);
      });
      if (msgs.length) chatScroll();
      var note = $('#v7ChatNote');
      if (note) {
        note.style.display = '';
        if (chat.offline) {
          note.className = 'v7-chat-note';
          note.innerHTML = '📴 오프라인 · 서버에 연결되면 같은 방 코드를 넣은 친구와 실시간으로 대화돼요.';
        } else {
          note.className = 'v7-chat-note on';
          note.innerHTML = '🌐 실시간 채팅 연결됨 · 같은 방 코드를 넣은 친구와 바로 대화돼요';
        }
      }
    }).catch(function () {});
  }
  function sendChat() {
    var inp = $('#v7ChatInput');
    if (!inp) return;
    var text = (inp.value || '').trim();
    if (!text || chat.busy) return;
    if (chat.tab === 'room' && !chat.room) { toast('먼저 방을 만들거나 입장해 주세요'); return; }
    chat.busy = true;
    var v = p7();
    var cid = (v && v.charEq) || '';
    apiFetch('chat', { room: chat.room || '', message: text, char_id: cid }).then(function (j) {
      chat.busy = false;
      if (!j || !j.ok) {
        toast(j && j.error === 'too_fast' ? '잠깐! 조금 천천히 보내 주세요' : '메시지를 보내지 못했어요');
        return;
      }
      inp.value = '';
      var list = $('#v7ChatList');
      if (list) {
        var empty = $('#v7ChatList .v7chat-empty');
        if (empty) empty.remove();
        if (!chat.seen[j.message.id]) {
          chat.seen[j.message.id] = true;
          list.insertAdjacentHTML('beforeend', chatBubble(j.message));
          chat.lastId = Math.max(chat.lastId, j.message.id);
        }
        if (j.reply && !chat.seen[j.reply.id]) {
          chat.seen[j.reply.id] = true;
          list.insertAdjacentHTML('beforeend', chatBubble(j.reply));
          chat.lastId = Math.max(chat.lastId, j.reply.id);
        }
        chatScroll();
      }
      setTimeout(loadChat, 900);
    }).catch(function () { chat.busy = false; toast('메시지를 보내지 못했어요'); });
  }

  /* ======================================================================
     6. ENGINE HOOKS
     ====================================================================== */
  function suppressCanvasBoss() { return true; }

  function notePath(c, shape, cx, cy, w, h, rot) {
    w = Math.max(0.5, w || 0); h = Math.max(0.5, h || 0);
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
    w = Math.max(0.5, w || 0); h = Math.max(0.5, h || 0);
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
    r = Math.max(0.5, r || 0);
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
  var lastCallIx = -1;
  function drawBossCall(ctx, lane, x, laneW, receptorY, a, G) {
    var sk = bossSkinFor(G);
    if (!sk) return;
    if (G.boss && G.boss.callIx !== lastCallIx) {
      lastCallIx = G.boss.callIx;
      var bs = document.querySelector('#v7bossArt .v7-svg');
      if (bs) poseStrike(bs);
    }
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

  /* animated pose rig: idle breathing/sway + strike when acting ---------- */
  var POSE_HITS = ['pose-hit-0', 'pose-hit-1', 'pose-hit-2', 'pose-hit-3'];
  var bossPoseIx = 0;
  function poseTargets(el) {
    var out = [];
    if (!el) return out;
    if (el.classList && (el.classList.contains('v7-pose-wrap') || el.classList.contains('v7-svg'))) out.push(el);
    if (el.querySelectorAll) {
      Array.prototype.forEach.call(el.querySelectorAll('.v7-pose-wrap, .v7-svg'), function (x) { out.push(x); });
    }
    return out;
  }
  function poseHit(el, lane) {
    var targets = poseTargets(el);
    if (!targets.length) return;
    var cls = POSE_HITS[(lane == null ? (bossPoseIx++) : lane) % 4];
    targets.forEach(function (t) {
      POSE_HITS.forEach(function (k) { if (k !== cls) t.classList.remove(k); });
      t.classList.remove(cls);
      void t.offsetWidth;
      t.classList.add(cls);
      clearTimeout(t._poseT);
      t._poseT = setTimeout(function () { t.classList.remove(cls); }, 470);
    });
  }
  function poseDance(el) { poseHit(el, 1); }
  function idleGroove(el, bpm) {
    if (!el || !el.classList) return;
    var b = bpm > 40 && bpm < 260 ? bpm : 120;
    el.style.setProperty('--groove', (240 / b).toFixed(3) + 's');
    el.classList.add('pose-idle-groove');
  }
  function grooveAll(root, bpm) {
    if (!root) return;
    var list = poseTargets(root);
    if (!list.length && root.classList && root.classList.contains('v7-svg')) list = [root];
    Array.prototype.forEach.call(list, function (el) { idleGroove(el, bpm); });
  }

  /* per-character hit effects ------------------------------------------- */
  function spawnHit(effects, lane, cx, y, laneW, jr) {
    /* v7.5: the centre-stage character answers every lane with its own motion */
    try { centerHit(lane); } catch (e) {}
    var c = equippedChar();
    if (!c) return false;
    try {
      var pv = document.querySelector('#v7playerArt .v7-pose-wrap, #v7playerArt .v7-svg');
      if (pv) poseHit(pv, lane);
    } catch (e) {}
    /* the character's own hit effect is an awakening reward: before each성 the
       standard note-skin feedback from the engine plays instead */
    if (!isAwake(c.id)) return false;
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

  /* =====================================================================
     v7.7 · centre-stage character — sprite rig on its own canvas
     The exact anime illustration (chars/<id>.webp) is sliced into six
     feathered regions and re-assembled on a dedicated Canvas2D every frame
     (rig.js): 4/4 groove from the song clock, four hit poses, 3D shading,
     floor shadow and a glowing mic.  Still pointer-events:none, still behind
     #cv, so taps and notes are untouched.
     ===================================================================== */
  var ccHitTimer = 0, ccLastLane = -1;
  function centerChar() {
    var stageEl = document.getElementById('stage');
    if (!stageEl) return null;
    var el = document.getElementById('v7CenterChar');
    if (!el) {
      el = document.createElement('div');
      el.id = 'v7CenterChar';
      el.setAttribute('aria-hidden', 'true');
      el.innerHTML =
        '<i class="v7-cc-glow" aria-hidden="true"></i>' +
        '<canvas class="v7-cc-cv" aria-hidden="true"></canvas>' +
        '<i class="v7-cc-ring" aria-hidden="true"></i>';
      /* v8.4: 동작 이름 배지(예: ⌨️ 컴퓨터 타자치기)는 플레이 화면에 표시하지 않는다 */
      stageEl.insertBefore(el, stageEl.firstChild);
    }
    return el;
  }
  function showCenterChar(song) {
    var me = equippedChar();
    var el = centerChar();
    if (!el) return;
    if (!me) {
      el.classList.remove('on');
      el.removeAttribute('data-char');
      try { if (window.__V7Rig) window.__V7Rig.unmount(); } catch (e) {}
      return;
    }
    var cv = el.querySelector('canvas.v7-cc-cv');
    el.setAttribute('data-char', me.id);
    el.style.setProperty('--cc1', me.c1);
    el.style.setProperty('--cc2', me.c2);
    if (window.__V7Rig && cv) {
      try {
        window.__V7Rig.mount(cv, { charId: me.id, variant: variantOf(),
          awake: isAwake(me.id), bpm: (song && song.bpm) || 120 });
      } catch (e) {}
    }
    el.classList.remove('hit-0', 'hit-1', 'hit-2', 'hit-3');
    el.classList.add('on');
  }
  function hideCenterChar() {
    var el = document.getElementById('v7CenterChar');
    clearTimeout(ccHitTimer);
    if (el) el.classList.remove('on', 'hit-0', 'hit-1', 'hit-2', 'hit-3');
    try { if (window.__V7Rig) window.__V7Rig.unmount(); } catch (e) {}
  }
  function centerHit(lane) {
    var el = document.getElementById('v7CenterChar');
    if (!el || !el.classList.contains('on')) return;
    var i = ((lane == null ? 0 : lane) | 0) % 4;
    var lc = null;
    try {
      lc = (window.__rhythm && window.__rhythm.laneColors) ? window.__rhythm.laneColors() : null;
    } catch (e) {}
    el.style.setProperty('--cc-hit', (lc && lc[i]) || '#9bb0ff');
    try { if (window.__V7Rig) window.__V7Rig.hit(i); } catch (e) {}
    if (!el.classList.contains('hit-' + i)) {
      el.classList.remove('hit-0', 'hit-1', 'hit-2', 'hit-3');
      el.classList.add('hit-' + i);
    }
    clearTimeout(ccHitTimer);
    ccHitTimer = setTimeout(function () {
      el.classList.remove('hit-0', 'hit-1', 'hit-2', 'hit-3');
    }, 460);
    ccLastLane = i;
  }

  /* boss stage art (DOM svg over the canvas) ----------------------------- */
  function bossDef(stage) {
    var B = (api() && api().bosses) || [];
    return B.filter(function (b) { return b.stage === stage; })[0] || null;
  }
  function onGameStart(G, song, opts) {
    removeBossArt();
    applyJudgeWindows();
    resetShield();
    try { showCenterChar(song); } catch (e) {}
    var hud2 = document.querySelector('#scrGame .hud2');
    if (hud2 && !document.getElementById('v7abilityBadge')) {
      var bd = document.createElement('div');
      bd.id = 'v7abilityBadge';
      bd.className = 'v7-ab';
      hud2.appendChild(bd);
    }
    updateAbilityBadge();
    var v = p7();
    var me = equippedChar();
    var scr = document.getElementById('scrGame');
    if (scr) scr.classList.remove('v7-hasboss');
    if (me && v && v.startersDone) {
      var cast = castBar();
      if (cast) {
        var pv = document.createElement('div');
        pv.id = 'v7playerArt';
        pv.className = 'v7-player';
        pv.innerHTML = portrait(me.id, { w: 64, variant: variantOf(), cls: 'v7-player-p' });
        cast.appendChild(pv);
        grooveAll(pv, song.bpm);
        try { window.dispatchEvent(new Event('resize')); } catch (e) {}
      }
    }
    if (!G || !G.round || !G.round.boss) return;
    var def = G.round.boss.def;
    var stageEl = castBar();
    if (!stageEl) return;
    if (scr) scr.classList.add('v7-hasboss');
    var wrap = document.createElement('div');
    wrap.id = 'v7bossArt';
    wrap.className = 'v7-bossart' + (def.multi ? ' final' : '');
    if (def.multi) {
      wrap.innerHTML = def.multi.map(function (st, i) {
        var c = charByStage(st);
        return '<span class="v7-final-boss" style="--i:' + i + ';--k1:' + c.c1 + ';--k2:' + c.c2 + '">' +
          charArt(c.id, {}) + '<i>' + c.name + '</i></span>';
      }).join('');
    } else {
      var c = charByStage(def.stage);
      if (!c) return;
      wrap.innerHTML = '<span class="v7-single-boss" style="--k1:' + c.c1 + ';--k2:' + c.c2 + '">' +
        charArt(c.id, {}) +
        '<i class="v7-boss-quote">' + esc(c.quote) + '</i></span>';
    }
    stageEl.appendChild(wrap);
    grooveAll(wrap, song.bpm);
    try { window.dispatchEvent(new Event('resize')); } catch (e) {}
    watchBossFx(wrap);
  }
  function castBar() {
    var bar = document.getElementById('v7CastBar');
    if (bar) return bar;
    var stageEl = document.getElementById('stage');
    if (!stageEl || !stageEl.parentNode) return null;
    bar = document.createElement('div');
    bar.id = 'v7CastBar';
    bar.className = 'v7-castbar';
    stageEl.parentNode.insertBefore(bar, stageEl);
    return bar;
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
          var bs = wrap.querySelector('.v7-pose-wrap, .v7-svg');
          if (bs) poseHit(bs, bossPoseIx++);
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
        box.innerHTML = portrait(c.id, { w: 104 });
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
    try { hideCenterChar(); } catch (e) {}
    var v = p7(); if (!v) return;
    var awarded = [];
    /* awakening tokens and the equipped character's clear bonuses */
    var m = mods();
    var gainedTokens = Math.max(1, Math.round(10 + (m.tokenBonus - 10)));
    v.tokens = (v.tokens || 0) + gainedTokens;
    awarded.push('🔮 각성 토큰 +' + gainedTokens);
    /* v7.5: every finished song pays 100 base gems on top of the tokens */
    if (p) {
      p.gems = (p.gems || 0) + 100;
      awarded.push('💎 클리어 보너스 +100');
      var rwEl = document.getElementById('resReward');
      if (rwEl) rwEl.textContent = (rwEl.textContent ? rwEl.textContent + ' · ' : '') + '💎 클리어 +100';
    }
    if (m.gemBonus && p) {
      p.gems = (p.gems || 0) + m.gemBonus;
      awarded.push('💎 ' + m.name + ' 보너스 +' + m.gemBonus);
    }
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
    try { showResultLine(G, grade); } catch (e) {}
    refreshHomeBadges();
  }
  var lastTags = null;
  Object.defineProperty(window, '__v7_lastTags', { get: function () { return lastTags; } });

  /* Uvimun admin code ---------------------------------------------------- */
  function fnv1a(str) {
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return ('0000000' + (h >>> 0).toString(16)).slice(-8);
  }
  function b64Json(b64) {
    try {
      var raw = atob(b64.replace(/-/g, '+').replace(/_/g, '/'));
      try { return JSON.parse(decodeURIComponent(escape(raw))); } catch (e) { return JSON.parse(raw); }
    } catch (e) { return null; }
  }
  function syncEventRows() {
    var v = p7();
    var list = (v && v.syncEvents) || [];
    return list.map(function (e) {
      return { id: 'sync-' + e.id, title: e.title || '연동 이벤트', body: e.body || '',
        period: '🔗 연동 코드', reward_gems: e.gems || 0,
        reward_item: e.tokens ? '각성 토큰 ' + e.tokens + '개' : '',
        claimed: true, local: true };
    });
  }
  function upcomingRows(n) {
    var out = [];
    holidayUpcoming(n || 3).forEach(function (x) {
      out.push({ id: 'soon-' + x.h.id, title: x.h.emoji + ' ' + x.h.name + ' 이벤트',
        when: 'D-' + x.off, gems: x.h.gems, body: x.h.body });
    });
    return out;
  }
  function holidayRowsAll(now) {
    return holidayCalendar(now).map(function (x) {
      return {
        id: 'cal-' + x.id, name: x.name, emoji: x.emoji, date: x.date, lunar: x.lunar,
        dday: x.off === 0 ? '오늘' : (x.off > 0 ? 'D-' + x.off : 'D+' + (-x.off)),
        gems: x.gems, theme: x.theme, active: x.active, c1: x.c1, c2: x.c2
      };
    });
  }
  function syncRedeemMessage(msgEl, text, ok) {
    if (msgEl) {
      msgEl.textContent = text;
      msgEl.style.color = ok ? '#7cf0d4' : '#ff8fa8';
      msgEl.style.display = 'block';
    }
  }
  function handleSyncCode(code, msgEl) {
    var parts = String(code || '').trim().split('.');
    if (parts.length !== 3 || parts[0] !== 'UBM1') return false;
    var b64 = parts[1], sig = parts[2].toLowerCase();
    if (fnv1a('UVM_SYNC_2026:' + b64) !== sig) {
      syncRedeemMessage(msgEl, '연동 코드 서명이 맞지 않아요', false);
      return true;
    }
    var payload = b64Json(b64);
    if (!payload || !payload.id) {
      syncRedeemMessage(msgEl, '연동 코드 내용을 읽지 못했어요', false);
      return true;
    }
    var v = p7(), p = prog();
    if (!v || !p) { syncRedeemMessage(msgEl, '먼저 로그인해 주세요', false); return true; }
    v.syncIds = v.syncIds || {};
    if (v.syncIds[payload.id]) {
      syncRedeemMessage(msgEl, '이미 사용한 연동 코드예요', false);
      toast('이미 연동한 코드예요');
      return true;
    }
    v.syncIds[payload.id] = Date.now();
    var gems = Math.max(0, parseInt(payload.gems || 0, 10) || 0);
    var tokens = Math.max(0, parseInt(payload.tokens || 0, 10) || 0);
    if (gems) p.gems = (p.gems || 0) + gems;
    if (tokens) v.tokens = (v.tokens || 0) + tokens;
    var kind = String(payload.kind || '');
    var title = payload.title || (kind === 'notice' ? '공지' : '이벤트');
    if (kind === 'event' || kind === 'notice') {
      v.syncEvents = v.syncEvents || [];
      v.syncEvents.unshift({ id: payload.id, title: title,
        body: payload.msg || payload.body || '', kind: kind, at: Date.now(),
        gems: gems, tokens: tokens });
      if (v.syncEvents.length > 20) v.syncEvents = v.syncEvents.slice(0, 20);
    }
    save();
    try { if (window.__rhythm && window.__rhythm.syncTopBar) window.__rhythm.syncTopBar(); } catch (e) {}
    var line = '「' + title + '」 연동 완료!' +
      (gems ? ' · 💎 +' + fmt(gems) : '') + (tokens ? ' · 🔮 +' + fmt(tokens) : '');
    syncRedeemMessage(msgEl, line, true);
    toast('🔗 ' + line, 4200);
    if (kind === 'event' || kind === 'notice') {
      eventsCache = syncEventRows().concat(eventsCache.filter(function (e) { return !e.local; }));
      renderEvents();
      refreshHomeBadges();
    }
    return true;
  }
  function handleCode(code, msgEl) {
    var c = String(code || '').trim();
    if (/^UBM1\./.test(c)) return handleSyncCode(c, msgEl);
    if (c.toLowerCase() !== 'uvimun') return false;
    var p = prog(); var v = savedV7();
    if (!p || !v) return false;
    activateUvimun();
    try { if (window.__rhythm && window.__rhythm.syncTopBar) window.__rhythm.syncTopBar(); } catch (e) {}
    paintInfinity();
    if (msgEl) {
      msgEl.textContent = '👑 Uvimun 코드 확인 · 이번 실행에서만 모든 캐릭터·스킨·칭호·보스 해금 + 무한 보석 (앱을 나가거나 홈으로 가면 원래 기록으로 돌아와요)';
      msgEl.style.color = '#7cf0d4'; msgEl.style.display = 'block';
    }
    renderChars(); refreshHomeBadges();
    if ($('#modalStarter') && $('#modalStarter').classList.contains('show')) closeModal('modalStarter');
    if ($('#modalRedeem')) closeModal('modalRedeem');
    toast('👑 Uvimun 적용 · 이번 세션 한정! 앱을 나가면 원래 기록으로 돌아옵니다', 5200);
    return true;
  }

  /* ======================================================================
     Uvimun · SESSION-ONLY admin overlay
     ----------------------------------------------------------------------
     window._uvmAdminSession lives only in this page's JS memory.  Nothing it
     unlocks is written to the player's account (server) or to localStorage:
       · unlocks live in window._uvmAdminView, a copy that p7() returns
       · gems/skins/note skins/effects/boss clears are virtual views whose
         getters give the real saved object back while the save is serialised
       · every save sends a plain copy of the REAL record instead of the
         overlay (see hookAdminSave), so no code path can leak ∞ into a save
     The overlay also ends the moment the app is hidden / backgrounded / the
     page is left, so reopening the app (Android WebView keeps the JS heap
     alive) can never show the admin state again.
     ====================================================================== */
  var uvmGemStore = null;
  var uvmViews = {};
  var UVM_BASELINE = 'ubimuhwan.uvm.real.v1';
  function adminSession() { return !!window._uvmAdminSession; }

  function adminOverlayMap(p, key, fill) {
    if (!p || uvmViews[key]) return;
    var real = (p[key] && typeof p[key] === 'object') ? p[key] : (p[key] = {});
    var view = {};
    Object.keys(real).forEach(function (k) { view[k] = real[k]; });
    fill(view);
    uvmViews[key] = { real: real, view: view };
    try {
      Object.defineProperty(p, key, {
        configurable: true, enumerable: true,
        get: function () { return window._uvmGemSerializing ? uvmViews[key].real : uvmViews[key].view; },
        set: function (v) { uvmViews[key].real = v; }
      });
    } catch (e) { delete uvmViews[key]; }
  }

  function installAdminOverlays(p) {
    if (uvmGemStore) return;
    uvmGemStore = { real: typeof p.gems === 'number' ? p.gems : 0 };
    try {
      Object.defineProperty(p, 'gems', {
        configurable: true, enumerable: true,
        get: function () { return window._uvmGemSerializing ? uvmGemStore.real : 999999999; },
        set: function (v) { if (window._uvmGemSerializing) uvmGemStore.real = Math.max(0, Math.round(+v || 0)); }
      });
    } catch (e) { uvmGemStore = null; }
    var E = api();
    adminOverlayMap(p, 'noteSkins', function (o) {
      ((E && E.noteSkins) || []).forEach(function (s) { o[s.id] = true; });
      CHAR_NOTE_SKINS.concat([TAEGEUK_SKIN]).forEach(function (s) { o[s.id] = true; });
    });
    adminOverlayMap(p, 'skins', function (o) { ((E && E.songs) || []).forEach(function (s) { o[s.key] = true; }); });
    adminOverlayMap(p, 'effects', function (o) {});
    adminOverlayMap(p, 'bossCleared', function (o) { for (var st = 1; st <= 11; st++) o[st] = true; });
  }

  /* a plain copy of the player's REAL record (never the overlay) */
  function realProgressCopy() {
    var p = prog();
    if (!p) return null;
    window._uvmGemSerializing = true;
    try { return JSON.parse(JSON.stringify(p)); }
    catch (e) { return null; }
    finally { window._uvmGemSerializing = false; }
  }

  function hookAdminSave() {
    var S = window.RhythmSync;
    if (!S || S.__uvmHooked) return;
    S.__uvmHooked = true;
    var flush = S.flush;
    S.flush = function (force) {
      if (!adminSession()) return flush.call(this, force);
      /* the save body is built from the real record, not the admin view */
      var real = realProgressCopy();
      var old = this.data;
      if (real) this.data = { settings: old && old.settings, best: old && old.best, progress: real };
      window._uvmGemSerializing = true;
      try { return flush.call(this, force); }
      finally {
        window._uvmGemSerializing = false;
        if (real) this.data = old;
      }
    };
  }

  /* leave the admin view: restore the real numbers on screen and in the data */
  function endAdminSession() {
    if (!window._uvmAdminSession) return false;
    window._uvmAdminSession = false;
    window._uvmAdminView = null;
    window._uvmGemSerializing = false;
    if (infTimer) { clearInterval(infTimer); infTimer = 0; }
    var p = prog();
    if (p) {
      var stored = { gems: uvmGemStore ? uvmGemStore.real : (typeof p.gems === 'number' ? p.gems : 0) };
      Object.keys(uvmViews).forEach(function (k) { stored[k] = uvmViews[k].real; });
      Object.keys(stored).forEach(function (k) {
        try { delete p[k]; } catch (e) {}
        p[k] = stored[k];
      });
    }
    uvmGemStore = null;
    uvmViews = {};
    try { if (window.__rhythm && window.__rhythm.syncTopBar) window.__rhythm.syncTopBar(); } catch (e) {}
    try { renderChars(); } catch (e) {}
    try { refreshHomeBadges(); } catch (e) {}
    return true;
  }
  window.__uvmEndAdmin = endAdminSession;

  /* the app going away ends the admin session (Android keeps the WebView's JS
     heap alive when the app is only paused, so this is the real "restart") */
  function watchAdminLifecycle() {
    if (window.__uvmLifeWatched) return;
    window.__uvmLifeWatched = true;
    var end = function () { if (window._uvmAdminSession) endAdminSession(); };
    document.addEventListener('visibilitychange', function () { if (document.hidden) end(); }, true);
    window.addEventListener('pagehide', end, true);
    window.addEventListener('beforeunload', end, true);
  }

  /* ---- a leaked save from an older build is repaired at boot ------------ */
  function baselineRead() {
    try { return JSON.parse(window.localStorage.getItem(UVM_BASELINE) || 'null'); } catch (e) { return null; }
  }
  function baselineWrite(p) {
    if (!p || !window.localStorage) return;
    var v = p.v7 || {};
    var pick = function (o) { return Object.keys(o || {}); };
    try {
      window.localStorage.setItem(UVM_BASELINE, JSON.stringify({
        at: Date.now(), gems: typeof p.gems === 'number' ? p.gems : 0,
        tokens: v.tokens || 0,
        chars: pick(v.chars), levels: v.levels || {}, awaken: pick(v.awaken),
        titles: pick(v.titles), charSkin: pick(v.charSkin), bossShape: pick(v.bossShape),
        skins: pick(p.skins), noteSkins: pick(p.noteSkins), bossCleared: pick(p.bossCleared)
      }));
    } catch (e) {}
  }
  function mapFrom(list, val) {
    var o = {};
    (list || []).forEach(function (id) { o[id] = val === undefined ? true : val; });
    return o;
  }
  /* returns true when something was repaired (caller saves) */
  function repairAdminTraces() {
    var p = prog();
    if (!p) return false;
    var v = p.v7 && typeof p.v7 === 'object' ? fillV7(p.v7) : null;
    var sentinel = typeof p.gems === 'number' && p.gems >= 999999999;
    var flagged = !!(v && v.admin === true);
    if (!sentinel && !flagged) { baselineWrite(p); return false; }
    var snap = baselineRead();
    if (snap && typeof snap === 'object' && snap.gems != null) {
      p.gems = Math.max(0, Math.round(+snap.gems || 0));
      if (v) {
        v.tokens = snap.tokens || 0;
        v.chars = mapFrom(snap.chars);
        v.levels = snap.levels || {};
        v.awaken = mapFrom(snap.awaken);
        v.titles = mapFrom(snap.titles);
        v.charSkin = mapFrom(snap.charSkin);
        v.bossShape = mapFrom(snap.bossShape);
        v.admin = false;
      }
      p.skins = mapFrom(snap.skins);
      p.noteSkins = mapFrom(snap.noteSkins);
      p.bossCleared = mapFrom(snap.bossCleared);
      if (v) v.bossClearedAll = false;
    } else {
      /* no snapshot: remove the admin flag and, if the record carries the
         full Uvimun unlock signature, put the account back to a clean save.
         The gem total can no longer be recovered, so it becomes the start value. */
      var full = sentinel && v && (Object.keys(v.chars || {}).length >= CHARACTERS.length || (v.tokens || 0) >= 9999);
      if (v) {
        v.admin = false;
        if (sentinel) v.tokens = 0;
        if (full) {
          v.tokens = 0;
          v.chars = {};
          v.levels = {};
          v.awaken = {};
          v.titles = {};
          v.charSkin = {};
          v.bossShape = {};
          v.hidden = false;
          v.bossClearedAll = false;
          v.startersDone = false;
          v.starter = [];
          p.skins = {};
          p.noteSkins = {};
          p.bossCleared = {};
        }
      }
      if (sentinel) p.gems = 200;
    }
    baselineWrite(p);
    return true;
  }

  function activateUvimun() {
    var p = prog();
    if (!p) return null;
    /* remember the real record before anything is overlaid, so even a leaked
       save (or a crash mid-session) can be brought back exactly */
    baselineWrite(p);
    var view = JSON.parse(JSON.stringify(savedV7()));
    fillV7(view);
    view.admin = true;
    view.startersDone = true;
    if (!view.starter || !view.starter.length) view.starter = [CHARACTERS[0].id, CHARACTERS[1].id];
    view.starter.forEach(function (id) { view.chars[id] = true; });
    CHARACTERS.forEach(function (ch) {
      view.chars[ch.id] = true;
      view.charSkin['uni_' + ch.id] = true;
      view.charSkin['hanbok_' + ch.id] = true;
      view.bossShape['bs_' + ch.id] = true;
      view.levels[ch.id] = MAX_LEVEL;
      view.awaken[ch.id] = true;
    });
    if (!view.charEq || !CHAR_BY_ID[view.charEq]) view.charEq = CHARACTERS[0].id;
    view.hidden = true;
    view.bossClearedAll = true;
    TITLES.forEach(function (t) { view.titles[t.id] = true; });
    view.tokens = 9999;
    view.tokenWeek = weekKey();
    view.tokenBought = 0;
    window._uvmAdminView = view;
    window._uvmAdminSession = true;
    installAdminOverlays(p);
    hookAdminSave();
    watchAdminLifecycle();
    return view;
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
     THEMES · 7 animated presets + prompt-built custom theme
     ----------------------------------------------------------------------
     A theme paints the app background (one canvas behind the screens) and
     the gameplay stage backdrop (app.js calls paintStage).  Everything is
     generated locally — no network, so it works the same inside the APK.
     ====================================================================== */
  var THEMES = [
    { id: 'night', name: '밤하늘', emoji: '🌙', kind: 'night', c1: '#050a22', c2: '#182a6b', glow: '#8fb4ff', accent: '#ffe066', tag: '유성 · 달빛' },
    { id: 'space', name: '우주', emoji: '🌌', kind: 'space', c1: '#07030f', c2: '#2a0a4a', glow: '#c08bff', accent: '#7cf0d4', tag: '성운 · 은하' },
    { id: 'ocean', name: '바다', emoji: '🌊', kind: 'ocean', c1: '#031a2a', c2: '#0a6a7a', glow: '#5de0ff', accent: '#9dfff0', tag: '파도 · 물방울' },
    { id: 'autumn', name: '가을', emoji: '🍁', kind: 'autumn', c1: '#2a1206', c2: '#8a3d12', glow: '#ffb86b', accent: '#ffd166', tag: '낙엽 · 노을' },
    { id: 'spring', name: '봄', emoji: '🌸', kind: 'spring', c1: '#2a1024', c2: '#b05a8e', glow: '#ffb3d9', accent: '#fff0f6', tag: '벚꽃 · 바람' },
    { id: 'summer', name: '여름', emoji: '☀️', kind: 'summer', c1: '#052a2a', c2: '#0b8f8a', glow: '#7cffe0', accent: '#fff6a8', tag: '햇살 · 파도' },
    { id: 'winter', name: '겨울', emoji: '❄️', kind: 'winter', c1: '#06101f', c2: '#1d3f6b', glow: '#9ef0ff', accent: '#ffffff', tag: '오로라 · 눈' }
  ];
  var THEME_KINDS = {
    '비': 'rain', rain: 'rain', 폭우: 'rain', 장마: 'rain', 소나기: 'rain',
    '눈': 'snow', snow: 'snow', 겨울: 'snow', 얼음: 'snow', 크리스마스: 'snow',
    '벚꽃': 'spring', '꽃': 'spring', sakura: 'spring', blossom: 'spring', '봄': 'spring',
    '불꽃': 'sparks', '불': 'sparks', fire: 'sparks', spark: 'sparks', '축제': 'sparks', '폭죽': 'sparks',
    '숲': 'fireflies', '반딧불': 'fireflies', forest: 'fireflies', firefly: 'fireflies', '자연': 'fireflies',
    '바다': 'ocean', '파도': 'ocean', ocean: 'ocean', sea: 'ocean', '물': 'ocean', '해변': 'ocean',
    '은하': 'space', '우주': 'space', galaxy: 'space', space: 'space', nebula: 'space', '성운': 'space',
    '네온': 'neon', '사이버': 'neon', cyberpunk: 'neon', neon: 'neon', '도시': 'neon', city: 'neon', '글리치': 'neon',
    '가을': 'autumn', '단풍': 'autumn', '낙엽': 'autumn', autumn: 'autumn', maple: 'autumn',
    '여름': 'summer', '태양': 'summer', sun: 'summer', '해': 'summer',
    '밤': 'night', '달': 'night', night: 'night', moon: 'night', '별': 'night', star: 'night'
  };
  var THEME_KEYWORDS = Object.keys(THEME_KINDS);

  function themeHash(str) {
    var h = 2166136261;
    str = String(str || '');
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function hsl(h, s, l) {
    h = ((h % 360) + 360) % 360;
    return 'hsl(' + Math.round(h) + ' ' + Math.round(s) + '% ' + Math.round(l) + '%)';
  }
  function buildCustomTheme(prompt) {
    var text = String(prompt || '').trim().slice(0, 60);
    var low = text.toLowerCase();
    var kind = '', hits = 0;
    THEME_KEYWORDS.forEach(function (k) {
      var kk = k.toLowerCase();
      if (low.indexOf(kk) >= 0) { hits++; if (!kind || kk.length > 1) kind = THEME_KINDS[k]; }
    });
    if (!kind) kind = 'stars';
    var h = themeHash('uvm-theme:' + low);
    var hue = h % 360;
    /* a keyword nudges the palette toward its mood, the hash keeps every
       prompt distinct even when no keyword is recognised */
    var bias = { rain: 205, snow: 200, spring: 330, sparks: 28, fireflies: 90, ocean: 190,
      space: 275, neon: 300, autumn: 24, summer: 165, night: 230, stars: hue }[kind];
    hue = Math.round(bias + ((h >> 8) % 40) - 20);
    var sat = 55 + (h >> 16) % 30;
    var accentHue = { sparks: 42, fireflies: 74, spring: 340, snow: 198, rain: 200,
      ocean: 172, space: 288, neon: 186, autumn: 38, summer: 54, night: 46 }[kind];
    if (accentHue === undefined) accentHue = hue + 165;
    return {
      id: 'custom', custom: true, prompt: text, kind: kind, hits: hits,
      name: text ? (text.length > 12 ? text.slice(0, 12) + '…' : text) : '나만의 테마',
      emoji: kind === 'rain' ? '🌧' : kind === 'snow' ? '❄️' : kind === 'spring' ? '🌸'
        : kind === 'sparks' ? '🎆' : kind === 'fireflies' ? '✨' : kind === 'ocean' ? '🌊'
        : kind === 'space' ? '🌌' : kind === 'neon' ? '⚡' : kind === 'autumn' ? '🍁'
        : kind === 'summer' ? '☀️' : kind === 'night' ? '🌙' : '🪄',
      c1: hsl(hue, Math.min(70, sat), 7),
      c2: hsl(hue + 38, Math.min(80, sat + 12), 22),
      glow: hsl(hue + 18, 92, 68),
      accent: hsl(accentHue + ((h >> 4) % 18) - 9, 92, 70),
      tag: '프롬프트 테마'
    };
  }

  var themeState;
  function savedTheme() {
    var p = prog();
    var t = p && p.theme;
    if (!t || typeof t !== 'object') return null;
    if (t.prompt) return buildCustomTheme(t.prompt);
    return THEMES.filter(function (x) { return x.id === t.id; })[0] || null;
  }
  function currentTheme() {
    if (themeState === undefined) {
      /* the engine (and so the account's progress) may not exist yet at boot:
         answer null for now but do not cache it, or the saved theme would be
         forgotten for the whole session */
      if (!prog()) return null;
      themeState = savedTheme();
    }
    return themeState;
  }
  function colorA(hex, a) {
    var v = String(hex || '').trim();
    var r, g, b;
    if (v.charAt(0) === '#') {
      if (v.length === 4) { r = parseInt(v[1] + v[1], 16); g = parseInt(v[2] + v[2], 16); b = parseInt(v[3] + v[3], 16); }
      else { r = parseInt(v.slice(1, 3), 16); g = parseInt(v.slice(3, 5), 16); b = parseInt(v.slice(5, 7), 16); }
      return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
    }
    var m = v.match(/hsl\(\s*([\d.]+)[ ,]+([\d.]+)%[ ,]+([\d.]+)%/);
    if (m) return 'hsla(' + m[1] + ',' + m[2] + '%,' + m[3] + '%,' + a + ')';
    return 'rgba(140,160,255,' + a + ')';
  }

  var themeParticleCache = {};
  function themeParticles(th, n) {
    var key = th.id + '|' + th.kind + '|' + (th.prompt || '') + '|' + n;
    if (themeParticleCache[key]) return themeParticleCache[key];
    var s = themeHash(key) || 7;
    var rnd = function () { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
    var out = [];
    for (var i = 0; i < n; i++) {
      out.push({ x: rnd(), y: rnd(), z: 0.25 + rnd() * 0.75, r: rnd(), p: rnd() * Math.PI * 2, s: rnd() });
    }
    themeParticleCache[key] = out;
    return out;
  }

  /* draws the theme into any 2D context (home canvas or the stage canvas) */
  function paintTheme(ctx, W, H, t, opts) {
    if (!ctx || !W || !H) return false;
    var th = (opts && opts.theme) || currentTheme();
    if (!th) return false;
    var stage = !!(opts && opts.stage);
    t = t || 0;
    var g = ctx.createLinearGradient(0, 0, W * 0.2, H);
    g.addColorStop(0, th.c1);
    g.addColorStop(0.55, th.c2);
    g.addColorStop(1, th.c1);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    var rg = ctx.createRadialGradient(W * 0.5, H * 0.2, 8, W * 0.5, H * 0.2, H * 0.95);
    rg.addColorStop(0, colorA(th.glow, stage ? 0.16 : 0.26));
    rg.addColorStop(1, colorA(th.glow, 0));
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, W, H);
    var k = th.kind, i, p, n;

    if (k === 'night' || k === 'stars' || k === 'space' || k === 'galaxy') {
      if (k !== 'stars') {
        for (i = 0; i < 3; i++) {
          var nb = themeParticles(th, 5)[i];
          var nx = nb.x * W, ny = (0.15 + nb.y * 0.6) * H, nr = (0.35 + nb.z * 0.5) * Math.min(W, H);
          var ng = ctx.createRadialGradient(nx, ny, 2, nx, ny, nr);
          ng.addColorStop(0, colorA(i % 2 ? th.accent : th.glow, 0.18));
          ng.addColorStop(1, colorA(th.glow, 0));
          ctx.fillStyle = ng;
          ctx.fillRect(0, 0, W, H);
        }
      }
      n = themeParticles(th, stage ? 42 : 70);
      for (i = 0; i < n.length; i++) {
        p = n[i];
        var tw = 0.35 + 0.65 * Math.abs(Math.sin(t * (0.6 + p.z) + p.p));
        ctx.globalAlpha = tw * (0.35 + p.z * 0.65);
        ctx.fillStyle = p.s > 0.82 ? th.accent : '#ffffff';
        var rad = (0.55 + p.z * 1.15) * (W / 380) * (stage ? 0.85 : 1);
        ctx.beginPath();
        ctx.arc(p.x * W, ((p.y + t * 0.004 * p.z) % 1) * H, Math.max(0.6, rad), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      var cyc = (t % 5.5) / 5.5;
      if (cyc < 0.28) {
        var q = cyc / 0.28;
        var sx = W * (0.72 - q * 0.5), sy = H * (0.06 + q * 0.22);
        var lg = ctx.createLinearGradient(sx, sy, sx + W * 0.22, sy + H * 0.14);
        lg.addColorStop(0, 'rgba(255,255,255,.85)');
        lg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.strokeStyle = lg;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + W * 0.22, sy + H * 0.14);
        ctx.stroke();
      }
      if (k === 'night') {
        ctx.globalAlpha = 0.85;
        var mg = ctx.createRadialGradient(W * 0.82, H * 0.11, 2, W * 0.82, H * 0.11, W * 0.09);
        mg.addColorStop(0, 'rgba(255,252,232,.95)');
        mg.addColorStop(1, 'rgba(255,252,232,0)');
        ctx.fillStyle = mg;
        ctx.beginPath();
        ctx.arc(W * 0.82, H * 0.11, W * 0.09, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    } else if (k === 'ocean') {
      for (i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(0, H);
        for (var wx = 0; wx <= W; wx += 12) {
          ctx.lineTo(wx, H * (0.52 + i * 0.12) + Math.sin(wx * 0.012 + t * (0.55 + i * 0.16) + i) * (10 + i * 5));
        }
        ctx.lineTo(W, H);
        ctx.closePath();
        ctx.fillStyle = colorA(i % 2 ? th.glow : th.accent, 0.07 + i * 0.03);
        ctx.fill();
      }
      n = themeParticles(th, 34);
      for (i = 0; i < n.length; i++) {
        p = n[i];
        var by = (1 - ((p.y + t * 0.05 * p.z) % 1)) * H;
        ctx.globalAlpha = 0.5 * p.z;
        ctx.strokeStyle = th.accent;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(p.x * W + Math.sin(t + p.p) * 6, by, 2 + p.s * 5, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    } else if (k === 'autumn') {
      n = themeParticles(th, 40);
      for (i = 0; i < n.length; i++) {
        p = n[i];
        var ay = ((p.y + t * (0.05 + p.z * 0.05)) % 1) * H;
        var ax = p.x * W + Math.sin(t * 0.7 + p.p) * 26;
        ctx.save();
        ctx.translate(ax, ay);
        ctx.rotate(t * (0.6 + p.z) + p.p);
        ctx.globalAlpha = 0.55 + p.z * 0.35;
        ctx.fillStyle = p.s > 0.6 ? th.accent : th.glow;
        ctx.beginPath();
        ctx.ellipse(0, 0, 5 + p.s * 5, 2.4 + p.s * 2.4, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    } else if (k === 'spring') {
      n = themeParticles(th, 46);
      for (i = 0; i < n.length; i++) {
        p = n[i];
        var py = ((p.y + t * (0.04 + p.z * 0.04)) % 1) * H;
        var px = p.x * W + Math.sin(t * 0.6 + p.p) * 34;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(t * 0.8 + p.p);
        ctx.globalAlpha = 0.45 + p.z * 0.4;
        ctx.fillStyle = p.s > 0.5 ? th.accent : th.glow;
        ctx.beginPath();
        ctx.ellipse(0, 0, 5 + p.s * 4, 3 + p.s * 2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    } else if (k === 'summer') {
      ctx.save();
      ctx.translate(W * 0.5, -H * 0.05);
      for (i = 0; i < 7; i++) {
        ctx.rotate((Math.PI * 2) / 7 + Math.sin(t * 0.15) * 0.06);
        ctx.fillStyle = colorA(th.accent, 0.035 + 0.02 * Math.sin(t + i));
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(W * 0.9, -W * 0.06);
        ctx.lineTo(W * 0.9, W * 0.06);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      n = themeParticles(th, 30);
      for (i = 0; i < n.length; i++) {
        p = n[i];
        ctx.globalAlpha = 0.25 + 0.55 * Math.abs(Math.sin(t * 1.4 + p.p));
        ctx.fillStyle = th.accent;
        ctx.beginPath();
        ctx.arc(p.x * W, p.y * H * 0.8, 1 + p.z * 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    } else if (k === 'winter') {
      for (i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(0, H * 0.2);
        for (var ax2 = 0; ax2 <= W; ax2 += 14) {
          ctx.lineTo(ax2, H * (0.18 + i * 0.07) + Math.sin(ax2 * 0.01 + t * 0.5 + i * 2) * (18 + i * 6));
        }
        ctx.lineTo(W, 0);
        ctx.lineTo(0, 0);
        ctx.closePath();
        ctx.fillStyle = colorA(i % 2 ? th.accent : th.glow, 0.10);
        ctx.fill();
      }
      n = themeParticles(th, 46);
      for (i = 0; i < n.length; i++) {
        p = n[i];
        var sy2 = ((p.y + t * (0.03 + p.z * 0.045)) % 1) * H;
        var sx2 = p.x * W + Math.sin(t * 0.5 + p.p) * 18;
        ctx.globalAlpha = 0.35 + p.z * 0.55;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(sx2, sy2, 0.9 + p.z * 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    } else if (k === 'rain') {
      n = themeParticles(th, 60);
      for (i = 0; i < n.length; i++) {
        p = n[i];
        var ry2 = ((p.y + t * (0.5 + p.z * 0.5)) % 1) * H;
        var rx2 = (p.x * W + ry2 * 0.12) % W;
        ctx.globalAlpha = 0.22 + p.z * 0.4;
        ctx.strokeStyle = p.s > 0.7 ? th.accent : th.glow;
        ctx.lineWidth = 0.8 + p.z;
        ctx.beginPath();
        ctx.moveTo(rx2, ry2);
        ctx.lineTo(rx2 - 4, ry2 + 12 + p.z * 12);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    } else if (k === 'snow') {
      n = themeParticles(th, 50);
      for (i = 0; i < n.length; i++) {
        p = n[i];
        var ny2 = ((p.y + t * (0.03 + p.z * 0.04)) % 1) * H;
        var nx2 = p.x * W + Math.sin(t * 0.6 + p.p) * 20;
        ctx.globalAlpha = 0.3 + p.z * 0.6;
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(nx2, ny2, 0.8 + p.z * 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    } else if (k === 'sparks') {
      n = themeParticles(th, 34);
      for (i = 0; i < n.length; i++) {
        p = n[i];
        var sp = (t * (0.25 + p.z * 0.4) + p.r) % 1;
        var fx = p.x * W + Math.sin(p.p + t) * 14;
        var fy = H * (0.78 - sp * 0.62) + Math.cos(p.p * 2 + t * 1.4) * 10;
        ctx.globalAlpha = (1 - sp) * 0.9;
        ctx.fillStyle = p.s > 0.5 ? th.accent : th.glow;
        ctx.beginPath();
        ctx.arc(fx, fy, 1.2 + p.z * 2.6 * (1 - sp), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    } else if (k === 'fireflies') {
      n = themeParticles(th, 30);
      for (i = 0; i < n.length; i++) {
        p = n[i];
        var fxx = p.x * W + Math.sin(t * 0.4 + p.p) * 40;
        var fyy = p.y * H + Math.cos(t * 0.33 + p.p * 2) * 30;
        var glowA = 0.35 + 0.5 * Math.abs(Math.sin(t * 1.1 + p.p));
        var fg = ctx.createRadialGradient(fxx, fyy, 0, fxx, fyy, 6 + p.z * 7);
        fg.addColorStop(0, colorA(th.accent, glowA));
        fg.addColorStop(1, colorA(th.accent, 0));
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(fxx, fyy, 9 + p.z * 8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    } else if (k === 'neon') {
      ctx.globalAlpha = 0.22;
      ctx.strokeStyle = th.glow;
      ctx.lineWidth = 1;
      var horizon = H * 0.62;
      for (i = 0; i <= 16; i++) {
        var lx = (i / 16) * W;
        ctx.beginPath();
        ctx.moveTo(W / 2 + (lx - W / 2) * 0.16, horizon);
        ctx.lineTo(lx, H);
        ctx.stroke();
      }
      for (i = 0; i < 7; i++) {
        var ly = horizon + Math.pow(i / 7, 1.7) * (H - horizon) + ((t * 12) % ((H - horizon) / 7));
        ctx.beginPath();
        ctx.moveTo(0, ly);
        ctx.lineTo(W, ly);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      var ng2 = ctx.createLinearGradient(0, horizon, 0, H);
      ng2.addColorStop(0, colorA(th.accent, 0.16));
      ng2.addColorStop(1, colorA(th.glow, 0));
      ctx.fillStyle = ng2;
      ctx.fillRect(0, horizon, W, H - horizon);
    } else {
      n = themeParticles(th, 44);
      for (i = 0; i < n.length; i++) {
        p = n[i];
        ctx.globalAlpha = 0.2 + 0.55 * Math.abs(Math.sin(t * (0.5 + p.z) + p.p));
        ctx.fillStyle = p.s > 0.5 ? th.accent : th.glow;
        ctx.beginPath();
        ctx.arc(p.x * W, ((p.y + t * 0.01 * p.z) % 1) * H, 1 + p.z * 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    if (stage) {
      /* a quiet darkening band keeps every note readable on the stage */
      var dg = ctx.createLinearGradient(0, 0, 0, H);
      dg.addColorStop(0, 'rgba(4,6,14,.30)');
      dg.addColorStop(0.55, 'rgba(4,6,14,.46)');
      dg.addColorStop(1, 'rgba(4,6,14,.30)');
      ctx.fillStyle = dg;
      ctx.fillRect(0, 0, W, H);
    }
    return true;
  }

  /* ---------- the app background canvas ---------- */
  var themeCv = null, themeCtx = null, themeRaf = 0, themeT0 = 0, themeDpr = 1;
  function themeCanvas() {
    if (themeCv && themeCv.isConnected) return themeCv;
    var app = document.getElementById('app');
    if (!app) return null;
    var wrap = document.getElementById('v7ThemeBg');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'v7ThemeBg';
      wrap.setAttribute('aria-hidden', 'true');
      wrap.innerHTML = '<canvas id="v7ThemeCanvas"></canvas>';
      app.insertBefore(wrap, app.firstChild);
    }
    themeCv = wrap.querySelector('canvas');
    themeCtx = themeCv.getContext('2d');
    return themeCv;
  }
  function sizeThemeCanvas() {
    if (!themeCv) return;
    var app = document.getElementById('app');
    themeDpr = Math.min(2, window.devicePixelRatio || 1);
    var w = (app && app.clientWidth) || window.innerWidth;
    var h = (app && app.clientHeight) || window.innerHeight;
    themeCv.width = Math.round(w * themeDpr);
    themeCv.height = Math.round(h * themeDpr);
    themeCv.style.width = w + 'px';
    themeCv.style.height = h + 'px';
  }
  function themeLoop(ts) {
    var th = currentTheme();
    if (!th) { themeRaf = 0; return; }
    if (!themeCv) { themeRaf = 0; return; }
    if (!themeT0) themeT0 = ts;
    var t = (ts - themeT0) / 1000;
    themeCtx.setTransform(themeDpr, 0, 0, themeDpr, 0, 0);
    paintTheme(themeCtx, themeCv.width / themeDpr, themeCv.height / themeDpr, t, { theme: th });
    themeRaf = requestAnimationFrame(themeLoop);
  }
  function startThemeBg() {
    var th = currentTheme();
    var wrap = document.getElementById('v7ThemeBg');
    if (!th) { if (wrap) wrap.style.display = 'none'; document.documentElement.classList.remove('v7-themed'); return; }
    if (!themeCanvas()) return;
    var w = document.getElementById('v7ThemeBg');
    if (w) w.style.display = 'block';
    document.documentElement.classList.add('v7-themed');
    document.documentElement.style.setProperty('--v7theme-glow', th.glow);
    sizeThemeCanvas();
    if (!themeRaf) themeRaf = requestAnimationFrame(themeLoop);
  }
  function applyThemeChoice(choice) {
    var p = prog();
    if (!p) return;
    if (!choice) { p.theme = null; }
    else if (choice.prompt) { p.theme = { id: 'custom', prompt: choice.prompt, at: Date.now() }; }
    else { p.theme = { id: choice.id, at: Date.now() }; }
    themeState = undefined;
    save();
    try { if (window.RhythmSync && window.RhythmSync.flush) window.RhythmSync.flush(true); } catch (e) {}
    startThemeBg();
  }

  /* ---------- theme picker UI ---------- */
  function themeCard(th, active, none) {
    var sw = none ? 'linear-gradient(140deg,#0b0e1a,#1a1f34)' : 'linear-gradient(150deg,' + th.c1 + ',' + th.c2 + ' 62%,' + th.glow + ')';
    return '<button type="button" class="v7themecard' + (active ? ' on' : '') + '" data-theme="' + (none ? '' : (th.custom ? 'custom' : th.id)) + '" style="--k1:' + (none ? '#3a4266' : th.glow) + '">' +
      '<span class="v7themesw" style="background:' + sw + '">' + (none ? '🌑' : th.emoji) + '</span>' +
      '<b>' + esc(none ? '기본 다크' : th.name) + '</b>' +
      '<small>' + esc(none ? '테마 없음' : (th.tag || '')) + '</small>' +
      (active ? '<i class="v7themeon">적용 중</i>' : '') + '</button>';
  }
  function renderThemePicker() {
    var grid = document.getElementById('v7ThemeGrid');
    if (!grid) return;
    var th = currentTheme();
    var html = themeCard(null, !th, true);
    THEMES.forEach(function (t) { html += themeCard(t, !!th && !th.custom && th.id === t.id, false); });
    var p = prog();
    var custom = p && p.theme && p.theme.prompt ? buildCustomTheme(p.theme.prompt) : null;
    if (custom) html += themeCard(custom, !!th && th.custom, false);
    grid.innerHTML = html;
    Array.prototype.forEach.call(grid.querySelectorAll('.v7themecard'), function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-theme');
        if (!id) { applyThemeChoice(null); toast('기본 다크 테마로 돌아갔어요'); }
        else if (id === 'custom') { applyThemeChoice({ prompt: (prog().theme || {}).prompt }); toast('🪄 나만의 테마 적용'); }
        else {
          var t = THEMES.filter(function (x) { return x.id === id; })[0];
          applyThemeChoice(t);
          toast(t.emoji + ' ' + t.name + ' 테마 적용!');
        }
        renderThemePicker();
      });
    });
  }
  var themeHits = 0;
  function makeThemeFromPrompt() {
    var inp = document.getElementById('v7ThemePrompt');
    var msg = document.getElementById('v7ThemeMsg');
    var text = (inp && inp.value || '').trim();
    if (text.length < 1) {
      if (msg) { msg.textContent = '테마로 만들 문장을 적어 주세요'; msg.style.color = '#ff8fa8'; }
      if (inp) inp.focus();
      return;
    }
    var th = buildCustomTheme(text);
    applyThemeChoice({ prompt: text });
    themeHits++;
    if (msg) {
      msg.textContent = th.emoji + ' 「' + th.name + '」 완성! ' + (th.hits ? '키워드 ' + th.hits + '개를 읽었어요' : '색을 새로 계산했어요') + ' · 바로 적용됐어요';
      msg.style.color = '#7cf0d4';
    }
    if (inp) inp.value = '';
    renderThemePicker();
    toast('🪄 「' + th.name + '」 테마 적용!', 3600);
  }
  function injectThemes() {
    if (document.getElementById('modalThemes')) return;
    var d = document.createElement('div');
    d.id = 'modalThemes';
    d.className = 'modal v7modal';
    d.innerHTML = '<div class="sheet wide">' +
      '<h3>🎨 테마 꾸미기</h3>' +
      '<p class="sub">홈 배경과 게임 무대가 함께 바뀌어요 · 노트 판정선과 노트는 그대로 잘 보여요</p>' +
      '<div class="v7themegrid" id="v7ThemeGrid"></div>' +
      '<div class="v7themebuild">' +
        '<label for="v7ThemePrompt">🪄 프롬프트로 나만의 테마 만들기</label>' +
        '<div class="v7themebuild-row">' +
          '<input id="v7ThemePrompt" type="text" maxlength="60" autocomplete="off" placeholder="예: 네온 사이버펑크 비, 보라색 은하수, 숲속 반딧불이, 불꽃 축제">' +
          '<button id="v7ThemeMake" class="btn primary" type="button">만들기</button>' +
        '</div>' +
        '<p class="v7themehint" id="v7ThemeMsg">어떤 문장이든 색과 입자로 바꿔 드려요 · 오프라인에서도 동작해요</p>' +
      '</div>' +
      '<button class="btn close" id="v7ThemeClose" type="button">닫기</button>' +
      '</div>';
    document.body.appendChild(d);
    document.getElementById('v7ThemeClose').addEventListener('click', function () { closeModal('modalThemes'); });
    document.getElementById('v7ThemeMake').addEventListener('click', makeThemeFromPrompt);
    document.getElementById('v7ThemePrompt').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); makeThemeFromPrompt(); }
    });
  }
  function openThemes() {
    injectThemes();
    renderThemePicker();
    var msg = document.getElementById('v7ThemeMsg');
    if (msg && themeHits === 0) { msg.textContent = '어떤 문장이든 색과 입자로 바꿔 드려요 · 오프라인에서도 동작해요'; msg.style.color = ''; }
    openModal('modalThemes');
  }
  function bindThemes() {
    var tile = document.getElementById('btnThemes');
    if (tile && !tile.__v7theme) {
      tile.__v7theme = true;
      tile.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopImmediatePropagation();
        openThemes();
      }, true);
    }
    window.addEventListener('resize', function () { if (currentTheme()) sizeThemeCanvas(); });
    if (document.visibilityState === 'visible') startThemeBg();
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
    var nSongs = (window.RHYTHM_SONGS || []).length || 46;
    if (h1) {
      h1.innerHTML = 'Uvimmuwan beat<span>RHYTHM PRISM · ' + nSongs + ' SONGS · 150F TOWER</span>';
    }
    var p = $('#introLine');
    if (p) p.innerHTML = '4레인 리듬 게임 · ' + nSongs + '곡 · 보스 타워 150층 × 11<br>시즌 패스 Lv.1–100 · 7등급 뽑기 · 음악 감상실 악보 · 기념일 21일 특별 미션<br>비밀 캐릭터 유뷤무환';
    var brand = document.querySelector('#scrHome .brand-txt h1');
    if (brand) {
      brand.innerHTML = 'Uvimmuwan beat<span>RHYTHM PRISM</span>';
    }
    var help = $('#modalGuide h3');
    if (help) help.textContent = 'Uvimmuwan beat · 플레이 방법';
    var foot = $('#scrHome .homefoot') && $('#scrHome .homefoot').parentNode;
    var tiny = $('#scrHome > .home > p.tiny');
    if (tiny) tiny.innerHTML = '기록·보석·스킨·칭호는 계정에 저장돼요 · 유뷤무환(@유뷤무환11) · Uvimmuwan beat v8.5';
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
    themeState = undefined;
    startThemeBg();
    /* v8.4: an older build could leave `Uvimun` traces in the saved record.
       Repair them once at boot, then save the cleaned record. */
    try {
      if (repairAdminTraces()) {
        save();
        try { if (window.__rhythm && window.__rhythm.syncTopBar) window.__rhythm.syncTopBar(); } catch (e) {}
        toast('🧹 관리자 코드 흔적을 정리했어요 · 원래 기록으로 돌아갑니다', 4200);
      }
    } catch (e) {}
    watchAdminLifecycle();
    if (v && v.admin) { paintInfinity(); }
    if (v) checkHome();
    return true;
  }

  function boot() {
    if (!document.getElementById('scrHome')) { setTimeout(boot, 300); return; }
    injectUI();
    injectGacha();
    ensureV78Bars();
    ensureCharVoiceBar();
    ensureResultBubble();
    try {
      if (window.speechSynthesis) {
        window.speechSynthesis.getVoices();
        window.speechSynthesis.onvoiceschanged = function () { voiceState.voices = koVoices(); };
      }
    } catch (e) {}
    installBackArrows();
    enhanceIntro();
    bindRedeem();
    watchHome();
    var gs = document.getElementById('scrGame');
    if (gs && window.MutationObserver) {
      new MutationObserver(function () {
        var on = gs.classList.contains('is-active');
        document.body.classList.toggle('v7-playing', on);
        if (on && chat.open) closeChat();
      }).observe(gs, { attributes: true, attributeFilter: ['class'] });
    }
    loadEvents();
    injectThemes();
    bindThemes();
    startThemeBg();
    installBackArrows();   /* themes / guide windows are injected above */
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
  window.UBM_VERSION = '8.5';
  window.__v7 = {
    version: '8.5',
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
    showCenterChar: showCenterChar,
    hideCenterChar: hideCenterChar,
    removeBossArt: removeBossArt,
    centerHit: centerHit,
    holidayNow: holidayNow,
    holidayUpcoming: holidayUpcoming,
    holidayActive: holidayActive,
    holidayCalendar: holidayCalendar,
    holidayMd: holidayMd,
    holidays: HOLIDAYS,
    openEvents: openEvents,
    drawEffect: drawEffect,
    drawBossCall: drawBossCall,
    suppressCanvasBoss: suppressCanvasBoss,
    decorateBossGrid: decorateBossGrid,
    handleCode: handleCode,
    adminSession: adminSession,
    endAdmin: endAdminSession,
    repairAdminTraces: repairAdminTraces,
    paintStage: function (ctx, w, h, t) { try { return paintTheme(ctx, w, h, t, { stage: true }); } catch (e) { return false; } },
    paintHome: function (ctx, w, h, t) { try { return paintTheme(ctx, w, h, t, {}); } catch (e) { return false; } },
    theme: currentTheme,
    openThemes: openThemes,
    scoreMul: scoreMul,
    holdMul: holdMul,
    bossMul: bossMul,
    dmgTakenMul: dmgTakenMul,
    consumeShield: consumeShield,
    mods: mods,
    levelOf: levelOf,
    isAwake: isAwake,
    upgradeChar: upgradeChar,
    awakenChar: awakenChar,
    openCharDetail: openCharDetail,
    ensureShopCard: ensureShopCard,
    buyToken: buyTokens,
    openChars: openChars,
    openStarter: openStarter,
    renderTitles: renderTitles,
    openEvents: openEvents,
    profiles: PROFILES,
    profileChips: profileChips,
    linesFor: linesFor,
    skinLinesFor: skinLinesFor,
    skinKeyFor: skinKeyFor,
    pickLineEntry: pickLineEntry,
    speakLine: speakLine,
    stopVoice: stopVoice,
    previewVoice: previewVoice,
    previewSkinVoice: previewSkinVoice,
    voiceStats: function () {
      return { spoken: voiceState.spoken, lastMode: voiceState.lastMode, lastText: voiceState.lastText,
        lastChar: voiceState.lastChar, lastSkin: voiceState.lastSkin,
        koVoices: koVoices().length, allowed: voiceAllowed() };
    },
    vocalOf: vocalOf,
    recoFor: recoFor,
    recoChips: recoChips,
    equipRecommended: equipRecommended,
    showResultLine: showResultLine,
    lastResultEntry: function () { return lastResultEntry; },
    gachaReveal: gachaReveal,
    gachaSkip: gachaSkip,
    gachaClose: gachaClose,
    gachaTierOf: gachaTierOf,
    gachaState: function () { return { open: gachaShow.open, tier: gachaShow.tier, count: gachaShow.results.length }; },
    svgChar: svgChar,
    portrait: portrait,
    charArt: charArt,
    registerCharacter: registerCharacter,
    registerNoteSkin: registerNoteSkin,
    registerTitle: registerTitle,
    abilities: ABILITY_DEFS,
    maxLevel: MAX_LEVEL,
    p7: p7,
    get lastTags() { return lastTags; },
    set lastTags(v) { lastTags = v; },
    _boot: boot
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 80); });
  else setTimeout(boot, 80);
})();
