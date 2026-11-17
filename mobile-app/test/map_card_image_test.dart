// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The map's cards are drawn by the map (owner, 17 Nov 2026: the card «has to be stuck to the point it points at»): a
// style image per pin, rendered here. What is held: what a card says, the bitmap Mapbox is handed (size, byte count,
// premultiplied), and the queue the renderer drives — exactly the cards it asks for, a few per frame, the photo after
// the words, a let-go card kept until too many are, the opened card redrawn with its border.
import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:mapbox_maps_flutter/mapbox_maps_flutter.dart' hide Settings, Size;
import 'package:real_state/ui/pages/properties_map_page.dart';
import 'package:real_state/ui/widgets/properties/map_card_image.dart';

Property _pin(String id,
        {String offer = 'sale', num? price = 900000, String cover = 'https://x/c.webp', String? title}) =>
    Property.fromJson(<String, dynamic>{
      'ownerPhone': '',
      'ownerName': 'معلن',
      'title': title ?? 'شقة في حي النرجس $id',
      'description': 'وصف',
      'advertiserRole': 'owner',
      'propertyType': 'apartment',
      'offerType': offer,
      'city': 'الرياض',
      'district': 'النرجس',
      'area': 150,
      'price': price,
      'images': <String>[if (cover.isNotEmpty) cover],
      'adLicenseExpiry': '2099-12-31',
      'date': '2026-09-24 10:00:00.000000',
      'expiresAt': '',
      'status': 'approved',
      'isActive': true,
      'lat': 24.7,
      'lng': 46.7,
    }, id: id);

Future<ui.Image> _solid(int w, int h, Color color) async {
  final ui.PictureRecorder rec = ui.PictureRecorder();
  Canvas(rec).drawRect(Rect.fromLTWH(0, 0, w.toDouble(), h.toDouble()), Paint()..color = color);
  return rec.endRecording().toImage(w, h);
}

/// The card's pixels, decoded from the PNG the map is handed (premultiplied RGBA, row by row).
Future<Uint8List> _pixels(MapCardBitmap b) async {
  final ui.Codec codec = await ui.instantiateImageCodec(b.png);
  final ui.Image img = (await codec.getNextFrame()).image;
  expect(<int>[img.width, img.height], <int>[b.width, b.height], reason: 'the PNG is not the size MbxImage is told');
  final ByteData? d = await img.toByteData(format: ui.ImageByteFormat.rawRgba);
  img.dispose();
  return d!.buffer.asUint8List();
}

class _Sink {
  final List<String> added = <String>[];
  final List<MapCardBitmap> bitmaps = <MapCardBitmap>[];
  final List<String> removed = <String>[];
  final List<String> photosAsked = <String>[];
  int frames = 0;
  int layouts = 0;
  Completer<void>? photoHold;
  bool photoFails = false;

  MapCardImages images({int perFrame = 4, int keep = 60}) => MapCardImages(
        add: (String id, MapCardBitmap b) async {
          added.add(id);
          bitmaps.add(b);
        },
        remove: (String id) async => removed.add(id),
        loadPhoto: (String url, int size) async {
          photosAsked.add('$url@$size');
          if (photoHold != null) await photoHold!.future;
          if (photoFails) throw StateError('offline');
          return _solid(size, size, const Color(0xFFFF0000));
        },
        pixelRatio: 2,
        perFrame: perFrame,
        keep: keep,
        nextFrame: () async => frames++,
        layoutAgain: () async => layouts++,
      );
}

/// Lets every queued draw run to the end (they await real image work, so every queue test runs in real async).
Future<void> _settle(WidgetTester _) => Future<void>.delayed(const Duration(milliseconds: 300));

void main() {
  group('what a card says', () {
    test('the price with its unit; «على السوم» with none', () {
      final MapCardFace sale = MapCardFace.of(_pin('a'));
      expect(sale.price, '900,000');
      expect(sale.unit, 'ريال');
      expect(sale.offer, 'للبيع');
      expect(sale.wanted, isFalse);

      final MapCardFace ask = MapCardFace.of(_pin('b', price: null));
      expect(ask.price, 'على السوم');
      expect(ask.unit, '', reason: '«على السوم» is no number of riyals');

      expect(MapCardFace.of(_pin('c', offer: 'yearlyRent', price: 40000)).unit, 'ريال / سنويًا');
    });

    test('a wanted advert is drawn in the board\'s blue, an offered one in its accent', () {
      final MapCardFace wanted = MapCardFace.of(_pin('w', offer: 'wantedBuy'));
      expect(wanted.wanted, isTrue);
      expect(mapCardOfferInk(wanted), const Color(0xFF2E6FA8));
      expect(mapCardOfferInk(MapCardFace.of(_pin('s'))), isNot(const Color(0xFF2E6FA8)));
    });
  });

  group('the bitmap Mapbox is handed', () {
    testWidgets('a PNG FILE, not raw pixels — the plugin decodes it — at the card\'s size and density, the corners clear', (WidgetTester tester) async {
      await tester.runAsync(() async {
        final MapCardBitmap b = await renderMapCard(MapCardFace.of(_pin('a')), pixelRatio: 3);
        expect(b.width, (MapCardSize.imageWidth * 3).ceil());
        expect(b.height, (MapCardSize.imageHeight * 3).ceil());
        // Android decodes with BitmapFactory and iOS with UIImage(data:): raw RGBA decodes to nothing there, and no
        // card shows (the first two builds). The PNG signature, then a decode back to the stated size.
        expect(b.png.sublist(0, 8), <int>[137, 80, 78, 71, 13, 10, 26, 10]);
        expect(b.png.length, lessThan(4 * b.width * b.height), reason: 'raw pixels again');
        final Uint8List px = await _pixels(b);
        expect(px.sublist(0, 4), <int>[0, 0, 0, 0], reason: 'a corner outside the body and its shadow');
        int soft = 0;
        for (int i = 0; i < px.length; i += 4) {
          if (px[i + 3] > 0 && px[i + 3] < 255) soft++;
        }
        expect(soft, greaterThan(0), reason: 'the soft shadow and the rounded edges keep their alpha');
        final int mid = 4 * ((b.height ~/ 2) * b.width + b.width ~/ 4);
        expect(px[mid + 3], 255);
      });
    });

    testWidgets('the tail\'s tip is the bottom edge the layer anchors to, centred', (WidgetTester tester) async {
      await tester.runAsync(() async {
        final MapCardBitmap b = await renderMapCard(MapCardFace.of(_pin('a')), pixelRatio: 2);
        final Uint8List px = await _pixels(b);
        int alphaAt(int x, int y) => px[4 * (y * b.width + x) + 3];
        // Two pixels above the bottom, the centre column is the tail; well to the side it is clear.
        expect(alphaAt(b.width ~/ 2, b.height - 3), greaterThan(200));
        expect(alphaAt(b.width ~/ 2 - 40, b.height - 3), lessThan(40));
      });
    });

    testWidgets('selected draws the accent border; the photo draws in its square', (WidgetTester tester) async {
      await tester.runAsync(() async {
        final MapCardFace f = MapCardFace.of(_pin('a'));
        final MapCardBitmap plain = await renderMapCard(f, pixelRatio: 2);
        final MapCardBitmap sel = await renderMapCard(f, pixelRatio: 2, selected: true);
        expect(await _pixels(sel), isNot(equals(await _pixels(plain))));
        final ui.Image red = await _solid(96, 96, const Color(0xFFFF0000));
        final MapCardBitmap withPhoto = await renderMapCard(f, pixelRatio: 2, photo: red);
        // The photo's centre: right side (RTL start), vertically centred in the body.
        final int x = ((MapCardSize.pad + MapCardSize.width - 6 - MapCardSize.photo / 2) * 2).round();
        final int y = ((MapCardSize.pad + MapCardSize.height / 2) * 2).round();
        final int i = 4 * (y * withPhoto.width + x);
        expect((await _pixels(withPhoto)).sublist(i, i + 4), <int>[255, 0, 0, 255]);
        expect((await _pixels(plain)).sublist(i, i + 3), isNot(<int>[255, 0, 0]), reason: 'CONTROL: the house mark is not red');
      });
    });
  });

  group('the queue the renderer drives', () {
    testWidgets('exactly the cards asked for: a known pin\'s, not another image\'s, not a gone pin\'s',
        (WidgetTester tester) async {
      await tester.runAsync(() async {
        final _Sink s = _Sink();
        final MapCardImages m = s.images()..pins(<Property>[_pin('a'), _pin('b')]);
        m.missing('card-a');
        m.missing('icon-a'); // the style's own sprite — named so that cutting «card-»'s length off it would leave «a»
        m.missing('card-zz'); // not a pin we hold
        m.missing('card-a'); // asked twice
        await _settle(tester);
        expect(s.added.where((String id) => id == 'card-a').length, 2,
            reason: 'drawn once without the photo, once with it');
        expect(s.added.toSet(), <String>{'card-a'});
        expect(s.photosAsked, <String>['https://x/c.webp@${(MapCardSize.photo * 2).round()}']);
        expect(m.added, <String>{'card-a'});
      });
    });

    testWidgets('the words first, the photo after — and a photo that fails leaves the words',
        (WidgetTester tester) async {
      await tester.runAsync(() async {
        final _Sink s = _Sink()..photoHold = Completer<void>();
        final MapCardImages m = s.images()..pins(<Property>[_pin('a')]);
        m.missing('card-a');
        await _settle(tester);
        expect(s.added, <String>['card-a'], reason: 'the card waited for its photo: an empty map until it came');
        s.photoFails = true;
        s.photoHold!.complete();
        await _settle(tester);
        expect(s.added, <String>['card-a'], reason: 'a failed photo replaced the card');
        expect(m.added, contains('card-a'));
      });
    });

    testWidgets('asked for again while it is being drawn, it is drawn once', (WidgetTester tester) async {
      await tester.runAsync(() async {
        final _Sink s = _Sink();
        final MapCardImages m = s.images()..pins(<Property>[_pin('a', cover: '')]);
        m.missing('card-a');
        await Future<void>.delayed(Duration.zero); // the batch has started: the card is being drawn, not yet added
        expect(s.added, isEmpty, reason: 'CONTROL: already added, so this asks nothing of the in-flight case');
        m.missing('card-a');
        await _settle(tester);
        expect(s.added, <String>['card-a']);
      });
    });

    testWidgets('a photo still downloading holds no other card back', (WidgetTester tester) async {
      await tester.runAsync(() async {
        final _Sink s = _Sink()..photoHold = Completer<void>();
        final MapCardImages m = s.images()..pins(<Property>[_pin('a'), _pin('b', cover: '')]);
        m.missing('card-a');
        await _settle(tester);
        m.missing('card-b');
        await _settle(tester);
        expect(s.added, <String>['card-a', 'card-b'], reason: 'b waited for a\'s photo');
        s.photoHold!.complete();
        await _settle(tester);
        expect(s.added, <String>['card-a', 'card-b', 'card-a']);
      });
    });

    testWidgets('at most perFrame drawn between two frames', (WidgetTester tester) async {
      await tester.runAsync(() async {
        final _Sink s = _Sink();
        final List<Property> many = <Property>[for (int i = 0; i < 10; i++) _pin('p$i', cover: '')];
        final MapCardImages m = s.images(perFrame: 4)..pins(many);
        for (final Property p in many) {
          m.missing('card-${p.id}');
        }
        await _settle(tester);
        expect(s.added.length, 10);
        expect(s.frames, 2, reason: '10 cards at 4 a frame is three batches, two frame waits between them');
      });
    });

    testWidgets('a card let go is kept until more than keep are registered, then the oldest let go goes',
        (WidgetTester tester) async {
      await tester.runAsync(() async {
        final _Sink s = _Sink();
        final List<Property> four = <Property>[for (int i = 0; i < 4; i++) _pin('p$i', cover: '')];
        final MapCardImages m = s.images(keep: 3)..pins(four);
        for (final Property p in four.take(3)) {
          m.missing('card-${p.id}');
        }
        await _settle(tester);
        m.unused('card-p0');
        m.unused('card-p1');
        expect(s.removed, isEmpty, reason: 'three registered, keep three: nothing to free');
        m.missing('card-p3');
        await _settle(tester);
        m.unused('card-p3'); // four registered now: the oldest let go (p0) goes, and only it
        expect(s.removed, <String>['card-p0']);
        expect(m.added, <String>{'card-p1', 'card-p2', 'card-p3'});
        // Asked for again after it went: drawn again.
        m.missing('card-p0');
        await _settle(tester);
        expect(s.added.where((String id) => id == 'card-p0').length, 2);
      });
    });

    testWidgets('a card asked for again is no longer «let go»', (WidgetTester tester) async {
      await tester.runAsync(() async {
        final _Sink s = _Sink();
        final List<Property> three = <Property>[for (int i = 0; i < 3; i++) _pin('p$i', cover: '')];
        final MapCardImages m = s.images(keep: 2)..pins(three);
        m.missing('card-p0');
        m.missing('card-p1');
        await _settle(tester);
        m.unused('card-p0');
        m.missing('card-p0'); // back on screen
        m.missing('card-p2');
        await _settle(tester);
        m.unused('card-p1');
        expect(s.removed, <String>['card-p1'], reason: 'the card on screen was freed');
      });
    });

    testWidgets('the opened card is redrawn with its border, and the one before without', (WidgetTester tester) async {
      await tester.runAsync(() async {
        final _Sink s = _Sink();
        final MapCardImages m = s.images()..pins(<Property>[_pin('a', cover: ''), _pin('b', cover: '')]);
        m.missing('card-a');
        m.missing('card-b');
        await _settle(tester);
        final MapCardBitmap aPlain = s.bitmaps[s.added.indexOf('card-a')];
        s.added.clear();
        s.bitmaps.clear();
        m.select('a');
        await _settle(tester);
        expect(s.added, <String>['card-a']);
        expect(await _pixels(s.bitmaps.single), isNot(equals(await _pixels(aPlain))), reason: 'redrawn the same: no border');
        s.added.clear();
        m.select('b');
        await _settle(tester);
        expect(s.added.toSet(), <String>{'card-a', 'card-b'});
        expect(m.selected, 'b');
      });
    });

    testWidgets('a card redrawn for its border keeps its photo: no flash, no second download',
        (WidgetTester tester) async {
      await tester.runAsync(() async {
        final _Sink s = _Sink();
        final MapCardImages m = s.images()..pins(<Property>[_pin('a')]);
        m.missing('card-a');
        await _settle(tester);
        expect(s.added, <String>['card-a', 'card-a'], reason: 'CONTROL: the words, then the photo');
        final MapCardBitmap withPhoto = s.bitmaps.last;
        s.added.clear();
        s.bitmaps.clear();
        m.select('a');
        await _settle(tester);
        expect(s.added, <String>['card-a'], reason: 'one redraw, with the photo it held');
        expect(s.photosAsked.length, 1, reason: 'the photo was downloaded again');
        final int x = ((MapCardSize.pad + MapCardSize.width - 6 - MapCardSize.photo / 2) * 2).round();
        final int y = ((MapCardSize.pad + MapCardSize.height / 2) * 2).round();
        final int i = 4 * (y * withPhoto.width + x);
        expect((await _pixels(s.bitmaps.single)).sublist(i, i + 4), <int>[255, 0, 0, 255], reason: 'redrawn without its photo');
      });
    });

    testWidgets('NEW cards make the map lay its pins out again, once a run; a photo or a border swaps in place', (WidgetTester tester) async {
      await tester.runAsync(() async {
        // Mapbox takes a missing image only inside its own callback; the plugin answers later, over the channel, so
        // the layout that asked has already placed the symbol without it (owner, 17 Nov: «can't see the cards»).
        final _Sink s = _Sink();
        final List<Property> six = <Property>[for (int i = 0; i < 6; i++) _pin('p$i')];
        final MapCardImages m = s.images(perFrame: 4)..pins(six);
        for (final Property p in six) {
          m.missing('card-${p.id}');
        }
        await _settle(tester);
        expect(s.added.where((String id) => id == 'card-p0').length, 2, reason: 'CONTROL: words, then the photo');
        expect(s.layouts, 1, reason: 'six new cards over two batches: one layout, after the run');
        m.select('p0'); // a border: the same image, replaced
        await _settle(tester);
        expect(s.layouts, 1, reason: 'a replaced image laid the pins out again');
        m.missing('card-p0'); // still on the style: nothing to do
        await _settle(tester);
        expect(s.layouts, 1);
      });
    });

    testWidgets('the dots found on screen get their cards without the renderer asking, and the pins laid out again', (WidgetTester tester) async {
      await tester.runAsync(() async {
        final _Sink s = _Sink();
        final MapCardImages m = s.images()..pins(<Property>[_pin('a', cover: ''), _pin('b', cover: '')]);
        m.want(<String>['a', 'b', 'gone']);
        await _settle(tester);
        expect(s.added.toSet(), <String>{'card-a', 'card-b'});
        expect(s.layouts, 1);
        m.want(<String>['a', 'b']); // the camera settles again on the same dots
        await _settle(tester);
        expect(s.added.length, 2, reason: 'drawn again');
        expect(s.layouts, 1, reason: 'laid out again for nothing new');
      });
    });

    testWidgets('a style loaded again forgets every image, and draws them again when asked',
        (WidgetTester tester) async {
      await tester.runAsync(() async {
        final _Sink s = _Sink();
        final MapCardImages m = s.images()..pins(<Property>[_pin('a', cover: '')]);
        m.missing('card-a');
        await _settle(tester);
        m.clear();
        expect(m.added, isEmpty);
        m.missing('card-a');
        await _settle(tester);
        expect(s.added, <String>['card-a', 'card-a']);
      });
    });
  });

  group('the layer that draws them', () {
    test('it asks for the very image the queue registers, for loose pins only, anchored at the tail, never piled', () {
      final SymbolLayer l = propertyCardLayer(id: 'cards', sourceId: 'src', sortKey: mapCardSortKey(null));
      // The expression the renderer evaluates for a pin with id «a», by hand: concat(prefix, get(id)).
      final List<Object> e = l.iconImageExpression!;
      expect(e[0], 'concat');
      expect('${e[1]}a', MapCardImages.imageIdOf('a'), reason: 'the layer names an image the queue never registers');
      expect(e[2], <Object>['get', 'id']);
      expect(
          l.filter,
          <Object>[
            '!',
            <Object>['has', 'point_count']
          ],
          reason: 'a card on a cluster');
      expect(l.iconAnchor, IconAnchor.BOTTOM);
      expect(l.iconAllowOverlap, isFalse, reason: 'cards pile up instead of the renderer leaving the extra ones out');
      expect(l.iconIgnorePlacement, isFalse);
      expect(l.iconPitchAlignment, IconPitchAlignment.VIEWPORT);
      expect(l.iconRotationAlignment, IconRotationAlignment.VIEWPORT);
      expect(l.slot, isNull, reason: 'in a slot the basemap\'s names are placed first and every card yields to one');
    });

    test('the opened card is placed first, then the newest: the source carries the rank the key reads', () {
      expect(mapCardSortKey('b'), <Object>[
        'case',
        <Object>[
          '==',
          <Object>['get', 'id'],
          'b'
        ],
        -1,
        <Object>['get', 'rank']
      ]);
      final Map<String, dynamic> fc =
          jsonDecode(mapPinsGeoJson(<Property>[_pin('new'), _pin('old')])) as Map<String, dynamic>;
      final List<dynamic> f = fc['features'] as List<dynamic>;
      expect(<Object?>[for (final dynamic x in f) (x['properties'] as Map<String, dynamic>)['rank']], <int>[0, 1]);
      expect(<Object?>[for (final dynamic x in f) (x['properties'] as Map<String, dynamic>)['id']],
          <String>['new', 'old']);
      expect(
          (f.first as Map<String, dynamic>)['geometry'],
          <String, Object>{
            'type': 'Point',
            'coordinates': <double>[46.7, 24.7]
          },
          reason: '[lng, lat]');
    });
  });
}
