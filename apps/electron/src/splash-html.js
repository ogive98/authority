'use strict';

/**
 * Écran de démarrage scindé 65 / 35 :
 *  - à gauche, le reveal de marque animé (identique à la page d'authentification) ;
 *  - à droite, un panneau blanc qui porte tout le texte : étapes, fichiers,
 *    version, erreurs et signatures.
 */
function buildSplashHtml({ wordmarkDataUri, companyLogoDataUri, version }) {
  const authorityMark = wordmarkDataUri
    ? `<img class="wordmark-img" src="${wordmarkDataUri}" alt="AUTHORITY" />`
    : '<span class="wordmark">AUTHORITY<sup>&#174;</sup></span>';
  const companyMark = companyLogoDataUri
    ? `<img class="company-logo" src="${companyLogoDataUri}" alt="Fattorie Covelli" />`
    : '<span class="company-fallback">Fattorie Covelli</span>';

  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>AUTHORITY</title>
<style>
  :root {
    --bg: #070b0a;
    --fg: #eef4f1;
    --muted: #8fa39c;
    --subtle: #64756f;
    --accent: #4ed8c3;
    --danger: #e2696a;
    --line: rgba(190, 255, 232, 0.08);
    --line-strong: rgba(190, 255, 232, 0.16);

    --panel-bg: #ffffff;
    --panel-fg: #101916;
    --panel-muted: #4c5a55;
    --panel-subtle: #7f8f89;
    --panel-accent: #0b7a6d;
    --panel-danger: #c23b3b;
    --panel-line: rgba(16, 25, 22, 0.09);
    --panel-line-strong: rgba(16, 25, 22, 0.16);
  }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { height: 100%; }
  body {
    font-family: "Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, Arial, sans-serif;
    background-color: var(--bg);
    color: var(--fg);
    overflow: hidden;
    user-select: none;
    -webkit-font-smoothing: antialiased;
  }
  .split { display: flex; width: 100%; height: 100vh; }

  /* ---- Volet gauche : reveal de marque (65 %) ---- */
  .brand-pane {
    position: relative;
    width: 65%;
    min-width: 0;
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: center;
    background-color: var(--bg);
    background-image: radial-gradient(900px 620px at 30% -12%, rgba(78, 216, 195, 0.10), transparent 62%);
  }
  .brand-pane .dots {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    z-index: 0;
    pointer-events: none;
    -webkit-mask-image: radial-gradient(ellipse 120% 90% at 50% 40%, #000 30%, transparent 78%);
    mask-image: radial-gradient(ellipse 120% 90% at 50% 40%, #000 30%, transparent 78%);
  }
  .shimmers { position: absolute; inset: 0; z-index: 0; pointer-events: none; overflow: hidden; }
  .shimmer {
    position: absolute;
    border-radius: 999px;
    background: var(--accent);
    box-shadow: 0 0 10px rgba(78, 216, 195, 0.45);
    opacity: 0;
    animation-name: breathe;
    animation-timing-function: ease-in-out;
    animation-iteration-count: infinite;
  }
  .shimmer.bright {
    box-shadow: 0 0 16px rgba(78, 216, 195, 0.7), 0 0 3px rgba(255, 255, 255, 0.35);
    animation-name: breatheBright;
  }

  .brand { position: relative; z-index: 1; width: min(520px, 74%); }
  .brand-row { position: relative; display: flex; align-items: center; justify-content: center; height: 56px; }
  .bar {
    position: absolute;
    left: 50%;
    top: -2px;
    bottom: -2px;
    width: 1px;
    z-index: 2;
    pointer-events: none;
    background: linear-gradient(to top, transparent, var(--accent) 26%, var(--accent));
    box-shadow: 0 0 14px rgba(78, 216, 195, 0.45);
    transform: translateX(-50%) scaleY(0);
    transform-origin: bottom;
    opacity: 0;
    animation: emergeBar 1000ms cubic-bezier(0.22, 0.61, 0.36, 1) 150ms both;
  }
  .side {
    position: absolute;
    top: 0;
    display: flex;
    height: 100%;
    align-items: center;
    opacity: 0;
    will-change: transform, opacity, filter, clip-path;
  }
  .side.left { right: 50%; margin-right: 22px; animation: emergeLeft 1100ms cubic-bezier(0.16, 0.84, 0.3, 1) 1150ms both; }
  .side.right { left: 50%; margin-left: 22px; animation: emergeRight 1100ms cubic-bezier(0.16, 0.84, 0.3, 1) 900ms both; }
  .inner { display: inline-flex; align-items: center; will-change: transform; animation: drift 7.5s ease-in-out 2200ms infinite alternate; }
  .inner.left { animation-duration: 8.5s; animation-delay: 2450ms; }
  .company-logo { display: block; height: 46px; width: auto; max-width: 240px; object-fit: contain; filter: invert(1); }
  .company-fallback { font-size: 13px; font-weight: 500; letter-spacing: 0.12em; text-transform: uppercase; color: var(--muted); }
  .powered { display: flex; flex-direction: column; align-items: flex-start; line-height: 1; }
  .powered-label { font-size: 8px; font-weight: 500; letter-spacing: 0.18em; text-transform: uppercase; color: var(--subtle); }
  .wordmark-img { display: block; height: 17px; width: auto; max-width: 190px; margin-top: 6px; }
  .wordmark { font-size: 11px; font-weight: 600; letter-spacing: 0.24em; line-height: 1; white-space: nowrap; }
  .wordmark sup { font-size: 6px; letter-spacing: 0; vertical-align: super; color: var(--subtle); margin-left: 1px; }

  /* ---- Volet droit : panneau blanc (35 %) ---- */
  .panel {
    position: relative;
    z-index: 2;
    width: 35%;
    min-width: 0;
    background: var(--panel-bg);
    color: var(--panel-fg);
    display: flex;
    flex-direction: column;
    padding: 44px 36px 26px;
    border-left: 1px solid var(--panel-line);
    overflow-y: auto;
  }
  .panel-kicker {
    font-size: 9px;
    font-weight: 600;
    letter-spacing: 0.22em;
    text-transform: uppercase;
    color: var(--panel-subtle);
    opacity: 0;
    animation: fadeIn 0.6s cubic-bezier(0.22, 0.61, 0.36, 1) 0.15s both;
  }
  .panel-title {
    margin-top: 10px;
    font-size: 17px;
    font-weight: 600;
    letter-spacing: -0.01em;
    line-height: 1.3;
    color: var(--panel-fg);
    opacity: 0;
    animation: rise 0.55s cubic-bezier(0.22, 0.61, 0.36, 1) 0.25s both;
  }
  .panel-sub {
    margin-top: 6px;
    font-size: 11px;
    line-height: 1.6;
    color: var(--panel-muted);
    opacity: 0;
    animation: rise 0.55s cubic-bezier(0.22, 0.61, 0.36, 1) 0.35s both;
  }

  .steps { position: relative; margin-top: 26px; padding-left: 16px; }
  .track { position: absolute; left: 0; top: 0; bottom: 0; width: 1px; background: var(--panel-line-strong); }
  .fill {
    position: absolute;
    left: 0;
    bottom: 0;
    width: 1px;
    height: 0;
    background: linear-gradient(to top, var(--panel-accent), rgba(11, 122, 109, 0.25));
    box-shadow: 0 0 10px rgba(11, 122, 109, 0.35);
    transition: height 0.5s cubic-bezier(0.22, 0.61, 0.36, 1);
  }
  .stage {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    height: 30px;
    opacity: 0;
    transform: translateY(9px);
    animation: rise 0.55s cubic-bezier(0.22, 0.61, 0.36, 1) both;
  }
  #st-db { animation-delay: 0.18s; }
  #st-migrate { animation-delay: 0.30s; }
  #st-api { animation-delay: 0.42s; }
  #st-web { animation-delay: 0.54s; }
  .stage-left { display: flex; align-items: center; gap: 9px; min-width: 0; }
  .dot { width: 4px; height: 4px; border-radius: 50%; background: var(--panel-line-strong); flex: 0 0 auto; transition: background 0.2s ease, opacity 0.2s ease; }
  .label { font-size: 11px; font-weight: 400; letter-spacing: 0.01em; color: var(--panel-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .state { font-size: 9px; letter-spacing: 0.02em; color: var(--panel-subtle); white-space: nowrap; }
  .stage[data-state="run"] .dot { background: var(--panel-accent); animation: pulse 1.3s ease-in-out infinite; }
  .stage[data-state="run"] .label { color: var(--panel-fg); }
  .stage[data-state="ok"] .dot { background: var(--panel-accent); opacity: 0.45; }
  .stage[data-state="ok"] .state { color: var(--panel-accent); }
  .stage[data-state="err"] .dot { background: var(--panel-danger); }
  .stage[data-state="err"] .state { color: var(--panel-danger); }

  .error {
    display: none;
    margin-top: 16px;
    padding: 10px 0 10px 12px;
    border-left: 1px solid var(--panel-danger);
    font-size: 10px;
    line-height: 1.6;
    color: var(--panel-muted);
    word-break: break-word;
  }
  .error.visible { display: block; }
  .error b { color: var(--panel-danger); font-weight: 600; }

  /* Flux des fichiers chargés — dans le panneau */
  .files {
    margin-top: 16px;
    padding-top: 12px;
    border-top: 1px solid var(--panel-line);
    opacity: 0;
    animation: fadeIn 0.6s cubic-bezier(0.22, 0.61, 0.36, 1) 1.1s both;
  }
  .files-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 8px;
    font-size: 8px;
    letter-spacing: 0.16em;
    text-transform: uppercase;
    color: var(--panel-subtle);
  }
  .files-count { letter-spacing: 0.08em; }
  .file-list {
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    gap: 3px;
    height: 118px;
    overflow: hidden;
    font-family: "Cascadia Mono", Consolas, "Courier New", monospace;
  }
  .file { display: flex; align-items: center; gap: 8px; font-size: 9px; line-height: 1.25; color: var(--panel-muted); opacity: 0; transform: translateY(4px); animation: rise 0.32s cubic-bezier(0.22, 0.61, 0.36, 1) both; }
  .file-dot { width: 3px; height: 3px; border-radius: 50%; background: var(--panel-line-strong); flex: 0 0 auto; }
  .file-name { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .file-state { font-size: 7px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--panel-subtle); }
  .file[data-state="run"] .file-dot { background: var(--panel-accent); animation: pulse 1.3s ease-in-out infinite; }
  .file[data-state="run"] .file-state { color: var(--panel-muted); }
  .file[data-state="ok"] .file-dot { background: var(--panel-accent); opacity: 0.45; }
  .file[data-state="ok"] .file-state { color: var(--panel-accent); }
  .file[data-state="err"] .file-dot { background: var(--panel-danger); }
  .file[data-state="err"] .file-state { color: var(--panel-danger); }

  .version {
    margin-top: auto;
    padding-top: 18px;
    display: flex;
    align-items: center;
    gap: 8px;
    opacity: 0;
    animation: fadeIn 0.6s cubic-bezier(0.22, 0.61, 0.36, 1) 1.3s both;
  }
  .version-label { font-size: 8px; letter-spacing: 0.16em; text-transform: uppercase; color: var(--panel-subtle); }
  .version-num { font-size: 10px; letter-spacing: 0.06em; color: var(--panel-fg); }
  .version-tag { padding: 2px 7px; border: 1px solid var(--panel-line-strong); border-radius: 999px; font-size: 7px; letter-spacing: 0.14em; text-transform: uppercase; color: var(--panel-accent); }

  .signatures {
    margin-top: 14px;
    padding-top: 14px;
    border-top: 1px solid var(--panel-line);
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 9.5px;
    letter-spacing: 0.02em;
    color: var(--panel-subtle);
    opacity: 0;
    animation: fadeIn 0.6s cubic-bezier(0.22, 0.61, 0.36, 1) 1.5s both;
  }
  .signatures .names { color: var(--panel-muted); letter-spacing: 0.04em; }

  @keyframes emergeBar {
    0% { transform: translateX(-50%) scaleY(0); opacity: 0; }
    20% { opacity: 0.9; }
    70% { transform: translateX(-50%) scaleY(1); opacity: 0.9; }
    100% { transform: translateX(-50%) scaleY(1); opacity: 0.55; }
  }
  @keyframes emergeLeft {
    from { opacity: 0; transform: translateX(46%) scale(0.92); filter: blur(9px); clip-path: inset(0 0 0 100%); }
    60% { opacity: 1; }
    to { opacity: 1; transform: none; filter: blur(0); clip-path: inset(0); }
  }
  @keyframes emergeRight {
    from { opacity: 0; transform: translateX(-46%) scale(0.92); filter: blur(9px); clip-path: inset(0 100% 0 0); }
    60% { opacity: 1; }
    to { opacity: 1; transform: none; filter: blur(0); clip-path: inset(0); }
  }
  @keyframes drift { from { transform: translateY(0); } to { transform: translateY(-3px); } }
  @keyframes fadeIn { to { opacity: 1; } }
  @keyframes rise { to { opacity: 1; transform: none; } }
  @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.25; } }
  @keyframes breathe { 0%, 100% { opacity: 0; transform: scale(0.7); } 45% { opacity: 0.5; transform: scale(1); } }
  @keyframes breatheBright { 0%, 100% { opacity: 0.08; transform: scale(0.75); } 45% { opacity: 0.95; transform: scale(1.08); } }

  @media (max-width: 900px) {
    .split { flex-direction: column; }
    .brand-pane { width: 100%; height: 42vh; flex: 0 0 auto; }
    .panel { width: 100%; flex: 1; border-left: 0; border-top: 1px solid var(--panel-line); padding: 28px 24px 20px; }
  }

  @media (prefers-reduced-motion: reduce) {
    .side, .inner, .stage, .file, .files, .version, .signatures,
    .panel-kicker, .panel-title, .panel-sub { animation: none; opacity: 1; transform: none; filter: none; clip-path: none; }
    .dot, .file-dot { animation: none; }
    .fill { transition: none; }
    .shimmer { animation: none; opacity: 0.35; transform: none; }
  }
</style>
</head>
<body>
  <div class="split">
    <section class="brand-pane" aria-hidden="true">
      <canvas class="dots" id="dots"></canvas>
      <div class="shimmers" id="shimmers"></div>
      <div class="brand">
        <div class="brand-row">
          <span class="bar"></span>
          <span class="side left"><span class="inner left">${companyMark}</span></span>
          <span class="side right"><span class="inner right"><span class="powered"><span class="powered-label">Powered by</span>${authorityMark}</span></span></span>
        </div>
      </div>
    </section>

    <aside class="panel">
      <p class="panel-kicker">D&#233;marrage</p>
      <h1 class="panel-title">Pr&#233;paration de l'environnement</h1>
      <p class="panel-sub">AUTHORITY ERP v&#233;rifie la base locale et d&#233;marre les services m&#233;tier.</p>

      <div class="steps">
        <div class="track"><div class="fill" id="fill"></div></div>
        <div class="stage" id="st-db" data-state="wait">
          <span class="stage-left"><span class="dot"></span><span class="label">Base de donn&#233;es locale</span></span>
          <span class="state">En attente</span>
        </div>
        <div class="stage" id="st-migrate" data-state="wait">
          <span class="stage-left"><span class="dot"></span><span class="label">Sch&#233;ma &amp; donn&#233;es</span></span>
          <span class="state">En attente</span>
        </div>
        <div class="stage" id="st-api" data-state="wait">
          <span class="stage-left"><span class="dot"></span><span class="label">Services m&#233;tier</span></span>
          <span class="state">En attente</span>
        </div>
        <div class="stage" id="st-web" data-state="wait">
          <span class="stage-left"><span class="dot"></span><span class="label">Interface AUTHORITY</span></span>
          <span class="state">En attente</span>
        </div>
      </div>

      <div class="files">
        <div class="files-head">
          <span>Fichiers charg&#233;s</span>
          <span class="files-count" id="files-count">0</span>
        </div>
        <div class="file-list" id="file-list" role="log" aria-live="polite"></div>
      </div>

      <div class="error" id="error"></div>

      <div class="version">
        <span class="version-label">Version</span>
        <span class="version-num">v${version}</span>
        <span class="version-tag">(beta)</span>
      </div>

      <div class="signatures">
        <span class="names">Haithem Hammami &#183; Giorgio Golia &#183; Ahmed Marzouk</span>
        <span>&#169; 2026 AUTHORITY ERP &#183; Desktop</span>
      </div>
    </aside>
  </div>

<script>
  (function () {
    var els = {
      db: document.getElementById('st-db'),
      migrate: document.getElementById('st-migrate'),
      api: document.getElementById('st-api'),
      web: document.getElementById('st-web')
    };
    window.__authStage = function (id, state, text) {
      var el = els[id];
      if (!el) return;
      el.setAttribute('data-state', state);
      var label = el.querySelector('.state');
      if (label && text) label.textContent = text;
    };
    window.__authProgress = function (pct) {
      var fill = document.getElementById('fill');
      if (fill) fill.style.height = Math.max(0, Math.min(100, pct)) + '%';
    };
    window.__authError = function (message) {
      var box = document.getElementById('error');
      if (!box) return;
      box.innerHTML = '<b>D&#233;marrage interrompu.</b> ' + message;
      box.classList.add('visible');
      var track = document.querySelector('.track');
      if (track) track.style.display = 'none';
    };
    var fileRows = {};
    var fileOrder = [];
    window.__authFile = function (name, state) {
      var list = document.getElementById('file-list');
      if (!list || !name) return;
      var row = fileRows[name];
      if (!row) {
        row = document.createElement('div');
        row.className = 'file';
        var dot = document.createElement('span');
        dot.className = 'file-dot';
        var label = document.createElement('span');
        label.className = 'file-name';
        label.textContent = name;
        var value = document.createElement('span');
        value.className = 'file-state';
        row.appendChild(dot);
        row.appendChild(label);
        row.appendChild(value);
        list.appendChild(row);
        fileRows[name] = row;
        fileOrder.push(name);
        while (fileOrder.length > 8) {
          var old = fileOrder.shift();
          if (fileRows[old]) {
            list.removeChild(fileRows[old]);
            delete fileRows[old];
          }
        }
        var count = document.getElementById('files-count');
        if (count) count.textContent = String(fileOrder.length);
      }
      row.setAttribute('data-state', state);
      var st = row.querySelector('.file-state');
      if (st) st.textContent = state === 'ok' ? 'ok' : state === 'err' ? 'err' : '...';
    };
  })();

  (function () {
    var canvas = document.getElementById('dots');
    var pane = document.querySelector('.brand-pane');
    if (!canvas || !pane) return;
    var ctx = canvas.getContext('2d');
    if (!ctx) return;

    var reduce = window.matchMedia
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false;
    var SUBTLE = [100, 117, 111];
    var ACCENT = [78, 216, 195];
    var SIZE = 220;
    var APPEAR_MS = 2500;
    var FADE_MS = 2400;
    var FRAME_MS = 33;
    var STRANDS = 5;
    var TRAIL_MS = 1100;
    var TRAIL_MIN_DIST = 2.2;
    var TRAIL_MAX = 160;
    var GAP = 12;

    function seeded(seed) {
      var a = seed >>> 0;
      return function () {
        a = (a + 0x6d2b79f5) >>> 0;
        var t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }

    var host = document.getElementById('shimmers');
    if (host) {
      var rnd = seeded(41);
      function addShimmers(count, bright, seedBase) {
        var r2 = seeded(seedBase);
        for (var i = 0; i < count; i += 1) {
          var s = document.createElement('span');
          s.className = bright ? 'shimmer bright' : 'shimmer';
          var size = bright ? 1.3 + r2() * 1.2 : 0.9 + r2() * 1.2;
          s.style.left = (4 + rnd() * 92).toFixed(2) + '%';
          s.style.top = (4 + rnd() * 92).toFixed(2) + '%';
          s.style.width = size.toFixed(2) + 'px';
          s.style.height = size.toFixed(2) + 'px';
          s.style.animationDelay = (r2() * 9).toFixed(2) + 's';
          s.style.animationDuration = ((bright ? 4.5 : 5) + r2() * (bright ? 5 : 6)).toFixed(2) + 's';
          host.appendChild(s);
        }
      }
      addShimmers(150, false, 17);
      addShimmers(25, true, 53);
    }

    var width = 0;
    var height = 0;
    var points = [];
    var cx = 0;
    var cy = 0;
    var placed = false;
    var axf = 0.2 + Math.random() * 0.6;
    var ayf = 0.22 + Math.random() * 0.56;
    var startedAt = 0;
    var last = -Infinity;
    var visibleMs = 0;
    var reveal = 0;
    var frame = 0;
    var pointer = { x: 0, y: 0, at: -Infinity };
    var velocity = { x: 0, y: 0 };
    var energy = 0;
    var phase = Math.random() * Math.PI * 2;
    var trail = [];
    var motes = [];

    function makeMote() {
      return {
        angle: Math.random() * Math.PI * 2,
        radius: SIZE * (0.36 + Math.random() * 0.34),
        drift: 5 + Math.random() * 14,
        spin: (Math.random() - 0.5) * 0.5,
        ttl: 1.8 + Math.random() * 2.2,
        life: Math.random() * 2,
        size: 1 + Math.random() * 1.1
      };
    }
    for (var mi = 0; mi < 42; mi += 1) motes.push(makeMote());

    function resize() {
      width = pane.clientWidth || window.innerWidth;
      height = pane.clientHeight || window.innerHeight;
      var dpr = Math.min(window.devicePixelRatio || 1, 1.25);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      points = [];
      trail.length = 0;
      for (var y = GAP * 0.5; y < height; y += GAP) {
        for (var x = GAP * 0.5; x < width; x += GAP) {
          points.push({ x: x, y: y, phase: (x * 0.011 + y * 0.017) % (Math.PI * 2) });
        }
      }
      if (!placed) {
        placed = true;
        cx = width * axf;
        cy = height * ayf;
      }
      if (reduce) drawScene(0, false);
    }

    function stepMotes(dt) {
      var surge = 1 + energy * 1.8;
      for (var i = 0; i < motes.length; i += 1) {
        var m = motes[i];
        m.life += dt;
        m.angle += m.spin * dt * (1 + energy * 1.5);
        m.radius += m.drift * dt * surge;
        if (m.life > m.ttl) motes[i] = makeMote();
      }
    }

    function drawTrail() {
      if (reveal <= 0.02 || trail.length < 3) return;
      var newest = trail[trail.length - 1];
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (var s = 0; s < STRANDS; s += 1) {
        var spread = (s - (STRANDS - 1) / 2) * (5 + energy * 10);
        var sway = 4 + energy * 18 + s * 1.6;
        var ph = newest.t * 0.0011 + s * 0.9;
        var pts = [];
        for (var i = 0; i < trail.length; i += 1) {
          var sample = trail[i];
          var age = Math.min(1, (newest.t - sample.t) / TRAIL_MS);
          var prev = i > 0 ? trail[i - 1] : sample;
          var dx = sample.x - prev.x;
          var dy = sample.y - prev.y;
          var len = Math.sqrt(dx * dx + dy * dy) || 1;
          var nx = -dy / len;
          var ny = dx / len;
          var drift = Math.pow(age, 0.7);
          var wave =
            (Math.sin(age * 11 + ph) * 0.72 + Math.sin(age * 23 + ph * 1.7) * 0.28) *
            sway *
            age;
          pts.push({
            x: sample.x + nx * (spread * drift + wave),
            y: sample.y + ny * (spread * drift - wave)
          });
        }
        if (pts.length < 2) continue;
        var head = pts[0];
        var tail = pts[pts.length - 1];
        var base = (0.22 + 0.1 * energy) * reveal;
        var grad = ctx.createLinearGradient(head.x, head.y, tail.x, tail.y);
        grad.addColorStop(0, 'rgba(' + ACCENT[0] + ', ' + ACCENT[1] + ', ' + ACCENT[2] + ', ' + base.toFixed(3) + ')');
        grad.addColorStop(0.55, 'rgba(' + ACCENT[0] + ', ' + ACCENT[1] + ', ' + ACCENT[2] + ', ' + (base * 0.4).toFixed(3) + ')');
        grad.addColorStop(1, 'rgba(' + ACCENT[0] + ', ' + ACCENT[1] + ', ' + ACCENT[2] + ', 0)');
        ctx.beginPath();
        ctx.moveTo(head.x, head.y);
        for (var j = 1; j < pts.length - 1; j += 1) {
          var mx = (pts[j].x + pts[j + 1].x) / 2;
          var my = (pts[j].y + pts[j + 1].y) / 2;
          ctx.quadraticCurveTo(pts[j].x, pts[j].y, mx, my);
        }
        ctx.lineTo(tail.x, tail.y);
        ctx.strokeStyle = grad;
        ctx.lineWidth = 0.9 + energy * 1.1 + (s === 2 ? 0.5 : 0);
        ctx.stroke();
      }
    }

    function drawScene(t, withMotes) {
      ctx.clearRect(0, 0, width, height);
      drawTrail();
      var radius = SIZE / 2;
      var reach = radius * 2;
      var step = 0.055;
      var paths = new Array(10);
      for (var q = 0; q < points.length; q += 1) {
        var p = points[q];
        var x = p.x;
        var y = p.y;
        var alpha = 0.16 + 0.03 * Math.sin(t * 0.0009 + p.phase);
        var dx = p.x - cx;
        var dy = p.y - cy;
        var dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < reach && reveal > 0) {
          var k = (1 - dist / reach) * reveal;
          var nx = dx / (dist || 1);
          var ny = dy / (dist || 1);
          var push = k * k * radius * 0.42;
          var swirl = k * k * 26 * (1 + energy * 1.6);
          x += nx * push - ny * swirl;
          y += ny * push + nx * swirl;
          var turbX =
            Math.sin(p.x * 0.033 + t * 0.0065 + phase) *
            Math.cos(p.y * 0.027 - t * 0.0055);
          var turbY =
            Math.cos(p.x * 0.024 - t * 0.0075 + p.phase) *
            Math.sin(p.y * 0.031 + t * 0.0045);
          var amp = k * (3.2 + energy * 26);
          x += (turbX + 0.35 * Math.sin(p.phase * 9 + t * 0.011)) * amp;
          y += (turbY + 0.35 * Math.cos(p.phase * 7 - t * 0.013)) * amp;
          alpha += k * 0.34;
        }
        var bucket = Math.min(9, Math.floor(alpha / step));
        var path = paths[bucket] || (paths[bucket] = new Path2D());
        path.rect(x, y, 1.5, 1.5);
      }
      for (var b = 0; b < 10; b += 1) {
        var bp = paths[b];
        if (!bp) continue;
        var a = Math.min(0.55, (b + 0.5) * step);
        ctx.fillStyle =
          b >= 7
            ? 'rgba(' + ACCENT[0] + ', ' + ACCENT[1] + ', ' + ACCENT[2] + ', ' + (a * 0.85).toFixed(3) + ')'
            : 'rgba(' + SUBTLE[0] + ', ' + SUBTLE[1] + ', ' + SUBTLE[2] + ', ' + a.toFixed(3) + ')';
        ctx.fill(bp);
      }
      if (!withMotes) return;
      for (var mi2 = 0; mi2 < motes.length; mi2 += 1) {
        var m = motes[mi2];
        var progress = m.life / m.ttl;
        var ma = Math.pow(Math.sin(Math.PI * progress), 1.3) * 0.9 * reveal;
        if (ma <= 0.01) continue;
        var mx = cx + Math.cos(m.angle) * m.radius;
        var my = cy + Math.sin(m.angle) * m.radius;
        ctx.beginPath();
        ctx.fillStyle = 'rgba(' + ACCENT[0] + ', ' + ACCENT[1] + ', ' + ACCENT[2] + ', ' + (ma * 0.2).toFixed(3) + ')';
        ctx.arc(mx, my, m.size * 3.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.fillStyle = 'rgba(' + ACCENT[0] + ', ' + ACCENT[1] + ', ' + ACCENT[2] + ', ' + ma.toFixed(3) + ')';
        ctx.arc(mx, my, m.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function paint(now) {
      if (now - last < FRAME_MS) return;
      var dt = last === -Infinity ? 0.016 : Math.min(0.1, (now - last) / 1000);
      last = now;
      if (!startedAt) startedAt = now;
      var t = now - startedAt + 1400;

      visibleMs += dt * 1000;
      var raw = Math.min(1, Math.max(0, (visibleMs - APPEAR_MS) / FADE_MS));
      reveal = raw * raw * (3 - 2 * raw);

      var anchorX = width * axf;
      var anchorY = height * ayf;
      var driftX =
        anchorX +
        width * (0.035 * Math.sin(t * 0.00016) + 0.014 * Math.sin(t * 0.00053));
      var driftY =
        anchorY +
        height * (0.028 * Math.cos(t * 0.00013) + 0.011 * Math.cos(t * 0.00047));
      var follow = now - pointer.at < 2600 && reveal > 0.05;
      var targetX = follow ? pointer.x : driftX;
      var targetY = follow ? pointer.y : driftY;
      var tau = follow ? 0.26 : 1.1;
      var ease = 1 - Math.exp(-dt / tau);
      cx += (targetX - cx) * ease;
      cy += (targetY - cy) * ease;

      var lp = trail[trail.length - 1];
      if (!lp || Math.hypot(cx - lp.x, cy - lp.y) > TRAIL_MIN_DIST) {
        trail.push({ x: cx, y: cy, t: now });
        if (trail.length > TRAIL_MAX) trail.shift();
      }
      while (trail.length && now - trail[0].t > TRAIL_MS) trail.shift();

      energy *= Math.exp(-dt / 0.62);
      phase += dt * (1.6 + 7 * energy);

      stepMotes(dt);
      drawScene(t, true);
    }

    function tick(now) {
      frame = window.requestAnimationFrame(tick);
      paint(now);
    }

    function start() {
      cancelAnimationFrame(frame);
      startedAt = 0;
      last = -Infinity;
      frame = window.requestAnimationFrame(tick);
    }

    window.addEventListener('pointermove', function (event) {
      var now = performance.now();
      var prevX = pointer.x;
      var prevY = pointer.y;
      var prevAt = pointer.at;
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      pointer.at = now;
      if (prevAt === -Infinity || reveal <= 0) return;

      var gap = Math.max(16, now - prevAt);
      var vx = ((event.clientX - prevX) / gap) * 1000;
      var vy = ((event.clientY - prevY) / gap) * 1000;
      velocity.x += (vx - velocity.x) * 0.35;
      velocity.y += (vy - velocity.y) * 0.35;
      var speed = Math.sqrt(velocity.x * velocity.x + velocity.y * velocity.y);
      var e = Math.min(1, speed / 900);
      if (e > energy) energy = e;
    }, { passive: true });

    window.addEventListener('resize', resize);

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        cancelAnimationFrame(frame);
      } else if (!reduce) {
        start();
      }
    });

    resize();
    if (reduce) {
      reveal = 1;
      drawScene(0, false);
    } else {
      start();
    }
  })();
</script>
</body>
</html>`;
}

module.exports = { buildSplashHtml };
