// «الموافقة على الشروط» on every sign-up of the API build (owner, 22 October
// 2026): the sign-in page's new-account step (the wall) asks for it as the
// signup pages do, and nothing is sent until it is given; the row names and
// links both texts, because the acceptance A3 records is of both.
import 'dart:convert';
import 'dart:math' show max;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data.dart' show termsVersion;
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/auth_api.dart';
import 'package:real_state/data/api/me_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/privacy_policy.dart' show privacyPolicyVersion;
import 'package:real_state/logic/auth_cubit/auth_cubit.dart';
import 'package:real_state/ui/pages/privacy_policy_page.dart';
import 'package:real_state/ui/pages/signup_wall_page.dart';
import 'package:real_state/ui/pages/terms_page.dart';
import 'package:real_state/ui/widgets/auth/auth_widgets.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
http.Response _ok(Object body) => http.Response(jsonEncode(body), 200, headers: _json);

/// The API's side of a new number's registration: A3, then B1.
class _Api {
  final List<http.Request> requests = <http.Request>[];
  late final ApiClient client = ApiClient(
    baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: MemoryTokenStore(),
    client: MockClient((http.Request req) async {
      requests.add(req);
      if (req.url.path.endsWith('/auth/register')) {
        return _ok(<String, dynamic>{'accountId': '01a0-new', 'isNew': true, 'accessToken': 'acc', 'accessExpiresIn': 900,
          'refreshToken': 'ref', 'refreshValidUntil': '2027-01-01T00:00:00.000Z'});
      }
      return _ok(<String, dynamic>{'id': '01a0-new', 'slug': 'سالم', 'name': 'سالم', 'role': 'customer', 'city': null,
        'imageUrl': '', 'aboutMe': '', 'verificationStatus': 'unverified', 'nafathVerified': false,
        'createdAt': '2026-10-22T10:00:00.000Z', 'contractor': null});
    }),
  );
  AuthCubit cubit() => AuthCubit(otpChallenge: OtpChallenge())
    ..authApi = AuthApi(client)
    ..meApi = MeApi(client)
    ..lastVerify = const VerifyOutcome.newNumber('tkt-wall', null);
  Iterable<http.Request> get registrations => requests.where((http.Request r) => r.url.path.endsWith('/auth/register'));
}

/// The cubit above the app, as `main.dart` provides it, so a pushed page reaches it.
Future<void> _pump(WidgetTester tester, Widget home, [AuthCubit? cubit]) {
  final Widget app = ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(textDirection: TextDirection.rtl, child: home),
    ),
  );
  return tester.pumpWidget(cubit == null ? app : BlocProvider<AuthCubit>.value(value: cubit, child: app));
}

/// The checkbox of one row: the wall has two, the terms and the age (legal issue 29-a).
Finder _box(Type row) => find.descendant(of: find.byType(row), matching: find.byType(Checkbox));

/// The wall, pushed from a page that keeps what it pops with.
Future<List<Object?>> _pumpWall(WidgetTester tester, AuthCubit cubit) async {
  final List<Object?> popped = <Object?>[];
  await _pump(tester, Builder(builder: (BuildContext context) => Scaffold(body: Center(child: TextButton(
    onPressed: () async => popped.add(await Navigator.of(context).push<bool>(
        MaterialPageRoute<bool>(builder: (_) => const SignupWallPage(phone: '+966552180149')))),
    child: const Text('open'),
  )))), cubit);
  await tester.tap(find.text('open'));
  await tester.pumpAndSettle();
  return popped;
}

void main() {
  testWidgets('the row names both texts, and each link opens its own', (WidgetTester tester) async {
    final List<String> opened = <String>[];
    final List<bool> ticked = <bool>[];
    await _pump(tester, Scaffold(body: AuthTermsRow(
      value: false,
      onChanged: ticked.add,
      onShowTerms: () => opened.add('terms'),
      onShowPrivacy: () => opened.add('privacy'),
    )));
    expect(find.text('أوافق على الشروط والأحكام وسياسة الخصوصية', findRichText: true), findsOneWidget);
    await tester.tapOnText(find.textRange.ofSubstring('سياسة الخصوصية'));
    await tester.tapOnText(find.textRange.ofSubstring('الشروط والأحكام'));
    await tester.tapOnText(find.textRange.ofSubstring('أوافق'));
    expect(opened, <String>['privacy', 'terms'], reason: 'each link opens its own text, and the plain words neither');
    await tester.tap(find.byType(Checkbox));
    expect(ticked, <bool>[true]);
  });

  testWidgets('read right to left: «أوافق على», the terms, then the privacy policy', (WidgetTester tester) async {
    await _pump(tester, Scaffold(body: AuthTermsRow(value: false, onChanged: (_) {}, onShowTerms: () {}, onShowPrivacy: () {})));
    // Where each part's right edge is on the screen: the first words of right-to-left text are rightmost. Two
    // widgets inside the text once swapped places here, the privacy policy where the terms belong.
    double rightEdge(String part) {
      final TextRangeContext at = find.textRange.ofSubstring(part).evaluate().single;
      final RenderParagraph paragraph = at.renderObject;
      return paragraph
          .getBoxesForSelection(TextSelection(baseOffset: at.textRange.start, extentOffset: at.textRange.end))
          .map((TextBox b) => paragraph.localToGlobal(Offset(b.right, b.top)).dx)
          .reduce(max);
    }
    expect(rightEdge('أوافق على'), greaterThan(rightEdge('الشروط والأحكام')));
    expect(rightEdge('الشروط والأحكام'), greaterThan(rightEdge('سياسة الخصوصية')));
  });

  testWidgets('the wall sends nothing until the terms are accepted and the age stated, then registers with the versions it shows', (WidgetTester tester) async {
    final _Api api = _Api();
    final AuthCubit cubit = api.cubit();
    final List<Object?> popped = await _pumpWall(tester, cubit);
    await tester.enterText(find.byType(TextField), 'سالم');

    await tester.tap(find.text('إنشاء الحساب'));
    await tester.pump();
    expect(find.text('برجاء الموافقة على الشروط والأحكام'), findsOneWidget);
    expect(api.registrations, isEmpty, reason: 'an account was asked for without the terms');
    expect(popped, isEmpty);
    await tester.pump(const Duration(seconds: 6)); // the toast runs out

    await tester.tap(_box(AuthTermsRow));
    await tester.pump();
    // Legal issue 29-a: the terms alone are not enough; «أقر بأن عمري 18 سنة أو أكثر» is its own box.
    expect(find.text(kAdultStatement), findsOneWidget);
    expect(tester.widget<Checkbox>(_box(AuthAdultRow)).value, isFalse);
    await tester.tap(find.text('إنشاء الحساب'));
    await tester.pump();
    expect(find.text('برجاء الإقرار بأن عمرك 18 سنة أو أكثر'), findsOneWidget);
    expect(api.registrations, isEmpty, reason: 'an account was asked for without the age stated');
    expect(popped, isEmpty);
    await tester.pump(const Duration(seconds: 6));

    await tester.tap(_box(AuthAdultRow));
    await tester.pump();
    await tester.tap(find.text('إنشاء الحساب'));
    await tester.pumpAndSettle();
    expect(api.registrations, hasLength(1));
    expect(jsonDecode(api.registrations.single.body), <String, dynamic>{
      'signupToken': 'tkt-wall', 'name': 'سالم', 'role': 'customer',
      'consents': <String, dynamic>{'terms': termsVersion, 'privacy': privacyPolicyVersion},
      'adult': true,
    });
    expect(popped, <Object?>[true]);
    await cubit.close();
  });

  testWidgets("the wall's links open the terms and the privacy policy", (WidgetTester tester) async {
    final AuthCubit cubit = _Api().cubit();
    await _pumpWall(tester, cubit);
    await tester.tapOnText(find.textRange.ofSubstring('الشروط والأحكام'));
    await tester.pumpAndSettle();
    expect(find.byType(TermsPage), findsOneWidget);
    tester.state<NavigatorState>(find.byType(Navigator).first).pop();
    await tester.pumpAndSettle();
    await tester.tapOnText(find.textRange.ofSubstring('سياسة الخصوصية'));
    await tester.pumpAndSettle();
    expect(find.byType(PrivacyPolicyPage), findsOneWidget);
    await cubit.close();
  });

  testWidgets('SIGN-UP ROLES: each account type says what it can do, and the card chosen is the role sent', (WidgetTester tester) async {
    final _Api api = _Api();
    final AuthCubit cubit = api.cubit();
    await _pumpWall(tester, cubit);
    // The name first: the field sits above the guide, and the list builds lazily, so once the cards are
    // scrolled to it is no longer built.
    await tester.enterText(find.byType(TextField), 'سالم');
    final Finder customerCard = find.byKey(const ValueKey<String>('signup-role-customer'));
    final Finder contractorCard = find.byKey(const ValueKey<String>('signup-role-contractor'));
    await tester.dragUntilVisible(
        find.descendant(of: customerCard, matching: find.text('صاحب مشروع أو عقار')), find.byType(ListView), const Offset(0, -150));
    expect(find.descendant(of: customerCard, matching: find.text('صاحب مشروع أو عقار')), findsOneWidget,
        reason: 'the owner, 6 Nov 2026: a name "more descriptive of their role" than «عميل» or «مستخدم عادي»');
    expect(find.text('عميل'), findsNothing);
    for (final String line in <String>['اطلب مشروعك واستقبل عروض أسعار من المقاولين', 'اعرض عقارك للبيع أو الإيجار',
        'انشر إعلانًا عن نشاطك أو خدماتك']) {
      expect(find.text(line), findsOneWidget, reason: 'the customer account is told: $line');
    }
    // The card's title, scrolled into view: a whole card can be taller than the screen above the
    // terms row and the button, which stay put.
    final Finder contractorTitle = find.descendant(of: contractorCard, matching: find.text('مقاول'));
    await tester.dragUntilVisible(contractorTitle, find.byType(ListView), const Offset(0, -150));
    await tester.ensureVisible(contractorTitle);
    await tester.pumpAndSettle();
    await tester.dragUntilVisible(
        find.text('تصفّح المشاريع المطلوبة وقدّم عروض أسعارك'), find.byType(ListView), const Offset(0, -150));
    await tester.ensureVisible(contractorTitle);
    await tester.pumpAndSettle();
    await tester.tap(contractorTitle);
    await tester.pump();
    await tester.tap(_box(AuthTermsRow));
    await tester.tap(_box(AuthAdultRow));
    await tester.pump();
    await tester.tap(find.text('إنشاء الحساب'));
    await tester.pumpAndSettle();
    expect(jsonDecode(api.registrations.single.body)['role'], 'contractor');
    await cubit.close();
  });

  testWidgets('SIGN-UP GUIDE (the owner, 6 Nov): who each account is for, what it cannot do, and the two side by side',
      (WidgetTester tester) async {
    final _Api api = _Api();
    final AuthCubit cubit = api.cubit();
    await _pumpWall(tester, cubit);
    expect(find.text('أيّ حساب يناسبك؟'), findsOneWidget);
    expect(find.text('• تبحث عن مقاول ينفّذ لك عملًا؟ اختر «صاحب مشروع أو عقار»'), findsOneWidget);
    expect(find.text('• تنفّذ أعمال المقاولات وتريد مشاريع جديدة؟ اختر «مقاول»'), findsOneWidget);
    final Finder customerCard = find.byKey(const ValueKey<String>('signup-role-customer'));
    final Finder contractorCard = find.byKey(const ValueKey<String>('signup-role-contractor'));
    await tester.dragUntilVisible(find.descendant(of: customerCard, matching: find.text('لا يقدّم عروض أسعار على المشاريع، فهذا لحساب المقاول')),
        find.byType(ListView), const Offset(0, -150));
    expect(find.descendant(of: customerCard, matching: find.text('لا يقدّم عروض أسعار على المشاريع، فهذا لحساب المقاول')),
        findsOneWidget);
    await tester.dragUntilVisible(find.descendant(of: contractorCard, matching: find.text('لا ينشر طلب مشروع لاستقبال العروض، فهذا لحساب صاحب المشروع')),
        find.byType(ListView), const Offset(0, -150));
    expect(find.descendant(of: contractorCard, matching: find.text('لا ينشر طلب مشروع لاستقبال العروض، فهذا لحساب صاحب المشروع')),
        findsOneWidget);
    expect(find.descendant(of: contractorCard, matching: find.textContaining('سجّل بهذا الحساب إذا كنت مقاولًا')), findsOneWidget);
    await cubit.close();
  });

  test('the comparison tells the truth the server and the app enforce, row by row', () {
    // Stated here, not read back from the table: a quote, a portfolio and verification answer
    // `not_a_contractor` to any other account; «اطلب خدمة» is offered only to a non-contractor;
    // a property, an advert and a market listing are open to every signed-in account.
    const Map<String, List<bool>> truth = <String, List<bool>>{
      'نشر طلب مشروع واستقبال عروض الأسعار': <bool>[true, false],
      'تقديم عروض أسعار على المشاريع': <bool>[false, true],
      'ملف تجاري بالأعمال السابقة والتقييمات': <bool>[false, true],
      'توثيق الحساب كمقاول': <bool>[false, true],
      'عرض عقار للبيع أو الإيجار': <bool>[true, true],
      'نشر إعلان': <bool>[true, true],
      'عرض منتجات ومعدات في السوق': <bool>[true, true],
      'المحادثة': <bool>[true, true],
    };
    expect(<String, List<bool>>{for (final SignupDifference d in signupComparison) d.label: <bool>[d.customer, d.contractor]},
        truth);
  });
}
