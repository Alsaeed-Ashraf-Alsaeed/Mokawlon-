// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';
import 'dart:collection';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/scheduler.dart';

import '../../../data/images/image_disk_cache.dart';
import '../../../data/images/image_variants.dart';
import '../../../data/models/property_model.dart';
import '../../../data/properties/property_schema.dart';
import '../../../styles/app_theme.dart';
import 'property_card.dart';

/// The card a map pin wears, drawn ONCE into an image the map itself places (owner, 17 Nov 2026: the card «moves a
/// little bit when I move the map … it has to be stuck to the point it points at; make it way better»).
///
/// It was a Flutter widget floated over the map at a position asked of the map after every camera move — an async
/// hop that always landed a frame or more after the map had drawn, so the card trailed its pin and snapped back.
/// mapbox_maps_flutter has no view annotations (mapbox/mapbox-maps-flutter#53), so the card is a style image in a
/// native symbol layer instead: the map draws it from the point in the same frame as the streets, and it cannot
/// drift at pan, zoom, tilt or rotate.
///
/// What it says is [MapCardFace], decided apart from the drawing so a test reads it in words.
class MapCardFace {
  const MapCardFace({
    required this.price,
    required this.unit,
    required this.title,
    required this.offer,
    required this.wanted,
  });

  /// «900,000», or «على السوم» when the price is the buyer's to name.
  final String price;

  /// «ريال», «ريال / سنويًا»…; empty beside «على السوم», which is no number of riyals.
  final String unit;
  final String title;

  /// How it is offered: «للبيع», «إيجار سنوي», «مطلوب للشراء»…
  final String offer;

  /// A need, not a property: drawn in the board's blue, as its chip is.
  final bool wanted;

  factory MapCardFace.of(Property p) {
    final String price = propertyPriceLabel(p);
    return MapCardFace(
      price: price,
      unit: p.priceOnRequest ? '' : p.offerType.priceUnitLabel,
      title: p.title.trim(),
      offer: p.offerType.label,
      wanted: p.offerGroup == PropertyOfferGroup.wanted,
    );
  }
}

/// A rendered card, as a PNG FILE — not raw pixels, whatever `MbxImage`'s own documentation says.
///
/// `MbxImage.data` is documented as «32-bit premultiplied RGBA», and the first two builds sent exactly that. But the
/// Flutter plugin DECODES it: Android's `StyleController.addStyleImage` runs `BitmapFactory.decodeByteArray` on it and
/// iOS's runs `UIImage(data:)`, both of which want an encoded image. Raw pixels decode to nothing — Android throws a
/// NullPointerException on the null bitmap, iOS answers «Could not initialize the image from the specified data» —
/// so no card was ever registered, on either phone (owner, 17 Nov 2026: «still no cards»; found on Small_Phone, 6 of
/// 6 adds failed). [width] and [height] are the image's own pixels, as MbxImage still asks for them.
class MapCardBitmap {
  const MapCardBitmap(this.width, this.height, this.png);
  final int width;
  final int height;
  final Uint8List png;
}

/// The card's measures, in logical pixels. The image is registered at the device pixel ratio, so these are also
/// the map's icon units.
abstract final class MapCardSize {
  /// The body.
  static const double width = 184;
  static const double height = 60;

  /// The photo, square, on the start side (the right, in Arabic).
  static const double photo = 48;

  /// Room for the soft shadow inside the image, on the three sides that have one.
  static const double pad = 6;

  /// The tail under the body; its tip is the image's bottom edge, which the layer anchors to the point.
  static const double tail = 8;
  static const double tailHalf = 7;

  static const double imageWidth = width + 2 * pad;
  static const double imageHeight = pad + height + tail;
}

/// Ink for the offer line: the board's accent for what is offered, its blue for what is wanted.
Color mapCardOfferInk(MapCardFace face) => face.wanted ? const Color(0xFF2E6FA8) : AppTheme.accent;

/// Draws [face] at [pixelRatio]. [photo] is the cover, already decoded (null draws the house mark in its place, never
/// an empty box); [selected] draws the accent border of the card last opened.
///
/// [fontFamily] is the app theme's, so the card's words are the app's words on every device (null: the platform's).
Future<MapCardBitmap> renderMapCard(
  MapCardFace face, {
  required double pixelRatio,
  ui.Image? photo,
  bool selected = false,
  String? fontFamily,
}) async {
  final int w = (MapCardSize.imageWidth * pixelRatio).ceil();
  final int h = (MapCardSize.imageHeight * pixelRatio).ceil();
  final ui.PictureRecorder rec = ui.PictureRecorder();
  final Canvas c = Canvas(rec)..scale(pixelRatio);
  paintMapCard(c, face, photo: photo, selected: selected, fontFamily: fontFamily);
  final ui.Image img = await rec.endRecording().toImage(w, h);
  try {
    // PNG: the plugin decodes what it is given (see [MapCardBitmap]).
    final ByteData? bytes = await img.toByteData(format: ui.ImageByteFormat.png);
    return MapCardBitmap(w, h, bytes!.buffer.asUint8List());
  } finally {
    img.dispose();
  }
}

/// The drawing itself, in logical pixels, onto any canvas (the render scratch paints it too).
void paintMapCard(Canvas c, MapCardFace face, {ui.Image? photo, bool selected = false, String? fontFamily}) {
  const double l = MapCardSize.pad, t = MapCardSize.pad;
  const double r = l + MapCardSize.width, b = t + MapCardSize.height;
  const double cx = l + MapCardSize.width / 2;
  final RRect body = RRect.fromLTRBR(l, t, r, b, const Radius.circular(12));
  // One outline, body and tail as a union, so the border runs round the tail instead of cutting across it.
  final Path tail = Path()
    ..moveTo(cx - MapCardSize.tailHalf, b - 1)
    ..lineTo(cx, b + MapCardSize.tail)
    ..lineTo(cx + MapCardSize.tailHalf, b - 1)
    ..close();
  final Path shape = Path.combine(PathOperation.union, Path()..addRRect(body), tail);

  c.drawShadow(shape.shift(const Offset(0, -1)), Colors.black, 3, false);
  c.drawPath(shape, Paint()..color = Colors.white);
  c.drawPath(
    shape,
    Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = selected ? 2 : 1
      ..color = selected ? AppTheme.accent : const Color(0xFFDDDDDD),
  );

  // The photo, on the right (RTL start).
  const double inset = 6;
  const Rect photoBox = Rect.fromLTWH(r - inset - MapCardSize.photo, t + (MapCardSize.height - MapCardSize.photo) / 2,
      MapCardSize.photo, MapCardSize.photo);
  final RRect photoClip = RRect.fromRectAndRadius(photoBox, const Radius.circular(9));
  c.save();
  c.clipRRect(photoClip);
  if (photo != null) {
    // Cover-fit: the shorter side fills the square, centred.
    final double sw = photo.width.toDouble(), sh = photo.height.toDouble();
    final double side = sw < sh ? sw : sh;
    final Rect src = Rect.fromLTWH((sw - side) / 2, (sh - side) / 2, side, side);
    c.drawImageRect(photo, src, photoBox, Paint()..filterQuality = FilterQuality.medium);
  } else {
    c.drawRect(photoBox, Paint()..color = AppTheme.tint);
    _icon(c, Icons.home_rounded, photoBox.center, 24, AppTheme.accent.withValues(alpha: .55));
  }
  c.restore();

  // The words, right-aligned against the photo.
  const double gap = 8;
  final double textRight = photoBox.left - gap;
  final double textWidth = textRight - (l + 10);
  double y = t + 7;
  y += _line(c, <InlineSpan>[
    TextSpan(
      text: face.price,
      style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w800, color: Color(0xDE000000), height: 1.15),
    ),
    if (face.unit.isNotEmpty)
      TextSpan(
        text: ' ${face.unit}',
        style: const TextStyle(fontSize: 9.5, fontWeight: FontWeight.w600, color: Color(0x8A000000), height: 1.15),
      ),
  ], textRight, y, textWidth, fontFamily);
  y += 1;
  y += _line(c, <InlineSpan>[
    TextSpan(text: face.title, style: const TextStyle(fontSize: 11, color: Color(0x99000000), height: 1.2)),
  ], textRight, y, textWidth, fontFamily);
  y += 2;
  _line(c, <InlineSpan>[
    TextSpan(
      text: face.offer,
      style: TextStyle(fontSize: 9.5, fontWeight: FontWeight.bold, color: mapCardOfferInk(face), height: 1.2),
    ),
  ], textRight, y, textWidth, fontFamily);
}

/// One line, right-aligned at [right], cut with «…» at [width]. Returns its height.
double _line(Canvas c, List<InlineSpan> spans, double right, double top, double width, String? fontFamily) {
  final TextPainter tp = TextPainter(
    text: TextSpan(style: TextStyle(fontFamily: fontFamily), children: spans),
    textDirection: TextDirection.rtl,
    textAlign: TextAlign.right,
    maxLines: 1,
    ellipsis: '…',
  )..layout(maxWidth: width);
  tp.paint(c, Offset(right - tp.width, top));
  final double height = tp.height;
  tp.dispose();
  return height;
}

void _icon(Canvas c, IconData icon, Offset centre, double size, Color color) {
  final TextPainter tp = TextPainter(
    text: TextSpan(
      text: String.fromCharCode(icon.codePoint),
      style: TextStyle(fontSize: size, fontFamily: icon.fontFamily, package: icon.fontPackage, color: color),
    ),
    textDirection: TextDirection.ltr,
  )..layout();
  tp.paint(c, centre - Offset(tp.width / 2, tp.height / 2));
  tp.dispose();
}

/// The cards the map has asked for, and nothing more.
///
/// The symbol layer names an image per pin (`card-<id>`); the renderer reports each one it wants to place and does
/// not have ([missing]) and each it no longer draws ([unused]). So exactly the cards on screen are drawn — none for a
/// pin inside a cluster, none off screen — and the queue is the renderer's, not a guess made in Dart.
///
/// BUT THE ANSWER ARRIVES AFTER THE LAYOUT THAT ASKED (owner, 17 Nov 2026, the first build: «can't see the cards on
/// the map now»). Mapbox uses a missing image only if it is added inside the event's own callback, synchronously; the
/// plugin forwards the event to Dart over the platform channel, so every image lands after the layout already placed
/// its symbol without one — and nothing laid out again. So when a run of the queue has put NEW images on the style,
/// [layoutAgain] is called once, and the page hands the map its pins again: the next layout finds every card. An image
/// only REPLACED (the photo arriving, the opened card's border) needs none — the atlas swaps it in place.
///
/// SMOOTH BY CONSTRUCTION, as far as Dart can make it: at most [perFrame] cards are drawn between two frames, so a
/// fly-in that uncovers thirty pins spreads its work instead of dropping frames; a card is drawn first without its
/// photo (never an empty box) and again once the photo is decoded at the size it is painted; and an unused card's image
/// stays registered until more than [keep] are, so panning back and forth does not redraw what was just there.
class MapCardImages {
  MapCardImages({
    required this.add,
    required this.remove,
    this.loadPhoto = loadMapCardPhoto,
    this.pixelRatio = 2,
    this.fontFamily,
    this.perFrame = 4,
    this.keep = 60,
    this.layoutAgain,
    Future<void> Function()? nextFrame,
  }) : _nextFrame = nextFrame ?? (() => SchedulerBinding.instance.endOfFrame);

  /// Registers (or replaces) the image under its id on the map's style.
  final Future<void> Function(String imageId, MapCardBitmap bitmap) add;
  final Future<void> Function(String imageId) remove;

  /// Asked once after a run of the queue that added images the style did not have (see the class note).
  final Future<void> Function()? layoutAgain;

  /// The cover, decoded to [size] device pixels on its short edge; null when there is none to be had.
  final Future<ui.Image?> Function(String url, int size) loadPhoto;
  double pixelRatio;

  /// The app theme's font family (see [renderMapCard]).
  String? fontFamily;
  final int perFrame;
  final int keep;
  final Future<void> Function() _nextFrame;

  static const String prefix = 'card-';
  static String imageIdOf(String propertyId) => '$prefix$propertyId';

  Map<String, Property> _pins = <String, Property>{};

  /// On the style, oldest first.
  final LinkedHashSet<String> _added = LinkedHashSet<String>();

  /// Of those, the ones the renderer has let go, oldest first.
  final LinkedHashSet<String> _unused = LinkedHashSet<String>();
  final LinkedHashSet<String> _queue = LinkedHashSet<String>();

  /// Each registered card's decoded photo, so a redraw (the opened card's border) never flashes without it.
  final Map<String, ui.Image> _photos = <String, ui.Image>{};

  /// Being drawn now: asked for again meanwhile, it is not drawn twice.
  final Set<String> _drawing = <String>{};
  bool _pumping = false;

  /// Images this run of the queue put on the style that were not on it.
  int _fresh = 0;
  int _epoch = 0;
  String? _selected;

  /// The ids on the style now — for tests and for the page's own checks.
  Set<String> get added => Set<String>.unmodifiable(_added);
  String? get selected => _selected;

  /// The pins the cards are drawn from. A card whose pin is gone is simply never asked for again.
  void pins(List<Property> pins) {
    _pins = <String, Property>{for (final Property p in pins) p.id: p};
  }

  /// The renderer wants [imageId] and has none.
  void missing(String imageId) {
    if (!imageId.startsWith(prefix)) return; // the style's own sprites are not ours
    if (!_pins.containsKey(imageId.substring(prefix.length))) return;
    _unused.remove(imageId);
    if (_added.contains(imageId) || _drawing.contains(imageId) || !_queue.add(imageId)) return;
    unawaited(_pump());
  }

  /// The page found these pins' dots on screen (the camera settled): their cards, as if the renderer had asked.
  void want(Iterable<String> propertyIds) {
    for (final String id in propertyIds) {
      missing(imageIdOf(id));
    }
  }

  /// The renderer no longer draws [imageId]. Kept while few are; past [keep], the oldest let go are removed.
  void unused(String imageId) {
    if (!_added.contains(imageId)) return;
    _unused.remove(imageId);
    _unused.add(imageId);
    while (_added.length > keep && _unused.isNotEmpty) {
      final String oldest = _unused.first;
      _unused.remove(oldest);
      _added.remove(oldest);
      _photos.remove(oldest)?.dispose();
      unawaited(remove(oldest));
    }
  }

  /// The card last opened wears the accent border; the one before it loses it.
  void select(String? propertyId) {
    if (propertyId == _selected) return;
    final String? before = _selected;
    _selected = propertyId;
    for (final String? id in <String?>[before, propertyId]) {
      if (id == null) continue;
      final String imageId = imageIdOf(id);
      if (_added.contains(imageId)) {
        _queue.add(imageId); // redrawn in place: same id, so the layer swaps it without a gap or a new layout
      }
    }
    unawaited(_pump());
  }

  /// The style was loaded again: every image went with it.
  void clear() {
    _epoch++;
    _drawing.clear();
    for (final ui.Image i in _photos.values) {
      i.dispose();
    }
    _photos.clear();
    _added.clear();
    _unused.clear();
    _queue.clear();
  }

  Future<void> _pump() async {
    if (_pumping) return;
    _pumping = true;
    _fresh = 0;
    try {
      // One turn first, so the burst of requests a single frame of the renderer sends is drawn as one batch.
      await Future<void>.value();
      while (_queue.isNotEmpty) {
        final int epoch = _epoch;
        final List<String> batch = _queue.take(perFrame).toList();
        _queue.removeAll(batch);
        _drawing.addAll(batch);
        try {
          await Future.wait(<Future<void>>[for (final String id in batch) _draw(id, epoch)]);
        } finally {
          _drawing.removeAll(batch);
        }
        if (_queue.isNotEmpty) await _nextFrame();
      }
      if (_fresh > 0 && layoutAgain != null) await layoutAgain!();
    } finally {
      _pumping = false;
    }
  }

  Future<void> _draw(String imageId, int epoch) async {
    final Property? p = _pins[imageId.substring(prefix.length)];
    if (p == null) return;
    final MapCardFace face = MapCardFace.of(p);
    final bool selected = p.id == _selected;
    final ui.Image? held = _photos[imageId];
    final MapCardBitmap first = await renderMapCard(face, pixelRatio: pixelRatio, photo: held, selected: selected, fontFamily: fontFamily);
    if (epoch != _epoch) return;
    final bool isNew = _added.add(imageId);
    await add(imageId, first);
    if (isNew) _fresh++;
    if (held != null) return;
    // The photo is fetched on its own, never inside the batch: a slow download must not hold the next cards back.
    final String cover = p.coverImage ?? '';
    if (cover.isNotEmpty) unawaited(_withPhoto(imageId, p, face, cover, epoch));
  }

  Future<void> _withPhoto(String imageId, Property p, MapCardFace face, String cover, int epoch) async {
    ui.Image? photo;
    try {
      photo = await loadPhoto(cover, (MapCardSize.photo * pixelRatio).round());
    } catch (_) {
      photo = null; // the card keeps its house mark: a photo that will not load is not a broken card
    }
    if (photo == null) return;
    try {
      // Still wanted, still the same style, still drawn this way?
      if (epoch != _epoch || !_added.contains(imageId)) return;
      _photos[imageId]?.dispose();
      _photos[imageId] = photo.clone();
      // Drawn as the card is NOW: opened or not may have changed while the photo came.
      await add(imageId, await renderMapCard(face,
          pixelRatio: pixelRatio, photo: photo, selected: p.id == _selected, fontFamily: fontFamily));
    } finally {
      photo.dispose();
    }
  }
}

/// The cover through the app's own disk cache, at the smallest rung that fills the card's photo, decoded at that size.
Future<ui.Image?> loadMapCardPhoto(String url, int size) async {
  final String src = ImageVariants.urlFor(url, ImageVariants.bestFor(size, size)) ?? url;
  final Uint8List bytes = await (await ImageDiskCache.instance.getSingleFile(src)).readAsBytes();
  // The SHORT edge at [size], whichever it is, so a portrait cover is not decoded thinner than the square it fills.
  final ui.ImmutableBuffer buffer = await ui.ImmutableBuffer.fromUint8List(bytes);
  final ui.Codec codec = await ui.instantiateImageCodecWithSize(buffer, getTargetSize: (int w, int h) {
    if (w <= 0 || h <= 0) return const ui.TargetImageSize();
    return w < h ? ui.TargetImageSize(width: size) : ui.TargetImageSize(height: size);
  });
  try {
    return (await codec.getNextFrame()).image;
  } finally {
    codec.dispose();
  }
}
