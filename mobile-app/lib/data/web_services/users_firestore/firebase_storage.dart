// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:io';
import 'dart:math';

import 'package:firebase_storage/firebase_storage.dart';
import 'package:flutter/foundation.dart';

import '../../images/image_variants.dart';
import '../../images/photo_ladder.dart';

class Storage {
  Storage({FirebaseStorage? storage, PhotoCompressor compressor = const PlatformPhotoCompressor()})
      : _injectedStorage = storage,
        _compressor = compressor;

  final FirebaseStorage? _injectedStorage;

  /// The ladder, which the API's uploads share (`photo_ladder.dart`, H4c).
  final PhotoCompressor _compressor;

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

    // Compressed like any other upload — a certificate photographed on a modern
    // phone is several megabytes, and the text stays legible far below that.
    // Full size, and only full size: nothing renders this, so the smaller rungs
    // of the ladder would be objects nobody ever asks for.
    final CompressedImage image = await _compressor.fullOnly(file, workTag: objectId);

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

    // The ladder is `photo_ladder.dart`'s — shared with the API's uploads, so
    // both stores compress the same bytes the same way (H4c).
    final LadderedPhoto photo = await _compressor.ladder(file, workTag: uniqueId);

    // GIFs go up exactly as picked (the ladder does not re-encode one): no
    // smaller rungs, and the object named like a pre-ladder upload so every
    // renderer falls back to the full file, which is already a supported state.
    //
    // Size-checked against the 8 MB cap `storage.rules` enforces, so an
    // oversized pick fails here with one file read instead of at the end of a
    // multi-megabyte upload the server was always going to refuse.
    if (photo.animated) {
      if (await file.length() >= 8 * 1024 * 1024) {
        throw StateError('GIF exceeds the 8 MB upload limit');
      }
      final Reference ref = storage.ref('images/$uniqueId.gif');
      await ref.putFile(file, _metadata('image/gif'));
      return await ref.getDownloadURL();
    }

    final CompressedImage fullSize = photo.full;
    final Map<ImageVariant, CompressedImage> smaller = photo.smaller;

    // The scheme marker is a promise that every smaller rung exists, so it is
    // only applied once they all do. Compression can fail outright — an input
    // the platform cannot decode falls back to uploading the original — and
    // marking that object would have every list deriving URLs that 404, one
    // failed request per row to learn what the name could have said.
    final bool ladderComplete = photo.complete;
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
        for (final MapEntry<ImageVariant, CompressedImage> rung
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
    CompressedImage rung, {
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
}
