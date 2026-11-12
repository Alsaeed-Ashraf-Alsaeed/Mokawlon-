// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A PERSON'S PUBLIC PROFILE over the API (S-C1; owner, 12 Nov 2026: «I want that the same rating to appear to the users main profile
// so other users can see it»; owner item 14, 10 Nov: an avatar opens a full profile WITHOUT CONTACTS, reached THROUGH a thing, never
// by an account id). A profile is read through the thing it was reached from, and its ratings through the same door:
//   GET /profiles/by-{property|listing|request|review|thread}/:id     a PublicProfile (by-thread: signed in only, the OTHER party)
//   GET /profiles/by-contractor/:slug
//   GET /profiles/<door>/<key>/ratings?kind=&cursor=                 /me/ratings' body exactly, so one parser reads both pages
// Every miss (a paused ad, a stranger's thread, a blocked pair, a removed rating, a deleted or suspended person) is ONE 404, and the
// page says one line for all of them. The body holds no id, phone or contact of anybody, so this file has nothing to drop.
import 'api_client.dart';
import 'my_ratings_api.dart';
import 'secure_token_store.dart';

/// The thing a profile is reached through. by-review opens the RATER of that rating (the avatar on a rating row).
enum ProfileDoor { property, listing, request, review, thread, contractor }

extension ProfileDoorWire on ProfileDoor {
  /// The route's segment: `by-property`, ..., `by-contractor`.
  String get segment => 'by-$name';

  /// A thread's other party is answered only to a party of it, so that door is signed; the others are public reads, signed when
  /// there is an account (the server varies on it).
  bool get signed => this == ProfileDoor.thread;
}

/// What anybody may see of a person: no id, no phone, no contact. [ratings] is the same card as the account's own (GET /me).
class PublicProfile {
  const PublicProfile({
    required this.name,
    required this.imageUrl,
    required this.isContractor,
    required this.city,
    required this.joinedAt,
    required this.verified,
    required this.nafathVerified,
    required this.contractorSlug,
    required this.ratings,
  });

  final String name;
  final String? imageUrl;
  final bool isContractor;

  /// The account's city NAME, or null when it has none.
  final String? city;

  /// The day the account was made, `YYYY-MM-DD` in Riyadh, as the server writes it.
  final String joinedAt;
  final bool verified;
  final bool nafathVerified;

  /// Set only for a contractor: the key of the contractor's own public page.
  final String? contractorSlug;
  final RatingsSummary ratings;

  /// Null for a body this build cannot read (a missing name or day, or a kind it does not know): the page says it is not available
  /// rather than drawing half a person.
  static PublicProfile? tryParse(Object? json) {
    if (json is! Map) return null;
    final Object? name = json['name'], kind = json['kind'], joined = json['joinedAt'];
    if (name is! String || name.trim().isEmpty || joined is! String || (kind != 'customer' && kind != 'contractor')) return null;
    String? text(Object? v) => v is String && v.trim().isNotEmpty ? v : null;
    return PublicProfile(
      name: name,
      imageUrl: text(json['imageUrl']),
      isContractor: kind == 'contractor',
      city: text(json['city']),
      joinedAt: joined,
      verified: json['verified'] == true,
      nafathVerified: json['nafathVerified'] == true,
      contractorSlug: kind == 'contractor' ? text(json['contractorSlug']) : null,
      ratings: RatingsSummary.tryParse(json['ratings']) ?? RatingsSummary.empty,
    );
  }
}

/// What the public profile page asks: a test hands it a fake, the app hands it [PublicProfileApi].
abstract class PublicProfileStore {
  /// The profile behind [key] through [door], or null when the server has none to show (its one 404).
  Future<PublicProfile?> load(ProfileDoor door, String key);

  /// The same person's ratings, read through the same door: what the ratings page reads.
  MyRatingsStore ratings(ProfileDoor door, String key);
}

class PublicProfileApi implements PublicProfileStore {
  PublicProfileApi(this._client);

  factory PublicProfileApi.fromEnvironment() => PublicProfileApi(ApiClient.fromEnvironment(tokens: SecureTokenStore()));

  final ApiClient _client;

  static String path(ProfileDoor door, String key) => '/profiles/${door.segment}/${Uri.encodeComponent(key)}';

  @override
  Future<PublicProfile?> load(ProfileDoor door, String key) async {
    try {
      final Map<String, dynamic> json = await _client.getJson(path(door, key), auth: door.signed, authIfSignedIn: !door.signed);
      return PublicProfile.tryParse(json);
    } on ApiException catch (e) {
      if (e.status == 404) return null;
      rethrow;
    }
  }

  @override
  MyRatingsStore ratings(ProfileDoor door, String key) => PublicRatingsApi(_client, door, key);
}

/// A public profile's ratings, read only: the page draws no button to answer, and nothing here would send one.
class PublicRatingsApi implements MyRatingsStore {
  PublicRatingsApi(this._client, this.door, this.key);

  final ApiClient _client;
  final ProfileDoor door;
  final String key;

  @override
  Future<RatingsRead> page({RatingKind? kind, String? cursor}) async {
    final Map<String, dynamic> json = await _client.getJson(
      '${PublicProfileApi.path(door, key)}/ratings',
      query: <String, Object?>{if (kind != null) 'kind': kind.wire, if (cursor != null && cursor.isNotEmpty) 'cursor': cursor},
      auth: door.signed,
      authIfSignedIn: !door.signed,
    );
    return parseRatingsRead(json);
  }

  @override
  Future<DateTime> reply(RatingItem item, String text) async => throw UnsupportedError('a public profile answers no rating');
}
