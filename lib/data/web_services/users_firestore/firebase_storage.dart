import 'dart:io';
import 'dart:math';

import 'package:firebase_storage/firebase_storage.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_image_compress/flutter_image_compress.dart';

/// A compressed variant produced by [Storage], plus the metadata needed to
/// store it correctly.
class _CompressedImage {
  const _CompressedImage(this.file, this.extension, this.contentType);

  final File file;
  final String extension;
  final String contentType;
}

class Storage {
  FirebaseStorage storage = FirebaseStorage.instance;

  /// Longest edge of the full-size upload. Resizing by dimension is what
  /// actually drives file size; the old quality-only loop ground the quality
  /// down to 6 while still uploading a full-resolution photo.
  static const int fullMaxDimension = 1280;
  static const int fullQuality = 80;

  /// Longest edge of the list thumbnail.
  ///
  /// Generated on the client because Cloud Functions cannot be deployed while
  /// billing is closed; list screens fetching this instead of the full image is
  /// the largest bandwidth win available.
  static const int thumbnailMaxDimension = 200;
  static const int thumbnailQuality = 70;

  /// Suffix inserted before the extension to derive the thumbnail's path.
  static const String thumbnailSuffix = '_thumb';

  static final Random _random = Random.secure();

  /// Compresses [file], uploads it plus a thumbnail, and returns the full-size
  /// download URL.
  ///
  /// [name] (the picked file's name) is ignored on purpose: uploading to
  /// `images/$name` verbatim meant two users picking `IMG_0001.jpg` overwrote
  /// each other's photos. Every object now gets a unique, generated key.
  Future<String> uploadImage(File file, String name) async {
    final String objectId = _uniqueObjectId();
    final String workBase =
        '${_pathWithoutExtension(file.absolute.path)}_$objectId';

    // Full-size: resize first, then a single sensible quality pass.
    final _CompressedImage full = await _compressVariant(
          file,
          maxDimension: fullMaxDimension,
          quality: fullQuality,
          outBase: '${workBase}_full',
        ) ??
        // Compression can legitimately fail (an input the platform cannot
        // decode). Uploading the original beats crashing the upload.
        _asIs(file);

    final String fullPath = 'images/$objectId.${full.extension}';
    final Reference fullRef = storage.ref(fullPath);
    await fullRef.putFile(
      full.file,
      SettableMetadata(contentType: full.contentType),
    );

    // Thumbnail: same format, deterministic sibling path. A failure here must
    // not fail the upload — list screens fall back to the full image.
    try {
      final _CompressedImage? thumbnail = await _compressVariant(
        file,
        maxDimension: thumbnailMaxDimension,
        quality: thumbnailQuality,
        outBase: '${workBase}_thumb',
        only: full.extension,
      );
      if (thumbnail != null) {
        await storage.ref(thumbnailPathFor(fullPath)).putFile(
              thumbnail.file,
              SettableMetadata(contentType: thumbnail.contentType),
            );
      }
    } catch (e) {
      debugPrint('Storage.uploadImage: thumbnail upload failed: $e');
    }

    return await fullRef.getDownloadURL();
  }

  /// `images/abc.webp` -> `images/abc_thumb.webp`.
  ///
  /// Deterministic, so a caller holding the full-size object path can address
  /// the thumbnail without storing a second URL.
  static String thumbnailPathFor(String objectPath) {
    if (objectPath.contains(thumbnailSuffix)) return objectPath;
    final int separator = objectPath.lastIndexOf('/');
    final int dot = objectPath.lastIndexOf('.');
    if (dot <= separator || dot <= 0) return '$objectPath$thumbnailSuffix';
    return '${objectPath.substring(0, dot)}$thumbnailSuffix'
        '${objectPath.substring(dot)}';
  }

  /// Download URL of the thumbnail belonging to [originalDownloadUrl].
  ///
  /// Returns `null` when there is no thumbnail — images uploaded before this
  /// change have none — so callers should fall back to the original URL.
  /// Download URLs carry a per-object token, so the thumbnail URL cannot be
  /// derived by string surgery; this resolves it through Storage instead.
  Future<String?> thumbnailUrlFor(String originalDownloadUrl) async {
    if (originalDownloadUrl.isEmpty) return null;
    try {
      final Reference original = storage.refFromURL(originalDownloadUrl);
      return await storage
          .ref(thumbnailPathFor(original.fullPath))
          .getDownloadURL();
    } catch (_) {
      return null;
    }
  }

  static String _uniqueObjectId() {
    final String stamp = DateTime.now().microsecondsSinceEpoch.toString();
    final String salt = _random.nextInt(1 << 32).toRadixString(16);
    return '${stamp}_$salt';
  }

  /// Produces one variant, preferring WebP (~30% smaller than JPEG at the same
  /// quality, decoded natively by Flutter) and falling back to JPEG on
  /// platforms or inputs where WebP encoding is unavailable.
  ///
  /// [only] pins the extension so a thumbnail always matches its full-size
  /// sibling, keeping [thumbnailPathFor] deterministic.
  Future<_CompressedImage?> _compressVariant(
    File source, {
    required int maxDimension,
    required int quality,
    required String outBase,
    String? only,
  }) async {
    const List<List<String>> formats = <List<String>>[
      <String>['webp', 'image/webp'],
      <String>['jpg', 'image/jpeg'],
    ];

    for (final List<String> descriptor in formats) {
      final String extension = descriptor[0];
      if (only != null && only != extension) continue;

      final CompressFormat format =
          extension == 'webp' ? CompressFormat.webp : CompressFormat.jpeg;
      final File? result = await _compress(
        source,
        outPath: '$outBase.$extension',
        maxDimension: maxDimension,
        quality: quality,
        format: format,
      );
      if (result != null) {
        return _CompressedImage(result, extension, descriptor[1]);
      }
    }
    return null;
  }

  /// Single compression attempt. Never throws: HEIC and PNG inputs that the
  /// platform cannot encode to the requested format simply yield `null`.
  Future<File?> _compress(
    File source, {
    required String outPath,
    required int maxDimension,
    required int quality,
    required CompressFormat format,
  }) async {
    try {
      final XFile? result = await FlutterImageCompress.compressAndGetFile(
        source.absolute.path,
        outPath,
        // Bounds, not a forced size: the plugin preserves the aspect ratio and
        // never upscales.
        minWidth: maxDimension,
        minHeight: maxDimension,
        quality: quality,
        format: format,
        // Drops EXIF, including the GPS coordinates baked into camera photos.
        keepExif: false,
      );
      if (result == null) return null;

      final File compressed = File(result.path);
      if (!await compressed.exists()) return null;
      return compressed;
    } catch (e) {
      debugPrint('Storage: compression to $format failed: $e');
      return null;
    }
  }

  /// Wraps an uncompressed original so it can still be uploaded.
  static _CompressedImage _asIs(File file) {
    final String extension = _extensionOf(file.path);
    const Map<String, String> contentTypes = <String, String>{
      'jpg': 'image/jpeg',
      'jpeg': 'image/jpeg',
      'png': 'image/png',
      'webp': 'image/webp',
      'heic': 'image/heic',
      'heif': 'image/heif',
      'gif': 'image/gif',
    };
    return _CompressedImage(
      file,
      extension.isEmpty ? 'jpg' : extension,
      contentTypes[extension] ?? 'application/octet-stream',
    );
  }

  /// `/a/b/photo.HEIC` -> `heic`; `''` when there is no extension.
  static String _extensionOf(String filePath) {
    final int separator = filePath.lastIndexOf(RegExp(r'[/\\]'));
    final int dot = filePath.lastIndexOf('.');
    if (dot <= separator || dot <= 0 || dot == filePath.length - 1) return '';
    return filePath.substring(dot + 1).toLowerCase();
  }

  /// `/a/b/photo.HEIC` -> `/a/b/photo`; returns [filePath] unchanged when it
  /// has no extension.
  ///
  /// Replaces `filePath.lastIndexOf(RegExp(r'.jp'))`, which returned `-1` for a
  /// `.png` or `.heic` pick and made the following `substring(0, -1)` throw.
  static String _pathWithoutExtension(String filePath) {
    final int separator = filePath.lastIndexOf(RegExp(r'[/\\]'));
    final int dot = filePath.lastIndexOf('.');
    if (dot <= separator || dot <= 0) return filePath;
    return filePath.substring(0, dot);
  }
}
