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
  'synapse.js': '@capacitor/synapse/dist/synapse.js',
  'app.js': '@capacitor/app/dist/plugin.js',
  'filesystem.js': '@capacitor/filesystem/dist/plugin.js',
  'share.js': '@capacitor/share/dist/plugin.js',
  'local-notifications.js': '@capacitor/local-notifications/dist/plugin.js'
};
for (const [dst, mod] of Object.entries(files)) {
  const direct = path.join(root, 'node_modules', mod);
  const file = fs.existsSync(direct) ? direct : path.join(root, 'node_modules', '@capacitor', 'filesystem', 'node_modules', mod);
  if (!fs.existsSync(file)) throw new Error('Introuvable : ' + mod);
  fs.copyFileSync(file, path.join(cap, dst));
}
// filesystem/plugin.js attend un global « synapse » (la lib s'expose sous « outsystemsSynapse »)
fs.writeFileSync(path.join(cap, 'synapse-shim.js'), 'window.synapse = window.outsystemsSynapse;\n');
const order = ['core.js', 'synapse.js', 'synapse-shim.js', 'app.js', 'filesystem.js', 'share.js', 'local-notifications.js'];
const indexPath = path.join(out, 'index.html');
let html = fs.readFileSync(indexPath, 'utf8');
const tags = order.map((f) => `  <script src="capacitor/${f}"></script>`).join('\n');
const anchor = /(\s*)<script src="js\/native\.js[^"]*"><\/script>/;
if (!anchor.test(html)) throw new Error('index.html : balise js/native.js introuvable');
html = html.replace(anchor, `\n${tags}$&`);
html = html.replace('<link rel="manifest" href="manifest.webmanifest">', '');
fs.writeFileSync(indexPath, html);
console.log('www/ prêt :', fs.readdirSync(out).join(', '));
