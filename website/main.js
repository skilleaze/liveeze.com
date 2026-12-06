(() => {
  const root = document.documentElement;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  };

  /* =====================================================
     SOUND
     Browsers only allow audio after the visitor's first touch,
     click or key press. Sound switches on at that moment (unless
     the visitor muted it before) and stays on as they browse.
     ===================================================== */
  const Sound = (() => {
    const AC = window.AudioContext || window.webkitAudioContext;
    let ctx = null, out = null, dry = null, wet = null, amb = null, on = false, lastHover = 0, lastClick = 0;
    // Pentatonic notes in A: soft, consonant, never clash with each other
    const SCALE = [440, 493.88, 554.37, 659.25, 739.99, 880, 987.77, 1108.73];

    function silentWavUrl() {
      const n = 800, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
      const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
      w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
      v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
      v.setUint32(24, 8000, true); v.setUint32(28, 16000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
      w(36, 'data'); v.setUint32(40, n * 2, true);
      return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
    }
    function makeHall(seconds) {
      // Soft room reverb: decaying stereo noise impulse, darkened at the tail
      const rate = ctx.sampleRate, len = Math.floor(rate * seconds), ir = ctx.createBuffer(2, len, rate);
      for (let ch = 0; ch < 2; ch++) {
        const d = ir.getChannelData(ch); let lp = 0;
        for (let i = 0; i < len; i++) { const t = i / len; lp += ((Math.random() * 2 - 1) - lp) * (0.5 - t * 0.42); d[i] = lp * Math.pow(1 - t, 3.2); }
      }
      const conv = ctx.createConvolver(); conv.buffer = ir; return conv;
    }
    function init() {
      if (ctx) return true;
      if (!AC) return false;
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
      ctx = new AC();
      out = ctx.createGain(); out.gain.value = 0.9;
      const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -22; comp.ratio.value = 3;
      out.connect(comp); comp.connect(ctx.destination);
      dry = ctx.createGain(); dry.gain.value = 0.75; dry.connect(out);
      const hall = makeHall(2.8); wet = ctx.createGain(); wet.gain.value = 0.42;
      wet.connect(hall); hall.connect(out);
      return true;
    }
    function unlockMedia() {
      // iPhone: a media element moves audio to the playback channel so it is heard with the silent switch on.
      try { const a = new Audio(silentWavUrl()); a.setAttribute('playsinline', ''); a.volume = 0.01; const p = a.play(); if (p) p.catch(() => {}); } catch (e) {}
    }
    // A soft, bell-like note: sine body with a quiet octave and fifth, fast attack, long gentle decay
    function bell(freq, { peak = 0.05, decay = 1.6, delay = 0, bright = 1 } = {}) {
      const t = ctx.currentTime + delay;
      [[1, 1], [2, 0.18 * bright], [3, 0.05 * bright]].filter(([, amt]) => amt > 0).forEach(([mult, amt]) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine'; o.frequency.value = freq * mult;
        const d = decay / mult;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(peak * amt, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t + d);
        o.connect(g); g.connect(dry); g.connect(wet); o.start(t); o.stop(t + d + 0.05);
      });
    }
    function startAmbient() {
      if (amb) return;
      // Very quiet, slow-moving warm chord (A major 9) that sits far in the background
      const t = ctx.currentTime, bus = ctx.createGain();
      bus.gain.setValueAtTime(0.0001, t); bus.gain.exponentialRampToValueAtTime(0.028, t + 4);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 620; lp.Q.value = 0.3;
      const lfo = ctx.createOscillator(), lfoG = ctx.createGain(); lfo.frequency.value = 0.05; lfoG.gain.value = 140;
      lfo.connect(lfoG); lfoG.connect(lp.frequency); lfo.start();
      const oscs = [110, 164.81, 277.18, 246.94].map((f, i) => {
        const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f; o.detune.value = (i - 1.5) * 3;
        const g = ctx.createGain(); g.gain.value = i === 0 ? 0.55 : 0.25; o.connect(g); g.connect(lp); o.start(); return o;
      });
      lp.connect(bus); bus.connect(dry); bus.connect(wet);
      amb = { stop() {
        const n = ctx.currentTime; bus.gain.cancelScheduledValues(n); bus.gain.setValueAtTime(bus.gain.value, n); bus.gain.exponentialRampToValueAtTime(0.0001, n + 1.2);
        setTimeout(() => { oscs.forEach(o => o.stop()); lfo.stop(); }, 1300);
      } };
    }
    return {
      get on() { return on; },
      enable() {
        if (!init()) return false;
        unlockMedia();
        if (ctx.state !== 'running') ctx.resume();
        on = true; startAmbient();
        [554.37, 659.25, 880].forEach((f, i) => bell(f, { peak: 0.045, decay: 2.2, delay: i * 0.16 }));
        return true;
      },
      disable() { on = false; if (amb) { amb.stop(); amb = null; } },
      resume() { if (ctx && ctx.state !== 'running') ctx.resume(); },
      // barely-there touch when hovering links and buttons (desktop only)
      hover() { if (!on) return; const n = performance.now(); if (n - lastHover < 120) return; lastHover = n; bell(1760, { peak: 0.008, decay: 0.35, bright: 0 }); },
      // a soft note on buttons and links
      click() { if (!on) return; const n = performance.now(); if (n - lastClick < 90) return; lastClick = n; bell(SCALE[(Math.random() * 5) | 0], { peak: 0.05, decay: 1.1 }); },
      // gentle two-note phrase for opening a design or going back to top
      whoosh() { if (!on) return; bell(659.25, { peak: 0.035, decay: 1.4 }); bell(987.77, { peak: 0.025, decay: 1.6, delay: 0.09 }); },
      // a single soft bell as each new section appears
      chime(i = 0) { if (!on) return; bell(SCALE[i % SCALE.length], { peak: 0.03, decay: 2.4 }); }
    };
  })();

  const soundBtn = document.querySelector('.sound-btn');
  function syncSoundUI() {
    root.classList.toggle('sound-on', Sound.on);
    root.classList.toggle('sound-muted', store.get('liveeze-sound') === '0');
    if (soundBtn) { soundBtn.setAttribute('aria-pressed', Sound.on); soundBtn.setAttribute('aria-label', Sound.on ? 'Mute sound' : 'Turn sound on'); }
  }
  if (soundBtn) soundBtn.addEventListener('click', e => {
    e.stopPropagation();
    if (Sound.on) { Sound.disable(); store.set('liveeze-sound', '0'); }
    else { store.set('liveeze-sound', '1'); Sound.enable(); }
    syncSoundUI();
  });
  syncSoundUI();
  // First gesture anywhere turns sound on (unless muted). touchend + click cover iOS.
  const gestureEvents = ['pointerdown', 'touchend', 'click', 'keydown'];
  const cleanup = () => gestureEvents.forEach(ev => window.removeEventListener(ev, firstGesture, true));
  function firstGesture(e) {
    if (e.target && e.target.closest && e.target.closest('.sound-btn')) return;
    if (store.get('liveeze-sound') === '0') { cleanup(); return; }
    if (!Sound.on && Sound.enable()) { syncSoundUI(); cleanup(); }
  }
  gestureEvents.forEach(ev => window.addEventListener(ev, firstGesture, true));
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Sound.on) Sound.resume(); });

  // A soft note when links and buttons are pressed
  const interactive = 'a, button, summary, .chips label';
  document.addEventListener('pointerdown', e => {
    if (e.target.closest('.sound-btn')) return;
    if (e.target.closest(interactive)) Sound.click();
  }, true);
  if (fine) document.addEventListener('pointerover', e => {
    const el = e.target.closest(interactive);
    if (el && !el.contains(e.relatedTarget)) Sound.hover();
  });

  /* =====================================================
     LOADER + HEADER + MENU
     ===================================================== */
  const hero = document.querySelector('.hero-img');
  let done = false;
  const finish = () => { if (done) return; done = true; root.classList.add('loaded'); document.querySelectorAll('.hero .reveal').forEach(el => el.classList.add('in')); };
  if (hero && !hero.complete) hero.addEventListener('load', () => setTimeout(finish, 350), { once: true });
  else setTimeout(finish, 500);
  setTimeout(finish, 1400);

  const header = document.querySelector('.site-header');
  const menuBtn = document.querySelector('.menu-btn');
  const setMenu = open => {
    header.classList.toggle('open', open);
    menuBtn.setAttribute('aria-expanded', open);
    menuBtn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    document.body.style.overflow = open ? 'hidden' : '';
  };
  menuBtn.addEventListener('click', () => setMenu(!header.classList.contains('open')));
  document.querySelectorAll('.nav a').forEach(a => a.addEventListener('click', () => setMenu(false)));
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && header.classList.contains('open')) setMenu(false); });

  /* Reveal on scroll */
  const io = new IntersectionObserver(entries => entries.forEach(e => {
    if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
  }), { threshold: .12, rootMargin: '0px 0px -30px 0px' });
  document.querySelectorAll('.reveal').forEach(el => { if (!el.closest('.hero')) io.observe(el); });

  /* A gentle chime as each new section comes into view (no click needed) */
  let lastChime = 0;
  const secs = [...document.querySelectorAll('[data-sound]')];
  const seen = new Set();
  const sio = new IntersectionObserver(entries => entries.forEach(e => {
    if (!e.isIntersecting || seen.has(e.target)) return;
    seen.add(e.target);
    const n = performance.now(); if (n - lastChime < 500) return; lastChime = n;
    Sound.chime(secs.indexOf(e.target));
  }), { threshold: .3 });
  secs.forEach(s => sio.observe(s));

  /* Statement words */
  const statement = document.querySelector('[data-words]');
  let words = [];
  if (statement) {
    statement.innerHTML = statement.textContent.trim().split(/\s+/).map(w => `<span class="w">${w}</span>`).join(' ');
    words = [...statement.querySelectorAll('.w')];
  }

  /* =====================================================
     HERO DUST (light canvas, paused when off-screen)
     ===================================================== */
  const canvas = document.querySelector('.dust');
  const heroEl = document.querySelector('.hero');
  if (canvas && heroEl && !reduce) {
    const c = canvas.getContext('2d');
    let W = 0, H = 0, parts = [], visible = true, raf = 0, last = 0, mx = 0, my = 0;
    const make = () => ({ x: Math.random(), y: Math.random(), z: 0.3 + Math.random() * 0.7, s: Math.random() * 6.28, v: 0.00012 + Math.random() * 0.00025 });
    function size() {
      const dpr = Math.min(1.5, window.devicePixelRatio || 1);
      W = canvas.clientWidth; H = canvas.clientHeight;
      canvas.width = W * dpr; canvas.height = H * dpr; c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.fillStyle = '#E8DBCB';
      parts = Array.from({ length: W < 700 ? 24 : 48 }, make);
    }
    function frame(t) {
      raf = 0;
      if (!visible || document.hidden) return;
      const dt = Math.min(50, t - (last || t)); last = t;
      c.clearRect(0, 0, W, H);
      for (const p of parts) {
        p.y -= p.v * dt * p.z; p.s += dt * 0.0006;
        if (p.y < -0.05) { p.y = 1.05; p.x = Math.random(); }
        const x = (p.x + Math.sin(p.s) * 0.012) * W + mx * 30 * p.z, y = p.y * H + my * 18 * p.z;
        const beam = Math.max(0, 1 - Math.abs((p.x + p.y * 0.55) - 0.95) * 2.2);
        c.globalAlpha = (0.14 + beam * 0.55) * p.z;
        c.fillRect(x, y, 1 + p.z * 2, 1 + p.z * 2);
      }
      raf = requestAnimationFrame(frame);
    }
    size(); window.addEventListener('resize', size);
    const kick = () => { if (visible && !document.hidden && !raf) { last = 0; raf = requestAnimationFrame(frame); } };
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; kick(); }).observe(heroEl);
    document.addEventListener('visibilitychange', kick);
    if (fine) heroEl.addEventListener('pointermove', e => { mx = e.clientX / innerWidth - .5; my = e.clientY / innerHeight - .5; }, { passive: true });
  }

  /* =====================================================
     SCROLL (one rAF per frame, transforms only)
     ===================================================== */
  const navLinks = [...document.querySelectorAll('.nav a:not(.nav-cta)')].filter(a => a.getAttribute('href').startsWith('#'));
  const sections = navLinks.map(a => document.querySelector(a.getAttribute('href')));
  const heroMedia = document.querySelector('.hero-media');
  const band = document.querySelector('.band'), bandMedia = document.querySelector('.band-media');
  const contact = document.querySelector('#contact');
  const pfMedia = document.querySelector('.pf-hero-media');

  function onScroll() {
    const y = window.scrollY, vh = window.innerHeight;
    header.classList.toggle('scrolled', y > 40);
    root.classList.toggle('show-float', y > vh * 0.9);
    root.style.setProperty('--hdr', header.offsetHeight + 'px');

    if (!reduce) {
      if (heroMedia && y < vh) heroMedia.style.transform = `translate3d(0, ${y * 0.22}px, 0)`;
      if (pfMedia && y < vh) pfMedia.style.transform = `translate3d(0, ${y * 0.25}px, 0)`;
      if (band) {
        const r = band.getBoundingClientRect();
        if (r.bottom > 0 && r.top < vh) bandMedia.style.transform = `translate3d(0, ${(r.top + r.height / 2 - vh / 2) * -0.12}px, 0)`;
      }
    }
    if (words.length) {
      const r = statement.getBoundingClientRect();
      if (r.top < vh && r.bottom > 0) {
        const p = clamp((vh * 0.85 - r.top) / (r.height + vh * 0.35), 0, 1);
        const n = reduce ? words.length : Math.round(p * words.length);
        words.forEach((w, i) => w.classList.toggle('on', i < n));
      }
    }
    if (contact) { const r = contact.getBoundingClientRect(); root.classList.toggle('at-contact', r.top < vh * 0.8 && r.bottom > 0); }
    let cur = -1;
    sections.forEach((s, i) => { if (s && s.getBoundingClientRect().top < vh * 0.4) cur = i; });
    navLinks.forEach((a, i) => a.classList.toggle('is-current', i === cur));

  }
  let ticking = false;
  window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(() => { onScroll(); ticking = false; }); } }, { passive: true });
  window.addEventListener('resize', onScroll);
  onScroll();

  const toTop = document.querySelector('.to-top');
  if (toTop) toTop.addEventListener('click', () => { window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' }); Sound.whoosh(); });

  /* FAQ: opening one closes the others */
  const faqs = [...document.querySelectorAll('.faq details')];
  faqs.forEach(d => d.addEventListener('toggle', () => { if (d.open) faqs.forEach(o => { if (o !== d) o.open = false; }); }));

  /* =====================================================
     CONTACT FORM: sends the enquiry to the LIVEEZE CRM (email fallback)
     ===================================================== */
  const form = document.querySelector('.contact-form');
  if (form) {
    const status = form.querySelector('.form-status');
    form.addEventListener('submit', e => {
      e.preventDefault();
      const name = form.name.value.trim(), email = form.email.value.trim();
      const okEmail = /^\S+@\S+\.\S+$/.test(email);
      form.querySelectorAll('.field').forEach(f => f.classList.remove('err'));
      if (!name || !okEmail) {
        if (!name) form.name.closest('.field').classList.add('err');
        if (!okEmail) form.email.closest('.field').classList.add('err');
        status.textContent = 'Please add your name and a valid email address.';
        (name ? form.email : form.name).focus();
        return;
      }
      const type = form.querySelector('input[name="type"]:checked').value;
      const phone = form.phone.value.trim(), loc = form.location.value.trim(), msg = form.message.value.trim();
      const btn = form.querySelector('button[type="submit"]');
      const mail = () => {
        const lines = [`Name: ${name}`, `Email: ${email}`];
        if (phone) lines.push(`Phone: ${phone}`);
        if (loc) lines.push(`Project location: ${loc}`);
        lines.push(`Project type: ${type}`, '', msg);
        window.location.href = `mailto:info@liveeze.com?subject=${encodeURIComponent('Project enquiry: ' + type)}&body=${encodeURIComponent(lines.join('\n'))}`;
        status.textContent = 'Your email app should open with the enquiry ready to send. If it does not, write to info@liveeze.com.';
      };
      let src = {}; try { src = JSON.parse(sessionStorage.getItem('lz_src') || '{}'); } catch (_) {}
      let sid = ''; try { sid = sessionStorage.getItem('lz_sid') || ''; } catch (_) {}
      let ref = ''; try { ref = sessionStorage.getItem('lz_ref') || ''; } catch (_) {}
      const K = 'sb_publishable_m8RvHOepsDfqbMQxLDH_NA_qfv6Vc5G';
      btn.disabled = true; status.textContent = 'Sending…';
      fetch('https://ojshkwpvkzrkiwannqkk.supabase.co/rest/v1/rpc/lz_web_enquiry', {
        method: 'POST', headers: { 'Content-Type': 'application/json', apikey: K, Authorization: 'Bearer ' + K },
        body: JSON.stringify({ p: { name, email, phone, location: loc, type, message: msg, sid, hp: form.website ? form.website.value : '',
          src: src.src || '', med: src.med || '', camp: src.camp || '', term: src.term || '', ref, page: location.pathname } })
      }).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then(() => { Sound.chime(4); form.reset(); status.textContent = 'Thank you. Your enquiry has reached the studio and we will be in touch shortly.'; })
        .catch(() => mail())
        .finally(() => { btn.disabled = false; });
    });
  }

  /* =====================================================
     PORTFOLIO: filters + full-screen viewer
     ===================================================== */
  const chips = [...document.querySelectorAll('.pf-chip[data-filter]')];
  const sets = [...document.querySelectorAll('.pf-set')];
  function applyFilter(cat, scroll) {
    chips.forEach(c => { const on = c.dataset.filter === cat; c.classList.toggle('is-on', on); c.setAttribute('aria-pressed', on); });
    sets.forEach(s => { s.hidden = !(cat === 'all' || s.dataset.cat === cat); });
    const chip = chips.find(c => c.dataset.filter === cat);
    if (chip) chip.scrollIntoView({ block: 'nearest', inline: 'center', behavior: reduce ? 'auto' : 'smooth' });
    if (scroll) {
      const bar = document.querySelector('.pf-filter'), first = sets.find(s => !s.hidden);
      const top = first.getBoundingClientRect().top + scrollY - bar.offsetHeight - header.offsetHeight + parseFloat(getComputedStyle(first).paddingTop) - 28;
      window.scrollTo({ top, behavior: reduce ? 'auto' : 'smooth' });
    }
  }
  if (chips.length) {
    chips.forEach(c => c.addEventListener('click', () => {
      const cat = c.dataset.filter;
      history.replaceState(null, '', cat === 'all' ? location.pathname : '#' + cat);
      applyFilter(cat, true);
    }));
    const initial = location.hash.slice(1);
    if (initial && sets.some(s => s.dataset.cat === initial)) applyFilter(initial, false);
    window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (sets.some(s => s.dataset.cat === h)) applyFilter(h, true); });
  }

  const lb = document.querySelector('.lightbox');
  if (lb) {
    const img = lb.querySelector('.lb-img'), cap = lb.querySelector('.lb-cap'), count = lb.querySelector('.lb-count');
    let list = [], pos = 0, lastFocus = null;
    const visibleItems = () => [...document.querySelectorAll('.pf-open')].filter(b => !b.closest('.pf-set').hidden);
    function show(i) {
      pos = (i + list.length) % list.length;
      const b = list[pos];
      lb.classList.add('loading');
      img.onload = () => lb.classList.remove('loading');
      img.src = b.dataset.full; img.alt = b.querySelector('img').alt;
      cap.textContent = b.dataset.caption;
      count.textContent = `${String(pos + 1).padStart(2, '0')} / ${String(list.length).padStart(2, '0')}`;
      const next = list[(pos + 1) % list.length]; if (next) { const pre = new Image(); pre.src = next.dataset.full; }
    }
    function open(btn) {
      list = visibleItems(); lastFocus = btn;
      lb.hidden = false; document.body.style.overflow = 'hidden';
      requestAnimationFrame(() => lb.classList.add('open'));
      show(list.indexOf(btn)); Sound.whoosh();
      lb.querySelector('.lb-close').focus({ preventScroll: true });
    }
    function close() {
      lb.classList.remove('open'); document.body.style.overflow = '';
      setTimeout(() => { lb.hidden = true; img.removeAttribute('src'); }, 350);
      if (lastFocus) lastFocus.focus({ preventScroll: true });
    }
    document.addEventListener('click', e => { const b = e.target.closest('.pf-open'); if (b) open(b); });
    lb.querySelector('.lb-prev').addEventListener('click', () => show(pos - 1));
    lb.querySelector('.lb-next').addEventListener('click', () => show(pos + 1));
    lb.querySelector('.lb-close').addEventListener('click', close);
    lb.addEventListener('click', e => { if (e.target === lb || e.target.classList.contains('lb-stage')) close(); });
    document.addEventListener('keydown', e => {
      if (lb.hidden) return;
      if (e.key === 'Escape') close();
      if (e.key === 'ArrowRight') { show(pos + 1); Sound.hover(); }
      if (e.key === 'ArrowLeft') { show(pos - 1); Sound.hover(); }
      if (e.key === 'Tab') {
        const f = [...lb.querySelectorAll('button')]; const i = f.indexOf(document.activeElement);
        e.preventDefault(); f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
      }
    });
    let sx = null;
    lb.addEventListener('touchstart', e => { sx = e.touches[0].clientX; }, { passive: true });
    lb.addEventListener('touchend', e => { if (sx === null) return; const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 50) { show(pos + (dx < 0 ? 1 : -1)); Sound.whoosh(); } sx = null; });
  }

  const year = document.getElementById('year');
  if (year) year.textContent = new Date().getFullYear();
})();
