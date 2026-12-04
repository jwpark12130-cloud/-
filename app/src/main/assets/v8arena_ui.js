/* =========================================================================
   Uvimmuwan beat · v8.3 — ⚔️ U Beat 아레나 UI
   Lobby, growth/shop screens, the live twin-stick match (canvas) and results.
   ========================================================================= */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  /* canvas throws IndexSizeError on a negative radius / radial-gradient r, so
     every radius that comes from a map or projectile is floored here */
  var rad = function (v, min) { v = +v || 0; return v < (min || 0.01) ? (min || 0.01) : v; };
  var fmt = function (n) { return Math.round(n || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ','); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); };
  function A() { return window.__arena; }
  /* v8.3 · Lv.1→2 … Lv.10→11 레벨업 보석 비용 (100 ~ 900 계단식) */
  var LEVEL_ROAD = (function () {
    var cs = (window.__arena && window.__arena.level && window.__arena.level.costs) || [100, 150, 200, 300, 400, 500, 600, 700, 800, 900];
    return cs.map(function (c, i) { return { lv: i + 1, cost: c }; });
  })();
  function progress() { try { return window.__rhythm ? window.__rhythm.progress : null; } catch (e) { return null; } }
  function toast(m, ms) { try { window.__v8.toast(m, ms); } catch (e) {} }

  var ui = {
    tab: 'play',
    mapN: 1,
    size: 5,
    match: null,
    running: false,
    raf: 0,
    last: 0,
    frames: [],
    room: null,
    roomTimer: 0,
    netTimer: 0,
    paused: false,
    result: null
  };
  var root, cv, ctx, dpr = 1, cssW = 0, cssH = 0;
  var input = { stick: null, aim: null, keys: {}, mv: { x: 0, y: 0 }, aimV: { x: 0, y: 0 }, firing: false, superQ: false, gadgetQ: false, wonderQ: false };
  var lastHud = {};

  /* ======================================================================
     DOM
     ====================================================================== */
  function build() {
    root = document.createElement('section');
    root.id = 'scrArena';
    root.className = 'screen';
    root.innerHTML = [
      '<div class="ar-top">',
      '  <button id="arBack" class="icon" aria-label="홈">←</button>',
      '  <div class="ar-title"><h2>⚔️ U BEAT 아레나</h2><p id="arSub">5v5 · 보석 10개를 지켜라</p></div>',
      '  <span class="gem">💎 <b id="arGems">0</b></span>',
      '</div>',
      '<div class="ar-body">',
      '  <div id="arLobby" class="ar-pane">',
      '    <div class="ar-tabs" id="arTabs">',
      '      <button data-artab="play" class="on">⚔️ 플레이</button>',
      '      <button data-artab="grow">🌱 성장</button>',
      '      <button data-artab="shop">🛒 상점</button>',
      '      <button data-artab="room">🌐 방</button>',
      '    </div>',
      '    <div id="arTabPlay">',
      '      <div class="ar-hero">',
      '        <h3 id="arHeroTitle">5v5 팀 배틀</h3>',
      '        <p id="arHeroSub">중앙에서 보석을 모아 <b>10개</b>를 만들고 <b>15초</b>를 버티면 승리!</p>',
      '        <button class="ar-start" id="arStart">⚔️ AI 팀 배틀 시작<small id="arStartSub">5v5 · 네온 사이버 아레나</small></button>',
      '      </div>',
      '      <div class="ar-chars" id="arChars"></div>',
      '      <div class="ar-card" id="arCard"></div>',
      '      <div class="ar-row"><label>팀 규모</label><div class="ar-seg" id="arSizes"></div></div>',
      '      <div class="ar-row"><label>아레나 맵 · 100</label><button class="ar-map" id="arMapBtn"></button></div>',
      '      <div class="ar-quick">',
      '        <button class="btn" id="arQuickGrow">🌱 성장 · 장비</button>',
      '        <button class="btn" id="arQuickShop">🎁 기간 한정 상점</button>',
      '      </div>',
      '    </div>',
      '    <div id="arTabGrow" class="hidden"></div>',
      '    <div id="arTabShop" class="hidden"></div>',
      '    <div id="arTabRoom" class="hidden"></div>',
      '  </div>',
      '  <div id="arMatch" class="ar-pane hidden">',
      '    <canvas id="arCv"></canvas>',
      '    <div class="ar-hud">',
      '      <div class="ar-hud-top">',
      '        <button id="arPause" class="icon" style="pointer-events:auto">❚❚</button>',
      '        <div class="ar-score"><span class="t a">💎 <b id="arScoreA">0</b></span><span class="vs">/ 10</span><span class="t b"><b id="arScoreB">0</b> 💎</span></div>',
      '        <div class="ar-time" id="arTime">2:30</div>',
      '      </div>',
      '      <div class="ar-count" id="arCount"></div>',
      '      <div class="ar-feed" id="arFeed"></div>',
      '      <div class="ar-stick" id="arStick"><i id="arStickKnob"></i></div>',
      '      <div class="ar-ammo" id="arAmmo"><i><b></b></i><i><b></b></i><i><b></b></i></div>',
      '      <div class="ar-btns">',
      '        <button class="ar-btn fire" id="arFire" data-act="fire">🎯<small>FIRE</small></button>',
      '        <button class="ar-btn" id="arSuper" data-act="super">💣<small>SUPER</small><span class="ar-gauge" id="arSuperG"></span></button>',
      '        <button class="ar-btn" id="arGadget" data-act="gadget">⚙️<small>GADGET</small><span class="cnt" id="arGadgetN">2</span></button>',
      '        <button class="ar-btn" id="arWonder" data-act="wonder">🌈<small>WONDER</small><span class="ar-gauge" id="arWonderG"></span></button>',
      '      </div>',
      '      <div class="ar-hint" id="arHint">왼쪽 스틱 이동 · 오른쪽 드래그 조준/발사</div>',
      '    </div>',
      '  </div>',
      '  <div id="arResult" class="ar-pane hidden"></div>',
      '</div>',
      '<div class="ar-modal" id="arMapModal"><div class="sheet">',
      '  <h3>🗺️ 아레나 맵 100</h3><p class="tiny" id="arMapNote"></p>',
      '  <button class="btn" id="arMapRandom">🎲 랜덤 맵</button>',
      '  <div class="ar-mgrid" id="arMGrid"></div>',
      '  <button class="btn close" id="arMapClose">닫기</button>',
      '</div></div>',
      '<div class="ar-modal" id="arPauseModal"><div class="sheet">',
      '  <h3>⏸ 일시정지</h3><p class="tiny" id="arPauseInfo"></p>',
      '  <button class="btn primary" id="arResume">계속하기</button>',
      '  <button class="btn ghost" id="arQuit">나가기</button>',
      '</div></div>'
    ].join('\n');
    var app = document.getElementById('app') || document.body;
    app.appendChild(root);

    /* if any other screen becomes active (rhythm game, home, shop…) the
       arena must step aside so it never covers it */
    try {
      var obs = new MutationObserver(function (muts) {
        for (var i = 0; i < muts.length; i++) {
          var el = muts[i].target;
          if (el !== root && el.classList && el.classList.contains('screen') && el.classList.contains('is-active')) {
            if (root.classList.contains('is-active')) {
              root.classList.remove('is-active');
              if (ui.running) { ui.running = false; cancelAnimationFrame(ui.raf); clearInterval(ui.netTimer); ui.netTimer = 0; }
            }
            break;
          }
        }
      });
      $$('#app > .screen').forEach(function (el) { obs.observe(el, { attributes: true, attributeFilter: ['class'] }); });
    } catch (e) {}

    cv = $('#arCv');
    ctx = cv.getContext('2d');
    wire();
    renderChars();
    renderCard();
    renderSizes();
    renderMapBtn();
    renderGrow();
    renderShop();
    renderRoom();
    syncGems();
  }

  function syncGems() {
    var p = progress();
    var el = $('#arGems');
    if (el) el.textContent = fmt(p ? p.gems || 0 : 0);
  }

  /* ======================================================================
     HOME ENTRY BUTTON
     ====================================================================== */
  function injectHome() {
    var home = $('#scrHome .home');
    if (!home || $('#arHomeEntry')) return;
    var hero = home.querySelector('.hero');
    var wrap = document.createElement('div');
    wrap.id = 'arHomeEntry';
    wrap.className = 'ar-home-entry';
    wrap.innerHTML = '<button id="btnArena" class="ar-homebtn" type="button">' +
      '<span class="ar-hb-ic">⚔️</span>' +
      '<span class="ar-hb-tx"><b>U BEAT 아레나</b><small>1v1~5v5 · 100맵 · Lv.11 장비</small></span>' +
      '<span class="ar-hb-go">입장 ▶</span></button>';
    if (hero && hero.nextSibling) home.insertBefore(wrap, hero.nextSibling);
    else if (hero) home.appendChild(wrap);
    else home.insertBefore(wrap, home.firstChild);
    $('#btnArena').addEventListener('click', function () { open('play'); });
  }

  /* ======================================================================
     SCREEN SWITCHING
     ====================================================================== */
  function open(tab) {
    if (tab) ui.tab = tab;
    $$('#app > .screen').forEach(function (el) { el.classList.remove('is-active'); });
    root.classList.add('is-active');
    showTab(ui.tab);
    syncGems();
    if (ui.tab === 'play') { renderChars(); renderCard(); }
    if (ui.tab === 'grow') renderGrow();
    if (ui.tab === 'shop') renderShop();
    if (ui.tab === 'room') renderRoom();
  }
  function close() {
    stopMatch(true);
    root.classList.remove('is-active');
    try { if (window.__rhythm && window.__rhythm.ui) window.__rhythm.ui.show('home'); } catch (e) {}
  }
  function showTab(t) {
    ui.tab = t;
    $$('#arTabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.artab === t); });
    ['play', 'grow', 'shop', 'room'].forEach(function (k) {
      var el = $('#arTab' + k.charAt(0).toUpperCase() + k.slice(1));
      if (el) el.classList.toggle('hidden', k !== t);
    });
    $('#arLobby').classList.remove('hidden');
    $('#arMatch').classList.add('hidden');
    $('#arResult').classList.add('hidden');
  }

  /* ======================================================================
     LOBBY RENDER
     ====================================================================== */
  function renderChars() {
    var box = $('#arChars');
    if (!box) return;
    var arena = A(), st = arena.state(), v = window.__v7 && window.__v7.p7 ? window.__v7.p7() : null;
    var sel = arena.selected();
    var chars = arena.roster().slice().sort(function (a, b) {
      var ao = v && v.chars && v.chars[a.id] ? 0 : 1, bo = v && v.chars && v.chars[b.id] ? 0 : 1;
      return ao - bo || a.id.localeCompare(b.id);
    });
    box.innerHTML = chars.map(function (c) {
      var owned = !v || !v.chars || !!v.chars[c.id];
      var lv = arena.level.of(c.id);
      var role = arena.roles[c.role];
      return '<button class="ar-ch ' + (c.id === sel ? 'on' : '') + (owned ? '' : ' lock') + '" data-ch="' + esc(c.id) + '" style="--a1:' + c.c1 + ';--a2:' + c.c2 + '">' +
        '<span class="role">' + role.icon + '</span><span class="lv">Lv.' + lv + '</span>' +
        '<span class="av">' + (owned ? role.icon : '🔒') + '</span><b>' + esc(c.name) + '</b><i>' + role.name + '</i></button>';
    }).join('');
    $$('#arChars .ar-ch').forEach(function (b) {
      b.addEventListener('click', function () {
        var r = A().select(b.dataset.ch);
        if (!r.ok) { toast('🔒 아직 해금되지 않은 캐릭터예요'); return; }
        renderChars(); renderCard();
      });
    });
  }

  function renderCard() {
    var el = $('#arCard');
    if (!el) return;
    var arena = A();
    var c = arena.charById(arena.selected());
    if (!c) { el.innerHTML = ''; return; }
    var s = arena.statsFor(c.id), lv = arena.level.of(c.id);
    var into = arena.level.into(c.id), next = arena.level.toNext(c.id);
    var pct = lv >= arena.maxLevel ? 100 : Math.round(into / Math.max(1, next) * 100);
    var role = arena.roles[s.role];
    el.innerHTML = '<div class="ar-card-h">' +
      '<span class="av" style="--a1:' + c.c1 + ';--a2:' + c.c2 + '">' + role.icon + '</span>' +
      '<div class="nm"><b>' + esc(c.name) + ' <span style="color:#ffd166;font-size:11px">Lv.' + lv + '</span></b>' +
      '<small>' + role.name + ' · ' + role.en + ' · ' + esc(c.alias || c.en) + '</small></div>' +
      '<span class="ar-rolechip" style="color:' + role.color + ';background:' + role.color + '22;border:1px solid ' + role.color + '55">' + role.icon + ' ' + role.name + '</span>' +
      '</div>' +
      '<div class="ar-stats">' +
      '<div class="ar-stat"><b>' + s.hp + '</b><small>HP</small></div>' +
      '<div class="ar-stat"><b>' + s.damage + '</b><small>DAMAGE</small></div>' +
      '<div class="ar-stat"><b>' + s.reload + 's</b><small>RELOAD</small></div>' +
      '<div class="ar-stat"><b>' + s.range + '</b><small>RANGE</small></div>' +
      '</div>' +
      '<div class="ar-xp"><i style="width:' + pct + '%"></i></div>' +
      '<div class="ar-xp-lbl"><span>' + (lv >= arena.maxLevel ? 'MAX LEVEL · U Wonderful 해금' : '다음 레벨까지 ' + Math.max(0, next - into) + ' XP') + '</span><span>' + Math.round(pct) + '%</span></div>';
  }

  function renderSizes() {
    var box = $('#arSizes');
    if (!box) return;
    var cur = A().teamSize();
    ui.size = cur;
    box.innerHTML = [1, 2, 3, 4, 5].map(function (n) {
      return '<button data-size="' + n + '" class="' + (n === cur ? 'on' : '') + '">' + n + 'v' + n + '</button>';
    }).join('');
    $$('#arSizes button').forEach(function (b) {
      b.addEventListener('click', function () {
        ui.size = A().setTeamSize(+b.dataset.size);
        renderSizes(); renderHero();
      });
    });
    renderHero();
  }
  function renderHero() {
    var size = A().teamSize(), mapN = ui.mapN || A().state().lastMap || 1;
    if (!mapN) mapN = 1;
    var def = A().maps.def(mapN);
    var t = $('#arHeroTitle'), s = $('#arStartSub'), sub = $('#arHeroSub');
    if (t) t.textContent = size + 'v' + size + ' 팀 배틀';
    if (s) s.textContent = size + 'v' + size + ' · ' + def.name;
    if (sub) sub.innerHTML = '중앙에서 보석을 모아 <b>10개</b>를 만들고 <b>15초</b>를 버티면 승리! <span style="opacity:.75">' + esc(def.theme.name) + '</span>';
    var ab = $('#arSub');
    if (ab) ab.textContent = size + 'v' + size + ' · ' + def.name;
  }

  function renderMapBtn() {
    var b = $('#arMapBtn');
    if (!b) return;
    var mapN = ui.mapN || 1;
    var def = A().maps.def(mapN);
    b.style.setProperty('--m1', def.theme.c1);
    b.style.setProperty('--m2', def.theme.c2);
    b.innerHTML = '<span class="mm">🗺️</span><span class="mt"><b>' + esc(def.name) + '</b><small>MAP ' + mapN + ' · 벽 ' + def.walls.length + ' · 부시 ' + def.bushes.length + '</small></span><span class="go">변경</span>';
  }

  function openMapModal() {
    var g = $('#arMGrid');
    if (g) {
      g.innerHTML = A().maps.list().map(function (m) {
        return '<button class="ar-mcell ' + (m.n === ui.mapN ? 'on' : '') + '" data-map="' + m.n + '"><b>' + m.n + '</b><small>' + esc(m.name.replace(/\s+/g, ' ')) + '</small></button>';
      }).join('');
      $$('#arMGrid .ar-mcell').forEach(function (b) {
        b.addEventListener('click', function () {
          ui.mapN = +b.dataset.map;
          renderMapBtn(); renderHero(); $('#arMapModal').classList.remove('show');
        });
      });
    }
    var note = $('#arMapNote');
    if (note) note.textContent = '테마 12종 · 맵마다 벽·부시·점프대·스피드 타일·보석/별 지대 배치가 모두 달라요.';
    $('#arMapModal').classList.add('show');
  }

  /* ======================================================================
     GROWTH
     ====================================================================== */
  function renderGrow() {
    var el = $('#arTabGrow');
    if (!el) return;
    var arena = A();
    if (!arena.state()) { el.innerHTML = '<p class="tiny" style="margin-top:14px;text-align:center;color:#8e97b8">불러오는 중…</p>'; return; }
    var c = arena.charById(arena.selected());
    var lv = arena.level.of(c.id), into = arena.level.into(c.id), next = arena.level.toNext(c.id);
    var load = arena.load(c.id);
    var pct = lv >= 11 ? 100 : Math.round(into / Math.max(1, next) * 100);
    var road = [
      { lv: 5, icon: '⚙️', name: '가젯', cost: 150 },
      { lv: 6, icon: '🧩', name: '기어 1', cost: 100 },
      { lv: 7, icon: '⭐', name: 'U Special', cost: 200 },
      { lv: 8, icon: '🧩', name: '기어 2', cost: 100 },
      { lv: 9, icon: '👕', name: '스킨', cost: 0 },
      { lv: 10, icon: '💠', name: '특수 기어', cost: 300 },
      { lv: 11, icon: '🌈', name: 'U Wonderful', cost: 400 }
    ];
    var html = '<div class="ar-card" style="margin-top:10px">' +
      '<div class="ar-card-h"><span class="av" style="--a1:' + c.c1 + ';--a2:' + c.c2 + '">' + arena.roles[c.role].icon + '</span>' +
      '<div class="nm"><b>' + esc(c.name) + ' · Lv.' + lv + '</b><small>아레나 경기로 XP를 모으고 보석으로 레벨업 · Lv.11까지</small></div></div>' +
      '<div class="ar-xp"><i style="width:' + pct + '%"></i></div>' +
      '<div class="ar-xp-lbl"><span>' + (lv >= 11 ? 'MAX · 모든 장비 해금' : Math.max(0, next - into) + ' XP 남음') + '</span><span>' + pct + '%</span></div></div>';

    /* v8.3 · 레벨업 — 다음 레벨 필요 XP + 보석을 명확하게, 부족하면 차단 */
    var lvInfo = arena.level.info ? arena.level.info(c.id) : null;
    if (lvInfo) {
      var costTxt = lvInfo.max ? 'MAX' : fmt(lvInfo.cost) + '💎';
      var btnTxt, btnCls, btnAttr = '';
      if (lvInfo.max) { btnTxt = 'MAX Lv.11'; btnCls = 'off'; }
      else if (!lvInfo.xpOk) { btnTxt = 'XP ' + fmt(lvInfo.xpLeft) + ' 부족'; btnCls = 'off'; }
      else if (!lvInfo.gemsOk) { btnTxt = fmt(lvInfo.cost - lvInfo.gems) + '💎 부족'; btnCls = 'off'; }
      else { btnTxt = 'Lv.' + lvInfo.next + ' 레벨업 · ' + fmt(lvInfo.cost) + '💎'; btnCls = 'on'; btnAttr = ' data-lvup="1"'; }
      html += '<div class="ar-lvup-box' + (lvInfo.max ? ' max' : '') + '">' +
        '<div class="tx"><b>다음 레벨업 → Lv.' + (lvInfo.max ? lv : lvInfo.next) + '</b>' +
        '<small>' + (lvInfo.max ? '최고 레벨이에요 · 모든 장비가 해금됐어요'
          : '필요 XP ' + fmt(lvInfo.haveXp) + ' / ' + fmt(lvInfo.needXp) + ' · 필요 보석 <b>' + fmt(lvInfo.cost) + '💎</b>' +
            (lvInfo.unlock ? ' · ' + ({ gadget: '가젯', gear: '기어 1', special: 'U Special', gear2: '기어 2', skin: '아레나 스킨', mythic: '특수 기어', wonderful: 'U Wonderful' }[lvInfo.unlock] || lvInfo.unlock) + ' 해금' : '')) +
        '</small></div>' +
        '<button class="' + btnCls + '"' + btnAttr + (btnCls === 'off' ? ' disabled' : '') + '>' + btnTxt + '</button>' +
        '</div>';
      var chips = LEVEL_ROAD.map(function (r) {
        var cls = lv > r.lv ? ' done' : lv === r.lv ? ' now' : '';
        return '<div class="ar-lvc' + cls + '"><b>Lv.' + r.lv + '→' + (r.lv + 1) + '</b><small>' + fmt(r.cost) + '💎</small></div>';
      }).join('');
      html += '<div class="ar-lvcost"><div class="h">레벨업 비용 · 100 ~ 900💎 계단식</div><div class="grid">' + chips + '</div></div>';
    }
    html += '<div class="ar-lvroad">' + road.map(function (r) {
      var cls = lv === r.lv ? ' on' : lv > r.lv ? ' done' : '';
      return '<div class="ar-lv' + cls + '"><b>Lv.' + r.lv + '</b><small>' + r.icon + ' ' + r.name + '</small><span class="tk">' + (lv >= r.lv ? '✅' : '🔒') + '</span></div>';
    }).join('') + '</div>';

    function slot(title, icon, needLv, body, stateTxt, stateCls) {
      return '<div class="ar-slot"><div class="ar-slot-h"><span class="ic">' + icon + '</span>' +
        '<span class="tx"><b>' + title + '</b><small>' + (needLv ? 'Lv.' + needLv + ' 해금' : '기본') + '</small></span>' +
        '<span class="st ' + (stateCls || (lv >= needLv ? 'ok' : 'lock')) + '">' + stateTxt + '</span></div>' +
        '<div class="ar-slot-body">' + body + '</div></div>';
    }
    function itemRow(kind, x, equipped, owned, levelOk) {
      var on = equipped === x.id;
      var btn;
      if (owned) btn = '<button class="own" data-eq="' + kind + '" data-id="' + x.id + '">' + (on ? '장착중' : '장착') + '</button>';
      else if (!levelOk) btn = '<button class="off">Lv.' + x.level + '</button>';
      else btn = '<button data-buy="' + kind + '" data-id="' + x.id + '">' + fmt(x.cost) + '💎</button>';
      return '<div class="ar-item ' + (on ? 'on' : '') + ' ' + (levelOk ? '' : 'locked') + '"><span class="ii">' + x.icon + '</span>' +
        '<span class="it"><b>' + esc(x.name) + '</b><small>' + esc(x.desc) + '</small></span>' + btn + '</div>';
    }

    /* gadgets */
    var gs = arena.shop(c.id, 'gadget');
    html += slot('가젯 · 2종 중 1개 장착', '⚙️', 5,
      gs.map(function (g) { return itemRow('gadget', { id: g.id, name: g.name, icon: g.icon, desc: g.desc, cost: g.cost, level: g.level }, load.gadget, g.owned, lv >= g.level); }).join(''),
      lv >= 5 ? (load.gadget ? '장착' : '미장착') : '🔒 Lv.5');

    /* gear 1 */
    var gears = arena.shop(c.id, 'gear');
    html += slot('기어 1 · 공용 6종', '🧩', 6,
      gears.map(function (g) { return itemRow('gear1', { id: g.id, name: g.name, icon: g.icon, desc: g.desc, cost: g.cost, level: g.level }, load.gear1, g.owned, lv >= 6); }).join('') +
      '<div class="tiny" style="color:#8fb4ff">한 번 사면 이 캐릭터의 기어 1·2칸 어디든 다시 사지 않고 쓸 수 있어요.</div>',
      lv >= 6 ? (load.gear1 || '미장착') : '🔒 Lv.6');

    /* special */
    var sp = arena.shop(c.id, 'special');
    html += slot('U Special · 상시 패시브', '⭐', 7,
      sp.map(function (x) { return itemRow('special', { id: x.id, name: x.name, icon: x.icon, desc: x.desc, cost: x.cost, level: x.level }, load.special, x.owned, lv >= x.level); }).join(''),
      lv >= 7 ? (load.special ? '발동' : '미장착') : '🔒 Lv.7');

    /* gear 2 */
    html += slot('기어 2', '🧩', 8,
      gears.map(function (g) { return itemRow('gear2', { id: g.id, name: g.name, icon: g.icon, desc: g.desc, cost: g.cost, level: g.level }, load.gear2, g.owned, lv >= 8); }).join(''),
      lv >= 8 ? (load.gear2 || '미장착') : '🔒 Lv.8');

    /* skins */
    html += slot('아레나 스킨', '👕', 9,
      arena.skins.map(function (sk) {
        var on = load.skin === sk.id;
        var locked = lv < 9 && sk.id !== 'default';
        return '<div class="ar-item ' + (on ? 'on' : '') + '"><span class="ii">' + (sk.id === 'default' ? '🎽' : '✨') + '</span>' +
          '<span class="it"><b>' + sk.name + '</b><small>' + (locked ? 'Lv.9 해금' : '아레나 전용 의상') + '</small></span>' +
          '<button class="' + (on ? 'own' : locked ? 'off' : '') + '" data-eq="skin" data-id="' + sk.id + '">' + (on ? '착용중' : locked ? '🔒' : '착용') + '</button></div>';
      }).join(''), lv >= 9 ? '해금' : '🔒 Lv.9');

    /* mythic */
    var my = arena.shop(c.id, 'mythic');
    html += slot('특수 기어 (Mythic)', '💠', 10,
      my.map(function (x) { return itemRow('mythic', { id: x.id, name: x.name, icon: x.icon, desc: x.desc, cost: x.cost, level: x.level }, load.mythic, x.owned, lv >= x.level); }).join(''),
      lv >= 10 ? (load.mythic ? '상시 발동' : '미장착') : '🔒 Lv.10');

    /* wonderful */
    var wo = arena.shop(c.id, 'wonderful')[0];
    var wonder = arena.wonderfulOf(c.id);
    html += slot('U Wonderful · 하이퍼차지', '🌈', 11,
      '<div class="ar-item ' + (wo.owned ? 'on' : '') + '"><span class="ii">🌈</span>' +
      '<span class="it"><b>' + esc(wonder.title) + '</b><small>' + esc(wonder.desc) + '</small></span>' +
      (wo.owned ? '<button class="own">해금</button>' : '<button data-buy="wonderful" data-id="wonder">' + fmt(wo.cost) + '💎</button>') + '</div>',
      lv >= 11 ? (wo.owned ? '사용 가능' : '미구매') : '🔒 Lv.11');

    html += '<p class="tiny" style="text-align:center;margin:10px 0 4px;color:#8e97b8">보석은 아레나 승리(+30) · 리듬 보상 · 기념일 미션으로 모아요 · 레벨업에 100~900💎가 들어요.</p>';
    el.innerHTML = html;

    $$('#arTabGrow [data-lvup]').forEach(function (b) {
      b.addEventListener('click', function () {
        var r = arena.level.up(c.id);
        if (r.ok) {
          var un = r.unlock ? ({ gadget: ' · 가젯 해금', gear: ' · 기어 1 해금', special: ' · U Special 해금', gear2: ' · 기어 2 해금', skin: ' · 스킨 해금', mythic: ' · 특수 기어 해금', wonderful: ' · U Wonderful 해금' }[r.unlock] || '') : '';
          toast('🎉 Lv.' + r.level + ' 달성! ' + fmt(r.cost) + '💎 사용' + un, 4200);
        } else if (r.reason === 'gems') toast('💎 보석이 부족해요 · ' + fmt(r.need) + '💎 필요');
        else if (r.reason === 'xp') toast('⭐ XP가 ' + fmt(r.need) + ' 더 필요해요');
        else if (r.reason === 'max') toast('이미 최고 레벨(Lv.11)이에요');
        syncGems(); renderGrow(); renderCard();
      });
    });
    $$('#arTabGrow [data-buy]').forEach(function (b) {
      b.addEventListener('click', function () {
        var r = arena.buy(b.dataset.buy, c.id, b.dataset.id);
        if (r.ok) { toast('✅ ' + fmt(r.cost) + '💎 구매 완료!'); }
        else if (r.reason === 'gems') toast('💎 보석이 부족해요 · ' + fmt(r.need) + '💎 필요');
        else if (r.reason === 'level') toast('🔒 Lv.' + r.need + ' 에 해금돼요');
        else if (r.reason === 'owned') toast('이미 보유 중이에요');
        syncGems(); renderGrow(); renderCard();
      });
    });
    $$('#arTabGrow [data-eq]').forEach(function (b) {
      b.addEventListener('click', function () {
        var r = arena.equip(c.id, b.dataset.eq, b.dataset.id);
        if (!r.ok) { toast(r.reason === 'level' ? '🔒 Lv.' + r.need + ' 에 해금돼요' : '장착할 수 없어요'); return; }
        renderGrow(); renderCard();
      });
    });
  }

  /* ======================================================================
     SHOP
     ====================================================================== */
  function renderShop() {
    var el = $('#arTabShop');
    if (!el) return;
    var arena = A(), c = arena.charById(arena.selected());
    if (!arena.state()) { el.innerHTML = '<p class="tiny" style="margin-top:14px;text-align:center;color:#8e97b8">불러오는 중…</p>'; return; }
    var holidays = arena.holiday.items();
    var groups = { character: [], skin: [], note: [] };
    holidays.forEach(function (h) { (groups[h.kind] || []).push(h); });
    var st = arena.state();

    function shopRow(x) {
      var owned = !!(st && st.holidayOwned[x.id]);
      var dd = (x.dday === 0) ? '오늘' : (typeof x.dday === 'number' ? (x.dday > 0 ? 'D-' + x.dday : 'D+' + (-x.dday)) : '');
      return '<div class="ar-shopitem' + (x.active ? ' now' : '') + '" style="--s1:' + (x.c1 || '#ff5d9e') + ';--s2:' + (x.c2 || '#7c8cff') + '">' +
        '<span class="si">' + (x.emoji || '🎁') + '</span>' +
        '<span class="st"><b>' + esc(x.name) + '</b><small>' + esc(x.date || '') + (dd ? ' · ' + dd : '') + ' · 기간 한정 · ' + fmt(x.cost) + '💎</small></span>' +
        (owned ? '<button class="off" style="background:rgba(56,249,215,.16);color:#38f9d7">보유</button>'
          : '<button data-hday="' + x.id + '">' + fmt(x.cost) + '💎</button>') + '</div>';
    }
    var cal = arena.holiday.calendar ? arena.holiday.calendar() : [];
    var calHtml = cal.length ? '<div class="ar-hcal">' + cal.map(function (x) {
      var dd = x.off === 0 ? '오늘' : (x.off > 0 ? 'D-' + x.off : 'D+' + (-x.off));
      return '<div class="ar-hcalrow' + (x.active ? ' now' : '') + '" style="--s1:' + (x.c1 || '#ffd166') + ';--s2:' + (x.c2 || '#7c8cff') + '">' +
        '<b>' + esc(x.emoji) + ' ' + esc(x.name) + (x.lunar ? ' <i>음력</i>' : '') + '</b>' +
        '<span>' + esc(x.date) + ' · ' + dd + '</span>' +
        '<small>💎 ' + fmt(x.gems) + (x.theme ? ' · ' + esc(x.theme) : '') + '</small></div>';
    }).join('') + '</div>' : '<p class="tiny">등록된 기념일이 없어요.</p>';
    el.innerHTML = '<div class="ar-shopcard" style="margin-top:10px">' +
      '<h4>📅 기념일 · 국경일 달력 (' + cal.length + '개)</h4>' +
      '<p>신정 · 설날부터 연말 카운트다운까지, 모든 기념일이 한정 캐릭터 · 스킨 · 노트 스킨을 엽니다. 오늘과 가까운 날은 금색으로 표시돼요.</p>' +
      calHtml + '</div>' +
      '<div class="ar-shopcard">' +
      '<h4>🎁 기간 한정 상점</h4><p>기념일마다 다시 열리는 한정 캐릭터 · 스킨 · 노트 스킨. 현금 결제 없이 보석으로만 구매해요.</p>' +
      '<div style="font-size:10px;color:#ffd166;font-weight:900;margin:6px 0 2px">기간 한정 캐릭터 · 1,000💎</div>' +
      groups.character.map(shopRow).join('') +
      '<div style="font-size:10px;color:#ffd166;font-weight:900;margin:10px 0 2px">기간 한정 캐릭터 스킨 · 1,500💎</div>' +
      groups.skin.map(shopRow).join('') +
      '<div style="font-size:10px;color:#ffd166;font-weight:900;margin:10px 0 2px">기간 한정 노트 스킨 · 1,500💎</div>' +
      groups.note.map(shopRow).join('') +
      '</div>' +
      '<div class="ar-shopcard"><h4>🧩 공용 기어 · 100💎</h4><p>지금 캐릭터(' + esc(c.name) + ')에 구매 · 기어 1·2칸 공용</p>' +
      arena.commonGears.map(function (g) {
        var owned = arena.owns(c.id, 'gear', g.id);
        return '<div class="ar-shopitem" style="--s1:#5ad1ff;--s2:#7c8cff"><span class="si">' + g.icon + '</span>' +
          '<span class="st"><b>' + g.name + '</b><small>' + g.desc + '</small></span>' +
          (owned ? '<button class="off" style="background:rgba(56,249,215,.16);color:#38f9d7">보유</button>'
            : '<button data-gear="' + g.id + '">100💎</button>') + '</div>';
      }).join('') + '</div>' +
      '<p class="tiny" style="text-align:center;color:#8e97b8">v8.3 확정 가격 · 캐릭터 1,000 / 스킨·노트 1,500 · 기념일 노트 스킨은 구매 즉시 장착됩니다</p>';

    $$('#arTabShop [data-hday]').forEach(function (b) {
      b.addEventListener('click', function () {
        var r = arena.holiday.buy(b.dataset.hday);
        if (r.ok) {
          toast('🎁 ' + r.item.name + ' 구매 완료!' + (r.item.kind === 'note' ? ' · 노트 스킨을 바로 장착했어요' : ''), 3600);
          try { if (window.__rhythm && window.__rhythm.syncSettingsUI) window.__rhythm.syncSettingsUI(); } catch (e) {}
        }
        else if (r.reason === 'gems') toast('💎 보석이 부족해요 · ' + fmt(r.need) + '💎 필요');
        else if (r.reason === 'owned') toast('이미 보유 중이에요');
        syncGems(); renderShop();
      });
    });
    $$('#arTabShop [data-gear]').forEach(function (b) {
      b.addEventListener('click', function () {
        var r = arena.buy('gear', c.id, b.dataset.gear);
        if (r.ok) toast('🧩 ' + fmt(r.cost) + '💎 구매 완료!');
        else if (r.reason === 'level') toast('🔒 Lv.' + r.need + ' 에 해금돼요');
        else if (r.reason === 'gems') toast('💎 보석이 부족해요 · 100💎 필요');
        syncGems(); renderShop(); renderGrow();
      });
    });
  }

  /* ======================================================================
     ROOM
     ====================================================================== */
  function renderRoom() {
    var el = $('#arTabRoom');
    if (!el) return;
    var arena = A();
    var cur = ui.room;
    if (cur) {
      el.innerHTML = '<div class="ar-code"><b>' + esc(cur.code) + '</b><button id="arCopyCode">복사</button></div>' +
        '<div class="tiny" style="text-align:center;margin:-4px 0 10px">방 코드를 친구에게 보내면 같이 플레이할 수 있어요 · 빈 자리는 AI가 채워요</div>' +
        '<div class="ar-seg" style="margin-bottom:8px"><button class="on">' + (cur.mode || '아레나') + ' · ' + (cur.size || 5) + 'v' + (cur.size || 5) + '</button></div>' +
        (cur.members || []).map(function (m, i) {
          return '<div class="ar-seat"><span class="sn">' + (m.bot ? '🤖 ' : '👤 ') + esc(m.nickname) + (m.me ? ' (나)' : '') + '</span>' +
            '<span class="tm ' + (m.team === 0 ? 'a' : 'b') + '">' + (m.team === 0 ? 'A팀' : 'B팀') + '</span>' +
            (m.bot ? '<span class="bt">AI</span>' : '') + '</div>';
        }).join('') +
        (function () {
          var filled = (cur.members || []).length, cap = (cur.size || 5) * 2, out = '';
          for (var i = filled; i < Math.min(cap, filled + 4); i++) out += '<div class="ar-seat free"><span class="sn">빈 자리</span><span class="bt">AI로 채움</span></div>';
          return out;
        })() +
        '<div class="ar-quick" style="margin-top:10px">' +
        '<button class="btn" id="arRoomBots">🤖 AI 채우기</button>' +
        '<button class="btn primary" id="arRoomStart">▶ 경기 시작</button></div>' +
        '<button class="btn ghost" id="arRoomLeave">방 나가기</button>' +
        '<p class="tiny" id="arRoomStatus" style="text-align:center;margin-top:6px;color:#8e97b8"></p>';
      $('#arCopyCode').addEventListener('click', function () {
        var txt = cur.code;
        var el = $('#arTabRoom .ar-code b');
        try {
          if (el && window.getSelection) {
            var range = document.createRange();
            range.selectNodeContents(el);
            var sel = window.getSelection();
            sel.removeAllRanges(); sel.addRange(range);
          }
        } catch (e) {}
        toast('방 코드 ' + txt + ' · 코드를 길게 눌러 복사하세요', 4000);
      });
      $('#arRoomBots').addEventListener('click', function () { roomAction('bots'); });
      $('#arRoomStart').addEventListener('click', function () { startRoomMatch(); });
      $('#arRoomLeave').addEventListener('click', function () { roomAction('leave'); });
      return;
    }
    el.innerHTML = '<div class="ar-shopcard" style="margin-top:10px"><h4>🌐 방 만들기</h4>' +
      '<p>방 코드 하나로 최대 5v5 · 빈 자리는 AI 봇이 채워요.</p>' +
      '<div class="ar-seg" id="arRoomSize">' + [1, 2, 3, 4, 5].map(function (n) { return '<button data-rsize="' + n + '" class="' + (n === arena.teamSize() ? 'on' : '') + '">' + n + 'v' + n + '</button>'; }).join('') + '</div>' +
      '<button class="btn primary" id="arRoomCreate" style="margin-top:9px">방 만들기</button></div>' +
      '<div class="ar-shopcard"><h4>🔑 코드로 참가</h4><p>친구가 보낸 6자리 코드를 넣어주세요.</p>' +
      '<input class="ar-input" id="arRoomCode" maxlength="6" placeholder="ABC123" autocomplete="off">' +
      '<button class="btn primary" id="arRoomJoin" style="margin-top:8px">참가하기</button></div>' +
      '<p class="tiny" style="text-align:center;color:#8e97b8">방은 3시간 뒤 자동으로 정리돼요 · 접속이 안 되면 AI 팀 배틀을 즐겨요</p>';
    $$('#arRoomSize button').forEach(function (b) {
      b.addEventListener('click', function () {
        ui.roomSize = +b.dataset.rsize;
        $$('#arRoomSize button').forEach(function (x) { x.classList.toggle('on', x === b); });
      });
    });
    $('#arRoomCreate').addEventListener('click', function () {
      var size = ui.roomSize || arena.teamSize();
      var m = ui.mapN || 1;
      $('#arRoomStatus') && ($('#arRoomStatus').textContent = '');
      A().room.create(size, m).then(function (r) { if (r && r.room) { enterRoom(r.room); } }).catch(function () { toast('방을 만들 수 없어요 · 네트워크를 확인해 주세요'); });
    });
    $('#arRoomJoin').addEventListener('click', function () {
      var code = ($('#arRoomCode').value || '').trim().toUpperCase();
      if (code.length < 4) { toast('방 코드를 확인해 주세요'); return; }
      A().room.join(code).then(function (r) { if (r && r.room) enterRoom(r.room); }).catch(function () { toast('방을 찾을 수 없어요 · 코드를 확인해 주세요'); });
    });
  }
  function enterRoom(room) {
    ui.room = room;
    renderRoom();
    clearInterval(ui.roomTimer);
    ui.roomTimer = setInterval(function () {
      if (!ui.room) return;
      A().room.poll(ui.room.code).then(function (r) {
        if (r && r.ok && r.room) { ui.room = r.room; if (!$('#arMatch').classList.contains('hidden')) return; renderRoom(); }
      }).catch(function () {});
    }, 2500);
  }
  function startRoomMatch() {
    if (!ui.room) return;
    var room = ui.room;
    A().room.start(room.code).then(function (r) {
      if (r && r.room) ui.room = r.room;
      startMatch({ size: room.size || 5, map: room.map || 1 });
    }).catch(function () {
      /* still playable locally with AI */
      startMatch({ size: room.size || 5, map: room.map || 1 });
    });
  }
  function roomAction(kind) {
    if (!ui.room) return;
    var code = ui.room.code;
    var p = kind === 'bots' ? A().room.bots(code) : A().room.leave(code);
    p.then(function (r) {
      if (kind === 'leave') { ui.room = null; clearInterval(ui.roomTimer); renderRoom(); return; }
      if (r && r.room) { ui.room = r.room; renderRoom(); }
    }).catch(function () { toast('요청을 처리하지 못했어요'); });
  }

  /* ======================================================================
     MATCH
     ====================================================================== */
  function startMatch(opts) {
    opts = opts || {};
    var arena = A();
    var size = opts.size || arena.teamSize();
    var mapN = opts.map || ui.mapN || arena.state().lastMap || 1;
    var st = arena.state();
    st.lastMap = mapN;
    var match = arena.match.create({ size: size, map: mapN, charId: arena.selected(), playerName: '나' });
    ui.match = match;
    ui.mapN = mapN;
    ui.levelBefore = arena.level.of(match.me.charId);
    var sub = $('#arSub');
    if (sub) sub.textContent = size + 'v' + size + ' · ' + match.map.name;
    lastHud = {};
    $('#arLobby').classList.add('hidden');
    $('#arResult').classList.add('hidden');
    $('#arMatch').classList.remove('hidden');
    $('#arFeed').innerHTML = '';
    $('#arCount').className = 'ar-count';
    resetInput();
    resize();
    arena.save();
    if (ui.room) { applyRoomRoster(match, ui.room); startNetLoop(); }
    ui.running = true;
    ui.last = 0;
    ui.paused = false;
    ui.frames = [];
    updateHud(true);
    cancelAnimationFrame(ui.raf);
    ui.raf = requestAnimationFrame(loop);
    showHint();
  }
  function showHint() {
    var el = $('#arHint');
    if (!el) return;
    el.textContent = '왼쪽 스틱 이동 · 오른쪽 드래그 조준/발사 · Space/E/Q/F';
    el.style.opacity = '1';
    setTimeout(function () { if (el) el.style.opacity = '0'; }, 5200);
  }
  function stopMatch(silent) {
    ui.running = false;
    cancelAnimationFrame(ui.raf);
    clearInterval(ui.netTimer);
    ui.netTimer = 0;
    if (!silent && ui.match && !ui.match.over) {
      /* leaving early: no rewards */
    }
    ui.match = null;
    resetInput();
  }

  function loop(ts) {
    if (!ui.running || !ui.match) return;
    if (!ui.last) ui.last = ts;
    var dt = (ts - ui.last) / 1000;
    ui.last = ts;
    if (dt > 0.12) dt = 0.12;
    var t0 = performance.now();
    if (!ui.paused) {
      applyInput();
      var acc = Math.min(dt, 0.1);
      var guard = 0;
      while (acc > 0 && guard < 6) {
        var step = Math.min(1 / 60, acc);
        A().match.step(ui.match, step);
        acc -= step; guard++;
      }
      drainEvents();
      updateHud();
      if (ui.match.over) { finishMatch(); return; }
    }
    render();
    var ft = performance.now() - t0;
    ui.frames.push(ft);
    if (ui.frames.length > 90) ui.frames.shift();
    ui.raf = requestAnimationFrame(loop);
  }

  function applyInput() {
    var m = ui.match, me = m.me;
    if (!me) return;
    var mx = 0, my = 0;
    if (input.keys['w'] || input.keys['arrowup']) my -= 1;
    if (input.keys['s'] || input.keys['arrowdown']) my += 1;
    if (input.keys['a'] || input.keys['arrowleft']) mx -= 1;
    if (input.keys['d'] || input.keys['arrowright']) mx += 1;
    if (input.stick) {
      var dx = input.stick.cx - input.stick.ox, dy = input.stick.cy - input.stick.oy;
      var d = Math.hypot(dx, dy), max = input.stick.max || 46;
      if (d > 3) { mx = dx / Math.max(d, max); my = dy / Math.max(d, max); }
      var knob = $('#arStickKnob');
      if (knob) {
        var kx = clamp(dx, -max, max), ky = clamp(dy, -max, max);
        knob.style.transform = 'translate(' + kx + 'px,' + ky + 'px)';
      }
    }
    m.input.mx = clamp(mx, -1, 1);
    m.input.my = clamp(my, -1, 1);
    var firing = input.firing || input.keys[' '] || input.keys['ㅂ'];
    var ax = 0, ay = 0, aimMode = false;
    if (input.aim) {
      ax = input.aim.cx - input.aim.ox; ay = input.aim.cy - input.aim.oy;
      if (Math.hypot(ax, ay) > 8) aimMode = true;
      firing = firing || input.aim.hold;
    }
    if (input.mouseAim) { ax = input.mouseAim.x; ay = input.mouseAim.y; aimMode = true; }
    if (!aimMode) {
      var en = nearestVisible(m, me);
      if (en) { ax = en.x - me.x; ay = en.y - me.y; aimMode = true; }
    }
    m.input.ax = ax; m.input.ay = ay; m.input.aimMode = aimMode;
    m.input.fire = !!firing;
    if (input.superQ) { m.input.super = true; input.superQ = false; } else m.input.super = false;
    if (input.gadgetQ) { m.input.gadget = true; input.gadgetQ = false; } else m.input.gadget = false;
    if (input.wonderQ) { m.input.wonder = true; input.wonderQ = false; } else m.input.wonder = false;
  }
  function nearestVisible(m, me) {
    var best = null, bd = 1e9;
    for (var i = 0; i < m.fighters.length; i++) {
      var o = m.fighters[i];
      if (!o.alive || o.team === me.team) continue;
      var d = Math.hypot(o.x - me.x, o.y - me.y);
      if (d < bd) { bd = d; best = o; }
    }
    return best && bd < 12 ? best : null;
  }
  function resetInput() {
    input.stick = null; input.aim = null; input.firing = false;
    input.keys = {}; input.mv = { x: 0, y: 0 };
    input.superQ = input.gadgetQ = input.wonderQ = false;
    var knob = $('#arStickKnob');
    if (knob) knob.style.transform = '';
  }

  function drainEvents() {
    var m = ui.match;
    if (!m) return;
    var feed = $('#arFeed');
    for (var i = 0; i < m.events.length; i++) {
      var e = m.events[i];
      if (e.type === 'ko' && feed) {
        var div = document.createElement('div');
        div.textContent = (e.team === 0 ? '🔵 ' : '🔴 ') + e.name + ' 다운!';
        feed.appendChild(div);
        setTimeout(function (d) { return function () { if (d.parentNode) d.parentNode.removeChild(d); }; }(div), 2400);
        if (e.id === m.me.id) toast('💀 다운! 3초 뒤 부활', 1600);
      }
      if (e.type === 'wonder' && e.name) toast('🌈 ' + e.name + ' U WONDERFUL!', 1800);
      if (e.type === 'star') toast((e.team === 0 ? '🔵' : '🔴') + ' ' + e.name + ' 별의 힘!', 1500);
    }
    if (feed && feed.children.length > 4) while (feed.children.length > 4) feed.removeChild(feed.firstChild);
    m.events.length = 0;
  }

  function updateHud(force) {
    var m = ui.match;
    if (!m) return;
    var sec = Math.ceil(m.time);
    var t = Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
    if (force || lastHud.time !== t) { var te = $('#arTime'); if (te) te.textContent = t; lastHud.time = t; }
    if (force || lastHud.a !== m.teamGems[0]) { var a = $('#arScoreA'); if (a) a.textContent = m.teamGems[0]; lastHud.a = m.teamGems[0]; }
    if (force || lastHud.b !== m.teamGems[1]) { var b = $('#arScoreB'); if (b) b.textContent = m.teamGems[1]; lastHud.b = m.teamGems[1]; }
    var cd = $('#arCount');
    if (cd) {
      if (m.countdown.team >= 0) {
        cd.className = 'ar-count on';
        cd.textContent = (m.countdown.team === 0 ? '🔵 우리 팀' : '🔴 상대 팀') + ' 승리까지 ' + Math.ceil(m.countdown.t) + '초';
      } else cd.className = 'ar-count';
    }
    var me = m.me;
    if (me) {
      var pips = $$('#arAmmo i');
      for (var i = 0; i < pips.length; i++) {
        var full = i < me.ammo;
        pips[i].classList.toggle('full', full);
        var bar = pips[i].querySelector('b');
        if (!full && i === me.ammo && bar) bar.style.width = Math.round(clamp(me.reloadT / me.kit.reload, 0, 1) * 100) + '%';
        else if (bar && !full) bar.style.width = '0%';
      }
      var sg = $('#arSuperG');
      if (sg) { sg.style.setProperty('--gp', me.superG.toFixed(0)); }
      var sb = $('#arSuper');
      if (sb) sb.classList.toggle('ready', me.superG >= 100);
      var wg = $('#arWonderG');
      if (wg) wg.style.setProperty('--gp', me.wonderG.toFixed(0));
      var wb = $('#arWonder');
      if (wb) wb.classList.toggle('ready', !!me.kit.wonderful && me.wonderG >= 100);
      var gb = $('#arGadget');
      var gn = $('#arGadgetN');
      if (gn) gn.textContent = me.kit.gadgetDef ? me.gadgetUses : '—';
      if (gb) gb.classList.toggle('off', !me.kit.gadgetDef || me.gadgetUses <= 0);
      if (wb) wb.classList.toggle('off', !me.kit.wonderful);
    }
  }

  /* ======================================================================
     CANVAS RENDER
     ====================================================================== */
  function resize() {
    if (!cv) return;
    var r = cv.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    cssW = Math.max(1, r.width); cssH = Math.max(1, r.height);
    cv.width = Math.round(cssW * dpr);
    cv.height = Math.round(cssH * dpr);
  }
  window.addEventListener('resize', function () { if (ui.match) resize(); });

  function render() {
    var m = ui.match;
    if (!m || !ctx) return;
    if (!cssW || !cssH) resize();
    var W = cssW, H = cssH;
    var viewH = 15.5, viewW = viewH * (W / H);
    var scale = H / viewH;
    var me = m.me;
    var camX = (me ? me.x : m.map.w / 2) - viewW / 2;
    var camY = (me ? me.y : m.map.h / 2) - viewH / 2;
    camX = clamp(camX, -0.5, Math.max(-0.5, m.map.w + 0.5 - viewW));
    camY = clamp(camY, -0.5, Math.max(-0.5, m.map.h + 0.5 - viewH));
    if (viewW >= m.map.w) camX = (m.map.w - viewW) / 2;
    if (viewH >= m.map.h) camY = (m.map.h - viewH) / 2;
    var th = m.map.theme;
    var k = scale * dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#04050c';
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.setTransform(k, 0, 0, k, -camX * k, -camY * k);

    /* ground */
    var gx = -camX, gy = -camY;
    var gg = ctx.createLinearGradient(gx, gy, gx, gy + viewH);
    gg.addColorStop(0, th.ground);
    gg.addColorStop(1, '#04060f');
    ctx.fillStyle = gg;
    ctx.fillRect(-2, -2, m.map.w + 4, m.map.h + 4);

    /* grid */
    ctx.strokeStyle = th.grid;
    ctx.lineWidth = 0.035;
    ctx.beginPath();
    for (var x = 0; x <= m.map.w; x += 2) { ctx.moveTo(x, 0); ctx.lineTo(x, m.map.h); }
    for (var y = 0; y <= m.map.h; y += 2) { ctx.moveTo(0, y); ctx.lineTo(m.map.w, y); }
    ctx.stroke();

    /* gem zone */
    var gz = m.map.gem;
    var pulse = 0.5 + 0.5 * Math.sin(m.elapsed * 2.4);
    var rg = ctx.createRadialGradient(gz.x, gz.y, 0.2, gz.x, gz.y, rad(gz.r + 0.4));
    rg.addColorStop(0, 'rgba(255,93,158,' + (0.30 + pulse * 0.18) + ')');
    rg.addColorStop(1, 'rgba(255,93,158,0)');
    ctx.fillStyle = rg;
    ctx.beginPath(); ctx.arc(gz.x, gz.y, rad(gz.r + 0.4), 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,209,102,' + (0.35 + pulse * 0.3) + ')';
    ctx.lineWidth = 0.09;
    ctx.setLineDash([0.45, 0.35]);
    ctx.beginPath(); ctx.arc(gz.x, gz.y, rad(gz.r), 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);

    /* star zones */
    m.map.star.forEach(function (s, i) {
      var stt = m.starState[i];
      ctx.strokeStyle = stt.cd > 0 ? 'rgba(150,170,255,.25)' : 'rgba(255,209,102,.75)';
      ctx.lineWidth = 0.08;
      ctx.beginPath(); ctx.arc(s.x, s.y, rad(s.r), 0, Math.PI * 2); ctx.stroke();
      if (stt.cd <= 0) {
        ctx.fillStyle = 'rgba(255,209,102,.9)';
        ctx.font = '900 1.1px sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('★', s.x, s.y + 0.05);
      }
    });

    /* speed tiles */
    m.map.speed.forEach(function (s) {
      ctx.fillStyle = 'rgba(90,209,255,.14)';
      ctx.fillRect(s.x, s.y, s.w, s.h);
      ctx.strokeStyle = 'rgba(90,209,255,.5)';
      ctx.lineWidth = 0.06;
      for (var i = 0; i < 3; i++) {
        var yy = s.y + 0.7 + i * 1.1;
        ctx.beginPath();
        ctx.moveTo(s.x + 0.3, yy); ctx.lineTo(s.x + s.w / 2, yy - 0.35); ctx.lineTo(s.x + s.w - 0.3, yy);
        ctx.stroke();
      }
    });

    /* jump pads */
    m.map.pads.forEach(function (p) {
      ctx.fillStyle = 'rgba(255,93,158,.18)';
      ctx.beginPath(); ctx.arc(p.x, p.y, 0.55, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ff8fb1'; ctx.lineWidth = 0.07;
      ctx.beginPath(); ctx.arc(p.x, p.y, 0.45, 0, Math.PI * 2); ctx.stroke();
      var a = Math.atan2(p.ty - p.y, p.tx - p.x);
      ctx.beginPath();
      ctx.moveTo(p.x + Math.cos(a) * 0.12, p.y + Math.sin(a) * 0.12);
      ctx.lineTo(p.x + Math.cos(a) * 0.34, p.y + Math.sin(a) * 0.34);
      ctx.stroke();
    });

    /* walls */
    m.map.walls.forEach(function (w) {
      ctx.fillStyle = th.wall;
      ctx.fillRect(w.x, w.y, w.w, w.h);
      ctx.fillStyle = th.wallTop;
      ctx.fillRect(w.x, w.y, w.w, Math.min(0.16, w.h * 0.3));
      ctx.strokeStyle = 'rgba(0,0,0,.45)';
      ctx.lineWidth = 0.03;
      ctx.strokeRect(w.x + 0.015, w.y + 0.015, w.w - 0.03, w.h - 0.03);
    });

    /* gems on ground */
    m.gems.forEach(function (g) {
      if (g.delay > 0) {
        ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 0.05;
        ctx.beginPath(); ctx.arc(g.x, g.y, 0.42, 0, Math.PI * 2); ctx.stroke();
        return;
      }
      var bob = Math.sin(m.elapsed * 3 + g.bob) * 0.06;
      ctx.save();
      ctx.translate(g.x, g.y + bob);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = '#ff5d9e';
      ctx.shadowColor = '#ff5d9e'; ctx.shadowBlur = 8;
      ctx.fillRect(-0.22, -0.22, 0.44, 0.44);
      ctx.fillStyle = '#ffd6e6';
      ctx.fillRect(-0.1, -0.1, 0.16, 0.16);
      ctx.restore();
    });

    /* fighters */
    var sorted = m.fighters.filter(function (f) { return f.alive; }).sort(function (a, b) { return a.y - b.y; });
    sorted.forEach(function (f) { drawFighter(m, f, scale); });

    /* projectiles */
    m.projectiles.forEach(function (p) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.fillStyle = p.color || '#8fd3ff';
      ctx.shadowColor = p.color || '#8fd3ff'; ctx.shadowBlur = 9;
      ctx.beginPath(); ctx.arc(0, 0, rad(p.r), 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 0.35;
      ctx.beginPath(); ctx.arc(-p.vx * 0.012, -p.vy * 0.012, rad(p.r * 1.9), 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    });

    /* particles */
    m.particles.forEach(function (q) {
      var a = clamp(q.life / q.max, 0, 1);
      ctx.globalAlpha = a;
      ctx.fillStyle = q.color;
      ctx.beginPath(); ctx.arc(q.x, q.y, 0.09 + a * 0.06, 0, Math.PI * 2); ctx.fill();
    });
    ctx.globalAlpha = 1;

    /* bushes over the fighters (hiding) */
    m.map.bushes.forEach(function (b) {
      var bg = ctx.createRadialGradient(b.x, b.y, rad(b.r * 0.2), b.x, b.y, rad(b.r));
      bg.addColorStop(0, th.bush);
      bg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = bg;
      ctx.globalAlpha = 0.92;
      ctx.beginPath(); ctx.arc(b.x, b.y, rad(b.r), 0, Math.PI * 2); ctx.fill();
    });
    ctx.globalAlpha = 1;

    /* super / wonder flashes */
    m.events.forEach(function (e) {
      if (e.type === 'super') {
        ctx.strokeStyle = 'rgba(255,224,102,.8)'; ctx.lineWidth = 0.12;
        ctx.beginPath(); ctx.arc(e.x, e.y, 1.6, 0, Math.PI * 2); ctx.stroke();
      }
      if (e.type === 'wonder') {
        ctx.strokeStyle = 'rgba(255,93,158,.9)'; ctx.lineWidth = 0.14;
        ctx.beginPath(); ctx.arc(e.x, e.y, 2.2, 0, Math.PI * 2); ctx.stroke();
      }
    });

    /* edge vignette */
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    var vg = ctx.createRadialGradient(cv.width / 2, cv.height / 2, Math.min(cv.width, cv.height) * 0.35,
      cv.width / 2, cv.height / 2, Math.max(cv.width, cv.height) * 0.72);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,.55)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, cv.width, cv.height);
  }

  function drawFighter(m, f, scale) {
    var c = (window.__arena.charById(f.charId) || { c1: '#7c8cff', c2: '#38f9d7' });
    var teamColor = f.team === 0 ? '#5ad1ff' : '#ff5d9e';
    var skin = window.__arena.skins.filter(function (s) { return s.id === (f.kit && f.kit.skin); })[0];
    var c1 = (skin && skin.c1) || (f.hyper > 0 ? '#ffd166' : c.c1);
    var c2 = (skin && skin.c2) || c.c2;
    var visibleEnemy = f.team === m.me.team || window.__arena.util.visible(m, m.me, f);
    if (!visibleEnemy && !f.isMe) return;

    ctx.save();
    ctx.translate(f.x, f.y);
    /* shadow */
    ctx.fillStyle = 'rgba(0,0,0,.4)';
    ctx.beginPath(); ctx.ellipse(0, 0.34, 0.42, 0.2, 0, 0, Math.PI * 2); ctx.fill();
    /* team ring */
    ctx.strokeStyle = teamColor;
    ctx.lineWidth = 0.07;
    ctx.beginPath(); ctx.arc(0, 0, 0.5, 0, Math.PI * 2); ctx.stroke();
    /* body */
    var bg = ctx.createRadialGradient(-0.12, -0.14, 0.05, 0, 0, 0.46);
    bg.addColorStop(0, '#ffffff');
    bg.addColorStop(0.28, c1);
    bg.addColorStop(1, c2);
    ctx.fillStyle = bg;
    ctx.beginPath(); ctx.arc(0, 0, 0.42, 0, Math.PI * 2); ctx.fill();
    /* role glyph */
    ctx.fillStyle = 'rgba(8,10,20,.82)';
    ctx.font = '900 0.36px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(window.__arena.roles[f.role].icon, 0, 0.02);
    /* aim pointer */
    ctx.rotate(f.aim);
    ctx.fillStyle = teamColor;
    ctx.beginPath(); ctx.moveTo(0.46, 0); ctx.lineTo(0.72, -0.12); ctx.lineTo(0.72, 0.12); ctx.closePath(); ctx.fill();
    ctx.rotate(-f.aim);
    /* hyper aura */
    if (f.hyper > 0) {
      ctx.strokeStyle = 'rgba(255,209,102,.9)'; ctx.lineWidth = 0.08;
      ctx.beginPath(); ctx.arc(0, 0, 0.62 + Math.sin(m.elapsed * 10) * 0.05, 0, Math.PI * 2); ctx.stroke();
    }
    if (f.starBuff > 0) {
      ctx.strokeStyle = 'rgba(255,209,102,.55)'; ctx.lineWidth = 0.05;
      ctx.beginPath(); ctx.arc(0, 0, 0.58, 0, Math.PI * 2); ctx.stroke();
    }
    if (f.shield > 0) {
      ctx.strokeStyle = 'rgba(140,225,255,.85)'; ctx.lineWidth = 0.06;
      ctx.beginPath(); ctx.arc(0, 0, 0.55, 0, Math.PI * 2); ctx.stroke();
    }
    /* hp bar */
    var w = 0.9, h = 0.12, hy = -0.72;
    ctx.fillStyle = 'rgba(0,0,0,.62)';
    ctx.fillRect(-w / 2 - 0.02, hy - 0.02, w + 0.04, h + 0.04);
    ctx.fillStyle = f.team === 0 ? '#5ad1ff' : '#ff5d9e';
    if (m.me && f.team !== m.me.team) ctx.fillStyle = '#ff5d9e';
    ctx.fillRect(-w / 2, hy, w * clamp(f.hp / f.maxHp, 0, 1), h);
    /* super ring */
    if (f.superG >= 100) {
      ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 0.06;
      ctx.beginPath(); ctx.arc(0, 0, 0.62, 0, Math.PI * 2); ctx.stroke();
    }
    /* gems carried */
    if (f.gems > 0) {
      ctx.fillStyle = '#ffd166';
      ctx.font = '900 0.3px sans-serif';
      ctx.fillText('💎' + f.gems, 0, -0.98);
    }
    /* name */
    ctx.fillStyle = f.isMe ? '#ffffff' : 'rgba(220,228,255,.9)';
    ctx.font = (f.isMe ? '900 ' : '700 ') + '0.26px sans-serif';
    ctx.fillText(f.isMe ? '나' : f.name, 0, f.gems > 0 ? -1.2 : -0.95);
    ctx.restore();
  }

  /* ======================================================================
     RESULT
     ====================================================================== */
  function finishMatch() {
    var m = ui.match;
    if (!m) return;
    ui.running = false;
    cancelAnimationFrame(ui.raf);
    clearInterval(ui.netTimer); ui.netTimer = 0;
    var arena = A();
    var win = m.winner === 0, draw = m.winner === -1;
    var res = arena.record({ win: win, draw: draw, kills: m.stats.kills, gems: m.stats.gems, charId: m.me.charId });
    ui.result = { match: m, res: res, win: win, draw: draw };
    if (ui.room) {
      arena.room.finish(ui.room.code, { score: m.teamGems[0], win: win }).catch(function () {});
    }
    renderResult();
    $('#arMatch').classList.add('hidden');
    $('#arLobby').classList.add('hidden');
    $('#arResult').classList.remove('hidden');
    syncGems();
  }
  function renderResult() {
    var el = $('#arResult');
    if (!el || !ui.result) return;
    var m = ui.result.match, res = ui.result.res || { xp: 0 };
    var title = ui.result.win ? 'VICTORY' : ui.result.draw ? 'DRAW' : 'DEFEAT';
    var cls = ui.result.win ? 'win' : ui.result.draw ? 'draw' : 'lose';
    var me = m.me;
    var lv = A().level.of(me.charId);
    var lvBefore = ui.levelBefore || lv;
    el.innerHTML = '<div class="ar-res">' +
      '<h2 class="' + cls + '">' + title + '</h2>' +
      '<p class="tiny" style="color:#8e97b8">' + esc(m.map.name) + ' · ' + m.size + 'v' + m.size + ' · ' + (m.why === 'gems' ? '보석 10개 수성' : '시간 종료') + '</p>' +
      '<div class="sc"><span class="a">' + m.teamGems[0] + '</span> : <span class="b">' + m.teamGems[1] + '</span></div>' +
      '<div class="ar-res-grid">' +
      '<div><b>' + m.stats.kills + '</b><small>KO</small></div>' +
      '<div><b>' + m.stats.gems + '</b><small>보석</small></div>' +
      '<div><b>' + me.dealt.toFixed(0) + '</b><small>피해량</small></div>' +
      '</div>' +
      '<div class="ar-xpbig">+' + res.xp + ' XP ' + (res.firstWin ? '· 오늘 첫 승리 +120' : '') + '</div>' +
      (res.level && res.level.up > 0 ? '<div class="ar-lvup">🎉 Lv.' + res.level.level + ' 달성!</div>' : '') +
      (lv < 11 ? '<p class="tiny" style="color:#9fb7ff">🌱 레벨업은 성장 탭에서 · 다음 Lv.' + (lv + 1) + ' 준비물 XP ' + fmt(A().level.info(me.charId).needXp) + ' + ' + fmt(A().level.cost(lv)) + '💎</p>' : '') +
      (res.gemsReward ? '<p class="tiny" style="color:#ffd166">승리 보상 💎 +' + res.gemsReward + '</p>' : '') +
      '<p class="tiny" style="color:#8e97b8;margin-top:8px">' + esc(A().charById(me.charId).name) + ' · Lv.' + lvBefore + ' → Lv.' + lv + '</p>' +
      '<button class="btn primary" id="arAgain" style="margin-top:14px">⚔️ 다시 도전</button>' +
      '<button class="btn" id="arToLobby">로비로</button>' +
      '</div>';
    $('#arAgain').addEventListener('click', function () { startMatch(); });
    $('#arToLobby').addEventListener('click', function () {
      ui.match = null; ui.result = null;
      $('#arResult').classList.add('hidden');
      showTab('play');
      renderChars(); renderCard(); renderGrow(); renderShop(); syncGems();
    });
  }

  /* ======================================================================
     ROOM NETWORK LOOP (best-effort snapshot sync)
     ====================================================================== */
  /* put the room's real members on the pitch: each member replaces one local
     bot of the same team, so other devices' players show up by name. */
  function applyRoomRoster(match, room) {
    var members = (room.members || []).filter(function (m) { return !m.me; });
    [0, 1].forEach(function (team) {
      var slots = match.fighters.filter(function (f) { return !f.isMe && f.team === team; });
      var list = members.filter(function (m) { return (m.team | 0) === team; });
      list.forEach(function (m, i) {
        var f = slots[i];
        if (!f) return;
        f.name = String(m.nickname || f.name).slice(0, 12);
        if (m.char) {
          var kit = A().kit(m.char);
          f.charId = m.char; f.kit = kit; f.role = kit.role;
          f.maxHp = kit.hp; f.hp = kit.hp; f.ammo = 3;
        }
        f.net = true;
      });
    });
  }

  function startNetLoop() {
    if (!ui.room) return;
    clearInterval(ui.netTimer);
    var lastHp = {};
    ui.netTimer = setInterval(function () {
      var m = ui.match;
      if (!m || m.over || !ui.room) return;
      var me = m.me;
      var hits = [];
      m.fighters.forEach(function (f) {
        if (!f.net || f.isMe) return;
        var prev = lastHp[f.name];
        if (prev != null && f.hp < prev - 0.5) hits.push({ target: f.name, damage: prev - f.hp });
        lastHp[f.name] = f.hp;
      });
      A().room.tick(ui.room.code, {
        name: '나', team: me.team, charId: me.charId,
        x: +me.x.toFixed(2), y: +me.y.toFixed(2), hp: Math.round(me.hp), gems: me.gems, alive: me.alive,
        score: m.teamGems[me.team], hits: hits.slice(0, 3)
      }).then(function (r) {
        if (!r || !r.ok) return;
        (r.others || []).forEach(function (o) {
          var f = m.fighters.filter(function (x) { return !x.isMe && x.name === o.name; })[0];
          if (!f) return;
          if (typeof o.x === 'number') { f.netX = o.x; f.netY = o.y; }
          if (typeof o.hp === 'number' && o.hp < f.hp - 1) f.hp = o.hp;
          if (!o.alive && f.alive) window.__arena.util.kill(m, f, me);
        });
        (r.hits || []).forEach(function (h) {
          if (h.target === '나' || h.target === me.name) window.__arena.util.applyDamage(m, me, h.damage || 0, null);
        });
      }).catch(function () {});
    }, 400);
  }

  /* ======================================================================
     INPUT WIRING
     ====================================================================== */
  function wire() {
    $('#arBack').addEventListener('click', function () {
      if (ui.running) { pauseMatch(); return; }
      close();
    });
    $$('#arTabs button').forEach(function (b) {
      b.addEventListener('click', function () { showTab(b.dataset.artab); });
    });
    $('#arStart').addEventListener('click', function () { startMatch(); });
    $('#arQuickGrow').addEventListener('click', function () { showTab('grow'); renderGrow(); });
    $('#arQuickShop').addEventListener('click', function () { showTab('shop'); renderShop(); });
    $('#arMapBtn').addEventListener('click', openMapModal);
    $('#arMapClose').addEventListener('click', function () { $('#arMapModal').classList.remove('show'); });
    $('#arMapRandom').addEventListener('click', function () {
      ui.mapN = A().maps.random();
      renderMapBtn(); renderHero();
      var cells = $$('#arMGrid .ar-mcell');
      cells.forEach(function (c) { c.classList.toggle('on', +c.dataset.map === ui.mapN); });
    });
    $('#arMapModal').addEventListener('click', function (e) { if (e.target.id === 'arMapModal') $('#arMapModal').classList.remove('show'); });

    $('#arPause').addEventListener('click', pauseMatch);
    $('#arResume').addEventListener('click', resumeMatch);
    $('#arQuit').addEventListener('click', function () {
      $('#arPauseModal').classList.remove('show');
      ui.paused = false;
      quitMatch();
    });

    /* action buttons */
    $$('.ar-btn').forEach(function (b) {
      b.addEventListener('pointerdown', function (e) {
        e.preventDefault(); e.stopPropagation();
        var act = b.dataset.act;
        if (act === 'fire') { input.firing = true; }
        if (act === 'super') input.superQ = true;
        if (act === 'gadget') input.gadgetQ = true;
        if (act === 'wonder') input.wonderQ = true;
      });
      b.addEventListener('pointerup', function (e) { e.stopPropagation(); if (b.dataset.act === 'fire') input.firing = false; });
      b.addEventListener('pointercancel', function () { input.firing = false; });
    });

    /* pointer controls on the canvas */
    cv.addEventListener('pointerdown', function (e) {
      if (!ui.running || ui.paused) return;
      e.preventDefault();
      var r = cv.getBoundingClientRect();
      var x = e.clientX - r.left, y = e.clientY - r.top;
      if (x < r.width * 0.46) {
        input.stick = { id: e.pointerId, ox: x, oy: y, cx: x, cy: y, max: Math.min(60, r.width * 0.16 + 20) };
        var st = $('#arStick');
        if (st) { st.style.left = (x - 59) + 'px'; st.style.bottom = 'auto'; st.style.top = (y - 59) + 'px'; st.style.opacity = '1'; }
      } else {
        input.aim = { id: e.pointerId, ox: x, oy: y, cx: x, cy: y, hold: false, at: performance.now() };
      }
    });
    window.addEventListener('pointermove', function (e) {
      if (!ui.running || ui.paused) return;
      if (input.stick && input.stick.id === e.pointerId) {
        var r = cv.getBoundingClientRect();
        input.stick.cx = e.clientX - r.left; input.stick.cy = e.clientY - r.top;
      }
      if (input.aim && input.aim.id === e.pointerId) {
        var r2 = cv.getBoundingClientRect();
        var cx = e.clientX - r2.left, cy = e.clientY - r2.top;
        input.aim.cx = cx; input.aim.cy = cy;
        if (Math.hypot(cx - input.aim.ox, cy - input.aim.oy) > 8) input.aim.hold = true;
      }
    });
    window.addEventListener('pointerup', function (e) {
      if (input.stick && input.stick.id === e.pointerId) {
        input.stick = null;
        var st = $('#arStick');
        if (st) { st.style.opacity = '.55'; st.style.left = '18px'; st.style.top = 'auto'; st.style.bottom = 'calc(env(safe-area-inset-bottom,0px) + 20px)'; }
        var knob = $('#arStickKnob'); if (knob) knob.style.transform = '';
      }
      if (input.aim && input.aim.id === e.pointerId) {
        /* a quick tap fires too (auto-aim at the nearest enemy) */
        if (performance.now() - (input.aim.at || 0) < 220 && !input.aim.hold) {
          var m = ui.match;
          if (m && m.me) {
            var en = nearestVisible(m, m.me);
            if (en) m.input.ax = en.x - m.me.x, m.input.ay = en.y - m.me.y, m.input.aimMode = true;
            input.firing = true;
            setTimeout(function () { input.firing = false; }, 120);
          }
        }
        input.aim = null;
      }
    });
    window.addEventListener('pointercancel', function () { input.stick = null; input.aim = null; input.firing = false; });

    document.addEventListener('keydown', function (e) {
      if (!ui.running || ui.paused) return;
      var k = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].indexOf(k) >= 0) e.preventDefault();
      input.keys[k] = true;
      if (k === 'e') input.superQ = true;
      if (k === 'q') input.gadgetQ = true;
      if (k === 'f') input.wonderQ = true;
    });
    document.addEventListener('keyup', function (e) {
      input.keys[e.key.toLowerCase()] = false;
    });
    cv.addEventListener('mousemove', function (e) {
      if (!ui.running || ui.paused || !ui.match || !ui.match.me) return;
      var r = cv.getBoundingClientRect();
      var me = ui.match.me;
      var scale = cssH / 15.5;
      var camX = clamp(me.x - (15.5 * (cssW / cssH)) / 2, -0.5, Math.max(-0.5, ui.match.map.w + 0.5 - 15.5 * (cssW / cssH)));
      var camY = clamp(me.y - 15.5 / 2, -0.5, Math.max(-0.5, ui.match.map.h + 0.5 - 15.5));
      input.mouseAim = { x: (e.clientX - r.left) / scale + camX - me.x, y: (e.clientY - r.top) / scale + camY - me.y };
    });
  }

  function pauseMatch() {
    if (!ui.match) return;
    ui.paused = true;
    var info = $('#arPauseInfo');
    if (info && ui.match) info.textContent = ui.match.map.name + ' · ' + ui.match.size + 'v' + ui.match.size + ' · ' + Math.ceil(ui.match.time) + '초 남음';
    $('#arPauseModal').classList.add('show');
  }
  function resumeMatch() {
    ui.paused = false;
    ui.last = 0;
    $('#arPauseModal').classList.remove('show');
  }
  function quitMatch() {
    ui.running = false;
    cancelAnimationFrame(ui.raf);
    clearInterval(ui.netTimer); ui.netTimer = 0;
    ui.match = null; ui.result = null; ui.paused = false;
    resetInput();
    $('#arMatch').classList.add('hidden');
    $('#arResult').classList.add('hidden');
    showTab('play');
    renderChars(); renderCard();
  }

  /* ======================================================================
     BOOT
     ====================================================================== */
  function boot() {
    if (!window.__arena || !window.__v7 || !window.__rhythm || !window.__rhythm.progress) { setTimeout(boot, 220); return; }
    if (document.getElementById('scrArena')) return;
    build();
    injectHome();
    var st = window.__arena.state();
    if (st && st.lastMap) ui.mapN = st.lastMap; else ui.mapN = 1;
    ui.size = window.__arena.teamSize();
    renderMapBtn(); renderHero();
  }

  window.__arena_ui = {
    open: open, close: close, showTab: showTab,
    start: startMatch, quit: quitMatch, pause: pauseMatch, resume: resumeMatch,
    match: function () { return ui.match; },
    running: function () { return ui.running; },
    frames: function () {
      var f = ui.frames.slice().sort(function (a, b) { return a - b; });
      if (!f.length) return { n: 0 };
      var sum = f.reduce(function (a, b) { return a + b; }, 0);
      return { n: f.length, avg: sum / f.length, p50: f[Math.floor(f.length * 0.5)], p95: f[Math.floor(f.length * 0.95)], max: f[f.length - 1] };
    },
    result: function () { return ui.result; },
    refresh: function () { renderChars(); renderCard(); renderGrow(); renderShop(); syncGems(); },
    state: ui
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 260); });
  else setTimeout(boot, 260);
  var tries = 0;
  var timer = setInterval(function () { tries++; boot(); if (document.getElementById('scrArena') || tries > 120) clearInterval(timer); }, 260);
})();
