/* ============================================================
   Mission Poilus — Fiches clients · PONT NATIF
   Dans l'application Android (Capacitor) : partage de fichiers et
   notifications locales (anniversaires…). Dans le navigateur / PWA :
   replis web (téléchargement, Web Share).
   ============================================================ */
(function (global) {
  'use strict';
  var Cap = global.Capacitor;
  var isNative = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
  var ua = navigator.userAgent || '';
  var isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var isAndroid = /Android/i.test(ua);

  function plugin(name) {
    if (!isNative) return null;
    var Cap = global.Capacitor;
    try {
      if (Cap.Plugins && Cap.Plugins[name]) return Cap.Plugins[name];
      if (Cap.registerPlugin) return Cap.registerPlugin(name);
    } catch (e) { /* noop */ }
    return null;
  }

  function utf8ToB64(text) {
    var bytes = new TextEncoder().encode(text), bin = '';
    for (var i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }

  /* Enregistrer / partager un fichier texte */
  function saveFile(name, text, mime) {
    var FS = plugin('Filesystem'), Share = plugin('Share');
    if (FS && Share) {
      return FS.writeFile({ path: name, data: utf8ToB64(text), directory: 'CACHE' }).then(function (r) {
        return Share.share({ title: name, files: [r.uri], dialogTitle: 'Enregistrer ou envoyer ' + name });
      }).then(function () { return 'shared'; });
    }
    var blob = new Blob([text], { type: mime || 'application/octet-stream' });
    var file = null;
    try { file = new File([blob], name, { type: mime }); } catch (e) { /* vieux navigateurs */ }
    if (file && navigator.canShare && navigator.canShare({ files: [file] }) && (isIOS || isAndroid)) {
      return navigator.share({ files: [file], title: name }).then(function () { return 'shared'; });
    }
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1500);
    return Promise.resolve('downloaded');
  }

  /* Partager un texte (fiche résumée) */
  function shareText(title, text) {
    var Share = plugin('Share');
    if (Share) return Share.share({ title: title, text: text, dialogTitle: title }).then(function () { return 'shared'; });
    if (navigator.share) return navigator.share({ title: title, text: text }).then(function () { return 'shared'; });
    return copy(text).then(function () { return 'copied'; });
  }

  function copy(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text).catch(fallback);
    return fallback();
    function fallback() {
      var t = document.createElement('textarea'); t.value = text; t.setAttribute('readonly', '');
      t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select();
      try { document.execCommand('copy'); } catch (e) { /* noop */ }
      t.remove(); return Promise.resolve();
    }
  }

  /* Ouvrir un lien externe (tel:, sms:, mailto:, WhatsApp, Maps) */
  function open(url) {
    if (isNative || /^(tel|sms|mailto):/.test(url)) { global.location.href = url; return; }
    global.open(url, '_blank', 'noopener');
  }

  /* Notifications locales : 9h le jour de chaque relance (application native uniquement) */
  function hash(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h) % 2000000000; }
  function scheduleReminders(events) {
    var LN = plugin('LocalNotifications');
    if (!LN) return Promise.resolve('unsupported');
    return LN.checkPermissions().then(function (p) {
      if (p.display === 'granted') return p;
      return LN.requestPermissions();
    }).then(function (p) {
      if (p.display !== 'granted') return 'denied';
      return LN.getPending().then(function (pend) {
        var mine = (pend.notifications || []).filter(function (n) { return n.extra && n.extra.mp; });
        return mine.length ? LN.cancel({ notifications: mine.map(function (n) { return { id: n.id }; }) }) : null;
      }).then(function () {
        var now = Date.now();
        var list = events.map(function (ev) {
          var at = new Date(ev.date.getFullYear(), ev.date.getMonth(), ev.date.getDate(), 9, 0, 0);
          if (at.getTime() <= now) return null;
          return { id: hash(ev.key), title: ev.notifTitle, body: ev.notifBody, schedule: { at: at, allowWhileIdle: true }, isExactNotification: false,
            extra: { mp: 1, route: ev.route } };
        }).filter(Boolean).slice(0, 60);
        return list.length ? LN.schedule({ notifications: list }).then(function () { return list.length; }) : 0;
      });
    }).catch(function () { return 'error'; });
  }
  function onNotificationTap(fn) {
    var LN = plugin('LocalNotifications');
    if (!LN || !LN.addListener) return;
    try {
      LN.addListener('localNotificationActionPerformed', function (a) {
        var r = a && a.notification && a.notification.extra && a.notification.extra.route;
        if (r) fn(r);
      });
    } catch (e) { /* noop */ }
  }
  function onBackButton(fn) {
    var App = plugin('App');
    if (!App || !App.addListener) return;
    try { App.addListener('backButton', fn); } catch (e) { /* noop */ }
  }
  function exitApp() { var App = plugin('App'); if (App && App.exitApp) App.exitApp(); }

  global.MP_NATIVE = {
    isNative: isNative, isIOS: isIOS, isAndroid: isAndroid,
    saveFile: saveFile, shareText: shareText, copy: copy, open: open,
    scheduleReminders: scheduleReminders, onNotificationTap: onNotificationTap,
    onBackButton: onBackButton, exitApp: exitApp
  };
})(window);
