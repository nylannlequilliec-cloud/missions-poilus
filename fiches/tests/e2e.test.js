/* Tests end-to-end (Playwright) : node fiches/tests/e2e.test.js
   Prérequis : serveur statique sur BASE_URL (défaut http://localhost:8765/fiches/) et `playwright` installé. */
'use strict';
const { chromium, devices } = require('playwright');
const assert = require('assert');

const BASE = process.env.BASE_URL || 'http://localhost:8765/fiches/';
let browser;
const results = [];
const consoleErrors = []; // { test, kind, text }
let currentTest = '';

/* ------------------------- mini-framework ------------------------- */
async function test(name, fn) {
  currentTest = name;
  const t0 = Date.now();
  try { await fn(); results.push({ name, ok: true }); console.log('ok   - ' + name + ' (' + (Date.now() - t0) + ' ms)'); }
  catch (e) { results.push({ name, ok: false, err: e }); console.log('FAIL - ' + name + '\n       ' + String(e && e.message || e).split('\n').join('\n       ')); }
}

/* ------------------------- helpers ------------------------- */
async function newPage(ctx) {
  const page = await ctx.newPage();
  const tn = currentTest;
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push({ test: tn, kind: 'console', text: m.text() }); });
  page.on('pageerror', e => consoleErrors.push({ test: tn, kind: 'pageerror', text: String(e && e.message || e) }));
  return page;
}
async function newCtx() {
  return browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 1, locale: 'fr-FR', acceptDownloads: true, serviceWorkers: 'block' });
}
async function withApp(fn, hash) {
  const ctx = await newCtx();
  try {
    const page = await newPage(ctx);
    await page.goto(BASE + (hash || ''));
    await page.waitForSelector('#new, .client-item, #form, .hero, .rel, .card', { timeout: 8000 });
    await fn(page, ctx);
  } finally { await ctx.close(); }
}
const pad = n => (n < 10 ? '0' : '') + n;
const isoOf = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const addDays = (n) => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() + n); return d; };

async function seed(page, clients, done) {
  await page.goto(BASE);
  await page.evaluate(([c, d]) => {
    localStorage.setItem('mp-fiches-v1', JSON.stringify({ version: 1, clients: c, done: d || {}, settings: {}, savedAt: new Date().toISOString() }));
  }, [clients, done || {}]);
  await page.reload();
  await page.waitForSelector('.client-item, #new');
}
let uidN = 0;
function mkClient(over, animaux) {
  const id = 'c' + (++uidN);
  return Object.assign({ id, createdAt: new Date().toISOString(), updatedAt: new Date(Date.now() + uidN).toISOString(),
    nom: 'DUPONT', tel: '06 00 00 00 0' + uidN, dateVisite: isoOf(addDays(-60)), visites: [],
    animaux: (animaux || [{ nom: 'Rex', espece: 'Chien' }]).map((a, i) => Object.assign({ id: id + 'a' + i }, a)) }, over || {});
}

/* --- formulaire --- */
async function openSec(page, scope, sec) {
  const acc = page.locator('#acc-' + scope + '-' + sec);
  const open = await acc.evaluate(e => e.classList.contains('open'));
  if (!open) { await acc.locator('.acc-head').click(); await page.waitForTimeout(60); }
}
async function fillF(page, scope, sec, id, val) {
  await openSec(page, scope, sec);
  await page.fill('#' + scope + '-' + id, val);
}
async function chip(page, scope, sec, f, opt) {
  await openSec(page, scope, sec);
  await page.locator('#acc-' + scope + '-' + sec + ' [data-f="' + f + '"] .chip[data-opt="' + opt + '"]').click();
}
async function other(page, scope, sec, f, val) {
  await openSec(page, scope, sec);
  await page.locator('#acc-' + scope + '-' + sec + ' [data-f="' + f + '"] [data-other]').fill(val);
}
async function sug(page, scope, sec, f, val) {
  await openSec(page, scope, sec);
  await page.locator('#acc-' + scope + '-' + sec + ' [data-f="' + f + '"] .sug[data-sug="' + val + '"]').click();
}
/* Visible logiquement = présent et aucun ancêtre [hidden] (indépendant de l'accordéon) */
async function vis(page, scope, sec, f) {
  return page.evaluate(([scope, sec, f]) => {
    const acc = document.getElementById('acc-' + scope + '-' + sec);
    if (!acc || acc.hidden) return false;
    if (!f) return true;
    const w = acc.querySelector('[data-f="' + f + '"]');
    return !!w && !w.closest('[hidden]');
  }, [scope, sec, f]);
}
async function newClientForm(page) {
  await page.click('#new');
  await page.waitForSelector('#form');
}
async function saved(page) { await page.waitForTimeout(450); }
const text = page => page.evaluate(() => document.body.textContent.replace(/\s+/g, ' '));

/* Fiche complète « HENRY Anne / Kim » */
async function fillHenryKim(page) {
  await fillF(page, 'c', 'maitre', 'nom', 'HENRY');
  await fillF(page, 'c', 'maitre', 'prenom', 'Anne');
  await fillF(page, 'c', 'maitre', 'tel', '06 12 34 56 78');
  await fillF(page, 'c', 'maitre', 'email', 'anne.henry@example.fr');
  await fillF(page, 'c', 'maitre', 'adresse', '12 rue des Lilas\n44000 Nantes');
  // animal
  await fillF(page, 'a0', 'identite', 'nom', 'Kim');
  await chip(page, 'a0', 'identite', 'espece', 'Chien');
  await chip(page, 'a0', 'identite', 'sexe', 'Femelle');
  await fillF(page, 'a0', 'identite', 'race', 'Croisé ratier');
  await chip(page, 'a0', 'identite', 'robe', 'Beige');
  await fillF(page, 'a0', 'identite', 'naissance', '2011-12-06');
  await chip(page, 'a0', 'identite', 'refuge', 'Oui');
  await fillF(page, 'a0', 'identite', 'adoptionAge', '8 ans');
  await fillF(page, 'a0', 'identite', 'puce', '250268710133844');
  // santé
  await chip(page, 'a0', 'sante', 'sterilise', 'Oui');
  await fillF(page, 'a0', 'sante', 'sterilisation', '2019-10-09');
  await chip(page, 'a0', 'sante', 'vaccinNom', 'Autre…');
  await other(page, 'a0', 'sante', 'vaccinNom', 'Novibac');
  await fillF(page, 'a0', 'sante', 'vaccinDate', '2020-05-20');
  await sug(page, 'a0', 'sante', 'antiparasite', 'NexGard');
  // logement (client)
  await chip(page, 'c', 'logement', 'logement', 'Appartement');
  await chip(page, 'c', 'logement', 'etage', '1');
  await chip(page, 'c', 'logement', 'balcon', 'Aucun');
  // repas
  await chip(page, 'a0', 'repas', 'aliment', 'Croquettes');
  await sug(page, 'a0', 'repas', 'repas', '1 dose matin');
  await sug(page, 'a0', 'repas', 'repas', '1 dose soir');
  // sorties
  await fillF(page, 'a0', 'sorties', 'sorties', '9h-11h30-15h30-19h');
  // maison
  await chip(page, 'a0', 'maison', 'brossage', 'Apprécié');
  await sug(page, 'a0', 'maison', 'couchage', 'sur le lit');
  await chip(page, 'a0', 'maison', 'interdits', 'Réclamer à table');
  // comportement
  await chip(page, 'a0', 'comportement', 'humains', 'Joueur');
  await chip(page, 'a0', 'comportement', 'humains', 'Sociable');
  await chip(page, 'a0', 'comportement', 'humains', 'Doux');
  await chip(page, 'a0', 'comportement', 'enfants', 'Les adore');
  await chip(page, 'a0', 'comportement', 'congeneres', 'Peur des gros chiens');
  await chip(page, 'a0', 'comportement', 'voiture', 'Siège arrière');
  await chip(page, 'a0', 'comportement', 'seul', '2 h');
  await chip(page, 'a0', 'comportement', 'fugue', 'Oui');
  await chip(page, 'a0', 'comportement', 'aboiement', 'Si on sonne');
  await sug(page, 'a0', 'comportement', 'abime', 'son panier');
  await sug(page, 'a0', 'comportement', 'rituels', 'me suit partout');
  await chip(page, 'a0', 'comportement', 'craintes', 'Skates / vélos / motos');
}

/* ======================= TESTS ======================= */
async function main() {
  browser = await chromium.launch();

  /* 1 */
  await test('1. Fiche complète HENRY Anne / Kim : saisie puis affichage fiche', async () => {
    await withApp(async (page) => {
      await newClientForm(page);
      await fillHenryKim(page);
      await page.click('#done');
      await page.waitForSelector('.hero');
      assert.ok(/#\/client\//.test(page.url()), 'doit arriver sur la fiche, url=' + page.url());
      const hero = await page.locator('.hero').textContent();
      const t = await text(page);
      const miss = [];
      const need = (label, s, src) => { if (!(src || t).includes(s)) miss.push(label + ' (« ' + s + ' »)'); };
      need('hero: nom animal', 'Kim', hero); need('hero: race', 'Croisé ratier', hero); need('hero: espèce', 'Chien', hero); need('hero: âge', '15 ans', hero);
      need('nom client', 'Anne HENRY'); need('tel', '06 12 34 56 78'); need('email', 'anne.henry@example.fr');
      need('naissance', '06/12/2011'); need('robe', 'Beige'); need('refuge/âge adoption', '8 ans');
      need('puce', '250268710133844'); need('stérilisation date', '09/10/2019'); need('vaccin Novibac', 'Novibac');
      need('date vaccin', '20/05/2020'); need('antiparasite', 'NexGard'); need('logement', 'Appartement');
      need('aliment', 'Croquettes'); need('repas matin', '1 dose matin'); need('repas soir', '1 dose soir');
      need('sorties', '9h-11h30-15h30-19h'); need('brossage', 'Apprécié'); need('couchage', 'sur le lit');
      need('interdit table', 'Réclamer à table'); need('humains', 'Joueur, Sociable, Doux'); need('enfants', 'Les adore');
      need('congénères', 'Peur des gros chiens'); need('voiture', 'Siège arrière'); need('seul', '2 h');
      need('aboiement', 'Si on sonne'); need('abîme', 'son panier'); need('rituels', 'me suit partout'); need('craintes', 'Skates / vélos / motos');
      const alerts = await page.locator('.alerts').textContent().catch(() => '');
      if (!/Fugueur/.test(alerts)) miss.push('alerte Fugueur');
      if (!/Craintes/.test(alerts)) miss.push('alerte Craintes');
      assert.deepStrictEqual(miss, [], 'éléments manquants sur la fiche : ' + miss.join(' | '));
      // logement : étage 1 sans extérieur
      const acces = await page.locator('.card').first().textContent();
      assert.ok(/Appartement/.test(acces) && /Aucun/.test(acces), 'carte Accès : logement/extérieur ' + acces);
    });
  });

  /* 2 */
  await test('2a. Matrice conditionnelle Chien', async () => {
    await withApp(async (page) => {
      await newClientForm(page);
      await fillF(page, 'a0', 'identite', 'nom', 'Rex');
      await chip(page, 'a0', 'identite', 'espece', 'Chien');
      const exp = [
        ['identite', 'nacType', false], ['identite', 'sexe', true], ['identite', 'race', true], ['identite', 'categorie', true], ['identite', 'puce', true],
        ['sante', 'vaccinNom', true], ['sante', 'antiparasite', true], ['sante', 'chaleurs', false],
        ['sorties', null, true], ['sorties', 'promenade', true], ['sorties', 'sorties', true], ['sorties', 'laisse', true], ['sorties', 'sortieChat', false], ['sorties', 'sortieCage', false],
        ['maison', 'litiere', false], ['maison', 'habitat', false], ['maison', 'couchage', true],
        ['comportement', 'aboiement', true], ['comportement', 'congeneres', true], ['comportement', 'humains', true]];
      const bad = [];
      for (const [s, f, e] of exp) if ((await vis(page, 'a0', s, f)) !== e) bad.push(s + '.' + f + ' attendu ' + e);
      // chaleurs : femelle non stérilisée seulement
      await chip(page, 'a0', 'identite', 'sexe', 'Femelle');
      await chip(page, 'a0', 'sante', 'sterilise', 'Non');
      if (!(await vis(page, 'a0', 'sante', 'chaleurs'))) bad.push('chaleurs devrait être visible (femelle non stérilisée)');
      await chip(page, 'a0', 'sante', 'sterilise', 'Oui');
      if (await vis(page, 'a0', 'sante', 'chaleurs')) bad.push('chaleurs devrait être masqué (stérilisée)');
      if (!(await vis(page, 'a0', 'sante', 'sterilisation'))) bad.push('date de stérilisation devrait apparaître');
      await chip(page, 'a0', 'sante', 'sterilise', 'Non');
      await chip(page, 'a0', 'identite', 'sexe', 'Mâle');
      if (await vis(page, 'a0', 'sante', 'chaleurs')) bad.push('chaleurs devrait être masqué (mâle)');
      // promenade : durée seulement si promenade = Oui
      if (await vis(page, 'a0', 'sorties', 'promenadeDuree')) bad.push('durée promenade visible sans promenade=Oui');
      await chip(page, 'a0', 'sorties', 'promenade', 'Oui');
      if (!(await vis(page, 'a0', 'sorties', 'promenadeDuree'))) bad.push('durée promenade devrait apparaître');
      // vaccins Chien
      const vacc = await page.locator('#acc-a0-sante [data-f="vaccinNom"] .chip').allTextContents();
      if (!vacc.includes('CHPPiL (classique)') || !vacc.includes('Toux du chenil')) bad.push('options vaccins Chien : ' + vacc);
      assert.deepStrictEqual(bad, []);
    });
  });

  await test('2e. Promenade préremplie : signalée, et un toucher la confirme au lieu de la décocher', async () => {
    await withApp(async (page) => {
      await newClientForm(page);
      await chip(page, 'c', 'prestation', 'services', 'Promenades');
      await fillF(page, 'a0', 'identite', 'nom', 'Rex');
      await chip(page, 'a0', 'identite', 'espece', 'Chien');
      await openSec(page, 'a0', 'sorties');
      const oui = page.locator('#acc-a0-sorties [data-f="promenade"] .chip[data-opt="Oui"]');
      assert.strictEqual(await oui.getAttribute('aria-pressed'), 'true', 'promenade devrait être préremplie à Oui');
      assert.strictEqual(await page.locator('#acc-a0-sorties [data-f="promenade"] .pre-hint').count(), 1, 'indication « prérempli » absente');
      await oui.click();
      assert.strictEqual(await oui.getAttribute('aria-pressed'), 'true', 'le 1er toucher doit confirmer, pas décocher');
      assert.strictEqual(await page.locator('#acc-a0-sorties [data-f="promenade"] .pre-hint').count(), 0, 'indication devrait disparaître');
      await oui.click();
      assert.strictEqual(await oui.getAttribute('aria-pressed'), 'false', 'un 2e toucher décoche normalement');
    });
  });

  await test('2b. Matrice conditionnelle Chat', async () => {
    await withApp(async (page) => {
      await newClientForm(page);
      await fillF(page, 'a0', 'identite', 'nom', 'Minou');
      await chip(page, 'a0', 'identite', 'espece', 'Chat');
      const exp = [
        ['identite', 'categorie', false], ['identite', 'puce', true], ['identite', 'sexe', true],
        ['sante', 'vaccinNom', true], ['sorties', null, true], ['sorties', 'promenade', false], ['sorties', 'laisse', false], ['sorties', 'sortieChat', true], ['sorties', 'chatiere', true], ['sorties', 'sortieCage', false],
        ['maison', 'litiere', true], ['maison', 'litiereFreq', true], ['maison', 'couchage', true],
        ['comportement', 'aboiement', false], ['comportement', 'congeneres', true]];
      const bad = [];
      for (const [s, f, e] of exp) if ((await vis(page, 'a0', s, f)) !== e) bad.push(s + '.' + f + ' attendu ' + e);
      if (await vis(page, 'a0', 'sorties', 'sortieHoraires')) bad.push('horaires sortie visibles sans sortie');
      await chip(page, 'a0', 'sorties', 'sortieChat', 'Oui, librement');
      if (!(await vis(page, 'a0', 'sorties', 'sortieHoraires'))) bad.push('horaires sortie devraient apparaître');
      await chip(page, 'a0', 'sorties', 'sortieChat', 'Non, intérieur');
      if (await vis(page, 'a0', 'sorties', 'sortieHoraires')) bad.push('horaires sortie devraient disparaître (intérieur)');
      const vacc = await page.locator('#acc-a0-sante [data-f="vaccinNom"] .chip').allTextContents();
      if (!vacc.includes('Typhus / Coryza') || vacc.includes('CHPPiL (classique)')) bad.push('options vaccins Chat : ' + vacc);
      await chip(page, 'a0', 'identite', 'sexe', 'Femelle'); await chip(page, 'a0', 'sante', 'sterilise', 'Non');
      if (!(await vis(page, 'a0', 'sante', 'chaleurs'))) bad.push('chaleurs devrait être visible (chatte non stérilisée)');
      assert.deepStrictEqual(bad, []);
    });
  });

  await test('2c. Matrice conditionnelle NAC (Lapin, Furet, Poisson)', async () => {
    await withApp(async (page) => {
      await newClientForm(page);
      await fillF(page, 'a0', 'identite', 'nom', 'Bun');
      await chip(page, 'a0', 'identite', 'espece', 'NAC');
      const bad = [];
      const check = async (label, exp) => { for (const [s, f, e] of exp) if ((await vis(page, 'a0', s, f)) !== e) bad.push(label + ' ' + s + '.' + f + ' attendu ' + e); };
      // NAC sans type choisi
      await check('NAC?', [['identite', 'nacType', true], ['sorties', null, true], ['sorties', 'promenade', false], ['sorties', 'sortieCage', true], ['maison', 'habitat', true], ['maison', 'litiere', false]]);
      // Lapin
      await chip(page, 'a0', 'identite', 'nacType', 'Lapin');
      await check('Lapin', [['identite', 'puce', true], ['sante', 'vaccinNom', true], ['sante', 'sterilise', true], ['sorties', null, true], ['sorties', 'promenade', false],
        ['sorties', 'sortieChat', false], ['sorties', 'sortieCage', true], ['maison', 'litiere', true], ['maison', 'habitat', true], ['maison', 'habitatReglages', false],
        ['maison', 'couchage', false], ['comportement', 'aboiement', false], ['comportement', 'humains', true], ['comportement', 'congeneres', false]]);
      const lv = await page.locator('#acc-a0-sante [data-f="vaccinNom"] .chip').allTextContents();
      if (!lv.includes('Myxomatose')) bad.push('vaccins Lapin : ' + lv);
      await chip(page, 'a0', 'identite', 'sexe', 'Femelle'); await chip(page, 'a0', 'sante', 'sterilise', 'Non');
      if (await vis(page, 'a0', 'sante', 'chaleurs')) bad.push('Lapine: chaleurs ne doivent pas apparaître');
      // Furet
      await chip(page, 'a0', 'identite', 'nacType', 'Furet');
      await check('Furet', [['identite', 'puce', true], ['sante', 'vaccinNom', true], ['sante', 'chaleurs', true], ['maison', 'litiere', true], ['sorties', null, true]]);
      const fv = await page.locator('#acc-a0-sante [data-f="vaccinNom"] .chip').allTextContents();
      if (!fv.includes('Maladie de Carré')) bad.push('vaccins Furet : ' + fv);
      // Poisson
      await chip(page, 'a0', 'identite', 'nacType', 'Poisson');
      await check('Poisson', [['identite', 'sexe', false], ['identite', 'race', false], ['identite', 'robe', false], ['identite', 'puce', false],
        ['sante', 'vaccinNom', false], ['sante', 'antiparasite', false], ['sante', 'sterilise', false], ['sante', 'chaleurs', false],
        ['sorties', null, false], ['maison', 'litiere', false], ['maison', 'habitat', true], ['maison', 'habitatReglages', true], ['maison', 'brossage', false],
        ['repas', 'aliment', true], ['repas', 'table', false], ['repas', 'allergiesAlim', false],
        ['comportement', null, true], ['comportement', 'humains', false], ['comportement', 'enfants', false], ['comportement', 'fugue', false],
        ['comportement', 'seul', false], ['comportement', 'rituels', false], ['comportement', 'notes', true]]);
      const pv = await page.locator('#acc-a0-repas [data-f="aliment"] .chip').allTextContents();
      if (!pv.includes('Paillettes')) bad.push('aliments NAC : ' + pv);
      assert.deepStrictEqual(bad, []);
    });
  });

  await test('2d. Changer d\'espèce ne détruit pas les valeurs saisies', async () => {
    await withApp(async (page) => {
      await newClientForm(page);
      await fillF(page, 'a0', 'identite', 'nom', 'Kim');
      await chip(page, 'a0', 'identite', 'espece', 'Chien');
      await chip(page, 'a0', 'identite', 'sexe', 'Femelle');
      await fillF(page, 'a0', 'identite', 'race', 'Ratier');
      await chip(page, 'a0', 'sorties', 'promenade', 'Oui');
      await fillF(page, 'a0', 'sorties', 'sorties', '9h, 19h');
      await chip(page, 'a0', 'comportement', 'aboiement', 'Souvent');
      await sug(page, 'a0', 'maison', 'couchage', 'sur le lit');
      await chip(page, 'a0', 'identite', 'espece', 'Chat');
      assert.ok(!(await vis(page, 'a0', 'sorties', 'promenade')), 'promenade masquée pour Chat');
      await chip(page, 'a0', 'sorties', 'sortieChat', 'En harnais');
      await chip(page, 'a0', 'identite', 'espece', 'NAC');
      await chip(page, 'a0', 'identite', 'nacType', 'Poisson');
      assert.ok(!(await vis(page, 'a0', 'identite', 'sexe')));
      await chip(page, 'a0', 'identite', 'nacType', 'Poisson'); // dé-sélection → nacType vide
      await chip(page, 'a0', 'identite', 'espece', 'Chien');
      const on = async (s, f, o) => page.locator('#acc-a0-' + s + ' [data-f="' + f + '"] .chip[data-opt="' + o + '"]').evaluate(e => e.classList.contains('on'));
      assert.ok(await on('identite', 'sexe', 'Femelle'), 'sexe conservé');
      assert.strictEqual(await page.inputValue('#a0-race'), 'Ratier', 'race conservée');
      assert.ok(await on('sorties', 'promenade', 'Oui'), 'promenade conservée');
      assert.strictEqual(await page.inputValue('#a0-sorties'), '9h, 19h', 'sorties conservées');
      assert.ok(await on('comportement', 'aboiement', 'Souvent'), 'aboiement conservé');
      assert.strictEqual(await page.inputValue('#a0-couchage'), 'sur le lit', 'couchage conservé');
      await chip(page, 'a0', 'identite', 'espece', 'Chat');
      assert.ok(await on('sorties', 'sortieChat', 'En harnais'), 'sortieChat conservé');
    });
  });

  /* 3 */
  await test('3a. Sauvegarde auto : rechargement de page conserve les données', async () => {
    await withApp(async (page) => {
      await newClientForm(page);
      await fillF(page, 'c', 'maitre', 'nom', 'MARTIN');
      await fillF(page, 'c', 'maitre', 'tel', '0611223344');
      await fillF(page, 'a0', 'identite', 'nom', 'Pixel');
      await chip(page, 'a0', 'identite', 'espece', 'Chat');
      await chip(page, 'a0', 'comportement', 'enfants', 'Indifférent');
      await saved(page);
      await page.reload();
      await page.waitForSelector('#form');
      assert.strictEqual(await page.inputValue('#c-nom'), 'MARTIN');
      assert.strictEqual(await page.inputValue('#c-tel'), '0611223344');
      assert.strictEqual(await page.inputValue('#a0-nom'), 'Pixel');
      assert.ok(await page.locator('#acc-a0-identite [data-f="espece"] .chip[data-opt="Chat"]').evaluate(e => e.classList.contains('on')));
      assert.ok(await page.locator('#acc-a0-comportement [data-f="enfants"] .chip[data-opt="Indifférent"]').evaluate(e => e.classList.contains('on')));
      await page.goto(BASE + '#/');
      await page.waitForSelector('.client-item');
      assert.ok((await page.locator('.client-item').first().textContent()).includes('MARTIN'));
    });
  });
  await test('3b. Sauvegarde auto : dernière frappe conservée si rechargement immédiat', async () => {
    await withApp(async (page) => {
      await newClientForm(page);
      await fillF(page, 'c', 'maitre', 'nom', 'DURAND');
      await page.reload(); // sans attendre le debounce
      await page.waitForSelector('#form');
      assert.strictEqual(await page.inputValue('#c-nom'), 'DURAND');
    });
  });
  await test('3c. Pas de fiche fantôme : quitter un formulaire vide (retour)', async () => {
    await withApp(async (page) => {
      await newClientForm(page);
      await saved(page);
      await page.click('#back');
      await page.waitForSelector('#new');
      assert.strictEqual(await page.locator('.client-item').count(), 0, 'aucune fiche ne doit apparaître');
      assert.ok(/Aucune fiche/.test(await text(page)));
    });
  });
  await test('3d. Pas de fiche fantôme : navigation vers un autre onglet depuis un formulaire vide', async () => {
    await withApp(async (page) => {
      await newClientForm(page);
      await saved(page);
      await page.evaluate(() => { location.hash = '#/relances'; });
      await page.waitForSelector('.seg');
      await page.evaluate(() => { location.hash = '#/'; });
      await page.waitForSelector('#new');
      assert.strictEqual(await page.locator('.client-item').count(), 0);
    });
  });
  await test('3e. Pas de fiche fantôme : fermer l\'appli sur un formulaire vide puis la rouvrir', async () => {
    const ctx = await newCtx();
    try {
      let page = await newPage(ctx);
      await page.goto(BASE);
      await page.click('#new'); await page.waitForSelector('#form'); await saved(page);
      await page.close(); // l'utilisateur ferme l'appli
      page = await newPage(ctx);
      await page.goto(BASE);
      await page.waitForSelector('#new, .client-item');
      const n = await page.locator('.client-item').count();
      assert.strictEqual(n, 0, n + ' fiche(s) fantôme(s) « Client sans nom » dans la liste après réouverture');
    } finally { await ctx.close(); }
  });
  await test('3f. Pas de fiche fantôme : formulaire vide + rechargement + retour liste', async () => {
    await withApp(async (page) => {
      await newClientForm(page); await saved(page);
      await page.reload();
      // au redémarrage, le brouillon vide est purgé : retour direct à la liste
      await page.waitForSelector('#new');
      assert.strictEqual(await page.locator('.client-item').count(), 0);
    });
  });

  /* 4 */
  await test('4. Validation : Terminer sans nom/téléphone', async () => {
    await withApp(async (page) => {
      await newClientForm(page);
      await page.click('#done');
      await page.waitForTimeout(300);
      assert.ok(/#\/edit\//.test(page.url()), 'doit rester sur le formulaire : ' + page.url());
      assert.ok(await page.locator('#acc-c-maitre').evaluate(e => e.classList.contains('open')), 'section Propriétaire ouverte');
      assert.ok(await page.locator('#acc-c-maitre [data-f="nom"]').evaluate(e => e.classList.contains('err')), 'nom signalé');
      assert.ok(await page.locator('#acc-c-maitre [data-f="tel"]').evaluate(e => e.classList.contains('err')), 'tel signalé');
      const toast = await page.locator('#toast').textContent();
      assert.ok(/Nom/.test(toast) && /Téléphone/.test(toast), 'toast : ' + toast);
      // l'erreur disparaît dès la saisie
      await page.fill('#c-nom', 'X');
      assert.ok(!(await page.locator('#acc-c-maitre [data-f="nom"]').evaluate(e => e.classList.contains('err'))));
      // nom + tel remplis mais animal sans nom/espèce → toujours bloqué
      await page.fill('#c-tel', '0600000000');
      await page.evaluate(() => document.activeElement.blur()); await page.waitForTimeout(150); // clavier fermé : la barre du bas réapparaît
      await page.click('#done'); await page.waitForTimeout(300);
      assert.ok(/#\/edit\//.test(page.url()), 'animal sans nom/espèce doit bloquer');
      assert.ok(await page.locator('#acc-a0-identite [data-f="nom"]').evaluate(e => e.classList.contains('err')), 'nom animal signalé');
      assert.ok(await page.locator('#acc-a0-identite [data-f="espece"]').evaluate(e => e.classList.contains('err')), 'espèce signalée');
      // un animal ajouté puis laissé vide bloque aussi (animal 2)
      await fillF(page, 'a0', 'identite', 'nom', 'Rex'); await chip(page, 'a0', 'identite', 'espece', 'Chien');
      await page.evaluate(() => document.activeElement.blur()); await page.waitForTimeout(150);
      await page.click('#done'); await page.waitForSelector('.hero');
    });
  });

  /* 5 */
  await test('5. Multi-animaux : ajout, suppression, affichage et bascule', async () => {
    await withApp(async (page) => {
      await newClientForm(page);
      await fillF(page, 'c', 'maitre', 'nom', 'LEROY'); await fillF(page, 'c', 'maitre', 'tel', '0600000001');
      await fillF(page, 'a0', 'identite', 'nom', 'Rex'); await chip(page, 'a0', 'identite', 'espece', 'Chien');
      assert.strictEqual(await page.locator('[data-del-animal]').count(), 0, 'pas de suppression avec un seul animal');
      await page.click('#add-animal');
      await page.waitForSelector('#acc-a1-identite.open');
      await fillF(page, 'a1', 'identite', 'nom', 'Tmp'); await chip(page, 'a1', 'identite', 'espece', 'Chat');
      assert.strictEqual(await page.locator('[data-del-animal]').count(), 2);
      // suppression avec annulation puis confirmation
      await page.locator('[data-del-animal="1"]').click();
      await page.click('#sheet [data-no]');
      assert.ok(await page.locator('#acc-a1-identite').count() === 1, 'annuler conserve l\'animal');
      await page.locator('[data-del-animal="1"]').click();
      await page.click('#sheet [data-ok]');
      await page.waitForTimeout(200);
      assert.strictEqual(await page.locator('#acc-a1-identite').count(), 0, 'animal supprimé');
      assert.strictEqual(await page.locator('[data-del-animal]').count(), 0);
      // on rajoute un 2e animal définitif
      await page.click('#add-animal');
      await fillF(page, 'a1', 'identite', 'nom', 'Minou'); await chip(page, 'a1', 'identite', 'espece', 'Chat');
      await sug(page, 'a1', 'repas', 'repas', 'à volonté');
      await page.click('#done');
      await page.waitForSelector('.hero');
      assert.strictEqual(await page.locator('.hero-animal').count(), 2);
      assert.ok(/Rex/.test(await page.locator('.hero-animal.on').textContent()), 'premier animal actif');
      assert.ok(/Routine de Rex/.test(await text(page)));
      await page.locator('.hero-animal').nth(1).click();
      await page.waitForSelector('.hero-animal.on:has-text("Minou")');
      assert.ok(/Routine de Minou/.test(await text(page)));
      assert.ok(/à volonté/.test(await text(page)));
      assert.ok(!/Routine de Rex/.test(await text(page)));
      // la fiche liste les deux noms
      await page.goto(BASE + '#/'); await page.waitForSelector('.client-item');
      assert.ok(/Rex · Minou/.test(await page.locator('.client-item').first().textContent()));
    });
  });

  /* 6 */
  await test('6. Recherche liste (nom client, animal, sans accents)', async () => {
    await withApp(async (page) => {
      await seed(page, [
        mkClient({ nom: 'HENRY', prenom: 'Anne', adresse: '1 rue A\n44000 Nantes' }, [{ nom: 'Kim', espece: 'Chien', race: 'Croisé ratier' }]),
        mkClient({ nom: 'Éloïse-Lefèvre', prenom: 'Zoé' }, [{ nom: 'Noël', espece: 'Chat' }, { nom: 'Bébé', espece: 'NAC', nacType: 'Lapin' }]),
        mkClient({ nom: 'BERNARD', prenom: 'Jean', adresse: '3 rue C\n75011 Paris' }, [{ nom: 'Max', espece: 'Chien' }])
      ]);
      const names = async () => (await page.locator('.client-item h3').allTextContents());
      const q = async (s) => { await page.fill('#q', s); await page.waitForTimeout(100); return names(); };
      assert.strictEqual((await names()).length, 3);
      let r = await q('henry'); assert.deepStrictEqual(r.length, 1); assert.ok(/HENRY/.test(r[0]));
      r = await q('HÉNRY'); assert.strictEqual(r.length, 1, 'accent sur la requête');
      r = await q('kim'); assert.strictEqual(r.length, 1, 'nom animal');
      r = await q('eloise'); assert.strictEqual(r.length, 1, 'sans accents (client)');
      r = await q('noel'); assert.strictEqual(r.length, 1, 'sans accents (animal)');
      r = await q('bebe'); assert.strictEqual(r.length, 1, 'animal NAC sans accent');
      r = await q('lapin'); assert.strictEqual(r.length, 1, 'type NAC');
      r = await q('anne henry'); assert.strictEqual(r.length, 1, 'multi-termes');
      r = await q('nantes'); assert.strictEqual(r.length, 1, 'ville');
      r = await q('chien'); assert.strictEqual(r.length, 2, 'espèce « chien » (annoncé : recherche par animal) : ' + r.join(','));
      r = await q('zzz'); assert.strictEqual(r.length, 0);
      assert.ok(/Aucun résultat/.test(await text(page)));
      r = await q(''); assert.strictEqual(r.length, 3);
    });
  });

  /* 7 */
  await test('7a. Fiche : codes secrets masqués puis révélés', async () => {
    await withApp(async (page) => {
      await seed(page, [mkClient({ nom: 'SECRET', logement: 'Maison', acces: ['Boîte à clé', 'Clés cachées'], accesCode: '4821', digicode: 'B1975', accesCachette: 'sous le pot bleu', alarme: 'Oui', alarmeCode: '0007' })]);
      await page.click('.client-item'); await page.waitForSelector('.hero');
      let t = await text(page);
      for (const s of ['4821', 'B1975', 'sous le pot bleu', '0007']) assert.ok(!t.includes(s), 'secret « ' + s + ' » visible avant révélation');
      assert.ok((await page.locator('.secret code').allTextContents()).every(x => x === '••••'));
      const n = await page.locator('[data-reveal]').count();
      assert.strictEqual(n, 4, '4 champs secrets attendus, trouvé ' + n);
      await page.locator('[data-reveal="digicode"]').click();
      t = await text(page);
      assert.ok(t.includes('B1975'), 'digicode révélé');
      assert.ok(!t.includes('4821'), 'les autres restent masqués');
      await page.locator('[data-reveal="digicode"]').click();
      assert.ok(!(await text(page)).includes('B1975'), 're-masqué');
    });
  });
  await test('7b. Fiche : les codes sont re-masqués après avoir quitté la fiche', async () => {
    await withApp(async (page) => {
      await seed(page, [mkClient({ nom: 'SECRET', digicode: 'B1975' })]);
      await page.click('.client-item'); await page.waitForSelector('.hero');
      await page.locator('[data-reveal="digicode"]').click();
      assert.ok((await text(page)).includes('B1975'));
      await page.goto(BASE + '#/'); await page.waitForSelector('.client-item');
      await page.click('.client-item'); await page.waitForSelector('.hero');
      assert.ok(!(await text(page)).includes('B1975'), 'code encore affiché en clair après être revenu sur la fiche');
    });
  });
  await test('7c. Fiche : ajout d\'une garde', async () => {
    await withApp(async (page) => {
      await seed(page, [mkClient({ nom: 'GARDE' })]);
      await page.click('.client-item'); await page.waitForSelector('#add-visit');
      assert.strictEqual(await page.locator('.visit').count(), 0);
      await page.click('#add-visit');
      await page.fill('#v-du', '2026-08-01'); await page.fill('#v-au', '2026-07-30');
      await page.click('#v-ok');
      assert.ok(/avant le début/.test(await page.locator('#toast').textContent()), 'fin avant début refusée');
      await page.fill('#v-au', '2026-08-10'); await page.fill('#v-note', '2 passages par jour');
      await page.click('#v-ok');
      await page.waitForSelector('.visit');
      const v = await page.locator('.visit').first().textContent();
      assert.ok(/01\/08\/2026/.test(v) && /10\/08\/2026/.test(v) && /2 passages par jour/.test(v), v);
      await page.reload(); await page.waitForSelector('.visit');
      assert.strictEqual(await page.locator('.visit').count(), 1, 'garde persistée');
      await page.locator('[data-del-visit]').click();
      await page.waitForTimeout(200);
      assert.strictEqual(await page.locator('.visit').count(), 0, 'garde supprimée');
    });
  });

  /* 8 */
  await test('8a. Relances : anniversaire aujourd\'hui, badge, « Fait »', async () => {
    await withApp(async (page) => {
      const d = new Date();
      const born = (d.getFullYear() - 5) + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
      await seed(page, [mkClient({ nom: 'ANNIV', prenom: 'Léa', email: 'lea@example.fr', consentEmail: 'Oui', consentSms: 'Oui' }, [{ nom: 'Fifi', espece: 'Chat', naissance: born }])]);
      assert.ok(/1 relance à faire aujourd'hui/.test(await text(page)), 'bannière de la liste');
      assert.strictEqual(await page.locator('#badge-relances').isVisible(), true, 'badge visible');
      assert.strictEqual((await page.locator('#badge-relances').textContent()).trim(), '1');
      await page.click('.tabbar a[data-tab="relances"]');
      await page.waitForSelector('.rel');
      const rel = page.locator('.rel', { hasText: 'Anniversaire de Fifi' });
      assert.strictEqual(await rel.count(), 1);
      assert.ok(/5 ans/.test(await rel.textContent()));
      assert.ok(/Aujourd/.test(await rel.locator('.when').textContent()));
      assert.ok(await rel.locator('[data-send="email"]').count() === 1, 'bouton e-mail (consentement)');
      assert.ok(await rel.locator('[data-send="sms"]').count() === 1);
      await rel.locator('[data-preview]').click();
      assert.ok(/Joyeux anniversaire Fifi/.test(await rel.locator('.preview-msg').textContent()));
      await rel.locator('[data-done]').click();
      await page.waitForTimeout(200);
      assert.strictEqual(await page.locator('.rel', { hasText: 'Anniversaire de Fifi' }).count(), 0, 'sortie de « À faire »');
      assert.strictEqual(await page.locator('#badge-relances').isVisible(), false, 'badge disparu');
      assert.ok(/Faites \(1\)/.test(await page.locator('.seg').textContent()));
      await page.click('.seg [data-t="done"]');
      assert.strictEqual(await page.locator('.rel.done', { hasText: 'Anniversaire de Fifi' }).count(), 1);
      await page.reload(); await page.waitForSelector('.client-item, .seg');
      await page.goto(BASE + '#/relances'); await page.waitForSelector('.seg');
      assert.ok(/Faites \(1\)/.test(await page.locator('.seg').textContent()), 'persisté après rechargement');
      // annulation
      await page.click('.seg [data-t="done"]');
      await page.locator('[data-undo]').click();
      await page.waitForTimeout(200);
      assert.ok(/À faire \(\d+\)/.test(await page.locator('.seg').textContent()));
      assert.strictEqual(await page.locator('#badge-relances').isVisible(), true, 'badge revient après annulation');
    });
  });
  await test('8b. Relances : pas de bouton e-mail/SMS sans consentement', async () => {
    await withApp(async (page) => {
      const d = new Date();
      const born = (d.getFullYear() - 3) + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
      await seed(page, [
        mkClient({ nom: 'SANSCONSENT', email: 'x@example.fr', tel: '0612345678' }, [{ nom: 'Choupi', espece: 'Chien', naissance: born }]),
        mkClient({ nom: 'AVECCONSENT', email: 'y@example.fr', consentEmail: 'Oui' }, [{ nom: 'Nala', espece: 'Chien', naissance: born }]),
        mkClient({ nom: 'REFUS', email: 'z@example.fr', consentEmail: 'Non', consentSms: 'Non' }, [{ nom: 'Tom', espece: 'Chat', naissance: born }])
      ]);
      await page.goto(BASE + '#/relances'); await page.waitForSelector('.rel');
      const card = n => page.locator('.rel', { hasText: 'Anniversaire de ' + n });
      for (const n of ['Choupi', 'Tom']) {
        assert.strictEqual(await card(n).count(), 1, n + ' présent');
        assert.strictEqual(await card(n).locator('[data-send]').count(), 0, n + ' : aucun bouton d\'envoi');
        const lbl = n === 'Tom' ? /Pas de consentement/ : /Consentement à recueillir/; // refus explicite ≠ pas encore demandé
        assert.ok(lbl.test(await card(n).textContent()), n + ' : libellé consentement');
      }
      assert.strictEqual(await card('Nala').locator('[data-send="email"]').count(), 1);
      // toucher E-mail ne marque pas « fait » tout seul : l'appli demande au retour
      await page.evaluate(() => { window.open = () => null; MP_NATIVE.open = () => {}; });
      await card('Nala').locator('[data-send="email"]').click();
      await page.waitForSelector('[data-sent-no]');
      assert.strictEqual(await page.evaluate(() => Object.keys(MP_STORE.db.done).length), 0, 'rien de marqué fait avant confirmation');
      await card('Nala').locator('[data-sent-no]').click();
      await card('Nala').locator('[data-send="email"]').click();
      await card('Nala').locator('[data-sent-yes]').click();
      assert.strictEqual(await page.evaluate(() => Object.keys(MP_STORE.db.done).length), 1, 'marqué fait après « Oui »');
      assert.strictEqual(await card('Nala').locator('[data-send="sms"]').count(), 0, 'SMS sans consentement SMS');
    });
  });

  /* 9 */
  await test('9. Réglages : export puis import (fusion) dans un contexte vierge', async () => {
    const fs = require('fs');
    const ctxA = await newCtx();
    let json;
    try {
      const pa = await newPage(ctxA);
      await seed(pa, [
        mkClient({ nom: 'EXPORT', prenom: 'Un', digicode: '1234' }, [{ nom: 'Rex', espece: 'Chien' }, { nom: 'Pia', espece: 'Chat' }]),
        mkClient({ nom: 'EXPORT', prenom: 'Deux' }, [{ nom: 'Zoé', espece: 'NAC', nacType: 'Furet' }])
      ]);
      await pa.goto(BASE + '#/reglages'); await pa.waitForSelector('#exp');
      const [dl] = await Promise.all([pa.waitForEvent('download'), pa.click('#exp')]);
      assert.ok(/^mission-poilus-fiches-\d{4}-\d{2}-\d{2}\.json$/.test(dl.suggestedFilename()), dl.suggestedFilename());
      json = fs.readFileSync(await dl.path(), 'utf8');
      const parsed = JSON.parse(json);
      assert.strictEqual(parsed.clients.length, 2);
      await pa.waitForTimeout(400);
      assert.ok(/Dernière : <b>(?!jamais)/.test(await pa.locator('.card', { hasText: 'Sauvegarde' }).innerHTML()), 'date de dernière sauvegarde mise à jour');
    } finally { await ctxA.close(); }

    await withApp(async (page) => {
      assert.strictEqual(await page.locator('.client-item').count(), 0);
      await page.goto(BASE + '#/reglages'); await page.waitForSelector('#imp', { state: 'attached' });
      await page.setInputFiles('#imp', { name: 'sauvegarde.json', mimeType: 'application/json', buffer: Buffer.from(json) });
      await page.waitForSelector('#sheet [data-m="merge"]');
      assert.ok(/Importer 2 fiche/.test(await page.locator('#sheet').textContent()));
      await page.click('#sheet [data-m="merge"]');
      await page.waitForTimeout(500);
      assert.ok(/2 fiche\(s\) sur ce/.test(await page.locator('#toast').textContent()) || /2 fiche\(s\)/.test(await text(page)));
      await page.goto(BASE + '#/'); await page.waitForSelector('.client-item');
      assert.strictEqual(await page.locator('.client-item').count(), 2);
      const t = await text(page);
      assert.ok(/Rex · Pia/.test(t) && /Zoé/.test(t));
      // fusion répétée : pas de doublon
      await page.goto(BASE + '#/reglages'); await page.waitForSelector('#imp', { state: 'attached' });
      await page.setInputFiles('#imp', { name: 's.json', mimeType: 'application/json', buffer: Buffer.from(json) });
      await page.click('#sheet [data-m="merge"]'); await page.waitForTimeout(400);
      await page.goto(BASE + '#/'); await page.waitForSelector('.client-item');
      assert.strictEqual(await page.locator('.client-item').count(), 2, 'pas de doublon à la 2e fusion');
      // persisté après rechargement
      await page.reload(); await page.waitForSelector('.client-item');
      assert.strictEqual(await page.locator('.client-item').count(), 2);
      // fiche importée intacte
      await page.locator('.client-item', { hasText: 'Un EXPORT' }).click(); await page.waitForSelector('.hero');
      assert.strictEqual(await page.locator('.hero-animal').count(), 2);
    });
  });
  await test('9b. Import : fichier invalide refusé proprement', async () => {
    await withApp(async (page) => {
      await page.goto(BASE + '#/reglages'); await page.waitForSelector('#imp', { state: 'attached' });
      await page.setInputFiles('#imp', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('pas du json') });
      await page.waitForTimeout(300);
      assert.ok(/illisible|valide/.test(await page.locator("#toast").textContent()));
      await page.setInputFiles('#imp', { name: 'y.json', mimeType: 'application/json', buffer: Buffer.from('{"foo":1}') });
      await page.waitForTimeout(300);
      assert.ok(/illisible|valide/.test(await page.locator('#toast').textContent()));
    });
  });

  /* 10 */
  await test('11. Stockage abîmé : visite nulle, réglages invalides, fiche sans id, photo perdue → l\'appli démarre', async () => {
    await withApp(async (page) => {
      await page.evaluate(() => {
        localStorage.setItem('mp-fiches-v1', JSON.stringify({ version: 1, settings: 'x', done: [], savedAt: new Date().toISOString(), clients: [
          { id: 'z1', nom: 'NULLVISITE', tel: '0600000001', visites: [null, 'x', { du: '2026-01-01', au: '2026-01-05' }], animaux: [{ id: 'z1a', nom: 'Bob', espece: 'Chien', photo: 'idb', naissance: '0001-01-01' }] },
          { nom: 'SANSID', tel: '0600000002', animaux: [{ nom: 'Mimi', espece: 'Chat', naissance: '3000-01-01' }] }] }));
      });
      await page.reload();
      await page.waitForSelector('.client-item');
      assert.strictEqual(await page.locator('.client-item').count(), 2);
      assert.strictEqual(await page.locator('img[src="idb"]').count(), 0, 'image cassée « idb » affichée');
      await page.locator('.client-item', { hasText: 'SANSID' }).click();
      await page.waitForSelector('.hero');
      assert.ok(!/undefined/.test(page.url()), 'lien vers /client/undefined');
      assert.ok((await page.locator('.hero').textContent()).includes('Mimi'));
      await page.goto(BASE + '#/relances');
      await page.waitForSelector('.wrap');
      assert.ok(!(await page.locator('body').textContent()).includes('Anniversaire de Bob'), 'anniversaire généré pour une date de naissance absurde');
      await page.goto(BASE + '#/reglages');
      await page.waitForSelector('#s-key');
      assert.ok((await page.inputValue('#s-key')).length > 8, 'clé non générée (réglages invalides)');
    });
  });

  await test('12. Deux onglets : l\'ancien se met en pause sans rien perdre, « Continuer ici » reprend la main', async () => {
    const ctx = await newCtx();
    try {
      const a = await newPage(ctx);
      await seed(a, [mkClient({ id: 'tA', nom: 'ALPHA' }), mkClient({ id: 'tB', nom: 'BRAVO' })]);
      await a.goto(BASE + '#/edit/tA'); await a.waitForSelector('#form');
      await a.fill('#c-prenom', 'Alice');            // modification encore en attente (< 250 ms)
      const b = await newPage(ctx); await b.goto(BASE); await b.waitForSelector('.client-item');
      await a.waitForSelector('.lock-screen', { timeout: 3000 });
      assert.strictEqual(await b.locator('.lock-screen').count(), 0, 'le nouvel onglet ne doit pas être en pause');
      assert.ok((await b.textContent('#list, body')).includes('Alice'), 'la saisie en attente de l\'ancien onglet doit être enregistrée');
      // l'onglet en pause n'écrit plus rien
      await a.evaluate(() => { MP_STORE.clients()[0].prenom = 'ECRASE'; return MP_STORE.save(true); });
      await b.goto(BASE + '#/edit/tB'); await b.waitForSelector('#form');
      await b.fill('#c-prenom', 'Bob'); await b.waitForTimeout(600);
      // reprise de la main dans A : il voit les données de B, B se met en pause
      await a.click('#take-over'); await a.waitForSelector('.client-item, #form');
      await b.waitForSelector('.lock-screen', { timeout: 3000 });
      const st = await a.evaluate(() => MP_STORE.clients().map(x => x.nom + ':' + (x.prenom || '')).sort().join('|'));
      assert.strictEqual(st, 'ALPHA:Alice|BRAVO:Bob');
    } finally { await ctx.close(); }
  });

  await test('10. Aucune erreur console / pageerror pendant toute la suite', async () => {
    assert.deepStrictEqual(consoleErrors.map(e => '[' + e.test + '] ' + e.kind + ': ' + e.text), []);
  });

  await browser.close();
  const failed = results.filter(r => !r.ok);
  console.log('\n' + results.length + ' tests, ' + (results.length - failed.length) + ' réussis, ' + failed.length + ' échec(s)');
  failed.forEach(f => console.log(' - ' + f.name));
  process.exit(failed.length ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(2); });
