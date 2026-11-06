// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/project.dart' show albumFrom;
import 'api_client.dart';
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
  });

  final String id;
  final String title;
  final String note;
  final String imageUrl;

  /// Taken off the public pages by a moderator; still the owner's to see and to remove.
  final bool isHidden;

  /// Every picture of the project in order, the cover first (PORTFOLIO-GALLERY, 0365).
  final List<String> photos;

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
  Future<void> remove(String id) async {
    try {
      await _client.delete('/me/portfolio/$id', auth: true);
    } on ApiException catch (e) {
      if (e.status != 404) rethrow;
    }
  }
}
