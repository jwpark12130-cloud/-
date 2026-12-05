/* =========================================================================
   Uvimmuwan beat · v8.3 — 🎵 기념일 특별 미션
   -------------------------------------------------------------------------
   Every registered Korean anniversary gets its own piano song
   (`piano_hday_<id>`, played live by the WebAudio piano in app.js) and three
   special missions:

     1) 전용 곡 N판 플레이            → 한정 노트 스킨
     2) 지정 캐릭터로 A등급 이상       → 한정 캐릭터 스킨
     3) 콤보 / 점수 / S등급 조건 달성  → 한정 캐릭터

   Progress is recorded on the real finish hook (`__v7.onFinish`), saved in
   `progress.v8.fest` (localStorage + the APK offline store), and the reward
   button unlocks exactly the same ownership keys the arena holiday shop uses.
   ========================================================================= */
(function () {
  'use strict';

  var CORE = ['haru', 'mio', 'zero', 'yuri', 'kai', 'byeol', 'noa', 'sera', 'ren', 'arin'];
  var GRADE_ORDER = ['F', 'E', 'D', 'C', 'B', 'A', 'S', 'SS', 'PG'];
  var KIND_LABEL = { plays: '플레이', grade: '등급', combo: '콤보', score: '점수' };
  var REWARD_LABEL = { note: '한정 노트 스킨', skin: '한정 캐릭터 스킨', character: '한정 캐릭터' };
  var REWARD_ICON = { note: '🎨', skin: '👗', character: '🎴' };

  function $ (s, r) { return (r || document).querySelector(s); }
  function $$ (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc (s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c];
    });
  }
  function fmt (n) { return Math.round(n || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function api () { return window.__rhythm || null; }
  function v7 () { return window.__v7 || null; }
  /* 기념일 한정 상점 — v8.3까지 아레나 상점에 있던 기간 한정 상품(1,000 / 1,500💎)을
     리듬 게임 본편의 기념일 이벤트로 그대로 옮겼다. 구매 여부는 계정의
     progress.v8.festShop 에 저장된다. */
  var SHOP_PRICE = { character: 1000, skin: 1500, note: 1500 };
  function toast (m, ms) { try { if (window.__v8 && window.__v8.toast) window.__v8.toast(m, ms); } catch (e) {} }
  function gradeIdx (g) { var i = GRADE_ORDER.indexOf(g); return i < 0 ? 0 : i; }

  /* ---------------------------------------------------------------- data */
  function holidays () {
    var V = v7();
    return (V && V.holidayCalendar) ? V.holidayCalendar() : [];
  }
  function holidayById (id) {
    var list = holidays();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function indexOfId (id) {
    /* 정의 순서(고정) — 날짜 정렬 순서를 쓰면 날짜가 바뀔 때 미션 조건이 바뀌어 버린다 */
    var V = v7();
    var base = (V && V.holidays) || [];
    for (var i = 0; i < base.length; i++) if (base[i].id === id) return i;
    var list = holidays();
    for (var k = 0; k < list.length; k++) if (list[k].id === id) return k;
    return 0;
  }
  function songKey (hid) { return 'piano_hday_' + hid; }
  function songFor (hid) {
    var E = api(); if (!E) return null;
    var list = E.songs || [];
    for (var i = 0; i < list.length; i++) if (list[i].key === songKey(hid)) return list[i];
    return null;
  }
  function charName (id) {
    var V = v7(); if (!V) return id;
    var c = (V.characters || []).filter(function (x) { return x.id === id; })[0];
    return c ? c.name : id;
  }
  /* 기념일마다 다른 3개의 미션 (같은 규칙으로 항상 같은 값) */
  function missionsFor (hid) {
    var i = indexOfId(hid);
    var h = holidayById(hid) || { name: hid, gems: 0 };
    var plays = 3 + (i % 3);                       /* 3 · 4 · 5판 */
    var charId = CORE[i % CORE.length];
    var m3;
    if (i % 3 === 0) m3 = { kind: 'combo', need: 80 + (i % 5) * 20 };
    else if (i % 3 === 1) m3 = { kind: 'score', need: 40000 + (i % 6) * 10000 };
    else m3 = { kind: 'grade', need: 'S', char: '' };
    return [
      { id: 'm1', kind: 'plays', need: plays, reward: 'note',
        title: h.emoji + ' 전용 곡 ' + plays + '판 플레이', desc: '「' + (songFor(hid) ? songFor(hid).title : h.name) + '」을 ' + plays + '번 완주' },
      { id: 'm2', kind: 'grade', need: 'A', char: charId, reward: 'skin',
        title: charName(charId) + '로 A등급 이상', desc: '지정 캐릭터 ' + charName(charId) + '를 장착하고 A등급 이상 받기' },
      { id: 'm3', kind: m3.kind, need: m3.need, char: m3.char || '', reward: 'character',
        title: m3.kind === 'combo' ? '콤보 ' + m3.need + ' 달성'
          : m3.kind === 'score' ? '점수 ' + fmt(m3.need) + ' 달성'
          : m3.need + '등급 이상 받기',
        desc: m3.kind === 'combo' ? '전용 곡에서 최고 콤보 ' + m3.need + ' 이상'
          : m3.kind === 'score' ? '전용 곡에서 ' + fmt(m3.need) + '점 이상'
          : '전용 곡에서 ' + m3.need + '등급 이상' }
    ];
  }

  /* ------------------------------------------------------------- progress */
  function store () {
    var p = api() && api().progress;
    if (!p) return null;
    if (!p.v8 || typeof p.v8 !== 'object') p.v8 = {};
    if (!p.v8.fest || typeof p.v8.fest !== 'object') p.v8.fest = {};
    return p.v8.fest;
  }
  function emptyRec () {
    return { plays: 0, best: { grade: '', score: 0, combo: 0 }, chars: {}, claimed: {} };
  }
  function record (hid) {
    var st = store();
    if (!st) return emptyRec();
    var r = st[hid];
    if (!r || typeof r !== 'object') { r = st[hid] = emptyRec(); return r; }
    if (!r.best) r.best = { grade: '', score: 0, combo: 0 };
    if (!r.chars) r.chars = {};
    if (!r.claimed) r.claimed = {};
    if (typeof r.plays !== 'number') r.plays = 0;
    return r;
  }
  function progressOf (hid, missionId) {
    var r = record(hid);
    var m = missionsFor(hid).filter(function (x) { return x.id === missionId; })[0];
    if (!m) return { done: false, now: 0, need: 0, text: '' };
    if (m.kind === 'plays') return { done: r.plays >= m.need, now: r.plays, need: m.need, text: r.plays + '/' + m.need + '판' };
    if (m.kind === 'grade') {
      var g = m.char ? ((r.chars[m.char] || {}).grade || '') : (r.best.grade || '');
      var gi = gradeIdx(g);
      return { done: gi >= gradeIdx(m.need) && gi > 0, now: gi, need: gradeIdx(m.need), text: (g || '기록 없음') + ' / ' + m.need };
    }
    if (m.kind === 'combo') return { done: (r.best.combo || 0) >= m.need, now: r.best.combo || 0, need: m.need, text: fmt(r.best.combo || 0) + '/' + fmt(m.need) };
    if (m.kind === 'score') return { done: (r.best.score || 0) >= m.need, now: r.best.score || 0, need: m.need, text: fmt(r.best.score || 0) + '/' + fmt(m.need) };
    return { done: false, now: 0, need: 0, text: '' };
  }
  function missionList (hid) {
    var r = record(hid);
    return missionsFor(hid).map(function (m) {
      var pr = progressOf(hid, m.id);
      return {
        id: m.id, kind: m.kind, need: m.need, char: m.char || '', reward: m.reward,
        title: m.title, desc: m.desc, now: pr.now, done: pr.done, text: pr.text,
        claimed: !!r.claimed[m.id],
        rewardLabel: REWARD_LABEL[m.reward],
        claimable: pr.done && !r.claimed[m.id]
      };
    });
  }
  function summary () {
    var all = holidays();
    var out = { holidays: all.length, done: 0, claimable: 0, claimed: 0, total: all.length * 3 };
    all.forEach(function (h) {
      missionList(h.id).forEach(function (m) {
        if (m.done) out.done++;
        if (m.claimable) out.claimable++;
        if (m.claimed) out.claimed++;
      });
    });
    return out;
  }

  /* --------------------------------------------------------------- record */
  function recordFinish (G, grade) {
    if (!G || !G.song) return null;
    var key = String(G.song.key || '');
    if (key.indexOf('piano_hday_') !== 0) return null;
    var hid = key.slice('piano_hday_'.length);
    var r = record(hid);
    r.plays = (r.plays || 0) + 1;
    var gi = gradeIdx(grade);
    if (gi > gradeIdx(r.best.grade)) r.best.grade = grade;
    if ((G.score || 0) > (r.best.score || 0)) r.best.score = G.score || 0;
    if ((G.maxCombo || 0) > (r.best.combo || 0)) r.best.combo = G.maxCombo || 0;
    var V = v7();
    var cid = '';
    try { cid = (V && V.p7 && V.p7().charEq) || (G.charEq || ''); } catch (e) {}
    if (cid) {
      var cr = r.chars[cid] || (r.chars[cid] = { grade: '', score: 0, combo: 0 });
      if (gi > gradeIdx(cr.grade)) cr.grade = grade;
      if ((G.score || 0) > (cr.score || 0)) cr.score = G.score || 0;
      if ((G.maxCombo || 0) > (cr.combo || 0)) cr.combo = G.maxCombo || 0;
    }
    if (api() && api().saveProgress) api().saveProgress();
    /* 진행도가 올라갔으면 결과 화면에 짧게 알려 준다 */
    var done = missionList(hid).filter(function (m) { return m.claimable; });
    if (done.length) toast('🎵 기념일 미션 달성! ' + done.length + '개 보상을 받을 수 있어요', 4200);
    else toast('🎵 ' + (holidayById(hid) ? holidayById(hid).name : hid) + ' 미션 +1판 · ' + r.plays + '판 완주', 2600);
    return { hid: hid, plays: r.plays, grade: grade };
  }

  /* ---------------------------------------------------------------- claim */
  /* 한정 상품 목록 (기념일마다 캐릭터·스킨·노트 스킨 3종) */
  function shopCharId (hid) {
    var i = indexOfId(hid);
    return CORE[i % CORE.length];
  }
  function shopItems (hid) {
    var h = holidayById(hid) || { name: hid, emoji: '🎁' };
    var ch = shopCharId(hid);
    var cn = charName(ch);
    return [
      { kind: 'character', id: 'hchar_' + hid, emoji: h.emoji, cost: SHOP_PRICE.character,
        name: h.name + ' 한정 캐릭터 · ' + cn, value: { charId: ch } },
      { kind: 'skin', id: 'hskin_' + hid, emoji: h.emoji, cost: SHOP_PRICE.skin,
        name: h.name + ' 한정 스킨 · ' + cn, value: { skinId: 'hday_' + hid + '_' + ch } },
      { kind: 'note', id: 'hnote_' + hid, emoji: h.emoji, cost: SHOP_PRICE.note,
        name: h.name + ' 한정 노트 스킨', value: { noteId: 'hday_note_' + hid } }
    ];
  }
  function shopState () {
    var p = api() && api().progress;
    if (!p) return {};
    if (!p.v8 || typeof p.v8 !== 'object') p.v8 = {};
    if (!p.v8.festShop || typeof p.v8.festShop !== 'object') p.v8.festShop = {};
    return p.v8.festShop;
  }
  function shopOwned (itemId) { return !!shopState()[itemId]; }
  function buy (hid, kindOrId) {
    var p = api() && api().progress;
    var V = v7();
    var v = V && V.p7 ? V.p7() : null;
    if (!p || !v) return { ok: false, reason: 'no-state' };
    var item = shopItems(hid).filter(function (x) { return x.kind === kindOrId || x.id === kindOrId; })[0];
    if (!item) return { ok: false, reason: 'unknown' };
    var st = shopState();
    if (st[item.id]) return { ok: false, reason: 'owned' };
    if ((p.gems || 0) < item.cost) return { ok: false, reason: 'gems', need: item.cost, gems: p.gems || 0 };
    p.gems = Math.max(0, (p.gems || 0) - item.cost);
    st[item.id] = true;
    if (item.kind === 'character') { v.chars = v.chars || {}; v.chars[item.value.charId] = true; }
    else if (item.kind === 'skin') {
      v.charSkin = v.charSkin || {};
      v.charSkin[item.value.skinId] = true;
      v.charSkin['hday_' + hid] = true;
    } else if (item.kind === 'note') {
      p.noteSkins = p.noteSkins || {};
      p.noteSkins[item.value.noteId] = true;
      p.noteSkinEq = item.value.noteId;
      try { if (api().syncSettingsUI) api().syncSettingsUI(); } catch (e) {}
    }
    if (api().saveProgress) api().saveProgress();
    if (window.__v8 && window.__v8.save) { try { window.__v8.save(); } catch (e) {} }
    toast('🎁 ' + REWARD_ICON[item.kind] + ' ' + item.name + ' 구입 완료!');
    return { ok: true, item: item.id, gems: p.gems };
  }

  function grant (hid, reward) {
    var p = api() && api().progress;
    var V = v7(), v = V && V.p7 ? V.p7() : null;
    var items = shopItems(hid);
    var item = items.filter(function (x) { return x.kind === reward; })[0];
    if (!p || !v) return { ok: false, reason: 'no-state' };
    if (reward === 'note') {
      var noteId = 'hday_note_' + hid;
      p.noteSkins = p.noteSkins || {};
      p.noteSkins[noteId] = true;
      /* 받은 김에 바로 장착 — 게임에서 노트 모양이 즉시 바뀐다 */
      p.noteSkinEq = noteId;
      try { if (api().syncSettingsUI) api().syncSettingsUI(); } catch (e) {}
      return { ok: true, kind: 'note', id: noteId, equipped: true };
    }
    if (reward === 'skin') {
      var skinId = item ? item.value.skinId : ('hday_' + hid + '_' + CORE[0]);
      v.charSkin = v.charSkin || {};
      v.charSkin[skinId] = true;
      v.charSkin['hday_' + hid] = true;
      return { ok: true, kind: 'skin', id: skinId };
    }
    if (reward === 'character') {
      var charId = item ? item.value.charId : CORE[0];
      v.chars = v.chars || {};
      v.chars[charId] = true;
      return { ok: true, kind: 'character', id: charId };
    }
    return { ok: false, reason: 'unknown-reward' };
  }
  function claim (hid, missionId) {
    var r = record(hid);
    var m = missionsFor(hid).filter(function (x) { return x.id === missionId; })[0];
    if (!m) return { ok: false, reason: 'unknown-mission' };
    if (r.claimed[m.id]) return { ok: false, reason: 'claimed' };
    var pr = progressOf(hid, m.id);
    if (!pr.done) return { ok: false, reason: 'locked', text: pr.text };
    var g = grant(hid, m.reward);
    if (!g.ok) return g;
    r.claimed[m.id] = true;
    if (api().saveProgress) api().saveProgress();
    if (window.__v8 && window.__v8.save) { try { window.__v8.save(); } catch (e) {} }
    toast('🎁 ' + (REWARD_ICON[m.reward] || '🎁') + ' ' + REWARD_LABEL[m.reward] + ' 획득!', 4200);
    return { ok: true, reward: m.reward, id: g.id, mission: m.id };
  }

  /* ------------------------------------------------------------------- UI */
  var ui = { open: false, hid: '' };
  function pick () {
    var V = v7();
    var list = holidays();
    if (!list.length) return '';
    if (V && V.holidayNow) {
      var h = V.holidayNow();
      if (h) return h.id;
    }
    return list[0].id;
  }
  function build () {
    if ($('#modalFest')) return;
    var m = document.createElement('div');
    m.id = 'modalFest';
    m.className = 'modal v7modal';
    m.innerHTML = '<div class="sheet fest-sheet">' +
      '<h3>🎵 기념일 특별 미션</h3>' +
      '<p class="sub">기념일 전용 피아노 곡을 플레이하고 3가지 미션을 깨면 한정 노트 스킨 · 캐릭터 스킨 · 캐릭터를 받아요.</p>' +
      '<div class="fest-chips" id="festChips"></div>' +
      '<div id="festBody"></div>' +
      '<button class="btn close" id="festClose">닫기</button>' +
      '</div>';
    document.body.appendChild(m);
    $('#festClose').addEventListener('click', close);
    m.addEventListener('click', function (e) {
      if (e.target === m) close();
    });
  }
  function open (hid) {
    build();
    ui.hid = hid || ui.hid || pick();
    ui.open = true;
    render();
    $('#modalFest').classList.add('show');
    return true;
  }
  function close () {
    ui.open = false;
    var m = $('#modalFest');
    if (m) m.classList.remove('show');
  }
  function renderChips () {
    var box = $('#festChips');
    if (!box) return;
    var list = holidays();
    box.innerHTML = list.map(function (h) {
      var cls = h.id === ui.hid ? ' on' : '';
      var dd = h.off === 0 ? '오늘' : (h.off > 0 ? 'D-' + h.off : 'D+' + (-h.off));
      var s = summaryFor(h.id);
      if (s.claimable) cls += ' ready';
      return '<button class="fest-chip' + cls + '" data-fh="' + esc(h.id) + '"' +
        ' style="--h1:' + (h.c1 || '#ffd166') + ';--h2:' + (h.c2 || '#7c8cff') + '">' +
        '<b>' + esc(h.emoji) + '</b><span>' + esc(h.name) + '</span><small>' + dd +
        (s.claimable ? ' · 🎁' : s.claimed >= 3 ? ' · ✅' : '') + '</small></button>';
    }).join('');
    $$('#festChips [data-fh]').forEach(function (b) {
      b.addEventListener('click', function () { ui.hid = b.dataset.fh; render(); });
    });
  }
  function summaryFor (hid) {
    var out = { claimable: 0, claimed: 0, done: 0 };
    var r = record(hid);
    missionsFor(hid).forEach(function (m) {
      var pr = progressOf(hid, m.id);
      if (pr.done) out.done++;
      if (pr.done && !r.claimed[m.id]) out.claimable++;
      if (r.claimed[m.id]) out.claimed++;
    });
    return out;
  }
  function render () {
    if (!ui.open) return;
    renderChips();
    var box = $('#festBody');
    if (!box) return;
    var h = holidayById(ui.hid);
    if (!h) { box.innerHTML = '<div class="tiny">기념일을 찾지 못했어요.</div>'; return; }
    var song = songFor(h.id);
    var ms = missionList(h.id);
    var r = record(h.id);
    var dd = h.off === 0 ? '오늘 · D-DAY' : (h.off > 0 ? 'D-' + h.off : 'D+' + (-h.off));
    var html = '<div class="fest-card" style="--h1:' + (h.c1 || '#ffd166') + ';--h2:' + (h.c2 || '#7c8cff') + '">' +
      '<div class="fest-top"><span class="fe">' + esc(h.emoji) + '</span>' +
      '<div class="ft"><b>' + esc(h.name) + '</b><small>' + esc(h.date) + ' · ' + dd + ' · 💎 ' + fmt(h.gems) + ' 이벤트 보상</small></div></div>' +
      '<div class="fest-song"><b>🎹 ' + esc(song ? song.title : h.name + ' 피아노') + '</b>' +
      '<small>' + (song ? Math.round(song.dur) + '초 · BPM ' + song.bpm + ' · EASY ' + song.counts.melody.easy +
        ' / NORMAL ' + song.counts.melody.normal + ' / DIFFICULT ' + song.counts.melody.difficult + ' / CRAZY ' + song.counts.melody.crazy + ' 노트' : '') + '</small>' +
      '<button class="fest-play" data-play="' + esc(h.id) + '">▶ 플레이</button></div>' +
      '<div class="fest-missions">' + ms.map(function (m) {
        var pct = m.kind === 'plays' ? Math.min(100, Math.round(m.now / Math.max(1, m.need) * 100))
          : Math.min(100, Math.round((m.kind === 'grade' ? m.now / Math.max(1, m.need) : m.now / Math.max(1, m.need)) * 100));
        var btn;
        if (m.claimed) btn = '<button class="fm-btn done" disabled>받음 ✓</button>';
        else if (m.done) btn = '<button class="fm-btn claim" data-claim="' + m.id + '">보상 받기</button>';
        else btn = '<button class="fm-btn" disabled>' + esc(m.text) + '</button>';
        return '<div class="fest-m' + (m.done ? ' done' : '') + (m.claimed ? ' claimed' : '') + '">' +
          '<div class="fm-h"><b>' + REWARD_ICON[m.reward] + ' ' + esc(m.title) + '</b><span>' + esc(REWARD_LABEL[m.reward]) + '</span></div>' +
          '<div class="fm-d">' + esc(m.desc) + '</div>' +
          '<div class="fm-bar"><i style="width:' + pct + '%"></i></div>' +
          '<div class="fm-f">' + btn + '</div></div>';
      }).join('') + '</div>' +
      '<div class="fest-owned">보유 한정 아이템 · ' +
      (['note', 'skin', 'character'].map(function (k) {
        var id = k === 'note' ? 'hnote_' : k === 'skin' ? 'hskin_' : 'hchar_';
        var owned = shopOwned(id + h.id);
        return (owned ? '✅ ' : '⬜ ') + REWARD_LABEL[k];
      }).join(' · ')) + '</div>' +
      '<div class="fest-shop">' +
        '<div class="fs-head"><b>🎁 기념일 한정 상점</b><span>💎 ' + fmt((api().progress || {}).gems || 0) + '</span></div>' +
        shopItems(h.id).map(function (it) {
          var owned = shopOwned(it.id);
          return '<div class="fs-item' + (owned ? ' owned' : '') + '" style="--h1:' + (h.c1 || '#ffd166') + ';--h2:' + (h.c2 || '#7c8cff') + '">' +
            '<div class="fs-t"><b>' + REWARD_ICON[it.kind] + ' ' + esc(it.name) + '</b>' +
            '<small>' + REWARD_LABEL[it.kind] + '</small></div>' +
            (owned ? '<button class="fs-buy done" disabled>보유 ✓</button>'
                   : '<button class="fs-buy" data-buy="' + it.id + '">💎 ' + fmt(it.cost) + '</button>') +
            '</div>';
        }).join('') +
      '</div>' +
      '</div>';
    html += '<p class="tiny" style="text-align:center;color:#8e97b8;margin-top:8px">미션 진행도는 곡을 끝까지 플레이하면 자동으로 기록됩니다 · 곡은 곡 목록에서도 고를 수 있어요.</p>';
    box.innerHTML = html;
    $$('#festBody [data-claim]').forEach(function (b) {
      b.addEventListener('click', function () {
        var res = claim(h.id, b.dataset.claim);
        if (!res.ok) {
          if (res.reason === 'locked') toast('아직 조건을 채우지 못했어요 · ' + res.text);
          else if (res.reason === 'claimed') toast('이미 받은 보상이에요');
          return;
        }
        render();
      });
    });
    var play = $('#festBody [data-play]');
    if (play) play.addEventListener('click', function () { playSong(h.id); });
    $$('#festBody [data-buy]').forEach(function (b) {
      b.addEventListener('click', function () {
        var res = buy(h.id, b.dataset.buy);
        if (!res.ok) {
          if (res.reason === 'gems') toast('보석이 부족해요 · ' + fmt(res.need) + '💎 필요 (보유 ' + fmt(res.gems) + ')');
          else if (res.reason === 'owned') toast('이미 보유한 한정 아이템이에요');
          return;
        }
        render();
      });
    });
  }
  function playSong (hid) {
    var song = songFor(hid);
    if (!song) { toast('곡을 찾지 못했어요'); return; }
    var E = api();
    if (!E || !window.RhythmEngine) { toast('게임을 아직 불러오는 중이에요'); return; }
    close();
    var diff = (E.settings && E.settings.diff) || 'normal';
    var note = (E.settings && E.settings.note) || 'melody';
    try { window.RhythmEngine.startGame(song, diff, note, { __charOk: true, mode: 'solo' }); } catch (e) {}
  }

  /* ------------------------------------------------------------------ init */
  var inited = false;
  var hooked = false;
  function init () {
    var V = v7();
    if (!V) return false;
    if (!hooked) {
      hooked = true;
      var orig = V.onFinish;
      V.onFinish = function (G, grade, p) {
        try { if (orig) orig(G, grade, p); } catch (e) {}
        try { recordFinish(G, grade); } catch (e) {}
        try { if (ui.open) render(); } catch (e) {}
      };
    }
    /* 이벤트 모달에 「기념일 특별 미션」 진입 버튼을 붙인다 (모달이 늦게 생기면 재시도) */
    var list = $('#eventList');
    if (list && !$('#festOpenBtn')) {
      var btn = document.createElement('button');
      btn.id = 'festOpenBtn';
      btn.className = 'btn primary';
      btn.type = 'button';
      btn.style.margin = '4px 0 10px';
      btn.textContent = '🎵 기념일 특별 미션 · 한정 보상';
      btn.addEventListener('click', function () {
        var ev = document.getElementById('modalEvents');
        if (ev) ev.classList.remove('show');
        open(pick());
      });
      list.parentNode.insertBefore(btn, list);
    }
    inited = !!list;
    return inited;
  }

  window.__fest = {
    version: '8.4',
    init: init,
    open: open,
    close: close,
    pick: pick,
    holidays: holidays,
    missions: missionsFor,
    missionList: missionList,
    progress: progressOf,
    record: record,
    recordFinish: recordFinish,
    claim: claim,
    summary: summary,
    songKey: songKey,
    songFor: songFor,
    shopItems: shopItems,
    shopOwned: shopOwned,
    buy: buy,
    state: function () { return { open: ui.open, hid: ui.hid }; }
  };

  /* v8 부팅이 끝나면 스스로 붙는다 */
  var tries = 0;
  var boot = setInterval(function () {
    if (init() || tries++ > 80) clearInterval(boot);
  }, 250);
})();
