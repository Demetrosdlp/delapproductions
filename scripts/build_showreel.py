#!/usr/bin/env python3
"""
Showreel monté avec ffmpeg, à partir des vidéos de _sources/projets/<id>/videos/.
(ffmpeg + Pillow requis ; police : _sources/fonts/SpaceGrotesk[wght].ttf)

1) ANALYSE (une fois, ou quand de nouvelles vidéos arrivent) :
     py scripts/build_showreel.py --analyse
   - découpe chaque vidéo en plans (détection de changement de plan ffmpeg, scene > 0.3)
   - note chaque plan : luminosité, netteté, couleur, texte incrusté probable
   - écarte les plans sombres, flous, avec texte, ou de moins de 0,6 s
   - propose un montage dans scripts/showreel.json (ÉCRASE le montage existant :
     sans --analyse, le fichier n'est jamais réécrit)
   Résultats bruts : _sources/showreel/analyse/<vidéo>.json, planche des plans
   candidats : _sources/showreel/candidats-<projet>.jpg

2) MONTAGE (à chaque modification de scripts/showreel.json) :
     py scripts/build_showreel.py
   - rend chaque plan (cache : seuls les plans modifiés sont recalculés)
   - assemble _sources/videos/showreel.mp4 (1920x1080, 25 i/s, H.264 CRF 20, AAC 192k, faststart)
   - planche contact numérotée : _sources/showreel-planche.jpg
   - boucle du hero (15-20 s, muette, sans saut) : _sources/videos/hero-loop.mp4
   Puis : py scripts/prepare_videos.py showreel   (versions du site + poster du hero)

Options : --plans 3,7     ne rend que ces plans puis assemble
          --no-hero       ne refait pas la boucle du hero
          --force         ignore le cache des plans

Effets disponibles dans showreel.json :
  "plein"        plan horizontal (recadré en 16/9 si besoin, crop_y réglable)
  "recadrage"    plan vertical recadré en 16/9 (crop_y : 0 = haut, 1 = bas)
  "triptyque"    3 plans verticaux côte à côte (liste "sources")
  "carton-titre" / "carton-fin"   cartons dans la DA du site
Audio : "silence" (V1 sans musique), "original" (son des plans), "musique" (fichier de
_sources/music/ : coupes recalées sur les temps détectés, fondu final).
"""
from __future__ import annotations

import argparse
import array
import hashlib
import json
import math
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "_sources"
PROJETS = SRC / "projets"
WORK = SRC / "showreel"
ANALYSE = WORK / "analyse"
CLIPS = WORK / "plans"
CONFIG = ROOT / "scripts" / "showreel.json"
FONT = SRC / "fonts" / "SpaceGrotesk[wght].ttf"
OUT = SRC / "videos" / "showreel.mp4"
HERO = SRC / "videos" / "hero-loop.mp4"
SHEET = SRC / "showreel-planche.jpg"
MUSIC_DIR = SRC / "music"

W, H, FPS = 1920, 1080, 25
BG = (17, 18, 20)
ACCENT = (242, 169, 59)
REC = (255, 77, 61)
TEXT = (245, 243, 238)
TEXT3 = (163, 165, 171)
VIDEO_EXT = (".mp4", ".mov", ".m4v")
MUSIC_EXT = (".mp3", ".wav", ".m4a", ".aac", ".flac", ".ogg")
INTER = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "14", "-pix_fmt", "yuv420p", "-r", str(FPS)]

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

try:
    from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageStat
except ImportError:
    print("Pillow est requis :  py -m pip install --user Pillow")
    sys.exit(1)


# --------------------------------------------------------------------------- outils
def ffbin(name: str) -> str:
    p = shutil.which(name)
    if not p:
        links = Path(os.environ.get("LOCALAPPDATA", "")) / "Microsoft" / "WinGet" / "Links" / f"{name}.exe"
        p = str(links) if links.exists() else None
    if not p:
        print(f"{name} introuvable (winget install --id Gyan.FFmpeg -e)")
        sys.exit(1)
    return p


FF, PROBE = ffbin("ffmpeg"), ffbin("ffprobe")


def run(args: list[str], **kw) -> subprocess.CompletedProcess:
    r = subprocess.run([FF, "-hide_banner", "-loglevel", "error", "-y", *args], capture_output=True, **kw)
    if r.returncode != 0:
        err = r.stderr.decode("utf-8", "replace") if isinstance(r.stderr, bytes) else r.stderr
        raise RuntimeError("ffmpeg : " + err.strip()[-1500:])
    return r


def probe(src: Path) -> dict:
    r = subprocess.run([PROBE, "-v", "error", "-select_streams", "v:0", "-show_entries",
                        "stream=width,height:stream_side_data=rotation:format=duration", "-of", "json", str(src)],
                       capture_output=True, text=True)
    d = json.loads(r.stdout or "{}")
    s = (d.get("streams") or [{}])[0]
    w, h = s.get("width", 0), s.get("height", 0)
    if any(abs(int(x.get("rotation", 0))) in (90, 270) for x in s.get("side_data_list", [])):
        w, h = h, w
    a = subprocess.run([PROBE, "-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", str(src)],
                       capture_output=True, text=True).stdout.strip()
    return {"w": w, "h": h, "dur": float(d.get("format", {}).get("duration", 0) or 0), "audio": bool(a)}


def rel(p: Path) -> str:
    return p.relative_to(ROOT).as_posix()


def font(size: int, weight: int = 700) -> ImageFont.FreeTypeFont:
    if not FONT.exists():
        print(f"Police absente : {rel(FONT)} (Space Grotesk, Google Fonts, licence OFL)")
        sys.exit(1)
    f = ImageFont.truetype(str(FONT), size)
    try:
        f.set_variation_by_axes([weight])
    except Exception:
        pass
    return f


def tc(t: float) -> str:
    f = int(round(t * FPS))
    return f"{f // FPS // 60:02d}:{f // FPS % 60:02d}:{f % FPS:02d}"


# --------------------------------------------------------------------------- 1. analyse
# importance des projets dans le montage (1 = gros projet) ; projet absent = 0.6
POIDS = {
    "kurzawa-phoenix": 1.0, "nike-nfl": 1.0, "mcdonalds-grimace": 1.0, "asics-zalando": 0.9,
    "psg": 0.9, "redbull-tour-de-rance": 0.9, "warner-superman": 0.9, "flamby-elian-leboncoin": 0.8,
    "inoxtag-echecs-2": 0.8, "joyca-trouve-le-cadavre-2": 0.8, "sleeq-jhag": 0.7, "vico-batzhair": 0.7,
}
OUVERTURE = ["kurzawa-phoenix", "nike-nfl", "kurzawa-phoenix", "mcdonalds-grimace"]


def all_sources() -> list[tuple[str, Path]]:
    out = []
    for d in sorted(PROJETS.iterdir()) if PROJETS.exists() else []:
        for v in sorted((d / "videos").glob("*")):
            # les extraits sont dérivés d'une autre source (déjà analysée)
            if v.suffix.lower() in VIDEO_EXT and not v.stem.endswith("-extrait"):
                out.append((d.name, v))
    return out


def frame_metrics(im: Image.Image) -> dict:
    g = im.convert("L")
    w, h = g.size
    st = ImageStat.Stat(g)
    mean, contrast = st.mean[0], st.stddev[0]
    edges = g.filter(ImageFilter.FIND_EDGES).crop((2, 2, w - 2, h - 2))
    sharp = ImageStat.Stat(edges).var[0]
    sat = ImageStat.Stat(im.convert("HSV")).mean[1] / 255

    # texte incrusté probable : petites zones très claires, très contrastées, dans une bande
    def band_score(box):
        b = g.crop(box)
        hist = b.histogram()
        n = max(1, sum(hist))
        bright = sum(hist[228:]) / n
        e = ImageStat.Stat(edges.crop((box[0], box[1] - 2, box[2], box[3] - 2))).mean[0]
        return bright, e
    e_all = ImageStat.Stat(edges).mean[0] + 1e-3
    text = 0.0
    for box in ((int(w * .1), int(h * .62), int(w * .9), int(h * .95)),   # sous-titres
                (int(w * .1), int(h * .05), int(w * .9), int(h * .30))):  # titres en haut
        bright, e = band_score(box)
        if 0.004 < bright < 0.12 and e / e_all > 1.6:
            text = max(text, min(1.0, (e / e_all - 1.6) / 1.5 + 0.4))
    # carton (texte ou logo sur fond uni sombre)
    hist = g.histogram()
    n = sum(hist)
    dark = sum(hist[:40]) / n
    if dark > 0.75 and sum(hist[200:]) / n > 0.003:
        text = max(text, 0.9)
    return {"mean": round(mean, 1), "contrast": round(contrast, 1), "sharp": round(sharp, 1),
            "sat": round(sat, 3), "text": round(text, 2)}


def analyse_video(pid: str, src: Path) -> dict:
    cache = ANALYSE / f"{src.stem}.json"
    st = src.stat()
    key = f"{st.st_size}-{int(st.st_mtime)}-v2"
    if cache.exists():
        d = json.loads(cache.read_text(encoding="utf-8"))
        few_cuts = d["dur"] / max(1, len(d["plans"])) > 3.5
        if d.get("key") == key and (not few_cuts or d.get("seuil") == 0.15):
            return d
    info = probe(src)
    print(f"  {src.name} · {info['dur']:.1f} s · {info['w']}x{info['h']}", flush=True)

    # a) changements de plan ; si les plans semblent très longs (coupes ratées), second passage plus sensible
    def detect(th):
        r = subprocess.run([FF, "-hide_banner", "-nostats", "-i", str(src), "-an", "-sn",
                            "-vf", f"scale=320:-2,select='gt(scene,{th})',showinfo", "-f", "null", "-"],
                           capture_output=True, text=True, encoding="utf-8", errors="replace")
        return sorted({round(float(m), 3) for m in re.findall(r"pts_time:([\d.]+)", r.stderr)})
    seuil = 0.3
    cuts = detect(seuil)
    if info["dur"] / (len(cuts) + 1) > 3.5:
        seuil = 0.15
        cuts = detect(seuil)
    bounds = [0.0] + [c for c in cuts if 0.05 < c < info["dur"] - 0.05] + [info["dur"]]
    # b) images échantillons : 3 par seconde, 320 px
    tmp = WORK / "tmp-frames"
    shutil.rmtree(tmp, ignore_errors=True)
    tmp.mkdir(parents=True)
    run(["-i", str(src), "-an", "-vf", "fps=3,scale=320:-2", "-q:v", "4", str(tmp / "%06d.jpg")])
    frames = sorted(tmp.glob("*.jpg"))
    metrics = []
    for i, f in enumerate(frames):
        with Image.open(f) as im:
            m = frame_metrics(im.convert("RGB"))
        m["t"] = round((i + 0.5) / 3, 3)
        metrics.append(m)
    shutil.rmtree(tmp, ignore_errors=True)
    # c) plans
    shots = []
    for a, b in zip(bounds, bounds[1:]):
        a2, b2 = a + 0.08, b - 0.08  # on évite les images de transition
        ms = [m for m in metrics if a2 <= m["t"] <= b2]
        if not ms:
            continue
        med = lambda k: sorted(x[k] for x in ms)[len(ms) // 2]
        shots.append({"debut": round(a2, 2), "fin": round(b2, 2), "duree": round(b2 - a2, 2),
                      "mean": med("mean"), "contrast": med("contrast"), "sharp": med("sharp"),
                      "sat": med("sat"), "text": max(x["text"] for x in ms),
                      "t_best": max(ms, key=lambda x: x["sharp"])["t"]})
    d = {"key": key, "seuil": seuil, "projet": pid, "source": rel(src), **info, "plans": shots,
         "images": [[m["t"], m["mean"], m["contrast"], m["sharp"], m["sat"], m["text"]] for m in metrics]}
    ANALYSE.mkdir(parents=True, exist_ok=True)
    cache.write_text(json.dumps(d, indent=1), encoding="utf-8")
    return d


def split_long(d: dict) -> list[dict]:
    """Plans de plus de 4 s : découpés en fenêtres de 2,5 s, notées séparément (images échantillons)."""
    imgs = d.get("images") or []
    out = []
    for s in d["plans"]:
        if s["duree"] <= 4:
            out.append(s)
            continue
        k = int(s["duree"] // 2.5)
        for j in range(k):
            a, b = s["debut"] + j * 2.5, s["debut"] + (j + 1) * 2.5
            ms = [dict(zip(("t", "mean", "contrast", "sharp", "sat", "text"), m)) for m in imgs if a <= m[0] <= b]
            if not ms:
                out.append({**s, "debut": round(a, 2), "fin": round(b, 2), "duree": 2.5, "t_best": round((a + b) / 2, 2)})
                continue
            med = lambda key: sorted(x[key] for x in ms)[len(ms) // 2]
            out.append({"debut": round(a, 2), "fin": round(b, 2), "duree": 2.5, "mean": med("mean"),
                        "contrast": med("contrast"), "sharp": med("sharp"), "sat": med("sat"),
                        "text": max(x["text"] for x in ms), "t_best": max(ms, key=lambda x: x["sharp"])["t"]})
    return out


def score_shots(d: dict) -> list[dict]:
    shots = split_long(d)
    if not shots:
        return []
    means = sorted(s["mean"] for s in shots)
    dark = min(38, max(18, means[len(means) // 2] * 0.55))  # seuil relatif : un film sombre reste sombre
    sharp_sorted = sorted(s["sharp"] for s in shots)
    med_sharp = sharp_sorted[len(sharp_sorted) // 2] or 1
    out = []
    for s in shots:
        why = []
        if s["duree"] < 0.6:
            why.append("trop court")
        if s["mean"] < dark:
            why.append("trop sombre")
        if s["sharp"] < med_sharp * 0.45:
            why.append("flou")
        if s["text"] >= 0.5:
            why.append("texte incrusté")
        if s["contrast"] < 14:
            why.append("plat")
        sharp_n = min(1.5, s["sharp"] / med_sharp)
        sc = 0.45 * sharp_n + 0.30 * min(1, s["sat"] * 2.2) + 0.25 * min(1, s["contrast"] / 60)
        sc -= 0.4 * s["text"]
        out.append({**s, "score": round(sc, 3), "rejet": why})
    return out


def contact_candidates(pid: str, src: Path, shots: list[dict]) -> None:
    """Planche des plans retenus pour un projet (pour vérifier à l'œil)."""
    keep = [s for s in shots if not s["rejet"]][:30]
    if not keep:
        return
    tw, th = 240, 135
    cols = 6
    rows = math.ceil(len(keep) / cols)
    sheet = Image.new("RGB", (cols * tw, rows * (th + 18)), BG)
    dr = ImageDraw.Draw(sheet)
    f = font(13, 500)
    tmp = WORK / "tmp-cand.jpg"
    for i, s in enumerate(keep):
        run(["-ss", str(s["t_best"]), "-i", str(src), "-frames:v", "1", "-vf", f"scale=-2:{th}", str(tmp)])
        with Image.open(tmp) as im:
            im = im.convert("RGB")
            im.thumbnail((tw, th))
            sheet.paste(im, ((i % cols) * tw + (tw - im.width) // 2, (i // cols) * (th + 18)))
        dr.text(((i % cols) * tw + 4, (i // cols) * (th + 18) + th + 1), f"{s['debut']:.1f}s  {s['duree']:.1f}s  {s['score']:.2f}", font=f, fill=TEXT)
    tmp.unlink(missing_ok=True)
    sheet.save(WORK / f"candidats-{src.stem}.jpg", quality=82)


def propose(results: list[tuple[str, Path, dict, list[dict]]], exclus: list[dict]) -> dict:
    """Montage proposé : ouverture rapide, carton titre, corps alterné, plan fort, carton de fin."""
    used = {}  # source -> liste d'intervalles utilisés
    # passages exclus à la main (texte incrusté, logo…) : jamais reproposés
    for e in exclus:
        if e.get("projet") and not e.get("source"):
            for _, src, _, _ in results:
                if src.parent.parent.name == e["projet"]:
                    used.setdefault(rel(src), []).append((-1, 1e9))
        elif e.get("source"):
            used.setdefault(e["source"], []).append((float(e.get("debut", 0)) - 0.05, float(e.get("fin", 1e9)) + 0.05))

    def free(src, a, b):
        return all(b <= x or a >= y for x, y in used.get(src, []))

    def take(src, a, b, margin=1.0):
        used.setdefault(src, []).append((a - margin, b + margin))  # marge : pas deux plans collés

    by_pid: dict[str, list[tuple[Path, dict, dict]]] = {}
    for pid, src, info, shots in results:
        for s in shots:
            if not s["rejet"]:
                by_pid.setdefault(pid, []).append((src, info, s))
    for pid in by_pid:
        by_pid[pid].sort(key=lambda x: -x[2]["score"])

    def best(pid, min_len, n=1, vertical=None):
        got = []
        for src, info, s in by_pid.get(pid, []):
            if vertical is not None and (info["h"] > info["w"]) != vertical:
                continue
            if s["duree"] < min_len:
                continue
            mid = s["debut"] + (s["duree"] - min_len) / 2  # on prend le milieu du plan
            if not free(rel(src), mid, mid + min_len):
                continue
            got.append((src, info, s, round(mid, 2)))
            # verticaux : peu de matière, on accepte des fenêtres plus proches
            take(rel(src), mid, mid + min_len, 0.3 if info["h"] > info["w"] else 1.0)
            if len(got) == n:
                break
        return got

    def make_plan(pid, dur, fast=False):
        cand = by_pid.get(pid, [])
        if not cand:
            return None
        vertical = cand[0][1]["h"] > cand[0][1]["w"]
        if vertical:
            # montage nerveux (plans courts) : le triptyque se raccourcit plutôt que de disparaître
            for d in sorted({dur, min(dur, 1.4), min(dur, 1.0)}, reverse=True):
                trio = best(pid, d, 3, vertical=True)
                if len(trio) == 3:
                    return {"projet": pid, "effet": "triptyque", "duree": d,
                            "sources": [{"source": rel(t[0]), "debut": t[3], "crop_y": 0.4} for t in trio]}
                for t in trio:  # pas assez de matière : on rend les plans
                    used[rel(t[0])].pop()
            one = best(pid, dur, 1, vertical=True)
            if not one:
                return None
            src, info, s, a = one[0]
            return {"projet": pid, "effet": "recadrage", "source": rel(src), "debut": a, "duree": dur, "crop_y": 0.4}
        one = best(pid, dur, 1)
        if not one:
            return None
        src, info, s, a = one[0]
        return {"projet": pid, "effet": "plein", "source": rel(src), "debut": a, "duree": dur}

    plans = []
    # ouverture : 3 à 5 plans rapides des plus gros projets
    for pid in OUVERTURE:
        p = make_plan(pid, 1.2 if pid != "kurzawa-phoenix" else 0.8, fast=True)
        if p:
            plans.append(p)
    plans.append({"effet": "carton-titre", "duree": 2.0})

    # plan final réservé : le meilleur plan horizontal de Kurzawa (sinon du meilleur projet)
    final = make_plan("kurzawa-phoenix", 2.5) or None

    # corps : par tours (chaque projet une fois, puis les plus importants à nouveau),
    # ordre varié d'un tour à l'autre, jamais deux plans du même projet à la suite
    quotas = {pid: max(1, round(POIDS.get(pid, 0.6) * 3.4)) for pid in by_pid}
    quotas["kurzawa-phoenix"] = quotas.get("kurzawa-phoenix", 0) - 1
    durs = [1.6, 2.0, 1.2, 2.4, 1.4, 1.8, 1.0, 2.2, 1.5]
    body, last, k, target, rnd = [], None, 0, 54.0, 0
    is_v = lambda pid: by_pid[pid][0][1]["h"] > by_pid[pid][0][1]["w"]
    while sum(p["duree"] for p in body) < target and any(q > 0 for q in quotas.values()):
        tour = sorted((pid for pid in quotas if quotas[pid] > 0), key=lambda pid: (-POIDS.get(pid, 0.6), pid))
        # mélange déterministe : on alterne horizontaux et verticaux, et on décale le départ à chaque tour
        hs = [x for x in tour if not is_v(x)]
        vs = [x for x in tour if is_v(x)]
        hs = hs[rnd % max(1, len(hs)):] + hs[:rnd % max(1, len(hs))] if rnd % 2 == 0 else hs[::-1]
        tour = []
        while hs or vs:
            tour += hs[:2]
            hs = hs[2:]
            if vs:
                tour.append(vs.pop(0))
        if tour and tour[0] == last and len(tour) > 1:
            tour[0], tour[1] = tour[1], tour[0]
        for pid in tour:
            if sum(p["duree"] for p in body) >= target:
                break
            dur = durs[k % len(durs)]
            if is_v(pid):
                dur = max(dur, 1.8)  # un triptyque a besoin d'un peu de temps
            quotas[pid] -= 1
            p = make_plan(pid, dur)
            if p and pid != last:
                body.append(p)
                last, k = pid, k + 1
        rnd += 1
    plans += body
    if final:
        plans.append(final)
    plans.append({"effet": "carton-fin", "duree": 3.0})
    return plans


def cmd_candidats(pids: list[str]) -> None:
    """Analyse des projets donnés et planche de leurs meilleurs plans, sans toucher au montage."""
    sources = [(pid, src) for pid, src in all_sources() if not pids or pid in pids]
    if not sources:
        print("Aucune vidéo pour ces projets.")
        return
    best = []
    for pid, src in sources:
        d = analyse_video(pid, src)
        shots = sorted((s for s in score_shots(d) if not s["rejet"]), key=lambda s: -s["score"])
        contact_candidates(pid, src, shots)
        print(f"  {src.stem:<30} {len(shots)} plans retenus · planche {rel(WORK)}/candidats-{src.stem}.jpg")
        best += [(pid, src, sh) for sh in shots[:8]]
    tw, th, cols = 320, 180, 6
    rows = math.ceil(len(best) / cols)
    sheet = Image.new("RGB", (cols * tw, rows * (th + 40) + 60), BG)
    dr = ImageDraw.Draw(sheet)
    dr.text((12, 14), "Candidats showreel (non montés) — meilleurs plans par projet", font=font(26, 700), fill=TEXT)
    f1, f2 = font(15, 700), font(14, 500)
    tmp = WORK / "tmp-cand.jpg"
    for i, (pid, src, sh) in enumerate(best):
        x, y = (i % cols) * tw, 60 + (i // cols) * (th + 40)
        run(["-ss", str(sh["t_best"]), "-i", str(src), "-frames:v", "1", "-vf", f"scale=-2:{th}", str(tmp)])
        with Image.open(tmp) as im:
            im = im.convert("RGB"); im.thumbnail((tw - 6, th))
            sheet.paste(im, (x + (tw - im.width) // 2, y))
        dr.text((x + 6, y + th + 3), pid, font=f1, fill=ACCENT)
        dr.text((x + 6, y + th + 21), f"début {sh['debut']:.1f} s · {sh['duree']:.1f} s · note {sh['score']:.2f}", font=f2, fill=TEXT3)
    tmp.unlink(missing_ok=True)
    out = SRC / "showreel-candidats.jpg"
    sheet.save(out, quality=85)
    print(f"Planche des candidats : {rel(out)} (le montage scripts/showreel.json n'est pas modifié)")


def cmd_analyse() -> None:
    sources = all_sources()
    if not sources:
        print("Aucune vidéo dans _sources/projets/<id>/videos/.")
        return
    print(f"Analyse de {len(sources)} vidéo(s)…")
    results = []
    for pid, src in sources:
        d = analyse_video(pid, src)
        shots = score_shots(d)
        ok = [s for s in shots if not s["rejet"]]
        rej = {}
        for s in shots:
            for w in s["rejet"]:
                rej[w] = rej.get(w, 0) + 1
        print(f"    {src.stem:<34} {len(shots):>4} plans · {len(ok):>3} retenus · écartés : "
              + (", ".join(f"{k} {v}" for k, v in rej.items()) or "aucun"))
        contact_candidates(pid, src, sorted(ok, key=lambda s: -s["score"]))
        results.append((pid, src, d, sorted(shots, key=lambda s: -s["score"])))
    cfg = load_config(default=True)
    plans = propose(results, cfg.get("exclus", []))
    cfg["plans"] = plans
    save_config(cfg)
    total = sum(p["duree"] for p in plans)
    print(f"\nMontage proposé : {len(plans)} plans, {total:.1f} s -> {rel(CONFIG)}")
    print(f"Plans candidats par vidéo : {rel(WORK)}/candidats-*.jpg")


# --------------------------------------------------------------------------- config
DEFAULT_CONFIG = {
    "_aide": [
        "Liste des plans du showreel, dans l'ordre. Après modification : py scripts/build_showreel.py",
        "Chaque plan : effet (plein | recadrage | triptyque | carton-titre | carton-fin), duree (s),",
        "source + debut (s) ; recadrage : crop_y (0 = haut, 1 = bas) ; triptyque : 3 sources {source, debut, crop_y}.",
        "n = numéro affiché sur la planche contact (recalculé à chaque montage).",
        "audio.mode : silence | original | musique (fichier de _sources/music/, coupes recalées sur les temps).",
        "hero : plans de la boucle du hero (numéros n), durée de chaque plan.",
        "exclus : passages jamais reproposés par --analyse ({source, debut, fin} ou {projet} pour tout un projet)."
    ],
    "exclus": [],
    "audio": {"mode": "silence", "musique": "", "fondu_fin": 1.5, "caler_sur_temps": True},
    "fondu_debut": 0.4,
    "fondu_fin": 0.8,
    "hero": {"plans": [], "duree_plan": 2.2, "fondu_boucle": 0.6},
    "plans": []
}


def load_config(default=False) -> dict:
    if CONFIG.exists():
        cfg = json.loads(CONFIG.read_text(encoding="utf-8"))
        for k, v in DEFAULT_CONFIG.items():
            cfg.setdefault(k, v)
        return cfg
    if default:
        return json.loads(json.dumps(DEFAULT_CONFIG))
    print(f"{rel(CONFIG)} introuvable : lancez d'abord  py scripts/build_showreel.py --analyse")
    sys.exit(1)


def save_config(cfg: dict) -> None:
    for i, p in enumerate(cfg["plans"], 1):
        p.pop("n", None)
    plans = [{"n": i, **p} for i, p in enumerate(cfg["plans"], 1)]
    cfg = {**cfg, "plans": plans}
    # une ligne par plan : lisible et facile à modifier à la main
    body = json.dumps({k: v for k, v in cfg.items() if k != "plans"}, ensure_ascii=False, indent=2)[:-2]
    lines = ",\n    ".join(json.dumps(p, ensure_ascii=False) for p in plans)
    CONFIG.write_text(body + ',\n  "plans": [\n    ' + lines + "\n  ]\n}\n", encoding="utf-8")


# --------------------------------------------------------------------------- 2. cartons
def corners(dr: ImageDraw.ImageDraw, inset=72, length=72, w=6, color=ACCENT):
    x0, y0, x1, y1 = inset, inset, W - inset, H - inset
    for (x, y, dx, dy) in ((x0, y0, 1, 1), (x1, y0, -1, 1), (x0, y1, 1, -1), (x1, y1, -1, -1)):
        dr.rectangle((min(x, x + dx * length), min(y, y + dy * w), max(x, x + dx * length), max(y, y + dy * w)), fill=color)
        dr.rectangle((min(x, x + dx * w), min(y, y + dy * length), max(x, x + dx * w), max(y, y + dy * length)), fill=color)


def centered(dr, y, text, f, fill):
    l, t, r, b = dr.textbbox((0, 0), text, font=f)
    dr.text(((W - (r - l)) / 2 - l, y), text, font=f, fill=fill)
    return r - l


def card_frame(kind: str, t: float, dur: float) -> Image.Image:
    im = Image.new("RGB", (W, H), BG)
    dr = ImageDraw.Draw(im)
    corners(dr)
    blink = (t % 1.0) < 0.6
    if kind == "carton-titre":
        # REC en haut à gauche, comme sur le site
        if blink:
            dr.ellipse((120, 118, 142, 140), fill=REC)
        dr.text((156, 112), "REC", font=font(30, 700), fill=TEXT)
        k = min(1.0, t / 0.35)  # apparition douce du texte
        col = tuple(int(BG[i] + (TEXT[i] - BG[i]) * k) for i in range(3))
        acc = tuple(int(BG[i] + (ACCENT[i] - BG[i]) * k) for i in range(3))
        centered(dr, 420 - (1 - k) * 12, "Matteo Delaportas", font(128, 700), col)
        centered(dr, 590 - (1 - k) * 12, "Directeur de production", font(52, 500), acc)
    else:  # carton-fin
        f = font(200, 700)
        l, tp, r, b = dr.textbbox((0, 0), "DLP", font=f)
        dot = 34
        total = (r - l) + 18 + dot
        x = (W - total) / 2 - l
        dr.text((x, 300), "DLP", font=f, fill=TEXT)
        cy = 300 + b - dot / 2 - 10
        dr.ellipse((x + l + (r - l) + 18, cy - dot / 2, x + l + (r - l) + 18 + dot, cy + dot / 2), fill=REC if blink else BG)
        centered(dr, 610, "delapproductions@gmail.com", font(54, 500), TEXT)
        centered(dr, 690, "delapproductions.fr", font(54, 500), ACCENT)
    return im


def render_card(kind: str, dur: float, out: Path) -> None:
    n = int(round(dur * FPS))
    cmd = [FF, "-hide_banner", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}",
           "-r", str(FPS), "-i", "-", *INTER, str(out)]
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE, stderr=subprocess.PIPE)
    for i in range(n):
        p.stdin.write(card_frame(kind, i / FPS, dur).tobytes())
    p.stdin.close()
    if p.wait() != 0:
        raise RuntimeError(p.stderr.read().decode("utf-8", "replace"))


# --------------------------------------------------------------------------- 2. plans
def cover(w, h, crop_y=0.5):
    """Mise à l'échelle + recadrage pour remplir w x h."""
    y = min(max(float(crop_y), 0), 1)
    return (f"scale={w}:{h}:force_original_aspect_ratio=increase:flags=lanczos,"
            f"crop={w}:{h}:(iw-{w})/2:(ih-{h})*{y},setsar=1")


_LB: dict[str, str] = {}


def letterbox(src: Path) -> str:
    """Bandes noires incrustées dans la source (cinémascope) : filtre crop pour les retirer, sinon ""."""
    k = str(src)
    if k in _LB:
        return _LB[k]
    info = probe(src)
    r = subprocess.run([FF, "-hide_banner", "-nostats", "-i", k, "-vf", "fps=1,cropdetect=limit=24:round=2:reset=1",
                        "-an", "-f", "null", "-"], capture_output=True, text=True, encoding="utf-8", errors="replace")
    m = re.findall(r"crop=(\d+):(\d+):(\d+):(\d+)", r.stderr)
    f = ""
    if m:
        # valeur la plus fréquente (une image noire ou un carton ne doit pas décider)
        w, h, x, y = map(int, max(set(m), key=m.count))
        if h < info["h"] * 0.95 and w > info["w"] * 0.9:
            f = f"crop=iw:{h}:0:{y},"
    _LB[k] = f
    return f


def render_plan(p: dict, out: Path, with_audio: bool) -> None:
    dur = float(p["duree"])
    n = int(round(dur * FPS))
    eff = p["effet"]
    if eff in ("carton-titre", "carton-fin"):
        render_card(eff, dur, out)
        return
    if eff == "triptyque":
        srcs = p["sources"]
        if len(srcs) != 3:
            raise RuntimeError("un triptyque a besoin de 3 sources")
        gap = 12
        pw = (W - 2 * gap) // 3
        args, chains = [], []
        for i, s in enumerate(srcs):
            args += ["-ss", str(s["debut"]), "-t", f"{dur + 0.5}", "-i", str(ROOT / s["source"])]
            chains.append(f"[{i}:v]fps={FPS},{cover(pw, H, s.get('crop_y', 0.4))}[p{i}]")
        last_w = W - 2 * pw - 2 * gap
        fc = ";".join(chains) + (
            f";color=c=0x111214:s={W}x{H}:r={FPS}:d={dur + 0.5}[bg]"
            f";[bg][p0]overlay=0:0:shortest=1[a];[a][p1]overlay={pw + gap}:0[b];[b][p2]overlay={2 * (pw + gap)}:0,"
            f"crop={W}:{H}:0:0,format=yuv420p[v]")
        audio = []
        if with_audio:
            audio = ["-map", "1:a?", "-af", f"afade=t=in:d=0.02,afade=t=out:st={dur - 0.03}:d=0.03,aresample=48000", "-c:a", "aac", "-b:a", "192k", "-ac", "2"]
        run([*args, "-filter_complex", fc, "-map", "[v]", *audio, "-frames:v", str(n), *INTER, "-t", f"{dur}", str(out)])
        return
    src = ROOT / p["source"]
    crop_y = p.get("crop_y", 0.5 if eff == "plein" else 0.4)
    vf = f"fps={FPS},{letterbox(src)}{cover(W, H, crop_y)},format=yuv420p"
    audio = ["-an"]
    if with_audio:
        audio = ["-af", f"afade=t=in:d=0.02,afade=t=out:st={max(0, dur - 0.03)}:d=0.03,aresample=48000", "-c:a", "aac", "-b:a", "192k", "-ac", "2"]
    run(["-ss", str(p["debut"]), "-t", f"{dur + 0.2}", "-i", str(src), "-vf", vf, *audio,
         "-frames:v", str(n), *INTER, "-t", f"{dur}", str(out)])


def plan_key(p: dict, with_audio: bool) -> str:
    q = {k: v for k, v in p.items() if k != "n"}
    srcs = [q.get("source")] + [s["source"] for s in q.get("sources", [])]
    stamp = [(s, (ROOT / s).stat().st_size) for s in srcs if s and (ROOT / s).exists()]
    raw = json.dumps({"p": q, "a": with_audio, "s": stamp, "v": 5}, sort_keys=True)
    return hashlib.sha1(raw.encode()).hexdigest()[:16]


# --------------------------------------------------------------------------- musique
def find_music(cfg) -> Path | None:
    name = cfg["audio"].get("musique") or ""
    if name:
        p = ROOT / name if not Path(name).is_absolute() else Path(name)
        return p if p.exists() else None
    if MUSIC_DIR.exists():
        for p in sorted(MUSIC_DIR.iterdir()):
            if p.suffix.lower() in MUSIC_EXT:
                return p
    return None


def beats(music: Path) -> tuple[float, float, list[float], list[float]]:
    """Tempo et temps (onsets d'énergie + autocorrélation), sans dépendance."""
    sr, hop = 11025, 256
    r = subprocess.run([FF, "-hide_banner", "-loglevel", "error", "-i", str(music), "-ac", "1", "-ar", str(sr),
                        "-f", "s16le", "-"], capture_output=True)
    a = array.array("h")
    a.frombytes(r.stdout[: len(r.stdout) // 2 * 2])
    n = len(a) // hop
    energy = []
    for i in range(n):
        seg = a[i * hop:(i + 1) * hop]
        energy.append(math.log1p(sum(x * x for x in seg[::2]) / (len(seg) / 2 or 1)))
    onset = [0.0] + [max(0.0, energy[i] - energy[i - 1]) for i in range(1, n)]
    fr = sr / hop  # images d'enveloppe par seconde
    mx = max(onset) or 1.0
    onset = [o / mx for o in onset]

    def comb(period: float) -> tuple[float, float]:
        """Meilleure phase et score moyen d'un peigne de temps (tolérance ±1 image)."""
        best_s, best_ph = -1.0, 0.0
        for ph in range(int(period) + 1):
            k, tot, cnt = 0, 0.0, 0
            while True:
                i = int(round(ph + k * period))
                if i >= n - 1:
                    break
                tot += max(onset[i - 1] if i else 0, onset[i], onset[i + 1])
                cnt += 1
                k += 1
            if cnt and tot / cnt > best_s:
                best_s, best_ph = tot / cnt, float(ph)
        return best_s, best_ph

    scores = {}
    bpm_x2 = 160
    while bpm_x2 <= 340:  # 80 à 170 BPM, au demi-BPM
        bpm_c = bpm_x2 / 2
        scores[bpm_c] = comb(fr * 60 / bpm_c)
        bpm_x2 += 1
    bpm = max(scores, key=lambda k: scores[k][0])
    # affinage au dixième
    fine = {round(bpm + d / 10, 1): comb(fr * 60 / (bpm + d / 10)) for d in range(-5, 6)}
    bpm = max(fine, key=lambda k: fine[k][0])
    period, phase = fr * 60 / bpm, fine[bpm][1]
    times = [(phase + k * period) / fr for k in range(int((n - phase) / period))]
    # temps forts (1er temps de chaque mesure de 4) : la position 0..3 où l'énergie des attaques est la plus forte
    acc = [0.0] * 4
    for k, t in enumerate(times):
        i = int(round(t * fr))
        acc[k % 4] += onset[i] if i < n else 0
    k0 = max(range(4), key=lambda k: acc[k])
    downbeats = times[k0::4]
    return bpm, phase / fr, times, downbeats


def snap_to_beats(plans: list[dict], times: list[float], downbeats: list[float] | None = None) -> None:
    """Recalage des durées : chaque coupe tombe sur le temps le plus proche (plans de 0,6 à 3 s) ;
    le carton titre démarre sur un temps fort (1er temps d'une mesure)."""
    t = 0.0
    for i, p in enumerate(plans):
        target = t + p["duree"]
        before_title = i + 1 < len(plans) and plans[i + 1]["effet"] == "carton-titre"
        if before_title and downbeats:
            cands = [b for b in downbeats if 0.5 <= b - t <= 3.0]
            if cands:
                b = min(cands, key=lambda b: abs(b - target))
                p["duree"] = round(b - t, 3)
                t += p["duree"]
                continue
        cands = [b for b in times if 0.6 <= b - t <= max(3.0, p["duree"] + 0.3)]
        if cands:
            b = min(cands, key=lambda b: abs(b - target))
            p["duree"] = round(b - t, 3)
        t += p["duree"]


def snap_to_bars(plans: list[dict], bpm: float) -> None:
    """Calage « mesures » (morceaux posés, chill) : chaque plan dure un nombre entier de temps.
    Plans longs (>= 2 s, souvent larges) : 4 temps (une mesure) ; plans moyens : 2 temps ;
    ouverture rapide : 1 à 2 temps ; le carton titre démarre sur un temps fort (temps n° multiple de 4) ;
    carton de fin : au moins une mesure."""
    B = 60.0 / bpm
    title_i = next((i for i, p in enumerate(plans) if p["effet"] == "carton-titre"), None)
    beats = []
    for i, p in enumerate(plans):
        d = p["duree"]
        if p["effet"] == "carton-titre":
            n = max(2, round(d / B))
        elif p["effet"] == "carton-fin":
            n = max(4, round(d / B))
        elif title_i is not None and i < title_i:
            n = 1 if d < 1.0 else 2          # ouverture : coupes rapides sur les temps
        elif d >= 2.0:
            n = 4
        elif d >= 1.0:
            n = 2
        else:
            n = 1
        beats.append(n)
    if title_i:
        # le carton titre tombe sur le 1er temps d'une mesure : on allonge le dernier plan d'ouverture
        before = sum(beats[:title_i])
        beats[title_i - 1] += (-before) % 4
    for p, n in zip(plans, beats):
        p["duree"] = round(n * B, 4)


# --------------------------------------------------------------------------- planche contact
def contact_sheet(plans: list[dict], clips: list[Path]) -> None:
    tw, th, cols, lab = 384, 216, 5, 46
    rows = math.ceil(len(plans) / cols)
    pad = 16
    sheet = Image.new("RGB", (cols * tw + (cols + 1) * pad, rows * (th + lab) + (rows + 1) * pad + 70), BG)
    dr = ImageDraw.Draw(sheet)
    dr.text((pad, 18), "Showreel — planche contact", font=font(30, 700), fill=TEXT)
    total = sum(p["duree"] for p in plans)
    dr.text((pad + 470, 26), f"{len(plans)} plans · {total:.1f} s · une image = le milieu du plan", font=font(20, 500), fill=TEXT3)
    f1, f2 = font(22, 700), font(16, 500)
    tmp = WORK / "tmp-sheet.jpg"
    t = 0.0
    for i, (p, clip) in enumerate(zip(plans, clips)):
        x = pad + (i % cols) * (tw + pad)
        y = 70 + pad + (i // cols) * (th + lab + pad)
        run(["-ss", f"{p['duree'] / 2:.2f}", "-i", str(clip), "-frames:v", "1", "-vf", f"scale={tw}:{th}", str(tmp)])
        with Image.open(tmp) as im:
            sheet.paste(im.convert("RGB"), (x, y))
        # numéro dans un coin orange
        dr.rectangle((x, y, x + 46, y + 32), fill=ACCENT)
        dr.text((x + 8, y + 2), f"{p['n']:02d}", font=f1, fill=BG)
        label = p.get("projet") or p["effet"]
        extra = "" if p["effet"] in ("plein",) else f" · {p['effet']}"
        dr.text((x, y + th + 4), f"{label}{extra}", font=f2, fill=TEXT)
        dr.text((x, y + th + 24), f"{p['duree']:.1f} s · à {tc(t)}", font=f2, fill=TEXT3)
        t += p["duree"]
    tmp.unlink(missing_ok=True)
    sheet.save(SHEET, quality=86)


# --------------------------------------------------------------------------- boucle du hero
def build_hero(cfg: dict, plans: list[dict], force: bool) -> None:
    h = cfg["hero"]
    # hero.plans : numéros de plans du showreel, ou plans explicites {projet, effet, source, debut, duree}
    by_n = {p["n"]: p for p in plans}
    chosen = [dict(x) if isinstance(x, dict) else by_n[x] for x in h.get("plans", []) if isinstance(x, dict) or x in by_n]
    if not chosen:
        # par défaut : les plans horizontaux pleins du corps, du plus long au plus court, 8 max
        chosen = [p for p in plans if p["effet"] == "plein"]
        chosen = sorted(chosen, key=lambda p: -p["duree"])[:8]
        chosen = sorted(chosen, key=lambda p: p["n"])
        h["plans"] = [{k: v for k, v in p.items() if k != "n"} for p in chosen]
    d = float(h.get("duree_plan", 2.2))
    xf = float(h.get("fondu_boucle", 0.6))
    hero_plans = []
    for p in chosen:
        q = dict(p)
        if q["effet"] in ("plein", "recadrage"):
            src_dur = probe(ROOT / q["source"])["dur"]
            mid = q["debut"] + q["duree"] / 2
            q["debut"] = round(max(0, min(src_dur - d - 0.1, mid - d / 2)), 2)
        q["duree"] = d
        hero_plans.append(q)
    total = d * len(hero_plans)
    if not (15 + xf <= total <= 20 + xf):
        print(f"  (boucle du hero : {total - xf:.1f} s — visez 15 à 20 s via hero.plans / hero.duree_plan)")
    clips = []
    for q in hero_plans:
        c = CLIPS / f"hero-{plan_key(q, False)}.mp4"
        if force or not c.exists():
            render_plan(q, c, False)
        clips.append(c)
    lst = WORK / "hero-concat.txt"
    lst.write_text("".join(f"file '{c.as_posix()}'\n" for c in clips), encoding="utf-8")
    seq = WORK / "hero-seq.mp4"
    run(["-f", "concat", "-safe", "0", "-i", str(lst), "-c", "copy", str(seq)])
    # boucle sans saut : la fin se fond dans le début (la fin est consommée au début)
    T = total
    fc = (f"[0:v]split=3[a][b][c];"
          f"[a]trim=start={T - xf}:end={T},setpts=PTS-STARTPTS[tail];"
          f"[b]trim=start=0:end={xf},setpts=PTS-STARTPTS[head];"
          f"[c]trim=start={xf}:end={T - xf},setpts=PTS-STARTPTS[mid];"
          f"[tail][head]xfade=transition=fade:duration={xf}:offset=0[x];"
          f"[x][mid]concat=n=2:v=1:a=0,format=yuv420p[v]")
    HERO.parent.mkdir(parents=True, exist_ok=True)
    run(["-i", str(seq), "-filter_complex", fc, "-map", "[v]", "-an", "-c:v", "libx264", "-preset", "veryfast",
         "-crf", "20", "-pix_fmt", "yuv420p", "-r", str(FPS), "-movflags", "+faststart", str(HERO)])
    seq.unlink(missing_ok=True)
    print(f"  boucle du hero : {rel(HERO)} ({T - xf:.1f} s : {', '.join(p.get('projet', '?') for p in chosen)})")


# --------------------------------------------------------------------------- 2. montage
def loudnorm_music(music: Path, start: float, T: float, fade_in: float, fade_out: float, out: Path) -> float:
    """Extrait de la musique normalisé à -14 LUFS (deux passes loudnorm), fondus compris. Renvoie le LUFS mesuré."""
    pre = f"atrim={start:.3f}:{start + T:.3f},asetpts=PTS-STARTPTS,afade=t=in:d={fade_in},afade=t=out:st={T - fade_out:.3f}:d={fade_out}"
    r = subprocess.run([FF, "-hide_banner", "-nostats", "-i", str(music), "-af",
                        pre + ",loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-"],
                       capture_output=True, text=True, encoding="utf-8", errors="replace")
    m = json.loads(r.stderr[r.stderr.rindex("{"):r.stderr.rindex("}") + 1])
    ln = (f"loudnorm=I=-14:TP=-1.5:LRA=11:measured_I={m['input_i']}:measured_TP={m['input_tp']}:"
          f"measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true")
    run(["-i", str(music), "-af", pre + "," + ln + ",aresample=48000", "-ac", "2", "-c:a", "pcm_s16le", str(out)])
    r2 = subprocess.run([FF, "-hide_banner", "-nostats", "-i", str(out), "-af", "ebur128", "-f", "null", "-"],
                        capture_output=True, text=True, encoding="utf-8", errors="replace")
    got = re.findall(r"I:\s+(-?[\d.]+) LUFS", r2.stderr)
    return float(got[-1]) if got else float("nan")


def cmd_build(only: list[int], force: bool, hero: bool) -> None:
    cfg = load_config()
    for i, p in enumerate(cfg["plans"], 1):
        p["n"] = i
    # copie de travail : le recalage sur la musique ne modifie pas showreel.json
    plans = json.loads(json.dumps(cfg["plans"]))
    mode = cfg["audio"].get("mode", "silence")
    music = find_music(cfg) if mode == "musique" else None
    if mode == "musique" and not music:
        print("audio.mode = musique mais aucun fichier dans _sources/music/ : montage en silence.")
        mode = "silence"
    music_start = 0.0
    if music:
        bpm, first, times, downbeats = beats(music)
        # la musique démarre sur son premier temps fort (pas de silence ni de pré-attaque)
        music_start = float(cfg["audio"].get("debut_musique", downbeats[0] if downbeats else first))
        times = [t - music_start for t in times if t >= music_start]
        downbeats = [t - music_start for t in downbeats if t >= music_start]
        print(f"Musique : {music.name} · {bpm:.1f} BPM · départ à {music_start:.2f} s")
        if cfg["audio"].get("caler_sur_temps", True):
            if cfg["audio"].get("calage", "temps") == "mesures":
                snap_to_bars(plans, bpm)
            else:
                snap_to_beats(plans, times, downbeats)
            print("  coupes recalées sur les temps, carton titre sur un temps fort")
    # durées au nombre d'images près, calculées sur les positions cumulées :
    # les arrondis ne s'accumulent pas (chaque coupe reste à moins d'une demi-image du temps)
    pos, prev = 0.0, 0
    for p in plans:
        pos += p["duree"]
        f = int(round(pos * FPS))
        p["duree"] = (f - prev) / FPS
        prev = f
    with_audio = mode == "original"
    CLIPS.mkdir(parents=True, exist_ok=True)
    clips = []
    total = sum(p["duree"] for p in plans)
    print(f"Montage : {len(plans)} plans, {total:.1f} s, audio = {mode}")
    for p in plans:
        c = CLIPS / f"{p['n']:03d}-{plan_key(p, with_audio)}.mp4"
        if force or not c.exists():
            for old in CLIPS.glob(f"{p['n']:03d}-*.mp4"):
                old.unlink()
            label = p.get("projet") or p["effet"]
            print(f"  plan {p['n']:>2} · {label:<28} {p['effet']:<12} {p['duree']:.2f} s", flush=True)
            render_plan(p, c, with_audio)
        clips.append(c)
    # assemblage
    lst = WORK / "concat.txt"
    lst.write_text("".join(f"file '{c.as_posix()}'\n" for c in clips), encoding="utf-8")
    seq = WORK / "seq.mp4"
    run(["-f", "concat", "-safe", "0", "-i", str(lst), "-c", "copy", str(seq)])
    T = sum(p["duree"] for p in plans)
    fi, fo = float(cfg.get("fondu_debut", 0.4)), float(cfg.get("fondu_fin", 0.8))
    vf = f"fade=t=in:st=0:d={fi},fade=t=out:st={T - fo:.3f}:d={fo},format=yuv420p"
    afo = float(cfg["audio"].get("fondu_fin", 1.5))
    if plans[-1]["effet"] == "carton-fin":
        afo = max(afo, plans[-1]["duree"])  # fondu musical sur tout le carton de fin
    if music:
        mix = WORK / "musique-normalisee.wav"
        lufs = loudnorm_music(music, music_start, T, float(cfg["audio"].get("fondu_debut", 0.05)), afo, mix)
        print(f"  musique normalisée : {lufs:.1f} LUFS (cible -14)")
        ain = ["-i", str(mix)]
        amap = ["-map", "1:a:0"]
    elif with_audio:
        ain, amap = [], ["-map", "0:a:0", "-af", f"afade=t=out:st={T - afo:.3f}:d={afo}"]
    else:
        ain = ["-f", "lavfi", "-t", f"{T:.3f}", "-i", "anullsrc=r=48000:cl=stereo"]
        amap = ["-map", "1:a:0"]
    OUT.parent.mkdir(parents=True, exist_ok=True)
    run(["-i", str(seq), *ain, "-map", "0:v:0", *amap, "-vf", vf, "-c:v", "libx264", "-preset", "veryfast",
         "-crf", "20", "-pix_fmt", "yuv420p", "-r", str(FPS), "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
         "-movflags", "+faststart", "-t", f"{T:.3f}", str(OUT)])
    seq.unlink(missing_ok=True)
    print(f"\nShowreel : {rel(OUT)} · {T:.1f} s · {OUT.stat().st_size / 1048576:.1f} Mo")
    contact_sheet(plans, clips)
    print(f"Planche contact : {rel(SHEET)}")
    if hero:
        build_hero(cfg, plans, force)
    save_config(cfg)  # numéros n à jour (+ plans du hero s'ils ont été choisis automatiquement)
    # ménage : clips qui ne servent plus
    keep = {c.name for c in clips}
    for c in CLIPS.glob("[0-9][0-9][0-9]-*.mp4"):
        if c.name not in keep:
            c.unlink()
    print("\nEnsuite : py scripts/prepare_videos.py showreel")


def main() -> None:
    ap = argparse.ArgumentParser(description="Analyse les vidéos et monte le showreel.")
    ap.add_argument("--analyse", action="store_true", help="analyse les plans et propose un montage (écrase showreel.json)")
    ap.add_argument("--candidats", nargs="*", metavar="ID", help="analyse ces projets et fait la planche de leurs meilleurs plans, sans toucher au montage")
    ap.add_argument("--plans", default="", help="numéros de plans à refaire, ex. 3,7")
    ap.add_argument("--force", action="store_true", help="refait tous les plans")
    ap.add_argument("--no-hero", action="store_true", help="ne refait pas la boucle du hero")
    a = ap.parse_args()
    WORK.mkdir(parents=True, exist_ok=True)
    if a.analyse:
        cmd_analyse()
        return
    if a.candidats is not None:
        cmd_candidats(a.candidats)
        return
    only = [int(x) for x in a.plans.split(",") if x.strip().isdigit()]
    if only:
        for n in only:
            for old in CLIPS.glob(f"{n:03d}-*.mp4"):
                old.unlink()
    cmd_build(only, a.force, not a.no_hero)


if __name__ == "__main__":
    main()
