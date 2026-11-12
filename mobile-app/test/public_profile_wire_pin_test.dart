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

List<String> _words(String list) => RegExp(r"'([^']+)'").allMatches(list).map((RegExpMatch m) => m[1]!).toList();

void main() {
  test('the doors are the server\'s six, by the same segment, and only the thread\'s is refused to a guest', () {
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
    // A guest is refused only the thread's door, so only that door is signed; every other one reads as a guest too.
    expect(RegExp(r"if \(door === '(\w+)'\) return 'guest_thread';").firstMatch(_routes)![1], 'thread');
    expect(ProfileDoor.values.where((ProfileDoor d) => d.signed), <ProfileDoor>[ProfileDoor.thread]);
  });

  test('the profile\'s fields are the server\'s (its FIRST `required` list), each read by the client, the kinds the server\'s two', () {
    final List<String> fields = _words(RegExp(r'required: \[([^\]]*)\]').firstMatch(_routes)![1]!);
    expect(fields, <String>['name', 'imageUrl', 'kind', 'city', 'joinedAt', 'verified', 'nafathVerified', 'contractorSlug', 'ratings']);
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
    expect(RegExp(r"'(\w+)': ").allMatches(RegExp(r'query: <String, Object\?>\{([^}]*)\}').firstMatch(_client)![1]!).map((RegExpMatch m) => m[1]).toSet(),
        <String>{'kind', 'cursor'});
  });
}
