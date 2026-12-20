/* LIVEEZE studio admin: dashboard, CRM (enquiries → orders → payments), ad spend, website analytics, keywords, live map.
   Data lives in Supabase (lz_* tables) and is reached only through lz_* functions with a session token. */
(() => {
'use strict';
const SUPA = 'https://ojshkwpvkzrkiwannqkk.supabase.co';
const KEY = 'sb_publishable_m8RvHOepsDfqbMQxLDH_NA_qfv6Vc5G';
const DEFAULT_STAGES = ['New', 'No answer', 'Call back later', 'Contacted', 'Hot lead', 'Warm lead', 'Cold lead', 'Follow-up', 'Meeting fixed', 'Site visit', 'Quotation sent', 'Negotiation', 'Converted', 'Not interested', 'Wrong number', 'Lost'];
const CLOSED = ['Converted', 'Lost', 'Not interested', 'Wrong number', 'Junk'];
const stages = () => { const l = (S.settings && S.settings.enq_statuses) || DEFAULT_STAGES; return l.includes('Converted') ? l : [...l, 'Converted']; };
const isClosed = st => CLOSED.includes(st);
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
  CANNOT_DEMOTE_SELF: 'You cannot remove your own admin access.', NOT_FOUND: 'Not found.', ACCOUNT_REQUIRED: 'Choose the account the money went into.'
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
  from: addDays(today(), -29), to: today(), rkey: 'main', ranges: { main: '30', enq: 'all', ord: 'all' }, custom: {},
  enqF: { tab: 'open', source: '', q: '', assigned: '' }, ordF: { status: '', q: '' }, adOff: '',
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
  S.settings = r.settings || {}; S.users = r.users || []; S.accounts = r.accounts || []; S.me = r.me || S.me;
}

/* ---------- shell: left sidebar ---------- */
const SVG = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
const ICONS = {
  dashboard: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  enquiries: '<path d="M4 5h16v11H8l-4 4z"/><path d="M8 9h8M8 12h5"/>',
  orders: '<path d="M6 3h12l1 4H5z"/><path d="M5 7h14v13H5z"/><path d="M9 12h6"/>',
  ads: '<path d="M4 10v4h3l6 4V6L7 10z"/><path d="M17 9a4 4 0 010 6"/>',
  website: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18"/>',
  keywords: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M20 20l-4.8-4.8"/>',
  live: '<path d="M12 21s-7-6.2-7-11a7 7 0 0114 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  team: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0113 0"/><path d="M16 4.5a3.5 3.5 0 010 7M18 14a6 6 0 013.5 6"/>'
};
const NAV = [
  ['Sales', [['dashboard', 'Dashboard'], ['enquiries', 'Enquiries'], ['orders', 'Orders'], ['ads', 'Ad expenses']]],
  ['Website', [['website', 'Visitors'], ['keywords', 'Google keywords'], ['live', 'Live map']]],
  ['Settings', [['team', 'Team & settings']]]
];
const TABS = NAV.flatMap(g => g[1]);
function shell() {
  const groups = NAV.map(([g, items]) => {
    const list = items.filter(([k]) => k !== 'team' || can('admin'));
    return list.length ? `<div class="nav-group"><div class="gl">${g}</div>${list.map(([k, l]) => `<button class="nav-item${S.tab === k ? ' on' : ''}" data-tab="${k}">${SVG(ICONS[k])}<span>${l}</span><span class="count" data-badge="${k}" hidden></span></button>`).join('')}</div>` : '';
  }).join('');
  $('#app').innerHTML = `<div class="layout">
    <aside class="side"><div class="logo"><img src="/assets/logo/wordmark-ivory.png" alt="LIVEEZE"></div>
      <div class="quick-add"><button class="btn" data-a="add">+ Add new</button></div>${groups}
      <div class="install-side" data-install hidden><button class="btn" data-a="install">${SVG('<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>')} Install app on this device</button></div>
      <div class="me"><div class="nm">${esc(S.me.name)}</div><div class="rl">${esc(S.me.role)}</div><button data-a="pw">Change password</button><button data-a="out">Sign out</button></div></aside>
    <div class="scrim" data-a="menu"></div>
    <div class="content"><div class="mtop"><button class="burger" data-a="menu" aria-label="Menu">${SVG('<path d="M4 7h16M4 12h16M4 17h16"/>')}</button><img src="/assets/logo/wordmark-ivory.png" alt="LIVEEZE"><button class="add" data-a="add">+ Enquiry</button></div>
      <div class="install-bar" data-install-bar hidden><img src="/admin/icons/icon-192.png" alt=""><div><b>Add LIVEEZE to your home screen</b><span>Opens like an app, full screen.</span></div><button class="btn sm" data-a="install">Add</button><button class="x" data-a="dismiss" aria-label="Not now">×</button></div>
      <main id="view"></main></div>
    <nav class="tabbar">${[['dashboard', 'Home'], ['enquiries', 'Enquiries'], ['add', ''], ['orders', 'Orders'], ['more', 'More']].map(([k, l]) => k === 'add'
      ? `<button class="tb-add" data-a="add" aria-label="Add enquiry or order">${SVG('<path d="M12 5v14M5 12h14"/>')}</button>`
      : `<button class="tb${S.tab === k ? ' on' : ''}" ${k === 'more' ? 'data-a="menu"' : `data-tab="${k}"`}>${SVG(k === 'more' ? '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>' : ICONS[k])}<span>${l}</span>${k === 'enquiries' ? '<i class="tb-count" data-badge2 hidden></i>' : ''}</button>`).join('')}</nav></div>`;
  $$('.side, .mtop, .scrim, .tabbar, .install-bar').forEach(el => el.addEventListener('click', e => {
    const t = e.target.closest('[data-tab]'); if (t) { document.body.classList.remove('nav-open'); return go(t.dataset.tab); }
    const a = e.target.closest('[data-a]'); if (!a) return;
    const k = a.dataset.a;
    if (k === 'out') logout(); else if (k === 'pw') changePassword(); else if (k === 'add') { document.body.classList.remove('nav-open'); addChooser(); }
    else if (k === 'menu') document.body.classList.toggle('nav-open');
    else if (k === 'install') { document.body.classList.remove('nav-open'); installApp(); }
    else if (k === 'dismiss') { try { localStorage.setItem('lz_install_dismissed', Date.now()); } catch (_) {} $('[data-install-bar]').hidden = true; }
  }));
  refreshInstall();
  const h = location.hash.slice(1); if (TABS.some(t => t[0] === h)) S.tab = h;
  go(S.tab);
  if (h === 'add') setTimeout(() => addChooser(), 300);
}
const RKEY = { enquiries: 'enq', orders: 'ord' };
const PRESETS = [['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 3 months'], ['month', 'This month'], ['365', 'Last 12 months'], ['all', 'All time'], ['custom', 'Choose dates…']];
function applyRange() {
  const p = S.ranges[S.rkey]; S.to = today();
  if (p === 'custom') { S.from = S.custom.from; S.to = S.custom.to; }
  else if (p === 'all') S.from = '2024-01-01';
  else if (p === 'month') S.from = S.to.slice(0, 8) + '01';
  else S.from = addDays(S.to, -(+p - 1));
}
function go(tab) {
  S.tab = tab; history.replaceState(null, '', '#' + tab);
  $$('.nav-item, .tb').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  clearInterval(S.liveTimer); if (S.map) { S.map.remove(); S.map = null; }
  S.rkey = RKEY[tab] || 'main'; applyRange();
  const v = $('#view'); v.innerHTML = '<div class="empty">Loading…</div>'; window.scrollTo(0, 0);
  ({ dashboard: viewDashboard, enquiries: viewEnquiries, orders: viewOrders, ads: viewAds, website: viewWebsite, keywords: viewKeywords, live: viewLive, team: viewTeam })[tab]()
    .catch(x => { v.innerHTML = `<div class="note">${esc(x.message)}</div>`; });
  badges();
}
function rangeBar(title, extra = '') {
  const p = S.ranges[S.rkey];
  return `<div class="bar"><h2>${title}</h2><div class="range"><select data-r="p" aria-label="Period">${opts(PRESETS, p)}</select>
    ${p === 'custom' ? `<input type="date" data-r="from" value="${S.from}"><span class="small">to</span><input type="date" data-r="to" value="${S.to}">` : ''}</div>${extra}</div>`;
}
function wireRange(reload) {
  const sel = $('[data-r="p"]'); if (sel) sel.onchange = () => { if (sel.value === 'custom') S.custom = { from: S.from, to: S.to }; S.ranges[S.rkey] = sel.value; applyRange(); reload(); };
  $$('input[data-r]').forEach(i => i.onchange = () => { if (!i.value) return; S.custom[i.dataset.r] = i.value; applyRange(); reload(); });
}
async function badges() {
  try {
    const d = await api('lz_enquiries_list', { p_f: { due: true, from: '2000-01-01' } });
    const b = $('[data-badge="enquiries"]'); if (b) { b.textContent = d.length; b.hidden = !d.length; }
    const b2 = $('[data-badge2]'); if (b2) { b2.textContent = d.length; b2.hidden = !d.length; }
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
  const [o, due, recent, accs] = await Promise.all([
    api('lz_overview', { p_from: S.from, p_to: S.to }),
    
    api('lz_enquiries_list', { p_f: { due: true, from: '2000-01-01' } }),
    api('lz_enquiries_list', { p_f: { from: S.from, to: S.to } }),
    api('lz_accounts_summary', { p_from: S.from, p_to: S.to })
  ]);
  const W = o.web || {}, C = o.crm || {}, SL = o.sales || {}, A = o.ads || {}; S.settings.aed_to_inr = o.rate;
  const spend = num(A.spend_inr) + num(A.spend_aed) * rate();
  const rev = num(SL.value_inr) + num(SL.value_aed) * rate();
  const coll = num(SL.collected_inr) + num(SL.collected_aed) * rate();
  const out = num(SL.outstanding_inr) + num(SL.outstanding_aed) * rate();
  const both = (i, a) => [num(i) ? money(i) : '', num(a) ? money(a, 'AED') : ''].filter(Boolean).join(' + ');
  const tile = (k, v, s = '', cls = '', go = '') => `<div class="tile ${cls}${go ? ' link' : ''}"${go ? ` data-go="${go}"` : ''}><div class="k">${k}</div><div class="v">${v}</div><div class="s">${s}</div></div>`;
  const td = today();
  const row = e => `<div class="list-row" data-id="${esc(e.id)}"><div class="grow"><b>${esc(e.name)}</b><div class="small">${esc(e.phone || e.email || '')}${e.service ? ' · ' + esc(e.service) : ''}</div></div>
    ${e.next_follow_up ? `<span class="small nowrap ${e.next_follow_up < td ? 'over' : 'due'}">${e.next_follow_up < td ? 'Overdue · ' : ''}${dshort(e.next_follow_up)}</span>` : `<span class="small nowrap">${dt(e.created_at)}</span>`}${pill(e.status)}</div>`;
  $('#view').innerHTML = rangeBar('Dashboard') + `
    <div class="tiles">
      ${tile('New enquiries', fmtN(C.enquiries), `${fmtN(C.open)} still open`, '', 'enquiries')}
      ${tile('Follow-ups due', fmtN(due.length), due.length ? 'Need a call or message today' : 'All caught up', '', 'enquiries:due')}
      ${tile('Orders', fmtN(SL.orders), C.enquiries ? pct(SL.orders, C.enquiries) + ' of enquiries' : '', 'dark', 'orders')}
      ${tile('Sales value', money(rev), both(SL.value_inr, SL.value_aed))}
      ${tile('Collected', money(coll), both(SL.collected_inr, SL.collected_aed))}
      ${tile('Pending payments', money(out), 'Still to collect on all orders', '', 'orders:pending')}
      ${tile('Ad expenses', money(spend), '', '', 'ads')}
      ${tile('Cost per enquiry', C.enquiries && spend ? money(spend / C.enquiries) : '—', SL.orders && spend ? money(spend / SL.orders) + ' per order' : '')}
    </div>
    <div class="grid2">
      <div class="card"><h3>Follow-ups due<span class="r">${due.length}</span></h3>${due.length ? due.slice(0, 8).map(row).join('') : '<div class="empty">No follow-ups due. Nice.</div>'}</div>
      <div class="card"><h3>Latest enquiries<span class="r"><a href="#enquiries" data-go="enquiries">See all</a></span></h3>${recent.length ? recent.slice(0, 8).map(row).join('') : '<div class="empty">No enquiries in this period yet.</div>'}</div>
    </div>
    <div class="card"><h3>Money received by account<span class="r">this period</span></h3>${table(['Account', 'Payments#', 'Received#'], (accs || []).filter(a => a.n || a.active).map(a => `<tr><td><b>${esc(a.name)}</b></td><td class="n">${a.n}</td><td class="n">${[num(a.period_inr) ? money(a.period_inr) : '', num(a.period_aed) ? money(a.period_aed, 'AED') : ''].filter(Boolean).join(' + ') || '—'}</td></tr>`), 'No accounts set up yet.')}</div>
    <div class="card"><h3>Visitors and enquiries per day<span class="r">${fmtN(W.visitors)} visitors · ${fmtN(W.whatsapp)} WhatsApp clicks · ${fmtN(W.forms)} website forms</span></h3><div class="pad">${dailyChart(o.daily || [])}</div></div>
    <div class="grid3">
      <div class="card"><h3>Where enquiries came from</h3>${table(['Source', 'Enquiries#', 'Orders#'], (C.by_source || []).map(r => `<tr><td>${esc(r.source)}</td><td class="n">${r.n}</td><td class="n">${r.conv}</td></tr>`))}</div>
      <div class="card"><h3>Sales by service</h3>${table(['Service', 'Orders#', 'Value#'], (SL.by_service || []).map(r => `<tr><td>${esc(r.service)}</td><td class="n">${r.n}</td><td class="n">${money(r.value_inr)}</td></tr>`))}</div>
      <div class="card"><h3>Ad expenses by platform</h3>${table(['Platform', 'Spent#', 'Leads#'], (A.by_platform || []).map(r => `<tr><td>${esc(r.platform)}</td><td class="n">${money(r.spend_inr)}</td><td class="n">${fmtN(r.leads)}</td></tr>`))}</div>
    </div>
    <p class="small">AED amounts are added to ₹ totals at 1 AED = ₹${rate()} (change it in Team & settings).</p>`;
  wireRange(viewDashboard);
  $$('[data-go]').forEach(el => el.onclick = ev => { ev.preventDefault(); const [t, f] = el.dataset.go.split(':'); if (t === 'enquiries') S.enqF.tab = f === 'due' ? 'due' : 'open'; if (t === 'orders') S.ordF.tab = f || 'all'; go(t); });
  $$('.list-row[data-id]').forEach(r => r.onclick = () => openEnquiry(r.dataset.id));
}

/* ================= ENQUIRIES ================= */
const ENQ_TABS = [['open', 'Open'], ['New', 'New'], ['Hot lead', 'Hot leads'], ['due', 'Follow-up due'], ['No answer', 'No answer'], ['Converted', 'Converted'], ['closed', 'Closed / lost'], ['all', 'All']];
async function viewEnquiries() {
  const F = S.enqF;
  const all = await api('lz_enquiries_list', { p_f: { from: S.from, to: S.to } });
  const td = today();
  const isDue = e => e.next_follow_up && e.next_follow_up <= td && !isClosed(e.status);
  const inTab = (e, t) => t === 'all' ? true : t === 'open' ? !isClosed(e.status) : t === 'due' ? isDue(e) : t === 'closed' ? isClosed(e.status) && e.status !== 'Converted' : e.status === t;
  const q = F.q.toLowerCase();
  const rows = all.filter(e => inTab(e, F.tab) && (!F.source || e.source === F.source) && (!F.assigned || e.assigned_to === F.assigned) &&
    (!q || [e.id, e.name, e.phone, e.email, e.city, e.service, e.message].join(' ').toLowerCase().includes(q)));
  $('#view').innerHTML = rangeBar('Enquiries', `<button class="btn" data-a="new">+ Add enquiry</button>`) + `
    <div class="stabs">${ENQ_TABS.map(([k, l]) => `<button data-t="${k}"${F.tab === k ? ' class="on"' : ''}>${l}<span class="c">${all.filter(e => inTab(e, k)).length}</span></button>`).join('')}</div>
    <div class="filters">
      <input class="in q" placeholder="Search by name, phone, email or city" value="${esc(F.q)}" data-f="q">
      <select class="in" data-f="source">${opts(S.settings.sources || [], F.source, 'Any source')}</select>
      <select class="in" data-f="assigned">${opts(S.users.map(u => [u.id, u.name]), F.assigned, 'Anyone')}</select>
    </div>
    <div class="card">${table(['Name', 'Service', 'Source', 'Status', 'Follow-up', 'Received'], rows.map(e => {
      const due = isDue(e) ? (e.next_follow_up < td ? 'over' : 'due') : '';
      return `<tr class="click" data-id="${esc(e.id)}"><td><b>${esc(e.name)}</b><div class="small">${esc(e.phone || e.email || '')}${e.city ? ' · ' + esc(e.city) : ''}</div></td>
        <td>${esc(e.service || e.project_type || '—')}</td><td>${esc(e.source)}</td><td>${pill(e.status)}</td>
        <td class="nowrap ${due}">${e.next_follow_up && !isClosed(e.status) ? (e.next_follow_up < td ? 'Overdue · ' : '') + dshort(e.next_follow_up) : '<span class="small">—</span>'}</td>
        <td class="nowrap small">${dt(e.created_at)}</td></tr>`;
    }), all.length ? 'Nothing in this list.' : 'No enquiries yet. Click “+ Add enquiry” to add the first one.')}</div>`;
  wireRange(viewEnquiries);
  $('[data-a="new"]').onclick = () => enquiryForm();
  $$('[data-t]').forEach(b => b.onclick = () => { F.tab = b.dataset.t; viewEnquiries(); });
  let t; $('[data-f="q"]').oninput = e => { clearTimeout(t); t = setTimeout(() => { F.q = e.target.value; viewEnquiries().then(() => { const i = $('[data-f="q"]'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }); }, 300); };
  ['source', 'assigned'].forEach(k => $(`[data-f="${k}"]`).onchange = e => { F[k] = e.target.value; viewEnquiries(); });
  $$('tr[data-id]').forEach(r => r.onclick = () => openEnquiry(r.dataset.id));
}
function enquiryFields(e = {}) {
  const sv = S.settings.services || [], src = S.settings.sources || [], edit = !!e.id;
  const more = `
      <div class="row"><label class="f"><span>Email</span><input class="in" name="email" type="email" value="${esc(e.email)}"></label>
        <label class="f"><span>City</span><input class="in" name="city" value="${esc(e.city)}"></label></div>
      <div class="row"><label class="f"><span>Country</span><input class="in" name="country" value="${esc(e.country)}" list="lz-countries"></label>
        <label class="f"><span>Project type</span><select class="in" name="project_type">${opts(['Villa', 'Apartment', 'House', 'Commercial', 'Office', 'Hospitality', 'Landscape'], e.project_type, '—')}</select></label></div>
      <datalist id="lz-countries"><option>India</option><option>UAE</option><option>Saudi Arabia</option><option>Qatar</option><option>Oman</option><option>Kuwait</option><option>Bahrain</option></datalist>
      <div class="row"><label class="f"><span>Budget</span><input class="in" name="budget" value="${esc(e.budget)}" placeholder="e.g. ₹5–8 lakh"></label>
        <label class="f"><span>Campaign / ad name</span><input class="in" name="campaign" value="${esc(e.campaign)}"></label></div>
      <div class="row"><label class="f"><span>Handled by</span><select class="in" name="assigned_to">${opts(S.users.filter(u => u.active).map(u => [u.id, u.name]), e.assigned_to || S.me.id)}</select></label>
        ${edit ? `<label class="f"><span>Status</span><select class="in" name="status">${opts(stages().filter(s => s !== 'Converted' || e.status === 'Converted'), e.status)}</select></label>`
               : `<label class="f"><span>Received on <em>(if not today)</em></span><input class="in" type="date" name="created_at"></label>`}</div>`;
  return `
    <div class="row"><label class="f"><span>Client name *</span><input class="in" name="name" required value="${esc(e.name)}" placeholder="Full name"></label>
      <label class="f"><span>Phone / WhatsApp</span><input class="in" name="phone" inputmode="tel" value="${esc(e.phone)}" placeholder="+91 or +971 …"></label></div>
    <label class="f"><span>What do they need?</span></label>
    <div class="chips" style="margin:-8px 0 14px">${sv.map(s => `<label><input type="radio" name="service" value="${esc(s)}"${e.service === s ? ' checked' : ''}><span>${esc(s)}</span></label>`).join('')}</div>
    ${edit ? '' : `<label class="f"><span>Lead type</span></label><div class="chips" style="margin:-8px 0 14px">${['New', 'Hot lead', 'Warm lead', 'Cold lead', 'No answer', 'Call back later'].filter(x => stages().includes(x)).map((x, i) => `<label><input type="radio" name="status" value="${esc(x)}"${i === 0 ? ' checked' : ''}><span>${esc(x)}</span></label>`).join('')}</div>`}
    <div class="row"><label class="f"><span>Where did they come from?</span><select class="in" name="source">${opts(src, e.source || 'WhatsApp')}</select></label>
      <label class="f"><span>Next follow-up</span><input class="in" type="date" name="next_follow_up" value="${esc(edit ? (e.next_follow_up || '') : addDays(today(), 1))}"></label></div>
    <label class="f"><span>Notes</span><textarea class="in" name="message" placeholder="Requirement, size, location, anything they said">${esc(e.message)}</textarea></label>
    ${edit && e.status === 'Lost' ? `<label class="f"><span>Why was it lost?</span><input class="in" name="lost_reason" value="${esc(e.lost_reason)}"></label>` : ''}
    <details class="more"${edit ? ' open' : ''}><summary>More details (optional)</summary>${more}</details>`;
}
function enquiryForm(e) {
  modal(e ? 'Edit enquiry' : 'Add enquiry', `<form id="ef">${enquiryFields(e || {})}</form>`, async () => {
    const d = formData($('#ef')); if (!d.name) throw new Error('Please enter the client name.');
    if (!d.service) d.service = '';
    if (e) d.id = e.id; if (d.created_at) d.created_at = new Date(d.created_at + 'T12:00:00+04:00').toISOString(); else delete d.created_at;
    const r = await api('lz_enquiry_save', { p: d }); toast(e ? 'Saved' : 'Enquiry added');
    closeModal(); if (['enquiries', 'dashboard'].includes(S.tab)) go(S.tab); else badges(); openEnquiry(r.id);
  }, e ? 'Save changes' : 'Add enquiry');
}
async function openEnquiry(id) {
  drawer('<div class="empty">Loading…</div>');
  const r = await api('lz_enquiry_get', { p_id: id }), e = r.enquiry, wa = waLink(e.phone);
  const m = e.meta || {}, closed = !!e.order_id;
  drawer(`<div class="dh"><div><div class="small">${esc(e.id)} · ${esc(e.source)} · ${dt(e.created_at)}</div><h4>${esc(e.name)}</h4></div><button class="x" data-close aria-label="Close">×</button></div>
    <div class="db">
      <div class="quick">${wa ? `<a class="btn sm forest" href="${wa}" target="_blank" rel="noopener">WhatsApp</a>` : ''}${e.phone ? `<a class="btn sm ghost" href="tel:${esc(e.phone)}">Call</a>` : ''}${e.email ? `<a class="btn sm ghost" href="mailto:${esc(e.email)}">Email</a>` : ''}
        ${!closed && can('admin', 'sales') ? `<button class="btn sm" data-a="convert">Convert to order</button>` : ''}
        ${closed ? `<button class="btn sm" data-order="${esc(e.order_id)}">Open order ${esc(e.order_id)}</button>` : ''}</div>
      <div class="sec"><h5>Stage ${pill(e.status)}</h5>${closed ? '<div class="small">Converted to an order.</div>' : `<div class="chips stage-chips">${stages().filter(x => x !== 'Converted').map(x => `<label><input type="radio" name="stage" value="${esc(x)}"${x === e.status ? ' checked' : ''}><span>${esc(x)}</span></label>`).join('')}</div>`}</div>
      <div class="sec"><h5>Next follow-up</h5><div class="quick" style="margin-bottom:10px">${[['Tomorrow', 1], ['In 3 days', 3], ['Next week', 7], ['In 2 weeks', 14]].map(([l, n]) => `<button class="btn sm ghost" data-fu="${addDays(today(), n)}">${l}</button>`).join('')}</div>
        <div style="max-width:260px"><input class="in" type="date" data-s="next" value="${esc(e.next_follow_up || '')}"></div></div>
      <div class="sec"><h5>Add an update</h5><form id="uf">
        <div class="chips" style="margin-bottom:10px">${UPDATE_KINDS.map(([k, l], i) => `<label><input type="radio" name="kind" value="${k}"${i === 0 ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div>
        <label class="f"><textarea class="in" name="text" placeholder="What happened? e.g. Called, sending the quote tomorrow"></textarea></label>
        <button class="btn" type="submit">Save update</button><span class="err" style="margin-left:10px"></span></form></div>
      <div class="sec"><h5>Details<span class="r"><button class="btn link" data-a="edit">Edit</button></span></h5><dl class="kv">
        <dt>Phone</dt><dd>${esc(e.phone || '—')}</dd><dt>Email</dt><dd>${esc(e.email || '—')}</dd><dt>Location</dt><dd>${esc([e.city, e.country].filter(Boolean).join(', ') || '—')}</dd>
        <dt>Needs</dt><dd>${esc(e.service || '—')}${e.project_type ? ' · ' + esc(e.project_type) : ''}</dd><dt>Budget</dt><dd>${esc(e.budget || '—')}</dd>
        <dt>Came from</dt><dd>${esc(e.source)}${e.campaign ? ' · ' + esc(e.campaign) : ''}${m.term ? ` · searched “${esc(m.term)}”` : ''}</dd>
        <dt>Handled by</dt><dd>${esc(e.assigned_name || '—')}</dd>${e.lost_reason ? `<dt>Lost because</dt><dd>${esc(e.lost_reason)}</dd>` : ''}
        <dt>Notes</dt><dd style="white-space:pre-wrap">${esc(e.message || '—')}</dd></dl></div>
      <div class="sec"><h5>History</h5><ul class="tl">${(r.log || []).map(l => `<li class="${l.kind === 'status' ? 'status' : ''}"><div class="m">${dt(l.at)} · ${esc(l.by || 'System')}${l.kind !== 'status' && l.kind !== 'system' ? ' · ' + esc((UPDATE_KINDS.find(k => k[0] === l.kind) || [, l.kind])[1]) : ''}</div><div style="white-space:pre-wrap">${esc(l.text || '')}</div></li>`).join('')}</ul></div>
      ${r.journey ? `<div class="sec"><h5>Pages they viewed on the website</h5>${table(['Time', 'Page'], r.journey.filter(j => j.ev === 'page_view').map(j => `<tr><td class="small nowrap">${dt(j.at)}</td><td>${esc(j.path || '')}</td></tr>`))}</div>` : ''}
      ${can('admin') && !closed ? `<button class="btn link" data-a="del">Delete this enquiry</button>` : ''}
    </div>`);
  const D = $('#drawer'), refresh = () => { openEnquiry(e.id); if (['enquiries', 'dashboard'].includes(S.tab)) go(S.tab); else badges(); };
  $('[data-a="edit"]', D).onclick = () => enquiryForm(e);
  const cv = $('[data-a="convert"]', D); if (cv) cv.onclick = () => convertForm(e);
  const del = $('[data-a="del"]', D); if (del) del.onclick = async () => { if (!confirmBox('Delete this enquiry and its history?')) return; await api('lz_enquiry_delete', { p_id: e.id }); closeDrawer(); toast('Deleted'); go(S.tab); };
  const ol = $('[data-order]', D); if (ol) ol.onclick = () => openOrder(ol.dataset.order);
  const setNext = async (v, quiet) => { await api('lz_enquiry_save', { p: { id: e.id, next_follow_up: v } }); if (!quiet) toast(v ? 'Follow-up set for ' + dshort(v) : 'Follow-up cleared'); };
  $$('input[name="stage"]', D).forEach(r => r.onchange = async () => {
    const v = r.value;
    try {
      if (['Lost', 'Not interested', 'Wrong number'].includes(v)) { const why = v === 'Wrong number' ? '' : (window.prompt('Reason (optional)') || ''); await api('lz_enquiry_save', { p: { id: e.id, status: v, lost_reason: why, next_follow_up: '' } }); }
      else await api('lz_enquiry_update', { p_id: e.id, p_kind: 'note', p_text: '', p_status: v, p_next: null });
      let msg = 'Stage: ' + v;
      if (['No answer', 'Call back later'].includes(v) && !(e.next_follow_up && e.next_follow_up > today())) { await setNext(addDays(today(), 1), true); msg += ' · follow-up tomorrow'; }
      toast(msg); refresh();
    } catch (x) { toast(x.message); }
  });
  $$('[data-fu]', D).forEach(b => b.onclick = async () => { await setNext(b.dataset.fu); refresh(); });
  $('[data-s="next"]', D).onchange = async ev => { await setNext(ev.target.value); refresh(); };
  $('#uf').onsubmit = async ev => {
    ev.preventDefault(); const d = formData($('#uf')); if (!d.text) { $('#uf .err').textContent = 'Write what happened first.'; return; }
    try { await api('lz_enquiry_update', { p_id: e.id, p_kind: d.kind, p_text: d.text, p_status: null, p_next: null }); toast('Update saved'); refresh(); }
    catch (x) { $('#uf .err').textContent = x.message; }
  };
}
function servicesChips(sel = []) {
  return `<div class="chips">${(S.settings.services || []).map(s => `<label><input type="checkbox" data-multi="1" name="services" value="${esc(s)}"${sel.includes(s) ? ' checked' : ''}><span>${esc(s)}</span></label>`).join('')}</div>`;
}
const accounts = () => (S.accounts || []).filter(a => a.active);
const accFor = cur => (accounts().find(a => a.currency === cur) || accounts()[0] || {}).id || '';
const payState = o => num(o.net) > 0 && num(o.balance) <= 0 ? ['Fully paid', 'st-Completed'] : num(o.paid) > 0 ? ['Part paid', 'st-Negotiation'] : ['Not paid', 'st-New'];
const payPill = o => { const [t, c] = payState(o); return `<span class="pill ${c}">${t}</span>`; };
const accountField = (cur, name = 'account_id') => accounts().length
  ? `<select class="in" name="${name}">${opts(accounts().map(a => [a.id, `${a.name} (${a.currency})`]), accFor(cur))}</select>`
  : `<div class="small">No accounts yet. An admin can add them in Team & settings.</div>`;

/* one simple form for a new order (from an enquiry or on its own) */
function newOrderForm(e) {
  const cur0 = e && (e.country || '').match(/uae|emirates|dubai/i) ? 'AED' : 'INR';
  modal(e ? 'Convert to order' : 'Add order', `<form id="nof">
    <div class="row"><label class="f"><span>Client name *</span><input class="in" name="client_name" value="${esc(e ? e.name : '')}" required></label>
      <label class="f"><span>Phone / WhatsApp</span><input class="in" name="phone" value="${esc(e ? e.phone : '')}"${e ? ' disabled' : ''}></label></div>
    <label class="f"><span>Services</span></label><div style="margin:-8px 0 14px">${servicesChips(e && e.service ? [e.service] : [])}</div>
    <label class="f"><span>Total project price *</span><div style="display:flex;gap:8px"><div style="width:110px;flex:none"><select class="in" name="currency">${opts(['INR', 'AED'], cur0)}</select></div><input class="in" name="amount" inputmode="decimal" placeholder="e.g. 50000" required></div></label>
    <label class="f"><span>Payment received</span></label>
    <div class="chips" style="margin:-8px 0 14px">${[['none', 'Not yet'], ['part', 'Part payment'], ['full', 'Full payment']].map(([v, l], i) => `<label><input type="radio" name="pay" value="${v}"${i === 0 ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div>
    <div id="paybox" hidden><div class="row3"><label class="f"><span>Amount received</span><input class="in" name="advance" inputmode="decimal"></label>
      <label class="f"><span>Into account</span>${accountField(cur0)}</label>
      <label class="f"><span>Date received</span><input class="in" type="date" name="pay_date" value="${today()}" required></label></div></div>
    <details class="more"><summary>More details (optional)</summary>
      <div class="row"><label class="f"><span>Delivery date</span><input class="in" type="date" name="due_date"></label>
        <label class="f"><span>Order date</span><input class="in" type="date" name="order_date" value="${today()}" required></label></div>
      <label class="f"><span>Notes</span><textarea class="in" name="notes" placeholder="Scope, number of views, anything agreed"></textarea></label></details></form>`, async () => {
    const f = $('#nof'), d = formData(f);
    if (!d.client_name) throw new Error('Please enter the client name.');
    if (!num(d.amount)) throw new Error('Please enter the total project price.');
    if (d.pay !== 'none') { if (!num(d.advance)) throw new Error('Enter the amount received.'); if (!d.account_id) throw new Error('Choose the account the money went into.'); }
    if (d.pay === 'none') d.advance = '0';
    let id;
    if (e) {
      id = (await api('lz_enquiry_convert', { p_id: e.id, p: { client_name: d.client_name, services: d.services, currency: d.currency, amount: d.amount, discount: 0,
        advance: d.advance, account_id: d.account_id, order_date: d.order_date, due_date: d.due_date, notes: d.notes } })).order_id;
    } else {
      id = (await api('lz_order_save', { p: { client_name: d.client_name, phone: d.phone, services: d.services, currency: d.currency, amount: d.amount, discount: 0,
        order_date: d.order_date, due_date: d.due_date, notes: d.notes, source: 'Manual' } })).id;
      if (num(d.advance) > 0) await api('lz_payment_add', { p_order: id, p: { amount: d.advance, account_id: d.account_id, date: d.pay_date } });
    }
    closeModal(); toast('Order saved'); openOrder(id); if (['enquiries', 'orders', 'dashboard'].includes(S.tab)) go(S.tab);
  }, e ? 'Create order' : 'Add order');
  const f = $('#nof'), box = $('#paybox'), amt = f.elements.amount, adv = f.elements.advance;
  const sync = () => { const p = formData(f).pay; box.hidden = p === 'none'; if (p === 'full') adv.value = amt.value; };
  $$('input[name="pay"]', f).forEach(r => r.onchange = sync); amt.oninput = () => { if (formData(f).pay === 'full') adv.value = amt.value; };
  f.elements.currency.addEventListener('change', () => { const a = f.elements.account_id; if (a && a.tagName === 'SELECT') a.value = accFor(f.elements.currency.value); });
}
const convertForm = e => newOrderForm(e);

/* ================= ORDERS ================= */
const ORD_TABS = [['all', 'All'], ['pending', 'Payment pending'], ['paid', 'Fully paid'], ['active', 'Work in progress'], ['done', 'Completed']];
async function viewOrders() {
  const F = S.ordF; F.tab = F.tab || 'all';
  const all = await api('lz_orders_list', { p_f: { from: S.from, to: S.to } });
  const live = all.filter(o => o.status !== 'Cancelled');
  const inTab = (o, t) => t === 'all' ? true : t === 'pending' ? o.status !== 'Cancelled' && num(o.balance) > 0 : t === 'paid' ? num(o.net) > 0 && num(o.balance) <= 0
    : t === 'active' ? !['Completed', 'Cancelled', 'Delivered'].includes(o.status) : ['Completed', 'Delivered'].includes(o.status);
  const q = (F.q || '').toLowerCase();
  const rows = all.filter(o => inTab(o, F.tab) && (!q || [o.id, o.client_name, o.phone, (o.services || []).join(' ')].join(' ').toLowerCase().includes(q)));
  const sum = k => { const i = live.filter(o => o.currency === 'INR').reduce((a, o) => a + num(o[k]), 0), a = live.filter(o => o.currency === 'AED').reduce((s, o) => s + num(o[k]), 0); return [i ? money(i) : '', a ? money(a, 'AED') : ''].filter(Boolean).join(' + ') || '₹0'; };
  $('#view').innerHTML = rangeBar('Orders', can('admin', 'sales') ? `<button class="btn" data-a="new">+ Add order</button>` : '') + `
    <div class="tiles"><div class="tile"><div class="k">Total project value</div><div class="v">${sum('net')}</div><div class="s">${live.length} orders</div></div>
      <div class="tile"><div class="k">Collected</div><div class="v">${sum('paid')}</div></div>
      <div class="tile dark"><div class="k">Pending</div><div class="v">${sum('balance')}</div><div class="s">${live.filter(o => num(o.balance) > 0).length} orders still owe money</div></div></div>
    <div class="stabs">${ORD_TABS.map(([k, l]) => `<button data-t="${k}"${F.tab === k ? ' class="on"' : ''}>${l}<span class="c">${all.filter(o => inTab(o, k)).length}</span></button>`).join('')}</div>
    <div class="filters"><input class="in q" placeholder="Search client, phone or service" value="${esc(F.q || '')}" data-f="q"></div>
    <div class="card">${table(['Client', 'Total#', 'Collected#', 'Pending#', 'Payment', 'Work', 'Date'], rows.map(o => `<tr class="click" data-id="${esc(o.id)}">
      <td><b>${esc(o.client_name)}</b><div class="small">${esc((o.services || []).join(', ') || o.id)}</div></td>
      <td class="n">${money(o.net, o.currency)}</td><td class="n">${money(o.paid, o.currency)}</td><td class="n"><b>${num(o.balance) > 0 ? money(o.balance, o.currency) : '—'}</b></td>
      <td>${payPill(o)}</td><td>${pill(o.status)}</td><td class="nowrap small">${dshort(o.order_date)}</td></tr>`), all.length ? 'Nothing in this list.' : 'No orders yet. Convert an enquiry or click “+ Add order”.')}</div>`;
  wireRange(viewOrders);
  const nb = $('[data-a="new"]'); if (nb) nb.onclick = () => newOrderForm();
  $$('[data-t]').forEach(b => b.onclick = () => { F.tab = b.dataset.t; viewOrders(); });
  let t; $('[data-f="q"]').oninput = e => { clearTimeout(t); t = setTimeout(() => { F.q = e.target.value; viewOrders().then(() => { const i = $('[data-f="q"]'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }); }, 300); };
  $$('tr[data-id]').forEach(r => r.onclick = () => openOrder(r.dataset.id));
}
function orderForm(o) {
  modal('Edit order', `<form id="of">
      <div class="row"><label class="f"><span>Client name *</span><input class="in" name="client_name" value="${esc(o.client_name)}" required></label>
        <label class="f"><span>Phone / WhatsApp</span><input class="in" name="phone" value="${esc(o.phone)}"></label></div>
      <label class="f"><span>Services</span></label><div style="margin:-8px 0 14px">${servicesChips(o.services || [])}</div>
      <label class="f"><span>Total project price</span><div style="display:flex;gap:8px"><div style="width:110px;flex:none"><select class="in" name="currency">${opts(['INR', 'AED'], o.currency)}</select></div><input class="in" name="amount" inputmode="decimal" value="${esc(num(o.amount) - num(o.discount))}"></div></label>
      <div class="row"><label class="f"><span>Delivery date</span><input class="in" type="date" name="due_date" value="${esc(o.due_date || '')}"></label>
        <label class="f"><span>Order date</span><input class="in" type="date" name="order_date" value="${esc(o.order_date)}" required></label></div>
      <label class="f"><span>Notes</span><textarea class="in" name="notes">${esc(o.notes)}</textarea></label></form>`, async () => {
    const d = formData($('#of')); if (!d.client_name) throw new Error('Client name is required.');
    d.id = o.id; d.discount = 0;
    await api('lz_order_save', { p: d }); closeModal(); toast('Saved'); openOrder(o.id); if (['orders', 'dashboard'].includes(S.tab)) go(S.tab);
  }, 'Save changes');
}
async function openOrder(id) {
  drawer('<div class="empty">Loading…</div>');
  const r = await api('lz_order_get', { p_id: id }), o = r.order, wa = waLink(o.phone), edit = can('admin', 'sales');
  drawer(`<div class="dh"><div><div class="small">${esc(o.id)} · ${dshort(o.order_date)}${o.enquiry_id ? ` · <a href="#" data-enq="${esc(o.enquiry_id)}">enquiry</a>` : ''}</div><h4>${esc(o.client_name)}</h4></div><button class="x" data-close aria-label="Close">×</button></div>
    <div class="db">
      ${wa ? `<div class="quick"><a class="btn sm forest" href="${wa}" target="_blank" rel="noopener">WhatsApp</a>${o.phone ? `<a class="btn sm ghost" href="tel:${esc(o.phone)}">Call</a>` : ''}</div>` : ''}
      <div class="sec"><h5>Payment ${payPill(o)}</h5><div class="tiles" style="margin:0;grid-template-columns:repeat(3,1fr)">
        <div class="tile"><div class="k">Total price</div><div class="money">${money(o.net, o.currency)}</div></div>
        <div class="tile"><div class="k">Collected</div><div class="money">${money(o.paid, o.currency)}</div></div>
        <div class="tile dark"><div class="k">Pending</div><div class="money">${money(Math.max(0, num(o.balance)), o.currency)}</div></div></div></div>
      ${edit && num(o.balance) > 0 && o.status !== 'Cancelled' ? `<div class="sec"><h5>Add a payment</h5><form id="pf"><div class="row3">
          <label class="f"><span>Amount (${esc(o.currency)})</span><input class="in" name="amount" inputmode="decimal" value="${num(o.balance)}"></label>
          <label class="f"><span>Into account</span>${accountField(o.currency)}</label>
          <label class="f"><span>Date</span><input class="in" type="date" name="date" value="${today()}" required></label></div>
          <button class="btn" type="submit">Save payment</button><span class="err" style="margin-left:10px"></span></form></div>` : ''}
      <div class="sec"><h5>Payments received</h5>${(r.payments || []).length ? `<div class="tw"><table><tbody>${r.payments.map(p => `<tr><td class="small nowrap">${dshort(p.date)}</td><td class="n"><b>${money(p.amount, p.currency)}</b></td><td>${esc(p.account || 'No account')}</td><td>${can('admin') ? `<button class="btn link" data-pdel="${p.id}">Remove</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="small">No payments yet.</div>'}</div>
      <div class="sec"><h5>Work status</h5>${edit ? `<select class="in" data-s="status">${opts(ORD_STATUSES, o.status)}</select>` : pill(o.status)}</div>
      <div class="sec"><h5>Details${edit ? '<span class="r"><button class="btn link" data-a="edit">Edit</button></span>' : ''}</h5><dl class="kv">
        <dt>Services</dt><dd>${esc((o.services || []).join(', ') || '—')}</dd><dt>Phone</dt><dd>${esc(o.phone || '—')}</dd>
        <dt>Delivery date</dt><dd>${o.due_date ? dshort(o.due_date) : '—'}</dd><dt>Notes</dt><dd style="white-space:pre-wrap">${esc(o.notes || '—')}</dd></dl></div>
      <div class="sec"><h5>History</h5><ul class="tl">${(r.log || []).map(l => `<li><div class="m">${dt(l.at)} · ${esc(l.by || 'System')}</div>${esc(l.text)}</li>`).join('')}</ul></div>
      ${can('admin') ? `<button class="btn link" data-a="del">Delete this order</button>` : ''}
    </div>`);
  const D = $('#drawer'), reload = () => { openOrder(o.id); if (['orders', 'dashboard'].includes(S.tab)) go(S.tab); };
  const ed = $('[data-a="edit"]', D); if (ed) ed.onclick = () => orderForm(o);
  const del = $('[data-a="del"]', D); if (del) del.onclick = async () => { if (!confirmBox('Delete this order and its payments? The enquiry goes back to Negotiation.')) return; await api('lz_order_delete', { p_id: o.id }); closeDrawer(); toast('Order deleted'); go(S.tab); };
  const en = $('[data-enq]', D); if (en) en.onclick = ev => { ev.preventDefault(); openEnquiry(en.dataset.enq); };
  const st = $('[data-s="status"]', D); if (st) st.onchange = async () => { await api('lz_order_save', { p: { id: o.id, status: st.value } }); toast('Work status: ' + st.value); reload(); };
  const pf = $('#pf'); if (pf) pf.onsubmit = async ev => { ev.preventDefault(); const d = formData(pf); try { if (!d.account_id) throw new Error('Choose the account.'); await api('lz_payment_add', { p_order: o.id, p: d }); toast('Payment saved'); reload(); } catch (x) { $('.err', pf).textContent = x.message; } };
  $$('[data-pdel]', D).forEach(b => b.onclick = async () => { if (!confirmBox('Remove this payment?')) return; await api('lz_payment_delete', { p_payment: +b.dataset.pdel }); toast('Payment removed'); reload(); });
}

/* ================= AD SPEND ================= */
async function viewAds() {
  const all = await api('lz_ads_list', { p_from: S.from, p_to: S.to });
  const ov = await api('lz_overview', { p_from: S.from, p_to: S.to });
  const OFF = S.adOff || '', offOf = r => r.office === 'Puttur' ? 'Puttur' : 'Liveeze';
  const rows = OFF ? all.filter(r => offOf(r) === OFF) : all;
  const team = Array.isArray(S.settings.puttur_staff) ? S.settings.puttur_staff : [];
  const offTot = k => all.filter(r => offOf(r) === k).reduce((a, r) => a + toINR(r.amount, r.currency), 0);
  const byAgent = Object.values(all.filter(r => offOf(r) === 'Puttur').reduce((m, r) => { const k = r.agent || '-'; const x = m[k] || (m[k] = { name: r.agent_name || (r.agent ? r.agent : 'No agent'), inr: 0, leads: 0, msg: 0, n: 0 }); x.inr += toINR(r.amount, r.currency); x.leads += num(r.leads); x.msg += num(r.messages); x.n++; return m; }, {})).sort((a, b) => b.inr - a.inr);
  const tot = rows.reduce((a, r) => { a.inr += toINR(r.amount, r.currency); a.leads += num(r.leads); a.msg += num(r.messages); return a; }, { inr: 0, leads: 0, msg: 0 });
  const enq = num(ov.crm && ov.crm.enquiries), ord = num(ov.sales && ov.sales.orders);
  const edit = can('admin', 'marketing');
  $('#view').innerHTML = rangeBar('Ad expenses') + `
    <div class="stabs" id="adoff">${[['', 'All offices', offTot('Liveeze') + offTot('Puttur')], ['Liveeze', 'Liveeze', offTot('Liveeze')], ['Puttur', 'Puttur office', offTot('Puttur')]].map(([k, l, v]) => `<button data-off="${k}"${OFF === k ? ' class="on"' : ''}>${l}<span class="c">${money(v)}</span></button>`).join('')}</div>
    <div class="tiles"><div class="tile"><div class="k">Total spend${OFF ? ' · ' + (OFF === 'Puttur' ? 'Puttur office' : 'Liveeze') : ''}</div><div class="v">${money(tot.inr)}</div><div class="s">AED converted at ₹${rate()}</div></div>
      <div class="tile"><div class="k">Platform leads</div><div class="v">${fmtN(tot.leads)}</div><div class="s">${tot.leads ? 'CPL ' + money(tot.inr / tot.leads) : ''}</div></div>
      <div class="tile"><div class="k">Messages</div><div class="v">${fmtN(tot.msg)}</div><div class="s">${tot.msg ? money(tot.inr / tot.msg) + ' per message' : ''}</div></div>
      <div class="tile"><div class="k">CRM enquiries</div><div class="v">${fmtN(enq)}</div><div class="s">${enq ? money(tot.inr / enq) + ' per enquiry' : ''}</div></div>
      <div class="tile dark"><div class="k">Orders</div><div class="v">${fmtN(ord)}</div><div class="s">${ord ? money(tot.inr / ord) + ' per order' : ''}</div></div></div>
    ${edit ? `<div class="card"><h3>Add an ad expense</h3><form id="af" class="pad"><div class="row3">
        <label class="f"><span>Date</span><input class="in" type="date" name="date" value="${today()}"></label>
        <label class="f"><span>Platform</span><select class="in" name="platform">${opts(PLATFORMS, 'Meta')}</select></label>
        <label class="f"><span>Campaign</span><input class="in" name="campaign" list="lz-camps" placeholder="e.g. 3D design offer"></label></div>
      <div class="row3"><label class="f"><span>Office</span><select class="in" name="office">${opts(['Liveeze', 'Puttur'], OFF === 'Puttur' ? 'Puttur' : 'Liveeze')}</select></label>
        <label class="f" id="af-agent"><span>Sales agent (Puttur office)</span><select class="in" name="agent"><option value="">Whole office (no agent)</option>${team.map(t => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('')}</select></label></div>
      <datalist id="lz-camps">${[...new Set(rows.map(r => r.campaign).filter(Boolean))].map(c => `<option>${esc(c)}</option>`).join('')}</datalist>
      <div class="row3"><label class="f"><span>Amount</span><div style="display:flex;gap:6px"><select class="in" name="currency" style="width:90px">${opts(['INR', 'AED'], 'INR')}</select><input class="in" name="amount" inputmode="decimal" required></div></label>
        <label class="f"><span>Leads (from ads manager)</span><input class="in" name="leads" inputmode="numeric" value="0"></label>
        <label class="f"><span>Messages / chats</span><input class="in" name="messages" inputmode="numeric" value="0"></label></div>
      <label class="f"><input class="in" name="note" placeholder="Note (optional)"></label><input type="hidden" name="id" value="">
      <button class="btn" type="submit">Save expense</button> <button class="btn link" type="reset">Clear</button><p class="err"></p></form></div>` : ''}
    <div class="grid2"><div class="card"><h3>By platform</h3>${table(['Platform', 'Spend (₹)#', 'Leads#', 'CPL#'], (ov.ads.by_platform || []).map(r => `<tr><td>${esc(r.platform)}</td><td class="n">${money(r.spend_inr)}</td><td class="n">${fmtN(r.leads)}</td><td class="n">${num(r.leads) ? money(r.spend_inr / r.leads) : '—'}</td></tr>`))}</div>
      <div class="card"><h3>By campaign</h3>${table(['Campaign', 'Spend (₹)#', 'Leads#', 'CPL#'], (ov.ads.by_campaign || []).map(r => `<tr><td>${esc(r.campaign)}<div class="small">${esc(r.platform)}</div></td><td class="n">${money(r.spend_inr)}</td><td class="n">${fmtN(r.leads)}</td><td class="n">${num(r.leads) ? money(r.spend_inr / r.leads) : '—'}</td></tr>`))}</div></div>
    ${OFF !== 'Liveeze' ? `<div class="card"><h3>Puttur office · spend by sales agent</h3>${table(['Sales agent', 'Spend (₹)#', 'Leads#', 'Messages#', 'Entries#'], byAgent.map(r => `<tr><td>${esc(r.name)}</td><td class="n">${money(r.inr)}</td><td class="n">${fmtN(r.leads)}</td><td class="n">${fmtN(r.msg)}</td><td class="n">${fmtN(r.n)}</td></tr>`), 'No Puttur office spend in these dates.')}</div>` : ''}
    <div class="card"><h3>Entries<span class="r">${rows.length}</span></h3>${table(['Date', 'Office', 'Platform', 'Campaign', 'Amount#', 'Leads#', 'Messages#', 'Note', 'By', ''], rows.map(r => `<tr><td class="nowrap small">${dshort(r.date)}</td><td class="small">${offOf(r) === 'Puttur' ? 'Puttur office' + (r.agent_name ? `<div>${esc(r.agent_name)}</div>` : '') : 'Liveeze'}</td><td>${esc(r.platform)}</td><td class="small">${esc(r.campaign || '')}</td>
      <td class="n">${money(r.amount, r.currency)}</td><td class="n">${fmtN(r.leads)}</td><td class="n">${fmtN(r.messages)}</td><td class="small">${esc(r.note || '')}</td><td class="small">${esc(r.by || '')}</td>
      <td class="nowrap">${edit ? `<button class="btn link" data-edit="${r.id}">Edit</button><button class="btn link" data-del="${r.id}">Delete</button>` : ''}</td></tr>`), 'No ad spend recorded in these dates.')}</div>`;
  wireRange(viewAds);
  $$('#adoff [data-off]').forEach(b => b.onclick = () => { S.adOff = b.dataset.off; viewAds(); });
  const f = $('#af');
  if (f) {
    const agShow = () => { const p = f.elements.office.value === 'Puttur'; $('#af-agent').style.display = p ? '' : 'none'; if (!p) f.elements.agent.value = ''; };
    f.elements.office.addEventListener('change', agShow); agShow();
    f.addEventListener('reset', () => setTimeout(agShow, 0));
    f.onsubmit = async e => { e.preventDefault(); try { await api('lz_ad_save', { p: formData(f) }); toast('Expense saved'); viewAds(); } catch (x) { $('.err', f).textContent = x.message; } };
    $$('[data-edit]').forEach(b => b.onclick = () => {
      const r = rows.find(x => String(x.id) === b.dataset.edit); ['date', 'platform', 'campaign', 'currency', 'amount', 'leads', 'messages', 'note', 'id'].forEach(k => { f.elements[k].value = r[k] ?? ''; });
      f.elements.office.value = offOf(r); f.elements.agent.value = r.agent || ''; agShow(); f.elements.office.dispatchEvent(new Event('change'));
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
  $('#view').innerHTML = rangeBar('Website visitors') + `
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
  $('#view').innerHTML = rangeBar('Live map') + `<div class="tiles"><div class="tile dark"><div class="k">On the site now</div><div class="v" id="lc">—</div><div class="s">last 5 minutes · refreshes every 20s</div></div></div>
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
  const [users, accs] = await Promise.all([api('lz_users_list'), api('lz_accounts_summary', { p_from: null, p_to: null })]); await loadSettings();
  const st = S.settings;
  $('#view').innerHTML = `<div class="bar"><h2>Team & settings</h2><button class="btn" data-a="addu">+ Add team member</button></div>
    <div class="card"><h3>Logins</h3>${table(['Name', 'Username', 'Role', 'Status', 'Last sign-in', ''], users.map(u => `<tr><td><b>${esc(u.name)}</b></td><td>${esc(u.username)}</td><td>${esc(u.role)}</td>
      <td>${u.active ? 'Active' : '<span class="small">Disabled</span>'}${u.must_change_pw ? '<div class="small">must change password</div>' : ''}</td><td class="small">${u.last_login ? dt(u.last_login) : 'never'}</td>
      <td><button class="btn link" data-u="${esc(u.id)}">Edit</button></td></tr>`))}
      <div class="pad small">Roles: <b>admin</b> everything incl. deleting and logins · <b>sales</b> enquiries, orders, payments · <b>marketing</b> ad spend, enquiries, analytics.</div></div>
    <div class="card"><h3>Bank accounts<span class="r"><button class="btn sm" data-a="adda">+ Add account</button></span></h3>${table(['Account', 'Currency', 'Received (all time)#', 'Status', ''], (accs || []).filter(a => a.id).map(a => `<tr><td><b>${esc(a.name)}</b></td><td>${esc(a.currency)}</td>
      <td class="n">${[num(a.total_inr) ? money(a.total_inr) : '', num(a.total_aed) ? money(a.total_aed, 'AED') : ''].filter(Boolean).join(' + ') || '—'}</td><td>${a.active ? 'In use' : '<span class="small">Hidden</span>'}</td>
      <td><button class="btn link" data-acc="${a.id}">Edit</button></td></tr>`), 'No accounts yet. Add one, e.g. “Indian account” or “Dubai account”.')}
      <div class="pad small">When a payment is added, the team picks which of these accounts received it.</div></div>
    <div class="grid2"><div class="card"><h3>Currency</h3><form id="rf" class="pad"><label class="f"><span>1 AED = how many ₹ (used to combine totals)</span><input class="in" name="rate" inputmode="decimal" value="${esc(st.aed_to_inr)}"></label><button class="btn">Save rate</button></form></div>
      <div class="card"><h3>Lists</h3><form id="lf" class="pad"><label class="f"><span>Services (one per line)</span><textarea class="in" name="services" rows="7">${esc((st.services || []).join('\n'))}</textarea></label>
        <label class="f"><span>Enquiry sources (one per line)</span><textarea class="in" name="sources" rows="7">${esc((st.sources || []).join('\n'))}</textarea></label>
        <label class="f"><span>Enquiry stages (one per line, in order)</span><textarea class="in" name="enq_statuses" rows="10">${esc(stages().join('\n'))}</textarea></label>
        <p class="small" style="margin-top:-6px">“Converted”, “Lost”, “Not interested” and “Wrong number” close an enquiry. “No answer” and “Call back later” set a follow-up for tomorrow.</p><button class="btn">Save lists</button></form></div></div>
    <div class="card"><h3>Tracking links for ads</h3><div class="pad small">Add these to the end of ad and bio links so the dashboard can tell which campaign brought each visitor and enquiry:<br><br>
      Meta ads: <code>?utm_source=facebook&amp;utm_medium=paid_social&amp;utm_campaign={{campaign.name}}&amp;utm_content={{ad.name}}</code><br><br>
      Google ads: <code>?utm_source=google&amp;utm_medium=cpc&amp;utm_campaign={campaignid}&amp;utm_term={keyword}</code><br><br>
      Instagram bio: <code>https://www.liveeze.com/?utm_source=instagram&amp;utm_medium=social&amp;utm_campaign=bio</code></div></div>`;
  $('[data-a="addu"]').onclick = () => userForm();
  $$('[data-u]').forEach(b => b.onclick = () => userForm(users.find(u => u.id === b.dataset.u)));
  $('[data-a="adda"]').onclick = () => accountForm();
  $$('[data-acc]').forEach(b => b.onclick = () => accountForm(S.accounts.find(a => String(a.id) === b.dataset.acc)));
  $('#rf').onsubmit = async e => { e.preventDefault(); const v = num(formData(e.target).rate); if (!v) return; await api('lz_settings_save', { p_key: 'aed_to_inr', p_value: v }); S.settings.aed_to_inr = v; toast('Rate saved'); };
  $('#lf').onsubmit = async e => { e.preventDefault(); const d = formData(e.target), sp = s => s.split('\n').map(x => x.trim()).filter(Boolean);
    await api('lz_settings_save', { p_key: 'services', p_value: sp(d.services) }); await api('lz_settings_save', { p_key: 'sources', p_value: sp(d.sources) }); await api('lz_settings_save', { p_key: 'enq_statuses', p_value: sp(d.enq_statuses) }); await loadSettings(); toast('Lists saved'); };
}
function accountForm(a) {
  modal(a ? 'Edit account' : 'Add account', `<form id="acf"><label class="f"><span>Account name *</span><input class="in" name="name" value="${esc(a?.name)}" placeholder="e.g. Indian account, Dubai account, HDFC current" required></label>
    <div class="row"><label class="f"><span>Currency</span><select class="in" name="currency">${opts(['INR', 'AED'], a?.currency || 'INR')}</select></label>
      ${a ? `<label class="f"><span>Show in payment lists</span><select class="in" name="active">${opts([['true', 'Yes, in use'], ['false', 'No, hide it']], String(a.active))}</select></label>` : ''}</div>
    <label class="f"><span>Note <em>(optional, e.g. bank and last 4 digits)</em></span><input class="in" name="note" value="${esc(a?.note)}"></label></form>`, async () => {
    const d = formData($('#acf')); if (!d.name) throw new Error('Enter the account name.'); if (a) { d.id = a.id; d.active = d.active === 'true'; }
    S.accounts = await api('lz_account_save', { p: d }); closeModal(); toast('Account saved'); viewTeam();
  }, a ? 'Save' : 'Add account');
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

/* ---------- + button: choose what to add ---------- */
function addChooser() {
  if (!can('admin', 'sales')) return enquiryForm();
  const m = $('#modal');
  m.innerHTML = `<div class="modal-box chooser"><div class="mh"><h4>What do you want to add?</h4><button class="x" data-close aria-label="Close">×</button></div>
    <div class="mb"><button class="choice" data-pick="enq">${SVG(ICONS.enquiries)}<span><b>Add enquiry</b><i>A new lead: name, phone, what they need</i></span></button>
    <button class="choice" data-pick="ord">${SVG(ICONS.orders)}<span><b>Add order</b><i>A confirmed project: price and payment received</i></span></button></div></div>`;
  m.hidden = false;
  $('[data-pick="enq"]', m).onclick = () => { closeModal(); enquiryForm(); };
  $('[data-pick="ord"]', m).onclick = () => { closeModal(); newOrderForm(); };
}

/* ---------- install as an app ---------- */
let installEvt = null;
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; refreshInstall(); });
window.addEventListener('appinstalled', () => { installEvt = null; toast('LIVEEZE app installed'); refreshInstall(); });
function refreshInstall() {
  const show = !isStandalone();
  $$('[data-install]').forEach(el => el.hidden = !show);
  const bar = $('[data-install-bar]'); if (!bar) return;
  let dismissed = 0; try { dismissed = +localStorage.getItem('lz_install_dismissed') || 0; } catch (_) {}
  bar.hidden = !(show && window.innerWidth <= 900 && Date.now() - dismissed > 7 * 864e5);
}
async function installApp() {
  if (installEvt) { installEvt.prompt(); const r = await installEvt.userChoice.catch(() => null); installEvt = null; if (r && r.outcome === 'accepted') toast('Installing…'); refreshInstall(); return; }
  const share = SVG('<path d="M12 3v12M8 7l4-4 4 4"/><path d="M5 11v9h14v-9"/>');
  const steps = isIOS()
    ? `<ol class="steps"><li>Open this page in <b>Safari</b>.</li><li>Tap the <b>Share</b> button <span class="ico">${share}</span> at the bottom (or top) of the screen.</li><li>Scroll down and tap <b>Add to Home Screen</b>.</li><li>Tap <b>Add</b>. LIVEEZE appears on your home screen and opens full screen.</li></ol>`
    : `<ol class="steps"><li>Open the browser menu <span class="ico">${SVG('<circle cx="12" cy="5" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="12" cy="19" r="1.3"/>')}</span> (top right in Chrome).</li><li>Tap <b>Install app</b> or <b>Add to Home screen</b>.</li><li>Confirm. LIVEEZE appears with your other apps and opens full screen.</li></ol>`;
  modal('Add LIVEEZE to your home screen', `<div class="install-hero"><img src="/admin/icons/icon-192.png" alt=""><div><b>LIVEEZE</b><span>Studio admin</span></div></div>${steps}`, async () => closeModal(), 'Got it');
}
if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('/admin-sw.js', { scope: '/admin' }).catch(() => {}));

/* phone view: tables become cards, each value labelled with its column name */
new MutationObserver(() => {
  $$('table:not([data-lb])').forEach(t => {
    t.dataset.lb = 1; const hs = $$('thead th', t).map(th => th.textContent.trim());
    if (hs.length) $$('tbody tr', t).forEach(tr => [...tr.children].forEach((td, i) => { if (hs[i]) td.dataset.label = hs[i]; }));
  });
}).observe(document.body, { childList: true, subtree: true });
window.addEventListener('resize', () => refreshInstall());

start();
})();
