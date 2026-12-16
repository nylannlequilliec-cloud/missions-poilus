/* Tests du script Google Apps Script (integrations/relances-auto.gs) exécuté sous Node
   avec des doublures de Gmail / Sheets / Properties et une horloge simulée.
   node fiches/tests/apps-script.test.js */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
require('../js/relances.js');
const R = globalThis.MP_RELANCES;

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok -', name); };
const SRC = fs.readFileSync(path.join(__dirname, '../integrations/relances-auto.gs'), 'utf8')
  .replace("var CLE_SECRETE = 'A_REMPLACER';", "var CLE_SECRETE = 'cle-test';");

function makeEnv(nowISO) {
  const RealDate = Date;
  let now = new RealDate(nowISO).getTime();
  class FakeDate extends RealDate {
    constructor(...a) { if (a.length) super(...a); else super(now); }
    static now() { return now; }
  }
  const sheets = {};
  function sheet(name) {
    const rows = [];
    const s = {
      name, rows,
      setName(nm) { delete sheets[s.name]; s.name = nm; sheets[nm] = s; },
      appendRow(r) { rows.push(r.slice()); },
      setFrozenRows() {},
      getLastRow() { return rows.length; },
      getDataRange() { return { getValues: () => rows.map((r) => r.slice()) }; },
      getRange(r, c, nr, nc) {
        return {
          clearContent() { rows.splice(r - 1, nr); },
          setNumberFormat() { return this; },
          setValues(v) { v.forEach((row, i) => { rows[r - 1 + i] = row.slice(); }); },
          getValues() { return rows.slice(r - 1, r - 1 + nr).map((x) => x.slice(c - 1, c - 1 + nc)); }
        };
      }
    };
    sheets[name] = s;
    return s;
  }
  const ss = {
    getId: () => 'sheet-1', getUrl: () => 'https://docs.google.com/x',
    getSheets: () => [sheets['Feuille 1']], getSheetByName: (nm) => sheets[nm] || null, insertSheet: (nm) => sheet(nm)
  };
  const props = {};
  const mails = [];
  let failFor = null;
  const ctx = {
    Date: FakeDate, JSON, Math, String, Number, Object, Array, RegExp, Error,
    Logger: { log() {} },
    Utilities: {
      formatDate(d, tz, fmt) {
        const p = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
          .formatToParts(d).reduce((o, x) => (o[x.type] = x.value, o), {});
        if (fmt === 'yyyy-MM-dd') return `${p.year}-${p.month}-${p.day}`;
        if (fmt === 'H') return String(+p.hour);
        throw new Error('format ' + fmt);
      }
    },
    SpreadsheetApp: { create: () => { sheet('Feuille 1'); return ss; }, openById: () => ss },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = String(v); } }) },
    MailApp: {
      sendEmail(o) { if (failFor && o.to === failFor) throw new Error('Adresse invalide'); mails.push(o); },
      getRemainingDailyQuota: () => 99
    },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s) => ({ content: s, setMimeType() { return this; } }) },
    ScriptApp: { getProjectTriggers: () => [], newTrigger: () => ({ timeBased: () => ({ everyDays: () => ({ atHour: () => ({ inTimezone: () => ({ create() {} }) }) }) }) }) },
    Session: { getActiveUser: () => ({ getEmail: () => 'moi@example.fr' }) }
  };
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx);
  return {
    ctx, mails, sheets, props,
    setNow(iso) { now = new RealDate(iso).getTime(); },
    failFor(e) { failFor = e; },
    post(body) { return JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).content); }
  };
}

// Charge utile identique à celle de l'app (app.js → syncPayload)
const tpl = (type) => R.message({ type, maitre: '{maitre}', animal: { nom: '{animal}' }, age: '{age}' }, {});
function payload(key, clients) { return { key, action: 'sync', templates: { anniv: tpl('anniv'), adoption: tpl('adoption') }, clients }; }
const clients = [
  { id: 'c1', prenom: 'Anne', nom: 'HENRY', email: 'anne@example.fr', animaux: [{ id: 'a1', nom: 'Kim', espece: 'Chien', naissance: '2011-12-06', adoption: '2019-12-20', decede: false }] },
  { id: 'c2', prenom: '', nom: 'DUPONT', email: 'bad@example.fr', animaux: [{ id: 'a2', nom: 'Rex', naissance: '2018-12-06', adoption: '', decede: false }] },
  { id: 'c3', prenom: 'Léa', nom: 'MARTIN', email: 'lea@example.fr', animaux: [{ id: 'a3', nom: 'Mimi', naissance: '2015-12-06', decede: true }] }
];

t('clé secrète obligatoire', () => {
  const env = makeEnv('2026-12-05T08:00:00Z');
  env.ctx.installer();
  assert.strictEqual(env.post(payload('mauvaise', clients)).ok, false);
});

t('synchro : lignes écrites, aucun envoi avant 9 h', () => {
  const env = makeEnv('2026-12-06T06:00:00Z'); // 7 h à Paris
  env.ctx.installer();
  const r = env.post(payload('cle-test', clients));
  assert.ok(r.ok); assert.strictEqual(r.count, 3);
  assert.strictEqual(env.mails.length, 0);
  assert.strictEqual(env.sheets.Animaux.rows[1][7], '2011-12-06');
});

t('envoi quotidien : anniversaire du jour, pas les animaux décédés', () => {
  const env = makeEnv('2026-12-06T08:00:00Z'); // 9 h Paris
  env.ctx.installer(); env.post(payload('cle-test', clients));
  env.ctx.envoyerRelances();
  const to = env.mails.map((m) => m.to).sort();
  assert.deepStrictEqual(to, ['anne@example.fr', 'bad@example.fr']);
  const kim = env.mails.find((m) => m.to === 'anne@example.fr');
  assert.strictEqual(kim.subject, 'Joyeux anniversaire Kim ! 🎂');
  assert.ok(kim.body.includes('Bonjour Anne') && kim.body.includes('15 ans') && kim.body.includes('STOP'));
  assert.ok(kim.htmlBody.includes('<br>') && !kim.htmlBody.includes('{'));
  const rex = env.mails.find((m) => m.to === 'bad@example.fr');
  assert.ok(rex.body.includes('Bonjour M./Mme DUPONT'));
});

t('pas de doublon + clé identique à celle de l\'app', () => {
  const env = makeEnv('2026-12-06T08:00:00Z');
  env.ctx.installer(); env.post(payload('cle-test', clients));
  env.ctx.envoyerRelances(); env.ctx.envoyerRelances();
  assert.strictEqual(env.mails.length, 2);
  const r = env.post(payload('cle-test', clients));
  const appKey = R.compute([{ id: 'c1', animaux: [{ id: 'a1', nom: 'Kim', naissance: '2011-12-06' }] }], { today: new Date(2026, 11, 6) }).find((e) => e.type === 'anniv').key;
  assert.ok(r.sent.includes(appKey), 'clé ' + appKey + ' absente de ' + r.sent);
});

t('un échec d\'envoi ne bloque pas les autres', () => {
  const env = makeEnv('2026-12-06T08:00:00Z');
  env.ctx.installer(); env.failFor('bad@example.fr');
  env.post(payload('cle-test', clients));               // la synchro après 9 h déclenche l'envoi
  assert.deepStrictEqual(env.mails.map((m) => m.to), ['anne@example.fr']);
  env.failFor(null); env.ctx.envoyerRelances();          // nouvelle tentative le lendemain matin… ou au prochain passage
  assert.strictEqual(env.mails.length, 2);
});

t('rattrapage : fiche synchronisée 2 jours après l\'anniversaire', () => {
  const env = makeEnv('2026-12-08T08:00:00Z');
  env.ctx.installer(); env.post(payload('cle-test', clients));
  assert.strictEqual(env.mails.length, 2);               // envoi déclenché par la synchro (après 9 h)
  env.setNow('2026-12-10T08:00:00Z'); env.ctx.envoyerRelances();
  assert.strictEqual(env.mails.length, 2);               // au-delà de 2 jours : plus d'envoi
});

t('adoptiversaire + 29 février', () => {
  const env = makeEnv('2027-02-28T08:30:00Z');
  env.ctx.installer();
  env.post(payload('cle-test', [{ id: 'c9', prenom: 'Zoé', email: 'z@example.fr', animaux: [{ id: 'a9', nom: 'Bis', naissance: '2020-02-29', adoption: '2021-02-28' }] }]));
  const subj = env.mails.map((m) => m.subject).sort();
  assert.strictEqual(subj.length, 2);
  assert.ok(subj.some((s) => s.includes('Joyeux anniversaire Bis')));
  assert.ok(subj.some((s) => s.includes('Bis a trouvé sa famille')));
});

console.log(`\n${n} tests OK`);
