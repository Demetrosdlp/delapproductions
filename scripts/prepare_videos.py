#!/usr/bin/env python3
"""
Préparation des vidéos du site (ffmpeg requis).

Pour chaque /_sources/videos/<id>.mp4 :
  /assets/video/<id>-preview.mp4   aperçu muet, 8 s max, recadré 16/9, 720p, H.264 CRF 28 (< 3 Mo visé)
  /assets/video/<id>.mp4           vidéo complète, 1080p max, H.264 CRF 23, AAC 128k (< 25 Mo visé)
  /assets/img/projets/<id>.webp    miniature 16/9 (1280 px) à l'instant thumb_at

Pour /_sources/videos/showreel.mp4 :
  /assets/video/showreel.mp4       showreel complet (son)
  /assets/video/hero-loop.mp4      boucle muette 15-20 s, 1080p, pour le fond du hero
  /assets/img/hero.webp            image de repli du hero

Réglages par projet : /scripts/videos.json
Usage :
  py scripts/prepare_videos.py                 tout (saute ce qui est à jour)
  py scripts/prepare_videos.py nike-nfl        un seul projet (ou plusieurs ids)
  py scripts/prepare_videos.py showreel        le showreel uniquement
  py scripts/prepare_videos.py --force ...     tout régénérer
  py scripts/prepare_videos.py --no-build      ne pas relancer le build du site à la fin
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "_sources" / "videos"
OUT_VIDEO = ROOT / "assets" / "video"
OUT_IMG = ROOT / "assets" / "img"
SETTINGS = ROOT / "scripts" / "videos.json"
CACHE = ROOT / "_sources" / ".prepare-cache.json"

MB = 1024 * 1024
PREVIEW_TARGET = 3 * MB
FULL_TARGET = 25 * MB
GH_FILE_LIMIT = 50 * MB
GH_SITE_LIMIT = 500 * MB
SOURCE_EXT = (".mp4", ".mov", ".m4v")

DEFAULTS = {
    "preview_start": 0,
    "preview_duration": 8,
    "thumb_at": 1,
    "crop_y": 0.5,
    "preview_crf": 28,
    "full_crf": 23,
}
SHOWREEL_DEFAULTS = {"hero_start": 0, "hero_duration": 18, "thumb_at": 2, "full_crf": 23}

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def die(msg: str, code: int = 1) -> None:
    print(msg)
    sys.exit(code)


def find_ffmpeg() -> tuple[str, str | None]:
    ff = os.environ.get("FFMPEG") or shutil.which("ffmpeg")
    if not ff:
        # winget installe dans un dossier pas toujours présent dans le PATH de la session courante
        links = Path(os.environ.get("LOCALAPPDATA", "")) / "Microsoft" / "WinGet" / "Links" / "ffmpeg.exe"
        if links.exists():
            ff = str(links)
    if not ff:
        die(
            "ffmpeg est introuvable.\n\n"
            "Installation sous Windows (PowerShell) :\n"
            "  winget install --id Gyan.FFmpeg -e\n\n"
            "Puis fermez et rouvrez le terminal, et vérifiez avec :  ffmpeg -version\n"
            "(ou indiquez son chemin via la variable FFMPEG)."
        )
    probe = shutil.which("ffprobe") or str(Path(ff).with_name("ffprobe.exe" if ff.lower().endswith(".exe") else "ffprobe"))
    if not Path(probe).exists() and not shutil.which(probe):
        probe = None
    enc = subprocess.run([ff, "-hide_banner", "-encoders"], capture_output=True, text=True).stdout
    for needed in ("libx264", "libwebp", "aac"):
        if needed not in enc:
            die(f"Votre ffmpeg n'a pas l'encodeur « {needed} ». Installez la version complète : winget install --id Gyan.FFmpeg -e")
    return ff, probe


def duration(probe: str | None, src: Path) -> float | None:
    if not probe:
        return None
    r = subprocess.run(
        [probe, "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", str(src)],
        capture_output=True, text=True,
    )
    try:
        return float(r.stdout.strip())
    except ValueError:
        return None


def has_audio(probe: str | None, src: Path) -> bool:
    if not probe:
        return True
    r = subprocess.run(
        [probe, "-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", str(src)],
        capture_output=True, text=True,
    )
    return bool(r.stdout.strip())


def run(ff: str, args: list[str]) -> None:
    cmd = [ff, "-hide_banner", "-loglevel", "error", "-y", *args]
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        print("    ffmpeg a échoué :\n    " + (r.stderr.strip() or "erreur inconnue").replace("\n", "\n    "))
        raise RuntimeError("ffmpeg")


def fmt(n: int) -> str:
    return f"{n / MB:.1f} Mo"


def crop_16_9(y: float) -> str:
    y = min(max(float(y), 0.0), 1.0)
    return f"crop='min(iw,ih*16/9)':'min(ih,iw*9/16)':'(iw-ow)/2':'(ih-oh)*{y}'"


SCALE_720_WIDE = "scale='trunc(min(1280,iw)/2)*2':-2"
# petit côté limité à 1080 px, sans agrandir, dimensions paires
SCALE_1080_SHORT = (
    "scale='if(gt(iw,ih),-2,trunc(min(1080,iw)/2)*2)':'if(gt(iw,ih),trunc(min(1080,ih)/2)*2,-2)'"
)
X264 = ["-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-profile:v", "high", "-movflags", "+faststart"]


def clamp_start(start: float, length: float, dur: float | None) -> float:
    if dur is None:
        return max(0.0, start)
    return max(0.0, min(start, max(0.0, dur - length)))


def make_preview(ff, src, out, s, dur):
    start = clamp_start(float(s["preview_start"]), float(s["preview_duration"]), dur)
    length = min(8.0, float(s["preview_duration"]))
    crf = int(s["preview_crf"])
    while True:
        run(ff, ["-ss", f"{start}", "-i", str(src), "-t", f"{length}", "-an",
                 "-vf", f"{crop_16_9(s['crop_y'])},{SCALE_720_WIDE}", *X264, "-crf", str(crf), str(out)])
        size = out.stat().st_size
        if size <= PREVIEW_TARGET or crf >= 34:
            break
        print(f"    aperçu {fmt(size)} > 3 Mo, nouvel essai en CRF {crf + 3}")
        crf += 3
    flag = "" if size <= PREVIEW_TARGET else "  ATTENTION : au-dessus de l'objectif de 3 Mo"
    print(f"    aperçu      {fmt(size)} (CRF {crf}){flag}")
    return size


def make_full(ff, probe, src, out, crf):
    audio = ["-map", "0:a:0", "-c:a", "aac", "-b:a", "128k"] if has_audio(probe, src) else ["-an"]
    while True:
        run(ff, ["-i", str(src), "-map", "0:v:0", *audio, "-vf", SCALE_1080_SHORT, *X264, "-crf", str(crf), str(out)])
        size = out.stat().st_size
        if size <= GH_FILE_LIMIT or crf >= 32:
            break
        print(f"    vidéo {fmt(size)} > 50 Mo (limite GitHub), nouvel essai en CRF {crf + 4}")
        crf += 4
    if size > GH_FILE_LIMIT:
        print(f"    vidéo       {fmt(size)}  ERREUR : dépasse 50 Mo, GitHub Pages la refusera. Raccourcissez la source.")
    elif size > FULL_TARGET:
        print(f"    vidéo       {fmt(size)} (CRF {crf})  ATTENTION : plus lourde que l'objectif de 25 Mo")
    else:
        print(f"    vidéo       {fmt(size)} (CRF {crf})")
    return size


def make_thumb(ff, src, out, at, crop_y, dur, wide=True):
    at = float(at)
    if dur is not None:
        at = min(max(0.0, at), max(0.0, dur - 0.1))
    vf = f"{crop_16_9(crop_y)},scale='trunc(min(1280,iw)/2)*2':-2" if wide else "scale='trunc(min(1920,iw)/2)*2':-2"
    run(ff, ["-ss", f"{at}", "-i", str(src), "-frames:v", "1", "-vf", vf,
             "-c:v", "libwebp", "-quality", "80", "-compression_level", "6", str(out)])
    print(f"    miniature   {out.stat().st_size // 1024} Ko")


def make_hero_loop(ff, src, out, s, dur):
    length = min(20.0, max(15.0, float(s["hero_duration"])))
    start = clamp_start(float(s["hero_start"]), length, dur)
    run(ff, ["-ss", f"{start}", "-i", str(src), "-t", f"{length}", "-an",
             "-vf", SCALE_1080_SHORT, *X264, "-crf", "26", str(out)])
    print(f"    hero-loop   {fmt(out.stat().st_size)} ({length:.0f} s)")


def signature(src: Path, s: dict) -> str:
    st = src.stat()
    raw = json.dumps({"size": st.st_size, "mtime": int(st.st_mtime), "s": s, "v": 2}, sort_keys=True)
    return hashlib.sha1(raw.encode()).hexdigest()


def load_json(p: Path, default):
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return default


def site_size() -> tuple[int, list[tuple[Path, int]]]:
    total, big = 0, []
    for p in ROOT.rglob("*"):
        rel = p.relative_to(ROOT).parts
        if not p.is_file() or rel[0] in ("_sources", ".git", "node_modules", "scripts"):
            continue
        n = p.stat().st_size
        total += n
        if n > GH_FILE_LIMIT:
            big.append((p, n))
    return total, big


def main() -> None:
    ap = argparse.ArgumentParser(description="Prépare aperçus, vidéos et miniatures du site.")
    ap.add_argument("ids", nargs="*", help="ids de projets à traiter (défaut : toutes les sources)")
    ap.add_argument("--force", action="store_true", help="régénère même si c'est à jour")
    ap.add_argument("--no-build", action="store_true", help="ne relance pas scripts/build.mjs")
    args = ap.parse_args()

    if not SRC.exists():
        SRC.mkdir(parents=True)
    sources = {p.stem: p for p in sorted(SRC.iterdir()) if p.suffix.lower() in SOURCE_EXT}
    targets = args.ids or list(sources)
    if not targets:
        die(f"Aucune vidéo source dans {SRC}. Déposez-y <id>.mp4 (ou lancez import_instagram.py).", 0)

    ff, probe = find_ffmpeg()
    if not probe:
        print("(ffprobe introuvable : les durées ne seront pas vérifiées)")
    settings = load_json(SETTINGS, {})
    base = {**DEFAULTS, **settings.get("_defaults", {})}
    cache = load_json(CACHE, {})
    OUT_VIDEO.mkdir(parents=True, exist_ok=True)
    (OUT_IMG / "projets").mkdir(parents=True, exist_ok=True)

    errors, done = [], 0
    for vid in targets:
        src = sources.get(vid)
        if not src:
            print(f"\n[{vid}] source introuvable : {SRC / (vid + '.mp4')}")
            errors.append(vid)
            continue
        dur = duration(probe, src)
        print(f"\n[{vid}] {src.name}" + (f" · {dur:.1f} s" if dur else ""))

        try:
            if vid == "showreel":
                s = {**SHOWREEL_DEFAULTS, **settings.get("_showreel", {})}
                outs = [OUT_VIDEO / "showreel.mp4", OUT_VIDEO / "hero-loop.mp4", OUT_IMG / "hero.webp"]
                sig = signature(src, s)
                if not args.force and cache.get(vid) == sig and all(o.exists() for o in outs):
                    print("    à jour, ignoré")
                    continue
                make_full(ff, probe, src, outs[0], int(s.get("full_crf", 23)))
                make_hero_loop(ff, src, outs[1], s, dur)
                make_thumb(ff, src, outs[2], s.get("hero_start", 0), 0.5, dur, wide=False)
            else:
                s = {**base, **settings.get(vid, {})}
                outs = [OUT_VIDEO / f"{vid}-preview.mp4", OUT_VIDEO / f"{vid}.mp4", OUT_IMG / "projets" / f"{vid}.webp"]
                sig = signature(src, s)
                if not args.force and cache.get(vid) == sig and all(o.exists() for o in outs):
                    print("    à jour, ignoré")
                    continue
                make_preview(ff, src, outs[0], s, dur)
                make_full(ff, probe, src, outs[1], int(s["full_crf"]))
                make_thumb(ff, src, outs[2], s["thumb_at"], s["crop_y"], dur)
            cache[vid] = sig
            CACHE.write_text(json.dumps(cache, indent=2), encoding="utf-8")
            done += 1
        except RuntimeError:
            errors.append(vid)

    total, big = site_size()
    print(f"\nPoids total du site publié : {fmt(total)} (limite GitHub Pages : 500 Mo)")
    if total > GH_SITE_LIMIT * 0.8:
        print("  ATTENTION : vous approchez de la limite de 500 Mo.")
    for p, n in big:
        print(f"  ERREUR : {p.relative_to(ROOT)} fait {fmt(n)} (> 50 Mo)")

    if done and not args.no_build:
        node = shutil.which("node") or r"C:\Program Files\nodejs\node.exe"
        if Path(node).exists() or shutil.which(node):
            print("\nMise à jour des pages (build)…")
            subprocess.run([node, str(ROOT / "scripts" / "build.mjs")], cwd=ROOT)
        else:
            print("\nNode introuvable : relancez le build vous-même (node scripts/build.mjs).")

    if errors:
        die(f"\nTerminé avec des erreurs pour : {', '.join(errors)}")
    print("\nTerminé.")


if __name__ == "__main__":
    main()
