#!/usr/bin/env python3
"""
Publie les médias déposés dans _sources/a-publier/<id-du-projet>/ (vidéos et/ou photos).

  py scripts/publier_en_attente.py            publie tout ce qui est en attente
  py scripts/publier_en_attente.py --dry-run  montre ce qui serait fait, sans rien modifier

Étapes :
  1. git pull (obligatoire : le bot Telegram a pu modifier data/projects.json). En cas de
     conflit, rien n'est modifié et le conflit est affiché.
  2. Pour chaque dossier a-publier/<id>/ :
     - l'id doit exister dans data/projects.json (sinon : signalé, dossier laissé tel quel) ;
     - les fichiers sont rangés dans _sources/projets/<id>/videos|photos/ (noms <id>, <id>-2…
       pour les vidéos, <id>-01, <id>-02… pour les photos, sans écraser l'existant) ;
     - champs media mis à jour ; un projet « upcoming » passe en « published ».
  3. prepare_videos.py / prepare_images.py pour ces projets, puis build (validation).
  4. commit, pull, push ; a-publier/<id>/ est vidé seulement une fois le push réussi.
  5. Récapitulatif.
"""
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data" / "projects.json"
INBOX = ROOT / "_sources" / "a-publier"
PROJETS = ROOT / "_sources" / "projets"
VIDEO_EXT = (".mp4", ".mov", ".m4v")
PHOTO_EXT = (".jpg", ".jpeg", ".png", ".webp", ".tif", ".tiff")

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def sh(args: list[str], check=True, **kw) -> subprocess.CompletedProcess:
    r = subprocess.run(args, cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="replace", **kw)
    if check and r.returncode != 0:
        raise RuntimeError(f"{' '.join(args)} a échoué :\n{(r.stdout + r.stderr).strip()}")
    return r


def git_pull() -> None:
    """git pull --rebase ; en cas de conflit : on annule, on montre, on s'arrête."""
    r = sh(["git", "pull", "--rebase", "--autostash", "origin", "main"], check=False)
    if r.returncode == 0:
        print("git pull : à jour" if "up to date" in (r.stdout + r.stderr).lower() else "git pull : modifications récupérées")
        return
    sh(["git", "rebase", "--abort"], check=False)
    sh(["git", "fetch", "origin", "main"], check=False)
    diff = sh(["git", "diff", "HEAD", "origin/main", "--", "data/projects.json"], check=False).stdout
    print("ARRÊT : git pull a rencontré un conflit. Rien n'a été modifié.")
    print((r.stdout + r.stderr).strip())
    if diff:
        print("\nDifférences entre votre data/projects.json et celui de GitHub :\n" + diff)
    sys.exit(2)


def load_doc() -> dict:
    return json.loads(DATA.read_text(encoding="utf-8"))


def save_doc(doc: dict) -> None:
    DATA.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")


def next_names(pid: str, kind: str, existing: set[str], count: int) -> list[str]:
    folder = PROJETS / pid / kind
    taken = set(existing) | {p.stem for p in folder.glob("*")} if folder.exists() else set(existing)
    out = []
    n = 1
    while len(out) < count:
        name = (pid if n == 1 else f"{pid}-{n}") if kind == "videos" else f"{pid}-{n:02d}"
        if name not in taken:
            out.append(name)
            taken.add(name)
        n += 1
    return out


def main() -> None:
    ap = argparse.ArgumentParser(description="Publie les médias de _sources/a-publier/.")
    ap.add_argument("--dry-run", action="store_true", help="montre ce qui serait fait, sans rien modifier")
    a = ap.parse_args()

    print("1. Synchronisation avec GitHub")
    if not a.dry_run:
        git_pull()
    else:
        print("   (simulation : pas de git pull)")

    INBOX.mkdir(parents=True, exist_ok=True)
    dirs = sorted(d for d in INBOX.iterdir() if d.is_dir() and any(f.is_file() for f in d.iterdir()))
    if not dirs:
        print("\nRien en attente dans _sources/a-publier/.")
        return

    doc = load_doc()
    by_id = {p["id"]: p for p in doc["projects"]}
    plan, unknown, ignored = [], [], []
    print("\n2. Médias en attente")
    for d in dirs:
        pid = d.name
        if pid not in by_id:
            unknown.append(pid)
            print(f"   [{pid}] id inconnu dans data/projects.json : dossier laissé en attente")
            continue
        files = sorted(f for f in d.iterdir() if f.is_file())
        vids = [f for f in files if f.suffix.lower() in VIDEO_EXT]
        pics = [f for f in files if f.suffix.lower() in PHOTO_EXT]
        ignored += [f"{pid}/{f.name}" for f in files if f not in vids and f not in pics]
        p = by_id[pid]
        media = p.setdefault("media", {"videos": [], "photos": []})
        vnames = next_names(pid, "videos", set(media.get("videos", [])), len(vids))
        pnames = next_names(pid, "photos", set(media.get("photos", [])), len(pics))
        plan.append((pid, d, list(zip(vids, vnames)), list(zip(pics, pnames)), p["status"]))
        print(f"   [{pid}] {len(vids)} vidéo(s), {len(pics)} photo(s) · status {p['status']}"
              + (" -> published" if p["status"] == "upcoming" else ""))
        for f, n in zip(vids, vnames):
            print(f"      {f.name}  ->  projets/{pid}/videos/{n}{f.suffix.lower()}")
        for f, n in zip(pics, pnames):
            print(f"      {f.name}  ->  projets/{pid}/photos/{n}{f.suffix.lower()}")
    for x in ignored:
        print(f"   fichier ignoré (ni vidéo ni photo) : {x}")
    if a.dry_run or not plan:
        print("\n(simulation : rien n'a été modifié)" if a.dry_run else "\nAucun projet connu à publier.")
        return

    # rangement + données
    for pid, d, vids, pics, status in plan:
        p = by_id[pid]
        for kind, pairs in (("videos", vids), ("photos", pics)):
            dest = PROJETS / pid / kind
            dest.mkdir(parents=True, exist_ok=True)
            for f, n in pairs:
                shutil.copy2(f, dest / (n + f.suffix.lower()))
                if n not in p["media"].setdefault(kind, []):
                    p["media"][kind].append(n)
        if status == "upcoming":
            p["status"] = "published"
    save_doc(doc)

    print("\n3. Préparation des médias")
    vid_ids = [pid for pid, _, vids, _, _ in plan if vids]
    all_ids = [pid for pid, *_ in plan]
    try:
        if vid_ids:
            r = sh([sys.executable, "scripts/prepare_videos.py", *vid_ids, "--no-build"], check=False)
            print("   " + "\n   ".join(l for l in r.stdout.splitlines() if l.strip()))
            if r.returncode != 0:
                raise RuntimeError("prepare_videos.py a échoué")
        r = sh([sys.executable, "scripts/prepare_images.py", *all_ids, "--no-build"], check=False)
        out = [l for l in r.stdout.splitlines() if l.strip()]
        if out:
            print("   " + "\n   ".join(out))
        r = sh(["node", "scripts/build.mjs"], check=False)
        if r.returncode != 0:
            raise RuntimeError("le build a échoué :\n" + (r.stdout + r.stderr)[-2000:])
        print("   build : OK")
    except RuntimeError as e:
        print(f"\nARRÊT : {e}\nRien n'a été poussé ; a-publier/ n'est pas vidé. data/projects.json a été modifié localement.")
        sys.exit(1)

    print("\n4. Publication")
    sh(["git", "add", "data/projects.json", "assets"])
    if not sh(["git", "diff", "--cached", "--quiet"], check=False).returncode:
        print("   aucun changement à publier")
    else:
        msg = "Publication des médias : " + ", ".join(all_ids)
        sh(["git", "commit", "-m", msg + "\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"])
        git_pull()
        sh(["git", "push", "origin", "main"])
        print(f"   commit « {msg} » poussé ; GitHub Actions publie le site (2 à 3 min)")
    for pid, d, *_ in plan:
        shutil.rmtree(d)
        print(f"   a-publier/{pid}/ vidé")

    print("\n5. Récapitulatif")
    for pid, d, vids, pics, status in plan:
        print(f"   {pid} : {len(vids)} vidéo(s), {len(pics)} photo(s)" + (" · passé en published" if status == "upcoming" else ""))
    if unknown:
        print(f"   ids inconnus, laissés en attente : {', '.join(unknown)}")


if __name__ == "__main__":
    main()
