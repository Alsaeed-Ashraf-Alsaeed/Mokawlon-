// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// W8-1 + W8-1b (pathwalk, found on the WALK-8 device walk, 9 Dec 2026): the profile's words were misspelt —
// «الأسم», «تاكيد», «أضافة مشروع سابق», «نبذه», «الساعه», «الخدمه», «إضافه خدمه», Latin commas, a space before «؟».
// This reads every string literal in the profile's files and refuses each misspelt form by name, so a copy pasted
// from an old branch, or a new string written the old way, fails here instead of reaching a phone.
//
// The forms are written out below, not read from the code: a list derived from the files would agree with them
// whatever they said.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

/// The files of the profile surface, relative to `mobile-app/`, and the cubit whose toasts answer its edits («تمت إضافة
/// خدمة جديدة», «تم تعديل سعر ساعة العمل», «تمت إضافة النبذة»).
const List<String> _files = <String>[
  'lib/ui/pages/profile_page.dart',
  'lib/ui/widgets/profile/profile_sheets.dart',
  'lib/ui/widgets/profile/profile_sub_pages.dart',
  'lib/ui/widgets/profile/project_photos_editor.dart',
  'lib/logic/users_cubit/user_cubit.dart',
];

/// Each misspelt form, the reason, and the right spelling.
final List<(RegExp, String)> _wrong = <(RegExp, String)>[
  (RegExp(r'الأسم(?![اـنده])'), '«الاسم» takes hamzat wasl, not «الأسم»'),
  (RegExp(r'(^|[^؀-ۿ])أسم($|[^؀-ۿ])'), '«اسم» takes hamzat wasl, not «أسم»'),
  (RegExp(r'إضغط'), '«اضغط», not «إضغط»'),
  (RegExp(r'تاكيد'), '«تأكيد», not «تاكيد»'),
  (RegExp(r'أضافة|إضافه|بأضافه'), '«إضافة», not «أضافة» / «إضافه»'),
  (RegExp(r'(نبذه|الشخصيه|كلمه|خدمه|ساعه|جديده|صوره)(?![\u0600-\u06FF])'), 'a taa marbuta written as «ه»'),
  (RegExp(r'ملئ'), '«ملء», not «ملئ»'),
  (RegExp(r'يتعدي'), '«يتعدى», not «يتعدي»'),
  (RegExp(r'(^|\s)إلي(\s|$)'), '«إلى», not «إلي»'),
  (RegExp(r'يجب ان |يجب أن لا'), '«يجب أن» / «يجب ألا»'),
  (RegExp(r'[؀-ۿ], '), 'an Arabic comma «،», not «,»'),
  (RegExp(r' ؟'), 'no space before «؟»'),
  (RegExp(r'[؀-ۿ] و [؀-ۿ]'), '«و» joins the word after it'),
  (RegExp(r'\\\\ '), 'a «/» between amount and unit, not «\\»'),
];

/// Every single-quoted literal holding Arabic, with its line number.
Iterable<(int, String)> _arabicLiterals(String source) sync* {
  final List<String> lines = source.split('\n');
  for (int i = 0; i < lines.length; i++) {
    final String line = lines[i];
    if (line.trimLeft().startsWith('//')) continue;
    for (final RegExpMatch m in RegExp(r"'((?:[^'\\]|\\.)*)'").allMatches(line)) {
      final String text = m.group(1)!;
      if (RegExp(r'[؀-ۿ]').hasMatch(text)) yield (i + 1, text);
    }
  }
}

void main() {
  test('W8-1b: no string on the profile surface carries a misspelt form', () {
    final List<String> found = <String>[];
    int literals = 0;
    for (final String path in _files) {
      for (final (int line, String text) in _arabicLiterals(File(path).readAsStringSync())) {
        literals++;
        for (final (RegExp form, String why) in _wrong) {
          if (form.hasMatch(text)) found.add('$path:$line «$text» — $why');
        }
      }
    }
    // CONTROL: the reader found the files' words at all (a reader that reads nothing passes every check).
    expect(literals, greaterThan(100), reason: 'the profile files hold well over a hundred Arabic literals');
    expect(found, isEmpty, reason: found.join('\n'));
  });

  test('W8-1b: every refused form is refused on the words it was written for (each pattern fires)', () {
    const List<String> samples = <String>[
      'تعديل الأسم', 'أسم المشروع', 'إضغط لتغيير صورتك', 'تاكيد', 'أضافة مشروع سابق', 'إضافه خدمه', 'حفظ النبذه',
      'برجاء ملئ الحقل', 'لا يتعدي', 'تصل إلي أصحاب العمل', 'يجب ان لا يقل', 'تعذر الحفظ, برجاء', 'من خدماتك ؟',
      'خدماتي و أعمالي', r'150 ريال \\ الساعه',
    ];
    for (final (RegExp form, String why) in _wrong) {
      expect(samples.any(form.hasMatch), isTrue, reason: 'no sample for: $why');
    }
    // And the right spellings pass every form.
    const List<String> right = <String>[
      'تعديل الاسم', 'اسم المشروع', 'اضغط لتغيير صورتك', 'تأكيد', 'إضافة مشروع سابق', 'إضافة خدمة', 'حفظ النبذة',
      'برجاء ملء الحقل', 'لا يتعدى', 'تصل إلى أصحاب العمل', 'يجب ألا يقل', 'تعذر الحفظ، برجاء', 'من خدماتك؟',
      'خدماتي وأعمالي', '150 ريال / ساعة', 'الأسماء', 'الأسمنت', 'إلى', 'إليها', 'صورهم', 'خدمهم',
    ];
    for (final String text in right) {
      for (final (RegExp form, String why) in _wrong) {
        expect(form.hasMatch(text), isFalse, reason: '«$text» refused by: $why');
      }
    }
  });
}
