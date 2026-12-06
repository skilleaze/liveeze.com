/* LIVEEZE studio admin: dashboard, CRM (enquiries → orders → payments), ad spend, website analytics, keywords, live map.
   Data lives in Supabase (lz_* tables) and is reached only through lz_* functions with a session token. */
(() => {
'use strict';
const SUPA = 'https://ojshkwpvkzrkiwannqkk.supabase.co';
const KEY = 'sb_publishable_m8RvHOepsDfqbMQxLDH_NA_qfv6Vc5G';
const ENQ_STATUSES = ['New', 'Contacted', 'Follow-up', 'Meeting', 'Quotation sent', 'Negotiation', 'Converted', 'Lost'];
const ORD_STATUSES = ['Confirmed', 'In design', 'Draft shared', 'Revisions', 'Delivered', 'Completed', 'On hold', 'Cancelled'];
const PLATFORMS = ['Meta', 'Instagram', 'Facebook', 'Google Ads', 'YouTube', 'LinkedIn', 'TikTok', 'Snapchat', 'Other'];
const METHODS = ['Bank transfer', 'UPI', 'Cash', 'Card', 'Cheque', 'Payment link', 'Other'];
const UPDATE_KINDS = [['call', 'Call'], ['whatsapp', 'WhatsApp'], ['email', 'Email'], ['meeting', 'Meeting'], ['note', 'Note']];
const ERR = {
  SESSION_EXPIRED: 'Your session has ended. Please sign in again.', WRONG_LOGIN: 'Wrong username or password.',
  NOT_ALLOWED: 'Your role does not allow this.', PASSWORD_TOO_SHORT: 'Password must be at least 8 characters.',
  WRONG_PASSWORD: 'Current password is wrong.', ALREADY_SET_UP: 'The owner account already exists. Please sign in.',
  ALREADY_CONVERTED: 'This enquiry is already converted.', HAS_ORDER: 'Delete the order first.',
  NAME_REQUIRED: 'Name is required.', AMOUNT_REQUIRED: 'Enter an amount.', PASSWORD_REQUIRED: 'Set a password for the new login.',
  CANNOT_DEMOTE_SELF: 'You cannot remove your own admin access.', NOT_FOUND: 'Not found.'
};

/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => +v || 0;
const fmtN = v => Math.round(num(v)).toLocaleString('en-IN');
const money = (v, cur = 'INR') => (cur === 'AED' ? 'AED ' : '₹') + num(v).toLocaleString(cur === 'AED' ? 'en-AE' : 'en-IN', { maximumFractionDigits: 0 });
const pct = (a, b) => b ? (num(a) / num(b) * 100).toFixed(1) + '%' : '—';
const today = () => new Date(Date.now() + 4 * 3600e3).toISOString().slice(0, 10); // Dubai date
const addDays = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const dt = v => v ? new Date(v).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dubai' }) : '';
const dshort = v => v ? new Date(String(v).length === 10 ? v + 'T00:00:00' : v).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' }) : '';
const secs = v => { v = Math.round(num(v)); return v < 60 ? v + 's' : Math.floor(v / 60) + 'm ' + String(v % 60).padStart(2, '0') + 's'; };
const pill = s => `<span class="pill st-${esc(String(s || '').split(' ')[0])}">${esc(s)}</span>`;
const opts = (list, sel, blank) => (blank !== undefined ? `<option value="">${esc(blank)}</option>` : '') +
  list.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}"${String(v) === String(sel ?? '') ? ' selected' : ''}>${esc(l)}</option>`; }).join('');
const waLink = p => { const d = String(p || '').replace(/[^\d]/g, ''); return d.length >= 8 ? 'https://wa.me/' + d : ''; };
function toast(m) { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, 2600); }
function formData(form) {
  const o = {};
  $$('[name]', form).forEach(el => {
    if (el.type === 'checkbox') { if (el.dataset.multi) { (o[el.name] = o[el.name] || []); if (el.checked) o[el.name].push(el.value); } else o[el.name] = el.checked; }
    else if (el.type === 'radio') { if (el.checked) o[el.name] = el.value; }
    else o[el.name] = el.value.trim();
  });
  return o;
}

/* ---------- API ---------- */
let TOKEN = null; try { TOKEN = localStorage.getItem('lz_tok'); } catch (_) {}
async function rpc(fn, args = {}) {
  const r = await fetch(`${SUPA}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: KEY, Authorization: 'Bearer ' + KEY }, body: JSON.stringify(args) });
  const txt = await r.text(); let j = null; try { j = txt ? JSON.parse(txt) : null; } catch (_) {}
  if (!r.ok) {
    const code = (j && (j.message || j.hint)) || ('Error ' + r.status);
    if (code === 'SESSION_EXPIRED' && fn !== 'lz_login') { logout(true); }
    throw new Error(ERR[code] || code);
  }
  return j;
}
const api = (fn, args = {}) => rpc(fn, { p_tok: TOKEN, ...args });

/* ---------- state ---------- */
const S = {
  me: null, settings: {}, users: [], tab: 'dashboard',
  from: addDays(today(), -29), to: today(), preset: 30,
  enqF: { status: 'Open', source: '', q: '', due: false, assigned: '' }, ordF: { status: '', q: '' },
  liveTimer: null, map: null
};
const rate = () => num(S.settings.aed_to_inr) || 25.9;
const toINR = (v, cur) => cur === 'AED' ? num(v) * rate() : num(v);
const can = (...roles) => S.me && roles.includes(S.me.role);

/* ---------- auth screens ---------- */
async function start() {
  if (TOKEN) {
    try { S.me = await api('lz_me'); await loadSettings(); return shell(); } catch (_) { TOKEN = null; }
  }
  let setup = false; try { setup = await rpc('lz_needs_setup'); } catch (_) {}
  authScreen(setup);
}
function authScreen(setup) {
  $('#app').innerHTML = `<div class="auth"><form class="auth-card" autocomplete="on">
    <img src="/assets/logo/wordmark-charcoal.png" alt="LIVEEZE"><p class="tag">Studio admin</p>
    ${setup ? `<h1>Create the owner login</h1><p class="sub">First time here. This becomes the admin account; you can add the sales team afterwards.</p>
      <label class="f"><span>Your name</span><input class="in" name="name" required autocomplete="name"></label>` : `<h1>Sign in</h1><p class="sub">Enquiries, orders, ad spend and website analytics.</p>`}
    <label class="f"><span>Username</span><input class="in" name="user" required autocomplete="username" autocapitalize="none"></label>
    <label class="f"><span>Password${setup ? ' (min 8 characters)' : ''}</span><input class="in" type="password" name="pass" required autocomplete="${setup ? 'new-password' : 'current-password'}"></label>
    <button class="btn full" type="submit">${setup ? 'Create and continue' : 'Sign in'}</button><p class="err"></p></form></div>`;
  const f = $('.auth-card');
  f.addEventListener('submit', async e => {
    e.preventDefault(); const d = formData(f), b = $('button', f); b.disabled = true; $('.err', f).textContent = '';
    try {
      const r = setup ? await rpc('lz_setup', { p_user: d.user, p_name: d.name, p_pass: d.pass }) : await rpc('lz_login', { p_user: d.user, p_pass: d.pass });
      TOKEN = r.token; try { localStorage.setItem('lz_tok', TOKEN); } catch (_) {}
      S.me = r.user; await loadSettings(); shell();
      if (S.me.must_change_pw) changePassword(true);
    } catch (x) { $('.err', f).textContent = x.message; b.disabled = false; }
  });
}
async function logout(expired) {
  if (!expired) { try { await api('lz_logout'); } catch (_) {} }
  TOKEN = null; try { localStorage.removeItem('lz_tok'); } catch (_) {}
  clearInterval(S.liveTimer); closeDrawer(); closeModal(); start();
}
async function loadSettings() {
  const r = await api('lz_settings_get');
  S.settings = r.settings || {}; S.users = r.users || []; S.me = r.me || S.me;
}

/* ---------- shell ---------- */
const TABS = [['dashboard', 'Dashboard'], ['enquiries', 'Enquiries'], ['orders', 'Orders'], ['ads', 'Ad spend'], ['website', 'Website'], ['keywords', 'Keywords'], ['live', 'Live'], ['team', 'Team & settings']];
function shell() {
  $('#app').innerHTML = `<header class="top"><div class="top-in"><img src="/assets/logo/wordmark-ivory.png" alt="LIVEEZE">
      <div class="who"><span>${esc(S.me.name)} · ${esc(S.me.role)}</span><button data-a="pw">Password</button><button data-a="out">Sign out</button></div></div>
    <nav class="tabs">${TABS.filter(t => t[0] !== 'team' || can('admin')).map(([k, l]) => `<button data-tab="${k}"${S.tab === k ? ' class="on"' : ''}>${l}<span class="badge" data-badge="${k}" hidden></span></button>`).join('')}</nav></header>
    <main id="view"></main>`;
  $('.top').addEventListener('click', e => {
    const t = e.target.closest('[data-tab]'); if (t) return go(t.dataset.tab);
    const a = e.target.closest('[data-a]'); if (!a) return;
    if (a.dataset.a === 'out') logout(); if (a.dataset.a === 'pw') changePassword();
  });
  const h = location.hash.slice(1); if (TABS.some(t => t[0] === h)) S.tab = h;
  go(S.tab);
}
function go(tab) {
  S.tab = tab; history.replaceState(null, '', '#' + tab);
  $$('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  clearInterval(S.liveTimer); if (S.map) { S.map.remove(); S.map = null; }
  const v = $('#view'); v.innerHTML = '<div class="empty">Loading…</div>';
  ({ dashboard: viewDashboard, enquiries: viewEnquiries, orders: viewOrders, ads: viewAds, website: viewWebsite, keywords: viewKeywords, live: viewLive, team: viewTeam })[tab]()
    .catch(x => { v.innerHTML = `<div class="note">${esc(x.message)}</div>`; });
}
function rangeBar(title, extra = '') {
  return `<div class="bar"><h2>${title}</h2>${extra}<div class="range">
    ${[[7, '7 days'], [30, '30 days'], [90, '90 days'], [365, '12 months']].map(([n, l]) => `<button data-days="${n}"${S.preset === n ? ' class="on"' : ''}>${l}</button>`).join('')}
    <input type="date" data-r="from" value="${S.from}"><span class="small">to</span><input type="date" data-r="to" value="${S.to}"></div></div>`;
}
function wireRange(reload) {
  $$('[data-days]').forEach(b => b.onclick = () => { S.preset = +b.dataset.days; S.to = today(); S.from = addDays(S.to, -(S.preset - 1)); reload(); });
  $$('[data-r]').forEach(i => i.onchange = () => { if (!i.value) return; S[i.dataset.r] = i.value; S.preset = 0; reload(); });
}
async function badges() {
  try {
    const d = await api('lz_enquiries_list', { p_f: { due: true, from: '2000-01-01' } });
    const b = $('[data-badge="enquiries"]'); if (b) { b.textContent = d.length; b.hidden = !d.length; }
  } catch (_) {}
}

/* ---------- small chart (SVG bars + line) ---------- */
function dailyChart(rows) {
  if (!rows.length) return '<div class="empty">No data yet.</div>';
  const W = 900, H = 200, P = 26, n = rows.length, bw = (W - P * 2) / n;
  const mv = Math.max(1, ...rows.map(r => num(r.visitors))), me = Math.max(1, ...rows.map(r => num(r.enquiries) + num(r.orders)));
  const bars = rows.map((r, i) => { const h = num(r.visitors) / mv * (H - P * 2); return `<rect x="${(P + i * bw + bw * .15).toFixed(1)}" y="${(H - P - h).toFixed(1)}" width="${Math.max(1, bw * .7).toFixed(1)}" height="${h.toFixed(1)}" fill="#E8DBCB"><title>${esc(r.d)}: ${r.visitors} visitors, ${r.enquiries} enquiries, ${r.orders} orders</title></rect>`; }).join('');
  const pts = rows.map((r, i) => `${(P + i * bw + bw / 2).toFixed(1)},${(H - P - (num(r.enquiries)) / me * (H - P * 2)).toFixed(1)}`).join(' ');
  const dots = rows.map((r, i) => num(r.orders) ? `<circle cx="${(P + i * bw + bw / 2).toFixed(1)}" cy="${(H - P - (num(r.enquiries)) / me * (H - P * 2)).toFixed(1)}" r="4" fill="#353B2A"/>` : '').join('');
  const lab = [0, Math.floor(n / 2), n - 1].map(i => `<text x="${(P + i * bw + bw / 2).toFixed(1)}" y="${H - 6}" font-size="11" text-anchor="middle" fill="#6f6a5f">${esc(dshort(rows[i].d))}</text>`).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Daily visitors and enquiries"><line x1="${P}" x2="${W - P}" y1="${H - P}" y2="${H - P}" stroke="#C1B7AA"/>${bars}<polyline points="${pts}" fill="none" stroke="#282822" stroke-width="1.5"/>${dots}${lab}</svg>
    <div class="legend"><span><i style="background:#E8DBCB"></i>Visitors</span><span><i style="background:#282822;height:2px;vertical-align:3px"></i>Enquiries</span><span><i style="background:#353B2A;border-radius:50%"></i>Day with an order</span></div>`;
}
const table = (heads, rows, empty = 'Nothing here yet.') => rows.length
  ? `<div class="tw"><table><thead><tr>${heads.map(h => `<th${h.endsWith('#') ? ' class="n"' : ''}>${esc(h.replace(/#$/, ''))}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`
  : `<div class="empty">${empty}</div>`;
const barCell = (v, max) => `<div class="bar-in"><i style="width:${max ? Math.max(2, v / max * 100) : 0}%"></i></div>`;

/* ================= DASHBOARD ================= */
async function viewDashboard() {
  const o = await api('lz_overview', { p_from: S.from, p_to: S.to });
  const W = o.web || {}, C = o.crm || {}, SL = o.sales || {}, A = o.ads || {}; S.settings.aed_to_inr = o.rate;
  const spend = num(A.spend_inr) + num(A.spend_aed) * rate();
  const rev = num(SL.value_inr) + num(SL.value_aed) * rate();
  const coll = num(SL.collected_inr) + num(SL.collected_aed) * rate();
  const out = num(SL.outstanding_inr) + num(SL.outstanding_aed) * rate();
  const tile = (k, v, s = '', cls = '') => `<div class="tile ${cls}"><div class="k">${k}</div><div class="v">${v}</div><div class="s">${s}</div></div>`;
  const both = (i, a) => [num(i) ? money(i) : '', num(a) ? money(a, 'AED') : ''].filter(Boolean).join(' + ') || '—';
  $('#view').innerHTML = rangeBar('Dashboard') + `
    <div class="tiles">
      ${tile('Website visitors', fmtN(W.visitors), fmtN(W.pageviews) + ' page views')}
      ${tile('Website actions', fmtN(num(W.whatsapp) + num(W.calls) + num(W.emails) + num(W.forms)), `${fmtN(W.whatsapp)} WhatsApp · ${fmtN(W.forms)} forms · ${fmtN(W.calls)} calls`)}
      ${tile('Enquiries', fmtN(C.enquiries), `${fmtN(C.open)} open now · <span class="${C.due_followups ? 'due' : ''}">${fmtN(C.due_followups)} follow-ups due</span>`)}
      ${tile('Orders', fmtN(SL.orders), 'Conversion ' + pct(SL.orders, C.enquiries), 'dark')}
      ${tile('Order value', money(rev), both(SL.value_inr, SL.value_aed))}
      ${tile('Collected', money(coll), both(SL.collected_inr, SL.collected_aed))}
      ${tile('Outstanding (all time)', money(out), both(SL.outstanding_inr, SL.outstanding_aed))}
      ${tile('Ad spend', money(spend), both(A.spend_inr, A.spend_aed))}
      ${tile('Cost per enquiry', C.enquiries ? money(spend / C.enquiries) : '—', A.leads ? `Platform leads ${fmtN(A.leads)} · CPL ${money(spend / A.leads)}` : '')}
      ${tile('Cost per order', SL.orders ? money(spend / SL.orders) : '—', spend ? 'Return on ad spend ' + (rev / spend).toFixed(1) + '×' : '', 'dark')}
    </div>
    <div class="card"><h3>Daily trend<span class="r">AED shown in ₹ at 1 AED = ₹${rate()}</span></h3><div class="pad">${dailyChart(o.daily || [])}</div></div>
    <div class="grid2">
      <div class="card"><h3>Enquiries by source</h3>${table(['Source', 'Enquiries#', 'Converted#', 'Rate#'], (C.by_source || []).map(r => `<tr><td>${esc(r.source)}</td><td class="n">${r.n}</td><td class="n">${r.conv}</td><td class="n">${pct(r.conv, r.n)}</td></tr>`))}</div>
      <div class="card"><h3>Enquiries by status</h3>${table(['Status', 'Count#', ''], (C.by_status || []).map(r => `<tr><td>${pill(r.status)}</td><td class="n">${r.n}</td><td style="width:40%">${barCell(r.n, C.enquiries)}</td></tr>`))}</div>
      <div class="card"><h3>Sales by service</h3>${table(['Service', 'Orders#', 'Value (₹)#'], (SL.by_service || []).map(r => `<tr><td>${esc(r.service)}</td><td class="n">${r.n}</td><td class="n">${money(r.value_inr)}</td></tr>`))}</div>
      <div class="card"><h3>Ad spend by platform</h3>${table(['Platform', 'Spend (₹)#', 'Leads#', 'Messages#', 'Cost / lead#'], (A.by_platform || []).map(r => `<tr><td>${esc(r.platform)}</td><td class="n">${money(r.spend_inr)}</td><td class="n">${fmtN(r.leads)}</td><td class="n">${fmtN(r.messages)}</td><td class="n">${num(r.leads) ? money(r.spend_inr / r.leads) : '—'}</td></tr>`))}</div>
    </div>`;
  wireRange(viewDashboard); badges();
}

/* ================= ENQUIRIES ================= */
async function viewEnquiries() {
  const F = S.enqF;
  const rows = await api('lz_enquiries_list', { p_f: { ...F, from: S.from, to: S.to } });
  const src = S.settings.sources || [];
  const td = today();
  $('#view').innerHTML = rangeBar('Enquiries', `<button class="btn" data-a="new">+ New enquiry</button>`) + `
    <div class="filters">
      <input class="in q" placeholder="Search name, phone, email, city…" value="${esc(F.q)}" data-f="q">
      <select class="in" data-f="status">${opts([['Open', 'Open (not converted / lost)'], ...ENQ_STATUSES], F.status, 'All statuses')}</select>
      <select class="in" data-f="source">${opts(src, F.source, 'All sources')}</select>
      <select class="in" data-f="assigned">${opts(S.users.map(u => [u.id, u.name]), F.assigned, 'Anyone')}</select>
      <label class="small nowrap"><input type="checkbox" data-f="due"${F.due ? ' checked' : ''}> Follow-up due</label>
      <span class="small" style="margin-left:auto">${rows.length} shown</span>
    </div>
    <div class="card">${table(['ID', 'Received', 'Name', 'Contact', 'Source', 'Service', 'Status', 'Follow-up', 'Owner', 'Last update'], rows.map(e => {
      const due = e.next_follow_up && !['Converted', 'Lost'].includes(e.status) ? (e.next_follow_up < td ? 'over' : e.next_follow_up === td ? 'due' : '') : '';
      return `<tr class="click" data-id="${esc(e.id)}"><td class="small">${esc(e.id)}</td><td class="nowrap small">${dt(e.created_at)}</td><td><b>${esc(e.name)}</b>${e.city ? `<div class="small">${esc(e.city)}</div>` : ''}</td>
        <td class="small">${esc(e.phone || '')}${e.email ? `<div>${esc(e.email)}</div>` : ''}</td><td class="small">${esc(e.source)}${e.campaign ? `<div>${esc(e.campaign)}</div>` : ''}</td>
        <td class="small">${esc(e.service || e.project_type || '')}</td><td>${pill(e.status)}${e.order_id ? `<div class="small">${esc(e.order_id)}</div>` : ''}</td>
        <td class="nowrap small ${due}">${e.next_follow_up ? dshort(e.next_follow_up) : ''}</td><td class="small">${esc(e.assigned_name || '')}</td><td class="nowrap small">${dt(e.last_update)}</td></tr>`;
    }), 'No enquiries match. Add one with “+ New enquiry”.')}</div>`;
  wireRange(viewEnquiries); badges();
  $('[data-a="new"]').onclick = () => enquiryForm();
  let t; $('[data-f="q"]').oninput = e => { clearTimeout(t); t = setTimeout(() => { F.q = e.target.value; viewEnquiries().then(() => { const q = $('[data-f="q"]'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }); }, 350); };
  ['status', 'source', 'assigned'].forEach(k => $(`[data-f="${k}"]`).onchange = e => { F[k] = e.target.value; viewEnquiries(); });
  $('[data-f="due"]').onchange = e => { F.due = e.target.checked; viewEnquiries(); };
  $$('tr[data-id]').forEach(r => r.onclick = () => openEnquiry(r.dataset.id));
}
function enquiryFields(e = {}) {
  const sv = S.settings.services || [], src = S.settings.sources || [];
  return `<div class="row"><label class="f"><span>Name *</span><input class="in" name="name" required value="${esc(e.name)}"></label>
      <label class="f"><span>Phone / WhatsApp</span><input class="in" name="phone" inputmode="tel" value="${esc(e.phone)}"></label></div>
    <div class="row"><label class="f"><span>Email</span><input class="in" name="email" type="email" value="${esc(e.email)}"></label>
      <label class="f"><span>City</span><input class="in" name="city" value="${esc(e.city)}"></label></div>
    <div class="row3"><label class="f"><span>Country</span><input class="in" name="country" value="${esc(e.country)}" list="lz-countries"></label>
      <label class="f"><span>Source</span><select class="in" name="source">${opts(src, e.source || 'Manual')}</select></label>
      <label class="f"><span>Campaign / ad</span><input class="in" name="campaign" value="${esc(e.campaign)}"></label></div>
    <datalist id="lz-countries"><option>India</option><option>UAE</option><option>Saudi Arabia</option><option>Qatar</option><option>Oman</option><option>Kuwait</option><option>Bahrain</option></datalist>
    <div class="row3"><label class="f"><span>Service</span><select class="in" name="service">${opts(sv, e.service, '—')}</select></label>
      <label class="f"><span>Project type</span><select class="in" name="project_type">${opts(['Residential', 'Villa', 'Apartment', 'Commercial', 'Hospitality', 'Office', 'Landscape', 'Consultation'], e.project_type, '—')}</select></label>
      <label class="f"><span>Budget</span><input class="in" name="budget" value="${esc(e.budget)}" placeholder="e.g. ₹5–8 lakh"></label></div>
    <label class="f"><span>Requirement / notes</span><textarea class="in" name="message">${esc(e.message)}</textarea></label>
    <div class="row3"><label class="f"><span>Status</span><select class="in" name="status">${opts(ENQ_STATUSES.filter(s => s !== 'Converted' || e.status === 'Converted'), e.status || 'New')}</select></label>
      <label class="f"><span>Owner</span><select class="in" name="assigned_to">${opts(S.users.filter(u => u.active).map(u => [u.id, u.name]), e.assigned_to || S.me.id)}</select></label>
      <label class="f"><span>Next follow-up</span><input class="in" type="date" name="next_follow_up" value="${esc(e.next_follow_up || '')}"></label></div>
    ${e.id ? `<label class="f"><span>Lost reason (if lost)</span><input class="in" name="lost_reason" value="${esc(e.lost_reason)}"></label>` : `<label class="f"><span>Received on (leave empty for now)</span><input class="in" type="datetime-local" name="created_at"></label>`}`;
}
function enquiryForm(e) {
  modal(e ? 'Edit enquiry ' + e.id : 'New enquiry', `<form id="ef">${enquiryFields(e || {})}</form>`, async () => {
    const d = formData($('#ef')); if (!d.name) throw new Error('Name is required.');
    if (e) d.id = e.id; if (d.created_at) d.created_at = new Date(d.created_at).toISOString();
    const r = await api('lz_enquiry_save', { p: d }); toast(e ? 'Saved' : 'Enquiry ' + r.id + ' added');
    closeModal(); if (S.tab === 'enquiries') viewEnquiries(); openEnquiry(r.id);
  }, e ? 'Save' : 'Add enquiry');
}
async function openEnquiry(id) {
  drawer('<div class="empty">Loading…</div>');
  const r = await api('lz_enquiry_get', { p_id: id }), e = r.enquiry, wa = waLink(e.phone);
  const m = e.meta || {};
  drawer(`<div class="dh"><div><div class="small">${esc(e.id)} · ${dt(e.created_at)}</div><h4>${esc(e.name)}</h4><div style="margin-top:6px">${pill(e.status)} ${e.order_id ? `<a href="#" data-order="${esc(e.order_id)}" class="small">Order ${esc(e.order_id)} →</a>` : ''}</div></div><button class="x" data-close>×</button></div>
    <div class="db">
      <div class="quick">${wa ? `<a class="btn sm forest" href="${wa}" target="_blank" rel="noopener">WhatsApp</a>` : ''}${e.phone ? `<a class="btn sm ghost" href="tel:${esc(e.phone)}">Call</a>` : ''}${e.email ? `<a class="btn sm ghost" href="mailto:${esc(e.email)}">Email</a>` : ''}
        <button class="btn sm ghost" data-a="edit">Edit</button>${!e.order_id && can('admin', 'sales') ? `<button class="btn sm" data-a="convert">Convert to order</button>` : ''}${can('admin') && !e.order_id ? `<button class="btn link" data-a="del">Delete</button>` : ''}</div>
      <div class="sec"><h5>Details</h5><dl class="kv">
        <dt>Phone</dt><dd>${esc(e.phone || '—')}</dd><dt>Email</dt><dd>${esc(e.email || '—')}</dd><dt>Location</dt><dd>${esc([e.city, e.country].filter(Boolean).join(', ') || '—')}</dd>
        <dt>Source</dt><dd>${esc(e.source)}${e.campaign ? ' · ' + esc(e.campaign) : ''}${m.src ? ` <span class="small">(${esc([m.src, m.med].filter(Boolean).join(' / '))}${m.term ? ' · “' + esc(m.term) + '”' : ''})</span>` : ''}</dd>
        <dt>Service</dt><dd>${esc(e.service || '—')}${e.project_type ? ' · ' + esc(e.project_type) : ''}</dd><dt>Budget</dt><dd>${esc(e.budget || '—')}</dd>
        <dt>Owner</dt><dd>${esc(e.assigned_name || '—')}</dd><dt>Next follow-up</dt><dd>${e.next_follow_up ? dshort(e.next_follow_up) : '—'}</dd>
        ${e.lost_reason ? `<dt>Lost reason</dt><dd>${esc(e.lost_reason)}</dd>` : ''}
        <dt>Requirement</dt><dd style="white-space:pre-wrap">${esc(e.message || '—')}</dd></dl></div>
      <div class="sec"><h5>Add an update</h5><form id="uf">
        <div class="chips" style="margin-bottom:10px">${UPDATE_KINDS.map(([k, l], i) => `<label><input type="radio" name="kind" value="${k}"${i === 0 ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div>
        <label class="f"><textarea class="in" name="text" placeholder="What happened? e.g. Spoke to client, sending quote tomorrow"></textarea></label>
        <div class="row"><label class="f"><span>Change status</span><select class="in" name="status">${opts(ENQ_STATUSES.filter(s => s !== 'Converted'), '', 'Keep: ' + e.status)}</select></label>
          <label class="f"><span>Next follow-up</span><input class="in" type="date" name="next" value="${esc(e.next_follow_up || '')}"></label></div>
        <button class="btn" type="submit">Save update</button><p class="err"></p></form></div>
      <div class="sec"><h5>Timeline</h5><ul class="tl">${(r.log || []).map(l => `<li class="${l.kind === 'status' ? 'status' : ''}"><div class="m">${dt(l.at)} · ${esc(l.by || 'System')} · ${esc(l.kind)}</div><div style="white-space:pre-wrap">${esc(l.text || '')}</div></li>`).join('')}</ul></div>
      ${r.journey ? `<div class="sec"><h5>Website visit before enquiring</h5>${table(['Time', 'Event', 'Page'], r.journey.map(j => `<tr><td class="small nowrap">${dt(j.at)}</td><td class="small">${esc(j.ev)}</td><td class="small">${esc(j.path || '')}</td></tr>`))}</div>` : ''}
    </div>`);
  const D = $('#drawer');
  $('[data-a="edit"]', D).onclick = () => enquiryForm(e);
  const cv = $('[data-a="convert"]', D); if (cv) cv.onclick = () => convertForm(e);
  const del = $('[data-a="del"]', D); if (del) del.onclick = async () => { if (!confirmBox('Delete enquiry ' + e.id + ' and its timeline?')) return; await api('lz_enquiry_delete', { p_id: e.id }); closeDrawer(); toast('Deleted'); go(S.tab); };
  const ol = $('[data-order]', D); if (ol) ol.onclick = ev => { ev.preventDefault(); openOrder(ol.dataset.order); };
  $('#uf').onsubmit = async ev => {
    ev.preventDefault(); const d = formData($('#uf')); if (!d.text && !d.status && d.next === (e.next_follow_up || '')) return;
    try { await api('lz_enquiry_update', { p_id: e.id, p_kind: d.kind, p_text: d.text, p_status: d.status || null, p_next: d.next || null }); toast('Update saved'); openEnquiry(e.id); if (S.tab === 'enquiries' || S.tab === 'dashboard') go(S.tab); }
    catch (x) { $('#uf .err').textContent = x.message; }
  };
}
function servicesChips(sel = []) {
  return `<div class="chips">${(S.settings.services || []).map(s => `<label><input type="checkbox" data-multi="1" name="services" value="${esc(s)}"${sel.includes(s) ? ' checked' : ''}><span>${esc(s)}</span></label>`).join('')}</div>`;
}
function convertForm(e) {
  modal('Convert ' + e.id + ' to an order', `<form id="cf">
      <label class="f"><span>Client name</span><input class="in" name="client_name" value="${esc(e.name)}"></label>
      <label class="f"><span>Services</span></label>${servicesChips(e.service ? [e.service] : [])}<div style="height:12px"></div>
      <label class="f"><span>Package / scope</span><input class="in" name="package" placeholder="e.g. 3D exterior + 4 interior views"></label>
      <div class="row3"><label class="f"><span>Currency</span><select class="in" name="currency">${opts(['INR', 'AED'], (e.country || '').match(/uae|emirates|dubai/i) ? 'AED' : 'INR')}</select></label>
        <label class="f"><span>Price</span><input class="in" name="amount" inputmode="decimal" required></label>
        <label class="f"><span>Discount</span><input class="in" name="discount" inputmode="decimal" value="0"></label></div>
      <div class="row3"><label class="f"><span>Advance received</span><input class="in" name="advance" inputmode="decimal" value="0"></label>
        <label class="f"><span>Paid via</span><select class="in" name="method">${opts(METHODS, '', '—')}</select></label>
        <label class="f"><span>Order date</span><input class="in" type="date" name="order_date" value="${today()}"></label></div>
      <div class="row"><label class="f"><span>Delivery due</span><input class="in" type="date" name="due_date"></label></div>
      <label class="f"><span>Notes</span><textarea class="in" name="notes"></textarea></label></form>`, async () => {
    const d = formData($('#cf')); if (!num(d.amount)) throw new Error('Enter the price.');
    const r = await api('lz_enquiry_convert', { p_id: e.id, p: d }); closeModal(); toast('Order ' + r.order_id + ' created'); openOrder(r.order_id); if (['enquiries', 'orders', 'dashboard'].includes(S.tab)) go(S.tab);
  }, 'Create order');
}

/* ================= ORDERS ================= */
async function viewOrders() {
  const F = S.ordF;
  const rows = await api('lz_orders_list', { p_f: { ...F, from: S.from, to: S.to } });
  const sum = c => rows.filter(o => o.currency === c && o.status !== 'Cancelled').reduce((a, o) => ({ net: a.net + num(o.net), paid: a.paid + num(o.paid), bal: a.bal + num(o.balance) }), { net: 0, paid: 0, bal: 0 });
  const I = sum('INR'), A = sum('AED');
  const line = (k, f) => [I[k] ? money(I[k]) : '', A[k] ? money(A[k], 'AED') : ''].filter(Boolean).join(' + ') || '—';
  $('#view').innerHTML = rangeBar('Orders', can('admin', 'sales') ? `<button class="btn" data-a="new">+ New order</button>` : '') + `
    <div class="tiles"><div class="tile"><div class="k">Orders</div><div class="v">${rows.filter(o => o.status !== 'Cancelled').length}</div></div>
      <div class="tile"><div class="k">Order value</div><div class="v">${line('net')}</div></div>
      <div class="tile"><div class="k">Received</div><div class="v">${line('paid')}</div></div>
      <div class="tile dark"><div class="k">Balance due</div><div class="v">${line('bal')}</div></div></div>
    <div class="filters"><input class="in q" placeholder="Search client, order, service…" value="${esc(F.q)}" data-f="q">
      <select class="in" data-f="status">${opts([['Active', 'Active (not completed / cancelled)'], ...ORD_STATUSES], F.status, 'All statuses')}</select></div>
    <div class="card">${table(['Order', 'Date', 'Client', 'Services', 'Status', 'Value#', 'Paid#', 'Balance#', 'Due', 'Owner'], rows.map(o => `<tr class="click" data-id="${esc(o.id)}">
      <td class="small">${esc(o.id)}${o.enquiry_id ? `<div>${esc(o.enquiry_id)}</div>` : ''}</td><td class="nowrap small">${dshort(o.order_date)}</td><td><b>${esc(o.client_name)}</b>${o.city ? `<div class="small">${esc(o.city)}</div>` : ''}</td>
      <td class="small">${esc((o.services || []).join(', '))}${o.package ? `<div>${esc(o.package)}</div>` : ''}</td><td>${pill(o.status)}</td>
      <td class="n">${money(o.net, o.currency)}</td><td class="n">${money(o.paid, o.currency)}</td><td class="n"><b>${num(o.balance) ? money(o.balance, o.currency) : '—'}</b></td>
      <td class="nowrap small">${o.due_date ? dshort(o.due_date) : ''}</td><td class="small">${esc(o.assigned_name || '')}</td></tr>`), 'No orders in these dates.')}</div>`;
  wireRange(viewOrders);
  const nb = $('[data-a="new"]'); if (nb) nb.onclick = () => orderForm();
  let t; $('[data-f="q"]').oninput = e => { clearTimeout(t); t = setTimeout(() => { F.q = e.target.value; viewOrders().then(() => { const q = $('[data-f="q"]'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }); }, 350); };
  $('[data-f="status"]').onchange = e => { F.status = e.target.value; viewOrders(); };
  $$('tr[data-id]').forEach(r => r.onclick = () => openOrder(r.dataset.id));
}
function orderForm(o) {
  const x = o || {};
  modal(o ? 'Edit order ' + o.id : 'New order (without enquiry)', `<form id="of">
      <div class="row"><label class="f"><span>Client name *</span><input class="in" name="client_name" value="${esc(x.client_name)}" required></label>
        <label class="f"><span>Phone</span><input class="in" name="phone" value="${esc(x.phone)}"></label></div>
      <div class="row3"><label class="f"><span>Email</span><input class="in" name="email" value="${esc(x.email)}"></label>
        <label class="f"><span>City</span><input class="in" name="city" value="${esc(x.city)}"></label>
        <label class="f"><span>Country</span><input class="in" name="country" value="${esc(x.country)}"></label></div>
      <label class="f"><span>Services</span></label>${servicesChips(x.services || [])}<div style="height:12px"></div>
      <label class="f"><span>Package / scope</span><input class="in" name="package" value="${esc(x.package)}"></label>
      <div class="row3"><label class="f"><span>Currency</span><select class="in" name="currency">${opts(['INR', 'AED'], x.currency || 'INR')}</select></label>
        <label class="f"><span>Price</span><input class="in" name="amount" inputmode="decimal" value="${esc(x.amount ?? '')}"></label>
        <label class="f"><span>Discount</span><input class="in" name="discount" inputmode="decimal" value="${esc(x.discount ?? 0)}"></label></div>
      <div class="row3"><label class="f"><span>Status</span><select class="in" name="status">${opts(ORD_STATUSES, x.status || 'Confirmed')}</select></label>
        <label class="f"><span>Order date</span><input class="in" type="date" name="order_date" value="${esc(x.order_date || today())}"></label>
        <label class="f"><span>Delivery due</span><input class="in" type="date" name="due_date" value="${esc(x.due_date || '')}"></label></div>
      <div class="row"><label class="f"><span>Owner</span><select class="in" name="assigned_to">${opts(S.users.filter(u => u.active).map(u => [u.id, u.name]), x.assigned_to || S.me.id)}</select></label>
        ${o ? '' : `<label class="f"><span>Source</span><select class="in" name="source">${opts(S.settings.sources || [], 'Manual')}</select></label>`}</div>
      <label class="f"><span>Notes</span><textarea class="in" name="notes">${esc(x.notes)}</textarea></label></form>`, async () => {
    const d = formData($('#of')); if (!d.client_name) throw new Error('Client name is required.'); if (o) d.id = o.id;
    const r = await api('lz_order_save', { p: d }); closeModal(); toast(o ? 'Saved' : 'Order ' + r.id + ' added'); openOrder(r.id); if (['orders', 'dashboard'].includes(S.tab)) go(S.tab);
  }, o ? 'Save' : 'Add order');
}
async function openOrder(id) {
  drawer('<div class="empty">Loading…</div>');
  const r = await api('lz_order_get', { p_id: id }), o = r.order, wa = waLink(o.phone);
  drawer(`<div class="dh"><div><div class="small">${esc(o.id)} · ${dshort(o.order_date)}${o.enquiry_id ? ` · from <a href="#" data-enq="${esc(o.enquiry_id)}">${esc(o.enquiry_id)}</a>` : ''}</div><h4>${esc(o.client_name)}</h4><div style="margin-top:6px">${pill(o.status)}</div></div><button class="x" data-close>×</button></div>
    <div class="db">
      <div class="quick">${wa ? `<a class="btn sm forest" href="${wa}" target="_blank" rel="noopener">WhatsApp</a>` : ''}${can('admin', 'sales') ? `<button class="btn sm ghost" data-a="edit">Edit</button>` : ''}${can('admin') ? `<button class="btn link" data-a="del">Delete order</button>` : ''}</div>
      ${can('admin', 'sales') ? `<div class="sec"><h5>Status</h5><div class="chips">${ORD_STATUSES.map(s => `<label><input type="radio" name="ost" value="${esc(s)}"${s === o.status ? ' checked' : ''}><span>${esc(s)}</span></label>`).join('')}</div></div>` : ''}
      <div class="sec"><h5>Money</h5><div class="tiles" style="margin:0"><div class="tile"><div class="k">Value</div><div class="money">${money(o.net, o.currency)}</div><div class="s">${num(o.discount) ? money(o.amount, o.currency) + ' − ' + money(o.discount, o.currency) + ' discount' : ''}</div></div>
        <div class="tile"><div class="k">Received</div><div class="money">${money(o.paid, o.currency)}</div></div><div class="tile dark"><div class="k">Balance</div><div class="money">${money(o.balance, o.currency)}</div></div></div></div>
      <div class="sec"><h5>Payments</h5>${table(['Date', 'Amount#', 'Method', 'Note', 'By', ''], (r.payments || []).map(p => `<tr><td class="small nowrap">${dshort(p.date)}</td><td class="n">${money(p.amount, p.currency)}</td><td class="small">${esc(p.method || '')}</td><td class="small">${esc(p.note || '')}</td><td class="small">${esc(p.by || '')}</td><td>${can('admin') ? `<button class="btn link" data-pdel="${p.id}">Remove</button>` : ''}</td></tr>`), 'No payments yet.')}
        ${can('admin', 'sales') ? `<form id="pf" style="margin-top:12px"><div class="row3"><label class="f"><span>Amount (${esc(o.currency)})</span><input class="in" name="amount" inputmode="decimal" value="${num(o.balance) > 0 ? num(o.balance) : ''}"></label>
          <label class="f"><span>Date</span><input class="in" type="date" name="date" value="${today()}"></label><label class="f"><span>Method</span><select class="in" name="method">${opts(METHODS, '', '—')}</select></label></div>
          <label class="f"><input class="in" name="note" placeholder="Note (optional), e.g. 2nd instalment"></label><button class="btn" type="submit">Add payment</button><p class="err"></p></form>` : ''}</div>
      <div class="sec"><h5>Details</h5><dl class="kv"><dt>Services</dt><dd>${esc((o.services || []).join(', ') || '—')}</dd><dt>Package</dt><dd>${esc(o.package || '—')}</dd>
        <dt>Phone</dt><dd>${esc(o.phone || '—')}</dd><dt>Email</dt><dd>${esc(o.email || '—')}</dd><dt>Location</dt><dd>${esc([o.city, o.country].filter(Boolean).join(', ') || '—')}</dd>
        <dt>Source</dt><dd>${esc(o.source || '—')}</dd><dt>Owner</dt><dd>${esc(o.assigned_name || '—')}</dd><dt>Delivery due</dt><dd>${o.due_date ? dshort(o.due_date) : '—'}</dd>
        <dt>Notes</dt><dd style="white-space:pre-wrap">${esc(o.notes || '—')}</dd></dl></div>
      <div class="sec"><h5>Activity</h5>${can('admin', 'sales') ? `<form id="nf" class="quick"><input class="in" name="text" placeholder="Add a note, e.g. Draft shared with client" style="flex:1"><button class="btn sm" type="submit">Add</button></form>` : ''}
        <ul class="tl">${(r.log || []).map(l => `<li><div class="m">${dt(l.at)} · ${esc(l.by || 'System')}</div>${esc(l.text)}</li>`).join('')}</ul></div>
    </div>`);
  const D = $('#drawer'), reload = () => { openOrder(o.id); if (['orders', 'dashboard'].includes(S.tab)) go(S.tab); };
  const ed = $('[data-a="edit"]', D); if (ed) ed.onclick = () => orderForm(o);
  const del = $('[data-a="del"]', D); if (del) del.onclick = async () => { if (!confirmBox(`Delete order ${o.id} with its payments? The enquiry goes back to Negotiation.`)) return; await api('lz_order_delete', { p_id: o.id }); closeDrawer(); toast('Order deleted'); go(S.tab); };
  const en = $('[data-enq]', D); if (en) en.onclick = ev => { ev.preventDefault(); openEnquiry(en.dataset.enq); };
  $$('input[name="ost"]', D).forEach(i => i.onchange = async () => { await api('lz_order_save', { p: { id: o.id, status: i.value } }); toast('Status: ' + i.value); reload(); });
  const pf = $('#pf'); if (pf) pf.onsubmit = async ev => { ev.preventDefault(); try { await api('lz_payment_add', { p_order: o.id, p: formData(pf) }); toast('Payment added'); reload(); } catch (x) { $('.err', pf).textContent = x.message; } };
  $$('[data-pdel]', D).forEach(b => b.onclick = async () => { if (!confirmBox('Remove this payment?')) return; await api('lz_payment_delete', { p_payment: +b.dataset.pdel }); toast('Payment removed'); reload(); });
  const nf = $('#nf'); if (nf) nf.onsubmit = async ev => { ev.preventDefault(); const t = formData(nf).text; if (!t) return; await api('lz_order_note', { p_id: o.id, p_text: t }); openOrder(o.id); };
}

/* ================= AD SPEND ================= */
async function viewAds() {
  const rows = await api('lz_ads_list', { p_from: S.from, p_to: S.to });
  const ov = await api('lz_overview', { p_from: S.from, p_to: S.to });
  const tot = rows.reduce((a, r) => { a.inr += toINR(r.amount, r.currency); a.leads += num(r.leads); a.msg += num(r.messages); return a; }, { inr: 0, leads: 0, msg: 0 });
  const enq = num(ov.crm && ov.crm.enquiries), ord = num(ov.sales && ov.sales.orders);
  const edit = can('admin', 'marketing');
  $('#view').innerHTML = rangeBar('Ad spend') + `
    <div class="tiles"><div class="tile"><div class="k">Total spend</div><div class="v">${money(tot.inr)}</div><div class="s">AED converted at ₹${rate()}</div></div>
      <div class="tile"><div class="k">Platform leads</div><div class="v">${fmtN(tot.leads)}</div><div class="s">${tot.leads ? 'CPL ' + money(tot.inr / tot.leads) : ''}</div></div>
      <div class="tile"><div class="k">Messages</div><div class="v">${fmtN(tot.msg)}</div><div class="s">${tot.msg ? money(tot.inr / tot.msg) + ' per message' : ''}</div></div>
      <div class="tile"><div class="k">CRM enquiries</div><div class="v">${fmtN(enq)}</div><div class="s">${enq ? money(tot.inr / enq) + ' per enquiry' : ''}</div></div>
      <div class="tile dark"><div class="k">Orders</div><div class="v">${fmtN(ord)}</div><div class="s">${ord ? money(tot.inr / ord) + ' per order' : ''}</div></div></div>
    ${edit ? `<div class="card"><h3>Add spend</h3><form id="af" class="pad"><div class="row3">
        <label class="f"><span>Date</span><input class="in" type="date" name="date" value="${today()}"></label>
        <label class="f"><span>Platform</span><select class="in" name="platform">${opts(PLATFORMS, 'Meta')}</select></label>
        <label class="f"><span>Campaign</span><input class="in" name="campaign" list="lz-camps" placeholder="e.g. 3D design offer"></label></div>
      <datalist id="lz-camps">${[...new Set(rows.map(r => r.campaign).filter(Boolean))].map(c => `<option>${esc(c)}</option>`).join('')}</datalist>
      <div class="row3"><label class="f"><span>Amount</span><div style="display:flex;gap:6px"><select class="in" name="currency" style="width:90px">${opts(['INR', 'AED'], 'INR')}</select><input class="in" name="amount" inputmode="decimal" required></div></label>
        <label class="f"><span>Leads (from ads manager)</span><input class="in" name="leads" inputmode="numeric" value="0"></label>
        <label class="f"><span>Messages / chats</span><input class="in" name="messages" inputmode="numeric" value="0"></label></div>
      <label class="f"><input class="in" name="note" placeholder="Note (optional)"></label><input type="hidden" name="id" value="">
      <button class="btn" type="submit">Save spend</button> <button class="btn link" type="reset">Clear</button><p class="err"></p></form></div>` : ''}
    <div class="grid2"><div class="card"><h3>By platform</h3>${table(['Platform', 'Spend (₹)#', 'Leads#', 'CPL#'], (ov.ads.by_platform || []).map(r => `<tr><td>${esc(r.platform)}</td><td class="n">${money(r.spend_inr)}</td><td class="n">${fmtN(r.leads)}</td><td class="n">${num(r.leads) ? money(r.spend_inr / r.leads) : '—'}</td></tr>`))}</div>
      <div class="card"><h3>By campaign</h3>${table(['Campaign', 'Spend (₹)#', 'Leads#', 'CPL#'], (ov.ads.by_campaign || []).map(r => `<tr><td>${esc(r.campaign)}<div class="small">${esc(r.platform)}</div></td><td class="n">${money(r.spend_inr)}</td><td class="n">${fmtN(r.leads)}</td><td class="n">${num(r.leads) ? money(r.spend_inr / r.leads) : '—'}</td></tr>`))}</div></div>
    <div class="card"><h3>Entries<span class="r">${rows.length}</span></h3>${table(['Date', 'Platform', 'Campaign', 'Amount#', 'Leads#', 'Messages#', 'Note', 'By', ''], rows.map(r => `<tr><td class="nowrap small">${dshort(r.date)}</td><td>${esc(r.platform)}</td><td class="small">${esc(r.campaign || '')}</td>
      <td class="n">${money(r.amount, r.currency)}</td><td class="n">${fmtN(r.leads)}</td><td class="n">${fmtN(r.messages)}</td><td class="small">${esc(r.note || '')}</td><td class="small">${esc(r.by || '')}</td>
      <td class="nowrap">${edit ? `<button class="btn link" data-edit="${r.id}">Edit</button><button class="btn link" data-del="${r.id}">Delete</button>` : ''}</td></tr>`), 'No ad spend recorded in these dates.')}</div>`;
  wireRange(viewAds);
  const f = $('#af');
  if (f) {
    f.onsubmit = async e => { e.preventDefault(); try { await api('lz_ad_save', { p: formData(f) }); toast('Spend saved'); viewAds(); } catch (x) { $('.err', f).textContent = x.message; } };
    $$('[data-edit]').forEach(b => b.onclick = () => {
      const r = rows.find(x => String(x.id) === b.dataset.edit); ['date', 'platform', 'campaign', 'currency', 'amount', 'leads', 'messages', 'note', 'id'].forEach(k => { f.elements[k].value = r[k] ?? ''; });
      $('button[type="submit"]', f).textContent = 'Update entry'; f.scrollIntoView({ behavior: 'smooth' });
    });
    $$('[data-del]').forEach(b => b.onclick = async () => { if (!confirmBox('Delete this spend entry?')) return; await api('lz_ad_delete', { p_id: +b.dataset.del }); toast('Deleted'); viewAds(); });
  }
}

/* ================= WEBSITE ANALYTICS ================= */
async function viewWebsite() {
  const I = await api('lz_insights', { p_from: S.from, p_to: S.to }), K = I.kpi || {}, n = num(K.sessions);
  const A = I.audience || {};
  const list = (title, arr) => `<div class="card"><h3>${title}</h3>${table(['', 'Sessions#', 'Share#'], (arr || []).map(r => `<tr><td>${esc(r.k)}</td><td class="n">${r.n}</td><td class="n">${pct(r.n, n)}</td></tr>`))}</div>`;
  const heat = () => { const H = {}; let mx = 1; (I.hours || []).forEach(r => { H[r.d + '-' + r.h] = r.n; mx = Math.max(mx, r.n); });
    return `<div class="tw pad"><table class="heat"><tr><th></th>${[...Array(24)].map((_, h) => `<th>${h % 3 === 0 ? h : ''}</th>`).join('')}</tr>${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d, i) => `<tr><th>${d}</th>${[...Array(24)].map((_, h) => { const v = H[(i + 1) + '-' + h] || 0; return `<td title="${d} ${h}:00 · ${v} sessions" style="background:${v ? `rgba(53,59,42,${(.12 + .88 * v / mx).toFixed(2)})` : '#f4efe6'}"></td>`; }).join('')}</tr>`).join('')}</table><div class="small" style="margin-top:6px">Dubai time</div></div>`; };
  $('#view').innerHTML = rangeBar('Website') + `
    <div class="tiles"><div class="tile"><div class="k">Sessions</div><div class="v">${fmtN(K.sessions)}</div></div>
      <div class="tile"><div class="k">Users</div><div class="v">${fmtN(K.users)}</div><div class="s">${fmtN(K.new_users)} new</div></div>
      <div class="tile"><div class="k">Engaged sessions</div><div class="v">${pct(K.engaged, n)}</div><div class="s">10s+ or 2+ pages or an action</div></div>
      <div class="tile"><div class="k">Avg. engaged time</div><div class="v">${secs(n ? K.sec / n : 0)}</div></div>
      <div class="tile"><div class="k">Pages / session</div><div class="v">${n ? (K.pages / n).toFixed(1) : '—'}</div></div>
      <div class="tile dark"><div class="k">Sessions with an action</div><div class="v">${fmtN(K.conv_sessions)}</div><div class="s">WhatsApp, call, email or form · ${pct(K.conv_sessions, n)}</div></div></div>
    <div class="grid2"><div class="card"><h3>Channels</h3>${table(['Channel', 'Sessions#', 'Users#', 'Engaged#', 'Avg time#', 'Actions#'], (I.channels || []).map(r => `<tr><td>${esc(r.ch)}</td><td class="n">${r.sessions}</td><td class="n">${r.users}</td><td class="n">${pct(r.engaged, r.sessions)}</td><td class="n">${secs(r.avg_sec)}</td><td class="n">${r.conv}</td></tr>`))}</div>
      <div class="card"><h3>Sources</h3>${table(['Source', 'Channel', 'Sessions#', 'Actions#'], (I.platforms || []).map(r => `<tr><td>${esc(r.plat)}</td><td class="small">${esc(r.ch)}</td><td class="n">${r.sessions}</td><td class="n">${r.conv}</td></tr>`))}</div></div>
    <div class="card"><h3>Pages</h3>${table(['Page', 'Views#', 'Sessions#', 'Avg time#', 'Scroll#', 'Exits#', 'Actions#'], (I.pages || []).map(r => `<tr><td>${esc(r.path)}</td><td class="n">${r.views}</td><td class="n">${r.sess}</td><td class="n">${secs(r.avg_sec)}</td><td class="n">${r.scroll}%</td><td class="n">${r.exits}</td><td class="n">${r.conv}</td></tr>`))}</div>
    <div class="grid2"><div class="card"><h3>Landing pages</h3>${table(['Landing page', 'Sessions#', 'Engaged#', 'Actions#'], (I.landing || []).map(r => `<tr><td>${esc(r.land)}</td><td class="n">${r.sessions}</td><td class="n">${pct(r.engaged, r.sessions)}</td><td class="n">${r.conv}</td></tr>`))}</div>
      <div class="card"><h3>Ad keywords (UTM term)<span class="r">Google organic keywords: Keywords tab</span></h3>${table(['Keyword', 'Source', 'Sessions#', 'Actions#'], (I.keywords || []).map(r => `<tr><td>${esc(r.term)}</td><td class="small">${esc(r.src)}</td><td class="n">${r.sessions}</td><td class="n">${r.conv}</td></tr>`), 'Add utm_term={keyword} to ad links to see paid keywords here.')}</div></div>
    <div class="card"><h3>Campaigns (UTM)</h3>${table(['Source', 'Medium', 'Campaign', 'Sessions#', 'Engaged#', 'Actions#'], (I.campaigns || []).map(r => `<tr><td>${esc(r.src)}</td><td>${esc(r.med)}</td><td>${esc(r.camp)}</td><td class="n">${r.sessions}</td><td class="n">${pct(r.engaged, r.sessions)}</td><td class="n">${r.conv}</td></tr>`), 'Tag ad links with utm_source, utm_medium and utm_campaign to see them here.')}</div>
    <div class="grid3">${list('Countries', A.countries)}${list('Cities', A.cities)}${list('Devices', A.devices)}${list('New vs returning', A.newret)}${list('Browsers', A.browsers)}${list('Operating systems', A.os)}</div>
    <div class="card"><h3>When people visit</h3>${heat()}</div>
    <div class="card"><h3>Recent sessions<span class="r">latest 150</span></h3>${table(['Start', 'Source', 'Location', 'Device', 'Pages#', 'Time#', 'Journey', 'Actions'], (I.sessions || []).map(s => `<tr><td class="nowrap small">${dt(s.st)}</td><td class="small">${esc(s.plat)}<div>${esc(s.ch)}</div></td><td class="small">${esc([s.city, s.country].filter(Boolean).join(', '))}</td><td class="small">${esc(s.dev)}${s.br ? `<div>${esc(s.br)}</div>` : ''}</td><td class="n">${s.pages}</td><td class="n">${secs(s.sec)}</td><td class="small">${esc(s.journey || s.land)}</td><td class="small"><b>${esc(s.acts || '')}</b></td></tr>`), 'No visits recorded yet. Data starts from the moment the tracker went live.')}</div>`;
  wireRange(viewWebsite);
}

/* ================= KEYWORDS (Google Search Console) ================= */
async function viewKeywords() {
  $('#view').innerHTML = rangeBar('Google keywords') + '<div class="empty">Fetching Search Console…</div>';
  wireRange(viewKeywords);
  const to = S.to > addDays(today(), -2) ? addDays(today(), -2) : S.to; // GSC lags ~2 days
  const r = await fetch(`${SUPA}/functions/v1/lz-gsc`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: KEY, Authorization: 'Bearer ' + KEY }, body: JSON.stringify({ token: TOKEN, from: S.from, to }) });
  const j = await r.json().catch(() => ({}));
  const box = $('#view'); box.querySelector('.empty')?.remove();
  if (j.setup || j.needs_access || j.error) {
    box.insertAdjacentHTML('beforeend', `<div class="note"><b>Search Console is not connected to this dashboard yet.</b><br><br>
      One-time step: open <a href="https://search.google.com/search-console/users" target="_blank" rel="noopener">Search Console → Settings → Users and permissions</a> for the liveeze.com property,
      click <b>Add user</b>, paste ${j.account ? `<code>${esc(j.account)}</code>` : 'the service account email'} and choose <b>Restricted</b>. Then reload this tab.
      ${j.error && !j.needs_access ? `<br><br><span class="small">${esc(j.error)}</span>` : ''}</div>`);
    return;
  }
  const Q = j.queries || [], tc = Q.reduce((a, x) => a + x.clicks, 0), ti = Q.reduce((a, x) => a + x.impressions, 0);
  const D = j.dates || [], dc = D.reduce((a, x) => a + x.clicks, 0), di = D.reduce((a, x) => a + x.impressions, 0);
  const avgPos = di ? D.reduce((a, x) => a + x.position * x.impressions, 0) / di : 0;
  const row = (k, x) => `<tr><td>${esc(k)}</td><td class="n">${fmtN(x.clicks)}</td><td class="n">${fmtN(x.impressions)}</td><td class="n">${(x.ctr * 100).toFixed(1)}%</td><td class="n">${x.position.toFixed(1)}</td></tr>`;
  const H = ['', 'Clicks#', 'Impressions#', 'CTR#', 'Position#'];
  box.insertAdjacentHTML('beforeend', `<div class="small" style="margin:-10px 0 16px">Property ${esc(j.property)} · Google data runs about 2 days behind (up to ${dshort(to)}).</div>
    <div class="tiles"><div class="tile"><div class="k">Clicks from Google</div><div class="v">${fmtN(dc || tc)}</div></div><div class="tile"><div class="k">Impressions</div><div class="v">${fmtN(di || ti)}</div></div>
      <div class="tile"><div class="k">Click-through rate</div><div class="v">${pct(dc || tc, di || ti)}</div></div><div class="tile dark"><div class="k">Average position</div><div class="v">${avgPos ? avgPos.toFixed(1) : '—'}</div></div></div>
    <div class="card"><h3>Search queries<span class="r">${Q.length} keywords</span></h3>${table(['Keyword', ...H.slice(1)], Q.map(x => row(x.keys[0], x)), 'No search impressions yet. New sites usually start showing queries within a few weeks.')}</div>
    <div class="grid2"><div class="card"><h3>Pages</h3>${table(['Page', ...H.slice(1)], (j.pages || []).map(x => row(x.keys[0].replace(/^https?:\/\/[^/]+/, '') || '/', x)))}</div>
      <div class="card"><h3>Keyword → page</h3>${table(['Keyword / page', ...H.slice(1)], (j.qp || []).slice(0, 60).map(x => row(x.keys[0] + '  →  ' + (x.keys[1].replace(/^https?:\/\/[^/]+/, '') || '/'), x)))}</div>
      <div class="card"><h3>Countries</h3>${table(['Country', ...H.slice(1)], (j.countries || []).map(x => row(x.keys[0].toUpperCase(), x)))}</div>
      <div class="card"><h3>Devices</h3>${table(['Device', ...H.slice(1)], (j.devices || []).map(x => row(x.keys[0].toLowerCase(), x)))}</div></div>`);
}

/* ================= LIVE ================= */
async function viewLive() {
  $('#view').innerHTML = rangeBar('Live & map') + `<div class="tiles"><div class="tile dark"><div class="k">On the site now</div><div class="v" id="lc">—</div><div class="s">last 5 minutes · refreshes every 20s</div></div></div>
    <div class="card"><h3>Visitor map<span class="r" id="lm"></span></h3><div id="map"></div></div><div class="card"><h3>Active now</h3><div id="ll"></div></div>`;
  wireRange(viewLive);
  const draw = async () => {
    const g = await api('lz_geo', { p_from: S.from, p_to: S.to }); if (S.tab !== 'live') return;
    $('#lc').textContent = g.live_count || 0;
    $('#ll').innerHTML = table(['Last seen', 'Page', 'Location', 'Device', 'Came from'], (g.live_list || []).map(x => `<tr><td class="small nowrap">${dt(x.last)}</td><td>${esc(x.path)}</td><td class="small">${esc([x.city, x.country].filter(Boolean).join(', '))}</td><td class="small">${esc(x.dev || '')}</td><td class="small">${esc(x.source || 'direct')}</td></tr>`), 'Nobody on the site right now.');
    if (!window.L) { $('#lm').textContent = 'Map library did not load'; return; }
    if (!S.map) {
      S.map = L.map('map', { worldCopyJump: true, scrollWheelZoom: false }).setView([22, 62], 3);
      L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', { attribution: '© OpenStreetMap, © CARTO', maxZoom: 12 }).addTo(S.map);
      S.layer = L.layerGroup().addTo(S.map);
    }
    S.layer.clearLayers(); const mx = Math.max(1, ...(g.points || []).map(p => p.n));
    (g.points || []).forEach(p => L.circleMarker([p.lat, p.lon], { radius: 4 + 14 * Math.sqrt(p.n / mx), color: '#353B2A', weight: 1, fillColor: '#CFB9A0', fillOpacity: .55 }).bindTooltip(`${esc(p.city || '')} ${esc(p.country || '')} · ${p.n} visits`).addTo(S.layer));
    (g.live || []).forEach(p => L.circleMarker([p.lat, p.lon], { radius: 9, color: '#282822', weight: 2, fillColor: '#353B2A', fillOpacity: .9 }).bindTooltip(`Live: ${esc(p.city || '')} · ${esc(p.path || '')}`).addTo(S.layer));
    $('#lm').textContent = `${(g.points || []).length} places in these dates`;
  };
  await draw(); S.liveTimer = setInterval(() => draw().catch(() => {}), 20000);
}

/* ================= TEAM & SETTINGS ================= */
async function viewTeam() {
  const users = await api('lz_users_list'); await loadSettings();
  const st = S.settings;
  $('#view').innerHTML = `<div class="bar"><h2>Team & settings</h2><button class="btn" data-a="add">+ Add login</button></div>
    <div class="card"><h3>Logins</h3>${table(['Name', 'Username', 'Role', 'Status', 'Last sign-in', ''], users.map(u => `<tr><td><b>${esc(u.name)}</b></td><td>${esc(u.username)}</td><td>${esc(u.role)}</td>
      <td>${u.active ? 'Active' : '<span class="small">Disabled</span>'}${u.must_change_pw ? '<div class="small">must change password</div>' : ''}</td><td class="small">${u.last_login ? dt(u.last_login) : 'never'}</td>
      <td><button class="btn link" data-u="${esc(u.id)}">Edit</button></td></tr>`))}
      <div class="pad small">Roles: <b>admin</b> everything incl. deleting and logins · <b>sales</b> enquiries, orders, payments · <b>marketing</b> ad spend, enquiries, analytics.</div></div>
    <div class="grid2"><div class="card"><h3>Currency</h3><form id="rf" class="pad"><label class="f"><span>1 AED = how many ₹ (used to combine totals)</span><input class="in" name="rate" inputmode="decimal" value="${esc(st.aed_to_inr)}"></label><button class="btn">Save rate</button></form></div>
      <div class="card"><h3>Lists</h3><form id="lf" class="pad"><label class="f"><span>Services (one per line)</span><textarea class="in" name="services" rows="7">${esc((st.services || []).join('\n'))}</textarea></label>
        <label class="f"><span>Enquiry sources (one per line)</span><textarea class="in" name="sources" rows="7">${esc((st.sources || []).join('\n'))}</textarea></label><button class="btn">Save lists</button></form></div></div>
    <div class="card"><h3>Tracking links for ads</h3><div class="pad small">Add these to the end of ad and bio links so the dashboard can tell which campaign brought each visitor and enquiry:<br><br>
      Meta ads: <code>?utm_source=facebook&amp;utm_medium=paid_social&amp;utm_campaign={{campaign.name}}&amp;utm_content={{ad.name}}</code><br><br>
      Google ads: <code>?utm_source=google&amp;utm_medium=cpc&amp;utm_campaign={campaignid}&amp;utm_term={keyword}</code><br><br>
      Instagram bio: <code>https://www.liveeze.com/?utm_source=instagram&amp;utm_medium=social&amp;utm_campaign=bio</code></div></div>`;
  $('[data-a="add"]').onclick = () => userForm();
  $$('[data-u]').forEach(b => b.onclick = () => userForm(users.find(u => u.id === b.dataset.u)));
  $('#rf').onsubmit = async e => { e.preventDefault(); const v = num(formData(e.target).rate); if (!v) return; await api('lz_settings_save', { p_key: 'aed_to_inr', p_value: v }); S.settings.aed_to_inr = v; toast('Rate saved'); };
  $('#lf').onsubmit = async e => { e.preventDefault(); const d = formData(e.target), sp = s => s.split('\n').map(x => x.trim()).filter(Boolean);
    await api('lz_settings_save', { p_key: 'services', p_value: sp(d.services) }); await api('lz_settings_save', { p_key: 'sources', p_value: sp(d.sources) }); await loadSettings(); toast('Lists saved'); };
}
function userForm(u) {
  modal(u ? 'Edit ' + u.name : 'Add a login', `<form id="tf"><div class="row"><label class="f"><span>Name</span><input class="in" name="name" value="${esc(u?.name)}" required></label>
      <label class="f"><span>Username</span><input class="in" name="username" value="${esc(u?.username)}" ${u ? 'disabled' : 'required'} autocapitalize="none"></label></div>
    <div class="row"><label class="f"><span>Role</span><select class="in" name="role">${opts([['sales', 'Sales'], ['marketing', 'Marketing'], ['admin', 'Admin']], u?.role || 'sales')}</select></label>
      ${u ? `<label class="f"><span>Status</span><select class="in" name="active">${opts([['true', 'Active'], ['false', 'Disabled']], String(u.active))}</select></label>` : ''}</div>
    <label class="f"><span>${u ? 'New password (leave empty to keep)' : 'Temporary password (min 8)'}</span><input class="in" name="password" type="text" autocomplete="new-password"></label>
    <p class="small">They will be asked to choose their own password at first sign-in.</p></form>`, async () => {
    const d = formData($('#tf')); if (u) { d.id = u.id; delete d.username; d.active = d.active === 'true'; }
    if (!d.password) delete d.password;
    await api('lz_user_save', { p: d }); closeModal(); toast('Saved'); await loadSettings(); viewTeam();
  }, u ? 'Save' : 'Create login');
}
function changePassword(forced) {
  modal(forced ? 'Choose your own password' : 'Change password', `<form id="cp">${forced ? '<p class="small">You signed in with a temporary password. Please set your own.</p>' : ''}
    <label class="f"><span>Current password</span><input class="in" type="password" name="old" autocomplete="current-password"></label>
    <label class="f"><span>New password (min 8)</span><input class="in" type="password" name="new" autocomplete="new-password"></label></form>`, async () => {
    const d = formData($('#cp')); await api('lz_change_password', { p_old: d.old, p_new: d.new }); closeModal(); toast('Password changed');
  }, 'Save password');
}

/* ---------- modal / drawer ---------- */
function modal(title, body, onOk, okLabel = 'Save') {
  const m = $('#modal');
  m.innerHTML = `<div class="modal-box"><div class="mh"><h4>${esc(title)}</h4><button class="x" data-close>×</button></div><div class="mb">${body}</div>
    <div class="mf"><span class="err" style="margin:0 auto 0 0"></span><button class="btn ghost" data-close>Cancel</button><button class="btn" data-ok>${esc(okLabel)}</button></div></div>`;
  m.hidden = false; const first = $('input:not([type=hidden]):not([disabled]),select,textarea', m); if (first) first.focus();
  const ok = $('[data-ok]', m);
  const run = async () => { ok.disabled = true; $('.mf .err', m).textContent = ''; try { await onOk(); } catch (x) { $('.mf .err', m).textContent = x.message; ok.disabled = false; } };
  ok.onclick = run; $('form', m)?.addEventListener('submit', e => { e.preventDefault(); run(); });
}
function closeModal() { const m = $('#modal'); m.hidden = true; m.innerHTML = ''; }
function drawer(html) { const d = $('#drawer'); d.innerHTML = html; d.hidden = false; }
function closeDrawer() { const d = $('#drawer'); d.hidden = true; d.innerHTML = ''; }
function confirmBox(msg) { return window.confirm(msg); }
document.addEventListener('click', e => {
  if (e.target.closest('[data-close]')) { if (e.target.closest('#modal')) closeModal(); else closeDrawer(); }
  else if (e.target.id === 'modal') closeModal();
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('#modal').hidden) closeModal(); else closeDrawer(); } });

start();
})();
