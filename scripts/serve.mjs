#!/usr/bin/env node
/*
 * Serveur local de prévisualisation (sans dépendance).
 *   node scripts/serve.mjs [port]      ->  http://localhost:8080
 * Gère les requêtes partielles (lecture/avance des vidéos) et la page 404.html,
 * comme GitHub Pages. Le dossier _sources/ n'est jamais servi.
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.argv[2]) || 8080;
const TYPES = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".json": "application/json", ".svg": "image/svg+xml", ".webp": "image/webp", ".jpg": "image/jpeg",
  ".png": "image/png", ".mp4": "video/mp4", ".xml": "application/xml", ".txt": "text/plain; charset=utf-8"
};

// Le site est aussi servi sous /delapproductions/ pour tester le mode « sous-dossier » GitHub Pages :
//   http://localhost:8080/delapproductions/
const SUBFOLDER = "/delapproductions";

function resolve(urlPath) {
  let p = decodeURIComponent(urlPath.split("?")[0]);
  if (p === SUBFOLDER) return { redirect: SUBFOLDER + "/" };
  const prefix = p.startsWith(SUBFOLDER + "/") ? SUBFOLDER : "";
  p = p.slice(prefix.length);
  const f = path.normalize(path.join(ROOT, p));
  if (!f.startsWith(ROOT) || /[\\/](_sources|\.git|scripts)([\\/]|$)/.test(f.slice(ROOT.length))) return null;
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) {
    const idx = path.join(f, "index.html");
    return fs.existsSync(idx) ? { file: idx, redirect: !p.endsWith("/") ? prefix + p + "/" : null } : null;
  }
  return fs.existsSync(f) ? { file: f } : null;
}

http.createServer((req, res) => {
  const r = resolve(req.url);
  if (r && r.redirect) { res.writeHead(301, { Location: r.redirect }); return res.end(); }
  const file = r && r.file ? r.file : path.join(ROOT, "404.html");
  const status = r ? 200 : 404;
  const type = TYPES[path.extname(file).toLowerCase()] || "application/octet-stream";
  const size = fs.statSync(file).size;
  const range = req.headers.range && /bytes=(\d*)-(\d*)/.exec(req.headers.range);
  if (range && status === 200) {
    const start = range[1] ? Number(range[1]) : size - Number(range[2]);
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    res.writeHead(206, { "Content-Type": type, "Content-Range": `bytes ${start}-${end}/${size}`, "Accept-Ranges": "bytes", "Content-Length": end - start + 1 });
    return fs.createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(status, { "Content-Type": type, "Content-Length": size, "Accept-Ranges": "bytes", "Cache-Control": "no-cache" });
  if (req.method === "HEAD") return res.end();
  fs.createReadStream(file).pipe(res);
}).listen(PORT, () => {
  console.log(`Site local : http://localhost:${PORT}/   (sous-dossier : http://localhost:${PORT}${SUBFOLDER}/)   Ctrl+C pour arrêter`);
});
