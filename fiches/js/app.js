/* ============================================================
   Mission Poilus — Fiches clients · APPLICATION
   Écrans : liste clients · fiche (terrain) · formulaire · relances · réglages
   ============================================================ */
(function () {
  'use strict';
  var S = window.MP_SCHEMA, R = window.MP_RELANCES, DB = window.MP_STORE, N = window.MP_NATIVE;
  var VERSION = '1.0.0';
  var $app = document.getElementById('app');
  var $sheet = document.getElementById('sheet');
  var ui = { open: null, animal: {}, relTab: 'todo', reveal: {}, sent: {}, installEvt: null };

  /* ---------------- Utilitaires ---------------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function ic(name, cls) { return '<svg class="i ' + (cls || '') + '" aria-hidden="true"><use href="#i-' + name + '"/></svg>'; }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function today() { return DB.todayISO(); }
  function frDate(iso) { var d = R.util.parseISO(iso); return d ? R.util.fr(d) : ''; }
  function fullName(c) { return [c.prenom, c.nom].filter(Boolean).join(' ') || 'Client sans nom'; }
  function initials(s) { return (String(s || '?').trim()[0] || '?').toUpperCase(); }
  function speciesIcon(a) { return a.espece === 'Chat' ? 'cat' : (a.espece === 'Chien' ? 'dog' : 'paw'); }
  function avatar(a, cls) {
    if (a && /^data:image\//.test(a.photo || '')) return '<span class="avatar ' + (cls || '') + '"><img src="' + esc(a.photo) + '" alt=""></span>';
    return '<span class="avatar ' + (cls || '') + '">' + (a && a.nom ? esc(initials(a.nom)) : ic(a ? speciesIcon(a) : 'paw')) + '</span>';
  }
  function ageOf(a) {
    var n = R.util.parseISO(a.naissance);
    if (n && (n > new Date() || n.getFullYear() < 1980)) return 'date à vérifier';
    if (!n) return a.ageApprox ? '~' + a.ageApprox.replace(/\s*ans?$/i, '') + ' ans' : '';
    var t = new Date(), y = t.getFullYear() - n.getFullYear();
    if (t.getMonth() < n.getMonth() || (t.getMonth() === n.getMonth() && t.getDate() < n.getDate())) y--;
    if (y < 1) {
      var m = (t.getFullYear() - n.getFullYear()) * 12 + t.getMonth() - n.getMonth() - (t.getDate() < n.getDate() ? 1 : 0);
      return Math.max(0, m) + ' mois';
    }
    return y + ' an' + (y > 1 ? 's' : '');
  }
  function speciesLabel(a) {
    if (a.espece === 'NAC') return a.nacType === 'Autre…' ? (a.nacTypeAutre || 'NAC') : (a.nacType || 'NAC');
    return a.espece || '';
  }
  function toast(msg, ms) {
    var t = document.getElementById('toast');
    t.textContent = msg; t.classList.add('on');
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('on'); }, ms || 2200);
  }
  function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }
  function telHref(t) { return 'tel:' + String(t || '').replace(/[^\d+]/g, ''); }

  /* ---------------- Feuille modale ---------------- */
  function sheet(html, onMount) {
    $sheet.innerHTML = '<div class="sheet-in" role="dialog" aria-modal="true">' + html + '</div>';
    $sheet.hidden = false;
    $sheet.onclick = function (e) { if (e.target === $sheet) closeSheet(); };
    if (onMount) onMount($sheet.firstChild);
  }
  function closeSheet() { $sheet.hidden = true; $sheet.innerHTML = ''; }
  function confirmSheet(title, text, okLabel, danger) {
    return new Promise(function (res) {
      sheet('<h2>' + esc(title) + '</h2><p>' + esc(text) + '</p><div class="btns">' +
        '<button class="btn ' + (danger ? 'danger' : 'orange') + ' block" data-ok>' + esc(okLabel) + '</button>' +
        '<button class="btn ghost block" data-no>Annuler</button></div>', function (el) {
        $('[data-ok]', el).onclick = function () { closeSheet(); res(true); };
        $('[data-no]', el).onclick = function () { closeSheet(); res(false); };
      });
    });
  }

  /* ---------------- Routage ---------------- */
  function route() {
    var h = (location.hash || '#/').slice(1);
    var p = h.split('/').filter(Boolean);
    return { name: p[0] || 'clients', id: p[1] ? decodeURIComponent(p[1]) : null };
  }
  var lastEditId = null;
  function render() {
    var r = route();
    // En quittant un formulaire vide : on supprime le brouillon
    if (lastEditId && !(r.name === 'edit' && r.id === lastEditId)) {
      var prev = DB.get(lastEditId);
      if (prev && DB.isEmpty(prev)) DB.remove(prev.id);
      lastEditId = null;
    }
    closeSheet();
    ui.reveal = {};                       // les codes d'accès redeviennent masqués
    document.body.classList.remove('typing');
    var tab = { clients: 'clients', client: 'clients', edit: 'clients', relances: 'relances', reglages: 'reglages' }[r.name] || 'clients';
    $$('.tabbar a').forEach(function (a) { a.classList.toggle('on', a.getAttribute('data-tab') === tab); });
    var noTab = r.name === 'edit';
    document.getElementById('tabbar').hidden = noTab;
    $app.classList.toggle('no-tabbar', noTab);
    if (r.name === 'client') viewClient(r.id);
    else if (r.name === 'edit') editClient(r.id);
    else if (r.name === 'relances') viewRelances();
    else if (r.name === 'reglages') viewSettings();
    else viewList();
    updateBadge();
  }

  /* =========================================================
     LISTE DES CLIENTS
     ========================================================= */
  function viewList(keepQuery) {
    var q = keepQuery != null ? keepQuery : (ui.query || '');
    var clients = DB.clients();
    var evs = pendingEvents();
    var todayCount = evs.filter(function (e) { return e.dans <= 0; }).length;
    var s = DB.settings();
    var needBackup = clients.length >= 3 && (!s.lastExport || (Date.now() - new Date(s.lastExport).getTime()) > 30 * 864e5);

    var html = '<header class="top"><img class="logo" src="img/logo.png" alt=""><h1>Fiches clients<small>Mission Poilus · ' +
      clients.length + ' client' + (clients.length > 1 ? 's' : '') + '</small></h1></header><div class="wrap">';
    if (clients.length) {
      html += '<div class="search">' + ic('magnifying-glass') +
        '<input id="q" type="search" placeholder="Rechercher un client, un animal, une ville…" value="' + esc(q) + '" autocomplete="off" enterkeyhint="search"></div>';
    }
    if (todayCount) html += '<a class="banner" href="#/relances">' + ic('cake-candles') + '<span class="grow">' + todayCount +
      ' relance' + (todayCount > 1 ? 's' : '') + ' à faire aujourd\'hui</span>' + ic('chevron-right') + '</a>';
    if (needBackup) html += '<button class="banner info" style="width:100%;border:0;text-align:left" id="bk">' + ic('download') +
      '<span class="grow">Pensez à sauvegarder vos fiches (' + (s.lastExport ? 'dernière : ' + frDate(s.lastExport.slice(0, 10)) : 'jamais faite') + ')</span></button>';
    html += '<div id="list"></div></div>';
    html += '<button class="fab" id="new">' + ic('user-plus') + 'Nouveau client</button>';
    $app.innerHTML = html;
    $('#new').onclick = function () { go('#/edit/new'); };
    if ($('#bk')) $('#bk').onclick = exportBackup;
    var input = $('#q');
    if (input) input.oninput = function () { ui.query = input.value; renderListItems(input.value); };
    renderListItems(q);
  }
  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function renderListItems(q) {
    var list = $('#list');
    var clients = DB.clients().slice();
    if (!clients.length) {
      list.innerHTML = '<div class="empty"><img src="img/logo.png" alt=""><h2>Aucune fiche pour l\'instant</h2>' +
        '<p>Créez la première fiche pendant la visite de présentation : tout est enregistré au fur et à mesure, même sans réseau.</p></div>';
      return;
    }
    var nq = norm(q).trim();
    if (nq) {
      var terms = nq.split(/\s+/);
      clients = clients.filter(function (c) {
        var hay = norm([c.nom, c.prenom, c.tel, c.email, c.adresse].concat((c.animaux || []).map(function (a) { return a.nom + ' ' + (a.race || '') + ' ' + speciesLabel(a); })).join(' '));
        return terms.every(function (t) { return hay.indexOf(t) >= 0; });
      });
    }
    clients.sort(function (a, b) { return (b.updatedAt || '').localeCompare(a.updatedAt || ''); });
    var evByClient = {};
    pendingEvents().forEach(function (e) { if (e.client) (evByClient[e.client.id] = evByClient[e.client.id] || []).push(e); });
    list.innerHTML = clients.length ? clients.map(function (c) {
      var animaux = (c.animaux || []).filter(function (a) { return a.nom || a.espece; });
      var pct = S.completion(c);
      var ev = (evByClient[c.id] || []).filter(function (e) { return e.type === 'anniv' && e.dans >= 0 && e.dans <= 7; })[0];
      var city = (String(c.adresse || '').split('\n').pop() || '').replace(/^\d{5}\s*/, '');
      return '<a class="client-item" href="#/client/' + encodeURIComponent(c.id) + '">' + avatar(animaux[0]) +
        '<div class="grow"><h3>' + esc(fullName(c)) + '</h3><p>' +
        (animaux.length ? animaux.map(function (a) { return esc(a.nom || speciesLabel(a)); }).join(' · ') : 'Aucun animal') +
        (city && city !== c.adresse ? ' — ' + esc(city) : '') + '</p>' +
        (ev ? '<span class="pill orange">🎂 ' + esc(ev.animal.nom) + (ev.dans === 0 ? ' aujourd\'hui' : ' dans ' + ev.dans + ' j') + '</span>' : '') +
        '</div><span class="mini-ring" style="--p:' + pct + '" title="Fiche remplie à ' + pct + ' %"><span>' + pct + '%</span></span></a>';
    }).join('') : '<p class="empty">Aucun résultat pour « ' + esc(q) + ' ».</p>';
  }

  /* =========================================================
     FORMULAIRE (accordéon, sauvegarde automatique)
     ========================================================= */
  function editClient(id) {
    var c;
    if (id === 'new') {
      c = DB.create();
      S.clientSections().forEach(function (s) { s.fields.forEach(function (f) { if (f.auto === 'today' && !c[f.id]) c[f.id] = today(); }); });
      ui.open = 'c-maitre';
      history.replaceState(null, '', '#/edit/' + encodeURIComponent(c.id));
      DB.save();
    } else {
      c = DB.get(id);
      if (!c) { go('#/'); return; }
      if (!ui.open || ui.openFor !== c.id) ui.open = firstIncompleteSection(c);
    }
    ui.openFor = c.id;
    lastEditId = c.id;
    renderForm(c);
  }

  /* Quitter le formulaire SANS laisser l'écran d'édition dans l'historique
     (sinon « retour » depuis la fiche rouvre le formulaire, en boucle) */
  function leaveForm(hash) {
    location.replace(location.href.split('#')[0] + hash);
  }

  function firstIncompleteSection(c) {
    var secs = formSections(c);
    for (var i = 0; i < secs.length; i++) {
      var st = S.sectionStats(secs[i].sec, secs[i].data, c);
      if (st.missing.length || st.keyDone < st.key) return secs[i].acc;
    }
    return null;
  }
  /* Liste ordonnée des sections visibles : propriétaire, prestation, animaux, logement, urgences */
  function formSections(c) {
    var out = [];
    S.CLIENT_TOP.forEach(function (s) { out.push({ acc: 'c-' + s.id, sec: s, data: c, scope: 'c' }); });
    (c.animaux || []).forEach(function (a, i) {
      S.ANIMAL.forEach(function (s) {
        if (S.visible(s, a, c)) out.push({ acc: 'a' + i + '-' + s.id, sec: s, data: a, scope: 'a' + i, animal: i });
      });
    });
    S.CLIENT_BOTTOM.forEach(function (s) { out.push({ acc: 'c-' + s.id, sec: s, data: c, scope: 'c' }); });
    return out;
  }

  function renderForm(c, keepScroll) {
    var y = window.scrollY;
    var isNew = !c.nom && !c.tel;
    var html = '<header class="top"><button class="icon-btn" id="back" aria-label="Retour">' + ic('arrow-left') + '</button>' +
      '<h1 id="form-title">' + esc(isNew ? 'Nouvelle fiche' : fullName(c)) + '<small class="saved" id="saved">' + ic('circle-check') + ' Enregistré automatiquement</small></h1>' +
      '<div class="ring" id="ring" style="--p:' + S.completion(c) + '"><span>' + S.completion(c) + '%</span></div></header><div class="wrap" id="form">';

    S.CLIENT_TOP.forEach(function (s) { html += accHTML(c, s, c, 'c'); });
    (c.animaux || []).forEach(function (a, i) {
      html += '<div class="group-title" id="g-a' + i + '">' + avatar(a) + '<span class="grow" data-aname="' + i + '">' +
        esc(a.nom || 'Animal ' + (i + 1)) + '</span>' +
        ((c.animaux.length > 1) ? '<button class="tiny-btn" data-del-animal="' + i + '" aria-label="Retirer cet animal">' + ic('trash') + '</button>' : '') + '</div>';
      S.ANIMAL.forEach(function (s) { html += accHTML(a, s, c, 'a' + i); });
    });
    html += '<button class="add-animal" id="add-animal">' + ic('plus') + ' Ajouter un autre animal</button>';
    S.CLIENT_BOTTOM.forEach(function (s) { html += accHTML(c, s, c, 'c'); });
    html += '</div><div class="bottom-bar"><button class="btn ghost" id="next">Suivante ' + ic('chevron-down') + '</button>' +
      '<button class="btn orange" id="done">' + ic('check') + ' Terminer</button></div>';
    $app.innerHTML = html;
    bindForm(c);
    refreshForm(c);
    if (keepScroll) window.scrollTo(0, y);
  }

  function accHTML(data, sec, c, scope) {
    var accId = scope + '-' + sec.id;
    var open = ui.open === accId;
    var h = '<section class="acc' + (open ? ' open' : '') + '" id="acc-' + accId + '" data-acc="' + accId + '" data-scope="' + scope + '" data-sec="' + sec.id + '">' +
      '<button class="acc-head" type="button" aria-expanded="' + open + '"><span class="ico">' + ic(sec.icon) + '</span>' +
      '<span class="t">' + esc(sec.title) + '<small data-sum></small></span><span class="dot" data-dot hidden></span>' +
      '<span class="cnt" data-cnt></span>' + ic('chevron-down', 'chev') + '</button><div class="acc-body"><div class="fields">';
    sec.fields.forEach(function (f) { h += fieldHTML(f, data, c, scope); });
    h += '</div><div class="acc-foot"><button class="btn ghost sm grow" type="button" data-next>Section suivante ' + ic('chevron-down') + '</button></div></div></section>';
    return h;
  }

  function fieldHTML(f, data, c, scope) {
    var v = data[f.id];
    var fid = scope + '-' + f.id;
    var lab = esc(f.label) + (f.req ? ' <span class="req">*</span>' : '') + (f.key && !f.req ? '<span class="key" title="Important"></span>' : '');
    var h = '<div class="f' + (f.half ? ' half' : '') + '" data-f="' + f.id + '">';
    if (f.type === 'choice' || f.type === 'multi' || f.type === 'yesno') {
      var opts = f.type === 'yesno' ? ['Oui', 'Non'] : S.resolveOptions(f, data, c);
      if (f.other) opts = opts.concat(['Autre…']);
      var cls = f.type === 'yesno' ? ' yn' : (f.big ? ' big' : '');
      h += '<div class="lab" id="l-' + fid + '">' + lab + '</div><div class="chips' + cls + '" role="' + (f.type === 'multi' ? 'group' : 'radiogroup') + '" aria-labelledby="l-' + fid + '">';
      opts.forEach(function (o) {
        var on = f.type === 'multi' ? (v || []).indexOf(o) >= 0 : v === o;
        h += '<button type="button" class="chip' + (on ? ' on' : '') + '" data-opt="' + esc(o) + '" aria-pressed="' + on + '">' + esc(o) + '</button>';
      });
      h += '</div>';
      if (data._pre && data._pre[f.id] && v) h += '<div class="pre-hint">' + ic('triangle-exclamation') + ' Prérempli d\'après les services : à vérifier</div>';
      if (f.other) {
        var otherOn = f.type === 'multi' ? (v || []).indexOf('Autre…') >= 0 : v === 'Autre…';
        h += '<input type="text" class="input other-input" data-other="' + f.id + '" aria-label="' + esc(f.label) + ' : préciser" placeholder="Préciser…" value="' + esc(data[f.id + 'Autre'] || '') + '"' + (otherOn ? '' : ' hidden') + '>';
      }
    } else if (f.type === 'photo') {
      h += '<div class="photo-field">' + avatar(data) + '<div class="btns grow"><label class="btn line sm">' + ic('camera') + (data.photo ? ' Changer' : ' Ajouter une photo') +
        '<input type="file" accept="image/*" data-photo hidden></label>' + (data.photo ? '<button type="button" class="btn ghost sm" data-photo-del>' + ic('trash') + '</button>' : '') + '</div></div>';
    } else if (f.type === 'signature') {
      h += '<div class="lab">' + lab + '</div>';
      if (/^data:image\//.test(data.signature || '')) {
        h += '<img class="sig-img" src="' + esc(data.signature) + '" alt="Signature"><div class="row" style="margin-top:6px"><span class="muted small grow">Signée le ' +
          esc(frDate(data.signatureDate)) + '</span><button type="button" class="btn ghost sm" data-sig-redo>Refaire</button></div>';
      } else {
        h += '<div class="sig-wrap"><canvas data-sig role="img" aria-label="Zone de signature"></canvas><div class="sig-ph">Signer ici avec le doigt</div></div>' +
          '<div class="row" style="margin-top:6px"><span class="grow"></span><button type="button" class="btn ghost sm" data-sig-clear>Effacer</button></div>';
      }
    } else {
      var tag = f.type === 'textarea' ? 'textarea' : 'input';
      var attrs = ' id="' + fid + '" data-in="' + f.id + '"';
      if (tag === 'input') attrs += ' type="' + (f.type === 'number' ? 'text' : f.type) + '"';
      if (f.type === 'number') attrs += ' inputmode="numeric"';
      if (f.type === 'date') attrs += ' min="' + (f.past ? '1980-01-01' : '2000-01-01') + '"' + (f.past ? ' max="' + today() + '"' : '');
      if (f.type === 'tel') attrs += ' inputmode="tel"';
      if (f.type === 'email') attrs += ' inputmode="email" autocapitalize="off" spellcheck="false"';
      if (f.inputmode) attrs += ' inputmode="' + f.inputmode + '"';
      if (f.autocap) attrs += ' autocapitalize="' + f.autocap + '"';
      attrs += ' autocomplete="' + (f.ac || 'off') + '"';
      if (f.placeholder) attrs += ' placeholder="' + esc(f.placeholder) + '"';
      if (f.rows) attrs += ' rows="' + f.rows + '"';
      if (f.list) attrs += ' list="dl-' + scope + '-' + f.list + '"';
      if (tag === 'input') attrs += ' enterkeyhint="next"';
      h += '<label for="' + fid + '">' + lab + '</label>';
      h += tag === 'textarea' ? '<textarea' + attrs + '>' + esc(v || '') + '</textarea>' : '<input' + attrs + ' value="' + esc(v || '') + '">';
      if (f.list) {
        var items = (S.LISTS[f.list] || {})[data.espece] || [];
        h += '<datalist id="dl-' + scope + '-' + f.list + '">' + items.map(function (x) { return '<option value="' + esc(x) + '">'; }).join('') + '</datalist>';
      }
      if (f.suggest) {
        h += '<div class="sugs">' + f.suggest.map(function (s) {
          return '<button type="button" class="sug' + (hasToken(v, s) ? ' on' : '') + '" aria-pressed="' + hasToken(v, s) + '" data-sug="' + esc(s) + '">' + esc(s) + '</button>';
        }).join('') + '</div>';
      }
    }
    if (f.hint) h += '<div class="hint">' + esc(f.hint) + '</div>';
    return h + '</div>';
  }

  function tokens(v) { return String(v || '').split(/\s*,\s*/).filter(Boolean); }
  function hasToken(v, s) { return tokens(v).some(function (t) { return t.toLowerCase() === s.toLowerCase(); }); }

  /* Données liées à une section (client ou animal n°i) */
  function scopeData(c, scope) { return scope === 'c' ? c : c.animaux[+scope.slice(1)]; }
  function scopeSections(scope) { return scope === 'c' ? S.clientSections() : S.ANIMAL; }
  function fieldDef(scope, secId, fId) {
    var sec = scopeSections(scope).filter(function (s) { return s.id === secId; })[0];
    return sec && sec.fields.filter(function (f) { return f.id === fId; })[0];
  }

  var savedTimer;
  function changed(c) {
    DB.touch(c);
    var s = $('#saved');
    if (s) { s.style.opacity = '.35'; clearTimeout(savedTimer); savedTimer = setTimeout(function () { s.style.opacity = ''; }, 350); }
    scheduleSideEffects();
  }

  /* Met à jour visibilité, compteurs, titres — sans reconstruire le DOM */
  function refreshForm(c) {
    $$('#form .acc').forEach(function (acc) {
      var scope = acc.getAttribute('data-scope'), secId = acc.getAttribute('data-sec');
      var data = scopeData(c, scope); if (!data) return;
      var sec = scopeSections(scope).filter(function (s) { return s.id === secId; })[0];
      var secVis = S.visible(sec, data, c);
      acc.hidden = !secVis;
      sec.fields.forEach(function (f) {
        var w = $('[data-f="' + f.id + '"]', acc);
        if (w) w.hidden = !S.visible(f, data, c);
      });
      var st = S.sectionStats(sec, data, c);
      var cnt = $('[data-cnt]', acc);
      cnt.textContent = st.key ? st.keyDone + '/' + st.key : '';
      cnt.classList.toggle('full', st.key > 0 && st.keyDone === st.key);
      $('[data-dot]', acc).hidden = !st.missing.length;
      var sum = $('[data-sum]', acc);
      sum.textContent = st.missing.length ? 'À remplir : ' + st.missing.map(function (f) { return f.label.toLowerCase(); }).join(', ') : '';
    });
    var p = S.completion(c);
    var ring = $('#ring'); if (ring) { ring.style.setProperty('--p', p); ring.firstChild.textContent = p + '%'; }
    var t = $('#form-title'); if (t && t.firstChild && t.firstChild.nodeType === 3) t.firstChild.nodeValue = (c.nom || c.prenom) ? fullName(c) : 'Nouvelle fiche';
    (c.animaux || []).forEach(function (a, i) {
      var el = $('[data-aname="' + i + '"]'); if (el) el.textContent = a.nom || 'Animal ' + (i + 1);
    });
  }

  function openAcc(accId, scroll) {
    ui.open = accId;
    $$('#form .acc').forEach(function (a) {
      var on = a.getAttribute('data-acc') === accId;
      a.classList.toggle('open', on);
      $('.acc-head', a).setAttribute('aria-expanded', on);
      if (on) initSignature(a);
    });
    if (scroll !== false && accId) {
      var el = document.getElementById('acc-' + accId);
      if (el) setTimeout(function () { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 30);
    }
  }
  function nextAcc(c) {
    var vis = $$('#form .acc').filter(function (a) { return !a.hidden; });
    var idx = vis.findIndex(function (a) { return a.getAttribute('data-acc') === ui.open; });
    var nxt = vis[idx + 1];
    if (nxt) openAcc(nxt.getAttribute('data-acc'));
    else finish(c);
  }

  function animalEmpty(a) {
    return !Object.keys(a).some(function (k) { return k !== 'id' && S.filled(a[k]); });
  }
  function finish(c) {
    // Un animal ajouté puis laissé vide ne bloque pas : il est retiré
    if (c.animaux.length > 1) {
      var kept = c.animaux.filter(function (a) { return !animalEmpty(a); });
      if (kept.length && kept.length !== c.animaux.length) { c.animaux = kept; changed(c); renderForm(c, true); }
    }
    var miss = S.missingRequired(c);
    $$('.f.err').forEach(function (x) { x.classList.remove('err'); });
    if (miss.length) {
      var m = miss[0];
      var accId = (m.animal != null ? 'a' + m.animal : 'c') + '-' + m.sec.id;
      openAcc(accId);
      miss.forEach(function (x) {
        var acc = document.getElementById('acc-' + (x.animal != null ? 'a' + x.animal : 'c') + '-' + x.sec.id);
        var w = acc && $('[data-f="' + x.f.id + '"]', acc); if (w) w.classList.add('err');
      });
      toast('À compléter : ' + miss.map(function (x) { return x.f.label + (x.animal != null ? ' (animal ' + (x.animal + 1) + ')' : ''); }).join(', '), 3500);
      return;
    }
    DB.flush();
    leaveForm('#/client/' + encodeURIComponent(c.id));
    toast('Fiche enregistrée ✓', 1500);
  }

  function bindForm(c) {
    var form = $('#form');
    $('#back').onclick = function () {
      DB.flush();
      leaveForm(DB.isEmpty(c) ? '#/' : '#/client/' + encodeURIComponent(c.id));
    };
    $('#next').onclick = function () { nextAcc(c); };
    $('#done').onclick = function () { finish(c); };
    $('#add-animal').onclick = function () {
      var last = c.animaux[c.animaux.length - 1];
      if (c.animaux.length > 1 && last && Object.keys(last).every(function (k) { return k === 'id' || !S.filled(last[k]); })) { openAcc('a' + (c.animaux.length - 1) + '-identite'); return; } // anti double-toucher
      c.animaux.push({ id: DB.uid() });
      ui.open = 'a' + (c.animaux.length - 1) + '-identite';
      changed(c); renderForm(c, true); openAcc(ui.open);
    };

    form.addEventListener('click', function (e) {
      var t = e.target.closest('button, [data-photo]');
      if (!t) return;
      var acc = t.closest('.acc');
      if (t.classList.contains('acc-head')) {
        var id = acc.getAttribute('data-acc');
        openAcc(ui.open === id ? null : id, ui.open !== id);
        return;
      }
      if (t.hasAttribute('data-next')) { nextAcc(c); return; }
      if (t.hasAttribute('data-del-animal')) {
        var i = +t.getAttribute('data-del-animal');
        var a = c.animaux[i];
        confirmSheet('Retirer ' + (a.nom || 'cet animal') + ' ?', 'Ses informations seront supprimées de la fiche.', 'Retirer', true).then(function (ok) {
          if (!ok) return; c.animaux.splice(i, 1); ui.open = null; changed(c); renderForm(c, true);
        });
        return;
      }
      if (!acc) return;
      var scope = acc.getAttribute('data-scope'), secId = acc.getAttribute('data-sec');
      var data = scopeData(c, scope);
      var w = t.closest('[data-f]'); if (!w) return;
      var f = fieldDef(scope, secId, w.getAttribute('data-f'));
      w.classList.remove('err');

      if (t.hasAttribute('data-opt')) {
        var o = t.getAttribute('data-opt');
        if (f.type === 'multi') {
          var arr = (data[f.id] || []).slice(), k = arr.indexOf(o);
          if (k >= 0) arr.splice(k, 1); else arr.push(o);
          data[f.id] = arr;
        } else if (data._pre && data._pre[f.id] && data[f.id] === o) {
          // Réponse préremplie : le toucher la confirme au lieu de la désélectionner
        } else {
          data[f.id] = data[f.id] === o ? '' : o;
        }
        if (data._pre && data._pre[f.id]) { delete data._pre[f.id]; var ph = $('.pre-hint', w); if (ph) ph.remove(); }
        $$('.chip', w).forEach(function (b) {
          var val = b.getAttribute('data-opt');
          var on = f.type === 'multi' ? (data[f.id] || []).indexOf(val) >= 0 : data[f.id] === val;
          b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
        });
        var oi = $('[data-other]', w);
        if (oi) {
          var otherOn = f.type === 'multi' ? (data[f.id] || []).indexOf('Autre…') >= 0 : data[f.id] === 'Autre…';
          oi.hidden = !otherOn; if (otherOn && o === 'Autre…') oi.focus();
        }
        afterChoice(c, data, f, scope);
        changed(c);
        return;
      }
      if (t.hasAttribute('data-sug')) {
        var inp = $('[data-in]', w), s = t.getAttribute('data-sug');
        var tk = tokens(inp.value);
        if (hasToken(inp.value, s)) tk = tk.filter(function (x) { return x.toLowerCase() !== s.toLowerCase(); });
        else tk.push(s);
        inp.value = tk.join(', ');
        data[f.id] = inp.value;
        t.classList.toggle('on', hasToken(inp.value, s)); t.setAttribute('aria-pressed', hasToken(inp.value, s));
        changed(c); refreshForm(c);
        return;
      }
      if (t.hasAttribute('data-photo-del')) { data.photo = ''; changed(c); renderForm(c, true); return; }
      if (t.hasAttribute('data-sig-redo')) { delete data.signature; delete data.signatureDate; changed(c); renderForm(c, true); return; }
      if (t.hasAttribute('data-sig-clear')) { var cv = $('[data-sig]', w); if (cv && cv._clear) cv._clear(); return; }
    });

    form.addEventListener('input', function (e) {
      var t = e.target, acc = t.closest('.acc'); if (!acc) return;
      var scope = acc.getAttribute('data-scope');
      var data = scopeData(c, scope);
      if (t.hasAttribute('data-in')) {
        var fId = t.getAttribute('data-in');
        data[fId] = t.value;
        var w = t.closest('[data-f]'); w.classList.remove('err');
        $$('.sug', w).forEach(function (b) { var on = hasToken(t.value, b.getAttribute('data-sug')); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
      } else if (t.hasAttribute('data-other')) {
        data[t.getAttribute('data-other') + 'Autre'] = t.value;
      } else return;
      changed(c); refreshForm(c);
    });

    form.addEventListener('change', function (e) {
      var t = e.target;
      if (t.hasAttribute('data-photo') && t.files && t.files[0]) {
        var acc = t.closest('.acc'), data = scopeData(c, acc.getAttribute('data-scope'));
        compressImage(t.files[0], 480, 0.72).then(function (url) {
          data.photo = url; changed(c); toast('Photo ajoutée');
          var r = route(); if (r.name === 'edit' && r.id === c.id) renderForm(c, true);
        }).catch(function () { toast('Impossible de lire cette photo'); });
      }
    });

    // Champs « date » : Enter → champ suivant ; clavier ouvert → on masque la barre du bas
    form.addEventListener('focusin', function (e) { if (/^(INPUT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'file') document.body.classList.add('typing'); });
    form.addEventListener('focusout', function () { setTimeout(function () { if (!/^(INPUT|TEXTAREA)$/.test((document.activeElement || {}).tagName || '')) document.body.classList.remove('typing'); }, 80); });
    form.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
      e.preventDefault();
      var all = $$('#form .acc.open input[data-in], #form .acc.open input[data-other]').filter(function (x) { return !x.hidden && !x.closest('[hidden]'); });
      var i = all.indexOf(e.target);
      if (all[i + 1]) all[i + 1].focus(); else e.target.blur();
    });
    var openEl = $('#form .acc.open'); if (openEl) initSignature(openEl);
  }

  function prefill(o, k, v) { o[k] = v; o._pre = o._pre || {}; o._pre[k] = true; }

  /* Effets d'un choix : préremplissages + re-rendu si les options dépendent de l'espèce */
  function afterChoice(c, data, f, scope) {
    if (f.id === 'services') {
      c.animaux.forEach(function (a) {
        if (a.espece === 'Chien' && !a.promenade && (c.services || []).indexOf('Promenades') >= 0) prefill(a, 'promenade', 'Oui');
      });
    }
    if (f.id === 'espece' && data.espece === 'Chien' && !data.promenade && (c.services || []).indexOf('Promenades') >= 0) prefill(data, 'promenade', 'Oui');
    if ((f.id === 'consentEmail' || f.id === 'consentSms') && data[f.id]) {
      data.consentDate = today(); data.consentSource = 'Fiche client (visite)';
    }
    if (f.id === 'espece' || f.id === 'nacType' || f.id === 'services') { renderForm(c, true); return; }
    refreshForm(c);
  }

  /* Signature au doigt */
  function initSignature(acc) {
    var cv = $('[data-sig]', acc); if (!cv || cv._ready) return;
    var c = DB.get(ui.openFor);
    var ratio = Math.max(1, window.devicePixelRatio || 1);
    var w = cv.clientWidth || 300, h = cv.clientHeight || 150;
    if (!cv.clientWidth) { setTimeout(function () { initSignature(acc); }, 50); return; }
    cv.width = w * ratio; cv.height = h * ratio; cv._ready = true;
    var ctx = cv.getContext('2d'); ctx.scale(ratio, ratio);
    ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#232B45';
    var drawing = false, dirty = false, last = null;
    var ph = cv.parentNode.querySelector('.sig-ph');
    function pos(e) { var r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
    cv.addEventListener('pointerdown', function (e) { drawing = true; last = pos(e); cv.setPointerCapture(e.pointerId); if (ph) ph.hidden = true; e.preventDefault(); });
    cv.addEventListener('pointermove', function (e) {
      if (!drawing) return; var p = pos(e);
      ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(p.x, p.y); ctx.stroke(); last = p; dirty = true;
    });
    function end() {
      if (!drawing) return; drawing = false;
      if (dirty && c) {
        // version réduite pour le stockage
        var out = document.createElement('canvas'); out.width = 420; out.height = Math.round(420 * h / w);
        var o = out.getContext('2d'); o.fillStyle = '#fff'; o.fillRect(0, 0, out.width, out.height);
        o.drawImage(cv, 0, 0, out.width, out.height);
        c.signature = out.toDataURL('image/jpeg', 0.7); c.signatureDate = today();
        changed(c);
      }
    }
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    cv._clear = function () { ctx.clearRect(0, 0, w, h); dirty = false; if (ph) ph.hidden = false; if (c) { delete c.signature; delete c.signatureDate; changed(c); } };
  }

  function compressImage(file, max, q) {
    return new Promise(function (res, rej) {
      var fr = new FileReader();
      fr.onerror = rej;
      fr.onload = function () {
        var img = new Image();
        img.onerror = rej;
        img.onload = function () {
          var s = Math.min(1, max / Math.max(img.width, img.height));
          var cv = document.createElement('canvas');
          cv.width = Math.round(img.width * s); cv.height = Math.round(img.height * s);
          cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
          res(cv.toDataURL('image/jpeg', q));
        };
        img.src = fr.result;
      };
      fr.readAsDataURL(file);
    });
  }

  /* =========================================================
     FICHE CLIENT (consultation terrain)
     ========================================================= */
  function viewClient(id) {
    var c = DB.get(id);
    if (!c) { go('#/'); return; }
    var animaux = c.animaux || [];
    var ai = Math.min(ui.animal[c.id] || 0, Math.max(0, animaux.length - 1));
    var a = animaux[ai] || {};
    var addr = String(c.adresse || '').replace(/\n/g, ', ');

    var html = '<header class="top"><button class="icon-btn" onclick="history.length > 1 ? history.back() : (location.hash=\'#/\')" aria-label="Retour">' + ic('arrow-left') + '</button>' +
      '<h1>' + esc(fullName(c)) + '<small>' + (c.tel ? esc(c.tel) : 'Pas de téléphone') + '</small></h1>' +
      '<a class="icon-btn" href="#/edit/' + encodeURIComponent(c.id) + '" aria-label="Modifier">' + ic('pen') + '</a></header>';

    html += '<div class="hero"><div class="hero-animals">' + animaux.map(function (x, i) {
      return '<button class="hero-animal' + (i === ai ? ' on' : '') + '" data-animal="' + i + '">' + avatar(x) + '<span><b>' + esc(x.nom || 'Animal ' + (i + 1)) +
        (x.decede === 'Oui' ? ' 🕊️' : '') + '</b><small>' + esc([speciesLabel(x), x.race, ageOf(x)].filter(Boolean).join(' · ')) + '</small></span></button>';
    }).join('') + '</div><div class="actions">' +
      action('phone', 'Appeler', c.tel && telHref(c.tel)) +
      action('comment-sms', 'SMS', c.tel && ('sms:' + String(c.tel).replace(/[^\d+]/g, ''))) +
      action('whatsapp', 'WhatsApp', c.tel && ('https://wa.me/' + R.util.telIntl(c.tel))) +
      action('envelope', 'E-mail', c.email && ('mailto:' + c.email)) +
      action('location-dot', 'Itinéraire', addr && ('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(addr))) +
      '</div></div><div class="wrap">';

    var al = alertsFor(c, a);
    if (al.length) html += '<div class="alerts">' + al.map(function (x) { return '<div class="alert">' + ic('triangle-exclamation') + '<div>' + x + '</div></div>'; }).join('') + '</div>';

    // Accès
    html += '<div class="card"><h2>' + ic('key') + 'Accès au logement</h2><dl class="kv">' +
      kvSecretRows(c, S.CLIENT_BOTTOM[0], c, ['logement', 'etage', 'ascenseur', 'balcon', 'jardin', 'acces', 'accesCode', 'accesBoite', 'accesCles', 'clesRemise', 'clesRetour', 'accesCachette', 'accesAutre', 'digicode', 'alarme', 'alarmeCode', 'stationnement', 'materiel', 'taches', 'notesLogement']) +
      '</dl>' + (addr ? '<p class="muted small" style="margin:10px 0 0">' + ic('location-dot') + ' ' + esc(addr) + '</p>' : '') + '</div>';

    // Animal actif : routine + détail
    if (a && (a.nom || a.espece)) {
      html += '<div class="card"><h2>' + ic(speciesIcon(a)) + 'Routine de ' + esc(a.nom || 'l\'animal') + '</h2><dl class="kv">' +
        kvRows(a, c, [['repas', 'aliment'], ['repas', 'alimentMarque'], ['repas', 'repas'], ['repas', 'conditionsRepas'], ['sorties', 'promenade'], ['sorties', 'sorties'],
          ['sorties', 'promenadeDuree'], ['sorties', 'laisse'], ['sorties', 'sortieChat'], ['sorties', 'sortieHoraires'], ['maison', 'litiere'], ['maison', 'litiereFreq'],
          ['maison', 'habitat'], ['maison', 'habitatEntretien'], ['maison', 'couchage'], ['maison', 'interdits'], ['sante', 'traitementDetail'], ['sante', 'soinDetail']]) +
        '</dl><details class="more"><summary>Toute la fiche de ' + esc(a.nom || 'l\'animal') + ' ' + ic('chevron-down') + '</summary>' +
        S.ANIMAL.map(function (s) {
          if (!S.visible(s, a, c)) return '';
          var rows = s.fields.filter(function (f) { return f.type !== 'photo' && S.visible(f, a, c) && S.filled(a[f.id]); })
            .map(function (f) { return '<dt>' + esc(f.label) + '</dt><dd>' + esc(S.display(f, a)) + '</dd>'; }).join('');
          return rows ? '<div class="sub">' + esc(s.title) + '</div><dl class="kv">' + rows + '</dl>' : '';
        }).join('') + '</details></div>';
    }

    // Urgences
    var urg = (c.urgenceNom || c.urgenceTel ? '<dt>Contact d\'urgence</dt><dd>' + esc(c.urgenceNom || '') + (c.urgenceTel ? ' <a class="tiny-btn" href="' + telHref(c.urgenceTel) + '">' + ic('phone') + '&nbsp;' + esc(c.urgenceTel) + '</a>' : '') + '</dd>' : '') +
      (a.veto || a.vetoTel ? '<dt>Vétérinaire</dt><dd>' + esc(a.veto || '') + (a.vetoTel ? ' <a class="tiny-btn" href="' + telHref(a.vetoTel) + '">' + ic('phone') + '&nbsp;' + esc(a.vetoTel) + '</a>' : '') + '</dd>' : '') +
      kvRows(c, c, [['urgence', 'soinsAutorises'], ['urgence', 'plafond'], ['urgence', 'vetoUrgence']]) +
      (a.puce ? '<dt>Puce / tatouage</dt><dd>' + esc(a.puce) + '</dd>' : '');
    html += '<div class="card"><h2>' + ic('shield-heart') + 'Urgences</h2>' + (urg ? '<dl class="kv">' + urg + '</dl>' :
      '<p class="muted" style="margin:0">Aucun contact d\'urgence ni vétérinaire renseigné. <a href="#/edit/' + encodeURIComponent(c.id) + '" style="color:var(--orange-texte);font-weight:600">Compléter</a></p>') + '</div>';

    // Prestation & propriétaire
    html += '<div class="card"><h2>' + ic('user') + 'Propriétaire & prestation</h2><dl class="kv">' +
      kvRows(c, c, [['maitre', 'tel'], ['maitre', 'tel2'], ['maitre', 'email'], ['maitre', 'adresse'], ['prestation', 'services'], ['prestation', 'dateVisite'],
        ['prestation', 'du'], ['prestation', 'au'], ['prestation', 'visitesJour'], ['prestation', 'horairePassage'], ['prestation', 'source'], ['urgence', 'notesClient']]) +
      '<dt>Consentement</dt><dd>' + consentTxt(c) + '</dd>' +
      (/^data:image\//.test(c.signature || '') ? '<dt>Signature</dt><dd><img class="sig-img" src="' + esc(c.signature) + '" alt="Signature" style="height:70px"><span class="muted small">le ' + esc(frDate(c.signatureDate)) + '</span></dd>' : '') +
      '</dl></div>';

    // Gardes
    var vis = (c.visites || []).slice().sort(function (x, y) { return (y.date || '').localeCompare(x.date || ''); });
    html += '<div class="card"><h2>' + ic('calendar-check') + 'Gardes effectuées</h2>' +
      (vis.length ? vis.map(function (v) {
        return '<div class="visit"><span class="grow"><b>' + esc(frDate(v.date)) + (v.fin && v.fin !== v.date ? ' → ' + esc(frDate(v.fin)) : '') + '</b>' +
          (v.note ? '<br><span class="muted">' + esc(v.note) + '</span>' : '') + '</span><button class="tiny-btn" data-del-visit="' + esc(v.id) + '" aria-label="Supprimer">' + ic('trash') + '</button></div>';
      }).join('') : '<p class="muted" style="margin:0 0 10px">Aucune garde enregistrée. Ajoutez-les pour déclencher le « merci + avis » et suivre la fidélité.</p>') +
      '<button class="btn ghost block sm" id="add-visit" style="margin-top:8px">' + ic('plus') + ' Ajouter une garde</button></div>';

    // Relances à venir pour ce client
    var evs = R.compute([c], { after: 60, before: 3, campagnes: false }).filter(function (e) { return !DB.isDone(e.key); });
    if (evs.length) {
      html += '<div class="card"><h2>' + ic('bell') + 'Prochaines relances</h2>' + evs.map(function (e) {
        var t = R.TEMPLATES[e.type];
        return '<div class="visit"><span style="font-size:1.3rem">' + t.emoji + '</span><span class="grow">' + esc(relTitle(e)) + '<br><span class="muted">' + esc(whenTxt(e)) + '</span></span></div>';
      }).join('') + '<a class="btn ghost block sm" href="#/relances" style="margin-top:8px">Voir les relances</a></div>';
    }

    html += '<div class="btns no-print" style="margin-top:4px"><a class="btn" href="#/edit/' + encodeURIComponent(c.id) + '">' + ic('pen') + ' Modifier</a>' +
      '<button class="btn line" id="share">' + ic('share-nodes') + ' Partager</button></div>' +
      '<button class="btn danger block no-print" id="del" style="margin-top:10px">' + ic('trash') + ' Supprimer la fiche</button>' +
      '<p class="foot">Créée le ' + esc(frDate((c.createdAt || '').slice(0, 10))) + ' · modifiée le ' + esc(frDate((c.updatedAt || '').slice(0, 10))) + '</p></div>';
    $app.innerHTML = html;

    $$('[data-animal]').forEach(function (b) { b.onclick = function () { ui.animal[c.id] = +b.getAttribute('data-animal'); viewClient(id); }; });
    $$('[data-go]').forEach(function (b) { b.onclick = function () { N.open(b.getAttribute('data-go')); }; });
    $$('[data-reveal]').forEach(function (b) {
      b.onclick = function () { var k = c.id + b.getAttribute('data-reveal'); ui.reveal[k] = !ui.reveal[k]; viewClient(id); };
    });
    $$('[data-copy]').forEach(function (b) { b.onclick = function () { N.copy(c[b.getAttribute('data-copy')] || '').then(function () { toast('Copié'); }); }; });
    $$('[data-del-visit]').forEach(function (b) {
      b.onclick = function () {
        var vid = b.getAttribute('data-del-visit');
        c.visites = c.visites.filter(function (v) { return v.id !== vid; }); DB.touch(c); scheduleSideEffects(); viewClient(id);
      };
    });
    $('#add-visit').onclick = function () { addVisit(c); };
    $('#share').onclick = function () { shareClient(c); };
    $('#del').onclick = function () {
      confirmSheet('Supprimer la fiche de ' + fullName(c) + ' ?', 'Cette action est définitive (sauf si vous avez une sauvegarde).', 'Supprimer définitivement', true).then(function (ok) {
        if (!ok) return; DB.remove(c.id); toast('Fiche supprimée'); go('#/');
      });
    };
  }
  function action(icon, label, href) {
    return '<button class="action' + (href ? '' : ' disabled') + '"' + (href ? ' data-go="' + esc(href) + '"' : ' disabled') + '><span class="c">' + ic(icon) + '</span>' + label + '</button>';
  }
  function consentTxt(c) {
    var p = [];
    p.push('E-mail : ' + (c.consentEmail || '—'));
    p.push('SMS : ' + (c.consentSms || '—'));
    return esc(p.join(' · ')) + (c.consentDate ? '<br><span class="muted small">recueilli le ' + esc(frDate(c.consentDate)) + '</span>' : '');
  }
  function kvRows(data, c, pairs) {
    return pairs.map(function (p) {
      var sec = S.clientSections().concat(S.ANIMAL).filter(function (s) { return s.id === p[0]; })[0];
      var f = sec && sec.fields.filter(function (x) { return x.id === p[1]; })[0];
      if (!f || !S.visible(f, data, c) || !S.filled(data[f.id])) return '';
      return '<dt>' + esc(f.label) + '</dt><dd>' + esc(S.display(f, data)) + '</dd>';
    }).join('');
  }
  function kvSecretRows(data, sec, c, ids) {
    var rows = ids.map(function (id) {
      var f = sec.fields.filter(function (x) { return x.id === id; })[0];
      if (!f || !S.visible(f, data, c) || !S.filled(data[f.id])) return '';
      var val = S.display(f, data);
      if (f.secret) {
        var shown = ui.reveal[c.id + f.id];
        return '<dt>' + esc(f.label) + '</dt><dd><span class="secret"><code>' + (shown ? esc(val) : '••••') + '</code>' +
          '<button class="tiny-btn" data-reveal="' + f.id + '" aria-label="' + (shown ? 'Masquer' : 'Afficher') + '">' + ic(shown ? 'eye-slash' : 'eye') + '</button>' +
          '<button class="tiny-btn" data-copy="' + f.id + '" aria-label="Copier">' + ic('copy') + '</button></span></dd>';
      }
      return '<dt>' + esc(f.label) + '</dt><dd>' + esc(val) + '</dd>';
    }).join('');
    return rows || '<dt>—</dt><dd class="muted">Pas encore renseigné</dd>';
  }
  function alertsFor(c, a) {
    var out = [];
    if (!a) return out;
    if (a.soin === 'Oui') out.push('<b>Soin :</b> ' + esc(a.soinDetail || 'à faire (détail non précisé)'));
    if (a.traitement === 'Oui') out.push('<b>Traitement :</b> ' + esc(a.traitementDetail || 'oui (détail non précisé)'));
    var part = S.display({ id: 'particularites' }, a); if (part) out.push('<b>Particularités :</b> ' + esc(part));
    if (a.allergiesAlim) out.push('<b>Allergies :</b> ' + esc(a.allergiesAlim));
    if ((a.humains || []).indexOf('Peut mordre / griffer') >= 0) out.push('<b>Peut mordre / griffer</b>');
    if ((a.congeneres || []).indexOf('Réactif') >= 0) out.push('<b>Réactif</b> avec ses congénères');
    if (a.fugue === 'Oui') out.push('<b>Fugueur</b> : attention aux portes' + (a.espece === 'Chat' && a.sortieChat === 'Non, intérieur' ? ' (chat d\'intérieur)' : ''));
    if (a.categorie && a.categorie !== 'Non classé') out.push('<b>Chien de ' + esc(a.categorie) + '</b> : muselière + laisse dehors');
    var cr = S.display({ id: 'craintes' }, a); if (cr) out.push('<b>Craintes :</b> ' + esc(cr));
    if (c.alarme === 'Oui') out.push('<b>Alarme</b> dans le logement' + (c.alarmeCode ? ' (code dans « Accès »)' : ''));
    return out;
  }

  function addVisit(c) {
    sheet('<h2>Ajouter une garde</h2><p>Pour suivre la fidélité et envoyer un « merci » après la garde.</p>' +
      '<div class="fields"><div class="f half"><label for="v-du">Du</label><input type="date" id="v-du" value="' + esc(c.du || today()) + '"></div>' +
      '<div class="f half"><label for="v-au">Au</label><input type="date" id="v-au" value="' + esc(c.au || today()) + '"></div>' +
      '<div class="f"><label for="v-note">Note</label><input type="text" id="v-note" placeholder="ex. 2 passages / jour, tout s\'est bien passé"></div></div>' +
      '<div class="btns" style="margin-top:14px"><button class="btn orange block" id="v-ok">' + ic('check') + ' Enregistrer</button></div>', function (el) {
      $('#v-ok', el).onclick = function () {
        var du = $('#v-du', el).value, au = $('#v-au', el).value;
        if (!du) { toast('Date de début ?'); return; }
        if (au && au < du) { toast('La date de fin est avant le début'); return; }
        c.visites = c.visites || [];
        c.visites.push({ id: DB.uid(), date: du, fin: au || du, note: $('#v-note', el).value.trim() });
        DB.touch(c); scheduleSideEffects(); closeSheet(); viewClient(c.id); toast('Garde ajoutée');
      };
    });
  }

  function clientText(c, withSecrets) {
    var L = ['🐾 FICHE CLIENT — Mission Poilus', '', '👤 ' + fullName(c)];
    S.clientSections().forEach(function (s) {
      var rows = s.fields.filter(function (f) {
        return !['signature', 'photo'].includes(f.type) && S.visible(f, c, c) && S.filled(c[f.id]) && !['nom', 'prenom'].includes(f.id) && (withSecrets || !f.secret);
      }).map(function (f) { return '• ' + f.label + ' : ' + S.display(f, c); });
      if (rows.length) { L.push('', '— ' + s.title.toUpperCase() + ' —'); Array.prototype.push.apply(L, rows); }
    });
    (c.animaux || []).forEach(function (a) {
      L.push('', '🐕 ' + (a.nom || 'Animal').toUpperCase() + ' (' + [speciesLabel(a), a.race, ageOf(a)].filter(Boolean).join(', ') + ')');
      S.ANIMAL.forEach(function (s) {
        if (!S.visible(s, a, c)) return;
        s.fields.forEach(function (f) {
          if (f.type === 'photo' || !S.visible(f, a, c) || !S.filled(a[f.id]) || f.id === 'nom') return;
          L.push('• ' + f.label + ' : ' + S.display(f, a));
        });
      });
    });
    if (c.signatureDate) L.push('', 'Fiche signée par le propriétaire le ' + frDate(c.signatureDate) + '.');
    return L.join('\n');
  }
  function shareClient(c) {
    sheet('<h2>Partager la fiche</h2><p>Envoie un résumé texte (WhatsApp, e-mail, notes…). Les codes d\'accès ne sont inclus que si vous le choisissez.</p><div class="btns">' +
      '<button class="btn orange block" data-s="0">' + ic('share-nodes') + ' Partager sans les codes</button>' +
      '<button class="btn line block" data-s="1">' + ic('lock') + ' Partager avec les codes</button>' +
      (!N.isNative ? '<button class="btn ghost block" data-print>' + ic('print') + ' Imprimer / PDF</button>' : '') + '</div>', function (el) {
      $$('[data-s]', el).forEach(function (b) {
        b.onclick = function () {
          closeSheet();
          N.shareText('Fiche ' + fullName(c), clientText(c, b.getAttribute('data-s') === '1')).then(function (r) { if (r === 'copied') toast('Fiche copiée dans le presse-papiers'); }).catch(function () { /* annulé */ });
        };
      });
      var p = $('[data-print]', el); if (p) p.onclick = function () { closeSheet(); setTimeout(function () { window.print(); }, 200); };
    });
  }

  /* =========================================================
     RELANCES (fidélisation)
     ========================================================= */
  function allEvents(after) { return R.compute(DB.clients(), { after: after || 30, before: 3 }); }
  function pendingEvents() { return allEvents(30).filter(function (e) { return !DB.isDone(e.key); }); }
  function updateBadge() {
    var n = pendingEvents().filter(function (e) { return e.dans <= 0; }).length;
    var b = document.getElementById('badge-relances');
    b.hidden = !n; b.textContent = n > 9 ? '9+' : n;
  }
  function relTitle(e) {
    var t = R.TEMPLATES[e.type];
    var an = e.animal ? e.animal.nom : '';
    switch (e.type) {
      case 'anniv': return 'Anniversaire de ' + an + ' (' + e.age + ')';
      case 'adoption': return 'Adoptiversaire de ' + an + ' (' + e.age + ')';
      case 'vaccin': return 'Rappel vaccin de ' + an + ' le ' + e.echeance;
      case 'antiparasite': return 'Anti-puces de ' + an + ' le ' + e.echeance;
      case 'vermifuge': return 'Vermifuge de ' + an + ' le ' + e.echeance;
      case 'fidelite': return e.age + ' avec Mission Poilus';
      case 'merci': return 'Merci + avis après la garde';
      case 'suivi': return 'Suivi après la visite de présentation';
      case 'inactif': return 'Sans nouvelles depuis ' + e.age;
      case 'campagne': return e.titre + ' : message groupé';
      default: return t.label;
    }
  }
  function whenTxt(e) {
    if (e.dans === 0) return 'Aujourd\'hui';
    if (e.dans < 0 && e.type === 'vaccin') return 'Avant le ' + e.echeance; // période de rappel en cours : pas un retard
    if (e.dans < 0) return 'Il y a ' + (-e.dans) + ' j';
    if (e.dans === 1) return 'Demain';
    return 'Dans ' + e.dans + ' j · ' + R.util.fr(e.date);
  }

  function viewRelances() {
    var s = DB.settings();
    var evs = allEvents(30);
    var todo = evs.filter(function (e) { return !DB.isDone(e.key); });
    var done = evs.filter(function (e) { return DB.isDone(e.key); });
    var html = '<header class="top"><img class="logo" src="img/logo.png" alt=""><h1>Relances<small>Pour que vos clients ne vous oublient pas</small></h1>' +
      '<button class="icon-btn" id="ics" aria-label="Ajouter au calendrier">' + ic('calendar-plus') + '</button></header><div class="wrap">' +
      '<div class="seg"><button data-t="todo" class="' + (ui.relTab === 'todo' ? 'on' : '') + '">À faire (' + todo.length + ')</button>' +
      '<button data-t="done" class="' + (ui.relTab === 'done' ? 'on' : '') + '">Faites (' + done.length + ')</button></div>';
    if (s.autoUrl) html += '<div class="banner info">' + ic('cloud-arrow-up') + '<span class="grow small">Envoi automatique activé : les e-mails d\'anniversaire et d\'adoptiversaire partent seuls à 9 h.</span></div>';
    var list = ui.relTab === 'todo' ? todo : done;
    if (!list.length) {
      html += '<div class="empty"><div style="font-size:2.6rem">' + (ui.relTab === 'todo' ? '🐾' : '📭') + '</div><h2>' +
        (ui.relTab === 'todo' ? 'Rien à faire pour le moment' : 'Aucune relance faite') + '</h2><p>' +
        (ui.relTab === 'todo' ? 'Les anniversaires, rappels de vaccins et autres occasions des 30 prochains jours apparaîtront ici. Pensez à renseigner les dates de naissance !' : '') + '</p></div>';
    } else if (ui.relTab === 'todo') {
      var groups = [['Aujourd\'hui et en retard', function (e) { return e.dans <= 0; }], ['Cette semaine', function (e) { return e.dans > 0 && e.dans <= 7; }], ['Plus tard', function (e) { return e.dans > 7; }]];
      groups.forEach(function (g) {
        var items = list.filter(g[1]); if (!items.length) return;
        html += '<div class="section-title">' + g[0] + ' · ' + items.length + '</div>' + items.map(relCard).join('');
      });
    } else {
      html += list.map(relCard).join('');
    }
    html += '</div>';
    $app.innerHTML = html;
    $$('.seg button').forEach(function (b) { b.onclick = function () { ui.relTab = b.getAttribute('data-t'); viewRelances(); }; });
    $('#ics').onclick = exportIcs;
    bindRelances(evs);
  }

  function relCard(e) {
    var t = R.TEMPLATES[e.type];
    var isDone = DB.isDone(e.key);
    var info = DB.doneInfo(e.key);
    var cls = e.dans === 0 || (e.dans < 0 && e.type === 'vaccin') ? ' today' : (e.dans < 0 ? ' late' : '');
    var h = '<div class="rel' + (isDone ? ' done' : '') + '" data-key="' + esc(e.key) + '"><div class="rel-top"><span class="emo">' + t.emoji + '</span><div class="grow"><h3>' + esc(relTitle(e)) + '</h3><p>' +
      (e.client ? esc(fullName(e.client)) : 'Tous les clients ayant accepté les e-mails') + '</p></div><span class="when' + cls + '">' + esc(whenTxt(e)) + '</span></div>';
    if (isDone) {
      return h + '<div class="rel-actions"><span class="muted small grow">Fait le ' + esc(frDate((info.at || '').slice(0, 10))) + ' (' + esc(info.how) + ')</span>' +
        '<button class="btn ghost sm" data-undo>Annuler</button></div></div>';
    }
    if (ui.sent[e.key]) {
      // Retour de l'appli e-mail/SMS : on demande au lieu de supposer que c'est parti
      return h + '<div class="rel-actions"><span class="grow small" style="align-self:center"><b>Message envoyé ?</b></span>' +
        '<button class="btn orange sm" data-sent-yes>' + ic('check') + ' Oui, c\'est fait</button><button class="btn ghost sm" data-sent-no>Pas encore</button></div></div>';
    }
    if (e.groupe) {
      var dests = DB.clients().filter(function (c) { return R.canSend(c, 'email'); });
      return h + '<div class="rel-actions"><button class="btn orange" data-bcc' + (dests.length ? '' : ' disabled') + '>' + ic('envelope') + ' E-mail à ' + dests.length + ' client' + (dests.length > 1 ? 's' : '') + '</button>' +
        '<button class="btn ghost" data-preview>' + ic('eye') + ' Message</button><button class="btn ghost" data-done>' + ic('check') + ' Fait</button></div><div class="preview-msg" hidden></div></div>';
    }
    var c = e.client;
    var mailOk = R.canSend(c, 'email'), smsOk = R.canSend(c, 'sms');
    var auto = DB.settings().autoUrl && !DB.settings().syncError && mailOk && (e.type === 'anniv' || e.type === 'adoption');
    h += '<div class="rel-actions">';
    if (auto) h += '<span class="pill green" style="align-self:center">' + ic('cloud-arrow-up') + ' E-mail auto' + (e.dans > 0 ? '' : ' en cours') + '</span>';
    if (auto && e.dans < 0) h += '<button class="btn orange" data-send="email">' + ic('envelope') + ' Envoyer</button>';
    else if (mailOk) h += '<button class="btn orange" data-send="email">' + ic('envelope') + ' E-mail</button>';
    if (smsOk) h += '<button class="btn" data-send="sms">' + ic('comment-sms') + ' SMS</button><button class="btn" data-send="whatsapp" aria-label="WhatsApp">' + ic('whatsapp') + '</button>';
    if (!mailOk && !smsOk) h += '<a class="btn ghost" href="#/edit/' + encodeURIComponent(c.id) + '">' + ic('pen') + ' ' + (!c.email && !c.tel ? 'Coordonnées manquantes' : (c.consentEmail === 'Non' && c.consentSms !== 'Oui') || (c.consentSms === 'Non' && !c.email) ? 'Pas de consentement' : 'Consentement à recueillir') + '</a>';
    h += '<button class="btn ghost" data-preview aria-label="Voir le message">' + ic('eye') + '</button><button class="btn ghost" data-done aria-label="Marquer comme fait">' + ic('check') + '</button></div>';
    return h + '<div class="preview-msg" hidden></div></div>';
  }

  function bindRelances(evs) {
    var byKey = {}; evs.forEach(function (e) { byKey[e.key] = e; });
    $$('.rel').forEach(function (card) {
      var e = byKey[card.getAttribute('data-key')]; if (!e) return;
      var msg = R.message(e, DB.settings());
      var pv = $('.preview-msg', card);
      var b;
      if ((b = $('[data-preview]', card))) b.onclick = function () { pv.textContent = (msg.sujet ? 'Objet : ' + msg.sujet + '\n\n' : '') + (msg.email || msg.texte); pv.hidden = !pv.hidden; };
      if ((b = $('[data-done]', card))) b.onclick = function () { DB.markDone(e.key, 'manuel'); toast('Marqué comme fait'); viewRelances(); updateBadge(); };
      if ((b = $('[data-sent-yes]', card))) b.onclick = function () { DB.markDone(e.key, ui.sent[e.key]); delete ui.sent[e.key]; toast('Marqué comme fait'); viewRelances(); updateBadge(); };
      if ((b = $('[data-sent-no]', card))) b.onclick = function () { delete ui.sent[e.key]; viewRelances(); };
      if ((b = $('[data-undo]', card))) b.onclick = function () { DB.unmarkDone(e.key); viewRelances(); updateBadge(); };
      if ((b = $('[data-bcc]', card))) b.onclick = function () {
        var dests = DB.clients().filter(function (c) { return R.canSend(c, 'email'); }).map(function (c) { return c.email; });
        N.open('mailto:?bcc=' + dests.map(encodeURIComponent).join(',').replace(/%40/g, '@') + '&subject=' + encodeURIComponent(msg.sujet) + '&body=' + encodeURIComponent(msg.email));
        ui.sent[e.key] = 'e-mail groupé'; setTimeout(viewRelances, 400);
      };
      $$('[data-send]', card).forEach(function (btn) {
        btn.onclick = function () {
          var how = btn.getAttribute('data-send');
          var l = R.links(e.client, msg, N.isIOS);
          if (!l[how]) { toast('Coordonnée manquante'); return; }
          N.open(l[how]);
          ui.sent[e.key] = how === 'email' ? 'e-mail' : how;
          setTimeout(viewRelances, 500);
        };
      });
    });
  }

  function exportIcs() {
    var txt = R.ics(DB.clients());
    N.saveFile('mission-poilus-relances.ics', txt, 'text/calendar').then(function (r) {
      toast(r === 'downloaded' ? 'Fichier calendrier téléchargé : ouvrez-le pour l\'ajouter' : 'Ouvrez-le avec votre agenda');
    }).catch(function () { /* annulé */ });
  }

  /* =========================================================
     RÉGLAGES
     ========================================================= */
  function viewSettings() {
    var s = DB.settings();
    var html = '<header class="top"><img class="logo" src="img/logo.png" alt=""><h1>Réglages<small>Messages, sauvegarde, automatisation</small></h1></header><div class="wrap">';

    html += '<div class="card"><h2>' + ic('envelope') + 'Vos messages</h2><div class="fields">' +
      '<div class="f"><label for="s-sig">Signature des messages</label><textarea id="s-sig" rows="3">' + esc(s.signature || R.DEFAULT_SIGNATURE) + '</textarea></div>' +
      '<div class="f"><label for="s-avis">Lien vers vos avis Google</label><input type="url" id="s-avis" inputmode="url" autocapitalize="off" placeholder="https://g.page/r/…/review" value="' + esc(s.avisUrl || '') + '">' +
      '<div class="hint">Google Business Profile → « Demander des avis » → copier le lien.</div></div></div>' +
      '<div class="section-title" style="margin-left:0">Modèles</div>' +
      Object.keys(R.TEMPLATES).map(function (k) {
        var t = R.TEMPLATES[k], custom = (s.templates || {})[k];
        return '<button class="set-item" style="width:100%;border-left:0;border-right:0;border-top:0;background:none;text-align:left" data-tpl="' + k + '"><span class="ico" style="font-size:1.2rem">' + t.emoji + '</span><span class="grow"><b>' + esc(t.label) + '</b><small>' + (custom ? 'Personnalisé' : 'Modèle par défaut') + '</small></span>' + ic('chevron-right') + '</button>';
      }).join('') + '</div>';

    html += '<div class="card"><h2>' + ic('download') + 'Sauvegarde</h2><p class="muted" style="margin-top:0">Vos fiches sont stockées uniquement sur ce téléphone. Exportez une sauvegarde régulièrement (Drive, e-mail à vous-même…).' +
      '<br>Dernière : <b>' + (s.lastExport ? esc(frDate(s.lastExport.slice(0, 10))) : 'jamais') + '</b></p><div class="btns">' +
      '<button class="btn" id="exp">' + ic('download') + ' Exporter</button><label class="btn line">' + ic('upload') + ' Importer<input type="file" id="imp" accept=".json,application/json" hidden></label></div></div>';

    html += '<div class="card"><h2>' + ic('calendar-plus') + 'Agenda</h2><p class="muted" style="margin-top:0">Ajoute à votre agenda les anniversaires (chaque année) et les rappels de vaccins de tous vos clients.</p>' +
      '<button class="btn ghost block" id="ics2">' + ic('calendar-plus') + ' Exporter vers l\'agenda (.ics)</button></div>';

    if (N.isNative) {
      html += '<div class="card"><h2>' + ic('bell') + 'Notifications</h2><p class="muted" style="margin-top:0">Une notification à 9 h le jour de chaque relance (anniversaire, vaccin…), même sans ouvrir l\'application.</p>' +
        '<button class="btn ghost block" id="notif">' + ic('bell') + ' Activer / mettre à jour les rappels</button></div>';
    }

    html += '<div class="card"><h2>' + ic('cloud-arrow-up') + 'E-mails automatiques (Google)</h2><p class="muted" style="margin-top:0">Optionnel : avec votre compte Gmail, les e-mails d\'anniversaire partent tout seuls à 9 h, même téléphone éteint. Installation unique de 5 minutes.</p>' +
      '<div class="fields"><div class="f"><label for="s-url">Adresse du script (Apps Script)</label><input type="url" id="s-url" inputmode="url" autocapitalize="off" placeholder="https://script.google.com/macros/s/…/exec" value="' + esc(s.autoUrl || '') + '"></div>' +
      '<div class="f"><label for="s-key">Clé secrète (à copier dans le script)</label><div class="row"><input type="text" id="s-key" class="input grow" readonly value="' + esc(s.autoKey || '') + '"><button class="tiny-btn" id="copy-key" aria-label="Copier la clé">' + ic('copy') + '</button></div></div></div>' +
      '<p class="small" id="sync-status" style="margin:10px 0">' + syncStatusTxt() + '</p>' +
      '<div class="btns"><button class="btn ghost" id="sync-now">' + ic('rotate') + ' Synchroniser</button><button class="btn ghost" id="sync-help">' + ic('note-sticky') + ' Mode d\'emploi</button></div></div>';

    html += '<div class="card"><h2>' + ic('house-chimney') + 'Application</h2>' + installBlock() +
      '<div class="set-item"><span class="ico">' + ic('address-card') + '</span><span class="grow"><b>' + DB.clients().length + ' fiche(s)</b><small id="usage">Stockage local</small></span></div>' +
      '<button class="btn danger block sm" id="wipe" style="margin-top:8px">' + ic('trash') + ' Tout effacer sur ce téléphone</button></div>';

    html += '<p class="foot"><img src="img/logo.png" alt="">Fiches clients Mission Poilus · v' + VERSION + (N.isNative ? ' · Android' : '') + '<br>Données stockées uniquement sur cet appareil.</p></div>';
    $app.innerHTML = html;

    if (!s.autoKey) { DB.setSetting('autoKey', DB.uid() + DB.uid()); $('#s-key').value = DB.settings().autoKey; }
    $('#s-sig').onchange = function () { DB.setSetting('signature', this.value.trim()); toast('Signature enregistrée'); };
    $('#s-avis').onchange = function () { DB.setSetting('avisUrl', this.value.trim()); toast('Lien enregistré'); };
    $('#s-url').onchange = function () {
      var v = this.value.trim();
      if (v && !/^https:\/\/script\.google(usercontent)?\.com\//.test(v)) { toast('Adresse inattendue : elle doit commencer par https://script.google.com/'); }
      DB.setSetting('autoUrl', v); if (v) syncAuto(true);
    };
    $('#copy-key').onclick = function () { N.copy(DB.settings().autoKey).then(function () { toast('Clé copiée'); }); };
    $('#sync-now').onclick = function () { syncAuto(true); };
    $('#sync-help').onclick = helpAuto;
    $$('[data-tpl]').forEach(function (b) { b.onclick = function () { editTemplate(b.getAttribute('data-tpl')); }; });
    $('#exp').onclick = exportBackup;
    $('#imp').onchange = function () { if (this.files[0]) importBackup(this.files[0]); this.value = ''; };
    $('#ics2').onclick = exportIcs;
    if ($('#notif')) $('#notif').onclick = function () { scheduleNotifs(true); };
    var ib = $('#install'); if (ib) ib.onclick = function () { ui.installEvt.prompt(); ui.installEvt = null; };
    $('#wipe').onclick = function () {
      confirmSheet('Tout effacer ?', 'Toutes les fiches de ce téléphone seront supprimées. Exportez une sauvegarde avant !', 'J\'ai une sauvegarde, tout effacer', true).then(function (ok) {
        if (!ok) return;
        DB.db.clients = []; DB.db.done = {}; DB.save(true); toast('Données effacées'); viewSettings();
      });
    };
    DB.usage().then(function (u) { if (u && u.usage != null) $('#usage').textContent = 'Utilisé : ' + (u.usage / 1048576).toFixed(1) + ' Mo'; });
  }
  function installBlock() {
    if (N.isNative) return '';
    if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return '<p class="muted small status-ok">✓ Application installée sur l\'écran d\'accueil.</p>';
    if (ui.installEvt) return '<button class="btn orange block" id="install" style="margin-bottom:8px">' + ic('download') + ' Installer l\'application</button>';
    if (N.isIOS) return '<p class="muted small">Pour l\'installer : bouton <b>Partager</b> de Safari → <b>Sur l\'écran d\'accueil</b>.</p>';
    return '<p class="muted small">Pour l\'installer : menu ⋮ du navigateur → <b>Installer l\'application</b> / <b>Ajouter à l\'écran d\'accueil</b>.</p>';
  }

  function editTemplate(k) {
    var s = DB.settings(), t = R.TEMPLATES[k], cur = (s.templates || {})[k] || {};
    sheet('<h2>' + t.emoji + ' ' + esc(t.label) + '</h2><p class="small">Variables : {maitre} {animal} {animaux} {age} {echeance} {produit} {avis} {titre} {signature}</p>' +
      '<div class="fields"><div class="f"><label for="t-s">Objet de l\'e-mail</label><input type="text" id="t-s" value="' + esc(cur.sujet || t.sujet) + '"></div>' +
      '<div class="f"><label for="t-t">Message</label><textarea id="t-t" rows="9">' + esc(cur.texte || t.texte) + '</textarea></div></div>' +
      '<div class="btns" style="margin-top:12px"><button class="btn orange block" id="t-ok">Enregistrer</button><button class="btn ghost block" id="t-reset">Revenir au modèle par défaut</button></div>', function (el) {
      $('#t-ok', el).onclick = function () {
        var tp = Object.assign({}, s.templates || {}); tp[k] = { sujet: $('#t-s', el).value, texte: $('#t-t', el).value };
        DB.setSetting('templates', tp); closeSheet(); viewSettings(); toast('Modèle enregistré');
      };
      $('#t-reset', el).onclick = function () {
        var tp = Object.assign({}, s.templates || {}); delete tp[k];
        DB.setSetting('templates', tp); closeSheet(); viewSettings(); toast('Modèle par défaut rétabli');
      };
    });
  }

  function exportBackup() {
    var name = 'mission-poilus-fiches-' + today() + '.json';
    N.saveFile(name, DB.exportJSON(), 'application/json').then(function (r) {
      DB.setSetting('lastExport', new Date().toISOString());
      toast(r === 'downloaded' ? 'Sauvegarde téléchargée (' + name + ')' : 'Sauvegarde prête');
      if (route().name === 'reglages') viewSettings(); else if (route().name === 'clients') viewList();
    }).catch(function () { /* partage annulé */ });
  }
  function importBackup(file) {
    var fr = new FileReader();
    fr.onload = function () {
      var text = fr.result, n;
      try { var parsed = JSON.parse(text); if (!Array.isArray(parsed.clients)) throw 0; n = parsed.clients.length; } catch (e) { toast('Ce fichier n\'est pas une sauvegarde valide'); return; }
      sheet('<h2>Importer ' + esc(n) + ' fiche(s)</h2><p><b>Fusionner</b> garde vos fiches actuelles et ajoute / met à jour celles du fichier. <b>Remplacer</b> efface tout ce qui est sur ce téléphone.</p><div class="btns">' +
        '<button class="btn orange block" data-m="merge">Fusionner (recommandé)</button><button class="btn danger block" data-m="replace">Remplacer tout</button><button class="btn ghost block" data-m="">Annuler</button></div>', function (el) {
        $$('[data-m]', el).forEach(function (b) {
          b.onclick = function () {
            var m = b.getAttribute('data-m'); closeSheet(); if (!m) return;
            try {
              DB.importJSON(text, m).then(function (count) { toast(count + ' fiche(s) sur ce téléphone'); viewSettings(); scheduleSideEffects(); });
            } catch (e) { toast(e.message); }
          };
        });
      });
    };
    fr.readAsText(file);
  }

  /* ---------------- E-mails automatiques (Google Apps Script) ---------------- */
  function syncStatusTxt() {
    var s = DB.settings();
    if (!s.autoUrl) return '<span class="muted">Non configuré.</span>';
    if (s.syncError) return '<span class="status-ko">✗ ' + esc(s.syncError) + '</span>';
    if (s.lastSync) return '<span class="status-ok">✓ Synchronisé le ' + esc(frDate(s.lastSync.slice(0, 10))) + ' à ' + esc(s.lastSync.slice(11, 16)) + '</span>';
    return '<span class="muted">En attente de synchronisation.</span>';
  }
  function syncPayload() {
    var s = DB.settings();
    return {
      key: s.autoKey, action: 'sync', app: VERSION,
      signature: s.signature || R.DEFAULT_SIGNATURE,
      templates: { anniv: R.message({ type: 'anniv', maitre: '{maitre}', animal: { nom: '{animal}' }, age: '{age}' }, s),
        adoption: R.message({ type: 'adoption', maitre: '{maitre}', animal: { nom: '{animal}' }, age: '{age}' }, s) },
      // Données minimales : jamais de codes d'accès ni d'adresse
      clients: DB.clients().filter(function (c) { return c.email && c.consentEmail === 'Oui'; }).map(function (c) {
        return { id: c.id, nom: c.nom || '', prenom: c.prenom || '', email: c.email, consentDate: c.consentDate || '',
          animaux: (c.animaux || []).filter(function (a) { return a.nom; }).map(function (a) {
            return { id: a.id, nom: a.nom, espece: speciesLabel(a), naissance: a.naissance || '', adoption: a.adoption || '', decede: a.decede === 'Oui' };
          }) };
      })
    };
  }
  var syncTimer = null;
  function syncAuto(manual) {
    var s = DB.settings();
    if (!s.autoUrl) { if (manual) toast('Renseignez d\'abord l\'adresse du script'); return Promise.resolve(); }
    if (!navigator.onLine) { if (manual) toast('Pas de réseau : synchronisation au prochain lancement'); return Promise.resolve(); }
    return fetch(s.autoUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(syncPayload()), redirect: 'follow' })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        if (!res || !res.ok) throw new Error((res && res.error) || 'Réponse inattendue du script');
        (res.sent || []).forEach(function (k) { if (!DB.isDone(k)) DB.markDone(k, 'auto'); });
        s.syncError = ''; s.lastSync = new Date().toISOString(); DB.save();
        if (manual) toast('Synchronisé : ' + (res.count || 0) + ' animal(aux) suivis');
      })
      .catch(function (e) {
        s.syncError = 'Échec : ' + (e.message || 'réseau') + ' (vérifiez l\'adresse et la clé)'; DB.save();
        if (manual) toast(s.syncError, 4000);
      })
      .then(function () { var st = $('#sync-status'); if (st) st.innerHTML = syncStatusTxt(); updateBadge(); });
  }
  function helpAuto() {
    var base = location.href.split('#')[0].replace(/index\.html$/, '');
    var scriptUrl = N.isNative ? 'https://mission-poilus.com/fiches/integrations/relances-auto.gs' : base + 'integrations/relances-auto.gs';
    sheet('<h2>E-mails automatiques : mode d\'emploi</h2><ol class="small" style="padding-left:18px;margin:0 0 14px;line-height:1.6">' +
      '<li>Sur un ordinateur, ouvrez <b>script.google.com</b> avec le compte Gmail de Mission Poilus → <b>Nouveau projet</b>.</li>' +
      '<li>Collez tout le contenu du fichier <b>relances-auto.gs</b> (bouton ci-dessous).</li>' +
      '<li>Ligne <code>CLE_SECRETE</code> : collez la clé affichée dans Réglages.</li>' +
      '<li>Menu ▶ Exécuter la fonction <b>installer</b> (autorisez l\'accès : Gmail + Sheets).</li>' +
      '<li><b>Déployer → Nouveau déploiement → Application Web</b>, « Exécuter en tant que : moi », « Accès : tout le monde ». Copiez l\'URL <b>/exec</b>.</li>' +
      '<li>Collez cette URL dans Réglages → « Adresse du script », puis <b>Synchroniser</b>.</li></ol>' +
      '<p class="small">Le script envoie chaque matin à 9 h les e-mails d\'anniversaire et d\'adoptiversaire aux clients ayant accepté, et tient un registre dans une feuille Google. Aucun code d\'accès ni adresse n\'est envoyé à Google.</p>' +
      '<div class="btns"><button class="btn orange block" id="get-gs">' + ic('copy') + ' Copier le script</button><button class="btn ghost block" id="h-close">Fermer</button></div>', function (el) {
      $('#h-close', el).onclick = closeSheet;
      $('#get-gs', el).onclick = function () {
        fetch(N.isNative ? 'integrations/relances-auto.gs' : scriptUrl).then(function (r) { if (!r.ok) throw 0; return r.text(); })
          .then(function (t) { return N.copy(t.replace("CLE_SECRETE = 'A_REMPLACER'", "CLE_SECRETE = '" + DB.settings().autoKey + "'")); })
          .then(function () { toast('Script copié (clé déjà insérée) : collez-le dans Apps Script', 3500); })
          .catch(function () { toast('Impossible de récupérer le script hors ligne'); });
      };
    });
  }

  /* ---------------- Effets différés après modification ---------------- */
  var fxTimer = null;
  function scheduleSideEffects() {
    clearTimeout(fxTimer);
    fxTimer = setTimeout(function () {
      updateBadge();
      if (DB.settings().autoUrl) syncAuto(false);
      if (N.isNative) scheduleNotifs(false);
    }, 4000);
  }
  function scheduleNotifs(manual) {
    var evs = R.compute(DB.clients(), { after: 45, before: 0 }).filter(function (e) { return !DB.isDone(e.key); }).map(function (e) {
      var t = R.TEMPLATES[e.type];
      e.notifTitle = t.emoji + ' ' + relTitle(e);
      e.notifBody = e.client ? 'Un petit mot pour ' + fullName(e.client) + ' ? Ouvrez Relances.' : 'Message groupé à envoyer à vos clients.';
      e.route = '#/relances';
      return e;
    });
    N.scheduleReminders(evs).then(function (r) {
      if (!manual) return;
      if (r === 'denied') toast('Notifications refusées : autorisez-les dans les réglages Android');
      else if (typeof r === 'number') toast(r + ' rappel(s) programmé(s) à 9 h');
      else toast('Notifications indisponibles');
    });
  }

  /* ---------------- Démarrage ---------------- */
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); ui.installEvt = e; });
  window.addEventListener('hashchange', render);
  DB.on(function (type) {
    if (type !== 'locked') return;
    // Les fiches ont été ouvertes dans un autre onglet : celui-ci se met en pause (rien n'est perdu, tout est enregistré)
    var d = document.createElement('div');
    d.className = 'lock-screen';
    d.innerHTML = '<div class="card"><h2>' + ic('lock') + ' Application ouverte ailleurs</h2><p class="muted">Les fiches sont ouvertes dans un autre onglet ou une autre fenêtre. ' +
      'Celle-ci est en pause pour qu\'aucune modification n\'en écrase une autre. Tout ce que vous aviez saisi est enregistré.</p>' +
      '<button class="btn orange" id="take-over">Continuer ici</button></div>';
    document.body.appendChild(d);
    d.querySelector('#take-over').onclick = function () { location.reload(); };
  });
  DB.on(function (type, err) { if (type === 'error') toast('⚠️ Enregistrement impossible : ' + (err && err.message), 5000); });
  N.onNotificationTap(function (r) { go(r); });
  N.onBackButton(function () {
    if (!$sheet.hidden) { closeSheet(); return; }
    var r = route();
    if (r.name === 'clients') N.exitApp();
    else if (r.name === 'edit') { var b = $('#back'); if (b) b.click(); }
    else history.back();
  });

  DB.init().then(function () {
    // Purge des brouillons vides (app fermée sur un formulaire vierge)
    DB.clients().filter(function (c) { return DB.isEmpty(c); }).forEach(function (c) { DB.remove(c.id); });
    render();
    if (DB.settings().autoUrl) syncAuto(false);
    if (N.isNative) scheduleNotifs(false);
  }).catch(function (e) {
    $app.innerHTML = '<div class="empty"><h2>Erreur de démarrage</h2><p>' + esc(e && e.message) + '</p></div>';
  });

  if ('serviceWorker' in navigator && !N.isNative && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () { /* noop */ }); });
  }

  // Exposé pour les tests automatisés
  window.MP_APP = { render: render, clientText: clientText, syncPayload: syncPayload, version: VERSION };
})();
