/* ================================================================
   Mission Poilus — E-mails automatiques d'anniversaire (Google Apps Script)

   Ce que fait ce script, gratuitement, avec le compte Gmail de Mission Poilus :
   - reçoit de l'application « Fiches clients » la liste MINIMALE des animaux
     (prénom/nom du client, e-mail, nom de l'animal, dates de naissance et
     d'adoption) — uniquement pour les clients ayant accepté les e-mails ;
   - chaque matin vers 9 h, envoie les e-mails « Joyeux anniversaire » et
     « Adoptiversaire » du jour ;
   - tient un registre des envois (feuille Google « Mission Poilus — Relances »)
     pour ne jamais envoyer deux fois le même message.

   INSTALLATION (une seule fois, ~5 min, sur ordinateur) :
   1. script.google.com → Nouveau projet → coller ce fichier en entier.
   2. Remplacer A_REMPLACER ci-dessous par la clé affichée dans
      l'application (Réglages → E-mails automatiques).
   3. Choisir la fonction « installer » puis ▶ Exécuter (accepter les autorisations).
   4. Déployer → Nouveau déploiement → type « Application Web »
      Exécuter en tant que : Moi · Qui a accès : Tout le monde → Déployer.
   5. Copier l'URL qui finit par /exec dans l'application → Synchroniser.
   ================================================================ */

var CLE_SECRETE = 'A_REMPLACER';
var HEURE_ENVOI = 9;
var NOM_EXPEDITEUR = 'Mission Poilus';
var LOGO = 'https://mission-poilus.com/fiches/img/logo.png';
var FUSEAU = 'Europe/Paris';

/* ---------- Installation ---------- */
function installer() {
  var ss = classeur_();
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'envoyerRelances') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('envoyerRelances').timeBased().everyDays(1).atHour(HEURE_ENVOI).inTimezone(FUSEAU).create();
  Logger.log('Installé. Registre : ' + ss.getUrl());
  if (CLE_SECRETE === 'A_REMPLACER') Logger.log('⚠️ Pensez à remplacer CLE_SECRETE par la clé de l\'application.');
}

function classeur_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('SHEET_ID');
  var ss = null;
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; } }
  if (!ss) {
    ss = SpreadsheetApp.create('Mission Poilus — Relances automatiques');
    props.setProperty('SHEET_ID', ss.getId());
    var a = ss.getSheets()[0]; a.setName('Animaux');
    a.appendRow(['clientId', 'Prénom', 'Nom', 'E-mail', 'animalId', 'Animal', 'Espèce', 'Naissance', 'Adoption', 'Décédé', 'Consentement le']);
    a.setFrozenRows(1);
    var e = ss.insertSheet('Envois');
    e.appendRow(['Clé', 'Envoyé le', 'Type', 'Destinataire', 'Animal']);
    e.setFrozenRows(1);
  }
  return ss;
}

/* ---------- API pour l'application ---------- */
function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents);
    if (!cleOk_(data.key)) return json_({ ok: false, error: 'Clé secrète incorrecte' });
    var ss = classeur_();
    var sh = ss.getSheetByName('Animaux');
    var rows = [];
    (data.clients || []).forEach(function (c) {
      (c.animaux || []).forEach(function (a) {
        rows.push([c.id, c.prenom || '', c.nom || '', c.email || '', a.id, a.nom || '', a.espece || '',
          a.naissance || '', a.adoption || '', a.decede ? 'oui' : '', c.consentDate || '']);
      });
    });
    var last = sh.getLastRow();
    if (last > 1) sh.getRange(2, 1, last - 1, 11).clearContent();
    if (rows.length) {
      var rg = sh.getRange(2, 1, rows.length, 11);
      rg.setNumberFormat('@');           // garder les dates en texte AAAA-MM-JJ
      rg.setValues(rows);
    }
    var props = PropertiesService.getScriptProperties();
    if (data.templates) props.setProperty('TEMPLATES', JSON.stringify(data.templates));
    props.setProperty('LAST_SYNC', new Date().toISOString());
    // Fiche ajoutée après l'heure d'envoi : on envoie tout de suite ce qui est dû aujourd'hui
    if (+Utilities.formatDate(new Date(), FUSEAU, 'H') >= HEURE_ENVOI) {
      try { envoyerRelances(); } catch (err) { Logger.log(err); }
    }
    return json_({ ok: true, count: rows.length, sent: envoisRecents_() });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

function doGet(e) {
  if (!cleOk_(e && e.parameter && e.parameter.key)) return json_({ ok: false, error: 'Clé secrète incorrecte' });
  return json_({ ok: true, lastSync: PropertiesService.getScriptProperties().getProperty('LAST_SYNC'), sent: envoisRecents_() });
}

function cleOk_(k) { return CLE_SECRETE !== 'A_REMPLACER' && k === CLE_SECRETE; }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function envoisRecents_() {
  var sh = classeur_().getSheetByName('Envois');
  var n = sh.getLastRow();
  if (n < 2) return [];
  var start = Math.max(2, n - 300);
  return sh.getRange(start, 1, n - start + 1, 1).getValues().map(function (r) { return String(r[0]); });
}

/* ---------- Envoi quotidien ---------- */
function envoyerRelances() {
  var ss = classeur_();
  var animaux = ss.getSheetByName('Animaux').getDataRange().getValues().slice(1);
  var envois = ss.getSheetByName('Envois');
  var deja = {};
  envois.getDataRange().getValues().slice(1).forEach(function (r) { deja[String(r[0])] = true; });
  var tpl = JSON.parse(PropertiesService.getScriptProperties().getProperty('TEMPLATES') || '{}');
  // Aujourd'hui + rattrapage des 2 jours précédents (fiche saisie après 9 h, panne, quota…)
  var jours = [0, 1, 2].map(function (k) { return Utilities.formatDate(new Date(Date.now() - k * 864e5), FUSEAU, 'yyyy-MM-dd'); });
  var erreurs = 0, envoyes = 0;

  animaux.forEach(function (r) {
    var c = { id: r[0], prenom: r[1], nom: r[2], email: r[3] };
    var a = { id: r[4], nom: r[5], naissance: String(r[7]), adoption: String(r[8]), decede: r[9] === 'oui' };
    if (!c.email || !a.nom || a.decede) return;
    [['anniv', a.naissance], ['adoption', a.adoption]].forEach(function (k) {
      var type = k[0], date = k[1];
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !tpl[type]) return;
      jours.forEach(function (jour) {
        var y = +jour.slice(0, 4);
        if (annivCetteAnnee_(date, y) !== jour) return;
        var age = y - +date.slice(0, 4);
        if (age < 1 || age > 40) return;           // date absurde : on n'envoie rien
        var cle = type + '|' + c.id + '|' + a.id + '|' + y;          // même clé que l'application
        if (deja[cle]) return;
        var vars = { maitre: c.prenom || ('M./Mme ' + c.nom), animal: a.nom, age: age + ' an' + (age > 1 ? 's' : '') };
        var sujet = remplir_(tpl[type].sujet, vars);
        var texte = remplir_(tpl[type].email || tpl[type].texte, vars);
        try {
          MailApp.sendEmail({ to: c.email, subject: sujet, body: texte, htmlBody: html_(texte), name: NOM_EXPEDITEUR });
          envois.appendRow([cle, new Date(), type, c.email, a.nom]);
          deja[cle] = true; envoyes++;
        } catch (err) {
          erreurs++;
          Logger.log('Échec envoi ' + cle + ' → ' + c.email + ' : ' + err);   // on continue avec les suivants
        }
      });
    });
  });
  Logger.log(envoyes + ' e-mail(s) envoyé(s), ' + erreurs + ' échec(s). Quota restant : ' + MailApp.getRemainingDailyQuota());
}

/* 29/02 fêté le 28/02 les années non bissextiles */
function annivCetteAnnee_(iso, y) {
  var m = +iso.slice(5, 7), d = +iso.slice(8, 10);
  var bis = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  if (m === 2 && d === 29 && !bis) d = 28;
  return y + '-' + (m < 10 ? '0' : '') + m + '-' + (d < 10 ? '0' : '') + d;
}
function remplir_(s, v) { return String(s || '').replace(/\{(\w+)\}/g, function (m, k) { return v[k] != null ? v[k] : m; }); }
function echap_(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function html_(texte) {
  return '<div style="font-family:Poppins,Arial,sans-serif;background:#FDFAF4;padding:24px">' +
    '<div style="max-width:520px;margin:auto;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 4px 14px rgba(35,43,69,.08)">' +
    '<div style="background:#232B45;padding:18px;text-align:center"><img src="' + LOGO + '" alt="Mission Poilus" width="90" style="background:#fff;border-radius:12px;padding:6px"></div>' +
    '<div style="padding:22px;color:#2d2d2d;font-size:15px;line-height:1.6">' + echap_(texte).replace(/\n/g, '<br>') + '</div>' +
    '<div style="background:#F28C28;height:6px"></div></div></div>';
}

/* Test manuel : envoie l'e-mail d'anniversaire de démonstration à vous-même */
function testerEnvoi() {
  var tpl = JSON.parse(PropertiesService.getScriptProperties().getProperty('TEMPLATES') || '{}');
  if (!tpl.anniv) throw new Error('Synchronisez d\'abord depuis l\'application.');
  var v = { maitre: 'Anne', animal: 'Kim', age: '15 ans' };
  MailApp.sendEmail({ to: Session.getActiveUser().getEmail(), subject: '[TEST] ' + remplir_(tpl.anniv.sujet, v),
    body: remplir_(tpl.anniv.email, v), htmlBody: html_(remplir_(tpl.anniv.email, v)), name: NOM_EXPEDITEUR });
}
