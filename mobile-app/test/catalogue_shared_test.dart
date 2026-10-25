// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The place and trade catalogues are downloaded once per process: each client keeps its memo per
// instance, so every store reads through the one instance `shared()` holds. Held two ways — the API
// build's own run counts the downloads of two stores (test/api_build/store_choices.dart), and this
// reads every construction in lib/, so a store that builds its own copy again is red here.
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/trades_api.dart';

void main() {
  test('no store in lib/ builds its own catalogue client: the only constructions are the ones shared() makes', () {
    final RegExp built = RegExp(r'\b(PlacesApi|TradesApi)\(');
    final Map<String, List<String>> found = <String, List<String>>{};
    int files = 0;
    for (final FileSystemEntity f in Directory('lib').listSync(recursive: true)) {
      if (f is! File || !f.path.endsWith('.dart')) continue;
      files++;
      final List<String> lines = f.readAsLinesSync();
      for (final String line in lines) {
        if (line.trimLeft().startsWith('//') || !built.hasMatch(line)) continue;
        (found[f.path] ??= <String>[]).add(line.trim());
      }
    }
    expect(files, greaterThan(100), reason: 'the control: lib/ was read');
    expect(found, <String, List<String>>{
      'lib/data/api/places_api.dart': <String>[
        'PlacesApi(this._client);',
        'static PlacesApi shared() => _shared ??= PlacesApi(ApiClient.fromEnvironment());',
      ],
      'lib/data/api/trades_api.dart': <String>[
        'TradesApi(this._client);',
        'static TradesApi shared() => _shared ??= TradesApi(ApiClient.fromEnvironment());',
      ],
    });
  });

  // The places twin of this is listings_api_test's. A kept failure now would be the whole process's: one
  // instance serves every store, so every trade chip and filter would stay empty until the app restarts.
  test('a failed trades fetch is not remembered: the next call tries again', () async {
    int calls = 0;
    final TradesApi trades = TradesApi(ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
      client: MockClient((http.Request req) async {
        calls++;
        if (calls == 1) return http.Response('', 503);
        return http.Response.bytes(utf8.encode(jsonEncode(<String, Object?>{
          'items': <Object?>[<String, Object?>{'id': 3, 'label': 'سباكة'}],
        })), 200, headers: <String, String>{'content-type': 'application/json; charset=utf-8'});
      }),
    ));
    await expectLater(trades.catalogue(), throwsA(isA<ApiException>()));
    expect((await trades.catalogue()).idOf('سباكة'), 3);
    expect(calls, 2);
  });
}
