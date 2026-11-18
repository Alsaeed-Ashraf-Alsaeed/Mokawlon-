// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE PUBLIC PROFILE'S CLIENT IS PINNED TO THE SERVER'S OWN ROUTE FILE (S-C1). A test that restated gen4's message would agree with
// itself, so this one READS backend/api/src/profile-routes.ts beside the client and compares them, the way the ratings and deals wire
// pins read theirs: the doors, which door is signed, the profile's fields, the one 404, and that the list is /me/ratings' body.
import 'dart:io' show File;

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/public_profile_api.dart';

String _read(String path) => File(path).readAsStringSync();

final String _routes = _read('../backend/api/src/profile-routes.ts');
final String _client = _read('lib/data/api/public_profile_api.dart');
// Where the server's signed doors are defined (S-C3b): the route asks the set, so the set is read here, not the route's copy of it.
final String _core = _read('../backend/core/src/profiles.ts');

List<String> _words(String list) => RegExp(r"'([^']+)'").allMatches(list).map((RegExpMatch m) => m[1]!).toList();

void main() {
  test('the doors are the server\'s eight, by the same segment, and only the thread\'s, the account\'s and the rater\'s are refused to a guest', () {
    // The server's DOORS map: each wire segment and the database's name for it, which is the client's own name for the door.
    final String doors = RegExp(r'const DOORS: [^=]*= \{([^}]*)\};').firstMatch(_routes)![1]!;
    final Map<String, String> server = <String, String>{
      for (final RegExpMatch m in RegExp(r"'(by-[a-z]+)': '([a-z]+)'").allMatches(doors)) m[1]!: m[2]!,
    };
    expect(server, <String, String>{for (final ProfileDoor d in ProfileDoor.values) d.segment: d.name});
    // ... and the routes take a door only from that map: two literal routes, the door a path parameter its keys enumerate.
    expect(_routes, contains("door: { type: 'string', enum: Object.keys(DOORS) }"));
    expect(RegExp(r"app\.get\('([^']+)'").allMatches(_routes).map((RegExpMatch m) => m[1]).toList(),
        <String>['/api/v1/profiles/:door/:key', '/api/v1/profiles/:door/:key/ratings']);
    expect(_client, contains("'/profiles/\${door.segment}/\${Uri.encodeComponent(key)}'"));
    expect(_client, contains("'\${PublicProfileApi.path(door, key)}/ratings'"));
    // A guest is refused the doors in the server's SIGNED_DOORS (a thread's, a moderator's account door, a rater's rated door), so exactly those are
    // signed; every other one reads as a guest too. The route asks the set, and the set is read where it is defined.
    expect(_routes, contains("if (SIGNED_DOORS.has(door)) return 'guest_thread';"));
    expect(_routes, contains("import { publicProfile, publicRatings, SIGNED_DOORS, type ProfileDoor } from '../../core/src/profiles.ts';"));
    final List<String> signedOnServer =
        _words(RegExp(r'export const SIGNED_DOORS: [^=]*= new Set<ProfileDoor>\(\[([^\]]*)\]\);').firstMatch(_core)![1]!);
    expect(signedOnServer.toSet(), <String>{for (final ProfileDoor d in ProfileDoor.values) if (d.signed) d.name});
    expect(ProfileDoor.values.where((ProfileDoor d) => d.signed), <ProfileDoor>[ProfileDoor.thread, ProfileDoor.account, ProfileDoor.rated]);
  });

  test('the profile\'s fields are the server\'s (its FIRST `required` list), each read by the client, the kinds the server\'s two', () {
    final List<String> fields = _words(RegExp(r'required: \[([^\]]*)\]').firstMatch(_routes)![1]!);
    expect(fields, <String>['name', 'imageUrl', 'kind', 'city', 'joinedAt', 'verified', 'nafathVerified', 'falVerified', 'contractorSlug', 'ratings']);
    for (final String f in fields) {
      expect(_client, contains("json['$f']"), reason: 'the client does not read `$f`');
    }
    expect(_words(RegExp(r"kind: \{ type: 'string', enum: \[([^\]]*)\]").firstMatch(_routes)![1]!), <String>['customer', 'contractor']);
    expect(_client, contains("kind != 'customer' && kind != 'contractor'"));
    // the four the schema lets be null are parsed as null, not refused
    for (final String f in <String>['imageUrl', 'city', 'contractorSlug']) {
      expect(_routes, contains("$f: { type: ['string', 'null'] }"));
    }
    final PublicProfile p = PublicProfile.tryParse(<String, dynamic>{
      'name': 'س', 'imageUrl': null, 'kind': 'contractor', 'city': null, 'joinedAt': '2026-01-01',
      'verified': false, 'nafathVerified': false, 'contractorSlug': null, 'ratings': null,
    })!;
    expect(<Object?>[p.imageUrl, p.city, p.contractorSlug], <Object?>[null, null, null]);
  });

  test('every miss is ONE 404, which the client reads as «not available», and the list is /me/ratings\' body exactly', () {
    // EVERY miss line in the file, the profile's and the list's: one each, both the same 404 (a `contains` passed with one of them
    // changed, the other still there).
    final List<String> misses = RegExp(r"if \(r\.out === null\) return fail\(reply, (\d+), '(\w+)'\)")
        .allMatches(_routes).map((RegExpMatch m) => '${m[1]} ${m[2]}').toList();
    expect(misses, <String>['404 not_found', '404 not_found'], reason: 'a miss is no longer the one 404 on both routes');
    expect(_client, contains('if (e.status == 404) return null;'));
    // the list: the same item and summary schemas as /me/ratings (imported from its route file), parsed by the same function
    expect(_routes, contains("import { RATING_ITEM_SCHEMA, RATING_SUMMARY_SCHEMA } from './rating-routes.ts';"));
    expect(_routes, contains("items: { type: 'array', items: RATING_ITEM_SCHEMA }"));
    expect(_words(RegExp(r"required: \[([^\]]*)\],\n\} as const;\n\n// Every refusal").firstMatch(_routes)![1]!), <String>['summary', 'items', 'nextCursor']);
    expect(_client, contains('return parseRatingsRead(json);'));
    // the query: the server takes `kind` and `cursor` and refuses any other name
    expect(_routes, contains("properties: { kind: { type: 'string', enum: [...RATING_KINDS] }, cursor: { type: 'string', maxLength: 400 } }"));
    expect(RegExp(r"'(\w+)': ").allMatches(RegExp(r"/ratings',\s*query: <String, Object\?>\{([^}]*)\}").firstMatch(_client)![1]!).map((RegExpMatch m) => m[1]).toSet(),
        <String>{'kind', 'cursor'});
  });

  // S-C2: what the person publishes. The server's own file for it, read beside the client.
  final String lists = _read('../backend/api/src/profile-list-routes.ts');

  test('S-C2 THE THREE LISTS are the server\'s three routes, by the client\'s own names, through the same doors and the same signing', () {
    expect(RegExp(r"app\.get\('([^']+)'").allMatches(lists).map((RegExpMatch m) => m[1]).toList(),
        <String>[for (final ProfileList l in ProfileList.values) '/api/v1/profiles/:door/:key/${l.name}']);
    expect(_client, contains("'\${path(door, key)}/\${list.name}'"));
    // the same doors (the profile's PARAMS, keyed by its DOORS) and the same caller rule (its one profileReader: a guest is refused
    // only by-thread), so the client signs a list exactly as it signs the profile
    expect(RegExp(r'schema: \{ params: PARAMS,').allMatches(lists).length, 3);
    expect(lists, contains('const { viewer, perCaller, asWho, refused } = profileReader(deps);'));
    expect(RegExp(r'const who = await viewer\(req, reply\); if \(!who\) return reply;').allMatches(lists).length, 3);
    expect(RegExp(r'auth: door\.signed,\s*authIfSignedIn: !door\.signed\b').allMatches(_client).length, 3,
        reason: 'the profile, its ratings and its lists are signed the same way');
  });

  test('S-C2 EACH ITEM IS ITS BOARD\'S CARD, so the client reads it with that board\'s own parser', () {
    // Each route's page holds the board's card schema, imported from the board's own module ...
    final Map<String, String> schemaOf = <String, String>{
      for (final RegExpMatch m in RegExp(r"app\.get\('/api/v1/profiles/:door/:key/(\w+)', \{\s*schema: \{[^}]*?pageOf\((.+?)\), \.\.\.REFUSALS")
          .allMatches(lists))
        m[1]!: m[2]!,
    };
    expect(schemaOf, <String, String>{
      'properties': "{ type: 'array', items: PROPERTY_CARD_SCHEMA }",
      'listings': "{ type: 'array', items: LISTING_CARD_SCHEMA }",
      'projects': 'REQUEST_PAGE_SCHEMA.properties.items',
    });
    expect(lists, contains("import { PROPERTY_CARD_SCHEMA } from '../../core/src/properties.ts';"));
    expect(lists, contains("import { LISTING_CARD_SCHEMA } from '../../core/src/listings.ts';"));
    expect(lists, contains("import { REQUEST_PAGE_SCHEMA } from '../../core/src/requests.ts';"));
    // ... and the client hands each card to the parser its board uses (properties_api, listings_api, requests_api).
    expect(_client, contains('Property.fromJson(propertyJsonFromApi(m, names), id: m[\'id\'] as String, isCard: true)'));
    expect(_client, contains('Listing.fromJson(listingJsonFromApi(m, names), id: m[\'id\'] as String, isCard: true)'));
    expect(_client, contains('AskedService.fromJson(requestJsonFromBoard(m, names, trades))'));
    // The page: {items, nextCursor}, the cursor a string or null, and `cursor` the only query name the server takes.
    expect(lists, contains("required: ['items', 'nextCursor'],"));
    expect(lists, contains("properties: { items, nextCursor: { type: ['string', 'null'] } },"));
    expect(_client, contains("json['items']"));
    expect(_client, contains("json['nextCursor']"));
    expect(lists, contains("const QUERY = {\n  type: 'object', additionalProperties: false, properties: { cursor: { type: 'string', maxLength: 400 } },\n} as const;"));
    expect(RegExp(r"'(\w+)': ").allMatches(RegExp(r"/\$\{list\.name\}',\s*query: <String, Object\?>\{([^}]*)\}").firstMatch(_client)![1]!).map((RegExpMatch m) => m[1]).toSet(),
        <String>{'cursor'});
  });

  test('S-C2 A MISS is the profile\'s one 404, read as an empty list; a cursor of another list is the server\'s 400, which the client '
      'never sends (each tab keeps its own)', () {
    expect(RegExp(r"if \(r\.out === null\) return fail\(reply, (\d+), '(\w+)'\)").allMatches(lists).map((RegExpMatch m) => '${m[1]} ${m[2]}').toList(),
        <String>['404 not_found']);
    expect(lists, contains("if (err instanceof BadCursorError) return fail(reply, 400, 'bad_cursor');"));
    final String list = RegExp(r'Future<Map<String, dynamic>\?> _list\([^]*?\n  \}\n').firstMatch(_client)![0]!;
    expect(list, contains('if (e.status == 404) return null;'));
    expect(RegExp(r'if \(json == null\) return const ProfileItems<\w+>\(<\w+>\[\], null\);').allMatches(_client).length, 3);
  });
}
