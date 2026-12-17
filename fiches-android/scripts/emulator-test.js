/* Test de bout en bout DANS l'application Android (WebView réelle, émulateur CI).
   Pilote la WebView via l API Android de Playwright (APK debug). */
'use strict';
const { _android } = require('playwright-core');
const { execSync } = require('child_process');
const fs = require('fs');
const sh = (c) => execSync(c, { encoding: 'utf8' }).trim();
const out = process.env.OUT || 'emulator-results';
fs.mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, info) => { results.push({ name, ok: !!ok, info }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (info ? ' — ' + info : '')); };

(async () => {
  const pkg = 'com.missionpoilus.fiches';
  const [device] = await _android.devices();
  check('émulateur connecté', device, device && device.model());
  const shot = (name) => device.screenshot({ path: `${out}/${name}.png` });
  const launch = async () => {
    await device.shell(`monkey -p ${pkg} -c android.intent.category.LAUNCHER 1`);
    const wv = await device.webView({ pkg }, { timeout: 60000 });
    const pg = await wv.page();
    pg.on('pageerror', (e) => errors.push(e.message));
    pg.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    return pg;
  };
  const errors = [];
  const page = await launch();
  check('application lancée + WebView connectée', page);
  await page.waitForSelector('#new', { timeout: 30000 });
  await shot('01-accueil');

  // Saisie d'une fiche complète
  await page.click('#new');
  await page.waitForSelector('#form');
  await page.fill('#c-nom', 'HENRY');
  await page.fill('#c-prenom', 'Anne');
  await page.fill('#c-tel', '0612345678');
  await page.fill('#c-email', 'a.henry@example.fr');
  await page.click('#acc-a0-identite .acc-head');
  await page.fill('#a0-nom', 'Kim');
  await page.click('#acc-a0-identite .chip:text-is("Chien")');
  await page.click('#acc-a0-identite .chip:text-is("Femelle")');
  const d = new Date(); d.setFullYear(d.getFullYear() - 15);
  await page.fill('#a0-naissance', d.toISOString().slice(0, 10));
  await shot('02-formulaire');
  await page.click('#acc-c-urgence .acc-head');
  await page.click('#acc-c-urgence [data-f="consentEmail"] .chip:text-is("Oui")');
  await page.click('#done');
  await page.waitForSelector('.hero');
  await shot('03-fiche');
  check('fiche enregistrée et affichée', await page.isVisible('text=Routine de Kim'));

  // Persistance : on tue l'app et on la relance
  await sleep(1500);
  await device.shell(`am force-stop ${pkg}`);
  await sleep(1500);
  const p2 = await launch();
  await p2.waitForSelector('.client-item', { timeout: 30000 });
  check('données conservées après redémarrage', (await p2.textContent('.client-item')).includes('HENRY'));

  // Relances : anniversaire aujourd'hui
  await p2.evaluate(() => { location.hash = '#/relances'; });
  await p2.waitForSelector('.rel');
  check('relance anniversaire du jour', await p2.isVisible('text=Anniversaire de Kim'));
  await shot('04-relances');

  // Plugins natifs réellement appelables
  const perm = await p2.evaluate(() => Capacitor.Plugins.LocalNotifications.checkPermissions().then((r) => r.display).catch((e) => 'ERR ' + e.message));
  check('LocalNotifications répond', !String(perm).startsWith('ERR'), perm);
  const fsw = await p2.evaluate(() => Capacitor.Plugins.Filesystem.writeFile({ path: 't.json', data: btoa('{}'), directory: 'CACHE' }).then((r) => r.uri).catch((e) => 'ERR ' + e.message));
  check('Filesystem écrit un fichier', !String(fsw).startsWith('ERR'), fsw);

  await p2.evaluate(() => { location.hash = '#/reglages'; });
  await sleep(800);
  await shot('05-reglages');
  check('aucune erreur JavaScript', errors.length === 0, errors.join(' | '));
  fs.writeFileSync(`${out}/results.json`, JSON.stringify(results, null, 2));
  try { await device.close(); } catch (e) { /* noop */ }
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} vérifications OK`);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => {
  console.error('ERREUR', e);
  try { sh(`adb exec-out screencap -p > ${out}/erreur.png`); } catch (x) { /* noop */ }
  fs.writeFileSync(`${out}/results.json`, JSON.stringify(results.concat([{ name: 'exception', ok: false, info: String(e) }]), null, 2));
  process.exit(1);
});
