// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Q3 (pwR5-Q3b): what a fake server needs to say to be the server a moderator's late press meets, and the taps every queue's takedown shares.
// Not a test: no `_test` in its name, so the runner does not load it.
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};

/// 409 `conflict`, reason `state_changed`: the answer Q3-a's door gives a press that says what it saw when the row has moved since
/// (nothing is written, nobody is told).
http.Response stateChanged() => http.Response(
    jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'conflict', 'reason': 'state_changed'}}), 409,
    headers: _json);

/// The server's OPT-IN door (Q3-a): the item is held in [held]. A press whose body names the status it SAW, and names another, is refused
/// [stateChanged]; a press that names none (an unguarded build, the site, an older app) is answered as the door always answered, [ok]. A
/// fake that answers the old 200 to a body without `seenStatus` is the wrong pick: a client that forgot the field meets the old 200 and the
/// test that expects the refusal fails.
http.Response stalePress(http.Request req, {required String held, required http.Response Function() ok}) {
  final Object? body = jsonDecode(req.body);
  final Object? seen = body is Map ? body['seenStatus'] : null;
  if (seen is String && seen != held) return stateChanged();
  return ok();
}

/// A history row's «إخفاء المحتوى» pressed, the reason typed and sent, from the tab already showing: the box and its «إخفاء». Pumps by steps,
/// never `pumpAndSettle` (a spinner may be on the page).
Future<void> hideFromHistory(WidgetTester tester, {String note = 'مخالف لشروط النشر'}) async {
  await tester.tap(find.byKey(const ValueKey<String>('queue-row-hide')));
  for (int i = 0; i < 5; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
  await tester.enterText(find.byKey(const ValueKey<String>('takedown-note')), note);
  await tester.pump();
  await tester.tap(find.byKey(const ValueKey<String>('takedown-hide')));
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}
