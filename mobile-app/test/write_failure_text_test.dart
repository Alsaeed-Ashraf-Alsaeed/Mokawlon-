// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// writeFailureText (R22-P45-3): one sentence for each failure a person can act on, on every page that words a write
// of theirs — the listing form and «عروضي» (through ListingsCubit.failureText), the property and sponsored-ad forms,
// the project form and the six project toasts. The property and sponsored forms and the project pages read the
// cubit's token in the API's table alone, and Firestore's code arrived bare: Firestore offline read as the API's 503.
// Its own file, so the pages' arms (property_screens_test, sponsored_widgets_test, users_cubit_requests_api_test)
// compile on a lib without it and show the old sentence.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';

// The sentences, written out: an expectation read from the code would agree with whatever the code says.
const String _noConnection = 'لا يوجد اتصال بالإنترنت، حاول مرة أخرى';
const String _refused = 'رُفض الحفظ — تأكد من اكتمال الحقول المطلوبة';
const String _apiUnavailable = 'الخدمة غير متاحة حالياً، برجاء المحاولة لاحقا';
const String _page = 'تعذر إرسال الإعلان، برجاء المحاولة مرة أخرى';

void main() {
  test('Firestore\'s two by name, the API\'s by its table, the page\'s own words for the rest', () {
    expect(<String>[
      writeFailureText('firestore-unavailable', otherwise: _page),
      writeFailureText('firestore-permission-denied', otherwise: _page),
      writeFailureText('unavailable', otherwise: _page),
      writeFailureText('licence_expired', otherwise: _page),
      writeFailureText('firestore-not-found', otherwise: _page),
      writeFailureText('zz_not_a_code', otherwise: _page),
      writeFailureText(null, otherwise: _page),
    ], <String>[
      _noConnection,
      _refused,
      _apiUnavailable,
      kApiMessages['licence_expired']!,
      _page,
      _page,
      _page,
    ]);
    // The listing pages' table is this one with the cap before it.
    for (final String token in <String>['firestore-unavailable', 'firestore-permission-denied', 'unavailable', 'unknown_unit', 'zz']) {
      expect(ListingsCubit.failureText(token, otherwise: _page), writeFailureText(token, otherwise: _page), reason: token);
    }
  });

  test('no page reads the API\'s table on a token itself: every one words a write failure through writeFailureText '
      '(or a whole ApiException through apiMessage)', () {
    final List<String> found = <String>[];
    for (final File file in Directory('lib/ui').listSync(recursive: true).whereType<File>()) {
      if (!file.path.endsWith('.dart')) continue;
      final List<String> lines = file.readAsLinesSync();
      for (int i = 0; i < lines.length; i++) {
        if (lines[i].contains('kApiMessages[')) found.add('${file.path}:${i + 1}');
      }
    }
    // The control: the scan reads the pages at all.
    expect(Directory('lib/ui/pages').existsSync(), isTrue);
    expect(found, isEmpty);
  });
}
