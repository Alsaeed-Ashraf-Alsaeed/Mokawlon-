// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:math';
import 'dart:ui' as ui;

/// One rung of the resolution ladder: a stored size of an uploaded photo.
class ImageVariant {
  const ImageVariant({
    required this.name,
    required this.suffix,
    required this.shortEdge,
    required this.longEdge,
    required this.quality,
  });

  /// For debugging and test names only.
  final String name;

  /// Inserted before the extension to name this rung's object. Empty for the
  /// largest rung, whose object name is the base one every caller already
  /// stores.
  final String suffix;

  /// The only dimension this rung *guarantees*. The other one falls out of the
  /// photo's shape, so every "is this big enough" question is asked against
  /// this number.
  final int shortEdge;

  /// Ceiling on the other dimension, so a panorama cannot balloon.
  final int longEdge;

  /// WebP quality. Rises with the rung: a bigger image is looked at from
  /// closer, and its artifacts survive more scrutiny.
  final int quality;

  bool get isFullSize => suffix.isEmpty;
}

/// The naming, sizing and URL rules shared by everything that touches an
/// uploaded photo.
///
/// This is deliberately pure — no Firebase, no `dart:io` — because both ends of
/// the image system depend on it and they have nothing else in common: the
/// uploader (`photo_ladder.dart`) needs it to decide what to *write*, and `RemoteImage`
/// needs it to decide what to *fetch*. Keeping the policy in one place is what
/// makes those two agree without either importing the other.
///
/// ## The ladder
///
/// Every picked photo is stored at [ladder]'s three sizes in one upload. A
/// screen then fetches the smallest rung that can fill the box it is painting,
/// which is the whole point: an avatar that used to pull a full-size photo to
/// paint 138 device pixels now pulls about 8 KB.
///
/// ## Why the derived URLs carry no token
///
/// Firebase mints a *different* download token per object, so a sibling
/// normally could only be located by asking Storage for its URL — a round trip
/// per image, on every list, costing more than the smaller download saves.
///
/// It does not have to be. A download token *bypasses* security rules; a
/// request without one is *evaluated against* them. `storage.rules` grants
/// `allow read: if true` on `images/`, precisely because these are photos meant
/// to be seen by guests who have no identity at all — so a tokenless URL is
/// served on its own merits, and [urlFor] is pure string work on a URL the
/// caller already holds.
///
/// This was measured against the Storage emulator rather than assumed: an
/// `images/` object serves tokenless with 200 while a `verificationDocs/` one
/// is refused with 403, which is rules doing the deciding. An earlier draft
/// instead wrote every rung with one client-chosen token and derived from that;
/// the same test showed the backend discarding that token and minting its own,
/// so the scheme would have 403'd on every row of every list.
///
/// The coupling this leaves is honest and local: if `images/` ever stops being
/// publicly readable, derived URLs stop resolving and every image falls back to
/// the full size it was already using. That is a rule in this repository, not
/// an undocumented backend behaviour.
class ImageVariants {
  const ImageVariants._();

  /// Avatars and small chips. 240 covers a 40-logical-radius avatar on a 3x
  /// phone, which is every avatar in the app bar one.
  static const ImageVariant small = ImageVariant(
    name: 'small',
    suffix: '_s',
    shortEdge: 240,
    longEdge: 360,
    quality: 78,
  );

  /// List cards, project tiles, the large profile avatar.
  ///
  /// A marketplace card paints 118x138 logical, which is 354x414 device pixels
  /// on a 3x phone. 480 covers that natively — the 200px thumbnail this started
  /// from had to be blown up 2x to fill the same card, which is exactly the
  /// mush a small variant is supposed to avoid.
  static const ImageVariant medium = ImageVariant(
    name: 'medium',
    suffix: '_m',
    shortEdge: 480,
    longEdge: 720,
    quality: 80,
  );

  /// Full-bleed headers and detail pages.
  ///
  /// 1280 is sized off the largest box any screen paints a photo into (the good
  /// header, ~400x300 logical) on a 3x phone: covering that needs about
  /// 1233x1001 device pixels, so a 1280 short edge clears it for a portrait
  /// *and* a landscape source, with room left for tablets.
  ///
  /// [ImageVariant.longEdge] is what stops a panorama: 4000x1000 pinned to a
  /// 1280 short edge alone would upload at 5120x1280.
  static const ImageVariant full = ImageVariant(
    name: 'full',
    suffix: '',
    shortEdge: 1280,
    longEdge: 1920,
    quality: 82,
  );

  /// Smallest first. [bestFor] walks this in order.
  static const List<ImageVariant> ladder = <ImageVariant>[small, medium, full];

  /// Marks an object id as carrying the full ladder, and versions it.
  ///
  /// Photos uploaded before the ladder existed have no sibling objects at all,
  /// so a derived URL would 404. The prefix is how [urlFor] tells the two apart
  /// and declines to guess, instead of spending a failed request per legacy
  /// image forever.
  ///
  /// `t2` because `t1` named a two-rung layout with a `_thumb` suffix. Bumping
  /// rather than reusing is the cheap half of this design: an object written
  /// under an older marker simply stops offering variants and is served
  /// full-size, which is correct rather than broken.
  static const String schemeMarker = 't2_';

  /// The smallest rung that can fill a box of [boxWidth] x [boxHeight] device
  /// pixels.
  ///
  /// [ImageVariant.shortEdge] is the only dimension a rung guarantees, so the
  /// box's *longer* edge is what has to fit inside it. Anything the ladder
  /// cannot cover falls to [full], which is the largest thing that was stored.
  static ImageVariant bestFor(int boxWidth, int boxHeight) {
    final int needed = max(boxWidth, boxHeight);
    for (final ImageVariant variant in ladder) {
      if (variant.shortEdge >= needed) return variant;
    }
    return full;
  }

  /// The rung below [variant], or `null` at the bottom.
  ///
  /// Used as a progressive preview: whatever list led the user to a detail page
  /// has already pulled the rung below onto disk, so it paints on the first
  /// frame while the larger one downloads.
  static ImageVariant? previewFor(ImageVariant variant) {
    final int index = ladder.indexOf(variant);
    return index > 0 ? ladder[index - 1] : null;
  }

  /// `images/t2_1_a.webp` + [medium] -> `images/t2_1_a_m.webp`.
  static String pathFor(String objectPath, ImageVariant variant) {
    if (variant.isFullSize) return objectPath;
    final int separator = objectPath.lastIndexOf('/');
    final int dot = objectPath.lastIndexOf('.');
    if (dot <= separator || dot <= 0) return '$objectPath${variant.suffix}';
    return '${objectPath.substring(0, dot)}${variant.suffix}'
        '${objectPath.substring(dot)}';
  }

  /// [variant]'s download URL, derived from the full-size one, or `null` when
  /// there is provably no such object to fetch.
  ///
  /// Returns `null` — meaning "use the URL you already have" — for anything
  /// this cannot vouch for: an empty string, a URL of neither store below, and
  /// every object uploaded before [schemeMarker]. A wrong guess here is not a
  /// broken image, because the caller falls back, but it is a wasted request,
  /// and on a list that is a wasted request per row.
  ///
  /// Two stores are understood. Firebase Storage's download URLs (below), and
  /// the new store's public addresses (0295, [_newStoreUrlFor]).
  static String? urlFor(String fullDownloadUrl, ImageVariant variant) {
    if (fullDownloadUrl.isEmpty) return null;
    if (variant.isFullSize) return null;
    if (!fullDownloadUrl.contains('/o/')) return _newStoreUrlFor(fullDownloadUrl, variant);

    // The object name sits between `/o/` and the query, percent-encoded, so
    // `images/t2_1.webp` arrives as `images%2Ft2_1.webp`. The name is rewritten
    // and the query is replaced rather than carried over: the incoming token
    // belongs to the full-size object and would be rejected for a sibling.
    final int nameStart = fullDownloadUrl.indexOf('/o/');
    if (nameStart < 0) return null;

    final int nameFrom = nameStart + '/o/'.length;
    final int query = fullDownloadUrl.indexOf('?', nameFrom);
    final int nameTo = query < 0 ? fullDownloadUrl.length : query;
    final String encodedName = fullDownloadUrl.substring(nameFrom, nameTo);
    if (encodedName.isEmpty) return null;

    // `%2F` is the encoded `/`; the last segment is the object id. Every check
    // below is scoped to it rather than to the whole URL, so a bucket name or
    // token that happens to contain a suffix cannot be mistaken for one.
    final int lastSeparator = encodedName.toLowerCase().lastIndexOf('%2f');
    final String objectId = lastSeparator < 0
        ? encodedName
        : encodedName.substring(lastSeparator + 3);
    if (!objectId.startsWith(schemeMarker)) return null;
    // Already a rung: deriving from a derived URL would compound suffixes.
    if (_hasVariantSuffix(objectId)) return null;

    return '${fullDownloadUrl.substring(0, nameFrom)}'
        '${pathFor(encodedName, variant)}?alt=media';
  }

  /// The new store's public address (0295): `…/public/images/t2_<id>.<ext>`,
  /// the object's own path with no token, so a sibling is the same path with
  /// the rung's suffix — [pathFor] on the path, nothing else. The marker is the
  /// server's promise here: it mints `t2_` only for a photo signed WITH both
  /// smaller sizes, and U2 completes it only once every size has arrived. A
  /// photo signed alone has no marker, so it declines, and the caller keeps the
  /// full size, as it does for anything it cannot vouch for.
  static String? _newStoreUrlFor(String url, ImageVariant variant) {
    final Uri? uri = Uri.tryParse(url);
    if (uri == null || !uri.hasScheme || uri.host.isEmpty) return null;
    if (!uri.path.contains('/public/images/')) return null;
    final String name = uri.pathSegments.isEmpty ? '' : uri.pathSegments.last;
    if (!name.startsWith(schemeMarker)) return null;
    if (_hasVariantSuffix(name)) return null;
    return Uri(
      scheme: uri.scheme,
      host: uri.host,
      port: uri.hasPort ? uri.port : null,
      path: pathFor(uri.path, variant),
    ).toString();
  }

  static bool _hasVariantSuffix(String objectId) {
    final int dot = objectId.lastIndexOf('.');
    final String stem = dot <= 0 ? objectId : objectId.substring(0, dot);
    for (final ImageVariant variant in ladder) {
      if (!variant.isFullSize && stem.endsWith(variant.suffix)) return true;
    }
    return false;
  }

  /// The single number handed to the compressor as both `minWidth` and
  /// `minHeight`, chosen so the output honours *both* of [variant]'s edges.
  ///
  /// `flutter_image_compress` scales by
  /// `max(1, min(width / minWidth, height / minHeight))`, so feeding it one
  /// number `b` pins the source's **shorter** edge to `b` and lets the longer
  /// edge fall out of the aspect ratio. That is the whole reason the two
  /// arguments are deliberately equal: the Android side swaps `minWidth` and
  /// `minHeight` when the source carries a 90 or 270 degree EXIF rotation, and
  /// a pair of unequal values would then mean the opposite of what was
  /// intended. Equal values are immune to the swap.
  ///
  /// So the long-edge cap is expressed by *lowering* the short-edge bound:
  /// shrinking a 4000x1000 panorama to a 1920 long edge is the same instruction
  /// as pinning its short edge to 480.
  static int edgeBound(ui.Size? sourceSize, ImageVariant variant) {
    if (sourceSize == null) return variant.shortEdge;

    final double sourceShort = min(sourceSize.width, sourceSize.height);
    final double sourceLong = max(sourceSize.width, sourceSize.height);
    if (sourceShort <= 0 || sourceLong <= 0) return variant.shortEdge;

    // The short edge that lands the long edge exactly on its cap.
    final double longEdgeBudget = variant.longEdge * sourceShort / sourceLong;

    // `sourceShort` is in the running so the bound never asks for an upscale.
    // The compressor clamps at 1x anyway; keeping it honest here means the
    // number this returns is the output's actual short edge.
    final double bound = min(
      min(variant.shortEdge.toDouble(), longEdgeBudget),
      sourceShort,
    );
    return max(1, bound.round());
  }
}
