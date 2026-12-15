'use strict';

/**
 * Écran de démarrage scindé 70 / 30 :
 *  - à gauche, le reveal de marque animé (identique à la page d'authentification) ;
 *  - à droite, un panneau blanc qui porte tout le texte : étapes, fichiers,
 *    version, erreurs et signatures.
 */
function buildSplashHtml({ wordmarkDataUri, companyLogoDataUri, version, seed }) {
  const skySeed = Number.isFinite(seed) ? seed >>> 0 : null;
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
    --bg: #090e0c;
    --fg: #eef4f1;
    --muted: #a3b1ac;
    --subtle: #74847e;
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

  /* ---- Volet gauche : reveal de marque (70 %) ---- */
  .brand-pane {
    position: relative;
    width: 70%;
    min-width: 0;
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: center;
    background-color: var(--bg);
    background-image: radial-gradient(900px 620px at 30% -12%, rgba(78, 216, 195, 0.10), transparent 62%);
  }
  .sky, .comet { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
  .sky { z-index: 1; opacity: 0; animation: skyIn 1400ms ease-out 120ms both; }
  .vignette {
    position: absolute;
    inset: 0;
    z-index: 2;
    pointer-events: none;
    opacity: 0.6;
    background: radial-gradient(ellipse 62% 52% at 50% 45%, transparent 18%, rgba(9, 14, 12, 0.82) 100%);
  }
  .comet { z-index: 3; }
  @keyframes skyIn { to { opacity: 1; } }

  .brand { position: relative; z-index: 4; width: min(560px, 76%); }
  .brand-row { position: relative; display: flex; align-items: center; justify-content: center; height: 46px; }
  .bar {
    position: absolute;
    left: 50%;
    top: -4px;
    bottom: -4px;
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
  .side.left { right: 50%; margin-right: 18px; animation: emergeLeft 1100ms cubic-bezier(0.16, 0.84, 0.3, 1) 1150ms both; }
  .side.right { left: 50%; margin-left: 18px; animation: emergeRight 1100ms cubic-bezier(0.16, 0.84, 0.3, 1) 900ms both; }
  .inner { display: inline-flex; align-items: center; will-change: transform; animation: drift 7.5s ease-in-out 2200ms infinite alternate; }
  .inner.left { animation-duration: 8.5s; animation-delay: 2450ms; }
  .company-logo { display: block; height: 44px; width: auto; max-width: 240px; object-fit: contain; filter: invert(1); }
  .company-fallback { font-size: 13px; font-weight: 500; letter-spacing: 0.12em; text-transform: uppercase; color: var(--muted); }
  .powered { display: flex; flex-direction: column; align-items: flex-start; line-height: 1; }
  .powered-label { font-size: 8px; font-weight: 500; letter-spacing: 0.18em; text-transform: uppercase; color: var(--subtle); }
  .wordmark-img { display: block; height: 15px; width: auto; max-width: 190px; margin-top: 6px; }
  .wordmark { font-size: 11px; font-weight: 600; letter-spacing: 0.24em; line-height: 1; white-space: nowrap; }
  .wordmark sup { font-size: 6px; letter-spacing: 0; vertical-align: super; color: var(--subtle); margin-left: 1px; }

  /* ---- Volet droit : panneau blanc (30 %) ---- */
  .panel {
    position: relative;
    z-index: 2;
    width: 30%;
    min-width: 0;
    background: var(--panel-bg);
    color: var(--panel-fg);
    display: flex;
    flex-direction: column;
    padding: 30px 28px 22px;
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
    margin-top: 8px;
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

  .steps { position: relative; margin-top: 18px; padding-left: 16px; }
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
    height: 26px;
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
    margin-top: 12px;
    padding-top: 10px;
    border-top: 1px solid var(--panel-line);
    opacity: 0;
    animation: fadeIn 0.6s cubic-bezier(0.22, 0.61, 0.36, 1) 1.1s both;
  }
  .files-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 6px;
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
    height: 86px;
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
    padding-top: 10px;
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
    margin-top: 10px;
    padding-top: 10px;
    border-top: 1px solid var(--panel-line);
    display: flex;
    flex-direction: column;
    gap: 3px;
    font-size: 9px;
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
  @keyframes drift { from { transform: translateY(0); } to { transform: translateY(-2.5px); } }
  @keyframes fadeIn { to { opacity: 1; } }
  @keyframes rise { to { opacity: 1; transform: none; } }
  @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.25; } }

  @media (max-width: 900px) {
    .split { flex-direction: column; }
    .brand-pane { width: 100%; height: 42vh; flex: 0 0 auto; }
    .panel { width: 100%; flex: 1; border-left: 0; border-top: 1px solid var(--panel-line); padding: 28px 24px 20px; }
  }

  @media (prefers-reduced-motion: reduce) {
    .side, .inner, .stage, .file, .files, .version, .signatures,
    .panel-kicker, .panel-title, .panel-sub { animation: none; opacity: 1; transform: none; filter: none; clip-path: none; }
    .bar { animation: none; opacity: 0.55; transform: translateX(-50%) scaleY(1); }
    .dot, .file-dot { animation: none; }
    .fill { transition: none; }
    .sky { animation: none; opacity: 1; }
    .comet { display: none; }
  }
</style>
</head>
<body>
  <div class="split">
    <section class="brand-pane" aria-hidden="true">
      <canvas class="sky" id="sky"></canvas>
      <div class="vignette"></div>
      <canvas class="comet" id="comet"></canvas>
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
    var canvas = document.getElementById('sky');
    var pane = canvas ? canvas.parentElement : null;
    if (!canvas || !pane) return;
    var ctx = canvas.getContext('2d');
    if (!ctx) return;

    var reduce = window.matchMedia
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false;
    var SKY_SEED = ${skySeed === null ? 'null' : String(skySeed)};
    var DOT = 'rgba(116, 132, 126, ';
    var LINE = 'rgba(78, 216, 195, ';
    var STAR = 'rgba(176, 255, 238, ';
    var GRID_STEP = 10;
    var GRID_ORIGIN = 4;
    var FRAME_MS = 33;
    var ERA_MS = 60000;
    var SALT_WAVE = 0x1b873593;
    var SALT_ERA = 0xc2b2ae35;
    var SALT_SPARKLE = 0x68e31da4;

    var CATALOGUE = [
      {
        // Grande Casserole (Grande Ourse)
        stars: [
          [0.82, 0.22, 0.9],
          [0.64, 0.27, 0.85],
          [0.48, 0.3, 0.9],
          [0.36, 0.36, 0.7],
          [0.37, 0.62, 0.8],
          [0.56, 0.68, 0.8],
          [0.66, 0.48, 0.95],
        ],
        edges: [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 4],
          [4, 5],
          [5, 6],
          [6, 3],
        ],
      },
      {
        // Cassiopée (W)
        stars: [
          [0.08, 0.28, 0.9],
          [0.3, 0.62, 0.9],
          [0.5, 0.34, 0.85],
          [0.7, 0.66, 0.95],
          [0.92, 0.3, 0.9],
        ],
        edges: [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 4],
        ],
      },
      {
        // Orion
        stars: [
          [0.22, 0.14, 1.0],
          [0.72, 0.2, 0.85],
          [0.36, 0.48, 0.85],
          [0.5, 0.5, 0.95],
          [0.64, 0.52, 0.85],
          [0.3, 0.86, 0.85],
          [0.74, 0.84, 1.0],
          [0.48, 0.04, 0.6],
        ],
        edges: [
          [0, 7],
          [7, 1],
          [1, 4],
          [4, 3],
          [3, 2],
          [2, 0],
          [2, 5],
          [4, 6],
          [5, 6],
        ],
      },
      {
        // Cygne (croix du Nord)
        stars: [
          [0.5, 0.08, 1.0],
          [0.5, 0.48, 0.9],
          [0.5, 0.9, 0.8],
          [0.14, 0.36, 0.8],
          [0.86, 0.58, 0.8],
          [0.3, 0.26, 0.6],
        ],
        edges: [
          [0, 1],
          [1, 2],
          [3, 1],
          [1, 4],
          [0, 5],
        ],
      },
      {
        // Petite Casserole (Petite Ourse)
        stars: [
          [0.1, 0.16, 0.95],
          [0.28, 0.3, 0.7],
          [0.46, 0.28, 0.75],
          [0.62, 0.42, 0.75],
          [0.76, 0.6, 0.7],
          [0.6, 0.72, 0.7],
          [0.46, 0.58, 0.75],
        ],
        edges: [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 4],
          [4, 5],
          [5, 6],
          [6, 3],
        ],
      },
      {
        // Lyre (Véga + parallélogramme)
        stars: [
          [0.24, 0.1, 1.0],
          [0.4, 0.34, 0.7],
          [0.5, 0.18, 0.7],
          [0.56, 0.46, 0.7],
          [0.34, 0.54, 0.72],
          [0.44, 0.72, 0.78],
        ],
        edges: [
          [0, 1],
          [1, 2],
          [2, 0],
          [1, 3],
          [3, 5],
          [5, 4],
          [4, 1],
        ],
      },
      {
        // Lion
        stars: [
          [0.18, 0.74, 1.0],
          [0.24, 0.62, 0.75],
          [0.32, 0.5, 0.9],
          [0.44, 0.48, 0.8],
          [0.52, 0.36, 0.65],
          [0.42, 0.26, 0.72],
          [0.62, 0.32, 0.75],
          [0.9, 0.42, 0.9],
          [0.62, 0.7, 0.7],
        ],
        edges: [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 4],
          [4, 5],
          [3, 6],
          [6, 7],
          [2, 8],
          [8, 7],
        ],
      },
      {
        // Taureau
        stars: [
          [0.44, 0.56, 1.0],
          [0.34, 0.44, 0.75],
          [0.52, 0.42, 0.75],
          [0.3, 0.72, 0.72],
          [0.58, 0.64, 0.72],
          [0.12, 0.14, 0.9],
          [0.82, 0.12, 0.85],
        ],
        edges: [
          [1, 0],
          [0, 2],
          [1, 5],
          [2, 6],
          [0, 3],
          [0, 4],
        ],
      },
      {
        // Gémeaux
        stars: [
          [0.44, 0.14, 0.9],
          [0.6, 0.18, 1.0],
          [0.4, 0.34, 0.68],
          [0.62, 0.4, 0.72],
          [0.36, 0.54, 0.76],
          [0.64, 0.6, 0.68],
          [0.3, 0.74, 0.72],
          [0.7, 0.78, 0.75],
          [0.34, 0.88, 0.75],
        ],
        edges: [
          [0, 2],
          [2, 4],
          [4, 6],
          [6, 8],
          [1, 3],
          [3, 5],
          [5, 7],
          [2, 3],
          [4, 5],
        ],
      },
      {
        // Dauphin
        stars: [
          [0.28, 0.44, 0.8],
          [0.4, 0.3, 0.8],
          [0.54, 0.34, 0.85],
          [0.46, 0.56, 0.8],
          [0.34, 0.58, 0.72],
          [0.12, 0.74, 0.7],
        ],
        edges: [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 4],
          [4, 0],
          [0, 5],
        ],
      },
      {
        // Couronne boréale
        stars: [
          [0.1, 0.6, 0.75],
          [0.2, 0.44, 0.78],
          [0.34, 0.32, 0.8],
          [0.5, 0.28, 0.95],
          [0.66, 0.32, 0.8],
          [0.8, 0.44, 0.78],
          [0.9, 0.6, 0.75],
        ],
        edges: [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 4],
          [4, 5],
          [5, 6],
        ],
      },
      {
        // Croix du Sud
        stars: [
          [0.5, 0.1, 0.95],
          [0.5, 0.86, 0.95],
          [0.16, 0.48, 0.85],
          [0.84, 0.5, 0.85],
          [0.58, 0.6, 0.65],
        ],
        edges: [
          [0, 1],
          [2, 3],
        ],
      },
      {
        // Pégase (Grand Carré + encolure)
        stars: [
          [0.14, 0.22, 0.9],
          [0.78, 0.16, 0.85],
          [0.84, 0.7, 0.8],
          [0.24, 0.74, 0.85],
          [0.6, 0.42, 0.7],
          [0.46, 0.58, 0.65],
        ],
        edges: [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 0],
          [3, 5],
          [5, 4],
          [4, 1],
        ],
      },
      {
        // Andromède (chaîne)
        stars: [
          [0.08, 0.26, 0.9],
          [0.3, 0.42, 0.78],
          [0.5, 0.36, 0.82],
          [0.7, 0.54, 0.8],
          [0.9, 0.4, 0.95],
          [0.38, 0.66, 0.65],
        ],
        edges: [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 4],
          [2, 5],
        ],
      },
      {
        // Persée
        stars: [
          [0.2, 0.18, 0.85],
          [0.36, 0.34, 0.8],
          [0.5, 0.5, 1.0],
          [0.32, 0.62, 0.7],
          [0.62, 0.7, 0.85],
          [0.8, 0.84, 0.7],
          [0.14, 0.8, 0.7],
        ],
        edges: [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 0],
          [2, 4],
          [4, 5],
          [3, 6],
        ],
      },
      {
        // Hercule (clé de voûte + membres)
        stars: [
          [0.34, 0.28, 0.85],
          [0.52, 0.24, 0.8],
          [0.6, 0.44, 0.8],
          [0.42, 0.48, 0.78],
          [0.12, 0.2, 0.75],
          [0.2, 0.66, 0.78],
          [0.78, 0.16, 0.75],
          [0.88, 0.6, 0.8],
          [0.6, 0.84, 0.72],
        ],
        edges: [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 0],
          [0, 4],
          [3, 5],
          [2, 6],
          [2, 7],
          [3, 8],
        ],
      },
      {
        // Bouvier (cerf-volant)
        stars: [
          [0.5, 0.08, 1.0],
          [0.32, 0.36, 0.8],
          [0.68, 0.38, 0.85],
          [0.42, 0.66, 0.8],
          [0.6, 0.7, 0.75],
          [0.24, 0.86, 0.7],
          [0.78, 0.88, 0.7],
        ],
        edges: [
          [0, 1],
          [0, 2],
          [1, 2],
          [1, 3],
          [2, 4],
          [3, 4],
          [3, 5],
          [4, 6],
        ],
      },
      {
        // Vierge (Y)
        stars: [
          [0.5, 0.14, 0.85],
          [0.34, 0.36, 0.8],
          [0.72, 0.34, 0.95],
          [0.5, 0.58, 0.8],
          [0.26, 0.82, 0.78],
          [0.74, 0.84, 0.75],
          [0.88, 0.5, 0.7],
        ],
        edges: [
          [0, 1],
          [0, 2],
          [1, 3],
          [2, 3],
          [3, 4],
          [3, 5],
          [2, 6],
        ],
      },
      {
        // Scorpion (cœur d'Antarès + queue)
        stars: [
          [0.1, 0.2, 0.85],
          [0.22, 0.32, 0.8],
          [0.3, 0.46, 0.95],
          [0.38, 0.56, 0.8],
          [0.46, 0.68, 0.8],
          [0.54, 0.8, 0.85],
          [0.66, 0.88, 0.8],
          [0.78, 0.84, 0.78],
          [0.86, 0.72, 0.78],
          [0.84, 0.58, 0.75],
          [0.74, 0.5, 0.7],
        ],
        edges: [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 4],
          [4, 5],
          [5, 6],
          [6, 7],
          [7, 8],
          [8, 9],
          [9, 10],
        ],
      },
      {
        // Sagittaire (théière)
        stars: [
          [0.18, 0.24, 0.8],
          [0.42, 0.2, 0.85],
          [0.66, 0.26, 0.8],
          [0.72, 0.46, 0.8],
          [0.5, 0.44, 0.85],
          [0.34, 0.5, 0.7],
          [0.24, 0.66, 0.8],
          [0.5, 0.68, 0.75],
          [0.76, 0.68, 0.85],
          [0.28, 0.84, 0.7],
          [0.72, 0.86, 0.75],
        ],
        edges: [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 4],
          [4, 5],
          [5, 0],
          [5, 6],
          [6, 7],
          [7, 8],
          [3, 8],
          [6, 9],
          [7, 10],
          [8, 10],
        ],
      },
      {
        // Verseau (zigzag)
        stars: [
          [0.1, 0.3, 0.8],
          [0.26, 0.42, 0.75],
          [0.42, 0.34, 0.8],
          [0.58, 0.48, 0.85],
          [0.72, 0.42, 0.8],
          [0.86, 0.58, 0.75],
          [0.3, 0.68, 0.7],
          [0.5, 0.72, 0.75],
          [0.66, 0.86, 0.7],
        ],
        edges: [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 4],
          [4, 5],
          [1, 6],
          [6, 7],
          [7, 8],
        ],
      },
      {
        // Poissons (anneau + V)
        stars: [
          [0.14, 0.2, 0.75],
          [0.34, 0.28, 0.75],
          [0.56, 0.34, 0.8],
          [0.78, 0.4, 0.85],
          [0.88, 0.22, 0.75],
          [0.82, 0.64, 0.8],
          [0.62, 0.8, 0.75],
          [0.42, 0.72, 0.8],
          [0.28, 0.86, 0.7],
          [0.5, 0.54, 0.7],
        ],
        edges: [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 4],
          [3, 9],
          [9, 5],
          [5, 6],
          [6, 7],
          [7, 8],
        ],
      },
      {
        // Bélier
        stars: [
          [0.2, 0.68, 0.85],
          [0.36, 0.5, 0.8],
          [0.58, 0.36, 0.9],
          [0.82, 0.3, 0.8],
          [0.86, 0.52, 0.7],
        ],
        edges: [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 4],
          [2, 4],
        ],
      },
      {
        // Cocher (pentagone)
        stars: [
          [0.3, 0.12, 0.95],
          [0.7, 0.18, 0.8],
          [0.82, 0.5, 0.75],
          [0.56, 0.7, 0.8],
          [0.26, 0.54, 0.85],
          [0.46, 0.34, 0.7],
        ],
        edges: [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 4],
          [4, 0],
          [4, 5],
          [5, 1],
        ],
      },
      {
        // Aigle
        stars: [
          [0.5, 0.14, 0.95],
          [0.34, 0.4, 0.8],
          [0.68, 0.38, 0.85],
          [0.5, 0.52, 0.85],
          [0.48, 0.74, 0.8],
          [0.36, 0.88, 0.75],
          [0.62, 0.88, 0.75],
        ],
        edges: [
          [0, 1],
          [0, 2],
          [1, 3],
          [2, 3],
          [3, 4],
          [4, 5],
          [4, 6],
        ],
      },
      {
        // Petit Chien
        stars: [
          [0.24, 0.38, 0.95],
          [0.7, 0.56, 0.8],
          [0.56, 0.72, 0.65],
        ],
        edges: [
          [0, 1],
          [1, 2],
        ],
      },
      {
        // Grand Chien (Sirius)
        stars: [
          [0.4, 0.22, 1.0],
          [0.34, 0.42, 0.8],
          [0.58, 0.4, 0.78],
          [0.62, 0.6, 0.75],
          [0.66, 0.8, 0.85],
          [0.26, 0.76, 0.7],
          [0.46, 0.56, 0.7],
        ],
        edges: [
          [0, 1],
          [0, 2],
          [1, 2],
          [2, 3],
          [3, 4],
          [1, 6],
          [6, 5],
        ],
      },
      {
        // Lièvre
        stars: [
          [0.32, 0.22, 0.8],
          [0.46, 0.26, 0.78],
          [0.56, 0.44, 0.8],
          [0.44, 0.6, 0.8],
          [0.28, 0.62, 0.75],
          [0.42, 0.82, 0.78],
          [0.62, 0.78, 0.7],
        ],
        edges: [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 4],
          [4, 0],
          [3, 6],
          [6, 5],
        ],
      },
      {
        // Dragon (sinueux)
        stars: [
          [0.18, 0.18, 0.8],
          [0.38, 0.12, 0.8],
          [0.58, 0.2, 0.85],
          [0.72, 0.34, 0.8],
          [0.62, 0.5, 0.95],
          [0.44, 0.56, 0.78],
          [0.3, 0.68, 0.75],
          [0.46, 0.8, 0.8],
          [0.66, 0.84, 0.75],
          [0.82, 0.72, 0.7],
          [0.26, 0.36, 0.7],
        ],
        edges: [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 4],
          [4, 5],
          [5, 6],
          [6, 7],
          [7, 8],
          [8, 9],
          [0, 10],
          [10, 6],
        ],
      },
      {
        // Céphée (maison)
        stars: [
          [0.5, 0.1, 0.85],
          [0.22, 0.36, 0.78],
          [0.78, 0.38, 0.8],
          [0.36, 0.72, 0.78],
          [0.66, 0.74, 0.75],
          [0.5, 0.56, 0.7],
        ],
        edges: [
          [0, 1],
          [0, 2],
          [1, 3],
          [2, 4],
          [3, 4],
          [1, 5],
          [5, 2],
        ],
      },
      {
        // Éridan (rivière)
        stars: [
          [0.86, 0.1, 0.9],
          [0.74, 0.26, 0.8],
          [0.64, 0.4, 0.78],
          [0.5, 0.46, 0.8],
          [0.38, 0.62, 0.75],
          [0.26, 0.7, 0.78],
          [0.14, 0.86, 0.85],
          [0.48, 0.78, 0.7],
        ],
        edges: [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 4],
          [4, 5],
          [5, 6],
          [4, 7],
        ],
      },
      {
        // Triangle
        stars: [
          [0.5, 0.14, 0.82],
          [0.18, 0.8, 0.78],
          [0.82, 0.78, 0.8],
          [0.44, 0.62, 0.7],
        ],
        edges: [
          [0, 1],
          [1, 2],
          [2, 0],
          [0, 3],
          [3, 1],
          [3, 2],
        ],
      },
      {
        // Flèche
        stars: [
          [0.5, 0.1, 0.8],
          [0.5, 0.48, 0.78],
          [0.2, 0.4, 0.72],
          [0.8, 0.42, 0.72],
          [0.5, 0.82, 0.78],
        ],
        edges: [
          [0, 1],
          [1, 4],
          [2, 1],
          [1, 3],
        ],
      },
      {
        // Colombe
        stars: [
          [0.26, 0.24, 0.8],
          [0.46, 0.3, 0.78],
          [0.6, 0.44, 0.75],
          [0.5, 0.62, 0.8],
          [0.36, 0.72, 0.75],
          [0.66, 0.76, 0.72],
          [0.2, 0.5, 0.7],
        ],
        edges: [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 4],
          [4, 0],
          [3, 5],
          [1, 6],
        ],
      },
      {
        // Phénix
        stars: [
          [0.3, 0.2, 0.8],
          [0.46, 0.32, 0.8],
          [0.62, 0.42, 0.85],
          [0.74, 0.62, 0.8],
          [0.52, 0.7, 0.78],
          [0.32, 0.78, 0.72],
          [0.2, 0.58, 0.7],
          [0.5, 0.52, 0.72],
        ],
        edges: [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 4],
          [4, 5],
          [5, 0],
          [1, 7],
          [7, 2],
          [7, 4],
        ],
      },
    ];

    function mulberry32(seed) {
      var a = seed >>> 0;
      return function () {
        a = (a + 0x6d2b79f5) >>> 0;
        var t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }

    function mixSeed(seed, index, salt) {
      return (seed ^ Math.imul(index + 1, 0x9e3779b1) ^ salt) >>> 0;
    }

    function smoothstep(e0, e1, x) {
      var t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
      return t * t * (3 - 2 * t);
    }

    function clamp01(v) {
      return v < 0 ? 0 : v > 1 ? 1 : v;
    }

    function snapToGrid(v) {
      return GRID_ORIGIN + Math.round((v - GRID_ORIGIN) / GRID_STEP) * GRID_STEP;
    }

    function dotMask(x, y, width, height) {
      var nx = (x - width * 0.5) / (width * 1.2);
      var ny = (y - height * 0.4) / (height * 0.9);
      var rr = Math.sqrt(nx * nx + ny * ny);
      if (rr <= 0.3) return 1;
      if (rr >= 0.78) return 0;
      return 1 - (rr - 0.3) / 0.48;
    }

    function buildGroups(rnd, width, height, drawSpan) {
      var minDim = Math.min(width, height);
      var roll = rnd();
      var count = roll < 0.4 ? 1 : roll < 0.78 ? 2 : 3;
      var order = [];
      for (var i = 0; i < CATALOGUE.length; i += 1) order.push(i);
      for (var i2 = order.length - 1; i2 > 0; i2 -= 1) {
        var j = Math.floor(rnd() * (i2 + 1));
        var tmp = order[i2];
        order[i2] = order[j];
        order[j] = tmp;
      }
      var placed = [];
      var centers = [];
      for (var k = 0; k < count; k += 1) {
        var def = CATALOGUE[order[k]];
        var s = minDim * (0.13 + rnd() * 0.1);
        var angle = (rnd() - 0.5) * 0.7;
        var cos = Math.cos(angle);
        var sin = Math.sin(angle);
        var mirror = rnd() < 0.4 ? -1 : 1;
        var cx = width * 0.5;
        var cy = height * 0.5;
        for (var attempt = 0; attempt < 14; attempt += 1) {
          cx = width * (0.14 + rnd() * 0.72);
          cy = height * (0.14 + rnd() * 0.68);
          var away = true;
          for (var c = 0; c < centers.length; c += 1) {
            var ddx = centers[c].x - cx;
            var ddy = centers[c].y - cy;
            if (Math.hypot(ddx, ddy) <= (centers[c].s + s) * 0.62) {
              away = false;
              break;
            }
          }
          var offCenter =
            Math.abs(cx - width * 0.5) > width * 0.2 ||
            Math.abs(cy - height * 0.5) > height * 0.12;
          if (away && offCenter) break;
        }
        centers.push({ x: cx, y: cy, s: s });
        var sizeK = Math.min(1.4, Math.max(0.85, s / 140));
        var stars = [];
        for (var n = 0; n < def.stars.length; n += 1) {
          var st = def.stars[n];
          var lx = (st[0] - 0.5) * s * mirror;
          var ly = (st[1] - 0.5) * s;
          var rx = cx + lx * cos - ly * sin;
          var ry = cy + lx * sin + ly * cos;
          var x = Math.min(width - 14, Math.max(14, snapToGrid(rx)));
          var y = Math.min(height - 14, Math.max(14, snapToGrid(ry)));
          stars.push({
            x: x,
            y: y,
            r: (0.68 + st[2] * 1.12) * sizeK,
            phase: rnd() * Math.PI * 2,
            speed: (Math.PI * 2) / (2.2 + rnd() * 3.2),
            minA: 0.06 + rnd() * 0.08,
            maxA: 0.62 + st[2] * 0.36,
            delay: 0,
            fadeIn: 420 + rnd() * 420
          });
        }
        var edgeCount = def.edges.length;
        var edges = [];
        for (var ei = 0; ei < edgeCount; ei += 1) {
          var ed = def.edges[ei];
          edges.push({
            a: ed[0],
            b: ed[1],
            delay:
              drawSpan * 0.55 * (edgeCount > 1 ? ei / (edgeCount - 1) : 0) +
              rnd() * 90,
            dur: drawSpan * 0.36 + rnd() * 160
          });
        }
        for (var si2 = 0; si2 < stars.length; si2 += 1) {
          var minDelay = Infinity;
          for (var e2 = 0; e2 < edges.length; e2 += 1) {
            if (edges[e2].a === si2 || edges[e2].b === si2) {
              minDelay = Math.min(minDelay, edges[e2].delay);
            }
          }
          stars[si2].delay = Number.isFinite(minDelay)
            ? Math.max(0, minDelay - 60)
            : rnd() * drawSpan * 0.3;
        }
        placed.push({
          stars: stars,
          edges: edges,
          linePhase: rnd() * Math.PI * 2,
          lineSpeed: (Math.PI * 2) / (4.5 + rnd() * 4),
          lineBase: 0.16 + rnd() * 0.08
        });
      }
      return placed;
    }

    function buildEraSchedule(width, height, eraIndex, seed) {
      var rnd = mulberry32(mixSeed(seed, eraIndex, SALT_ERA));
      var waves = [];
      var cursor = 200 + rnd() * 1800;
      var index = 0;
      while (waves.length < 10) {
        var appear = 1000 + rnd() * 900;
        var hold = 2600 + rnd() * 3400;
        var fade = 1000 + rnd() * 900;
        var total = appear + hold + fade;
        if (cursor + total > ERA_MS - 200) break;
        var waveRnd = mulberry32(mixSeed(seed, eraIndex * 131 + index, SALT_WAVE));
        var drawSpan = Math.max(800, appear * 0.8);
        waves.push({
          start: cursor,
          appear: appear,
          hold: hold,
          fade: fade,
          groups: buildGroups(waveRnd, width, height, drawSpan)
        });
        cursor += total + 800 + rnd() * 2800;
        index += 1;
      }
      return waves;
    }

    function buildSparkles(width, height, eraIndex, seed) {
      var rnd = mulberry32(mixSeed(seed, eraIndex, SALT_SPARKLE));
      var cols = Math.max(1, Math.floor((width - 24) / GRID_STEP));
      var rows = Math.max(1, Math.floor((height - 24) / GRID_STEP));
      var count = Math.min(140, Math.max(26, Math.round((width * height) / 16000)));
      var list = [];
      for (var i = 0; i < count; i += 1) {
        var gx = 14 + Math.floor(rnd() * cols) * GRID_STEP;
        var gy = 14 + Math.floor(rnd() * rows) * GRID_STEP;
        var x = snapToGrid(gx);
        var y = snapToGrid(gy);
        var life = 1200 + rnd() * 2600;
        var start = rnd() * Math.max(1, ERA_MS - life);
        var r = 1 + rnd() * 1.6;
        var a = 0.55 + rnd() * 0.4;
        var phase = rnd() * Math.PI * 2;
        var speed = 2.2 + rnd() * 2.6;
        if (x < 12 || y < 12 || x > width - 12 || y > height - 12) continue;
        if (dotMask(x, y, width, height) < 0.16) continue;
        list.push({
          x: x,
          y: y,
          start: start,
          life: life,
          r: r,
          a: a,
          phase: phase,
          speed: speed
        });
      }
      return list;
    }

    function waveEnvelope(pos, wave) {
      if (pos < 0) return 0;
      if (pos < wave.appear) return smoothstep(0, wave.appear, pos);
      if (pos < wave.appear + wave.hold) return 1;
      if (pos < wave.appear + wave.hold + wave.fade) {
        return 1 - smoothstep(0, wave.fade, pos - wave.appear - wave.hold);
      }
      return 0;
    }

    var baseSeed =
      SKY_SEED === null
        ? Math.floor(Math.random() * 0xffffffff)
        : SKY_SEED;
    var sphereRnd = mulberry32(mixSeed(baseSeed, 0, 0x3c6ef372));
    var p1 = sphereRnd() * Math.PI * 2;
    var p2 = sphereRnd() * Math.PI * 2;
    var p3 = sphereRnd() * Math.PI * 2;

    var width = 1;
    var height = 1;
    var frame = 0;
    var running = false;
    var lastPaint = -Infinity;
    var eraKey = -1;
    var eraWaves = [];
    var sparkleEraKey = -1;
    var sparkles = [];
    var staticGroups = null;

    var cx = 1;
    var cy = 1;
    var hasCenter = false;
    var vx = 0;
    var vy = 0;
    var energy = 0;
    var dirX = 1;
    var dirY = 0;
    var pointerActive = false;
    var pointerX = 0;
    var pointerY = 0;
    var lastPhysics = 0;

    function updateSphere(tSec) {
      var pnow = performance.now();
      var dt = lastPhysics
        ? Math.min(0.1, Math.max(0.001, (pnow - lastPhysics) / 1000))
        : 0.016;
      lastPhysics = pnow;
      var driftX = width * (0.5 + 0.26 * Math.sin(tSec * 0.19 + p1));
      var driftY = height * (0.5 + 0.28 * Math.sin(tSec * 0.143 + p2));
      var tx = pointerActive && !reduce ? pointerX : driftX;
      var ty = pointerActive && !reduce ? pointerY : driftY;
      if (!hasCenter) {
        cx = tx;
        cy = ty;
        hasCenter = true;
      }
      var ease = 1 - Math.exp(-dt / 0.16);
      var nx = cx + (tx - cx) * ease;
      var ny = cy + (ty - cy) * ease;
      var ivx = (nx - cx) / dt;
      var ivy = (ny - cy) / dt;
      cx = nx;
      cy = ny;
      var vEase = 1 - Math.exp(-dt / 0.12);
      vx += (ivx - vx) * vEase;
      vy += (ivy - vy) * vEase;
      if (reduce) {
        energy = 0;
        return;
      }
      var speed = Math.hypot(vx, vy);
      var targetE = Math.min(1, Math.max(0, (speed - 30) / 900));
      energy += (targetE - energy) * (1 - Math.exp(-dt / 0.22));
      if (speed > 8) {
        var k = 1 - Math.exp(-dt / 0.12);
        dirX += (vx / speed - dirX) * k;
        dirY += (vy / speed - dirY) * k;
        var n = Math.hypot(dirX, dirY) || 1;
        dirX /= n;
        dirY /= n;
      }
    }

    function drawDots(tSec) {
      var sr =
        Math.min(width, height) * (0.21 + 0.022 * Math.sin(tSec * 0.11 + p3));
      var r2 = sr * sr;
      var e = energy;
      var ux = dirX;
      var uy = dirY;
      var wx = -uy;
      var wy = ux;
      var wakeLen = 1 + 2.8 * e;

      var buckets = [];
      for (var gy = 4; gy < height + 8; gy += GRID_STEP) {
        for (var gx = 4; gx < width + 8; gx += GRID_STEP) {
          var x = gx;
          var y = gy;
          var boost = 1;
          var dx = gx - cx;
          var dy = gy - cy;
          var d2 = dx * dx + dy * dy;
          if (d2 < r2) {
            var d = Math.sqrt(d2);
            var tt = d / sr;
            var f = (1 - tt * tt) * (1 - tt * tt);
            var mag = 1 + 0.46 * f;
            x = cx + dx * mag;
            y = cy + dy * mag;
            boost = 1 + 0.7 * f;
          }
          if (e > 0.02) {
            var a = (dx * ux + dy * uy) / sr;
            if (a < 1 && a > -wakeLen) {
              var b = (dx * wx + dy * wy) / sr;
              var lenEnv =
                a < 0 ? (1 + a / wakeLen) * (1 + a / wakeLen) : 1 - a * a;
              var widthK =
                0.92 * (a < 0 ? 1 + (0.5 * a) / wakeLen : 1 - 0.25 * a);
              var lat = Math.abs(b) / widthK;
              if (lat < 1 && lenEnv > 0.001) {
                var latEnv = 1 - lat * lat;
                var env = e * lenEnv * latEnv;
                var sway =
                  Math.sin(a * 3.4 + b * 1.9 - tSec * 4.6) * 0.62 +
                  Math.sin(a * 6.9 - b * 2.7 + tSec * 3.2) * 0.38;
                var lateral = sway * 0.34 * env * sr;
                var drag =
                  -0.12 *
                  env *
                  sr *
                  (0.55 + 0.45 * Math.sin(a * 2.6 + b * 1.4 + tSec * 2.4));
                x += wx * lateral + ux * drag;
                y += wy * lateral + uy * drag;
                boost += 0.5 * env * (0.55 + 0.45 * Math.abs(sway));
              }
            }
          }
          var alpha = 0.18 * dotMask(x, y, width, height) * boost;
          if (alpha < 0.01) continue;
          var bucket = Math.min(7, Math.floor(alpha / 0.055));
          var path = buckets[bucket] || (buckets[bucket] = new Path2D());
          var r = 0.78 + bucket * 0.1;
          path.moveTo(x + r, y);
          path.arc(x, y, r, 0, Math.PI * 2);
        }
      }
      for (var bi = 0; bi < buckets.length; bi += 1) {
        var bp = buckets[bi];
        if (!bp) continue;
        ctx.fillStyle = DOT + (0.055 * (bi + 0.5)).toFixed(3) + ')';
        ctx.fill(bp);
      }
    }

    function drawGroups(tSec, pos, env, groups) {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (var g = 0; g < groups.length; g += 1) {
        var group = groups[g];
        var lineAlpha =
          (group.lineBase +
            0.1 * (0.5 + 0.5 * Math.sin(group.linePhase + tSec * group.lineSpeed))) *
          env;
        for (var ei = 0; ei < group.edges.length; ei += 1) {
          var edge = group.edges[ei];
          var p = clamp01((pos - edge.delay) / edge.dur);
          if (p <= 0) continue;
          var from = group.stars[edge.a];
          var to = group.stars[edge.b];
          if (!from || !to) continue;
          var eased = p * p * (3 - 2 * p);
          var hx = from.x + (to.x - from.x) * eased;
          var hy = from.y + (to.y - from.y) * eased;
          if (lineAlpha > 0.004) {
            ctx.strokeStyle = LINE + lineAlpha.toFixed(3) + ')';
            ctx.lineWidth = 0.7;
            ctx.beginPath();
            ctx.moveTo(from.x, from.y);
            ctx.lineTo(hx, hy);
            ctx.stroke();
          }
          if (p < 1 && lineAlpha > 0.004) {
            var headAlpha = Math.min(0.9, lineAlpha * 3);
            var head = ctx.createRadialGradient(hx, hy, 0, hx, hy, 8);
            head.addColorStop(0, STAR + (headAlpha * 0.5).toFixed(3) + ')');
            head.addColorStop(1, STAR + '0)');
            ctx.fillStyle = head;
            ctx.beginPath();
            ctx.arc(hx, hy, 8, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = STAR + headAlpha.toFixed(3) + ')';
            ctx.beginPath();
            ctx.arc(hx, hy, 1.25, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        for (var si = 0; si < group.stars.length; si += 1) {
          var star = group.stars[si];
          var lit = smoothstep(0, star.fadeIn, pos - star.delay);
          if (lit <= 0.004) continue;
          var tw = 0.5 + 0.5 * Math.sin(star.phase + tSec * star.speed);
          var te = tw * tw * (3 - 2 * tw);
          var alpha = (star.minA + (star.maxA - star.minA) * te) * lit * env;
          if (alpha <= 0.004) continue;
          var glow = ctx.createRadialGradient(
            star.x,
            star.y,
            0,
            star.x,
            star.y,
            star.r * 5
          );
          glow.addColorStop(0, STAR + (alpha * 0.32).toFixed(3) + ')');
          glow.addColorStop(1, STAR + '0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(star.x, star.y, star.r * 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = STAR + alpha.toFixed(3) + ')';
          ctx.beginPath();
          ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    function drawSparkles(tSec, pos, list) {
      for (var i = 0; i < list.length; i += 1) {
        var sp = list[i];
        var e = pos - sp.start;
        if (e < 0 || e > sp.life) continue;
        var u = e / sp.life;
        var fade = smoothstep(0, 0.25, u) * (1 - smoothstep(0.68, 1, u));
        var tw = 0.72 + 0.28 * Math.sin(sp.phase + tSec * sp.speed);
        var alpha = sp.a * fade * tw;
        if (alpha < 0.012) continue;
        var glowR = sp.r * 5.5;
        var glow = ctx.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, glowR);
        glow.addColorStop(0, STAR + (alpha * 0.38).toFixed(3) + ')');
        glow.addColorStop(1, STAR + '0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, glowR, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = STAR + alpha.toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function paintFrame() {
      ctx.clearRect(0, 0, width, height);
      var nowMs = Date.now();
      var tSec = reduce ? 0 : nowMs / 1000;

      updateSphere(tSec);
      drawDots(tSec);

      if (reduce) {
        if (!staticGroups) {
          var sRnd = mulberry32(mixSeed(baseSeed, 0, SALT_WAVE));
          staticGroups = buildGroups(sRnd, width, height, 900);
        }
        drawGroups(0, 1e9, 1, staticGroups);
        return;
      }

      var eraIndex = Math.floor(nowMs / ERA_MS);
      var pos = nowMs - eraIndex * ERA_MS;
      if (eraIndex !== eraKey) {
        eraKey = eraIndex;
        eraWaves = buildEraSchedule(width, height, eraIndex, baseSeed);
      }
      if (eraIndex !== sparkleEraKey) {
        sparkleEraKey = eraIndex;
        sparkles = buildSparkles(width, height, eraIndex, baseSeed);
      }
      if (sparkles.length > 0) drawSparkles(tSec, pos, sparkles);

      for (var wi = 0; wi < eraWaves.length; wi += 1) {
        var wave = eraWaves[wi];
        var total = wave.appear + wave.hold + wave.fade;
        if (pos < wave.start || pos > wave.start + total) continue;
        var wpos = pos - wave.start;
        var env = waveEnvelope(wpos, wave);
        if (env > 0.002) drawGroups(tSec, wpos, env, wave.groups);
      }
    }

    function tick(now) {
      frame = window.requestAnimationFrame(tick);
      if (now - lastPaint < FRAME_MS) return;
      lastPaint = now;
      paintFrame();
    }

    function startLoop() {
      if (reduce || running) return;
      running = true;
      lastPaint = -Infinity;
      frame = window.requestAnimationFrame(tick);
    }

    function stopLoop() {
      running = false;
      window.cancelAnimationFrame(frame);
    }

    function render() {
      var rect = pane.getBoundingClientRect();
      width = Math.max(1, Math.round(rect.width));
      height = Math.max(1, Math.round(rect.height));
      var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      eraKey = -1;
      eraWaves = [];
      sparkleEraKey = -1;
      sparkles = [];
      staticGroups = null;
      hasCenter = false;
      lastPhysics = 0;
      paintFrame();
    }

    function onPointerMove(event) {
      var rect = canvas.getBoundingClientRect();
      var x = event.clientX - rect.left;
      var y = event.clientY - rect.top;
      if (x >= 0 && y >= 0 && x <= rect.width && y <= rect.height) {
        pointerActive = true;
        pointerX = x;
        pointerY = y;
      } else {
        pointerActive = false;
      }
    }

    function onPointerLeave() {
      pointerActive = false;
    }

    function onVisibility() {
      if (document.hidden) stopLoop();
      else startLoop();
    }

    var resizeTimer;
    window.addEventListener('resize', function () {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(function () {
        render();
        startLoop();
      }, 120);
    });
    document.addEventListener('visibilitychange', onVisibility);
    if (!reduce) {
      window.addEventListener('pointermove', onPointerMove, { passive: true });
      document.documentElement.addEventListener('pointerleave', onPointerLeave);
    }

    render();
    startLoop();
  })();

  (function () {
    var canvas = document.getElementById('comet');
    if (!canvas) return;
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    var HEAD = 'rgba(205, 255, 244, ';
    var TAIL = 'rgba(78, 216, 195, ';
    var DUST_A = 'rgba(176, 255, 238, ';
    var DUST_B = 'rgba(78, 216, 195, ';
    var CYCLE_MS = 16000;
    var FRAME_MS = 33;
    var BASE_SEED = ${skySeed === null ? 'Math.floor(Math.random() * 0xffffffff)' : String(skySeed)};

    function mulberry32(seed) {
      var a = seed >>> 0;
      return function () {
        a = (a + 0x6d2b79f5) >>> 0;
        var t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }

    function mixSeed(seed, index, salt) {
      return (seed ^ Math.imul(index + 7, 0x9e3779b1) ^ salt) >>> 0;
    }

    function smoothstep(e0, e1, x) {
      var t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
      return t * t * (3 - 2 * t);
    }

    function span(px, py, dx, dy, w, h) {
      var t = Infinity;
      if (dx > 1e-4) t = Math.min(t, (w * 0.94 - px) / dx);
      if (dx < -1e-4) t = Math.min(t, (w * 0.06 - px) / dx);
      if (dy > 1e-4) t = Math.min(t, (h * 0.94 - py) / dy);
      if (dy < -1e-4) t = Math.min(t, (h * 0.06 - py) / dy);
      return Math.max(0, t);
    }

    var width = 1;
    var height = 1;
    var frame = 0;
    var running = false;
    var lastPaint = -Infinity;
    var lastTime = 0;
    var cycle = -1;
    var comets = [];
    var particles = [];

    function buildCycle(index) {
      var rnd = mulberry32(mixSeed(BASE_SEED, index, 0x5bd1e995));
      var list = [];
      function make(micro, maxStart) {
        var angle = rnd() * Math.PI * 2;
        var ux = Math.cos(angle);
        var uy = Math.sin(angle);
        var px = width * (0.2 + rnd() * 0.6);
        var py = height * (0.2 + rnd() * 0.6);
        var minDim = Math.min(width, height);
        var target =
          minDim * (micro ? 0.11 + rnd() * 0.06 : 0.21 + rnd() * 0.08);
        var fwd = span(px, py, ux, uy, width, height);
        var back = span(px, py, -ux, -uy, width, height);
        var half = Math.max(6, Math.min(target / 2, fwd, back));
        var start = rnd() * maxStart;
        var dur = (micro ? 1100 : 1500) + rnd() * (micro ? 500 : 600);
        list.push({
          sx: px - ux * half,
          sy: py - uy * half,
          ex: px + ux * half,
          ey: py + uy * half,
          start: start,
          dur: dur,
          micro: micro
        });
      }
      if (rnd() < 0.62) make(false, 700);
      if (rnd() < 0.32) make(true, 9000);
      return list;
    }

    function emitDust(x0, y0, x1, y1) {
      var dx = x1 - x0;
      var dy = y1 - y0;
      var dist = Math.hypot(dx, dy);
      var steps = Math.min(14, Math.max(1, Math.floor(dist / 2.6)));
      var baseAngle = Math.atan2(dy, dx);
      for (var i = 1; i <= steps; i += 1) {
        var ratio = i / steps;
        var px = x0 + dx * ratio + (Math.random() - 0.5) * 7;
        var py = y0 + dy * ratio + (Math.random() - 0.5) * 7;
        var spread = (Math.random() - 0.5) * 1.7;
        var speed = 4 + Math.random() * 14;
        particles.push({
          x: px,
          y: py,
          vx: Math.cos(baseAngle + spread) * speed,
          vy: Math.sin(baseAngle + spread) * speed - 4,
          life: 0,
          ttl: 0.7 + Math.random() * 0.9,
          r: 0.5 + Math.random() * 1.1,
          a: 0.32 + Math.random() * 0.5,
          tw: Math.random() * Math.PI * 2,
          twSpeed: 4 + Math.random() * 6,
          bright: Math.random() > 0.55
        });
      }
      while (particles.length > 220) particles.shift();
    }

    var hasLast = false;
    var lastX = 0;
    var lastY = 0;

    function onMove(event) {
      var rect = canvas.getBoundingClientRect();
      var x = event.clientX - rect.left;
      var y = event.clientY - rect.top;
      var inside = x >= 0 && y >= 0 && x <= rect.width && y <= rect.height;
      if (!inside) {
        hasLast = false;
        return;
      }
      if (!hasLast) {
        hasLast = true;
        lastX = x;
        lastY = y;
        return;
      }
      var dist = Math.hypot(x - lastX, y - lastY);
      if (dist < 2.2) return;
      emitDust(lastX, lastY, x, y);
      lastX = x;
      lastY = y;
    }

    function drawComet(comet, localMs) {
      var elapsed = localMs - comet.start;
      if (elapsed < 0 || elapsed > comet.dur) return;
      var u = elapsed / comet.dur;
      var env = smoothstep(0.02, 0.24, u) * (1 - smoothstep(0.74, 1, u));
      if (env <= 0.001) return;

      var move = u * u * (3 - 2 * u);
      var hx = comet.sx + (comet.ex - comet.sx) * move;
      var hy = comet.sy + (comet.ey - comet.sy) * move;
      var tailFrac = comet.micro ? 0.45 : 0.5;
      var tailT = Math.max(0, move - tailFrac);
      var tx = comet.sx + (comet.ex - comet.sx) * tailT;
      var ty = comet.sy + (comet.ey - comet.sy) * tailT;
      var k = comet.micro ? 0.62 : 1;

      if (Math.hypot(hx - tx, hy - ty) > 1) {
        var grad = ctx.createLinearGradient(hx, hy, tx, ty);
        grad.addColorStop(0, TAIL + (0.5 * env * k + 0.1).toFixed(3) + ')');
        grad.addColorStop(0.45, TAIL + (0.2 * env * k).toFixed(3) + ')');
        grad.addColorStop(1, TAIL + '0)');
        ctx.lineCap = 'round';
        ctx.strokeStyle = grad;
        ctx.lineWidth = 1.25 * k;
        ctx.beginPath();
        ctx.moveTo(hx, hy);
        ctx.lineTo(tx, ty);
        ctx.stroke();
      }

      var glowR = 10 * k;
      var glow = ctx.createRadialGradient(hx, hy, 0, hx, hy, glowR);
      glow.addColorStop(0, HEAD + (0.42 * env * k).toFixed(3) + ')');
      glow.addColorStop(0.4, TAIL + (0.15 * env * k).toFixed(3) + ')');
      glow.addColorStop(1, TAIL + '0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(hx, hy, glowR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = HEAD + (0.9 * env).toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(hx, hy, 1.4 * k, 0, Math.PI * 2);
      ctx.fill();
    }

    function drawDust(dt, nowSec) {
      for (var i = particles.length - 1; i >= 0; i -= 1) {
        var p = particles[i];
        p.life += dt;
        if (p.life >= p.ttl) {
          particles.splice(i, 1);
          continue;
        }
        var drag = Math.exp(-dt * 2.3);
        p.vx *= drag;
        p.vy = p.vy * drag - 5 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;

        var progress = p.life / p.ttl;
        var fade = Math.sin(Math.PI * progress);
        var twinkle = 0.78 + 0.22 * Math.sin(p.tw + nowSec * p.twSpeed);
        var alpha = p.a * fade * twinkle;
        if (alpha <= 0.01) continue;
        var color = p.bright ? DUST_A : DUST_B;

        if (p.r > 1.05) {
          ctx.fillStyle = color + (alpha * 0.22).toFixed(3) + ')';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * 3, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = color + alpha.toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function resize() {
      var rect = canvas.getBoundingClientRect();
      width = Math.max(1, Math.round(rect.width));
      height = Math.max(1, Math.round(rect.height));
      var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cycle = -1;
      comets = [];
      ctx.clearRect(0, 0, width, height);
    }

    function tick(now) {
      frame = window.requestAnimationFrame(tick);
      if (now - lastPaint < FRAME_MS) return;
      var dt = lastTime ? Math.min(0.1, (now - lastTime) / 1000) : 0.016;
      lastTime = now;
      lastPaint = now;

      var nowMs = Date.now();
      var index = Math.floor(nowMs / CYCLE_MS);
      var localMs = nowMs % CYCLE_MS;
      if (index !== cycle) {
        cycle = index;
        comets = buildCycle(index);
      }

      ctx.clearRect(0, 0, width, height);
      drawDust(dt, nowMs / 1000);
      for (var i = 0; i < comets.length; i += 1) {
        drawComet(comets[i], localMs);
      }
    }

    function startLoop() {
      if (running) return;
      running = true;
      lastPaint = -Infinity;
      lastTime = 0;
      frame = window.requestAnimationFrame(tick);
    }

    function stopLoop() {
      running = false;
      window.cancelAnimationFrame(frame);
    }

    resize();
    startLoop();
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) stopLoop();
      else startLoop();
    });
  })();

</script>
</body>
</html>`;
}

module.exports = { buildSplashHtml };
