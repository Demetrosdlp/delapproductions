#!/usr/bin/env python3
"""
Prépare les images du site (Pillow requis : py -m pip install --user Pillow).

Pour chaque entrée de /scripts/images.json (ex. « matteo ») :
  source  _sources/photos/matteo.(jpg|jpeg|png|webp)
  sortie  assets/img/matteo.webp (960x1200) + assets/img/matteo-480.webp (480x600)
Recadrage au ratio demandé, fenêtre placée par focus_x / focus_y, WebP < max_kb.
Si la source est absente : message, on passe (le site garde le placeholder).

Photos des projets (champ media.photos de data/projects.json) :
  source  _sources/projets/<id>/photos/<nom>.jpg
  sortie  assets/img/projets/photos/<nom>.webp      grand côté 1920 px max, < 400 Ko
          assets/img/projets/photos/<nom>-800.webp  grand côté 800 px (vignettes)
  Orientation EXIF appliquée, puis TOUTES les métadonnées supprimées (EXIF, GPS, XMP).

Images de partage (Open Graph) : assets/img/og/<id>.jpg, 1200x630, recadrées depuis la
miniature du projet (assets/img/projets/<id>.webp), sans métadonnées.

  py scripts/prepare_images.py            tout
  py scripts/prepare_images.py matteo     une seule image (ou un id de projet)
  py scripts/prepare_images.py --force    régénère même si c'est à jour
  py scripts/prepare_images.py --no-build ne pas relancer le build
"""
from __future__ import annotations

import json
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONFIG = ROOT / "scripts" / "images.json"
EXTS = (".jpg", ".jpeg", ".png", ".webp")

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

try:
    from PIL import Image, ImageOps
except ImportError:
    print("Pillow est requis :  py -m pip install --user Pillow")
    sys.exit(1)


def find_source(base: Path) -> Path | None:
    for ext in EXTS:
        for p in (base.with_suffix(ext), base.with_suffix(ext.upper())):
            if p.exists():
                return p
    return None


def crop(im: Image.Image, rw: int, rh: int, fx: float, fy: float) -> Image.Image:
    w, h = im.size
    target = rw / rh
    if w / h > target:  # trop large : on coupe sur les côtés
        cw, ch = round(h * target), h
    else:               # trop haute : on coupe en haut/bas
        cw, ch = w, round(w / target)
    left = round((w - cw) * min(max(fx, 0), 1))
    top = round((h - ch) * min(max(fy, 0), 1))
    return im.crop((left, top, left + cw, top + ch))


def save_webp(im: Image.Image, out: Path, max_kb: int) -> tuple[int, int]:
    for q in (82, 78, 74, 70, 65, 60, 55, 50):
        im.save(out, "WEBP", quality=q, method=6)
        size = out.stat().st_size
        if size <= max_kb * 1024:
            break
    return size, q


def process(name: str, cfg: dict) -> bool:
    src = find_source(ROOT / cfg["source"])
    if not src:
        print(f"[{name}] aucune source ({cfg['source']}.jpg/.png) : placeholder conservé")
        return False
    im = ImageOps.exif_transpose(Image.open(src)).convert("RGB")
    rw, rh = cfg.get("ratio", [4, 5])
    c = crop(im, rw, rh, cfg.get("focus_x", 0.5), cfg.get("focus_y", 0.5))
    print(f"[{name}] {src.name} {im.size[0]}x{im.size[1]} -> recadrage {c.size[0]}x{c.size[1]}")
    if c.size[0] < max(cfg["widths"]):
        print(f"    attention : source plus petite que {max(cfg['widths'])} px de large, image agrandie")
    out_base = ROOT / cfg["output"]
    out_base.parent.mkdir(parents=True, exist_ok=True)
    for i, w in enumerate(sorted(cfg["widths"], reverse=True)):
        h = round(w * rh / rw)
        out = out_base.with_suffix(".webp") if i == 0 else out_base.with_name(f"{out_base.name}-{w}.webp")
        size, q = save_webp(c.resize((w, h), Image.LANCZOS), out, cfg.get("max_kb", 200))
        flag = "" if size <= cfg.get("max_kb", 200) * 1024 else "  ATTENTION : au-dessus de la limite"
        print(f"    {out.relative_to(ROOT).as_posix():<32} {w}x{h}  {size // 1024} Ko (qualité {q}){flag}")
    return True


PHOTO_OUT = ROOT / "assets" / "img" / "projets" / "photos"
PHOTO_SIZES = ((1920, 400, ""), (800, 120, "-800"))  # grand côté, poids max (Ko), suffixe


def clean(im: Image.Image) -> Image.Image:
    """Copie sans aucune métadonnée (EXIF, GPS, XMP, commentaires)."""
    out = Image.new("RGB", im.size)
    out.paste(im)
    return out


def project_photos(only: list[str], force: bool) -> bool:
    node = shutil.which("node") or r"C:\Program Files\nodejs\node.exe"
    r = subprocess.run([node, str(ROOT / "scripts" / "projects_json.mjs")], capture_output=True, text=True, encoding="utf-8")
    if r.returncode != 0:
        print("Lecture de data/projects.json impossible :\n" + r.stderr)
        return False
    Image.MAX_IMAGE_PIXELS = None
    PHOTO_OUT.mkdir(parents=True, exist_ok=True)
    done = False
    for p in json.loads(r.stdout):
        names = (p.get("media") or {}).get("photos") or []
        if not names or (only and p["id"] not in only):
            continue
        print(f"[{p['id']}] {len(names)} photo(s)")
        for nm in names:
            src = find_source(ROOT / "_sources" / "projets" / p["id"] / "photos" / nm)
            if not src:
                print(f"    {nm} : source introuvable dans _sources/projets/{p['id']}/photos/")
                continue
            outs = [PHOTO_OUT / f"{nm}{suf}.webp" for _, _, suf in PHOTO_SIZES]
            if not force and all(o.exists() and o.stat().st_mtime >= src.stat().st_mtime for o in outs):
                continue
            with Image.open(src) as raw:
                raw.draft("RGB", (3840, 3840))  # décodage JPEG réduit pour les très grandes photos
                im = clean(ImageOps.exif_transpose(raw).convert("RGB"))
            line = []
            for (side, kb, suf), out in zip(PHOTO_SIZES, outs):
                c = im.copy()
                c.thumbnail((side, side), Image.LANCZOS)
                size, q = save_webp(c, out, kb)
                flag = "" if size <= kb * 1024 else " (ATTENTION > limite)"
                line.append(f"{c.size[0]}x{c.size[1]} {size // 1024} Ko{flag}")
            print(f"    {nm:<28} " + " · ".join(line))
            done = True
    return done


OG_OUT = ROOT / "assets" / "img" / "og"


def og_images(only: list[str], force: bool) -> bool:
    """Image de partage 1200x630 par projet, à partir de sa miniature 16/9."""
    OG_OUT.mkdir(parents=True, exist_ok=True)
    done = False
    for src in sorted((ROOT / "assets" / "img" / "projets").glob("*.webp")):
        pid = src.stem
        if pid.endswith("-frame") or (only and pid not in only):
            continue
        out = OG_OUT / f"{pid}.jpg"
        if not force and out.exists() and out.stat().st_mtime >= src.stat().st_mtime:
            continue
        with Image.open(src) as im:
            im = clean(im.convert("RGB"))
        c = crop(im, 1200, 630, 0.5, 0.5).resize((1200, 630), Image.LANCZOS)
        c.save(out, "JPEG", quality=84, optimize=True, progressive=True)
        print(f"    og/{out.name:<36} {out.stat().st_size // 1024} Ko")
        done = True
    return done


def main() -> None:
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    cfg = json.loads(CONFIG.read_text(encoding="utf-8"))
    done = False
    for name, c in cfg.items():
        if name.startswith("_") or (args and name not in args):
            continue
        done = process(name, c) or done
    done = project_photos(args, "--force" in sys.argv) or done
    done = og_images(args, "--force" in sys.argv) or done
    if done and "--no-build" not in sys.argv:
        node = shutil.which("node") or r"C:\Program Files\nodejs\node.exe"
        if Path(node).exists() or shutil.which(node):
            print("\nMise à jour des pages (build)…")
            subprocess.run([node, str(ROOT / "scripts" / "build.mjs")], cwd=ROOT)


if __name__ == "__main__":
    main()
