// Copies the web app (one level up) into ./app so it ships inside the .exe
const fs = require('fs'), path = require('path');
const { APP_FILE } = require('./updater.js');
const root = path.join(__dirname, '..'), out = path.join(__dirname, 'app');
fs.rmSync(out, { recursive: true, force: true });
let n = 0;
(function walk(rel) {
  for (const name of fs.readdirSync(path.join(root, rel))) {
    const r = rel ? rel + '/' + name : name, full = path.join(root, r);
    if (fs.statSync(full).isDirectory()) { if (!/^(desktop|node_modules|tests|tools|assets|signing|www|android)$/.test(r) && !name.startsWith('.')) walk(r); continue }
    if (!APP_FILE(r)) continue;
    fs.mkdirSync(path.dirname(path.join(out, r)), { recursive: true }); fs.copyFileSync(full, path.join(out, r)); n++;
  }
})('');
console.log(n + ' app files copied into desktop/app');
