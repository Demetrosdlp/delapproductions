#!/usr/bin/env python3
"""
Inventaire et rangement des médias bruts (ffprobe + Pillow requis).

Copie (sans rien supprimer) les fichiers de _sources/depot-initial/ vers
  _sources/projets/<id>/videos/<id>[-n].<ext>
  _sources/projets/<id>/photos/<id>-NN.<ext>
selon la table RANGEMENT ci-dessous, puis écrit _sources/INVENTAIRE.md.
Pour ranger de nouveaux médias : les déposer dans _sources/depot-initial/, compléter la table, relancer.

  py scripts/ranger_medias.py
"""
from __future__ import annotations

import json
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEPOT = ROOT / "_sources" / "depot-initial"
PROJETS = ROOT / "_sources" / "projets"
VIDEO_EXT = (".mp4", ".mov", ".m4v")
PHOTO_EXT = (".jpg", ".jpeg", ".png", ".webp", ".tif", ".tiff")

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

# préfixe du nom de fichier ou du dossier (dans depot-initial) -> (id du projet, certitude, raison)
RANGEMENT = [
    ("video/Kurzawa", "kurzawa-phoenix", True, "nom du fichier"),
    ("video/Nike x NFL", "nike-nfl", True, "nom du fichier"),
    ("video/Macdo", "mcdonalds-grimace", True, "nom du fichier"),
    ("video/Flamby_", "flamby-elian-leboncoin", True, "nom du fichier (Flamby, gâteaux, Leboncoin)"),
    ("video/JHAG_", "sleeq-jhag", True, "nom du fichier (Juliette Has A Gun)"),
    ("video/Zalando_Asics", "asics-zalando", True, "nom du fichier"),
    ("video/Inox_Wembanyama", "inoxtag-echecs-2", True, "nom du fichier (Inoxtag, Wembanyama, échecs)"),
    ("video/JOYCA_Trouvelecadavre", "joyca-trouve-le-cadavre-2", True, "nom du fichier"),
    ("video/Adobe", "adobe-prompt-it", True, "nom du fichier"),
    ("video/Celio", "celio-normal-hit", True, "nom du fichier"),
    ("video/Louane Crocs", "crocs-louane", True, "nom du fichier (Louane, Crocs)"),
    ("photos/Asics_x_Zalando_UTMB", "asics-zalando", False, "dossier « Asics x Zalando UTMB » : même projet que le film, ou une autre opération ?"),
    # projets absents de data/projects.json
    ("video/Domingo_PopcornTeaser", "domingo-popcorn", None, "nouveau projet ?"),
    ("video/Kronomuzik", "kronomuzik", True, "teaser du clip (le clip sera kronomuzik.mp4)", "kronomuzik-teaser"),
    ("video/PSG", "psg", None, "nouveau projet ?"),
    ("video/QUI EST AVEC QUI", "qui-est-avec-qui-charlie-haid", None, "nouveau projet ? (épisode de 49 min)"),
    ("video/Redbull_Tourderance", "redbull-tour-de-rance", None, "nouveau projet ?"),
    ("video/Vico_BATZHAIR", "vico-batzhair", None, "nouveau projet ?"),
    ("video/Warner_SUPERMAN", "warner-superman", None, "nouveau projet ?"),
    ("photos/David_la_farge_30ans", "david-lafarge-30-ans", None, "nouveau projet ?"),
    ("photos/FcVersailles_Kappa", "fc-versailles-kappa", None, "nouveau projet ?"),
]


def probe(f: Path) -> dict:
    ff = shutil.which("ffprobe")
    r = subprocess.run([ff, "-v", "error", "-select_streams", "v:0", "-show_entries",
                        "stream=width,height:stream_side_data=rotation:format=duration", "-of", "json", str(f)],
                       capture_output=True, text=True)
    d = json.loads(r.stdout or "{}")
    s = (d.get("streams") or [{}])[0]
    w, h = s.get("width", 0), s.get("height", 0)
    rot = next((abs(int(x.get("rotation", 0))) for x in s.get("side_data_list", []) if "rotation" in x), 0)
    if rot in (90, 270):
        w, h = h, w
    return {"w": w, "h": h, "dur": float(d.get("format", {}).get("duration", 0) or 0)}


def photo_size(f: Path) -> dict:
    from PIL import Image, ImageOps
    Image.MAX_IMAGE_PIXELS = None
    with Image.open(f) as im:
        o = im.getexif().get(274, 1)
        w, h = im.size
        if o in (5, 6, 7, 8):
            w, h = h, w
        return {"w": w, "h": h, "dur": 0}


def main() -> None:
    rows, counters = [], {}
    files = sorted(p for p in DEPOT.rglob("*") if p.is_file())
    for f in files:
        rel = f.relative_to(DEPOT).as_posix()
        match = next((r for r in RANGEMENT if rel.startswith(r[0])), None)
        is_video = f.suffix.lower() in VIDEO_EXT
        if not is_video and f.suffix.lower() not in PHOTO_EXT:
            continue
        info = probe(f) if is_video else photo_size(f)
        _, pid, sure, why, *forced = match if match else (None, None, None, "aucune règle")
        dest = ""
        if pid:
            kind = "videos" if is_video else "photos"
            key = (pid, kind)
            counters[key] = counters.get(key, 0) + 1
            n = counters[key]
            name = (forced[0] if forced else f"{pid}{'' if n == 1 else '-' + str(n)}" if is_video else f"{pid}-{n:02d}") + f.suffix.lower()
            d = PROJETS / pid / kind / name
            d.parent.mkdir(parents=True, exist_ok=True)
            if not d.exists() or d.stat().st_size != f.stat().st_size:
                shutil.copy2(f, d)
            dest = d.relative_to(ROOT / "_sources").as_posix()
        rows.append({
            "src": rel, "type": "vidéo" if is_video else "photo", "w": info["w"], "h": info["h"],
            "dur": info["dur"], "orient": "verticale" if info["h"] > info["w"] else "horizontale",
            "mo": f.stat().st_size / 1048576, "pid": pid or "?", "sure": sure, "why": why,
            "dest": dest,
        })

    status = {True: "certain", False: "à confirmer", None: "hors data/projects.json"}
    out = ["# Inventaire des médias", "",
           "Généré par `py scripts/ranger_medias.py`. Originaux : `_sources/depot-initial/` (non modifiés).", "",
           "| Fichier d'origine | Type | Durée | Résolution | Orientation | Poids | Projet | Statut | Rangé dans |",
           "|---|---|---|---|---|---|---|---|---|"]
    for r in rows:
        dur = f"{r['dur']:.1f} s" if r["type"] == "vidéo" else ""
        out.append(f"| {r['src']} | {r['type']} | {dur} | {r['w']}×{r['h']} | {r['orient']} | {r['mo']:.1f} Mo "
                   f"| {r['pid']} | {status[r['sure']]}{' — ' + r['why'] if r['sure'] is not True else ''} | {r['dest']} |")
    (ROOT / "_sources" / "INVENTAIRE.md").write_text("\n".join(out) + "\n", encoding="utf-8")
    print("\n".join(out))


if __name__ == "__main__":
    main()
