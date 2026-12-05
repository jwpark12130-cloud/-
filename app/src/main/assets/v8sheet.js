/* =========================================================================
   Uvimmuwan beat · v8.0 음악 감상실 (music room)
   Listen to every song and read its real-time piano sheet:
   treble + bass staff generated from the chart notes, BPM and time signature,
   a playhead that follows the audio, and a sheet download (SVG / PNG /
   MusicXML / print-ready HTML).
   ========================================================================= */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); };
  function api() { return window.__rhythm; }
  function V8() { return window.__v8; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  var sel = { song: null, chart: null, info: null, svg: '', notes: [] };
  var audio = null, raf = 0, synth = { playing: false, t0: 0, offset: 0 };
  var sheetCache = {};
  var NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

  /* ---------- time signature: waltz songs read 3/4, everything else 4/4 --- */
  function timeSig(song) {
    if (!song) return { beats: 4, unit: 4, label: '4/4' };
    var t = (song.title || '') + ' ' + (song.tag || '');
    if (t.indexOf('왈츠') >= 0 || t.indexOf('waltz') >= 0) return { beats: 3, unit: 4, label: '3/4' };
    if (song.style === 'soft' && /왈츠/.test(t)) return { beats: 3, unit: 4, label: '3/4' };
    return { beats: 4, unit: 4, label: '4/4' };
  }

  /* ---------- pitch mapping: lane → scale degree, phrase → octave -------- */
  var DEGREE = [0, 2, 4, 5];           /* C D E F (semitone offsets from middle C) */
  var BASS_PROG = [0, -3, -5, -7];     /* C · A · F · G roots */
  function trebleMidi(t, lane) {
    var bar = Math.floor(t / 2);
    var octave = 5 + ((Math.floor(bar / 4) % 3) === 2 ? 1 : 0);
    return 12 * (octave + 1) + DEGREE[lane] + (bar % 4 === 3 && lane === 3 ? 12 : 0);
  }
  function bassMidi(bar) {
    return 12 * (2 + 1) + BASS_PROG[bar % BASS_PROG.length];
  }
  function stepOf(midi, baseMidi) {
    /* diatonic-ish: 6px per scale step, 3px per accidental */
    var d = midi - baseMidi;
    return d * 3;
  }

  function buildSheet(song, chart) {
    if (!song) return null;
    var E = api();
    if (!chart && E && E.makeChart) chart = E.makeChart(song, 'normal', 'melody');
    if (!chart) return null;
    var sig = timeSig(song);
    var beat = 60 / Math.max(30, song.bpm || 120);
    var barDur = beat * sig.beats;
    var notes = (chart.notes || []).filter(function (n) { return n && n.t >= 0; }).slice(0, 700);
    var end = Math.max(chart.end || song.dur || 60, notes.length ? notes[notes.length - 1].t + 2 : 20);
    var bars = Math.max(8, Math.ceil(end / barDur));
    /* keep roughly eight bars in view on a phone; long songs simply scroll */
    var pxPerBar = clamp(900 / bars, 54, 126);
    var W = 96 + bars * pxPerBar;
    var H = 330;
    var trebleY = 96, bassY = 244;
    var out = [];
    out.push('<svg xmlns="http://www.w3.org/2000/svg" class="v8sheet-svg" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" data-song="' + esc(song.key) + '">');
    out.push('<defs><linearGradient id="v8shBar" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#7c8cff"/><stop offset="1" stop-color="#38f9d7"/></linearGradient></defs>');
    out.push('<rect x="0" y="0" width="' + W + '" height="' + H + '" fill="#0b0e18"/>');
    out.push('<text x="14" y="24" class="v8sh-title" fill="#edf1ff" font-size="15" font-weight="800">' + esc(song.title || song.key) + '</text>');
    out.push('<text x="14" y="42" class="v8sh-sub" fill="#8f9bb8" font-size="11">' + esc(sig.label) + ' · ' + (song.bpm || 120) + ' BPM · ' + esc(song.tag || '') + '</text>');
    /* staves */
    function staff(y) {
      var s = '';
      for (var i = 0; i < 5; i++) s += '<line x1="70" y1="' + (y + i * 9) + '" x2="' + (W - 18) + '" y2="' + (y + i * 9) + '" stroke="#2b3350" stroke-width="1"/>';
      return s;
    }
    out.push(staff(trebleY));
    out.push(staff(bassY));
    /* clefs + bar lines */
    out.push('<text x="36" y="' + (trebleY + 34) + '" fill="#c8d2ff" font-size="42" font-family="serif">𝄞</text>');
    out.push('<text x="36" y="' + (bassY + 30) + '" fill="#c8d2ff" font-size="38" font-family="serif">𝄢</text>');
    var barX = function (b) { return 70 + b * pxPerBar; };
    for (var b = 0; b <= bars; b++) {
      var x = barX(b);
      out.push('<line x1="' + x + '" y1="' + trebleY + '" x2="' + x + '" y2="' + (trebleY + 36) + '" stroke="#38415f" stroke-width="' + (b % 4 === 0 ? 1.6 : 1) + '"/>');
      out.push('<line x1="' + x + '" y1="' + bassY + '" x2="' + x + '" y2="' + (bassY + 36) + '" stroke="#38415f" stroke-width="' + (b % 4 === 0 ? 1.6 : 1) + '"/>');
    }
    /* notes */
    var drawn = [];
    notes.forEach(function (n, i) {
      var x = barX(n.t / barDur);
      var midi = trebleMidi(n.t, n.lane | 0);
      var y = trebleY + 18 - stepOf(midi, 72);
      if (y < trebleY - 14) y = trebleY - 14;
      if (y > trebleY + 48) y = trebleY + 48;
      drawn.push({ t: +n.t.toFixed(3), lane: n.lane | 0, x: +x.toFixed(1), y: +y.toFixed(1), midi: midi });
      var head = n.hold > 0
        ? '<rect class="v8sh-note" data-i="' + i + '" x="' + (x - 4) + '" y="' + (y - 3.2) + '" width="' + Math.max(9, (n.hold / barDur) * pxPerBar) + '" height="6.4" rx="3.2" fill="url(#v8shBar)"/>'
        : '<ellipse class="v8sh-note" data-i="' + i + '" cx="' + x + '" cy="' + y + '" rx="4.6" ry="3.4" fill="#dfe6ff" stroke="#7c8cff" stroke-width="1"/>';
      out.push(head);
      out.push('<line x1="' + (x + 4.2) + '" y1="' + y + '" x2="' + (x + 4.2) + '" y2="' + (y - 20) + '" stroke="#dfe6ff" stroke-width="1.3"/>');
      drawn[drawn.length - 1].index = i;
    });
    /* bass: one chord root per bar */
    for (var bb = 0; bb < bars; bb++) {
      var bx = barX(bb) + pxPerBar * 0.5;
      var bm = bassMidi(bb);
      var by = bassY + 18 - (bm - 48) * 3;
      by = Math.max(bassY + 6, Math.min(bassY + 30, by));
      out.push('<ellipse cx="' + bx + '" cy="' + by + '" rx="5" ry="3.6" fill="#38f9d7" opacity=".85"/>');
      out.push('<line x1="' + (bx + 4.6) + '" y1="' + by + '" x2="' + (bx + 4.6) + '" y2="' + (by + 19) + '" stroke="#38f9d7" stroke-width="1.2" opacity=".8"/>');
    }
    /* playhead (moved with transform for a cheap 60fps update) */
    out.push('<g id="v8ShHead" transform="translate(70,0)"><line x1="0" y1="' + (trebleY - 22) + '" x2="0" y2="' + (bassY + 40) + '" stroke="#ff5d9e" stroke-width="2.2"/><circle cx="0" cy="' + (trebleY - 22) + '" r="3.6" fill="#ff5d9e"/></g>');
    out.push('</svg>');
    var info = {
      key: song.key, title: song.title, bpm: song.bpm || 120, sig: sig.label, beats: sig.beats,
      barDur: barDur, bars: bars, notes: drawn.length, width: W, height: H,
      pxPerBar: pxPerBar, x0: 70, notesData: drawn,
      duration: end, trebleY: trebleY, bassY: bassY
    };
    return { svg: out.join(''), info: info };
  }

  function playheadX(info, t) { return info.x0 + (Math.max(0, t) / info.barDur) * info.pxPerBar; }

  function timeOfAudio() {
    if (audio && !audio.paused && audio.readyState >= 1 && isFinite(audio.currentTime)) return audio.currentTime;
    if (synth.playing) return (performance.now() - synth.t0) / 1000 + synth.offset;
    return audio && isFinite(audio.currentTime) ? audio.currentTime : 0;
  }
  function updatePlayhead() {
    raf = 0;
    var head = $('#v8ShHead');
    if (!head || !sel.info) return;
    var t = timeOfAudio();
    var x = playheadX(sel.info, t);
    head.setAttribute('transform', 'translate(' + x.toFixed(1) + ',0)');
    var sc = $('#v8mScroll');
    if (sc) {
      var target = x - sc.clientWidth * 0.35;
      if (Math.abs(sc.scrollLeft - target) > 40) sc.scrollLeft = Math.max(0, target);
    }
    var cur = $('#v8mCur');
    if (cur) cur.textContent = fmtTime(t) + ' / ' + fmtTime(sel.info.duration);
    var range = $('#v8mSeek');
    if (range && document.activeElement !== range) range.value = String(Math.min(1000, Math.round((t / sel.info.duration) * 1000)));
    if ((audio && !audio.paused) || synth.playing) raf = requestAnimationFrame(updatePlayhead);
  }
  function fmtTime(t) {
    t = Math.max(0, t || 0);
    return Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
  }

  /* ---------- selection / rendering -------------------------------------- */
  function listMarkup() {
    var E = api(); if (!E) return '';
    return E.songs.map(function (s) {
      return '<button type="button" class="v8m-item' + (sel.song && sel.song.key === s.key ? ' on' : '') + '" data-key="' + esc(s.key) + '">' +
        '<span class="v8m-badge" style="--k1:' + esc(s.c1) + ';--k2:' + esc(s.c2) + '">' + esc(s.badge || '♪') + '</span>' +
        '<span class="v8m-t"><b>' + esc(s.title) + '</b><small>' + (s.bpm || 120) + ' BPM · ' + esc(s.tag || '') + '</small></span></button>';
    }).join('');
  }
  function refreshList() {
    var box = $('#v8mList');
    if (!box) return;
    box.innerHTML = listMarkup();
    Array.prototype.forEach.call(box.querySelectorAll('.v8m-item'), function (b) {
      b.addEventListener('click', function () { select(b.dataset.key); });
    });
  }
  function select(key) {
    var E = api(); if (!E) return null;
    var song = E.songs.filter(function (s) { return s.key === key; })[0];
    if (!song) return null;
    stopPlayback();
    sel.song = song;
    sel.chart = null;
    sel.info = null;
    sel.svg = '';
    var done = function () {
      var built = sheetCache[song.key] || buildSheet(song, E.makeChart(song, 'normal', 'melody'));
      if (!built) { var meta = $('#v8mMeta'); if (meta) meta.textContent = '이 곡의 채보를 아직 불러오지 못했어요'; return null; }
      sheetCache[song.key] = built;
      sel.info = built.info;
      sel.svg = built.svg;
      var svgHost = $('#v8mSvgHost');
      if (svgHost) svgHost.innerHTML = built.svg;
      var title = $('#v8mSongTitle'); if (title) title.textContent = song.title;
      var meta2 = $('#v8mMeta');
      if (meta2) meta2.textContent = built.info.sig + ' · ' + built.info.bpm + ' BPM · ' + built.info.bars + '마디 · 노트 ' + built.info.notes + '개 · ' + esc(song.tag || '');
      var range = $('#v8mSeek'); if (range) range.value = '0';
      var p = $('#v8mPlayTime'); if (p) p.textContent = '0:00 / ' + fmtTime(built.info.duration);
      var cur0 = $('#v8mCur'); if (cur0) cur0.textContent = '0:00 / ' + fmtTime(built.info.duration);
      prepareAudio(song);
      refreshList();
      return built.info;
    };
    if (E.loadChart) return Promise.resolve(E.loadChart(song)).then(done, done);
    return done();
  }
  function prepareAudio(song) {
    var host = $('#v8mAudioHost');
    if (!host) return;
    host.innerHTML = '<audio id="v8mAudio" preload="metadata" src="audio/' + esc(song.key) + '.m4a"></audio>';
    audio = $('#v8mAudio');
    audio.addEventListener('ended', function () { synth.playing = false; setPlayIcon(false); });
    audio.addEventListener('error', function () { /* the sheet still plays on the internal clock */ });
    audio.addEventListener('timeupdate', function () {
      if (raf) return;
      raf = requestAnimationFrame(updatePlayhead);
    });
  }
  function togglePlay() {
    if (!sel.song) return null;
    if (audio && audio.readyState >= 1 && !synth.playing) {
      if (audio.paused) {
        var pr = audio.play();
        if (pr && pr.catch) pr.catch(function () { startSynth(); });
        setPlayIcon(true);
      } else { audio.pause(); setPlayIcon(false); }
      if (!raf) raf = requestAnimationFrame(updatePlayhead);
      return { mode: 'audio', playing: !audio.paused };
    }
    if (synth.playing) { synth.offset = timeOfAudio(); synth.playing = false; setPlayIcon(false); return { mode: 'clock', playing: false }; }
    startSynth();
    return { mode: 'clock', playing: true };
  }
  function startSynth() {
    synth.t0 = performance.now();
    synth.playing = true;
    setPlayIcon(true);
    if (!raf) raf = requestAnimationFrame(updatePlayhead);
  }
  function setPlayIcon(on) {
    var b = $('#v8mPlay');
    if (b) { b.textContent = on ? '❚❚' : '▶'; b.setAttribute('aria-pressed', on ? 'true' : 'false'); }
  }
  function seek(v) {
    if (!sel.info) return;
    var t = (v / 1000) * sel.info.duration;
    if (audio && audio.readyState >= 1) { try { audio.currentTime = t; } catch (e) {} }
    synth.offset = t; synth.t0 = performance.now();
    var head = $('#v8ShHead');
    if (head) head.setAttribute('transform', 'translate(' + playheadX(sel.info, t).toFixed(1) + ',0)');
  }

  /* ---------- downloads --------------------------------------------------- */
  function sheetSVG() { return sel.svg || ''; }
  function musicXML(info) {
    info = info || sel.info;
    if (!info) return '';
    var parts = ['<?xml version="1.0" encoding="UTF-8"?>',
      '<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">',
      '<score-partwise version="3.1"><work><work-title>' + esc(info.title) + '</work-title></work>',
      '<identification><creator type="composer">유뷤무환(@유뷤무환11)</creator></identification>',
      '<part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list><part id="P1">'];
    var beats = info.beats;
    var per = 8; /* eighth-note grid for the lead sheet */
    var lastBar = -1;
    info.notesData.slice(0, 500).forEach(function (n) {
      var m = NOTE_NAMES[n.midi % 12];
      var oct = Math.floor(n.midi / 12) - 1;
      var bar = Math.floor(n.t / info.barDur);
      while (lastBar < bar) {
        if (lastBar >= 0) parts.push('</measure>');
        parts.push('<measure number="' + (lastBar + 2) + '"><attributes><divisions>' + (per / 2) + '</divisions><time><beats>' + beats + '</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>');
        lastBar++;
      }
      parts.push('<note><pitch><step>' + m.charAt(0) + '</step>' + (m.length > 1 ? '<alter>1</alter>' : '') + '<octave>' + oct + '</octave></pitch><duration>1</duration><type>eighth</type></note>');
    });
    if (lastBar >= 0) parts.push('</measure>');
    parts.push('</part></score-partwise>');
    return parts.join('');
  }
  function sheetHTML(info, svg) {
    info = info || sel.info; svg = svg || sel.svg;
    if (!info) return '';
    return '<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>' + esc(info.title) + ' · 악보</title>' +
      '<style>body{background:#fff;color:#111;font-family:Pretendard,sans-serif;margin:24px}h1{font-size:20px;margin:0 0 4px}p{color:#555;margin:0 0 18px;font-size:12px}svg{max-width:100%;height:auto;background:#0b0e18;border-radius:12px}@media print{body{margin:0}.noprint{display:none}}</style></head><body>' +
      '<h1>' + esc(info.title) + '</h1><p>' + esc(info.sig) + ' · ' + info.bpm + ' BPM · 유뷤무환(@유뷤무환11) · Uvimmuwan beat v8.0</p>' +
      svg + '<p class="noprint">Ctrl+P(⌘+P)로 인쇄하면 그대로 악보가 됩니다.</p></body></html>';
  }
  function download(fmt, built) {
    fmt = (fmt || 'svg').toLowerCase();
    var svg = built ? built.svg : sel.svg;
    var info = built ? built.info : sel.info;
    var songKey = (built ? (info && info.key) : (sel.song && sel.song.key)) || 'song';
    if (!info || !svg) return { ok: false, reason: 'no-sheet' };
    var name = 'ubimuhwan_' + songKey + '_sheet.' + (fmt === 'xml' ? 'musicxml' : fmt);
    var mime = { svg: 'image/svg+xml', png: 'image/png', xml: 'application/vnd.recordare.musicxml+xml', html: 'text/html' }[fmt] || 'text/plain';
    function save(text, blobMime, fname, mimeOverride) {
      try {
        var blob = text instanceof Blob ? text : new Blob([text], { type: mimeOverride || blobMime });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url; a.download = fname;
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { try { URL.revokeObjectURL(url); a.remove(); } catch (e) {} }, 4000);
        return { ok: true, format: fmt, name: fname, bytes: blob.size, url: url.slice(0, 24) };
      } catch (e) { return { ok: false, reason: 'blob', error: String(e) }; }
    }
    if (fmt === 'svg') return save(svg, mime, name);
    if (fmt === 'xml') return save(musicXML(info), mime, name);
    if (fmt === 'html') return save(sheetHTML(info, svg), mime, name);
    if (fmt === 'png') {
      /* PNG is produced asynchronously from the SVG */
      try {
        var blob = new Blob([svg], { type: 'image/svg+xml' });
        var url = URL.createObjectURL(blob);
        var img = new Image();
        img.onload = function () {
          try {
            var cv = document.createElement('canvas');
            cv.width = Math.min(4096, img.width || info.width);
            cv.height = Math.round(cv.width * ((img.height || info.height) / (img.width || info.width)));
            var ctx = cv.getContext('2d');
            ctx.fillStyle = '#0b0e18'; ctx.fillRect(0, 0, cv.width, cv.height);
            ctx.drawImage(img, 0, 0, cv.width, cv.height);
            cv.toBlob(function (b) {
              save(b || new Blob([], { type: 'image/png' }), 'image/png', 'ubimuhwan_' + songKey + '_sheet.png');
              try { URL.revokeObjectURL(url); } catch (e) {}
            }, 'image/png');
          } catch (e) { try { URL.revokeObjectURL(url); } catch (e2) {} }
        };
        img.onerror = function () { try { URL.revokeObjectURL(url); } catch (e) {} };
        img.src = url;
        return { ok: true, format: 'png', pending: true, name: 'ubimuhwan_' + songKey + '_sheet.png' };
      } catch (e) { return { ok: false, reason: 'png', error: String(e) }; }
    }
    return { ok: false, reason: 'unknown-format' };
  }

  /* ---------- interactive sheet: tap a note to hear it ------------------- */
  function wireSheet() {
    var host = $('#v8mSvgHost');
    if (!host) return;
    host.addEventListener('click', function (e) {
      if (!sel.info) return;
      var tgt = e.target.closest ? e.target.closest('.v8sh-note') : null;
      if (!tgt) return;
      var i = parseInt(tgt.getAttribute('data-i'), 10);
      var nd = sel.info.notesData.filter(function (x) { return x.index === i; })[0] || sel.info.notesData[i];
      if (!nd) return;
      tone(nd.midi);
      tgt.classList.add('lit');
      setTimeout(function () { tgt.classList.remove('lit'); }, 260);
    });
  }
  var actx = null;
  function tone(midi) {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      actx = actx || new AC();
      var o = actx.createOscillator(), g = actx.createGain();
      o.type = 'triangle';
      o.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);
      g.gain.value = 0.12;
      o.connect(g); g.connect(actx.destination);
      var t = actx.currentTime;
      g.gain.setValueAtTime(0.12, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
      o.start(t); o.stop(t + 0.52);
      return true;
    } catch (e) { return false; }
  }

  /* ---------- screen init ------------------------------------------------- */
  function initScreen() {
    if ($('#scrMusic')) return;
    var scr = document.createElement('section');
    scr.id = 'scrMusic';
    scr.className = 'screen v8screen';
    scr.innerHTML =
      '<div class="res-top"><button id="btnMusicBack" class="icon" aria-label="홈">←</button>' +
      '<div><h2>🎵 음악 감상실</h2><p>전곡 듣기 · 실시간 피아노 악보 · 다운로드</p></div>' +
      '<span class="gem">💎 <b id="gemCountMusic">0</b></span></div>' +
      '<div class="v8m-body">' +
        '<div class="v8m-head"><div><b id="v8mSongTitle">곡을 골라 주세요</b><small id="v8mMeta">실시간 멜로디 악보가 여기에 그려져요</small></div>' +
          '<span class="v8m-clock" id="v8mPlayTime">0:00 / 0:00</span></div>' +
        '<div class="v8m-ctl">' +
          '<button id="v8mPlay" class="v8m-play" type="button" aria-pressed="false">▶</button>' +
          '<input id="v8mSeek" type="range" min="0" max="1000" value="0" aria-label="재생 위치">' +
          '<span id="v8mCur" class="v8m-cur">0:00 / 0:00</span>' +
        '</div>' +
        '<div class="v8m-stage"><div class="v8m-scroll" id="v8mScroll"><div id="v8mSvgHost"></div></div></div>' +
        '<div class="v8m-dl">' +
          '<button type="button" data-dl="svg">⬇ 악보 SVG</button>' +
          '<button type="button" data-dl="png">⬇ PNG</button>' +
          '<button type="button" data-dl="xml">⬇ MusicXML</button>' +
          '<button type="button" data-dl="html">⬇ 인쇄용 HTML</button>' +
        '</div>' +
        '<div class="v8m-tip">악보를 누르면 그 음이 피아노로 들려요 · 재생하면 빨간 재생선이 음악에 맞춰 움직여요</div>' +
        '<div class="v8m-list" id="v8mList"></div>' +
        '<div id="v8mAudioHost" hidden></div>' +
      '</div>';
    var host = document.getElementById('app');
    var toastEl = document.getElementById('toast');
    if (host && toastEl) host.insertBefore(scr, toastEl); else if (host) host.appendChild(scr);
    $('#btnMusicBack').addEventListener('click', function () {
      stopPlayback();
      window.__v8ui.show('home');
    });
    $('#v8mPlay').addEventListener('click', function () { togglePlay(); });
    $('#v8mSeek').addEventListener('input', function (e) { seek(+e.target.value); });
    Array.prototype.forEach.call(scr.querySelectorAll('[data-dl]'), function (b) {
      b.addEventListener('click', function () {
        var r = download(b.dataset.dl);
        if (!r || !r.ok) { window.__v8.toast('악보를 먼저 골라 주세요'); return; }
        window.__v8.toast('⬇ ' + r.name + ' 다운로드' + (r.bytes ? ' · ' + Math.round(r.bytes / 1024) + 'KB' : ''));
      });
    });
    wireSheet();
  }
  function open(key) {
    initScreen();
    window.__v8ui.show('music');
    refreshList();
    var E = api();
    var song = key ? E.songs.filter(function (s) { return s.key === key; })[0] : (sel.song || E.songs[0]);
    return select(song.key);
  }
  function state() {
    return {
      screen: !!($('#scrMusic') && $('#scrMusic').classList.contains('is-active')),
      song: sel.song && sel.song.key,
      info: sel.info ? { bpm: sel.info.bpm, sig: sel.info.sig, bars: sel.info.bars, notes: sel.info.notes, width: sel.info.width } : null,
      svgLen: (sel.svg || '').length,
      playing: !!(audio && !audio.paused) || synth.playing,
      playhead: (($('#v8ShHead') || {}).getAttribute ? $('#v8ShHead').getAttribute('transform') : '')
    };
  }

  /* v8.5: 게임에서 곡을 시작할 때 감상실 미리듣기도 반드시 멈춘다 */
  function stopPlayback() {
    if (audio) { try { audio.pause(); } catch (e) {} }
    synth.playing = false;
    setPlayIcon(false);
    if (raf) { try { cancelAnimationFrame(raf); } catch (e) {} raf = 0; }
    return true;
  }
  function playing() {
    if (audio && !audio.paused) return true;
    return !!synth.playing;
  }

  window.__v8sheet = {
    init: initScreen, open: open, select: select, state: state, build: buildSheet,
    stop: stopPlayback, playing: playing,
    info: function () { return sel.info; }, svg: sheetSVG, xml: function (info) { return musicXML(info || sel.info); },
    html: function (info, svg) { return sheetHTML(info || sel.info, svg || sel.svg); }, download: download,
    downloadBuilt: function (fmt, built) { return download(fmt, built); },
    playheadX: function (t) { return sel.info ? playheadX(sel.info, t) : 0; },
    playheadFor: function (info, t) { return info ? playheadX(info, t) : 0; },
    timeSig: timeSig, tune: tone, toggle: togglePlay, seek: seek,
    cache: sheetCache, list: function () { return listMarkup(); }
  };
})();
