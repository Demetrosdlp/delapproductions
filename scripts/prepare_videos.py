#!/usr/bin/env python3
"""
Préparation des vidéos du site (ffmpeg requis ; Pillow pour les aperçus à partir de photos).

Sources : _sources/projets/<id>/videos/<nom>.mp4|.mov  et  _sources/projets/<id>/photos/<nom>.jpg
Liste des médias de chaque projet : champ « media » de data/projects.json.

Pour chaque projet :
  /assets/video/<id>-preview.mp4         aperçu muet 8 s, 16/9, 720p (< 3 Mo visé)
                                         - depuis la 1re vidéo (recadrage 16/9, crop_y réglable)
                                         - sinon depuis 2 à 4 photos (zoom lent + fondu enchaîné, boucle sans saut)
  /assets/img/projets/<id>.webp          miniature 16/9 (1280 px)
Pour chaque vidéo du projet :
  /assets/video/<nom>.mp4                vidéo complète, 1080p max, H.264 CRF 23, AAC 128k (< 25 Mo visé)
  /assets/img/projets/<nom>-frame.webp   image d'attente au format d'origine (un vertical reste vertical)

Showreel (_sources/videos/showreel.mp4, monté par build_showreel.py) :
  /assets/video/showreel.mp4             showreel complet (son)
  /assets/video/hero-loop.mp4            boucle muette du hero (depuis _sources/videos/hero-loop.mp4
                                         si build_showreel.py l'a produite, sinon extrait du showreel)
  /assets/img/hero.webp                  image de repli du hero

Projet « à venir » (upcoming dans data/projects.json) : seulement l'image fixe
  /assets/img/projets/<id>.webp  = l'image la plus lisible du teaser, éclaircie si besoin.
Extrait (réglage « extrait » dans videos.json) : la vidéo du projet est un montage de
  moments choisis dans une source longue (jamais publiée telle quelle), timecodes « mm:ss.s ».

Réglages par projet : /scripts/videos.json
Usage :
  py scripts/prepare_videos.py                 tous les projets de data/projects.json (saute ce qui est à jour)
  py scripts/prepare_videos.py nike-nfl        un seul projet (ou plusieurs ids)
  py scripts/prepare_videos.py showreel        le showreel uniquement
  py scripts/prepare_videos.py --force ...     tout régénérer
  py scripts/prepare_videos.py --no-build      ne pas relancer le build du site à la fin
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PROJ_SRC = ROOT / "_sources" / "projets"
SHOWREEL_SRC = ROOT / "_sources" / "videos"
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
PHOTO_EXT = (".jpg", ".jpeg", ".png", ".webp", ".tif", ".tiff")

DEFAULTS = {
    "preview_start": 0,
    "preview_duration": 8,
    "thumb_at": 1,
    "crop_y": 0.5,
    "preview_crf": 28,
    "full_crf": 23,
    "preview_photos": [],
    "photo_focus_y": 0.4,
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
                 "-vf", f"{crop_16_9(s['crop_y'])},{SCALE_720_WIDE},fps=25", *X264, "-crf", str(crf), str(out)])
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


def frame_poster(ff, src, out, at, dur):
    """Image d'attente au format d'origine (pour la fenêtre : un vertical reste vertical)."""
    at = float(at)
    if dur is not None:
        at = min(max(0.0, at), max(0.0, dur - 0.1))
    run(ff, ["-ss", f"{at}", "-i", str(src), "-frames:v", "1",
             "-vf", "scale='if(gt(iw,ih),min(1280,iw),-2)':'if(gt(iw,ih),-2,min(1280,ih))'",
             "-c:v", "libwebp", "-quality", "78", "-compression_level", "6", str(out)])


def find_source(folder: Path, name: str, exts) -> Path | None:
    for ext in exts:
        for p in (folder / (name + ext), folder / (name + ext.upper())):
            if p.exists():
                return p
    return None


def load_projects() -> list[dict]:
    node = shutil.which("node") or r"C:\Program Files\nodejs\node.exe"
    r = subprocess.run([node, str(ROOT / "scripts" / "projects_json.mjs")], capture_output=True, text=True, encoding="utf-8")
    if r.returncode != 0:
        die("Lecture de data/projects.json impossible :\n" + r.stderr)
    return json.loads(r.stdout)


def photo_preview(ff, photos: list[Path], out_video: Path, out_thumb: Path, s: dict) -> None:
    """Aperçu 8 s, 1280x720, 25 i/s à partir de photos : zoom lent + fondu enchaîné, boucle sans saut."""
    try:
        from PIL import Image, ImageOps
    except ImportError:
        die("Pillow est requis :  py -m pip install --user Pillow")
    Image.MAX_IMAGE_PIXELS = None
    W, H, FPS, TOTAL, X = 1280, 720, 25, 8.0, 0.8
    BW, BH = 1600, 900  # image de travail (marge pour le zoom)
    fy = float(s.get("photo_focus_y", 0.4))
    bases = []
    for p in photos:
        with Image.open(p) as raw:
            raw.draft("RGB", (BW * 2, BH * 2))
            im = ImageOps.exif_transpose(raw).convert("RGB")
        w, h = im.size
        if w / h > BW / BH:
            cw, ch = round(h * BW / BH), h
        else:
            cw, ch = w, round(w * BH / BW)
        left = (w - cw) // 2
        top = round((h - ch) * fy)
        bases.append(im.crop((left, top, left + cw, top + ch)).resize((BW, BH), Image.LANCZOS))
    n = len(bases)
    D = TOTAL / n          # décalage entre deux photos
    L = D + X              # durée d'affichage d'une photo (fondu compris)

    def frame_of(i: int, local: float):
        k = min(max(local / L, 0.0), 1.0)
        z = 1.0 + 0.08 * (k if i % 2 == 0 else 1 - k)       # zoom avant / arrière en alternance
        dx = (k - 0.5) * 40 * (1 if i % 2 == 0 else -1)     # léger panoramique
        bw, bh = BW / z, BH / z
        cx, cy = BW / 2 + dx, BH / 2
        box = (cx - bw / 2, cy - bh / 2, cx + bw / 2, cy + bh / 2)
        return bases[i].transform((W, H), Image.EXTENT, box, Image.BICUBIC)

    frames = int(TOTAL * FPS)
    cmd = [ff, "-hide_banner", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24",
           "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", "-an", *X264, "-crf", str(int(s["preview_crf"])), str(out_video)]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stderr=subprocess.PIPE)
    first = None
    for f in range(frames):
        t = (f / FPS + X) % TOTAL  # décalé de X : l'image 0 n'est pas dans un fondu (miniature nette)
        layers = []
        for i in range(n):
            local = (t - i * D) % TOTAL
            if local < L:
                layers.append((i, local))
        layers.sort(key=lambda a: -a[1])  # la plus ancienne d'abord, la nouvelle fond par-dessus
        img = frame_of(*layers[0])
        for i, local in layers[1:]:
            if local < X:
                img = Image.blend(img, frame_of(i, local), local / X)
        if first is None:
            first = img
        proc.stdin.write(img.tobytes())
    proc.stdin.close()
    err = proc.stderr.read().decode("utf-8", "replace")
    if proc.wait() != 0:
        print("    ffmpeg a échoué :\n    " + err)
        raise RuntimeError("ffmpeg")
    first.save(out_thumb, "WEBP", quality=80, method=6)
    print(f"    aperçu      {fmt(out_video.stat().st_size)} (depuis {n} photo{'s' if n > 1 else ''})")
    print(f"    miniature   {out_thumb.stat().st_size // 1024} Ko")


def pick_photos(folder: Path, names: list[str], wanted: list[str]) -> list[Path]:
    """2 à 4 photos pour l'aperçu : celles de preview_photos, sinon les horizontales d'abord."""
    paths = [p for p in (find_source(folder, nm, PHOTO_EXT) for nm in (wanted or names)) if p]
    if wanted:
        return paths[:4]
    try:
        from PIL import Image
        Image.MAX_IMAGE_PIXELS = None

        def wide(p):
            with Image.open(p) as im:
                w, h = im.size
                if im.getexif().get(274, 1) in (5, 6, 7, 8):
                    w, h = h, w
                return w > h
        paths.sort(key=lambda p: not wide(p))  # tri stable : l'ordre de data/projects.json départage
    except ImportError:
        pass
    return paths[:4]


def parse_tc(v) -> float:
    if isinstance(v, (int, float)):
        return float(v)
    t = 0.0
    for x in str(v).split(":"):
        t = t * 60 + float(x)
    return t


def make_extract(ff, folder: Path, cfg: dict) -> Path:
    """Montage de moments d'une source longue : fondus courts entre les moments (image et son)."""
    src = find_source(folder / "videos", cfg["source"], SOURCE_EXT)
    if not src:
        print(f"    source de l'extrait introuvable : {cfg['source']}")
        raise RuntimeError("source")
    out = folder / "videos" / (cfg["nom"] + ".mp4")
    moments = [(parse_tc(a), parse_tc(b)) for a, b in cfg["moments"]]
    sig = signature([src], {"m": moments})
    stamp = out.with_suffix(".sig")
    if out.exists() and stamp.exists() and stamp.read_text() == sig:
        return out
    args, parts = [], []
    f = 0.2
    for i, (a, b) in enumerate(moments):
        d = b - a
        args += ["-ss", f"{a}", "-t", f"{d}", "-i", str(src)]
        parts.append(f"[{i}:v]fps=25,{SCALE_1080_SHORT},setsar=1,fade=t=in:d={f},fade=t=out:st={d - f:.2f}:d={f}[v{i}];"
                     f"[{i}:a]aresample=48000,afade=t=in:d={f},afade=t=out:st={d - f:.2f}:d={f}[a{i}]")
    n = len(moments)
    fc = ";".join(parts) + ";" + "".join(f"[v{i}][a{i}]" for i in range(n)) + f"concat=n={n}:v=1:a=1[v][a]"
    run(ff, [*args, "-filter_complex", fc, "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "veryfast",
             "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", str(out)])
    stamp.write_text(sig)
    total = sum(b - a for a, b in moments)
    print(f"    extrait     {n} moments, {total:.1f} s -> {out.name}")
    return out


def upcoming_still(ff, src: Path, out: Path, crop_y: float = 0.5) -> None:
    """Image la plus lisible du teaser (luminosité, contraste, netteté), recadrée 16/9 et éclaircie si besoin."""
    from PIL import Image, ImageFilter, ImageOps, ImageStat
    tmp = OUT_IMG / "projets" / "_tmp_teaser"
    shutil.rmtree(tmp, ignore_errors=True)
    tmp.mkdir(parents=True)
    run(ff, ["-i", str(src), "-vf", "fps=2", "-q:v", "2", str(tmp / "%04d.jpg")])
    best, best_sc = None, -1.0
    for f in sorted(tmp.glob("*.jpg")):
        with Image.open(f) as im:
            g = im.convert("L").resize((240, 427))
            st = ImageStat.Stat(g)
            sharp = ImageStat.Stat(g.filter(ImageFilter.FIND_EDGES)).var[0]
            sc = min(st.mean[0], 110) / 110 * 2 + min(st.stddev[0], 70) / 70 + min(sharp, 1500) / 1500
            if sc > best_sc:
                best, best_sc = f, sc
    with Image.open(best) as im:
        im = im.convert("RGB")
        # bandes noires incrustées (format cinéma dans une vidéo verticale) : retirées d'abord
        g = im.convert("L")
        rows = [ImageStat.Stat(g.crop((0, y, g.width, y + 1))).mean[0] for y in range(g.height)]
        y0 = next((y for y, v in enumerate(rows) if v > 12), 0)
        y1 = g.height - next((y for y, v in enumerate(reversed(rows)) if v > 12), 0)
        im = im.crop((0, y0, im.width, y1))
        w, h = im.size
        ch = round(w * 9 / 16)
        if ch < h:
            top = round((h - ch) * min(max(crop_y, 0), 1))
            im = im.crop((0, top, w, top + ch))
        mean = ImageStat.Stat(im.convert("L")).mean[0]
        if mean < 95:  # éclaircissement doux (gamma) + contraste automatique léger
            gamma = max(0.55, min(1.0, math.log(95 / 255) / math.log(max(mean, 5) / 255)))
            lut = [round(255 * (i / 255) ** gamma) for i in range(256)]
            im = ImageOps.autocontrast(im.point(lut * 3), cutoff=0.5)
        if im.width > 1280:
            im = im.resize((1280, round(1280 * im.height / im.width)), Image.LANCZOS)
        im.save(out, "WEBP", quality=82, method=6)
    shutil.rmtree(tmp, ignore_errors=True)
    print(f"    image fixe  {best.name} du teaser -> {out.name} ({out.stat().st_size // 1024} Ko)")


def signature(srcs: list[Path], s: dict) -> str:
    raw = json.dumps({"src": [[p.name, p.stat().st_size, int(p.stat().st_mtime)] for p in srcs], "s": s, "v": 3}, sort_keys=True)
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


def do_showreel(ff, probe, settings, cache, force) -> bool:
    src = find_source(SHOWREEL_SRC, "showreel", SOURCE_EXT)
    if not src:
        print(f"\n[showreel] source introuvable : {SHOWREEL_SRC / 'showreel.mp4'} (lancez build_showreel.py)")
        raise RuntimeError("source")
    loop_src = find_source(SHOWREEL_SRC, "hero-loop", SOURCE_EXT)
    dur = duration(probe, src)
    print(f"\n[showreel] {src.name}" + (f" · {dur:.1f} s" if dur else ""))
    s = {**SHOWREEL_DEFAULTS, **settings.get("_showreel", {})}
    outs = [OUT_VIDEO / "showreel.mp4", OUT_VIDEO / "hero-loop.mp4", OUT_IMG / "hero.webp"]
    sig = signature([src] + ([loop_src] if loop_src else []), s)
    if not force and cache.get("showreel") == sig and all(o.exists() for o in outs):
        print("    à jour, ignoré")
        return False
    make_full(ff, probe, src, outs[0], int(s.get("full_crf", 23)))
    if loop_src:
        run(ff, ["-i", str(loop_src), "-an", "-vf", SCALE_1080_SHORT, *X264, "-crf", "26", str(outs[1])])
        print(f"    hero-loop   {fmt(outs[1].stat().st_size)} (depuis {loop_src.name})")
        make_thumb(ff, loop_src, outs[2], 0, 0.5, duration(probe, loop_src), wide=False)
    else:
        make_hero_loop(ff, src, outs[1], s, dur)
        make_thumb(ff, src, outs[2], s.get("hero_start", 0), 0.5, dur, wide=False)
    cache["showreel"] = sig
    return True


def do_project(ff, probe, pid, proj, settings, base, cache, force) -> bool:
    folder = PROJ_SRC / pid
    media = (proj or {}).get("media") or {}
    vnames = media.get("videos") or sorted(p.stem for p in (folder / "videos").glob("*") if p.suffix.lower() in SOURCE_EXT)
    pnames = media.get("photos") or sorted(p.stem for p in (folder / "photos").glob("*") if p.suffix.lower() in PHOTO_EXT)
    s = {**base, **settings.get(pid, {})}
    preview, thumb = OUT_VIDEO / f"{pid}-preview.mp4", OUT_IMG / "projets" / f"{pid}.webp"
    if (proj or {}).get("upcoming"):
        print(f"\n[{pid}] à venir : image fixe seulement")
        teaser = find_source(folder / "videos", proj.get("teaser") or pid, SOURCE_EXT)
        if not teaser:
            print("    teaser introuvable")
            raise RuntimeError("source")
        sig = signature([teaser], {"upcoming": 3, "y": s.get("still_crop_y", 0.5)})
        if force or cache.get(pid + ":still") != sig or not thumb.exists():
            upcoming_still(ff, teaser, thumb, float(s.get("still_crop_y", 0.5)))
            cache[pid + ":still"] = sig
            return True
        print("    à jour, ignoré")
        return False
    if s.get("extrait"):
        make_extract(ff, folder, s["extrait"])
    print(f"\n[{pid}] {len(vnames)} vidéo(s), {len(pnames)} photo(s)")
    vids = []
    for nm in vnames:
        src = find_source(folder / "videos", nm, SOURCE_EXT)
        if not src:
            print(f"    vidéo introuvable : {folder / 'videos' / (nm + '.mp4')}")
            raise RuntimeError("source")
        vids.append((nm, src))
    changed = False

    if vids:
        main_src = vids[0][1]
        keys = ("preview_start", "preview_duration", "thumb_at", "crop_y", "preview_crf")
        sig = signature([main_src], {k: s[k] for k in keys})
        if force or cache.get(pid + ":preview") != sig or not (preview.exists() and thumb.exists()):
            dur = duration(probe, main_src)
            make_preview(ff, main_src, preview, s, dur)
            make_thumb(ff, main_src, thumb, s["thumb_at"], s["crop_y"], dur)
            cache[pid + ":preview"] = sig
            changed = True
        for nm, src in vids:
            full, frame = OUT_VIDEO / f"{nm}.mp4", OUT_IMG / "projets" / f"{nm}-frame.webp"
            sig = signature([src], {"crf": s["full_crf"], "thumb_at": s["thumb_at"]})
            if not force and cache.get(nm + ":full") == sig and full.exists() and frame.exists():
                continue
            dur = duration(probe, src)
            print(f"  {nm}" + (f" · {dur:.1f} s" if dur else ""))
            make_full(ff, probe, src, full, int(s["full_crf"]))
            frame_poster(ff, src, frame, s["thumb_at"], dur)
            cache[nm + ":full"] = sig
            changed = True
    elif pnames:
        photos = pick_photos(folder / "photos", pnames, s.get("preview_photos") or [])
        if not photos:
            print("    aucune photo source trouvée")
            raise RuntimeError("source")
        sig = signature(photos, {k: s[k] for k in ("preview_crf", "photo_focus_y")})
        if force or cache.get(pid + ":preview") != sig or not (preview.exists() and thumb.exists()):
            photo_preview(ff, photos, preview, thumb, s)
            cache[pid + ":preview"] = sig
            changed = True
    else:
        print("    aucun média : la vignette reste un aplat")
    if not changed:
        print("    à jour, ignoré")
    return changed


def main() -> None:
    ap = argparse.ArgumentParser(description="Prépare aperçus, vidéos et miniatures du site.")
    ap.add_argument("ids", nargs="*", help="ids de projets (défaut : tous ceux de data/projects.json) ou « showreel »")
    ap.add_argument("--force", action="store_true", help="régénère même si c'est à jour")
    ap.add_argument("--no-build", action="store_true", help="ne relance pas scripts/build.mjs")
    args = ap.parse_args()

    projects = {p["id"]: p for p in load_projects()}
    targets = args.ids or list(projects)
    ff, probe = find_ffmpeg()
    if not probe:
        print("(ffprobe introuvable : les durées ne seront pas vérifiées)")
    settings = load_json(SETTINGS, {})
    base = {**DEFAULTS, **settings.get("_defaults", {})}
    cache = load_json(CACHE, {})
    OUT_VIDEO.mkdir(parents=True, exist_ok=True)
    (OUT_IMG / "projets").mkdir(parents=True, exist_ok=True)

    errors, done = [], 0
    for pid in targets:
        try:
            if pid == "showreel":
                changed = do_showreel(ff, probe, settings, cache, args.force)
            else:
                if pid not in projects:
                    print(f"\n[{pid}] absent de data/projects.json : préparé quand même (non affiché sur le site)")
                changed = do_project(ff, probe, pid, projects.get(pid), settings, base, cache, args.force)
            done += changed
        except RuntimeError:
            errors.append(pid)
        CACHE.write_text(json.dumps(cache, indent=2), encoding="utf-8")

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
