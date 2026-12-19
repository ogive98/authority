(function () {
  var page = document.body.getAttribute('data-page') || 'home';
  var crumb = document.body.getAttribute('data-crumb') || '';

  /* Canevas : grille de points + points lumineux verts (seed stable) */
  var seed = 20261218;
  function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
  var dots = '<div class="bg-dots" aria-hidden="true"><div class="dot-grid"></div>';
  for (var i = 0; i < 44; i++) {
    var x = rnd() * 100, y = rnd() * 100;
    var size = 2 + rnd() * 2.4;
    var dur = (3 + rnd() * 3.8).toFixed(1);
    var delay = (rnd() * 5).toFixed(1);
    var bright = rnd() > 0.5 ? ' b' : '';
    dots += '<i class="glow' + bright + '" style="left:' + x.toFixed(2) + '%;top:' + y.toFixed(2) +
      '%;width:' + size.toFixed(1) + 'px;height:' + size.toFixed(1) + 'px;animation-duration:' + dur +
      's;animation-delay:-' + delay + 's"></i>';
  }
  dots += '</div>';
  document.body.insertAdjacentHTML('afterbegin', dots);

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
      '<div class="searchbox glass"><span>Rechercher un lot, une commande, un article…</span><kbd>Ctrl K</kbd><span class="sbtn"><i class="ic" data-i="search"></i></span></div>' +
      '<div class="top-right">' +
        '<span class="status-pill glass"><span class="dot ref"></span>en ligne</span>' +
        '<span class="clock">18/12 · 09:42</span>' +
        '<button class="iconbtn glass" aria-label="Impressions"><i class="ic" data-i="print"></i></button>' +
        '<button class="iconbtn glass" aria-label="Notifications"><i class="ic" data-i="bell"></i><span class="cnt">3</span></button>' +
        '<span class="lang glass">FR</span>' +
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
  document.body.insertAdjacentHTML('beforeend', '<div class="app">' + header + sidebar + '</div>');
  var app = document.querySelector('.app');
  var main = document.querySelector('main.main');
  if (main) app.appendChild(main);
  if (window.renderIcons) window.renderIcons(document);
})();
