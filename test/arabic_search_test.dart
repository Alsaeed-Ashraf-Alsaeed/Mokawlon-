import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data.dart';
import 'package:real_state/data/arabic_text.dart';

/// These cases are the reason the folding exists: each query below is what a
/// user actually types, and each expectation is the category they are looking
/// at on screen. Comparing the raw strings fails every one of them.
void main() {
  List<String> search(String query) {
    final String q = normalizeArabic(query);
    if (q.isEmpty) return jobs;
    return jobs.where((String job) => normalizeArabic(job).contains(q)).toList();
  }

  group('normalizeArabic', () {
    test('folds the alef forms onto ا', () {
      expect(normalizeArabic('إشراف'), normalizeArabic('اشراف'));
      expect(normalizeArabic('أحمد'), normalizeArabic('احمد'));
      expect(normalizeArabic('آلة'), normalizeArabic('اله'));
    });

    test('folds ة onto ه and ى onto ي', () {
      expect(normalizeArabic('صيانة'), normalizeArabic('صيانه'));
      expect(normalizeArabic('مبنى'), normalizeArabic('مبني'));
    });

    test('drops harakat, the shadda and the tatweel', () {
      expect(normalizeArabic('معدّات'), normalizeArabic('معدات'));
      expect(normalizeArabic('مُقَاوِل'), normalizeArabic('مقاول'));
      expect(normalizeArabic('كهربـــائي'), normalizeArabic('كهربائي'));
    });

    test('leaves Latin text and digits alone', () {
      expect(normalizeArabic('Villa 12'), 'Villa 12');
    });
  });

  group('service search', () {
    test('finds إشراف categories when typed without the hamza', () {
      final List<String> results = search('اشراف');
      expect(results, contains('إشراف هندسي'));
      expect(results, contains('إشراف ومتابعة'));
    });

    test('finds تأجير معدّات ثقيلة when typed without the shadda', () {
      expect(search('معدات'), contains('تأجير معدّات ثقيلة'));
    });

    test('matches the entry stored with a leading space', () {
      // ' نقل عفش' — the raw list entry has a leading space, so an untrimmed
      // comparison of the whole string would never match a typed query.
      expect(search('نقل عفش').length, 1);
    });

    test('an empty query returns every category', () {
      expect(search('   ').length, jobs.length);
    });

    test('a query that matches nothing returns nothing', () {
      expect(search('زغللوطة'), isEmpty);
    });
  });
}
