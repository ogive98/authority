'use strict';

const fs = require('fs');
const path = require('path');

/**
 * Écran de démarrage scindé 70 / 30 — Constitution d'interface v1.0 (UI-D-057,
 * fin du gel UI-D-006) :
 *  - à gauche, un volet de marque graphite plat, dot-grid statique, sans
 *    animation d'entrée ni décor animé (mouvement fonctionnel uniquement) ;
 *  - à droite, un panneau blanc qui porte le texte : étapes, fichiers,
 *    version, erreurs et signatures. Space Grotesk, casse normale, ≥ 12 px.
 *
 * Les hooks fonctionnels (__authStage, __authProgress, __authError, __authFile)
 * sont conservés à l'identique pour le pilote main.js.
 */

let cachedFontFace = null;
function spaceGroteskFontFace() {
  if (cachedFontFace !== null) return cachedFontFace;
  const candidates = [
    path.join(__dirname, '..', '..', 'web', 'src', 'app', 'fonts', 'space-grotesk-latin-var.woff2'),
    path.join(__dirname, '..', '..', '..', 'web', 'src', 'app', 'fonts', 'space-grotesk-latin-var.woff2'),
  ];
  if (process.resourcesPath) {
    candidates.push(
      path.join(process.resourcesPath, 'resources', 'web', 'apps', 'web', 'src', 'app', 'fonts', 'space-grotesk-latin-var.woff2'),
      path.join(process.resourcesPath, 'resources', 'web', 'src', 'app', 'fonts', 'space-grotesk-latin-var.woff2'),
    );
  }
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        const b64 = fs.readFileSync(candidate).toString('base64');
        cachedFontFace =
          '@font-face{font-family:"Space Grotesk";font-style:normal;font-weight:300 700;' +
          'font-display:swap;src:url(data:font/woff2;base64,' + b64 + ') format("woff2");}';
        return cachedFontFace;
      }
    } catch (_) {}
  }
  cachedFontFace = '';
  return cachedFontFace;
}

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
  ${spaceGroteskFontFace()}
  :root {
    /* Primitives graphite (Constitution). */
    --g-0: #FFFFFF;
    --g-100: #F5F6F7;
    --g-300: #D5D9DE;
    --g-400: #7E8793;
    --g-500: #626B77;
    --g-600: #4A525D;
    --g-700: #353C45;
    --g-800: #252A31;
    --g-900: #171B20;

    /* Rôles. */
    --accent: #ACD63A;
    --accent-contrast: #171B20;
    --success: #0F766E;
    --danger: #C4313A;

    --surface: var(--g-0);
    --fg: var(--g-900);
    --muted: var(--g-600);
    --subtle: var(--g-500);
    --line: var(--g-300);
    --line-strong: var(--g-400);

    --font: "Space Grotesk", system-ui, "Segoe UI", sans-serif;
    --fs-title: 21px;
    --fs-section: 15px;
    --fs-body: 13px;
    --fs-label: 12.5px;
    --fs-meta: 12px;
    --r-badge: 3px;
    --r-panel: 7px;
    --motion: 140ms ease-out;
  }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { height: 100%; }
  body {
    font-family: var(--font);
    background-color: var(--g-900);
    color: var(--fg);
    overflow: hidden;
    user-select: none;
    -webkit-font-smoothing: antialiased;
  }
  .split { display: flex; width: 100%; height: 100vh; }

  /* ---- Volet gauche : marque graphite plate (70 %) ---- */
  .brand-pane {
    position: relative;
    width: 70%;
    min-width: 0;
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: center;
    background-color: var(--g-900);
    background-image: radial-gradient(circle, var(--g-700) 1px, transparent 1.2px);
    background-size: 16px 16px;
  }
  .brand { position: relative; width: min(560px, 76%); }
  .brand-row { display: flex; align-items: center; justify-content: center; gap: 18px; }
  .brand-sep { width: 1px; align-self: stretch; background: var(--g-700); }
  .company-logo { display: block; height: 44px; width: auto; max-width: 240px; object-fit: contain; filter: invert(1); }
  .company-fallback { font-size: var(--fs-body); font-weight: 500; color: var(--g-300); }
  .powered { display: flex; flex-direction: column; align-items: flex-start; line-height: 1; }
  .powered-label { font-size: var(--fs-meta); font-weight: 500; color: var(--g-400); }
  .wordmark-img { display: block; height: 15px; width: auto; max-width: 190px; margin-top: 6px; }
  .wordmark { font-size: var(--fs-label); font-weight: 600; line-height: 1; white-space: nowrap; color: var(--g-0); }
  .wordmark sup { font-size: var(--fs-meta); vertical-align: super; color: var(--g-400); margin-left: 1px; }

  /* ---- Volet droit : panneau blanc (30 %) ---- */
  .panel {
    position: relative;
    width: 30%;
    min-width: 0;
    background: var(--surface);
    color: var(--fg);
    display: flex;
    flex-direction: column;
    padding: 30px 28px 22px;
    border-left: 1px solid var(--line);
    overflow-y: auto;
  }
  .panel-kicker {
    font-size: var(--fs-meta);
    font-weight: 600;
    color: var(--subtle);
  }
  .panel-title {
    margin-top: 8px;
    font-size: var(--fs-title);
    font-weight: 600;
    letter-spacing: -0.01em;
    line-height: 1.3;
    color: var(--fg);
  }
  .panel-sub {
    margin-top: 6px;
    font-size: var(--fs-body);
    line-height: 1.6;
    color: var(--muted);
  }

  .steps { position: relative; margin-top: 18px; padding-left: 16px; }
  .track { position: absolute; left: 0; top: 0; bottom: 0; width: 1px; background: var(--line-strong); }
  .fill {
    position: absolute;
    left: 0;
    bottom: 0;
    width: 1px;
    height: 0;
    background: var(--accent);
    transition: height var(--motion);
  }
  .stage {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    height: 28px;
  }
  .stage-left { display: flex; align-items: center; gap: 9px; min-width: 0; }
  .dot { width: 5px; height: 5px; border-radius: 50%; background: var(--line); flex: 0 0 auto; transition: background var(--motion); }
  .label { font-size: var(--fs-body); font-weight: 400; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .state { font-size: var(--fs-meta); color: var(--subtle); white-space: nowrap; }
  .stage[data-state="run"] .dot { background: var(--accent); }
  .stage[data-state="run"] .label { color: var(--fg); }
  .stage[data-state="ok"] .dot { background: var(--success); }
  .stage[data-state="ok"] .state { color: var(--success); }
  .stage[data-state="err"] .dot { background: var(--danger); }
  .stage[data-state="err"] .state { color: var(--danger); }

  .error {
    display: none;
    margin-top: 16px;
    padding: 10px 0 10px 12px;
    border-left: 2px solid var(--danger);
    font-size: var(--fs-meta);
    line-height: 1.6;
    color: var(--muted);
    word-break: break-word;
  }
  .error.visible { display: block; }
  .error b { color: var(--danger); font-weight: 600; }

  /* Flux des fichiers chargés — dans le panneau */
  .files {
    margin-top: 12px;
    padding-top: 10px;
    border-top: 1px solid var(--line);
  }
  .files-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 6px;
    font-size: var(--fs-meta);
    color: var(--subtle);
  }
  .file-list {
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    gap: 3px;
    height: 92px;
    overflow: hidden;
    font-family: "Cascadia Mono", Consolas, "Courier New", monospace;
  }
  .file { display: flex; align-items: center; gap: 8px; font-size: var(--fs-meta); line-height: 1.3; color: var(--muted); }
  .file-dot { width: 4px; height: 4px; border-radius: 50%; background: var(--line); flex: 0 0 auto; }
  .file-name { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .file-state { font-size: var(--fs-meta); color: var(--subtle); }
  .file[data-state="run"] .file-dot { background: var(--accent); }
  .file[data-state="run"] .file-state { color: var(--muted); }
  .file[data-state="ok"] .file-dot { background: var(--success); }
  .file[data-state="ok"] .file-state { color: var(--success); }
  .file[data-state="err"] .file-dot { background: var(--danger); }
  .file[data-state="err"] .file-state { color: var(--danger); }

  .version {
    margin-top: auto;
    padding-top: 10px;
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .version-label { font-size: var(--fs-meta); color: var(--subtle); }
  .version-num { font-size: var(--fs-meta); color: var(--fg); }
  .version-tag { padding: 2px 7px; border: 1px solid var(--line-strong); border-radius: var(--r-badge); font-size: var(--fs-meta); color: var(--muted); }

  .signatures {
    margin-top: 10px;
    padding-top: 10px;
    border-top: 1px solid var(--line);
    display: flex;
    flex-direction: column;
    gap: 3px;
    font-size: var(--fs-meta);
    color: var(--subtle);
  }
  .signatures .names { color: var(--muted); }

  @media (max-width: 900px) {
    .split { flex-direction: column; }
    .brand-pane { width: 100%; height: 42vh; flex: 0 0 auto; }
    .panel { width: 100%; flex: 1; border-left: 0; border-top: 1px solid var(--line); padding: 28px 24px 20px; }
  }

  @media (prefers-reduced-motion: reduce) {
    .fill, .dot { transition: none; }
  }
</style>
</head>
<body>
  <div class="split">
    <section class="brand-pane" aria-hidden="true">
      <div class="brand">
        <div class="brand-row">
          <span class="side left">${companyMark}</span>
          <span class="brand-sep"></span>
          <span class="side right"><span class="powered"><span class="powered-label">Powered by</span>${authorityMark}</span></span>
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
</script>
</body>
</html>`;
}

module.exports = { buildSplashHtml };