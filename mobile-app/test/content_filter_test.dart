import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/logic/moderation/content_filter.dart';

/// The filter's value is entirely in where it draws the line, so the false
/// positives matter as much as the true ones: a filter that rejects "تشطيب
/// كامل للفيلا" costs a real contractor a job, and one that waves through a
/// slur is the Guideline 1.2 answer failing in front of a reviewer.
void main() {
  group('rejects objectionable text', () {
    test('Arabic obscenity', () {
      expect(ContentFilter.isClean('يا ابن القحبه'), isFalse);
      expect(ContentFilter.isClean('كلام شرموطه'), isFalse);
    });

    test('with the definite article and particles attached', () {
      // How these words are actually typed. Matching the bare stem only would
      // let every one of these through.
      expect(ContentFilter.isClean('القحبه'), isFalse);
      expect(ContentFilter.isClean('الشرموطه'), isFalse);
      expect(ContentFilter.isClean('وسكس'), isFalse);
    });

    test('English obscenity', () {
      expect(ContentFilter.isClean('this is fucking bad'), isFalse);
      expect(ContentFilter.isClean('you bitch'), isFalse);
    });

    test('sees through harakat and alef spelling variants', () {
      // Same word, decorated and spelled differently; normalisation folds both
      // onto the stored form.
      expect(ContentFilter.isClean('شَرْمُوطَة'), isFalse);
      expect(ContentFilter.isClean('شرموطة'), isFalse);
    });

    test('sees through digit substitution', () {
      expect(ContentFilter.isClean('sh1t'), isFalse);
      expect(ContentFilter.isClean('b1tch'), isFalse);
    });

    test('is case insensitive', () {
      expect(ContentFilter.isClean('FUCK'), isFalse);
    });
  });

  group('allows legitimate listings', () {
    test('ordinary construction Arabic', () {
      const List<String> ok = <String>[
        'تشطيب كامل لفيلا دورين في المدينة المنورة',
        'مطلوب مقاول عظم لمشروع سكني',
        'بيع رخام وسيراميك بأسعار منافسة',
        'تركيب كهرباء ومكيفات اسبليت',
        'صيانة مصاعد وأعمال سباكة',
        'ابن العم شريك في المؤسسة',
        // Prefix-stripping must not manufacture a match. Each of these begins
        // with a particle or the definite article and is ordinary trade
        // vocabulary: the crusher, plastering, the pouring, the ladder.
        'الكسارة متوفرة في الموقع',
        'اعمال الكسوة والتشطيب',
        'الصب يبدأ الأسبوع القادم',
        'السلم الخشبي جاهز',
        'بالكامل حسب المواصفات',
        'للبيع مواد بناء مستعملة',
      ];
      for (final String text in ok) {
        expect(ContentFilter.isClean(text), isTrue, reason: text);
      }
    });

    test('English words that merely contain a blocked word', () {
      // Whole-word matching: substring matching would reject every one of
      // these, which is the failure mode that teaches users to distrust it.
      const List<String> ok = <String>[
        'full assessment of the site',
        'class A finishing materials',
        'passage width is 2 metres',
        'analysis of the soil',
        'Scunthorpe project',
      ];
      for (final String text in ok) {
        expect(ContentFilter.isClean(text), isTrue, reason: text);
      }
    });

    test('empty and null are clean', () {
      expect(ContentFilter.isClean(null), isTrue);
      expect(ContentFilter.isClean(''), isTrue);
      expect(ContentFilter.isClean('   '), isTrue);
    });
  });

  group('reporting', () {
    test('reason is Arabic and does not echo the matched word back', () {
      final String? reason = ContentFilter.rejectionReason('يا شرموطه');
      expect(reason, isNotNull);
      expect(reason, contains('غير لائقة'));
      expect(reason, isNot(contains('شرموطه')));
    });

    test('rejectionReasonForAll returns the first problem', () {
      expect(
        ContentFilter.rejectionReasonForAll(<String?>['clean title', 'fuck']),
        isNotNull,
      );
      expect(
        ContentFilter.rejectionReasonForAll(<String?>['clean', 'also clean']),
        isNull,
      );
    });
  });
}
