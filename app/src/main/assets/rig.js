/* =========================================================================
   Uvimmuwan beat · v7.7 · centre-stage sprite rig
   -------------------------------------------------------------------------
   The player's anime illustration (chars/<id>.webp, 256×256, figure 7..247)
   is sliced into EIGHT feathered regions — head+hair, torso, left arm, right
   arm, left thigh, left shin, right thigh, right shin — and re-assembled
   every frame on a dedicated Canvas2D.  Not one pixel of the artwork changes:
   the slices are cut with soft 7–30 px seams, so the rest pose is the original
   picture and a limb can swing away without tearing.

   Motion is driven by the song clock (window.__rhythm.game.time + bpm):
     · 4/4 groove — knee bounce on every beat (the hip really drops, the feet
       stay planted), two-beat hip sway, breathing, head nod, arm sway and a
       glowing mic that swings with the hand
     · hit 0..3 — left strike / jump / low crouch / right dash, blended in over
       ~70 ms and eased out again
   3D read comes from a per-slice neon rim, one directional light pass over
   the assembled body, a floor shadow, a spotlit stage and a lane-coloured
   shock ring.

   Public API (window.__V7Rig):
     mount(canvas, {charId, variant, awake, bpm})
     unmount() / hit(lane) / pose(lane|null) / bpm(v) / stats() / probe()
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

  /* ---- anatomy of the art tile (source px, 256×256) -------------------- */
  var LM = { cx: 127.5, top: 7, neck: 58, shoulder: 70, waist: 106, hip: 122, knee: 176, bottom: 247 };
  var PER = {                        /* per-character tuning */
    ren: { hip: 128, knee: 180, shoulder: 72, waist: 110 },   /* 박지호: wide stance */
    arin: { hip: 120, knee: 174, waist: 104 }
  };
  var FEATHER = 9;
  var TEX = 2;
  var DEG = Math.PI / 180;

  var R = {
    cv: null, ctx: null, W: 0, H: 0, dpr: 1,
    charId: '', variant: 'uniform', awake: false,
    parts: null, img: null, L: null,
    bpm: 120, raf: 0, running: false, last: 0, frames: 0, cost: 0, costAvg: 0,
    hitLane: -1, hitAge: 1e9, hitHold: 0.42, poseLock: null,
    S: null, ringT: 0, ringColor: null,
    layer: null, lctx: null, debug: false, debugRects: null,
    ground: 0, k: 1, cx: 0, buildId: 0, err: ''
  };

  function lerp(a, b, t) { return a + (b - a) * t; }
  function ease(t) { return t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t); }
  function nowMs() { return (window.performance && performance.now) ? performance.now() : Date.now(); }

  /* ---- landmarks -------------------------------------------------------- */
  function scaleLandmarks(L, f) {
    var o = {};
    for (var k in L) o[k] = L[k] * f;
    return o;
  }
  function landmarks(id) {
    var o = PER[id] || {};
    var L = {};
    Object.keys(LM).forEach(function (k) { L[k] = o[k] != null ? o[k] : LM[k]; });
    return L;
  }

  /* ---- the eight slices ------------------------------------------------- */
  function partSpecs(L) {
    var cx = L.cx, hip = L.hip, knee = L.knee;
    return [
      { id: 'thighL', rect: { x: cx - 46, y: hip - 26, w: 48, h: knee + 16 - (hip - 26) },
        pivot: { x: cx - 11, y: hip + 2 }, edge: { t: 14, b: 9, l: 5, r: 13 } },
      { id: 'thighR', rect: { x: cx - 2, y: hip - 26, w: 48, h: knee + 16 - (hip - 26) },
        pivot: { x: cx + 11, y: hip + 2 }, edge: { t: 14, b: 9, l: 13, r: 5 } },
      { id: 'shinL', rect: { x: cx - 46, y: knee - 22, w: 48, h: L.bottom + 1 - (knee - 22) },
        pivot: { x: cx - 11, y: knee }, edge: { t: 7, b: 0, l: 5, r: 13 } },
      { id: 'shinR', rect: { x: cx - 2, y: knee - 22, w: 48, h: L.bottom + 1 - (knee - 22) },
        pivot: { x: cx + 11, y: knee }, edge: { t: 7, b: 0, l: 13, r: 5 } },
      { id: 'torso', rect: { x: cx - 47, y: L.neck - 6, w: 94, h: hip + 26 - (L.neck - 6) },
        pivot: { x: cx, y: hip + 4 }, edge: { t: 0, b: 6, l: 4, r: 4 },
        band: { inset: 22, alpha: 0.16 } },
      { id: 'head', rect: { x: cx - 44, y: L.top - 3, w: 88, h: L.neck + 16 - (L.top - 3) },
        pivot: { x: cx, y: L.neck + 4 }, edge: { t: 0, b: 11, l: 4, r: 4 } },
      { id: 'armL', rect: { x: cx - 56, y: L.shoulder - 14, w: 50, h: L.waist + 34 - (L.shoulder - 14) },
        pivot: { x: cx - 19, y: L.shoulder }, edge: { t: 15, b: 12, l: 7, r: 10 } },
      { id: 'armR', rect: { x: cx + 6, y: L.shoulder - 14, w: 50, h: L.waist + 34 - (L.shoulder - 14) },
        pivot: { x: cx + 19, y: L.shoulder }, edge: { t: 15, b: 12, l: 10, r: 7 } }
    ];
  }

  /* ---- textures --------------------------------------------------------- */
  function cutTexture(img, rect, edge, band) {
    var cv = document.createElement('canvas');
    cv.width = Math.round(rect.w * TEX);
    cv.height = Math.round(rect.h * TEX);
    var c = cv.getContext('2d');
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = 'high';
    c.drawImage(img, rect.x, rect.y, rect.w, rect.h, 0, 0, cv.width, cv.height);
    var W = cv.width, H = cv.height;
    var f = FEATHER * TEX;
    /* every pass fills the whole canvas: destination-in is canvas-wide, so a
       partial fill would erase everything it does not touch */
    function fade(x0, y0, x1, y1, a0, a1) {
      var g = c.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, 'rgba(255,255,255,' + a0 + ')');
      g.addColorStop(1, 'rgba(255,255,255,' + a1 + ')');
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
    }
    c.globalCompositeOperation = 'destination-in';
    if (edge.t) fade(0, 0, 0, Math.min(Math.max(edge.t * TEX, f), H), 0, 1);
    if (edge.b) fade(0, H - Math.min(Math.max(edge.b * TEX, f), H), 0, H, 1, 0);
    if (edge.l) fade(0, 0, Math.min(edge.l * TEX, W), 0, 0, 1);
    if (edge.r) fade(W - Math.min(edge.r * TEX, W), 0, W, 0, 1, 0);
    if (band) {
      var bw = Math.min(band.inset * TEX / W, 0.42);
      var gb = c.createLinearGradient(0, 0, W, 0);
      gb.addColorStop(0, 'rgba(255,255,255,' + band.alpha + ')');
      gb.addColorStop(bw, 'rgba(255,255,255,1)');
      gb.addColorStop(1 - bw, 'rgba(255,255,255,1)');
      gb.addColorStop(1, 'rgba(255,255,255,' + band.alpha + ')');
      c.fillStyle = gb;
      c.fillRect(0, 0, W, H);
    }
    /* directional light baked in: fixed in the slice's own frame, free at runtime */
    c.globalCompositeOperation = 'source-atop';
    var lg = c.createLinearGradient(0, 0, W * 0.9, H);
    lg.addColorStop(0, 'rgba(255,248,255,.16)');
    lg.addColorStop(0.34, 'rgba(255,255,255,.02)');
    lg.addColorStop(0.62, 'rgba(6,8,20,.10)');
    lg.addColorStop(1, 'rgba(4,6,16,.30)');
    c.fillStyle = lg;
    c.fillRect(0, 0, W, H);
    return cv;
  }

  function buildTint(src, color) {
    var cv = document.createElement('canvas');
    cv.width = src.width; cv.height = src.height;
    var c = cv.getContext('2d');
    c.drawImage(src, 0, 0);
    c.globalCompositeOperation = 'source-in';
    c.fillStyle = color;
    c.fillRect(0, 0, cv.width, cv.height);
    return cv;
  }

  /* ---- pose model ------------------------------------------------------- */
  function zeroPose() {
    return {
      bobX: 0, bobY: 0, rootRot: 0,
      torsoRot: 0, torsoSkew: 0, torsoY: 0,
      headRot: 0, headX: 0, headY: 0, hairLift: 0,
      armL: 0, armR: 0,
      thighL: 0, shinL: 0, thighR: 0, shinR: 0, legAnchor: 1, legSquash: 1,
      mic: 0, glow: 0
    };
  }

  /* the four hits, as deltas on top of the groove */
  var HIT = [
    { /* 0 · left strike */ bobX: -10, bobY: -7, torsoRot: -12, torsoSkew: -9, headRot: -10, headX: -5,
      armL: 72, armR: -14, thighR: 7, shinR: -6, mic: 46, glow: 1 },
    { /* 1 · jump */ bobY: -62, thighL: 15, shinL: -30, thighR: 13, shinR: -27, legSquash: 0.93,
      legAnchor: 0, armL: 146, armR: -144, headY: -5, headRot: -3, hairLift: 1, torsoRot: 2,
      mic: 52, glow: 1 },
    { /* 2 · crouch */ thighL: 17, shinL: -13, thighR: 14, shinR: -11, legSquash: 0.76,
      legAnchor: 1, torsoRot: 10, torsoSkew: 14, headRot: 12, headY: 8, armL: -44, armR: 56,
      mic: -54, bobY: 2, glow: 1 },
    { /* 3 · right dash */ bobX: 11, bobY: -6, torsoRot: 12, torsoSkew: 10, headRot: 11, headX: 5,
      armR: -96, armL: 14, thighL: 8, shinL: -6, mic: -50, glow: 1 }
  ];

  function addPose(dst, src, w) {
    if (!w) return dst;
    for (var key in src) {
      if (key === 'legAnchor') dst.legAnchor = lerp(dst.legAnchor, src[key], w);
      else if (key === 'legSquash') dst.legSquash = lerp(dst.legSquash, (dst.legSquash || 1) * src[key], w);
      else dst[key] += (src[key] || 0) * w;
    }
    return dst;
  }

  /* ---- the 4/4 groove --------------------------------------------------- */
  function groove(t, bpm) {
    var p = zeroPose();
    var beat = t * (bpm || 120) / 60;
    var frac = beat - Math.floor(beat);
    var dip = Math.sin(Math.PI * frac);              /* 0 on the beat, 1 between */
    var sway = Math.sin(Math.PI * beat / 2);         /* two-beat hip sway */
    var nod = Math.cos(2 * Math.PI * beat);
    var breathe = Math.sin(t * 1.7);

    p.bobX = 2.6 * sway;
    p.rootRot = 1.4 * sway;
    p.torsoRot = 2.4 * sway;
    p.torsoSkew = 2.0 * sway;
    p.torsoY = -1.1 * breathe;
    p.headRot = -2.2 * sway + 1.1 * nod;
    p.headY = 1.4 * dip;
    p.armL = 9 * Math.sin(2 * Math.PI * beat + 0.5) - 3.4 * sway;
    p.armR = -8 * Math.sin(2 * Math.PI * beat + 0.5) - 3.4 * sway;
    p.thighL = -3.4 * dip - 1.4 * sway;
    p.thighR = -3.4 * dip + 1.4 * sway;
    p.shinL = 7.2 * dip;
    p.shinR = 7.2 * dip;
    p.bobY = 0.9 * breathe;
    p.mic = 12 * Math.sin(2 * Math.PI * beat) - 8;
    p.glow = 0.16 + 0.13 * dip;
    return p;
  }

  /* ---- springs ---------------------------------------------------------- */
  function stepPose(target, dt) {
    var S = R.S;
    if (!S) S = R.S = zeroPose();
    var fast = R.poseLock != null ? 26 : (R.hitAge < 0.24 ? 30 : 13);
    for (var key in target) {
      var rate = (key === 'mic' || key === 'glow') ? 22 : fast;
      var a = 1 - Math.exp(-rate * dt);
      S[key] = (S[key] == null ? 0 : S[key]) + (target[key] - (S[key] || 0)) * a;
    }
    return S;
  }

  /* ---- canvas geometry -------------------------------------------------- */
  function geom() {
    R.cx = R.W / 2;
    R.ground = R.H * 0.955;
    R.k = (R.H * 0.88) / (R.L.bottom - R.L.top);
  }
  function X(v) { return R.cx + (v - R.L.cx) * R.k; }
  function Y(v) { return R.ground - (R.L.bottom - v) * R.k; }

  /* ---- draw helpers ----------------------------------------------------- */
  function applySlice(part, o) {
    var ctx = R.ctx, pv = part.pivot;
    ctx.save();
    if (o.base) { ctx.translate(o.base.x, o.base.y); ctx.rotate((o.base.rot || 0) * DEG); }
    else { ctx.translate(X(pv.x) + (o.tx || 0), Y(pv.y) + (o.ty || 0)); ctx.rotate((o.rot || 0) * DEG); }
    if (o.skew) ctx.transform(1, 0, o.skew, 1, 0, 0);
    ctx.scale(o.sx == null ? 1 : o.sx, o.sy == null ? 1 : o.sy);
    ctx.translate(-(pv.x - part.rect.x) * R.k, -(pv.y - part.rect.y) * R.k);
    return null;
  }

  function drawSlice(part, o, alpha) {
    if (!part || !part.tex) return;
    var ctx = R.ctx;
    applySlice(part, o);
    ctx.globalAlpha = alpha == null ? 1 : alpha;
    ctx.drawImage(part.tex, 0, 0, part.rect.w * R.k, part.rect.h * R.k);
    if (R.debug) {
      var m = ctx.getTransform();
      var pw = part.rect.w * R.k, ph = part.rect.h * R.k;
      R.debugRects = R.debugRects || {};
      R.debugRects[part.id] = [[0, 0], [pw, 0], [pw, ph], [0, ph]].map(function (q) {
        var x = m.a * q[0] + m.c * q[1] + m.e, y = m.b * q[0] + m.d * q[1] + m.f;
        return [Math.round(x), Math.round(y)];
      });
      ctx.strokeStyle = 'rgba(0,255,200,.85)';
      ctx.lineWidth = 1;
      ctx.strokeRect(0, 0, pw, ph);
    }
    ctx.restore();
  }

  function drawRim(part, o, alpha) {
    if (!part || !part.rim) return;
    var ctx = R.ctx;
    applySlice(part, o);
    ctx.translate(1.6, -1.2);
    ctx.globalAlpha = alpha;
    ctx.drawImage(part.rim, 0, 0, part.rect.w * R.k, part.rect.h * R.k);
    ctx.restore();
  }

  /* ---- leg chain (thigh → shin) ----------------------------------------- */
  function legOpts(P, side) {
    var L = R.L;
    var sgn = side === 'L' ? 1 : -1;
    var th = (side === 'L' ? P.thighL : P.thighR) * sgn;
    var sh = (side === 'L' ? P.shinL : P.shinR) * sgn;
    var sq = P.legSquash == null ? 1 : P.legSquash;
    var Lt = L.knee - L.hip, Ls = L.bottom - L.knee;
    var a = th * DEG, b = (th + sh) * DEG;
    var depth = (Lt * Math.cos(a) + Ls * Math.cos(b)) * sq;
    return { thighRot: th, shinRot: th + sh, squash: sq, depth: depth };
  }
  function legDrop(P) {
    var L = R.L;
    var full = (L.knee - L.hip) + (L.bottom - L.knee);
    var dL = legOpts(P, 'L').depth, dR = legOpts(P, 'R').depth;
    return Math.max(0, full - Math.min(dL, dR));
  }

  /* ---- mic -------------------------------------------------------------- */
  function handPoint(part, o, srcDown, srcSide) {
    var pv = part.pivot;
    var dx = (srcSide || 0) * R.k, dy = srcDown * R.k;
    var cos = Math.cos((o.rot || 0) * DEG), sin = Math.sin((o.rot || 0) * DEG);
    var x1 = dx * (o.sx || 1), y1 = dy * (o.sy || 1);
    var x2 = x1 + (o.skew || 0) * y1;
    return { x: X(pv.x) + (o.tx || 0) + x2 * cos - y1 * sin,
             y: Y(pv.y) + (o.ty || 0) + x2 * sin + y1 * cos };
  }

  function drawMic(x, y, tilt, c1, c2, pulse) {
    var ctx = R.ctx, k = R.k;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((tilt - 14) * DEG);
    var bodyLen = 20 * k, w = 3.1 * k;
    var g = ctx.createLinearGradient(-w, 0, w, 0);
    g.addColorStop(0, '#e6ecff');
    g.addColorStop(0.34, '#98a2c4');
    g.addColorStop(0.72, '#3a415c');
    g.addColorStop(1, '#141826');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-w * 0.7, 1.5 * k);
    ctx.quadraticCurveTo(-w, -bodyLen * 0.5, -w * 0.55, -bodyLen);
    ctx.lineTo(w * 0.55, -bodyLen);
    ctx.quadraticCurveTo(w, -bodyLen * 0.5, w * 0.7, 1.5 * k);
    ctx.closePath();
    ctx.fill();
    /* glowing head */
    var hr = 5.4 * k;
    var hy = -bodyLen - hr * 0.25;
    var hg = ctx.createRadialGradient(-hr * 0.42, hy - hr * 0.42, hr * 0.12, 0, hy, hr * 1.15);
    hg.addColorStop(0, '#ffffff');
    hg.addColorStop(0.34, c2);
    hg.addColorStop(1, c1);
    ctx.save();
    ctx.shadowColor = c1;
    ctx.shadowBlur = (6 + 9 * pulse) * k;
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.arc(0, hy, hr, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    ctx.beginPath();
    ctx.ellipse(-hr * 0.34, hy - hr * 0.45, hr * 0.3, hr * 0.19, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(8,10,20,.35)';
    ctx.beginPath();
    ctx.ellipse(0, hy + hr * 0.62, hr * 0.85, hr * 0.26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function hexA(hex, a) {
    var h = String(hex || '#7c8cff').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  function laneColor(i) {
    try {
      var lc = window.__rhythm && window.__rhythm.laneColors && window.__rhythm.laneColors();
      if (lc && lc[i]) return lc[i];
    } catch (e) {}
    var pal = PALETTE[R.charId] || PALETTE.haru;
    return pal.c1;
  }

  /* ---- one frame -------------------------------------------------------- */
  function draw(now) {
    var ctx = R.ctx;
    if (!ctx || !R.L) return;
    var t0 = nowMs();
    var dt = R.last ? Math.min(0.05, Math.max(0.001, (now - R.last) / 1000)) : 1 / 60;
    R.last = now;
    var W = R.W, H = R.H, dpr = R.dpr, L = R.L;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    /* song clock */
    var G = (window.__rhythm && window.__rhythm.game) || null;
    if (R.songOffset == null) R.songOffset = now / 1000 - ((G && typeof G.time === 'number') ? G.time : now / 1000);
    var songT = G && typeof G.time === 'number' ? G.time : now / 1000 - R.songOffset;
    var bpm = (G && G.bpm) || R.bpm || 120;

    var target = groove(songT, bpm);
    if (R.poseLock != null) {
      addPose(target, HIT[R.poseLock], 1);
    } else if (R.hitAge < R.hitHold) {
      var w = R.hitAge < 0.07 ? ease(R.hitAge / 0.07)
        : Math.max(0, 1 - ease((R.hitAge - 0.07) / Math.max(0.15, R.hitHold - 0.07)));
      addPose(target, HIT[R.hitLane] || HIT[0], w);
    }
    R.hitAge += dt;
    if (R.ringT > 0) R.ringT = Math.max(0, R.ringT - dt * 2.4);
    /* a frozen pose (pose(lane)) is drawn exactly, no spring in between */
    var P = R.poseLock != null ? (R.S = target) : stepPose(target, dt);

    var pal = PALETTE[R.charId] || PALETTE.haru;
    var c1 = R.variant === 'hanbok' ? '#ffe066' : R.variant === 'hidden' ? '#fff6c9' : pal.c1;
    var c2 = R.variant === 'hanbok' ? '#ffb86b' : R.variant === 'hidden' ? '#ffeaa6' : pal.c2;

    var hipDrop = legDrop(P) * (P.legAnchor ? 1 : 0);
    var bobX = P.bobX * R.k * 0.5;
    var bobY = P.bobY * R.k * 0.5 + hipDrop * R.k;
    var pulse = P.glow;
    var feetY = R.ground + bobY;

    /* ---- stage: floor shadow + spotlight (both cached bitmaps) ----------- */
    if (R.shadow) {
      var shW = 76 * R.k * 2;
      ctx.drawImage(R.shadow, R.cx + bobX - shW / 2, feetY - shW * 0.11, shW, shW * 0.22);
    }
    if (R.spot) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.min(1, 0.55 + 0.75 * pulse);
      ctx.drawImage(R.spot, 0, 0, W, H);
      ctx.restore();
    }

    /* ---- the rig --------------------------------------------------------- */
    var parts = {};
    (R.parts || []).forEach(function (p) { parts[p.id] = p; });
    if (!parts.torso) return;

    var oLegL = legOpts(P, 'L'), oLegR = legOpts(P, 'R');
    var hipY = Y(L.hip) + bobY;
    var hipL = { x: X(L.cx - 11) + bobX, y: hipY };
    var hipR = { x: X(L.cx + 11) + bobX, y: hipY };
    var kneeLen = (L.knee - L.hip) * R.k;

    function kneeOf(hip, rot, sq) {
      var a = rot * DEG;
      return { x: hip.x - Math.sin(a) * kneeLen * sq, y: hip.y + Math.cos(a) * kneeLen * sq };
    }
    var kneeL = kneeOf(hipL, oLegL.thighRot, oLegL.squash);
    var kneeR = kneeOf(hipR, oLegR.thighRot, oLegR.squash);

    var torsoO = { rot: P.torsoRot, skew: P.torsoSkew * 0.01, tx: bobX,
      ty: bobY + P.torsoY * R.k, sx: 1, sy: 1 };
    var headO = { rot: P.headRot, tx: bobX + P.headX * R.k * 0.5, ty: bobY + P.headY * R.k * 0.5,
      sx: 1 + 0.012 * P.hairLift, sy: 1 - 0.018 * P.hairLift };
    var armLO = { rot: P.armL, tx: bobX, ty: bobY };
    var armRO = { rot: P.armR, tx: bobX, ty: bobY };
    var thighLO = { base: { x: hipL.x, y: hipL.y, rot: oLegL.thighRot }, sx: 1, sy: oLegL.squash };
    var thighRO = { base: { x: hipR.x, y: hipR.y, rot: oLegR.thighRot }, sx: 1, sy: oLegR.squash };
    var shinLO = { base: { x: kneeL.x, y: kneeL.y, rot: oLegL.shinRot }, sx: 1, sy: oLegL.squash };
    var shinRO = { base: { x: kneeR.x, y: kneeR.y, rot: oLegR.shinRot }, sx: 1, sy: oLegR.squash };

    /* a soft hip shadow behind the slices: the cut-out art has background
       between the hips, and a bent leg would otherwise open a bright hole */
    var hipSh = ctx.createRadialGradient(X(L.cx) + bobX, hipY - 6 * R.k, 2,
      X(L.cx) + bobX, hipY - 4 * R.k, 44 * R.k);
    hipSh.addColorStop(0, 'rgba(6,8,18,.92)');
    hipSh.addColorStop(0.6, 'rgba(6,8,18,.55)');
    hipSh.addColorStop(1, 'rgba(6,8,18,0)');
    ctx.save();
    ctx.fillStyle = hipSh;
    ctx.beginPath();
    ctx.ellipse(X(L.cx) + bobX, hipY - 2 * R.k, 46 * R.k, 26 * R.k, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    var rimA = 0.20 + 0.18 * pulse;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    drawSlice(parts.shinL, shinLO, 0.97);
    drawSlice(parts.shinR, shinRO, 0.97);
    drawSlice(parts.thighL, thighLO, 1);
    drawSlice(parts.thighR, thighRO, 1);
    drawRim(parts.torso, torsoO, rimA);
    drawRim(parts.head, headO, rimA);
    drawRim(parts.armL, armLO, rimA);
    drawRim(parts.armR, armRO, rimA);
    ctx.restore();

    /* torso → head → arms (legs are already under them) */
    drawSlice(parts.torso, torsoO, 1);
    drawSlice(parts.head, headO, 1);
    drawSlice(parts.armL, armLO, 0.98);
    drawSlice(parts.armR, armRO, 1);

    var hand = handPoint(parts.armR, armRO, (L.waist + 2) - L.shoulder, 9);
    var handL = handPoint(parts.armL, armLO, (L.waist + 2) - L.shoulder, -9);
    R.hands = { right: { x: hand.x, y: hand.y }, left: { x: handL.x, y: handL.y } };
    drawMic(hand.x, hand.y, P.mic, c1, c2, pulse);

    /* ---- lane shock ring ------------------------------------------------- */
    if (R.ringT > 0) {
      var rr = (1 - R.ringT) * 92 * R.k;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = hexA(R.ringColor || c1, R.ringT * 0.7);
      ctx.lineWidth = 3.2 * R.ringT + 0.7;
      ctx.beginPath();
      ctx.ellipse(R.cx + bobX, feetY + 2, rr + 12, (rr + 12) * 0.26, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    R.frames++;
    var cost = nowMs() - t0;
    R.cost = cost;
    R.costAvg = R.costAvg ? R.costAvg * 0.9 + cost * 0.1 : cost;
  }

  /* ---- loop ------------------------------------------------------------- */
  function frame(now) {
    if (!R.running) return;
    try { draw(now); } catch (e) { R.err = String((e && e.message) || e); }
    R.raf = requestAnimationFrame(frame);
  }

  function resize() {
    var cv = R.cv;
    if (!cv) return false;
    var r = cv.getBoundingClientRect();
    var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    var W = Math.round(r.width), H = Math.round(r.height);
    if (!W || !H) return false;
    if (cv.width !== Math.round(W * dpr)) cv.width = Math.round(W * dpr);
    if (cv.height !== Math.round(H * dpr)) cv.height = Math.round(H * dpr);
    R.W = W; R.H = H; R.dpr = dpr;
    if (!R.layer) { R.layer = document.createElement('canvas'); R.lctx = R.layer.getContext('2d'); }
    if (R.layer.width !== cv.width) R.layer.width = cv.width;
    if (R.layer.height !== cv.height) R.layer.height = cv.height;
    geom();
    buildStageBits();
    return true;
  }

  /* the floor shadow and the spot pool never change shape — bake them once */
  function buildStageBits() {
    var k = R.k, W = R.W, H = R.H, dpr = R.dpr;
    var sd = document.createElement('canvas');
    sd.width = 256; sd.height = 64;
    var sc = sd.getContext('2d');
    var sg = sc.createRadialGradient(128, 32, 2, 128, 32, 126);
    sg.addColorStop(0, 'rgba(0,0,0,.55)');
    sg.addColorStop(0.55, 'rgba(0,0,0,.24)');
    sg.addColorStop(1, 'rgba(0,0,0,0)');
    sc.fillStyle = sg;
    sc.save(); sc.translate(128, 32); sc.scale(1, 0.25);
    sc.beginPath(); sc.arc(0, 0, 126, 0, Math.PI * 2); sc.fill(); sc.restore();
    R.shadow = sd;

    var pal = PALETTE[R.charId] || PALETTE.haru;
    var c1 = R.variant === 'hanbok' ? '#ffe066' : R.variant === 'hidden' ? '#fff6c9' : pal.c1;
    var c2 = R.variant === 'hanbok' ? '#ffb86b' : R.variant === 'hidden' ? '#ffeaa6' : pal.c2;
    var sp = document.createElement('canvas');
    sp.width = Math.max(2, Math.round(W * 0.6)); sp.height = Math.max(2, Math.round(H * 0.6));
    var pc = sp.getContext('2d');
    var pw = sp.width, ph = sp.height;
    var rg = pc.createRadialGradient(pw / 2, ph * 0.7, 2, pw / 2, ph * 0.7, ph * 0.52);
    rg.addColorStop(0, hexA(c1, 0.30));
    rg.addColorStop(0.55, hexA(c2, 0.12));
    rg.addColorStop(1, hexA(c1, 0));
    pc.fillStyle = rg;
    pc.fillRect(0, 0, pw, ph);
    R.spot = sp;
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
    if (!R.ctx) return;
    var needBuild = !R.parts || R.charId !== id || R.builtVariant !== R.variant;
    /* a fresh mount keeps the already-scaled landmarks of the loaded art; only a
       new character falls back to the 256 px table until its image arrives */
    if (needBuild || !R.L) R.L = landmarks(id);
    resize();
    if (needBuild) {
      R.charId = id;
      R.builtVariant = R.variant;
      R.parts = null;
      var file = ART[id] || id;
      var img = new Image();
      img.decoding = 'async';
      var bid = ++R.buildId;
      img.onload = function () {
        if (bid !== R.buildId) return;
        R.img = img;
        /* the mini-app bundle ships 256 px art, the APK 384 px — every landmark
           and slice rect scales with the tile so both rigs are identical */
        var f = (img.width || 256) / 256;
        R.srcScale = f;
        R.L = scaleLandmarks(landmarks(id), f);
        geom();
        var pal = PALETTE[id] || PALETTE.haru;
        var rimCol = R.variant === 'hanbok' ? '#ffe066' : R.variant === 'hidden' ? '#fff6c9' : pal.c1;
        buildStageBits();
        R.parts = partSpecs(landmarks(id)).map(function (sp) {
          var p = { id: sp.id,
            rect: { x: sp.rect.x * f, y: sp.rect.y * f, w: sp.rect.w * f, h: sp.rect.h * f },
            pivot: { x: sp.pivot.x * f, y: sp.pivot.y * f } };
          p.tex = cutTexture(img, p.rect, sp.edge || {}, sp.band);
          p.rim = buildTint(p.tex, rimCol);
          return p;
        });
        draw(R.last || 0);
      };
      img.src = 'chars/' + file + '.webp';
    }
    R.songOffset = null;
    if (!R.running) {
      R.running = true;
      R.last = 0;
      R.raf = requestAnimationFrame(frame);
    }
  }

  function unmount() {
    R.running = false;
    if (R.raf) cancelAnimationFrame(R.raf);
    R.raf = 0;
    R.hitAge = 1e9;
    R.poseLock = null;
    R.S = null;
    if (R.ctx && R.cv) {
      R.ctx.setTransform(1, 0, 0, 1, 0, 0);
      R.ctx.clearRect(0, 0, R.cv.width, R.cv.height);
    }
  }

  function hit(lane) {
    var i = ((lane == null ? 0 : lane) | 0) % 4;
    R.hitLane = i;
    R.hitAge = 0;
    R.hitHold = 0.34;
    R.ringT = 1;
    R.ringColor = laneColor(i);
  }

  function pose(lane) {
    R.poseLock = (lane == null ? null : (((lane | 0) % 4) + 4) % 4);
    R.hitAge = 1e9;
    if (R.poseLock != null) {
      var t = groove(0, R.bpm);
      addPose(t, HIT[R.poseLock], 1);
      t.legAnchor = HIT[R.poseLock].legAnchor == null ? 1 : HIT[R.poseLock].legAnchor;
      R.S = t;
    } else {
      R.S = null;
    }
    if (R.ctx) draw(R.last || 0);
  }

  function bpm(v) { if (v) R.bpm = v; }
  function stats() { return { cost: R.cost, avg: R.costAvg, frames: R.frames, running: R.running, err: R.err }; }
  function debug(on) { R.debug = !!on; if (R.ctx) draw(R.last || 0); }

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

  window.__V7Rig = {
    mount: mount, unmount: unmount, hit: hit, pose: pose, bpm: bpm, stats: stats, debug: debug,
    landmarks: function (id) { return landmarks(id || R.charId || 'haru'); },
    parts: function () {
      return (R.parts || []).map(function (p) {
        return { id: p.id, rect: p.rect, pivot: p.pivot,
          w: p.tex ? p.tex.width : 0, h: p.tex ? p.tex.height : 0 };
      });
    },
    state: function () {
      return { running: R.running, charId: R.charId, W: R.W, H: R.H, dpr: R.dpr,
        ground: R.ground, k: R.k, pose: R.poseLock, hitLane: R.hitLane, err: R.err,
        smoothed: R.S ? JSON.parse(JSON.stringify(R.S)) : null, rects: R.debugRects || null,
        hands: R.hands || null };
    },
    probe: function () {
      var out = { canvas: stat(R.cv), layer: stat(R.layer) };
      if (R.parts) out.tex = R.parts.map(function (p) { return { id: p.id, s: stat(p.tex) }; });
      return out;
    },
    dumpTex: function () {
      var out = {};
      (R.parts || []).forEach(function (p) {
        var c = document.createElement('canvas');
        c.width = p.tex.width; c.height = p.tex.height;
        var x = c.getContext('2d');
        x.fillStyle = '#20263c'; x.fillRect(0, 0, c.width, c.height);
        x.drawImage(p.tex, 0, 0);
        out[p.id] = c.toDataURL('image/png');
      });
      return out;
    },
    _draw: function () { if (R.ctx) draw(R.last || 0); }
  };
})();
