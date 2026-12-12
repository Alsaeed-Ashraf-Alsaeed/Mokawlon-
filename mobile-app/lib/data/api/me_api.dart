// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/company_model.dart';
import 'api_client.dart';
import 'places_api.dart';
import 'trades_api.dart';

/// The signed-in account's own profile over the API (B1–B3): what the phone
/// needs after a sign-in or a registration — its phone, its name, its role —
/// and the two writes the signup form's answers become. `MeView` is the API's
/// shape; [userModelFromMe] turns it into the app's, and the map is the whole
/// contract.
class MeApi {
  MeApi(this._client);

  factory MeApi.fromEnvironment(ApiClient client) => MeApi(client);

  final ApiClient _client;

  /// B1. The account behind the bearer.
  Future<UserModel> me() async => userModelFromMe(await _client.getJson('/me', auth: true));

  /// B1, with where the account stands as a moderator: on the database's list
  /// (`isListedModerator`, 0346), and stepped up on this sign-in right now
  /// (`isModerator`, `app_is_moderator()`). The profile's load hands both to
  /// `ModeratorSession`: the list draws the tab, and the gate neither asks
  /// again for an elevation the server still holds nor keeps one it no longer
  /// does.
  Future<({UserModel user, bool listed, bool elevated})> meAndStanding() async {
    final Map<String, dynamic> m = await _client.getJson('/me', auth: true);
    return (user: userModelFromMe(m), listed: m['isListedModerator'] == true, elevated: m['isModerator'] == true);
  }

  /// B2. The name, the city, the about, and a contractor's availability and
  /// hourly rate; whatever is left out stays as it is. `cityId` is the
  /// catalogue's id — an unknown one is refused by name (`invalid`, field
  /// `cityId`), so a caller resolves the picker's word through the catalogue
  /// first and sends nothing for a word it does not know. An empty rate is
  /// sent as null, which clears it (the site's editor sends the same). A
  /// customer's contractor part is refused (`conflict`, `not_a_contractor`).
  Future<UserModel> patchMe({String? name, int? cityId, String? aboutMe, bool? isAvailable, String? hourlyRateText}) async =>
      userModelFromMe(await _client.sendJson('PATCH', '/me', <String, dynamic>{
        if (name != null && name.trim().isNotEmpty) 'name': name.trim(),
        if (cityId != null) 'cityId': cityId,
        if (aboutMe != null) 'aboutMe': aboutMe.trim(),
        if (isAvailable != null || hourlyRateText != null)
          'contractor': <String, dynamic>{
            if (isAvailable != null) 'isAvailable': isAvailable,
            if (hourlyRateText != null) 'hourlyRateText': hourlyRateText.trim().isEmpty ? null : hourlyRateText.trim(),
          },
      }, auth: true));

  /// B2's photo (0235), a route of its own: the upload behind it, by U2's id,
  /// never an address. Refused `not_found` for an upload that is not the
  /// caller's, and `conflict` `upload_not_complete` for one U2 has not
  /// confirmed.
  Future<UserModel> putPhoto(String uploadId) async =>
      userModelFromMe(await _client.sendJson('PUT', '/me/photo', <String, dynamic>{'uploadId': uploadId}, auth: true));

  /// BG. A code to the account's OWN login number, by WhatsApp, before B6
  /// deletes anything. Refused with `cooldown` (and `retryAfterSeconds`),
  /// `daily_limit`, `send_failed`, or `conflict` with reason `no_number`.
  Future<Duration> requestDeleteCode() async {
    final Map<String, dynamic> json = await _client.postJson('/me/delete-code', const <String, dynamic>{}, auth: true);
    final Object? seconds = json['expiresInSeconds'];
    return Duration(seconds: seconds is num ? seconds.toInt() : 600);
  }

  /// B6. The account, soft-deleted, with the code BG sent. Every sign-in ends
  /// inside the delete, so the bearer this sends is dead once it answers.
  /// Refused with `wrong_code` (and `attemptsRemaining`), `too_many_attempts`,
  /// `no_pending_code` or `expired`.
  Future<void> deleteMe(String code) async {
    await _client.sendJson('DELETE', '/me', <String, dynamic>{'code': code}, auth: true);
  }

  /// Legal issue 28-a (0577): a copy of the account's own data, as the server
  /// builds it, whole. Recorded on the server; a second ask inside ten minutes
  /// is refused with `too_soon` (and `retryAfterSeconds`).
  Future<Map<String, dynamic>> dataCopy() async {
    final Map<String, dynamic> json = await _client.postJson('/me/data-copy', const <String, dynamic>{}, auth: true);
    final Object? copy = json['copy'];
    if (copy is! Map<String, dynamic>) throw const FormatException('the data copy came back without its copy');
    return copy;
  }

  /// Legal issue 28-a, batch B (0578): a change of the sign-in number. Two
  /// codes go by WhatsApp at once, one to the account's own number and one to
  /// [newPhone]; answers how long they live and the new number as the server
  /// stores it (+9665…), so the code page can say where the second code went.
  /// Refused with `invalid` (field `newPhone`), `cooldown` (and
  /// `retryAfterSeconds`), `daily_limit`, `send_failed`, or `conflict` with
  /// reason `same_number`, `no_number` or `number_changed`.
  Future<({Duration expiresIn, String newPhone})> requestPhoneChange(String newPhone) async {
    final Map<String, dynamic> json =
        await _client.postJson('/me/phone-change', <String, dynamic>{'newPhone': newPhone.trim()}, auth: true);
    final Object? seconds = json['expiresInSeconds'];
    final Object? stored = json['newPhone'];
    return (expiresIn: Duration(seconds: seconds is num ? seconds.toInt() : 300), newPhone: stored is String ? stored : newPhone.trim());
  }

  /// Both codes: the number changes, every OTHER sign-in of the account ends
  /// (this one stays), and the answer is the account as it now is. Refused
  /// with `wrong_code` (and `attemptsRemaining`), `too_many_attempts`,
  /// `no_pending_code`, `expired`, or `conflict` with reason `phone_taken`.
  Future<UserModel> confirmPhoneChange(String oldCode, String newCode) async =>
      userModelFromMe(await _client.postJson(
          '/me/phone-change/confirm', <String, dynamic>{'oldCode': oldCode, 'newCode': newCode}, auth: true));

  /// B3. A contractor's trades by id (≤ 20, unique); a customer is refused
  /// (`conflict`, reason `not_a_contractor`) — the caller does not call it.
  Future<UserModel> putServices(List<int> tradeIds) async => userModelFromMe(await _client.sendJson('PUT', '/me/services', <String, dynamic>{
        'tradeIds': tradeIds.toSet().take(20).toList(),
      }, auth: true));

  /// The signup form's answers → the API's ids, dropping what the catalogue
  /// does not know: a write cannot "match nothing" the way a read can.
  static Future<int?> cityIdFor(PlacesApi places, String location) async {
    if (location.trim().isEmpty) return null;
    return (await places.catalogue()).cityId(location.trim());
  }

  static Future<List<int>> tradeIdsFor(TradesApi trades, List<dynamic> services) async {
    final TradeNames names = await trades.catalogue();
    final List<int> ids = <int>[];
    for (final dynamic label in services) {
      final int? id = names.idOf('$label'.trim());
      if (id != null && !ids.contains(id)) ids.add(id);
    }
    return ids;
  }
}

/// `MeView` → the document shape `UserModel.fromJson` reads. One table:
///   id → apiId · slug → slug · phone (nullable on the wire) → phone ('' when
///   null) · name, imageUrl, aboutMe as is · role → wasCustomer (role ==
///   'customer') · city.name → location · contractor.trades[].label → services
///   · contractor.isAvailable → isAvailable · contractor.hourlyRateText →
///   hourlyRate · contractor.ratingAvg/ratingCount → commulativeRating/
///   ratingCount · contractor.jobsDoneCount → jobsDoneCount (absent → none) ·
///   verificationStatus as is (the enum's own names) ·
///   nafathVerified as is · createdAt → date. Not on the view: serial, stars,
///   projects, jobsDone, goods, comments — '' / [] (the API owns them elsewhere).
Map<String, dynamic> meJsonFromApi(Map<String, dynamic> m) {
  final Map<String, dynamic>? contractor = m['contractor'] is Map ? Map<String, dynamic>.from(m['contractor'] as Map) : null;
  final Map<String, dynamic>? city = m['city'] is Map ? Map<String, dynamic>.from(m['city'] as Map) : null;
  final List<String> services = contractor != null && contractor['trades'] is List
      ? (contractor['trades'] as List).whereType<Map>().map((Map t) => '${t['label'] ?? ''}').where((String l) => l.isNotEmpty).toList()
      : <String>[];
  return <String, dynamic>{
    'apiId': m['id'] ?? '',
    'slug': m['slug'] ?? '',
    'phone': m['phone'] ?? '',
    'name': m['name'] ?? '',
    'imageUrl': m['imageUrl'] ?? '',
    'aboutMe': m['aboutMe'] ?? '',
    'wasCustomer': m['role'] == 'customer',
    'location': city?['name'] ?? '',
    'services': services,
    'isAvailable': contractor?['isAvailable'] is bool ? contractor!['isAvailable'] : true,
    'hourlyRate': contractor?['hourlyRateText'] ?? '',
    if (contractor?['ratingAvg'] is num) 'commulativeRating': contractor!['ratingAvg'],
    if (contractor?['ratingCount'] is num) 'ratingCount': contractor!['ratingCount'],
    // The ratings of all three kinds and their combination (S-R): the profile's rating card, no request of its own.
    if (m['ratings'] is Map) 'ratings': m['ratings'],
    // «أعمال منجزة» on the account's own page: the server's count, as C2 serves it; absent until
    // /me carries it (the profile then says «—», never a 0 nobody counted).
    if (contractor?['jobsDoneCount'] is num) 'jobsDoneCount': contractor!['jobsDoneCount'],
    'verificationStatus': m['verificationStatus'] ?? 'unverified',
    'verifiedAt': m['verifiedAt'] ?? '',
    'nafathVerified': m['nafathVerified'] == true,
    // A broker's FAL, verified and current (account_fal_current; me.ts serves it): the badge under the name on «حسابي».
    'falVerified': m['falVerified'] == true,
    'date': m['createdAt'] ?? '',
    'serial': '',
    'stars': '',
    'projects': <dynamic>[],
    'jobsDone': <dynamic>[],
    'assessments': <dynamic>[],
    'comments': <dynamic>[],
    'goods': <dynamic>[],
    'criteriaAvg': <String, dynamic>{},
  };
}

UserModel userModelFromMe(Map<String, dynamic> m) => UserModel.fromJson(meJsonFromApi(m));
