/* Test de bout en bout DANS l'application Android (WebView réelle, émulateur CI).
   Se connecte à la WebView via le protocole de débogage Chrome (APK debug). */
'use strict';
const { chromium } = require('playwright-core');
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
  sh(`adb shell monkey -p ${pkg} -c android.intent.category.LAUNCHER 1`);
  let pid = '';
  for (let i = 0; i < 30 && !pid; i++) { await sleep(1000); try { pid = sh(`adb shell pidof ${pkg}`); } catch (e) { /* attente */ } }
  check('application lancée', pid, 'pid ' + pid);
  let sock = '';
  for (let i = 0; i < 30 && !sock; i++) {
    await sleep(1000);
    const u = sh('adb shell cat /proc/net/unix');
    const m = u.match(/@(webview_devtools_remote_\d+)/);
    if (m) sock = m[1];
  }
  check('WebView débogable trouvée', sock, sock);
  sh(`adb forward tcp:9222 localabstract:${sock}`);
  await sleep(1500);
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
  const page = browser.contexts()[0].pages()[0];
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.waitForSelector('#new', { timeout: 30000 });
  sh(`adb exec-out screencap -p > ${out}/01-accueil.png`);

  const native = await page.evaluate(() => ({
    native: !!(window.Capacitor && Capacitor.isNativePlatform()),
    platform: window.Capacitor && Capacitor.getPlatform(),
    mp: window.MP_NATIVE && MP_NATIVE.isNative,
    plugins: ['App', 'Filesystem', 'Share', 'LocalNotifications'].filter((p) => window.Capacitor && Capacitor.isPluginAvailable(p))
  }));
  check('runtime natif Capacitor', native.native && native.mp && native.platform === 'android', JSON.stringify(native));
  check('4 plugins natifs disponibles', native.plugins.length === 4, native.plugins.join(','));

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
  sh(`adb exec-out screencap -p > ${out}/02-formulaire.png`);
  await page.click('#acc-c-urgence .acc-head');
  await page.click('#acc-c-urgence [data-f="consentEmail"] .chip:text-is("Oui")');
  await page.click('#done');
  await page.waitForSelector('.hero');
  sh(`adb exec-out screencap -p > ${out}/03-fiche.png`);
  check('fiche enregistrée et affichée', await page.isVisible('text=Routine de Kim'));

  // Persistance : on tue l'app et on la relance
  sh(`adb shell am force-stop ${pkg}`);
  await sleep(1500);
  try { await browser.close(); } catch (e) { /* noop */ }
  sh(`adb shell monkey -p ${pkg} -c android.intent.category.LAUNCHER 1`);
  let sock2 = '';
  for (let i = 0; i < 30 && !sock2; i++) {
    await sleep(1000);
    const m = sh('adb shell cat /proc/net/unix').match(/@(webview_devtools_remote_\d+)/);
    if (m && m[1] !== sock) sock2 = m[1];
  }
  sh(`adb forward --remove-all`);
  sh(`adb forward tcp:9223 localabstract:${sock2}`);
  await sleep(1500);
  const b2 = await chromium.connectOverCDP('http://127.0.0.1:9223');
  const p2 = b2.contexts()[0].pages()[0];
  await p2.waitForSelector('.client-item', { timeout: 30000 });
  check('données conservées après redémarrage', (await p2.textContent('.client-item')).includes('HENRY'));

  // Relances : anniversaire aujourd'hui
  await p2.evaluate(() => { location.hash = '#/relances'; });
  await p2.waitForSelector('.rel');
  check('relance anniversaire du jour', await p2.isVisible('text=Anniversaire de Kim'));
  sh(`adb exec-out screencap -p > ${out}/04-relances.png`);

  // Plugins natifs réellement appelables
  const perm = await p2.evaluate(() => Capacitor.Plugins.LocalNotifications.checkPermissions().then((r) => r.display).catch((e) => 'ERR ' + e.message));
  check('LocalNotifications répond', !String(perm).startsWith('ERR'), perm);
  const fsw = await p2.evaluate(() => Capacitor.Plugins.Filesystem.writeFile({ path: 't.json', data: btoa('{}'), directory: 'CACHE' }).then((r) => r.uri).catch((e) => 'ERR ' + e.message));
  check('Filesystem écrit un fichier', !String(fsw).startsWith('ERR'), fsw);

  await p2.evaluate(() => { location.hash = '#/reglages'; });
  await sleep(800);
  sh(`adb exec-out screencap -p > ${out}/05-reglages.png`);
  check('aucune erreur JavaScript', errors.length === 0, errors.join(' | '));
  fs.writeFileSync(`${out}/results.json`, JSON.stringify(results, null, 2));
  try { await b2.close(); } catch (e) { /* noop */ }
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} vérifications OK`);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => {
  console.error('ERREUR', e);
  try { sh(`adb exec-out screencap -p > ${out}/erreur.png`); } catch (x) { /* noop */ }
  fs.writeFileSync(`${out}/results.json`, JSON.stringify(results.concat([{ name: 'exception', ok: false, info: String(e) }]), null, 2));
  process.exit(1);
});
