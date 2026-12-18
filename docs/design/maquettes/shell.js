(function () {
  var page = document.body.getAttribute('data-page') || 'home';
  var crumb = document.body.getAttribute('data-crumb') || '';
  var NAV = [
    ['home', 'Tableau de bord', 'home'],
    ['sales', 'Ventes', 'sales', '4'],
    ['production', 'Production', 'production'],
    ['inventory', 'Stock', 'inventory'],
    ['labels', 'Étiquettes', 'labels'],
    ['quality', 'Qualité', 'quality'],
    ['haccp', 'HACCP', 'haccp'],
    ['traceability', 'Traçabilité', 'traceability'],
    ['costing', 'Coûts de revient', 'costing'],
    ['procurement', 'Achats', 'procurement'],
    ['products', 'Produits', 'products'],
    ['customers', 'Clients', 'customers'],
    ['accounting', 'Comptabilité', 'accounting']
  ];
  var SYS = [
    ['#messages', 'Messages', 'messages', '2', 'warn'],
    ['#editor', 'Éditeur graphique', 'editor'],
    ['#settings', 'Paramètres', 'settings', null, null, 'settings'],
    ['#help', 'Aide', 'help'],
    ['#logout', 'Déconnexion', 'logout']
  ];
  function row(id, label, icon, badge, badgeCls, activeKey) {
    var active = activeKey ? activeKey === page : id === page;
    return '<div class="row' + (active ? ' active' : '') + '"><i class="ic" data-i="' + icon + '"></i><span>' + label + '</span>' +
      (badge ? '<span class="badge' + (badgeCls ? ' ' + badgeCls : '') + '">' + badge + '</span>' : '') + '</div>';
  }
  var header =
    '<header class="top">' +
      '<div class="brand"><div class="mark">F</div><div><b>Fattorie Covelli</b><small>Authority · Production</small></div></div>' +
      '<div class="searchbox"><i class="ic" data-i="search"></i><span>Rechercher un lot, une commande, un article…</span><kbd>Ctrl K</kbd></div>' +
      '<div class="top-right">' +
        '<span class="status-pill"><span class="dot ref"></span>en ligne</span>' +
        '<span class="clock">18/12 · 09:42</span>' +
        '<button class="iconbtn" aria-label="Impressions"><i class="ic" data-i="print"></i></button>' +
        '<button class="iconbtn" aria-label="Notifications"><i class="ic" data-i="bell"></i><span class="cnt">3</span></button>' +
        '<span class="lang">FR</span>' +
        '<div class="avatar">AD</div>' +
      '</div>' +
    '</header>';
  var sidebar =
    '<aside class="side">' +
      '<div class="sec">Modules</div>' +
      '<nav>' + NAV.map(function (n) { return row(n[0], n[1], n[2], n[3]); }).join('') +
        '<div class="sep"></div><div class="sec">Système</div>' +
        SYS.map(function (s) { return row(s[0], s[1], s[2], s[3], s[4], s[5]); }).join('') +
      '</nav>' +
    '</aside>';
  document.body.insertAdjacentHTML('afterbegin', '<div class="app">' + header + sidebar + '</div>');
  var app = document.querySelector('.app');
  var main = document.querySelector('main.main');
  if (main) app.appendChild(main);

  // ── Ciel lumineux façon authentification : étoiles, constellations, comète ──
  (function sky() {
    function rng(a) {
      return function () {
        a |= 0; a = a + 0x6D2B79F5 | 0;
        var t = Math.imul(a ^ a >>> 15, 1 | a);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
      };
    }
    var STAR = [176, 255, 238], CYAN = [78, 216, 195], LIME = [163, 230, 53];
    function rgba(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a.toFixed(3) + ')'; }
    function orb(ctx, x, y, r, c, a) {
      var g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, rgba(c, a)); g.addColorStop(0.35, rgba(c, a * 0.35)); g.addColorStop(1, rgba(c, 0));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    function fit(canvas) {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      var ctx = canvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { ctx: ctx, w: w, h: h };
    }

    // ── Fond principal ──
    var mainC = document.createElement('canvas');
    mainC.className = 'sky';
    document.body.insertBefore(mainC, document.body.firstChild);
    var R = rng(20261218);
    var m = fit(mainC), stars = [], orbs = [], groups = [];
    for (var i = 0; i < 150; i++) {
      var col = R() < 0.7 ? STAR : (R() < 0.62 ? CYAN : LIME);
      stars.push({ x: R() * m.w, y: 56 + R() * (m.h - 56), r: 0.6 + R() * 1.1, c: col,
        a: 0.22 + R() * 0.5, sp: 0.4 + R() * 1.1, ph: R() * 6.28 });
    }
    var centers = [[m.w * 0.86, m.h * 0.2], [m.w * 0.64, m.h * 0.82], [m.w * 0.94, m.h * 0.62], [m.w * 0.5, m.h * 0.52]];
    for (var g = 0; g < 4; g++) {
      var cx = centers[g][0], cy = centers[g][1], pts = [];
      for (var k = 0; k < 6; k++) {
        pts.push({ x: cx + (R() - 0.5) * 240, y: cy + (R() - 0.5) * 160,
          r: 1.2 + R() * 1.0, sp: 0.6 + R() * 1.2, ph: R() * 6.28, c: R() < 0.3 ? CYAN : STAR });
      }
      groups.push(pts);
    }
    for (var o = 0; o < 14; o++) {
      var oc = o < 6 ? STAR : (o < 9 ? CYAN : LIME);
      orbs.push({ x: R() * m.w, y: 70 + R() * (m.h - 100), r: 13 + R() * 20,
        c: oc, a: 0.26 + R() * 0.2, core: 1.4 + R() * 1.1, sp: 0.5 + R() * 0.9, ph: R() * 6.28 });
    }
    var comet = { hx: m.w * 0.7, hy: m.h * 0.76, tx: m.w * 0.54, ty: m.h * 0.94 };

    function paintMain(t) {
      var c = m.ctx; c.clearRect(0, 0, m.w, m.h);
      // constellations
      groups.forEach(function (pts) {
        c.strokeStyle = rgba(CYAN, 0.26); c.lineWidth = 1; c.beginPath();
        pts.forEach(function (p, idx) { if (idx === 0) c.moveTo(p.x, p.y); else c.lineTo(p.x, p.y); });
        c.stroke();
        pts.forEach(function (p) {
          var tw = 0.55 + 0.45 * Math.sin(t * p.sp + p.ph);
          orb(c, p.x, p.y, 11, p.c, 0.32 * tw);
          c.fillStyle = rgba(p.c, 0.95 * tw); c.beginPath(); c.arc(p.x, p.y, p.r, 0, Math.PI * 2); c.fill();
        });
      });
      // étoiles
      stars.forEach(function (s) {
        var tw = 0.55 + 0.45 * Math.sin(t * s.sp + s.ph);
        c.fillStyle = rgba(s.c, s.a * tw); c.beginPath(); c.arc(s.x, s.y, s.r, 0, Math.PI * 2); c.fill();
      });
      // points lumineux
      orbs.forEach(function (o) {
        var tw = 0.6 + 0.4 * Math.sin(t * o.sp + o.ph);
        orb(c, o.x, o.y, o.r, o.c, o.a * tw * 2.6);
        orb(c, o.x, o.y, o.r * 0.35, o.c, 0.55 * tw);
        c.fillStyle = rgba(o.c, Math.min(1, 0.98 * tw)); c.beginPath(); c.arc(o.x, o.y, o.core, 0, Math.PI * 2); c.fill();
      });
      // comète (une seule, lente)
      var dx = comet.tx - comet.hx, dy = comet.ty - comet.hy;
      var steps = 26;
      for (var s2 = 0; s2 < steps; s2++) {
        var u = s2 / steps, x = comet.hx + dx * u, y = comet.hy + dy * u;
        var a = (1 - u) * (1 - u) * 0.9;
        orb(c, x, y, 3 + u * 5.5, STAR, a * 0.7);
        orb(c, x, y, 8 + u * 6, CYAN, a * 0.22);
        c.fillStyle = rgba(STAR, a * 0.8); c.beginPath(); c.arc(x, y, 1.1 + u * 1.4, 0, Math.PI * 2); c.fill();
      }
      orb(c, comet.hx, comet.hy, 26, CYAN, 0.6);
      orb(c, comet.hx, comet.hy, 10, STAR, 0.8);
      c.fillStyle = 'rgba(255,255,255,.98)'; c.beginPath(); c.arc(comet.hx, comet.hy, 2.6, 0, Math.PI * 2); c.fill();
    }

    // ── Barre latérale : points lumineux sur les deux bords (gauche et droite) ──
    var side = document.querySelector('aside.side');
    var sideC = document.createElement('canvas');
    sideC.className = 'side-sky';
    side.insertBefore(sideC, side.firstChild);
    var S = rng(7712);
    var sm = fit(sideC), edge = [];
    function fillEdge(x0, x1, n) {
      var ys = [];
      for (var j = 0; j < n; j++) ys.push(40 + (sm.h - 80) * ((j + 0.2 + S() * 0.6) / n));
      ys.sort(function (a, b) { return a - b; });
      var prev = null;
      ys.forEach(function (y, idx) {
        var r = S();
        var col = r < 0.55 ? STAR : (r < 0.82 ? CYAN : LIME);
        var bright = idx % 3 === 1;
        var p = { x: x0 + S() * (x1 - x0), y: y, r: bright ? 2.3 : 1 + S() * 0.9,
          c: col, bright: bright, a: (bright ? 0.7 : 0.4) + S() * 0.3, sp: 0.5 + S() * 1.3, ph: S() * 6.28 };
        edge.push(p);
        if (prev && idx % 2 === 1) edge.push({ line: true, x1: prev.x, y1: prev.y, x2: p.x, y2: p.y });
        prev = p;
      });
    }
    fillEdge(2.5, 11, 16);
    fillEdge(sm.w - 12, sm.w - 3.5, 16);
    function paintSide(t) {
      var c = sm.ctx; c.clearRect(0, 0, sm.w, sm.h);
      edge.forEach(function (e) {
        if (e.line) { c.strokeStyle = rgba(CYAN, 0.24); c.lineWidth = 0.8; c.beginPath(); c.moveTo(e.x1, e.y1); c.lineTo(e.x2, e.y2); c.stroke(); return; }
        var tw = 0.55 + 0.45 * Math.sin(t * e.sp + e.ph);
        if (e.bright) { orb(c, e.x, e.y, 14, e.c, 0.55 * tw); orb(c, e.x, e.y, 5, e.c, 0.5 * tw); }
        else orb(c, e.x, e.y, 6, e.c, 0.22 * tw);
        c.fillStyle = rgba(e.c, Math.min(1, e.a * (0.6 + 0.4 * tw))); c.beginPath(); c.arc(e.x, e.y, e.r, 0, Math.PI * 2); c.fill();
      });
    }

    var t0 = 2.6, start = null;
    function frame(now) {
      if (start === null) start = now;
      var t = t0 + (now - start) / 1000;
      paintMain(t); paintSide(t);
      requestAnimationFrame(frame);
    }
    paintMain(t0); paintSide(t0);
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) requestAnimationFrame(frame);
  })();

  if (window.renderIcons) window.renderIcons(document);
})();
