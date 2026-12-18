'use strict';
/* ========== أدوات ========== */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LOC = 'ar-EG-u-nu-latn';
const nf = new Intl.NumberFormat(LOC, {maximumFractionDigits: 2});
const nf0 = new Intl.NumberFormat(LOC, {maximumFractionDigits: 0});
const fmt = n => n == null || isNaN(n) ? '—' : nf.format(n);
const MONTHS = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
const MSHORT = ['ينا','فبر','مار','أبر','ماي','يون','يول','أغس','سبت','أكت','نوف','ديس'];
const store = {
  get(k, d) { try { const v = localStorage.getItem('souq.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('souq.' + k, JSON.stringify(v)); } catch {} }
};
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(() => t.hidden = true, 2400); }
function ask(msg) {
  return new Promise(res => {
    const d = $('#dlgAsk'); $('#askMsg').textContent = msg;
    const done = v => { d.close(); res(v); };
    $('#askYes').onclick = () => done(true); $('#askNo').onclick = () => done(false);
    d.onclose = () => res(false); d.showModal();
  });
}
function showExport(title, text, filename, mime) {
  $('#exTitle').textContent = title; $('#exText').value = text;
  $('#exCopy').onclick = async () => { try { await navigator.clipboard.writeText(text); toast('تم النسخ'); } catch { $('#exText').select(); toast('حدد النص وانسخه يدوياً'); } };
  $('#exDl').onclick = () => { try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([(mime.includes('csv') ? '\ufeff' : '') + text], {type: mime})); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); } catch { toast('التنزيل غير متاح هنا — استخدم النسخ'); } };
  $('#dlgExport').showModal();
}
function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h >>> 0) % 100000) / 100000; }
const isoDate = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const TODAY = new Date();
const TODAY_ISO = isoDate(TODAY);
const CUR_M = TODAY.getMonth() + 1;
const dayNum = d => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const fmtDate = (d, o = {weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'}) => new Intl.DateTimeFormat(LOC, o).format(d);
const catName = id => (CATS.find(c => c.id === id) || {}).name || id;
const ARROW = {
  up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M12 19V5m0 0-6 6m6-6 6 6"/></svg>',
  down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M12 5v14m0 0-6-6m6 6 6-6"/></svg>',
  flat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M5 12h14"/></svg>'
};
const DIR_LBL = {up: 'ارتفاع', down: 'انخفاض', flat: 'ثبات'};
const chgHtml = (c, dir) => `<span class="chg ${dir}" title="${DIR_LBL[dir]}">${ARROW[dir]}${dir === 'flat' ? '0%' : (c > 0 ? '+' : '') + nf.format(Math.round(c * 10) / 10) + '%'}</span>`;

/* ========== نموذج الأسعار ========== */
let manual = store.get('manual', {}); // {date:{market:{item:{min,max}}}}
function roundP(x, base) { const step = base >= 40 ? 1 : base >= 8 ? .5 : .25; return Math.max(step, Math.round(x / step) * step); }
function modelPrice(item, mk, date) {
  const d = dayNum(date), k = item.id;
  const p1 = hash(k + 'a') * 6.28, p2 = hash(k + 'b') * 6.28;
  const n = (hash(k + ':' + d) - .5) * 2, n2 = (hash(k + ':' + (d - 1)) - .5) * 2;
  const wave = .55 * Math.sin(d / (17 + hash(k) * 12) + p1) + .25 * Math.sin(d / 5.3 + p2) + .25 * n + .12 * n2;
  const mkBias = 1 + (hash(k + mk.id) - .5) * .08;
  // ميل موسمي بسيط من بيانات الإنتاج: الذروة تخفض السعر
  const crop = PRODUCTION[ITEM_CROP[k]];
  let season = 0;
  if (crop) { const m = date.getMonth() + 1, tot = crop.rows.reduce((s, r) => s + r.a, 0); const sup = crop.rows.reduce((s, r) => s + (r.p.includes(m) ? r.a : r.s.includes(m) ? r.a * .55 : 0), 0) / tot; season = (.45 - sup) * .25; }
  const avg = item.base * mk.f * mkBias * (1 + item.v * wave + season);
  return {min: roundP(avg * (1 - item.sp / 2), item.base), max: roundP(avg * (1 + item.sp / 2), item.base)};
}
function priceOn(item, mk, date) {
  const m = manual[isoDate(date)]?.[mk.id]?.[item.id];
  const r = m ? {min: +m.min, max: +m.max, manual: true} : modelPrice(item, mk, date);
  r.avg = Math.round((r.min + r.max) / 2 * 100) / 100;
  return r;
}
function quote(item, mk, date = TODAY) {
  const t = priceOn(item, mk, date), y = priceOn(item, mk, addDays(date, -1));
  const chg = (t.avg - y.avg) / y.avg * 100;
  const dir = Math.abs(chg) < 1 ? 'flat' : chg > 0 ? 'up' : 'down';
  return {item, ...t, prev: y.avg, chg: Math.round(chg * 10) / 10, dir, pkgp: t.avg * item.w};
}
function supplyIndex(cropId, m) {
  const c = PRODUCTION[cropId]; if (!c) return null;
  const tot = c.rows.reduce((s, r) => s + r.a, 0);
  return c.rows.reduce((s, r) => s + (r.p.includes(m) ? r.a : r.s.includes(m) ? r.a * .55 : 0), 0) / tot;
}
function supplyLabel(v) {
  if (v == null) return null;
  if (v >= .5) return {cls: 'high', t: 'وفرة في المعروض', p: 'ضغط هبوطي على الأسعار'};
  if (v >= .25) return {cls: 'mid', t: 'معروض متوسط', p: 'أسعار مستقرة نسبياً مع تذبذب'};
  return {cls: 'low', t: 'شح في المعروض', p: 'ضغط صعودي على الأسعار'};
}

/* ========== التنقل ========== */
const TABS = [
  {id: 'prices', name: 'الأسعار', icon: '<path d="M3 17l6-6 4 4 8-8M15 7h6v6"/>'},
  {id: 'prod', name: 'الإنتاج', icon: '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>'},
  {id: 'weather', name: 'الطقس', icon: '<path d="M7 18a5 5 0 1 1 1-9.9A6 6 0 0 1 19 10a4 4 0 0 1-1 8z"/>'},
  {id: 'advice', name: 'الإرشادات', icon: '<path d="M12 3c-4 4-6 7-6 10a6 6 0 0 0 12 0c0-3-2-6-6-10z"/>'},
  {id: 'traders', name: 'دليل التجار', icon: '<path d="M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM22 19v-1a4 4 0 0 0-3-3.9M16 4.1a3 3 0 0 1 0 5.8"/>'}
];
function buildTabs() {
  const html = TABS.map(t => `<button class="tab" role="tab" data-tab="${t.id}" aria-selected="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${t.icon}</svg>${t.name}</button>`).join('');
  $('#topTabs').innerHTML = html; $('#bottomTabs').innerHTML = html;
  $$('.tab').forEach(b => b.onclick = () => go(b.dataset.tab));
}
function go(id) {
  if (!TABS.some(t => t.id === id)) id = 'prices';
  $$('dialog[open]').forEach(d => d.close());
  $$('.view').forEach(v => v.classList.toggle('on', v.id === 'v-' + id));
  $$('.tab').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === id));
  if (location.hash !== '#' + id) history.replaceState(null, '', '#' + id);
  window.scrollTo({top: 0});
}

/* ========== 1. الأسعار ========== */
const P = {market: store.get('market', 'obour'), cat: '', q: '', dir: '', sort: {k: 'cat', d: 1}};
const curMarket = () => MARKETS.find(m => m.id === P.market) || MARKETS[0];
function allQuotes(mk = curMarket()) { return ITEMS.map(i => quote(i, mk)); }

function renderPrices() {
  const mk = curMarket(), qs = allQuotes(mk);
  const hasManual = qs.some(q => q.manual);
  const st = $('#priceStamp');
  st.querySelector('.dot').classList.toggle('live', hasManual);
  const lastEdit = store.get('lastEdit', null);
  st.querySelector('span').textContent = hasManual && lastEdit
    ? `آخر تحديث: ${fmtDate(new Date(lastEdit), {day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit'})} — ${mk.name} (إدخال يدوي)`
    : `آخر تحديث: ${fmtDate(TODAY, {day: 'numeric', month: 'long', year: 'numeric'})} 06:30 ص — ${mk.name} (بيانات نموذجية)`;
  const n = {up: 0, down: 0, flat: 0}; qs.forEach(q => n[q.dir]++);
  $('#priceKpis').innerHTML = [
    ['الأصناف المتداولة', qs.length, mk.name],
    ['ارتفاع', n.up, 'صنف ارتفع سعره', 'var(--up)'],
    ['انخفاض', n.down, 'صنف انخفض سعره', 'var(--down)'],
    ['ثبات', n.flat, 'تغير أقل من 1%', 'var(--flat)']
  ].map(([a, b, c, col]) => `<div class="card kpi"><small>${a}</small><b class="num" ${col ? `style="color:${col}"` : ''}>${b}</b><span>${c}</span></div>`).join('');
  const sorted = [...qs].sort((a, b) => b.chg - a.chg);
  const mv = list => list.map(q => `<li><span>${q.item.em} ${esc(q.item.name)} <small class="pill">${fmt(q.avg)} ج/${q.item.unit}</small></span>${chgHtml(q.chg, q.dir)}</li>`).join('') || '<li class="empty">لا يوجد</li>';
  $('#moversUp').innerHTML = mv(sorted.filter(q => q.dir === 'up').slice(0, 5));
  $('#moversDown').innerHTML = mv(sorted.filter(q => q.dir === 'down').reverse().slice(0, 5));
  // ticker
  const tk = qs.filter(q => ['tomato','potato','onionr','garlic','navel','lemon','banbal','strawb','cucumber','pepper','mandarin','siwi'].includes(q.item.id))
    .map(q => `<span>${q.item.name} <b>${fmt(q.avg)}</b> <span style="opacity:.85">${q.dir === 'up' ? '▲' : q.dir === 'down' ? '▼' : '■'} ${Math.abs(q.chg)}%</span></span>`).join('');
  $('#ticker').innerHTML = tk + tk;
  renderPriceTable(qs);
  $('#priceNote').innerHTML = `الأسعار بالجنيه المصري لكل ${'<b>'}وحدة${'</b>'} (كجم ما لم يُذكر رأس/ربطة) للدرجة الأولى تسليم أرض السوق. سعر العبوة = متوسط السعر × الوزن/العدد التقريبي للعبوة. البيانات الافتراضية <b>نموذجية تقديرية</b> لتشغيل اللوحة؛ استخدم زر "تحديث الأسعار" لإدخال نشرة اليوم الفعلية من السوق (مثل نشرة سوق العبور أو بوابة الأسعار الحكومية). اضغط على أي صنف لعرض منحنى 30 يوماً والمقارنة بين الأسواق.`;
}
function renderPriceTable(qs) {
  const q = P.q.trim();
  let rows = qs.filter(x => (!P.cat || x.item.cat === P.cat) && (!P.dir || x.dir === P.dir) && (!q || x.item.name.includes(q) || catName(x.item.cat).includes(q) || x.item.pkg.includes(q)));
  const {k, d} = P.sort, catIdx = c => CATS.findIndex(x => x.id === c);
  const val = x => k === 'name' ? x.item.name : k === 'cat' ? catIdx(x.item.cat) : k === 'pkg' ? x.item.pkg : x[k];
  rows.sort((a, b) => { const A = val(a), B = val(b); return (typeof A === 'string' ? A.localeCompare(B, 'ar') : A - B) * d || ITEMS.indexOf(a.item) - ITEMS.indexOf(b.item); });
  $$('#pTable th.sort').forEach(th => th.className = 'sort' + (th.classList.contains('hide-sm') || ['cat','pkgp'].includes(th.dataset.k) ? ' hide-sm' : '') + (th.dataset.k === k ? (d > 0 ? ' asc' : ' desc') : ''));
  $('#pTable tbody').innerHTML = rows.map(x => `<tr class="click" data-id="${x.item.id}" tabindex="0">
    <td class="c-name"><b>${x.item.em} ${esc(x.item.name)}</b>${x.manual ? '<span class="edited">● يدوي</span>' : ''}<small>جنيه / ${x.item.unit}</small></td>
    <td class="hide-sm"><span class="pill">${catName(x.item.cat)}</span></td>
    <td>${x.item.pkg}<small style="display:block;color:var(--mut);font-size:12px">${x.item.unit === 'كجم' ? '≈ ' + x.item.w + ' كجم' : '≈ ' + x.item.w + ' ' + x.item.unit}</small></td>
    <td class="num">${fmt(x.min)}</td><td class="num">${fmt(x.max)}</td><td class="num"><b>${fmt(x.avg)}</b></td>
    <td class="num hide-sm">${nf0.format(x.pkgp)} ج</td><td>${chgHtml(x.chg, x.dir)}</td></tr>`).join('')
    || `<tr><td colspan="8" class="empty">لا توجد أصناف مطابقة للبحث</td></tr>`;
}
function initPrices() {
  $('#pMarket').innerHTML = MARKETS.map(m => `<option value="${m.id}">${m.name}</option>`).join('');
  $('#pMarket').value = P.market;
  $('#pMarket').onchange = e => { P.market = e.target.value; store.set('market', P.market); renderPrices(); };
  $('#pCats').innerHTML = `<button class="chip" data-c="" aria-pressed="true">الكل</button>` + CATS.map(c => `<button class="chip" data-c="${c.id}" aria-pressed="false">${c.name}</button>`).join('');
  $('#pCats').onclick = e => { const b = e.target.closest('.chip'); if (!b) return; P.cat = b.dataset.c; $$('#pCats .chip').forEach(x => x.setAttribute('aria-pressed', x === b)); renderPriceTable(allQuotes()); };
  $('#pSearch').oninput = e => { P.q = e.target.value; renderPriceTable(allQuotes()); };
  $('#pDir').onchange = e => { P.dir = e.target.value; renderPriceTable(allQuotes()); };
  $$('#pTable th.sort').forEach(th => th.onclick = () => { const k = th.dataset.k; P.sort = {k, d: P.sort.k === k ? -P.sort.d : (['chg','avg','min','max','pkgp'].includes(k) ? -1 : 1)}; renderPriceTable(allQuotes()); });
  const open = e => { const tr = e.target.closest('tr[data-id]'); if (tr) openItem(tr.dataset.id); };
  $('#pTable tbody').onclick = open;
  $('#pTable tbody').onkeydown = e => { if (e.key === 'Enter') open(e); };
  $('#btnCsv').onclick = exportCsv;
  $('#btnUpdate').onclick = openUpdate;
}
function exportCsv() {
  const mk = curMarket();
  const lines = [['الصنف','الفئة','العبوة','الوحدة','أدنى','أعلى','متوسط','سعر العبوة','التغير %','المصدر'].join(',')];
  allQuotes(mk).forEach(q => lines.push([q.item.name, catName(q.item.cat), q.item.pkg, q.item.unit, q.min, q.max, q.avg, Math.round(q.pkgp), q.chg, q.manual ? 'يدوي' : 'نموذجي'].join(',')));
  showExport('تصدير الأسعار (CSV)', lines.join('\n'), `أسعار-${mk.name}-${TODAY_ISO}.csv`, 'text/csv;charset=utf-8');
}

/* تفاصيل الصنف + الرسم */
function openItem(id) {
  const item = ITEMS.find(i => i.id === id), mk = curMarket();
  const series = []; for (let i = 29; i >= 0; i--) { const d = addDays(TODAY, -i); series.push({d, ...priceOn(item, mk, d)}); }
  const q = quote(item, mk), avgs = series.map(s => s.avg);
  const mean = avgs.reduce((a, b) => a + b, 0) / avgs.length;
  const crop = ITEM_CROP[id], sup = crop ? supplyLabel(supplyIndex(crop, CUR_M)) : null, supN = crop ? supplyLabel(supplyIndex(crop, CUR_M % 12 + 1)) : null;
  const wx = crop ? wxImpacts().filter(r => r.crop === crop) : [];
  $('#diTitle').textContent = `${item.em} ${item.name} — ${mk.name}`;
  $('#diBody').innerHTML = `
    <div class="statrow">
      <div><small>متوسط اليوم</small><b class="num">${fmt(q.avg)}</b> ${chgHtml(q.chg, q.dir)}</div>
      <div><small>أدنى / أعلى</small><b class="num">${fmt(q.min)} – ${fmt(q.max)}</b></div>
      <div><small>متوسط 30 يوماً</small><b class="num">${fmt(Math.round(mean * 100) / 100)}</b></div>
      <div><small>سعر ${item.pkg}</small><b class="num">${nf0.format(q.pkgp)} ج</b></div>
    </div>
    <h3 style="font-size:15px;margin:0 0 6px">منحنى السعر — آخر 30 يوماً (جنيه/${item.unit})</h3>
    <div class="chart" id="chart"></div>
    <div class="legend"><i style="background:var(--series-1);height:3px"></i>المتوسط <i style="background:var(--band)"></i>نطاق أدنى–أعلى</div>
    <h3 style="font-size:15px;margin:16px 0 6px">مقارنة الأسواق اليوم</h3>
    <div class="tblwrap"><table><thead><tr><th>السوق</th><th>أدنى</th><th>أعلى</th><th>متوسط</th><th>التغير</th></tr></thead><tbody>
      ${MARKETS.map(m => { const x = quote(item, m); return `<tr${m.id === mk.id ? ' style="background:var(--brand-2)"' : ''}><td>${m.name}</td><td class="num">${fmt(x.min)}</td><td class="num">${fmt(x.max)}</td><td class="num"><b>${fmt(x.avg)}</b></td><td>${chgHtml(x.chg, x.dir)}</td></tr>`; }).join('')}
    </tbody></table></div>
    ${sup ? `<h3 style="font-size:15px;margin:16px 0 6px">توقع المعروض (من خريطة الإنتاج)</h3>
      <div class="grid g2"><div class="outlook ${sup.cls}"><div><small>${MONTHS[CUR_M - 1]}</small><br><b>${sup.t}</b><br><small>${sup.p}</small></div></div>
      <div class="outlook ${supN.cls}"><div><small>${MONTHS[CUR_M % 12]}</small><br><b>${supN.t}</b><br><small>${supN.p}</small></div></div></div>` : ''}
    ${wx.length ? `<h3 style="font-size:15px;margin:16px 0 6px">تأثير الطقس هذا الأسبوع</h3><div class="grid">${wx.map(r => alertHtml(r.lvl, `${r.factorName} — ${r.zones.join('، ')}`, r.effect + ' ' + r.price.t)).join('')}</div>` : ''}
    <p class="note-src">${q.manual ? 'سعر اليوم مُدخل يدوياً. ' : ''}الأيام غير المُدخلة يدوياً محسوبة من النموذج التقديري.</p>`;
  $('#dlgItem').showModal();
  drawChart($('#chart'), series, item.unit);
}
function drawChart(el, data, unit) {
  const W = Math.max(320, Math.min(900, el.clientWidth || 640)), H = W < 500 ? 200 : 230, L = 40, R = 12, T = 12, B = 26;
  const lo = Math.min(...data.map(d => d.min)), hi = Math.max(...data.map(d => d.max));
  const pad = (hi - lo) * .1 || 1, y0 = lo - pad, y1 = hi + pad;
  const x = i => L + i * (W - L - R) / (data.length - 1), y = v => T + (y1 - v) / (y1 - y0) * (H - T - B);
  const ticks = []; for (let i = 0; i <= 4; i++) ticks.push(y0 + (y1 - y0) * i / 4);
  const band = data.map((d, i) => `${x(i)},${y(d.max)}`).join(' ') + ' ' + data.map((d, i) => `${x(i)},${y(d.min)}`).reverse().join(' ');
  const line = data.map((d, i) => `${i ? 'L' : 'M'}${x(i)},${y(d.avg)}`).join('');
  const xl = [0, 7, 14, 21, 29].map(i => `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${fmtDate(data[i].d, {day: 'numeric', month: 'short'})}</text>`).join('');
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="منحنى السعر">
    <g class="grid">${ticks.map(t => `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/>`).join('')}</g>
    <g class="axis">${ticks.map(t => `<text x="${L - 6}" y="${y(t) + 4}" text-anchor="end">${fmt(Math.round(t * 10) / 10)}</text>`).join('')}${xl}</g>
    <polygon class="band" points="${band}"/><path class="line" d="${line}"/>
    <line class="cross" y1="${T}" y2="${H - B}" visibility="hidden"/><circle class="pt" r="5" visibility="hidden"/>
    <rect x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}" fill="transparent"/></svg><div class="tip" hidden></div>`;
  const svg = el.querySelector('svg'), cross = svg.querySelector('.cross'), pt = svg.querySelector('.pt'), tip = el.querySelector('.tip');
  const move = ev => {
    const r = svg.getBoundingClientRect(), cx = ((ev.touches ? ev.touches[0].clientX : ev.clientX) - r.left) * W / r.width;
    const i = Math.max(0, Math.min(data.length - 1, Math.round((cx - L) / (W - L - R) * (data.length - 1)))), d = data[i];
    cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.setAttribute('visibility', 'visible');
    pt.setAttribute('cx', x(i)); pt.setAttribute('cy', y(d.avg)); pt.setAttribute('visibility', 'visible');
    tip.hidden = false; tip.style.left = (x(i) / W * r.width) + 'px'; tip.style.top = (y(d.max) / H * r.height) + 'px';
    tip.innerHTML = `${fmtDate(d.d, {weekday: 'short', day: 'numeric', month: 'short'})}<br>متوسط <b>${fmt(d.avg)}</b> · ${fmt(d.min)}–${fmt(d.max)} ج/${unit}${d.manual ? ' · يدوي' : ''}`;
  };
  const leave = () => { cross.setAttribute('visibility', 'hidden'); pt.setAttribute('visibility', 'hidden'); tip.hidden = true; };
  svg.addEventListener('mousemove', move); svg.addEventListener('touchmove', move, {passive: true}); svg.addEventListener('touchstart', move, {passive: true});
  svg.addEventListener('mouseleave', leave); svg.addEventListener('touchend', leave);
}

/* تحديث الأسعار يدوياً */
function openUpdate() {
  $('#upMarket').innerHTML = MARKETS.map(m => `<option value="${m.id}">${m.name}</option>`).join('');
  $('#upMarket').value = P.market; $('#upFilter').value = ''; $('#upCsv').value = '';
  fillUpdate(); $('#dlgPrices').showModal();
}
function fillUpdate() {
  const mk = MARKETS.find(m => m.id === $('#upMarket').value);
  $('#upBody').innerHTML = ITEMS.map(i => { const p = priceOn(i, mk, TODAY);
    return `<tr data-id="${i.id}" data-n="${esc(i.name)}"><td>${i.em} ${esc(i.name)} <small style="color:var(--mut)">/${i.unit}</small>${p.manual ? '<span class="edited">● يدوي</span>' : ''}</td>
      <td><input class="inp num" type="number" step="0.25" min="0" inputmode="decimal" style="width:90px" data-f="min" value="${p.min}"></td>
      <td><input class="inp num" type="number" step="0.25" min="0" inputmode="decimal" style="width:90px" data-f="max" value="${p.max}"></td></tr>`; }).join('');
  $$('#upBody input').forEach(inp => inp.oninput = () => inp.dataset.dirty = '1');
}
function initUpdate() {
  $('#upMarket').onchange = fillUpdate;
  $('#upFilter').oninput = e => $$('#upBody tr').forEach(tr => tr.hidden = !tr.dataset.n.includes(e.target.value.trim()));
  $('#upCsvApply').onclick = () => {
    let ok = 0, bad = [];
    $('#upCsv').value.split(/\n/).map(l => l.trim()).filter(Boolean).forEach(l => {
      const [n, a, b] = l.split(/[,،\t;]/).map(s => s.trim()); const tr = $$('#upBody tr').find(t => t.dataset.n === n) || $$('#upBody tr').find(t => t.dataset.n.includes(n));
      const mn = parseFloat(a), mx = parseFloat(b ?? a);
      if (!tr || isNaN(mn)) { bad.push(n); return; }
      const [i1, i2] = tr.querySelectorAll('input'); i1.value = mn; i2.value = isNaN(mx) ? mn : mx; i1.dataset.dirty = i2.dataset.dirty = '1'; ok++;
    });
    toast(`تم تطبيق ${ok} صنف` + (bad.length ? ` — لم يُتعرف على: ${bad.slice(0, 3).join('، ')}` : ''));
  };
  $('#upSave').onclick = () => {
    const mk = $('#upMarket').value; let n = 0;
    manual[TODAY_ISO] = manual[TODAY_ISO] || {}; manual[TODAY_ISO][mk] = manual[TODAY_ISO][mk] || {};
    $$('#upBody tr').forEach(tr => {
      const [i1, i2] = tr.querySelectorAll('input'); if (!i1.dataset.dirty && !i2.dataset.dirty) return;
      let mn = parseFloat(i1.value), mx = parseFloat(i2.value); if (isNaN(mn) || mn <= 0) return; if (isNaN(mx) || mx < mn) mx = mn;
      manual[TODAY_ISO][mk][tr.dataset.id] = {min: mn, max: mx}; n++;
    });
    // الاحتفاظ بآخر 60 يوماً فقط
    Object.keys(manual).sort().slice(0, -60).forEach(k => delete manual[k]);
    store.set('manual', manual); store.set('lastEdit', Date.now());
    $('#dlgPrices').close(); P.market = mk; $('#pMarket').value = mk; store.set('market', mk); renderPrices();
    toast(n ? `تم حفظ ${n} سعر` : 'لم يتغير أي سعر');
  };
  $('#upReset').onclick = async () => {
    const mk = $('#upMarket').value;
    if (!manual[TODAY_ISO]?.[mk]) return toast('لا توجد إدخالات يدوية اليوم لهذا السوق');
    $('#dlgPrices').close();
    if (!await ask('مسح كل الأسعار اليدوية لهذا السوق اليوم؟')) return;
    delete manual[TODAY_ISO][mk]; store.set('manual', manual); fillUpdate(); renderPrices(); toast('تم المسح');
  };
}

/* ========== 2. الإنتاج ========== */
const PR = {crop: 'tomato', gov: null, sort: {k: 'a', d: -1}};
function cropStatus(r, m) { return r.p.includes(m) ? {t: 'ذروة', c: 'good'} : r.s.includes(m) ? {t: 'حصاد', c: 'info'} : (r.s.includes(m % 12 + 1) ? {t: 'يبدأ قريباً', c: 'warn'} : {t: 'خارج الموسم', c: ''}); }
const monthsTxt = a => { const s = [...a].sort((x, y) => x - y); return s.length >= 12 ? 'طوال العام' : s.map(m => MSHORT[m - 1]).join('، '); };
function renderProd() {
  const c = PRODUCTION[PR.crop], tot = c.rows.reduce((s, r) => s + r.a, 0), max = Math.max(...c.rows.map(r => r.a));
  $$('#cropChips .chip').forEach(b => b.setAttribute('aria-pressed', b.dataset.c === PR.crop));
  $('#mapTitle').textContent = `أين يُزرع ${c.name}؟`;
  const byGov = {}; c.rows.forEach(r => r.g.split('/').forEach(g => byGov[g] = r));
  $('#tilemap').innerHTML = GOVS.map(g => {
    const r = byGov[g.name], lvl = r ? Math.max(1, Math.ceil(r.a / max * 5)) : 0, peak = r && r.p.includes(CUR_M);
    return `<button class="tile ${lvl ? 'l' + lvl : ''} ${peak ? 'peak' : ''} ${PR.gov === g.name ? 'sel' : ''}" style="grid-row:${g.r};grid-column:${g.c}" data-g="${g.name}"
      title="${g.name}${r ? ' — ' + nf0.format(r.a) + ' فدان' : ''}" aria-label="${g.name}${r ? '، ' + nf0.format(r.a) + ' فدان' + (peak ? '، في الذروة' : '') : '، لا إنتاج يُذكر'}">${g.name}</button>`;
  }).join('');
  $('#mapLegend').innerHTML = `المساحة: ${[0,1,2,3,4,5].map(l => `<i style="background:var(--seq-${l})"></i>`).join('')} أقل ← أكثر &nbsp; <span style="color:var(--warn)">●</span> في ذروة الحصاد الآن`;
  // outlook
  const now = supplyLabel(supplyIndex(PR.crop, CUR_M)), nx = supplyLabel(supplyIndex(PR.crop, CUR_M % 12 + 1)), nx2 = supplyLabel(supplyIndex(PR.crop, (CUR_M + 1) % 12 + 1));
  const box = (m, s) => `<div class="outlook ${s.cls}"><div><small>${MONTHS[m - 1]}</small><br><b>${s.t}</b><br><small>${s.p}</small></div></div>`;
  $('#outlookCard').innerHTML = `<h3>توقع المعروض — ${c.name}</h3><div class="grid g3" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">${box(CUR_M, now)}${box(CUR_M % 12 + 1, nx)}${box((CUR_M + 1) % 12 + 1, nx2)}</div><p class="note-src">${esc(c.note)}</p>`;
  // calendar
  $('#calendar').innerHTML = `<div></div>` + MSHORT.map((m, i) => `<div class="h" ${i + 1 === CUR_M ? 'style="color:var(--warn);font-weight:700"' : ''}>${m}</div>`).join('')
    + [...c.rows].sort((a, b) => b.a - a.a).map(r => `<div class="g" title="${r.g}">${r.g}</div>` + MSHORT.map((_, i) => `<div class="m ${r.p.includes(i + 1) ? 'p' : r.s.includes(i + 1) ? 's' : ''} ${i + 1 === CUR_M ? 'now' : ''}" title="${r.g} — ${MONTHS[i]}: ${r.p.includes(i + 1) ? 'ذروة' : r.s.includes(i + 1) ? 'حصاد' : 'لا حصاد'}"></div>`).join('')).join('');
  // table
  const {k, d} = PR.sort, ord = {ذروة: 0, حصاد: 1, 'يبدأ قريباً': 2, 'خارج الموسم': 3};
  const rows = c.rows.map(r => ({...r, sh: r.a / tot, st: cropStatus(r, CUR_M)}))
    .sort((a, b) => (k === 'g' ? a.g.localeCompare(b.g, 'ar') : k === 'st' ? ord[a.st.t] - ord[b.st.t] : a[k] - b[k]) * d);
  $$('#prodTable th.sort').forEach(th => th.className = 'sort' + (th.dataset.k === k ? (d > 0 ? ' asc' : ' desc') : ''));
  $('#prodTable tbody').innerHTML = rows.map(r => `<tr><td><b>${r.g}</b></td><td class="num">${nf0.format(r.a)}</td><td class="num">${Math.round(r.sh * 100)}%</td>
    <td>${r.ar.map(a => `<span class="pill">${a}</span>`).join(' ')}</td><td>${monthsTxt(r.s)}</td><td>${monthsTxt(r.p)}</td>
    <td>${r.st.c ? `<span class="tag ${r.st.c}">${r.st.t}</span>` : `<span class="pill">${r.st.t}</span>`}</td></tr>`).join('')
    + `<tr style="background:var(--surface-2)"><td><b>الإجمالي التقديري</b></td><td class="num"><b>${nf0.format(tot)}</b></td><td>100%</td><td colspan="4"></td></tr>`;
  renderGovDetail();
}
function renderGovDetail() {
  const el = $('#govDetail');
  if (!PR.gov) { el.innerHTML = `<h3>تفاصيل المحافظة</h3><p class="note-src" style="margin:0">اختر محافظة من الخريطة لعرض كل المحاصيل التي تنتجها وحالتها الآن.</p>`; return; }
  const list = Object.entries(PRODUCTION).map(([id, c]) => ({id, c, r: c.rows.find(r => r.g.split('/').includes(PR.gov))})).filter(x => x.r).sort((a, b) => b.r.a - a.r.a);
  const zone = ZONES.find(z => z.gov === PR.gov), w = zone && WX.data?.[zone.id];
  el.innerHTML = `<h3>${PR.gov}</h3>` + (list.length ? `<div class="tblwrap"><table><thead><tr><th>المحصول</th><th>فدان</th><th>العروة</th><th>الآن</th></tr></thead><tbody>${list.map(x => { const s = cropStatus(x.r, CUR_M);
    return `<tr class="click" data-c="${x.id}"><td>${x.c.name}</td><td class="num">${nf0.format(x.r.a)}</td><td>${x.r.ar.join('، ')}</td><td>${s.c ? `<span class="tag ${s.c}">${s.t}</span>` : `<span class="pill">${s.t}</span>`}</td></tr>`; }).join('')}</tbody></table></div>`
    : '<p class="note-src">لا توجد بيانات إنتاج مسجلة لهذه المحافظة في الأصناف المتابعة.</p>')
    + (w ? `<p class="note-src">الطقس اليوم: ${fmt(w.days[0].tmax)}° / ${fmt(w.days[0].tmin)}° — ${esc(zone.name)}</p>` : '');
  el.querySelectorAll('tr[data-c]').forEach(tr => tr.onclick = () => { PR.crop = tr.dataset.c; renderProd(); });
}
function initProd() {
  $('#cropChips').innerHTML = Object.entries(PRODUCTION).map(([id, c]) => `<button class="chip" data-c="${id}" aria-pressed="false">${ADVICE[id]?.em || ''} ${c.name}</button>`).join('');
  $('#cropChips').onclick = e => { const b = e.target.closest('.chip'); if (b) { PR.crop = b.dataset.c; renderProd(); } };
  $('#tilemap').onclick = e => { const t = e.target.closest('.tile'); if (t) { PR.gov = PR.gov === t.dataset.g ? null : t.dataset.g; renderProd(); } };
  $$('#prodTable th.sort').forEach(th => th.onclick = () => { const k = th.dataset.k; PR.sort = {k, d: PR.sort.k === k ? -PR.sort.d : (k === 'g' || k === 'st' ? 1 : -1)}; renderProd(); });
}

/* ========== 3. الطقس ========== */
const WX = {data: null, live: false, at: null};
const FACTORS = {
  frost: {name: 'صقيع / برد شديد', effect: c => `خطر لسعة برد وصقيع أرضي على ${c}: احتراق الأوراق والقمم النامية، تلف الثمار المكشوفة، وتأخر النضج والتلوين.`, price: {d: 'up', t: 'ارتفاع متوقع خلال 3–10 أيام بسبب نقص الوارد وتدني الفرز.'}},
  heat: {name: 'موجة حارة', effect: c => `تساقط الأزهار وضعف العقد ولسعة الشمس على ${c}، مع تسارع النضج وقصر العمر التخزيني.`, price: {d: 'up', t: 'وفرة مؤقتة من النضج المتسارع ثم ارتفاع لاحق.'}},
  swing: {name: 'تذبذب حراري كبير', effect: c => `فرق كبير بين حرارة النهار والليل: تشقق الثمار وعدم انتظام التحجيم والتلوين في ${c}، وزيادة الندى.`, price: {d: 'up', t: 'ارتفاع طفيف في أسعار الفرز الأول واتساع الفارق بين الدرجات.'}},
  humid: {name: 'رطوبة عالية وندى', effect: c => `بيئة مثالية للأمراض الفطرية (الندوة المتأخرة، البياض الزغبي، العفن الرمادي) على ${c}.`, price: {d: 'up', t: 'ضغط صعودي متوسط المدى إذا تأخرت المكافحة، مع زيادة الهالك.'}},
  wind: {name: 'رياح نشطة', effect: c => `تساقط الثمار وخدشها وكسر الأفرع في ${c}، وجفاف السطح وصعوبة الرش.`, price: {d: 'down', t: 'انخفاض مؤقت لطرح الثمار المتساقطة ثم تماسك.'}},
  rain: {name: 'أمطار', effect: c => `توقف القطف والتحميل مؤقتاً وتلف الثمار المكشوفة في ${c}، وصعوبة الحركة في الحقول.`, price: {d: 'up', t: 'ارتفاع سريع قصير المدى (يوم–3 أيام) لتراجع الوارد.'}},
  chill: {name: 'ساعات برودة', effect: c => `ساعات برودة مفيدة لكسر سكون البراعم وانتظام التزهير في ${c}.`, price: {d: 'flat', t: 'أثر إيجابي على محصول الموسم القادم.'}}
};
const CROP_NAME = id => PRODUCTION[id]?.name || ADVICE[id]?.name || id;
async function loadWeather(force) {
  const cached = store.get('wx', null);
  if (!force && cached && Date.now() - cached.at < 3 * 3600e3) { Object.assign(WX, cached); return; }
  try {
    const u = new URL('https://api.open-meteo.com/v1/forecast');
    u.search = new URLSearchParams({latitude: ZONES.map(z => z.lat).join(','), longitude: ZONES.map(z => z.lon).join(','),
      daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max', hourly: 'temperature_2m,relative_humidity_2m',
      timezone: 'Africa/Cairo', forecast_days: 7});
    const ctl = new AbortController(); setTimeout(() => ctl.abort(), 9000);
    const res = await fetch(u, {signal: ctl.signal}); if (!res.ok) throw new Error(res.status);
    let js = await res.json(); if (!Array.isArray(js)) js = [js];
    const data = {};
    js.forEach((r, zi) => {
      const z = ZONES[zi], days = r.daily.time.map((t, i) => {
        const hs = r.hourly.time.map((ht, j) => ht.startsWith(t) ? j : -1).filter(j => j >= 0);
        const T = hs.map(j => r.hourly.temperature_2m[j]), H = hs.map(j => r.hourly.relative_humidity_2m[j]);
        return {date: t, tmax: r.daily.temperature_2m_max[i], tmin: r.daily.temperature_2m_min[i], rain: r.daily.precipitation_sum[i] || 0, wind: r.daily.wind_speed_10m_max[i],
          rh: Math.round(H.reduce((a, b) => a + b, 0) / (H.length || 1)), chill: T.filter(v => v < 7).length, wet: hs.filter((j, k) => H[k] >= 90 && T[k] >= 8 && T[k] <= 22).length};
      });
      data[z.id] = {days};
    });
    Object.assign(WX, {data, live: true, at: Date.now()}); store.set('wx', {data, live: true, at: WX.at});
  } catch (e) {
    Object.assign(WX, {data: simWeather(), live: false, at: Date.now()});
  }
}
function simWeather() { // مناخ نموذجي للشهر الحالي مع موجة برد عابرة لإظهار التحليل
  const data = {}, m = CUR_M, winter = [12, 1, 2].includes(m), summer = [6, 7, 8].includes(m);
  ZONES.forEach(z => {
    const south = 31.2 - z.lat;
    data[z.id] = {days: Array.from({length: 7}, (_, i) => {
      const d = addDays(TODAY, i), n = hash(z.id + dayNum(d)) - .5, cold = winter && (i === 2 || i === 3) ? -3.5 : 0;
      const tmax = (winter ? 19.5 : summer ? 33 : 27) + south * .9 + n * 3 + cold, tmin = (winter ? 8.5 : summer ? 22 : 15) + south * (winter ? .12 : .2) + n * 2 + cold * 1.2;
      const rh = Math.round(Math.max(30, Math.min(95, 72 + (z.lat - 28) * 4 + n * 10)));
      return {date: isoDate(d), tmax: Math.round(tmax * 10) / 10, tmin: Math.round(tmin * 10) / 10, rain: winter && z.lat > 30.4 && i === 3 ? 4 + n * 4 : 0,
        wind: Math.round(12 + hash(z.id + 'w' + i) * 20), rh, chill: winter ? Math.max(0, Math.round((7 - tmin) * 2.2 + 2)) : 0, wet: rh > 78 ? Math.round((rh - 75) / 2) : 0};
    })};
  });
  return data;
}
function zoneEvents(z) {
  const ds = WX.data[z.id].days, ev = [];
  const tmin = Math.min(...ds.map(d => d.tmin)), tmax = Math.max(...ds.map(d => d.tmax)), swing = Math.max(...ds.map(d => d.tmax - d.tmin));
  const wind = Math.max(...ds.map(d => d.wind)), rain = ds.reduce((s, d) => s + d.rain, 0), wet = ds.reduce((s, d) => s + d.wet, 0), chill = ds.reduce((s, d) => s + d.chill, 0);
  const rh = Math.round(ds.reduce((s, d) => s + d.rh, 0) / ds.length);
  if (tmin <= 3) ev.push({f: 'frost', lvl: 'crit', v: `صغرى ${fmt(tmin)}°`}); else if (tmin <= 6) ev.push({f: 'frost', lvl: 'warn', v: `صغرى ${fmt(tmin)}°`});
  if (tmax >= 40) ev.push({f: 'heat', lvl: 'crit', v: `عظمى ${fmt(tmax)}°`}); else if (tmax >= 35) ev.push({f: 'heat', lvl: 'warn', v: `عظمى ${fmt(tmax)}°`});
  if (swing >= 16) ev.push({f: 'swing', lvl: 'warn', v: `فرق ${fmt(Math.round(swing))}°`});
  if (wet >= 40 || rh >= 85) ev.push({f: 'humid', lvl: 'crit', v: `رطوبة ${rh}%`}); else if (wet >= 15 || rh >= 75) ev.push({f: 'humid', lvl: 'warn', v: `رطوبة ${rh}%`});
  if (wind >= 45) ev.push({f: 'wind', lvl: 'crit', v: `${nf0.format(wind)} كم/س`}); else if (wind >= 32) ev.push({f: 'wind', lvl: 'warn', v: `${nf0.format(wind)} كم/س`});
  if (rain >= 10) ev.push({f: 'rain', lvl: 'crit', v: `${fmt(Math.round(rain))} مم`}); else if (rain >= 1.5) ev.push({f: 'rain', lvl: 'warn', v: `${fmt(Math.round(rain * 10) / 10)} مم`});
  if (chill >= 40) ev.push({f: 'chill', lvl: 'info', v: `${chill} ساعة`});
  return {ev, tmin, tmax, wind, rain, rh, chill};
}
function wxImpacts() {
  if (!WX.data) return [];
  const map = {};
  ZONES.forEach(z => zoneEvents(z).ev.forEach(e => z.crops.forEach(c => {
    const s = e.f === 'chill' ? (c === 'grapes' ? 3 : 0) : (SENS[c]?.[e.f] || 0); if (s < 2) return;
    const key = c + e.f, lvl = e.lvl === 'crit' && s === 3 ? 'crit' : e.lvl === 'info' ? 'info' : 'warn';
    const o = map[key] || (map[key] = {crop: c, f: e.f, lvl, zones: [], vals: []});
    if (lvl === 'crit') o.lvl = 'crit';
    o.zones.push(z.name.split(' (')[0]); o.vals.push(e.v);
  })));
  const rank = {crit: 0, warn: 1, info: 2};
  return Object.values(map).map(o => ({...o, factorName: FACTORS[o.f].name, effect: FACTORS[o.f].effect(CROP_NAME(o.crop)), price: FACTORS[o.f].price}))
    .sort((a, b) => rank[a.lvl] - rank[b.lvl] || b.zones.length - a.zones.length);
}
const LVL = {crit: {t: 'عاجل', ic: '⚠'}, warn: {t: 'تنبيه', ic: '!'}, info: {t: 'معلومة', ic: 'i'}, good: {t: 'جيد', ic: '✓'}};
const alertHtml = (lvl, title, body) => `<div class="alert ${lvl}"><div class="ic" aria-hidden="true">${LVL[lvl].ic}</div><div><span class="lvl">${LVL[lvl].t}</span><b>${esc(title)}</b><p>${esc(body)}</p></div></div>`;
function renderWeather() {
  const st = $('#wxStamp');
  st.querySelector('.dot').classList.toggle('live', WX.live);
  st.querySelector('span').textContent = WX.live ? `توقعات حية — آخر تحديث ${fmtDate(new Date(WX.at), {hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short'})}` : 'تعذر الاتصال — قيم مناخية نموذجية للشهر';
  const zs = ZONES.map(z => ({z, ...zoneEvents(z)}));
  const coldest = zs.reduce((a, b) => b.tmin < a.tmin ? b : a), hottest = zs.reduce((a, b) => b.tmax > a.tmax ? b : a), windiest = zs.reduce((a, b) => b.wind > a.wind ? b : a);
  const imp = wxImpacts();
  $('#wxKpis').innerHTML = [
    ['أدنى حرارة متوقعة', `${fmt(coldest.tmin)}°`, coldest.z.name, 'var(--info)'],
    ['أعلى حرارة متوقعة', `${fmt(hottest.tmax)}°`, hottest.z.name, 'var(--down)'],
    ['أقوى رياح', `${nf0.format(windiest.wind)} كم/س`, windiest.z.name],
    ['تنبيهات المحاصيل', imp.filter(i => i.lvl !== 'info').length, `${imp.filter(i => i.lvl === 'crit').length} عاجل`, 'var(--warn)']
  ].map(([a, b, c, col]) => `<div class="card kpi"><small>${a}</small><b class="num" ${col ? `style="color:${col}"` : ''}>${b}</b><span>${esc(c)}</span></div>`).join('');
  $('#wxZones').innerHTML = zs.map(({z, ev, rain, rh, chill}) => {
    const ds = WX.data[z.id].days, d0 = ds[0];
    return `<div class="card wx"><div class="wx-top"><div><h3>${esc(z.name)}</h3><small>${z.crops.map(CROP_NAME).join('، ')}</small></div>
      <div class="wx-t num">${fmt(Math.round(d0.tmax))}°<span> / ${fmt(Math.round(d0.tmin))}°</span></div></div>
      <div class="wx-days">${ds.map(d => { const dt = new Date(d.date + 'T12:00'); return `<div class="${d.tmax >= 35 ? 'hot' : d.tmin <= 6 ? 'cold' : ''}" title="${fmtDate(dt, {weekday: 'long', day: 'numeric', month: 'long'})}: ${d.tmax}° / ${d.tmin}°${d.rain ? '، مطر ' + d.rain + ' مم' : ''}">${fmtDate(dt, {weekday: 'short'}).replace('ال', '')}<br><b class="num">${Math.round(d.tmax)}°</b><br><span class="num">${Math.round(d.tmin)}°</span>${d.rain >= 1 ? '<br>☔' : ''}</div>`; }).join('')}</div>
      <div class="wx-meta"><span>💧 رطوبة ${rh}%</span><span>🌧 ${fmt(Math.round(rain * 10) / 10)} مم</span><span>❄ برودة ${chill} س</span><span>💨 ${nf0.format(Math.max(...ds.map(d => d.wind)))} كم/س</span></div>
      <div class="tags">${ev.length ? ev.map(e => `<span class="tag ${e.lvl}">${FACTORS[e.f].name} · ${e.v}</span>`).join('') : '<span class="tag good">✓ ظروف مستقرة</span>'}</div></div>`;
  }).join('');
  const dirTxt = {up: '<span class="chg up">' + ARROW.up + 'صعود</span>', down: '<span class="chg down">' + ARROW.down + 'هبوط</span>', flat: '<span class="chg flat">' + ARROW.flat + 'محايد</span>'};
  $('#impactTable tbody').innerHTML = imp.map(r => `<tr><td><b>${ADVICE[r.crop]?.em || ''} ${CROP_NAME(r.crop)}</b></td><td><span class="tag ${r.lvl}">${r.factorName}</span></td>
    <td>${[...new Set(r.zones)].join('، ')}</td><td>${esc(r.effect)}</td><td>${dirTxt[r.price.d]}<div style="font-size:12.5px;color:var(--mut);margin-top:4px">${esc(r.price.t)}</div></td></tr>`).join('')
    || '<tr><td colspan="5" class="empty">لا توجد مخاطر مناخية مؤثرة متوقعة هذا الأسبوع</td></tr>';
}

/* ========== 4. الإرشادات ========== */
function renderAdvice() {
  const imp = wxImpacts(), q = ($('#aSearch').value || '').trim();
  const urgent = imp.filter(r => r.lvl === 'crit').concat(imp.filter(r => r.lvl === 'warn')).slice(0, 6);
  const ACTION = {frost: 'ري خفيف قبل ليلة البرد، تغطية الشتلات والأشجار الصغيرة، رش بوتاسيوم/أحماض أمينية قبلها بيوم، وتأجيل القطف حتى ارتفاع الحرارة صباحاً.',
    heat: 'زيادة عدد الريات بكميات معتدلة صباحاً، ورش كالسيوم، وتجنب الرش وقت الظهيرة.',
    swing: 'انتظام الري وعدم التعطيش، ورش كالسيوم بورون لتقليل التشقق.',
    humid: 'رش وقائي بمبيد فطري معتمد بالتبادل بين المجموعات، تحسين التهوية، وتقليل الري المسائي.',
    wind: 'ري قبل الرياح لتقليل الجفاف، تأجيل الرش، وتدعيم الأشجار والصوب.',
    rain: 'تأجيل القطف والرش، فتح مصارف الحقل، ورش وقائي بعد توقف المطر مباشرة.',
    chill: 'متابعة تراكم ساعات البرودة لتحديد الحاجة لمعاملات كسر السكون.'};
  $('#urgent').innerHTML = urgent.length ? urgent.map(r => alertHtml(r.lvl, `${CROP_NAME(r.crop)} — ${r.factorName} (${[...new Set(r.zones)].join('، ')})`, `${ACTION[r.f]} ${r.price.t}`)).join('')
    : alertHtml('info', 'لا توجد تنبيهات عاجلة', 'الظروف الجوية المتوقعة هذا الأسبوع مستقرة نسبياً للمحاصيل المتابعة.');
  $('#advCards').innerHTML = Object.entries(ADVICE).filter(([id, a]) => !q || [a.name, a.irr, a.fert, a.pest, a.harv].join(' ').includes(q)).map(([id, a]) => {
    const now = imp.filter(r => r.crop === id);
    const sup = supplyLabel(supplyIndex(id, CUR_M));
    return `<div class="card adv"><h3><span class="em">${a.em}</span>${a.name}${sup ? ` <span class="tag ${sup.cls === 'high' ? 'good' : sup.cls === 'mid' ? 'warn' : 'crit'}" style="margin-inline-start:auto">${sup.t}</span>` : ''}</h3>
      <dl><dt>💧 الري</dt><dd>${esc(a.irr)}</dd><dt>🌱 التسميد الوقائي</dt><dd>${esc(a.fert)}</dd><dt>🛡 مكافحة الآفات والأمراض</dt><dd>${esc(a.pest)}</dd><dt>📦 الحصاد والتخزين</dt><dd>${esc(a.harv)}</dd></dl>
      ${now.length ? `<div class="now">${now.map(r => `<span class="tag ${r.lvl}">${r.factorName}: ${[...new Set(r.zones)].join('، ')}</span>`).join('')}</div>` : ''}</div>`;
  }).join('') || '<p class="empty">لا نتائج</p>';
}

/* ========== 5. دليل التجار ========== */
let traders = store.get('traders', null);
if (!traders) { traders = DEMO_TRADERS.map((t, i) => ({id: 'd' + i, demo: true, note: '', fav: false, ...t})); store.set('traders', traders); }
const T = {q: '', gov: '', market: '', spec: '', fav: false, edit: null};
const saveTraders = () => store.set('traders', traders);
function fillTraderFilters() {
  const govs = [...new Set(GOVS.map(g => g.name))], mks = [...new Set([...MARKETS.map(m => m.name), ...traders.map(t => t.market).filter(Boolean)])];
  $('#tGov').innerHTML = '<option value="">كل المحافظات</option>' + govs.map(g => `<option>${g}</option>`).join('');
  $('#tMarket').innerHTML = '<option value="">كل الأسواق</option>' + mks.map(m => `<option>${esc(m)}</option>`).join('');
  $('#tSpec').innerHTML = '<option value="">كل التخصصات</option>' + CATS.map(c => `<option value="${c.id}">${c.name}</option>`).join('');
  $('#tGov').value = T.gov; $('#tMarket').value = T.market; $('#tSpec').value = T.spec;
  $('#fGov').innerHTML = govs.map(g => `<option>${g}</option>`).join('');
  $('#mkList').innerHTML = mks.map(m => `<option value="${esc(m)}">`).join('');
}
function renderTraders() {
  const q = T.q.trim();
  const list = traders.filter(t => (!T.gov || t.gov === T.gov) && (!T.market || t.market === T.market) && (!T.spec || (t.spec || []).includes(T.spec)) && (!T.fav || t.fav)
    && (!q || [t.name, t.items, t.phone, t.agency, t.market, t.note].join(' ').includes(q)))
    .sort((a, b) => (b.fav - a.fav) || (a.demo - b.demo) || a.name.localeCompare(b.name, 'ar'));
  $('#tCount').textContent = `${list.length} من ${traders.length} سجل`;
  $('#tClearDemo').hidden = !traders.some(t => t.demo);
  $('#tList').innerHTML = list.map(t => `<div class="card tcard" data-id="${t.id}">
    <div class="hd"><div><h3>${esc(t.name)}</h3>${t.demo ? '<span class="badge-demo">بيانات توضيحية</span>' : ''}</div>
      <button class="star ${t.fav ? 'on' : ''}" data-a="fav" aria-label="${t.fav ? 'إزالة من المفضلة' : 'إضافة للمفضلة'}" aria-pressed="${!!t.fav}">★</button></div>
    <div class="meta"><span>📍 ${esc(t.gov)}${t.market ? ' — ' + esc(t.market) : ''}</span>${t.agency ? `<span>🏷 وكالة ${esc(t.agency)}</span>` : ''}${t.phone ? `<span dir="ltr">📞 ${esc(t.phone)}</span>` : ''}</div>
    <div class="tags">${(t.spec || []).map(s => `<span class="pill">${catName(s)}</span>`).join('')}</div>
    ${t.items ? `<div style="font-size:13.5px">الأصناف: ${esc(t.items)}</div>` : ''}
    ${t.note ? `<div class="note">📝 ${esc(t.note)}</div>` : ''}
    <div class="acts">${t.phone && !t.demo ? `<a class="btn sm" href="tel:${esc(t.phone.replace(/[^\d+]/g, ''))}">اتصال</a><a class="btn sm" href="https://wa.me/2${esc(t.phone.replace(/\D/g, '').replace(/^2?0/, '0'))}" target="_blank" rel="noopener">واتساب</a>` : ''}
      <button class="btn sm" data-a="edit">تعديل / ملاحظة</button><button class="btn sm danger" data-a="del">حذف</button></div></div>`).join('')
    || '<p class="empty" style="grid-column:1/-1">لا توجد نتائج — جرّب تغيير الفلاتر أو أضف تاجراً جديداً.</p>';
}
function openTrader(t) {
  T.edit = t ? t.id : null; const f = $('#tForm'); f.reset();
  $('#dtTitle').textContent = t ? 'تعديل بيانات التاجر' : 'إضافة تاجر';
  const spec = new Set(t?.spec || []);
  $('#fSpec').innerHTML = CATS.map(c => `<button type="button" class="chip" data-s="${c.id}" aria-pressed="${spec.has(c.id)}">${c.name}</button>`).join('');
  if (t) ['name', 'gov', 'market', 'phone', 'agency', 'items', 'note'].forEach(k => f.elements[k].value = t[k] || '');
  else f.elements.gov.value = T.gov || 'القليوبية';
  $('#dlgTrader').showModal(); f.elements.name.focus();
}
function initTraders() {
  fillTraderFilters();
  $('#tSearch').oninput = e => { T.q = e.target.value; renderTraders(); };
  ['gov', 'market', 'spec'].forEach(k => $('#t' + k[0].toUpperCase() + k.slice(1)).onchange = e => { T[k] = e.target.value; renderTraders(); });
  $('#tFav').onclick = e => { T.fav = !T.fav; e.currentTarget.setAttribute('aria-pressed', T.fav); renderTraders(); };
  $('#tAdd').onclick = () => openTrader(null);
  $('#fSpec').onclick = e => { const b = e.target.closest('.chip'); if (b) b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true'); };
  $('#tSave').onclick = () => {
    const f = $('#tForm'); if (!f.reportValidity()) return;
    const o = Object.fromEntries(['name', 'gov', 'market', 'phone', 'agency', 'items', 'note'].map(k => [k, f.elements[k].value.trim()]));
    o.spec = $$('#fSpec .chip[aria-pressed=true]').map(b => b.dataset.s);
    if (T.edit) { const t = traders.find(x => x.id === T.edit); Object.assign(t, o); if (t.demo && (o.phone !== DEMO_TRADERS.find(d => d.name === t.name)?.phone)) t.demo = false; }
    else traders.push({id: 'u' + Date.now(), fav: false, demo: false, ...o});
    saveTraders(); fillTraderFilters(); renderTraders(); $('#dlgTrader').close(); toast('تم الحفظ');
  };
  $('#tList').onclick = async e => {
    const b = e.target.closest('[data-a]'); if (!b) return; const t = traders.find(x => x.id === b.closest('.tcard').dataset.id);
    if (b.dataset.a === 'fav') { t.fav = !t.fav; saveTraders(); renderTraders(); }
    if (b.dataset.a === 'edit') openTrader(t);
    if (b.dataset.a === 'del' && await ask(`حذف "${t.name}" من الدليل؟`)) { traders = traders.filter(x => x !== t); saveTraders(); renderTraders(); }
  };
  $('#tClearDemo').onclick = async () => { if (await ask('حذف كل السجلات التوضيحية والإبقاء على ما أضفته فقط؟')) { traders = traders.filter(t => !t.demo); saveTraders(); fillTraderFilters(); renderTraders(); } };
  $('#tExport').onclick = () => showExport('تصدير دليل التجار (JSON)', JSON.stringify(traders, null, 1), `دليل-التجار-${TODAY_ISO}.json`, 'application/json');
  $('#tImport').onchange = async e => {
    const file = e.target.files[0]; if (!file) return;
    try { const arr = JSON.parse(await file.text()); if (!Array.isArray(arr)) throw 0; let n = 0;
      arr.forEach(t => { if (!t || !t.name) return; const ex = traders.find(x => x.id === t.id); if (ex) Object.assign(ex, t); else { traders.push({fav: false, demo: false, note: '', spec: [], ...t, id: t.id || 'u' + Date.now() + n}); } n++; });
      saveTraders(); fillTraderFilters(); renderTraders(); toast(`تم استيراد ${n} سجل`);
    } catch { toast('ملف غير صالح'); }
    e.target.value = '';
  };
}

/* ========== تشغيل ========== */
function applyTheme(t) { document.documentElement.dataset.theme = t; store.set('theme', t); $('meta[name=theme-color]').content = t === 'dark' ? '#1a221e' : '#2f6f5e'; }
async function init() {
  applyTheme(store.get('theme', matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  $('#themeBtn').onclick = () => applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  $('#todayLbl').textContent = fmtDate(TODAY);
  $$('dialog').forEach(d => { d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-close]')) d.close(); }); });
  buildTabs(); initPrices(); initUpdate(); initProd(); initTraders();
  go(location.hash.slice(1) || 'prices');
  window.addEventListener('hashchange', () => go(location.hash.slice(1)));
  renderPrices(); renderProd(); renderTraders();
  $('#aSearch').oninput = renderAdvice;
  $('#wxRefresh').onclick = async () => { $('#wxStamp span').textContent = 'جارِ التحديث…'; await loadWeather(true); renderWeather(); renderAdvice(); toast(WX.live ? 'تم تحديث الطقس' : 'تعذر الاتصال بخدمة الطقس'); };
  renderAdvice();
  await loadWeather(false);
  renderWeather(); renderAdvice();
}
init();
