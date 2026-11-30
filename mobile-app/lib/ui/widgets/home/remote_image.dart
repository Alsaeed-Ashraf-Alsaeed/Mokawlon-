// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:real_state/data/api/signed_reads.dart';
import 'package:real_state/data/images/image_disk_cache.dart';
import 'package:real_state/data/images/private_image.dart';
import 'package:real_state/data/images/image_variants.dart';
import 'package:real_state/styles/motion.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:real_state/ui/widgets/home/animations.dart';

/// A network image that
///  * fetches the *thumbnail* variant when the box is small enough to be filled
///    from one, so a list row costs ~30 KB instead of ~250 KB,
///  * survives a cold start: bytes are cached on disk, not just in memory,
///  * decodes at the size it is painted at rather than at upload resolution,
///  * opens a full-size photo over the thumbnail the list already cached, so a
///    detail page shows the picture immediately and sharpens into place,
///  * always has a graceful fallback instead of the broken image glyph.
/// Whether [source] carries its own expiring signature — a store address signed
/// with SigV4 (`X-Amz-Signature`, as the API's `getSignedUrl` makes for E5's
/// private photographs): an address that works for minutes and is never the
/// same twice, so nothing worth keeping on disk.
bool isSignedAddress(String source) =>
    Uri.tryParse(source)?.queryParameters.containsKey('X-Amz-Signature') ?? false;

class RemoteImage extends StatelessWidget {
  const RemoteImage({
    super.key,
    required this.url,
    required this.width,
    required this.height,
    this.fit = BoxFit.cover,
    this.fallbackAsset,
    this.fallbackIcon,
    this.backgroundColor,
    this.reads,
    this.fallbackIconScale = 0.3,
  });

  final String url;
  final double width;
  final double height;
  final BoxFit fit;
  final String? fallbackAsset;
  final IconData? fallbackIcon;
  final Color? backgroundColor;

  /// How much of the box's short side the fallback icon takes: a small mark in a photograph's place, where the box is the
  /// picture's frame; [RemoteAvatar] asks for more, where the person is the whole picture.
  final double fallbackIconScale;

  /// How a private photograph's API address is turned into a picture (E-3a), the app's own when
  /// none is handed in. Asked about nothing else.
  final SignedReads? reads;

  Widget _fallback() {
    if (fallbackAsset != null) {
      return Image.asset(
        fallbackAsset!,
        width: width,
        height: height,
        fit: fit,
      );
    }
    return Container(
      width: width,
      height: height,
      color: backgroundColor ?? MyStyles.c1,
      alignment: Alignment.center,
      child: Icon(
        fallbackIcon ?? Icons.image_not_supported_outlined,
        size: (width < height ? width : height) * fallbackIconScale,
        color: MyStyles.c2.withValues(alpha: 0.6),
      ),
    );
  }

  /// A shimmering block, not a spinner.
  ///
  /// A carousel of eight spinners reads as eight separate things going wrong;
  /// a block the same shape as the image that is about to land reads as the
  /// content arriving, and keeps the layout from jumping when it does.
  Widget _loading() {
    return SkeletonBox(
      width: width,
      height: height,
      radius: 0,
    );
  }

  @override
  Widget build(BuildContext context) {
    if (url.isEmpty) return _fallback();

    // A non-finite box would throw in `.round()` below, and has before: a
    // `width: double.infinity` on the good header once took the whole page down
    // with "Unsupported operation: Infinity or NaN". There is no sensible
    // decode budget for an unbounded box, so ask for the largest rung and let
    // the paint size it.
    if (!width.isFinite || !height.isFinite) {
      return _variant(url, onError: (_) => _fallback());
    }

    final double ratio = MediaQuery.devicePixelRatioOf(context);
    final int boxWidth = (width * ratio).round().clamp(1, 4096);
    final int boxHeight = (height * ratio).round().clamp(1, 4096);

    // The smallest rung that can fill this box. An avatar asks for ~8 KB, a
    // marketplace card ~30 KB, and only a full-bleed header pays for the
    // full-size photo — where before every one of them pulled the full size and
    // threw nine tenths of it away.
    final ImageVariant wanted = ImageVariants.bestFor(boxWidth, boxHeight);
    final String? wantedUrl = ImageVariants.urlFor(url, wanted);

    if (wantedUrl == null) {
      // Either the box needs the full size, or this is a pre-ladder upload
      // whose smaller rungs cannot be addressed. Both mean: fetch `url`.
      return _fullSizeWithPreview(boxWidth, boxHeight);
    }

    // If the wanted rung turns out to be missing, step up the ladder rather
    // than straight to the fallback icon — a larger rung is a worse deal, not a
    // broken image.
    return _variant(
      wantedUrl,
      boxWidth: boxWidth,
      boxHeight: boxHeight,
      onError: (_) => _fullSizeWithPreview(boxWidth, boxHeight),
    );
  }

  /// The full-size photo, with the rung below it painted underneath.
  ///
  /// Whatever list led the user here has already pulled that smaller rung onto
  /// disk, so it lands on the first frame and the full-size photo resolves over
  /// it. The alternative — a skeleton until the full download arrives — is the
  /// same wait, spent looking at nothing.
  Widget _fullSizeWithPreview(int boxWidth, int boxHeight) {
    final ImageVariant? preview = ImageVariants.previewFor(ImageVariants.full);
    final String? previewUrl =
        preview == null ? null : ImageVariants.urlFor(url, preview);

    final Widget fullSize = _variant(
      url,
      boxWidth: boxWidth,
      boxHeight: boxHeight,
      // With a preview underneath, a failed full-size fetch must leave the
      // preview showing. Painting the fallback icon over a picture that loaded
      // perfectly well would be the widget breaking its own display.
      onError: (_) =>
          previewUrl == null ? _fallback() : const SizedBox.shrink(),
      // Fading a skeleton in over a picture already on screen is a downgrade,
      // not a placeholder.
      showPlaceholder: previewUrl == null,
    );
    if (previewUrl == null) return fullSize;

    return Stack(
      fit: StackFit.passthrough,
      children: <Widget>[
        _variant(
          previewUrl,
          boxWidth: boxWidth,
          boxHeight: boxHeight,
          // Decoded at its own small native size, not the box's, because
          // `allowUpscaling` is false — so this layer costs a 480px bitmap and
          // is stretched by the paint, which is exactly the blurry preview
          // wanted. If it is not cached yet, ~30 KB alongside the full-size
          // fetch buys the picture appearing sooner. If it FAILS, the stock picture, never a skeleton: the layer
          // above says nothing when its own load fails, so a skeleton here would shimmer for ever with nothing
          // ever drawn in its place (offrw's small batch, A-IMG R-1). While it loads, its frame placeholder is
          // still the skeleton.
          onError: (_) => _fallback(),
        ),
        fullSize,
      ],
    );
  }

  /// [bytes] decoded at the size it will be painted at, rather than at upload
  /// resolution.
  ///
  /// `ResizeImagePolicy.fit` is `BoxFit.contain`: it decodes the largest image
  /// that fits *inside* the box. Handing that to a `BoxFit.cover` paint is a
  /// contradiction — cover has to fill the box, so it takes the contained
  /// bitmap and scales it back up, and the photo's real detail is thrown away
  /// before it is ever drawn. On a 118x138 marketplace card at 3x that came to
  /// decoding a landscape photo at 363x272 and then stretching it to 363x426:
  /// a 57% blow-up, which is why the list read as blurry no matter how good the
  /// upload was.
  ///
  /// Constraining a single axis avoids it. With one dimension set, the decode
  /// keeps the source's aspect ratio and lands that axis exactly on the budget,
  /// letting the other axis overshoot the box — which is precisely what cover
  /// then crops away.
  ///
  /// Which axis to pin depends on the fit:
  ///  * `fitWidth` / `fitHeight` name theirs outright.
  ///  * `cover` cannot know the source's shape at build time, so it pins the
  ///    box's *longer* axis. That is the one cover has to stretch furthest to
  ///    fill, so bounding it leaves the least room for an upscale to survive.
  ///  * every other fit is contain-shaped, and matches the policy already.
  ImageProvider<Object> _decodedAt(
    ImageProvider<Object> bytes,
    int boxWidth,
    int boxHeight,
  ) {
    final bool pinsOneAxis = fit == BoxFit.cover ||
        fit == BoxFit.fitWidth ||
        fit == BoxFit.fitHeight;
    final bool bindWidth = !pinsOneAxis ||
        fit == BoxFit.fitWidth ||
        (fit == BoxFit.cover && boxWidth >= boxHeight);
    final bool bindHeight = !pinsOneAxis || !bindWidth;

    return ResizeImage(
      bytes,
      width: bindWidth ? boxWidth : null,
      height: bindHeight ? boxHeight : null,
      policy: ResizeImagePolicy.fit,
      allowUpscaling: false,
    );
  }

  /// One image at one URL.
  ///
  /// [onError] is what to show when this URL cannot be loaded, which is how the
  /// thumbnail-then-full-size fallback chain is built.
  Widget _variant(
    String source, {
    int? boxWidth,
    int? boxHeight,
    required Widget Function(BuildContext) onError,
    bool showPlaceholder = true,
  }) {
    // A private photograph is drawn from the API's own address and signed only
    // when it loads, in memory, under the account and that address (finder,
    // E-3a fix LOW A): `PrivateImage`. A signed store address that reaches here
    // some other way lapses in minutes and is new on every signing, so it is
    // never kept on disk (E-3a LOW 3). The disk cache keys by URL, so each
    // signing of one object would be a fresh 90-day entry that nothing asks for
    // again, and a private picture would outlive the session that could open it.
    final ImageProvider<Object> bytes;
    if (SignedReads.isPrivate(source)) {
      bytes = PrivateImage(source, reads: reads ?? SignedReads.shared);
    } else if (isSignedAddress(source)) {
      bytes = NetworkImage(source);
    } else {
      bytes = CachedNetworkImageProvider(source, cacheManager: ImageDiskCache.instance);
    }

    return Image(
      image: boxWidth == null || boxHeight == null
          ? bytes
          : _decodedAt(bytes, boxWidth, boxHeight),
      width: width,
      height: height,
      fit: fit,
      errorBuilder: (BuildContext context, Object error, StackTrace? stack) =>
          onError(context),
      // Cross-fades the decoded image over the placeholder rather than
      // snapping it in. `frameBuilder` also covers the cache hit that
      // `loadingBuilder` never reports: when the image is already decoded it is
      // handed over synchronously, and fading in from nothing there would make
      // a cached carousel flicker on every rebuild — hence the
      // `wasSynchronouslyLoaded` short-circuit.
      frameBuilder: (
        BuildContext context,
        Widget child,
        int? frame,
        bool wasSynchronouslyLoaded,
      ) {
        if (wasSynchronouslyLoaded || reduceMotion(context)) return child;
        return AnimatedSwitcher(
          duration: AppMotion.medium,
          switchInCurve: AppMotion.enter,
          child: frame == null
              ? SizedBox(
                  key: const ValueKey<String>('placeholder'),
                  width: width,
                  height: height,
                  child: showPlaceholder ? _loading() : null,
                )
              : KeyedSubtree(
                  key: const ValueKey<String>('image'),
                  child: child,
                ),
        );
      },
      loadingBuilder: (
        BuildContext context,
        Widget child,
        ImageChunkEvent? progress,
      ) {
        if (progress == null) return child;
        return showPlaceholder ? _loading() : const SizedBox.shrink();
      },
    );
  }
}

/// The picture of a person who has none of their own, by who they are here (the path walk, 22 Nov 2026, item 13: «Mikael 2's photo
/// differs between the two phones»). He had no photo at all; his own «حسابي» drew the contractor's picture and the customer's
/// offers drew the CUSTOMER's, a man in a white thobe, which read as a different, older photo of him. One picture per role, the
/// welcome screen's two: the worker with the plans for a contractor, the man in the thobe for a customer. Every avatar that knows
/// the person's role draws it through here, so the same person is the same picture on every page and every phone.
const String kContractorPictureAsset = 'assets/images/const.png';
const String kCustomerPictureAsset = 'assets/images/owner1.png';

/// [kContractorPictureAsset] or [kCustomerPictureAsset].
String personPictureAsset({required bool contractor}) => contractor ? kContractorPictureAsset : kCustomerPictureAsset;

/// How much of an avatar's circle the person drawn for someone with no picture takes. At the photograph's 0.3 the glyph
/// (which carries its own margin) was about a fifth of the circle, too small to read as a person (mokawlon-25's crop of
/// the «المعلن» row, 12 Nov 2026); every avatar without a picture draws it.
const double kAvatarFallbackScale = 0.62;

/// Circular variant used for the profile / customer avatars.
class RemoteAvatar extends StatelessWidget {
  const RemoteAvatar({
    super.key,
    required this.url,
    required this.radius,
    this.fallbackAsset,
    this.backgroundColor,
    this.fallbackLetter = '',
  });

  final String url;
  final double radius;
  final String? fallbackAsset;
  final Color? backgroundColor;

  /// Drawn, in the accent on [backgroundColor], where there is no [url] at all: the first letter of the person's name
  /// reads as that person, where the stock picture reads as nobody (the project card's poster, 15 Nov 2026).
  final String fallbackLetter;

  @override
  Widget build(BuildContext context) {
    if (url.trim().isEmpty && fallbackLetter.isNotEmpty) {
      return CircleAvatar(
        radius: radius,
        backgroundColor: backgroundColor ?? MyStyles.c1,
        child: Text(
          fallbackLetter,
          textScaler: TextScaler.noScaling,
          style: TextStyle(fontSize: radius * 0.95, fontWeight: FontWeight.w800, color: MyStyles.c2, height: 1.1),
        ),
      );
    }
    return CircleAvatar(
      radius: radius,
      backgroundColor: backgroundColor ?? MyStyles.c2,
      child: ClipOval(
        child: RemoteImage(
          url: url,
          width: radius * 2,
          height: radius * 2,
          fallbackAsset: fallbackAsset,
          fallbackIcon: Icons.person,
          fallbackIconScale: kAvatarFallbackScale,
          backgroundColor: backgroundColor,
        ),
      ),
    );
  }
}
