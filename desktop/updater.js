// Self-update (CLEARSCAN): the app keeps a copy of the newest CLEARSCAN files from GitHub in its own folder and opens
// that copy instead of the one built into the .exe. Only changed files are downloaded (compared by
// GitHub's file fingerprint), and a copy is only used once every file has arrived and checks out.
// The built-in copy is always the fallback.
const fs = require('fs'), path = require('path'), crypto = require('crypto');

const REPO = 'fabianhotshotslewis-jpg/clearscan', BRANCH = 'main';
// the web app's own files: everything except the Windows shell, GitHub settings and notes
const APP_FILE = p => !/^(desktop|\.github|node_modules|tests|tools|assets|signing|www|android)\//.test(p) && !/^\./.test(p) && !/\.md$/i.test(p) && !/^(package(-lock)?|capacitor\.config)\.json$/.test(p) && /\.(html|js|css|json|png|ico|txt|wasm)$/i.test(p);
const gitSha = buf => crypto.createHash('sha1').update(Buffer.concat([Buffer.from('blob ' + buf.length + '\0'), buf])).digest('hex');
const H = { 'User-Agent': 'CLEARSCAN-desktop', Accept: 'application/vnd.github+json' };

function listFiles(dir) { const out = []; (function walk(rel) { for (const n of fs.readdirSync(path.join(dir, rel))) { const r = rel ? rel + '/' + n : n, f = path.join(dir, r); if (fs.statSync(f).isDirectory()) walk(r); else if (APP_FILE(r)) out.push(r) } })(''); return out }
function looksValid(dir) { try { const t = fs.readFileSync(path.join(dir, 'index.html'), 'utf8'); return t.includes('CLEARSCAN') && t.trim().endsWith('</html>') && fs.existsSync(path.join(dir, 'pdf.min.js')) && fs.existsSync(path.join(dir, 'tesseract.min.js')) } catch (e) { return false } }

// Which folder to open: the downloaded update, unless the .exe was rebuilt after it was made.
function pickRoot(userData, bundledDir, appVersion) {
  const dir = path.join(userData, 'app-update');
  try { const meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8')); if (meta.shell === appVersion + ':' + bundledStamp(bundledDir) && looksValid(dir)) return { dir, meta, cached: true } } catch (e) { /* none */ }
  return { dir: bundledDir, meta: null, cached: false };
}
function bundledStamp(bundledDir) { try { return gitSha(fs.readFileSync(path.join(bundledDir, 'index.html'))).slice(0, 12) } catch (e) { return '' } }

// Bring the copy up to date with GitHub. Resolves { updated, commit, error } and never throws.
async function checkForUpdate(fetchFn, userData, bundledDir, appVersion, currentRoot) {
  try {
    const head = await fetchFn(`https://api.github.com/repos/${REPO}/commits/${BRANCH}`, { headers: H, cache: 'no-store' });
    if (!head.ok) return { updated: false, error: 'GitHub answered HTTP ' + head.status };
    const commit = (await head.json()).sha;
    const cur = currentRoot.meta;
    if (cur && cur.commit === commit) return { updated: false, commit };
    const tr = await fetchFn(`https://api.github.com/repos/${REPO}/git/trees/${commit}?recursive=1`, { headers: H, cache: 'no-store' });
    if (!tr.ok) return { updated: false, error: 'GitHub answered HTTP ' + tr.status };
    const tree = (await tr.json()).tree.filter(e => e.type === 'blob' && APP_FILE(e.path));
    if (!tree.some(e => e.path === 'index.html')) return { updated: false, error: 'the repository has no index.html' };
    // what we already have, by fingerprint
    const have = {}; for (const r of listFiles(currentRoot.dir)) have[r] = gitSha(fs.readFileSync(path.join(currentRoot.dir, r)));
    if (!cur && tree.every(e => have[e.path] === e.sha)) { writeMeta(path.join(userData, 'app-update'), null, commit, appVersion, bundledDir); return { updated: false, commit } }
    const stage = path.join(userData, 'app-update-new'); fs.rmSync(stage, { recursive: true, force: true }); fs.mkdirSync(stage, { recursive: true });
    let got = 0;
    for (const e of tree) {
      const dest = path.join(stage, e.path); fs.mkdirSync(path.dirname(dest), { recursive: true });
      if (have[e.path] === e.sha) { fs.copyFileSync(path.join(currentRoot.dir, e.path), dest); continue }
      const r = await fetchFn(`https://raw.githubusercontent.com/${REPO}/${commit}/${e.path.split('/').map(encodeURIComponent).join('/')}`, { cache: 'no-store' });
      if (!r.ok) throw new Error('could not download ' + e.path + ' (HTTP ' + r.status + ')');
      const buf = Buffer.from(await r.arrayBuffer());
      if (gitSha(buf) !== e.sha) throw new Error(e.path + ' arrived damaged');
      fs.writeFileSync(dest, buf); got++;
    }
    if (!looksValid(stage)) throw new Error('the downloaded files are not a complete CLEARSCAN app');
    writeMeta(stage, true, commit, appVersion, bundledDir);
    const dir = path.join(userData, 'app-update'), old = path.join(userData, 'app-update-old');
    fs.rmSync(old, { recursive: true, force: true });
    if (fs.existsSync(dir)) fs.renameSync(dir, old);
    fs.renameSync(stage, dir); fs.rmSync(old, { recursive: true, force: true });
    return { updated: got > 0, commit, files: got };
  } catch (e) { return { updated: false, error: String(e && e.message || e) } }
}
function writeMeta(dir, full, commit, appVersion, bundledDir) { if (full === null) return; fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify({ commit, shell: appVersion + ':' + bundledStamp(bundledDir), at: new Date().toISOString() })) }
function clearCache(userData) { try { fs.rmSync(path.join(userData, 'app-update'), { recursive: true, force: true }) } catch (e) { /* ignore */ } }

module.exports = { pickRoot, checkForUpdate, clearCache, APP_FILE, REPO };
