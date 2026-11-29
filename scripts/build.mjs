#!/usr/bin/env node
/*
 * Build statique du site (Node, sans dépendance).
 *   node scripts/build.mjs
 *
 * Lit /assets/js/projects.js (source unique), vérifie quels médias existent
 * (logos, miniatures, aperçus, vidéos, photo, showreel) et génère :
 *   /index.html, /projets/index.html, /en/index.html, /en/projects/index.html,
 *   /404.html, /sitemap.xml, /robots.txt
 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "https://delapproductions.fr";
// Période provisoire (adresse github.io) : aucune page indexée par les moteurs.
// À passer à false au moment de la bascule sur delapproductions.fr.
const NOINDEX_ALL = false;
const BUILD_DATE = new Date().toISOString().slice(0, 10);
const YEAR = new Date().getFullYear();

/* ---------- Données ---------- */
const sandbox = { globalThis: {} };
sandbox.window = sandbox;
vm.runInNewContext(fs.readFileSync(path.join(ROOT, "assets/js/projects.js"), "utf8"), sandbox);
const PROJECTS = sandbox.DLP_PROJECTS;
if (!Array.isArray(PROJECTS)) throw new Error("projects.js : DLP_PROJECTS introuvable");

const CONTACT = {
  email: "delapproductions@gmail.com",
  phoneDisplay: "+33 6 83 57 74 33",
  phoneTel: "+33683577433",
  instagram: "https://www.instagram.com/dlp_prod/",
  linkedin: "https://www.linkedin.com/in/matteo-delaportas/",
  whatsapp: "https://wa.me/33683577433"
};

// Ordre d'affichage du bandeau ; fichier attendu : /assets/img/logos/<slug>.svg
// Pour réactiver un logo : déposer le SVG dans _sources/logos/, lancer normalize_logos.py, décommenter.
const LOGOS = [
  ["nike", "Nike"], ["nfl", "NFL"],
  // ["psg", "Paris Saint-Germain"],  // en attente d'un SVG fidèle (Commons : seulement une version modifiée ou le logo de 1992)
  ["mcdonalds", "McDonald's"], ["redbull", "Red Bull"], ["leboncoin", "Leboncoin"],
  ["asics", "Asics"], ["zalando", "Zalando"], ["warner", "Warner"], ["kappa", "Kappa"]
  // ["juliette-has-a-gun", "Juliette Has A Gun"],  // en attente d'un SVG
  // ["louboutin", "Louboutin"],                    // en attente d'un SVG
];

// Filtres de la page Projets. Pour ajouter les clips plus tard : ajouter "CLIP" ici.
const FILTERS = ["ALL", "PUB", "WEB", "CLIP"];

const PAGES = {
  home: { fr: "/", en: "/en/" },
  projects: { fr: "/projets/", en: "/en/projects/" }
};

/* ---------- Textes ---------- */
const T = {
  fr: {
    locale: "fr_FR",
    skip: "Aller au contenu",
    navLabel: "Navigation principale",
    langLabel: "Langue",
    menuOpen: "Ouvrir le menu",
    menuClose: "Fermer le menu",
    homeLabel: "Matteo Delaportas, accueil",
    nav: { projects: "Projets", about: "À propos", contact: "Contact" },
    cats: { PUB: "Pub", WEB: "Créateurs", CLIP: "Clip", ALL: "Tous" },
    filterLabels: { CLIP: "Clips" },
    home: {
      title: "Matteo Delaportas — Directeur de production freelance à Paris",
      desc: "Directeur de production freelance à Paris : publicité, clips, contenu de marque, créateurs de contenu et événementiel. Je produis vos tournages de A à Z.",
      eyebrow: "Directeur de production freelance · Paris",
      text: "Je produis vos tournages de A à Z : publicité, clips, contenu de marque, créateurs de contenu et événementiel.",
      showreel: "Voir le showreel",
      logos: "Ils m'ont fait confiance",
      recent: "Projets récents",
      seeAll: "Voir toutes les réalisations",
      about: {
        eyebrow: "À propos",
        title: "De Webedia aux plateaux pub",
        photo: "[Photo en tournage]",
        photoAlt: "Matteo Delaportas en tournage",
        p: [
          "J'ai fait mes armes chez Webedia, côté créateurs de contenu, avant de passer à la publicité. Aujourd'hui, je produis des tournages pour des marques et des créateurs comme Flamby ou Joyca.",
          "Budget, équipes, lieux, autorisations, logistique : je prends en charge tout ce qui permet au réalisateur de se concentrer sur l'image."
        ],
        tags: ["Budget & devis", "Recrutement des équipes", "Repérages & lieux", "Autorisations", "Logistique plateau"]
      },
      com: {
        eyebrow: "Aussi en com & marketing",
        title: "Community management, content management, ghostwriting LinkedIn & X",
        text: "Cinq ans d'études en communication digitale, au service de marques comme Brawks, UPSA ou Nocciolata.",
        cta: "Parler d'un projet com"
      },
      contact: {
        title: "Un tournage en préparation ?",
        lead: "Écrivez-moi, je réponds vite.",
        direct: "Coordonnées",
        social: "Réseaux"
      }
    },
    projects: {
      title: "Réalisations — Matteo Delaportas, directeur de production",
      desc: "Publicités et contenus de créateurs produits par Matteo Delaportas, directeur de production freelance à Paris : Nike x NFL, McDonald's, Leboncoin, Inoxtag, Joyca…",
      eyebrow: "Projets",
      h1: "Réalisations",
      filtersLabel: "Filtrer les projets",
      one: "projet",
      many: "projets"
    },
    card: { watch: "lire la vidéo", photos: "voir les photos", details: "voir la fiche", upcoming: "à venir", insta: "Voir sur Instagram" },
    modal: {
      label: "Lecteur vidéo",
      close: "Fermer",
      client: "Client",
      director: "Réalisation",
      prod: "Production",
      role: "Rôle",
      release: "Sortie",
      year: "Année",
      insta: "Voir les crédits sur Instagram",
      photos: "Photos",
      films: "Films",
      film: "Film",
      prev: "Photo précédente",
      next: "Photo suivante",
      photo: "Photo",
      backToVideo: "Revenir à la vidéo"
    },
    showreelTitle: "Showreel — Matteo Delaportas",
    footer: ["Matteo Delaportas · Directeur de production freelance · Paris", "Delap Productions"],
    jobTitle: "Directeur de production freelance",
    newTab: "(nouvel onglet)"
  },
  en: {
    locale: "en_US",
    skip: "Skip to content",
    navLabel: "Main navigation",
    langLabel: "Language",
    menuOpen: "Open menu",
    menuClose: "Close menu",
    homeLabel: "Matteo Delaportas, home",
    nav: { projects: "Projects", about: "About", contact: "Contact" },
    cats: { PUB: "Ad", WEB: "Creators", CLIP: "Music video", ALL: "All" },
    filterLabels: { CLIP: "Music videos" },
    home: {
      title: "Matteo Delaportas — Freelance Line Producer in Paris",
      desc: "Freelance line producer based in Paris: commercials, music videos, branded content, creator content and events. I run your shoots from start to finish.",
      eyebrow: "Freelance line producer · Paris",
      text: "I produce your shoots from start to finish: commercials, music videos, branded content, creator content and events.",
      showreel: "Watch showreel",
      logos: "They trusted me",
      recent: "Recent work",
      seeAll: "See all work",
      about: {
        eyebrow: "About",
        title: "From Webedia to commercial sets",
        photo: "[On-set photo]",
        photoAlt: "Matteo Delaportas on set",
        p: [
          "I cut my teeth at Webedia, working alongside content creators, before moving into advertising. Today I produce shoots for brands and for creators such as Flamby and Joyca.",
          "Budget, crew, locations, permits, logistics: I handle everything that lets the director focus on the picture."
        ],
        tags: ["Budgets & quotes", "Crew hiring", "Scouting & locations", "Permits", "On-set logistics"]
      },
      com: {
        eyebrow: "Also in comms & marketing",
        title: "Community management, content management, LinkedIn & X ghostwriting",
        text: "Five years of studies in digital communication, put to work for brands such as Brawks, UPSA and Nocciolata.",
        cta: "Talk about a comms project"
      },
      contact: {
        title: "Got a shoot coming up?",
        lead: "Drop me a line, I reply fast.",
        direct: "Contact details",
        social: "Social"
      }
    },
    projects: {
      title: "Work — Matteo Delaportas, Freelance Line Producer",
      desc: "Commercials and creator content produced by Matteo Delaportas, freelance line producer in Paris: Nike x NFL, McDonald's, Leboncoin, Inoxtag, Joyca…",
      eyebrow: "Projects",
      h1: "Work",
      filtersLabel: "Filter projects",
      one: "project",
      many: "projects"
    },
    card: { watch: "play video", photos: "view photos", details: "view details", upcoming: "coming soon", insta: "View on Instagram" },
    modal: {
      label: "Video player",
      close: "Close",
      client: "Client",
      director: "Director",
      prod: "Production",
      role: "Role",
      release: "Release",
      year: "Year",
      insta: "See credits on Instagram",
      photos: "Photos",
      films: "Films",
      film: "Film",
      prev: "Previous photo",
      next: "Next photo",
      photo: "Photo",
      backToVideo: "Back to the video"
    },
    showreelTitle: "Showreel — Matteo Delaportas",
    footer: ["Matteo Delaportas · Freelance line producer · Paris", "Delap Productions"],
    jobTitle: "Freelance Line Producer",
    newTab: "(new tab)"
  }
};

/* ---------- Utilitaires ---------- */
const esc = (s) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const attrs = (o) =>
  Object.entries(o)
    .filter(([k, v]) => v !== undefined && v !== null && v !== false && (v !== "" || k === "alt"))
    .map(([k, v]) => (v === true ? ` ${k}` : ` ${k}="${esc(v)}"`))
    .join("");

const fileOf = (url) => path.join(ROOT, url.replace(/^\//, ""));
const exists = (url) => !!url && fs.existsSync(fileOf(url)) && fs.statSync(fileOf(url)).size > 0;
const ifExists = (url) => (exists(url) ? url : "");

function webpSize(url) {
  try {
    const b = fs.readFileSync(fileOf(url));
    if (b.toString("ascii", 0, 4) !== "RIFF" || b.toString("ascii", 8, 12) !== "WEBP") return null;
    const c = b.toString("ascii", 12, 16);
    if (c === "VP8 ") return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
    if (c === "VP8L") { const v = b.readUInt32LE(21); return { w: (v & 0x3fff) + 1, h: ((v >> 14) & 0x3fff) + 1 }; }
    if (c === "VP8X") return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
  } catch {}
  return null;
}
function svgRatio(url) {
  try {
    const s = fs.readFileSync(fileOf(url), "utf8");
    const m = s.match(/viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i);
    if (m) return parseFloat(m[1]) / parseFloat(m[2]);
  } catch {}
  return null;
}

const corners = (cls = "") => `<span class="corners${cls ? " " + cls : ""}" aria-hidden="true"><i></i><i></i><i></i><i></i></span>`;
const recDot = `<span class="rec-dot" aria-hidden="true"></span>`;
const ICON_PLAY = `<svg viewBox="0 0 16 18" aria-hidden="true" focusable="false"><path fill="currentColor" d="M0 0l16 9-16 9z"/></svg>`;
const ICON_INSTA = `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4.2"/><circle cx="17.4" cy="6.6" r="0.6" fill="currentColor" stroke="none"/></svg>`;
const ICON_CLOSE = `<svg viewBox="0 0 18 18" aria-hidden="true" focusable="false"><path stroke="currentColor" stroke-width="2" d="M1 1l16 16M17 1L1 17"/></svg>`;

const missing = new Set();
const note = (what) => missing.add(what);

/* ---------- Médias d'un projet ---------- */
function media(p) {
  const poster = ifExists(p.poster);
  if (p.upcoming) {
    // projet à venir : image fixe seulement (tirée du teaser), aucune lecture
    if (!poster) note(`${p.poster}  (image fixe « à venir » ${p.id})`);
    return { poster, preview: "", video: "", videos: [], photos: [], size: poster ? webpSize(poster) : null };
  }
  const preview = ifExists(p.preview);
  if (!poster) note(`${p.poster}  (miniature ${p.id})`);
  if (!preview) note(`${p.preview}  (aperçu ${p.id})`);
  const m = p.media || {};
  // vidéos : /assets/video/<nom>.mp4 + image d'attente au format d'origine
  const videos = (m.videos || [])
    .map((nm) => {
      const src = ifExists(`/assets/video/${nm}.mp4`);
      if (!src) note(`/assets/video/${nm}.mp4  (vidéo ${p.id})`);
      return src ? { src, frame: ifExists(`/assets/img/projets/${nm}-frame.webp`) } : null;
    })
    .filter(Boolean);
  if (!(m.videos || []).length && !(m.photos || []).length) {
    const legacy = ifExists(p.video);
    if (legacy) videos.push({ src: legacy, frame: "" });
  }
  // photos : 1920 px + 800 px
  const photos = (m.photos || [])
    .map((nm) => {
      const big = ifExists(`/assets/img/projets/photos/${nm}.webp`);
      if (!big) note(`/assets/img/projets/photos/${nm}.webp  (photo ${p.id})`);
      const small = ifExists(`/assets/img/projets/photos/${nm}-800.webp`) || big;
      return big ? { big, small } : null;
    })
    .filter(Boolean);
  const video = videos.length ? videos[0].src : "";
  return { poster, preview, video, videos, photos, size: poster ? webpSize(poster) : null };
}

/* Dates de sortie : « SORTIE LE 4 DÉC. » sur la vignette, « 4 décembre 2026 » dans la fenêtre */
function releaseLabels(iso, lang) {
  const d = new Date(iso + "T12:00:00Z");
  const loc = lang === "fr" ? "fr-FR" : "en-GB";
  const short = new Intl.DateTimeFormat(loc, { day: "numeric", month: "short", timeZone: "UTC" }).format(d);
  const long = new Intl.DateTimeFormat(loc, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(d);
  const badge = lang === "fr" ? `Sortie le ${short}` : `Out ${short}`;
  return { badge: badge.toUpperCase(), long };
}

/* ---------- Composants ---------- */
function card(p, lang) {
  const t = T[lang];
  const m = media(p);
  const title = p.title[lang] || p.title.fr;
  const role = p.role[lang] || p.role.fr;
  const meta = [p.client, p.year].filter(Boolean).join(" · ");
  const href = p.upcoming ? "" : m.video || (m.photos[0] && m.photos[0].big) || m.preview || p.insta || m.poster || "";
  const action = p.upcoming ? t.card.upcoming : m.video ? t.card.watch : m.photos.length ? t.card.photos : m.preview ? t.card.watch : t.card.details;
  const release = p.upcoming && p.release ? releaseLabels(p.release, lang) : null;
  // dans un <button>, seul du contenu « phrasing » est autorisé : on passe en <span>
  const [H, P, D] = href ? ["h3", "p", "div"] : ["span", "span", "span"];

  const data = {
    "data-player": true,
    "data-title": title,
    "data-client": p.client,
    "data-prod": p.prod,
    "data-director": p.director,
    "data-release": release ? release.long : "",
    "data-role": role,
    "data-year": p.year,
    "data-insta": p.insta,
    "data-poster": m.poster,
    "data-preview": m.preview,
    "data-video": m.video,
    "data-videos": m.videos.map((v) => v.src).join("|"),
    "data-frames": m.videos.map((v) => v.frame).join("|"),
    "data-photos": m.photos.map((x) => x.big).join("|"),
    "data-thumbs": m.photos.map((x) => x.small).join("|")
  };

  let inner = "";
  if (m.preview) {
    inner = `<video${attrs({ src: m.preview, poster: m.poster, muted: true, playsinline: true, loop: true, preload: "none", "aria-hidden": "true", tabindex: "-1", disablepictureinpicture: true })}></video>`;
  } else if (m.poster) {
    const s = m.size || { w: 1280, h: 720 };
    inner = `<img${attrs({ src: m.poster, alt: "", width: s.w, height: s.h, loading: "lazy", decoding: "async" })}>`;
  }

  const body = `
        <${D} class="card__media">${inner}</${D}>
        <${D} class="card__veil"></${D}>
        <${D} class="card__cat">${esc(t.cats[p.cat] || p.cat)}</${D}>${release ? `
        <${D} class="card__badge">${esc(release.badge)}</${D}>` : ""}
        <${D} class="card__body">
          <${H} class="card__title"><span>${esc(title)}</span>${recDot}</${H}>
          <${P} class="card__meta">${esc(meta)}</${P}>
          <${P} class="card__role">${esc(role)}</${P}>
        </${D}>
        ${corners()}<span class="visually-hidden">, ${esc(action)}</span>`;

  const hit = href
    ? `<a class="card__hit"${attrs({ href, ...data })}>${body}\n      </a>`
    : `<button type="button" class="card__hit"${attrs(data)}>${body}\n      </button>`;

  const insta = p.insta
    ? `\n      <a class="card__insta" href="${esc(p.insta)}" target="_blank" rel="noopener" aria-label="${esc(t.card.insta)} : ${esc(title)} ${esc(t.newTab)}" title="${esc(t.card.insta)}">${ICON_INSTA}</a>`
    : "";

  return `    <article class="card${inner ? "" : " card--empty"}" data-cat="${esc(p.cat)}">
      ${hit}${insta}
    </article>`;
}

function header(lang, page, overlay) {
  const t = T[lang];
  const home = PAGES.home[lang];
  const other = lang === "fr" ? "en" : "fr";
  const switchTo = PAGES[page] ? PAGES[page][other] : PAGES.home[other];
  const langLinks = ["fr", "en"]
    .map((l) =>
      l === lang
        ? `<span lang="${l}" aria-current="true">${l.toUpperCase()}</span>`
        : `<a href="${switchTo}" hreflang="${l}" lang="${l}">${l.toUpperCase()}<span class="visually-hidden"> — ${l === "en" ? "English" : "Français"}</span></a>`
    )
    .join("");
  return `<header class="site-header${overlay ? " site-header--overlay" : ""}">
  <div class="site-header__inner">
    <a class="logo" href="${home}" aria-label="${esc(t.homeLabel)}">DLP${recDot}</a>
    <button type="button" class="burger" aria-expanded="false" aria-controls="nav" aria-label="${esc(t.menuOpen)}" data-label-open="${esc(t.menuOpen)}" data-label-close="${esc(t.menuClose)}"><span></span></button>
    <nav id="nav" class="nav" aria-label="${esc(t.navLabel)}">
      <ul class="nav__list">
        <li><a class="nav__link" href="${PAGES.projects[lang]}"${page === "projects" ? ' aria-current="page"' : ""}>${esc(t.nav.projects)}</a></li>
        <li><a class="nav__link" href="${home}#apropos">${esc(t.nav.about)}</a></li>
        <li><a class="nav__link" href="${home}#contact">${esc(t.nav.contact)}</a></li>
      </ul>
      <div class="lang" role="group" aria-label="${esc(t.langLabel)}">${langLinks}</div>
    </nav>
  </div>
</header>`;
}

function footer(lang) {
  const t = T[lang];
  return `<footer class="site-footer">
  <div class="container site-footer__inner">
    <p>${esc(t.footer[0])}</p>
    <p>${esc(t.footer[1])}</p>
    <p>&copy; <span data-current-year>${YEAR}</span></p>
  </div>
</footer>`;
}

function modal(lang) {
  const m = T[lang].modal;
  const row = (f) => `<div data-field="${f}"${f === "role" ? ' class="is-role"' : ""}><dt>${esc(m[f])}</dt><dd></dd></div>`;
  const labels = attrs({ "data-l-prev": m.prev, "data-l-next": m.next, "data-l-photo": m.photo, "data-l-film": m.film, "data-l-back": m.backToVideo });
  return `<dialog id="player" class="modal" aria-label="${esc(m.label)}"${labels}>
  <button type="button" class="modal__close" aria-label="${esc(m.close)}">${ICON_CLOSE}</button>
  <div class="modal__stage">
    <div class="modal__viewer">
      ${corners()}
      <div class="modal__media"></div>
    </div>
    <div class="modal__info">
      <h2 class="modal__title"></h2>
      <dl class="modal__meta">${["client", "director", "prod", "role", "year", "release"].map(row).join("")}</dl>
      <a class="modal__insta link-arrow" target="_blank" rel="noopener" hidden>${esc(m.insta)} <span aria-hidden="true">→</span></a>
    </div>
    <section class="modal__extra modal__films" hidden>
      <h3 class="eyebrow">${esc(m.films)}</h3>
      <ul class="thumbs"></ul>
    </section>
    <section class="modal__extra modal__photos" hidden>
      <h3 class="eyebrow">${esc(m.photos)}</h3>
      <ul class="thumbs"></ul>
    </section>
  </div>
</dialog>`;
}

function jsonLd(lang) {
  const t = T[lang];
  return JSON.stringify({
    "@context": "https://schema.org",
    "@type": "Person",
    name: "Matteo Delaportas",
    jobTitle: t.jobTitle,
    url: SITE + PAGES.home[lang],
    image: SITE + (exists("/assets/img/matteo.webp") ? "/assets/img/matteo.webp" : "/assets/img/og.jpg"),
    email: "mailto:" + CONTACT.email,
    telephone: CONTACT.phoneTel,
    address: { "@type": "PostalAddress", addressLocality: "Paris", addressCountry: "FR" },
    workLocation: { "@type": "Place", name: "Paris" },
    brand: { "@type": "Brand", name: "Delap Productions" },
    sameAs: [CONTACT.instagram, CONTACT.linkedin]
  }).replace(/</g, "\\u003c");
}

function layout({ lang, page, title, desc, body, overlay = false, bodyClass = "", noindex = false }) {
  const t = T[lang];
  const urls = PAGES[page];
  const canonical = urls ? SITE + urls[lang] : "";
  const og = SITE + "/assets/img/og.jpg";
  const alternates = urls
    ? `
  <link rel="alternate" hreflang="fr" href="${SITE + urls.fr}">
  <link rel="alternate" hreflang="en" href="${SITE + urls.en}">
  <link rel="alternate" hreflang="x-default" href="${SITE + urls.fr}">`
    : "";
  return `<!doctype html>
<html lang="${lang}" class="no-js">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(desc)}">${noindex || NOINDEX_ALL ? '\n  <meta name="robots" content="noindex">' : ""}${canonical ? `\n  <link rel="canonical" href="${canonical}">` : ""}${alternates}
  <meta name="theme-color" content="#111214">
  <meta name="color-scheme" content="dark">
  <link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
  <script>document.documentElement.className=document.documentElement.className.replace("no-js","js")</script>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;700&display=swap">
  <link rel="stylesheet" href="/assets/css/style.css">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Delap Productions — Matteo Delaportas">
  <meta property="og:locale" content="${t.locale}">
  <meta property="og:locale:alternate" content="${lang === "fr" ? T.en.locale : T.fr.locale}">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(desc)}">${canonical ? `\n  <meta property="og:url" content="${canonical}">` : ""}
  <meta property="og:image" content="${og}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="DLP · Matteo Delaportas">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${esc(title)}">
  <meta name="twitter:description" content="${esc(desc)}">
  <meta name="twitter:image" content="${og}">
  <script type="application/ld+json">${jsonLd(lang)}</script>
  <script src="/assets/js/main.js" defer></script>
</head>
<body${bodyClass ? ` class="${bodyClass}"` : ""}>
<a class="skip-link" href="#main">${esc(t.skip)}</a>
${header(lang, page, overlay)}
<main id="main" tabindex="-1">
${body}
</main>
${footer(lang)}
${modal(lang)}
</body>
</html>
`;
}

/* ---------- Pages ---------- */
function hero(lang) {
  const t = T[lang].home;
  const heroLoop = ifExists("/assets/video/hero-loop.mp4");
  const fallbackLoop = ifExists("/assets/video/kurzawa-phoenix-preview.mp4");
  const poster = ifExists("/assets/img/hero.webp") || ifExists("/assets/img/projets/kurzawa-phoenix.webp");
  const showreel = ifExists("/assets/video/showreel.mp4");
  if (!heroLoop) note("/assets/video/hero-loop.mp4  (boucle du hero, générée depuis le showreel)");
  if (!showreel) note("/assets/video/showreel.mp4  (showreel : le bouton est masqué tant qu'il manque)");

  const src = heroLoop || fallbackLoop;
  let mediaEl = "";
  if (src) {
    mediaEl = `<video class="hero__media"${attrs({ src, poster, autoplay: true, muted: true, playsinline: true, loop: true, preload: "auto", "aria-hidden": "true", tabindex: "-1", disablepictureinpicture: true, "data-autoplay": true })}></video>`;
  } else if (poster) {
    const s = webpSize(poster) || { w: 1920, h: 1080 };
    mediaEl = `<img class="hero__media"${attrs({ src: poster, alt: "", width: s.w, height: s.h, fetchpriority: "high" })}>`;
  }

  const showreelBtn = showreel
    ? `
      <a class="hero__showreel"${attrs({ href: showreel, "data-player": true, "data-title": T[lang].showreelTitle, "data-video": showreel, "data-poster": poster })}>
        <span class="play" aria-hidden="true">${ICON_PLAY}</span><span>${esc(t.showreel)}</span>
      </a>`
    : "";

  return `<section class="hero" aria-labelledby="hero-title">
  ${mediaEl}
  <div class="hero__veil"></div>
  ${corners()}
  <div class="hero__rec" aria-hidden="true">${recDot}<b>REC</b><span data-timecode>00:00:00:00</span></div>
  <div class="hero__content">
    <p class="eyebrow">${esc(t.eyebrow)}</p>
    <h1 id="hero-title" class="hero__title">Matteo Delaportas</h1>
    <p class="hero__text">${esc(t.text)}</p>${showreelBtn}
  </div>
</section>`;
}

function logos(lang) {
  const t = T[lang].home;
  const item = ([slug, name], hidden) => {
    const url = `/assets/img/logos/${slug}.svg`;
    if (exists(url)) {
      const r = svgRatio(url) || 3;
      return `<li class="logos__item logos__item--${slug}"><img${attrs({ src: url, alt: hidden ? "" : name, width: Math.round(32 * r), height: 32, loading: "lazy", decoding: "async" })}></li>`;
    }
    if (!hidden) note(`${url}  (logo ${name})`);
    return `<li class="logos__item"><span>${esc(name)}</span></li>`;
  };
  const list = (hidden) =>
    `<ul class="logos__list"${hidden ? ' aria-hidden="true"' : ""}>${LOGOS.map((l) => item(l, hidden)).join("")}</ul>`;
  return `<section class="logos" aria-labelledby="logos-title">
  <h2 id="logos-title" class="eyebrow logos__label">${esc(t.logos)}</h2>
  <div class="logos__viewport">
    <div class="logos__track">${list(false)}${list(true)}</div>
  </div>
</section>`;
}

function homePage(lang) {
  const t = T[lang].home;
  const featured = PROJECTS.filter((p) => p.featured).slice(0, 4);
  const photo = ifExists("/assets/img/matteo.webp");
  if (!photo) note("/assets/img/matteo.webp  (photo À propos, format 4/5)");
  const ps = photo ? webpSize(photo) || { w: 960, h: 1200 } : null;
  const small = ifExists("/assets/img/matteo-480.webp");
  const srcset = small ? `${small} 480w, ${photo} ${ps.w}w` : "";
  const photoEl = photo
    ? `<img${attrs({ src: photo, srcset, sizes: srcset ? "(min-width: 900px) 480px, calc(100vw - 40px)" : "", alt: t.about.photoAlt, width: ps.w, height: ps.h, loading: "lazy", decoding: "async" })}>`
    : `<span class="about__placeholder">${esc(t.about.photo)}</span>`;

  const body = `${hero(lang)}

${logos(lang)}

<section class="section work" aria-labelledby="work-title">
  <div class="container section__head">
    <h2 id="work-title" class="h2">${esc(t.recent)}</h2>
  </div>
  <div class="grid">
${featured.map((p) => card(p, lang)).join("\n")}
  </div>
  <div class="work__more">
    <a class="link-arrow" href="${PAGES.projects[lang]}">${esc(t.seeAll)} <span aria-hidden="true">→</span></a>
  </div>
</section>

<section id="apropos" class="section about-section" aria-labelledby="about-title">
  <div class="container about">
    <figure class="about__photo">
      ${photoEl}
      ${corners()}
    </figure>
    <div class="about__text">
      <p class="eyebrow">${esc(t.about.eyebrow)}</p>
      <h2 id="about-title" class="h2">${esc(t.about.title)}</h2>
${t.about.p.map((x) => `      <p>${esc(x)}</p>`).join("\n")}
      <ul class="tags">${t.about.tags.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
    </div>
  </div>
</section>

<section class="section section--alt" aria-labelledby="com-title">
  <div class="container">
    <div class="com">
      <p class="eyebrow">${esc(t.com.eyebrow)}</p>
      <h2 id="com-title" class="h2">${esc(t.com.title)}</h2>
      <p>${esc(t.com.text)}</p>
      <a class="btn" href="#contact">${esc(t.com.cta)}</a>
    </div>
  </div>
</section>

<section id="contact" class="contact" aria-labelledby="contact-title">
  <div class="container">
    <h2 id="contact-title" class="contact__title">${esc(t.contact.title)}</h2>
    <p class="contact__lead">${esc(t.contact.lead)}</p>
    <ul class="contact__direct" aria-label="${esc(t.contact.direct)}">
      <li><a href="mailto:${CONTACT.email}">${CONTACT.email}</a></li>
      <li><a href="tel:${CONTACT.phoneTel}">${CONTACT.phoneDisplay}</a></li>
    </ul>
    <ul class="contact__social" aria-label="${esc(t.contact.social)}">
      <li><a href="${CONTACT.instagram}" target="_blank" rel="noopener">Instagram<span class="visually-hidden"> ${esc(T[lang].newTab)}</span></a></li>
      <li><a href="${CONTACT.linkedin}" target="_blank" rel="noopener">LinkedIn<span class="visually-hidden"> ${esc(T[lang].newTab)}</span></a></li>
      <li><a href="${CONTACT.whatsapp}" target="_blank" rel="noopener">WhatsApp<span class="visually-hidden"> ${esc(T[lang].newTab)}</span></a></li>
    </ul>
  </div>
</section>`;

  return layout({ lang, page: "home", title: t.title, desc: t.desc, body, overlay: true, bodyClass: "home" });
}

function projectsPage(lang) {
  const t = T[lang].projects;
  const cats = T[lang].cats;
  // du plus récent au plus ancien (tri stable : l'ordre de projects.js départage)
  // « à venir » d'abord, puis du plus récent au plus ancien (l'ordre de projects.js départage)
  const all = PROJECTS.map((p, i) => [p, i])
    .sort((a, b) => (b[0].upcoming ? 1 : 0) - (a[0].upcoming ? 1 : 0) || (b[0].year || 0) - (a[0].year || 0) || a[1] - b[1])
    .map(([p]) => p);
  const n = all.length;
  const body = `<div class="page-head">
  <div class="container">
    <p class="eyebrow">${esc(t.eyebrow)}</p>
    <h1>${esc(t.h1)}</h1>
    <div class="filters" role="group" aria-label="${esc(t.filtersLabel)}">
      ${FILTERS.map((f) => `<button type="button" class="filter" data-filter="${f}" aria-pressed="${f === "ALL"}">${esc(T[lang].filterLabels[f] || cats[f])}</button>`).join("\n      ")}
      <span class="filters__count" aria-live="polite" data-singular="${esc(t.one)}" data-plural="${esc(t.many)}">${n} ${esc(n > 1 ? t.many : t.one)}</span>
    </div>
  </div>
</div>
<div class="grid grid--all">
${all.map((p) => card(p, lang)).join("\n")}
</div>`;
  return layout({ lang, page: "projects", title: t.title, desc: t.desc, body, bodyClass: "projects-page" });
}

function notFoundPage() {
  const body = `<section class="notfound">
  <div class="container">
    <div class="notfound__frame">
      ${corners()}
      <p class="notfound__code" aria-hidden="true">${recDot}<span>404 · 00:00:00:00</span></p>
      <h1>Plan introuvable.</h1>
      <p>Cette page n'existe pas ou a été déplacée.</p>
      <p lang="en">This page doesn't exist or has moved.</p>
      <div class="links">
        <a class="link-arrow" href="/">Retour à l'accueil <span aria-hidden="true">→</span></a>
        <a class="link-arrow" href="/projets/">Réalisations <span aria-hidden="true">→</span></a>
        <a class="link-arrow" href="/en/" lang="en">English home <span aria-hidden="true">→</span></a>
      </div>
    </div>
  </div>
</section>`;
  return layout({
    lang: "fr",
    page: null,
    title: "Page introuvable — Matteo Delaportas",
    desc: "Cette page n'existe pas.",
    body,
    noindex: true
  });
}

function sitemap() {
  const urls = Object.values(PAGES).flatMap((u) =>
    ["fr", "en"].map(
      (l) => `  <url>
    <loc>${SITE + u[l]}</loc>
    <lastmod>${BUILD_DATE}</lastmod>
    <xhtml:link rel="alternate" hreflang="fr" href="${SITE + u.fr}"/>
    <xhtml:link rel="alternate" hreflang="en" href="${SITE + u.en}"/>
    <xhtml:link rel="alternate" hreflang="x-default" href="${SITE + u.fr}"/>
  </url>`
    )
  );
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.join("\n")}
</urlset>
`;
}

/* ---------- Écriture ---------- */
/* ---------- Contrôles (le build échoue si une page est incohérente) ---------- */
function check(rel, html) {
  if (!rel.endsWith(".html")) return;
  const errors = [];
  const cards = html.match(/<article class="card[\s\S]*?<\/article>/g) || [];
  cards.forEach((c, i) => {
    const id = (c.match(/data-title="([^"]*)"/) || [, `carte n°${i + 1}`])[1];
    const m = c.match(/class="card__title"><span>([^<]*)<\/span>/);
    if (!m || !m[1].trim()) errors.push(`carte sans titre (${id})`);
    if (!/class="card__cat">[^<]+</.test(c)) errors.push(`carte sans catégorie (${id})`);
  });
  // l'année du footer est mise à jour en JS : son attribut doit être unique dans la page
  const years = (html.match(/data-current-year/g) || []).length;
  if (years !== 1) errors.push(`data-current-year présent ${years} fois (attendu : 1)`);
  if (errors.length) {
    console.error(`\nERREUR dans ${rel} :\n  - ${errors.join("\n  - ")}`);
    process.exit(1);
  }
}

/* ---------- Chemins : racine (delapproductions.fr) ET sous-dossier (/delapproductions/) ----------
   Les composants écrivent des chemins absolus « /assets/... » ; on les rend relatifs à la page
   au moment de l'écriture, pour que le même site fonctionne à la racine d'un domaine comme dans
   un sous-dossier GitHub Pages. La 404 (servie à n'importe quelle profondeur) reçoit une balise
   <base> calculée au chargement. Les URL absolues https://delapproductions.fr (canonical, og,
   sitemap) ne sont pas touchées. */
const SUBFOLDER = "/delapproductions/";
function relativize(rel, html) {
  if (!rel.endsWith(".html")) return html;
  const depth = rel.split("/").length - 1;
  const is404 = rel === "404.html";
  const up = is404 || depth === 0 ? "./" : "../".repeat(depth);
  const fix = (u) => (u.startsWith("/") && !u.startsWith("//") ? up + u.slice(1) : u);
  // href, src, poster et data-* (les data-* peuvent contenir une liste « /a|/b »)
  html = html.replace(/(\s(?:href|src|poster|data-[a-z-]+)=")(\/[^"]*)"/g, (m, a, v) => a + v.split("|").map(fix).join("|") + '"');
  // srcset : « /a.webp 800w, /b.webp 1920w »
  html = html.replace(/(\ssrcset=")([^"]*)"/g, (m, a, v) => a + v.split(/,\s*/).map(fix).join(", ") + '"');
  if (is404) {
    const base = `<script>document.write('<base href="'+(location.pathname.indexOf("${SUBFOLDER}")===0?"${SUBFOLDER}":"/")+'">')</script>`;
    html = html.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n  ' + base);
  }
  return html;
}

function write(rel, content) {
  check(rel, content);
  content = relativize(rel, content);
  const f = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, content);
  console.log("  écrit  " + rel);
}

console.log("Build Delap Productions");
write("index.html", homePage("fr"));
write("projets/index.html", projectsPage("fr"));
write("en/index.html", homePage("en"));
write("en/projects/index.html", projectsPage("en"));
write("404.html", notFoundPage());
write("sitemap.xml", sitemap());
write("robots.txt", `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);

if (missing.size) {
  console.log(`\nMédias manquants (remplacés proprement par un repli) : ${missing.size}`);
  [...missing].sort().forEach((m) => console.log("  - " + m));
}
console.log("\nOK.");
