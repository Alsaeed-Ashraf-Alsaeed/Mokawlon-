// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/project.dart' show albumFrom;
import 'api_client.dart';
import 'photo_uploads.dart' show PickedPhoto, editPhotosToApi;
import 'secure_token_store.dart';

/// One project of the caller's own portfolio, as GET /me/portfolio answers it: hidden rows
/// included, since this is their list and not the public gallery, and each with the id B5 removes
/// it by.
class PortfolioEntry {
  const PortfolioEntry({
    required this.id,
    required this.title,
    required this.note,
    required this.imageUrl,
    this.isHidden = false,
    this.photos = const <String>[],
    this.gallery = const <PickedPhoto>[],
  });

  final String id;
  final String title;
  final String note;
  final String imageUrl;

  /// Taken off the public pages by a moderator; still the owner's to see and to remove.
  final bool isHidden;

  /// Every picture of the project in order, the cover first (PORTFOLIO-GALLERY, 0365).
  final List<String> photos;

  /// The same pictures with the upload behind each (B-list's `gallery`, GALLERY-EDIT, 0368): what
  /// «تعديل الصور» starts from and sends back — `uploadId` null is the migration's picture, which
  /// an edit keeps by its address.
  final List<PickedPhoto> gallery;

  static PortfolioEntry? fromJson(Object? row) {
    if (row is! Map || row['id'] is! String || (row['id'] as String).isEmpty) return null;
    String text(String key) => row[key] is String ? row[key] as String : '';
    return PortfolioEntry(
      id: row['id'] as String,
      title: text('title'),
      note: text('note'),
      imageUrl: text('imageUrl'),
      isHidden: row['isHidden'] == true,
      photos: albumFrom(row['photos']),
      gallery: <PickedPhoto>[
        if (row['gallery'] is List)
          for (final Object? g in row['gallery'] as List)
            if (g is Map && g['url'] is String && (g['url'] as String).isNotEmpty)
              PickedPhoto(url: g['url'] as String, uploadId: g['uploadId'] is String && (g['uploadId'] as String).isNotEmpty ? g['uploadId'] as String : null),
      ],
    );
  }
}

/// The contractor's own past work (owner, 3 Nov: the portfolio is on the API): read, added and
/// removed under the bearer. A project is one picture, an upload of the caller's own of kind
/// `public_image` (0237), never an address; the server copies the trades and the city from the
/// account, so nothing else of the contractor is sent.
/// B4's own ceiling on one project's pictures (`uploadIds` maxItems 10, and 0237's rule).
const int kMaxPortfolioPhotos = 10;

abstract class PortfolioStore {
  /// The caller's projects, in the order the server keeps them.
  Future<List<PortfolioEntry>> fetch();

  /// B4, one project from its uploaded pictures: 1 to [kMaxPortfolioPhotos], in the order picked.
  Future<void> add({required List<String> uploadIds, required String title, required String note});

  /// B5. A project already gone (404) is what was asked for, and is not an error.
  Future<void> remove(String id);

  /// B6 (GALLERY-EDIT): the project's pictures replaced by [photos] in order, the first its cover;
  /// what the list drops the server lets go in the same call. Each goes as its upload, or — the
  /// migration's picture, which has none — kept by its address. A refusal is thrown, for the
  /// editor to say.
  Future<void> setPhotos(String id, List<PickedPhoto> photos);
}

class PortfolioApi implements PortfolioStore {
  PortfolioApi(this._client);

  factory PortfolioApi.fromEnvironment() => PortfolioApi(ApiClient.fromEnvironment(tokens: SecureTokenStore()));

  final ApiClient _client;

  @override
  Future<List<PortfolioEntry>> fetch() async {
    final Map<String, dynamic> json = await _client.getJson('/me/portfolio', auth: true);
    final Object? items = json['items'];
    if (items is! List) return const <PortfolioEntry>[];
    return <PortfolioEntry>[
      for (final Object? item in items)
        if (PortfolioEntry.fromJson(item) case final PortfolioEntry entry) entry,
    ];
  }

  @override
  Future<void> add({required List<String> uploadIds, required String title, required String note}) async {
    await _client.postJson('/me/portfolio', <String, dynamic>{
      'uploadIds': uploadIds,
      'title': title,
      'note': note,
    }, auth: true);
  }

  @override
  Future<void> setPhotos(String id, List<PickedPhoto> photos) async {
    await _client.sendJson('PUT', '/me/portfolio/${Uri.encodeComponent(id)}/photos', <String, dynamic>{
      'photos': editPhotosToApi(<String>[for (final PickedPhoto p in photos) p.url], <String?>[for (final PickedPhoto p in photos) p.uploadId]),
    }, auth: true);
  }

  @override
  Future<void> remove(String id) async {
    try {
      await _client.delete('/me/portfolio/$id', auth: true);
    } on ApiException catch (e) {
      if (e.status != 404) rethrow;
    }
  }
}
