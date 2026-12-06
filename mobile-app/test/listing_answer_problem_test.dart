// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE GOODS FORM'S CHECK OF ONE ANSWER (goods E12b, PLAN-E12 §2e): `listingAnswerProblem(field, value, {unwrittenOther})` (lib/data/marketplace/listing_schema.dart), the function behind the goods form's step 2 and
// its step-3 spec rows (`listingSpecProblems`, `listingStepThreeProblems`). It was written at the base of E12 as goods' own third copy of the number gate; E12b folds it onto the shared `specAnswerProblem`
// (the project and property forms' check) and keeps its own two rules: the two FOLDED questions take no «أخرى», and a bare «أخرى» the seller picked in this form is a half-made answer. This file is the
// characterization: it is written and green at the base BEFORE the fold, and the same file is green after it, so what the fold changed (nothing) is the pair of runs, not a claim.
// Real questions of the goods catalogue where one exists (a measure «الحمولة», a «ريال» question «مبلغ التأمين (الضمان)», the required «القدرة», the folded «الحالة» and «نطاق التوصيل»), and a
// synthetic question only where the catalogue has none (a required whole or «ريال» question, a choice that does not list «أخرى»; each is named so). Every expectation is a sentence WRITTEN OUT BY HAND
// from the owner-approved list (S1-S6, the fraction sentence, the shared sentences), never read back from `numberBoxSentence`, `readFormNumber`, `validateSpecField`, `specAnswerProblem` or the function under test.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/form_number_text.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';

/// The first question of the catalogue with [key], whichever type or offer asks it.
SpecField _field(String key) {
  for (final ListingTypeSpec t in kListingTypes.values) {
    for (final ListingOfferType o in ListingOfferType.values) {
      for (final SpecField f in fieldsFor(t, o)) {
        if (f.key == key) return f;
      }
    }
  }
  throw StateError('no question «$key» in the goods catalogue');
}

// The six sentences of the box, whole-number and measure/«ريال» forms, written out.
const String _markWhole = 'اكتب رقمًا صحيحًا بلا فاصلة أو مسافة مثل 4500';
const String _pointWhole = 'اكتب رقمًا صحيحًا بلا نقاط مثل 4500';
const String _markDecimal = 'اكتب 4.5 للكسر أو 4500 للآلاف بلا فاصلة أو مسافة';
const String _pointDecimal = 'نقطة واحدة فقط، اكتب 4.5 للكسر أو 4500 للآلاف';
const String _thousandDot = 'خانتان على الأكثر بعد النقطة، اكتب 4.5 للكسر أو 4500 للآلاف';
const String _trailingZero = 'اكتب 4.5 للكسر بلا صفر أخير أو 4500 للآلاف';
const String _hours = 'ساعات التشغيل';
const String _year = 'سنة الصنع';
const String _tons = 'الحمولة';
const String _deposit = 'مبلغ التأمين (الضمان)';
const String _power = 'القدرة';

/// One row: its title, the question, the answer, whether the seller picked «أخرى» in this form (`unwrittenOther`), and the problem the form says, or null.
typedef _Row = (String, SpecField, Object?, bool, String?);

void main() {
  final SpecField hours = _field('operatingHours');
  final SpecField year = _field('manufactureYear');
  final SpecField tons = _field('capacityTons');
  final SpecField deposit = _field('rentDeposit');
  final SpecField power = _field('powerKva');
  final SpecField condition = _field('condition');
  final SpecField delivery = _field('deliveryScope');
  final SpecField availability = _field('availability');
  final SpecField seller = _field('sellerKind');
  final SpecField attachments = _field('attachmentsIncluded');
  // Synthetic: the catalogue has no REQUIRED whole or «ريال» question, and no plain choice that leaves «أخرى» out of its options.
  const SpecField floors = SpecField(key: 'floorsCount', label: 'عدد الأدوار', kind: SpecKind.integer, min: 1, max: 100, required: true);
  const SpecField earnest = SpecField(key: 'earnestAmount', label: 'مبلغ العربون', kind: SpecKind.decimal, unit: 'ريال', min: 0, max: 1000, required: true);
  const SpecField wall = SpecField(key: 'wallKind', label: 'نوع الجدار', kind: SpecKind.choice, options: <String>['طوب', 'خرسانة']);
  // Synthetic: a FOLDED key that lists «أخرى» itself. No such question exists today; it is the one row that tells the tail's `!other` from the folded arm.
  const SpecField foldedListing = SpecField(key: 'condition', label: 'الحالة', kind: SpecKind.choice, options: <String>['x', 'أخرى']);

  void rows(List<_Row> table) {
    for (final _Row r in table) {
      test(r.$1, () => expect(listingAnswerProblem(r.$2, r.$3, unwrittenOther: r.$4), r.$5));
    }
  }

  group('THE QUESTIONS ARE WHAT THE ROWS SAY THEY ARE', () {
    test('the real questions the rows use are of the kind the rows need', () {
      expect(<SpecKind>[hours.kind, year.kind, tons.kind, deposit.kind, power.kind], <SpecKind>[SpecKind.integer, SpecKind.integer, SpecKind.decimal, SpecKind.decimal, SpecKind.decimal]);
      expect(<String?>[hours.unit, tons.unit, deposit.unit, power.unit], <String?>['ساعة', 'طن', 'ريال', 'ك.ف.أ']);
      expect(<bool>[hours.required, tons.required, deposit.required, power.required, condition.required, delivery.required], <bool>[false, false, false, true, true, true]);
      expect(<String>[hours.label, year.label, tons.label, deposit.label, power.label], <String>[_hours, _year, _tons, _deposit, _power]);
      expect(<bool>[for (final SpecField f in <SpecField>[availability, seller, attachments]) f.options.contains('أخرى')], <bool>[true, true, true], reason: 'the three that LIST «أخرى» themselves');
      expect(wall.options.contains('أخرى'), isFalse);
      expect(<bool>[for (final SpecField f in <SpecField>[condition, delivery]) f.options.contains('أخرى')], <bool>[false, false], reason: 'a folded question lists no «أخرى» today');
      expect(<bool>[for (final SpecField f in <SpecField>[condition, delivery, hours, wall, foldedListing]) listingAcceptsOther(f)], <bool>[false, false, true, true, false]);
    });
  });

  group('R1: THE NUMBER GATE names what the box kept, before the shared check, with the question\'s label', () {
    rows(<_Row>[
      ('whole: «4,5» is named, never 45', hours, '4,5', false, '$_hours: $_markWhole'),
      ('whole: «4 5» (a space that is no grouping) is named', hours, '4 5', false, '$_hours: $_markWhole'),
      ('whole: «1.2.3» is named, never 1.23', hours, '1.2.3', false, '$_hours: $_pointWhole'),
      ('measure: «4,5» is named, never 45', tons, '4,5', false, '$_tons: $_markDecimal'),
      ('measure: «1.2.3» is named', tons, '1.2.3', false, '$_tons: $_pointDecimal'),
      ('measure: «2.500» is named, never 2.5', tons, '2.500', false, '$_tons: $_trailingZero'),
      ('«ريال»: «4,5» is named', deposit, '4,5', false, '$_deposit: $_markDecimal'),
      ('«ريال»: «10.000» is named, never ten', deposit, '10.000', false, '$_deposit: $_thousandDot'),
      ('«ريال»: a stored NUMBER 10.125 is named too (a number, not a text)', deposit, 10.125, false, '$_deposit: $_thousandDot'),
      ('the gate speaks before the range: «4,5» in a question whose range it would pass is still named', year, '4,5', false, '$_year: $_markWhole'),
    ]);
  });

  group('R2: THE NUMBER GATE passes what the box reads, and a text that is no number keeps the shared sentence', () {
    rows(<_Row>[
      ('whole: the int 4500 passes', hours, 4500, false, null),
      ('whole: a text «4500» passes', hours, '4500', false, null),
      ('whole: a text «4500.» (a bare point) is whole and passes', hours, '4500.', false, null),
      ('measure: 2.5 and 4.0 pass', tons, 2.5, false, null),
      ('measure: a double 4.0 is a number of any shape in a decimal question', tons, 4.0, false, null),
      ('«ريال»: 10.5 passes (two places)', deposit, 10.5, false, null),
      ('«ريال»: the int 10000 passes (a clean grouping the box read)', deposit, 10000, false, null),
      ('«ريال»: a text of a grouping the box would have read, «10,000», keeps the shared sentence (the box never keeps it as a text)', deposit, '10,000', false, '$_deposit: أدخل رقمًا صحيحًا'),
      ('whole: «abc» keeps the shared sentence', hours, 'abc', false, '$_hours: أدخل رقمًا صحيحًا'),
      ('measure: «abc» keeps the shared sentence', tons, 'abc', false, '$_tons: أدخل رقمًا صحيحًا'),
    ]);
  });

  group('R3: THE FRACTION GATE refuses a fraction in a whole question, after the min and max sentences', () {
    rows(<_Row>[
      ('4500.5 is a fraction', hours, 4500.5, false, '$_hours: أدخل رقمًا صحيحًا بلا كسور'),
      ('a DOUBLE 4.0 is a fraction («4.000» typed is a thousand written with a dot, never 4)', hours, 4.0, false, '$_hours: أدخل رقمًا صحيحًا بلا كسور'),
      ('a text «4.000» is a fraction', hours, '4.000', false, '$_hours: أدخل رقمًا صحيحًا بلا كسور'),
      ('a text «4500.0» is a fraction', hours, '4500.0', false, '$_hours: أدخل رقمًا صحيحًا بلا كسور'),
      ('a stored 2018.7 year is a fraction', year, 2018.7, false, '$_year: أدخل رقمًا صحيحًا بلا كسور'),
      ('a fraction over the max says the MAX sentence first', hours, 200000.5, false, '$_hours: أعلى قيمة 200000'),
      ('a fraction under the min says the MIN sentence first', year, 1949.5, false, '$_year: أقل قيمة 1950'),
      ('a whole number over the max says the max sentence', hours, 200001, false, '$_hours: أعلى قيمة 200000'),
    ]);
  });

  group('R4: A BLANK TEXT has no reading, so a number question lets it through when it is optional and asks for it when it is required', () {
    rows(<_Row>[
      ('optional whole: an empty String passes', hours, '', false, null),
      ('optional whole: spaces pass', hours, '   ', false, null),
      ('optional whole: null passes', hours, null, false, null),
      ('optional measure: spaces pass', tons, '  ', false, null),
      ('optional «ريال»: an empty String passes', deposit, '', false, null),
      ('REQUIRED measure («القدرة»): an empty String asks for it', power, '', false, 'اكتب القدرة'),
      ('REQUIRED measure: spaces ask for it', power, '   ', false, 'اكتب القدرة'),
      ('REQUIRED measure: null asks for it', power, null, false, 'اكتب القدرة'),
      ('REQUIRED whole (synthetic): spaces ask for it', floors, '   ', false, 'اكتب عدد الأدوار'),
      ('REQUIRED «ريال» (synthetic): an empty String asks for it', earnest, '', false, 'اكتب مبلغ العربون'),
    ]);
  });

  group('R5: THE TWO FOLDED QUESTIONS take no «أخرى»: the board filters on what they fold to', () {
    rows(<_Row>[
      ('«الحالة»: a written «أخرى: شيء» is refused', condition, 'أخرى: شيء', false, 'الحالة: اختر من القائمة'),
      ('«الحالة»: a written «أخرى: شيء» is refused when the seller picked «أخرى» in the form too', condition, 'أخرى: شيء', true, 'الحالة: اختر من القائمة'),
      ('«الحالة»: a bare «أخرى» is refused', condition, 'أخرى', false, 'الحالة: اختر من القائمة'),
      ('«نطاق التوصيل»: a written «أخرى: شيء» is refused', delivery, 'أخرى: شيء', false, 'نطاق التوصيل: اختر من القائمة'),
      ('«نطاق التوصيل»: a bare «أخرى» with unwrittenOther is refused as not in the list, not as half made', delivery, 'أخرى', true, 'نطاق التوصيل: اختر من القائمة'),
      ('«الحالة»: an option passes', condition, 'جديد', false, null),
      ('«نطاق التوصيل»: an option passes', delivery, 'داخل المدينة', true, null),
      ('«الحالة»: a word that is no option is refused', condition, 'x', false, 'الحالة: اختر من القائمة'),
      ('«الحالة»: nothing, required, asks to choose', condition, null, false, 'اختر الحالة'),
    ]);
  });

  group('R6: A BARE «أخرى» THE SELLER PICKED IN THIS FORM is a half-made answer; a written one, and one not picked in this form, are not', () {
    rows(<_Row>[
      ('a question that LISTS «أخرى»: the bare word is a good answer when it was not picked in this form (an old row)', availability, 'أخرى', false, null),
      ('a question that LISTS «أخرى»: the bare word picked in this form is half made', availability, 'أخرى', true, 'التوفر: اكتب ما تقصده في «أخرى»'),
      ('a question that lists «أخرى»: a written «أخرى: شيء» passes whichever way', availability, 'أخرى: شيء', true, null),
      ('a question that lists «أخرى»: an option passes', availability, 'متوفر الآن', true, null),
      ('another that lists it: the bare word picked in this form is half made', seller, 'أخرى', true, 'صفة المعلن: اكتب ما تقصده في «أخرى»'),
      ('a multi-choice that holds the bare word, picked in this form, is half made', attachments, <String>['كسارة', 'أخرى'], true, 'الملحقات المرفقة: اكتب ما تقصده في «أخرى»'),
      ('a multi-choice that holds the bare word, not picked in this form, passes (it is a listed option)', attachments, <String>['كسارة', 'أخرى'], false, null),
      ('a multi-choice with a written «أخرى: مكنسة» passes', attachments, <String>['كسارة', 'أخرى: مكنسة'], true, null),
      ('a written «أخرى» longer than the cap is refused with the shared sentence', availability, 'أخرى: ${'ب' * 101}', true, 'التوفر: نص «أخرى» أطول من المسموح'),
      ('a written «أخرى: » with nothing after the colon says to write it', availability, 'أخرى: ', false, 'التوفر: اكتب ما تقصده في «أخرى»'),
    ]);
  });

  group('R7: A QUESTION THAT DOES NOT LIST «أخرى» takes «أخرى: …» as a good answer, and the shared check refuses its bare form either way', () {
    rows(<_Row>[
      ('a written «أخرى: شيء» passes', wall, 'أخرى: شيء', false, null),
      ('a written «أخرى: شيء» passes when picked in this form', wall, 'أخرى: شيء', true, null),
      ('the bare word, picked in this form, says to write it', wall, 'أخرى', true, 'نوع الجدار: اكتب ما تقصده في «أخرى»'),
      ('the bare word, not picked in this form, says the same (it is no option, so it is half made)', wall, 'أخرى', false, 'نوع الجدار: اكتب ما تقصده في «أخرى»'),
      ('an option passes', wall, 'طوب', false, null),
      ('a word that is no option is refused', wall, 'زجاج', false, 'نوع الجدار: اختر من القائمة'),
    ]);
  });

  group('R8: A FOLDED KEY THAT LISTS «أخرى» (synthetic) stays out of the tail: the tail is for the questions that take an «أخرى»', () {
    rows(<_Row>[
      ('its bare «أخرى» is an option, and picking it in this form is NOT half made (the form draws no box for a folded question)', foldedListing, 'أخرى', true, null),
      ('the same, not picked in this form', foldedListing, 'أخرى', false, null),
      ('its written «أخرى: شيء» is still refused', foldedListing, 'أخرى: شيء', true, 'الحالة: اختر من القائمة'),
    ]);
  });

  group('R9: THE FOLD IS SAFE ONLY WHILE NO FOLDED QUESTION IS A NUMBER QUESTION', () {
    test('the folded set is exactly «الحالة» and «نطاق التوصيل», and every question asked under those keys is a choice that is no number box', () {
      expect(kListingFoldedKeys, <String>{'condition', 'deliveryScope'});
      int scanned = 0;
      for (final ListingTypeSpec t in kListingTypes.values) {
        for (final ListingOfferType o in ListingOfferType.values) {
          for (final SpecField f in fieldsFor(t, o)) {
            if (!kListingFoldedKeys.contains(f.key)) continue;
            scanned++;
            expect(specNumberKind(f), isNull, reason: '${f.key} is asked under ${t.key} / ${o.name}');
            expect(f.kind, SpecKind.choice, reason: f.key);
            expect(listingAcceptsOther(f), isFalse, reason: f.key);
          }
        }
      }
      expect(scanned, greaterThan(100), reason: 'the scan reached the folded questions of every type and offer, not an empty set');
    });
  });
}
