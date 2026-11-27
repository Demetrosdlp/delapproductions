#!/usr/bin/env python3
"""
Normalise les logos téléchargés (/_sources/logos/<nom>.svg) pour le bandeau :
  - une seule couleur (fill="#FFFFFF"), sans style, script, métadonnées ni dégradé ;
  - viewBox serré sur le dessin (aucune marge) ;
  - le dessin n'est pas modifié : les transformations sont seulement appliquées
    aux coordonnées, et les parties blanches d'origine (lettres « en réserve »)
    restent en réserve via un masque.
Sortie : /assets/img/logos/<nom>.svg (+ aperçu PNG dans /_sources/logos/preview/).

  py scripts/normalize_logos.py            tous les fichiers de _sources/logos/
  py scripts/normalize_logos.py nike nfl   seulement ceux-là
Dépendances : pip install --user svgelements Pillow
"""
from __future__ import annotations

import sys
from pathlib import Path

from svgelements import SVG, Shape, Path as SPath, Color, Close, Move

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "_sources" / "logos"
OUT = ROOT / "assets" / "img" / "logos"
PREVIEW = SRC / "preview"
MAX_BYTES = 15 * 1024

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def is_white(c) -> bool:
    return isinstance(c, Color) and c.value is not None and c.red > 240 and c.green > 240 and c.blue > 240


def visible(e) -> bool:
    if not isinstance(e, Shape):
        return False
    if e.values.get("visibility") == "hidden" or e.values.get("display") == "none":
        return False
    f = e.fill
    return f is not None and (not isinstance(f, Color) or f.value is not None)


def fmt(v: float, nd: int) -> str:
    s = f"{v:.{nd}f}".rstrip("0").rstrip(".")
    return "0" if s in ("-0", "") else s


def path_d(shape, nd: int) -> str:
    p = abs(SPath(shape))  # applique les transformations aux coordonnées
    out = []
    for seg in p.segments():
        name = type(seg).__name__
        if name == "Move":
            out.append(f"M{fmt(seg.end.x, nd)} {fmt(seg.end.y, nd)}")
        elif name == "Line":
            out.append(f"L{fmt(seg.end.x, nd)} {fmt(seg.end.y, nd)}")
        elif name == "CubicBezier":
            out.append("C" + " ".join(fmt(v, nd) for pt in (seg.control1, seg.control2, seg.end) for v in (pt.x, pt.y)))
        elif name == "QuadraticBezier":
            out.append("Q" + " ".join(fmt(v, nd) for pt in (seg.control, seg.end) for v in (pt.x, pt.y)))
        elif name == "Arc":
            for c in seg.as_cubic_curves():
                out.append("C" + " ".join(fmt(v, nd) for pt in (c.control1, c.control2, c.end) for v in (pt.x, pt.y)))
        elif name == "Close":
            out.append("Z")
    return "".join(out)


def normalize(name: str) -> dict:
    src = SRC / f"{name}.svg"
    svg = SVG.parse(str(src), reify=True)
    shapes = [e for e in svg.elements() if visible(e)]
    if not shapes:
        raise ValueError("aucune forme visible")
    if any(e.stroke is not None and getattr(e.stroke, "value", None) is not None and (e.stroke_width or 0) > 0 for e in shapes):
        print(f"  {name} : attention, contours (stroke) ignorés")
    ink = [e for e in shapes if not is_white(e.fill)]
    knock = [e for e in shapes if is_white(e.fill)]

    boxes = [abs(SPath(e)).bbox() for e in ink]
    x0 = min(b[0] for b in boxes); y0 = min(b[1] for b in boxes)
    x1 = max(b[2] for b in boxes); y1 = max(b[3] for b in boxes)
    w, h = x1 - x0, y1 - y0
    nd = 3 if max(w, h) < 100 else 2

    def p(e, fill):
        rule = e.values.get("fill-rule")
        fr = ' fill-rule="evenodd"' if rule == "evenodd" else ""
        return f'<path{fr} fill="{fill}" d="{path_d(e, nd)}"/>'

    vb = f"{fmt(x0, nd)} {fmt(y0, nd)} {fmt(w, nd)} {fmt(h, nd)}"
    if knock:
        body = (
            f'<mask id="k" maskUnits="userSpaceOnUse" x="{fmt(x0, nd)}" y="{fmt(y0, nd)}" width="{fmt(w, nd)}" height="{fmt(h, nd)}">'
            f'<rect x="{fmt(x0, nd)}" y="{fmt(y0, nd)}" width="{fmt(w, nd)}" height="{fmt(h, nd)}" fill="#fff"/>'
            + "".join(p(e, "#000") for e in knock)
            + '</mask><g mask="url(#k)">' + "".join(p(e, "#FFFFFF") for e in ink) + "</g>"
        )
    else:
        body = "".join(p(e, "#FFFFFF") for e in ink)
    out = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}">{body}</svg>\n'
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / f"{name}.svg").write_text(out, encoding="utf-8")
    preview(name, ink, knock, x0, y0, w, h)
    return {"bytes": len(out.encode()), "ratio": w / h, "knockout": bool(knock), "colours": len({str(e.fill) for e in ink})}


def preview(name, ink, knock, x0, y0, w, h):
    """Aperçu approximatif (polygones, règle pair-impair) pour contrôle visuel."""
    try:
        from PIL import Image, ImageDraw, ImageChops
    except ImportError:
        return
    H = 120
    s = H / h
    W = max(1, int(w * s))

    def layer(elems):
        acc = Image.new("1", (W + 20, H + 20), 0)
        for e in elems:
            p = abs(SPath(e))
            for sub in p.as_subpaths():
                pts = []
                for seg in SPath(sub).segments():
                    if isinstance(seg, (Move, Close)):
                        continue
                    for t in range(9):
                        q = seg.point(t / 8)
                        pts.append(((q.x - x0) * s + 10, (q.y - y0) * s + 10))
                if len(pts) > 2:
                    m = Image.new("1", acc.size, 0)
                    ImageDraw.Draw(m).polygon(pts, fill=1)
                    acc = ImageChops.logical_xor(acc, m)
        return acc

    img = Image.new("RGB", (W + 20, H + 20), (17, 18, 20))
    a = layer(ink)
    if knock:
        a = ImageChops.logical_and(a, ImageChops.invert(layer(knock)))
    img.paste((255, 255, 255), mask=a)
    PREVIEW.mkdir(parents=True, exist_ok=True)
    img.save(PREVIEW / f"{name}.png")


def main():
    names = sys.argv[1:] or sorted(p.stem for p in SRC.glob("*.svg"))
    for n in names:
        try:
            r = normalize(n)
        except Exception as ex:  # noqa: BLE001
            print(f"  {n:<20} ERREUR : {ex}")
            continue
        warn = "  > 15 Ko !" if r["bytes"] > MAX_BYTES else ""
        extra = "  (réserve blanche conservée par masque)" if r["knockout"] else ""
        extra += f"  ({r['colours']} couleurs d'origine fusionnées)" if r["colours"] > 1 else ""
        print(f"  {n:<20} {r['bytes'] / 1024:5.1f} Ko  ratio {r['ratio']:.2f}{warn}{extra}")


if __name__ == "__main__":
    main()
