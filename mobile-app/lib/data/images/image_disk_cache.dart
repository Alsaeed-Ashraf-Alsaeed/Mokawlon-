// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter_cache_manager/flutter_cache_manager.dart';

/// The on-disk store behind every remote image in the app.
///
/// Before this existed the app used a bare `NetworkImage`, whose only cache is
/// Flutter's in-memory `ImageCache`. That is emptied on every cold start and
/// trimmed under memory pressure, so scrolling the marketplace twice in one
/// session — or opening the app the next morning — re-downloaded every photo
/// from Firebase Storage. On a project whose billing was closed and whose
/// bucket already answered 402, repeat egress was the single most expensive
/// thing the client could do.
class ImageDiskCache {
  const ImageDiskCache._();

  static const String _key = 'mokawlonImages';

  /// Kept long on purpose.
  ///
  /// Uploads are addressed by a generated, never-reused object id, so the bytes
  /// behind a given URL cannot change — there is no such thing as a stale
  /// entry here, only an evicted one. The period exists to reclaim space from
  /// photos whose listing was deleted, not to re-check content.
  static const Duration _stalePeriod = Duration(days: 90);

  /// Roughly a full marketplace plus the profiles around it. Thumbnails run
  /// ~30 KB and full-size photos ~250 KB, so the realistic ceiling is well
  /// under 100 MB even when every slot holds a full-size image.
  static const int _maxObjects = 800;

  static final CacheManager instance = CacheManager(
    Config(
      _key,
      stalePeriod: _stalePeriod,
      maxNrOfCacheObjects: _maxObjects,
    ),
  );
}
