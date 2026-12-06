/* LIVEEZE admin: brand-styled dropdowns and date pickers.
   Every <select> and <input type="date"> on the page is upgraded automatically (also ones added later).
   The real element stays in the DOM (hidden) and keeps its value, so forms and change handlers work as before. */
(() => {
'use strict';
const CHEV = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';
const CAL = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let pop = null, owner = null;

function close() { if (pop) { pop.remove(); pop = null; } if (owner) { owner.setAttribute('aria-expanded', 'false'); owner.classList.remove('open'); owner = null; } }
function place(btn, el) {
  document.body.appendChild(el);
  const r = btn.getBoundingClientRect(), w = Math.max(r.width, el.offsetWidth), h = el.offsetHeight;
  let left = Math.min(r.left, window.innerWidth - w - 8), top = r.bottom + 6;
  if (top + h > window.innerHeight - 8 && r.top - h - 6 > 8) top = r.top - h - 6;
  el.style.left = Math.max(8, left) + 'px'; el.style.top = top + 'px'; el.style.minWidth = r.width + 'px';
}
function fire(el) { el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }

/* ---------- select ---------- */
function labelOf(sel) { const o = sel.options[sel.selectedIndex]; return o ? o.textContent : ''; }
function syncSelect(sel) {
  const b = sel._ddBtn; if (!b) return;
  b.querySelector('.dd-t').textContent = labelOf(sel) || '—';
  b.classList.toggle('placeholder', sel.value === '' && sel.options.length && sel.options[0].value === '');
  b.disabled = sel.disabled;
}
function openSelect(sel, btn) {
  close();
  const el = document.createElement('div'); el.className = 'dd-pop'; el.setAttribute('role', 'listbox');
  el.innerHTML = [...sel.options].map((o, i) => `<div class="dd-o${i === sel.selectedIndex ? ' sel' : ''}" role="option" data-i="${i}">${esc(o.textContent)}</div>`).join('');
  place(btn, el); pop = el; owner = btn; btn.setAttribute('aria-expanded', 'true'); btn.classList.add('open');
  let act = Math.max(0, sel.selectedIndex);
  const items = [...el.children], hi = i => { items.forEach(x => x.classList.remove('act')); act = Math.max(0, Math.min(items.length - 1, i)); items[act]?.classList.add('act'); items[act]?.scrollIntoView({ block: 'nearest' }); };
  hi(act);
  const pick = i => { if (sel.selectedIndex !== i) { sel.selectedIndex = i; syncSelect(sel); fire(sel); } close(); btn.focus(); };
  el.addEventListener('mousedown', e => e.preventDefault());
  el.addEventListener('click', e => { const o = e.target.closest('.dd-o'); if (o) pick(+o.dataset.i); });
  el.addEventListener('mousemove', e => { const o = e.target.closest('.dd-o'); if (o && +o.dataset.i !== act) hi(+o.dataset.i); });
  el._key = e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); hi(act + 1); } else if (e.key === 'ArrowUp') { e.preventDefault(); hi(act - 1); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(act); } else if (e.key === 'Escape') { e.preventDefault(); close(); btn.focus(); }
    else if (e.key.length === 1) { const k = e.key.toLowerCase(), j = items.findIndex((x, n) => n > act && x.textContent.toLowerCase().startsWith(k)); hi(j >= 0 ? j : items.findIndex(x => x.textContent.toLowerCase().startsWith(k))); }
  };
}
function upgradeSelect(sel) {
  if (sel._ddBtn || sel.multiple) return;
  const b = document.createElement('button'); b.type = 'button';
  b.className = 'dd-btn' + (sel.classList.contains('in') ? ' in' : '');
  if (sel.getAttribute('aria-label')) b.setAttribute('aria-label', sel.getAttribute('aria-label'));
  b.setAttribute('aria-haspopup', 'listbox'); b.setAttribute('aria-expanded', 'false');
  b.innerHTML = `<span class="dd-t"></span>${CHEV}`;
  if (sel.style.width) b.style.width = sel.style.width;
  sel.classList.add('dd-native'); sel.tabIndex = -1; sel.setAttribute('aria-hidden', 'true');
  sel.after(b); sel._ddBtn = b; syncSelect(sel);
  b.addEventListener('click', () => { if (owner === b) close(); else openSelect(sel, b); });
  b.addEventListener('keydown', e => {
    if (pop && owner === b) { pop._key(e); return; }
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); openSelect(sel, b); }
  });
  sel.addEventListener('change', () => syncSelect(sel));
  // keep label right when code sets .value
  const d = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
  Object.defineProperty(sel, 'value', { get() { return d.get.call(this); }, set(v) { d.set.call(this, v); syncSelect(this); }, configurable: true });
}

/* ---------- date ---------- */
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const nice = v => { if (!v) return ''; const [y, m, d] = v.split('-').map(Number); return `${d} ${MONTHS[m - 1].slice(0, 3)} ${y}`; };
function syncDate(inp) { const b = inp._ddBtn; if (!b) return; b.querySelector('.dd-t').textContent = inp.value ? nice(inp.value) : 'Pick a date'; b.classList.toggle('placeholder', !inp.value); b.disabled = inp.disabled; }
function openDate(inp, btn) {
  close();
  const sel = inp.value ? new Date(inp.value + 'T00:00:00') : null, now = new Date();
  let view = new Date((sel || now).getFullYear(), (sel || now).getMonth(), 1);
  const el = document.createElement('div'); el.className = 'dd-pop cal';
  const draw = () => {
    const y = view.getFullYear(), m = view.getMonth(), start = (new Date(y, m, 1).getDay() + 6) % 7, days = new Date(y, m + 1, 0).getDate();
    let cells = ''; for (let i = 0; i < start; i++) cells += '<span></span>';
    for (let d = 1; d <= days; d++) { const v = `${y}-${pad(m + 1)}-${pad(d)}`; cells += `<button type="button" data-v="${v}" class="${v === inp.value ? 'sel' : ''}${v === iso(now) ? ' today' : ''}">${d}</button>`; }
    el.innerHTML = `<div class="cal-h"><button type="button" data-nav="-1" aria-label="Previous month">‹</button><b>${MONTHS[m]} ${y}</b><button type="button" data-nav="1" aria-label="Next month">›</button></div>
      <div class="cal-w"><span>Mo</span><span>Tu</span><span>We</span><span>Th</span><span>Fr</span><span>Sa</span><span>Su</span></div><div class="cal-g">${cells}</div>
      <div class="cal-f"><button type="button" data-q="today">Today</button><button type="button" data-q="tomorrow">Tomorrow</button>${inp.required ? '' : '<button type="button" data-q="clear">Clear</button>'}</div>`;
  };
  draw(); place(btn, el); pop = el; owner = btn; btn.classList.add('open');
  const set = v => { if (inp.value !== v) { inp.value = v; syncDate(inp); fire(inp); } close(); btn.focus(); };
  el.addEventListener('mousedown', e => e.preventDefault());
  el.addEventListener('click', e => {
    const n = e.target.closest('[data-nav]'); if (n) { view = new Date(view.getFullYear(), view.getMonth() + +n.dataset.nav, 1); draw(); return; }
    const d = e.target.closest('[data-v]'); if (d) return set(d.dataset.v);
    const q = e.target.closest('[data-q]'); if (!q) return;
    if (q.dataset.q === 'clear') return set('');
    const t = new Date(); if (q.dataset.q === 'tomorrow') t.setDate(t.getDate() + 1); set(iso(t));
  });
  el._key = e => { if (e.key === 'Escape') { e.preventDefault(); close(); btn.focus(); } };
}
function upgradeDate(inp) {
  if (inp._ddBtn) return;
  const b = document.createElement('button'); b.type = 'button'; b.className = 'dd-btn date' + (inp.classList.contains('in') ? ' in' : '');
  b.innerHTML = `${CAL}<span class="dd-t"></span>`;
  inp.classList.add('dd-native'); inp.tabIndex = -1; inp.setAttribute('aria-hidden', 'true');
  inp.after(b); inp._ddBtn = b; syncDate(inp);
  b.addEventListener('click', () => { if (owner === b) close(); else openDate(inp, b); });
  b.addEventListener('keydown', e => { if (pop && owner === b) pop._key(e); else if (e.key === 'ArrowDown' || e.key === 'Enter') { e.preventDefault(); openDate(inp, b); } });
  inp.addEventListener('change', () => syncDate(inp));
  const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  Object.defineProperty(inp, 'value', { get() { return d.get.call(this); }, set(v) { d.set.call(this, v); syncDate(this); }, configurable: true });
}

/* ---------- wiring ---------- */
function upgrade(root) {
  if (!root.querySelectorAll) return;
  if (root.matches?.('select')) upgradeSelect(root); else if (root.matches?.('input[type="date"]')) upgradeDate(root);
  root.querySelectorAll('select').forEach(upgradeSelect);
  root.querySelectorAll('input[type="date"]').forEach(upgradeDate);
}
new MutationObserver(ms => { for (const m of ms) m.addedNodes.forEach(n => { if (n.nodeType === 1 && !n.classList?.contains('dd-pop')) upgrade(n); }); })
  .observe(document.documentElement, { childList: true, subtree: true });
document.addEventListener('DOMContentLoaded', () => upgrade(document));
document.addEventListener('mousedown', e => { if (pop && !pop.contains(e.target) && !owner?.contains(e.target)) close(); });
document.addEventListener('keydown', e => { if (pop && e.key === 'Escape') { e.stopPropagation(); close(); } }, true);
window.addEventListener('resize', close);
document.addEventListener('scroll', e => { if (pop && !pop.contains(e.target)) close(); }, true);
document.addEventListener('reset', e => setTimeout(() => e.target.querySelectorAll('select,input[type="date"]').forEach(x => x.tagName === 'SELECT' ? syncSelect(x) : syncDate(x))), true);
window.lzSync = root => (root || document).querySelectorAll('select,input[type="date"]').forEach(x => x.tagName === 'SELECT' ? syncSelect(x) : syncDate(x));
})();
