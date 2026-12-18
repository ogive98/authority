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
      '<div class="searchbox"><span>Rechercher un lot, une commande, un article…</span><kbd>Ctrl K</kbd><span class="sbtn"><i class="ic" data-i="search"></i></span></div>' +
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
  if (window.renderIcons) window.renderIcons(document);
})();
