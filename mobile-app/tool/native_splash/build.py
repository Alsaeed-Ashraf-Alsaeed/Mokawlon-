#!/usr/bin/env python3
"""Builds the launch artwork from lockup.json.

    python3 tool/native_splash/build.py            # from mobile-app/; needs Pillow
    python3 tool/native_splash/build.py --check    # change nothing; exit 1 if a file differs

Writes
    assets/images/splash.png                              640x640 still, the source flutter_native_splash
                                                          cuts the older-Android and iOS launch images from
    assets/images/splash_wordmark.png                     310x103 letters with alpha, SplashPage's wordmark
    android/app/src/main/res/drawable/splash_animated.xml the Android 12+ launch animation

then run `dart run flutter_native_splash:create` for the still launch images — and read README.md first,
because that command also rewrites a line in the Android 12+ styles that this folder depends on.
"""
import json
import os
import re
import sys

from PIL import Image, ImageChops, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, "..", ".."))          # mobile-app/
GROUND = (13, 133, 77)                                            # #0D854D, SplashPage.ground
WORD_X, WORD_Y, WORD_W, WORD_H = 162, 350, 310, 103                # SplashPage._wordmarkRect, in the 640 space

# --- the animation, in ms. Everything is hidden at t=0 and finished at END.
T = dict(
    head_l=(40, 340), head_r=(110, 340),
    body=(150, 430), body_fade=(150, 240),
    stroke_r=(430, 300), stroke_l=(490, 300),
    ring=(380, 520),
    word_wipe=(520, 380), word_move=(520, 380), word_fade=(520, 220),
    settle=(350, 650),
)
END = max(o + d for o, d in T.values())
# 288dp (what the system draws the icon at) -> 160dp (SplashPage._lockupBox)
SETTLE_TO = 0.5556

FOSI = "@android:interpolator/fast_out_slow_in"
OVER = "@android:anim/overshoot_interpolator"
LIN = "@android:anim/linear_interpolator"
DEC = "@android:interpolator/decelerate_quad"


# ------------------------------------------------------------------ raster
def subpaths(d):
    """'M x,y C ... L ... Z ...' -> list of polygons (Béziers flattened)."""
    polys, pts, cur = [], [], None
    for cmd, args in re.findall(r"([MLCZ])([^MLCZ]*)", d):
        nums = [float(n) for n in re.findall(r"-?\d+\.?\d*", args)]
        pairs = list(zip(nums[0::2], nums[1::2]))
        if cmd == "M":
            pts, cur = [pairs[0]], pairs[0]
        elif cmd == "L":
            pts.append(pairs[0]); cur = pairs[0]
        elif cmd == "C":
            (x0, y0), (x1, y1), (x2, y2), (x3, y3) = cur, *pairs
            for i in range(1, 15):
                t = i / 14; u = 1 - t
                pts.append((u**3*x0 + 3*u*u*t*x1 + 3*u*t*t*x2 + t**3*x3,
                            u**3*y0 + 3*u*u*t*y1 + 3*u*t*t*y2 + t**3*y3))
            cur = pairs[2]
        else:
            polys.append(pts)
    return polys


def raster(paths, size, ss, origin=(0, 0)):
    """Even-odd fill of every sub-path, anti-aliased by supersampling."""
    w, h = size[0] * ss, size[1] * ss
    acc = Image.new("1", (w, h), 0)
    for d in paths:
        for poly in subpaths(d):
            m = Image.new("1", (w, h), 0)
            ImageDraw.Draw(m).polygon([((x - origin[0]) * ss, (y - origin[1]) * ss) for x, y in poly], fill=1)
            acc = ImageChops.logical_xor(acc, m)
    return acc.convert("L").resize(size, Image.LANCZOS)


def still(L):
    mask = raster(list(L["pieces"].values()) + [L["wordmark"]], (640, 640), 6)
    img = Image.new("RGB", (640, 640), GROUND)
    img.paste(Image.new("RGB", (640, 640), (255, 255, 255)), (0, 0), mask)
    return img


def wordmark(L):
    img = Image.new("RGBA", (WORD_W, WORD_H), (255, 255, 255, 0))
    img.putalpha(raster([L["wordmark"]], (WORD_W, WORD_H), 8, origin=(WORD_X, WORD_Y)))
    return img


# ------------------------------------------------------------------ animated vector
def animator(prop, frm, to, key, interp, vtype="floatType"):
    o, d = T[key]
    return (f'                    <objectAnimator android:propertyName="{prop}" android:valueFrom="{frm}" android:valueTo="{to}"\n'
            f'                        android:valueType="{vtype}" android:startOffset="{o}" android:duration="{d}" android:interpolator="{interp}" />\n')


def target(name, *anims):
    return (f'    <target android:name="{name}">\n        <aapt:attr name="android:animation">\n            <set android:ordering="together">\n'
            + "".join(anims) + '            </set>\n        </aapt:attr>\n    </target>\n')


def path(name, d, alpha):
    return f'            <path android:name="{name}" android:fillColor="#FFFFFF" android:fillAlpha="{alpha}"\n                android:pathData="{d}" />\n'


def pop(name, pivot, inner):
    return (f'        <group android:name="{name}" android:pivotX="{pivot[0]}" android:pivotY="{pivot[1]}" android:scaleX="0" android:scaleY="0">\n'
            f'{inner}        </group>\n')


def animated_vector(L):
    P, V = L["pieces"], L["pivots"]
    mark = V["mark"]
    r = 100                                                      # ring radius at scale 1
    ring_d = f"M{mark[0]-r},{mark[1]} a{r},{r} 0 1,0 {2*r},0 a{r},{r} 0 1,0 {-2*r},0 Z"
    x_right, x_left, y0, y1 = 480, 150, 330, 470                 # the wordmark's wipe window
    clip = lambda x: f"M{x_right},{y0} L{x},{y0} L{x},{y1} L{x_right},{y1} Z"
    ring_alpha = (f'                    <objectAnimator android:startOffset="{T["ring"][0]}" android:duration="{T["ring"][1]}" android:interpolator="{LIN}">\n'
                  '                        <propertyValuesHolder android:propertyName="strokeAlpha">\n'
                  '                            <keyframe android:fraction="0" android:value="0" />\n'
                  '                            <keyframe android:fraction="0.15" android:value="0.45" />\n'
                  '                            <keyframe android:fraction="1" android:value="0" />\n'
                  '                        </propertyValuesHolder>\n'
                  '                    </objectAnimator>\n')
    vec = (
        '        <vector android:width="288dp" android:height="288dp" android:viewportWidth="640" android:viewportHeight="640">\n'
        '        <!-- The pull-back: the lockup is drawn at the 288dp the system gives the icon and eases down to 160/288 of\n'
        '             that, which is the size SplashPage draws the same artwork at — so the finished frame IS its first frame. -->\n'
        '        <group android:name="lockup_g" android:pivotX="320" android:pivotY="320">\n'
        '            <!-- A soft ring that leaves the mark once it has landed. Kept under radius 138 so it is always\n'
        '                 inside the 192dp circle the system masks the icon with. -->\n'
        f'        <group android:name="ring_g" android:pivotX="{mark[0]}" android:pivotY="{mark[1]}" android:scaleX="0.5" android:scaleY="0.5">\n'
        f'            <path android:name="ring" android:pathData="{ring_d}" android:strokeColor="#FFFFFF" android:strokeWidth="3" android:strokeAlpha="0" />\n'
        '        </group>\n'
        + pop("head_left_g", V["head_left"], path("head_left", P["head_left"], "1"))
        + pop("head_right_g", V["head_right"], path("head_right", P["head_right"], "1"))
        + f'        <group android:name="body_left_g" android:translateX="-70">\n{path("body_left", P["body_left"], "0")}        </group>\n'
        + f'        <group android:name="body_right_g" android:translateX="70">\n{path("body_right", P["body_right"], "0")}        </group>\n'
        + pop("stroke_left_g", V["stroke_left"], path("stroke_left", P["stroke_left"], "1"))
        + pop("stroke_right_g", V["stroke_right"], path("stroke_right", P["stroke_right"], "1"))
        + '        <group android:name="word_move_g" android:translateY="22">\n'
          '            <group android:name="word_wipe_g">\n'
          f'                <clip-path android:name="word_clip" android:pathData="{clip(x_right)}" />\n'
        + path("wordmark", L["wordmark"], "0")
        + '            </group>\n        </group>\n        </group>\n        </vector>')
    return f'''<?xml version="1.0" encoding="utf-8"?>
<!--
  GENERATED by tool/native_splash/build.py from tool/native_splash/lockup.json — change those, not this.

  The Android 12+ launch animation: the mark assembles, the wordmark is written in from the right, and the
  whole lockup eases down to the size SplashPage draws it at. Everything is in the 640x640 space of
  assets/images/splash.png, drawn at 288dp.

  Rules this file is held to (test/native_splash_test.dart):
   - every element is hidden at t=0: an animator's valueFrom is on screen from the first frame, whatever
     its startOffset, so each one STARTS at its hidden value (the ring through a keyframe, not valueFrom);
   - it ends at {END} ms, which is also windowSplashScreenAnimationDuration (Android 12/12L read that,
     13+ read this file; the platform caps it at 1000);
   - it ends at 160/288 scale, so its finished frame is SplashPage's first frame.
-->
<animated-vector xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:aapt="http://schemas.android.com/aapt">
    <aapt:attr name="android:drawable">
{vec}
    </aapt:attr>
''' + (
        target("lockup_g", animator("scaleX", 1, SETTLE_TO, "settle", FOSI), animator("scaleY", 1, SETTLE_TO, "settle", FOSI))
        + target("head_left_g", animator("scaleX", 0, 1, "head_l", OVER), animator("scaleY", 0, 1, "head_l", OVER))
        + target("head_right_g", animator("scaleX", 0, 1, "head_r", OVER), animator("scaleY", 0, 1, "head_r", OVER))
        + target("body_left_g", animator("translateX", -70, 0, "body", FOSI))
        + target("body_left", animator("fillAlpha", 0, 1, "body_fade", LIN))
        + target("body_right_g", animator("translateX", 70, 0, "body", FOSI))
        + target("body_right", animator("fillAlpha", 0, 1, "body_fade", LIN))
        + target("stroke_right_g", animator("scaleX", 0, 1, "stroke_r", OVER), animator("scaleY", 0, 1, "stroke_r", OVER))
        + target("stroke_left_g", animator("scaleX", 0, 1, "stroke_l", OVER), animator("scaleY", 0, 1, "stroke_l", OVER))
        + target("ring_g", animator("scaleX", 0.5, 1.3, "ring", DEC), animator("scaleY", 0.5, 1.3, "ring", DEC))
        + target("ring", ring_alpha)
        + target("word_clip", animator("pathData", clip(x_right), clip(x_left), "word_wipe", FOSI, "pathType"))
        + target("word_move_g", animator("translateY", 22, 0, "word_move", FOSI))
        + target("wordmark", animator("fillAlpha", 0, 1, "word_fade", LIN))
    ) + "</animated-vector>\n"


# ------------------------------------------------------------------ main
def png_bytes(img):
    import io
    b = io.BytesIO(); img.save(b, "PNG"); return b.getvalue()


def main(argv):
    check = "--check" in argv
    L = json.load(open(os.path.join(HERE, "lockup.json")))
    outputs = {
        "assets/images/splash.png": png_bytes(still(L)),
        "assets/images/splash_wordmark.png": png_bytes(wordmark(L)),
        "android/app/src/main/res/drawable/splash_animated.xml": animated_vector(L).encode("utf-8"),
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
    print(f"animation length {END} ms")
    return 1 if (check and differ) else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
