/* Tests unitaires du moteur de relances : node fiches/tests/relances.test.js */
'use strict';
require('../js/relances.js');
const R = globalThis.MP_RELANCES;
const assert = require('assert');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok -', name); };

const kim = { id: 'a1', nom: 'Kim', espece: 'Chien', naissance: '2011-12-06', adoption: '2019-12-20',
  vaccinDate: '2026-01-20', antiparasite: 'NexGard', antiparasiteDate: '2026-11-24', antiparasiteFreq: 'Tous les mois' };
const henry = { id: 'c1', nom: 'HENRY', prenom: 'Anne', tel: '06 12 34 56 78', email: 'a.henry@example.fr',
  dateVisite: '2020-11-25', animaux: [kim], visites: [] };

t('anniversaire le jour J (15 ans)', () => {
  const ev = R.compute([henry], { today: new Date(2026, 11, 6) }).find(e => e.type === 'anniv');
  assert.ok(ev); assert.strictEqual(ev.dans, 0); assert.strictEqual(ev.age, '15 ans');
  assert.strictEqual(ev.key, 'anniv|c1|a1|2026');
});
t('anniversaire à J+10 visible, J+20 non', () => {
  assert.ok(R.compute([henry], { today: new Date(2026, 10, 26) }).find(e => e.type === 'anniv' && e.dans === 10));
  assert.ok(!R.compute([henry], { today: new Date(2026, 10, 16) }).find(e => e.type === 'anniv'));
});
t('anniversaire en retard de 2 jours toujours proposé', () => {
  const ev = R.compute([henry], { today: new Date(2026, 11, 8) }).find(e => e.type === 'anniv');
  assert.strictEqual(ev.dans, -2);
});
t('passage d\'année : anniv le 2 janvier vu le 28 décembre', () => {
  const c = { ...henry, animaux: [{ ...kim, naissance: '2020-01-02', adoption: '' }] };
  const ev = R.compute([c], { today: new Date(2026, 11, 28) }).find(e => e.type === 'anniv');
  assert.strictEqual(ev.dans, 5); assert.strictEqual(ev.age, '7 ans'); assert.strictEqual(ev.key, 'anniv|c1|a1|2027');
});
t('né un 29 février → fêté le 28/02 en année non bissextile', () => {
  const c = { ...henry, animaux: [{ id: 'x', nom: 'Bis', naissance: '2020-02-29' }] };
  const ev = R.compute([c], { today: new Date(2027, 1, 28) }).find(e => e.type === 'anniv');
  assert.strictEqual(ev.dans, 0); assert.strictEqual(ev.age, '7 ans');
});
t('pas d\'anniversaire pour un animal de moins d\'1 an', () => {
  const c = { ...henry, animaux: [{ id: 'x', nom: 'Bébé', naissance: '2026-12-10' }] };
  assert.ok(!R.compute([c], { today: new Date(2026, 11, 10) }).find(e => e.type === 'anniv'));
});
t('rappel vaccin 30 j avant l\'échéance, visible jusqu\'à l\'échéance', () => {
  const a = R.compute([henry], { today: new Date(2026, 11, 21) }).find(e => e.type === 'vaccin');
  assert.ok(a); assert.strictEqual(a.echeance, '20/01/2027');
  assert.ok(R.compute([henry], { today: new Date(2027, 0, 18) }).find(e => e.type === 'vaccin'));
  assert.ok(!R.compute([henry], { today: new Date(2026, 10, 1) }).find(e => e.type === 'vaccin'));
});
t('antiparasitaire mensuel', () => {
  const a = R.compute([henry], { today: new Date(2026, 11, 20) }).find(e => e.type === 'antiparasite');
  assert.ok(a); assert.strictEqual(a.echeance, '24/12/2026');
});
t('fin de mois : 31/01 + 1 mois = 28/02', () => {
  assert.strictEqual(R.util.iso(R.util.addMonths(new Date(2027, 0, 31), 1)), '2027-02-28');
});
t('client fidèle depuis 6 ans (25/11)', () => {
  const ev = R.compute([henry], { today: new Date(2026, 10, 25) }).find(e => e.type === 'fidelite');
  assert.strictEqual(ev.age, '6 ans');
});
t('merci + avis après une garde terminée il y a 2 jours', () => {
  const c = { ...henry, visites: [{ date: '2026-12-01', fin: '2026-12-14' }] };
  const ev = R.compute([c], { today: new Date(2026, 11, 16) }).find(e => e.type === 'merci');
  assert.ok(ev); assert.strictEqual(ev.dans, -2);
});
t('client inactif depuis +6 mois', () => {
  const c = { ...henry, visites: [{ date: '2026-03-01' }] };
  assert.ok(R.compute([c], { today: new Date(2026, 11, 16) }).find(e => e.type === 'inactif'));
  const c2 = { ...henry, visites: [{ date: '2026-10-01' }] };
  assert.ok(!R.compute([c2], { today: new Date(2026, 11, 16) }).find(e => e.type === 'inactif'));
});
t('animal décédé : aucune relance festive', () => {
  const c = { ...henry, animaux: [{ ...kim, decede: true }] };
  assert.ok(!R.compute([c], { today: new Date(2026, 11, 6) }).find(e => e.type === 'anniv'));
});
t('message personnalisé + liens', () => {
  const ev = R.compute([henry], { today: new Date(2026, 11, 6) }).find(e => e.type === 'anniv');
  const m = R.message(ev, { signature: 'Sig' });
  assert.ok(m.sujet.includes('Kim')); assert.ok(m.texte.includes('Bonjour Anne')); assert.ok(m.texte.includes('15 ans')); assert.ok(m.texte.endsWith('Sig'));
  const l = R.links(henry, m, false);
  assert.ok(l.email.startsWith('mailto:a.henry@example.fr?subject='));
  assert.ok(l.sms.startsWith('sms:0612345678?body='));
  assert.ok(l.whatsapp.startsWith('https://wa.me/33612345678?text='));
  assert.ok(R.links(henry, m, true).sms.startsWith('sms:0612345678&body='));
});
t('modèle personnalisé prioritaire', () => {
  const ev = R.compute([henry], { today: new Date(2026, 11, 6) }).find(e => e.type === 'anniv');
  const m = R.message(ev, { templates: { anniv: { sujet: 'Bravo {animal} {age}' } } });
  assert.strictEqual(m.sujet, 'Bravo Kim 15 ans');
});
t('export .ics valide avec récurrence annuelle', () => {
  const s = R.ics([henry]);
  assert.ok(s.startsWith('BEGIN:VCALENDAR')); assert.ok(s.trim().endsWith('END:VCALENDAR'));
  assert.ok(s.includes('DTSTART;VALUE=DATE:20111206')); assert.ok(s.includes('RRULE:FREQ=YEARLY'));
  assert.strictEqual((s.match(/BEGIN:VEVENT/g) || []).length, (s.match(/END:VEVENT/g) || []).length);
});
t('données incomplètes / invalides ne plantent pas', () => {
  R.compute([{ id: 'z' }, { id: 'y', animaux: [{ nom: 'X', naissance: 'n/a', vaccinDate: '2026-13-45' }] }], {});
  R.ics([{ id: 'z' }]);
});
t('prochain rappel lu sur le carnet prioritaire', () => {
  const c = { ...henry, animaux: [{ ...kim, vaccinRappel: '2026-07-01' }] };
  const ev = R.compute([c], { today: new Date(2026, 5, 10) }).find(e => e.type === 'vaccin');
  assert.ok(ev); assert.strictEqual(ev.echeance, '01/07/2026');
});
t('vermifuge trimestriel distinct de l\'anti-puces', () => {
  const c = { ...henry, animaux: [{ id: 'v', nom: 'Rex', vermifuge: 'Milbemax', vermifugeDate: '2026-09-20', vermifugeFreq: 'Tous les 3 mois' }] };
  const ev = R.compute([c], { today: new Date(2026, 11, 15) }).find(e => e.type === 'vermifuge');
  assert.ok(ev); assert.strictEqual(ev.echeance, '20/12/2026'); assert.strictEqual(ev.produit, 'Milbemax');
});
t('traitement ancien : on saute aux prises suivantes', () => {
  const c = { ...henry, animaux: [{ id: 'v', nom: 'Rex', antiparasiteDate: '2024-01-10', antiparasiteFreq: 'Tous les mois' }] };
  const ev = R.compute([c], { today: new Date(2026, 11, 5) }).find(e => e.type === 'antiparasite');
  assert.ok(ev); assert.strictEqual(ev.echeance, '10/12/2026');
});
t('prospect : suivi J+7 puis J+30 sans garde', () => {
  const c = { ...henry, dateVisite: '2026-12-01', visites: [] };
  assert.ok(R.compute([c], { today: new Date(2026, 11, 8) }).find(e => e.type === 'suivi' && e.key.endsWith('|7')));
  assert.ok(R.compute([c], { today: new Date(2026, 11, 31) }).find(e => e.type === 'suivi' && e.key.endsWith('|30')));
  const c2 = { ...c, visites: [{ date: '2026-12-05' }] };
  assert.ok(!R.compute([c2], { today: new Date(2026, 11, 8) }).find(e => e.type === 'suivi'));
});
t('inactif : palier 6 mois puis 12 mois puis arrêt à 2 ans', () => {
  const c = { ...henry, dateVisite: '2025-01-10', visites: [{ date: '2025-01-10' }] };
  assert.ok(R.compute([c], { today: new Date(2025, 7, 1) }).find(e => e.type === 'inactif' && e.key.endsWith('|6')));
  assert.ok(R.compute([c], { today: new Date(2026, 1, 1) }).find(e => e.type === 'inactif' && e.key.endsWith('|12')));
  assert.ok(!R.compute([c], { today: new Date(2027, 1, 1) }).find(e => e.type === 'inactif'));
});
t('campagne avant les vacances de Noël', () => {
  const ev = R.compute([], { today: new Date(2026, 10, 1) }).find(e => e.type === 'campagne');
  assert.ok(ev); assert.ok(R.message(ev, {}).sujet.startsWith('Vacances de Noël'));
});
t('consentement par canal', () => {
  assert.ok(!R.canSend(henry, 'email'));
  assert.ok(R.canSend({ ...henry, consentEmail: 'Oui' }, 'email'));
  assert.ok(!R.canSend({ ...henry, consentEmail: 'Oui' }, 'sms'));
  assert.ok(R.canSend({ ...henry, consentSms: 'Oui' }, 'sms'));
});
t('mention de désinscription dans les envois', () => {
  const ev = R.compute([henry], { today: new Date(2026, 11, 6) }).find(e => e.type === 'anniv');
  const m = R.message(ev, {});
  assert.ok(m.email.includes('STOP')); assert.ok(m.sms.includes('STOP'));
  assert.ok(decodeURIComponent(R.links(henry, m).email).includes('STOP'));
});
t('régression : « Animal décédé = Non » ne coupe PAS les relances', () => {
  const c = { ...henry, animaux: [{ ...kim, decede: 'Non' }] };
  assert.ok(R.compute([c], { today: new Date(2026, 11, 6) }).find(e => e.type === 'anniv'));
  assert.ok(R.ics([c]).includes('Anniversaire de Kim'));
  const d = { ...henry, animaux: [{ ...kim, decede: 'Oui' }] };
  assert.ok(!R.compute([d], { today: new Date(2026, 11, 6) }).find(e => e.type === 'anniv'));
  assert.ok(!R.ics([d]).includes('Anniversaire de Kim'));
});
t('régression : changement d\'heure (rappel J-30, suivi J+7, .ics)', () => {
  const c = { ...henry, animaux: [{ id: 'v', nom: 'Rex', vaccinRappel: '2027-04-20' }] };
  const ev = R.compute([c], { today: new Date(2027, 2, 21) }).find(e => e.type === 'vaccin');
  assert.strictEqual(ev.dateISO, '2027-03-21'); assert.strictEqual(ev.dans, 0);
  const p = { ...henry, dateVisite: '2027-10-25', visites: [] };
  assert.ok(R.compute([p], { today: new Date(2027, 10, 1) }).find(e => e.type === 'suivi' && e.dans === 0));
  const s = R.ics([{ ...henry, animaux: [{ id: 'z', nom: 'Oct', naissance: '2020-10-25' }] }]);
  assert.ok(s.includes('DTSTART;VALUE=DATE:20201025') && s.includes('DTEND;VALUE=DATE:20201026'));
});
t('Valeur masquée (vaccin saisi puis espèce changée en poisson) : aucune relance santé', () => {
  require('../js/schema.js');
  const nemo = { id: 'n1', nom: 'Nemo', espece: 'NAC', nacType: 'Poisson', vaccinDate: '2026-01-20', antiparasite: 'X', antiparasiteDate: '2026-11-24', antiparasiteFreq: 'Tous les mois' };
  const evs = R.compute([{ ...henry, animaux: [nemo] }], { today: new Date(2026, 11, 16) });
  assert.deepStrictEqual(evs.filter(e => ['vaccin', 'antiparasite', 'vermifuge'].includes(e.type)), []);
  assert.ok(!R.ics([{ ...henry, animaux: [nemo] }]).includes('Rappel vaccin'));
  // et toujours présentes pour un chien
  assert.ok(R.compute([henry], { today: new Date(2026, 11, 20) }).some(e => e.type === 'vaccin'));
  delete globalThis.MP_SCHEMA;
});
t('ICS conforme RFC 5545 : lignes ≤ 75 octets, CRLF final', () => {
  const long = { ...henry, prenom: 'Anne-Élisabeth-Marie', nom: 'DE LA FONTAINE-BEAUREGARD', animaux: [{ id: 'q', nom: 'Câline 🐾 la très gentille', naissance: '2020-03-01' }] };
  const s = R.ics([long]);
  assert.ok(s.endsWith('\r\n'));
  s.split('\r\n').forEach(l => assert.ok(Buffer.byteLength(l, 'utf8') <= 75, 'ligne trop longue : ' + l));
  const unfolded = s.replace(/\r\n /g, '');
  assert.ok(unfolded.includes('Anniversaire de Câline 🐾 la très gentille (Anne-Élisabeth-Marie DE LA FONTAINE-BEAUREGARD)'));
});
console.log(`\n${n} tests OK`);
