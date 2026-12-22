'use strict';
const PDFDocument = require('pdfkit');
const NAVY = '#0E1630', GOLD = '#B98720', LINE = '#D3D8E2', MUT = '#555B6E', ZEBRA = '#F4F6FA';
const IST = { timeZone: 'Asia/Kolkata' };
const money = n => 'Rs. ' + (+n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dt = t => new Date(t).toLocaleString('en-IN', { ...IST, day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const dd = t => new Date(t).toLocaleDateString('en-IN', { ...IST, day: '2-digit', month: 'short', year: 'numeric' });

const O = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const T = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
const b100 = n => n < 20 ? O[n] : T[Math.floor(n / 10)] + (n % 10 ? ' ' + O[n % 10] : '');
const b1000 = n => n < 100 ? b100(n) : O[Math.floor(n / 100)] + ' Hundred' + (n % 100 ? ' ' + b100(n % 100) : '');
function words(amount) {
  const a = Math.round((+amount || 0) * 100), r = Math.floor(a / 100), p = a % 100;
  if (!r && !p) return 'Zero Rupees Only';
  let n = r, s = '';
  const cr = Math.floor(n / 1e7); n %= 1e7; const la = Math.floor(n / 1e5); n %= 1e5; const th = Math.floor(n / 1e3); n %= 1e3;
  if (cr) s += b1000(cr) + ' Crore '; if (la) s += b100(la) + ' Lakh '; if (th) s += b100(th) + ' Thousand '; if (n) s += b1000(n);
  return (r ? s.trim() + ' Rupees' : '') + (r && p ? ' and ' : '') + (p ? b100(p) + ' Paise' : '') + ' Only';
}

function start(res, filename, o = {}) {
  const doc = new PDFDocument({ size: 'A4', layout: o.landscape ? 'landscape' : 'portrait', margin: 40, bufferPages: true, info: { Title: o.title || filename, Author: o.author || 'Sahkar' } });
  if (res.set) res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${filename}"`, 'Cache-Control': 'no-store' });
  doc.pipe(res); return doc;
}
function band(doc, s) {
  const W = doc.page.width;
  doc.rect(0, 0, W, 74).fill(NAVY); doc.rect(0, 74, W, 3).fill(GOLD);
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(21).text(s.name || 'Business', 40, 20, { width: W - 80, lineBreak: false });
  const line = [s.address, s.phoneShow && 'Ph: ' + s.phoneShow, s.email, s.gstin && 'GSTIN: ' + s.gstin].filter(Boolean).join('   |   ');
  doc.font('Helvetica').fontSize(8.5).fillColor('#C9D1EA').text(line, 40, 48, { width: W - 80, lineBreak: false, ellipsis: true });
  doc.fillColor('#000'); doc.x = 40; doc.y = 92;
}
function runningHeader(doc, s, title) {
  doc.on('pageAdded', () => {
    const W = doc.page.width, m = doc.page.margins.bottom; doc.page.margins.bottom = 0;
    doc.rect(0, 0, W, 6).fill(NAVY);
    doc.font('Helvetica').fontSize(8).fillColor(MUT).text(`${s.name} · ${title}`, 40, 18, { width: W - 80, lineBreak: false });
    doc.moveTo(40, 32).lineTo(W - 40, 32).strokeColor(LINE).lineWidth(.5).stroke();
    doc.page.margins.bottom = m; doc.fillColor('#000'); doc.x = 40; doc.y = 44;
  });
}
function footer(doc, s) {
  const n = doc.bufferedPageRange().count;
  for (let i = 0; i < n; i++) {
    doc.switchToPage(i); const m = doc.page.margins.bottom; doc.page.margins.bottom = 0;
    doc.font('Helvetica').fontSize(7.5).fillColor('#8A90A2').text(`${s.name}  ·  Generated ${dt(Date.now())}  ·  Page ${i + 1} of ${n}`, 40, doc.page.height - 26, { width: doc.page.width - 80, align: 'center', lineBreak: false });
    doc.page.margins.bottom = m;
  }
}
function heading(doc, text, sub) {
  doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(16).text(text, 40, doc.y, { width: doc.page.width - 80 });
  if (sub) doc.font('Helvetica').fontSize(9).fillColor(MUT).text(sub, 40, doc.y + 2, { width: doc.page.width - 80 });
  doc.moveDown(.7); doc.fillColor('#000'); doc.x = 40;
}
function kpis(doc, items) {
  if (!items || !items.length) return;
  const W = doc.page.width - 80, n = items.length, gap = 8, w = (W - gap * (n - 1)) / n, y = doc.y;
  items.forEach((it, i) => {
    const x = 40 + i * (w + gap);
    doc.roundedRect(x, y, w, 44, 4).fill(ZEBRA);
    doc.fillColor(MUT).font('Helvetica').fontSize(8).text(String(it[0]), x + 8, y + 7, { width: w - 16, lineBreak: false });
    doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(11.5).text(String(it[1]), x + 8, y + 22, { width: w - 16, lineBreak: false, ellipsis: true });
  });
  doc.y = y + 56; doc.fillColor('#000'); doc.x = 40;
}
function table(doc, cols, rows, totals) {
  const x0 = 40, W = doc.page.width - 80, sc = W / cols.reduce((a, c) => a + c.w, 0), widths = cols.map(c => c.w * sc);
  const head = () => {
    const y = doc.y; doc.rect(x0, y, W, 20).fill(NAVY); doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(8.5);
    let x = x0; cols.forEach((c, i) => { doc.text(c.h, x + 4, y + 6, { width: widths[i] - 8, align: c.align || 'left', lineBreak: false }); x += widths[i]; });
    doc.y = y + 20; doc.fillColor('#000');
  };
  const row = (r, ri, bold) => {
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.5);
    const cells = cols.map((c, i) => String(r[i] == null ? '' : r[i])), h = Math.max(...cells.map((t, i) => doc.heightOfString(t, { width: widths[i] - 8 }))) + 8;
    if (doc.y + h > doc.page.height - 50) { doc.addPage(); head(); doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.5); }
    const y = doc.y; if (bold) doc.rect(x0, y, W, h).fill('#E6EAF3'); else if (ri % 2 === 0) doc.rect(x0, y, W, h).fill(ZEBRA);
    doc.fillColor('#111'); let x = x0; cells.forEach((t, i) => { doc.text(t, x + 4, y + 4, { width: widths[i] - 8, align: cols[i].align || 'left' }); x += widths[i]; });
    doc.moveTo(x0, y + h).lineTo(x0 + W, y + h).strokeColor(LINE).lineWidth(.5).stroke(); doc.y = y + h;
  };
  head(); rows.forEach((r, i) => row(r, i)); if (totals) row(totals, 1, true);
  doc.x = 40;
}
function report(res, s, o) {
  const doc = start(res, o.filename, { landscape: o.landscape, title: o.title, author: s.name });
  band(doc, s); runningHeader(doc, s, o.title); heading(doc, o.title, o.sub); kpis(doc, o.kpis);
  if (!o.rows.length) doc.font('Helvetica').fontSize(10).fillColor(MUT).text('Is period mein koi record nahi mila.', 40, doc.y);
  else table(doc, o.cols, o.rows, o.totals);
  if (o.extra && o.extra.length) { doc.moveDown(1.2); if (doc.y > doc.page.height - 120) doc.addPage(); doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(12).text(o.extraTitle || 'Details', 40, doc.y); doc.moveDown(.4); table(doc, o.extraCols, o.extra); }
  footer(doc, s); doc.end();
}

function invoice(res, s, o, type) {
  const isInv = type === 'invoice', no = isInv ? o.invoiceNo : 'QT-' + String(o.id).toUpperCase();
  const doc = start(res, `${isInv ? 'invoice' : 'quotation'}-${no}.pdf`, { title: (isInv ? 'Tax Invoice ' : 'Quotation ') + no, author: s.name });
  band(doc, s); runningHeader(doc, s, (isInv ? 'Tax Invoice ' : 'Quotation ') + no);
  const W = doc.page.width - 80, half = W / 2 - 6, gr = o.gstRate !== undefined ? o.gstRate : s.gstRate, base = o.base !== undefined ? o.base : o.unit / (1 + gr);
  const taxable = base * o.qty, gst = taxable * gr, round = o.total - (taxable + gst), paid = +o.paid || 0;
  doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(20).text(isInv ? 'TAX INVOICE' : 'QUOTATION', 40, 92);
  doc.fillColor(GOLD).fontSize(9).text(isInv ? 'Original for recipient' : 'Not a tax invoice', 40, 116);
  const y0 = 138, bh = 88;
  doc.roundedRect(40, y0, half, bh, 5).fill(ZEBRA); doc.roundedRect(40 + half + 12, y0, half, bh, 5).fill(ZEBRA);
  doc.fillColor(MUT).font('Helvetica-Bold').fontSize(8).text('BILLED TO', 50, y0 + 8); doc.fillColor('#111').font('Helvetica-Bold').fontSize(11).text(o.name || '-', 50, y0 + 21, { width: half - 20 });
  doc.font('Helvetica').fontSize(9).fillColor('#222').text([o.phone && 'Mobile: ' + o.phone, [o.city, o.state].filter(Boolean).join(', '), o.dealer && 'Dealer: ' + o.dealer].filter(Boolean).join('\n'), 50, y0 + 38, { width: half - 20 });
  const kv = [[isInv ? 'Invoice no.' : 'Quotation no.', no], ['Date', dd(isInv ? (o.invoiceTs || o.ts) : Date.now())], ['Order ID', String(o.id)], ['Place of supply', o.state || o.city || '-'], [isInv ? 'Payment' : 'Valid for', isInv ? (o.payStatus || 'unpaid').toUpperCase() : (s.quoteValid || 10) + ' minutes']];
  kv.forEach((r, i) => { const yy = y0 + 8 + i * 15; doc.font('Helvetica').fontSize(8.5).fillColor(MUT).text(r[0], 40 + half + 24, yy, { width: 90, lineBreak: false }); doc.font('Helvetica-Bold').fillColor('#111').text(String(r[1]), 40 + half + 120, yy, { width: half - 120, lineBreak: false, ellipsis: true }); });
  doc.y = y0 + bh + 16; doc.x = 40;
  const HSN = { gold: '7108', silver: '7106', platinum: '7110' };
  table(doc, [{ h: '#', w: 3 }, { h: 'Description', w: 26 }, { h: 'HSN', w: 7 }, { h: 'Qty', w: 5, align: 'right' }, { h: 'Rate', w: 13, align: 'right' }, { h: 'Taxable value', w: 14, align: 'right' }, { h: 'GST', w: 6, align: 'right' }, { h: 'Amount', w: 15, align: 'right' }],
    [[1, o.product, HSN[o.metal] || '', o.qty, money(base), money(taxable), Math.round(gr * 1000) / 10 + '%', money(taxable + gst)]]);
  doc.moveDown(.8);
  const bs = (s.businessState || '').trim().toLowerCase(), cs = (o.state || '').trim().toLowerCase(), rows = [['Taxable value', money(taxable)]];
  if (bs && cs && bs === cs) { rows.push([`CGST @ ${Math.round(gr * 500) / 10}%`, money(gst / 2)], [`SGST @ ${Math.round(gr * 500) / 10}%`, money(gst / 2)]); }
  else if (bs && cs) rows.push([`IGST @ ${Math.round(gr * 1000) / 10}%`, money(gst)]);
  else rows.push([`GST @ ${Math.round(gr * 1000) / 10}%`, money(gst)]);
  if (Math.abs(round) > 0.004) rows.push(['Round off', money(round)]);
  const bx = 40 + W - 240, yt = doc.y; let yy = yt;
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor(MUT).text('Amount in words', 40, yt, { width: W - 260 });
  doc.font('Helvetica').fontSize(9.5).fillColor('#111').text(words(o.total), 40, yt + 12, { width: W - 260 }); const wEnd = doc.y;
  rows.forEach(r => { doc.font('Helvetica').fontSize(9.5).fillColor('#222').text(r[0], bx, yy, { width: 120, lineBreak: false }); doc.text(r[1], bx + 110, yy, { width: 130, align: 'right', lineBreak: false }); yy += 16; });
  doc.rect(bx, yy + 2, 240, 26).fill(NAVY); doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(11).text('TOTAL', bx + 10, yy + 9, { lineBreak: false }); doc.text(money(o.total), bx + 90, yy + 9, { width: 140, align: 'right', lineBreak: false });
  yy += 34;
  if (isInv && (paid || o.payStatus === 'paid')) { doc.font('Helvetica').fontSize(9.5).fillColor('#222').text('Paid', bx, yy, { lineBreak: false }); doc.text(money(paid), bx + 110, yy, { width: 130, align: 'right', lineBreak: false }); yy += 16; doc.font('Helvetica-Bold').text('Balance due', bx, yy, { lineBreak: false }); doc.text(money(Math.max(0, o.total - paid)), bx + 110, yy, { width: 130, align: 'right', lineBreak: false }); yy += 18; }
  doc.y = Math.max(wEnd, yy) + 14; doc.x = 40;
  const terms = (s.terms && s.terms.trim()) || (isInv ? '1. Rates are market-linked; this invoice reflects the rate on the date of sale.\n2. Goods once sold cannot be returned. Buy-back is at our prevailing buy-back rate after purity testing.\n3. Please check the package for tampering before accepting delivery.\n4. Subject to local jurisdiction.' : '1. Prices are market-linked and change continuously. This quotation is valid only for the time stated above.\n2. KYC and payment are required to confirm the order.\n3. Final price is confirmed by us at the time of booking.');
  if (doc.y > doc.page.height - 190) doc.addPage();
  if (s.bank && s.bank.trim()) { doc.font('Helvetica-Bold').fontSize(9).fillColor(NAVY).text('Bank details', 40, doc.y); doc.font('Helvetica').fontSize(9).fillColor('#222').text(s.bank, 40, doc.y + 2, { width: W / 2 }); doc.moveDown(.6); }
  doc.font('Helvetica-Bold').fontSize(9).fillColor(NAVY).text('Terms & conditions', 40, doc.y); doc.font('Helvetica').fontSize(8.5).fillColor('#333').text(terms, 40, doc.y + 2, { width: W - 190 });
  const sy = Math.max(doc.y + 24, doc.page.height - 120);
  doc.font('Helvetica').fontSize(9).fillColor('#222').text('For ' + s.name, 40 + W - 170, sy - 40, { width: 170, align: 'right' });
  doc.moveTo(40 + W - 170, sy).lineTo(40 + W, sy).strokeColor('#777').lineWidth(.7).stroke(); doc.fontSize(8.5).fillColor(MUT).text('Authorised signatory', 40 + W - 170, sy + 4, { width: 170, align: 'right' });
  footer(doc, s); doc.end();
}
module.exports = { report, invoice, words, money, dt, dd };
