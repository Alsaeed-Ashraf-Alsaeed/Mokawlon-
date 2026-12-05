// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE ONE CHECK OF A NUMBER QUESTION'S ANSWER (goods E10, PLAN-E10 §2e T1): `specAnswerProblem(field, value)` (lib/data/catalogue/spec_answer_problem.dart), moved verbatim from pathwalk's
// `propertyAnswerProblem`, and the project form's step rules (`requestProblems`) that now call it. Real questions of the project catalogue: «solarMonthlyBill» (a «ريال» question: money),
// «solarCapacityKw» (a measure) and «solarBackupHours» / «bathroomCount» (whole numbers). Every expectation is a sentence WRITTEN OUT BY HAND from the owner-approved list (S1, S3, S5 and
// their whole-number and measure forms), never read back from `numberBoxSentence`, `readFormNumber`, `validateSpecField` or the function under test, so a change of a word shows here.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/photo_uploads.dart';
import 'package:real_state/data/catalogue/spec_answer_problem.dart';
import 'package:real_state/data/projects/project_schema.dart';
import 'package:real_state/data/projects/request_draft_rules.dart';

SpecField _field(String type, String key) => fieldsFor(kProjectTypes[type]!, ProjectScope.supplyAndInstall).firstWhere((SpecField f) => f.key == key);

const String _bill = 'متوسط فاتورة الكهرباء الشهرية';
const String _kw = 'قدرة النظام المطلوبة';
const String _hours = 'ساعات التشغيل من البطاريات';
const String _baths = 'عدد دورات المياه';

void main() {
  final SpecField bill = _field('solar', 'solarMonthlyBill');
  final SpecField kw = _field('solar', 'solarCapacityKw');
  final SpecField hours = _field('solar', 'solarBackupHours');
  final SpecField baths = _field('bathroom', 'bathroomCount');
  final SpecField kind = _field('bathroom', 'propertyKind');

  void rows(List<(String, SpecField, Object?, String?)> table) {
    for (final (String, SpecField, Object?, String?) r in table) {
      test(r.$1, () => expect(specAnswerProblem(r.$2, r.$3), r.$4));
    }
  }

  group('T1a: the check names a text the box kept, and a number it would read as another', () {
    rows(<(String, SpecField, Object?, String?)>[
      ('«ريال»: «4,5» is named, never 45', bill, '4,5', '$_bill: اكتب 4.5 للكسر أو 4500 للآلاف بلا فاصلة أو مسافة'),
      ('«ريال»: «1.2.3» is named, never 1.23', bill, '1.2.3', '$_bill: نقطة واحدة فقط، اكتب 4.5 للكسر أو 4500 للآلاف'),
      ('«ريال»: «10.000» is named, never ten', bill, '10.000', '$_bill: خانتان على الأكثر بعد النقطة، اكتب 4.5 للكسر أو 4500 للآلاف'),
      ('«ريال»: a stored NUMBER 10.125 is named too (a number, not a text)', bill, 10.125, '$_bill: خانتان على الأكثر بعد النقطة، اكتب 4.5 للكسر أو 4500 للآلاف'),
      ('measure: «2.500» is named, never 2.5', kw, '2.500', '$_kw: اكتب 4.5 للكسر بلا صفر أخير أو 4500 للآلاف'),
      ('measure: «4,5» is named, never 45', kw, '4,5', '$_kw: اكتب 4.5 للكسر أو 4500 للآلاف بلا فاصلة أو مسافة'),
      ('whole: «4,5» is named, never 45', hours, '4,5', '$_hours: اكتب رقمًا صحيحًا بلا فاصلة أو مسافة مثل 4500'),
      ('whole: «1.2.3» is named, never 1.23', hours, '1.2.3', '$_hours: اكتب رقمًا صحيحًا بلا نقاط مثل 4500'),
    ]);
  });

  group('T1b: a fraction in a whole-number question is refused, a whole number is not', () {
    rows(<(String, SpecField, Object?, String?)>[
      ('a DOUBLE 2.5', hours, 2.5, '$_hours: أدخل رقمًا صحيحًا بلا كسور'),
      ('a DOUBLE 4.0 («4.000» typed is a thousand written with a dot, never 4)', hours, 4.0, '$_hours: أدخل رقمًا صحيحًا بلا كسور'),
      ('a text «2.5»', hours, '2.5', '$_hours: أدخل رقمًا صحيحًا بلا كسور'),
      ('a text «4.000»', hours, '4.000', '$_hours: أدخل رقمًا صحيحًا بلا كسور'),
      ('the int 6 passes', hours, 6, null),
      ('a text «45.» (a bare point) is whole and passes', hours, '45.', null),
    ]);
  });

  group('T1c: a clean number, a text that is no number, a missing answer, and «أخرى»', () {
    rows(<(String, SpecField, Object?, String?)>[
      ('«ريال»: 4500.5 passes', bill, 4500.5, null),
      ('measure: 2.5 passes', kw, 2.5, null),
      ('measure: «abc» keeps the shared sentence', kw, 'abc', '$_kw: أدخل رقمًا صحيحًا'),
      ('an optional question left empty passes', bill, null, null),
      ('a REQUIRED whole question left empty says it is required', baths, null, 'اكتب عدد دورات المياه'),
      ('a REQUIRED whole question holding 2.5 is refused as a fraction', baths, 2.5, '$_baths: أدخل رقمًا صحيحًا بلا كسور'),
      ('a clean grouping reaches the gate as the NUMBER 10000 (the box reads it), and passes', bill, 10000, null),
      // The box never keeps «10,000» as a text (it reads it), so a text of that shape comes only from an old or hand-made draft: it keeps the shared sentence, and is never sent.
      ('a «10,000» that is a TEXT keeps the shared generic sentence', bill, '10,000', '$_bill: أدخل رقمًا صحيحًا'),
      ('a text from an old draft, «4500.5», is a number', bill, '4500.5', null),
      ('a whole text from an old draft, «6», is a number', hours, '6', null),
      ('a range sentence is still the shared one: 100 hours', hours, 100, '$_hours: أعلى قيمة 72'),
      // The project form's «أخرى» answers flow through this check now (R88): the shared function allows them, as pathwalk's body does.
      ('«أخرى: شيء» is a good answer to a choice question', kind, 'أخرى: شيء', null),
    ]);
  });

  group('T1d: the project form\'s step rules carry each, in catalogue order, as the page shows it', () {
    List<RequestProblem> problems(Map<String, dynamic> specs) => requestProblems(
          spec: kProjectTypes['solar'],
          scope: ProjectScope.supplyAndInstall,
          specs: specs,
          cityChosen: true,
          lat: null,
          lng: null,
          budgetMin: '200000',
          budgetMax: '400000',
          trades: kProjectTypes['solar']!.trades.take(1).toList(),
          details: 'تركيب ألواح شمسية لفيلا في الرياض وربطها بالشبكة',
          sitePhotos: const <PickedPhoto>[],
          inspiration: const <PickedPhoto>[],
          creating: true,
          rejects: (String _) => null,
        );

    final Map<String, dynamic> answered = <String, dynamic>{
      'solarSubType': 'نظام مربوط بالشبكة',
      'propertyKind': 'شقة',
      'propertyStatus': 'مسكون حالياً',
      'startWindow': 'خلال أسبوع',
      'materialsBy': 'على المقاول بالكامل',
    };

    test('a kept text and a fraction are each a problem of their own question, in the catalogue\'s order', () {
      expect(
        problems(<String, dynamic>{...answered, 'solarBatteries': true, 'solarMonthlyBill': '4,5', 'solarCapacityKw': '2.500', 'solarBackupHours': 2.5}),
        <RequestProblem>[
          const RequestProblem(RequestField.spec, '$_bill: اكتب 4.5 للكسر أو 4500 للآلاف بلا فاصلة أو مسافة', specKey: 'solarMonthlyBill'),
          const RequestProblem(RequestField.spec, '$_kw: اكتب 4.5 للكسر بلا صفر أخير أو 4500 للآلاف', specKey: 'solarCapacityKw'),
          const RequestProblem(RequestField.spec, '$_hours: أدخل رقمًا صحيحًا بلا كسور', specKey: 'solarBackupHours'),
        ],
      );
    });

    test('the same answers, read clean, hold nothing', () {
      expect(problems(<String, dynamic>{...answered, 'solarBatteries': true, 'solarMonthlyBill': 4500.5, 'solarCapacityKw': 2.5, 'solarBackupHours': 6}), isEmpty);
    });

    test('a follow-up behind a «لا» holds nothing, even one that holds a kept text', () {
      expect(problems(<String, dynamic>{...answered, 'solarBatteries': false, 'solarBackupHours': '4,5'}), isEmpty);
    });
  });
}
