// منصة مقاولون — the project form's choices write their numbers in Western digits, as every other number in the app (F-sweep F07, F12).
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The app's rule is Western digits: typed fields convert to them, prices and counts print them, and the form's own hints say «مثال: 2».
// The project catalogue was the exception: twelve choices wrote Arabic-Indic digits («خلال ٣ أشهر»), so one form mixed the two.
// And «٥٠٪ مقدم» could not simply swap its digits: «50٪» reorders around the sign in a right-to-left line, so it reads
// «نصف المبلغ مقدمًا», as its neighbours read («دفعات حسب المراحل», «عند الإنجاز»).
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/projects/project_schema.dart';

final RegExp _eastern = RegExp('[٠-٩٪%]');

/// Every question every project type asks, under every scope, with the text a person reads in it.
Map<String, List<String>> _walk() {
  final Map<String, List<String>> read = <String, List<String>>{};
  for (final ProjectTypeSpec spec in kProjectTypes.values) {
    for (final ProjectScope scope in ProjectScope.values) {
      for (final SpecField f in fieldsFor(spec, scope)) {
        read.putIfAbsent(f.key, () => <String>[f.label, if (f.unit != null) f.unit!, ...f.options]);
      }
    }
  }
  return read;
}

void main() {
  test('NO CHOICE, LABEL OR UNIT of any project question, under any scope, writes an Arabic-Indic digit or a percent sign', () {
    final Map<String, List<String>> read = _walk();
    final int options = read.values.fold(0, (int n, List<String> t) => n + t.length);
    expect(read.length, greaterThan(150), reason: 'CONTROL: the walk reaches the whole catalogue, not one type');
    expect(options, greaterThan(600), reason: 'CONTROL: and their texts');
    final List<String> offenders = <String>[
      for (final MapEntry<String, List<String>> e in read.entries)
        for (final String t in e.value)
          if (_eastern.hasMatch(t)) '${e.key}: «$t»',
    ];
    expect(offenders, isEmpty, reason: 'write the number in Western digits, and a share in words');
  });

  test('THE WRONG PICK: the old strings are what the check refuses', () {
    for (final String old in <String>['خلال ٣ أشهر', '٥٠٪ مقدم', 'كبير ١٢٠ سم فأكثر', '50% مقدم', '50٪ مقدم']) {
      expect(_eastern.hasMatch(old), isTrue, reason: old);
    }
    expect(_eastern.hasMatch('خلال 3 أشهر'), isFalse);
  });

  test('THE CHOICES AS THEY NOW READ: the start window, the payment, and a measured one', () {
    final Map<String, List<String>> read = _walk();
    expect(read['startWindow'], contains('خلال 3 أشهر'));
    expect(read['paymentPreference'], containsAll(<String>['دفعات حسب المراحل', 'نصف المبلغ مقدمًا', 'عند الإنجاز', 'حسب الاتفاق']));
    expect(read['tileSize'], containsAll(<String>['صغير حتى 30 سم', 'متوسط نحو 60 سم', 'كبير 120 سم فأكثر']));
  });
}
