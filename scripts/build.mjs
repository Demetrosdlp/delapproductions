#!/usr/bin/env node
/*
 * Build statique du site (Node, sans dépendance).
 *   node scripts/build.mjs
 *
 * Lit /data/projects.json (source unique), vérifie quels médias existent
 * (logos, miniatures, aperçus, vidéos, photo, showreel) et génère :
 *   /index.html, /projets/index.html, /en/index.html, /en/projects/index.html,
 *   /projets/<id>/index.html, /en/projects/<id>/index.html (une page par projet),
 *   /404.html, /sitemap.xml, /robots.txt
 * Contrôles bloquants : titres <= 60 car., descriptions <= 155 car. et uniques,
 * JSON-LD valide, liens internes existants.
 */
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { loadProjects, hiddenFileStems, embedSrc, ProjectsError } from "./lib/projects.mjs";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "https://delapproductions.fr";
// Période provisoire (adresse github.io) : aucune page indexée par les moteurs.
// À passer à false au moment de la bascule sur delapproductions.fr.
const NOINDEX_ALL = false;
const BUILD_DATE = new Date().toISOString().slice(0, 10);
const YEAR = new Date().getFullYear();

/* ---------- Données ---------- */
// data/projects.json est la source unique ; s'il est invalide, le build s'arrête avec un message
// lisible et rien n'est publié (annotations d'erreur dans GitHub Actions).
let PROJECTS, HIDDEN;
try {
  PROJECTS = loadProjects();
  HIDDEN = hiddenFileStems();
} catch (e) {
  if (!(e instanceof ProjectsError)) throw e;
  console.error("\nERREUR — " + e.message + "\n\nRien n'a été construit ni publié. Corrigez data/projects.json (schéma : data/SCHEMA.md).");
  if (process.env.GITHUB_ACTIONS) for (const p of e.problems) console.log(`::error file=data/projects.json,title=data/projects.json invalide::${p.replace(/\n/g, " ")}`);
  process.exit(1);
}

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
  ["nike", "Nike"], ["nfl", "NFL"], ["psg", "Paris Saint-Germain"], ["mcdonalds", "McDonald's"], ["redbull", "Red Bull"],
  ["adobe", "Adobe"], ["crocs", "Crocs"], ["leboncoin", "Leboncoin"], ["asics", "Asics"], ["zalando", "Zalando"],
  ["highsnobiety", "Highsnobiety"], ["celio", "Celio"], ["warner", "Warner"], ["kappa", "Kappa"]
  // ["juliette-has-a-gun", "Juliette Has A Gun"],  // en attente d'un SVG
  // ["louboutin", "Louboutin"],                    // en attente d'un SVG
];

// Filtres de la page Projets. Un filtre n'apparaît que si au moins un projet de cette catégorie est affiché
// (13/12 : catégorie « TV » ajoutée, visible dès le premier projet TV).
const FILTERS = ["ALL", "PUB", "WEB", "CLIP", "TV"];

const PAGES = {
  home: { fr: "/", en: "/en/" },
  projects: { fr: "/projets/", en: "/en/projects/" },
  com: { fr: "/com-evenementiel/", en: "/en/comms-events/" }
};
// Rubrique secondaire « Com & événementiel » (data/com.json) : un rôle par groupe, aucune date.
const COM = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "com.json"), "utf8"));
const projectUrls = (p) => ({ fr: `/projets/${p.id}/`, en: `/en/projects/${p.id}/` });

// Ordre des réalisations (page Projets, précédent / suivant) :
// « à venir » d'abord, puis du plus récent au plus ancien (l'ordre de data/projects.json départage)
// Tri « Par poste » (ordre par défaut de la page Réalisations, et de précédent / suivant) :
// « à venir » en tête, puis rang du poste, puis du plus récent au plus ancien, puis titre A → Z
const collator = (lang) => new Intl.Collator(lang === "en" ? "en" : "fr", { sensitivity: "base", numeric: true });
const byKey = (a, b) => (b.dateKey || "").localeCompare(a.dateKey || "");
const byRole = (lang) => (a, b) =>
  (b.upcoming ? 1 : 0) - (a.upcoming ? 1 : 0) || a.roleRank - b.roleRank ||
  byKey(a, b) || collator(lang).compare(a.title[lang] || a.title.fr, b.title[lang] || b.title.fr);
// Tri par défaut (09/12, demande de Matteo) : « à venir » en tête, puis du plus récent au plus ancien
// (mois de réalisation ; sinon l'année), puis titre A → Z
const byDate = (lang) => (a, b) =>
  (b.upcoming ? 1 : 0) - (a.upcoming ? 1 : 0) || byKey(a, b) ||
  collator(lang).compare(a.title[lang] || a.title.fr, b.title[lang] || b.title.fr);
const ORDERED = [...PROJECTS].sort(byDate("fr"));

/* Date affichée : « Septembre 2026 » (mois de réalisation), sinon l'année seule */
function dateLabel(p, lang, lower = false) {
  if (!p.month) return p.year ? String(p.year) : "";
  const d = new Date(p.month + "-15T12:00:00Z");
  const s = new Intl.DateTimeFormat(lang === "fr" ? "fr-FR" : "en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(d);
  return lower && lang === "fr" ? s : s.charAt(0).toUpperCase() + s.slice(1);
}

const PERSON_ID = SITE + "/#matteo";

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
    cats: { PUB: "Pub", WEB: "Créateurs", CLIP: "Clip", TV: "TV", ALL: "Tous" },
    filterLabels: { CLIP: "Clips" },
    sort: {
      label: "Trier par",
      options: { poste: "Par poste", recent: "Plus récents", ancien: "Plus anciens", az: "A → Z", client: "Par client" },
      announce: { poste: "triés par poste", recent: "triés du plus récent au plus ancien", ancien: "triés du plus ancien au plus récent", az: "triés par titre, de A à Z", client: "triés par client" },
      upcoming: "À venir"
    },
    home: {
      title: "Matteo Delaportas, directeur de production freelance Paris",
      desc: "Matteo Delaportas, directeur de production freelance à Paris (line producer) : publicité, clips, contenus de marque et créateurs. Coordination et régie.",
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
          "Budget, équipes, lieux, autorisations, logistique : je prends en charge tout ce qui permet au réalisateur de se concentrer sur l'image. Selon les projets, j'interviens comme directeur de production, coordinateur de production ou régisseur.",
          "Basé à Paris, disponible en France et à l'international."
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
      title: "Réalisations · Matteo Delaportas, production Paris",
      desc: "Publicités, clips et contenus de créateurs : Nike x NFL, PSG, McDonald's, Red Bull, Inoxtag, Joyca… Matteo Delaportas, directeur de production à Paris.",
      eyebrow: "Projets",
      h1: "Réalisations",
      filtersLabel: "Filtrer les projets",
      one: "projet",
      many: "projets"
    },
    card: { watch: "lire la vidéo", photos: "voir les photos", details: "voir la fiche", upcoming: "à venir", insta: "Voir sur Instagram", prod: "Prod :", agency: "Agence :" },
    modal: {
      label: "Lecteur vidéo",
      close: "Fermer",
      client: "Client",
      agency: "Agence",
      director: "Réalisation",
      prod: "Production",
      role: "Mon rôle",
      release: "Sortie",
      year: "Date",
      insta: "Voir les crédits sur Instagram",
      photos: "Photos",
      films: "Films",
      film: "Film",
      prev: "Photo précédente",
      next: "Photo suivante",
      photo: "Photo",
      backToVideo: "Revenir à la vidéo"
    },
    project: {
      home: "Accueil",
      work: "Réalisations",
      back: "Retour aux réalisations",
      prev: "Projet précédent",
      next: "Projet suivant",
      insta: "Voir les crédits complets sur Instagram",
      films: "Les films",
      film: "Film",
      photos: "Photos",
      photo: "Photo",
      openPhoto: "Agrandir la photo",
      poster: "Image du projet"
    },
    comPage: {
      link: "Com & événementiel",
      title: "Com & événementiel · Matteo Delaportas, Paris",
      desc: "Ghostwriting LinkedIn et X, content et community management, événementiel : les autres projets de Matteo Delaportas, à Paris.",
      eyebrow: "À côté des tournages",
      text: "Ghostwriting LinkedIn et X, content management et community management pour des marques, des lieux et des événements.",
      photo: "Photo",
      back: "Voir les projets de production"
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
    cats: { PUB: "Ad", WEB: "Creators", CLIP: "Music video", TV: "TV", ALL: "All" },
    filterLabels: { CLIP: "Music videos" },
    sort: {
      label: "Sort by",
      options: { poste: "By role", recent: "Newest", ancien: "Oldest", az: "A → Z", client: "By client" },
      announce: { poste: "sorted by role", recent: "sorted newest first", ancien: "sorted oldest first", az: "sorted by title, A to Z", client: "sorted by client" },
      upcoming: "Coming soon"
    },
    home: {
      title: "Matteo Delaportas, freelance line producer in Paris",
      desc: "Matteo Delaportas, freelance line producer in Paris: commercials, music videos, branded and creator content. Production coordinator, location manager.",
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
          "Budget, crew, locations, permits, logistics: I handle everything that lets the director focus on the picture. Depending on the project, I work as line producer, production coordinator or location manager.",
          "Based in Paris, available across France and internationally."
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
      title: "Work · Matteo Delaportas, line producer in Paris",
      desc: "Commercials, music videos and creator content: Nike x NFL, PSG, McDonald's, Red Bull, Inoxtag, Joyca… Matteo Delaportas, line producer in Paris.",
      eyebrow: "Projects",
      h1: "Work",
      filtersLabel: "Filter projects",
      one: "project",
      many: "projects"
    },
    card: { watch: "play video", photos: "view photos", details: "view details", upcoming: "coming soon", insta: "View on Instagram", prod: "Prod:", agency: "Agency:" },
    modal: {
      label: "Video player",
      close: "Close",
      client: "Client",
      agency: "Agency",
      director: "Director",
      prod: "Production",
      role: "My role",
      release: "Release",
      year: "Date",
      insta: "See credits on Instagram",
      photos: "Photos",
      films: "Films",
      film: "Film",
      prev: "Previous photo",
      next: "Next photo",
      photo: "Photo",
      backToVideo: "Back to the video"
    },
    project: {
      home: "Home",
      work: "Work",
      back: "Back to all work",
      prev: "Previous project",
      next: "Next project",
      insta: "See full credits on Instagram",
      films: "The films",
      film: "Film",
      photos: "Photos",
      photo: "Photo",
      openPhoto: "Enlarge photo",
      poster: "Project still"
    },
    comPage: {
      link: "Comms & events",
      title: "Comms & events · Matteo Delaportas, Paris",
      desc: "LinkedIn and X ghostwriting, content and community management, events: other projects by Matteo Delaportas, based in Paris.",
      eyebrow: "Beyond the shoots",
      text: "LinkedIn and X ghostwriting, content management and community management for brands, venues and events.",
      photo: "Photo",
      back: "See production work"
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
/* Étiquette d'un projet « upcoming » : date si releaseDate, sinon « Prochainement » */
const upcomingLabels = (p, lang) =>
  !p.upcoming ? null : p.release ? releaseLabels(p.release, lang) : { badge: lang === "fr" ? "PROCHAINEMENT" : "COMING SOON", long: "" };

/* « Indépendant » n'est pas une boîte de production : formulé à part, jamais déclaré comme organisation */
const isIndependent = (prod) => /^ind[ée]pendant/i.test(prod || "");
const prodLabel = (p, lang) => (isIndependent(p.prod) ? (lang === "fr" ? "Indépendant" : "Independent") : p.prod);

/* ---------- Composants ---------- */
const metaLines = (p, lang) => {
  const c = T[lang].card;
  const pro = [p.prod && `${c.prod} ${prodLabel(p, lang)}`, p.agency && `${c.agency} ${p.agency}`].filter(Boolean).join(" · ");
  return { main: [p.client, dateLabel(p, lang)].filter(Boolean).join(" · "), pro };
};

/* Carte : la vignette ouvre la fenêtre vidéo (lien vers le média si JS absent),
   le titre mène à la page du projet. Deux liens distincts, jamais imbriqués. */
function card(p, lang, H = "h3", eager = false) {
  const t = T[lang];
  const m = media(p);
  const title = p.title[lang] || p.title.fr;
  const role = p.role[lang] || p.role.fr;
  const meta = metaLines(p, lang);
  const page = projectUrls(p)[lang];
  const href = p.upcoming ? page : m.video || (m.photos[0] && m.photos[0].big) || (p.embed ? page : m.preview) || page;
  const action = p.upcoming ? t.card.upcoming : m.video || p.embedSrc ? t.card.watch : m.photos.length ? t.card.photos : m.preview ? t.card.watch : t.card.details;
  const release = upcomingLabels(p, lang);
  const data = p.upcoming ? {} : playerData(p, lang, m);

  // image fixe toujours présente (affichée tout de suite, image principale pour le LCP),
  // l'aperçu vidéo apparaît par-dessus quand il joue réellement
  let inner = "";
  if (m.poster) {
    const s = m.size || { w: 1280, h: 720 };
    inner = `<img${attrs({ class: "card__poster", src: m.poster, alt: "", width: s.w, height: s.h, loading: eager ? "eager" : "lazy", fetchpriority: eager ? "high" : "", decoding: "async" })}>`;
  }
  if (!m.poster) {
    inner = `<span class="cover-fallback" aria-hidden="true"><span class="cover-fallback__title">${esc(title)}</span></span>`;
  }
  if (m.preview) {
    inner += `<video${attrs({ src: m.preview, muted: true, playsinline: true, loop: true, preload: "none", "aria-hidden": "true", tabindex: "-1", disablepictureinpicture: true })}></video>`;
  }

  const hit = `<a class="card__hit"${attrs({ href, ...data })}>
        <span class="card__media">${inner}</span>
        <span class="card__veil"></span>
        <span class="card__cat">${esc(t.cats[p.cat] || p.cat)}</span>${release ? `
        <span class="card__badge">${esc(release.badge)}</span>` : ""}
        ${corners()}<span class="visually-hidden">${esc(title)}, ${esc(action)}</span>
      </a>`;

  const insta = p.insta
    ? `
      <a class="card__insta" href="${esc(p.insta)}" target="_blank" rel="noopener" aria-label="${esc(t.card.insta)} : ${esc(title)} ${esc(t.newTab)}" title="${esc(t.card.insta)}">${ICON_INSTA}</a>`
    : "";

  const sortData = attrs({ "data-rank": p.roleRank, "data-year": p.year || "", "data-date": p.dateKey, "data-title": title, "data-client": p.client, "data-upcoming": p.upcoming ? "1" : "" });
  return `    <article class="card${m.poster ? "" : " card--empty"}" data-cat="${esc(p.cat)}"${sortData}>
      ${hit}
      <div class="card__body">
        <${H} class="card__title"><a href="${page}">${esc(title)}</a>${recDot}</${H}>
        <p class="card__meta">${esc(meta.main)}</p>${meta.pro ? `
        <p class="card__meta card__meta--pro">${esc(meta.pro)}</p>` : ""}
        <p class="card__role">${esc(role)}</p>
      </div>${insta}
    </article>`;
}

/* Attributs lus par la fenêtre vidéo (main.js) */
function playerData(p, lang, m) {
  const release = upcomingLabels(p, lang);
  return {
    "data-player": true,
    "data-title": p.title[lang] || p.title.fr,
    "data-client": p.client,
    "data-agency": p.agency,
    "data-prod": prodLabel(p, lang),
    "data-director": p.director,
    "data-release": release ? release.long : "",
    "data-role": p.role[lang] || p.role.fr,
    "data-year": dateLabel(p, lang),
    "data-insta": p.insta,
    "data-poster": m.poster,
    "data-preview": m.preview,
    "data-video": m.video,
    "data-embed": p.upcoming ? "" : p.embedSrc,      // lecteur YouTube / Vimeo (09/12)
    "data-videos": m.videos.map((v) => v.src).join("|"),
    "data-frames": m.videos.map((v) => v.frame).join("|"),
    "data-audios": m.videos.map((v) => (hasAudio(v.src) ? "1" : "0")).join("|"),
    "data-photos": m.photos.map((x) => x.big).join("|"),
    "data-thumbs": m.photos.map((x) => x.small).join("|")
  };
}

function header(lang, page, overlay, urls) {
  const t = T[lang];
  const home = PAGES.home[lang];
  const other = lang === "fr" ? "en" : "fr";
  const switchTo = urls ? urls[other] : PAGES[page] ? PAGES[page][other] : PAGES.home[other];
  const langLinks = ["fr", "en"]
    .map((l) =>
      l === lang
        ? `<span lang="${l}" aria-current="true">${l.toUpperCase()}</span>`
        : `<a href="${switchTo}" hreflang="${l}" lang="${l}">${l.toUpperCase()}<span class="visually-hidden"> — ${l === "en" ? "English" : "Français"}</span></a>`
    )
    .join("");
  return `<header class="site-header${overlay ? " site-header--overlay" : ""}">
  <div class="site-header__inner">
    <a class="logo" href="${home}" aria-label="DLP · ${esc(t.homeLabel)}">DLP${recDot}</a>
    <button type="button" class="burger" aria-expanded="false" aria-controls="nav" aria-label="${esc(t.menuOpen)}" data-label-open="${esc(t.menuOpen)}" data-label-close="${esc(t.menuClose)}"><span></span></button>
    <nav id="nav" class="nav" aria-label="${esc(t.navLabel)}">
      <ul class="nav__list">
        <li><a class="nav__link" href="${PAGES.projects[lang]}"${page === "projects" ? ' aria-current="page"' : ""}>${esc(t.nav.projects)}</a></li>
        <li><a class="nav__link" href="${PAGES.com[lang]}"${page === "com" ? ' aria-current="page"' : ""}>${esc(t.comPage.link)}</a></li>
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
    <p><a class="site-footer__link" href="${PAGES.com[lang]}">${esc(t.comPage.link)}</a></p>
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
      <dl class="modal__meta">${["client", "agency", "prod", "director", "role", "year", "release"].map(row).join("")}</dl>
      <a class="modal__insta link-arrow" href="${CONTACT.instagram}" target="_blank" rel="noopener" hidden>${esc(m.insta)} <span aria-hidden="true">→</span></a>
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

/* ---------- Données structurées (JSON-LD) ---------- */
const abs = (u) => (u ? (u.startsWith("http") ? u : SITE + u) : "");

function personLd(lang) {
  const t = T[lang];
  return {
    "@type": "Person",
    "@id": PERSON_ID,
    name: "Matteo Delaportas",
    jobTitle: t.jobTitle,
    url: SITE + PAGES.home[lang],
    image: abs(exists("/assets/img/matteo.webp") ? "/assets/img/matteo.webp" : "/assets/img/og.jpg"),
    email: "mailto:" + CONTACT.email,
    telephone: CONTACT.phoneTel,
    address: { "@type": "PostalAddress", addressLocality: "Paris", addressCountry: "FR" },
    workLocation: { "@type": "Place", name: "Paris" },
    knowsAbout: lang === "fr"
      ? ["Direction de production", "Coordination de production", "Régie", "Publicité", "Clips", "Contenu de marque"]
      : ["Line production", "Production coordination", "Location management", "Commercials", "Music videos", "Branded content"],
    brand: { "@type": "Brand", name: "Delap Productions" },
    sameAs: [CONTACT.instagram, CONTACT.linkedin]
  };
}

function homeLd(lang) {
  return [
    personLd(lang),
    {
      "@type": "WebSite",
      "@id": SITE + "/#website",
      name: "Delap Productions — Matteo Delaportas",
      url: SITE + "/",
      inLanguage: ["fr-FR", "en"],
      publisher: { "@id": PERSON_ID }
    }
  ];
}

/* Date de mise en ligne d'un fichier : premier commit qui l'a ajouté (sinon date du fichier) */
const gitDates = new Map();
function firstPublished(url) {
  if (gitDates.has(url)) return gitDates.get(url);
  let d = "";
  try {
    d = execFileSync("git", ["log", "--diff-filter=A", "--follow", "--format=%aI", "--", url.replace(/^\//, "")], { cwd: ROOT, encoding: "utf8" })
      .trim().split("\n").pop() || "";
  } catch {}
  if (!d) d = fs.statSync(fileOf(url)).mtime.toISOString();
  gitDates.set(url, d);
  return d;
}

/* Piste audio présente dans un MP4 ? (boîte hdlr de type « soun » ; fichiers en faststart : moov au début) */
const audioCache = new Map();
function hasAudio(url) {
  if (!url) return false;
  if (audioCache.has(url)) return audioCache.get(url);
  let ok = false;
  try {
    const fd = fs.openSync(fileOf(url), "r");
    const buf = Buffer.alloc(Math.min(fs.fstatSync(fd).size, 4 * 1024 * 1024));
    fs.readSync(fd, buf, 0, buf.length, 0);
    fs.closeSync(fd);
    for (let i = buf.indexOf("hdlr"); i >= 0; i = buf.indexOf("hdlr", i + 4)) {
      if (buf.toString("ascii", i + 12, i + 16) === "soun") { ok = true; break; }
    }
  } catch {}
  audioCache.set(url, ok);
  return ok;
}

/* Durée d'un MP4 (boîte mvhd), en format ISO 8601 (PT1M3S) */
function mp4Duration(url) {
  try {
    const b = fs.readFileSync(fileOf(url));
    const i = b.indexOf("mvhd");
    if (i < 0) return "";
    const v = b[i + 4];
    const scale = v === 1 ? b.readUInt32BE(i + 24) : b.readUInt32BE(i + 16);
    const dur = v === 1 ? Number(b.readBigUInt64BE(i + 28)) : b.readUInt32BE(i + 20);
    const sec = Math.round(dur / scale);
    return `PT${sec >= 60 ? Math.floor(sec / 60) + "M" : ""}${sec % 60}S`;
  } catch { return ""; }
}

function projectLd(p, lang, m, desc, url, ogImage) {
  const t = T[lang];
  const title = p.title[lang] || p.title.fr;
  const role = p.role[lang] || p.role.fr;
  const work = {
    "@type": "CreativeWork",
    "@id": url + "#oeuvre",
    name: title,
    description: desc,
    url,
    inLanguage: lang === "fr" ? "fr-FR" : "en",
    genre: t.cats[p.cat] || p.cat,
    image: ogImage,
    contributor: { "@type": "Role", roleName: role, contributor: { "@id": PERSON_ID, "@type": "Person", name: "Matteo Delaportas" } }
  };
  if (p.month || p.year) work.dateCreated = p.month || String(p.year);
  if (p.prod && !isIndependent(p.prod)) work.productionCompany = { "@type": "Organization", name: p.prod };
  if (p.client) work.sponsor = { "@type": "Organization", name: p.client };
  if (p.director) work.director = { "@type": "Person", name: p.director };
  const graph = [work];
  if (m.video) {
    const video = {
      "@type": "VideoObject",
      "@id": url + "#video",
      name: title,
      description: desc,
      thumbnailUrl: [abs(m.poster || ogImage)],
      uploadDate: firstPublished(m.video),
      contentUrl: abs(m.video)
    };
    const d = mp4Duration(m.video);
    if (d) video.duration = d;
    work.video = { "@id": video["@id"] };
    graph.push(video);
  }
  graph.push({
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: t.project.home, item: SITE + PAGES.home[lang] },
      { "@type": "ListItem", position: 2, name: t.project.work, item: SITE + PAGES.projects[lang] },
      { "@type": "ListItem", position: 3, name: title, item: url }
    ]
  });
  return graph;
}

const ldScript = (graph) =>
  `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c")}</script>`;

function layout({ lang, page, urls, title, desc, body, overlay = false, bodyClass = "", noindex = false, ogImage, ogImageAlt, ogType = "website", ld = [], preload = "" }) {
  const t = T[lang];
  urls = urls || PAGES[page];
  const canonical = urls ? SITE + urls[lang] : "";
  const og = abs(ogImage || "/assets/img/og.jpg");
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
  <link rel="preload" href="/assets/fonts/space-grotesk-latin.woff2" as="font" type="font/woff2" crossorigin>${[].concat(preload || []).filter(Boolean).map((u) => `\n  <link rel="preload" href="${u}" as="image" fetchpriority="high">`).join("")}
  <link rel="stylesheet" href="/assets/css/style.css">
  <meta property="og:type" content="${ogType}">
  <meta property="og:site_name" content="Delap Productions — Matteo Delaportas">
  <meta property="og:locale" content="${t.locale}">
  <meta property="og:locale:alternate" content="${lang === "fr" ? T.en.locale : T.fr.locale}">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(desc)}">${canonical ? `\n  <meta property="og:url" content="${canonical}">` : ""}
  <meta property="og:image" content="${og}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="${esc(ogImageAlt || "DLP · Matteo Delaportas")}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${esc(title)}">
  <meta name="twitter:description" content="${esc(desc)}">
  <meta name="twitter:image" content="${og}">${ld.length ? "\n  " + ldScript(ld) : ""}
  <script src="/assets/js/main.js" defer></script>
</head>
<body${bodyClass ? ` class="${bodyClass}"` : ""}>
<a class="skip-link" href="#main">${esc(t.skip)}</a>
${header(lang, page, overlay, urls)}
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
      <a class="hero__showreel"${attrs({ href: showreel, "data-player": true, "data-title": T[lang].showreelTitle, "data-video": showreel, "data-audios": hasAudio(showreel) ? "1" : "0", "data-poster": poster })}>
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

  return layout({ lang, page: "home", title: t.title, desc: t.desc, body, overlay: true, bodyClass: "home", ld: homeLd(lang), preload: ifExists("/assets/img/hero.webp") });
}

/* Rubrique secondaire : petites cartes (affiche 4:5, titre dessous), sans page de détail */
function comPage(lang) {
  const t = T[lang].comPage;
  const tr = (o) => (o && (o[lang] || o.fr)) || "";
  const mini = (p, group) => {
    const img = `/assets/img/com/${p.id}.webp`;
    if (!exists(img)) note(`${img}  (affiche ${p.id})`);
    const s = webpSize(img) || { w: 720, h: 900 };
    const title = tr(p.title);
    const src = embedSrc(p.embed);
    const poster = `<img src="${img}" alt="" width="${s.w}" height="${s.h}" loading="lazy" decoding="async">${corners()}`;
    // vidéo : le lecteur YouTube s'ouvre dans la fenêtre du site, au clic seulement
    const visual = src
      ? `<a class="mini__media"${attrs({ href: p.embed, "data-player": true, "data-title": title, "data-role": tr(group.role), "data-poster": img, "data-embed": src })}>${poster}<span class="mini__play">${ICON_PLAY}</span><span class="visually-hidden">${esc(title)}, ${esc(T[lang].card.watch)}</span></a>`
      : `<div class="mini__media">${poster}</div>`;
    const photos = (p.photos || []).map((n, i) => `<li><a${attrs({ href: `/assets/img/com/${n}.webp`, "data-player": true, "data-title": title, "data-role": tr(group.role), "data-start": String(i), "data-photos": p.photos.map((x) => `/assets/img/com/${x}.webp`).join("|") })}><img src="/assets/img/com/${n}.webp" alt="${esc(`${title}, ${t.photo.toLowerCase()} ${i + 1}`)}" loading="lazy" decoding="async"></a></li>`).join("");
    return `      <li class="mini">
        ${visual}
        <h3 class="mini__title">${esc(title)}</h3>${tr(p.sub) ? `
        <p class="mini__sub">${esc(tr(p.sub))}</p>` : ""}${photos ? `
        <ul class="mini__photos">${photos}</ul>` : ""}
      </li>`;
  };
  const block = (g) => `  <section class="minis${g.projects.length === 1 ? " minis--solo" : ""}" aria-labelledby="g-${g.id}">
    <h2 id="g-${g.id}" class="minis__title">${esc(tr(g.title))}</h2>
    <p class="minis__role">${esc(tr(g.role))}</p>
    <ul class="minis__grid">
${g.projects.map((p) => mini(p, g)).join("\n")}
    </ul>
  </section>`;
  const body = `<div class="container com-page">
  <p class="eyebrow">${esc(t.eyebrow)}</p>
  <h1 class="com-page__title">${esc(t.link)}</h1>
  <p class="lead com-page__lead">${esc(t.text)}</p>
<div class="minis-wrap">
${COM.groups.map(block).join("\n")}
</div>
  <a class="link-arrow" href="${PAGES.projects[lang]}">${esc(t.back)} <span aria-hidden="true">→</span></a>
</div>`;
  return layout({ lang, page: "com", title: t.title, desc: t.desc, body });
}

function projectsPage(lang) {
  const t = T[lang].projects;
  const cats = T[lang].cats;
  const all = [...PROJECTS].sort(byDate(lang));
  const n = all.length;
  const s = T[lang].sort;
  // groupes du tri par poste (« à venir » à part, en tête)
  const groups = [];
  for (const p of [...PROJECTS].sort(byRole(lang))) {
    const key = p.upcoming ? "upcoming" : String(p.roleRank);
    let g = groups.find((x) => x.key === key);
    if (!g) groups.push((g = { key, label: p.upcoming ? s.upcoming : p.role[lang] || p.role.fr, items: [] }));
    g.items.push(p);
  }
  // HTML statique trié par date ; les intertitres du tri « Par poste » sont là, cachés (main.js les place)
  const gridHtml = groups.map((g) => `  <h2 class="grid__group" data-group="${g.key}" hidden><span>${esc(g.label)}</span> · <span class="grid__group-count">${g.items.length} ${esc(g.items.length > 1 ? t.many : t.one)}</span></h2>`).join("\n") +
    "\n" + all.map((p, k) => card(p, lang, "h3", k < 2)).join("\n");
  const body = `<div class="page-head">
  <div class="container">
    <p class="eyebrow">${esc(t.eyebrow)}</p>
    <h1>${esc(t.h1)}</h1>
    <div class="filters" role="group" aria-label="${esc(t.filtersLabel)}">
      ${FILTERS.filter((f) => f === "ALL" || PROJECTS.some((p) => p.cat === f)).map((f) => `<button type="button" class="filter" data-filter="${f}" aria-pressed="${f === "ALL"}">${esc(T[lang].filterLabels[f] || cats[f])}</button>`).join("\n      ")}
      <div class="sort">
        <label for="sort-select">${esc(s.label)}</label>
        <select id="sort-select" class="sort__select">
          ${Object.entries(s.options).map(([v, l]) => `<option value="${v}"${v === "recent" ? " selected" : ""}>${esc(l)}</option>`).join("\n          ")}
        </select>
      </div>
      <span class="filters__count" aria-live="polite" data-singular="${esc(t.one)}" data-plural="${esc(t.many)}"${attrs(Object.fromEntries(Object.entries(s.announce).map(([v, l]) => ["data-sorted-" + v, l])))}>${n} ${esc(n > 1 ? t.many : t.one)}</span>
    </div>
  </div>
</div>
<div class="grid grid--all" data-sort="recent">
${gridHtml}
</div>`;
  // images des deux premières vignettes (au-dessus de la ligne de flottaison) préchargées
  const firstPosters = all.slice(0, 2).map((p) => ifExists(p.poster));
  return layout({ lang, page: "projects", title: t.title, desc: t.desc, body, bodyClass: "projects-page", preload: firstPosters });
}

/* Texte factuel d'un projet : uniquement à partir des champs de data/projects.json (rien d'inventé) */
function projectText(p, lang, m) {
  const title = p.title[lang] || p.title.fr;
  const role = (p.role[lang] || p.role.fr);
  const nFilms = m.videos.length, nPhotos = m.photos.length;
  const isExtract = (p.media.videos || []).some((v) => /-extrait$/.test(v));
  const fr = lang === "fr";
  // [libellé, accord du participe en français : "" masculin, "e" féminin, "s" pluriel]
  let kind;
  if (isExtract) kind = fr ? ["Émission", "e"] : ["Show"];
  else if (nFilms > 1) kind = fr ? [`Série de ${nFilms} films`, "e"] : [`Series of ${nFilms} films`];
  else if (nFilms && nPhotos) kind = fr ? ["Film et série photo", "s"] : ["Film and photo series"];
  else if (nPhotos && !nFilms) kind = fr ? ["Série photo", "e"] : ["Photo series"];
  else if (p.cat === "PUB") kind = fr ? ["Film publicitaire", ""] : ["Commercial"];
  else if (p.cat === "CLIP") kind = fr ? ["Clip", ""] : ["Music video"];
  else if (p.cat === "TV") kind = fr ? ["Émission TV", "e"] : ["TV show"];
  else kind = fr ? ["Contenu vidéo", ""] : ["Video content"];
  const parts = [];
  let s1 = `${kind[0]} ${fr ? "pour" : "for"} ${p.client}`;
  if (p.agency) s1 += fr ? `, avec l'agence ${p.agency}` : `, with the agency ${p.agency}`;
  if (isIndependent(p.prod)) s1 += fr ? ", en production indépendante" : ", independent production";
  else if (p.prod) s1 += fr ? `, produit${kind[1]} par ${p.prod}` : `, produced by ${p.prod}`;
  if (p.month || p.year) s1 += ` (${dateLabel(p, lang, true)})`;
  parts.push(s1 + ".");
  if (p.director) parts.push(fr ? `Réalisation : ${p.director}.` : `Directed by ${p.director}.`);
  const r = role.toLowerCase();
  parts.push(fr ? `J'ai travaillé sur ce projet en tant ${/^[aeéèêiîoôuy]/i.test(r) ? "qu'" : "que "}${r}.` : `I worked on this project as ${/^[aeiou]/i.test(role) ? "an" : "a"} ${r}.`);
  if (isExtract) parts.push(fr ? "La vidéo ci-dessus est un extrait de l'épisode." : "The video above is an excerpt from the episode.");
  if (p.upcoming && p.release) parts.push(fr ? `Sortie le ${releaseLabels(p.release, "fr").long}.` : `Out on ${releaseLabels(p.release, "en").long}.`);
  return parts;
}

const clip = (str, n) => (str.length <= n ? str : str.slice(0, n - 1).replace(/[\s,;:·—-]+\S*$/, "") + "…");

function projectSeo(p, lang) {
  const title = p.title[lang] || p.title.fr;
  const role = p.role[lang] || p.role.fr;
  const fr = lang === "fr";
  const cands = [`${title} · Matteo Delaportas`, `${title} · DLP`, title];
  const pageTitle = cands.find((c) => c.length <= 60) || clip(title, 60);
  const who = fr ? "Matteo Delaportas, production à Paris" : "Matteo Delaportas, line producer in Paris";
  const facts = [p.client, p.prod && !isIndependent(p.prod) && (fr ? `prod ${p.prod}` : `prod. ${p.prod}`), p.year].filter(Boolean).join(", ");
  const d = [`${title} (${facts}) : ${role}. ${who}.`, `${title} (${facts}) : ${role}.`, `${title} : ${role}. ${who}.`];
  const desc = d.find((x) => x.length <= 155) || clip(d[1], 155);
  return { pageTitle, desc };
}

function projectPage(p, lang) {
  const t = T[lang];
  const tp = t.project;
  const m = media(p);
  const title = p.title[lang] || p.title.fr;
  const role = p.role[lang] || p.role.fr;
  const urls = projectUrls(p);
  const url = SITE + urls[lang];
  const i = ORDERED.indexOf(p);
  const prev = ORDERED[(i - 1 + ORDERED.length) % ORDERED.length];
  const next = ORDERED[(i + 1) % ORDERED.length];
  const release = upcomingLabels(p, lang);
  const ogLocal = ifExists(`/assets/img/og/${p.id}.jpg`);
  if (!ogLocal) note(`/assets/img/og/${p.id}.jpg  (image de partage ${p.id})`);
  const ogImage = abs(ogLocal || m.poster || "/assets/img/og.jpg");
  const seo = projectSeo(p, lang);
  const text = projectText(p, lang, m);

  // médias : vidéo(s) en lecture directe, sinon galerie, sinon image fixe
  let mediaHtml = "";
  if (m.videos.length) {
    const v0 = m.videos[0];
    // dimensions réelles (lues sur l'image d'attente) : la place est réservée, pas de saut de mise en page
    const vs = (v0.frame && webpSize(v0.frame)) || m.size || { w: 1280, h: 720 };
    mediaHtml = `<div class="project__player">
      ${corners()}
      <video${attrs({ src: v0.src, poster: v0.frame || m.poster, width: vs.w, height: vs.h, controls: true, playsinline: true, preload: "metadata", "aria-label": title, "data-sound": hasAudio(v0.src) })}></video>
    </div>`;
    if (m.videos.length > 1) {
      mediaHtml += `
    <section class="project__films" aria-labelledby="films-title">
      <h2 id="films-title" class="eyebrow">${esc(tp.films)}</h2>
      <ul class="project__films-list">
${m.videos.slice(1).map((v, k) => `        <li><video${attrs({ src: v.src, poster: v.frame, controls: true, playsinline: true, preload: "none", "aria-label": `${title} — ${tp.film} ${k + 2}` })}></video><span>${esc(tp.film)} ${k + 2}</span></li>`).join("\n")}
      </ul>
    </section>`;
    }
  } else if (p.embedSrc && !p.upcoming) {
    mediaHtml = `<div class="project__player project__embed">
      ${corners()}
      <iframe${attrs({ src: p.embedSrc, title: `${tp.film} : ${title}`, width: 1280, height: 720, loading: "lazy", allow: "autoplay; fullscreen; picture-in-picture; encrypted-media", allowfullscreen: true, referrerpolicy: "strict-origin-when-cross-origin" })}></iframe>
    </div>`;
  } else if (m.poster) {
    const sz = m.size || { w: 1280, h: 720 };
    mediaHtml = `<div class="project__player">
      ${corners()}
      <img${attrs({ src: m.poster, alt: `${tp.poster} : ${title}`, width: sz.w, height: sz.h, fetchpriority: "high" })}>${release ? `
      <span class="card__badge">${esc(release.badge)}</span>` : ""}
    </div>`;
  } else if (!m.photos.length) {
    // pas encore d'image : couverture de secours (DA Viseur), jamais une case vide
    mediaHtml = `<div class="project__player project__fallback">
      ${corners()}
      <span class="cover-fallback" aria-hidden="true"><span class="cover-fallback__title">${esc(title)}</span></span>${release ? `
      <span class="card__badge">${esc(release.badge)}</span>` : ""}
    </div>`;
  }
  if (m.photos.length) {
    const data = playerData(p, lang, m);
    mediaHtml += `
    <section class="project__photos" aria-labelledby="photos-title">
      <h2 id="photos-title" class="eyebrow">${esc(tp.photos)}</h2>
      <ul class="project__gallery">
${m.photos.map((ph, k) => `        <li><a${attrs({ href: ph.big, ...data, "data-start": k, "aria-label": `${tp.openPhoto} ${k + 1} / ${m.photos.length}` })}><img${attrs({ src: ph.small, alt: `${title} — ${tp.photo} ${k + 1} / ${m.photos.length}`, loading: "lazy", decoding: "async" })}></a></li>`).join("\n")}
      </ul>
    </section>`;
  }

  const row = (k, v, cls = "") => (v ? `<div${cls ? ` class="${cls}"` : ""}><dt>${esc(t.modal[k])}</dt><dd>${esc(v)}</dd></div>` : "");
  const body = `<article class="project">
  <div class="container">
    <nav class="breadcrumb" aria-label="${lang === "fr" ? "Fil d'Ariane" : "Breadcrumb"}">
      <ol><li><a href="${PAGES.home[lang]}">${esc(tp.home)}</a></li><li><a href="${PAGES.projects[lang]}">${esc(tp.work)}</a></li><li aria-current="page">${esc(title)}</li></ol>
    </nav>
    <p class="eyebrow">${esc(t.cats[p.cat] || p.cat)}${dateLabel(p, lang) ? ` · ${esc(dateLabel(p, lang))}` : ""}</p>
    <h1 class="project__title">${esc(title)}</h1>
  </div>
  <div class="container project__media">
    ${mediaHtml}
  </div>
  <div class="container project__info">
    <dl class="project__meta">${row("client", p.client)}${row("agency", p.agency)}${row("prod", prodLabel(p, lang))}${row("director", p.director)}${row("role", role, "is-role")}${row("year", dateLabel(p, lang))}${release && release.long ? row("release", release.long) : ""}</dl>
    <div class="project__text">
${text.map((x) => `      <p>${esc(x)}</p>`).join("\n")}${p.insta ? `
      <p><a class="link-arrow" href="${esc(p.insta)}" target="_blank" rel="noopener">${esc(tp.insta)} <span aria-hidden="true">→</span><span class="visually-hidden"> ${esc(t.newTab)}</span></a></p>` : ""}
    </div>
  </div>
  <nav class="container project__nav" aria-label="${esc(tp.work)}">
    <a class="project__prev" href="${projectUrls(prev)[lang]}" rel="prev"><span class="eyebrow">← ${esc(tp.prev)}</span><span>${esc(prev.title[lang] || prev.title.fr)}</span></a>
    <a class="link-arrow project__back" href="${PAGES.projects[lang]}">${esc(tp.back)}</a>
    <a class="project__next" href="${projectUrls(next)[lang]}" rel="next"><span class="eyebrow">${esc(tp.next)} →</span><span>${esc(next.title[lang] || next.title.fr)}</span></a>
  </nav>
</article>`;

  return layout({
    lang, page: "project", urls, title: seo.pageTitle, desc: seo.desc, body, bodyClass: "project-page",
    ogImage, ogImageAlt: title, ogType: m.video ? "video.other" : "article",
    ld: [personLd(lang), ...projectLd(p, lang, m, seo.desc, url, ogImage)]
  });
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

/* lastmod : date du dernier commit qui a modifié les fichiers propres à la page (git : même résultat
   en local et dans GitHub Actions ; fichier pas encore commité : date du fichier) */
function lastmod(files) {
  const list = files.filter((f) => f && exists(f)).map((f) => f.replace(/^\//, ""));
  if (!list.length) return BUILD_DATE;
  let d = "";
  try { d = execFileSync("git", ["log", "-1", "--format=%cs", "--", ...list], { cwd: ROOT, encoding: "utf8" }).trim(); } catch {}
  const local = Math.max(...list.map((f) => fs.statSync(path.join(ROOT, f)).mtime.getTime()));
  // fichier modifié localement après le dernier commit : la date du fichier l'emporte
  const dirty = (() => { try { return execFileSync("git", ["status", "--porcelain", "--", ...list], { cwd: ROOT, encoding: "utf8" }).trim(); } catch { return ""; } })();
  return d && !dirty ? d : new Date(local).toISOString().slice(0, 10);
}

function sitemap() {
  const entry = (u, l, mod) => `  <url>
    <loc>${SITE + u[l]}</loc>
    <lastmod>${mod}</lastmod>
    <xhtml:link rel="alternate" hreflang="fr" href="${SITE + u.fr}"/>
    <xhtml:link rel="alternate" hreflang="en" href="${SITE + u.en}"/>
    <xhtml:link rel="alternate" hreflang="x-default" href="${SITE + u.fr}"/>
  </url>`;
  const urls = [];
  const siteMod = lastmod(["/data/projects.json", "/assets/css/style.css", "/assets/js/main.js"]);
  for (const u of Object.values(PAGES)) for (const l of ["fr", "en"]) urls.push(entry(u, l, siteMod));
  for (const p of ORDERED) {
    const m = media(p);
    const mod = lastmod([m.poster, m.preview, ...m.videos.map((v) => v.src), ...m.photos.map((x) => x.big), `/assets/img/og/${p.id}.jpg`]);
    for (const l of ["fr", "en"]) urls.push(entry(projectUrls(p), l, mod));
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.join("\n")}
</urlset>
`;
}

/* ---------- Contrôles (le build échoue si une page est incohérente) ---------- */
const SEEN = { titles: new Map(), descs: new Map() };
function check(rel, html) {
  if (!rel.endsWith(".html")) return;
  const errors = [];
  const cards = html.match(/<article class="card[\s\S]*?<\/article>/g) || [];
  cards.forEach((c, i) => {
    const m = c.match(/class="card__title"><a href="[^"]+">([^<]*)<\/a>/);
    const id = m ? m[1] : `carte n°${i + 1}`;
    if (!m || !m[1].trim()) errors.push(`carte sans titre ni lien vers la page projet (${id})`);
    if (!/class="card__cat">[^<]+</.test(c)) errors.push(`carte sans catégorie (${id})`);
  });
  // SEO : titre et description
  const title = (html.match(/<title>([^<]*)<\/title>/) || [])[1] || "";
  const desc = (html.match(/<meta name="description" content="([^"]*)"/) || [])[1] || "";
  const dec = (x) => x.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"');
  if (!title || dec(title).length > 60) errors.push(`<title> de ${dec(title).length} car. (max 60) : ${dec(title)}`);
  if (!desc || dec(desc).length > 155) errors.push(`description de ${dec(desc).length} car. (max 155) : ${dec(desc)}`);
  if (rel !== "404.html") {
    // unicité vérifiée par langue (une page FR et sa version EN peuvent porter le même nom propre)
    const lang = rel.startsWith("en/") ? "en" : "fr";
    for (const [k, seen] of [["title", SEEN.titles], ["description", SEEN.descs]]) {
      const v = lang + "|" + (k === "title" ? title : desc);
      if (seen.has(v)) errors.push(`${k} en double avec ${seen.get(v)}`);
      seen.set(v, rel);
    }
  }
  // JSON-LD : JSON valide et champs requis remplis
  for (const [, raw] of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    let data;
    try { data = JSON.parse(raw); } catch (e) { errors.push("JSON-LD illisible : " + e.message); continue; }
    for (const node of data["@graph"] || [data]) {
      const need = { Person: ["name", "url"], WebSite: ["name", "url"], CreativeWork: ["name", "url", "description"],
        VideoObject: ["name", "description", "thumbnailUrl", "uploadDate", "contentUrl"], BreadcrumbList: ["itemListElement"] }[node["@type"]] || [];
      for (const k of need) {
        const v = node[k];
        if (v === undefined || v === "" || (Array.isArray(v) && !v.length)) errors.push(`JSON-LD ${node["@type"]} : champ « ${k} » manquant`);
      }
      if (node["@type"] === "BreadcrumbList" && node.itemListElement.some((x) => !x.item || !x.name)) errors.push("JSON-LD BreadcrumbList incomplet");
    }
  }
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
  // la 404 est servie à n'importe quelle profondeur : chemins absolus depuis la racine du domaine
  if (is404) return html;
  const up = depth === 0 ? "./" : "../".repeat(depth);
  const fix = (u) => (u.startsWith("/") && !u.startsWith("//") ? up + u.slice(1) : u);
  // href, src, poster et data-* (les data-* peuvent contenir une liste « /a|/b »)
  html = html.replace(/(\s(?:href|src|poster|data-[a-z-]+)=")(\/[^"]*)"/g, (m, a, v) => a + v.split("|").map(fix).join("|") + '"');
  // srcset : « /a.webp 800w, /b.webp 1920w »
  html = html.replace(/(\ssrcset=")([^"]*)"/g, (m, a, v) => a + v.split(/,\s*/).map(fix).join(", ") + '"');
  return html;
}

const WRITTEN = new Map();
function write(rel, content) {
  check(rel, content);
  content = relativize(rel, content);
  WRITTEN.set(rel, content);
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
write("com-evenementiel/index.html", comPage("fr"));
write("en/comms-events/index.html", comPage("en"));
for (const p of ORDERED) {
  write(`projets/${p.id}/index.html`, projectPage(p, "fr"));
  write(`en/projects/${p.id}/index.html`, projectPage(p, "en"));
}
write("404.html", notFoundPage());
write("sitemap.xml", sitemap());
write("robots.txt", `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);

/* Liens internes : chaque href / src / poster / srcset / data-* local doit exister */
{
  const broken = [];
  for (const [rel, html] of WRITTEN) {
    if (!rel.endsWith(".html")) continue;
    const base = rel === "404.html" ? "/" : "/" + path.posix.dirname(rel).replace(/^\.$/, "") + "/";
    const urls = [];
    for (const [, a, v] of html.matchAll(/\s(href|src|poster|srcset|data-[a-z-]+)="([^"]*)"/g)) {
      if (a === "srcset") v.split(/,\s*/).forEach((x) => urls.push(x.split(/\s+/)[0]));
      else if (a.startsWith("data-")) { if (/^(\.|\/)/.test(v)) v.split("|").forEach((x) => urls.push(x)); }
      else urls.push(v);
    }
    for (let u of urls) {
      if (!u || /^(https?:|mailto:|tel:|#|data:|javascript:)/.test(u) || u.startsWith("//")) continue;
      u = u.split("#")[0].split("?")[0];
      if (!u) continue;
      const target = path.posix.normalize(u.startsWith("/") ? u : base + u);
      const f = path.join(ROOT, decodeURIComponent(target));
      const ok = fs.existsSync(f) && (fs.statSync(f).isFile() || fs.existsSync(path.join(f, "index.html")));
      if (!ok) broken.push(`${rel} -> ${u}`);
    }
  }
  if (broken.length) {
    console.error(`\nERREUR : ${broken.length} lien(s) interne(s) cassé(s) :\n  - ${[...new Set(broken)].join("\n  - ")}`);
    process.exit(1);
  }
  console.log(`\nLiens internes vérifiés : ${WRITTEN.size} fichiers, aucun lien cassé.`);
}

/* Ménage local : pages de projets qui n'existent plus (supprimés ou passés en hidden) */
for (const dir of ["projets", "en/projects"]) {
  const keep = new Set(ORDERED.map((p) => p.id));
  for (const d of fs.existsSync(path.join(ROOT, dir)) ? fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }) : []) {
    if (d.isDirectory() && !keep.has(d.name)) {
      fs.rmSync(path.join(ROOT, dir, d.name), { recursive: true, force: true });
      console.log(`  supprimé ${dir}/${d.name}/ (projet absent ou hidden)`);
    }
  }
}

/* --site <dossier> : dossier publié par GitHub Actions. Seulement les pages générées, le CNAME et
   assets/ — sans data/, scripts/, _sources/, ni aucun fichier d'un projet « hidden ». */
const siteArg = process.argv.indexOf("--site");
if (siteArg > 0) {
  const out = path.resolve(ROOT, process.argv[siteArg + 1] || "_site");
  fs.rmSync(out, { recursive: true, force: true });
  for (const [rel, content] of WRITTEN) {
    fs.mkdirSync(path.dirname(path.join(out, rel)), { recursive: true });
    fs.writeFileSync(path.join(out, rel), content);
  }
  if (fs.existsSync(path.join(ROOT, "CNAME"))) fs.copyFileSync(path.join(ROOT, "CNAME"), path.join(out, "CNAME"));
  // correspondance exacte (sans extension) : masquer « nike » n'exclut pas « nike-nfl »
  const isHiddenFile = (name) => HIDDEN.has(name.replace(/\.[^.]+$/, ""));
  let n = 0, skipped = 0;
  const copy = (from, to) => {
    for (const e of fs.readdirSync(from, { withFileTypes: true })) {
      const a = path.join(from, e.name), b = path.join(to, e.name);
      if (e.isDirectory()) { copy(a, b); continue; }
      if (isHiddenFile(e.name)) { skipped++; continue; }
      fs.mkdirSync(to, { recursive: true });
      fs.copyFileSync(a, b);
      n++;
    }
  };
  copy(path.join(ROOT, "assets"), path.join(out, "assets"));
  console.log(`\nDossier publié : ${path.relative(ROOT, out)}/ (${WRITTEN.size} pages, ${n} fichiers assets${skipped ? `, ${skipped} fichier(s) de projets hidden exclus` : ""})`);
}

if (missing.size) {
  console.log(`\nMédias manquants (remplacés proprement par un repli) : ${missing.size}`);
  [...missing].sort().forEach((m) => console.log("  - " + m));
}
console.log("\nOK.");
