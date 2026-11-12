import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/images/image_variants.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart';

const String _ladder =
    'https://firebasestorage.googleapis.com/v0/b/b.appspot.com/o/'
    'images%2F${ImageVariants.schemeMarker}1700000000_ab12.webp'
    '?alt=media&token=3f2a10c4-1111-4222-8333-abcdefabcdef';

/// Pre-ladder upload: no smaller rung can be addressed for it.
const String _legacy =
    'https://firebasestorage.googleapis.com/v0/b/b.appspot.com/o/'
    'images%2F1699999999_cd34.webp'
    '?alt=media&token=99999999-1111-4222-8333-abcdefabcdef';

/// Every URL the widget asks for, in paint order.
List<String> _requested(WidgetTester tester) {
  return tester.widgetList<Image>(find.byType(Image)).map((Image image) {
    final ImageProvider<Object> provider = image.image;
    return provider is ResizeImage ? provider.imageProvider : provider;
  }).whereType<CachedNetworkImageProvider>().map(
      (CachedNetworkImageProvider provider) => provider.url).toList();
}

Future<void> _pump(
  WidgetTester tester, {
  required String url,
  required double width,
  required double height,
  BoxFit fit = BoxFit.cover,
}) async {
  await tester.pumpWidget(
    MediaQuery(
      // A 3x phone, which is what the sizing decisions are calibrated against.
      data: const MediaQueryData(devicePixelRatio: 3),
      child: Directionality(
        textDirection: TextDirection.rtl,
        child: Center(
          child: RemoteImage(
            url: url,
            width: width,
            height: height,
            fit: fit,
          ),
        ),
      ),
    ),
  );
}

void main() {
  testWidgets('an avatar fetches the smallest rung and nothing else',
      (WidgetTester tester) async {
    // 23 logical radius at 3x is 138 device pixels. Before the ladder this
    // pulled the full-size photo — roughly thirty times the bytes it paints.
    await _pump(tester, url: _ladder, width: 46, height: 46);

    expect(_requested(tester),
        <String>[ImageVariants.urlFor(_ladder, ImageVariants.small)!]);
  });

  testWidgets('a marketplace card fetches the medium rung',
      (WidgetTester tester) async {
    // 118x138 logical at 3x is 354x414 device pixels: too big for the 240px
    // rung, covered natively by the 480px one.
    await _pump(tester, url: _ladder, width: 118, height: 138);

    expect(_requested(tester),
        <String>[ImageVariants.urlFor(_ladder, ImageVariants.medium)!]);
  });

  testWidgets('a full-bleed header fetches the full size over the rung below',
      (WidgetTester tester) async {
    // Too big to fill from a stored rung, so the full size is required — but
    // the medium rung is painted underneath, because the list that led here
    // already has it on disk and a picture beats a skeleton.
    await _pump(tester, url: _ladder, width: 400, height: 300);

    expect(_requested(tester), <String>[
      ImageVariants.urlFor(_ladder, ImageVariants.medium)!,
      _ladder,
    ]);
  });

  testWidgets('a pre-ladder upload goes straight to the full image',
      (WidgetTester tester) async {
    // No derivable rung, so guessing one would spend a 403 per row.
    await _pump(tester, url: _legacy, width: 118, height: 138);

    expect(_requested(tester), <String>[_legacy]);
  });

  testWidgets('an empty url paints the fallback and fetches nothing',
      (WidgetTester tester) async {
    await _pump(tester, url: '', width: 118, height: 138);

    expect(_requested(tester), isEmpty);
    expect(find.byIcon(Icons.image_not_supported_outlined), findsOneWidget);
  });

  testWidgets('NO PICTURE: an avatar draws a person that fills its circle; a photograph\'s place keeps its small mark',
      (WidgetTester tester) async {
    // mokawlon-25's crop, 12 Nov 2026: at the photograph's 0.3 the person was a fifth of the circle.
    expect(kAvatarFallbackScale, 0.62);
    await tester.pumpWidget(const Directionality(
      textDirection: TextDirection.rtl,
      child: Center(child: RemoteAvatar(url: '', radius: 20)),
    ));
    expect(tester.widget<Icon>(find.byIcon(Icons.person)).size, closeTo(40 * 0.62, 0.001));
    await tester.pumpWidget(const Directionality(
      textDirection: TextDirection.rtl,
      child: Center(child: RemoteImage(url: '', width: 100, height: 60)),
    ));
    expect(tester.widget<Icon>(find.byIcon(Icons.image_not_supported_outlined)).size, closeTo(60 * 0.3, 0.001));
  });

  testWidgets('an unbounded box still renders instead of throwing',
      (WidgetTester tester) async {
    // `width: double.infinity` reached this widget once before and took the
    // good header down with "Unsupported operation: Infinity or NaN".
    await _pump(tester, url: _ladder, width: double.infinity, height: 300);

    expect(_requested(tester), <String>[_ladder]);
    expect(tester.takeException(), isNull);
  });

  testWidgets('the decode is bounded on one axis so cover cannot upscale it',
      (WidgetTester tester) async {
    await _pump(tester, url: _ladder, width: 118, height: 138);

    final ResizeImage resize =
        tester.widget<Image>(find.byType(Image)).image as ResizeImage;
    // The box is taller than it is wide, so height is the axis cover has to
    // stretch furthest to fill, and the one that gets pinned. Leaving width
    // unbounded is what lets the decode overshoot and be cropped rather than
    // being contained and then blown back up.
    expect(resize.height, (138 * 3).round());
    expect(resize.width, isNull);
    expect(resize.allowUpscaling, isFalse);
  });

  testWidgets('a contain fit is bounded on both axes',
      (WidgetTester tester) async {
    await _pump(
      tester,
      url: _ladder,
      width: 118,
      height: 138,
      fit: BoxFit.contain,
    );

    final ResizeImage resize =
        tester.widget<Image>(find.byType(Image)).image as ResizeImage;
    expect(resize.width, (118 * 3).round());
    expect(resize.height, (138 * 3).round());
  });
}
