/*
 * Lecture et validation de data/projects.json (source unique des projets).
 * Utilisé par build.mjs et projects_json.mjs (donc aussi par les scripts Python).
 *
 *   loadProjects()                       projets visibles (published + upcoming), normalisés
 *   loadProjects({ includeHidden: true }) tous les projets, y compris hidden
 *   readProjectsFile()                   contenu brut (objet JS), sans normalisation
 *
 * En cas de données invalides : ProjectsError avec la liste des problèmes, en français,
 * en indiquant le projet et le champ (le build s'arrête, rien n'est publié).
 * Schéma documenté dans data/SCHEMA.md.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const DATA_FILE = path.join(ROOT, "data", "projects.json");

export const STATUSES = ["published", "upcoming", "hidden"];
export const CATS = ["PUB", "WEB", "CLIP", "TV"];
// Rôles autorisés : libellé FR -> [libellé EN, rang pour le tri « Par poste »]
export const ROLES = {
  "Directeur de production": ["Line Producer", 1],
  "Régisseur général": ["Unit Manager", 2],
  "Coordinateur de production": ["Production Coordinator", 3],
  "Régisseur": ["Location Manager", 4],
  "Assistant de production": ["Production Assistant", 5],
  "Cadreur backstage": ["Behind-the-scenes Camera Operator", 6],
  "Chargé de production 360° et social media, selon les campagnes": ["360° Production and Social Media Manager, depending on the campaign", 7]
};
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/* Lien YouTube ou Vimeo (champ « embed ») → adresse du lecteur intégré, ou "" si le lien n'est pas reconnu.
   YouTube passe par youtube-nocookie.com (pas de cookie tant que la vidéo n'est pas lancée). */
export function embedSrc(url) {
  const u = String(url || "").trim();
  let m = /^https:\/\/(?:www\.|m\.)?youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)([\w-]{11})/.exec(u) ||
    /^https:\/\/youtu\.be\/([\w-]{11})/.exec(u);
  if (m) return `https://www.youtube-nocookie.com/embed/${m[1]}?rel=0`;
  m = /^https:\/\/(?:www\.)?vimeo\.com\/(?:video\/)?(\d+)(?:\/([0-9a-f]+))?/.exec(u) ||
    /^https:\/\/player\.vimeo\.com\/video\/(\d+)(?:\?h=([0-9a-f]+))?/.exec(u);
  if (m) return `https://player.vimeo.com/video/${m[1]}${m[2] ? `?h=${m[2]}&` : "?"}dnt=1`;
  return "";
}

export class ProjectsError extends Error {
  constructor(problems) {
    super(`data/projects.json est invalide (${problems.length} problème${problems.length > 1 ? "s" : ""}) :\n  - ` + problems.join("\n  - "));
    this.problems = problems;
  }
}

/* Position (ligne, colonne) d'une erreur de syntaxe JSON, pour un message lisible */
function syntaxMessage(text, err) {
  const m = /position (\d+)/i.exec(err.message);
  if (!m) return err.message;
  const pos = Number(m[1]);
  const before = text.slice(0, pos);
  const line = before.split("\n").length;
  const col = pos - before.lastIndexOf("\n");
  const src = text.split("\n")[line - 1] || "";
  return `erreur de syntaxe JSON ligne ${line}, colonne ${col} : ${err.message.replace(/ in JSON at position \d+.*$/, "")}\n      ${src.trim()}\n      (souvent : virgule manquante ou en trop, guillemet non fermé)`;
}

export function readProjectsFile() {
  if (!fs.existsSync(DATA_FILE)) throw new ProjectsError(["fichier data/projects.json introuvable"]);
  const text = fs.readFileSync(DATA_FILE, "utf8").replace(/^﻿/, "");
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new ProjectsError([syntaxMessage(text, e)]);
  }
}

const isStr = (v) => typeof v === "string";
const isLang = (v) => v && typeof v === "object" && isStr(v.fr);

export function validate(doc) {
  const problems = [];
  if (!doc || typeof doc !== "object" || !Array.isArray(doc.projects)) {
    throw new ProjectsError(["la racine doit être un objet avec une liste « projects »"]);
  }
  const seen = new Set();
  doc.projects.forEach((p, i) => {
    const where = `projet n°${i + 1}${p && p.id ? ` (« ${p.id} »)` : ""}`;
    const bad = (msg) => problems.push(`${where} : ${msg}`);
    if (!p || typeof p !== "object") return bad("doit être un objet");
    if (!isStr(p.id) || !SLUG.test(p.id)) bad(`id « ${p.id} » invalide (minuscules, chiffres et tirets : ex. « crocs-louane »)`);
    else if (seen.has(p.id)) bad("id en double");
    else seen.add(p.id);
    if (!STATUSES.includes(p.status)) bad(`status « ${p.status} » invalide (valeurs : ${STATUSES.join(", ")})`);
    if (!CATS.includes(p.cat)) bad(`cat « ${p.cat} » invalide (valeurs : ${CATS.join(", ")})`);
    if (!isLang(p.title) || !p.title.fr.trim()) bad("title.fr obligatoire (title = { fr, en })");
    if (!isLang(p.role) || !ROLES[p.role.fr]) bad(`role.fr « ${p.role && p.role.fr} » invalide (valeurs : ${Object.keys(ROLES).join(", ")})`);
    for (const k of ["client", "agency", "prod", "director", "insta", "teaser", "releaseDate", "month", "embed"]) {
      if (p[k] !== undefined && !isStr(p[k])) bad(`${k} doit être une chaîne (vide si inconnu)`);
    }
    if (p.month && !MONTH.test(p.month)) bad(`month « ${p.month} » invalide (mois de réalisation, format AAAA-MM, ou vide)`);
    if (p.embed && !embedSrc(p.embed)) bad(`embed « ${p.embed} » : lien YouTube ou Vimeo attendu`);
    if (p.year !== undefined && p.year !== null && !(Number.isInteger(p.year) && p.year >= 1990 && p.year <= 2100)) bad(`year « ${p.year} » invalide (nombre comme 2026, ou null)`);
    if (p.releaseDate) {
      const d = new Date(p.releaseDate + "T12:00:00Z");
      if (!DATE.test(p.releaseDate) || isNaN(d) || d.toISOString().slice(0, 10) !== p.releaseDate) bad(`releaseDate « ${p.releaseDate} » invalide (format AAAA-MM-JJ, ou vide)`);
    }
    for (const k of ["featured", "anonymous"]) if (p[k] !== undefined && typeof p[k] !== "boolean") bad(`${k} doit valoir true ou false`);
    if (p.anonymous) {
      const l = typeof p.anonLabel === "string" ? p.anonLabel : p.anonLabel && p.anonLabel.fr;
      if (!l || !l.trim()) bad("anonymous = true : anonLabel obligatoire (ex. « Projet pub · Marque de luxe »)");
    }
    if (p.insta && !/^https:\/\/(www\.)?instagram\.com\//.test(p.insta)) bad(`insta « ${p.insta} » : lien https://www.instagram.com/… attendu`);
    const m = p.media;
    if (m !== undefined) {
      if (typeof m !== "object" || !m) bad("media doit être un objet { videos: [], photos: [] }");
      else for (const k of ["videos", "photos"]) {
        if (m[k] !== undefined && (!Array.isArray(m[k]) || m[k].some((x) => !isStr(x) || !SLUG.test(x)))) bad(`media.${k} : liste de noms de fichiers sans extension (ex. « ${p.id || "mon-projet"}-2 »)`);
      }
    }
  });
  if (problems.length) throw new ProjectsError(problems);
  return doc;
}

/* Projet prêt pour le build : champs par défaut, rang du poste, chemins des médias, anonymisation */
export function normalize(p) {
  const q = JSON.parse(JSON.stringify(p));
  for (const k of ["client", "agency", "prod", "director", "insta", "teaser", "releaseDate", "month", "embed"]) q[k] = q[k] || "";
  q.embedSrc = embedSrc(q.embed);
  // clé de tri par date : mois de réalisation, sinon l'année seule (« 2025-00 »), sinon rien
  q.dateKey = q.month || (q.year ? `${q.year}-00` : "");
  q.title = { fr: q.title.fr, en: q.title.en || q.title.fr };
  const [roleEn, rank] = ROLES[q.role.fr];
  q.role = { fr: q.role.fr, en: q.role.en || roleEn };
  q.roleRank = rank;
  q.year = q.year || null;
  q.featured = !!q.featured;
  q.media = { videos: (q.media && q.media.videos) || [], photos: (q.media && q.media.photos) || [] };
  q.upcoming = q.status === "upcoming";
  q.release = q.releaseDate;
  q.poster = `/assets/img/projets/${q.id}.webp`;
  q.preview = `/assets/video/${q.id}-preview.mp4`;
  q.video = q.media.videos.length ? `/assets/video/${q.media.videos[0]}.mp4` : "";
  if (q.anonymous) {
    // projet confidentiel : ni client, ni prod, ni image identifiable, ni lien
    const l = typeof q.anonLabel === "string" ? { fr: q.anonLabel, en: q.anonLabel } : q.anonLabel || {};
    q.title = { fr: l.fr, en: l.en || l.fr };
    q.client = q.agency = q.prod = q.director = q.insta = q.teaser = q.embed = q.embedSrc = "";
    q.media = { videos: [], photos: [] };
    q.poster = q.preview = q.video = "";
  }
  return q;
}

export function loadProjects({ includeHidden = false } = {}) {
  const doc = validate(readProjectsFile());
  return doc.projects.filter((p) => includeHidden || p.status !== "hidden").map(normalize);
}

export function hiddenIds() {
  const doc = validate(readProjectsFile());
  return doc.projects.filter((p) => p.status === "hidden").map((p) => p.id);
}

/* Noms de fichiers (sans extension) propres aux projets « hidden », à exclure du site publié :
   <id> (miniature, image de partage), <id>-preview, et pour chaque média <nom>, <nom>-frame, <nom>-800 */
export function hiddenFileStems() {
  const doc = validate(readProjectsFile());
  const stems = new Set();
  for (const p of doc.projects.filter((x) => x.status === "hidden")) {
    stems.add(p.id); stems.add(p.id + "-preview");
    for (const n of [...((p.media && p.media.videos) || []), ...((p.media && p.media.photos) || [])]) {
      stems.add(n); stems.add(n + "-frame"); stems.add(n + "-800");
    }
  }
  return stems;
}
