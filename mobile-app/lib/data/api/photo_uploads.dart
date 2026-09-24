// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:io';
import 'dart:math';
import 'dart:typed_data';

import '../images/image_variants.dart';
import '../images/photo_ladder.dart';
import '../web_services/users_firestore/firebase_storage.dart';
import 'api_client.dart';
import 'uploads_api.dart';

/// A photo the app has put somewhere: the address it is shown at, and — on the
/// API — the upload the write routes take as `uploadIds`. Firestore documents
/// store the address; the API's rows store the upload, and a URL from a client
/// is never accepted as a picture (0235).
class PickedPhoto {
  const PickedPhoto({required this.url, this.uploadId});

  final String url;

  /// Null in a Firebase build, and for a photo the migration carried over as an
  /// address — which an API edit has to send again.
  final String? uploadId;
}

/// Where a picked public image goes (H4c): Firebase Storage in today's build,
/// U1 → the PUTs → U2 in an API build — down the same ladder either way.
abstract class PhotoUploads {
  Future<PickedPhoto> uploadPublicImage(File file);
}

/// Today's build: `Storage.uploadImage`, unchanged, answering the address alone.
class FirebasePhotoUploads implements PhotoUploads {
  FirebasePhotoUploads(this._storage);

  final Storage _storage;

  @override
  Future<PickedPhoto> uploadPublicImage(File file) async =>
      PickedPhoto(url: await _storage.uploadImage(file, ''));
}

/// The types U1 signs for a public image (0295). Anything else is refused here,
/// by the code the route would answer, before a byte is sent.
const Set<String> kApiPhotoTypes = <String>{'image/webp', 'image/jpeg', 'image/png'};

/// U1's own ceiling on one object, asked first so an oversized photo costs a
/// file read rather than a refusal after signing.
const int kApiPhotoMaxBytes = 8 * 1024 * 1024;

/// An API build: the ladder's bytes through [UploadsApi].
class ApiPhotoUploads implements PhotoUploads {
  ApiPhotoUploads(this._uploads, {PhotoCompressor compressor = const PlatformPhotoCompressor()})
      : _compressor = compressor;

  final UploadsApi _uploads;
  final PhotoCompressor _compressor;
  static final Random _random = Random.secure();

  @override
  Future<PickedPhoto> uploadPublicImage(File file) async {
    final String tag = '${DateTime.now().microsecondsSinceEpoch}_${_random.nextInt(1 << 32).toRadixString(16)}';
    final LadderedPhoto photo = await _compressor.ladder(file, workTag: tag);
    // AN ANIMATED GIF IS NOT SIGNED — 0295 signs WebP, JPEG and PNG — so it is
    // refused by U1's own code before anything is sent. Whether the API should
    // take one (the announcement form offers them) is the owner's to decide.
    //
    // THE ORIGINAL NEVER GOES. When the platform could not re-encode the pick,
    // the ladder hands back the file untouched — with everything the camera
    // wrote into it, the coordinates included — under the type its extension
    // claims. `keepExif: false` strips that only on the path that re-encodes,
    // and the server does not read the bytes, so a public image would carry a
    // person's home. Firebase stores it rather than fail (as it always has); an
    // API build refuses it as `unsupported_type` — the platform could not read
    // the file, which is what that code says to the user. That covers the HEIC
    // case too, where Firebase would have stored it as picked.
    // (mokawlon-c8, H4c-1 F1.)
    if (photo.animated || !photo.reencoded || !kApiPhotoTypes.contains(photo.full.contentType)) {
      throw const ApiException(0, 'unsupported_type');
    }
    // The ceiling is asked of the FILE, before it is read: a 40 MB pick refused
    // here costs a stat, not a 40 MB allocation on a mid-range phone.
    if (await photo.full.file.length() > kApiPhotoMaxBytes) throw const ApiException(0, 'upload_too_large');
    final Uint8List full = await photo.full.file.readAsBytes();
    // Both smaller sizes or neither — `LadderedPhoto.smaller` is already all or
    // nothing, and U1 takes the pair or no pair.
    Uint8List? medium, small;
    if (photo.complete) {
      medium = await photo.smaller[ImageVariants.medium]!.file.readAsBytes();
      small = await photo.smaller[ImageVariants.small]!.file.readAsBytes();
    }
    final UploadedPhoto up = await _uploads.uploadPhoto(
        contentType: photo.full.contentType, full: full, medium: medium, small: small);
    return PickedPhoto(url: up.url, uploadId: up.id);
  }
}
