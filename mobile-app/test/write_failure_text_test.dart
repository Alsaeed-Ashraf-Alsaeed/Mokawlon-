// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// writeFailureText (R22-P45-3): one sentence for each failure a person can act on, on every page that words a write
// of theirs — the listing form and «عروضي» (through ListingsCubit.failureText), the property and sponsored-ad forms,
// the project form and the six project toasts. A token is the API's reason or code, worded by the API's table, and
// the page's own words stand for one the table does not name.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';

// The sentences, written out: an expectation read from the code would agree with whatever the code says.
const String _apiUnavailable = 'الخدمة غير متاحة حالياً، برجاء المحاولة لاحقا';
const String _page = 'تعذر إرسال الإعلان، برجاء المحاولة مرة أخرى';

void main() {
  test('the API\'s tokens by its table, the page\'s own words for the rest', () {
    expect(<String>[
      writeFailureText('unavailable', otherwise: _page),
      writeFailureText('licence_expired', otherwise: _page),
      writeFailureText('zz_not_a_code', otherwise: _page),
      writeFailureText(null, otherwise: _page),
    ], <String>[
      _apiUnavailable,
      kApiMessages['licence_expired']!,
      _page,
      _page,
    ]);
    // The listing pages' table is this one with the cap before it.
    for (final String token in <String>['unavailable', 'unknown_unit', 'zz']) {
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
