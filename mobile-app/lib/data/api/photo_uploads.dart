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
  const PickedPhoto({required this.url, this.uploadId, this.preview});

  /// A photo the store already holds by address alone: a model's list, or a
  /// draft written before the upload was kept (H4c-2).
  const PickedPhoto.fromUrl(String url) : this(url: url);

  final String url;

  /// Null in a Firebase build, and for a photo the migration carried over as an
  /// address — which an API edit keeps by that address, as `{keep: url}` (H4i).
  final String? uploadId;

  /// The picked file on this phone, for a photo that has NO address anyone can
  /// fetch: a private upload (a milestone's evidence, E-3b) is served only where
  /// it was signed, so the picker draws the local file instead. Null for every
  /// photo with a [url].
  final String? preview;

  /// A model's addresses, as photos with no upload behind them.
  static List<PickedPhoto> fromUrls(Iterable<String>? urls) =>
      <PickedPhoto>[for (final String u in urls ?? const <String>[]) PickedPhoto(url: u)];

  /// A listing's addresses beside the uploads behind them, by position (H4d-2):
  /// null where the migration carried an address alone, and everywhere when a
  /// Firestore listing carries no uploads at all.
  static List<PickedPhoto> paired(Iterable<String>? urls, List<String?>? uploadIds) {
    final List<String> list = <String>[...?urls];
    return <PickedPhoto>[
      for (int i = 0; i < list.length; i++)
        PickedPhoto(url: list[i], uploadId: uploadIds != null && i < uploadIds.length ? uploadIds[i] : null),
    ];
  }

  /// A gallery as an owner read answers it (H4g-2): `{uploadId, url}` per
  /// photograph since H4a, the bare address before it — a build meeting an
  /// older server still reads. Anything that is not a photo is dropped.
  static List<PickedPhoto> fromView(Object? raw) => raw is List
      ? <PickedPhoto>[
          for (final Object? p in raw)
            if (p is String && p.isNotEmpty)
              PickedPhoto(url: p)
            else if (p is Map && p['url'] is String && (p['url'] as String).isNotEmpty)
              PickedPhoto(
                url: p['url'] as String,
                uploadId: p['uploadId'] is String && (p['uploadId'] as String).isNotEmpty
                    ? p['uploadId'] as String
                    : null,
              ),
        ]
      : const <PickedPhoto>[];

  /// The form a draft keeps (H4c-2): the bare address when there is no upload —
  /// so a Firebase build's drafts are byte for byte what they were, and a draft
  /// written today reads back on a build that knows only strings — and a map
  /// when there is one, because the id is the whole point of keeping it.
  Object toDraft() => uploadId == null ? url : <String, String>{'url': url, 'uploadId': uploadId!};

  /// One draft entry, either shape; `null` for anything that is not a photo.
  static PickedPhoto? fromDraft(Object? raw) {
    if (raw is String) return raw.trim().isEmpty ? null : PickedPhoto(url: raw);
    if (raw is Map) {
      final Object? url = raw['url'];
      final Object? id = raw['uploadId'];
      if (url is String && url.trim().isNotEmpty) {
        return PickedPhoto(url: url, uploadId: id is String && id.isNotEmpty ? id : null);
      }
    }
    return null;
  }

  /// A draft's list, either shape per entry, cut to [max] — the ceiling the
  /// form would have refused past, restated here because a draft is a file
  /// nothing validated on the way in.
  static List<PickedPhoto> listFromDraft(Object? raw, {required int max}) => raw is List
      ? raw.map(fromDraft).whereType<PickedPhoto>().take(max).toList()
      : <PickedPhoto>[];
}

/// Later repeats of one migrated address, dropped — the gallery an edit form is
/// built from (H4i; rev's (i)). A row the migration left holding the same
/// address twice shows it ONCE, because the server keeps an address once: a list
/// naming one keep twice is refused. So the form shows exactly what a save keeps,
/// rather than two photographs of which the save silently loses one. An entry
/// WITH an upload is never dropped — two uploads are two photographs. [seen] is
/// shared across a project's two galleries, where one address in both is a
/// repeat too (the site's copy is the one kept).
List<T> dropRepeatedAddresses<T>(Iterable<T> photos,
    {required String Function(T) url, required String? Function(T) uploadId, Set<String>? seen}) {
  final Set<String> addresses = seen ?? <String>{};
  return <T>[for (final T p in photos) if (uploadId(p) != null || addresses.add(url(p))) p];
}

/// What an API CREATE sends for a gallery: the upload behind each photograph,
/// by position — or `photo_not_uploaded` before a byte is sent, when one has
/// none: an address alone (a Firestore photo, or a draft written before uploads
/// were kept), which a create cannot keep, because a new row holds nothing yet.
/// One definition for the four boards, where there were four copies.
List<String> createUploadsToApi(List<String> urls, List<String?> uploadIds) {
  if (uploadIds.length != urls.length) throw const ApiException(0, 'photo_not_uploaded');
  final List<String> ids = <String>[];
  for (final String? id in uploadIds) {
    if (id == null || id.isEmpty) throw const ApiException(0, 'photo_not_uploaded');
    ids.add(id);
  }
  return ids;
}

/// What an API EDIT sends for a gallery (H4i): each photograph in order, as its
/// upload — or, with none behind it, kept by its address. Only an edit may keep:
/// the server accepts a kept address only when the row being edited already
/// holds it with no upload, so a create keeps nothing and still refuses a photo
/// without an upload before sending (`photo_not_uploaded`). [uploadIds] runs
/// beside [urls] by position; a shorter list means no upload for the rest.
List<Map<String, String>> editPhotosToApi(List<String> urls, List<String?> uploadIds) => <Map<String, String>>[
      for (int i = 0; i < urls.length; i++)
        if (i < uploadIds.length && uploadIds[i] != null && uploadIds[i]!.isNotEmpty)
          <String, String>{'uploadId': uploadIds[i]!}
        else
          <String, String>{'keep': urls[i]},
    ];

/// What the Firestore writes and the drafts take from a list of photos.
extension PickedPhotos on List<PickedPhoto> {
  List<String> get urls => <String>[for (final PickedPhoto p in this) p.url];
  /// What an API write sends for the pictures (H4d): null where a photo has none.
  List<String?> get uploadIds => <String?>[for (final PickedPhoto p in this) p.uploadId];
  List<Object> toDraft() => <Object>[for (final PickedPhoto p in this) p.toDraft()];
}

/// Where a picked public image goes (H4c): Firebase Storage in today's build,
/// U1 → the PUTs → U2 in an API build — down the same ladder either way.
abstract class PhotoUploads {
  Future<PickedPhoto> uploadPublicImage(File file);

  /// A milestone's evidence photograph (E-3b): on the API a PRIVATE upload
  /// (`stage_evidence`), served only to the schedule's two parties, so it comes
  /// back with an upload id and no address — [PickedPhoto.preview] draws it.
  Future<PickedPhoto> uploadEvidence(File file);
}

/// Today's build: `Storage.uploadImage`, unchanged, answering the address alone.
class FirebasePhotoUploads implements PhotoUploads {
  FirebasePhotoUploads(this._storage);

  final Storage _storage;

  @override
  Future<PickedPhoto> uploadPublicImage(File file) async =>
      PickedPhoto(url: await _storage.uploadImage(file, ''));

  /// Firebase's evidence is what it has always been: a public image. The
  /// schedule reads its photographs by address, and `storage.rules` lets every
  /// read of `images/` through — the exposure `UsersCubit.uploadStagePhoto`
  /// names, left to the Firebase build as it was (mokawlon-c8, H4c-2).
  @override
  Future<PickedPhoto> uploadEvidence(File file) => uploadPublicImage(file);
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

  /// The full size alone — a private object has no smaller rungs, and a signed
  /// address is fetched whole — under the same refusals as a public image: the
  /// original never goes (an original the platform could not re-encode still
  /// carries what the camera wrote into it, the coordinates included), nor a
  /// type U1 does not sign, nor a file past its ceiling.
  @override
  Future<PickedPhoto> uploadEvidence(File file) async {
    final String id = await _private(file, _uploads.uploadEvidence);
    return PickedPhoto(url: '', uploadId: id, preview: file.path);
  }

  /// A contractor's verification document (V1): private, one size, under the
  /// evidence's refusals — the photograph of a registration is the last file whose
  /// camera coordinates should travel. Answers the upload id P1 names.
  Future<String> uploadVerificationDocument(File file) => _private(file, _uploads.uploadVerificationDocument);

  Future<String> _private(File file, Future<String> Function({required String contentType, required Uint8List bytes}) send) async {
    final String tag = '${DateTime.now().microsecondsSinceEpoch}_${_random.nextInt(1 << 32).toRadixString(16)}';
    final CompressedImage full = await _compressor.fullOnly(file, workTag: tag);
    // `fullOnly` hands back the pick itself when it could not re-encode it.
    final bool reencoded = full.file.absolute.path != file.absolute.path;
    if (!reencoded || !kApiPhotoTypes.contains(full.contentType)) throw const ApiException(0, 'unsupported_type');
    if (await full.file.length() > kApiPhotoMaxBytes) throw const ApiException(0, 'upload_too_large');
    return send(contentType: full.contentType, bytes: await full.file.readAsBytes());
  }
}
