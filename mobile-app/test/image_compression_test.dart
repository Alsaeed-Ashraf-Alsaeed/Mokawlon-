import 'dart:ui' as ui;

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/images/image_variants.dart';

/// The bound handed to the compressor is the *short* edge of the output, so
/// these expectations read as "what does the uploaded photo end up being".
int _bound(double width, double height, [ImageVariant? variant]) =>
    ImageVariants.edgeBound(
      ui.Size(width, height),
      variant ?? ImageVariants.full,
    );

/// A download URL in the shape Firebase hands back, for an object written with
/// the full ladder.
String _url({
  String objectId = '${ImageVariants.schemeMarker}1700000000_ab12',
  String extension = 'webp',
  String token = '3f2a10c4-1111-4222-8333-abcdefabcdef',
}) =>
    'https://firebasestorage.googleapis.com/v0/b/mokawlon-2c4da.appspot.com/o/'
    'images%2F$objectId.$extension?alt=media&token=$token';

void main() {
  group('ImageVariants.edgeBound', () {
    test('an ordinary 4:3 camera photo is capped by the short edge', () {
      // 4032x3024 -> 1707x1280: the long edge lands under the 1920 cap on its
      // own, so the short-edge budget is the binding one.
      expect(_bound(4032, 3024), ImageVariants.full.shortEdge);
      expect(_bound(3024, 4032), ImageVariants.full.shortEdge);
    });

    test('a panorama is capped by the long edge instead', () {
      // The bug this exists for: 4000x1000 pinned to a 1280 short edge would
      // have uploaded at 5120x1280. The long-edge cap pulls the short edge down
      // to 480, for a 1920x480 output.
      expect(_bound(4000, 1000), 480);
      expect(_bound(1000, 4000), 480);
    });

    test('an image already smaller than the budget is never upscaled', () {
      expect(_bound(800, 600), 600);
      expect(_bound(120, 90), 90);
    });

    test('every rung is bounded the same way', () {
      expect(_bound(4032, 3024, ImageVariants.medium),
          ImageVariants.medium.shortEdge);
      expect(_bound(4000, 1000, ImageVariants.medium), 180);
      expect(_bound(4032, 3024, ImageVariants.small),
          ImageVariants.small.shortEdge);
      expect(_bound(4000, 1000, ImageVariants.small), 90);
    });

    test('an unreadable source falls back to the rung short edge alone', () {
      expect(ImageVariants.edgeBound(null, ImageVariants.full),
          ImageVariants.full.shortEdge);
      expect(ImageVariants.edgeBound(null, ImageVariants.small),
          ImageVariants.small.shortEdge);
    });

    test('a degenerate size does not produce a zero or negative bound', () {
      expect(ImageVariants.edgeBound(ui.Size.zero, ImageVariants.full),
          ImageVariants.full.shortEdge);
      expect(_bound(20000, 1), greaterThanOrEqualTo(1));
    });
  });

  group('ImageVariants.bestFor', () {
    test('every real box in the app picks the cheapest rung that fills it', () {
      // Device pixels on a 3x phone.
      expect(ImageVariants.bestFor(138, 138), ImageVariants.small); // 23r avatar
      expect(ImageVariants.bestFor(204, 204), ImageVariants.small); // 34r avatar
      expect(ImageVariants.bestFor(354, 414), ImageVariants.medium); // good card
      expect(ImageVariants.bestFor(450, 300), ImageVariants.medium); // tile
      expect(ImageVariants.bestFor(296, 296), ImageVariants.medium); // 96r
      expect(ImageVariants.bestFor(1233, 1001), ImageVariants.full); // header
    });

    test('the box\'s longer edge decides, because it is the only one cover '
        'is guaranteed to have to fill', () {
      expect(ImageVariants.bestFor(10, 400), ImageVariants.medium);
      expect(ImageVariants.bestFor(400, 10), ImageVariants.medium);
    });

    test('the boundary is the rung short edge', () {
      final int edge = ImageVariants.small.shortEdge;
      expect(ImageVariants.bestFor(edge, edge), ImageVariants.small);
      expect(ImageVariants.bestFor(edge + 1, edge + 1), ImageVariants.medium);
    });

    test('a box bigger than the ladder still resolves to the largest rung', () {
      expect(ImageVariants.bestFor(4096, 4096), ImageVariants.full);
    });
  });

  group('ImageVariants.previewFor', () {
    test('steps one rung down, and stops at the bottom', () {
      expect(ImageVariants.previewFor(ImageVariants.full),
          ImageVariants.medium);
      expect(ImageVariants.previewFor(ImageVariants.medium),
          ImageVariants.small);
      expect(ImageVariants.previewFor(ImageVariants.small), isNull);
    });
  });

  group('ImageVariants.pathFor', () {
    test('inserts the rung suffix before the extension', () {
      expect(ImageVariants.pathFor('images/abc.webp', ImageVariants.medium),
          'images/abc_m.webp');
      expect(ImageVariants.pathFor('images/abc.webp', ImageVariants.small),
          'images/abc_s.webp');
    });

    test('leaves the full-size object name alone', () {
      expect(ImageVariants.pathFor('images/abc.webp', ImageVariants.full),
          'images/abc.webp');
    });

    test('handles a path with no extension', () {
      expect(ImageVariants.pathFor('images/abc', ImageVariants.small),
          'images/abc_s');
    });
  });

  group('ImageVariants.urlFor on the new store (0295)', () {
    const String base = 'https://files.mokawlon.com/public/images/';
    test('a photo signed with its sizes: the same path, the rung\'s suffix', () {
      expect(ImageVariants.urlFor('${base}t2_01a0c1.webp', ImageVariants.small), '${base}t2_01a0c1_s.webp');
      expect(ImageVariants.urlFor('${base}t2_01a0c1.webp', ImageVariants.medium), '${base}t2_01a0c1_m.webp');
      expect(ImageVariants.urlFor('${base}t2_01a0c1.jpg', ImageVariants.medium), '${base}t2_01a0c1_m.jpg');
    });

    test('declines what it cannot vouch for, and the caller keeps the full size', () {
      // Signed alone: no marker, so no siblings were promised.
      expect(ImageVariants.urlFor('${base}01a0c1.webp', ImageVariants.small), isNull);
      // Already a rung: deriving again would compound suffixes.
      expect(ImageVariants.urlFor('${base}t2_01a0c1_m.webp', ImageVariants.small), isNull);
      // Not the public images prefix: a document is never served by derivation.
      expect(ImageVariants.urlFor('https://files.mokawlon.com/verification/t2_01a0c1.pdf', ImageVariants.small), isNull);
      expect(ImageVariants.urlFor('${base}t2_01a0c1.webp', ImageVariants.full), isNull);
      expect(ImageVariants.urlFor('not a url', ImageVariants.small), isNull);
    });

    test('a query or fragment on the address is not carried to a sibling', () {
      expect(ImageVariants.urlFor('${base}t2_01a0c1.webp?v=2#x', ImageVariants.small), '${base}t2_01a0c1_s.webp');
    });
  });

  group('ImageVariants.urlFor', () {
    test('rewrites the object name and drops the token', () {
      final String? small = ImageVariants.urlFor(_url(), ImageVariants.small);
      expect(
        small,
        contains('images%2F${ImageVariants.schemeMarker}'
            '1700000000_ab12_s.webp'),
      );
      // Tokenless on purpose. A token bypasses security rules and belongs to
      // one object, so carrying the full-size object's token over to a sibling
      // would be rejected. `storage.rules` grants public read on `images/`, so
      // the request is served on its own merits instead — verified against the
      // Storage emulator, where an `images/` object serves tokenless and a
      // `verificationDocs/` one is refused.
      expect(small, endsWith('_s.webp?alt=media'));
      expect(small, isNot(contains('token=')));
    });

    test('follows the full image onto JPEG when WebP was unavailable', () {
      expect(
        ImageVariants.urlFor(_url(extension: 'jpg'), ImageVariants.medium),
        contains('_m.jpg'),
      );
    });

    test('declines for the full-size rung, which is the url passed in', () {
      expect(ImageVariants.urlFor(_url(), ImageVariants.full), isNull);
    });

    test('declines for an object uploaded before the ladder existed', () {
      // These carry a separate download token per object, so a derived URL
      // would be wrong and would cost a 403 on every row of every list.
      expect(
        ImageVariants.urlFor(_url(objectId: '1699999999_cd34'),
            ImageVariants.small),
        isNull,
      );
      // Including one written under the previous, two-rung marker.
      expect(
        ImageVariants.urlFor(
            _url(objectId: 't1_1699999999_cd34'), ImageVariants.small),
        isNull,
      );
    });

    test('declines for a url that is already a rung', () {
      final String medium =
          ImageVariants.urlFor(_url(), ImageVariants.medium)!;
      expect(ImageVariants.urlFor(medium, ImageVariants.small), isNull);
    });

    test('is not fooled by a suffix appearing outside the object id', () {
      // A bucket or token containing `_s` must not read as a rung.
      const String bucketWithSuffix =
          'https://firebasestorage.googleapis.com/v0/b/my_s.appspot.com/o/'
          'images%2F${ImageVariants.schemeMarker}1_a.webp?alt=media&token=a_s';
      expect(ImageVariants.urlFor(bucketWithSuffix, ImageVariants.small),
          'https://firebasestorage.googleapis.com/v0/b/my_s.appspot.com/o/'
          'images%2F${ImageVariants.schemeMarker}1_a_s.webp?alt=media');
    });

    test('declines for anything that is not a Storage download URL', () {
      expect(ImageVariants.urlFor('', ImageVariants.small), isNull);
      expect(ImageVariants.urlFor('not a url', ImageVariants.small), isNull);
      expect(
        ImageVariants.urlFor('https://example.com/p.jpg', ImageVariants.small),
        isNull,
      );
    });

    test('adds the media query to a URL that had none', () {
      const String bare =
          'https://firebasestorage.googleapis.com/v0/b/b/o/images%2F'
          '${ImageVariants.schemeMarker}1_a.webp';
      // `alt=media` is what asks Storage for the bytes rather than the object's
      // metadata JSON, so it has to be added even when the source URL omits it.
      expect(ImageVariants.urlFor(bare, ImageVariants.small),
          endsWith('_a_s.webp?alt=media'));
    });
  });
}
