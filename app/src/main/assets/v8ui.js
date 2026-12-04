/* =========================================================================
   Uvimmuwan beat · v8.1 screens
   Home tiles, season pass, boss towers, the 7-tier gacha screen + 등급표,
   wave schedule, the v8 roster (secret character included) and the
   Saturday maintenance banner.
   ========================================================================= */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function V8() { return window.__v8; }
  function V7() { return window.__v7; }
  function api() { return window.__rhythm; }
  var fmt = function (n) { return V8() ? V8().fmt(n) : String(n); };
  var esc = function (s) { return V8() ? V8().esc(s) : String(s); };

  var state = { towerKind: 'normal', towerFloor: 1, gachaTab: 'char', ratesFor: 'note' };
  var maintTimer = 0;

  /* ======================================================================
     screens
     ====================================================================== */
  var SCREEN = { season: 'scrSeason', tower: 'scrTower', gacha: 'scrGacha', music: 'scrMusic', roster: null };
  function show(name) {
    $$('#app > .screen').forEach(function (el) { el.classList.remove('is-active'); });
    var id = SCREEN[name];
    if (id) {
      var el = document.getElementById(id);
      if (el) el.classList.add('is-active');
      if (name === 'season') renderSeason();
      if (name === 'tower') renderTower();
      if (name === 'gacha') renderGacha();
    } else {
      var home = document.getElementById('scrHome');
      if (home) home.classList.add('is-active');
      updateBanner();
    }
    window.scrollTo(0, 0);
    var body = document.querySelector('#' + (id || 'scrHome'));
    if (body) body.scrollTop = 0;
  }

  /* ======================================================================
     home tiles + maintenance banner
     ====================================================================== */
  function tile(id, em, title, sub) {
    return '<button class="tile v8tile" id="' + id + '" type="button"><em>' + em + '</em><span>' + title + '</span><i>' + sub + '</i></button>';
  }
  function injectHome() {
    var home = $('#scrHome .home');
    if (!home || $('#v8HomeSect')) return;
    var sect = document.createElement('div');
    sect.id = 'v8HomeSect';
    sect.innerHTML = '<div class="sect">v8.2 · 아레나 · 시즌 · 타워 · 음악 <b id="v8HomeSeasonTag">SEASON</b></div>' +
      '<div class="tiles">' +
        tile('btnV8Season', '🏅', '시즌 패스', 'Lv.1–100') +
        tile('btnV8Tower', '👑', '보스 타워', '150층 × 11') +
        tile('btnV8Music', '🎵', '음악 감상실', '악보·다운로드') +
        tile('btnV8Gacha', '🎰', '뽑기', '7등급') +
        tile('btnV8Waves', '🌊', '웨이브 일정', '4주·5주') +
        tile('btnV8Roster', '🌌', '캐릭터 도감', '유뷤무환') +
      '</div>';
    var anchor = home.querySelector('.sect');
    var playBtn = document.getElementById('btnGoSelect');
    var playRow = playBtn && playBtn.closest ? playBtn.closest('.tiles') : null;
    if (playRow && playRow.parentNode) playRow.parentNode.insertBefore(sect, playRow.nextSibling);
    else if (anchor && anchor.nextSibling) home.insertBefore(sect, anchor.nextSibling);
    else home.appendChild(sect);
    $('#btnV8Season').addEventListener('click', function () { show('season'); });
    $('#btnV8Tower').addEventListener('click', function () { show('tower'); });
    $('#btnV8Music').addEventListener('click', function () { window.__v8sheet.open(); });
    $('#btnV8Gacha').addEventListener('click', function () { show('gacha'); });
    $('#btnV8Waves').addEventListener('click', function () { openWaves(); });
    $('#btnV8Roster').addEventListener('click', function () { openRoster(); });
  }
  function ensureBanner() {
    var home = $('#scrHome .home');
    if (!home || $('#v8MaintBanner')) return;
    var b = document.createElement('div');
    b.id = 'v8MaintBanner';
    b.className = 'v8-banner';
    b.hidden = true;
    b.innerHTML = '<span class="v8-bn-ico">🛠</span><span class="v8-bn-txt"><b>정기 점검</b><small id="v8BnSub"></small></span><b id="v8BnClock" class="v8-bn-clock"></b>';
    home.insertBefore(b, home.firstChild);
  }
  function updateBanner() {
    ensureBanner();
    var b = $('#v8MaintBanner');
    if (!b || !V8()) return;
    var m = V8().maintenance.at();
    var st = V8().s8();
    var showBanner = !m.bypass && (m.msToNext < 3 * 86400000 || m.open);
    b.hidden = !showBanner;
    b.classList.toggle('open', m.open && !m.bypass);
    var sub = $('#v8BnSub');
    if (sub) {
      sub.textContent = m.open
        ? '점검이 진행 중이에요 · ' + Math.ceil(m.msLeft / 60000) + '분 뒤 종료 (매 3주 토요일 14:00–14:30 KST)'
        : '다음 점검 ' + m.kst + ' (' + m.weekday + ') · 3주마다 14:00–14:30 KST';
    }
    var clock = $('#v8BnClock');
    if (clock) clock.textContent = m.open ? '진행 중' : countdown(m.msToNext);
    var veil = $('#v8MaintVeil');
    if (m.open && !m.bypass && st) {
      if (!veil) veil = injectMaintVeil();
      if (veil) {
        veil.hidden = false;
        var mv = $('#v8MvClock');
        if (mv) mv.textContent = countdown(m.msLeft);
      }
    } else if (veil) veil.hidden = true;
  }
  function countdown(ms) {
    var s = Math.floor(ms / 1000);
    var d = Math.floor(s / 86400); s %= 86400;
    var h = Math.floor(s / 3600); s %= 3600;
    var mi = Math.floor(s / 60); s %= 60;
    return d > 0 ? (d + '일 ' + h + '시간') : (String(h).padStart(2, '0') + ':' + String(mi).padStart(2, '0') + ':' + String(s).padStart(2, '0'));
  }
  function injectMaintVeil() {
    var v = document.createElement('div');
    v.id = 'v8MaintVeil';
    v.className = 'v8-maint-veil';
    v.hidden = true;
    v.innerHTML = '<div class="v8mv-card"><div class="v8mv-ico">🛠</div><h2>정기 점검 중</h2>' +
      '<p>매 3주 토요일 14:00–14:30(KST)에는 서버 정기 점검이 진행됩니다.</p>' +
      '<b id="v8MvClock">00:00</b><small>남은 시간</small>' +
      '<div class="v8mv-note">점검 중에도 저장된 기록·보석은 그대로예요.</div></div>';
    document.body.appendChild(v);
    return v;
  }

  /* ======================================================================
     SEASON PASS screen
     ====================================================================== */
  function injectSeason() {
    if ($('#scrSeason')) return;
    var s = document.createElement('section');
    s.id = 'scrSeason';
    s.className = 'screen v8screen';
    s.innerHTML =
      '<div class="res-top"><button class="icon v8back" data-back="1" aria-label="홈">←</button>' +
      '<div><h2>🏅 시즌 패스</h2><p id="v8SeasonMeta">4개월 랭킹 시즌 · Lv.1–100</p></div>' +
      '<span class="gem">💎 <b id="v8SeasonGems">0</b></span></div>' +
      '<div class="v8s-body">' +
        '<div class="v8s-hero">' +
          '<div class="v8s-level"><small>SEASON LV</small><b id="v8sLevel">1</b><i>/ 100</i></div>' +
          '<div class="v8s-heroin"><b id="v8sSeasonKey">2026-S3</b>' +
            '<div class="v8s-xpbar"><i id="v8sXpFill"></i></div>' +
            '<small id="v8sXpText">0 / 100 XP</small>' +
            '<small id="v8sDays">남은 기간 0일</small></div>' +
        '</div>' +
        '<div class="v8s-member" id="v8sMemberCard">' +
          '<div><b>💠 특수 회원권</b><small id="v8sMemberSub">시즌당 1회 · 3,000💎 · 스페셜 트랙 개방</small></div>' +
          '<button id="v8sMemberBuy" class="btn primary" type="button">3,000💎 구매</button>' +
        '</div>' +
        '<div class="v8s-tracks">' +
          '<div class="v8s-trackhead"><span>LV · FREE</span><span>SPECIAL TRACK</span></div>' +
          '<div class="v8s-grid" id="v8sGrid"></div>' +
        '</div>' +
        '<h4>시즌 미션 · XP</h4><div id="v8sQuests"></div>' +
        '<div class="v8s-note">특수 회원권은 이번 시즌에 한 번만 살 수 있어요. 시즌이 바뀌면 새 시즌 캐릭터·스킨으로 교체됩니다.</div>' +
      '</div>';
    var host = document.getElementById('app'), toast = document.getElementById('toast');
    if (host && toast) host.insertBefore(s, toast); else if (host) host.appendChild(s);
    $$('#scrSeason .v8back, #scrSeason [data-back]').forEach(function (b) {
      b.addEventListener('click', function () { show('home'); });
    });
    $('#v8sMemberBuy').addEventListener('click', function () { buyMember(); });
  }
  function renderSeason() {
    if (!V8() || !$('#scrSeason')) return;
    var sp = V8().season.progress();
    if (!sp) return;
    var p = api().progress;
    $('#v8SeasonGems').textContent = fmt(p.gems || 0);
    $('#v8sLevel').textContent = sp.level;
    $('#v8sSeasonKey').textContent = sp.key;
    $('#v8sXpFill').style.width = Math.min(100, (sp.into / sp.need) * 100) + '%';
    $('#v8sXpText').textContent = sp.into + ' / ' + sp.need + ' XP · 총 ' + fmt(sp.xp) + ' XP';
    $('#v8sDays').textContent = '남은 기간 ' + sp.daysLeft + '일';
    $('#v8SeasonMeta').textContent = sp.key + ' · ' + sp.char.name + ' 시즌 · Lv.1–100';
    var sub = $('#v8sMemberSub'), btn = $('#v8sMemberBuy');
    if (sp.member) {
      sub.textContent = '구매 완료 · ' + sp.key + ' 시즌 스페셜 트랙 개방';
      btn.textContent = '구매 완료 ✓';
      btn.disabled = true;
      btn.classList.add('done');
    } else {
      sub.textContent = '시즌당 1회 · 3,000💎 · 스페셜 트랙 개방';
      btn.textContent = '3,000💎 구매';
      btn.disabled = (p.gems || 0) < 3000;
      btn.classList.remove('done');
    }
    var freeR = V8().season.rewards(null, 'free');
    var specR = V8().season.rewards(null, 'special');
    var claimedF = (V8().s8().season.claimed || {}).free || {};
    var claimedS = (V8().s8().season.claimed || {}).special || {};
    var html = '';
    for (var lv = 1; lv <= 100; lv++) {
      var fr = freeR[lv - 1].reward, sr = specR[lv - 1].reward;
      var reached = sp.level >= lv;
      html += '<div class="v8s-cell' + (reached ? ' reached' : '') + (sp.level === lv ? ' now' : '') + '">' +
        '<b class="v8s-lv">' + lv + '</b>' +
        '<button type="button" class="v8s-r free' + (claimedF[lv] ? ' got' : '') + '" data-lv="' + lv + '" data-track="free" title="' + esc(fr.label) + '">' +
          '<i>' + rewardIcon(fr) + '</i><span>' + (claimedF[lv] ? '받음' : reached ? '받기' : '🔒') + '</span></button>' +
        '<button type="button" class="v8s-r spec' + (claimedS[lv] ? ' got' : '') + (sp.member ? '' : ' locked') + '" data-lv="' + lv + '" data-track="special" title="' + esc(sr.label) + '">' +
          '<i>' + rewardIcon(sr) + '</i><span>' + (claimedS[lv] ? '받음' : (!sp.member ? '💠' : reached ? '받기' : '🔒')) + '</span></button>' +
        '</div>';
    }
    var grid = $('#v8sGrid');
    grid.innerHTML = html;
    $$('#v8sGrid .v8s-r').forEach(function (b) {
      b.addEventListener('click', function () {
        var r = V8().season.claim(+b.dataset.lv, b.dataset.track);
        if (!r.ok) {
          if (r.reason === 'member-only') V8().toast('특수 회원권이 있어야 받을 수 있어요 (상점 · 3,000💎)');
          else if (r.reason === 'locked') V8().toast('Lv.' + b.dataset.lv + '에 도달하면 받을 수 있어요');
          else if (r.reason === 'already-claimed') V8().toast('이미 받았어요');
          return;
        }
        V8().toast('🎁 ' + r.reward.label + ' 획득!');
        renderSeason();
      });
    });
    var qs = V8().season.quests;
    var st = V8().s8();
    $('#v8sQuests').innerHTML = qs.map(function (q) {
      var at = Math.min(q.need, q.get(st.stats || {}));
      var done = at >= q.need;
      var claimed = !!st.quests[q.id];
      return '<div class="v8s-quest' + (claimed ? ' got' : '') + '"><div><b>' + esc(q.name) + '</b><small>' + at + ' / ' + q.need + ' · +' + q.xp + ' XP</small>' +
        '<div class="v8s-qbar"><i style="width:' + Math.round((at / q.need) * 100) + '%"></i></div></div>' +
        '<button type="button" data-quest="' + q.id + '" class="' + (done && !claimed ? 'on' : '') + '"' + (done && !claimed ? '' : ' disabled') + '>' + (claimed ? '완료' : '받기') + '</button></div>';
    }).join('');
    $$('#v8sQuests [data-quest]').forEach(function (b) {
      b.addEventListener('click', function () {
        var r = V8().season.claimQuest(b.dataset.quest);
        if (!r.ok) { V8().toast('아직 미션이 완료되지 않았어요'); return; }
        V8().toast('🎯 시즌 미션 완료! +' + r.xp + ' XP');
        renderSeason();
      });
    });
  }
  function rewardIcon(r) {
    if (!r) return '·';
    return { gems: '💎', item: '⚡', char: '🎴', skin: '👗', noteskin: '🎨', title: '🏷', xp: '✨' }[r.kind] || '🎁';
  }
  function buyMember() {
    var r = V8().season.buyMembership();
    if (!r.ok) {
      if (r.reason === 'already-member') V8().toast('이번 시즌 특수 회원권은 이미 구매했어요 (시즌당 1회)');
      else if (r.reason === 'gems') V8().toast('보석이 부족해요 · 3,000💎 필요 (보유 ' + fmt(r.gems) + ')');
      return;
    }
    V8().toast('💠 특수 회원권 구매 완료! ' + V8().season.info().char.name + ' 시즌 캐릭터가 열렸어요', 5000);
    renderSeason();
    renderRoster();
  }

  /* ======================================================================
     TOWER screen
     ====================================================================== */
  function injectTower() {
    if ($('#scrTower')) return;
    var s = document.createElement('section');
    s.id = 'scrTower';
    s.className = 'screen v8screen';
    s.innerHTML =
      '<div class="res-top"><button class="icon v8back" data-back="1" aria-label="홈">←</button>' +
      '<div><h2>👑 보스 타워</h2><p id="v8TowerMeta">150층 × 11스테이지 · 층마다 칭호</p></div>' +
      '<span class="gem">💎 <b id="v8TowerGems">0</b></span></div>' +
      '<div class="v8t-body">' +
        '<div class="v8t-tabs"><button data-kind="normal" class="on">👑 일반 타워</button><button data-kind="skin">👗 스킨 타워</button></div>' +
        '<div class="v8t-summary" id="v8tSummary"></div>' +
        '<div class="v8t-floors" id="v8tFloors"></div>' +
        '<div class="v8t-detail" id="v8tDetail"></div>' +
        '<div class="v8t-secret" id="v8tSecret"></div>' +
      '</div>';
    var host = document.getElementById('app'), toast = document.getElementById('toast');
    if (host && toast) host.insertBefore(s, toast); else if (host) host.appendChild(s);
    $$('#scrTower [data-back]').forEach(function (b) { b.addEventListener('click', function () { show('home'); }); });
    $$('#scrTower .v8t-tabs button').forEach(function (b) {
      b.addEventListener('click', function () {
        state.towerKind = b.dataset.kind;
        state.towerFloor = 1;
        $$('#scrTower .v8t-tabs button').forEach(function (x) { x.classList.toggle('on', x === b); });
        renderTower();
      });
    });
  }
  function renderTower() {
    if (!V8() || !$('#scrTower')) return;
    var kind = state.towerKind;
    $('#v8TowerGems').textContent = fmt(api().progress.gems || 0);
    var cleared = 0;
    for (var f = 1; f <= 150; f++) if (V8().tower.floorCleared(kind, f)) cleared = f;
    $('#v8TowerMeta').textContent = (kind === 'skin' ? '스킨 타워 · OVER-CRAZY' : '일반 타워 · 150층 × 11') + ' · 최고 ' + cleared + 'F';
    $('#v8tSummary').innerHTML =
      '<div><small>최고 층</small><b>' + cleared + 'F</b></div>' +
      '<div><small>층 칭호</small><b>' + (Object.keys(V8().s8().titles).filter(function (k) { return k.indexOf('tower_') === 0; }).length) + ' / 300</b></div>' +
      '<div><small>모드</small><b>' + (kind === 'skin' ? 'OVER-CRAZY' : 'CRAZY') + '</b></div>' +
      '<div><small>150F 비밀</small><b>' + (kind === 'skin' ? (V8().secret.state().skinUnlocked ? '해금 ✦' : '🔒') : (V8().secret.state().unlocked ? '해금 ✦' : '🔒')) + '</b></div>';
    var html = '';
    for (var i = 1; i <= 150; i++) {
      var fl = V8().tower.floorCleared(kind, i);
      var un = V8().tower.unlocked(kind, i, 1);
      html += '<button type="button" class="v8t-floor' + (fl ? ' cleared' : un ? ' open' : ' locked') + (state.towerFloor === i ? ' sel' : '') + '" data-floor="' + i + '">' +
        '<b>' + i + 'F</b><small>' + (fl ? '✦' : un ? '▶' : '🔒') + '</small></button>';
    }
    $('#v8tFloors').innerHTML = html;
    $$('#v8tFloors .v8t-floor').forEach(function (b) {
      b.addEventListener('click', function () {
        state.towerFloor = +b.dataset.floor;
        renderTower();
        var d = $('#v8tDetail');
        if (d) d.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
    });
    renderTowerDetail();
    renderTowerSecret();
  }
  function renderTowerDetail() {
    var kind = state.towerKind, floor = state.towerFloor;
    var box = $('#v8tDetail');
    if (!box) return;
    var html = '<div class="v8t-dhead"><b>' + floor + 'F</b><small>' + V8().tower.difficulty(kind, floor, 1) + (kind === 'skin' ? ' · 스킨 보스' : '') + '</small></div>';
    for (var s = 1; s <= 11; s++) {
      var def = V8().tower.def(kind, floor, s);
      var cl = V8().tower.cleared(kind, floor, s);
      var un = V8().tower.unlocked(kind, floor, s);
      html += '<div class="v8t-stage' + (cl ? ' cleared' : un ? '' : ' locked') + '">' +
        '<span class="v8t-sno">' + s + '</span>' +
        '<span class="v8t-sinfo"><b>' + esc(def.name) + '</b><small>' + esc(def.difficulty) + ' · 콜 ' + def.call + ' · HP ' + Math.round(def.hp * 100) + '%</small></span>' +
        '<button type="button" data-stage="' + s + '"' + (un ? '' : ' disabled') + '>' + (cl ? '재도전' : un ? '도전' : '🔒') + '</button></div>';
    }
    box.innerHTML = html;
    $$('#v8tDetail [data-stage]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (b.disabled) return;
        var r = V8().tower.start(kind, floor, +b.dataset.stage);
        if (!r.ok) { V8().toast(r.reason === 'locked' ? '이전 스테이지를 먼저 클리어해야 해요' : '지금은 시작할 수 없어요'); return; }
        show('game');
      });
    });
  }
  function renderTowerSecret() {
    var box = $('#v8tSecret');
    if (!box) return;
    var sec = V8().secret.state();
    var v = V7().p7();
    var lv = (v.levels && v.levels.ubimuhwan) || 1;
    box.innerHTML =
      '<div class="v8t-sec-head"><span class="v8t-sec-art">🌌</span><div><b>비밀 캐릭터 · 유뷤무환</b>' +
      '<small>' + (sec.unlocked ? '해금 완료 · 히든 티어' : '노말 타워 150F STAGE 11 클리어로 해금') + '</small></div>' +
      '<span class="v8t-sec-badge">' + (sec.unlocked ? 'HIDDEN' : '🔒') + '</span></div>' +
      '<div class="v8t-sec-rows">' +
        '<div><small>스페셜 스킨</small><b>' + (sec.skinUnlocked ? '해금 ✦' : '스킨 타워 150F') + '</b></div>' +
        '<div><small>히든 노트</small><b>' + (sec.ownsNoteSkin ? '보유' : '미보유') + '</b></div>' +
        '<div><small>히든 칭호</small><b>' + (sec.titleOwned ? sec.title.name : '미보유') + '</b></div>' +
        '<div><small>각성</small><b>' + sec.awaken + ' / 5</b></div>' +
      '</div>' +
      '<div class="v8t-sec-actions">' +
        '<button type="button" id="v8SecUp" ' + (sec.unlocked ? '' : 'disabled') + '>레벨 업 (' + lv + '/10)</button>' +
        '<button type="button" id="v8SecAwaken" class="primary" ' + (sec.unlocked && sec.awaken < 5 ? '' : 'disabled') + '>각성 (' + sec.awaken + '/5)</button>' +
        '<button type="button" id="v8SecEquip" ' + (sec.unlocked ? '' : 'disabled') + '>유뷤무환 장착</button>' +
      '</div>';
    var up = $('#v8SecUp'); if (up) up.addEventListener('click', function () {
      var r = V8().secret.upgrade('ubimuhwan');
      if (!r.ok) V8().toast(r.reason === 'tokens' ? '각성 토큰이 부족해요 · 필요 ' + r.need : '이미 최고 레벨이에요');
      else V8().toast('유뷤무환 Lv.' + r.level);
      renderTower();
    });
    var aw = $('#v8SecAwaken'); if (aw) aw.addEventListener('click', function () {
      var r = V8().secret.awaken();
      if (!r.ok) V8().toast(r.reason === 'tokens' ? '각성 토큰이 부족해요 (100개)' : r.reason === 'level' ? '먼저 Lv.10을 달성해 주세요' : '더는 각성할 수 없어요');
      else V8().toast('✦ 유뷤무환 ' + r.awaken + '각성!');
      renderTower();
    });
    var eq = $('#v8SecEquip'); if (eq) eq.addEventListener('click', function () {
      var p = V7().p7(); p.charEq = 'ubimuhwan'; V8().save();
      V8().toast('🌌 유뷤무환 장착! 히든 노트 스킨도 함께 적용돼요');
      api().progress.noteSkinEq = 'ns_hidden_ubimuhwan';
      V8().save();
      renderTower();
    });
  }

  /* ======================================================================
     GACHA screen + 7-tier table
     ====================================================================== */
  function injectGacha() {
    if ($('#scrGacha')) return;
    var s = document.createElement('section');
    s.id = 'scrGacha';
    s.className = 'screen v8screen';
    s.innerHTML =
      '<div class="res-top"><button class="icon v8back" data-back="1" aria-label="홈">←</button>' +
      '<div><h2>🎰 뽑기</h2><p>7등급 확률 · 등급별 아우라·번개 연출</p></div>' +
      '<span class="gem">💎 <b id="v8GachaGems">0</b></span></div>' +
      '<div class="v8g-body">' +
        '<div class="v8g-tabs" id="v8GachaTabs">' +
          '<button data-gtab="note">🎨 노트 스킨</button><button data-gtab="char" class="on">🎴 캐릭터</button>' +
          '<button data-gtab="skin">👗 캐릭터 스킨</button><button data-gtab="holiday">🎁 한정</button>' +
        '</div>' +
        '<div class="v8g-ratesbar"><button id="v8RatesOpen" type="button">📊 뽑기 등급표</button>' +
          '<div class="v8g-mini" id="v8GachaMiniRates"></div></div>' +
        '<p class="v8g-desc" id="v8GachaDesc"></p>' +
        '<div class="v8g-btns">' +
          '<button id="v8PullFree" type="button" class="primary">🎁 오늘의 무료</button>' +
          '<button id="v8Pull1" type="button">1회</button>' +
          '<button id="v8Pull10" type="button">10회</button>' +
        '</div>' +
        '<div class="v8g-result" id="v8GachaResult"></div>' +
        '<h4 id="v8GachaOwnHead">보유</h4><div class="v8g-owned" id="v8GachaOwned"></div>' +
      '</div>';
    var host = document.getElementById('app'), toast = document.getElementById('toast');
    if (host && toast) host.insertBefore(s, toast); else if (host) host.appendChild(s);
    $$('#scrGacha [data-back]').forEach(function (b) { b.addEventListener('click', function () { show('home'); }); });
    $$('#v8GachaTabs button').forEach(function (b) {
      b.addEventListener('click', function () {
        state.gachaTab = b.dataset.gtab;
        $$('#v8GachaTabs button').forEach(function (x) { x.classList.toggle('on', x === b); });
        renderGacha();
      });
    });
    $('#v8PullFree').addEventListener('click', function () { pull(state.gachaTab, 1, true); });
    $('#v8Pull1').addEventListener('click', function () { pull(state.gachaTab, 1, false); });
    $('#v8Pull10').addEventListener('click', function () { pull(state.gachaTab, 10, false); });
    $('#v8RatesOpen').addEventListener('click', function () { openRates(); });
    buildRatesModal();
  }
  function renderGacha() {
    if (!V8() || !$('#scrGacha')) return;
    var type = state.gachaTab;
    var meta = V8().gacha.meta[type];
    var p = api().progress;
    $('#v8GachaGems').textContent = fmt(p.gems || 0);
    $('#v8GachaDesc').innerHTML = '<b>' + meta.name + '</b> · 1회 <b>' + fmt(meta.cost1) + '💎</b> · 10회 <b>' + fmt(meta.cost10) + '💎</b> · 하루 1회 무료 · 중복 +30💎';
    var free = V8().gacha.freeAvailable(type);
    var fb = $('#v8PullFree');
    fb.disabled = !free;
    fb.textContent = free ? '🎁 오늘의 무료' : '오늘 무료 완료 ✓';
    $('#v8Pull1').textContent = '1회 · ' + fmt(meta.cost1) + '💎';
    $('#v8Pull10').textContent = '10회 · ' + fmt(meta.cost10) + '💎';
    $('#v8GachaMiniRates').innerHTML = V8().tiers.map(function (t) {
      return '<span class="v8mr tier-' + t.id + '" style="--k1:' + t.c1 + ';--k2:' + t.c2 + '">' + esc(t.name) + ' ' + t.rate + '%</span>';
    }).join('');
    renderOwned(type);
  }
  function renderOwned(type) {
    var box = $('#v8GachaOwned');
    if (!box) return;
    var V = V7(), p = api().progress, v = V.p7();
    var html = '';
    if (type === 'char') {
      var ids = Object.keys(v.chars || {});
      var chars = V.characters.filter(function (c) { return ids.indexOf(c.id) >= 0; });
      $('#v8GachaOwnHead').innerHTML = '보유 캐릭터 <b>' + chars.length + ' / ' + V.characters.length + '</b>';
      html = chars.map(function (c) {
        return '<div class="v8g-own" style="--k1:' + c.c1 + ';--k2:' + c.c2 + '"><b>' + esc(c.name) + '</b><small>' + esc(c.alias) + '</small></div>';
      }).join('');
    } else if (type === 'skin' || type === 'holiday') {
      var sk = Object.keys(v.charSkin || {});
      $('#v8GachaOwnHead').innerHTML = '보유 스킨 <b>' + sk.length + '</b>';
      html = sk.map(function (id) {
        return '<div class="v8g-own"><b>' + esc(id.split('_')[0]) + '</b><small>' + esc(id) + '</small></div>';
      }).join('');
    } else {
      var ns = Object.keys(p.noteSkins || {});
      $('#v8GachaOwnHead').innerHTML = '보유 노트 스킨 <b>' + ns.length + '</b>';
      html = ns.map(function (id) {
        var s2 = api().noteSkinById ? api().noteSkinById(id) : null;
        return '<div class="v8g-own"><b>' + esc(s2 ? s2.name : id) + '</b><small>' + esc(id) + '</small></div>';
      }).join('');
    }
    box.innerHTML = html || '<div class="v8g-empty">아직 없어요 · 뽑기로 모아 보세요</div>';
  }
  function pull(type, times, free) {
    var r = V8().gacha.roll(type, times, free);
    if (!r.ok) {
      if (r.reason === 'gems') V8().toast('보석이 부족해요 · ' + fmt(r.need) + '💎 필요 (보유 ' + fmt(r.gems) + ')');
      else if (r.reason === 'free-used') V8().toast(r.message);
      return r;
    }
    var box = $('#v8GachaResult');
    if (box) {
      box.innerHTML = r.results.map(function (x) {
        var t = V8().tierById[x.tier] || V8().tiers[0];
        return '<div class="v8g-card tier-' + t.id + '" style="--k1:' + (x.item.c1 || t.c1) + ';--k2:' + (x.item.c2 || t.c2) + '"><b>' + esc(x.item.name) + '</b><small>' + esc(t.name) + (x.dup ? ' · +30💎' : ' · NEW') + '</small></div>';
      }).join('');
    }
    if (window.__v8gacha) window.__v8gacha.open(r);
    renderGacha();
    return r;
  }
  function buildRatesModal() {
    if ($('#modalV8Rates')) return;
    var m = document.createElement('div');
    m.id = 'modalV8Rates';
    m.className = 'modal v8modal';
    m.innerHTML = '<div class="sheet v8rates-sheet">' +
      '<h3>📊 뽑기 등급표</h3>' +
      '<p class="sub">노트 스킨 · 캐릭터 · 캐릭터 스킨 모두 같은 7등급 확률을 써요. 합계 <b>100.00000%</b></p>' +
      '<div class="v8rates-head"><span>등급</span><span>확률</span><span>연출</span></div>' +
      '<div id="v8RatesRows"></div>' +
      '<p class="tiny v8rates-note">* 히든 등급의 「유뷤무환」 캐릭터·스킨은 타워 150F 전용이라 뽑기에서는 각성 파편으로 나와요.</p>' +
      '<button class="btn primary close" id="v8RatesClose">닫기</button></div>';
    document.body.appendChild(m);
    var back = document.createElement('button');
    back.type = 'button'; back.className = 'v7-back'; back.textContent = '←';
    back.addEventListener('click', function () { m.classList.remove('show'); });
    m.querySelector('h3').insertBefore(back, m.querySelector('h3').firstChild);
    $('#v8RatesClose').addEventListener('click', function () { m.classList.remove('show'); });
  }
  function openRates(pool) {
    buildRatesModal();
    state.ratesFor = pool || 'note';
    renderRatesRows();
    $('#modalV8Rates').classList.add('show');
    return true;
  }
  function renderRatesRows() {
    var box = $('#v8RatesRows');
    if (!box || !V8()) return;
    var table = V8().table();
    box.innerHTML = table.map(function (t) {
      var full = V8().tierById[t.id];
      return '<div class="v8rate-row tier-' + t.id + '" data-tier="' + t.id + '" style="--k1:' + t.c1 + ';--k2:' + t.c2 + '">' +
        '<div class="v8rate-top"><span class="v8rate-badge"><i></i><b>' + esc(t.name) + '</b></span>' +
          '<span class="v8rate-pct">' + t.rate + '%</span></div>' +
        '<div class="v8rate-fx"><span class="v8fx-aura">' + esc(t.aura) + '</span><span class="v8fx-bolt">⚡ ' + esc(t.bolt) + '</span></div>' +
        '<div class="v8rate-pools">' +
          '<div class="v8rate-pool" data-pool="note"><b>🎨 노트</b><small>' + esc(t.note.join(' · ') || '—') + '</small></div>' +
          '<div class="v8rate-pool" data-pool="char"><b>🎴 캐릭터</b><small>' + esc(t.char.join(' · ') || '—') + '</small></div>' +
          '<div class="v8rate-pool" data-pool="skin"><b>👗 스킨</b><small>' + esc(t.skin.join(' · ') || '—') + '</small></div>' +
        '</div></div>';
    }).join('');
  }

  /* ======================================================================
     WAVE SCHEDULE modal
     ====================================================================== */
  function openWaves() {
    var m = $('#modalV8Waves');
    if (!m) {
      m = document.createElement('div');
      m.id = 'modalV8Waves';
      m.className = 'modal v8modal';
      m.innerHTML = '<div class="sheet v8waves-sheet"><h3>🌊 웨이브 일정</h3>' +
        '<p class="sub">캐릭터는 <b>4주마다 10명</b>, 맵은 <b>5주마다 2–3개</b>가 열려요. 지금은 웨이브 1이 진행 중!</p>' +
        '<h4>캐릭터 웨이브 · 4주</h4><div id="v8WaveChars"></div>' +
        '<h4>맵 웨이브 · 5주</h4><div id="v8WaveMaps"></div>' +
        '<button class="btn primary close" id="v8WavesClose">닫기</button></div>';
      document.body.appendChild(m);
      var back = document.createElement('button');
      back.type = 'button'; back.className = 'v7-back'; back.textContent = '←';
      back.addEventListener('click', function () { m.classList.remove('show'); });
      m.querySelector('h3').insertBefore(back, m.querySelector('h3').firstChild);
      $('#v8WavesClose').addEventListener('click', function () { m.classList.remove('show'); });
    }
    renderWaves();
    m.classList.add('show');
    return true;
  }
  function renderWaves() {
    var cs = V8().waves.characters();
    var ms = V8().waves.maps();
    var host = $('#v8WaveChars');
    if (host) {
      host.innerHTML = V8().waves.all.map(function (w) {
        var live = cs.live && cs.live.n === w.n;
        var roster = w.n === 1
          ? V7().characters.filter(function (c) { return !c.v8only; }).map(function (c) { return c.name; }).join(' · ')
          : w.chars.map(function (c) { return c.name; }).join(' · ');
        var locked = !V8().waves.unlocked(w.n);
        return '<div class="v8wave' + (live ? ' live' : locked ? ' locked' : '') + '">' +
          '<div class="v8wave-top"><b>웨이브 ' + w.n + '</b><span>' + (live ? '진행 중' : locked ? 'D-' + Math.max(0, Math.ceil((new Date(w.start) - new Date()) / 86400000)) : '해금') + '</span></div>' +
          '<small>' + w.start + ' ~ ' + w.end + ' · ' + (w.n === 1 ? 10 : w.chars.length) + '명' + (w.n === 1 ? ' (오리지널)' : '') + '</small>' +
          '<p>' + esc(roster) + '</p>' +
          (locked && V8().isAdmin() ? '<button type="button" data-unlock="' + w.n + '">Uvimun 미리보기 해금</button>' : '') +
          '</div>';
      }).join('');
      $$('#v8WaveChars [data-unlock]').forEach(function (b) {
        b.addEventListener('click', function () {
          V8().s8().waveUnlocked[b.dataset.unlock] = true;
          V8().save(); renderWaves();
          V8().toast('웨이브 ' + b.dataset.unlock + ' 미리보기 해금 (Uvimun)');
        });
      });
    }
    var mhost = $('#v8WaveMaps');
    if (mhost) {
      mhost.innerHTML = V8().waves.mapAll.map(function (w) {
        var live = ms.live && ms.live.n === w.n;
        return '<div class="v8wave' + (live ? ' live' : '') + '">' +
          '<div class="v8wave-top"><b>맵 웨이브 ' + w.n + '</b><span>' + (live ? '진행 중' : 'D-' + Math.max(0, Math.ceil((new Date(w.start) - new Date()) / 86400000))) + '</span></div>' +
          '<small>' + w.start + ' ~ ' + w.end + ' · ' + w.maps.length + '개 맵</small>' +
          '<div class="v8maps">' + w.maps.map(function (mp) {
            return '<span style="--k1:' + mp.c1 + ';--k2:' + mp.c2 + '">' + esc(mp.name) + '</span>';
          }).join('') + '</div></div>';
      }).join('');
    }
  }

  /* ======================================================================
     v8 ROSTER modal — every registered character incl. 유뷤무환
     ====================================================================== */
  function openRoster() {
    var m = $('#modalV8Roster');
    if (!m) {
      m = document.createElement('div');
      m.id = 'modalV8Roster';
      m.className = 'modal v8modal';
      m.innerHTML = '<div class="sheet v8roster-sheet"><h3>🌌 캐릭터 도감</h3>' +
        '<p class="sub">시즌 · 웨이브 · 비밀 캐릭터까지 모두 여기서 확인하고 장착할 수 있어요.</p>' +
        '<div id="v8RosterBody"></div><button class="btn primary close" id="v8RosterClose">닫기</button></div>';
      document.body.appendChild(m);
      var back = document.createElement('button');
      back.type = 'button'; back.className = 'v7-back'; back.textContent = '←';
      back.addEventListener('click', function () { m.classList.remove('show'); });
      m.querySelector('h3').insertBefore(back, m.querySelector('h3').firstChild);
      $('#v8RosterClose').addEventListener('click', function () { m.classList.remove('show'); });
    }
    renderRoster();
    m.classList.add('show');
    return true;
  }
  function renderRoster() {
    var box = $('#v8RosterBody');
    if (!box || !V8() || !V7()) return;
    var v = V7().p7();
    var list = V8().characters();
    var groups = [
      { name: '시즌 한정', list: list.filter(function (c) { return c.id.indexOf('season_') === 0; }) },
      { name: '웨이브 캐릭터', list: list.filter(function (c) { return c.id.indexOf('wave') === 0; }) },
      { name: '비밀 · 히든', list: list.filter(function (c) { return c.id === 'ubimuhwan'; }) }
    ];
    box.innerHTML = groups.map(function (g) {
      return '<h4>' + g.name + '</h4><div class="v8roster-grid">' + g.list.map(function (c) {
        var owned = !!(v.chars && v.chars[c.id]);
        var lv = (v.levels && v.levels[c.id]) || 1;
        var aw = (V8().s8().awaken[c.id] | 0) || ((v.awaken && v.awaken[c.id]) ? 1 : 0);
        var portrait = owned && V7().portrait ? V7().portrait(c.id, { w: 84 }) : '<span class="v8r-lock">🔒</span>';
        return '<div class="v8r-card' + (owned ? '' : ' locked') + (v.charEq === c.id ? ' on' : '') + '" style="--k1:' + c.c1 + ';--k2:' + c.c2 + '">' 
          + portrait + '<b>' + (owned ? esc(c.name) : '???') + '</b><small>' + esc(c.alias) + (owned ? ' · Lv.' + lv + (aw ? ' ✦' + aw : '') : '') + '</small>'
          + (owned ? '<button type="button" data-eq="' + c.id + '">' + (v.charEq === c.id ? '장착 중' : '장착') + '</button>' : '<span class="v8r-hint">' + (c.id === 'ubimuhwan' ? '타워 150F' : '뽑기·시즌') + '</span>')
          + '</div>';
      }).join('') + '</div>';
    }).join('');
    $$('#v8RosterBody [data-eq]').forEach(function (b) {
      b.addEventListener('click', function () {
        var id = b.dataset.eq;
        var p = V7().p7();
        p.charEq = id;
        V8().save();
        V8().toast('🎴 ' + (V7().characters.filter(function (c) { return c.id === id; })[0] || {}).name + ' 장착!');
        renderRoster();
      });
    });
  }

  /* ======================================================================
     SHOP — 특수 회원권 (3,000💎, 시즌당 1회)
     ====================================================================== */
  function injectShopMember() {
    var sheet = $('#modalShop .sheet');
    if (!sheet || $('#v8ShopMember')) return;
    var card = document.createElement('div');
    card.id = 'v8ShopMember';
    card.className = 'v8shop-member';
    card.innerHTML = '<div><b>💠 특수 회원권</b><small id="v8ShopMemberSub">시즌당 1회 · 3,000💎 · 스페셜 트랙 + 시즌 캐릭터·스킨</small></div>' +
      '<button type="button" id="v8ShopMemberBuy">3,000💎</button>';
    var close = sheet.querySelector('.btn.close');
    if (close) sheet.insertBefore(card, close); else sheet.appendChild(card);
    $('#v8ShopMemberBuy').addEventListener('click', function () {
      var r = V8().season.buyMembership();
      if (!r.ok) {
        if (r.reason === 'already-member') V8().toast('이번 시즌 특수 회원권은 이미 구매했어요 (시즌당 1회)');
        else if (r.reason === 'gems') V8().toast('보석이 부족해요 · 3,000💎 필요');
        return;
      }
      V8().toast('💠 특수 회원권 구매 완료! 스페셜 트랙이 열렸어요', 5000);
      syncShopMember();
      renderSeason();
    });
    syncShopMember();
  }
  function syncShopMember() {
    if (!V8() || !$('#v8ShopMember')) return;
    var sp = V8().season.progress();
    var btn = $('#v8ShopMemberBuy'), sub = $('#v8ShopMemberSub');
    if (!sp || !btn) return;
    if (sp.member) {
      btn.disabled = true; btn.textContent = '구매 완료 ✓';
      if (sub) sub.textContent = '이번 시즌(' + sp.key + ') 특수 회원권 사용 중';
    } else {
      btn.disabled = false; btn.textContent = '3,000💎';
      if (sub) sub.textContent = '시즌당 1회 · 3,000💎 · 스페셜 트랙 + 시즌 캐릭터·스킨';
    }
  }

  /* ======================================================================
     difficulty chips → base note speed
     ====================================================================== */
  function hookSpeedChips() {
    document.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('#segDiff [data-diff], #segRoomDiff [data-diff]') : null;
      if (!b) return;
      var s = V8().speed.apply(b.dataset.diff);
      V8().toast('노트 속도 ' + s.toFixed(1) + 'x · ' + b.textContent + ' 기본 속도');
    }, true);
    ['spdDown', 'spdUp', 'pcSpdDown', 'pcSpdUp'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener('click', function () { V8().speed.markCustom(); }, true);
    });
    var rng = document.getElementById('rngSpd');
    if (rng) rng.addEventListener('input', function () { V8().speed.markCustom(); }, true);
    var pcr = document.getElementById('pcSpdRange');
    if (pcr) pcr.addEventListener('input', function () { V8().speed.markCustom(); }, true);
  }
  function speedChipRow() {
    var row = $('#segDiff');
    if (!row || $('#v8SpeedHint')) return;
    var hint = document.createElement('div');
    hint.id = 'v8SpeedHint';
    hint.className = 'v8-speed-hint';
    hint.innerHTML = '<span>기본 노트 속도</span><b data-sp="easy">EASY 1x</b><b data-sp="normal">NORMAL 2x</b><b data-sp="difficult">DIFFICULT 3x</b><b data-sp="crazy">CRAZY 5x</b>';
    row.parentNode.insertBefore(hint, row.nextSibling);
  }

  /* ======================================================================
     init
     ====================================================================== */
  function init() {
    injectHome();
    injectSeason();
    injectTower();
    injectGacha();
    if (window.__v8sheet && window.__v8sheet.init) { try { window.__v8sheet.init(); } catch (e) {} }
    injectShopMember();
    ensureBanner();
    hookSpeedChips();
    speedChipRow();
    /* the original gacha tile now opens the v8 gacha screen */
    document.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('#btnGacha') : null;
      if (!b) return;
      e.preventDefault();
      e.stopPropagation();
      show('gacha');
    }, true);
    var openShop = document.getElementById('btnShop');
    if (openShop) openShop.addEventListener('click', function () { setTimeout(syncShopMember, 60); }, true);
    if (!maintTimer) maintTimer = setInterval(function () { updateBanner(); }, 1000);
    updateBanner();
    var tag = $('#v8HomeSeasonTag');
    var sp = V8().season.progress();
    if (tag && sp) tag.textContent = sp.key + ' · Lv.' + sp.level;
  }

  window.__v8ui = {
    init: init, show: show,
    renderSeason: renderSeason, renderTower: renderTower, renderGacha: renderGacha,
    renderRates: renderRatesRows, openRates: openRates, openWaves: openWaves, renderWaves: renderWaves,
    openRoster: openRoster, renderRoster: renderRoster, updateBanner: updateBanner,
    pull: pull, buyMember: buyMember, syncShopMember: syncShopMember,
    state: function () { return state; }
  };
})();
