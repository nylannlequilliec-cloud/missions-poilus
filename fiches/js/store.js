/* ============================================================
   Mission Poilus — Fiches clients · STOCKAGE LOCAL
   Tout reste sur le téléphone :
   - IndexedDB = stockage principal (photos comprises)
   - localStorage = miroir de secours SANS photos (+ état précédent)
   Données gardées en mémoire → lectures synchrones, écritures différées.
   ============================================================ */
(function (global) {
  'use strict';
  var KEY = 'mp-fiches-v1';
  var BAK = 'mp-fiches-v1-bak';
  var IDB_NAME = 'mission-poilus-fiches';
  var listeners = [];
  var db = null;
  var idb = null;
  var timer = null;

  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function todayISO(d) {
    d = d || new Date();
    var m = d.getMonth() + 1, j = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (j < 10 ? '0' : '') + j;
  }
  function empty() { return { version: 1, clients: [], done: {}, settings: {}, savedAt: null }; }
  function valid(d) {
    if (!d || typeof d !== 'object' || !Array.isArray(d.clients)) return null;
    var obj = function (x) { return !!x && typeof x === 'object' && !Array.isArray(x); };
    if (!obj(d.done)) d.done = {};
    if (!obj(d.settings)) d.settings = {};
    d.clients = d.clients.filter(obj);
    d.clients.forEach(function (c) {
      if (typeof c.id !== 'string' || !c.id) c.id = uid();
      c.animaux = Array.isArray(c.animaux) ? c.animaux.filter(obj) : [];
      c.animaux.forEach(function (a) { if (typeof a.id !== 'string' || !a.id) a.id = uid(); });
      c.visites = Array.isArray(c.visites) ? c.visites.filter(obj) : [];
    });
    return d;
  }
  function parse(raw) { try { return valid(JSON.parse(raw)); } catch (e) { return null; } }
  function notify(type, payload) { listeners.forEach(function (fn) { try { fn(type, payload); } catch (e) { /* noop */ } }); }

  /* ---------- IndexedDB minimal ---------- */
  function idbOpen() {
    return new Promise(function (res) {
      if (!global.indexedDB) return res(null);
      try {
        var rq = indexedDB.open(IDB_NAME, 1);
        rq.onupgradeneeded = function () { rq.result.createObjectStore('kv'); };
        rq.onsuccess = function () { res(rq.result); };
        rq.onerror = function () { res(null); };
        rq.onblocked = function () { res(null); };
      } catch (e) { res(null); }
    });
  }
  function idbGet(k) {
    return new Promise(function (res) {
      if (!idb) return res(null);
      try {
        var rq = idb.transaction('kv', 'readonly').objectStore('kv').get(k);
        rq.onsuccess = function () { res(rq.result || null); };
        rq.onerror = function () { res(null); };
      } catch (e) { res(null); }
    });
  }
  function idbPut(k, v) {
    return new Promise(function (res) {
      if (!idb) return res(false);
      try {
        var tx = idb.transaction('kv', 'readwrite');
        tx.objectStore('kv').put(v, k);
        tx.oncomplete = function () { res(true); };
        tx.onerror = tx.onabort = function () { res(false); };
      } catch (e) { res(false); }
    });
  }

  /* Copie sans photos ni signature (pour le miroir localStorage) */
  function light(d) {
    return JSON.stringify(d, function (k, v) {
      if ((k === 'photo' || k === 'signature') && typeof v === 'string' && v.indexOf('data:') === 0) return 'idb'; // contenu dans IndexedDB
      return v;
    });
  }
  /* Remet les photos (marqueur 'idb') depuis une autre copie.
     keep = true : laisse le marqueur si la photo n'est pas trouvée (une autre source suivra). */
  function mergePhotos(target, source, keep) {
    var byId = {};
    ((source && source.clients) || []).forEach(function (c) { if (c) byId[c.id] = c; });
    var pick = function (v) { return typeof v === 'string' && v.indexOf('data:') === 0 ? v : null; };
    target.clients.forEach(function (c) {
      var s = byId[c.id] || {};
      if (c.signature === 'idb') c.signature = pick(s.signature) || (keep ? 'idb' : '');
      var am = {}; (s.animaux || []).forEach(function (a) { if (a) am[a.id] = a; });
      c.animaux.forEach(function (a) { if (a.photo === 'idb') a.photo = pick(am[a.id] && am[a.id].photo) || (keep ? 'idb' : ''); });
    });
    return target;
  }

  function hasMarkers(d) {
    return d.clients.some(function (c) { return c.signature === 'idb' || c.animaux.some(function (a) { return a.photo === 'idb'; }); });
  }

  function init() {
    announce();
    return idbOpen().then(function (h) {
      idb = h;
      return idbGet('db');
    }).then(function (fromIdb) {
      fromIdb = valid(fromIdb);
      var fromLs = parse(localStorage.getItem(KEY)) || parse(localStorage.getItem(BAK));
      if (fromIdb && fromLs && (fromLs.savedAt || '') > (fromIdb.savedAt || '')) db = mergePhotos(fromLs, fromIdb);
      else db = fromIdb ? mergePhotos(fromIdb, null) : (fromLs ? mergePhotos(fromLs, null) : empty());
      if (navigator.storage && navigator.storage.persist) { try { navigator.storage.persist(); } catch (e) { /* noop */ } }
      return db;
    });
  }

  function writeNow() {
    clearTimeout(timer); timer = null;
    if (locked) return Promise.resolve(false); // onglet en pause : n'écrase jamais l'onglet actif
    db.savedAt = new Date().toISOString();
    var ok = true;
    try {
      var prev = localStorage.getItem(KEY);
      var raw = light(db);
      if (prev && prev !== raw) { try { localStorage.setItem(BAK, prev); } catch (e) { localStorage.removeItem(BAK); } }
      localStorage.setItem(KEY, raw);
    } catch (e) { ok = false; }
    // Photo encore « en attente » (marqueur) : on la reprend dans l'IDB avant d'écrire, pour ne jamais l'écraser
    var p = (hasMarkers(db) ? idbGet('db').then(function (cur) { mergePhotos(db, valid(cur), true); }) : Promise.resolve())
      .then(function () { return idbPut('db', JSON.parse(JSON.stringify(db))); }).then(function (r) {
      if (!r && !ok) notify('error', new Error('Stockage plein ou indisponible'));
      notify('save');
      return r || ok;
    });
    return p;
  }
  function save(immediate) {
    if (locked) return Promise.resolve(false);
    if (immediate) return writeNow();
    clearTimeout(timer);
    timer = setTimeout(writeNow, 250);
    return Promise.resolve(true);
  }
  /* Un seul onglet actif à la fois (navigateur uniquement ; l'APK n'a qu'une fenêtre).
     Le dernier ouvert prend la main : l'ancien enregistre ce qu'il a en attente puis se met en pause.
     Plus simple et plus sûr qu'une fusion : aucune modification ne peut en écraser une autre. */
  var tabId = uid(), locked = false, chan = null;
  function onTabMsg(m) {
    if (!m || m.type !== 'hello' || m.id === tabId || locked || !db) return;
    if (timer) writeNow();
    locked = true;
    notify('locked');
  }
  function announce() {
    var m = { type: 'hello', id: tabId, at: Date.now() };
    try { if (global.BroadcastChannel) { chan = chan || new BroadcastChannel('mp-fiches'); chan.onmessage = function (e) { onTabMsg(e.data); }; chan.postMessage(m); return; } } catch (e) { /* noop */ }
    try { localStorage.setItem('mp-fiches-tab', JSON.stringify(m)); } catch (e) { /* noop */ }
  }
  // Page restaurée par le bouton « précédent » du navigateur : elle a pu manquer l'annonce d'un autre onglet
  global.addEventListener && global.addEventListener('pageshow', function (e) { if (e.persisted) location.reload(); });
  global.addEventListener && global.addEventListener('storage', function (e) {
    if (e.key === 'mp-fiches-tab' && e.newValue) { try { onTabMsg(JSON.parse(e.newValue)); } catch (x) { /* noop */ } }
  });

  // Ne jamais perdre la dernière frappe
  global.addEventListener && global.addEventListener('pagehide', function () { if (timer) writeNow(); });
  document.addEventListener && document.addEventListener('visibilitychange', function () { if (document.hidden && timer) writeNow(); });

  var api = {
    init: init, uid: uid, todayISO: todayISO,
    get db() { return db; },
    get locked() { return locked; },
    on: function (fn) { listeners.push(fn); },
    save: save, flush: function () { return timer ? writeNow() : Promise.resolve(true); },

    clients: function () { return db.clients; },
    get: function (id) { return db.clients.filter(function (c) { return c.id === id; })[0] || null; },
    create: function () {
      var now = new Date().toISOString();
      var c = { id: uid(), createdAt: now, updatedAt: now, animaux: [{ id: uid() }], visites: [] };
      db.clients.unshift(c);
      return c;
    },
    touch: function (c) { c.updatedAt = new Date().toISOString(); return save(); },
    remove: function (id) { db.clients = db.clients.filter(function (c) { return c.id !== id; }); return save(true); },
    isEmpty: function (c) {
      var ignore = ['id', 'createdAt', 'updatedAt', 'animaux', 'visites', 'dateVisite'];
      var keys = Object.keys(c).filter(function (k) { return ignore.indexOf(k) < 0 && c[k] !== '' && c[k] != null && !(Array.isArray(c[k]) && !c[k].length); });
      var animalFilled = (c.animaux || []).some(function (a) {
        return Object.keys(a).some(function (k) { return k !== 'id' && a[k] !== '' && a[k] != null && !(Array.isArray(a[k]) && !a[k].length); });
      });
      return !keys.length && !animalFilled && !(c.visites || []).length;
    },

    settings: function () { return db.settings; },
    setSetting: function (k, v) { db.settings[k] = v; return save(); },

    isDone: function (key) { return !!db.done[key]; },
    doneInfo: function (key) { return db.done[key] || null; },
    markDone: function (key, how) { db.done[key] = { at: new Date().toISOString(), how: how || 'manuel' }; return save(); },
    unmarkDone: function (key) { delete db.done[key]; return save(); },

    exportJSON: function () {
      return JSON.stringify(Object.assign({ app: 'mission-poilus-fiches', exportedAt: new Date().toISOString() }, db), function (k, v) { return k === '_pre' ? undefined : v; });
    },
    importJSON: function (text, mode) {
      var d = parse(text);
      if (d) d.clients = d.clients.filter(function (c) { return c && typeof c === 'object' && typeof c.id === 'string'; });
      if (!d || !d.clients.length) throw new Error('Ce fichier n\'est pas une sauvegarde Mission Poilus valide.');
      delete d.app; delete d.exportedAt;
      if (mode === 'merge') {
        var byId = {};
        db.clients.forEach(function (c) { byId[c.id] = c; });
        d.clients.forEach(function (c) {
          var cur = byId[c.id];
          if (!cur) db.clients.push(c);
          else if ((c.updatedAt || '') > (cur.updatedAt || '')) db.clients[db.clients.indexOf(cur)] = c;
        });
        Object.keys(d.done).forEach(function (k) { if (!db.done[k]) db.done[k] = d.done[k]; });
      } else {
        db = d;
      }
      return writeNow().then(function () { return db.clients.length; });
    },
    usage: function () {
      if (navigator.storage && navigator.storage.estimate) return navigator.storage.estimate();
      return Promise.resolve(null);
    }
  };

  global.MP_STORE = api;
})(window);
