/* =========================================================================
   Uvimmuwan beat · v8.1 · large idol stage with per-character signature moves
   -------------------------------------------------------------------------
   The character artwork (chars/<id>.webp) is drawn as ONE intact picture,
   every frame, on a dedicated Canvas2D — no seam can open, no limb can tear,
   nothing pops between frames.  The body NEVER scales (sx = sy = 1.0): the
   v7.8 breathing zoom is gone for good.

   Motion, all beat-synced to the song clock (window.__rhythm.game.time):
     · 4-beat left/right step-touch + hip sway (translateX ±19px)
     · a dance bounce on every beat (translateY)
     · upper-body tilt (rotate ±6.5°) and a 3D perspective turn (horizontal
       cosine foreshortening + shear) facing the side cameras on alternation
     · lane hits: step-left + cyan rim / idol hop / groove dip / step-right +
       violet-gold rim — position and tilt only, never scale

   Signature choreography — every character owns 4 actions, one per lane:
     window.__V7Actions.list / .forChar(char) / .assignAll()
   The performer plays action[lane] on a hit and cycles its four actions
   across song phrases, each with its own neon prop (badge + effect) and body
   bias.  The active move is shown by state().action and the tiny chip above
   the character.

   Public API (window.__V7Rig):
     mount(canvas, {charId, variant, awake, bpm}) / unmount()
     hit(lane) / pose(lane|null) / bpm(v) / seek(seconds)
     stats() / probe() / state() / landmarks(id) / parts() / dumpTex()
   ========================================================================= */
(function () {
  'use strict';

  var ART = { haru: 'siwoo', mio: 'seojin', zero: 'doyun', yuri: 'harin', kai: 'hyunwoo',
    byeol: 'yuna', noa: 'taeyang', sera: 'chaewon', ren: 'jiho', arin: 'ara' };
  var PALETTE = {
    haru: { c1: '#ffd166', c2: '#ff8a5c' }, mio: { c1: '#7bd1ff', c2: '#4b7bff' },
    zero: { c1: '#ff3b5c', c2: '#ff8a5c' }, yuri: { c1: '#9d8cff', c2: '#c8b6ff' },
    kai: { c1: '#ff5d8f', c2: '#ffb86b' }, byeol: { c1: '#ffd93d', c2: '#ffe066' },
    noa: { c1: '#6a4cff', c2: '#a06bff' }, sera: { c1: '#ff5d9e', c2: '#7c8cff' },
    ren: { c1: '#00e5ff', c2: '#00ffb3' }, arin: { c1: '#ffe066', c2: '#fff6c9' }
  };
  var DEG = Math.PI / 180;
  var HIT_ACCENT = ['#4de8ff', '#ffe066', '#9bb0ff', '#c8b6ff'];
  var PINK = '#ff5d9e', GOLD = '#ffd166', CYAN = '#4de8ff', VIOLET = '#b388ff',
    GREEN = '#22ff88', MAGENTA = '#ff2bd1', ICE = '#bfe9ff';

  var R = {
    cv: null, ctx: null, W: 0, H: 0, dpr: 1,
    charId: '', variant: 'uniform', awake: false, bpm: 120, gender: 'm', acts: [],
    img: null, tint: null, tints: {}, loaded: false, buildId: 0, err: '',
    raf: 0, running: false, last: 0, frames: 0, cost: 0, costAvg: 0,
    fps: 0, fpsFrames: 0, fpsAt: 0, size: 0,
    hitLane: -1, hitAge: 1e9, hitHold: 0.52, hitAccent: null, poseLock: null,
    sm: null, motion: null, ringT: 0, ringColor: null,
    aura: null, spot: null, shadow: null, beam: null, spark: null, flash: 0,
    timeOffset: null, songOffset: null, stageBitsKey: '', ro: null,
    songT: 0, scaleFixed: 1, renderMode: 'all', dprCap: 1.0,
    actLane: -1, actAge: 1e9, actHold: 1.6, actIdx: 0, actFade: 1, actId: '', actEl: null
  };

  function nowMs() { return (window.performance && performance.now) ? performance.now() : Date.now(); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  /* JS % keeps the sign of the dividend, so a negative song time (the lead-in
     before the first beat) used to make effect phases negative and the radii
     drawn from them negative too — canvas then throws IndexSizeError. */
  function mod1(x) { x = x % 1; return x < 0 ? x + 1 : x; }
  function radius(v) { return Math.max(0.5, v); }
  function ease(t) { return t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t); }
  function easeOut(t) { t = clamp(t, 0, 1); return 1 - Math.pow(1 - t, 3); }
  function hexA(hex, a) {
    var h = String(hex || '#7c8cff').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }
  function pal() { return PALETTE[R.charId] || PALETTE.haru; }
  function colors() {
    var p = pal();
    return {
      c1: R.variant === 'hanbok' ? '#ffe066' : R.variant === 'hidden' ? '#fff6c9' : p.c1,
      c2: R.variant === 'hanbok' ? '#ffb86b' : R.variant === 'hidden' ? '#ffeaa6' : p.c2
    };
  }
  function laneColor(i) {
    try {
      var lc = window.__rhythm && window.__rhythm.laneColors && window.__rhythm.laneColors();
      if (lc && lc[i]) return lc[i];
    } catch (e) {}
    return pal().c1;
  }

  /* ======================================================================
     PROP DRAWING HELPERS
     ====================================================================== */
  function SXn(e, dx) { return e.cx + dx * e.size + e.mx * 0.55; }
  function SYn(e, dy) { return e.feetY - dy * e.size + e.my * 0.4; }
  /* keep a prop fully inside the canvas (no prop is ever cropped) */
  function fitX(e, x, r) { return clamp(x, r + 3, e.W - r - 3); }
  function fitY(e, y, r) { return clamp(y, r + 3, e.H - r - 3); }

  function glowAt(e, x, y, r, alpha) {
    if (!R.spark) return;
    var c = e.ctx;
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.globalAlpha = clamp(alpha, 0, 1);
    c.drawImage(R.spark, x - r, y - r, r * 2, r * 2);
    c.restore();
  }

  /* one glyph, many meanings — every action gets its own emblem */
  function glyph(c, kind, r, color) {
    c.save();
    c.lineWidth = Math.max(1, r * 0.17);
    c.strokeStyle = color;
    c.fillStyle = color;
    c.lineJoin = 'round';
    c.lineCap = 'round';
    var i, a, x, y;
    switch (kind) {
      case 'v': {
        /* two raised fingers over a fist = 손 브이 */
        c.lineWidth = Math.max(1, r * 0.22);
        c.beginPath();
        c.moveTo(-r * 0.30, r * 0.32); c.lineTo(-r * 0.62, -r * 0.86);
        c.moveTo(r * 0.06, r * 0.30); c.lineTo(r * 0.52, -r * 0.90);
        c.moveTo(-r * 0.30, r * 0.32); c.lineTo(r * 0.06, r * 0.30);
        c.stroke();
        c.beginPath();
        c.ellipse(r * 0.02, r * 0.55, r * 0.52, r * 0.36, 0, 0, Math.PI * 2);
        c.fill();
        break;
      }
      case 'heart': {
        c.beginPath();
        c.moveTo(0, r * 0.75);
        c.bezierCurveTo(-r * 1.25, -r * 0.15, -r * 0.6, -r * 0.95, 0, -r * 0.35);
        c.bezierCurveTo(r * 0.6, -r * 0.95, r * 1.25, -r * 0.15, 0, r * 0.75);
        c.fill();
        break;
      }
      case 'star': {
        c.beginPath();
        for (i = 0; i < 10; i++) {
          a = -Math.PI / 2 + i * Math.PI / 5;
          var rr = i % 2 ? r * 0.45 : r;
          x = Math.cos(a) * rr; y = Math.sin(a) * rr;
          i ? c.lineTo(x, y) : c.moveTo(x, y);
        }
        c.closePath(); c.fill();
        break;
      }
      case 'star4': {
        c.beginPath();
        for (i = 0; i < 8; i++) {
          a = -Math.PI / 2 + i * Math.PI / 4;
          var r4 = i % 2 ? r * 0.26 : r;
          x = Math.cos(a) * r4; y = Math.sin(a) * r4;
          i ? c.lineTo(x, y) : c.moveTo(x, y);
        }
        c.closePath(); c.fill();
        break;
      }
      case 'shield': {
        c.beginPath();
        c.moveTo(0, -r);
        c.lineTo(r * 0.85, -r * 0.5);
        c.lineTo(r * 0.7, r * 0.45);
        c.lineTo(0, r);
        c.lineTo(-r * 0.7, r * 0.45);
        c.lineTo(-r * 0.85, -r * 0.5);
        c.closePath(); c.stroke();
        c.globalAlpha = 0.35; c.fill();
        break;
      }
      case 'crown': {
        c.beginPath();
        c.moveTo(-r * 0.9, r * 0.55);
        c.lineTo(-r * 0.72, -r * 0.55);
        c.lineTo(-r * 0.24, r * 0.05);
        c.lineTo(0, -r * 0.8);
        c.lineTo(r * 0.24, r * 0.05);
        c.lineTo(r * 0.72, -r * 0.55);
        c.lineTo(r * 0.9, r * 0.55);
        c.closePath(); c.fill();
        break;
      }
      case 'trophy': {
        c.beginPath();
        c.moveTo(-r * 0.55, -r * 0.85);
        c.lineTo(r * 0.55, -r * 0.85);
        c.quadraticCurveTo(r * 0.5, r * 0.15, 0, r * 0.25);
        c.quadraticCurveTo(-r * 0.5, r * 0.15, -r * 0.55, -r * 0.85);
        c.closePath(); c.fill();
        c.beginPath();
        c.moveTo(-r * 0.12, r * 0.25); c.lineTo(r * 0.12, r * 0.25);
        c.lineTo(r * 0.12, r * 0.6); c.lineTo(-r * 0.12, r * 0.6); c.closePath(); c.fill();
        c.beginPath();
        c.moveTo(-r * 0.45, r * 0.6); c.lineTo(r * 0.45, r * 0.6);
        c.lineTo(r * 0.6, r * 0.9); c.lineTo(-r * 0.6, r * 0.9); c.closePath(); c.fill();
        break;
      }
      case 'mic': {
        c.beginPath(); c.arc(0, -r * 0.4, r * 0.42, 0, Math.PI * 2); c.fill();
        c.beginPath();
        c.moveTo(-r * 0.16, -r * 0.02); c.lineTo(r * 0.16, -r * 0.02);
        c.lineTo(r * 0.1, r * 0.85); c.lineTo(-r * 0.1, r * 0.85); c.closePath(); c.fill();
        break;
      }
      case 'keyboard': {
        c.strokeRect(-r * 0.95, -r * 0.55, r * 1.9, r * 1.1);
        for (i = 1; i < 4; i++) {
          c.beginPath();
          c.moveTo(-r * 0.95, -r * 0.55 + i * r * 0.275);
          c.lineTo(r * 0.95, -r * 0.55 + i * r * 0.275);
          c.stroke();
        }
        break;
      }
      case 'screen': {
        c.strokeRect(-r * 0.85, -r * 0.7, r * 1.7, r * 1.2);
        c.beginPath();
        for (i = 0; i < 3; i++) {
          c.moveTo(-r * 0.55, -r * 0.4 + i * r * 0.35);
          c.lineTo(-r * 0.55 + r * (1.0 - i * 0.2), -r * 0.4 + i * r * 0.35);
        }
        c.stroke();
        break;
      }
      case 'code': {
        c.beginPath();
        c.moveTo(-r * 0.25, -r * 0.7); c.lineTo(-r * 0.8, 0); c.lineTo(-r * 0.25, r * 0.7);
        c.moveTo(r * 0.25, -r * 0.7); c.lineTo(r * 0.8, 0); c.lineTo(r * 0.25, r * 0.7);
        c.moveTo(r * 0.15, -r * 0.85); c.lineTo(-r * 0.15, r * 0.85);
        c.stroke();
        break;
      }
      case 'card': {
        c.save(); c.rotate(-0.18);
        c.strokeRect(-r * 0.62, -r * 0.88, r * 1.24, r * 1.76);
        c.restore();
        c.beginPath();
        c.moveTo(0, -r * 0.42); c.lineTo(r * 0.32, 0); c.lineTo(0, r * 0.42); c.lineTo(-r * 0.32, 0);
        c.closePath(); c.fill();
        break;
      }
      case 'moon': {
        c.beginPath();
        c.arc(0, 0, r * 0.85, Math.PI * 0.35, Math.PI * 1.65);
        c.quadraticCurveTo(r * 0.1, 0, Math.cos(Math.PI * 0.35) * r * 0.85, Math.sin(Math.PI * 0.35) * r * 0.85);
        c.closePath(); c.fill();
        break;
      }
      case 'ribbon': {
        c.beginPath();
        c.moveTo(0, 0); c.lineTo(-r, -r * 0.6); c.lineTo(-r * 0.85, r * 0.55); c.closePath(); c.fill();
        c.beginPath();
        c.moveTo(0, 0); c.lineTo(r, -r * 0.6); c.lineTo(r * 0.85, r * 0.55); c.closePath(); c.fill();
        c.beginPath(); c.arc(0, 0, r * 0.26, 0, Math.PI * 2); c.fill();
        break;
      }
      case 'candy': {
        c.beginPath(); c.arc(0, 0, r * 0.62, 0, Math.PI * 2); c.stroke();
        c.beginPath();
        c.moveTo(-r * 0.9, -r * 0.55); c.lineTo(-r * 0.62, 0); c.lineTo(-r * 0.9, r * 0.55);
        c.moveTo(r * 0.9, -r * 0.55); c.lineTo(r * 0.62, 0); c.lineTo(r * 0.9, r * 0.55);
        c.stroke();
        break;
      }
      case 'petal': {
        for (i = 0; i < 3; i++) {
          c.save(); c.rotate(i * Math.PI / 3);
          c.beginPath(); c.ellipse(0, -r * 0.45, r * 0.3, r * 0.55, 0, 0, Math.PI * 2); c.fill();
          c.restore();
        }
        break;
      }
      case 'glasses': {
        c.beginPath(); c.arc(-r * 0.45, 0, r * 0.36, 0, Math.PI * 2); c.stroke();
        c.beginPath(); c.arc(r * 0.45, 0, r * 0.36, 0, Math.PI * 2); c.stroke();
        c.beginPath(); c.moveTo(-r * 0.09, 0); c.lineTo(r * 0.09, 0); c.stroke();
        c.beginPath(); c.moveTo(-r * 0.81, 0); c.lineTo(-r * 1.0, -r * 0.2);
        c.moveTo(r * 0.81, 0); c.lineTo(r * 1.0, -r * 0.2); c.stroke();
        break;
      }
      case 'radar': {
        for (i = 1; i <= 3; i++) {
          c.globalAlpha = 0.9 - i * 0.22;
          c.beginPath(); c.arc(0, r * 0.5, r * 0.3 * i, Math.PI * 1.15, Math.PI * 1.85); c.stroke();
        }
        c.globalAlpha = 1;
        c.beginPath(); c.arc(0, r * 0.5, r * 0.12, 0, Math.PI * 2); c.fill();
        break;
      }
      case 'bolt': {
        c.beginPath();
        c.moveTo(r * 0.15, -r); c.lineTo(-r * 0.45, r * 0.08); c.lineTo(0, r * 0.08);
        c.lineTo(-r * 0.15, r); c.lineTo(r * 0.5, -r * 0.15); c.lineTo(r * 0.05, -r * 0.15);
        c.closePath(); c.fill();
        break;
      }
      case 'flame': {
        c.beginPath();
        c.moveTo(0, -r);
        c.quadraticCurveTo(r * 0.85, -r * 0.15, r * 0.35, r * 0.75);
        c.quadraticCurveTo(0, r * 0.95, -r * 0.35, r * 0.75);
        c.quadraticCurveTo(-r * 0.85, -r * 0.15, 0, -r);
        c.fill();
        break;
      }
      case 'fist': {
        c.beginPath();
        c.moveTo(-r * 0.7, -r * 0.45); c.lineTo(r * 0.55, -r * 0.55);
        c.quadraticCurveTo(r * 0.95, 0, r * 0.5, r * 0.42);
        c.lineTo(-r * 0.7, r * 0.5); c.closePath(); c.fill();
        c.beginPath();
        c.moveTo(-r * 0.7, r * 0.5); c.lineTo(-r * 0.7, r * 0.78); c.lineTo(r * 0.2, r * 0.78);
        c.stroke();
        break;
      }
      case 'leg': {
        c.beginPath();
        c.moveTo(-r * 0.22, -r * 0.95); c.lineTo(r * 0.3, -r * 0.9);
        c.lineTo(r * 0.85, r * 0.45); c.lineTo(-r * 0.75, r * 0.6); c.closePath(); c.fill();
        break;
      }
      case 'hat': {
        c.beginPath(); c.ellipse(0, r * 0.5, r * 1.0, r * 0.24, 0, 0, Math.PI * 2); c.fill();
        c.fillRect(-r * 0.5, -r * 0.8, r, r * 1.28);
        break;
      }
      case 'skate': {
        c.beginPath();
        c.moveTo(-r * 0.9, r * 0.1); c.quadraticCurveTo(0, r * 0.6, r * 0.9, r * 0.1);
        c.lineTo(r * 0.9, r * 0.25); c.quadraticCurveTo(0, r * 0.75, -r * 0.9, r * 0.25);
        c.closePath(); c.fill();
        c.beginPath(); c.arc(-r * 0.45, r * 0.7, r * 0.16, 0, Math.PI * 2); c.fill();
        c.beginPath(); c.arc(r * 0.45, r * 0.7, r * 0.16, 0, Math.PI * 2); c.fill();
        break;
      }
      case 'headphone': {
        c.beginPath(); c.arc(0, 0, r * 0.75, Math.PI * 1.05, Math.PI * 1.95); c.stroke();
        c.beginPath(); c.ellipse(-r * 0.72, r * 0.15, r * 0.22, r * 0.34, 0, 0, Math.PI * 2); c.fill();
        c.beginPath(); c.ellipse(r * 0.72, r * 0.15, r * 0.22, r * 0.34, 0, 0, Math.PI * 2); c.fill();
        break;
      }
      case 'baton': {
        c.beginPath(); c.moveTo(-r * 0.6, r * 0.8); c.lineTo(r * 0.5, -r * 0.55); c.stroke();
        c.beginPath(); c.arc(r * 0.62, -r * 0.68, r * 0.2, 0, Math.PI * 2); c.fill();
        break;
      }
      case 'piano': {
        c.strokeRect(-r * 0.95, -r * 0.45, r * 1.9, r * 0.9);
        for (i = 1; i < 5; i++) {
          c.beginPath(); c.moveTo(-r * 0.95 + i * r * 0.38, -r * 0.45);
          c.lineTo(-r * 0.95 + i * r * 0.38, r * 0.45); c.stroke();
        }
        c.fillRect(-r * 0.75, -r * 0.45, r * 0.18, r * 0.5);
        c.fillRect(-r * 0.37, -r * 0.45, r * 0.18, r * 0.5);
        c.fillRect(r * 0.2, -r * 0.45, r * 0.18, r * 0.5);
        break;
      }
      case 'hand': {
        /* open palm — four fingers, thumb and a filled palm */
        c.lineWidth = Math.max(1.6, r * 0.24);
        c.lineCap = 'round';
        var fy = [-0.92, -1.02, -0.94, -0.80];
        for (i = 0; i < 4; i++) {
          var fx = -r * 0.50 + i * r * 0.33;
          c.beginPath();
          c.moveTo(fx, r * 0.34);
          c.lineTo(fx + (i - 1.5) * r * 0.05, fy[i] * r);
          c.stroke();
        }
        c.beginPath();
        c.moveTo(-r * 0.60, r * 0.40);
        c.lineTo(-r * 0.98, r * 0.02);
        c.stroke();
        c.beginPath();
        c.ellipse(0, r * 0.58, r * 0.60, r * 0.40, 0, 0, Math.PI * 2);
        c.fill();
        break;
      }
      case 'snap': {
        c.beginPath(); c.arc(-r * 0.2, 0, r * 0.34, 0, Math.PI * 2); c.fill();
        c.beginPath(); c.arc(r * 0.26, -r * 0.1, r * 0.26, 0, Math.PI * 2); c.fill();
        c.beginPath();
        for (i = 0; i < 3; i++) {
          a = -0.5 + i * 0.5;
          c.moveTo(r * 0.6, -r * 0.4);
          c.lineTo(r * (0.6 + 0.45 * Math.cos(a)), -r * 0.4 - r * 0.45 * Math.sin(a));
        }
        c.stroke();
        break;
      }
      case 'portal': {
        c.save(); c.scale(1, 0.55);
        c.beginPath(); c.arc(0, 0, r * 0.9, 0, Math.PI * 2); c.stroke();
        c.beginPath(); c.arc(0, 0, r * 0.6, 0, Math.PI * 2); c.stroke();
        c.restore();
        break;
      }
      case 'wave': {
        c.beginPath();
        for (i = 0; i <= 24; i++) {
          x = -r + (i / 24) * r * 2;
          y = Math.sin(i / 24 * Math.PI * 2) * r * 0.4;
          i ? c.lineTo(x, y) : c.moveTo(x, y);
        }
        c.stroke();
        break;
      }
      case 'sun': {
        c.beginPath(); c.arc(0, 0, r * 0.45, 0, Math.PI * 2); c.fill();
        for (i = 0; i < 8; i++) {
          a = i * Math.PI / 4;
          c.beginPath();
          c.moveTo(Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62);
          c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
          c.stroke();
        }
        break;
      }
      case 'gem': {
        c.beginPath();
        c.moveTo(0, -r * 0.9); c.lineTo(r * 0.8, -r * 0.1); c.lineTo(0, r * 0.9);
        c.lineTo(-r * 0.8, -r * 0.1); c.closePath(); c.stroke();
        c.globalAlpha = 0.4; c.fill();
        break;
      }
      case 'eye': {
        c.beginPath();
        c.moveTo(-r * 0.9, 0);
        c.quadraticCurveTo(0, -r * 0.85, r * 0.9, 0);
        c.quadraticCurveTo(0, r * 0.85, -r * 0.9, 0);
        c.stroke();
        c.beginPath(); c.arc(0, 0, r * 0.3, 0, Math.PI * 2); c.fill();
        break;
      }
      default: {
        c.beginPath(); c.arc(0, 0, r * 0.7, 0, Math.PI * 2); c.stroke();
      }
    }
    c.restore();
  }

  /* neon badge that floats beside the performer */
  function badge(e, dx, dy, kind, color, sc) {
    var r = e.size * 0.092 * (sc || 1);
    var x = fitX(e, SXn(e, dx), r * 1.36);
    var y = fitY(e, SYn(e, dy) + Math.sin(e.t * 2.6 + dx * 4) * e.size * 0.014, r * 1.36);
    var c = e.ctx;
    glowAt(e, x, y, r * 2.5, (0.30 + 0.35 * e.flash) * e.a);
    c.save();
    c.translate(x, y);
    c.rotate(Math.sin(e.t * 2.2 + dy * 3) * 0.07);
    c.globalAlpha = e.a;
    c.beginPath();
    for (var i = 0; i < 6; i++) {
      var a = -Math.PI / 2 + i * Math.PI / 3;
      var px = Math.cos(a) * r, py = Math.sin(a) * r;
      i ? c.lineTo(px, py) : c.moveTo(px, py);
    }
    c.closePath();
    c.fillStyle = 'rgba(6,8,18,.74)';
    c.fill();
    c.strokeStyle = color;
    c.lineWidth = Math.max(1.2, r * 0.09);
    c.stroke();
    /* corner ticks */
    c.globalAlpha = e.a * 0.8;
    c.beginPath();
    for (i = 0; i < 3; i++) {
      var aa = -Math.PI / 2 + i * Math.PI * 2 / 3 + Math.PI / 6;
      c.moveTo(Math.cos(aa) * r * 1.06, Math.sin(aa) * r * 1.06);
      c.lineTo(Math.cos(aa) * r * 1.32, Math.sin(aa) * r * 1.32);
    }
    c.stroke();
    c.globalAlpha = e.a;
    glyph(c, kind, r * 0.58, color);
    c.restore();
  }

  /* expanding hit ring + radial spokes at a point */
  function burstAt(e, dx, dy, color, scale) {
    var x = SXn(e, dx), y = SYn(e, dy);
    var k = clamp(e.hitAge / 0.5, 0, 1);
    var rr = e.size * 0.10 * (scale || 1) * (0.4 + k * 1.5);
    var c = e.ctx;
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.globalAlpha = (1 - k) * 0.75 * e.a;
    c.strokeStyle = color;
    c.lineWidth = Math.max(1, e.size * 0.012 * (1 - k) + 0.6);
    c.beginPath(); c.arc(x, y, rr, 0, Math.PI * 2); c.stroke();
    for (var i = 0; i < 6; i++) {
      var a = i * Math.PI / 3 + e.hitAge * 2;
      c.beginPath();
      c.moveTo(x + Math.cos(a) * rr * 0.9, y + Math.sin(a) * rr * 0.9);
      c.lineTo(x + Math.cos(a) * rr * (1.5 + 0.4 * Math.sin(e.t * 8)), y + Math.sin(a) * rr * (1.5 + 0.4 * Math.sin(e.t * 8)));
      c.stroke();
    }
    c.restore();
  }

  /* camera flash — painted onto the body silhouette (never a full-canvas wash) */
  function cameraFlash(e, alpha) {
    e.flashBody = Math.max(e.flashBody || 0, clamp(alpha * (0.3 + 0.7 * (1 - clamp(e.hitAge / 0.45, 0, 1))), 0, 1));
    sparksAround(e, 0, 0.80, 6, 0.14, '#ffffff');
  }

  function sparksAround(e, dx, dy, n, rad, color) {
    var x = SXn(e, dx), y = SYn(e, dy);
    var c = e.ctx;
    c.save();
    c.globalAlpha = e.a;
    for (var i = 0; i < n; i++) {
      var a = e.t * 1.6 + i * Math.PI * 2 / n;
      var rr = e.size * rad * (0.85 + 0.15 * Math.sin(e.t * 3 + i));
      var sr = e.size * 0.02 + 4;
      c.save();
      c.translate(fitX(e, x + Math.cos(a) * rr, sr), fitY(e, y + Math.sin(a) * rr * 0.8, sr));
      c.rotate(a);
      glyph(c, i % 2 ? 'star4' : 'star', e.size * 0.014 * (1 + 0.3 * Math.sin(e.t * 5 + i)), color);
      c.restore();
    }
    c.restore();
  }

  function heartsUp(e, n, color) {
    var c = e.ctx;
    c.save();
    for (var i = 0; i < n; i++) {
      var ph = mod1(e.t * 0.42 + i / n);
      var x = e.cx + Math.sin(ph * 5 + i * 1.7) * e.size * 0.22 + e.mx * 0.4;
      var y = e.feetY - e.size * (0.05 + ph * 0.85);
      var s = e.size * 0.03 * (0.7 + 0.5 * Math.sin(ph * 6 + i));
      c.globalAlpha = Math.sin(Math.PI * ph) * 0.85 * e.a;
      c.save();
      c.translate(x, y);
      c.rotate(Math.sin(ph * 4 + i) * 0.3);
      glyph(c, 'heart', s, i % 2 ? color : '#ff9ec7');
      c.restore();
    }
    c.restore();
  }

  function petalsDown(e, n, color) {
    var c = e.ctx;
    c.save();
    for (var i = 0; i < n; i++) {
      var ph = mod1(e.t * 0.20 + i / n);
      var x = e.cx + Math.sin(ph * 3 + i * 2.1) * e.size * 0.40;
      var y = e.feetY - e.size * (0.98 - ph * 0.96);
      c.globalAlpha = Math.sin(Math.PI * ph) * 0.8 * e.a;
      c.save();
      c.translate(x, y);
      c.rotate(ph * 6 + i);
      glyph(c, 'petal', e.size * 0.026, color);
      c.restore();
    }
    c.restore();
  }

  function confetti(e, n) {
    var c = e.ctx;
    var cols = [PINK, GOLD, CYAN, VIOLET, GREEN];
    c.save();
    for (var i = 0; i < n; i++) {
      var ph = mod1(e.t * 0.35 + i / n);
      var x = e.cx + Math.sin(ph * 4 + i) * e.size * 0.30;
      var y = e.feetY - e.size * (0.99 - ph * 0.99);
      c.globalAlpha = Math.sin(Math.PI * ph) * 0.85 * e.a;
      c.fillStyle = cols[i % cols.length];
      c.save();
      c.translate(x, y);
      c.rotate(ph * 9 + i);
      c.fillRect(-e.size * 0.008, -e.size * 0.016, e.size * 0.016, e.size * 0.032);
      c.restore();
    }
    c.restore();
  }

  function holoScreen(e, dx, dy, w, h, color) {
    var x = SXn(e, dx), y = SYn(e, dy);
    var c = e.ctx;
    var W = e.size * w, H = e.size * h;
    c.save();
    c.globalAlpha = e.a * 0.9;
    c.translate(x, y);
    c.rotate(-0.06 + Math.sin(e.t * 0.7) * 0.02);
    c.fillStyle = hexA(color, 0.10);
    c.fillRect(-W / 2, -H / 2, W, H);
    c.strokeStyle = hexA(color, 0.85);
    c.lineWidth = Math.max(1, e.size * 0.006);
    c.strokeRect(-W / 2, -H / 2, W, H);
    /* text lines */
    c.fillStyle = hexA(color, 0.55);
    for (var i = 0; i < 5; i++) {
      var lw = W * (0.25 + 0.22 * ((i * 7 + Math.floor(e.t * 3)) % 4) / 3);
      c.fillRect(-W / 2 + W * 0.08, -H / 2 + H * (0.16 + i * 0.16), lw, Math.max(1, H * 0.055));
    }
    /* scan line */
    var sy = -H / 2 + mod1(e.t * 0.6) * H;
    c.globalAlpha = e.a * 0.35;
    c.fillStyle = hexA('#ffffff', 0.5);
    c.fillRect(-W / 2, sy, W, Math.max(1, H * 0.03));
    c.restore();
  }

  function holoKeyboard(e, dx, dy, w, color) {
    var x = SXn(e, dx), y = SYn(e, dy);
    var c = e.ctx;
    var W = e.size * w, H = e.size * 0.16;
    var beat = Math.floor(e.beat * 2);
    c.save();
    c.globalAlpha = e.a * 0.95;
    c.translate(x, y);
    c.rotate(-0.10);
    c.fillStyle = hexA(color, 0.12);
    c.fillRect(-W / 2, -H / 2, W, H);
    c.strokeStyle = hexA(color, 0.8);
    c.lineWidth = Math.max(1, e.size * 0.005);
    c.strokeRect(-W / 2, -H / 2, W, H);
    var rows = 3, cols = 7;
    for (var r = 0; r < rows; r++) {
      for (var i = 0; i < cols; i++) {
        var kw = W / cols, kh = H / rows;
        var lit = ((r * cols + i + beat * 3) % 11) < 3;
        c.globalAlpha = e.a * (lit ? 0.95 : 0.35);
        c.fillStyle = lit ? hexA('#ffffff', 0.75) : hexA(color, 0.35);
        c.fillRect(-W / 2 + i * kw + kw * 0.14, -H / 2 + r * kh + kh * 0.18, kw * 0.72, kh * 0.6);
      }
    }
    c.restore();
  }

  function codeRain(e, dx, dy, w, h, color) {
    var x = SXn(e, dx), y = SYn(e, dy);
    var c = e.ctx;
    var W = e.size * w, H = e.size * h;
    c.save();
    c.globalAlpha = e.a;
    c.translate(x, y);
    for (var i = 0; i < 6; i++) {
      var colX = -W / 2 + (i + 0.5) * W / 6;
      var off = mod1(e.t * (0.35 + i * 0.05) + i * 0.31);
      for (var k = 0; k < 5; k++) {
        var yy = -H / 2 + ((off + k / 5) % 1) * H;
        c.globalAlpha = e.a * (0.22 + 0.55 * (k / 5));
        c.fillStyle = color;
        c.fillRect(colX - W * 0.03, yy, W * 0.06, H * 0.035);
      }
    }
    c.restore();
  }

  function noteWaves(e, dx, dy, color) {
    var x = SXn(e, dx), y = SYn(e, dy);
    var c = e.ctx;
    c.save();
    c.globalCompositeOperation = 'lighter';
    for (var i = 0; i < 3; i++) {
      var k = mod1(e.t * 0.75 + i / 3);
      c.globalAlpha = (1 - k) * 0.7 * e.a;
      c.strokeStyle = color;
      c.lineWidth = Math.max(1, e.size * 0.008);
      c.beginPath();
      c.arc(x, y, radius(e.size * (0.05 + k * 0.17)), Math.PI * 1.15, Math.PI * 1.85);
      c.stroke();
    }
    c.restore();
  }

  function magicCircle(e, dx, dy, rad, color) {
    var x = SXn(e, dx), y = SYn(e, dy);
    var c = e.ctx;
    var r = e.size * rad;
    c.save();
    c.globalAlpha = e.a * 0.9;
    c.translate(x, y);
    c.scale(1, 0.34);
    c.rotate(e.t * 0.8);
    c.strokeStyle = hexA(color, 0.9);
    c.lineWidth = Math.max(1, e.size * 0.006);
    c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.arc(0, 0, r * 0.78, 0, Math.PI * 2); c.stroke();
    for (var i = 0; i < 6; i++) {
      var a = i * Math.PI / 3;
      c.beginPath();
      c.moveTo(Math.cos(a) * r * 0.78, Math.sin(a) * r * 0.78);
      c.lineTo(Math.cos(a + Math.PI * 2 / 3) * r * 0.78, Math.sin(a + Math.PI * 2 / 3) * r * 0.78);
      c.stroke();
    }
    c.restore();
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.globalAlpha = e.a * 0.55;
    c.translate(x, y); c.scale(1, 0.34);
    c.fillStyle = hexA(color, 0.10);
    c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.fill();
    c.restore();
  }

  function cardsOrbit(e, n, color, dy0) {
    var c = e.ctx;
    for (var i = 0; i < n; i++) {
      var a = e.t * 0.9 + i * Math.PI * 2 / n;
      var x = e.cx + Math.cos(a) * e.size * 0.30 + e.mx * 0.5;
      var y = SYn(e, (dy0 || 0.62) + Math.sin(a) * 0.06);
      c.save();
      c.globalAlpha = e.a * (0.6 + 0.4 * Math.sin(a));
      c.translate(x, y);
      c.rotate(Math.sin(a) * 0.6 + e.t * 0.5);
      glyph(c, 'card', e.size * 0.042, color);
      c.restore();
    }
  }

  function speedStreaks(e, color) {
    var c = e.ctx;
    c.save();
    c.globalCompositeOperation = 'lighter';
    for (var i = 0; i < 7; i++) {
      var ph = mod1(e.t * 1.7 + i / 7);
      var y = e.feetY - e.size * (0.10 + 0.85 * ((i * 0.37) % 1));
      var len = e.size * 0.14 * (0.4 + 0.6 * Math.sin(Math.PI * ph));
      var dir = i % 2 ? 1 : -1;
      var x0 = e.cx + dir * e.size * (0.10 + 0.20 * ph);
      c.globalAlpha = (1 - ph) * 0.55 * e.a;
      c.strokeStyle = hexA(color, 0.9);
      c.lineWidth = Math.max(1, e.size * 0.007);
      c.beginPath();
      c.moveTo(x0, y); c.lineTo(x0 + dir * len, y);
      c.stroke();
    }
    c.restore();
  }

  function glitchStrips(e, color) {
    var c = e.ctx;
    var W = e.size * 0.46, H = e.size * 0.90;
    var x0 = e.cx - W / 2 + e.mx * 0.55, y0 = e.feetY - H;
    c.save();
    for (var i = 0; i < 5; i++) {
      var on = ((Math.floor(e.t * 9) + i * 3) % 7) < 3;
      if (!on) continue;
      var yy = y0 + mod1(i * 0.19 + 0.2 * mod1(e.t * 0.9 / 0.2)) * H;
      var hh = e.size * (0.012 + 0.02 * ((i * 5) % 3) / 2);
      var dxo = ((i % 2 ? 1 : -1) * e.size * 0.02) * (0.4 + ((i * 3) % 5) / 4);
      c.globalAlpha = e.a * 0.55;
      c.fillStyle = i % 2 ? hexA(color, 0.6) : hexA(MAGENTA, 0.45);
      c.fillRect(x0 + dxo, yy, W, hh);
    }
    c.restore();
  }

  function auroraRibbons(e, color, color2) {
    var c = e.ctx;
    c.save();
    c.globalCompositeOperation = 'lighter';
    for (var k = 0; k < 3; k++) {
      c.beginPath();
      for (var i = 0; i <= 20; i++) {
        var p = i / 20;
        var x = e.cx - e.size * 0.40 + p * e.size * 0.8;
        var y = e.feetY - e.size * (0.95 + k * 0.05) + Math.sin(p * 6 + e.t * (1.1 + k * 0.3) + k) * e.size * 0.05;
        i ? c.lineTo(x, y) : c.moveTo(x, y);
      }
      c.globalAlpha = e.a * (0.42 - k * 0.08);
      c.strokeStyle = k % 2 ? color2 : color;
      c.lineWidth = e.size * (0.035 - k * 0.008);
      c.lineCap = 'round';
      c.stroke();
    }
    c.restore();
  }

  function crownFloat(e, color) {
    var x = e.cx + e.mx * 0.6, y = fitY(e, SYn(e, 0.99) + Math.sin(e.t * 2) * e.size * 0.012, e.size * 0.09);
    var c = e.ctx;
    glowAt(e, x, y, e.size * 0.16, 0.4 * e.a);
    c.save();
    c.globalAlpha = e.a;
    c.translate(x, y);
    c.rotate(Math.sin(e.t * 1.4) * 0.06);
    glyph(c, 'crown', e.size * 0.075, color);
    c.restore();
  }

  function topHat(e, color) {
    var x = e.cx + e.mx * 0.6, y = fitY(e, SYn(e, 0.995) + Math.sin(e.t * 2.4) * e.size * 0.02, e.size * 0.09);
    var c = e.ctx;
    c.save();
    c.globalAlpha = e.a;
    c.translate(x, y);
    c.rotate(0.10 + Math.sin(e.t * 2) * 0.05);
    glyph(c, 'hat', e.size * 0.075, '#1a1030');
    c.strokeStyle = hexA(color, 0.95);
    c.lineWidth = Math.max(1, e.size * 0.006);
    c.beginPath(); c.ellipse(0, e.size * 0.0375, e.size * 0.075, e.size * 0.018, 0, 0, Math.PI * 2); c.stroke();
    c.restore();
  }

  function trophyFloat(e, color) {
    var x = fitX(e, SXn(e, 0.24), e.size * 0.09), y = fitY(e, SYn(e, 0.72) + Math.sin(e.t * 2.2) * e.size * 0.02, e.size * 0.09);
    var c = e.ctx;
    glowAt(e, x, y, e.size * 0.16, 0.35 * e.a);
    c.save();
    c.globalAlpha = e.a;
    c.translate(x, y);
    glyph(c, 'trophy', e.size * 0.062, color);
    c.restore();
  }

  function shieldHex(e, color) {
    var x = e.cx + e.mx * 0.6, y = SYn(e, 0.55);
    var c = e.ctx;
    var r = e.size * 0.26;
    c.save();
    c.globalAlpha = e.a * (0.5 + 0.4 * Math.sin(e.t * 3));
    c.strokeStyle = hexA(color, 0.85);
    c.lineWidth = Math.max(1, e.size * 0.008);
    c.beginPath();
    for (var i = 0; i < 6; i++) {
      var a = -Math.PI / 2 + i * Math.PI / 3;
      i ? c.lineTo(Math.cos(a) * r, y / y * 0 + Math.sin(a) * r) : c.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    c.closePath();
    c.translate(x, y);
    c.stroke();
    c.globalAlpha = e.a * 0.10;
    c.fillStyle = hexA(color, 0.5);
    c.fill();
    c.restore();
  }

  function radarPulse(e, color) {
    var x = fitX(e, SXn(e, 0.24), e.size * 0.30), y = fitY(e, SYn(e, 0.80), e.size * 0.30);
    var c = e.ctx;
    c.save();
    c.globalCompositeOperation = 'lighter';
    for (var i = 0; i < 3; i++) {
      var k = mod1(e.t * 0.55 + i / 3);
      c.globalAlpha = (1 - k) * 0.55 * e.a;
      c.strokeStyle = color;
      c.lineWidth = Math.max(1, e.size * 0.007);
      c.beginPath(); c.arc(x, y, radius(e.size * (0.03 + k * 0.26)), 0, Math.PI * 2); c.stroke();
    }
    c.restore();
  }

  function glassesGlint(e) {
    var x = e.cx + e.mx * 0.6, y = fitY(e, SYn(e, 0.85), e.size * 0.06);
    var c = e.ctx;
    var g = 0.5 + 0.5 * Math.sin(e.t * 5);
    glowAt(e, x, y, e.size * (0.05 + 0.03 * g), 0.55 * e.a);
    c.save();
    c.globalAlpha = e.a;
    c.translate(x, y);
    c.rotate(e.t);
    glyph(c, 'star4', e.size * (0.030 + 0.012 * g), '#ffffff');
    c.restore();
  }

  function flameFeet(e, color) {
    var c = e.ctx;
    c.save();
    c.globalCompositeOperation = 'lighter';
    for (var i = 0; i < 5; i++) {
      var ph = mod1(e.t * 1.1 + i / 5);
      var x = e.cx + e.mx * 0.5 + (i - 2) * e.size * 0.075;
      var y = e.feetY - e.size * 0.02 - ph * e.size * 0.16;
      c.globalAlpha = (1 - ph) * 0.6 * e.a;
      c.save();
      c.translate(x, y);
      glyph(c, 'flame', e.size * (0.030 + 0.02 * (1 - ph)), i % 2 ? color : '#ffb347');
      c.restore();
    }
    c.restore();
  }

  function boltZap(e, color) {
    var c = e.ctx;
    c.save();
    c.globalCompositeOperation = 'lighter';
    var on = (Math.floor(e.t * 7) % 3) !== 0;
    if (on) {
      c.globalAlpha = (0.55 + 0.4 * e.flash) * e.a;
      c.strokeStyle = color;
      c.lineWidth = Math.max(1.2, e.size * 0.009);
      c.beginPath();
      var x = e.cx + e.size * 0.22, y = SYn(e, 0.92);
      c.moveTo(x, y);
      for (var i = 1; i <= 5; i++) {
        c.lineTo(x + (i % 2 ? 1 : -1) * e.size * 0.035, y + i * e.size * 0.075);
      }
      c.stroke();
    }
    c.restore();
  }

  function spotlightBeam(e, color) {
    var c = e.ctx;
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.globalAlpha = 0.45 * e.a;
    var x = e.cx + e.mx * 0.4;
    var g = c.createLinearGradient(x, 0, x, e.feetY);
    g.addColorStop(0, hexA(color, 0.35));
    g.addColorStop(1, hexA(color, 0.02));
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(x - e.size * 0.04, 0);
    c.lineTo(x + e.size * 0.04, 0);
    c.lineTo(x + e.size * 0.30, e.feetY);
    c.lineTo(x - e.size * 0.30, e.feetY);
    c.closePath();
    c.fill();
    c.restore();
  }

  /* ======================================================================
     ACTION CATALOG — every move owns a glyph, a prop and a body bias
     ====================================================================== */
  var ACT = {};
  function AC(id, ko, em, body, draw) { ACT[id] = { id: id, ko: ko, em: em, body: body || {}, draw: draw }; }

  /* ---- male signature moves ---- */
  AC('vsign', '손 브이', '✌️', { rot: -2.6, x: -5, turn: -0.12 }, function (e) {
    badge(e, 0.24, 0.66, 'v', CYAN);
    cameraFlash(e, 0.55);
    sparksAround(e, 0.30, 0.66, 4, 0.09, CYAN);
  });
  AC('micspin', '마이크 스핀', '🎤', { rot: 1.8, x: 3, turn: 0.10 }, function (e) {
    badge(e, 0.24, 0.62, 'mic', GOLD);
    noteWaves(e, 0.30, 0.62, GOLD);
  });
  AC('hiphop', '힙합 스텝', '🕺', { rot: 0, x: 0, y: 0 }, function (e) {
    badge(e, -0.24, 0.50, 'wave', MAGENTA);
    dustPuff(e);
  });
  AC('highfive', '하이파이브', '✋', { rot: -1.8, x: -3 }, function (e) {
    badge(e, -0.24, 0.70, 'hand', GREEN);
    burstAt(e, -0.32, 0.70, GREEN, 0.8);
  });
  AC('punch', '주먹지르기', '👊', { rot: 3.0, x: 8, turn: 0.12 }, function (e) {
    badge(e, 0.24, 0.58, 'fist', '#ff8a5c');
    burstAt(e, 0.28, 0.58, '#ff8a5c', 1.1);
  });
  AC('kick', '발차기', '🦵', { rot: -5.5, x: -9, turn: -0.16 }, function (e) {
    badge(e, 0.22, 0.26, 'leg', '#ffe066');
    arcSweep(e, '#ffe066');
  });
  AC('guard', '파워 가드', '🛡️', { rot: 0, y: 2 }, function (e) {
    badge(e, 0, 0.52, 'shield', CYAN);
    shieldHex(e, CYAN);
  });
  AC('uppercut', '어퍼컷 임팩트', '💥', { rot: -2, y: -4 }, function (e) {
    badge(e, 0.20, 0.74, 'fist', GOLD);
    burstAt(e, 0.20, 0.80, GOLD, 1.3);
  });
  AC('trophy', '트로피 세리머니', '🏆', { rot: 2.4, x: 4 }, function (e) {
    trophyFloat(e, GOLD);
    confetti(e, 10);
  });
  AC('dash', '스피드 대시', '💨', { rot: -3.4, x: -12 }, function (e) {
    speedStreaks(e, CYAN);
    badge(e, -0.24, 0.60, 'bolt', CYAN);
  });
  AC('fistpump', '피스트 펌프', '✊', { rot: -3, y: -2 }, function (e) {
    badge(e, 0.22, 0.72, 'fist', MAGENTA);
    sparksAround(e, 0.26, 0.72, 5, 0.07, MAGENTA);
  });
  AC('magic', '마술', '🎩', { rot: 1.2, turn: 0.08 }, function (e) {
    topHat(e, VIOLET);
    cardsOrbit(e, 3, VIOLET, 0.60);
    magicCircle(e, 0, 0.0, 0.30, VIOLET);
  });
  AC('cardtrick', '카드 트릭', '🃏', { rot: -1.4, x: -3 }, function (e) {
    cardsOrbit(e, 5, CYAN, 0.62);
    badge(e, 0.24, 0.58, 'card', CYAN);
  });
  AC('skate', '스케이트 턴', '🛹', { rot: -2.6, x: -6 }, function (e) {
    badge(e, 0.24, 0.14, 'skate', GREEN);
    speedStreaks(e, GREEN);
  });
  AC('typing', '컴퓨터 타자치기', '⌨️', { rot: -1.2, y: 1.5 }, function (e) {
    holoKeyboard(e, 0, 0.40, 0.42, ICE);
    holoScreen(e, 0.02, 0.72, 0.34, 0.20, CYAN);
    badge(e, -0.24, 0.62, 'keyboard', CYAN, 0.9);
  });
  AC('matrix', '코딩 매트릭스', '💾', { rot: 0, y: 1 }, function (e) {
    codeRain(e, -0.22, 0.52, 0.30, 0.60, GREEN);
    badge(e, 0.24, 0.62, 'code', GREEN);
  });
  AC('headphone', '헤드폰 그루브', '🎧', { rot: 0.8, x: 2 }, function (e) {
    badge(e, -0.24, 0.80, 'headphone', VIOLET);
    noteWaves(e, -0.30, 0.80, VIOLET);
  });
  AC('fingersnap', '핑거 스냅', '🫰', { rot: 2, x: 3 }, function (e) {
    badge(e, 0.24, 0.60, 'snap', GOLD);
    sparksAround(e, 0.30, 0.60, 4, 0.07, GOLD);
  });
  AC('glitch', '우주 글리치', '⚡', { rot: -2, x: -4, turn: -0.1 }, function (e) {
    glitchStrips(e, VIOLET);
    boltZap(e, VIOLET);
    badge(e, 0.24, 0.68, 'bolt', VIOLET);
  });
  AC('crown', '황금 왕관', '👑', { rot: 0.6, y: -2 }, function (e) {
    crownFloat(e, GOLD);
    sparksAround(e, 0, 0.95, 6, 0.16, GOLD);
  });
  AC('finale', '전설 피날레', '🔥', { rot: 0, y: -3 }, function (e) {
    flameFeet(e, '#ff8a5c');
    confetti(e, 12);
    badge(e, 0, 0.76, 'star', GOLD, 1.1);
  });
  AC('dimensionpunch', '차원 펀치', '👊', { rot: 3.4, x: 10, turn: 0.14 }, function (e) {
    badge(e, 0.22, 0.56, 'portal', VIOLET);
    burstAt(e, 0.26, 0.56, VIOLET, 1.4);
  });
  AC('sunburst', '태양 폭발', '☀️', { rot: 1.4, y: -2 }, function (e) {
    badge(e, 0.24, 0.76, 'sun', GOLD);
    sparksAround(e, 0.28, 0.76, 6, 0.13, GOLD);
  });
  AC('wavecall', '물결 부르기', '🌊', { rot: -1.2, x: -3 }, function (e) {
    badge(e, -0.24, 0.56, 'wave', CYAN);
    noteWaves(e, -0.30, 0.56, CYAN);
  });
  AC('conduct', '별빛 지휘', '✨', { rot: 0, y: 0 }, function (e) {
    badge(e, -0.24, 0.72, 'baton', GOLD);
    sparksAround(e, -0.28, 0.72, 5, 0.11, GOLD);
  });

  /* ---- female signature moves ---- */
  AC('cute', '귀여운 척', '🥺', { rot: -1.6, x: -2 }, function (e) {
    cheekSparkle(e);
    starsFloat(e, PINK);
  });
  AC('heart', '손 하트', '🫰', { rot: 1.8, x: 2 }, function (e) {
    badge(e, 0.24, 0.68, 'heart', PINK);
    heartsUp(e, 6, PINK);
  });
  AC('ribbon', '리본 스파클', '🎀', { rot: -1.2, x: -2 }, function (e) {
    badge(e, -0.24, 0.72, 'ribbon', '#ff9ec7');
    sparksAround(e, -0.30, 0.72, 5, 0.10, '#ff9ec7');
  });
  AC('candyjump', '캔디 점프', '🍬', { rot: 0, y: -2 }, function (e) {
    badge(e, 0.24, 0.60, 'candy', '#ff8fb1');
    heartsUp(e, 4, '#ff8fb1');
  });
  AC('wink', '아이돌 윙크', '😉', { rot: -1.8, x: -2, turn: -0.08 }, function (e) {
    glassesGlint(e);
    cameraFlash(e, 0.7);
    badge(e, 0.24, 0.82, 'eye', PINK, 0.85);
  });
  AC('spotturn', '스포트라이트 턴', '🌟', { rot: 0, turn: 0.14 }, function (e) {
    spotlightBeam(e, GOLD);
    badge(e, -0.24, 0.78, 'star', GOLD);
  });
  AC('dancefinale', '댄스 피날레', '💃', { rot: 0, y: -2 }, function (e) {
    confetti(e, 12);
    sparksAround(e, 0, 0.70, 6, 0.22, PINK);
    badge(e, 0.24, 0.74, 'star4', PINK);
  });
  AC('piano', '피아노 연주', '🎹', { rot: -0.8, y: 1 }, function (e) {
    holoKeyboard(e, 0, 0.42, 0.40, '#bfe9ff');
    badge(e, -0.24, 0.62, 'piano', '#bfe9ff');
  });
  AC('blossom', '벚꽃 흩날리기', '🌸', { rot: -1.2, x: -2 }, function (e) {
    petalsDown(e, 10, '#ffb3d1');
    badge(e, 0.24, 0.70, 'petal', '#ffb3d1');
  });
  AC('heartwave', '하트 웨이브', '💖', { rot: 2, x: 3 }, function (e) {
    heartsUp(e, 7, '#ff5d9e');
    noteWaves(e, 0.28, 0.62, PINK);
  });
  AC('starcircle', '별빛 마법진', '✨', { rot: 0.8, turn: 0.07 }, function (e) {
    magicCircle(e, 0, 0, 0.34, '#c8b6ff');
    sparksAround(e, 0, 0.92, 5, 0.14, '#c8b6ff');
  });
  AC('moonturn', '달빛 턴', '🌙', { rot: -2.2, x: -4, turn: -0.12 }, function (e) {
    badge(e, -0.24, 0.84, 'moon', '#c7d2fe');
    spotlightBeam(e, '#c7d2fe');
  });
  AC('levitate', '카드 공중부양', '🃏', { rot: -0.8, x: -2 }, function (e) {
    cardsOrbit(e, 4, '#ff9ec7', 0.66);
    badge(e, 0.24, 0.78, 'card', '#ff9ec7');
  });
  AC('holoanalyze', '홀로그램 분석', '💻', { rot: -1.0, y: 1 }, function (e) {
    holoScreen(e, 0, 0.66, 0.36, 0.22, CYAN);
    badge(e, -0.24, 0.58, 'screen', CYAN);
  });
  AC('glasses', '안경 반짝', '👓', { rot: 0.6, x: 1 }, function (e) {
    glassesGlint(e);
    badge(e, 0.24, 0.80, 'glasses', ICE, 0.85);
  });
  AC('signal', '시그널 체크', '📡', { rot: 0, y: 0 }, function (e) {
    radarPulse(e, CYAN);
    badge(e, 0.24, 0.76, 'radar', CYAN);
  });
  AC('aurora', '오로라 마법', '🌌', { rot: 0, y: -1 }, function (e) {
    auroraRibbons(e, '#38f9d7', '#a06bff');
    badge(e, 0.24, 0.66, 'star4', '#38f9d7');
  });
  AC('specialturn', '스페셜 턴', '💫', { rot: 0, turn: 0.16 }, function (e) {
    sparksAround(e, 0, 0.55, 7, 0.28, '#c8b6ff');
    spotlightBeam(e, '#c8b6ff');
  });
  AC('sparklerain', '스파클 레인', '✨', { rot: -0.8, x: -1 }, function (e) {
    sparksAround(e, 0, 0.5, 8, 0.26, ICE);
    badge(e, 0.24, 0.70, 'star', ICE);
  });

  function dustPuff(e) {
    var c = e.ctx;
    c.save();
    c.globalCompositeOperation = 'lighter';
    for (var i = 0; i < 4; i++) {
      var k = mod1(e.t * 1.2 + i / 4);
      c.globalAlpha = (1 - k) * 0.5 * e.a;
      c.strokeStyle = hexA(MAGENTA, 0.8);
      c.lineWidth = Math.max(1, e.size * 0.008);
      c.beginPath();
      c.ellipse(e.cx + e.mx * 0.5, e.feetY, radius(e.size * (0.08 + k * 0.20)), radius(e.size * (0.02 + k * 0.05)), 0, 0, Math.PI * 2);
      c.stroke();
    }
    c.restore();
  }
  function arcSweep(e, color) {
    var c = e.ctx;
    var x = e.cx + e.mx * 0.5, y = e.feetY - e.size * 0.12;
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.globalAlpha = (0.35 + 0.5 * (1 - clamp(e.hitAge / 0.5, 0, 1))) * e.a;
    c.strokeStyle = color;
    c.lineWidth = Math.max(1.4, e.size * 0.012);
    c.beginPath();
    c.arc(x, y, e.size * 0.30, Math.PI * 0.08, Math.PI * 0.92);
    c.stroke();
    c.globalAlpha *= 0.5;
    c.beginPath();
    c.arc(x, y, e.size * 0.40, Math.PI * 0.15, Math.PI * 0.85);
    c.stroke();
    c.restore();
  }
  function starsFloat(e, color) {
    var c = e.ctx;
    c.save();
    c.globalAlpha = e.a;
    for (var i = 0; i < 5; i++) {
      var a = e.t * 1.1 + i * Math.PI * 2 / 5;
      var x = e.cx + e.mx * 0.55 + Math.cos(a) * e.size * 0.26;
      var y = e.feetY - e.size * (0.55 + Math.sin(a) * 0.22);
      c.save();
      c.translate(x, y);
      c.rotate(a * 0.6);
      glyph(c, i % 2 ? 'star4' : 'star', e.size * 0.026, i % 2 ? color : '#fff0f6');
      c.restore();
    }
    c.restore();
  }
  function cheekSparkle(e) {
    var c = e.ctx;
    var pulse = 0.5 + 0.5 * Math.sin(e.t * 4);
    glowAt(e, e.cx - e.size * 0.05 + e.mx * 0.6, SYn(e, 0.84), e.size * (0.05 + 0.02 * pulse), 0.5 * e.a);
    glowAt(e, e.cx + e.size * 0.05 + e.mx * 0.6, SYn(e, 0.84), e.size * (0.05 + 0.02 * pulse), 0.5 * e.a);
    sparksAround(e, 0, 0.86, 4, 0.10, '#ffd1e6');
  }

  /* ======================================================================
     PER-CHARACTER ACTION SETS — four distinct moves, one per lane
     ====================================================================== */
  var ACTIONS_BY_ID = {
    haru: ['vsign', 'micspin', 'hiphop', 'highfive'],
    mio: ['typing', 'holoanalyze', 'glasses', 'signal'],
    zero: ['typing', 'matrix', 'headphone', 'fingersnap'],
    yuri: ['magic', 'starcircle', 'moonturn', 'levitate'],
    kai: ['punch', 'kick', 'guard', 'uppercut'],
    byeol: ['heart', 'cute', 'ribbon', 'candyjump'],
    noa: ['kick', 'trophy', 'dash', 'fistpump'],
    sera: ['heart', 'wink', 'spotturn', 'dancefinale'],
    ren: ['magic', 'cardtrick', 'vsign', 'skate'],
    arin: ['cute', 'piano', 'blossom', 'heartwave'],
    season_sol: ['sunburst', 'heartwave', 'cute', 'spotturn'],
    season_mireu: ['wavecall', 'matrix', 'guard', 'fingersnap'],
    season_noeul: ['aurora', 'conduct', 'heart', 'specialturn'],
    ubimuhwan: ['glitch', 'crown', 'dimensionpunch', 'finale']
  };
  var MALE_POOL = ['vsign', 'micspin', 'hiphop', 'highfive', 'punch', 'kick', 'guard', 'uppercut',
    'trophy', 'dash', 'fistpump', 'magic', 'cardtrick', 'skate', 'typing', 'matrix', 'headphone',
    'fingersnap', 'glitch', 'crown', 'finale', 'dimensionpunch', 'sunburst', 'wavecall', 'conduct'];
  var FEMALE_POOL = ['cute', 'heart', 'ribbon', 'candyjump', 'wink', 'spotturn', 'dancefinale',
    'piano', 'blossom', 'heartwave', 'magic', 'starcircle', 'moonturn', 'levitate', 'typing',
    'holoanalyze', 'glasses', 'signal', 'aurora', 'conduct', 'specialturn', 'sunburst',
    'wavecall', 'sparklerain', 'trophy'];
  var FEMALE_IDS = { mio: 1, yuri: 1, byeol: 1, sera: 1, arin: 1, season_sol: 1, season_noeul: 1 };
  var GENDER_BY_ID = {};

  function hashStr(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = (h * 16777619) >>> 0; }
    return h >>> 0;
  }
  function actionsFor(c) {
    var id = (typeof c === 'string') ? c : ((c && c.id) || 'haru');
    var gender = (c && c.gender) || GENDER_BY_ID[id] || (FEMALE_IDS[id] ? 'f' : 'm');
    var ids = ACTIONS_BY_ID[id];
    if (!ids && c && c.actions && c.actions.length === 4) ids = c.actions;
    if (!ids) ids = signatureSet(id, gender, {});
    var out = [];
    for (var i = 0; i < 4; i++) {
      var a = ACT[ids[i]] || ACT.vsign;
      out.push({ id: a.id, ko: a.ko, em: a.em });
    }
    return out;
  }
  function actionsOf(id) {
    var V = window.__v7;
    var c = null;
    if (V && V.characters) {
      for (var i = 0; i < V.characters.length; i++) if (V.characters[i].id === id) { c = V.characters[i]; break; }
    }
    return actionsFor(c || id);
  }
  function signatureSet(id, gender, used) {
    var pool = gender === 'f' ? FEMALE_POOL : MALE_POOL;
    var o = hashStr(id) % pool.length;
    for (var tries = 0; tries < pool.length; tries++) {
      var cand = [pool[o], pool[(o + 6) % pool.length], pool[(o + 11) % pool.length], pool[(o + 17) % pool.length]];
      var key = cand.slice().sort().join(',');
      if (!used[key]) { used[key] = 1; return cand; }
      o = (o + 1) % pool.length;
    }
    return [pool[o], pool[(o + 6) % pool.length], pool[(o + 11) % pool.length], pool[(o + 17) % pool.length]];
  }
  var USED_SETS = {};
  function assignAll() {
    var V = window.__v7;
    if (!V || !V.characters) return 0;
    var n = 0;
    var used = {};
    V.characters.forEach(function (c) {
      GENDER_BY_ID[c.id] = c.gender;
      var ids;
      if (ACTIONS_BY_ID[c.id]) ids = ACTIONS_BY_ID[c.id].slice();
      else ids = signatureSet(c.id, c.gender || 'm', used);
      var acts = ids.map(function (k) { var a = ACT[k] || ACT.vsign; return { id: a.id, ko: a.ko, em: a.em }; });
      c.actions = acts.map(function (a) { return a.id; });
      c.actionLabels = acts;
      n++;
    });
    USED_SETS = used;
    return n;
  }

  /* ======================================================================
     SMOOTH MOTION — one spring per channel, scale locked at 1
     ====================================================================== */
  var CHANNELS = ['x', 'y', 'rot', 'sx', 'sy', 'skew', 'turn'];
  function newSpring() {
    var s = {};
    CHANNELS.forEach(function (k) { s[k] = { x: k === 'sx' || k === 'sy' ? 1 : 0, v: 0 }; });
    return s;
  }
  function springTo(key, target, dt, freq, damp) {
    var s = R.sm[key];
    var w = 2 * Math.PI * (freq || 2.0);
    var acc = w * w * (target - s.x) - 2 * (damp || 0.9) * w * s.v;
    s.v += acc * dt;
    s.x += s.v * dt;
    if (!isFinite(s.x)) { s.x = target; s.v = 0; }
  }

  function groove(t, bpm) {
    var beat = t * (bpm || 120) / 60;
    var step = Math.sin(Math.PI * beat / 2);          /* 4-beat step-touch */
    var bounce = Math.sin(Math.PI * beat);            /* one bounce per beat */
    var barTurn = Math.sin(Math.PI * beat / 4 - 0.55);/* faces L bar, R bar */
    var swing = Math.sin(Math.PI * beat + 0.9);
    return {
      x: 19 * step,
      y: -7.5 * bounce + 1.6 * swing,
      rot: 5.0 * step + 1.5 * barTurn,
      sx: 1, sy: 1,
      skew: 0.012 * step,
      turn: 0.19 * barTurn + 0.045 * step,
      aura: 0.45 + 0.35 * (0.5 + 0.5 * Math.sin(Math.PI * 2 * beat)),
      spot: Math.sin(t * 0.33) * 0.16,
      flash: 0
    };
  }

  var HIT = [
    { x: -25, y: 5, rot: -6.4, sx: 1, sy: 1, skew: -0.013, turn: -0.24 },
    { x: 2, y: -24, rot: 1.0, sx: 1, sy: 1, skew: 0.004, turn: 0.03 },
    { x: 6, y: 15, rot: 2.4, sx: 1, sy: 1, skew: 0.008, turn: 0.12 },
    { x: 25, y: 5, rot: 6.4, sx: 1, sy: 1, skew: 0.013, turn: 0.24 }
  ];
  function hitWeight(age) {
    if (age >= R.hitHold) return 0;
    var attack = 0.10, release = Math.max(0.18, R.hitHold - attack);
    if (age < attack) return easeOut(age / attack);
    return 1 - ease((age - attack) / release);
  }

  /* ---- cached stage bitmaps -------------------------------------------- */
  function buildStageBits() {
    var W = R.W, H = R.H;
    if (!W || !H) return;
    var col = colors();
    var key = [W, H, col.c1, col.c2, R.dpr].join('|');
    if (R.stageBitsKey === key) return;
    R.stageBitsKey = key;

    var sd = document.createElement('canvas');
    sd.width = 256; sd.height = 96;
    var sc = sd.getContext('2d');
    var sg = sc.createRadialGradient(128, 48, 4, 128, 48, 126);
    sg.addColorStop(0, 'rgba(0,0,0,.52)');
    sg.addColorStop(0.55, 'rgba(0,0,0,.22)');
    sg.addColorStop(1, 'rgba(0,0,0,0)');
    sc.fillStyle = sg;
    sc.save(); sc.translate(128, 48); sc.scale(1, 0.34);
    sc.beginPath(); sc.arc(0, 0, 126, 0, Math.PI * 2); sc.fill(); sc.restore();
    R.shadow = sd;

    var ac = document.createElement('canvas');
    ac.width = Math.max(2, Math.round(W * 0.9));
    ac.height = Math.max(2, Math.round(H * 0.9));
    var ax = ac.getContext('2d');
    var ag = ax.createRadialGradient(ac.width / 2, ac.height * 0.58, 4,
      ac.width / 2, ac.height * 0.58, ac.height * 0.46);
    ag.addColorStop(0, hexA(col.c2, 0.42));
    ag.addColorStop(0.45, hexA(col.c1, 0.16));
    ag.addColorStop(1, hexA(col.c1, 0));
    ax.fillStyle = ag;
    ax.fillRect(0, 0, ac.width, ac.height);
    R.aura = ac;

    var bc = document.createElement('canvas');
    bc.width = 256; bc.height = 256;
    var bx = bc.getContext('2d');
    var bg = bx.createLinearGradient(0, 0, 0, 256);
    bg.addColorStop(0, hexA(col.c2, 0));
    bg.addColorStop(0.45, hexA(col.c2, 0.20));
    bg.addColorStop(1, hexA(col.c1, 0.52));
    bx.fillStyle = bg; bx.fillRect(0, 0, 256, 256);
    bx.globalCompositeOperation = 'destination-in';
    var hg = bx.createLinearGradient(0, 0, 256, 0);
    hg.addColorStop(0, 'rgba(255,255,255,0)');
    hg.addColorStop(0.3, 'rgba(255,255,255,.75)');
    hg.addColorStop(0.5, 'rgba(255,255,255,1)');
    hg.addColorStop(0.7, 'rgba(255,255,255,.75)');
    hg.addColorStop(1, 'rgba(255,255,255,0)');
    bx.fillStyle = hg; bx.fillRect(0, 0, 256, 256);
    R.beam = bc;

    /* sweeping cone, pre-rendered once */
    var cn = document.createElement('canvas');
    cn.width = 256; cn.height = 512;
    var cnc = cn.getContext('2d');
    var cg = cnc.createLinearGradient(0, 0, 0, 512);
    cg.addColorStop(0, hexA('#ffffff', 0.20));
    cg.addColorStop(0.45, hexA(col.c2, 0.15));
    cg.addColorStop(1, hexA(col.c1, 0.02));
    cnc.fillStyle = cg;
    cnc.beginPath(); cnc.moveTo(128, 0); cnc.lineTo(0, 512); cnc.lineTo(256, 512); cnc.closePath(); cnc.fill();
    cnc.globalCompositeOperation = 'destination-in';
    var chg = cnc.createLinearGradient(0, 0, 256, 0);
    chg.addColorStop(0, 'rgba(255,255,255,0)');
    chg.addColorStop(0.3, 'rgba(255,255,255,.9)');
    chg.addColorStop(1, 'rgba(255,255,255,.5)');
    cnc.fillStyle = chg; cnc.fillRect(0, 0, 256, 512);
    R.cone = cn;

    var sp = document.createElement('canvas');
    sp.width = 320; sp.height = 128;
    var sx2 = sp.getContext('2d');
    var rg = sx2.createRadialGradient(160, 64, 3, 160, 64, 150);
    rg.addColorStop(0, hexA('#ffffff', 0.30));
    rg.addColorStop(0.28, hexA(col.c2, 0.20));
    rg.addColorStop(0.7, hexA(col.c1, 0.07));
    rg.addColorStop(1, hexA(col.c1, 0));
    sx2.fillStyle = rg;
    sx2.save(); sx2.translate(160, 64); sx2.scale(1, 0.42);
    sx2.beginPath(); sx2.arc(0, 0, 150, 0, Math.PI * 2); sx2.fill(); sx2.restore();
    R.spot = sp;

    /* neutral white sparkle sprite — tinted per action by the draw colour */
    var sk = document.createElement('canvas');
    sk.width = 64; sk.height = 64;
    var kx = sk.getContext('2d');
    var kg = kx.createRadialGradient(32, 32, 0, 32, 32, 31);
    kg.addColorStop(0, 'rgba(255,255,255,.95)');
    kg.addColorStop(0.25, 'rgba(255,255,255,.55)');
    kg.addColorStop(0.6, 'rgba(255,255,255,.16)');
    kg.addColorStop(1, 'rgba(255,255,255,0)');
    kx.fillStyle = kg;
    kx.beginPath(); kx.arc(32, 32, 31, 0, Math.PI * 2); kx.fill();
    R.spark = sk;
  }

  function tintFor(col) {
    if (!R.img) return null;
    var k = col || '#ffffff';
    if (R.tints[k]) return R.tints[k];
    try {
      var cv = document.createElement('canvas');
      cv.width = R.img.width; cv.height = R.img.height;
      var c = cv.getContext('2d');
      c.drawImage(R.img, 0, 0);
      c.globalCompositeOperation = 'source-in';
      c.fillStyle = k;
      c.fillRect(0, 0, cv.width, cv.height);
      R.tints[k] = cv;
      if (!R.tint) R.tint = cv;
      return cv;
    } catch (e) { return null; }
  }
  function buildTint() {
    var col = colors();
    R.tints = {};
    R.tint = null;
    tintFor(col.c1);
    HIT_ACCENT.forEach(function (c) { tintFor(c); });
  }

  function resize() {
    var cv = R.cv;
    if (!cv) return false;
    var r = cv.getBoundingClientRect();
    var dpr = Math.min(window.devicePixelRatio || 1, R.dprCap || 1);
    var W = Math.round(r.width), H = Math.round(r.height);
    if (!W || !H) return false;
    if (cv.width !== Math.round(W * dpr)) cv.width = Math.round(W * dpr);
    if (cv.height !== Math.round(H * dpr)) cv.height = Math.round(H * dpr);
    R.W = W; R.H = H; R.dpr = dpr;
    R.stageBitsKey = '';
    buildStageBits();
    return true;
  }

  /* ---- stage props: sweeping spotlight cone behind the idol -------------- */
  function drawCone(ctx, cx, feetY, W, H, t, col, flash) {
    if (!R.cone) return;
    var sweep = Math.sin(t * 0.26) * 0.22 + Math.sin(t * 0.11 + 1.3) * 0.07;
    var apexX = cx + Math.sin(t * 0.19) * W * 0.10;
    var apexY = -H * 0.12;
    var len = feetY - apexY;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(apexX, apexY);
    ctx.rotate(sweep);
    ctx.globalAlpha = 0.62 + 0.35 * flash;
    ctx.drawImage(R.cone, -W * 0.62, 0, W * 1.28, len);
    ctx.globalAlpha = 0.30 + 0.15 * flash;
    ctx.rotate(-1.9);
    ctx.drawImage(R.cone, -W * 0.44, 0, W * 0.92, len * 0.86);
    ctx.restore();
  }

  function drawSparkTrail(ctx, cx, feetY, size, t, col) {
    var n = 7;
    for (var i = 0; i < n; i++) {
      var ph = mod1(i / n + t * 0.13);
      var yy = feetY - size * (0.10 + 0.80 * ph);
      var side = i % 2 ? 1 : -1;
      var xx = cx + side * size * (0.24 + 0.10 * Math.sin(ph * 3.4 + i * 1.7));
      var a = Math.sin(Math.PI * ph) * 0.34;
      if (a <= 0.02) continue;
      var r = size * (0.024 + 0.018 * Math.sin(ph * 6 + i));
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      if (R.spark) {
        ctx.globalAlpha = a * 0.55;
        ctx.drawImage(R.spark, xx - r * 2, yy - r * 2, r * 4, r * 4);
      }
      ctx.globalAlpha = a;
      ctx.fillStyle = i % 3 === 0 ? '#ffffff' : col.c2;
      ctx.beginPath();
      ctx.ellipse(xx - r * 0.3, yy + r * 0.6, r * 0.6, r * 0.46, -0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(xx + r * 0.2, yy - r * 1.0, Math.max(0.8, r * 0.18), r * 1.5);
      ctx.restore();
    }
  }

  function countFrame(t0) {
    R.frames++;
    R.cost = nowMs() - t0;
    R.costAvg = R.costAvg ? R.costAvg * 0.92 + R.cost * 0.08 : R.cost;
  }

  /* ---- one frame -------------------------------------------------------- */
  function draw(now) {
    var ctx = R.ctx, W = R.W, H = R.H;
    if (!ctx || !W || !H) return;
    var t0 = nowMs();
    var dt = R.last ? clamp((now - R.last) / 1000, 0.001, 0.05) : 1 / 60;
    R.last = now;

    ctx.setTransform(R.dpr, 0, 0, R.dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    var G = (window.__rhythm && window.__rhythm.game) || null;
    if (R.timeOffset != null) {
      R.songT = R.timeOffset + (now - (R.seekAt || now)) / 1000;
    } else {
      if (R.songOffset == null) R.songOffset = now / 1000 - ((G && typeof G.time === 'number') ? G.time : now / 1000);
      R.songT = G && typeof G.time === 'number' ? G.time : now / 1000 - R.songOffset;
    }
    var t = R.songT;
    var bpm = (G && G.bpm) || R.bpm || 120;
    var beat = t * bpm / 60;
    var target = groove(t, bpm);

    /* ---- which signature move is on stage ---------------------------- */
    R.actAge += dt;
    var phrase = Math.floor(Math.max(0, beat) / 8) % 4;
    var useHit = R.actLane >= 0 && R.actAge < R.actHold;
    var lane = useHit ? R.actLane : phrase;
    if (lane !== R.actIdx) { R.actIdx = lane; R.actFade = 0; }
    R.actFade = Math.min(1, R.actFade + dt * 3.6);
    var act = ACT[R.actIds && R.actIds[lane]] || ACT[R.actIds && R.actIds[0]] || ACT.vsign;
    if (act.id !== R.actId) {
      R.actId = act.id;
      setActChip(act);
    }
    var aa = ease(R.actFade);
    var body = (typeof act.body === 'function') ? act.body(beat) : act.body;
    if (body) {
      ['x', 'y', 'rot', 'turn', 'skew'].forEach(function (k) {
        if (body[k]) target[k] += body[k] * (0.35 + 0.65 * aa);
      });
    }

    /* ---- hit reactions ------------------------------------------------ */
    if (R.poseLock != null) {
      var p = HIT[R.poseLock] || HIT[0];
      for (var k2 in p) target[k2] = p[k2];
      target.flash = 1;
    } else if (R.hitAge < R.hitHold) {
      var w = hitWeight(R.hitAge);
      var h = HIT[R.hitLane] || HIT[0];
      CHANNELS.forEach(function (kk) {
        if (kk === 'sx' || kk === 'sy') return;
        if (h[kk] != null) target[kk] += h[kk] * w;
      });
      if (R.hitLane === 1) {
        var pp = clamp(R.hitAge / R.hitHold, 0, 1);
        target.y = groove(t, bpm).y - 26 * Math.sin(Math.PI * pp);
      }
      target.flash = w;
    }
    R.hitAge += dt;

    if (!R.sm) R.sm = newSpring();
    var freq = R.poseLock != null ? 5 : (R.hitAge < 0.3 ? 3.1 : 1.85);
    var damp = R.poseLock != null ? 1 : 0.86;
    CHANNELS.forEach(function (kk) {
      springTo(kk, target[kk], dt, kk === 'turn' ? 1.5 : freq, damp);
    });
    R.motion = target;

    var m = {};
    CHANNELS.forEach(function (kk) { m[kk] = R.sm[kk].x; });
    m.sx = 1; m.sy = 1;                     /* locked: never grows / shrinks */

    var cx = W / 2, feetY = H * 0.965;
    var size = H * 0.93;                    /* figure 0.942 * size tall */
    var halfArt = size * 0.30;              /* widest artwork column (0.54/2) */
    /* generous padding: the body plus its sway/hop/turn can never reach an edge */
    var x = clamp(m.x, -W / 2 + halfArt + 4, W / 2 - halfArt - 4);
    var y = clamp(m.y, -feetY + size * 0.942 + 6, H * 0.03);
    var col = colors();
    var flash = R.motion.flash || 0;
    var accent = (R.hitAge < R.hitHold && R.hitAccent) ? R.hitAccent : col.c1;
    R.size = size;
    var ambient = R.renderMode === 'all';
    var showProps = R.renderMode !== 'art';

    /* ---- aura ---------------------------------------------------------- */
    if (ambient && R.aura) {
      var auraPulse = (R.motion.aura || 0.6) * (1 - 0.25 * Math.min(1, R.hitAge / 0.4));
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.26 + 0.20 * auraPulse;
      var aw = W * (1.02 + 0.035 * Math.sin(t * 1.8));
      var ah = H * (0.98 + 0.03 * Math.sin(t * 1.8 + 1));
      ctx.drawImage(R.aura, cx - aw / 2 + x * 0.6, feetY - ah * 0.60, aw, ah);
      ctx.restore();
    }

    if (ambient) {
      drawCone(ctx, cx, feetY, W, H, t, col, flash);
      drawSparkTrail(ctx, cx + x * 0.5, feetY, size, t, col);
    }

    var spotX = cx + (R.motion.spot || 0) * W;
    if (ambient && R.spot) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.55 + 0.12 * Math.sin(t * 0.7);
      var sw = W * 1.35, sh = H * 0.42;
      ctx.drawImage(R.spot, spotX - sw / 2 + x * 0.4, feetY - sh * 0.62, sw, sh);
      ctx.restore();
    }

    /* ---- floor shadow -------------------------------------------------- */
    if (ambient && R.shadow) {
      var lift = clamp(-y, 0, 30);
      var shw = W * (0.72 - lift * 0.006);
      ctx.save();
      ctx.globalAlpha = clamp(0.95 - lift * 0.012, 0.45, 0.95);
      ctx.drawImage(R.shadow, cx + x - shw / 2, feetY - shw * 0.075, shw, shw * 0.30);
      ctx.restore();
    }

    /* ---- the intact character ----------------------------------------- */
    if (R.img && R.loaded) {
      var footOffset = size * (248 / 256);
      var turn = clamp(m.turn || 0, -0.5, 0.5);
      var fore = Math.cos(turn);
      var shear = -0.16 * turn;
      var lean = (m.rot || 0) * DEG;

      ctx.save();
      ctx.translate(cx + x + turn * size * 0.035, feetY + y);
      ctx.rotate(lean);
      ctx.transform(1, 0, m.skew || 0, 1, 0, 0);
      ctx.transform(fore, 0, shear, 1, 0, 0);
      ctx.translate(0, -footOffset);

      var rimA = 0.10 + 0.08 * Math.sin(t * 2.1) + 0.14 * flash;
      /* v8.5: the rim used to be a full tinted copy of the artwork shifted by up
         to 10% of the figure width, which read as a second character standing
         behind the first.  It is now a soft halo on the exact same spot: no
         offset, no duplicate figure, still a neon edge. */
      var rimShift = 0;
      var base = tintFor(col.c1);
      if (base && rimA > 0.02) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = clamp(rimA, 0, 0.22);
        try { ctx.filter = 'blur(' + Math.max(2, size * 0.012).toFixed(1) + 'px)'; } catch (e0) {}
        ctx.drawImage(base, -size / 2, 0, size, size);
        try { ctx.filter = 'none'; } catch (e1) {}
        ctx.restore();
      }
      var bodyFlash = (act.id === 'vsign' || act.id === 'wink')
        ? (0.34 * aa * (0.3 + 0.7 * (1 - clamp(R.hitAge / 0.45, 0, 1)))) : 0;
      if (bodyFlash > 0.02) {
        var wt = tintFor('#ffffff');
        if (wt) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = clamp(bodyFlash, 0, 0.34);
          ctx.drawImage(wt, -size / 2, 0, size, size);
          ctx.restore();
        }
      }
      if (flash > 0.02 && accent) {
        var acc = tintFor(accent);
        if (acc) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = clamp(0.24 * flash, 0, 0.30);
          try { ctx.filter = 'blur(' + Math.max(2, size * 0.01).toFixed(1) + 'px)'; } catch (e2) {}
          ctx.drawImage(acc, -size / 2, 0, size, size);
          try { ctx.filter = 'none'; } catch (e3) {}
          ctx.restore();
        }
      }
      ctx.drawImage(R.img, -size / 2, 0, size, size);

      /* neon under-rim in the lane colour */
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.10 + 0.20 * flash;
      var ug = ctx.createLinearGradient(0, size * 0.60, 0, size);
      ug.addColorStop(0, hexA(accent, 0));
      ug.addColorStop(1, hexA(accent, 0.9));
      ctx.fillStyle = ug;
      ctx.beginPath();
      ctx.ellipse(0, size * 0.965, size * 0.26, size * 0.10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.restore();
    }

    /* ---- signature action props (in front of the idol) ------------------ */
    var e = { ctx: ctx, cx: cx, feetY: feetY, size: size, t: t, beat: beat,
      flash: flash, col: col, accent: accent, mx: x, my: y, W: W, H: H,
      a: aa, hitAge: R.hitAge, hitLane: R.hitLane, action: act.id };
    if (showProps) act.draw(e);

    /* ---- hit shock ring ------------------------------------------------- */
    if (ambient && R.ringT > 0) {
      R.ringT = Math.max(0, R.ringT - dt * 2.6);
      var rr = (1 - R.ringT) * 96;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = hexA(R.ringColor || col.c1, R.ringT * 0.75);
      ctx.lineWidth = 0.7 + 3.0 * R.ringT;
      ctx.beginPath();
      ctx.ellipse(cx + x, feetY + 2, rr + 14, (rr + 14) * 0.27, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    R.frames++;
    R.cost = nowMs() - t0;
    R.costAvg = R.costAvg ? R.costAvg * 0.92 + R.cost * 0.08 : R.cost;
    R.fpsFrames++;
    var wall = nowMs();
    if (!R.fpsAt) R.fpsAt = wall;
    if (wall - R.fpsAt >= 500) {
      R.fps = Math.round(R.fpsFrames * 1000 / (wall - R.fpsAt));
      R.fpsFrames = 0; R.fpsAt = wall;
    }
  }

  function setActChip(act) {
    /* v8.4: the motion name pill (⌨️ 컴퓨터 타자치기 · ✌️ 손 브이 …) used to
       float over the character's head during play.  It is not shown any more:
       the node is never created, and anything already in the DOM is hidden by
       the .v7-cc-act rule in style.css. */
    return;
  }

  function frame(now) {
    if (!R.running) return;
    try { draw(now); } catch (e) { R.err = String((e && e.message) || e); }
    R.raf = requestAnimationFrame(frame);
  }

  /* ---- public API ------------------------------------------------------- */
  function mount(cv, opts) {
    opts = opts || {};
    var id = opts.charId || 'haru';
    R.cv = cv;
    R.ctx = cv ? cv.getContext('2d') : null;
    R.variant = opts.variant || 'uniform';
    R.awake = !!opts.awake;
    R.bpm = opts.bpm || R.bpm || 120;
    R.timeOffset = null;
    R.songOffset = null;
    if (!R.ctx) return;
    var needBuild = !R.loaded || R.charId !== id || R.builtVariant !== R.variant;
    R.charId = id;
    var cobj = null;
    try {
      var VV = window.__v7;
      if (VV && VV.characters) for (var ci = 0; ci < VV.characters.length; ci++) {
        if (VV.characters[ci].id === id) { cobj = VV.characters[ci]; break; }
      }
    } catch (e0) {}
    R.gender = (cobj && cobj.gender) || GENDER_BY_ID[id] || (FEMALE_IDS[id] ? 'f' : 'm');
    R.actList = actionsFor(cobj || id);
    R.actIds = R.actList.map(function (a) { return a.id; });
    R.actEl = null;
    R.actIdx = -1; R.actFade = 1; R.actId = '';
    assignAll();
    resize();
    if (window.ResizeObserver && !R.ro) {
      try {
        R.ro = new ResizeObserver(function () { resize(); });
        R.ro.observe(cv);
      } catch (e) { R.ro = null; }
    }
    if (needBuild) {
      R.builtVariant = R.variant;
      R.loaded = false;
      R.tint = null;
      R.tints = {};
      R.stageBitsKey = '';
      var file = ART[id] || id;
      var img = new Image();
      img.decoding = 'async';
      var bid = ++R.buildId;
      img.onload = function () {
        if (bid !== R.buildId) return;
        R.img = img;
        R.loaded = true;
        buildTint();
        buildStageBits();
        R.sm = newSpring();
        draw(R.last || 0);
      };
      img.onerror = function () { if (bid === R.buildId) R.err = 'image:chars/' + file + '.webp'; };
      img.src = 'chars/' + file + '.webp';
    } else {
      buildTint();
      buildStageBits();
    }
    if (!R.running) {
      R.running = true;
      R.last = 0;
      R.fpsAt = 0; R.fpsFrames = 0;
      R.raf = requestAnimationFrame(frame);
    }
  }

  function unmount() {
    R.running = false;
    if (R.raf) cancelAnimationFrame(R.raf);
    R.raf = 0;
    R.hitAge = 1e9;
    R.poseLock = null;
    R.sm = null;
    R.timeOffset = null;
    if (R.ro) { try { R.ro.disconnect(); } catch (e) {} R.ro = null; }
    if (R.ctx && R.cv) {
      R.ctx.setTransform(1, 0, 0, 1, 0, 0);
      R.ctx.clearRect(0, 0, R.cv.width, R.cv.height);
    }
  }

  function hit(lane) {
    var i = ((lane == null ? 0 : lane) | 0) % 4;
    R.hitLane = i;
    R.hitAge = 0;
    R.hitHold = 0.52;
    R.hitAccent = HIT_ACCENT[i];
    R.ringT = 1;
    R.ringColor = laneColor(i);
    R.actLane = i;
    R.actAge = 0;
    R.actHold = 1.6;
  }

  function pose(lane) {
    R.poseLock = (lane == null ? null : (((lane | 0) % 4) + 4) % 4);
    R.hitAge = 1e9;
    if (R.poseLock != null) {
      R.hitAccent = HIT_ACCENT[R.poseLock];
      R.actIdx = R.poseLock;
      R.actFade = 1;
      var t = groove(R.songT || 0, R.bpm);
      var p = HIT[R.poseLock];
      for (var k in p) t[k] = (k === 'sx' || k === 'sy') ? 1 : t[k] + p[k];
      var s = newSpring();
      CHANNELS.forEach(function (kk) { s[kk].x = (kk === 'sx' || kk === 'sy') ? 1 : (t[kk] || 0); });
      R.sm = s;
      R.motion = t;
    } else {
      R.sm = null;
    }
    if (R.ctx) draw(R.last || 0);
  }

  function seek(t) {
    R.timeOffset = (t == null ? null : +t);
    R.seekAt = R.last || nowMs();
    if (R.ctx) draw(R.last || 0);
  }

  function bpm(v) { if (v) R.bpm = v; }
  function stats() {
    return { cost: R.cost, avg: R.costAvg, frames: R.frames, running: R.running,
      fps: R.fps, err: R.err, mode: 'whole', parts: 0, action: R.actId };
  }
  function debug() { /* kept for API compatibility */ }
  function landmarks(id) {
    var P = { haru: [178, 168], mio: [172, 166], zero: [180, 170], yuri: [170, 164],
      kai: [176, 167], byeol: [168, 162], noa: [182, 172], sera: [170, 165],
      ren: [178, 170], arin: [166, 160] }[id || R.charId] || [175, 166];
    return { height: P[0], age: P[1] };
  }

  function stat(cv) {
    if (!cv || !cv.width) return null;
    var d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    var maxA = 0, sum = 0, n = 0;
    for (var i = 3; i < d.length; i += 4) {
      var a = d[i];
      if (a > maxA) maxA = a;
      if (a > 8) { sum += a; n++; }
    }
    return { maxA: maxA, avg: n ? Math.round(sum / n) : 0, px: n };
  }

  function bodyBox() {
    if (!R.img || !R.loaded || !R.sm) return null;
    var H = R.H, size = H * 0.93;
    var m = {}; CHANNELS.forEach(function (kk) { m[kk] = R.sm[kk].x; });
    var turn = clamp(m.turn || 0, -0.5, 0.5);
    return { size: size, h: size * 0.942, w: size * 0.30 * Math.cos(turn),
      cx: R.W / 2 + m.x, feetY: H * 0.965 + m.y };
  }

  window.__V7Rig = {
    mount: mount, unmount: unmount, hit: hit, pose: pose, seek: seek, bpm: bpm,
    stats: stats, debug: debug, landmarks: landmarks, parts: function () { return []; },
    actionsFor: actionsFor, actionsOf: actionsOf, assignAll: assignAll,
    state: function () {
      return { running: R.running, charId: R.charId, W: R.W, H: R.H, dpr: R.dpr,
        mode: 'whole', parts: 0, loaded: R.loaded, pose: R.poseLock, hitLane: R.hitLane,
        err: R.err, fps: R.fps, frames: R.frames, costAvg: R.costAvg,
        songT: R.songT, size: R.size, figureH: R.size * 0.942,
        scaleFixed: R.scaleFixed, accents: HIT_ACCENT, gender: R.gender,
        acts: R.actIds, actIdx: R.actIdx, action: R.actId,
        actionLabel: ACT[R.actId] ? (ACT[R.actId].em + ' ' + ACT[R.actId].ko) : '',
        motion: R.motion ? JSON.parse(JSON.stringify(R.motion)) : null,
        smoothed: R.sm ? { x: R.sm.x.x, y: R.sm.y.x, rot: R.sm.rot.x, sx: 1, sy: 1,
          skew: R.sm.skew.x, turn: R.sm.turn.x } : null,
        image: R.img ? { w: R.img.width, h: R.img.height } : null,
        skin: R.variant, awake: R.awake };
    },
    probe: function () { return { canvas: stat(R.cv), body: bodyBox() }; },
    dumpTex: function () { return {}; },
    propsVisible: function (v) { return window.__V7Rig.setRenderMode(v ? 'all' : 'art'); },
    run: function (v) {
      if (v) {
        if (!R.running) { R.running = true; R.last = 0; R.raf = requestAnimationFrame(frame); }
      } else {
        R.running = false;
        if (R.raf) cancelAnimationFrame(R.raf);
        R.raf = 0;
      }
      return R.running;
    },
    dprCap: function (v) {
      if (v) { R.dprCap = +v; resize(); }
      return R.dprCap;
    },
    setRenderMode: function (mode) {
      R.renderMode = (mode === 'art' || mode === 'char') ? mode : 'all';
      if (R.ctx) draw(R.last || 0);
      return R.renderMode;
    },
    _draw: function () { if (R.ctx) draw(R.last || 0); }
  };

  window.__V7Actions = {
    list: Object.keys(ACT).map(function (k) { return { id: k, ko: ACT[k].ko, em: ACT[k].em }; }),
    pools: { m: MALE_POOL, f: FEMALE_POOL },
    forChar: actionsFor,
    assignAll: assignAll,
    byId: ACT
  };
  try { assignAll(); } catch (e) {}
})();
