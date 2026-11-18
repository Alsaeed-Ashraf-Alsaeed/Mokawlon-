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
//   GET /profiles/<door>/<key>/{properties|listings|projects}?cursor=  what the person publishes (S-C2; owner item 14, a FULL
//                                                                     profile): {items, nextCursor}, 15 a page, newest first, each
//                                                                     item the very card its board serves, read by the board's parser
// Every miss (a paused ad, a stranger's thread, a blocked pair, a removed rating, a deleted or suspended person) is ONE 404, and the
// page says one line for all of them. The body holds no id, phone or contact of anybody, so this file has nothing to drop.
import '../models/asked_service_model.dart';
import '../models/listing_model.dart';
import '../models/property_model.dart';
import 'api_client.dart';
import 'listings_api.dart';
import 'my_ratings_api.dart';
import 'places_api.dart';
import 'properties_api.dart';
import 'requests_api.dart';
import 'secure_token_store.dart';
import 'trades_api.dart';

/// The thing a profile is reached through. by-review opens the RATER of that rating (the avatar on a rating row). by-account
/// opens the person behind a moderator's queue row, by the account id the queue gave the moderator (0432, S-C3b); to anyone but a
/// moderator it is the profile's one miss. by-rated opens the SUBJECT of a rating the caller wrote, by the rating's id (0460): the
/// notice of a reply to it opens their ratings page on it; to anyone but the rating's rater it is the one miss.
enum ProfileDoor { property, listing, request, review, thread, contractor, account, rated }

extension ProfileDoorWire on ProfileDoor {
  /// The route's segment: `by-property`, ..., `by-contractor`, `by-account`, `by-rated`.
  String get segment => 'by-$name';

  /// A thread's other party is answered only to a party of it, an account's only to a moderator, and a rating's subject only to
  /// its rater, so those three doors are signed (a guest is refused each, 401); the others are public reads, signed when there is
  /// an account (the server varies on it).
  bool get signed => this == ProfileDoor.thread || this == ProfileDoor.account || this == ProfileDoor.rated;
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
    this.falVerified = false,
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

  /// The account's FAL is verified at الهيئة العامة للعقار and current (0488; the owner, 18 Nov 2026: «yes»): «مرخّص من فال». A badge;
  /// the number is never served.
  final bool falVerified;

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
      falVerified: json['falVerified'] == true,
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

  /// One page of what the person publishes, through the same door: their live property ads, goods listings or projects, each the
  /// board's own card, newest first. [cursor] is the [ProfileItems.next] of the page before.
  Future<ProfileItems<Property>> properties(ProfileDoor door, String key, {String? cursor});
  Future<ProfileItems<Listing>> listings(ProfileDoor door, String key, {String? cursor});
  Future<ProfileItems<AskedService>> projects(ProfileDoor door, String key, {String? cursor});
}

/// The three lists a profile shows, by their route's last segment.
enum ProfileList { properties, listings, projects }

/// One page of a profile's list: [items] in the server's order, and [next] the cursor of the page after, null at the end.
class ProfileItems<T> {
  const ProfileItems(this.items, this.next);

  final List<T> items;
  final String? next;
}

class PublicProfileApi implements PublicProfileStore {
  /// The place and trade names a card's ids are read with: the process's shared catalogues unless a test hands its own.
  PublicProfileApi(this._client, {PlacesApi? places, TradesApi? trades})
      : _givenPlaces = places,
        _givenTrades = trades;

  factory PublicProfileApi.fromEnvironment() => PublicProfileApi(ApiClient.fromEnvironment(tokens: SecureTokenStore()));

  static PublicProfileStore? _shared;

  /// The reader where no page hands its own: a notice's tap (a reply to a rating the reader gave, `ratingGiven`) reads through it.
  static PublicProfileStore get shared => _shared ??= PublicProfileApi.fromEnvironment();

  /// A test's fake; null builds the real one again.
  static set shared(PublicProfileStore? store) => _shared = store;

  final ApiClient _client;
  final PlacesApi? _givenPlaces;
  final TradesApi? _givenTrades;
  late final PlacesApi _places = _givenPlaces ?? PlacesApi.shared();
  late final TradesApi _trades = _givenTrades ?? TradesApi.shared();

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

  @override
  Future<ProfileItems<Property>> properties(ProfileDoor door, String key, {String? cursor}) async {
    final Map<String, dynamic>? json = await _list(door, key, ProfileList.properties, cursor);
    if (json == null) return const ProfileItems<Property>(<Property>[], null);
    final PlaceNames names = await _places.catalogue();
    return ProfileItems<Property>(<Property>[
      for (final Map<String, dynamic> m in _cards(json))
        Property.fromJson(propertyJsonFromApi(m, names), id: m['id'] as String, isCard: true),
    ], _next(json));
  }

  @override
  Future<ProfileItems<Listing>> listings(ProfileDoor door, String key, {String? cursor}) async {
    final Map<String, dynamic>? json = await _list(door, key, ProfileList.listings, cursor);
    if (json == null) return const ProfileItems<Listing>(<Listing>[], null);
    final PlaceNames names = await _places.catalogue();
    return ProfileItems<Listing>(<Listing>[
      for (final Map<String, dynamic> m in _cards(json))
        Listing.fromJson(listingJsonFromApi(m, names), id: m['id'] as String, isCard: true),
    ], _next(json));
  }

  @override
  Future<ProfileItems<AskedService>> projects(ProfileDoor door, String key, {String? cursor}) async {
    final Map<String, dynamic>? json = await _list(door, key, ProfileList.projects, cursor);
    if (json == null) return const ProfileItems<AskedService>(<AskedService>[], null);
    final PlaceNames names = await _places.catalogue();
    final TradeNames trades = await _trades.catalogue();
    return ProfileItems<AskedService>(<AskedService>[
      for (final Map<String, dynamic> m in _cards(json)) AskedService.fromJson(requestJsonFromBoard(m, names, trades)),
    ], _next(json));
  }

  /// The page as the server wrote it, or null for its one 404 (the person is not to be shown any more: the page already said who
  /// it was, so the list is simply empty). Signed as the profile is: a thread's always, the others when there is an account,
  /// because a caller who blocked the person is answered an empty page.
  Future<Map<String, dynamic>?> _list(ProfileDoor door, String key, ProfileList list, String? cursor) async {
    try {
      return await _client.getJson(
        '${path(door, key)}/${list.name}',
        query: <String, Object?>{if (cursor != null && cursor.isNotEmpty) 'cursor': cursor},
        auth: door.signed,
        authIfSignedIn: !door.signed,
      );
    } on ApiException catch (e) {
      if (e.status == 404) return null;
      rethrow;
    }
  }

  /// The cards that carry an address: a card without one could not be opened, so it is not drawn.
  static Iterable<Map<String, dynamic>> _cards(Map<String, dynamic> json) => (json['items'] is List ? json['items'] as List : const <dynamic>[])
      .whereType<Map>()
      .map((Map m) => Map<String, dynamic>.from(m))
      .where((Map<String, dynamic> m) => m['id'] is String && (m['id'] as String).isNotEmpty);

  static String? _next(Map<String, dynamic> json) {
    final Object? next = json['nextCursor'];
    return next is String && next.isNotEmpty ? next : null;
  }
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
