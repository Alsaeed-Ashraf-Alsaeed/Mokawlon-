// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart';
import 'package:flutter_image_compress/flutter_image_compress.dart';

import 'image_variants.dart';

/// A compressed variant, plus the metadata needed to store it correctly.
class CompressedImage {
  const CompressedImage(this.file, this.extension, this.contentType);

  final File file;
  final String extension;
  final String contentType;
}

/// One picked photo, taken down the ladder `image_variants.dart` defines — what
/// the API upload sends (H4c, `photo_uploads.dart`). Moved out of `Storage`
/// whole, when the Firebase upload and the API upload had to compress the same
/// bytes the same way.
class LadderedPhoto {
  const LadderedPhoto({required this.full, required this.smaller, this.animated = false, this.reencoded = true});

  /// The full size — WebP, else JPEG, else the ORIGINAL file when the platform
  /// could not re-encode it (`CompressedImage.contentType` then says what it is,
  /// and [reencoded] says that this is what happened).
  final CompressedImage full;

  /// Whether [full] was written by the ladder, or is the picked file untouched.
  /// The distinction is what the file CARRIES: re-encoding drops what the camera
  /// wrote into it (`keepExif: false` — the coordinates included), and the
  /// original keeps all of it, under the type its extension claims. The upload
  /// refuses it, because a public image is not the place for a person's home
  /// (mokawlon-c8, H4c-1 F1).
  final bool reencoded;

  /// The smaller rungs, in the full size's format. EMPTY unless every rung was
  /// made: the `t2_` marker promises siblings, and a partial set would send a
  /// list to a 404 per row.
  final Map<ImageVariant, CompressedImage> smaller;

  /// A GIF, exactly as picked: re-encoding would keep the first frame and throw
  /// the animation away, and an animated banner is why anybody picks one.
  final bool animated;

  bool get complete => smaller.length == ImageVariants.ladder.length - 1;
}

/// The compression, behind a seam: the plugin needs a platform, and a test does
/// not have one.
abstract class PhotoCompressor {
  /// The whole ladder for a photo meant to be looked at.
  Future<LadderedPhoto> ladder(File source, {required String workTag});

  /// The full size alone — a document nothing renders at a smaller size.
  Future<CompressedImage> fullOnly(File source, {required String workTag});
}

/// `flutter_image_compress`, as `Storage` has always used it.
class PlatformPhotoCompressor implements PhotoCompressor {
  const PlatformPhotoCompressor();

  @override
  Future<LadderedPhoto> ladder(File source, {required String workTag}) async {
    // GIFs go up exactly as picked. The compression ladder re-encodes to
    // WebP/JPEG, which are single-frame formats here — running a GIF through
    // it ships the first frame and silently throws the animation away. No
    // smaller rungs either: the scheme marker is a promise that every rung
    // exists and animates, and a static thumbnail of an animated ad breaks it.
    if (extensionOf(source.absolute.path) == 'gif') {
      return LadderedPhoto(
          full: asIs(source), smaller: const <ImageVariant, CompressedImage>{}, animated: true, reencoded: false);
    }

    final String workBase = '${pathWithoutExtension(source.absolute.path)}_$workTag';

    // Measured once and reused: every rung needs the source's aspect ratio to
    // turn its edge budget into a bound the compressor can act on, and reading
    // the header once per rung would be three file reads for one answer.
    final ui.Size? sourceSize = await sourcePixelSize(source);

    // Full size first, because it decides the format. WebP is preferred but
    // falls back to JPEG on inputs the platform cannot encode, and every
    // smaller rung has to follow it so the derived paths' extensions are right.
    final CompressedImage? encoded = await _compressVariant(
      source,
      sourceSize: sourceSize,
      variant: ImageVariants.full,
      outBase: '${workBase}_${ImageVariants.full.name}',
    );
    // Compression can legitimately fail (an input the platform cannot decode).
    // Uploading the original beats crashing the upload — and the result SAYS it
    // is the original, because that file still carries what the camera wrote
    // into it; see [LadderedPhoto.reencoded] for who may send it.
    final CompressedImage full = encoded ?? asIs(source);

    // The rest of the ladder, compressed before any upload starts so they can
    // then all go up together.
    final Map<ImageVariant, CompressedImage> smaller = <ImageVariant, CompressedImage>{};
    for (final ImageVariant variant in ImageVariants.ladder) {
      if (variant.isFullSize) continue;
      final CompressedImage? rung = await _compressVariant(
        source,
        sourceSize: sourceSize,
        variant: variant,
        outBase: '${workBase}_${variant.name}',
        only: full.extension,
      );
      if (rung != null) smaller[variant] = rung;
    }
    // All or nothing — see [LadderedPhoto.smaller].
    final bool complete = smaller.length == ImageVariants.ladder.length - 1;
    return LadderedPhoto(
        full: full, smaller: complete ? smaller : const <ImageVariant, CompressedImage>{}, reencoded: encoded != null);
  }

  @override
  Future<CompressedImage> fullOnly(File source, {required String workTag}) async {
    final ui.Size? sourceSize = await sourcePixelSize(source);
    return await _compressVariant(
          source,
          sourceSize: sourceSize,
          variant: ImageVariants.full,
          outBase: '${pathWithoutExtension(source.absolute.path)}_$workTag',
        ) ??
        asIs(source);
  }

  /// Produces one variant, preferring WebP (~30% smaller than JPEG at the same
  /// quality, decoded natively by Flutter) and falling back to JPEG on
  /// platforms or inputs where WebP encoding is unavailable.
  ///
  /// [only] pins the extension so every rung matches its full-size sibling,
  /// keeping `ImageVariants.pathFor` deterministic.
  Future<CompressedImage?> _compressVariant(
    File source, {
    required ui.Size? sourceSize,
    required ImageVariant variant,
    required String outBase,
    String? only,
  }) async {
    const List<List<String>> formats = <List<String>>[
      <String>['webp', 'image/webp'],
      <String>['jpg', 'image/jpeg'],
    ];

    final int bound = ImageVariants.edgeBound(sourceSize, variant);

    for (final List<String> descriptor in formats) {
      final String extension = descriptor[0];
      if (only != null && only != extension) continue;

      final CompressFormat format = extension == 'webp' ? CompressFormat.webp : CompressFormat.jpeg;
      final File? result = await _compress(
        source,
        outPath: '$outBase.$extension',
        minEdge: bound,
        quality: variant.quality,
        format: format,
      );
      if (result != null) {
        return CompressedImage(result, extension, descriptor[1]);
      }
    }
    return null;
  }

  /// Single compression attempt. Never throws: HEIC and PNG inputs that the
  /// platform cannot encode to the requested format simply yield `null`.
  Future<File?> _compress(
    File source, {
    required String outPath,
    required int minEdge,
    required int quality,
    required CompressFormat format,
  }) async {
    try {
      final XFile? result = await FlutterImageCompress.compressAndGetFile(
        source.absolute.path,
        outPath,
        // Bounds, not a forced size: the plugin preserves the aspect ratio and
        // never upscales. See `ImageVariants.edgeBound` for why both axes get
        // the same number.
        minWidth: minEdge,
        minHeight: minEdge,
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

  /// Pixel dimensions of [source], or `null` when the platform cannot read its
  /// header.
  ///
  /// Reads the header only — `ImageDescriptor` reports the size off the encoded
  /// bytes without ever decoding a pixel, so this costs a file read rather than
  /// the ~50 MB bitmap a full decode of a 12 MP photo would allocate.
  static Future<ui.Size?> sourcePixelSize(File source) async {
    ui.ImmutableBuffer? buffer;
    try {
      buffer = await ui.ImmutableBuffer.fromFilePath(source.absolute.path);
      final ui.ImageDescriptor descriptor = await ui.ImageDescriptor.encoded(buffer);
      final ui.Size size = ui.Size(descriptor.width.toDouble(), descriptor.height.toDouble());
      descriptor.dispose();
      return size.isEmpty ? null : size;
    } catch (e) {
      // A HEIC on an Android build whose Skia has no HEIF decoder lands here.
      // The caller falls back to a short-edge-only bound, which is the old
      // behaviour — worse, not broken.
      debugPrint('Storage: could not read source dimensions: $e');
      return null;
    } finally {
      buffer?.dispose();
    }
  }

  /// Wraps an uncompressed original so it can still be uploaded.
  static CompressedImage asIs(File file) {
    final String extension = extensionOf(file.path);
    const Map<String, String> contentTypes = <String, String>{
      'jpg': 'image/jpeg',
      'jpeg': 'image/jpeg',
      'png': 'image/png',
      'webp': 'image/webp',
      'heic': 'image/heic',
      'heif': 'image/heif',
      'gif': 'image/gif',
    };
    return CompressedImage(
      file,
      extension.isEmpty ? 'jpg' : extension,
      contentTypes[extension] ?? 'application/octet-stream',
    );
  }

  /// `/a/b/photo.HEIC` -> `heic`; `''` when there is no extension.
  static String extensionOf(String filePath) {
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
  static String pathWithoutExtension(String filePath) {
    final int separator = filePath.lastIndexOf(RegExp(r'[/\\]'));
    final int dot = filePath.lastIndexOf('.');
    if (dot <= separator || dot <= 0) return filePath;
    return filePath.substring(0, dot);
  }
}

/// A picked image re-encoded as JPEG with everything the camera wrote into it
/// dropped (`keepExif: false` — the GPS coordinates included), turned upright
/// first (the plugin applies the orientation the metadata carried), and scaled down
/// only when both sides exceed 2000 pixels (the picker already bounds the width at 2000). `null` when
/// the platform could not re-encode it: the caller refuses the file then,
/// because the original still carries the coordinates.
///
/// For the uploads that do not go through [PhotoCompressor.ladder] — a
/// complaint's attachment, which `ImagePicker` hands over with its metadata
/// copied in on both platforms (`image_picker_android`'s `ExifDataCopier`
/// copies the GPS tags; the iOS plugin copies the original metadata). The
/// privacy policy's «يزيل التطبيق بيانات EXIF … ويرفض رفع أي صورة لا يستطيع
/// إزالتها منها» is true only while every upload path does this (privacy lane,
/// Opus review of 7 Dec 2026, finding 3).
Future<Uint8List?> imageWithoutMetadata(Uint8List bytes) async {
  try {
    final Uint8List out = await FlutterImageCompress.compressWithList(
      bytes,
      minWidth: 2000,
      minHeight: 2000,
      quality: 85,
      format: CompressFormat.jpeg,
      keepExif: false,
    );
    return out.isEmpty ? null : out;
  } catch (e) {
    debugPrint('Storage: re-encoding an attachment failed: $e');
    return null;
  }
}
