/* ============================================================
   Mission Poilus — Fiches clients · RELANCES DE FIDÉLISATION
   Calcule, à partir des fiches, les occasions de reprendre contact :
   anniversaire de l'animal, « adoptiversaire », rappel vaccin,
   antiparasitaire, 1 an avec Mission Poilus, merci + avis après une
   garde, client sans nouvelles depuis 6 mois.
   Fonctions pures (testables sous Node).
   ============================================================ */
(function (global) {
  'use strict';

  var DAY = 86400000;
  /* Une valeur saisie puis masquée (ex. vaccin d'un « chien » devenu poisson) ne génère pas de relance */
  function applies(a, rule) {
    var S = global.MP_SCHEMA;
    return !(S && S.is && S.is[rule]) || !!S.is[rule](a);
  }

  function parseISO(s) {
    if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
    var p = s.split('-');
    if (+p[0] < 1900) return null;
    var d = new Date(+p[0], +p[1] - 1, +p[2]);
    // refuse les dates impossibles (31 février…) que Date « corrige » toute seule
    return isNaN(d) || d.getMonth() !== +p[1] - 1 || d.getDate() !== +p[2] ? null : d;
  }
  function iso(d) {
    var m = d.getMonth() + 1, j = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (j < 10 ? '0' : '') + j;
  }
  function midnight(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  /* Ajout de jours calendaires (robuste aux changements d'heure) */
  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function daysBetween(a, b) { return Math.round((midnight(b) - midnight(a)) / DAY); }
  function addMonths(d, n) {
    var r = new Date(d.getFullYear(), d.getMonth() + n, d.getDate());
    if (r.getDate() !== d.getDate()) r = new Date(r.getFullYear(), r.getMonth(), 0); // 31 → fin de mois
    return r;
  }
  /* Date anniversaire dans l'année y (29/02 → 28/02 les années non bissextiles) */
  function annivIn(date, y) {
    var r = new Date(y, date.getMonth(), date.getDate());
    if (r.getMonth() !== date.getMonth()) r = new Date(y, date.getMonth() + 1, 0);
    return r;
  }
  /* Prochaine (ou récente) occurrence annuelle autour d'aujourd'hui */
  function nearestAnniv(date, today, before) {
    var y = today.getFullYear();
    var cands = [annivIn(date, y - 1), annivIn(date, y), annivIn(date, y + 1)];
    for (var i = 0; i < cands.length; i++) {
      var dd = daysBetween(today, cands[i]);
      if (dd >= -before) return cands[i];
    }
    return cands[2];
  }
  function plural(n, s) { return n + ' ' + s + (n > 1 ? 's' : ''); }
  var CAMPAGNES = [
    { id: 'hiver', m: 1, j: 5, titre: 'Vacances d\'hiver' },
    { id: 'printemps', m: 3, j: 1, titre: 'Vacances de printemps' },
    { id: 'ete', m: 5, j: 15, titre: 'Vacances d\'été' },
    { id: 'toussaint', m: 9, j: 5, titre: 'Vacances de la Toussaint' },
    { id: 'noel', m: 11, j: 5, titre: 'Vacances de Noël' }
  ];
  var FREQ_MONTHS = { 'Tous les mois': 1, 'Tous les 3 mois': 3, 'Tous les 6 mois': 6 };

  function maitreNom(c) {
    if (c.prenom) return c.prenom;
    return c.nom ? ('M./Mme ' + c.nom) : '';
  }
  function lastContact(c) {
    var dates = [c.dateVisite].concat((c.visites || []).map(function (v) { return v.date; })).filter(Boolean).sort();
    return dates.length ? dates[dates.length - 1] : null;
  }

  /* -------- Modèles de messages (modifiables dans Réglages) -------- */
  var TEMPLATES = {
    anniv: {
      label: 'Anniversaire', emoji: '🎂',
      sujet: 'Joyeux anniversaire {animal} ! 🎂',
      texte: 'Bonjour {maitre},\n\nAujourd\'hui c\'est un grand jour : {animal} fête ses {age} ! 🎉\n' +
        'Toute l\'équipe de Mission Poilus lui souhaite un très joyeux anniversaire, plein de câlins et de friandises.\n\n' +
        'Faites-lui un gros bisou de notre part !\n\n{signature}'
    },
    adoption: {
      label: 'Adoptiversaire', emoji: '🏡',
      sujet: 'Déjà {age} que {animal} a trouvé sa famille 🏡',
      texte: 'Bonjour {maitre},\n\nIl y a {age}, {animal} rejoignait votre foyer. Merci de lui avoir offert une si belle seconde chance !\n' +
        'Nous sommes ravis de faire un peu partie de son histoire.\n\n{signature}'
    },
    vaccin: {
      label: 'Rappel vaccin', emoji: '💉',
      sujet: 'Petit rappel : le vaccin de {animal}',
      texte: 'Bonjour {maitre},\n\nLe rappel de vaccin de {animal} arrive bientôt (vers le {echeance}).\n' +
        'Pensez à prendre rendez-vous chez le vétérinaire. Pas le temps de l\'y emmener ? Notre taxi animalier s\'en occupe 🚗🐾\n\n{signature}'
    },
    antiparasite: {
      label: 'Anti-puces', emoji: '🪲',
      sujet: 'Anti-puces : c\'est bientôt le moment pour {animal}',
      texte: 'Bonjour {maitre},\n\nPetit rappel amical : le traitement antiparasitaire de {animal} ({produit}) est à renouveler vers le {echeance}.\n\n{signature}'
    },
    vermifuge: {
      label: 'Vermifuge', emoji: '🪱',
      sujet: 'Vermifuge : c\'est bientôt le moment pour {animal}',
      texte: 'Bonjour {maitre},\n\nPetit rappel amical : le vermifuge de {animal} ({produit}) est à renouveler vers le {echeance}.\n\n{signature}'
    },
    suivi: {
      label: 'Suivi après visite', emoji: '📋',
      sujet: 'Suite à notre rencontre avec {animaux}',
      texte: 'Bonjour {maitre},\n\nC\'était un plaisir de rencontrer {animaux} ! Sa fiche est prête : il ne reste plus qu\'à fixer les dates de garde.\nUne question, une date à bloquer ? Répondez simplement à ce message.\n\n{signature}'
    },
    fidelite: {
      label: 'Anniversaire client', emoji: '💛',
      sujet: 'Déjà {age} ensemble ! 💛',
      texte: 'Bonjour {maitre},\n\nCela fait {age} que vous nous confiez {animaux}. Merci pour votre confiance, c\'est un vrai bonheur de s\'occuper de vos compagnons.\n\n{signature}'
    },
    merci: {
      label: 'Merci + avis', emoji: '⭐',
      sujet: 'Merci de nous avoir confié {animaux} !',
      texte: 'Bonjour {maitre},\n\nMerci pour votre confiance ! {animaux} a été adorable.\n' +
        'Si vous avez 1 minute, votre avis nous aide énormément à nous faire connaître : {avis}\n\nÀ très bientôt,\n{signature}'
    },
    inactif: {
      label: 'Prendre des nouvelles', emoji: '👋',
      sujet: 'Des nouvelles de {animaux} ?',
      texte: 'Bonjour {maitre},\n\nCela fait un moment ! Comment va {animaux} ?\n' +
        'Pour vos prochaines vacances ou un rendez-vous véto, Mission Poilus est toujours là : visites, promenades, taxi animalier.\n\n{signature}'
    },
    campagne: {
      label: 'Message groupé', emoji: '📣',
      sujet: '{titre} : réservez la garde de vos compagnons 🐾',
      texte: 'Bonjour,\n\nLes vacances approchent ! Les places pour les visites et promenades partent vite : réservez dès maintenant votre garde avec Mission Poilus.\n\n{signature}'
    }
  };

  var DEFAULT_SIGNATURE = 'Mission Poilus 🐾\n06 80 99 99 96 · mission-poilus.com';
  var STOP_EMAIL = '\n\n—\nVous ne souhaitez plus recevoir nos messages ? Répondez simplement « STOP ».';
  var STOP_SMS = '\nSTOP pour ne plus recevoir de messages.';

  /* Consentement requis selon le canal (RGPD / art. L34-5 CPCE) */
  function canSend(c, canal) {
    if (!c) return false;
    if (canal === 'email') return c.consentEmail === 'Oui' && !!c.email;
    return c.consentSms === 'Oui' && !!c.tel;
  }

  function fill(tpl, vars) {
    return String(tpl || '').replace(/\{(\w+)\}/g, function (m, k) { return vars[k] != null ? vars[k] : ''; });
  }

  /* -------- Calcul des relances --------
     opts : { today: Date, before: 3 (jours de retard tolérés), after: 14 (jours à l'avance) } */
  function compute(clients, opts) {
    opts = opts || {};
    var today = midnight(opts.today || new Date());
    var before = opts.before != null ? opts.before : 3;
    var after = opts.after != null ? opts.after : 14;
    var out = [];

    function push(ev) {
      ev.dans = daysBetween(today, ev.date);
      if (ev.dans < -before || ev.dans > after) return;
      ev.dateISO = iso(ev.date);
      out.push(ev);
    }

    (clients || []).forEach(function (c) {
      var animaux = (c.animaux || []).filter(function (a) { return a.nom; });
      var nomsAnimaux = animaux.map(function (a) { return a.nom; });
      var animauxTxt = nomsAnimaux.length > 1 ? nomsAnimaux.slice(0, -1).join(', ') + ' et ' + nomsAnimaux[nomsAnimaux.length - 1] : (nomsAnimaux[0] || 'votre compagnon');
      var base = { client: c, maitre: maitreNom(c), animaux: animauxTxt };

      animaux.forEach(function (a) {
        if (a.decede === 'Oui' || a.decede === true) return;
        var n = parseISO(a.naissance);
        if (n) {
          var d = nearestAnniv(n, today, before);
          var age = d.getFullYear() - n.getFullYear();
          if (age >= 1 && age <= 40) push(Object.assign({ type: 'anniv', animal: a, date: d, age: plural(age, 'an'),
            key: 'anniv|' + c.id + '|' + a.id + '|' + d.getFullYear() }, base));
        }
        var ad = parseISO(a.adoption);
        if (ad) {
          var d2 = nearestAnniv(ad, today, before);
          var age2 = d2.getFullYear() - ad.getFullYear();
          if (age2 >= 1 && age2 <= 40) push(Object.assign({ type: 'adoption', animal: a, date: d2, age: plural(age2, 'an'),
            key: 'adoption|' + c.id + '|' + a.id + '|' + d2.getFullYear() }, base));
        }
        var v = applies(a, 'hasVaccin') && parseISO(a.vaccinDate), vr = applies(a, 'hasVaccin') && parseISO(a.vaccinRappel);
        if (v || vr) {
          var due = vr || addMonths(v, 12);
          // rappel 30 j avant l'échéance (le temps de prendre RDV), affiché jusqu'à l'échéance
          var remind = addDays(due, -30);
          var ev = Object.assign({ type: 'vaccin', animal: a, date: remind, echeance: fr(due),
            key: 'vaccin|' + c.id + '|' + a.id + '|' + iso(due) }, base);
          ev.dans = daysBetween(today, remind);
          if (ev.dans <= after && daysBetween(today, due) >= -before) { ev.dateISO = iso(remind); out.push(ev); }
        }
        [['antiparasite', 'antiparasite', 'anti-puces'], ['vermifuge', 'vermifuge', 'vermifuge']].forEach(function (k) {
          var p = applies(a, 'hasAntipara') && parseISO(a[k[1] + 'Date']);
          var m = FREQ_MONTHS[a[k[1] + 'Freq']];
          if (!p || !m) return;
          var due2 = addMonths(p, m), guard = 0;
          while (daysBetween(today, due2) < -before && guard++ < 200) due2 = addMonths(due2, m); // traitements suivants
          push(Object.assign({ type: k[0], animal: a, date: due2, echeance: fr(due2), produit: a[k[1]] || k[2],
            key: k[0] + '|' + c.id + '|' + a.id + '|' + iso(due2) }, base));
        });
      });

      var first = parseISO(c.dateVisite);
      if (first && animaux.length) {
        var d3 = nearestAnniv(first, today, before);
        var age3 = d3.getFullYear() - first.getFullYear();
        if (age3 >= 1) push(Object.assign({ type: 'fidelite', date: d3, age: plural(age3, 'an'),
          key: 'fidelite|' + c.id + '|' + d3.getFullYear() }, base));
      }

      var visites = (c.visites || []).filter(function (x) { return x.fin || x.date; });
      if (visites.length) {
        var last = visites.map(function (x) { return x.fin || x.date; }).sort().pop();
        var dl = parseISO(last);
        if (dl) {
          var dd = daysBetween(dl, today);
          if (dd >= 0 && dd <= 7) out.push(Object.assign({ type: 'merci', date: dl, dateISO: iso(dl), dans: -dd,
            key: 'merci|' + c.id + '|' + iso(dl) }, base));
        }
      }

      // Prospect : visite de présentation sans garde enregistrée → relance J+7 puis J+30
      if (first && !visites.length && animaux.length) {
        [7, 30].forEach(function (j) {
          var d4 = addDays(first, j);
          push(Object.assign({ type: 'suivi', date: d4, key: 'suivi|' + c.id + '|' + j }, base));
        });
      }

      // Sans nouvelles depuis 6 mois, puis 12 mois (puis on arrête)
      var lcs = lastContact(c), lc = parseISO(lcs);
      if (lc && animaux.length) {
        var since = daysBetween(lc, today);
        var palier = since >= 365 ? 12 : (since >= 180 ? 6 : 0);
        if (palier && since < 730) {
          out.push(Object.assign({ type: 'inactif', date: today, dateISO: iso(today), dans: 0, depuis: since,
            age: palier + ' mois', key: 'inactif|' + c.id + '|' + lcs + '|' + palier }, base));
        }
      }
    });

    // Campagnes groupées ~6 semaines avant les vacances scolaires (zone B, dates approximatives)
    if (opts.campagnes !== false) {
      CAMPAGNES.forEach(function (cp) {
        var y = today.getFullYear();
        [y, y + 1].forEach(function (yy) {
          var d5 = new Date(yy, cp.m - 1, cp.j);
          push({ type: 'campagne', date: d5, titre: cp.titre, key: 'campagne|' + cp.id + '|' + yy, groupe: true });
        });
      });
    }

    out.sort(function (x, y) { return x.dans - y.dans; });
    return out;
  }

  function fr(d) {
    var m = d.getMonth() + 1, j = d.getDate();
    return (j < 10 ? '0' : '') + j + '/' + (m < 10 ? '0' : '') + m + '/' + d.getFullYear();
  }

  /* Message prêt à envoyer pour une relance */
  function message(ev, settings) {
    settings = settings || {};
    var tpls = settings.templates || {};
    var t = TEMPLATES[ev.type];
    var custom = tpls[ev.type] || {};
    var vars = {
      maitre: ev.maitre || '', animal: ev.animal ? ev.animal.nom : '', animaux: ev.animaux || '',
      age: ev.age || '', titre: ev.titre || 'Vacances', echeance: ev.echeance || '', produit: ev.produit || '',
      avis: settings.avisUrl || 'https://g.page/r/mission-poilus/review',
      signature: settings.signature || DEFAULT_SIGNATURE
    };
    var texte = fill(custom.texte || t.texte, vars);
    return { sujet: fill(custom.sujet || t.sujet, vars), texte: texte, email: texte + STOP_EMAIL, sms: texte + STOP_SMS };
  }

  /* -------- Liens d'envoi -------- */
  function telIntl(tel) {
    var t = String(tel || '').replace(/[^\d+]/g, '');
    if (t.indexOf('+') === 0) return t.slice(1);
    if (t.indexOf('00') === 0) return t.slice(2);
    if (t.indexOf('0') === 0) return '33' + t.slice(1);
    return t;
  }
  function links(c, msg, isIOS) {
    var r = {};
    if (c.email) r.email = 'mailto:' + encodeURIComponent(c.email).replace(/%40/g, '@') + '?subject=' + encodeURIComponent(msg.sujet) + '&body=' + encodeURIComponent(msg.email || msg.texte);
    if (c.tel) {
      var tel = String(c.tel).replace(/[^\d+]/g, '');
      r.sms = 'sms:' + tel + (isIOS ? '&' : '?') + 'body=' + encodeURIComponent(msg.sms || msg.texte);
      r.whatsapp = 'https://wa.me/' + telIntl(c.tel) + '?text=' + encodeURIComponent(msg.sms || msg.texte);
    }
    return r;
  }

  /* -------- Export calendrier (.ics) : anniversaires récurrents + échéances -------- */
  function ics(clients) {
    function esc(s) { return String(s).replace(/([,;\\])/g, '\\$1').replace(/\n/g, '\\n'); }
    function d8(d) { return iso(d).replace(/-/g, ''); }
    var now = new Date();
    var stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
    var L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Mission Poilus//Fiches clients//FR', 'CALSCALE:GREGORIAN',
      'X-WR-CALNAME:Mission Poilus — Relances'];
    function ev(uid, date, title, desc, yearly) {
      var end = addDays(date, 1);
      L.push('BEGIN:VEVENT', 'UID:' + uid + '@mission-poilus.com', 'DTSTAMP:' + stamp,
        'DTSTART;VALUE=DATE:' + d8(date), 'DTEND;VALUE=DATE:' + d8(end), 'SUMMARY:' + esc(title));
      if (desc) L.push('DESCRIPTION:' + esc(desc));
      if (yearly) L.push('RRULE:FREQ=YEARLY');
      L.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc(title), 'TRIGGER:PT9H', 'END:VALARM', 'END:VEVENT');
    }
    (clients || []).forEach(function (c) {
      var who = [c.prenom, c.nom].filter(Boolean).join(' ');
      (c.animaux || []).forEach(function (a) {
        if (!a.nom || a.decede === 'Oui' || a.decede === true) return;
        var n = parseISO(a.naissance);
        if (n) ev('anniv-' + a.id, n, '🎂 Anniversaire de ' + a.nom + ' (' + who + ')', 'Envoyer un petit mot à ' + who + ' — ' + (c.tel || '') + ' ' + (c.email || ''), true);
        var ad = parseISO(a.adoption);
        if (ad) ev('adopt-' + a.id, ad, '🏡 Adoptiversaire de ' + a.nom + ' (' + who + ')', '', true);
        var v = applies(a, 'hasVaccin') && parseISO(a.vaccinDate), vr = applies(a, 'hasVaccin') && parseISO(a.vaccinRappel);
        if (v || vr) { var due = vr || addMonths(v, 12); if (due >= midnight(now)) ev('vaccin-' + a.id + '-' + iso(due), addDays(due, -30), '💉 Rappel vaccin de ' + a.nom + ' le ' + fr(due) + ' (' + who + ')', '', false); }
      });
    });
    L.push('END:VCALENDAR');
    // RFC 5545 : lignes de 75 octets max (repliées), fin de ligne CRLF partout
    function fold(line) {
      var out = '', n = 0;
      Array.from(line).forEach(function (ch) {
        var cp = ch.codePointAt(0), b = cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
        if (n + b > 74) { out += '\r\n '; n = 1; }
        out += ch; n += b;
      });
      return out;
    }
    return L.map(fold).join('\r\n') + '\r\n';
  }

  global.MP_RELANCES = {
    TEMPLATES: TEMPLATES, DEFAULT_SIGNATURE: DEFAULT_SIGNATURE,
    compute: compute, message: message, canSend: canSend, CAMPAGNES: CAMPAGNES, links: links, ics: ics,
    util: { addDays: addDays, parseISO: parseISO, iso: iso, fr: fr, addMonths: addMonths, annivIn: annivIn, daysBetween: daysBetween, telIntl: telIntl, lastContact: lastContact }
  };
})(typeof window !== 'undefined' ? window : globalThis);
