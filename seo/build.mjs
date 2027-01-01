// LIVEEZE build: copies website/ to dist/ and adds the city and service pages.
// Address: /city/keyword. Title and heading use the same words as the address.
// Run: node seo/build.mjs   (Vercel runs this on every deploy)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SERVICES } from "./data/services.mjs";
import { CLIMATE } from "./data/climate.mjs";
import { CITIES, LIVE_BATCH, BUILD_CITIES, WAVE, FIRST } from "./data/cities.mjs";
import { LOCAL } from "./data/local.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "website"), OUT = path.join(ROOT, "dist"), SITE = "https://www.liveeze.com";
const PF = JSON.parse(fs.readFileSync(path.join(ROOT, "tools/portfolio.json"), "utf8"));
const PF_NAME = { residence: "Residence exteriors", commercial: "Commercial building exteriors", hospitality: "Hospitality", office: "Office designs", living: "Living rooms", dining: "Dining halls", kitchen: "Kitchens", bedroom: "Bedrooms", wardrobe: "Wardrobe designs", tvunit: "TV units", restroom: "Restrooms", balcony: "Balconies and landscaping" };
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const hash = (s) => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const pick = (seed, a) => a[hash(seed) % a.length];
const KEEP = /^(3D|TV)$/;
const low = (s) => s.split(" ").map((w) => (KEEP.test(w) ? w : w.toLowerCase())).join(" ");
const trim = (s, n) => { if (s.length <= n) return s; const c = s.slice(0, n + 1); const i = c.lastIndexOf(". "); return i > 90 ? c.slice(0, i + 1) : c.slice(0, c.lastIndexOf(" ")).replace(/[,;:]$/, "") + "."; };
const rank = (c) => (FIRST.includes(c.slug) ? FIRST.indexOf(c.slug) : FIRST.length);
const live = CITIES.filter((c) => c.batch <= LIVE_BATCH).map((c, i) => [c, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map((x) => x[0]).slice(0, 8 * WAVE);
// Pixel size of a JPEG or PNG, so every image gets width and height (no layout shift)
const SIZE = {};
const imgSize = (u) => {
  if (SIZE[u]) return SIZE[u];
  let w = 0, h = 0;
  try {
    const b = fs.readFileSync(path.join(SRC, u.replace(/^\//, "")));
    if (b[0] === 0x89) { w = b.readUInt32BE(16); h = b.readUInt32BE(20); }
    else for (let i = 2; i < b.length - 9;) { const m = b[i + 1], len = b.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) { h = b.readUInt16BE(i + 5); w = b.readUInt16BE(i + 7); break; } i += 2 + len; }
  } catch {}
  return (SIZE[u] = w && h ? ` width="${w}" height="${h}"` : "");
};
const bySlug = Object.fromEntries(SERVICES.map((s) => [s.slug, s]));
// Which local sentence (seo/data/local.mjs brief) fits each service
const BRIEF = { "office-interior-design": "work", "restaurant-interior-design": "food", "cafe-interior-design": "food", "hotel-interior-design": "stay", "kitchen-design": "kitchen", "modular-kitchen-design": "kitchen", "bathroom-design": "bath", "wardrobe-design": "store", "tv-unit-design": "store", "furniture-layout": "store", "custom-furniture": "store", "balcony-design": "outdoor", "landscape-design": "outdoor", "3d-house-design": "build3d", "3d-rendering-services": "build3d", "house-front-design": "build3d", "facade-design": "build3d", "lighting-design": "light", "material-selection": "materials", "interior-contractors": "materials", "building-contractors": "materials" };
const L = (c) => LOCAL[c.slug] || {};
const about = (c) => L(c).about || CLIMATE[c.climate].about;
const brief = (s, c) => (L(c).brief || {})[BRIEF[s.slug] || "home"] || "";
const servicesIn = (c) => SERVICES.filter((s) => s.scope === "design" || BUILD_CITIES.includes(c.slug));

/* checks */
for (const c of live) if (!c.note || !c.homes) throw new Error("City needs a note and homes text before it goes live: " + c.slug);
if (new Set(CITIES.map((c) => c.slug)).size !== CITIES.length) throw new Error("Two cities share an address");
for (const b of BUILD_CITIES) if (!CITIES.some((c) => c.slug === b)) throw new Error("Unknown build city: " + b);

/* shared header and footer come from the project page, so the menu always matches the site */
const base = fs.readFileSync(path.join(SRC, "projects/marhaba-manzil.html"), "utf8");
const HEADER = base.slice(base.indexOf("<body>"), base.indexOf('<main id="main">'));
const FOOT = base.slice(base.indexOf('<footer class="footer">'));
const HEADLINKS = base.slice(base.indexOf('<link rel="icon"'), base.indexOf('<link rel="preload"'));
const crumbs = (x) => x.map(([n, u], i) => (i === x.length - 1 ? esc(n) : `<a href="${u}">${esc(n)}</a>`)).join(" / ");
function page({ url, title, desc, h1, lead, eyebrow, img, trail, body, schema }) {
  const graph = [{ "@type": "WebPage", "@id": SITE + url + "#webpage", url: SITE + url, name: title, description: desc, inLanguage: "en", isPartOf: { "@id": SITE + "/#website" }, about: { "@id": SITE + "/#organization" } },
    { "@type": "BreadcrumbList", itemListElement: trail.map(([n, u], i) => ({ "@type": "ListItem", position: i + 1, name: n, item: SITE + u })) }, ...(schema || [])];
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${SITE}${url}">
<meta name="robots" content="index, follow, max-image-preview:large">
<meta name="theme-color" content="#282822">
<meta property="og:type" content="website">
<meta property="og:site_name" content="LIVEEZE">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${SITE}${url}">
<meta property="og:image" content="${SITE}/assets/og-portfolio.jpg">
<meta name="twitter:card" content="summary_large_image">
${HEADLINKS}<link rel="stylesheet" href="/styles.css">
<link rel="stylesheet" href="/assets/city.css">
<script>document.documentElement.classList.add('js')</script>
<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c")}</script>
</head>
${HEADER}<main id="main">
<section class="pf-hero" data-sound>
  <div class="pf-hero-media"><img src="${img}" alt=""${imgSize(img)} fetchpriority="high"></div>
  <div class="pf-hero-shade"></div>
  <div class="pf-hero-inner">
    <p class="crumbs">${crumbs(trail)}</p>
    <p class="eyebrow eyebrow-light">${esc(eyebrow)}</p>
    <h1 class="pf-title ct-title">${esc(h1)}</h1>
    <p class="hero-lead">${esc(lead)}</p>
    <div class="hero-actions"><a class="btn btn-light" href="/#contact">Start a project</a><a class="btn btn-ghost-light" href="/portfolio">View our work</a></div>
  </div>
</section>
${body}
<section class="pf-cta" data-sound>
  <p class="eyebrow eyebrow-light">Contact</p>
  <h2 class="h2 h2-light">Begin your space.</h2>
  <p class="body body-light">Tell us about your project. We will reply to arrange a first consultation, where we listen before we draw.</p>
  <a href="/#contact" class="btn btn-light">Start a project</a>
</section>
</main>

${FOOT}`;
}
const PROCESS = `<section class="process" data-sound><div class="section-head"><p class="eyebrow eyebrow-light">How it works</p><h2 class="h2 h2-light">Four steps, one team.</h2></div>
<ol class="steps">${[["Consultation and concept", "We listen, study the plan and agree the brief."], ["Design and visualisation", "Plans, 3D views, lighting and materials, resolved with you."], ["Build", "Where we carry out the work, one team coordinates every trade. Elsewhere, your contractor builds from our drawings."], ["Handover", "Final checks, finishes and styling advice."]].map(([a, b], i) => `<li class="step"><span class="step-n">0${i + 1}</span><h3>${a}</h3><p>${b}</p></li>`).join("")}</ol></section>`;
// Large photos for the top of the page (portfolio images are too small for full width)
const HERO = { rooms: ["courtyard-living", "ivory-architecture"], wet: ["natural-materials", "ivory-architecture"], outside: ["courtyard-living", "misty-forest"], light: ["hero-staircase"], furniture: ["ivory-architecture", "courtyard-living"], materials: ["natural-materials"] };
const heroFor = (group, seed) => `/assets/images/${pick(seed, HERO[group])}.jpg`;
const gallery = (col, seed) => { const a = PF[col], n = hash(seed) % a.length; return [0, 1, 2].map((i) => a[(n + i) % a.length]).filter((x, i, s) => s.indexOf(x) === i); };
const nearby = (c) => { const o = live.filter((x) => x.slug !== c.slug && x.country === c.country); return [...o.filter((x) => c.near && x.near === c.near), ...o.filter((x) => !c.near || x.near !== c.near)].slice(0, 6); };
const links = (xs) => `<ul class="ct-links">${xs.map(([n, u]) => `<li><a href="${u}">${esc(n)}</a></li>`).join("")}</ul>`;
const faqHtml = (f) => `<section class="faq" data-sound><div class="section-head"><p class="eyebrow">Questions</p><h2 class="h2">Good to know.</h2></div><div class="faq-list">${f.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("")}</div></section>`;
const faqSchema = (f) => ({ "@type": "FAQPage", mainEntity: f.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) });
const canWork = (c) => BUILD_CITIES.includes(c.slug)
  ? [`Can LIVEEZE build as well as design in ${c.name}?`, `Yes, building work can be part of the project in ${c.name}. The scope, budget and timeline are set out in your proposal after the first consultation.`]
  : [`Can LIVEEZE work on a project in ${c.name}?`, `Yes. Design work for ${c.name} is done online: video calls, plans, 3D views, material lists and drawings your local contractor can follow. If you also need building work, ask us and we will tell you what is possible at the first consultation.`];

/* a real worked example for a page, shown after the local section (only facts from the live project page) */
const EXAMPLE = {
  "/puttur/interior-designers": { eyebrow: "An example in Puttur", title: "Marhaba Manzil, Ishwaramangala.", img: "/assets/projects/marhaba-manzil/ground/04.jpg", alt: "Marhaba Manzil concept design: dining hall opening to the courtyard", href: "/projects/marhaba-manzil",
    text: ["Marhaba Manzil is our concept design for a two-storey villa at Ishwaramangala, Puttur. It is a design, not a finished house: the drawings are dated 9 November 2026 and are not for construction.",
      "The plan answers what this page describes. The dining and family room opens to a courtyard open to the sky, so light and air reach the middle of the house. Covered sitouts on both floors, about 207 and 199 sq ft, give shaded outdoor space through the long monsoon. The external walls are 9 inch laterite or block.",
      "North, setbacks, levels and structure are still to be confirmed by a site survey, a structural engineer and the Puttur planning authority, as they would be on any plot."],
    facts: [["7", "Bedrooms"], ["8", "Baths and toilets"], ["2 + 1", "Floors and courtyard"], ["3,400", "Sq ft built-up"]], cta: "View the concept design" },
};
const exampleHtml = (url) => { const e = EXAMPLE[url]; if (!e) return "";
  return `<section class="ct-example" data-sound><div class="ct-wrap ct-two"><div><p class="eyebrow">${esc(e.eyebrow)}</p><h2 class="h2">${esc(e.title)}</h2><a class="ct-ex-img" href="${e.href}"><img src="${e.img}" alt="${esc(e.alt)}"${imgSize(e.img)} loading="lazy"></a></div><div>${e.text.map((t) => `<p class="body">${esc(t)}</p>`).join("")}<ul class="ct-facts">${e.facts.map(([n, l]) => `<li><b>${esc(n)}</b>${esc(l)}</li>`).join("")}</ul><a class="btn btn-dark" href="${e.href}">${esc(e.cta)}</a></div></div></section>`; };

/* one page: service in a city */
function servicePage(s, c) {
  const url = `/${c.slug}/${s.slug}`, h1 = `${s.name} in ${c.name}`, title = `${h1} | LIVEEZE`, k = CLIMATE[c.climate], seed = url;
  const desc = trim(`${s.lead.replace(/\.$/, "")} in ${c.name}. ${s.get.slice(0, 2).map((g) => g[0]).join(" and ").toLowerCase().replace(/3d/g, "3D").replace(/^./, (x) => x.toUpperCase())} included. Start with a consultation.`, 158);
  const faqs = [...s.faqs, canWork(c), [`What should homes and workplaces in ${c.name} plan for?`, `${about(c)} ${brief(s, c) || k[s.group]}`]];
  const local = `<section class="ct-local" data-sound><div class="ct-wrap ct-two"><div><p class="eyebrow">${esc(c.name)}</p><h2 class="h2">${esc(pick(seed + "l", [`Designed for ${c.name}.`, `What ${c.name} asks of a design.`, `${c.name}, considered.`]))}</h2></div><div><p class="body">${esc(c.note)}</p>${L(c).local ? `<p class="body">${esc(L(c).local)}</p>` : ""}<p class="body">${esc(c.homes)} ${esc(brief(s, c))}</p><p class="body">${esc(about(c))} ${esc(k[s.group])}</p>${L(c).lang ? `<p class="body">Languages you will hear in ${esc(c.name)}: ${esc(L(c).lang)}.</p>` : ""}</div></div></section>`;
  const get = `<section class="ct-get" data-sound><div class="ct-wrap"><p class="eyebrow">What you receive</p><h2 class="h2">Clear results at every stage.</h2><div class="ct-cards">${s.get.map(([a, b]) => `<div class="ct-card"><h3>${esc(a)}</h3><p>${esc(b)}</p></div>`).join("")}</div></div></section>`;
  const pics = gallery(s.col, seed);
  const work = `<section class="ct-work" data-sound><div class="ct-wrap"><div class="section-head section-head-row"><div><p class="eyebrow">From our portfolio</p><h2 class="h2">${esc(PF_NAME[s.col])}</h2></div><a class="btn btn-dark" href="/portfolio#${s.col}">See the collection</a></div><div class="ct-pics">${pics.map((p) => `<a href="/portfolio#${s.col}"><img src="/${p.thumb}" alt="${esc(PF_NAME[s.col])} design by LIVEEZE"${imgSize("/" + p.thumb)} loading="lazy"></a>`).join("")}</div></div></section>`;
  const intro = `<section class="ct-intro" data-sound><div class="ct-wrap ct-two"><div><p class="eyebrow">The service</p><h2 class="h2">${esc(pick(seed + "i", ["The idea.", "How we approach it.", "Where we begin."]))}</h2></div><div><p class="body">${esc(s.what)}</p></div></div></section>`;
  const rel = s.related.map((r) => bySlug[r]).filter((r) => servicesIn(c).includes(r));
  const more = `<section class="ct-more"><div class="ct-wrap ct-two"><div><p class="eyebrow">More in ${esc(c.name)}</p>${links([...rel.map((r) => [`${r.name} in ${c.name}`, `/${c.slug}/${r.slug}`]), [`All services in ${c.name}`, `/${c.slug}`]])}</div><div><p class="eyebrow">Nearby</p>${links([...nearby(c).filter((n) => servicesIn(n).includes(s)).map((n) => [`${s.name} in ${n.name}`, `/${n.slug}/${s.slug}`]), [`${s.name}, all cities`, `/services/${s.slug}`]])}</div></div></section>`;
  return page({ url, title, desc, h1, lead: s.lead, eyebrow: `${c.name} · ${c.country}`, img: heroFor(s.group, seed + "h"), trail: [["Home", "/"], [c.name, `/${c.slug}`], [s.name, url]],
    body: intro + local + exampleHtml(url) + get + work + faqHtml(faqs) + more,
    schema: [{ "@type": "Service", name: h1, serviceType: s.name, description: s.lead, url: SITE + url, provider: { "@id": SITE + "/#organization" }, areaServed: { "@type": "City", name: c.name, containedInPlace: { "@type": "Country", name: c.country === "UAE" ? "United Arab Emirates" : c.country } } }, faqSchema(faqs)] });
}
/* city page */
function cityPage(c) {
  const url = `/${c.slug}`, h1 = `Interior design in ${c.name}`, k = CLIMATE[c.climate], list = servicesIn(c);
  const body = `<section class="ct-local"><div class="ct-wrap ct-two"><div><p class="eyebrow">${esc(c.country)}</p><h2 class="h2">One studio for ${esc(c.name)}.</h2></div><div><p class="body">${esc(c.note)}</p>${L(c).local ? `<p class="body">${esc(L(c).local)}</p>` : ""}<p class="body">${esc(c.homes)}</p><p class="body">${esc(about(c))}</p>${L(c).lang ? `<p class="body">Languages you will hear in ${esc(c.name)}: ${esc(L(c).lang)}.</p>` : ""}</div></div></section>
<section class="ct-get"><div class="ct-wrap"><p class="eyebrow">Services</p><h2 class="h2">Everything we offer in ${esc(c.name)}.</h2>${links(list.map((s) => [`${s.name} in ${c.name}`, `/${c.slug}/${s.slug}`])).replace("ct-links", "ct-links ct-cols")}</div></section>
<section class="ct-intro"><div class="ct-wrap"><p class="eyebrow">Planning here</p><h2 class="h2">What the climate asks for.</h2><div class="ct-cards">${[["Rooms", k.rooms], ["Kitchens and bathrooms", k.wet], ["Outside", k.outside], ["Materials", k.materials]].map(([a, b]) => `<div class="ct-card"><h3>${a}</h3><p>${esc(b)}</p></div>`).join("")}</div></div></section>
${faqHtml([canWork(c), ["Can I hire you for one service only?", "Yes. You can choose one service, such as 3D design, lighting or a consultation, or let us take the whole project."]])}
<section class="ct-more"><div class="ct-wrap"><p class="eyebrow">Other cities</p>${links([...nearby(c).map((n) => [`Interior design in ${n.name}`, `/${n.slug}`]), ["All locations", "/locations"]])}</div></section>`;
  return page({ url, title: `${h1} | LIVEEZE`, desc: trim(`Interior design in ${c.name} from LIVEEZE: homes, offices, kitchens, 3D house design, lighting and landscape. One studio from the first sketch. Start with a consultation.`, 158), h1, lead: `Homes, workplaces and hospitality spaces in ${c.name}, designed by one studio.`, eyebrow: c.country, img: heroFor("rooms", url), trail: [["Home", "/"], ["Locations", "/locations"], [c.name, url]], body });
}
/* service page with every city */
// Our own guides that help readers of a service page (internal links only, service hubs only)
const GUIDE_FOR = { "3d-house-design": [["Best sketch to 3D software: what matters", "/guides/best-sketch-to-3d-software"]], "3d-rendering-services": [["Best sketch to 3D software: what matters", "/guides/best-sketch-to-3d-software"]] };
const countries = (cs) => [...new Set(cs.map((c) => c.country))].map((n) => [n, cs.filter((c) => c.country === n)]);
function serviceHub(s) {
  const url = `/services/${s.slug}`, cs = live.filter((c) => servicesIn(c).includes(s));
  const body = `<section class="ct-intro"><div class="ct-wrap ct-two"><div><p class="eyebrow">The service</p><h2 class="h2">How we approach it.</h2></div><div><p class="body">${esc(s.what)}</p></div></div></section>
<section class="ct-get"><div class="ct-wrap"><p class="eyebrow">What you receive</p><h2 class="h2">Clear results at every stage.</h2><div class="ct-cards">${s.get.map(([a, b]) => `<div class="ct-card"><h3>${esc(a)}</h3><p>${esc(b)}</p></div>`).join("")}</div></div></section>
${PROCESS}
${faqHtml(s.faqs)}
<section class="ct-more"><div class="ct-wrap"><p class="eyebrow">By city</p><h2 class="h2">${esc(s.name)} near you.</h2>${countries(cs).map(([n, x]) => `<h3 class="ct-h3">${esc(n)}</h3>${links(x.map((c) => [`${s.name} in ${c.name}`, `/${c.slug}/${s.slug}`])).replace("ct-links", "ct-links ct-cols")}`).join("")}${GUIDE_FOR[s.slug] ? `<h3 class="ct-h3">Read next</h3>${links(GUIDE_FOR[s.slug])}` : ""}</div></section>`;
  return page({ url, title: `${s.name} | LIVEEZE`, desc: trim(`${s.lead} From LIVEEZE, an interior architecture, design and build studio. Start with a consultation.`, 158), h1: s.name, lead: s.lead, eyebrow: "Services", img: heroFor(s.group, url), trail: [["Home", "/"], ["Services", "/#services"], [s.name, url]], body, schema: [faqSchema(s.faqs)] });
}
function locations() {
  const body = `<section class="ct-more"><div class="ct-wrap">${countries(live).map(([n, x]) => `<h2 class="ct-h3">${esc(n)}</h2>${links(x.map((c) => [`Interior design in ${c.name}`, `/${c.slug}`])).replace("ct-links", "ct-links ct-cols")}`).join("")}</div></section>
<section class="ct-get"><div class="ct-wrap"><p class="eyebrow">Services</p><h2 class="h2">Choose a service.</h2>${links(SERVICES.map((s) => [s.name, `/services/${s.slug}`])).replace("ct-links", "ct-links ct-cols")}</div></section>`;
  return page({ url: "/locations", title: "Locations | LIVEEZE", desc: "Cities where LIVEEZE designs homes, workplaces and hospitality spaces, online and on site. Choose your city to see every service.", h1: "Locations", lead: "Choose your city to see every service.", eyebrow: "Where we work", img: "/assets/images/courtyard-living.jpg", trail: [["Home", "/"], ["Locations", "/locations"]], body });
}

/* write */
fs.rmSync(OUT, { recursive: true, force: true });
fs.cpSync(SRC, OUT, { recursive: true });
fs.copyFileSync(path.join(ROOT, "seo/city.css"), path.join(OUT, "assets/city.css"));
for (const x of [...live.map((c) => c.slug), "services", "locations"]) if (fs.existsSync(path.join(OUT, x)) || fs.existsSync(path.join(OUT, x + ".html"))) throw new Error("Address already used by the site: " + x);
const urls = [];
const put = (url, html) => { if (/undefined|\{city\}/.test(html.replace(/<script[\s\S]*?<\/script>/g, ""))) throw new Error("Empty value in " + url); const f = path.join(OUT, url + ".html"); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, html); urls.push(url); };
put("/locations", locations());
for (const s of SERVICES) put(`/services/${s.slug}`, serviceHub(s));
let n = 0;
for (const c of live) { put(`/${c.slug}`, cityPage(c)); for (const s of servicesIn(c)) { put(`/${c.slug}/${s.slug}`, servicePage(s, c)); n++; } }
// Width and height on every local image in the copied pages too (skips images sized by an inline style)
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (["admin", "social"].includes(e.name) && d === OUT ? [] : walk(path.join(d, e.name))) : e.name.endsWith(".html") ? [path.join(d, e.name)] : []));
for (const f of walk(OUT)) {
  const h = fs.readFileSync(f, "utf8");
  const h2 = h.replace(/<img\b[^>]*>/g, (t) => {
    if (/\swidth=|\sstyle=/.test(t)) return t;
    const m = t.match(/\ssrc="([^"]+)"/);
    if (!m || /^(https?:|data:)/.test(m[1])) return t;
    const u = m[1].startsWith("/") ? m[1] : "/" + path.relative(OUT, path.resolve(path.dirname(f), m[1])).split(path.sep).join("/");
    const sz = imgSize(u);
    return sz ? t.replace(/\s*\/?>$/, (end) => sz + end) : t;
  });
  if (h2 !== h) fs.writeFileSync(f, h2);
}
// lastmod changes only when a page really changes (seo/lastmod.json keeps a fingerprint and date per address)
const day = new Date().toISOString().slice(0, 10);
const LM_FILE = path.join(ROOT, "seo/lastmod.json");
const LM = fs.existsSync(LM_FILE) ? JSON.parse(fs.readFileSync(LM_FILE, "utf8")) : {};
const lastmod = (u) => { const fp = hash(fs.readFileSync(path.join(OUT, u + ".html"), "utf8")).toString(36); if (!LM[u] || LM[u][0] !== fp) LM[u] = [fp, day]; return LM[u][1]; };
const lm = Object.fromEntries(urls.map((u) => [u, lastmod(u)]));
try { fs.writeFileSync(LM_FILE, JSON.stringify(Object.fromEntries(Object.keys(LM).sort().map((k) => [k, LM[k]])), null, 0).replace(/\],/g, "],\n") + "\n"); } catch {}
fs.writeFileSync(path.join(OUT, "sitemap-cities.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `<url><loc>${SITE}${u}</loc><lastmod>${lm[u]}</lastmod></url>`).join("\n")}\n</urlset>\n`);
fs.appendFileSync(path.join(OUT, "robots.txt"), `Sitemap: ${SITE}/sitemap-cities.xml\n`);
console.log(`Built ${n} service pages, ${live.length} cities, ${SERVICES.length} services, ${urls.length} new pages.`);
