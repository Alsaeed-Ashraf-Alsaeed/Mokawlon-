// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:io';
import 'dart:math';
import 'dart:ui' as ui;

import 'package:firebase_storage/firebase_storage.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_image_compress/flutter_image_compress.dart';

import '../../images/image_variants.dart';

/// A compressed variant produced by [Storage], plus the metadata needed to
/// store it correctly.
class _CompressedImage {
  const _CompressedImage(this.file, this.extension, this.contentType);

  final File file;
  final String extension;
  final String contentType;
}

class Storage {
  Storage({FirebaseStorage? storage}) : _injectedStorage = storage;

  final FirebaseStorage? _injectedStorage;

  /// Bound lazily, never as a field default — see the note in `UsersFirestore`.
  /// `Storage` is a field default on `UsersCubit`, so an eager binding made
  /// constructing that cubit require a live Firebase.
  FirebaseStorage get storage => _injectedStorage ?? FirebaseStorage.instance;

  static final Random _random = Random.secure();

  /// Uploads a verification document and returns its **storage path**.
  ///
  /// Two things differ from [uploadImage], both deliberate:
  ///
  /// * it writes under `verificationDocs/{phone}/`, which `storage.rules`
  ///   denies reading to every client. These are the contractor's business
  ///   identity papers, not a photo meant to be looked at;
  /// * it returns the object path, **not** a download URL. A Firebase download
  ///   URL carries a token that grants access regardless of what the rules say,
  ///   so persisting one would hand out exactly the access those rules exist to
  ///   deny. The Cloud Function reads the object by path through the Admin SDK
  ///   instead.
  ///
  /// No thumbnail: nothing ever renders this.
  Future<String> uploadVerificationDocument({
    required File file,
    required String contractorPhone,
  }) async {
    if (contractorPhone.isEmpty) {
      throw ArgumentError('A verification document needs an owner.');
    }

    final String objectId = _uniqueObjectId();
    final ui.Size? sourceSize = await _sourcePixelSize(file);

    // Compressed like any other upload — a certificate photographed on a modern
    // phone is several megabytes, and the text stays legible far below that.
    final _CompressedImage image = await _compressVariant(
          file,
          sourceSize: sourceSize,
          // Full size, and only full size: nothing renders this, so the smaller
          // rungs of the ladder would be objects nobody ever asks for.
          variant: ImageVariants.full,
          outBase: '${_pathWithoutExtension(file.absolute.path)}_$objectId',
        ) ??
        _asIs(file);

    final String objectPath =
        'verificationDocs/$contractorPhone/$objectId.${image.extension}';
    await storage.ref(objectPath).putFile(
          image.file,
          SettableMetadata(contentType: image.contentType),
        );

    return objectPath;
  }

  /// Compresses [file], uploads it plus a thumbnail, and returns the full-size
  /// download URL.
  ///
  /// [name] (the picked file's name) is ignored on purpose: uploading to
  /// `images/$name` verbatim meant two users picking `IMG_0001.jpg` overwrote
  /// each other's photos. Every object now gets a unique, generated key.
  Future<String> uploadImage(File file, String name) async {
    final String uniqueId = _uniqueObjectId();

    // GIFs go up exactly as picked. The compression ladder re-encodes to
    // WebP/JPEG, which are single-frame formats here — running a GIF through
    // it ships the first frame and silently throws the animation away, and an
    // animated banner is the whole reason anybody uploads one. No smaller
    // rungs either: the scheme marker is a promise that every rung exists and
    // animates, and a static thumbnail of an animated ad breaks it — so the
    // object is named like a pre-ladder upload and every renderer falls back
    // to the full file, which is already a supported state.
    //
    // Size-checked against the 8 MB cap `storage.rules` enforces, so an
    // oversized pick fails here with one file read instead of at the end of a
    // multi-megabyte upload the server was always going to refuse.
    if (_extensionOf(file.absolute.path) == 'gif') {
      if (await file.length() >= 8 * 1024 * 1024) {
        throw StateError('GIF exceeds the 8 MB upload limit');
      }
      final Reference ref = storage.ref('images/$uniqueId.gif');
      await ref.putFile(file, _metadata('image/gif'));
      return await ref.getDownloadURL();
    }

    final String workBase =
        '${_pathWithoutExtension(file.absolute.path)}_$uniqueId';

    // Measured once and reused: every rung needs the source's aspect ratio to
    // turn its edge budget into a bound the compressor can act on, and reading
    // the header once per rung would be three file reads for one answer.
    final ui.Size? sourceSize = await _sourcePixelSize(file);

    // Full size first, because it decides the format. WebP is preferred but
    // falls back to JPEG on inputs the platform cannot encode, and every
    // smaller rung has to follow it so the derived paths' extensions are right.
    final _CompressedImage fullSize = await _compressVariant(
          file,
          sourceSize: sourceSize,
          variant: ImageVariants.full,
          outBase: '${workBase}_${ImageVariants.full.name}',
        ) ??
        // Compression can legitimately fail (an input the platform cannot
        // decode). Uploading the original beats crashing the upload.
        _asIs(file);

    // The rest of the ladder, compressed before any upload starts so they can
    // then all go up together.
    final Map<ImageVariant, _CompressedImage> smaller =
        <ImageVariant, _CompressedImage>{};
    for (final ImageVariant variant in ImageVariants.ladder) {
      if (variant.isFullSize) continue;
      final _CompressedImage? rung = await _compressVariant(
        file,
        sourceSize: sourceSize,
        variant: variant,
        outBase: '${workBase}_${variant.name}',
        only: fullSize.extension,
      );
      if (rung != null) smaller[variant] = rung;
    }

    // The scheme marker is a promise that every smaller rung exists, so it is
    // only applied once they all do. Compression can fail outright — an input
    // the platform cannot decode falls back to uploading the original — and
    // marking that object would have every list deriving URLs that 404, one
    // failed request per row to learn what the name could have said.
    final bool ladderComplete = smaller.length == ImageVariants.ladder.length - 1;
    final String objectId =
        ladderComplete ? ImageVariants.schemeMarker + uniqueId : uniqueId;

    final String fullPath = 'images/$objectId.${fullSize.extension}';
    final Reference fullRef = storage.ref(fullPath);

    // In parallel: the smaller rungs together are a fraction of the full one's
    // bytes, so running them all at once costs the user roughly the largest
    // upload instead of their sum.
    await Future.wait(<Future<void>>[
      fullRef.putFile(fullSize.file, _metadata(fullSize.contentType)),
      if (ladderComplete)
        for (final MapEntry<ImageVariant, _CompressedImage> rung
            in smaller.entries)
          _putVariant(
            rung.value,
            path: ImageVariants.pathFor(fullPath, rung.key),
          ),
    ]);

    return await fullRef.getDownloadURL();
  }

  /// Object metadata for an uploaded rung.
  static SettableMetadata _metadata(String contentType) {
    return SettableMetadata(
      contentType: contentType,
      // Immutable content at an immutable URL: object ids are generated and
      // never reused, so a cache can hold these for as long as it likes. This
      // is what makes the CDN, and the app's own disk cache, stop re-fetching.
      cacheControl: 'public, max-age=31536000, immutable',
    );
  }

  /// Uploads one rung of the ladder, and never throws.
  ///
  /// A smaller rung that fails to upload must not fail the post it belongs to.
  /// Its absence is already a supported state — every photo uploaded before the
  /// ladder existed is in it — and the renderer answers by falling back to the
  /// next size up.
  Future<void> _putVariant(
    _CompressedImage rung, {
    required String path,
  }) async {
    try {
      await storage.ref(path).putFile(rung.file, _metadata(rung.contentType));
    } catch (e) {
      debugPrint('Storage.uploadImage: variant upload failed for $path: $e');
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
  /// [only] pins the extension so every rung matches its full-size sibling,
  /// keeping `ImageVariants.pathFor` deterministic.
  Future<_CompressedImage?> _compressVariant(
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

      final CompressFormat format =
          extension == 'webp' ? CompressFormat.webp : CompressFormat.jpeg;
      final File? result = await _compress(
        source,
        outPath: '$outBase.$extension',
        minEdge: bound,
        quality: variant.quality,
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
  static Future<ui.Size?> _sourcePixelSize(File source) async {
    ui.ImmutableBuffer? buffer;
    try {
      buffer = await ui.ImmutableBuffer.fromFilePath(source.absolute.path);
      final ui.ImageDescriptor descriptor =
          await ui.ImageDescriptor.encoded(buffer);
      final ui.Size size =
          ui.Size(descriptor.width.toDouble(), descriptor.height.toDouble());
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
