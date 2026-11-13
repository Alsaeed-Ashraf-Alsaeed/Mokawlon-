#!/usr/bin/env python3
"""Builds the splash's artwork: the app icon's mark (tool/app_icon/build.py) over the wordmark (lockup.json).

    python3 tool/native_splash/build.py            # from mobile-app/; needs Pillow
    python3 tool/native_splash/build.py --check    # change nothing; exit 1 if a file differs

Writes
    lib/ui/pages/splash_art.dart      the geometry SplashPage draws and animates: one half of the mark (the right half
                                      is its mirror), where the left arm reaches once the hands are clasped, the
                                      name, the colours
    assets/images/splash_mark.png     the finished mark with alpha (the welcome page's logo)

The phone's own launch screen is the ground colour alone (README.md): nothing stands still on it. Do not run
`dart run flutter_native_splash:create`.

The splash (owner, 13 Nov 2026): «the app starts, the two people are far then approach each other to construct the
logo then the app opens, and the name should animate below them while they are approaching, and add another thing
like two circles gets big and big till the app opens»; «both parts should look identical and the gold should be
there»; «the gold bars should be attached from the beginning»; «make it as two person hand shake at the end as the app
meaning». The mark is the app icon's («with the new logo which is the app icon logo»): its geometry and colours are
read from tool/app_icon/build.py, so the icon and the splash cannot drift apart.
"""
import importlib.util
import io
import json
import os
import re
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, "..", ".."))          # mobile-app/
WORD_BOX = (167, 352, 468, 452)                                   # the letters' own extent, in the 640 space

_spec = importlib.util.spec_from_file_location("app_icon", os.path.join(HERE, "..", "app_icon", "build.py"))
icon = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(icon)
G = icon.G
STYLE = icon.STYLES[icon.STYLE]

# --- where the finished mark sits in the 640 space, which SplashPage draws in a box of BOX_DP. Its top and height are
# the old traced mark's, so the wordmark under it keeps its place.
BOX_DP = 288
MARK_TOP, MARK_H = 159.0, 173.0
K = MARK_H / G["height"]                      # 640-space units per icon unit
MARK_W = G["width"] * K
MARK_LEFT = 320 - MARK_W / 2
MARK_CY = MARK_TOP + MARK_H / 2               # where the mark's own centre (G["cy"]) lands
STROKE = icon.W * K
RING_R = (icon.HEAD_R - icon.W / 2) * K       # a head ring's centre line
# The lockup is drawn at SCALE of the box, about its centre, in every frame: it never grows, shrinks or moves up or
# down (owner, 13 Nov 2026, of the animation before this one: «at the end I can see the logo going down like a bug
# check it and remove it»), and it is 40% bigger than that one rested at («the logo should be 40% bigger»): the 640
# space at 224dp against 160dp.
SCALE = round(1.4 * 160 / BOX_DP, 4)


def at(x, y):
    """A point of the mark (icon units) in the 640 space."""
    return (320 + K * x, MARK_CY + K * (y - G["cy"]))


def fmt(v):
    return f"{v:.2f}".rstrip("0").rstrip(".")


def pt(p):
    return tuple(float(fmt(c)) for c in at(*p))


def mirror(p):
    return (640 - p[0], p[1])


# --- one half of the mark, the left; the right half is its mirror about x = 320. The icon's two halves mirror exactly
# except for the weave: the left arm passes over and reaches the right hand, the right arm stops short of it. So the
# half has the SHORT arm (the right one's, mirrored), and REACH is where the left arm ends once the hands are clasped.
LEFT, RIGHT = G["people"]
BODY = [pt(p) for p in LEFT[:3]] + [mirror(pt(RIGHT[3]))]
REACH = pt(LEFT[3])
HEAD = pt(G["heads"][0])
V = [pt(p) for p in G["clasp"][0]]
CLASP = [V[0], V[1]]                          # the V's left stroke: from its outer end to the point
FINGER = [pt(p) for p in G["clasp"][1]]


def check_halves():
    """The right half is the left one's mirror, but for the arm; and the left arm's reach runs on along its own line."""
    def close(a, b):
        return all(abs(x - y) < 0.011 for x, y in zip(a, b))
    assert all(close(mirror(a), pt(b)) for a, b in zip(BODY[:3], RIGHT[:3])), "the bodies are not mirrors"
    assert close(mirror(BODY[3]), pt(RIGHT[3])), "the right arm is not the half's short arm"
    assert close(mirror(HEAD), pt(G["heads"][1])), "the heads are not mirrors"
    assert close(mirror(V[0]), V[2]) and abs(V[1][0] - 320) < 0.011, "the V is not symmetric about the axis"
    assert all(close(mirror(a), pt(b)) for a, b in zip(FINGER, G["clasp"][2])), "the fingers are not mirrors"
    (cx, cy), (sx, sy), (rx, ry) = BODY[2], BODY[3], REACH
    assert abs((sx - cx) * (ry - cy) - (sy - cy) * (rx - cx)) < 1, "the reach is not on the arm's line"


def name_pieces(d):
    """The name split as it is read, right to left: each letter group with the holes inside it, and the dots that
    belong to it. Returns [(letters path, dots path)], every contour of `d` in exactly one of them."""
    contours = re.findall(r"M[^M]*", d)

    def box(c):
        n = [float(v) for v in re.findall(r"-?\d+\.?\d*", c)]
        return min(n[0::2]), min(n[1::2]), max(n[0::2]), max(n[1::2])

    def inside(a, b):
        return b[0] <= a[0] and b[1] <= a[1] and a[2] <= b[2] and a[3] <= b[3]

    def turning(c):
        """The sign of the contour's area: potrace turns a letter's outline one way and the holes in it the other."""
        n = [float(v) for v in re.findall(r"-?\d+\.?\d*", c)]
        pts = list(zip(n[0::2], n[1::2]))
        return sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(pts, pts[1:] + pts[:1])) > 0

    boxes = [box(c) for c in contours]
    small = [(b[2] - b[0]) * (b[3] - b[1]) < 600 for b in boxes]
    assert all(turning(c) for i, c in enumerate(contours) if not small[i]), "a letter outline turns the other way"
    # a hole turns against its letter; a dot is an outline of its own, even inside a letter group's box (the dots of
    # «ق» sit inside the box of «مقا», whose «ا» is tall)
    holes = [i for i, b in enumerate(boxes)
             if small[i] and not turning(contours[i]) and any(inside(b, o) for j, o in enumerate(boxes) if not small[j])]
    letters = [i for i in range(len(contours)) if not small[i]]
    dots = [i for i in range(len(contours)) if small[i] and i not in holes]
    pieces = []
    for i in sorted(letters, key=lambda i: -boxes[i][2]):
        mine = [i] + [h for h in holes if inside(boxes[h], boxes[i])]
        over = [t for t in dots if boxes[i][0] <= (boxes[t][0] + boxes[t][2]) / 2 <= boxes[i][2]]
        pieces.append(("".join(contours[k].strip() + " " for k in mine).strip(), " ".join(contours[k].strip() for k in over)))
    used = sorted(re.findall(r"M[^M]*", " ".join(a + " " + b for a, b in pieces)))
    assert len(used) == len(contours), f"{len(used)} contours placed of {len(contours)}"
    return pieces


def clasp_span():
    """Top and bottom of the clasp's strokes in the 640 space: the gold's gradient runs across exactly this."""
    ys = [at(x, y)[1] for line in G["clasp"] for x, y in line]
    return min(ys) - STROKE / 2, max(ys) + STROKE / 2


# ------------------------------------------------------------------ the welcome page's logo
def mark_image(size, px, origin, ss=4):
    """The finished mark coloured as the app icon's (white people; the clasp's gold running top to bottom), without
    its shadow, on a transparent canvas of `size` px whose pixel (0, 0) is the 640-space point `origin`."""
    big = (size[0] * ss, size[1] * ss)
    people, clasp = (m.crop((0, 0) + big) for m in icon.masks(
        max(big), (320 - origin[0]) * px * ss, (MARK_CY - origin[1]) * px * ss, K * px * ss))
    white = Image.new("RGBA", big, icon.rgb(STYLE["people"]) + (255,))
    white.putalpha(people)
    top, bottom = clasp_span()
    t0, t1 = (top - origin[1]) * px * ss, (bottom - origin[1]) * px * ss
    a, b = STYLE["clasp"]
    column = Image.new("RGBA", (1, big[1]))
    column.putdata([icon.ramp([(0, a), (1, b)], (y + 0.5 - t0) / (t1 - t0)) + (255,) for y in range(big[1])])
    gold = column.resize(big, Image.NEAREST)
    gold.putalpha(clasp)
    img = Image.alpha_composite(Image.new("RGBA", big, (0, 0, 0, 0)), white)
    return Image.alpha_composite(img, gold).resize(size, Image.LANCZOS)


def mark_asset():
    """The finished mark's box at 1.5 px per unit."""
    px = 1.5
    return mark_image((round(MARK_W * px), round(MARK_H * px)), px, (MARK_LEFT, MARK_TOP))


# ------------------------------------------------------------------ SplashPage's copy
def dart_list(line):
    return "<double>[" + ", ".join(f"{fmt(x)}, {fmt(y)}" for x, y in line) + "]"


def dart_colour(h):
    return f"Color(0xFF{h.lstrip('#').upper()})"


def dart_art(L):
    top, bottom = clasp_span()
    a, b = STYLE["clasp"]
    def literal(path):
        if not path:
            return "    '',"
        chunks = [path[i:i + 100] for i in range(0, len(path), 100)]
        return "\n".join(f"    '{c}'" for c in chunks) + ","

    pieces = name_pieces(L["wordmark"])
    letters = "\n".join(literal(a) for a, _ in pieces)
    dots = "\n".join(literal(b) for _, b in pieces)
    return f'''// GENERATED by tool/native_splash/build.py from tool/app_icon/build.py (the mark) and
// tool/native_splash/lockup.json (the wordmark): change those and run it, never this file.
import 'dart:ui' show Color, Rect;

/// The splash's artwork, as numbers, in the 640x640 space SplashPage draws in a box of [boxDp], with the mark
/// finished and in its place. The mark is the app icon's.
abstract final class SplashArt {{
  /// The box the 640 space is drawn in, in logical pixels.
  static const double boxDp = {BOX_DP};

  /// The lockup's scale about the centre of the box, the same in every frame: 40% bigger than the splash before.
  static const double scale = {SCALE};

  /// The width of every stroke of the mark, heads included.
  static const double stroke = {fmt(STROKE)};

  // One half of the mark, the left; the right half is its mirror about x = 320. The icon's halves mirror exactly but
  // for the weave: its left arm reaches over to the right hand, its right arm stops short. So the half has the short
  // arm, and the left arm runs on to [reach] once the hands are clasped.

  /// The body: leg, shoulder, arm, as x, y pairs.
  static const List<double> body = {dart_list(BODY)};

  /// Where the left arm ends once the hands are clasped, along the arm's own line.
  static const List<double> reach = <double>[{fmt(REACH[0])}, {fmt(REACH[1])}];

  /// The head's centre, and the radius of its ring's centre line.
  static const List<double> head = <double>[{fmt(HEAD[0])}, {fmt(HEAD[1])}];
  static const double headRadius = {fmt(RING_R)};

  /// The hand, in gold: the V's stroke on this side (its outer end, then the V's point on the axis), and the finger.
  static const List<double> clasp = {dart_list(CLASP)};
  static const List<double> finger = {dart_list(FINGER)};

  /// The clasp's gold: the app icon's two colours, from [claspTop] down to [claspBottom].
  static const Color goldTop = {dart_colour(a)};
  static const Color goldBottom = {dart_colour(b)};
  static const double claspTop = {fmt(top)};
  static const double claspBottom = {fmt(bottom)};

  /// The colour of the people and of the name.
  static const Color white = {dart_colour(STYLE["people"])};

  /// The finished mark's box, and its centre.
  static const Rect markBox = Rect.fromLTWH({fmt(MARK_LEFT)}, {fmt(MARK_TOP)}, {fmt(MARK_W)}, {fmt(MARK_H)});
  static const double markCentreY = {fmt(MARK_CY)};

  /// The name «مقاولون», letters only, in its pieces as it is read, right to left: each letter group with the holes
  /// inside it ([nameLetters]), and the dots that belong to it ([nameDots], empty when it has none). SVG paths of
  /// absolute M, L, C and Z, filled even-odd; [wordBox] is their extent.
  static const Rect wordBox = Rect.fromLTRB({", ".join(str(v) for v in WORD_BOX)});
  static const List<String> nameLetters = <String>[
{letters}
  ];
  static const List<String> nameDots = <String>[
{dots}
  ];
}}
'''


# ------------------------------------------------------------------ main
def png_bytes(img):
    b = io.BytesIO(); img.save(b, "PNG"); return b.getvalue()


def main(argv):
    check = "--check" in argv
    L = json.load(open(os.path.join(HERE, "lockup.json")))
    assert set(re.findall(r"[A-Za-z]", L["wordmark"])) <= set("MLCZ"), "SplashPage reads only M, L, C and Z"
    check_halves()
    outputs = {
        "lib/ui/pages/splash_art.dart": dart_art(L).encode("utf-8"),
        "assets/images/splash_mark.png": png_bytes(mark_asset()),
    }
    differ = []
    for rel, data in outputs.items():
        dst = os.path.join(ROOT, rel)
        old = open(dst, "rb").read() if os.path.exists(dst) else None
        if old != data:
            differ.append(rel)
            if not check:
                open(dst, "wb").write(data)
        print(("DIFFERS " if old != data else "same    ") + rel + (" (written)" if old != data and not check else ""))
    print(f"the lockup is drawn at {BOX_DP * SCALE:.0f}dp (the old splash rested at 160)")
    return 1 if (check and differ) else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
