// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Legal audit issue 15. The owner, 9 December 2026, first-hand: «Sentences that say something the app does not do: fix
// these». The terms promised yearly subscriptions with a three-day refund, a safe-payment guide, an advert deleted when it
// is not updated, a phone number updated from the account, instructions by email, a licence system on the site and answers
// to calls, and let the bots of three named companies in; the policy said every word is filtered and did not name the
// reCAPTCHA the website's SMS code goes through. None of those is true of the app. Each is held out here, each new sentence
// is held in, and the two new sentences that rest on something outside the text are held to it.
//
// Issues 16 and 89 (the owner, the same day: «1-fix them 2-fix it»): the four unfair clauses are fixed, and Articles 7 to 10
// and 13 are in our own words with the same rules.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data.dart' show conditions;
import 'package:real_state/data/privacy_policy.dart' show privacyPolicy;

/// What the terms said and the app does not do, each with what it promised.
const Map<String, String> _gone = <String, String>{
  'نظام الاشتراكات': 'a subscription system',
  'رسوم الاشتراك': 'subscription fees',
  '٣ أيام من تاريخ الدفع': 'a three-day refund',
  'وسائل الدفع الآمنة الموضحة في إرشادات التعامل': 'a safe-payment guide',
  'سيتم حذف الإعلان بشكل تلقائي': 'an advert deleted when not updated',
  'يجب أن تقوم بتحديث رقم جوالك': 'a phone number changed from the account',
  'البريد الإلكتروني': 'instructions by email',
  'نظام التراخيص بالموقع': 'a licence system on the site',
  'الرد على الاتصالات': 'answering calls',
  'Facebook': 'a named company\'s bots',
  'Twitter': 'a named company\'s bots',
};

/// The sentences that say what the app does instead.
const List<String> _said = <String>[
  'المادة الحادية عشر: الخدمات المدفوعة',
  'لا تقدم منصة مقاولون حاليًا أي خدمة مدفوعة أو اشتراك، ولا تأخذ أي رسوم من المستخدمين.',
  'لا تحوّل أي مبلغ قبل التأكد من هوية الطرف الآخر ومن السلعة أو الخدمة',
  'في حال تغيير رقم جوالك المرتبط بالعضوية أو فقدانه، تواصل مع الدعم عبر صفحة الدعم في المنصة.',
  'بعد إيصالها له عبر نظام الإشعارات في المنصة،',
  'شرائح الاتصال وخدمات الاتصالات دون الترخيص اللازم.',
  'لايقوم بالرد على الرسائل في المحادثة',
  'ويستثنى من ذلك محركات البحث العامة في صفحات الموقع الإلكتروني المتاحة للجميع.',
];

void main() {
  group('THE TERMS', () {
    test('say none of what the app does not do', () {
      for (final MapEntry<String, String> e in _gone.entries) {
        expect(conditions.contains(e.key), isFalse, reason: 'the terms promise ${e.value}: «${e.key}»');
      }
      expect(conditions, contains('المادة الثانية عشر: آلية الدفع والتعامل'), reason: 'CONTROL: the text read is the terms');
    });

    test('say what it does instead', () {
      for (final String s in _said) {
        expect(conditions, contains(s));
      }
    });
  });

  // Issue 16. The owner, 9 December 2026: «1-fix them». Four clauses were unfair to the user.
  group('THE TERMS ARE FAIR', () {
    const Map<String, String> unfair = <String, String>{
      'وتتعهد بعدم نشر هذه الوقائع': 'a promise to stay silent online (Articles 4 and 12)',
      'ولا يحق لك الإعتراض': 'a ban with no right to object (Article 2)',
      'دون الحاجة لإخطارك': 'a ban with no notice (Article 2)',
      'الحظر نهائي': 'a final ban (Article 7)',
      'ليس هناك تنبيه قبل الحظر': 'no warning before a ban (Article 7)',
      'من دون ذكر سبب الحذف': 'deletion for no reason (Article 5)',
      'في حال تم رفع بلاغ أو شكوى ضدك': 'a suspension for being reported, not for a violation (Article 4)',
    };
    test('none of the four unfair clauses is left', () {
      for (final MapEntry<String, String> e in unfair.entries) {
        expect(conditions.contains(e.key), isFalse, reason: '${e.value}: «${e.key}»');
      }
    });

    test('a suspension can be objected to on the complaints page, in Articles 2, 4, 7 and 13', () {
      expect(conditions, contains('ولك أن تعترض على الإيقاف عبر صفحة الشكاوى في المنصة، ولا يجوز لك إنشاء حساب آخر ما دام حسابك موقوفًا.'));
      expect(conditions, contains('إذا تبيّن لها بعد المراجعة أنك ارتكبت مخالفة تستحق الإيقاف، ولك أن تعترض على الإيقاف عبر صفحة الشكاوى.'));
      expect(conditions, contains('وقد يُوقف حساب صاحبه، وله أن يعترض على الإيقاف عبر صفحة الشكاوى:'));
      expect(conditions, contains('ولكل من أُوقف حسابه أن يعترض على الإيقاف عبر صفحة الشكاوى في المنصة.'));
      expect(conditions, contains('يحق للمنصة حذف أي محتوى أو إعلان يخالف هذه الاتفاقية أو الأنظمة.'));
    });
  });

  // Issue 89. The owner, 9 December 2026: «2-fix it». Articles 7 to 10 and 13 read as copied from another site, and spoke
  // of replies under an advert, which the app does not have. Same rules, our own words.
  group('ARTICLES 7 TO 10 AND 13 IN OUR OWN WORDS', () {
    test('the copied headings and lines are gone', () {
      for (final String copied in <String>[
        'المادة السابعة: السلع الممنوعة\n',
        'المادة الثامنة: الإعلانات الممنوعه',
        'المادة التاسعة: الردود الممنوعة',
        'المادة العاشرة: الرسائل الخاصة الممنوعة',
        'المادة الثالث عشر: السياسة الأمنية لمقاولون',
        'القائمة التالية تحتوي على أغلب',
        'الإعلان في الردود',
        'ونقوم بحظر من يتجاوب معه',
        'الردود أو من خلال الرسائل الخاصة',
      ]) {
        expect(conditions.contains(copied), isFalse, reason: '«$copied»');
      }
    });

    test('the new articles are there, in order, between Article 6 and Article 14', () {
      final List<String> headings = <String>[
        for (final String line in conditions.split('\n'))
          if (line.startsWith('المادة ')) line,
      ];
      expect(headings, <String>[
        'المادة الأولى : تعريف',
        'المادة الثانية: شروط الاستخدام',
        'المادة الثالثة: المسؤولية',
        'المادة الرابعة: شروط العضوية',
        'المادة الخامسة: شروط إضافة محتوى على المنصة',
        'المادة السادسة: ضوابط الإعلان عن تقديم الخدمات العمالية:',
        'المادة السابعة: السلع والخدمات الممنوعة',
        'المادة الثامنة: الإعلانات الممنوعة',
        'المادة التاسعة: التقييمات والردود عليها',
        'المادة العاشرة: الرسائل الممنوعة في المحادثة',
        'المادة الحادية عشر: الخدمات المدفوعة',
        'المادة الثانية عشر: آلية الدفع والتعامل',
        'المادة الثالث عشر: حماية المنصة ومستخدميها',
        'المادة الرابع عشر: وثيقة الخصوصية',
      ]);
    });

    test('the same rules are still there: a sample from each rewritten article', () {
      for (final String rule in <String>[
        'التسويق الشبكي بكل صوره.',
        'التبغ ومنتجاته.',
        'كل سلعة أو خدمة تحتاج ترخيصًا من الجهة المنظِّمة دون الحصول عليه.',
        'عنوان يخالف مضمون الإعلان، كأن يقول العنوان «شيول للبيع» ويكون الإعلان طلبًا لشيول.',
        'إعلان منسوخ من معلن آخر، كله أو بعضه.',
        'السب والشتم، ولو كان له سبب.',
        'إرسال إعلانات لم يطلبها الطرف الآخر.',
        'التقييم الكاذب: إذا ثبت تواطؤ حسابين على تقييم كاذب يُوقف الحسابان',
        'تلجأ المنصة إلى الجهات المختصة وفق نظام مكافحة الجرائم المعلوماتية.',
        'ولا تقدّم المنصة بيانات أي مستخدم إلا بطلب رسمي من جهة مختصة.',
      ]) {
        expect(conditions, contains(rule));
      }
    });
  });

  group('THE POLICY', () {
    test('says the filter is in most writing fields, not in every one', () {
      expect(privacyPolicy.contains('نرفض نشر الألفاظ غير اللائقة تلقائيًا عند الكتابة'), isFalse);
      expect(privacyPolicy, contains('نرفض الألفاظ غير اللائقة تلقائيًا في أغلب حقول الكتابة'));
    });

    test('names the reCAPTCHA the website\'s SMS code goes through, under Google', () {
      expect(privacyPolicy, contains('تتحقق خدمة Google reCAPTCHA من أنك لست برنامجًا آليًا قبل إرسال الرمز'));
    });
  });

  // Two of the new sentences rest on something outside the text. If that thing changes, the sentence is false again.
  group('WHAT THE NEW SENTENCES REST ON', () {
    test('NO PAID SERVICE: the app carries no payment or in-app purchase package', () {
      final String pubspec = File('pubspec.yaml').readAsStringSync();
      expect(pubspec, contains('flutter_screenutil'), reason: 'CONTROL: the file read is the app\'s pubspec');
      for (final String pay in <String>['in_app_purchase', 'stripe', 'moyasar', 'hyperpay', 'tap_payment', 'pay:', 'paytabs']) {
        expect(pubspec.contains(pay), isFalse, reason: 'a payment package «$pay»: the terms say the platform takes no fee');
      }
    });

    test('SEARCH ENGINES: the website lets every crawler into its public pages', () {
      final String robots = File('../webapp/src/app/robots.ts').readAsStringSync();
      expect(robots, contains('userAgent: "*"'));
      // «allow» as its own word: «disallow: "/"» holds the same letters and shuts the whole site.
      expect(RegExp(r'(?<![a-z])allow: "/"').hasMatch(robots), isTrue, reason: 'the public pages are open to crawlers');
      expect(robots.contains('disallow: "/"'), isFalse, reason: 'the whole site is shut to crawlers');
    });

    test('reCAPTCHA: the website asks for the SMS code behind Google\'s invisible reCAPTCHA', () {
      final String sms = File('../webapp/src/components/auth/smsEngine.ts').readAsStringSync();
      expect(sms, contains('new RecaptchaVerifier('));
    });
  });
}
