// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../marketplace/listing_schema.dart';
import '../models/listing_model.dart';
import '../text_cut.dart';
import 'api_client.dart';
import 'queue_tabs.dart';
import 'listings_api.dart' show listingJsonFromApi;
import 'places_api.dart';
import 'queue_person.dart';
import 'secure_token_store.dart';

/// The moderators' queue of marketplace listings over the API (H10, H11),
/// behind the `elevated` guard: a sign-in not stepped up is refused 403
/// `forbidden`, reason `not_elevated`. The site's half is `ListingQueueApi`
/// (webapp/src/lib/models/listingQueueApi.ts).
class ListingQueueApi {
  ListingQueueApi(this._client, this._places);

  factory ListingQueueApi.fromEnvironment() =>
      ListingQueueApi(ApiClient.fromEnvironment(tokens: SecureTokenStore()), PlacesApi.shared());

  final ApiClient _client;
  final PlacesApi _places;

  /// H10 is unpaged (0327): the oldest fifty waiting, the site's page. A full
  /// page says there may be more.
  static const int pageSize = 50;

  /// H11's note: its route's cap, in CODE POINTS (`note` maxLength 300, Ajv, which counts code points): the box that writes it ([CodePointLimit] in the refusal dialog) and [decide]'s cut count
  /// in the same unit.
  static const int noteMax = 300;

  /// H10: the listings waiting, oldest first, each as the card draws it — the
  /// city by the catalogue's name, the seller by the name H10 gives. H10 sends
  /// no phone of the seller's, and none is stamped, so no page takes the
  /// moderator for the seller.
  Future<List<Listing>> pending() async {
    final PlaceNames names = await _places.catalogue();
    final Map<String, dynamic> json = await _client.getJson('/admin/listings',
        query: <String, String>{'status': 'pending', 'limit': '$pageSize'}, auth: true);
    return <Listing>[
      for (final Object? item in json['items'] is List ? json['items'] as List : const <dynamic>[])
        if (item is Map) _fromQueue(Map<String, dynamic>.from(item), names),
    ];
  }

  /// G5: one tab, by status. «قيد المراجعة» is [pending]'s read with a null cursor; the others are
  /// the history, newest changed first, [pageSize] a page, [cursor] the previous page's.
  Future<QueuePage<Listing>> byTab(QueueTab tab, {String? cursor}) async {
    final PlaceNames names = await _places.catalogue();
    final Map<String, dynamic> json =
        await _client.getJson('/admin/listings', query: queueQuery(tab, pageSize, cursor: cursor), auth: true);
    return queuePageFrom<Listing>(json, (Map<String, dynamic> m) => _fromQueue(m, names));
  }

  /// One queue row as the page draws it. The row's `specs` (what the seller answered, through the server's page filter) reach [Listing.specs] through [listingJsonFromApi], so the review
  /// page opened from the row draws every answer the page will publish on approval: a moderator who is not the owner reads a pending good through no other door (the public page and
  /// «عروضي» both answer 404 for it). A server that sends none (an older one) leaves them empty.
  static Listing _fromQueue(Map<String, dynamic> a, PlaceNames names) {
    final Map<String, dynamic> doc = listingJsonFromApi(<String, dynamic>{...a, 'images': a['photos']}, names)
      ..['status'] = a['status'] ?? 'pending'
      ..['isActive'] = true
      ..['reviewNote'] = a['reviewNote'] ?? ''
      ..['ownerName'] = a['sellerName'] is String ? a['sellerName'] as String : ''
      // The seller's «نفاذ», as the property queue reads its publisher's (`checks.nafathVerified`): a flag, never a number. A server that sends none
      // (an older one) leaves it null, and the card says nothing rather than «✗ نفاذ».
      ..['nafathVerified'] = a['sellerNafathVerified'] is bool ? a['sellerNafathVerified'] : null
      // The seller's platform badge (item 50), the row's own word for the page a moderator opens on a good still waiting; an older server sends none: no badge.
      ..['publisherVerified'] = a['publisherVerified'] == true;
    return withQueuePerson(Listing.fromJson(doc, id: '${a['id']}'), a, 'seller');
  }

  /// H11: an approval for its run, which H11 counts from the decision; a
  /// refusal with the note the seller reads — trimmed, cut between characters
  /// to at most [noteMax] CODE POINTS (the route's unit; the cut had counted
  /// UTF-16 units, so a note of 151 to 300 emoji went out as 150), none when empty. Refused by name: 404
  /// `not_found` (no longer there to decide), 403 `forbidden` (no longer
  /// stepped up), 409 `conflict` reason `state_changed` (the row moved since the screen drew it: Q3,
  /// nothing was saved).
  ///
  /// [seen] is the status the screen DREW, as the wire says it (`listing.status.name`): the server refuses
  /// the press when the row is no longer in it. Required, with no default: a caller that forgot it would
  /// compile and overwrite a colleague's decision.
  Future<void> decide(String id,
      {required bool approve, required String seen, int runDays = kListingDurationDays, String note = ''}) async {
    final String cut = cutTextToCodePoints(note.trim(), noteMax);
    await _client.postJson(
        '/admin/listings/${Uri.encodeComponent(id)}/decision',
        approve
            ? <String, dynamic>{'status': 'approved', 'runDays': runDays, 'seenStatus': seen}
            : <String, dynamic>{'status': 'rejected', 'note': cut.isEmpty ? null : cut, 'seenStatus': seen},
        auth: true);
  }
}
