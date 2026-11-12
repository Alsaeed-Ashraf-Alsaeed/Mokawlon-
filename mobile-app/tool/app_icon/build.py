#!/usr/bin/env python3
"""Builds every app icon from one set of vectors.

    python3 tool/app_icon/build.py            # from mobile-app/; needs Pillow only
    python3 tool/app_icon/build.py --check    # change nothing; exit 1 if a file differs

Writes
    android/app/src/main/res/mipmap-*/launcher_icon_background.png  the adaptive icon's layers, Android 8+;
    android/app/src/main/res/mipmap-*/launcher_icon_foreground.png  monochrome is the Android 13+ themed icon.
    android/app/src/main/res/mipmap-*/launcher_icon_monochrome.png  mipmap-anydpi-v26/launcher_icon.xml joins them
    android/app/src/main/res/mipmap-*/launcher_icon.png             the flat icon, Android 7 and older
    android/app/src/main/res/drawable-*/ic_notification.png         the status-bar silhouette (see AndroidManifest.xml)
    ios/Runner/Assets.xcassets/AppIcon.appiconset/*.png             every file Contents.json names, no alpha
    tool/app_icon/play-store-512.png                                the Play Console listing icon, uploaded by hand
    tool/app_icon/icon.svg                                          the same icon as a vector

Do not run `dart run flutter_launcher_icons`: it would cut these files again from a single bitmap and
drop the adaptive layers' safe-zone fit. Change the geometry or the colours here, then run this.

The mark: two people whose bodies make an M, shaking hands in the middle. It is the mark of
assets/images/icon_logo.png rebuilt on a grid: one stroke width everywhere, one spacing between every
pair of parallel strokes in the hands, and the two halves mirror exactly except for the weave (the left
arm passes over, the right arm stops short of it).
"""
import io
import json
import math
import os
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, "..", ".."))          # mobile-app/
RES = os.path.join(ROOT, "android", "app", "src", "main", "res")
IOS = os.path.join(ROOT, "ios", "Runner", "Assets.xcassets", "AppIcon.appiconset")

# The one to ship. The other two are kept so the choice is a one-word change.
STYLE = "gold"
STYLES = {
    # Deep brand green with a gold clasp: the handshake (the deal) is the point of the product.
    "gold": dict(
        ground=[(0.0, "#16A262"), (0.45, "#0C844C"), (1.0, "#054A2B")], ground_dir=(0.6, 1.0),
        glow=((0.30, 0.12), 0.80, 0.09),
        people="#FFFFFF", clasp=("#FFD978", "#E9A93A"), shadow=("#021F11", 0.40),
    ),
    # The brand green alone, given depth.
    "green": dict(
        ground=[(0.0, "#1BAE68"), (0.55, "#0C844C"), (1.0, "#075E36")], ground_dir=(1.0, 1.0),
        glow=((0.28, 0.18), 0.75, 0.10),
        people="#FFFFFF", clasp=("#FFFFFF", "#FFFFFF"), shadow=("#03301B", 0.35),
    ),
    # Light ground, green people, gold clasp.
    "light": dict(
        ground=[(0.0, "#FFFFFF"), (1.0, "#E4F4EA")], ground_dir=(0.0, 1.0),
        glow=None,
        people="#0C844C", clasp=("#EDB443", "#E09F2A"), shadow=None,
    ),
}

# --- geometry, in mark units; x = 0 is the axis of symmetry, y grows downward
W = 66          # stroke width, everywhere (the head rings too)
P = 136         # perpendicular spacing between parallel strokes in the hands
GAP = 54        # where the right arm stops short of the left: the weave
Y_SHOULDER = 476
Y_BASE = 800    # cap centre of both legs and of the V's point
X_LEG = 356
X_V = 180       # the V's arms end at ±X_V
HEAD_X, HEAD_Y, HEAD_R = 236, 314, 104   # HEAD_R is the ring's OUTER radius
FINGER = 118    # finger length, cap centre to cap centre

# --- placement. FIT is the mark's farthest point from its centre, as a share of half the canvas.
FIT_FULL = 0.80                  # the flat square (iOS, the stores, Android 7-)
FIT_ADAPTIVE = 31.0 / 54.0       # 31dp of the 108dp layer: inside the 33dp safe-zone radius, 2dp to spare
NOTIFICATION_WIDTH = 22.0 / 24.0  # the silhouette spans 22 of the 24dp status-bar box
MASTER = 2048                    # every bitmap is cut down from a master this size

DENSITIES = {"mdpi": 1.0, "hdpi": 1.5, "xhdpi": 2.0, "xxhdpi": 3.0, "xxxhdpi": 4.0}


def geometry():
    r2 = math.sqrt(2)
    c_arm = Y_BASE - P * r2                   # left arm: y = x + c_arm, P above the V's left stroke
    x_corner = c_arm - Y_SHOULDER             # where the shoulder turns into the arm
    c_finger = Y_BASE + P * r2                # finger: y = x + c_finger, P below the V's left stroke
    f_end = (Y_BASE - c_finger, Y_BASE)       # fingers end on the baseline
    f_start = (f_end[0] - FINGER / r2, f_end[1] - FINGER / r2)
    t = (Y_BASE - c_arm) / 2                  # the left arm meets the V's right stroke here
    d = W + GAP
    people = [
        [(-X_LEG, Y_BASE), (-X_LEG, Y_SHOULDER), (-x_corner, Y_SHOULDER), (t, t + c_arm)],
        [(X_LEG, Y_BASE), (X_LEG, Y_SHOULDER), (x_corner, Y_SHOULDER), (d / r2, c_arm - d / r2)],
    ]
    clasp = [
        [(-X_V, Y_BASE - X_V), (0, Y_BASE), (X_V, Y_BASE - X_V)],
        [f_start, f_end],
        [(-f_start[0], f_start[1]), (-f_end[0], f_end[1])],
    ]
    heads = [(-HEAD_X, HEAD_Y), (HEAD_X, HEAD_Y)]
    top, bottom = HEAD_Y - HEAD_R, Y_BASE + W / 2
    cy = (top + bottom) / 2
    reach = max(
        [math.hypot(x, y - cy) + HEAD_R for x, y in heads]
        + [math.hypot(x, y - cy) + W / 2 for line in people + clasp for x, y in line]
    )
    # nothing may touch what it is not joined to
    assert (-X_LEG + W / 2) < (f_start[0] - W / 2), "a finger touches a leg"
    assert Y_SHOULDER - W / 2 > HEAD_Y + HEAD_R, "a head touches a shoulder"
    assert GAP > 0 and P > W
    return dict(people=people, clasp=clasp, heads=heads, cy=cy, reach=reach,
                width=2 * (X_LEG + W / 2), height=bottom - top)


G = geometry()


# ------------------------------------------------------------------ colour
def rgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def ramp(stops, t):
    t = min(1.0, max(0.0, t))
    for (t0, c0), (t1, c1) in zip(stops, stops[1:]):
        if t <= t1:
            k = 0 if t1 == t0 else (t - t0) / (t1 - t0)
            a, b = rgb(c0), rgb(c1)
            return tuple(round(a[i] + (b[i] - a[i]) * k) for i in range(3))
    return rgb(stops[-1][1])


def field(size, f, n=256):
    """An image whose pixel at (x, y) is f(u, v), u and v in 0..1, sampled at n x n and smoothed up."""
    small = Image.new("RGBA", (n, n))
    small.putdata([f((x + 0.5) / n, (y + 0.5) / n) for y in range(n) for x in range(n)])
    return small.resize((size, size), Image.BICUBIC)


def ground(size, style, frame=(0.0, 1.0)):
    """The background. `frame` is the part of the canvas the gradient spans (the adaptive layer is
    108dp of which only the middle 72dp is ever shown, so its gradient spans that middle)."""
    s = STYLES[style]
    lo, hi = frame
    dx, dy = s["ground_dir"]
    norm = dx * dx + dy * dy

    def colour(u, v):
        u, v = (u - lo) / (hi - lo), (v - lo) / (hi - lo)
        c = ramp(s["ground"], (u * dx + v * dy) / norm)
        if s["glow"]:
            (gx, gy), gr, ga = s["glow"]
            a = ga * max(0.0, 1 - math.hypot(u - gx, v - gy) / gr)
            c = tuple(round(ch + (255 - ch) * a) for ch in c)
        return c + (255,)

    return field(size, colour)


# ------------------------------------------------------------------ the mark
def masks(size, cx, cy, scale):
    """Two masks at `size`: the people (heads, bodies, arms) and the clasp (the V and the fingers)."""
    def at(x, y):
        return (cx + scale * x, cy + scale * (y - G["cy"]))

    w = W * scale
    out = []
    for lines, with_heads in ((G["people"], True), (G["clasp"], False)):
        m = Image.new("L", (size, size), 0)
        d = ImageDraw.Draw(m)
        for line in lines:
            pts = [at(*p) for p in line]
            for a, b in zip(pts, pts[1:]):
                d.line([a, b], fill=255, width=round(w))
            for x, y in pts:                                  # round caps and round joins
                d.ellipse([x - w / 2, y - w / 2, x + w / 2, y + w / 2], fill=255)
        if with_heads:
            for hx, hy in G["heads"]:
                x, y = at(hx, hy)
                r = HEAD_R * scale
                d.ellipse([x - r, y - r, x + r, y + r], outline=255, width=round(w))
        out.append(m)
    return out


def solid(size, colour, alpha):
    img = Image.new("RGBA", (size, size), rgb(colour) + (255,))
    img.putalpha(alpha)
    return img


def scaled(mask, k):
    return mask.point(lambda v: round(v * k))


def mark(size, fit, style, colour=True, shadow=True):
    """The mark alone on a transparent canvas, its farthest point at `fit` of half the canvas."""
    s = STYLES[style]
    scale = fit * size / 2 / G["reach"]
    people, clasp = masks(size, size / 2, size / 2, scale)
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    union = ImageChops.lighter(people, clasp)
    if not colour:
        return solid(size, "#FFFFFF", union)
    if shadow and s["shadow"]:
        reach = G["reach"] * scale
        drop = Image.new("L", (size, size), 0)
        drop.paste(union, (0, round(0.03 * reach)))
        drop = drop.filter(ImageFilter.GaussianBlur(0.035 * reach))
        img = Image.alpha_composite(img, solid(size, s["shadow"][0], scaled(drop, s["shadow"][1])))
    img = Image.alpha_composite(img, solid(size, s["people"], people))
    # the clasp's colour runs top to bottom across the clasp, lit from above
    box = clasp.getbbox()
    top, bottom = (box[1], box[3]) if box else (0, size)
    a, b = s["clasp"]
    gold = field(size, lambda u, v: ramp([(0, a), (1, b)], (v * size - top) / max(1, bottom - top)) + (255,))
    gold.putalpha(clasp)
    return Image.alpha_composite(img, gold)


def full(size, style):
    img = Image.alpha_composite(ground(size, style), mark(size, FIT_FULL, style))
    return img


# ------------------------------------------------------------------ outputs
def down(img, px):
    return img.resize((px, px), Image.LANCZOS)


def rounded(img, radius_share):
    n = img.size[0]
    m = Image.new("L", (n, n), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, n - 1, n - 1], radius=round(n * radius_share), fill=255)
    out = img.copy()
    out.putalpha(ImageChops.multiply(img.getchannel("A"), m))
    return out


def notification(size):
    """White silhouette, the mark's width NOTIFICATION_WIDTH of the box, centred."""
    fit = NOTIFICATION_WIDTH * G["reach"] / (G["width"] / 2)
    return mark(size, fit, STYLE, colour=False)


def png(img, opaque=False):
    if opaque:
        img = img.convert("RGB")
    b = io.BytesIO()
    img.save(b, "PNG", optimize=True)
    return b.getvalue()


def svg(style):
    s = STYLES[style]
    scale = FIT_FULL * 0.5 / G["reach"]

    def at(x, y):
        return f"{0.5 + scale * x:.5f} {0.5 + scale * (y - G['cy']):.5f}"

    def path(line):
        return "M " + " L ".join(at(*p) for p in line)

    dx, dy = s["ground_dir"]   # the same vector ground() projects onto, so t matches
    stops = "".join(f'<stop offset="{o}" stop-color="{c}"/>' for o, c in s["ground"])
    glow, glow_fill = "", ""
    if s["glow"]:
        (gx, gy), gr, ga = s["glow"]
        glow = (f'<radialGradient id="glow" cx="{gx}" cy="{gy}" r="{gr}">'
                f'<stop offset="0" stop-color="#fff" stop-opacity="{ga}"/>'
                f'<stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>')
        glow_fill = '<rect width="1" height="1" fill="url(#glow)"/>'
    ys = [p[1] for line in G["clasp"] for p in line]
    c_top = 0.5 + scale * (min(ys) - W / 2 - G["cy"])
    c_bot = 0.5 + scale * (max(ys) + W / 2 - G["cy"])
    w = W * scale
    heads = "".join(
        f'<circle cx="{0.5 + scale * x:.5f}" cy="{0.5 + scale * (y - G["cy"]):.5f}" r="{(HEAD_R - W / 2) * scale:.5f}"/>'
        for x, y in G["heads"])
    people = "".join(f'<path d="{path(l)}"/>' for l in G["people"])
    clasp = "".join(f'<path d="{path(l)}"/>' for l in G["clasp"])
    shadow_filter, shadow_attr = "", ""
    if s["shadow"]:
        r = G["reach"] * scale
        shadow_filter = (f'<filter id="drop" x="-20%" y="-20%" width="140%" height="140%">'
                         f'<feDropShadow dx="0" dy="{0.03 * r:.5f}" stdDeviation="{0.035 * r:.5f}" '
                         f'flood-color="{s["shadow"][0]}" flood-opacity="{s["shadow"][1]}"/></filter>')
        shadow_attr = ' filter="url(#drop)"'
    a, b = s["clasp"]
    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1 1">
<!-- Generated by mobile-app/tool/app_icon/build.py ({style}). Edit the script, not this file. -->
<defs>
<linearGradient id="ground" x1="0" y1="0" x2="{dx}" y2="{dy}">{stops}</linearGradient>
{glow}
<linearGradient id="clasp" gradientUnits="userSpaceOnUse" x1="0" y1="{c_top:.5f}" x2="0" y2="{c_bot:.5f}"><stop offset="0" stop-color="{a}"/><stop offset="1" stop-color="{b}"/></linearGradient>
{shadow_filter}
</defs>
<rect width="1" height="1" fill="url(#ground)"/>{glow_fill}
<g{shadow_attr} fill="none" stroke-width="{w:.5f}" stroke-linecap="round" stroke-linejoin="round">
<g stroke="{s['people']}">{heads}{people}</g>
<g stroke="url(#clasp)">{clasp}</g>
</g>
</svg>
"""


def outputs():
    """Every file this script owns, as {path: bytes}."""
    files = {}
    flat = full(MASTER, STYLE)
    adaptive_bg = ground(MASTER, STYLE, frame=(18 / 108, 90 / 108))
    adaptive_fg = mark(MASTER, FIT_ADAPTIVE, STYLE)
    adaptive_mono = mark(MASTER, FIT_ADAPTIVE, STYLE, colour=False)
    silhouette = notification(MASTER)
    for name, k in DENSITIES.items():
        mip = os.path.join(RES, f"mipmap-{name}")
        files[os.path.join(mip, "launcher_icon.png")] = png(rounded(down(flat, round(48 * k)), 0.18))
        files[os.path.join(mip, "launcher_icon_background.png")] = png(down(adaptive_bg, round(108 * k)), opaque=True)
        files[os.path.join(mip, "launcher_icon_foreground.png")] = png(down(adaptive_fg, round(108 * k)))
        files[os.path.join(mip, "launcher_icon_monochrome.png")] = png(down(adaptive_mono, round(108 * k)))
        files[os.path.join(RES, f"drawable-{name}", "ic_notification.png")] = png(down(silhouette, round(24 * k)))
    with open(os.path.join(IOS, "Contents.json")) as f:
        for image in json.load(f)["images"]:
            px = round(float(image["size"].split("x")[0]) * int(image["scale"].rstrip("x")))
            files[os.path.join(IOS, image["filename"])] = png(down(flat, px), opaque=True)
    files[os.path.join(HERE, "play-store-512.png")] = png(down(flat, 512), opaque=True)
    files[os.path.join(HERE, "icon.svg")] = svg(STYLE).encode()
    return files


def main(argv):
    check = "--check" in argv
    stale = []
    for path, data in outputs().items():
        old = open(path, "rb").read() if os.path.exists(path) else None
        if old == data:
            continue
        stale.append(os.path.relpath(path, ROOT))
        if not check:
            os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(path, "wb") as f:
                f.write(data)
    for p in stale:
        print(("differs: " if check else "wrote: ") + p)
    return 1 if check and stale else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
