/* =========================================================================
   Uvimmuwan beat · v8.0 gacha opening
   A physical gacha box with a horizontal tape strip: drag across the tape to
   tear it, the tier aura charges, the tier lightning strikes and the card is
   revealed.  Seven tier effects are distinct (회색 / 초록 / 보라 / 금색 /
   무지개 / 초록 글리치 / 우주 글리치).  ⏭️ 스킵 stays available.
   ========================================================================= */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); };
  function V8() { return window.__v8; }
  function v7() { return window.__v7; }
  function api() { return window.__rhythm; }

  var state = {
    open: false, phase: 'idle', tier: 'basic', results: [], drag: 0,
    torn: false, count: 0, timers: [], type: ''
  };
  function clearTimers() {
    (state.timers || []).forEach(function (t) { clearTimeout(t); });
    state.timers = [];
  }
  function tierOrder(id) {
    var V = V8();
    var t = V && V.tierById[id];
    return t ? t.order : 0;
  }
  function topTier(results) {
    var top = 'basic';
    (results || []).forEach(function (r) {
      if (tierOrder(r.tier) > tierOrder(top)) top = r.tier;
    });
    return top;
  }
  function cardInner(r) {
    var item = r.item || {};
    var V = v7();
    if (r.tab === 'char' && item.char && V && V.portrait) {
      try { return V.portrait(item.char, { w: 76, variant: 'uniform' }); } catch (e) {}
    }
    if (item.char && V && V.portrait) {
      try { return V.portrait(item.char, { w: 76, variant: item.kind === 'skin' ? 'hanbok' : 'uniform' }); } catch (e) {}
    }
    if (item.shape) {
      return '<canvas width="120" height="62" data-shape="' + esc(item.shape) + '" data-c1="' + esc(item.c1 || '#889') + '" data-c2="' + esc(item.c2 || '#556') + '"></canvas>';
    }
    return '<span class="v8go-emoji">' + (r.tab === 'char' ? '🎴' : r.tab === 'skin' ? '👗' : r.tab === 'holiday' ? '🎁' : '🎨') + '</span>';
  }
  function cardHTML(r, i) {
    var item = r.item || {};
    var t = V8().tierById[r.tier] || V8().tiers[0];
    return '<div class="v8go-card tier-' + t.id + '" data-i="' + i + '" style="--k1:' + (item.c1 || t.c1) + ';--k2:' + (item.c2 || t.c2) + '">' +
      '<span class="v8go-card-aura"></span>' +
      '<span class="v8go-card-in">' + cardInner(r) + '</span>' +
      '<b>' + esc(item.name || '아이템') + '</b>' +
      '<small class="v8go-tier-chip">' + esc(t.name) + (r.dup ? ' · +30💎' : ' · NEW') + '</small>' +
      '</div>';
  }
  function ensureUI() {
    if ($('#v8GachaOpen')) return;
    var d = document.createElement('div');
    d.id = 'v8GachaOpen';
    d.className = 'v8go';
    d.hidden = true;
    d.innerHTML =
      '<div class="v8go-veil"></div>' +
      '<div class="v8go-stage">' +
        '<div class="v8go-head"><b id="v8GoTitle">뽑기 오픈!</b><small id="v8GoSub">테이프를 옆으로 문질러 열어요</small></div>' +
        '<div class="v8go-box" id="v8GoBox">' +
          '<div class="v8go-aura" id="v8GoAura"></div>' +
          '<div class="v8go-bolts" id="v8GoBolts" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div>' +
          '<div class="v8go-glowcore" aria-hidden="true"></div>' +
          '<div class="v8go-cards" id="v8GoCards"></div>' +
          '<div class="v8go-tape-wrap" id="v8GoTapeWrap">' +
            '<div class="v8go-tape" id="v8GoTape" role="slider" aria-label="테이프" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" tabindex="0">' +
              '<span class="v8go-tape-txt">← 문질러서 테이프 뜯기 →</span><i class="v8go-tape-shine"></i>' +
            '</div>' +
            '<div class="v8go-tear" id="v8GoTear" aria-hidden="true"></div>' +
          '</div>' +
        '</div>' +
        '<div class="v8go-tiername" id="v8GoTierName"></div>' +
      '</div>' +
      '<button type="button" class="v8go-skip" id="v8GoSkip">⏭️ 스킵</button>' +
      '<button type="button" class="v8go-close" id="v8GoClose" hidden>닫기</button>';
    document.body.appendChild(d);
    $('#v8GoSkip').addEventListener('click', function (e) { e.preventDefault(); skip(); });
    $('#v8GoClose').addEventListener('click', function (e) { e.preventDefault(); close(); });
    var tape = $('#v8GoTape');
    var drag = null;
    function setDrag(p) {
      state.drag = Math.max(0, Math.min(1, p));
      tape.setAttribute('aria-valuenow', String(Math.round(state.drag * 100)));
      tape.style.setProperty('--tear', String(state.drag));
      $('#v8GoTapeWrap').style.setProperty('--tear', String(state.drag));
      $('#v8GoTear').style.setProperty('--tear', String(state.drag));
      if (state.drag >= 0.99) tear();
    }
    tape.addEventListener('pointerdown', function (e) {
      if (state.phase !== 'tape') return;
      e.preventDefault();
      drag = { x: e.clientX, w: Math.max(80, tape.getBoundingClientRect().width) };
      try { tape.setPointerCapture(e.pointerId); } catch (err) {}
      tape.classList.add('grab');
    });
    tape.addEventListener('pointermove', function (e) {
      if (!drag || state.phase !== 'tape') return;
      setDrag(Math.abs(e.clientX - drag.x) / (drag.w * 0.72));
    });
    function endDrag() {
      if (!drag) return;
      drag = null;
      tape.classList.remove('grab');
      if (state.phase === 'tape' && state.drag < 0.99) setDrag(0);
    }
    tape.addEventListener('pointerup', endDrag);
    tape.addEventListener('pointercancel', endDrag);
    tape.addEventListener('pointerleave', function () { if (drag) endDrag(); });
    tape.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight' || e.key === ' ') { setDrag(state.drag + 0.25); e.preventDefault(); }
    });
    tape.addEventListener('click', function (e) {
      /* a plain tap nudges the tape; two more taps finish it */
      if (state.phase !== 'tape') return;
      setDrag(state.drag + 0.34);
    });
  }
  function paintShapes(root) {
    Array.prototype.forEach.call(root.querySelectorAll('canvas[data-shape]'), function (cv) {
      var E = api();
      try {
        if (E && E.paintSkinPreview) { E.paintSkinPreview(cv, null); return; }
      } catch (e) {}
    });
  }
  function open(res) {
    ensureUI();
    res = res || {};
    clearTimers();
    var results = res.results || [];
    state.open = true;
    state.results = results;
    state.tier = topTier(results);
    state.count = results.length;
    state.phase = 'tape';
    state.drag = 0;
    state.torn = false;
    state.type = res.type || '';
    var box = $('#v8GachaOpen');
    var t = V8().tierById[state.tier] || V8().tiers[0];
    box.hidden = false;
    box.className = 'v8go open phase-tape tier-' + t.id;
    box.setAttribute('data-tier', t.id);
    $('#v8GoCards').innerHTML = results.map(cardHTML).join('');
    $('#v8GoTierName').textContent = '';
    $('#v8GoTitle').textContent = '뽑기 오픈!';
    $('#v8GoSub').textContent = results.length > 1 ? (results.length + '장의 카드 · 테이프를 옆으로 문질러 열어요') : '테이프를 옆으로 문질러 열어요';
    $('#v8GoTape').style.setProperty('--tear', '0');
    $('#v8GoTapeWrap').style.setProperty('--tear', '0');
    $('#v8GoTear').style.setProperty('--tear', '0');
    $('#v8GoTape').setAttribute('aria-valuenow', '0');
    $('#v8GoClose').hidden = true;
    $('#v8GoSkip').hidden = false;
    return stateSnapshot();
  }
  function tear() {
    if (!state.open || state.phase !== 'tape') return stateSnapshot();
    state.torn = true;
    state.phase = 'effect';
    var box = $('#v8GachaOpen');
    var t = V8().tierById[state.tier] || V8().tiers[0];
    box.classList.remove('phase-tape');
    box.classList.add('phase-effect', 'burst');
    $('#v8GoTitle').textContent = t.name === '기본' ? '오픈!' : (t.name + '!');
    $('#v8GoSub').textContent = t.aura + ' · ' + t.bolt;
    $('#v8GoTierName').textContent = t.name + ' · ' + (state.count > 1 ? state.count + '장' : '1장');
    var delay = t.id === 'basic' ? 220 : 640;
    state.timers.push(setTimeout(function () { reveal(); }, delay));
    return stateSnapshot();
  }
  function reveal(instant) {
    if (!state.open) return stateSnapshot();
    state.phase = 'reveal';
    var box = $('#v8GachaOpen');
    box.classList.remove('phase-effect');
    box.classList.add('phase-reveal');
    $('#v8GoSkip').hidden = true;
    $('#v8GoClose').hidden = false;
    var cards = $('#v8GoCards');
    if (cards) {
      Array.prototype.forEach.call(cards.children, function (c, i) {
        if (instant) c.classList.add('show');
        else state.timers.push(setTimeout(function () { c.classList.add('show'); }, 40 + i * 65));
      });
    }
    return stateSnapshot();
  }
  function skip() {
    clearTimers();
    if (!state.open) return null;
    state.torn = true;
    if (state.phase === 'tape') { state.phase = 'effect'; }
    return reveal(true);
  }
  function close() {
    clearTimers();
    state.open = false;
    state.phase = 'idle';
    var box = $('#v8GachaOpen');
    if (box) {
      box.hidden = true;
      box.className = 'v8go';
      box.removeAttribute('data-tier');
    }
    return stateSnapshot();
  }
  /* programmatic tear for the 150x stress pass */
  function drag(p) {
    if (!state.open || state.phase !== 'tape') return stateSnapshot();
    ensureUI();
    var tape = $('#v8GoTape');
    state.drag = Math.max(0, Math.min(1, p == null ? 1 : p));
    if (tape) {
      tape.style.setProperty('--tear', String(state.drag));
      $('#v8GoTapeWrap').style.setProperty('--tear', String(state.drag));
      $('#v8GoTear').style.setProperty('--tear', String(state.drag));
      tape.setAttribute('aria-valuenow', String(Math.round(state.drag * 100)));
    }
    if (state.drag >= 0.99) return tear();
    return stateSnapshot();
  }
  function stateSnapshot() {
    return {
      open: state.open, phase: state.phase, tier: state.tier, count: state.count,
      drag: state.drag, torn: state.torn, type: state.type,
      effects: (V8().tierById[state.tier] || {}).bolt || '',
      cards: document.querySelectorAll('#v8GoCards .v8go-card').length,
      shown: document.querySelectorAll('#v8GoCards .v8go-card.show').length,
      boxClass: (($('#v8GachaOpen') || {}).className || '')
    };
  }

  window.__v8gacha = {
    open: open, drag: drag, skip: skip, close: close, tear: tear, reveal: reveal,
    state: stateSnapshot, topTier: topTier
  };
})();
