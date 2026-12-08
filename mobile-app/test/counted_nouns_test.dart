// منصة مقاولون — a count says its noun as Arabic counts it: «دورة مياه واحدة», «دورتا مياه», «5 دورات مياه», «11 دورة مياه» (F-sweep F29).
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A property card read «1 دورات مياه» and «2 غرف»; the services search «1 نتيجة»; an ideabook «2 صورة»; the code page «بعد 5 ثانية»;
// the blocked-accounts note «2 حسابات محظورة … ينشرونه». Each printed a digit before one fixed form of the noun. They go through
// `arabicCount` now: one and two are phrases of their own, without the digit; three to ten the plural; eleven up the accusative
// singular; a hundred and up with a zero ending the singular again.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/portfolio_api.dart' show kMaxPortfolioPhotos;
import 'package:real_state/data/arabic_count.dart';
import 'package:real_state/data/marketplace/listing_schema.dart' show kMaxListingImages, kMinListingImages;
import 'package:real_state/data/models/asked_service_model.dart' show kMaxRequestImages;
import 'package:real_state/data/models/idea_model.dart' show kMaxIdeabookItems, kMaxIdeabooks;
import 'package:real_state/data/models/project.dart' show kMaxProjectPhotos;
import 'package:real_state/data/models/sponsored_ad_model.dart' show kMaxAdImages;
import 'package:real_state/data/properties/property_schema.dart' show kMaxPropertyImages, kMinPropertyImages;
import 'package:real_state/logic/listings_cubit/listings_cubit.dart' show ListingsCubit;
import 'package:real_state/logic/properties_cubit/properties_cubit.dart' show PropertiesCubit;
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/ui/widgets/properties/property_card.dart' show propertyMetaLine;

Property _ad(Map<String, dynamic> specs, {double area = 0}) => Property.fromJson(<String, dynamic>{
      'title': 'شقة للاختبار',
      'description': 'وصف للاختبار',
      'ownerPhone': '+966500000001',
      'advertiserRole': 'owner',
      'propertyType': 'apartment',
      'offerType': 'sale',
      'offerGroup': 'sale',
      'city': 'الرياض',
      'price': 850000,
      'area': area,
      'specs': specs,
    }, id: 'p1');

void main() {
  group('a property card\'s line', () {
    test('THE WRONG PICK: one bathroom and one room are «دورة مياه واحدة» and «غرفة واحدة», not «1 دورات مياه» and «1 غرف»', () {
      final String line = propertyMetaLine(_ad(<String, dynamic>{'rooms': 1, 'bathrooms': 1}));
      expect(line, 'غرفة واحدة · دورة مياه واحدة');
      expect(line, isNot(contains('1 ')));
    });
    test('each count of rooms, bedrooms, bathrooms and floors', () {
      const Map<int, List<String>> want = <int, List<String>>{
        2: <String>['غرفتان', 'غرفتا نوم', 'دورتا مياه', 'دوران'],
        3: <String>['3 غرف', '3 غرف نوم', '3 دورات مياه', '3 أدوار'],
        10: <String>['10 غرف', '10 غرف نوم', '10 دورات مياه', '10 أدوار'],
        11: <String>['11 غرفة', '11 غرفة نوم', '11 دورة مياه', '11 دورًا'],
        100: <String>['100 غرفة', '100 غرفة نوم', '100 دورة مياه', '100 دور'],
      };
      for (final MapEntry<int, List<String>> e in want.entries) {
        final int n = e.key;
        expect(propertyMetaLine(_ad(<String, dynamic>{'rooms': n, 'bathrooms': n})), '${e.value[0]} · ${e.value[2]}', reason: 'rooms $n');
        expect(propertyMetaLine(_ad(<String, dynamic>{'bedrooms': n})), e.value[1], reason: 'bedrooms $n');
        expect(propertyMetaLine(_ad(<String, dynamic>{'floors': n})), e.value[3], reason: 'floors $n');
      }
    });
    test('a count of 0, or none, still drops out; the area follows', () {
      expect(propertyMetaLine(_ad(<String, dynamic>{'rooms': 0, 'bathrooms': 2}, area: 180)), 'دورتا مياه · 180 م²');
      expect(propertyMetaLine(_ad(<String, dynamic>{})), '');
    });
  });

  test('the other counts, each at 1, 2, 5, 11 and 100', () {
    final Map<String Function(int), List<String>> want = <String Function(int), List<String>>{
      resultsCount: <String>['نتيجة واحدة', 'نتيجتان', '5 نتائج', '11 نتيجة', '100 نتيجة'],
      photosCount: <String>['صورة واحدة', 'صورتان', '5 صور', '11 صورة', '100 صورة'],
      savedPhotosCount: <String>['صورة واحدة محفوظة', 'صورتان محفوظتان', '5 صور محفوظة', '11 صورة محفوظة', '100 صورة محفوظة'],
      ideabooksCount: <String>['دفتر واحد', 'دفتران', '5 دفاتر', '11 دفترًا', '100 دفتر'],
      secondsLeftCount: <String>['ثانية واحدة', 'ثانيتين', '5 ثوانٍ', '11 ثانية', '100 ثانية'],
    };
    for (final MapEntry<String Function(int), List<String>> e in want.entries) {
      expect(<int>[1, 2, 5, 11, 100].map(e.key).toList(), e.value);
    }
  });

  test('the ideabook delete dialog: a book with none says only that it goes; one with some names them, counted', () {
    expect(ideabookDeleteWarning(0), 'سيُحذف الدفتر. لا يمكن التراجع.');
    expect(ideabookDeleteWarning(1), 'سيُحذف الدفتر وصورة واحدة محفوظة فيه. لا يمكن التراجع.');
    expect(ideabookDeleteWarning(2), 'سيُحذف الدفتر وصورتان محفوظتان فيه. لا يمكن التراجع.');
    expect(ideabookDeleteWarning(5), 'سيُحذف الدفتر و5 صور محفوظة فيه. لا يمكن التراجع.');
  });

  test('the blocked-accounts note: the count and the verb agree', () {
    expect(blockedAccountsNote(1), 'حساب واحد محظور — لا يظهر لك ما ينشره.');
    expect(blockedAccountsNote(2), 'حسابان محظوران — لا يظهر لك ما ينشرانه.');
    expect(blockedAccountsNote(5), '5 حسابات محظورة — لا يظهر لك ما ينشرونه.');
    expect(blockedAccountsNote(11), '11 حسابًا محظورًا — لا يظهر لك ما ينشرونه.');
  });

  test('THE WRONG PICK, the ceilings: after «أحدث» the dual is genitive, «أحدث صورتين»; twenty books are «20 دفترًا», not «20 دفاتر»', () {
    expect(<int>[1, 2, 5, 11].map((int n) => photosCount(n, oblique: true)).toList(), <String>['صورة واحدة', 'صورتين', '5 صور', '11 صورة']);
    expect(photosCount(2), 'صورتان', reason: 'the subject keeps its dual');
    expect(ideabooksCount(kMaxIdeabooks), '$kMaxIdeabooks دفترًا');
    expect(_offenders(<String, List<String>>{
      'lib/ui/pages/ideabooks_page.dart': <String>["      showAlertToast('وصلت إلى الحد الأقصى \$kMaxIdeabooks دفاتر', context);"],
    }), <String>['lib/ui/pages/ideabooks_page.dart: \$kMaxIdeabooks دفاتر']);
  });

  test('NO NUMBER IN lib/ IS PRINTED STRAIGHT BEFORE A NOUN, outside the named ones: each of those is right for its value', () {
    final Map<String, List<String>> files = <String, List<String>>{
      for (final File f in Directory('lib').listSync(recursive: true).whereType<File>())
        if (f.path.endsWith('.dart')) f.path: f.readAsLinesSync(),
    };
    expect(files.length, greaterThan(300), reason: 'CONTROL: the scan reads the app, run from mobile-app/');
    expect(_offenders(files), isEmpty, reason: 'count it with arabicCount (data/arabic_count.dart), or name it above with why its form is right');
    final Set<String> found = _found(files);
    for (final String named in _fixedForms.keys) {
      expect(found, contains(named), reason: '$named is gone: drop it from the list');
    }
  });

  test('the constants the named ones print sit in the bucket their noun is written for', () {
    for (final int n in <int>[kMaxAdImages, kMinPropertyImages, kMaxPropertyImages, kMaxListingImages, kMaxProjectPhotos, kMaxRequestImages,
        kMaxPortfolioPhotos, PropertiesCubit.maxPendingPerUser, ListingsCubit.maxPendingPerUser]) {
      expect(n, inInclusiveRange(3, 10), reason: '«$n صور/إعلانات/عروض» is the plural of three to ten');
    }
    expect(kMinListingImages, 1, reason: 'the «صور» branch is never reached while it is 1, which says «صورة واحدة»');
    expect(kMaxIdeabookItems % 100, greaterThanOrEqualTo(11), reason: '«$kMaxIdeabookItems صورة»: eleven to ninety-nine take the singular');
  });
}

/// A number printed straight before a noun («'$n صور'») is right for one bucket of numbers only. Each left is named, with why.
const Map<String, String> _fixedForms = <String, String>{
  'lib/ui/pages/listing_form_page.dart: \$kMinListingImages صور': 'a branch for kMinListingImages other than 1; it is 1 (tested)',
  'lib/data/marketplace/listing_form_plan.dart: \$kMinListingImages صور': 'a branch for kMinListingImages other than 1; it is 1 (tested)',
  'lib/data/marketplace/listing_form_plan.dart: \$kMaxListingImages صور': 'kMaxListingImages is 3 to 10 (tested)',
  'lib/data/marketplace/listing_form_plan.dart: \$min أحرف': 'the title\'s least, five',
  'lib/data/marketplace/listing_form_plan.dart: \$max حرف': 'the description\'s most, 2000: a round hundred takes the singular',
  'lib/ui/pages/project_milestones_page.dart: \$_who طلب': 'a name, not a number',
  'lib/ui/pages/sponsored_ad_form_page.dart: \$kMaxAdImages صور': 'kMaxAdImages is 3 to 10 (tested)',
  'lib/ui/pages/property_form_page.dart: \$kMinPropertyImages صور': 'kMinPropertyImages is 3 to 10 (tested)',
  'lib/ui/pages/property_form_page.dart: \${_Limits.titleMin} أحرف': 'the title\'s least, five',
  'lib/ui/pages/property_form_page.dart: \$max حرف': 'the description\'s 2000 and the rights notes\' 500: round hundreds take the singular',
  'lib/ui/pages/property_form_page.dart: \${PropertiesCubit.maxPendingPerUser} إعلانات': 'maxPendingPerUser is 3 to 10 (tested)',
  'lib/ui/widgets/reviews/review_widgets.dart: \$kMaxReviewBodyChars حرف': '400: a round hundred takes the singular',
  'lib/data/projects/request_draft_rules.dart: \$kRequestDetailsMaxChars حرف': '4000: a round thousand takes the singular',
  'lib/data/models/project.dart: \$n صور': 'reached for three to kMaxProjectPhotos only: one shows nothing, two is «صورتان»',
  'lib/logic/listings_cubit/listings_cubit.dart: \$maxPendingPerUser عروض': 'maxPendingPerUser is 3 to 10 (tested)',
  'lib/ui/widgets/chat/deal_strip.dart: \$count إعلانات': 'three to five: two has its own words, and a person is matched to at most five ads',
  'lib/ui/widgets/profile/project_photos_editor.dart: \$kMaxProjectPhotos صور': 'kMaxProjectPhotos is 3 to 10 (tested)',
  'lib/ui/widgets/profile/profile_rating_card.dart: \$n تقييمات': 'its own buckets (the rating lane\'s ratingsCounted)',
  'lib/ui/widgets/profile/profile_rating_card.dart: \$n تقييم': 'its own buckets (the rating lane\'s ratingsCounted)',
  'lib/ui/widgets/request/site_photos.dart: \${widget.maxImages} صور': 'every caller passes a ceiling of 3 to 10 (tested)',
  'lib/ui/widgets/ideas/save_to_ideabook_sheet.dart: \$kMaxIdeabookItems صورة': 'kMaxIdeabookItems takes the singular (tested)',
};

final RegExp _numberBeforeNoun = RegExp(r'(\$(?:\{[^}]+\}|[A-Za-z_][A-Za-z_0-9.]*)) '
    r'(صورة|صور|نتيجة|نتائج|ثانية|ثوان|دفتر|دفاتر|غرف|غرفة|دورات مياه|دورة مياه|أدوار|دور|حسابات|حساب|عرض|عروض|يوم|أيام|ساعة|ساعات|'
    r'دقيقة|دقائق|تقييم|تقييمات|مقاول|مقاولين|مشروع|مشاريع|طلب|طلبات|إعلان|إعلانات|سلعة|سلع|رسالة|رسائل|مرة|مرات|بلاغ|بلاغات|شهر|أشهر|'
    r'ملف|ملفات|حرف|أحرف)(?![ء-ْ])');

Set<String> _found(Map<String, List<String>> files) => <String>{
      for (final MapEntry<String, List<String>> f in files.entries)
        if (f.key != 'lib/data/arabic_count.dart')
          for (final String line in f.value)
            if (!line.trimLeft().startsWith('//'))
              for (final RegExpMatch m in _numberBeforeNoun.allMatches(line)) '${f.key}: ${m[1]} ${m[2]}',
    };

List<String> _offenders(Map<String, List<String>> files) =>
    <String>[for (final String hit in _found(files)) if (!_fixedForms.containsKey(hit)) hit]..sort();
