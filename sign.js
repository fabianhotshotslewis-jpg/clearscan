// CLEARSCAN — sign a PDF: place your signature, initials, date and text on any page and save a signed copy.
// Everything happens on this device. The saved PDF is the original with the signature drawn onto the page.
{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = { get(k) { try { return localStorage.getItem(k) } catch (e) { return null } }, set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v) } catch (e) { } } };
const G = { file: null, bytes: null, pdf: null, pages: [], items: [], sel: null, kind: 'sig', obs: null };
let uid = 0;
const msg = t => { $('sgMsg').textContent = t };

/* ---------- open ---------- */
$('bSign').onclick = () => { if (window.CS_FILE) openSign(window.CS_FILE); else $('fSign').click() };
$('fSign').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) openSign(f) };
$('sgOpen').onclick = () => $('fSign').click();
$('sgClose').onclick = () => { if (G.items.length && !confirm('Close without saving? The signatures you placed will be lost.')) return; closeSign() };
function closeSign() { $('sgn').classList.add('hide'); document.body.style.overflow = ''; G.obs?.disconnect(); G.items = []; G.sel = null; $('sgPages').innerHTML = '' }
async function openSign(f) {
  $('sgn').classList.remove('hide'); document.body.style.overflow = 'hidden'; $('sgName').textContent = f.name; msg('Opening ' + f.name + '…');
  G.obs?.disconnect(); G.items = []; G.sel = null; $('sgPages').innerHTML = '';
  try { G.bytes = new Uint8Array(await f.arrayBuffer()); G.pdf = await pdfjsLib.getDocument({ data: G.bytes.slice() }).promise; G.file = f }
  catch (e) { msg('That file could not be opened as a PDF.'); return }
  G.pages = [];
  for (let n = 1; n <= G.pdf.numPages; n++) { const pg = await G.pdf.getPage(n), vp = pg.getViewport({ scale: 1 }); G.pages.push({ n, pg, vp, el: null, drawn: false }) }
  G.obs = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) drawPage(+e.target.dataset.n) }, { root: $('sgBody'), rootMargin: '600px' });
  for (const p of G.pages) {
    const el = document.createElement('div'); el.className = 'sgpage'; el.dataset.n = p.n; el.style.aspectRatio = p.vp.width + ' / ' + p.vp.height;
    el.innerHTML = '<canvas></canvas><div class="sglayer"></div><span class="sgpn">Page ' + p.n + ' of ' + G.pages.length + '</span>';
    $('sgPages').appendChild(el); p.el = el; G.obs.observe(el);
    el.querySelector('.sglayer').addEventListener('pointerdown', e => { if (e.target.classList.contains('sglayer')) select(null) });
  }
  new ResizeObserver(() => { for (const p of G.pages) if (p.drawn) { p.drawn = false; drawPage(p.n) } renderItems() }).observe($('sgPages'));
  msg(G.pages.length + (G.pages.length === 1 ? ' page' : ' pages') + '. Scroll to the page, then press Add signature.'); sync();
}
async function drawPage(n) {
  const p = G.pages[n - 1]; if (!p || p.drawn) return; p.drawn = true;
  const c = p.el.querySelector('canvas'), w = p.el.clientWidth, dpr = Math.min(devicePixelRatio || 1, 2), sc = w / p.vp.width * dpr, vp = p.pg.getViewport({ scale: sc });
  c.width = Math.round(vp.width); c.height = Math.round(vp.height);
  try { await p.pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise } catch (e) { /* page changed size mid-draw */ }
}
const scaleOf = p => p.el.clientWidth / p.vp.width;   // screen px per PDF point

/* ---------- items ---------- */
function visiblePage() { const box = $('sgBody').getBoundingClientRect(); let best = G.pages[0], ba = -1; for (const p of G.pages) { const r = p.el.getBoundingClientRect(), a = Math.max(0, Math.min(r.bottom, box.bottom) - Math.max(r.top, box.top)); if (a > ba) { ba = a; best = p } } return best }
function addItem(it, page) {
  const p = page || visiblePage(); it.id = ++uid; it.page = p.n;
  if (it.x == null) { const box = $('sgBody').getBoundingClientRect(), r = p.el.getBoundingClientRect(), s = scaleOf(p), cy = (Math.max(box.top, r.top) + Math.min(box.bottom, r.bottom)) / 2; it.x = Math.max(4, (p.vp.width - it.w) / 2); it.y = Math.max(4, Math.min(p.vp.height - it.h - 4, (cy - r.top) / s - it.h / 2)) }
  G.items.push(it); renderItems(); select(it.id); sync(); return it;
}
function addImage(src, kind, page, pos) {
  const im = new Image(); im.onload = () => {
    const p = page || visiblePage(), w0 = kind === 'ini' ? 70 : 160, h = w0 * im.naturalHeight / im.naturalWidth, w = h > (kind === 'ini' ? 40 : 60) ? (kind === 'ini' ? 40 : 60) * im.naturalWidth / im.naturalHeight : w0;
    addItem({ type: 'img', kind, src, w, h: w * im.naturalHeight / im.naturalWidth, ...(pos || {}) }, p);
  }; im.src = src;
}
function addText(text, size) { const s = size || 11; const it = addItem({ type: 'text', text, size: s, w: Math.max(40, measure(text, s) + 6), h: s * 1.35 }); if (!text) setTimeout(() => focusText(it.id), 30) }
const mctx = document.createElement('canvas').getContext('2d');
const measure = (t, s) => { mctx.font = s + 'px Helvetica, Arial, sans-serif'; return Math.max(...String(t || ' ').split('\n').map(l => mctx.measureText(l || ' ').width)) };
function renderItems() {
  for (const p of G.pages) { const L = p.el.querySelector('.sglayer'); L.querySelectorAll('.sgit').forEach(e => { if (!G.items.some(i => i.id === +e.dataset.id)) e.remove() }) }
  for (const it of G.items) {
    const p = G.pages[it.page - 1], s = scaleOf(p), L = p.el.querySelector('.sglayer'); let el = L.querySelector('[data-id="' + it.id + '"]');
    if (!el) {
      el = document.createElement('div'); el.className = 'sgit'; el.dataset.id = it.id;
      el.innerHTML = (it.type === 'img' ? '<img alt="" draggable="false" src="' + it.src + '">' : '<div class="sgtx" spellcheck="false"></div>') + '<button class="sgx" aria-label="Remove" title="Remove">×</button><span class="sgrs" title="Drag to resize"></span>';
      if (it.type === 'text') { const tx = el.querySelector('.sgtx'); tx.textContent = it.text; tx.oninput = () => { it.text = tx.innerText.replace(/\n$/, ''); it.w = Math.max(40, measure(it.text, it.size) + 6); it.h = it.size * 1.35 * Math.max(1, it.text.split('\n').length); place(el, it) }; tx.onblur = () => { tx.contentEditable = 'false'; if (!it.text.trim()) remove(it.id) } }
      el.querySelector('.sgx').onclick = e => { e.stopPropagation(); remove(it.id) };
      drag(el, it); L.appendChild(el);
    }
    place(el, it); el.classList.toggle('on', G.sel === it.id);
  }
}
function place(el, it) { const p = G.pages[it.page - 1], s = scaleOf(p); Object.assign(el.style, { left: it.x * s + 'px', top: it.y * s + 'px', width: it.w * s + 'px', height: it.h * s + 'px' }); if (it.type === 'text') { const tx = el.querySelector('.sgtx'); tx.style.fontSize = it.size * s + 'px'; tx.style.lineHeight = 1.35 * it.size * s + 'px' } }
function select(id) { G.sel = id; document.querySelectorAll('.sgit').forEach(e => e.classList.toggle('on', +e.dataset.id === id)) }
function remove(id) { G.items = G.items.filter(i => i.id !== id); if (G.sel === id) G.sel = null; renderItems(); sync() }
function focusText(id) { const el = document.querySelector('.sgit[data-id="' + id + '"] .sgtx'); if (!el) return; el.contentEditable = 'true'; el.focus(); const r = document.createRange(); r.selectNodeContents(el); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r) }
function drag(el, it) {
  let st = null;
  el.addEventListener('dblclick', () => { if (it.type === 'text') focusText(it.id) });
  el.addEventListener('pointerdown', e => {
    if (e.target.classList.contains('sgx') || e.target.isContentEditable) return;
    e.preventDefault(); const was = G.sel === it.id; select(it.id); el.setPointerCapture(e.pointerId);
    st = { x: e.clientX, y: e.clientY, ix: it.x, iy: it.y, iw: it.w, ih: it.h, is: it.size, rs: e.target.classList.contains('sgrs'), moved: false, was };
  });
  el.addEventListener('pointermove', e => {
    if (!st) return; const p = G.pages[it.page - 1], s = scaleOf(p), dx = (e.clientX - st.x) / s, dy = (e.clientY - st.y) / s; if (Math.abs(dx) + Math.abs(dy) > 1.5) st.moved = true;
    if (st.rs) { const k = Math.max(0.15, (st.iw + dx) / st.iw); it.w = st.iw * k; it.h = st.ih * k; if (it.type === 'text') it.size = Math.max(4, st.is * k) }
    else { it.x = Math.max(0, Math.min(p.vp.width - it.w, st.ix + dx)); it.y = Math.max(0, Math.min(p.vp.height - it.h, st.iy + dy)) }
    place(el, it);
  });
  const end = () => { if (st && it.type === 'text' && !st.moved && st.was) focusText(it.id); st = null };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', () => { st = null });
}
document.addEventListener('keydown', e => { if ($('sgn').classList.contains('hide') || !G.sel || e.target.isContentEditable || e.target.closest('input,textarea,select')) return; if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(G.sel) } });

/* ---------- toolbar ---------- */
const today = () => { const d = new Date(); return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear() };
$('sgSig').onclick = () => { const s = store.get('cs-sig'); if (s) addImage(s, 'sig'); else openPad('sig') };
$('sgIni').onclick = () => { const s = store.get('cs-ini'); if (s) addImage(s, 'ini'); else openPad('ini') };
$('sgDate').onclick = () => addText(today(), 11);
$('sgText').onclick = () => addText('', 11);
$('sgEvery').onclick = () => {
  const s = store.get('cs-ini'); if (!s) return openPad('ini');
  const ref = G.items.find(i => i.id === G.sel && i.kind === 'ini') || [...G.items].reverse().find(i => i.kind === 'ini');
  const pos = ref ? p => ({ x: ref.x / G.pages[ref.page - 1].vp.width * p.vp.width, y: ref.y / G.pages[ref.page - 1].vp.height * p.vp.height }) : p => ({ x: p.vp.width - 100, y: p.vp.height - 60 });
  let n = 0; for (const p of G.pages) if (!G.items.some(i => i.kind === 'ini' && i.page === p.n)) { addImage(s, 'ini', p, pos(p)); n++ }
  msg(n ? 'Initials put on ' + n + ' more page' + (n > 1 ? 's' : '') + ', in the same spot.' : 'Every page already has your initials.');
};
$('sgMine').onclick = () => openPad('sig');
function sync() { const has = G.items.length; $('sgSave').disabled = !has; $('sgEvery').disabled = !G.pages.length || G.pages.length < 2 }

/* ---------- signature pad ---------- */
const pad = $('padCan'), px = pad.getContext('2d'); let ink = '#0b1f6b', strokes = [], cur = null, padKind = 'sig', tab = 'draw', upImg = null;
function openPad(kind) {
  padKind = kind; $('padTitle').textContent = kind === 'ini' ? 'Your initials' : 'Your signature'; $('padName').placeholder = kind === 'ini' ? 'Your initials, e.g. F.L.' : 'Your full name';
  const saved = store.get(kind === 'ini' ? 'cs-ini' : 'cs-sig'); $('padSaved').innerHTML = saved ? '<span>Saved on this device:</span><img alt="" src="' + saved + '"><button id="padForget">Remove it</button>' : '';
  if (saved) $('padForget').onclick = () => { store.set(kind === 'ini' ? 'cs-ini' : 'cs-sig', null); openPad(kind) };
  strokes = []; upImg = null; $('padUpPrev').innerHTML = ''; setTab(tab); $('dPad').classList.remove('hide'); sizePad();
}
function setTab(t) { tab = t; document.querySelectorAll('[data-pt]').forEach(b => b.setAttribute('aria-pressed', b.dataset.pt === t)); for (const k of ['draw', 'type', 'up']) $('pt-' + k).classList.toggle('hide', k !== t); if (t === 'draw') sizePad(); if (t === 'type') typePrev() }
document.querySelectorAll('[data-pt]').forEach(b => b.onclick = () => setTab(b.dataset.pt));
function sizePad() { const w = pad.clientWidth || 560, dpr = Math.min(devicePixelRatio || 1, 2); pad.width = w * dpr; pad.height = w * 0.34 * dpr; pad.style.height = w * 0.34 + 'px'; redraw() }
function redraw() { px.setTransform(1, 0, 0, 1, 0, 0); px.clearRect(0, 0, pad.width, pad.height); const k = pad.width / (pad.clientWidth || 1); px.setTransform(k, 0, 0, k, 0, 0); px.strokeStyle = '#c4c8d4'; px.lineWidth = 1; px.beginPath(); const by = pad.clientHeight * 0.75; px.moveTo(16, by); px.lineTo(pad.clientWidth - 16, by); px.stroke(); for (const s of strokes) stroke(s) }
function stroke(s) { px.strokeStyle = s.c; px.lineCap = px.lineJoin = 'round'; if (s.p.length === 1) { px.fillStyle = s.c; px.beginPath(); px.arc(s.p[0][0], s.p[0][1], s.w / 2, 0, 7); px.fill(); return } for (let i = 1; i < s.p.length; i++) { const a = s.p[i - 1], b = s.p[i]; px.lineWidth = s.w * (0.65 + 0.7 * (b[2] ?? 0.5)); px.beginPath(); const m0 = i > 1 ? [(s.p[i - 2][0] + a[0]) / 2, (s.p[i - 2][1] + a[1]) / 2] : a, m1 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; px.moveTo(m0[0], m0[1]); px.quadraticCurveTo(a[0], a[1], m1[0], m1[1]); px.stroke() } }
pad.addEventListener('pointerdown', e => { e.preventDefault(); pad.setPointerCapture(e.pointerId); const r = pad.getBoundingClientRect(); cur = { c: ink, w: 2.6, p: [[e.clientX - r.left, e.clientY - r.top, e.pressure || 0.5]] }; strokes.push(cur); redraw() });
pad.addEventListener('pointermove', e => { if (!cur) return; const r = pad.getBoundingClientRect(); for (const ev of e.getCoalescedEvents ? e.getCoalescedEvents() : [e]) cur.p.push([ev.clientX - r.left, ev.clientY - r.top, ev.pressure || 0.5]); redraw() });
const penUp = () => { cur = null }; pad.addEventListener('pointerup', penUp); pad.addEventListener('pointercancel', penUp);
$('padClear').onclick = () => { strokes = []; redraw() };
$('padUndo').onclick = () => { strokes.pop(); redraw() };
document.querySelectorAll('[data-ink]').forEach(b => b.onclick = () => { ink = b.dataset.ink; document.querySelectorAll('[data-ink]').forEach(x => x.setAttribute('aria-pressed', x === b)); for (const s of strokes) s.c = ink; redraw(); typePrev() });
const FONTS = ['Dancing Script', 'Great Vibes', 'Caveat'];
let font = FONTS[0];
function typePrev() { const t = $('padName').value.trim() || ($('padName').placeholder.includes('initials') ? 'F.L.' : 'Your Name'); $('padFonts').innerHTML = FONTS.map(f => `<button data-f="${f}" aria-pressed="${f === font}" style="font-family:'${f}',cursive;color:${ink}">${esc(t)}</button>`).join(''); $('padFonts').querySelectorAll('[data-f]').forEach(b => b.onclick = () => { font = b.dataset.f; typePrev() }) }
$('padName').oninput = typePrev;
$('padFile').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; const im = new Image(); im.onload = () => { upImg = im; upPrev() }; im.src = URL.createObjectURL(f) };
$('padWhite').onchange = () => upPrev();
function upPrev() { if (!upImg) return; $('padUpPrev').innerHTML = ''; const c = imgClean(upImg, $('padWhite').checked); c.style.maxWidth = '100%'; c.style.maxHeight = '160px'; $('padUpPrev').appendChild(c) }
function imgClean(im, white) {
  const sc = Math.min(1, 1400 / im.naturalWidth), c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * sc); c.height = Math.round(im.naturalHeight * sc); const x = c.getContext('2d'); x.drawImage(im, 0, 0, c.width, c.height);
  if (white) { const d = x.getImageData(0, 0, c.width, c.height), a = d.data; for (let i = 0; i < a.length; i += 4) { const l = (a[i] + a[i + 1] + a[i + 2]) / 3; if (l > 200) a[i + 3] = 0; else if (l > 150) a[i + 3] = Math.round(a[i + 3] * (200 - l) / 50) } x.putImageData(d, 0, 0) }
  return trim(c);
}
function trim(c) { const x = c.getContext('2d'), d = x.getImageData(0, 0, c.width, c.height).data; let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1; for (let y = 0; y < c.height; y++) for (let X = 0; X < c.width; X++) if (d[(y * c.width + X) * 4 + 3] > 12) { if (X < x0) x0 = X; if (X > x1) x1 = X; if (y < y0) y0 = y; if (y > y1) y1 = y } if (x1 < 0) return null; const p = 6, o = document.createElement('canvas'); o.width = x1 - x0 + 1 + 2 * p; o.height = y1 - y0 + 1 + 2 * p; o.getContext('2d').drawImage(c, x0 - p, y0 - p, o.width, o.height, 0, 0, o.width, o.height); return o }
$('padUse').onclick = async () => {
  let c = null;
  if (tab === 'draw') { if (!strokes.length) return alert('Sign in the box first.'); const k = 3, o = document.createElement('canvas'); o.width = pad.clientWidth * k; o.height = pad.clientHeight * k; const ox = o.getContext('2d'); ox.scale(k, k); ox.lineCap = ox.lineJoin = 'round'; for (const s of strokes) { ox.strokeStyle = s.c; ox.fillStyle = s.c; if (s.p.length === 1) { ox.beginPath(); ox.arc(s.p[0][0], s.p[0][1], s.w / 2, 0, 7); ox.fill(); continue } for (let i = 1; i < s.p.length; i++) { const a = s.p[i - 1], b = s.p[i]; ox.lineWidth = s.w * (0.65 + 0.7 * (b[2] ?? 0.5)); ox.beginPath(); const m0 = i > 1 ? [(s.p[i - 2][0] + a[0]) / 2, (s.p[i - 2][1] + a[1]) / 2] : a, m1 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; ox.moveTo(m0[0], m0[1]); ox.quadraticCurveTo(a[0], a[1], m1[0], m1[1]); ox.stroke() } } c = trim(o) }
  else if (tab === 'type') { const t = $('padName').value.trim(); if (!t) return alert('Type your ' + (padKind === 'ini' ? 'initials' : 'name') + ' first.'); try { await document.fonts.load('120px "' + font + '"') } catch (e) { } const o = document.createElement('canvas'), x = o.getContext('2d'); x.font = '120px "' + font + '", cursive'; o.width = Math.ceil(x.measureText(t).width + 80); o.height = 220; x.font = '120px "' + font + '", cursive'; x.fillStyle = ink; x.textBaseline = 'middle'; x.fillText(t, 40, 115); c = trim(o) }
  else { if (!upImg) return alert('Choose a picture of your signature first.'); c = imgClean(upImg, $('padWhite').checked) }
  if (!c) return alert('Nothing to use — the signature came out empty.');
  const url = c.toDataURL('image/png'); if ($('padKeep').checked) store.set(padKind === 'ini' ? 'cs-ini' : 'cs-sig', url);
  $('dPad').classList.add('hide'); if (G.pages.length) addImage(url, padKind);
};
$('padCancel').onclick = () => $('dPad').classList.add('hide');

/* ---------- save ---------- */
let libP = null;
const lib = () => libP || (libP = new Promise((res, rej) => { if (window.PDFLib) return res(window.PDFLib); const s = document.createElement('script'); s.src = 'pdf-lib.min.js'; s.onload = () => res(window.PDFLib); s.onerror = () => { libP = null; rej(new Error('The PDF writer did not load')) }; document.head.appendChild(s) }));
const dataBytes = url => { const b = atob(url.split(',')[1]), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a };
$('sgSave').onclick = async () => {
  if (!G.items.length) return; const btn = $('sgSave'); btn.disabled = true; msg('Saving…');
  try {
    const { PDFDocument, StandardFonts, rgb, degrees } = await lib();
    let doc; try { doc = await PDFDocument.load(G.bytes, { ignoreEncryption: false }) } catch (e) { if (/encrypt/i.test(e.message)) throw new Error('this PDF is password-protected or locked against changes, so it can\'t be signed here'); throw e }
    const font = await doc.embedFont(StandardFonts.Helvetica), imgs = {};
    const safe = t => { let o = ''; for (const ch of t) { try { font.encodeText(ch); o += ch } catch (e) { o += ch === '\u2013' || ch === '\u2014' ? '-' : '' } } return o };
    for (const it of G.items) {
      const P = G.pages[it.page - 1], page = doc.getPage(it.page - 1), cv = (x, y) => { const [a, b] = P.vp.convertToPdfPoint(x, y); return { x: a, y: b } };
      if (it.type === 'img') {
        const img = imgs[it.src] ||= await doc.embedPng(dataBytes(it.src)), A = cv(it.x, it.y + it.h), B = cv(it.x + 1, it.y + it.h), th = Math.atan2(B.y - A.y, B.x - A.x) * 180 / Math.PI;
        page.drawImage(img, { x: A.x, y: A.y, width: it.w, height: it.h, rotate: degrees(th) });
      } else {
        const lines = safe(it.text).split('\n');
        lines.forEach((ln, i) => { if (!ln.trim()) return; const by = it.y + it.size * 1.35 * i + it.size * 1.02, A = cv(it.x + 2, by), B = cv(it.x + 3, by), th = Math.atan2(B.y - A.y, B.x - A.x) * 180 / Math.PI; page.drawText(ln, { x: A.x, y: A.y, size: it.size, font, color: rgb(0.04, 0.07, 0.25), rotate: degrees(th) }) });
      }
    }
    const out = await doc.save(), name = (G.file.name.replace(/\.pdf$/i, '').replace(/[^\p{L}\p{N} ._-]/gu, ' ').replace(/\s+/g, ' ').trim() || 'document') + ' (signed).pdf';
    await saveFile(name, out);
  } catch (e) { console.error(e); msg('Could not save the signed PDF: ' + (e.message || e)) }
  btn.disabled = false;
};
let dlP = null; const DL = () => dlP || (dlP = (async () => { try { return window.claude ? await window.claude.use('downloads') : null } catch (e) { return null } })());
async function saveFile(name, bytes) {
  const dl = await DL();
  if (dl) { try { await dl.save({ filename: name, data: bytes }); return msg('Saved ' + name + '.') } catch (e) { if (e?.code === 'declined') return msg('Save cancelled.'); if (e?.code === 'host_unavailable') return msg('This app can\'t save files. Open CLEARSCAN in a browser to save it.') } }
  const u = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })), a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); msg('Saved ' + name + '. Check your Downloads folder.');
}
}
