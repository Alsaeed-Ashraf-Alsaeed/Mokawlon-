import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/styles/my_style.dart';

/// A network image that
///  * decodes at (roughly) the size it is displayed at instead of at full
///    upload resolution - big memory / bandwidth win on the carousels,
///  * always has a graceful fallback instead of the broken image glyph,
///  * shows a light placeholder while loading.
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
  });

  final String url;
  final double width;
  final double height;
  final BoxFit fit;
  final String? fallbackAsset;
  final IconData? fallbackIcon;
  final Color? backgroundColor;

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
        size: (width < height ? width : height) * 0.3,
        color: MyStyles.c2.withValues(alpha: 0.6),
      ),
    );
  }

  Widget _loading() {
    return Container(
      width: width,
      height: height,
      color: backgroundColor ?? MyStyles.c1,
      alignment: Alignment.center,
      child: SizedBox(
        width: 18.r,
        height: 18.r,
        child: CircularProgressIndicator(
          strokeWidth: 2,
          color: MyStyles.c2,
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (url.isEmpty) return _fallback();

    final double ratio = MediaQuery.devicePixelRatioOf(context);
    final int cacheWidth = (width * ratio).round().clamp(1, 4096);
    final int cacheHeight = (height * ratio).round().clamp(1, 4096);

    return Image(
      image: ResizeImage(
        NetworkImage(url),
        width: cacheWidth,
        height: cacheHeight,
        policy: ResizeImagePolicy.fit,
        allowUpscaling: false,
      ),
      width: width,
      height: height,
      fit: fit,
      errorBuilder: (context, error, stackTrace) => _fallback(),
      loadingBuilder: (context, child, progress) =>
          progress == null ? child : _loading(),
    );
  }
}

/// Circular variant used for the profile / customer avatars.
class RemoteAvatar extends StatelessWidget {
  const RemoteAvatar({
    super.key,
    required this.url,
    required this.radius,
    this.fallbackAsset,
    this.backgroundColor,
  });

  final String url;
  final double radius;
  final String? fallbackAsset;
  final Color? backgroundColor;

  @override
  Widget build(BuildContext context) {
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
          backgroundColor: backgroundColor,
        ),
      ),
    );
  }
}
