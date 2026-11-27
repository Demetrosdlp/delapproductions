#!/usr/bin/env python3
"""
Import des vidéos depuis l'export Instagram (format JSON).

Étape 1 — analyse (ne copie RIEN) :
  py scripts/import_instagram.py
    - trouve le JSON des publications dans /_sources/instagram-export/
      (décompresse d'abord les .zip qui s'y trouvent) ;
    - liste toutes les publications contenant une vidéo ;
    - propose une correspondance publication -> projet
      (carrousel : on retient la DERNIÈRE vidéo du carrousel) ;
    - écrit la proposition dans /_sources/instagram-mapping.json.

Étape 2 — après validation (vous pouvez corriger le fichier de correspondance) :
  py scripts/import_instagram.py --apply
    - copie chaque vidéo retenue vers /_sources/videos/<id>.mp4
    - lance prepare_videos.py pour ces projets.

Un projet sans vidéo trouvée est signalé ; le script ne devine jamais.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import re
import shutil
import subprocess
import sys
import unicodedata
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EXPORT = ROOT / "_sources" / "instagram-export"
MAPPING = ROOT / "_sources" / "instagram-mapping.json"
DEST = ROOT / "_sources" / "videos"
VIDEO_EXT = (".mp4", ".mov", ".m4v")

# Mots-clés recherchés dans les légendes (sans accents, minuscules).
KEYWORDS = {
    "kurzawa-phoenix": ["kurzawa", "phoenix"],
    "nike-nfl": ["nfl", "attrape", "exhibition"],
    "mcdonalds-grimace": ["grimace", "mcdonald", "mcdo"],
    "flamby-elian-leboncoin": ["flamby", "elian", "leboncoin", "gateau"],
    "sleeq-jhag": ["sleeq", "juliette has a gun", "jhag"],
    "asics-zalando": ["asics", "zalando"],
    "inoxtag-echecs-2": ["inoxtag", "wembanyama", "wemby", "echecs"],
    "joyca-trouve-le-cadavre-2": ["joyca", "cadavre"],
}
# Mot-clé secondaire : ne compte que s'il accompagne un autre indice
WEAK = {"nike-nfl": ["nike"]}

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def fix_text(s: str) -> str:
    """Instagram encode l'UTF-8 en « latin-1 échappé » (ex. Ã© pour é)."""
    if not isinstance(s, str):
        return ""
    try:
        return s.encode("latin-1").decode("utf-8")
    except (UnicodeEncodeError, UnicodeDecodeError):
        return s


def norm(s: str) -> str:
    s = unicodedata.normalize("NFKD", s.lower())
    return "".join(c for c in s if not unicodedata.combining(c))


def safe_extract(zf: zipfile.ZipFile, dest: Path) -> None:
    dest = dest.resolve()
    for m in zf.infolist():
        target = (dest / m.filename).resolve()
        if dest not in target.parents and target != dest:
            raise RuntimeError(f"Chemin suspect dans l'archive : {m.filename}")
    zf.extractall(dest)


def unzip_exports() -> None:
    for z in sorted(EXPORT.glob("*.zip")):
        marker = EXPORT / f".{z.stem}.extracted"
        if marker.exists():
            continue
        print(f"Décompression de {z.name}…")
        with zipfile.ZipFile(z) as zf:
            safe_extract(zf, EXPORT / z.stem)
        marker.write_text("ok", encoding="utf-8")


def find_post_files() -> list[Path]:
    preferred = []
    for pattern in ("**/your_instagram_activity/content/posts_*.json", "**/content/posts_*.json",
                    "**/your_instagram_activity/media/posts_*.json", "**/media/posts_*.json"):
        preferred += sorted(EXPORT.glob(pattern))
    if not preferred:
        preferred = sorted(EXPORT.rglob("posts_*.json"))
    # les Reels sont parfois dans un fichier séparé
    reels = sorted(EXPORT.rglob("reels.json"))
    seen, out = set(), []
    for p in preferred + reels:
        if p.resolve() not in seen:
            seen.add(p.resolve())
            out.append(p)
    return out


def media_root(json_file: Path) -> Path:
    """Les chemins 'uri' sont relatifs à la racine de l'export (le dossier qui contient 'media/')."""
    for parent in json_file.parents:
        if (parent / "media").is_dir():
            return parent
        if parent == EXPORT:
            break
    return EXPORT


def iter_posts(data):
    """Rend chaque publication sous forme de dict avec une liste 'media'."""
    if isinstance(data, dict):
        for key in ("ig_reels_media", "ig_posts", "posts", "media"):
            if isinstance(data.get(key), list):
                items = data[key]
                if key == "media":  # le dict est lui-même une publication
                    yield data
                    return
                for it in items:
                    yield from iter_posts(it)
                return
        if "uri" in data:
            yield {"media": [data]}
    elif isinstance(data, list):
        for it in data:
            if isinstance(it, dict) and "media" in it:
                yield it
            elif isinstance(it, dict) and "uri" in it:
                yield {"media": [it]}
            else:
                yield from iter_posts(it)


def collect() -> list[dict]:
    files = find_post_files()
    if not files:
        print(f"Aucun fichier posts_*.json trouvé dans {EXPORT}.")
        print("Vérifiez que l'export est au format JSON et qu'il est décompressé dans ce dossier.")
        sys.exit(1)
    print("Fichiers de publications trouvés :")
    for f in files:
        print(f"  - {f.relative_to(ROOT)}")

    posts = []
    for f in files:
        base = media_root(f)
        data = json.loads(f.read_text(encoding="utf-8"))
        for post in iter_posts(data):
            media = [m for m in post.get("media", []) if isinstance(m, dict)]
            videos = [m for m in media if str(m.get("uri", "")).lower().endswith(VIDEO_EXT)]
            if not videos:
                continue
            ts = post.get("creation_timestamp") or media[0].get("creation_timestamp") or 0
            caption = fix_text(post.get("title") or media[0].get("title") or "")
            paths = []
            for v in videos:
                p = (base / v["uri"]).resolve()
                if not p.exists():
                    alt = list(EXPORT.rglob(Path(v["uri"]).name))
                    p = alt[0].resolve() if alt else p
                paths.append(p)
            posts.append({
                "date": dt.datetime.fromtimestamp(ts).strftime("%Y-%m-%d") if ts else "?",
                "ts": ts,
                "caption": caption,
                "n_media": len(media),
                "videos": paths,
                "source": f.name,
            })
    posts.sort(key=lambda p: p["ts"], reverse=True)
    return posts


def score(caption: str, pid: str) -> int:
    c = norm(caption)
    strong = sum(1 for k in KEYWORDS[pid] if k in c)
    weak = sum(1 for k in WEAK.get(pid, []) if k in c)
    return strong * 2 + (weak if strong else 0)


def analyse() -> None:
    unzip_exports()
    posts = collect()
    print(f"\n{len(posts)} publication(s) avec vidéo :\n")
    for i, p in enumerate(posts, 1):
        cap = " ".join(p["caption"].split())[:70] or "(sans légende)"
        kind = f"carrousel {p['n_media']} éléments" if p["n_media"] > 1 else "vidéo seule"
        print(f"  #{i:<3} {p['date']}  {cap}")
        print(f"        {kind}, {len(p['videos'])} vidéo(s) ; dernière : {rel(p['videos'][-1])}")

    mapping = {"_aide": (
        "Proposition de correspondance. Vérifiez chaque ligne. Pour corriger : remplacez 'fichier' par le chemin "
        "d'une autre vidéo (voir la liste du terminal), ou mettez null pour ignorer un projet. "
        "Puis lancez : py scripts/import_instagram.py --apply"
    )}
    missing = []
    print("\nCorrespondances proposées :\n")
    for pid in KEYWORDS:
        ranked = sorted(((score(p["caption"], pid), p["ts"], i) for i, p in enumerate(posts)), reverse=True)
        best = ranked[0] if ranked else (0, 0, -1)
        if best[0] <= 0:
            missing.append(pid)
            mapping[pid] = {"fichier": None, "note": "aucune publication trouvée"}
            continue
        p = posts[best[2]]
        tied = [r for r in ranked[1:] if r[0] == best[0]]
        video = p["videos"][-1]  # carrousel : la vidéo est généralement le dernier élément
        mapping[pid] = {
            "fichier": rel(video),
            "publication": f"#{best[2] + 1}",
            "date": p["date"],
            "legende": " ".join(p["caption"].split())[:120],
            "autres_videos_du_post": [rel(v) for v in p["videos"][:-1]],
        }
        warn = f"   À VÉRIFIER : {len(tied)} autre(s) publication(s) aussi probable(s)" if tied else ""
        print(f"  {pid:<28} -> #{best[2] + 1} {p['date']}  {rel(video)}{warn}")

    MAPPING.write_text(json.dumps(mapping, indent=2, ensure_ascii=False), encoding="utf-8")
    if missing:
        print("\nAucune vidéo trouvée pour :")
        for m in missing:
            print(f"  - {m}")
        print("  -> indiquez le bon fichier à la main dans le fichier de correspondance, ou fournissez la vidéo.")
    print(f"\nProposition enregistrée dans {rel(MAPPING)}")
    print("Rien n'a été copié. Après validation : py scripts/import_instagram.py --apply")


def rel(p: Path) -> str:
    try:
        return str(Path(p).resolve().relative_to(ROOT)).replace("\\", "/")
    except ValueError:
        return str(p)


def apply() -> None:
    if not MAPPING.exists():
        print("Pas de correspondance : lancez d'abord l'analyse (sans --apply).")
        sys.exit(1)
    mapping = json.loads(MAPPING.read_text(encoding="utf-8"))
    DEST.mkdir(parents=True, exist_ok=True)
    copied, missing = [], []
    for pid, entry in mapping.items():
        if pid.startswith("_"):
            continue
        f = (entry or {}).get("fichier")
        if not f:
            missing.append(pid)
            continue
        src = (ROOT / f).resolve()
        if not src.exists():
            print(f"  {pid} : fichier introuvable ({f})")
            missing.append(pid)
            continue
        dst = DEST / f"{pid}{src.suffix.lower() if src.suffix.lower() != '.m4v' else '.mp4'}"
        shutil.copy2(src, dst)
        print(f"  {pid:<28} <- {f}")
        copied.append(pid)

    if missing:
        print("\nPas de vidéo pour : " + ", ".join(missing))
    if not copied:
        print("Aucune vidéo copiée.")
        return
    print("\nPréparation des vidéos…")
    subprocess.run([sys.executable, str(ROOT / "scripts" / "prepare_videos.py"), *copied], cwd=ROOT)


def main() -> None:
    ap = argparse.ArgumentParser(description="Import des vidéos depuis l'export Instagram.")
    ap.add_argument("--apply", action="store_true", help="copie les vidéos validées et lance prepare_videos.py")
    args = ap.parse_args()
    EXPORT.mkdir(parents=True, exist_ok=True)
    apply() if args.apply else analyse()


if __name__ == "__main__":
    main()
