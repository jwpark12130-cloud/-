/* =========================================================================
   Uvimmuwan beat · v7.8 · seamless idol-stage performance
   -------------------------------------------------------------------------
   The 8-piece cutout rig of v7.7 is gone.  The character artwork
   (chars/<id>.webp) is now drawn as ONE intact picture, every frame, on a
   dedicated Canvas2D — so no seam can ever open, no limb can tear away and
   nothing pops between frames.

   The whole body moves on smooth harmonic curves driven by the song clock
   (window.__rhythm.game.time + bpm):
     · 4-beat idol sway (hip/waist lean), gentle bounce on every beat,
       breathing scale, subtle 3D perspective tilt (scale + skew) and a
       slow spotlight sweep across the stage
     · dynamic rim light in the character's colour and a pulsing aura
     · note hits add a micro-react (lean left / hop / dip / lean right) that
       is blended through a critically-damped spring and an eased envelope —
       zero sudden jumps, silky 60 fps interpolation.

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

  var R = {
    cv: null, ctx: null, W: 0, H: 0, dpr: 1,
    charId: '', variant: 'uniform', awake: false, bpm: 120,
    img: null, tint: null, loaded: false, buildId: 0, err: '',
    raf: 0, running: false, last: 0, frames: 0, cost: 0, costAvg: 0,
    fps: 0, fpsFrames: 0, fpsAt: 0,
    hitLane: -1, hitAge: 1e9, hitHold: 0.5, poseLock: null,
    sm: null, motion: null, ringT: 0, ringColor: null,
    aura: null, spot: null, shadow: null, flash: 0,
    timeOffset: null, songOffset: null, stageBitsKey: ''
  };

  function nowMs() { return (window.performance && performance.now) ? performance.now() : Date.now(); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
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

  /* ---- smooth state: one spring per channel ---------------------------- */
  var CHANNELS = ['x', 'y', 'rot', 'sx', 'sy', 'skew'];
  function newSpring() {
    var s = {};
    CHANNELS.forEach(function (k) { s[k] = { x: 0, v: 0 }; });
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

  /* ---- the continuous groove ------------------------------------------- */
  function groove(t, bpm) {
    var beat = t * (bpm || 120) / 60;
    var sway = Math.sin(Math.PI * beat / 2 + 0.35);      /* two-beat hip sway */
    var bounce = Math.sin(Math.PI * 2 * beat);           /* one bounce per beat */
    var breathe = Math.sin(t * 1.55);                    /* slow breathing */
    var barTurn = Math.sin(Math.PI * beat / 4 - 0.4);    /* 4-beat body turn */
    return {
      x: 2.3 * sway,
      y: -1.6 * bounce + 0.8 * breathe,
      rot: 1.7 * sway + 0.5 * barTurn,
      sx: 1 + 0.013 * barTurn + 0.004 * breathe,
      sy: 1 - 0.010 * barTurn + 0.006 * breathe,
      skew: 0.011 * sway,
      aura: 0.45 + 0.35 * (0.5 + 0.5 * Math.sin(Math.PI * 2 * beat)),
      spot: Math.sin(t * 0.33) * 0.16,
      flash: 0
    };
  }

  /* whole-body micro-reacts — small, so the intact art never distorts */
  var HIT = [
    { x: -8, y: 2.5, rot: -4.2, sx: 1.016, sy: 0.986, skew: -0.010 },   /* left strike */
    { x: 0, y: -15, rot: 0, sx: 0.978, sy: 1.032, skew: 0 },            /* hop */
    { x: 1.5, y: 9, rot: 1.6, sx: 1.028, sy: 0.966, skew: 0.008 },      /* dip */
    { x: 8, y: 2.5, rot: 4.2, sx: 1.016, sy: 0.986, skew: 0.010 }       /* right dash */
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

    /* floor shadow */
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

    /* aura behind the idol */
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

    /* spotlight pool (elliptical on the floor) */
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

    var sp = document.createElement('canvas');
    sp.width = 320; sp.height = 128;
    var sx = sp.getContext('2d');
    var rg = sx.createRadialGradient(160, 64, 3, 160, 64, 150);
    rg.addColorStop(0, hexA('#ffffff', 0.30));
    rg.addColorStop(0.28, hexA(col.c2, 0.20));
    rg.addColorStop(0.7, hexA(col.c1, 0.07));
    rg.addColorStop(1, hexA(col.c1, 0));
    sx.fillStyle = rg;
    sx.save(); sx.translate(160, 64); sx.scale(1, 0.42);
    sx.beginPath(); sx.arc(0, 0, 150, 0, Math.PI * 2); sx.fill(); sx.restore();
    R.spot = sp;
  }

  function buildTint() {
    if (!R.img) return;
    try {
      var col = colors();
      var cv = document.createElement('canvas');
      cv.width = R.img.width; cv.height = R.img.height;
      var c = cv.getContext('2d');
      c.drawImage(R.img, 0, 0);
      c.globalCompositeOperation = 'source-in';
      c.fillStyle = col.c1;
      c.fillRect(0, 0, cv.width, cv.height);
      R.tint = cv;
    } catch (e) { R.tint = null; }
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
    R.stageBitsKey = '';
    buildStageBits();
    return true;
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

    /* song clock */
    var G = (window.__rhythm && window.__rhythm.game) || null;
    if (R.timeOffset != null) {
      R.songT = R.timeOffset + (R.last - (R.seekAt || R.last)) / 1000;
    } else {
      if (R.songOffset == null) R.songOffset = now / 1000 - ((G && typeof G.time === 'number') ? G.time : now / 1000);
      R.songT = G && typeof G.time === 'number' ? G.time : now / 1000 - R.songOffset;
    }
    var bpm = (G && G.bpm) || R.bpm || 120;
    var target = groove(R.songT, bpm);

    /* hits blend in on an eased envelope, then the spring smooths the rest */
    var w = 0;
    if (R.poseLock != null) {
      w = 1;
      var p = HIT[R.poseLock] || HIT[0];
      for (var k in p) if (k !== 'skew' || true) target[k] = p[k];
      target.flash = 1;
    } else if (R.hitAge < R.hitHold) {
      w = hitWeight(R.hitAge);
      var h = HIT[R.hitLane] || HIT[0];
      ['x', 'y', 'rot', 'sx', 'sy', 'skew'].forEach(function (kk) {
        if (h[kk] != null) target[kk] += h[kk] * w;
      });
      target.flash = w;
    }
    R.hitAge += dt;

    if (!R.sm) R.sm = newSpring();
    var freq = R.poseLock != null ? 5 : (R.hitAge < 0.3 ? 3.1 : 1.85);
    var damp = R.poseLock != null ? 1 : 0.86;
    CHANNELS.forEach(function (kk) {
      springTo(kk, target[kk], dt, freq, damp);
    });
    R.motion = target;

    var m = {};
    CHANNELS.forEach(function (kk) { m[kk] = R.sm[kk].x; });
    var cx = W / 2, feetY = H * 0.955;
    var x = m.x * (W / 265), y = m.y * (H / 334);
    var col = colors();

    /* ---- aura ---------------------------------------------------------- */
    if (R.aura) {
      var auraPulse = (R.motion.aura || 0.6) * (1 - 0.25 * Math.min(1, R.hitAge / 0.4));
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.30 + 0.22 * auraPulse;
      var aw = W * (1.02 + 0.035 * Math.sin(R.songT * 1.8));
      var ah = H * (0.98 + 0.03 * Math.sin(R.songT * 1.8 + 1));
      ctx.drawImage(R.aura, cx - aw / 2 + x * 0.6, feetY - ah * 0.60, aw, ah);
      ctx.restore();
    }

    /* ---- spotlight sweep ---------------------------------------------- */
    var spotX = cx + (R.motion.spot || 0) * W;
    if (R.spot) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.55 + 0.12 * Math.sin(R.songT * 0.7);
      var sw = W * 1.35, sh = H * 0.42;
      ctx.drawImage(R.spot, spotX - sw / 2 + x * 0.4, feetY - sh * 0.62, sw, sh);
      ctx.restore();
    }
    /* soft beam from above, sweeping with the pool */
    if (R.beam) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.55;
      ctx.drawImage(R.beam, spotX - W * 0.30, 0, W * 0.60, feetY);
      ctx.restore();
    }

    /* ---- floor shadow (scales with the hop) --------------------------- */
    if (R.shadow) {
      var lift = clamp(-y, 0, 30);
      var shw = W * (0.72 - lift * 0.006) * (m.sy || 1);
      ctx.save();
      ctx.globalAlpha = clamp(0.95 - lift * 0.012, 0.45, 0.95);
      ctx.drawImage(R.shadow, cx + x - shw / 2, feetY - shw * 0.075, shw, shw * 0.30);
      ctx.restore();
    }

    /* ---- the intact character ----------------------------------------- */
    if (R.img && R.loaded) {
      var size = H * 0.95;
      /* keep the feet on the stage: art bottom sits at 248/256 */
      var footOffset = size * (248 / 256);
      ctx.save();
      ctx.translate(cx + x, feetY + y);
      ctx.rotate((m.rot || 0) * DEG);
      ctx.transform(1, 0, m.skew || 0, 1, 0, 0);
      ctx.scale(m.sx || 1, m.sy || 1);
      ctx.translate(0, -footOffset);

      /* rim light: a tinted copy behind, offset toward the key light */
      var rimA = 0.16 + 0.30 * (R.motion.flash || 0) + 0.07 * Math.sin(R.songT * 2.1);
      if (R.tint && rimA > 0.02) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = clamp(rimA, 0, 0.65);
        ctx.drawImage(R.tint, -size / 2 - size * 0.012, -size * 0.012, size, size);
        ctx.restore();
      }
      ctx.drawImage(R.img, -size / 2, 0, size, size);
      /* neon under-rim in the lane colour */
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.10 + 0.18 * (R.motion.flash || 0);
      var ug = ctx.createLinearGradient(0, size * 0.62, 0, size);
      ug.addColorStop(0, hexA(col.c2, 0));
      ug.addColorStop(1, hexA(col.c2, 0.9));
      ctx.fillStyle = ug;
      ctx.beginPath();
      ctx.ellipse(0, size * 0.96, size * 0.22, size * 0.10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.restore();
    }

    /* ---- hit shock ring ------------------------------------------------- */
    if (R.ringT > 0) {
      R.ringT = Math.max(0, R.ringT - dt * 2.6);
      var rr = (1 - R.ringT) * 96 * (W / 265);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = hexA(R.ringColor || col.c1, R.ringT * 0.75);
      ctx.lineWidth = 0.7 + 3.0 * R.ringT;
      ctx.beginPath();
      ctx.ellipse(cx + x, feetY + 2, rr + 14, (rr + 14) * 0.27, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    /* ---- fps ----------------------------------------------------------- */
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
    resize();
    if (needBuild) {
      R.builtVariant = R.variant;
      R.loaded = false;
      R.tint = null;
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
    R.ringT = 1;
    R.ringColor = laneColor(i);
  }

  function pose(lane) {
    R.poseLock = (lane == null ? null : (((lane | 0) % 4) + 4) % 4);
    R.hitAge = 1e9;
    if (R.poseLock != null) {
      var t = groove(R.songT || 0, R.bpm);
      var p = HIT[R.poseLock];
      for (var k in p) t[k] += p[k];
      var s = newSpring();
      CHANNELS.forEach(function (kk) { s[kk].x = t[kk] || 0; });
      R.sm = s;
      R.motion = t;
    } else {
      R.sm = null;
    }
    if (R.ctx) draw(R.last || 0);
  }

  /* deterministic time for tests and previews */
  function seek(t) {
    R.timeOffset = (t == null ? null : +t);
    R.seekAt = R.last || nowMs();
    if (R.ctx) draw(R.last || 0);
  }

  function bpm(v) { if (v) R.bpm = v; }
  function stats() {
    return { cost: R.cost, avg: R.costAvg, frames: R.frames, running: R.running,
      fps: R.fps, err: R.err, mode: 'whole', parts: 0 };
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

  window.__V7Rig = {
    mount: mount, unmount: unmount, hit: hit, pose: pose, seek: seek, bpm: bpm,
    stats: stats, debug: debug, landmarks: landmarks, parts: function () { return []; },
    state: function () {
      return { running: R.running, charId: R.charId, W: R.W, H: R.H, dpr: R.dpr,
        mode: 'whole', parts: 0, loaded: R.loaded, pose: R.poseLock, hitLane: R.hitLane,
        err: R.err, fps: R.fps, frames: R.frames, costAvg: R.costAvg,
        motion: R.motion ? JSON.parse(JSON.stringify(R.motion)) : null,
        smoothed: R.sm ? { x: R.sm.x.x, y: R.sm.y.x, rot: R.sm.rot.x, sx: R.sm.sx.x, sy: R.sm.sy.x, skew: R.sm.skew.x } : null,
        image: R.img ? { w: R.img.width, h: R.img.height } : null,
        skin: R.variant, awake: R.awake };
    },
    probe: function () { return { canvas: stat(R.cv) }; },
    dumpTex: function () { return {}; },
    _draw: function () { if (R.ctx) draw(R.last || 0); }
  };
})();
