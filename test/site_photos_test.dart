import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/ui/widgets/request/site_photos.dart';

/// Site photos on a service request: the model's bounds, and the two read-only
/// widgets that render them.
///
/// The picker is not covered here — it drives `ImagePicker`, which needs a
/// platform channel — so what is tested is everything a photo does *after* it
/// has been uploaded, plus every way a bad `images` array can arrive from
/// Firestore.

AskedService _request({List<String>? images, List<String>? inspiration}) {
  return AskedService(
    customerName: 'عميل',
    customerImageUrl: '',
    customerPhone: '+966500000000',
    serviceDetails: 'ترميم دورة مياه',
    date: '2026-08-20 10:00:00.000',
    location: 'الرياض',
    images: images,
    inspirationImages: inspiration,
  );
}

/// Wraps [child] in the minimum the app's widgets assume: sizing, a Directionality
/// and a Material ancestor.
Widget _host(Widget child) {
  return ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: Scaffold(body: SingleChildScrollView(child: child)),
      ),
    ),
  );
}

void main() {
  group('AskedService.images', () {
    test('a request written before the feature reads as having no photos', () {
      // The whole back catalogue is in this state. It must render the page it
      // always had, not an empty gallery card.
      final AskedService legacy = AskedService.fromJson(<String, dynamic>{
        'customerName': 'عميل',
        'serviceDetails': 'مشروع',
        'date': '2025-01-01 00:00:00.000',
      });
      expect(legacy.images, isEmpty);
      expect(legacy.hasImages, isFalse);
    });

    test('non-string and blank entries are dropped, not rendered', () {
      // Every element here is handed straight to an image loader on somebody
      // else's screen, and this document is writable by anyone.
      final AskedService request = AskedService.fromJson(<String, dynamic>{
        'serviceDetails': 'مشروع',
        'date': '2026-01-01 00:00:00.000',
        'images': <dynamic>[
          'https://example.com/a.webp',
          42,
          '',
          '   ',
          null,
          <String>['nested'],
          '  https://example.com/b.webp  ',
        ],
      });
      expect(request.images, <String>[
        'https://example.com/a.webp',
        'https://example.com/b.webp',
      ]);
    });

    test('the cap holds on construction, not only in the picker', () {
      final AskedService request = _request(
        images: <String>[for (int i = 0; i < 20; i++) 'https://x/$i.webp'],
      );
      expect(request.images, hasLength(kMaxRequestImages));
      expect(request.images.first, 'https://x/0.webp');
    });

    test('the cap holds on the way back off the server too', () {
      // `firestore.rules` bounds this list at the same number, but rules cannot
      // be relied on to have been deployed before a client sees a document.
      final AskedService request = AskedService.fromJson(<String, dynamic>{
        'serviceDetails': 'مشروع',
        'date': '2026-01-01 00:00:00.000',
        'images': <dynamic>[for (int i = 0; i < 30; i++) 'https://x/$i.webp'],
      });
      expect(request.images.length, lessThanOrEqualTo(kMaxRequestImages));
    });

    test('the constructor copies rather than aliasing the caller list', () {
      // The edit sheet hands its working list in; mutating it afterwards must
      // not reach into a model the page is already rendering.
      final List<String> mine = <String>['https://x/1.webp'];
      final AskedService request = _request(images: mine);
      mine.add('https://x/2.webp');
      expect(request.images, hasLength(1));
    });

    test('images survive a round trip through JSON', () {
      final AskedService request = _request(
        images: <String>['https://x/1.webp', 'https://x/2.webp'],
      );
      final AskedService back = AskedService.fromJson(request.toJson());
      expect(back.images, request.images);
      expect(back.hasImages, isTrue);
    });
  });

  group('AskedService.inspirationImages', () {
    test('a legacy request has none and says so', () {
      // Every request written before the gallery shipped. `hasInspiration` is
      // what stops the reference strip rendering an empty card on all of them.
      final AskedService legacy = AskedService.fromJson(<String, dynamic>{
        'customerName': 'عميل',
        'customerPhone': '+966500000000',
        'serviceDetails': 'ترميم',
        'date': '2026-08-20 10:00:00.000',
      });
      expect(legacy.inspirationImages, isEmpty);
      expect(legacy.hasInspiration, isFalse);
    });

    test('it is a separate list from the site photos', () {
      // The two say opposite things — the site as it is, and the look that is
      // wanted — and merging them would give a contractor a gallery they
      // cannot read.
      final AskedService request = _request(
        images: <String>['https://x/site.webp'],
        inspiration: <String>['https://x/t2_idea.webp'],
      );
      expect(request.images, <String>['https://x/site.webp']);
      expect(request.inspirationImages, <String>['https://x/t2_idea.webp']);
      expect(request.hasImages, isTrue);
      expect(request.hasInspiration, isTrue);
    });

    test('it is capped at the same ceiling the site photos are', () {
      final AskedService request = _request(
        inspiration: <String>[for (int i = 0; i < 20; i++) 'https://x/$i.webp'],
      );
      expect(request.inspirationImages, hasLength(kMaxRequestImages));
    });

    test('junk elements from Firestore are dropped, not stringified', () {
      final AskedService request = AskedService.fromJson(<String, dynamic>{
        'customerName': 'عميل',
        'customerPhone': '+966500000000',
        'serviceDetails': 'ترميم',
        'date': '2026-08-20 10:00:00.000',
        'inspirationImages': <dynamic>[
          'https://x/1.webp',
          42,
          null,
          '   ',
          'https://x/2.webp',
        ],
      });
      // Every element here is handed straight to an image loader on somebody
      // else's screen.
      expect(request.inspirationImages,
          <String>['https://x/1.webp', 'https://x/2.webp']);
    });

    test('references survive a round trip through JSON', () {
      final AskedService request =
          _request(inspiration: <String>['https://x/t2_a.webp']);
      final AskedService back = AskedService.fromJson(request.toJson());
      expect(back.inspirationImages, request.inspirationImages);
    });
  });

  group('SitePhotoStrip as the reference strip', () {
    testWidgets('carries its own labels', (WidgetTester tester) async {
      // Same widget, different words: two copies would drift, and the only
      // thing that differs between the two uses is the copy.
      await tester.pumpWidget(_host(const SitePhotoStrip(
        urls: <String>['https://x/t2_a.webp', 'https://x/t2_b.webp'],
        singleLabel: 'صورة مرجعية — الشكل المطلوب',
        pluralLabel: 'صور مرجعية — الشكل المطلوب',
        icon: Icons.lightbulb_outline,
        hint: 'أعمال منفذة اختارها العميل كمرجع لما يريده',
      )));
      await tester.pump();

      expect(find.text('صور مرجعية — الشكل المطلوب (2)'), findsOneWidget);
      expect(find.text('صور الموقع (2)'), findsNothing);
      expect(find.byIcon(Icons.lightbulb_outline), findsOneWidget);
    });
  });

  group('SitePhotoStrip', () {
    testWidgets('renders nothing at all when the request has no photos',
        (WidgetTester tester) async {
      await tester.pumpWidget(_host(const SitePhotoStrip(urls: <String>[])));
      await tester.pump();

      // Not "an empty card" — no heading, no padding, nothing. A legacy request
      // keeps exactly the detail page it had.
      expect(find.textContaining('صور الموقع'), findsNothing);
      expect(find.byType(ListView), findsNothing);
    });

    testWidgets('a single photo is titled in the singular',
        (WidgetTester tester) async {
      await tester.pumpWidget(
        _host(const SitePhotoStrip(urls: <String>['https://x/1.webp'])),
      );
      await tester.pump();

      expect(find.text('صورة الموقع'), findsOneWidget);
    });

    testWidgets('several photos are titled with their count',
        (WidgetTester tester) async {
      await tester.pumpWidget(
        _host(const SitePhotoStrip(
          urls: <String>['https://x/1.webp', 'https://x/2.webp'],
        )),
      );
      await tester.pump();

      expect(find.text('صور الموقع (2)'), findsOneWidget);
    });
  });

  group('SitePhotoThumbnail', () {
    testWidgets('draws nothing without photos', (WidgetTester tester) async {
      await tester.pumpWidget(
        _host(const SitePhotoThumbnail(urls: <String>[], size: 64)),
      );
      await tester.pump();

      expect(find.byIcon(Icons.photo_library_outlined), findsNothing);
    });

    testWidgets('a lone photo carries no count badge',
        (WidgetTester tester) async {
      // "1" beside a photo that is plainly one photo is noise on a card that is
      // already dense.
      await tester.pumpWidget(
        _host(const SitePhotoThumbnail(
          urls: <String>['https://x/1.webp'],
          size: 64,
        )),
      );
      await tester.pump();

      expect(find.byIcon(Icons.photo_library_outlined), findsNothing);
      expect(find.text('1'), findsNothing);
    });

    testWidgets('more than one photo shows how many there are',
        (WidgetTester tester) async {
      await tester.pumpWidget(
        _host(const SitePhotoThumbnail(
          urls: <String>[
            'https://x/1.webp',
            'https://x/2.webp',
            'https://x/3.webp',
          ],
          size: 64,
        )),
      );
      await tester.pump();

      expect(find.text('3'), findsOneWidget);
      expect(find.byIcon(Icons.photo_library_outlined), findsOneWidget);
    });
  });
}
