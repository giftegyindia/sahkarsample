'use strict';
let QR = null; try { QR = require('qrcode'); } catch (e) {}
const P = require('./pdf');
const express = require('express'), multer = require('multer'), crypto = require('crypto'), fs = require('fs'), path = require('path'), zlib = require('zlib');
const PORT = process.env.PORT || 3000;
const DATA = process.env.DATA_DIR || path.join(__dirname, 'data');
const UP = path.join(DATA, 'uploads'), PRIV = path.join(DATA, 'private'), BK = path.join(DATA, 'backups');
[UP, PRIV, BK].forEach(d => fs.mkdirSync(d, { recursive: true }));

/* ================= database ================= */
const STATES = ["Andhra Pradesh","Arunachal Pradesh","Assam","Bihar","Chhattisgarh","Goa","Gujarat","Haryana","Himachal Pradesh","Jharkhand","Karnataka","Kerala","Madhya Pradesh","Maharashtra","Manipur","Meghalaya","Mizoram","Nagaland","Odisha","Punjab","Rajasthan","Sikkim","Tamil Nadu","Telangana","Tripura","Uttar Pradesh","Uttarakhand","West Bengal","Andaman and Nicobar Islands","Chandigarh","Dadra and Nagar Haveli and Daman and Diu","Delhi","Jammu and Kashmir","Ladakh","Lakshadweep","Puducherry"];
const slug = s => s.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');
const HSN = { gold: '7108', silver: '7106', platinum: '7110' };
const rid = () => crypto.randomBytes(5).toString('hex');
const cap = s => s[0].toUpperCase() + s.slice(1);
const SEED = [["gold","bar",1,999],["gold","bar",2,999],["gold","bar",5,999],["gold","bar",10,999],["gold","bar",20,999],["gold","bar",50,999],["gold","bar",100,999],["gold","coin",2,995],["gold","coin",5,995],["gold","coin",10,995],["gold","coin",20,995],["gold","coin",50,995],["silver","coin",10,999],["silver","coin",20,999],["silver","coin",50,999],["silver","bar",50,999],["silver","bar",100,999],["silver","bar",500,999],["silver","bar",1000,999],["platinum","bar",5,999],["platinum","bar",10,999],["platinum","bar",20,999]];
const defaults = () => ({
  settings: { name: "Sahkar", tagline: "Bullion & Coins", whatsapp: "", phoneShow: "", email: "", address: "", gstin: "", cin: "", hours: "", about: "", banner: "", gstRate: 0.03, mission: "", founded: "", instagram: "", facebook: "", youtube: "", mapsUrl: "", businessState: "", quoteValid: 10, panAbove: 200000, bank: "", terms: "" },
  notify: { telegramToken: "", telegramChat: "" },
  rates: { mode: "auto", duty: { gold: 0.15, silver: 0.15, platinum: 0.154 }, premium: { gold10g: 0, silverKg: 0, platinum10g: 0 }, buySpread: { gold10g: 0, silverKg: 0, platinum10g: 0 }, manual: { gold10g: 0, silverKg: 0, platinum10g: 0 }, manualTs: 0 },
  states: {}, statesSilver: {},
  formula: { charges: [], roundTo: 1, buyback: { gold: { marginPct: 1, meltLossPct: 2 }, silver: { marginPct: 3, meltLossPct: 3 }, platinum: { marginPct: 3, meltLossPct: 3 }, testingFee: 0 } },
  products: SEED.map((s, i) => ({ id: rid(), name: `${cap(s[0])} ${s[1]} ${s[2] >= 1000 ? s[2] / 1000 + ' kg' : s[2] + ' g'} (${s[3]})`, metal: s[0], type: s[1], weight: s[2], purity: s[3], making: 0, inStock: true, featured: false, visible: true, priceMode: "auto", fixedPrice: 0, image: "", desc: "", sort: i, trackStock: false, stock: 0, lowStock: 5, images: [], details: "" })),
  orders: [], sellRequests: [], alerts: [], dealers: [], trades: [], ledger: [], users: [], audit: [], counters: { invoice: 0 }, messages: [], dealerApps: []
});
const DBF = path.join(DATA, 'db.json');
let db; try { db = JSON.parse(fs.readFileSync(DBF, 'utf8')); } catch (e) { db = defaults(); }
const d0 = defaults();
for (const k of Object.keys(d0)) if (db[k] === undefined) db[k] = d0[k];
db.settings = Object.assign({}, d0.settings, db.settings); db.rates = Object.assign({}, d0.rates, db.rates); db.notify = Object.assign({}, d0.notify, db.notify);
db.products.forEach(p => { if (p.trackStock === undefined) { p.trackStock = false; p.stock = 0; p.lowStock = 5; } if (!Array.isArray(p.images)) p.images = p.image ? [p.image] : []; if (p.details === undefined) p.details = ''; });
{ const fb = (db.formula && db.formula.buyback) || {}; db.formula = Object.assign({}, d0.formula, db.formula || {}); db.formula.charges = db.formula.charges || [];
  db.formula.buyback = { gold: Object.assign({}, d0.formula.buyback.gold, fb.gold), silver: Object.assign({}, d0.formula.buyback.silver, fb.silver), platinum: Object.assign({}, d0.formula.buyback.platinum, fb.platinum), testingFee: fb.testingFee || 0 }; }
const save = () => { const t = DBF + '.tmp'; fs.writeFileSync(t, JSON.stringify(db, null, 1)); fs.renameSync(t, DBF); };
const audit = (u, action, detail) => { db.audit.unshift({ ts: Date.now(), user: u ? u.user : '-', action, detail: String(detail || '').slice(0, 200) }); db.audit = db.audit.slice(0, 1000); };

/* ================= users, passwords, sessions, 2FA ================= */
const scr = (pw, salt) => crypto.scryptSync(String(pw), salt, 64).toString('hex');
function mkUser(user, pw, role) { const salt = crypto.randomBytes(16).toString('hex'); return { id: rid(), user, role, salt, hash: scr(pw, salt), totp: null, disabled: false }; }
function checkPw(u, pw) { const a = Buffer.from(scr(pw, u.salt), 'hex'), b = Buffer.from(u.hash, 'hex'); return a.length === b.length && crypto.timingSafeEqual(a, b); }
if (db.admin && !db.users.length) { db.users.push({ id: rid(), user: db.admin.user, role: 'owner', salt: db.admin.salt, hash: db.admin.hash, totp: null, disabled: false }); delete db.admin; save(); }
if (!db.users.length && process.env.ADMIN_PASSWORD) { db.users.push(mkUser(process.env.ADMIN_USER || 'admin', process.env.ADMIN_PASSWORD, 'owner')); save(); }
let SECRET = process.env.SESSION_SECRET;
if (!SECRET) { const f = path.join(DATA, 'secret.key'); try { SECRET = fs.readFileSync(f, 'utf8'); } catch (e) { SECRET = crypto.randomBytes(32).toString('hex'); fs.writeFileSync(f, SECRET, { mode: 0o600 }); } }
const hm = b => crypto.createHmac('sha256', SECRET).update(b).digest('base64url');
const sign = p => { const b = Buffer.from(JSON.stringify(p)).toString('base64url'); return b + '.' + hm(b); };
function verify(t) {
  if (!t || typeof t !== 'string') return null; const [b, m] = t.split('.'); if (!b || !m) return null;
  const e = hm(b); if (e.length !== m.length || !crypto.timingSafeEqual(Buffer.from(e), Buffer.from(m))) return null;
  try { const p = JSON.parse(Buffer.from(b, 'base64url')); return p.exp > Date.now() ? p : null; } catch (e) { return null; }
}
const cookie = (req, n) => { const m = (req.headers.cookie || '').split(/;\s*/).find(c => c.startsWith(n + '=')); return m ? m.slice(n.length + 1) : ''; };
const userFrom = req => { const p = verify(cookie(req, 'sk')); return p && p.id ? db.users.find(x => x.id === p.id && !x.disabled) : null; };
const auth = (req, res, next) => { const u = userFrom(req); if (!u || req.get('X-Requested-With') !== 'sahkar') return res.status(401).json({ error: 'Login required' }); req.u = u; next(); };
const authRead = (req, res, next) => { const u = userFrom(req); if (!u) return res.status(401).send('Login required'); req.u = u; next(); };
const need = (...r) => (req, res, next) => r.includes(req.u.role) ? next() : res.status(403).json({ error: 'Aapko is kaam ki permission nahi hai' });
const OM = ['owner', 'manager'], ALL = ['owner', 'manager', 'staff'], OWN = ['owner'];
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const b32enc = buf => { let bits = '', o = ''; for (const b of buf) bits += b.toString(2).padStart(8, '0'); for (let i = 0; i < bits.length; i += 5) o += B32[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)]; return o; };
const b32dec = s => { let bits = ''; for (const c of s.replace(/=+$/, '').toUpperCase()) bits += B32.indexOf(c).toString(2).padStart(5, '0'); const o = []; for (let i = 0; i + 8 <= bits.length; i += 8) o.push(parseInt(bits.slice(i, i + 8), 2)); return Buffer.from(o); };
function totp(secret, t) { const c = Math.floor((t === undefined ? Date.now() : t) / 30000), buf = Buffer.alloc(8); buf.writeBigUInt64BE(BigInt(c)); const h = crypto.createHmac('sha1', b32dec(secret)).update(buf).digest(), o = h[19] & 15; return String((((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1000000).padStart(6, '0'); }
const totpOk = (secret, code) => [-1, 0, 1].some(d => totp(secret, Date.now() + d * 30000) === String(code || '').trim());
const tries = new Map();

/* ================= notifications (Telegram) ================= */
function notify(text) {
  const tk = db.notify.telegramToken || process.env.TELEGRAM_BOT_TOKEN, ch = db.notify.telegramChat || process.env.TELEGRAM_CHAT_ID;
  if (!tk || !ch || process.env.MOCK_RATES) return Promise.resolve(false);
  return fetch(`https://api.telegram.org/bot${tk}/sendMessage`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: ch, text: text.slice(0, 3500) }) }).then(r => r.ok).catch(() => false);
}
const inr = n => Math.round(n).toLocaleString('en-IN');

/* ================= live rates, history, alerts ================= */
const OZ = 31.1035; let cache = null, fx = { v: 0, ts: 0 }, last = null;
async function j(u) { const c = new AbortController(), t = setTimeout(() => c.abort(), 8000); try { const r = await fetch(u, { signal: c.signal }); if (!r.ok) throw new Error(r.status); return await r.json(); } finally { clearTimeout(t); } }
async function spot() {
  if (process.env.MOCK_RATES) return { xau: 3672.1 + (+process.env.MOCK_DRIFT || 0), xag: 41.5, xpt: 1500, fx: 92.1, ts: Date.now() };
  if (cache && Date.now() - cache.ts < 20000) return cache;
  const [a, b, c] = await Promise.all(['XAU', 'XAG', 'XPT'].map(m => j('https://api.gold-api.com/price/' + m)));
  if (!fx.v || Date.now() - fx.ts > 3600000) { const f = await j('https://open.er-api.com/v6/latest/USD'); fx = { v: +f.rates.INR, ts: Date.now() }; }
  const d = { xau: +a.price, xag: +b.price, xpt: +c.price, fx: fx.v, ts: Date.now() };
  if (!(d.xau > 0 && d.xag > 0 && d.xpt > 0 && d.fx > 0)) throw new Error('bad data');
  cache = d; return d;
}
const HF = path.join(DATA, 'history.json'); let hist = []; try { hist = JSON.parse(fs.readFileSync(HF, 'utf8')); } catch (e) {}
const saveHist = () => { const t = HF + '.tmp'; fs.writeFileSync(t, JSON.stringify(hist)); fs.renameSync(t, HF); };
const istMid = () => Math.floor((Date.now() + 19800000) / 86400000) * 86400000 - 19800000;
function change(key, cur) {
  if (!hist.length) return null; const mid = istMid(); let ref = null;
  for (let i = hist.length - 1; i >= 0; i--) if (hist[i].t < mid) { ref = hist[i]; break; }
  if (!ref) { const now = Date.now(); ref = hist.find(h => now - h.t >= 6 * 3600000 && now - h.t <= 24 * 3600000); }
  return ref && ref[key] ? (cur - ref[key]) / ref[key] * 100 : null;
}
const KEY = { gold: 'gold10g', silver: 'silverKg', platinum: 'platinum10g' }, DIV = { gold: 10, silver: 1000, platinum: 10 }, METALS = ['gold', 'silver', 'platinum'];
const chargeAmt = (ch, ref) => { const v = +ch.value || 0; return ch.kind === 'percent' ? ref * v / 100 : ch.kind === 'perGram' ? v : ch.kind === 'per10g' ? v / 10 : ch.kind === 'perKg' ? v / 1000 : 0; };
const applies = (ch, m, side, o) => ch.active !== false && (ch.metals || []).includes(m) && (ch.side === 'both' || ch.side === side) && !(ch.retailOnly && o.dealer) && ((ch.productType || 'all') === 'all' || ch.productType === o.type);
function build(m, side, ref, o) {
  const r = db.rates, F = db.formula, lines = [];
  if (side === 'sell') { const pm = (o.dealer ? o.dealer.premium : r.premium)[KEY[m]] / DIV[m]; if (pm) lines.push({ label: o.dealer ? 'Dealer margin' : 'Margin', amt: pm, show: true }); }
  else { const sp = r.buySpread[KEY[m]] / DIV[m]; if (sp) lines.push({ label: 'Buy spread', amt: -sp, show: true }); const bb = +F.buyback[m].marginPct || 0; if (bb) lines.push({ label: 'Buy-back margin', amt: -ref * bb / 100, show: true }); }
  for (const ch of F.charges) { if (ch.kind === 'perPiece' || !applies(ch, m, side, o)) continue; const a = chargeAmt(ch, ref); lines.push({ label: ch.name, amt: side === 'sell' ? a : -a, show: ch.show !== false }); }
  return { perGram: ref + lines.reduce((x, l) => x + l.amt, 0), lines };
}
const pieceLines = (m, type, o) => db.formula.charges.filter(ch => ch.kind === 'perPiece' && applies(ch, m, 'sell', { ...o, type })).map(ch => ({ label: ch.name, amt: +ch.value || 0, show: ch.show !== false }));
function marketOpen() { const d = new Date(), day = d.getUTCDay(), h = d.getUTCHours(); return !(day === 6 || (day === 5 && h >= 21) || (day === 0 && h < 22)); }
async function getRates(dealer) {
  const r = db.rates; let ref, ts, mode, x = null;
  if (r.mode === 'manual' && r.manual.gold10g > 0) { ref = { gold: r.manual.gold10g / 10, silver: r.manual.silverKg / 1000, platinum: r.manual.platinum10g / 10 }; ts = r.manualTs || Date.now(); mode = 'manual'; }
  else {
    try { x = await spot(); last = x; } catch (e) { x = last && Date.now() - last.ts < 10 * 60000 ? last : null; }
    if (!x) return { ok: false };
    const b = (u, d) => u / OZ * x.fx * (1 + d); ref = { gold: b(x.xau, r.duty.gold), silver: b(x.xag, r.duty.silver), platinum: b(x.xpt, r.duty.platinum) }; ts = x.ts; mode = 'auto';
  }
  const n2 = v => v === null ? null : Math.round(v * 100) / 100;
  const out = { ok: true, ts, mode, fresh: mode === 'manual' || Date.now() - ts < 5 * 60000, dealer: dealer ? dealer.name : null, market: { open: marketOpen() },
    states: db.states, statesSilver: db.statesSilver, gst: db.settings.gstRate, roundTo: +db.formula.roundTo || 1,
    change: { gold: n2(change('g', ref.gold)), silver: n2(change('s', ref.silver)), platinum: n2(change('p', ref.platinum)) }, buyback: {}, parts: {} };
  const sum = a => a.reduce((t, l) => t + l.amt, 0);
  for (const m of METALS) {
    const o = { dealer }, sa = build(m, 'sell', ref[m], o), sc = build(m, 'sell', ref[m], { dealer, type: 'coin' }), sb = build(m, 'sell', ref[m], { dealer, type: 'bar' }), by = build(m, 'buy', ref[m], o), pc = pieceLines(m, 'coin', o), pb = pieceLines(m, 'bar', o);
    out[m] = { ref: ref[m], sell: sa.perGram, buy: by.perGram, sellCoin: sc.perGram, sellBar: sb.perGram, pieceCoin: sum(pc), pieceBar: sum(pb), pieceCoinLines: pc.filter(l => l.show), pieceBarLines: pb.filter(l => l.show) };
    const hid = sum(sa.lines.filter(l => !l.show)), intl = mode === 'auto' ? ref[m] / (1 + r.duty[m]) : null;
    out.parts[m] = { intl, duty: intl === null ? null : ref[m] - intl, lines: sa.lines.filter(l => l.show).map(l => ({ label: l.label, amt: l.amt })).concat(hid ? [{ label: 'Service & handling', amt: hid }] : []) };
    out.buyback[m] = { meltLossPct: +db.formula.buyback[m].meltLossPct || 0 };
  }
  out.buyback.testingFee = +db.formula.buyback.testingFee || 0;
  return out;
}
const rnd = v => { const t = +db.formula.roundTo || 1; return Math.round(v / t) * t; };
const unitPrice = (p, R) => p.priceMode === 'fixed' ? +p.fixedPrice : rnd((p.type === 'coin' ? R[p.metal].sellCoin : R[p.metal].sellBar) * p.weight * p.purity / 999 + (+p.making || 0) + (p.type === 'coin' ? R[p.metal].pieceCoin : R[p.metal].pieceBar));
function checkAlerts(R) {
  let ch = false;
  for (const a of db.alerts) {
    if (a.status !== 'active') continue;
    const cur = R[a.metal].sell * (a.metal === 'silver' ? 1000 : 10);
    if ((a.dir === 'below' && cur <= a.target) || (a.dir === 'above' && cur >= a.target)) {
      a.status = 'triggered'; a.triggeredAt = Date.now(); a.hitPrice = Math.round(cur); ch = true;
      notify(`Rate alert: ${a.name || 'Customer'} (${a.phone}) wanted ${a.metal} ${a.dir} ₹${inr(a.target)}. Now ₹${inr(cur)}. Unhe batayein.`);
    }
  }
  if (ch) save();
}
async function tick() {
  try {
    const R = await getRates(); if (!R.ok) return;
    if (R.mode === 'auto' && (!hist.length || Date.now() - hist[hist.length - 1].t >= HISTMS)) { hist.push({ t: Date.now(), g: R.gold.ref, s: R.silver.ref, p: R.platinum.ref }); if (hist.length > 4100) hist.shift(); saveHist(); }
    checkAlerts(R);
  } catch (e) {}
}
const TICK = +process.env.TICK_MS || 60000, HISTMS = +process.env.HIST_MS || 300000;
setInterval(tick, TICK); setTimeout(tick, 1500);

/* ================= automatic daily backup ================= */
function backup() {
  try {
    const f = path.join(BK, 'db-' + new Date().toISOString().slice(0, 10) + '.json');
    if (!fs.existsSync(f)) { fs.copyFileSync(DBF, f); const all = fs.readdirSync(BK).filter(x => /^db-.*\.json$/.test(x)).sort(); all.slice(0, Math.max(0, all.length - 14)).forEach(x => fs.unlink(path.join(BK, x), () => {})); }
  } catch (e) {}
}
backup(); setInterval(backup, 3600000);

/* ================= helpers: docs, cards, PNG icons ================= */
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => '₹ ' + (+n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function docHtml(o, type) {
  const s = db.settings, gr = o.gstRate !== undefined ? o.gstRate : s.gstRate, base = o.base !== undefined ? o.base : o.unit / (1 + gr);
  const taxable = base * o.qty, gst = taxable * gr, total = taxable + gst, isInv = type === 'invoice', no = isInv ? o.invoiceNo : 'QT-' + o.id.toUpperCase();
  const p = db.products.find(x => x.id === o.productId), hsn = HSN[o.metal || (p && p.metal)] || '';
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(isInv ? 'Tax Invoice' : 'Quotation')} ${esc(no)}</title><meta name="robots" content="noindex">
<style>body{font:15px/1.5 system-ui,Arial,sans-serif;max-width:800px;margin:20px auto;padding:0 16px;color:#111}h1{margin:0;font-size:24px}table{width:100%;border-collapse:collapse;margin:18px 0}th,td{border:1px solid #bbb;padding:8px;text-align:left}th{background:#f1f1f1}.r{text-align:right}.top{display:flex;justify-content:space-between;gap:20px;flex-wrap:wrap}.n{color:#555;font-size:13px}button{padding:10px 18px;font-size:15px;cursor:pointer}@media print{button{display:none}}</style></head><body>
<button onclick="print()">Print / Save as PDF</button>
<div class="top"><div><h1>${esc(s.name)}</h1>${esc(s.address)}<br>${s.phoneShow ? 'Phone: ' + esc(s.phoneShow) + '<br>' : ''}${s.gstin ? 'GSTIN: ' + esc(s.gstin) : ''}</div>
<div style="text-align:right"><h2 style="margin:0">${isInv ? 'TAX INVOICE' : 'QUOTATION'}</h2>No: ${esc(no)}<br>Date: ${new Date(isInv ? o.invoiceTs || o.ts : Date.now()).toLocaleDateString('en-IN')}</div></div>
<p><b>Bill to:</b> ${esc(o.name)}<br>${esc(o.city)}<br>Mobile: ${esc(o.phone)}${o.dealer ? '<br>Dealer: ' + esc(o.dealer) : ''}</p>
<table><thead><tr><th>Description</th><th>HSN</th><th class="r">Qty</th><th class="r">Rate (excl. GST)</th><th class="r">Taxable value</th></tr></thead>
<tbody><tr><td>${esc(o.product)}</td><td>${hsn}</td><td class="r">${o.qty}</td><td class="r">${money(base)}</td><td class="r">${money(taxable)}</td></tr></tbody></table>
<table style="width:60%;margin-left:auto"><tr><td>Taxable value</td><td class="r">${money(taxable)}</td></tr><tr><td>GST @ ${Math.round(gr * 1000) / 10}%</td><td class="r">${money(gst)}</td></tr><tr><th>Total</th><th class="r">${money(total)}</th></tr></table>
<p class="n">${isInv ? 'GST is shown as a single line. Split into CGST/SGST or IGST as applicable. ' : 'This quotation is valid for ' + 10 + ' minutes from issue as rates change continuously. '}Please verify HSN and tax treatment with your CA.</p></body></html>`;
}
function rateCardSvg(R, s, stateName) {
  const adj = (R.states && +R.states[stateName]) || 0, g = R.gold.sell + adj / 10, d = new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
  const row = (y, a, b) => `<text x="80" y="${y}" font-size="46" fill="#F2E7C9" font-family="Georgia,serif">${esc(a)}</text><text x="1000" y="${y}" font-size="52" font-weight="700" text-anchor="end" fill="#E2B54A" font-family="Georgia,serif">${esc(b)}</text><line x1="80" y1="${y + 28}" x2="1000" y2="${y + 28}" stroke="#2F3C6B"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350"><rect width="1080" height="1350" fill="#0E1630"/><circle cx="130" cy="130" r="48" fill="#E2B54A"/>
<text x="210" y="150" font-size="72" font-weight="700" fill="#fff" font-family="Georgia,serif">${esc(s.name)}</text><text x="80" y="280" font-size="40" fill="#B5BFDA" font-family="Arial,sans-serif">Aaj ka bhav · ${esc(stateName)}</text><text x="80" y="330" font-size="30" fill="#8FA0D0" font-family="Arial,sans-serif">${esc(d)}</text>
${row(470, 'Gold 24K / 10 g', '₹ ' + inr(g * 10))}${row(580, 'Gold 22K / 10 g', '₹ ' + inr(g * 10 * 0.916))}${row(690, 'Gold 18K / 10 g', '₹ ' + inr(g * 10 * 0.75))}${row(800, 'Silver / kg', '₹ ' + inr(R.silver.sell * 1000))}${row(910, 'Platinum / 10 g', '₹ ' + inr(R.platinum.sell * 10))}
<text x="80" y="1020" font-size="28" fill="#B5BFDA" font-family="Arial,sans-serif">Rates GST se pehle. Final price confirm karne par.</text>
<text x="80" y="1210" font-size="44" font-weight="700" fill="#fff" font-family="Arial,sans-serif">${esc(s.phoneShow || '')}</text><text x="80" y="1270" font-size="30" fill="#B5BFDA" font-family="Arial,sans-serif">${esc(s.address || '').slice(0, 60)}</text></svg>`;
}
const crcT = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc = b => { let c = 0xFFFFFFFF; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function chunk(t, d) { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); }
function iconPng(sz) {
  const raw = Buffer.alloc((sz * 4 + 1) * sz);
  for (let y = 0; y < sz; y++) for (let x = 0; x < sz; x++) {
    const dx = x - sz / 2 + .5, dy = y - sz / 2 + .5, r = Math.hypot(dx, dy), i = y * (sz * 4 + 1) + 1 + x * 4; let c = [14, 22, 48];
    if (r < sz * .38) { const t = (dx + dy) / (sz * .76) * .5 + .5; c = [226 - 70 * t, 181 - 80 * t, 74 - 45 * t]; if (r > sz * .30 && r < sz * .33) c = [138, 98, 18]; }
    raw[i] = c[0]; raw[i + 1] = c[1]; raw[i + 2] = c[2]; raw[i + 3] = 255;
  }
  const h = Buffer.alloc(13); h.writeUInt32BE(sz, 0); h.writeUInt32BE(sz, 4); h[8] = 8; h[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', h), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const ICONS = { 192: iconPng(192), 512: iconPng(512) };

/* ================= app ================= */
const app = express(); app.set('trust proxy', 1); app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin' });
  if (req.path.startsWith('/admin')) res.set('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob:; script-src 'self' 'unsafe-inline'; frame-ancestors 'none'");
  next();
});
const json = express.json({ limit: '50kb' });
const dealerFrom = req => { const p = verify(req.get('X-Dealer')); return p && p.d ? db.dealers.find(d => d.id === p.d && d.active !== false) : null; };
const limiter = (name, max, win) => { const m = new Map(); return (req, res, next) => { const n = Date.now(), a = (m.get(req.ip) || []).filter(t => n - t < win); if (a.length >= max) return res.status(429).json({ error: 'Bahut requests. Thodi der baad try karein.' }); a.push(n); m.set(req.ip, a); next(); }; };

const pubProduct = p => ({ id: p.id, name: p.name, metal: p.metal, type: p.type, weight: p.weight, purity: p.purity, making: p.making, featured: p.featured, priceMode: p.priceMode, fixedPrice: p.fixedPrice,
  image: (p.images && p.images[0]) || p.image || '', images: p.images || [], desc: p.desc, details: p.details || '', sort: p.sort,
  inStock: p.inStock && (!p.trackStock || p.stock > 0), left: p.trackStock && p.stock > 0 && p.stock <= (p.lowStock || 5) ? p.stock : null });
const PUB = ['name', 'tagline', 'whatsapp', 'phoneShow', 'email', 'address', 'gstin', 'cin', 'hours', 'about', 'banner', 'gstRate', 'mission', 'founded', 'instagram', 'facebook', 'youtube', 'mapsUrl', 'businessState', 'quoteValid', 'panAbove'];
app.get('/api/site', (req, res) => res.json({ settings: Object.fromEntries(PUB.map(k => [k, db.settings[k]])), states: STATES, duty: db.rates.duty, formula: { roundTo: +db.formula.roundTo || 1, buyback: db.formula.buyback },
  products: db.products.filter(p => p.visible !== false).sort((a, b) => (a.sort - b.sort) || (a.weight - b.weight)).map(pubProduct) }));
app.get('/api/rates', async (req, res) => { res.set('Cache-Control', 'no-store'); res.json(await getRates(dealerFrom(req))); });
app.get('/api/history', (req, res) => {
  const k = { gold: 'g', silver: 's', platinum: 'p' }[req.query.metal] || 'g', hrs = Math.min(168, Math.max(1, +req.query.hours || 24)), from = Date.now() - hrs * 3600000;
  res.json({ points: hist.filter(h => h.t >= from).map(h => [h.t, Math.round(h[k] * 100) / 100]) });
});
app.get('/api/ratecard.svg', async (req, res) => {
  const R = await getRates(); if (!R.ok) return res.status(503).send('Rate unavailable');
  const st = STATES.includes(req.query.state) ? req.query.state : 'Delhi';
  res.type('image/svg+xml').set('Cache-Control', 'no-store').send(rateCardSvg(R, db.settings, st));
});
app.post('/api/dealer/login', json, limiter('dl', 10, 600000), (req, res) => {
  const code = String(req.body && req.body.code || '').trim().toUpperCase(), d = db.dealers.find(x => x.active !== false && x.code.length === code.length && crypto.timingSafeEqual(Buffer.from(x.code), Buffer.from(code)));
  if (!d) return res.status(401).json({ error: 'Galat dealer code' });
  res.json({ token: sign({ d: d.id, exp: Date.now() + 12 * 3600000 }), name: d.name });
});
app.post('/api/enquiry', json, limiter('eq', 20, 3600000), async (req, res) => {
  const b = req.body || {}, p = db.products.find(x => x.id === b.productId), qty = Math.max(1, Math.min(1000, parseInt(b.qty, 10) || 1)), phone = String(b.phone || '').replace(/[^\d+ ]/g, '').slice(0, 20);
  if (!p) return res.status(400).json({ error: 'Unknown product' });
  if (phone.replace(/\D/g, '').length < 10) return res.status(400).json({ error: 'Sahi mobile number likhein' });
  if (p.trackStock && qty > p.stock) return res.status(400).json({ error: p.stock > 0 ? 'Sirf ' + p.stock + ' bacha hai' : 'Out of stock' });
  const dealer = dealerFrom(req), R = await getRates(dealer); if (!R.ok && p.priceMode !== 'fixed') return res.status(503).json({ error: 'Rate unavailable' });
  const base = unitPrice(p, R), gr = db.settings.gstRate, unit = base * (1 + gr), now = Date.now();
  const o = { id: rid(), ts: now, productId: p.id, product: p.name, metal: p.metal, qty, name: String(b.name || '').slice(0, 80), city: String(b.city || '').slice(0, 80), state: STATES.includes(b.state) ? b.state : '', phone,
    base, gstRate: gr, unit: Math.round(unit), total: Math.round(unit * qty), dealer: dealer ? dealer.name : '', dealerId: dealer ? dealer.id : '', status: 'new', updates: [{ ts: now, status: 'new' }], stockDeducted: false, invoiceNo: '', payStatus: 'unpaid', paid: 0, note: '' };
  db.orders.unshift(o); db.orders = db.orders.slice(0, 3000); save();
  notify(`Naya order ${o.id}: ${qty} x ${p.name}\n₹${inr(o.total)}${dealer ? ' (dealer: ' + dealer.name + ')' : ''}\n${o.name}, ${o.city}, ${o.phone}`);
  res.json({ ok: true, id: o.id });
});
app.post('/api/contact', json, limiter('ct', 5, 3600000), (req, res) => {
  const b = req.body || {}, m = { id: rid(), ts: Date.now(), name: String(b.name || '').trim().slice(0, 80), phone: String(b.phone || '').replace(/[^\d+ ]/g, '').slice(0, 20), email: String(b.email || '').slice(0, 80), message: String(b.message || '').trim().slice(0, 1000), status: 'new' };
  if (!m.name || m.message.length < 3 || (m.phone.replace(/\D/g, '').length < 8 && !m.email)) return res.status(400).json({ error: 'Naam, message aur mobile ya email zaroori hai' });
  db.messages.unshift(m); db.messages = db.messages.slice(0, 1000); save(); notify(`Naya message: ${m.name} (${m.phone || m.email})\n${m.message.slice(0, 200)}`); res.json({ ok: true });
});
app.post('/api/dealer/apply', json, limiter('da', 3, 3600000), (req, res) => {
  const b = req.body || {}, a = { id: rid(), ts: Date.now(), name: String(b.name || '').trim().slice(0, 80), firm: String(b.firm || '').slice(0, 100), phone: String(b.phone || '').replace(/[^\d+ ]/g, '').slice(0, 20), city: String(b.city || '').slice(0, 80), gstin: String(b.gstin || '').slice(0, 20).toUpperCase(), note: String(b.note || '').slice(0, 300), status: 'new' };
  if (!a.name || a.phone.replace(/\D/g, '').length < 10) return res.status(400).json({ error: 'Naam aur sahi mobile number zaroori hai' });
  db.dealerApps.unshift(a); db.dealerApps = db.dealerApps.slice(0, 500); save(); notify(`Dealer application: ${a.name} (${a.firm})\n${a.phone}, ${a.city}`); res.json({ ok: true });
});
app.get('/api/dealer/me', (req, res) => { const d = dealerFrom(req); if (!d) return res.status(401).json({ error: 'Login required' }); res.json({ name: d.name, phone: d.phone, premium: d.premium }); });
app.get('/api/dealer/orders', (req, res) => { const d = dealerFrom(req); if (!d) return res.status(401).json({ error: 'Login required' }); res.json({ orders: db.orders.filter(o => o.dealerId === d.id).slice(0, 100).map(o => ({ id: o.id, ts: o.ts, product: o.product, qty: o.qty, total: o.total, status: o.status })) }); });
app.get('/api/dealer/pricelist.pdf', async (req, res) => {
  const d = dealerFrom(req); if (!d) return res.status(401).send('Login required'); const R = await getRates(d); if (!R.ok) return res.status(503).send('Rate unavailable');
  const gr = db.settings.gstRate, rows = db.products.filter(p => p.visible !== false).sort((a, b) => a.metal.localeCompare(b.metal) || a.weight - b.weight).map(p => { const v = unitPrice(p, R); return [p.name, p.metal + ' ' + p.purity, p.weight + ' g', P.money(v), P.money(v * gr), P.money(v * (1 + gr))]; });
  P.report(res, db.settings, { filename: 'dealer-price-list-' + new Date().toISOString().slice(0, 10) + '.pdf', title: 'Dealer price list', sub: `Prepared for ${d.name} on ${P.dt(Date.now())}. Prices are live and valid for a short time only.`,
    kpis: [['Gold 999 / 10 g', P.money(R.gold.sell * 10)], ['Silver 999 / kg', P.money(R.silver.sell * 1000)], ['Platinum 999 / 10 g', P.money(R.platinum.sell * 10)], ['GST', Math.round(gr * 1000) / 10 + '%']],
    cols: [{ h: 'Product', w: 30 }, { h: 'Metal', w: 12 }, { h: 'Weight', w: 9, align: 'right' }, { h: 'Price excl. GST', w: 16, align: 'right' }, { h: 'GST', w: 12, align: 'right' }, { h: 'Price incl. GST', w: 16, align: 'right' }], rows });
});
app.get('/api/track', limiter('tr', 30, 3600000), (req, res) => {
  const id = String(req.query.id || '').trim().toLowerCase(), ph = String(req.query.phone || '').replace(/\D/g, ''), o = db.orders.find(x => x.id === id);
  if (!o || ph.length < 6 || o.phone.replace(/\D/g, '').slice(-10) !== ph.slice(-10)) return res.status(404).json({ error: 'Order nahi mila. ID aur mobile number check karein.' });
  res.json({ id: o.id, product: o.product, qty: o.qty, total: o.total, status: o.status, ts: o.ts, updates: o.updates || [] });
});
const sellUp = multer({ storage: multer.diskStorage({ destination: PRIV, filename: (r, f, cb) => cb(null, rid() + rid() + ({ 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' }[f.mimetype] || '.bin')) }),
  limits: { fileSize: 3 * 1024 * 1024, files: 1 }, fileFilter: (r, f, cb) => cb(['image/jpeg', 'image/png', 'image/webp'].includes(f.mimetype) ? null : new Error('Sirf JPG, PNG ya WEBP photo'), ['image/jpeg', 'image/png', 'image/webp'].includes(f.mimetype)) });
app.post('/api/sell-request', limiter('sr', 5, 3600000), sellUp.single('photo'), (req, res) => {
  const b = req.body || {}, metal = ['gold', 'silver', 'platinum'].includes(b.metal) ? b.metal : null, w = Number(b.weight);
  if (!metal || !(w > 0) || !String(b.name || '').trim() || String(b.phone || '').replace(/\D/g, '').length < 8) { if (req.file) fs.unlink(req.file.path, () => {}); return res.status(400).json({ error: 'Metal, weight, naam aur mobile number zaroori hain' }); }
  const r = { id: rid(), ts: Date.now(), metal, weight: w, purity: String(b.purity || '').slice(0, 10), name: String(b.name).slice(0, 80), phone: String(b.phone).replace(/[^\d+ ]/g, '').slice(0, 20), city: String(b.city || '').slice(0, 80), note: String(b.note || '').slice(0, 300), photo: req.file ? req.file.filename : '', status: 'new' };
  db.sellRequests.unshift(r); db.sellRequests = db.sellRequests.slice(0, 1000); save();
  notify(`Sell request: ${r.weight} g ${r.metal} ${r.purity}\n${r.name}, ${r.city}, ${r.phone}${r.photo ? '\n(photo hai)' : ''}`); res.json({ ok: true });
});
app.post('/api/alert', json, limiter('al', 10, 3600000), (req, res) => {
  const b = req.body || {}, metal = ['gold', 'silver', 'platinum'].includes(b.metal) ? b.metal : null, dir = b.dir === 'above' ? 'above' : 'below', target = Number(b.target), phone = String(b.phone || '').replace(/\D/g, '');
  if (!metal || !(target > 0) || phone.length < 8) return res.status(400).json({ error: 'Metal, target price aur mobile number sahi bharein' });
  if (db.alerts.filter(a => a.phone === phone && a.status === 'active').length >= 3) return res.status(400).json({ error: 'Ek number par 3 se zyada alert nahi' });
  db.alerts.unshift({ id: rid(), ts: Date.now(), metal, dir, target, name: String(b.name || '').slice(0, 60), phone, status: 'active' }); db.alerts = db.alerts.slice(0, 2000); save(); res.json({ ok: true });
});

/* ---- SEO pages, sitemap, PWA ---- */
const baseUrl = req => `${req.get('x-forwarded-proto') || req.protocol}://${req.get('host')}`;
app.get('/gold-rate-today', (req, res) => res.type('html').send(shell(req, 'Gold rate today in India by state', 'Gold rate today in every state and union territory of India, 24K, 22K and 18K per gram and per 10 grams.',
  `<h1>Gold rate today by state</h1><p>Choose your state to see today’s 24K, 22K and 18K gold rate.</p><ul class="g">${STATES.map(s => `<li><a href="/gold-rate-today/${slug(s)}">${esc(s)}</a></li>`).join('')}</ul>`)));
app.get('/gold-rate-today/:slug', async (req, res) => {
  const st = STATES.find(s => slug(s) === req.params.slug); if (!st) return res.status(404).send('Not found');
  const R = await getRates(); const g = R.ok ? R.gold.sell + (+db.states[st] || 0) / 10 : 0, n = db.settings.name;
  const rows = R.ok ? [['24K (999)', 1], ['22K (916)', .916], ['18K (750)', .75]].map(([l, f]) => `<tr><td>${l}</td><td>₹ ${inr(g * f)}</td><td>₹ ${inr(g * f * 10)}</td></tr>`).join('') : '<tr><td colspan="3">Live rate is not available right now.</td></tr>';
  res.type('html').send(shell(req, `Gold rate today in ${st}: 24K, 22K, 18K`, `Today’s gold rate in ${st}. 24K gold ₹${inr(g * 10)} per 10 grams. Live rates from ${n}.`,
    `<h1>Gold rate today in ${esc(st)}</h1><p>Updated ${new Date().toLocaleString('en-IN')}. Rates exclude GST.</p><table><thead><tr><th>Purity</th><th>Per gram</th><th>Per 10 grams</th></tr></thead><tbody>${rows}</tbody></table>
<p>Silver today: ${R.ok ? '₹ ' + inr(R.silver.sell * 1000) + ' per kg' : '—'}. <a href="/#shop">Buy gold coins and bars</a> · <a href="/gold-rate-today">Other states</a></p>`));
});
function shell(req, title, desc, body) {
  const n = db.settings.name, u = baseUrl(req) + req.path;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} | ${esc(n)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${esc(u)}">
<style>body{font:17px/1.6 system-ui,sans-serif;max-width:820px;margin:0 auto;padding:20px;color:#121A2B}a{color:#9A6F12}table{width:100%;border-collapse:collapse}th,td{padding:10px;border-bottom:1px solid #ddd;text-align:left}ul.g{columns:2;list-style:none;padding:0}header a{font-weight:700;text-decoration:none;font-size:22px}</style></head><body><header><a href="/">${esc(n)}</a></header>${body}</body></html>`;
}
app.get('/sitemap.xml', (req, res) => { const b = baseUrl(req); res.type('xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${b}/</loc></url><url><loc>${b}/gold-rate-today</loc></url>${STATES.map(s => `<url><loc>${b}/gold-rate-today/${slug(s)}</loc></url>`).join('')}</urlset>`); });
app.get('/robots.txt', (req, res) => res.type('text').send(`User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /api/\nSitemap: ${baseUrl(req)}/sitemap.xml\n`));
app.get('/manifest.webmanifest', (req, res) => res.type('application/manifest+json').send(JSON.stringify({ name: db.settings.name + ' Live Rates', short_name: db.settings.name, start_url: '/', display: 'standalone', background_color: '#0E1630', theme_color: '#0E1630',
  icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' }] })));
app.get('/icons/icon-:s.png', (req, res) => { const b = ICONS[req.params.s]; if (!b) return res.status(404).end(); res.type('png').set('Cache-Control', 'public,max-age=604800').send(b); });

/* ================= admin API ================= */
const startSession = (req, res, u) => { const secure = req.secure || req.get('x-forwarded-proto') === 'https'; res.set('Set-Cookie', `sk=${sign({ id: u.id, exp: Date.now() + 8 * 3600000 })}; HttpOnly; SameSite=Lax; Path=/; Max-Age=28800${secure ? '; Secure' : ''}`); };
app.get('/api/admin/status', (req, res) => res.json({ setup: !db.users.length }));
app.post('/api/admin/setup', json, limiter('su', 10, 3600000), (req, res) => {
  if (db.users.length) return res.status(403).json({ error: 'Admin pehle se bana hua hai. Login karein.' });
  const { user, password } = req.body || {}, name = String(user || '').trim().slice(0, 40);
  if (name.length < 3) return res.status(400).json({ error: 'Username kam se kam 3 akshar ka ho' });
  if (String(password || '').length < 8) return res.status(400).json({ error: 'Password kam se kam 8 akshar ka ho' });
  const u = mkUser(name, String(password), 'owner'); db.users.push(u); audit(u, 'setup', 'owner created'); save(); startSession(req, res, u); res.json({ ok: true });
});
app.post('/api/admin/login', json, (req, res) => {
  const ip = req.ip, t = tries.get(ip) || { n: 0, until: 0 };
  if (t.until > Date.now()) return res.status(429).json({ error: 'Bahut koshish ho gayi. 10 minute baad try karein.' });
  const { user, password, code } = req.body || {}, u = db.users.find(x => x.user === String(user || '') && !x.disabled);
  const fail = msg => { t.n++; if (t.n >= 5) { t.until = Date.now() + 600000; t.n = 0; } tries.set(ip, t); return res.status(401).json({ error: msg }); };
  if (!u || !checkPw(u, password || '')) { if (!u) scr(String(password || ''), 'x'); return fail('Galat user ya password'); }
  if (u.totp && u.totp.enabled) {
    if (!code) return res.status(401).json({ error: '2-step code chahiye', need2fa: true });
    if (!totpOk(u.totp.secret, code)) return fail('2-step code galat hai');
  }
  tries.delete(ip); audit(u, 'login', ip); save(); startSession(req, res, u); res.json({ ok: true });
});
app.post('/api/admin/logout', (req, res) => { res.set('Set-Cookie', 'sk=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0'); res.json({ ok: true }); });
app.get('/api/admin/data', auth, (req, res) => {
  const r = req.u.role, om = OM.includes(r);
  res.json({ me: { user: req.u.user, role: r, twofa: !!(req.u.totp && req.u.totp.enabled) }, STATES, settings: db.settings, products: db.products, orders: db.orders.slice(0, 400), sellRequests: db.sellRequests.slice(0, 200), alerts: db.alerts.slice(0, 300),
    rates: om ? db.rates : undefined, states: om ? db.states : undefined, statesSilver: om ? db.statesSilver : undefined, formula: om ? db.formula : undefined, messages: db.messages.slice(0, 200), dealerApps: om ? db.dealerApps.slice(0, 200) : [], dealers: om ? db.dealers : [], trades: om ? db.trades.slice(0, 500) : [], ledger: om ? db.ledger.slice(0, 800) : [],
    notify: r === 'owner' ? { telegramChat: db.notify.telegramChat, hasToken: !!db.notify.telegramToken } : undefined,
    users: r === 'owner' ? db.users.map(u => ({ id: u.id, user: u.user, role: u.role, twofa: !!(u.totp && u.totp.enabled), disabled: !!u.disabled })) : undefined, audit: r === 'owner' ? db.audit.slice(0, 200) : undefined });
});
const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) && n >= lo && n <= hi ? n : d; };
const done = res => res.json({ ok: true });
app.put('/api/admin/settings', auth, need(...OWN), json, (req, res) => {
  const b = req.body || {}, s = db.settings;
  for (const k of ['name', 'tagline', 'phoneShow', 'email', 'address', 'gstin', 'cin', 'hours', 'banner', 'mission', 'founded', 'instagram', 'facebook', 'youtube', 'mapsUrl', 'businessState']) if (typeof b[k] === 'string') s[k] = b[k].slice(0, 300);
  if (typeof b.about === 'string') s.about = b.about.slice(0, 3000); if (typeof b.bank === 'string') s.bank = b.bank.slice(0, 500); if (typeof b.terms === 'string') s.terms = b.terms.slice(0, 1500);
  if (b.whatsapp !== undefined) s.whatsapp = String(b.whatsapp).replace(/\D/g, '').slice(0, 15);
  s.gstRate = num(b.gstRate, 0, 0.5, s.gstRate); s.quoteValid = Math.floor(num(b.quoteValid, 1, 1440, s.quoteValid)); s.panAbove = Math.floor(num(b.panAbove, 0, 1e9, s.panAbove));
  audit(req.u, 'settings', 'updated'); save(); done(res);
});
app.put('/api/admin/notify', auth, need(...OWN), json, (req, res) => {
  const b = req.body || {}; if (typeof b.telegramToken === 'string' && b.telegramToken.trim()) db.notify.telegramToken = b.telegramToken.trim().slice(0, 100);
  if (typeof b.telegramChat === 'string') db.notify.telegramChat = b.telegramChat.trim().slice(0, 40); audit(req.u, 'notify', 'updated'); save(); done(res);
});
app.post('/api/admin/notify/test', auth, need(...OWN), async (req, res) => { const ok = await notify('Sahkar test message: alerts kaam kar rahe hain.'); res.status(ok ? 200 : 400).json(ok ? { ok: true } : { error: 'Message nahi gaya. Token aur chat ID check karein.' }); });
app.put('/api/admin/rates', auth, need(...OM), json, (req, res) => {
  const b = req.body || {}, r = db.rates; r.mode = b.mode === 'manual' ? 'manual' : 'auto';
  for (const k of ['gold', 'silver', 'platinum']) r.duty[k] = num(b.duty && b.duty[k], 0, 1, r.duty[k]);
  for (const k of ['gold10g', 'silverKg', 'platinum10g']) { r.premium[k] = num(b.premium && b.premium[k], -1e7, 1e7, r.premium[k]); r.buySpread[k] = num(b.buySpread && b.buySpread[k], -1e7, 1e7, r.buySpread[k]); const m = num(b.manual && b.manual[k], 0, 1e8, r.manual[k]); if (m !== r.manual[k]) r.manualTs = Date.now(); r.manual[k] = m; }
  if (r.mode === 'manual') r.manualTs = Date.now(); audit(req.u, 'rates', 'mode ' + r.mode); save(); done(res);
});
app.put('/api/admin/states', auth, need(...OM), json, (req, res) => {
  const b = req.body || {}, g = b.gold || b, sv = b.silver || {}, og = {}, os = {};
  for (const n of STATES) { const v = num(g[n], -1e6, 1e6, 0); if (v) og[n] = v; const w = num(sv[n], -1e6, 1e6, 0); if (w) os[n] = w; }
  if (b.gold || b.silver) db.statesSilver = os; db.states = og; audit(req.u, 'states', Object.keys(og).length + ' gold, ' + Object.keys(os).length + ' silver'); save(); done(res);
});
app.put('/api/admin/password', auth, json, (req, res) => {
  const { current, next } = req.body || {}; if (!checkPw(req.u, String(current || ''))) return res.status(400).json({ error: 'Purana password galat hai' });
  if (String(next || '').length < 8) return res.status(400).json({ error: 'Naya password kam se kam 8 akshar ka ho' });
  const n = mkUser(req.u.user, String(next), req.u.role); req.u.salt = n.salt; req.u.hash = n.hash; audit(req.u, 'password', 'changed'); save(); done(res);
});
/* 2-step verification */
app.post('/api/admin/2fa/setup', auth, async (req, res) => {
  const secret = b32enc(crypto.randomBytes(10)); req.u.totp = { secret, enabled: false }; save();
  const uri = `otpauth://totp/${encodeURIComponent(db.settings.name)}:${encodeURIComponent(req.u.user)}?secret=${secret}&issuer=${encodeURIComponent(db.settings.name)}`;
  let qr = ''; try { if (QR) qr = await QR.toDataURL(uri, { margin: 1, width: 240 }); } catch (e) {}
  res.json({ secret, uri, qr });
});
app.post('/api/admin/2fa/enable', auth, json, (req, res) => {
  if (!req.u.totp || !totpOk(req.u.totp.secret, (req.body || {}).code)) return res.status(400).json({ error: 'Code galat hai. App ka taaza 6 digit code daalein.' });
  req.u.totp.enabled = true; audit(req.u, '2fa', 'enabled'); save(); done(res);
});
app.post('/api/admin/2fa/disable', auth, json, (req, res) => {
  const b = req.body || {}; if (!checkPw(req.u, String(b.password || ''))) return res.status(400).json({ error: 'Password galat hai' });
  if (req.u.totp && req.u.totp.enabled && !totpOk(req.u.totp.secret, b.code)) return res.status(400).json({ error: 'Code galat hai' });
  req.u.totp = null; audit(req.u, '2fa', 'disabled'); save(); done(res);
});
/* staff */
app.post('/api/admin/users', auth, need(...OWN), json, (req, res) => {
  const b = req.body || {}, name = String(b.user || '').trim().slice(0, 40), role = ['owner', 'manager', 'staff'].includes(b.role) ? b.role : 'staff';
  if (!name || String(b.password || '').length < 8) return res.status(400).json({ error: 'Naam aur 8+ akshar ka password chahiye' });
  if (db.users.some(u => u.user === name)) return res.status(400).json({ error: 'Yeh naam pehle se hai' });
  db.users.push(mkUser(name, b.password, role)); audit(req.u, 'user add', name + ' ' + role); save(); done(res);
});
app.put('/api/admin/users/:id', auth, need(...OWN), json, (req, res) => {
  const u = db.users.find(x => x.id === req.params.id); if (!u) return res.status(404).json({ error: 'Not found' }); const b = req.body || {};
  const owners = db.users.filter(x => x.role === 'owner' && !x.disabled).length;
  if (['owner', 'manager', 'staff'].includes(b.role)) { if (u.role === 'owner' && b.role !== 'owner' && owners < 2) return res.status(400).json({ error: 'Kam se kam ek owner zaroori hai' }); u.role = b.role; }
  if (typeof b.disabled === 'boolean') { if (b.disabled && u.role === 'owner' && owners < 2) return res.status(400).json({ error: 'Kam se kam ek owner zaroori hai' }); if (b.disabled && u.id === req.u.id) return res.status(400).json({ error: 'Khud ko band nahi kar sakte' }); u.disabled = b.disabled; }
  if (b.password) { if (String(b.password).length < 8) return res.status(400).json({ error: 'Password 8+ akshar ka ho' }); const n = mkUser(u.user, b.password, u.role); u.salt = n.salt; u.hash = n.hash; }
  if (b.reset2fa) u.totp = null; audit(req.u, 'user edit', u.user); save(); done(res);
});
app.delete('/api/admin/users/:id', auth, need(...OWN), (req, res) => {
  const i = db.users.findIndex(x => x.id === req.params.id); if (i < 0) return res.status(404).json({ error: 'Not found' });
  if (db.users[i].id === req.u.id) return res.status(400).json({ error: 'Khud ko delete nahi kar sakte' });
  if (db.users[i].role === 'owner' && db.users.filter(x => x.role === 'owner').length < 2) return res.status(400).json({ error: 'Kam se kam ek owner zaroori hai' });
  audit(req.u, 'user delete', db.users[i].user); db.users.splice(i, 1); save(); done(res);
});
app.get('/api/admin/backup', authRead, (req, res) => { if (req.u.role !== 'owner') return res.status(403).send('Owner only'); audit(req.u, 'backup', 'downloaded'); save(); res.set('Content-Disposition', 'attachment; filename="sahkar-backup-' + new Date().toISOString().slice(0, 10) + '.json"').type('json').send(fs.readFileSync(DBF)); });
/* orders, invoices */
app.patch('/api/admin/orders/:id', auth, need(...ALL), json, (req, res) => {
  const o = db.orders.find(x => x.id === req.params.id); if (!o) return res.status(404).json({ error: 'Not found' }); const b = req.body || {};
  if (b.status !== undefined) {
    if (!['new', 'confirmed', 'dispatched', 'delivered', 'cancelled'].includes(b.status)) return res.status(400).json({ error: 'Bad status' });
    if (b.status !== o.status) {
      const p = db.products.find(x => x.id === o.productId);
      if (b.status === 'confirmed' && !o.stockDeducted) { if (p && p.trackStock) p.stock = Math.max(0, p.stock - o.qty); o.stockDeducted = true; }
      if (b.status === 'cancelled' && o.stockDeducted) { if (p && p.trackStock) p.stock += o.qty; o.stockDeducted = false; }
      o.status = b.status; (o.updates = o.updates || []).push({ ts: Date.now(), status: b.status }); audit(req.u, 'order', o.id + ' → ' + b.status);
    }
  }
  if (b.paid !== undefined) { o.paid = Math.round(num(b.paid, 0, 1e10, o.paid || 0)); o.payStatus = o.paid >= o.total ? 'paid' : o.paid > 0 ? 'partial' : 'unpaid'; audit(req.u, 'payment', o.id + ' ₹' + o.paid); }
  if (typeof b.note === 'string') o.note = b.note.slice(0, 300);
  save(); done(res);
});
app.get('/api/admin/doc/:id', authRead, (req, res) => {
  const o = db.orders.find(x => x.id === req.params.id); if (!o) return res.status(404).send('Not found');
  const type = req.query.type === 'invoice' ? 'invoice' : 'quote';
  if (type === 'invoice' && !o.invoiceNo) { db.counters.invoice++; o.invoiceNo = 'INV-' + String(db.counters.invoice).padStart(5, '0'); o.invoiceTs = Date.now(); audit(req.u, 'invoice', o.invoiceNo); save(); }
  res.set('Cache-Control', 'no-store').type('html').send(docHtml(o, type));
});
app.patch('/api/admin/sell/:id', auth, need(...ALL), json, (req, res) => { const r = db.sellRequests.find(x => x.id === req.params.id); if (!r) return res.status(404).json({ error: 'Not found' }); if (['new', 'contacted', 'done', 'rejected'].includes((req.body || {}).status)) r.status = req.body.status; save(); done(res); });
app.get('/api/admin/sellimg/:file', authRead, (req, res) => { if (!/^[a-f0-9]+\.(jpg|png|webp)$/.test(req.params.file)) return res.status(404).end(); res.set('Cache-Control', 'private,no-store').sendFile(path.join(PRIV, req.params.file)); });
app.patch('/api/admin/alerts/:id', auth, need(...ALL), json, (req, res) => { const a = db.alerts.find(x => x.id === req.params.id); if (!a) return res.status(404).json({ error: 'Not found' }); if (['active', 'triggered', 'done'].includes((req.body || {}).status)) a.status = req.body.status; save(); done(res); });
/* dealers */
app.post('/api/admin/dealers', auth, need(...OM), json, (req, res) => {
  const b = req.body || {}, name = String(b.name || '').trim().slice(0, 60); if (!name) return res.status(400).json({ error: 'Naam chahiye' });
  const d = { id: rid(), name, phone: String(b.phone || '').slice(0, 20), code: b32enc(crypto.randomBytes(5)).slice(0, 8), active: true, premium: { gold10g: num(b.gold10g, -1e7, 1e7, 0), silverKg: num(b.silverKg, -1e7, 1e7, 0), platinum10g: num(b.platinum10g, -1e7, 1e7, 0) } };
  db.dealers.push(d); audit(req.u, 'dealer add', name); save(); res.json(d);
});
app.put('/api/admin/dealers/:id', auth, need(...OM), json, (req, res) => {
  const d = db.dealers.find(x => x.id === req.params.id); if (!d) return res.status(404).json({ error: 'Not found' }); const b = req.body || {};
  if (typeof b.name === 'string' && b.name.trim()) d.name = b.name.trim().slice(0, 60); if (typeof b.active === 'boolean') d.active = b.active; if (b.newCode) d.code = b32enc(crypto.randomBytes(5)).slice(0, 8);
  for (const k of ['gold10g', 'silverKg', 'platinum10g']) if (b[k] !== undefined) d.premium[k] = num(b[k], -1e7, 1e7, d.premium[k]); audit(req.u, 'dealer edit', d.name); save(); done(res);
});
app.delete('/api/admin/dealers/:id', auth, need(...OM), (req, res) => { db.dealers = db.dealers.filter(x => x.id !== req.params.id); save(); done(res); });
/* register + ledger */
app.post('/api/admin/trades', auth, need(...OM), json, (req, res) => {
  const b = req.body || {}, t = { id: rid(), ts: b.date ? new Date(b.date).getTime() || Date.now() : Date.now(), type: b.type === 'sell' ? 'sell' : 'buy', metal: ['gold', 'silver', 'platinum'].includes(b.metal) ? b.metal : 'gold', purity: String(b.purity || '').slice(0, 10), grams: num(b.grams, 0.001, 1e8, 0), rate: num(b.rate, 0, 1e9, 0), party: String(b.party || '').slice(0, 60), note: String(b.note || '').slice(0, 200) };
  if (!t.grams) return res.status(400).json({ error: 'Gram sahi bharein' }); db.trades.unshift(t); save(); res.json(t);
});
app.delete('/api/admin/trades/:id', auth, need(...OM), (req, res) => { db.trades = db.trades.filter(x => x.id !== req.params.id); audit(req.u, 'trade delete', req.params.id); save(); done(res); });
app.post('/api/admin/ledger', auth, need(...OM), json, (req, res) => {
  const b = req.body || {}, e = { id: rid(), ts: b.date ? new Date(b.date).getTime() || Date.now() : Date.now(), type: ['expense', 'udhaar_diya', 'udhaar_liya', 'vasooli', 'chukaya'].includes(b.type) ? b.type : 'expense', party: String(b.party || '').slice(0, 60), amount: num(b.amount, 0.01, 1e10, 0), note: String(b.note || '').slice(0, 200) };
  if (!e.amount) return res.status(400).json({ error: 'Amount sahi bharein' }); db.ledger.unshift(e); save(); res.json(e);
});
app.delete('/api/admin/ledger/:id', auth, need(...OM), (req, res) => { db.ledger = db.ledger.filter(x => x.id !== req.params.id); audit(req.u, 'ledger delete', req.params.id); save(); done(res); });

/* products + images */
const EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
const upload = multer({ storage: multer.diskStorage({ destination: UP, filename: (r, f, cb) => cb(null, rid() + rid() + EXT[f.mimetype]) }), limits: { fileSize: 3 * 1024 * 1024, files: 5 }, fileFilter: (r, f, cb) => cb(EXT[f.mimetype] ? null : new Error('Sirf JPG, PNG ya WEBP image chalegi'), !!EXT[f.mimetype]) });
const imgUp = upload.fields([{ name: 'images', maxCount: 4 }, { name: 'image', maxCount: 1 }]);
const filesOf = req => [...((req.files && req.files.images) || []), ...((req.files && req.files.image) || [])];
const rmImg = f => { if (f && /^[a-f0-9]+\.(jpg|png|webp)$/.test(f)) fs.unlink(path.join(UP, f), () => {}); };
const yes = v => v === true || v === 'true' || v === 'on' || v === '1';
function clean(b) {
  const metal = METALS.includes(b.metal) ? b.metal : null, type = ['coin', 'bar'].includes(b.type) ? b.type : 'bar', weight = num(b.weight, 0.01, 100000, 0), purity = num(b.purity, 1, 1000, 0);
  if (!metal || !weight || !purity || !String(b.name || '').trim()) return null;
  return { name: String(b.name).trim().slice(0, 80), metal, type, weight, purity, making: num(b.making, 0, 1e8, 0), inStock: yes(b.inStock), featured: yes(b.featured), visible: yes(b.visible), priceMode: b.priceMode === 'fixed' ? 'fixed' : 'auto', fixedPrice: num(b.fixedPrice, 0, 1e9, 0), desc: String(b.desc || '').slice(0, 300), details: String(b.details || '').slice(0, 1200), sort: num(b.sort, 0, 9999, 999), trackStock: yes(b.trackStock), stock: Math.floor(num(b.stock, 0, 1e7, 0)), lowStock: Math.floor(num(b.lowStock, 0, 1e5, 5)) };
}
app.post('/api/admin/products', auth, need(...OM), imgUp, (req, res) => {
  const f = filesOf(req), p = clean(req.body); if (!p) { f.forEach(x => rmImg(x.filename)); return res.status(400).json({ error: 'Naam, metal, weight aur purity zaroori hain' }); }
  f.slice(4).forEach(x => rmImg(x.filename)); p.id = rid(); p.images = f.slice(0, 4).map(x => x.filename); p.image = p.images[0] || ''; db.products.push(p); audit(req.u, 'product add', p.name); save(); res.json(p);
});
app.put('/api/admin/products/:id', auth, need(...OM), imgUp, (req, res) => {
  const f = filesOf(req), p = db.products.find(x => x.id === req.params.id); if (!p) { f.forEach(x => rmImg(x.filename)); return res.status(404).json({ error: 'Not found' }); }
  const c = clean(req.body); if (!c) { f.forEach(x => rmImg(x.filename)); return res.status(400).json({ error: 'Naam, metal, weight aur purity zaroori hain' }); }
  let keep = p.images || []; try { if (req.body.keep !== undefined) { const k = JSON.parse(req.body.keep); if (Array.isArray(k)) keep = keep.filter(x => k.includes(x)); } } catch (e) {}
  if (req.body.removeImage === '1') keep = [];
  (p.images || []).filter(x => !keep.includes(x)).forEach(rmImg);
  const room = Math.max(0, 4 - keep.length); f.slice(room).forEach(x => rmImg(x.filename));
  Object.assign(p, c); p.images = keep.concat(f.slice(0, room).map(x => x.filename)); p.image = p.images[0] || ''; audit(req.u, 'product edit', p.name); save(); res.json(p);
});
app.delete('/api/admin/products/:id', auth, need(...OM), (req, res) => { const i = db.products.findIndex(x => x.id === req.params.id); if (i < 0) return res.status(404).json({ error: 'Not found' }); (db.products[i].images || []).forEach(rmImg); audit(req.u, 'product delete', db.products[i].name); db.products.splice(i, 1); save(); done(res); });

/* ---- price formula ---- */
app.put('/api/admin/formula', auth, need(...OM), json, (req, res) => {
  const b = req.body || {}, F = db.formula;
  if (Array.isArray(b.charges)) F.charges = b.charges.slice(0, 30).map(c => ({ id: String(c.id || rid()).slice(0, 20), name: String(c.name || 'Charge').slice(0, 40), kind: ['percent', 'perGram', 'per10g', 'perKg', 'perPiece'].includes(c.kind) ? c.kind : 'percent', value: num(c.value, -1e6, 1e6, 0),
    metals: (Array.isArray(c.metals) ? c.metals : []).filter(m => METALS.includes(m)), side: ['sell', 'buy', 'both'].includes(c.side) ? c.side : 'sell', productType: ['all', 'coin', 'bar'].includes(c.productType) ? c.productType : 'all', retailOnly: !!c.retailOnly, show: c.show !== false, active: c.active !== false }));
  if (b.buyback) { for (const m of METALS) if (b.buyback[m]) { F.buyback[m].marginPct = num(b.buyback[m].marginPct, 0, 50, F.buyback[m].marginPct); F.buyback[m].meltLossPct = num(b.buyback[m].meltLossPct, 0, 50, F.buyback[m].meltLossPct); } F.buyback.testingFee = num(b.buyback.testingFee, 0, 1e6, F.buyback.testingFee); }
  if (b.roundTo !== undefined) F.roundTo = [1, 5, 10, 50, 100].includes(+b.roundTo) ? +b.roundTo : F.roundTo;
  audit(req.u, 'formula', F.charges.length + ' charges'); save(); done(res);
});
app.get('/api/admin/preview', auth, need(...OM), async (req, res) => {
  const R = await getRates(null); if (!R.ok) return res.status(503).json({ error: 'Live rate unavailable' });
  const metals = {}; for (const m of METALS) { const sl = build(m, 'sell', R[m].ref, {}), bl = build(m, 'buy', R[m].ref, {}); metals[m] = { mult: DIV[m], unit: m === 'silver' ? '1 kg' : '10 g', ref: R[m].ref, sellLines: sl.lines, sell: sl.perGram, buyLines: bl.lines, buy: bl.perGram }; }
  let product = null; const p = db.products.find(x => x.id === req.query.product);
  if (p) { const pl = pieceLines(p.metal, p.type, {}), gr = db.settings.gstRate, metalVal = (p.type === 'coin' ? R[p.metal].sellCoin : R[p.metal].sellBar) * p.weight * p.purity / 999, ex = unitPrice(p, R);
    product = { name: p.name, fixed: p.priceMode === 'fixed', metalValue: metalVal, making: +p.making || 0, pieceLines: pl, exGst: ex, gst: ex * gr, total: ex * (1 + gr), buyBack: R[p.metal].buy * p.weight * p.purity / 999 }; }
  res.json({ metals, product, roundTo: db.formula.roundTo });
});

/* ---- dealer applications, messages ---- */
app.post('/api/admin/dealers/from-app/:id', auth, need(...OM), json, (req, res) => {
  const a = db.dealerApps.find(x => x.id === req.params.id); if (!a) return res.status(404).json({ error: 'Not found' }); const b = req.body || {};
  const d = { id: rid(), name: a.firm || a.name, phone: a.phone, code: b32enc(crypto.randomBytes(5)).slice(0, 8), active: true, premium: { gold10g: num(b.gold10g, -1e7, 1e7, 0), silverKg: num(b.silverKg, -1e7, 1e7, 0), platinum10g: num(b.platinum10g, -1e7, 1e7, 0) } };
  db.dealers.push(d); a.status = 'approved'; a.dealerId = d.id; audit(req.u, 'dealer approve', d.name); save(); res.json(d);
});
app.patch('/api/admin/dealer-apps/:id', auth, need(...OM), json, (req, res) => { const a = db.dealerApps.find(x => x.id === req.params.id); if (!a) return res.status(404).json({ error: 'Not found' }); if (['new', 'rejected'].includes((req.body || {}).status)) a.status = req.body.status; save(); done(res); });
app.patch('/api/admin/messages/:id', auth, need(...ALL), json, (req, res) => { const m = db.messages.find(x => x.id === req.params.id); if (!m) return res.status(404).json({ error: 'Not found' }); if (['new', 'replied', 'done'].includes((req.body || {}).status)) m.status = req.body.status; save(); done(res); });

/* ---- PDF / CSV downloads ---- */
const IN_D = t => new Date(t).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }), IN_DT = t => new Date(t).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'short', timeStyle: 'short' });
const rng = q => { const f = q.from && Date.parse(q.from + 'T00:00:00+05:30'), t = q.to && Date.parse(q.to + 'T23:59:59.999+05:30'); return [Number.isFinite(f) ? f : 0, Number.isFinite(t) ? t : Date.now() + 86400000]; };
const subOf = q => `Period: ${q.from || 'start'} to ${q.to || 'today'}${q.status && q.status !== 'all' ? ' · Status: ' + q.status : ''}`;
const csvCell = v => { const t = String(v == null ? '' : v); return /[",\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
function deliver(req, res, o) {
  if (req.query.fmt === 'csv') { res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${o.filename.replace(/\.pdf$/, '.csv')}"`, 'Cache-Control': 'no-store' }); return res.send('\ufeff' + [o.cols.map(c => c.h), ...(o.csv || o.rows)].map(r => r.map(csvCell).join(',')).join('\r\n')); }
  P.report(res, db.settings, o);
}
app.get('/api/admin/pdf/:type/:id', authRead, (req, res) => {
  const o = db.orders.find(x => x.id === req.params.id), type = req.params.type === 'invoice' ? 'invoice' : 'quote'; if (!o) return res.status(404).send('Not found');
  if (type === 'invoice' && !o.invoiceNo) { db.counters.invoice++; o.invoiceNo = 'INV-' + String(db.counters.invoice).padStart(5, '0'); o.invoiceTs = Date.now(); audit(req.u, 'invoice', o.invoiceNo); save(); }
  P.invoice(res, { ...db.settings }, o, type);
});
app.get('/api/admin/report/:name', authRead, (req, res) => {
  const q = req.query, [f, t] = rng(q), nm = req.params.name, day = new Date().toISOString().slice(0, 10), role = req.u.role, om = OM.includes(role);
  if (nm === 'orders') {
    let L = db.orders.filter(o => o.ts >= f && o.ts <= t && (!q.status || q.status === 'all' || o.status === q.status)); if (q.q) { const k = String(q.q).toLowerCase(); L = L.filter(o => (o.name + o.phone + o.product + o.id).toLowerCase().includes(k)); }
    const live = L.filter(o => o.status !== 'cancelled'), tot = live.reduce((a, o) => a + o.total, 0), paid = live.reduce((a, o) => a + (o.paid || 0), 0);
    audit(req.u, 'report', 'orders'); save();
    return deliver(req, res, { filename: `orders-${day}.pdf`, title: 'Orders report', sub: subOf(q), landscape: true, kpis: [['Orders', L.length], ['Order value', P.money(tot)], ['Received', P.money(paid)], ['Pending', P.money(Math.max(0, tot - paid))]],
      cols: [{ h: 'Date', w: 9 }, { h: 'Order ID', w: 9 }, { h: 'Invoice', w: 8 }, { h: 'Product', w: 24 }, { h: 'Qty', w: 4, align: 'right' }, { h: 'Amount', w: 12, align: 'right' }, { h: 'Paid', w: 11, align: 'right' }, { h: 'Status', w: 9 }, { h: 'Customer', w: 20 }],
      rows: L.map(o => [IN_D(o.ts), o.id, o.invoiceNo || '-', o.product, o.qty, P.money(o.total), P.money(o.paid || 0), o.status + ' / ' + (o.payStatus || 'unpaid'), `${o.name}\n${o.phone}${o.dealer ? '\nDealer: ' + o.dealer : ''}`]), totals: ['TOTAL', '', '', '', L.reduce((a, o) => a + o.qty, 0), P.money(tot), P.money(paid), '', ''],
      csv: L.map(o => [IN_D(o.ts), o.id, o.invoiceNo || '', o.product, o.qty, o.total, o.paid || 0, o.status, o.payStatus || 'unpaid', o.name, o.phone, o.city, o.state || '', o.dealer || '']), });
  }
  if (nm === 'sell') {
    const L = db.sellRequests.filter(o => o.ts >= f && o.ts <= t); audit(req.u, 'report', 'sell'); save();
    return deliver(req, res, { filename: `sell-requests-${day}.pdf`, title: 'Sell-to-us requests', sub: subOf(q), landscape: true, cols: [{ h: 'Date', w: 10 }, { h: 'Metal', w: 9 }, { h: 'Weight (g)', w: 9, align: 'right' }, { h: 'Purity', w: 8 }, { h: 'Customer', w: 20 }, { h: 'City', w: 12 }, { h: 'Status', w: 9 }, { h: 'Note', w: 24 }],
      rows: L.map(o => [IN_D(o.ts), o.metal, o.weight, o.purity || '-', `${o.name}\n${o.phone}`, o.city, o.status, o.note]), kpis: [['Requests', L.length], ['Total weight (g)', L.reduce((a, o) => a + o.weight, 0).toFixed(2)]] });
  }
  if (!om) return res.status(403).send('Aapko is report ki permission nahi hai');
  if (nm === 'register') {
    const L = db.trades.filter(o => o.ts >= f && o.ts <= t).sort((a, b) => a.ts - b.ts), kp = [];
    for (const m of METALS) { const b = L.filter(x => x.metal === m && x.type === 'buy').reduce((a, x) => a + x.grams, 0), s2 = L.filter(x => x.metal === m && x.type === 'sell').reduce((a, x) => a + x.grams, 0); kp.push([cap(m) + ' net (g)', (b - s2).toFixed(2) + `  (in ${b.toFixed(1)} / out ${s2.toFixed(1)})`]); }
    const bv = L.filter(x => x.type === 'buy').reduce((a, x) => a + x.grams * x.rate, 0), sv = L.filter(x => x.type === 'sell').reduce((a, x) => a + x.grams * x.rate, 0); kp.push(['Bought / Sold value', P.money(bv) + ' / ' + P.money(sv)]); audit(req.u, 'report', 'register'); save();
    return deliver(req, res, { filename: `trading-register-${day}.pdf`, title: 'Daily trading register', sub: subOf(q), landscape: true, kpis: kp.slice(0, 4),
      cols: [{ h: 'Date & time', w: 13 }, { h: 'Type', w: 8 }, { h: 'Metal', w: 8 }, { h: 'Purity', w: 7 }, { h: 'Gram', w: 8, align: 'right' }, { h: 'Rate / g', w: 11, align: 'right' }, { h: 'Value', w: 13, align: 'right' }, { h: 'Party', w: 14 }, { h: 'Note', w: 18 }],
      rows: L.map(x => [IN_DT(x.ts), x.type === 'buy' ? 'Bought' : 'Sold', x.metal, x.purity || '-', x.grams, P.money(x.rate), P.money(x.grams * x.rate), x.party, x.note]), totals: ['TOTAL', '', '', '', L.reduce((a, x) => a + x.grams, 0).toFixed(2), '', P.money(bv + sv), '', ''],
      csv: L.map(x => [IN_DT(x.ts), x.type, x.metal, x.purity, x.grams, x.rate, x.grams * x.rate, x.party, x.note]) });
  }
  if (nm === 'ledger') {
    const L = db.ledger.filter(o => o.ts >= f && o.ts <= t).sort((a, b) => a.ts - b.ts), P2 = {}; db.ledger.filter(e => e.type !== 'expense').forEach(e => { const p = P2[e.party || '-'] || (P2[e.party || '-'] = { get: 0, owe: 0 }); if (e.type === 'udhaar_diya') p.get += e.amount; if (e.type === 'vasooli') p.get -= e.amount; if (e.type === 'udhaar_liya') p.owe += e.amount; if (e.type === 'chukaya') p.owe -= e.amount; });
    const get = Object.values(P2).reduce((a, p) => a + Math.max(0, p.get), 0), owe = Object.values(P2).reduce((a, p) => a + Math.max(0, p.owe), 0), ex = L.filter(x => x.type === 'expense').reduce((a, x) => a + x.amount, 0);
    const LT = { expense: 'Expense', udhaar_diya: 'Credit given', vasooli: 'Received back', udhaar_liya: 'Credit taken', chukaya: 'Paid back' }; audit(req.u, 'report', 'ledger'); save();
    const bal = Object.entries(P2).filter(([, p]) => p.get > 0.005 || p.owe > 0.005).map(([k, p]) => [k, p.get > 0 ? P.money(p.get) : '-', p.owe > 0 ? P.money(p.owe) : '-']);
    return deliver(req, res, { filename: `ledger-${day}.pdf`, title: 'Expenses and credit (udhaar) ledger', sub: subOf(q) + '  ·  Party balances below are all-time.', kpis: [['To receive (all-time)', P.money(get)], ['To pay (all-time)', P.money(owe)], ['Expenses (period)', P.money(ex)]],
      cols: [{ h: 'Date', w: 11 }, { h: 'Type', w: 14 }, { h: 'Party / category', w: 20 }, { h: 'Amount', w: 14, align: 'right' }, { h: 'Note', w: 28 }], rows: L.map(x => [IN_D(x.ts), LT[x.type], x.party, P.money(x.amount), x.note]),
      csv: L.map(x => [IN_D(x.ts), x.type, x.party, x.amount, x.note]), extraTitle: 'Party balances (all-time)', extraCols: [{ h: 'Party', w: 30 }, { h: 'To receive', w: 20, align: 'right' }, { h: 'To pay', w: 20, align: 'right' }], extra: bal });
  }
  if (nm === 'customers') {
    const C = new Map(); db.orders.filter(o => o.status !== 'cancelled').forEach(o => { const k = o.phone.replace(/\D/g, '').slice(-10), c = C.get(k) || { name: o.name, phone: o.phone, city: o.city, n: 0, total: 0, last: 0 }; c.n++; c.total += o.total; if (o.ts > c.last) { c.last = o.ts; c.name = o.name; c.city = o.city; } C.set(k, c); });
    const L = [...C.values()].sort((a, b) => b.total - a.total); audit(req.u, 'report', 'customers'); save();
    return deliver(req, res, { filename: `customers-${day}.pdf`, title: 'Customer list', sub: 'Built from non-cancelled orders', kpis: [['Customers', L.length], ['Total business', P.money(L.reduce((a, c) => a + c.total, 0))]],
      cols: [{ h: 'Name', w: 20 }, { h: 'Mobile', w: 14 }, { h: 'City', w: 14 }, { h: 'Orders', w: 7, align: 'right' }, { h: 'Total spend', w: 15, align: 'right' }, { h: 'Last order', w: 12 }], rows: L.map(c => [c.name, c.phone, c.city, c.n, P.money(c.total), IN_D(c.last)]), csv: L.map(c => [c.name, c.phone, c.city, c.n, c.total, IN_D(c.last)]) });
  }
  res.status(404).send('Unknown report');
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
app.use((err, req, res, next) => res.status(400).json({ error: err.message || 'Error' }));
app.use('/uploads', express.static(UP, { maxAge: '7d', index: false }));
app.use(express.static(path.join(__dirname, 'public')));
module.exports = { totp, b32enc };
if (require.main === module) app.listen(PORT, () => { console.log('Sahkar running on port ' + PORT); if (!db.users.length) console.log(`\nPehli baar: browser mein http://localhost:${PORT}/admin/ kholein aur apna admin account banayein.\n`); });
