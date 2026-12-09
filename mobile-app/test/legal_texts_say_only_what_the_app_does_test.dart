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
  'الإعلان عن شرائح اتصال او خدمات اتصالات من دون الحصول على التراخيص اللازمة.',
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
