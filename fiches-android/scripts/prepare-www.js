/* Copie l'application web (../fiches) dans www/ et y ajoute le runtime Capacitor
   (aucun bundler : scripts classiques chargés avant js/native.js). */
'use strict';
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const src = path.join(root, '..', 'fiches');
const out = path.join(root, 'www');

fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(src, out, { recursive: true, filter: (p) => !/[\\/](tests|sw\.js)$/.test(p) && !p.includes(`${path.sep}tests${path.sep}`) });

const cap = path.join(out, 'capacitor');
fs.mkdirSync(cap, { recursive: true });
const files = {
  'core.js': '@capacitor/core/dist/capacitor.js',
  'app.js': '@capacitor/app/dist/plugin.js',
  'filesystem.js': '@capacitor/filesystem/dist/plugin.js',
  'share.js': '@capacitor/share/dist/plugin.js',
  'local-notifications.js': '@capacitor/local-notifications/dist/plugin.js'
};
for (const [dst, mod] of Object.entries(files)) {
  fs.copyFileSync(require.resolve(mod, { paths: [root] }), path.join(cap, dst));
}
const indexPath = path.join(out, 'index.html');
let html = fs.readFileSync(indexPath, 'utf8');
const tags = Object.keys(files).map((f) => `  <script src="capacitor/${f}"></script>`).join('\n');
const anchor = /(\s*)<script src="js\/native\.js[^"]*"><\/script>/;
if (!anchor.test(html)) throw new Error('index.html : balise js/native.js introuvable');
html = html.replace(anchor, `\n${tags}$&`);
html = html.replace('<link rel="manifest" href="manifest.webmanifest">', '');
fs.writeFileSync(indexPath, html);
console.log('www/ prêt :', fs.readdirSync(out).join(', '));
