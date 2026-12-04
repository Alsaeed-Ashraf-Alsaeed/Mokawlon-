// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// EVERY NUMBER BOX TAKES ARABIC DIGITS (the owner, 4 December 2026: «3-add arabic numbers everywhere»), the boxes of the testnums-digits lane. Each test types the
// digits an Arabic-numeral keyboard types, in Arabic-Indic (٠-٩) and in Persian (۰-۹), with `tester.enterText`, which runs the box's formatters, and
// checks two things: the box now holds ASCII digits, and the page's own action acts on them (a button enables, a request carries 0-9).
//
// BEFORE the change `FilteringTextInputFormatter.digitsOnly` (ASCII only) deleted every one of these digits and the box stayed empty, and a box with no
// formatter kept «٥٠١» as Arabic; `test/digits/every_number_box_reads_arabic_digits_test.dart` is the guard that no box goes back to either.
// Phone numbers: only ones declared in backend/etl/fixtures/known-numbers.txt. National ids: the nafath suite's own synthetic one.
import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show TextInputFormatter;
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/me_api.dart';
import 'package:real_state/data.dart' show ModeratorSession;
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/countries.dart';
import 'package:real_state/data/models/company_model.dart' show UserModel;
import 'package:real_state/data/models/project_plan_model.dart';
import 'package:real_state/data/nafath/nafath_mfa.dart';
import 'package:real_state/data/rega/rega_checks.dart';
import 'package:real_state/logic/auth_cubit/auth_cubit.dart';
import 'package:real_state/logic/moderation/moderator_elevator.dart';
import 'package:real_state/logic/session/account_deletion.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/complaints_page.dart';
import 'package:real_state/ui/pages/constructor_login_page.dart';
import 'package:real_state/ui/pages/delete_account_code_page.dart';
import 'package:real_state/ui/pages/project_plan_editor_page.dart';
import 'package:real_state/ui/pages/sponsored_ad_form_page.dart';
import 'package:real_state/ui/pages/verification_page.dart';
import 'package:real_state/ui/pages/welcome_screen.dart';
import 'package:real_state/ui/widgets/auth/auth_widgets.dart';
import 'package:real_state/ui/widgets/moderator_elevation.dart';
import 'package:real_state/ui/widgets/nafath/nafath_verify_sheet.dart';
import 'package:real_state/ui/widgets/profile/profile_sheets.dart';
import 'package:real_state/ui/widgets/project_plan/add_work_dialog.dart';
import 'package:real_state/ui/widgets/rega/fal_check_card.dart';

import '../complaints_page_support.dart';
import 'digit_support.dart';

/// Both scripts, as a test loops them: the Persian keyboard writes ۰-۹, an Arabic one ٠-٩, and they are different code points.
final List<(String, String Function(String))> _scripts = <(String, String Function(String))>[
  ('Arabic-Indic', arabicIndic),
  ('Persian', persian),
];

/// A synthetic national id with a valid check digit (the nafath suite's, built the same way).
String _withCheck(String nine) {
  int sum = 0;
  for (int i = 0; i < 9; i++) {
    int d = nine.codeUnitAt(i) - 48;
    if (i.isEven) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return nine + ((10 - sum % 10) % 10).toString();
}

/// Declared in backend/etl/fixtures/known-numbers.txt.
const String _mobile = '501234567';

String _textOf(WidgetTester tester, Finder field) => tester.widget<TextField>(field).controller!.text;

/// The phone-wide host the auth pages are pumped in (the phone-rule suite's).
Future<void> _pumpAuth(WidgetTester tester, Widget page) async {
  tester.view.physicalSize = const Size(400, 2400);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(BlocProvider<AuthCubit>(
    create: (_) => AuthCubit(),
    child: ScreenUtilInit(
      designSize: const Size(400, 2400),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(textDirection: TextDirection.rtl, child: page),
      ),
    ),
  ));
  await tester.pump();
}

Widget _host(Widget child, {Size design = const Size(400, 800)}) => ScreenUtilInit(
      designSize: design,
      builder: (BuildContext context, Widget? _) => MaterialApp(home: Directionality(textDirection: TextDirection.rtl, child: child)),
    );

/// The editor's route animations and its debounces, run out.
Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 10; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

void _tall(WidgetTester tester) {
  tester.view.physicalSize = const Size(1200, 4800);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
}

class _FakeNafath extends NafathMfa {
  final List<String> started = <String>[];
  @override
  Future<NafathAttempt?> current() async => null;
  @override
  Future<NafathAttempt> start(String nationalId) async {
    started.add(nationalId);
    return NafathAttempt(id: 'a1', random: '47', expiresAt: DateTime.now().add(const Duration(minutes: 3)), status: 'waiting');
  }

  @override
  Future<NafathAttempt> poll(String id) async =>
      NafathAttempt(id: id, random: '47', expiresAt: DateTime.now().add(const Duration(minutes: 3)), status: 'waiting');
}

class _FakeElevator implements ModeratorElevator {
  final List<String> codes = <String>[];
  @override
  Future<String?> elevate(String code) async {
    codes.add(code);
    return 'الرمز غير صحيح، تأكد من التطبيق وحاول مرة أخرى';
  }
}

class _FakeRega extends RegaChecks {
  final List<String> checked = <String>[];
  @override
  Future<AdLicenceCheck> adLicence({required String number, required String propertyType, required String city, String? propertyId}) =>
      throw UnimplementedError();
  @override
  Future<FalView> fal() async => FalView.none;
  @override
  Future<FalCheck> checkFal(String number) async {
    checked.add(number);
    return const FalCheck(status: 'not_found', fal: FalView.none);
  }
}

class _RateCubit extends UsersCubit {
  final List<String> sent = <String>[];
  @override
  Future updateHourRateFormCubit({required String rate, required BuildContext context}) async {
    sent.add(rate);
  }
}

void main() {
  // A tap that misses its target only warns; here it fails.
  WidgetController.hitTestWarningShouldBeFatal = true;

  group('welcome_screen.dart: the sign-in phone box', () {
    for (final (String script, String Function(String) write) in _scripts) {
      testWidgets('$script digits arrive as 0-9 and the number is accepted, not deleted to an empty box', (WidgetTester tester) async {
        await _pumpAuth(tester, const WelcomePage());
        final Finder field = find.ancestor(of: find.text('5XXXXXXXX'), matching: find.byType(TextField));
        await tester.enterText(field, write(_mobile));
        await tester.pump();
        expect(_textOf(tester, field), _mobile);
        expect(find.text('برجاء إدخال رقم الجوال'), findsNothing, reason: 'an empty box says this; a deleted number would have');
        expect(find.text('رقم الجوال السعودي يبدأ بـ 5 ويتكون من 9 أرقام'), findsNothing);
        expect(find.text('رقم الجوال غير صحيح'), findsNothing);
      });
    }
  });

  group('constructor_login_page.dart and auth_widgets.dart: the commercial register box (AuthField) and the phone box', () {
    for (final (String script, String Function(String) write) in _scripts) {
      testWidgets('$script digits in the commercial register box (AuthField with an inputFormatters list) arrive as 0-9', (WidgetTester tester) async {
        await _pumpAuth(tester, const ConstructorLoginPage());
        await tester.tap(find.text('حساب شركات'));
        await tester.pump();
        final Finder serial = find.ancestor(of: find.text('رقم السجل التجاري'), matching: find.byType(TextField));
        await tester.enterText(serial, write('7001234567'));
        await tester.pump();
        expect(_textOf(tester, serial), '7001234567');
        expect(find.text('برجاء إدخال رقم السجل التجاري'), findsNothing);
        // The same page's phone box (AuthPhoneField), already folding, stays so.
        final Finder phone = find.ancestor(of: find.text('5XXXXXXXX'), matching: find.byType(TextField));
        await tester.enterText(phone, write(_mobile));
        await tester.pump();
        expect(_textOf(tester, phone), _mobile);
      });
    }

    testWidgets('AuthField hands its formatters to the box: the digits are folded, and a field built without any is left as it was', (WidgetTester tester) async {
      final TextEditingController folded = TextEditingController();
      final TextEditingController plain = TextEditingController();
      addTearDown(folded.dispose);
      addTearDown(plain.dispose);
      await tester.pumpWidget(_host(Scaffold(
        body: Column(children: <Widget>[
          AuthField(
            label: 'a',
            hint: 'folded',
            controller: folded,
            keyboardType: TextInputType.number,
            inputFormatters: const <TextInputFormatter>[LatinDigitsFormatter()],
          ),
          AuthField(label: 'b', hint: 'plain', controller: plain),
        ]),
      )));
      await tester.enterText(find.ancestor(of: find.text('folded'), matching: find.byType(TextField)), arabicIndic('2026'));
      await tester.enterText(find.ancestor(of: find.text('plain'), matching: find.byType(TextField)), arabicIndic('2026'));
      expect(folded.text, '2026');
      expect(plain.text, arabicIndic('2026'), reason: 'a name box keeps what it is given');
    });

    testWidgets('the code boxes (CodeBoxes) fold Arabic digits and the six-digit code is complete', (WidgetTester tester) async {
      final TextEditingController code = TextEditingController();
      final FocusNode focus = FocusNode();
      addTearDown(code.dispose);
      addTearDown(focus.dispose);
      await tester.pumpWidget(_host(Scaffold(body: CodeBoxes(controller: code, focus: focus, length: 6, enabled: true, onSubmit: () {}))));
      await tester.enterText(find.byType(TextField), arabicIndic('753965'));
      expect(code.text, '753965');
    });
  });

  group('verification_page.dart: the document number', () {
    for (final (String script, String Function(String) write) in _scripts) {
      testWidgets('$script digits are the number: it passes the number check and the form goes on to ask for the photograph', (WidgetTester tester) async {
        final UsersCubit cubit = UsersCubit()
          ..currentUserModel = UserModel.fromJson(<String, dynamic>{
            'phone': '+966$_mobile', 'name': 'مقاول', 'wasCustomer': false, 'verificationStatus': 'unverified',
          });
        addTearDown(cubit.close);
        _tall(tester);
        await tester.pumpWidget(ScreenUtilInit(
          designSize: const Size(400, 800),
          builder: (BuildContext context, Widget? _) => MaterialApp(home: BlocProvider<UsersCubit>.value(value: cubit, child: const VerificationPage())),
        ));
        await tester.pumpAndSettle();
        await tester.enterText(find.byType(TextField), write('1010101010'));
        await tester.pump();
        expect(_textOf(tester, find.byType(TextField)), '1010101010');
        await tester.ensureVisible(find.text('إرسال الطلب'));
        await tester.tap(find.text('إرسال الطلب'));
        await tester.pumpAndSettle();
        expect(find.text('برجاء إرفاق صورة الوثيقة'), findsOneWidget, reason: 'the number was read; the next thing missing is the photograph');
      });
    }
  });

  group('delete_account_code_page.dart: the confirmation code', () {
    for (final (String script, String Function(String) write) in _scripts) {
      testWidgets('$script digits enable «حذف الحساب نهائيا» and the delete carries the code as 0-9', (WidgetTester tester) async {
        final List<String> sent = <String>[];
        final AccountDeletion deletion = AccountDeletion(MeApi(ApiClient(
          baseUrl: 'http://api.test/api/v1',
          tokens: MemoryTokenStore(Tokens(
              accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2099), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2099))),
          client: MockClient((http.Request r) async {
            sent.add('${r.method} ${r.url.path} ${r.body}');
            return http.Response(jsonEncode(<String, Object?>{'done': true}), 200, headers: <String, String>{'content-type': 'application/json'});
          }),
        )));
        bool? deleted;
        tester.view.physicalSize = const Size(2400, 2400);
        tester.view.devicePixelRatio = 3;
        addTearDown(tester.view.reset);
        await tester.pumpWidget(ScreenUtilInit(
          designSize: const Size(400, 800),
          builder: (BuildContext context, Widget? _) => MaterialApp(
            home: Builder(
              builder: (BuildContext context) => TextButton(
                onPressed: () async => deleted = await Navigator.of(context)
                    .push<bool>(MaterialPageRoute<bool>(builder: (_) => DeleteAccountCodePage(deletion: deletion))),
                child: const Text('open'),
              ),
            ),
          ),
        ));
        await tester.tap(find.text('open'));
        await tester.pumpAndSettle();
        final Finder button = find.widgetWithText(AuthPrimaryButton, 'حذف الحساب نهائيا');
        expect(tester.widget<AuthPrimaryButton>(button).onPressed, isNull, reason: 'no code yet');
        await tester.enterText(find.byType(TextField), write('123456'));
        await tester.pump();
        expect(_textOf(tester, find.byType(TextField)), '123456');
        expect(tester.widget<AuthPrimaryButton>(button).onPressed, isNotNull, reason: 'the six digits are in: the button enables');
        await tester.tap(button);
        await tester.pumpAndSettle();
        expect(sent, <String>['DELETE /api/v1/me {"code":"123456"}']);
        expect(deleted, isTrue);
      });
    }
  });

  group('complaints_page.dart: the phone, national id, against-phone, lookup phone and case number boxes (one TextField helper)', () {
    for (final (String script, String Function(String) write) in _scripts) {
      testWidgets('$script digits arrive as 0-9 in the form\'s three digit boxes and the filing carries them', (WidgetTester tester) async {
        final RegisterStub s = RegisterStub(<String, FutureOr<http.Response> Function(http.Request)>{
          '/complaints': (_) => okBody(<String, dynamic>{'caseNumber': kCaseNumber, 'registeredAt': kRegistered, 'dueAt': kDue}),
        });
        await pumpPage(tester, ComplaintsPage(api: s.client()), users: SignedInUsers(null));
        await tester.enterText(fieldUnder('الاسم'), 'عمر بن سعد');
        await tester.enterText(fieldUnder('رقم الجوال'), write('0501234567'));
        await tester.enterText(fieldUnder('رقم الهوية أو الإقامة (اختياري)'), write(_withCheck('100000012')));
        await tester.enterText(fieldUnder('جوال المعلن أو المقاول'), write('0512345678'));
        // The licence number or link is free text (letters, digits, a URL), so it is not a digit box: it takes the fold and nothing else.
        await tester.enterText(fieldUnder('رقم ترخيص الإعلان أو رابطه'), write('1100012345'));
        await tester.enterText(fieldUnder('الموضوع'), 'إعلان بسعر غير صحيح');
        await tester.enterText(fieldUnder('تفاصيل الشكوى'), 'السعر المكتوب في الإعلان غير السعر الذي طلبه المعلن');
        expect(textOf(tester, fieldUnder('رقم الجوال')), '0501234567');
        expect(textOf(tester, fieldUnder('رقم الهوية أو الإقامة (اختياري)')), _withCheck('100000012'));
        expect(textOf(tester, fieldUnder('جوال المعلن أو المقاول')), '0512345678');
        expect(textOf(tester, fieldUnder('رقم ترخيص الإعلان أو رابطه')), '1100012345');
        await tapIt(tester, categoryCard('service'));
        await tapIt(tester, find.text('إرسال الشكوى وقيدها'));
        expect(s.paths, <String>['/complaints']);
        expect(<Object?>[s.body(0)['phone'], s.body(0)['nationalId'], s.body(0)['againstPhone'], s.body(0)['reference']],
            <Object?>['0501234567', _withCheck('100000012'), '0512345678', '1100012345']);
        await toastsOut(tester);
      });

      testWidgets('$script digits arrive as 0-9 in the lookup: the case number\'s digits and the phone, and the lookup is asked with them', (WidgetTester tester) async {
        final RegisterStub s = RegisterStub(<String, FutureOr<http.Response> Function(http.Request)>{
          '/complaints/track': (_) => okBody(trackedCase()),
        });
        await pumpPage(tester, ComplaintsPage(track: true, api: s.client()), users: SignedInUsers(null));
        await tester.enterText(fieldUnder('رقم قيد الشكوى'), 'MK-${write('2026')}-${write('000201')}');
        await tester.enterText(fieldUnder('رقم الجوال'), write('0501234567'));
        expect(textOf(tester, fieldUnder('رقم قيد الشكوى')), 'MK-2026-000201');
        expect(textOf(tester, fieldUnder('رقم الجوال')), '0501234567');
        await tapIt(tester, find.text('عرض حالة الشكوى'));
        expect(s.paths, <String>['/complaints/track']);
        expect(s.body(0), <String, dynamic>{'caseNumber': 'MK-2026-000201', 'phone': '0501234567'});
        await toastsOut(tester);
      });
    }

    testWidgets('a letter is still refused in a digit box and a non-digit box keeps its text: only the digits change', (WidgetTester tester) async {
      await pumpPage(tester, ComplaintsPage(api: RegisterStub(<String, FutureOr<http.Response> Function(http.Request)>{}).client()), users: SignedInUsers(null));
      await tester.enterText(fieldUnder('رقم الجوال'), 'a${arabicIndic('05')}b');
      expect(textOf(tester, fieldUnder('رقم الجوال')), '05');
      await tester.enterText(fieldUnder('الموضوع'), 'سعر ${arabicIndic('500')}');
      expect(textOf(tester, fieldUnder('الموضوع')), 'سعر ${arabicIndic('500')}', reason: 'a text box is not a number box');
      // The licence box takes letters and a link as typed, and only the digits are folded.
      await tester.enterText(fieldUnder('رقم ترخيص الإعلان أو رابطه'), 'https://x.example/ad/${arabicIndic('42')}?q=abc');
      expect(textOf(tester, fieldUnder('رقم ترخيص الإعلان أو رابطه')), 'https://x.example/ad/42?q=abc');
    });
  });

  group('project_plan_editor_page.dart: a milestone\'s amount', () {
    for (final (String script, String Function(String) write) in _scripts) {
      testWidgets('$script digits arrive as 0-9 and «حفظ الخطة» hands back the milestone with that amount', (WidgetTester tester) async {
        List<ProjectStage>? handedBack;
        await tester.pumpWidget(ScreenUtilInit(
          designSize: const Size(400, 800),
          builder: (BuildContext context, Widget? _) => MaterialApp(
            home: Builder(
              builder: (BuildContext context) => TextButton(
                onPressed: () async => handedBack = await Navigator.of(context).push<List<ProjectStage>>(MaterialPageRoute<List<ProjectStage>>(
                    builder: (_) => ProjectPlanEditorPage(
                        initialStages: <ProjectStage>[ProjectStage(id: 's1', title: 'مرحلة 1', amount: 1000)]))),
                child: const Text('open'),
              ),
            ),
          ),
        ));
        await tester.pump();
        await tester.tap(find.text('open'));
        await _frames(tester);
        final Finder amount = find.byWidgetPredicate((Widget w) => w is TextField && w.keyboardType == TextInputType.number);
        await tester.enterText(amount, write('2500'));
        await tester.pump();
        expect(_textOf(tester, amount), '2500');
        await tester.tap(find.text('حفظ الخطة'));
        await _frames(tester);
        expect(handedBack?.map((ProjectStage s) => s.amount).toList(), <num>[2500]);
      });
    }
  });

  group('nafath_verify_sheet.dart: the national id', () {
    for (final (String script, String Function(String) write) in _scripts) {
      testWidgets('$script digits arrive as 0-9 and the request carries the id as 0-9', (WidgetTester tester) async {
        final String id = _withCheck('100000012');
        final _FakeNafath fake = _FakeNafath();
        NafathMfa.debugOverride = fake;
        addTearDown(() => NafathMfa.debugOverride = null);
        await tester.pumpWidget(_host(const Scaffold(body: NafathVerifySheet())));
        await tester.pump();
        final Finder field = find.byKey(const ValueKey<String>('nafathId'));
        await tester.enterText(field, write(id));
        await tester.pump();
        expect(_textOf(tester, field), id);
        await tester.tap(find.byKey(const ValueKey<String>('nafathSend')));
        await tester.pump();
        expect(fake.started, <String>[id]);
        expect(find.text('47'), findsOneWidget, reason: 'the number to pick in تطبيق نفاذ');
        await tester.pumpWidget(const SizedBox.shrink());
      });
    }
  });

  group('moderator_elevation.dart: the six-digit code', () {
    for (final (String script, String Function(String) write) in _scripts) {
      testWidgets('$script digits arrive as 0-9 and «تأكيد» sends the code as 0-9', (WidgetTester tester) async {
        final _FakeElevator elevator = _FakeElevator();
        addTearDown(ModeratorSession.instance.forget);
        _tall(tester);
        await tester.pumpWidget(ScreenUtilInit(
          designSize: const Size(400, 800),
          builder: (BuildContext context, Widget? _) =>
              MaterialApp(home: ModeratorGate(elevator: elevator, child: const Scaffold(body: Text('الصفحة خلف البوابة')))),
        ));
        await tester.pumpAndSettle();
        await tester.enterText(find.byType(TextField), write('123456'));
        await tester.pump();
        expect(_textOf(tester, find.byType(TextField)), '123456');
        await tester.tap(find.text('تأكيد'));
        await tester.pumpAndSettle();
        expect(elevator.codes, <String>['123456']);
      });
    }
  });

  group('profile_sheets.dart: the hourly rate (a fraction)', () {
    for (final (String script, String Function(String) write) in _scripts) {
      testWidgets('$script digits and the Arabic decimal mark arrive as «3.5», and «حفظ» sends the rate as 3.5', (WidgetTester tester) async {
        final _RateCubit cubit = _RateCubit();
        addTearDown(cubit.close);
        _tall(tester);
        await tester.pumpWidget(ScreenUtilInit(
          designSize: const Size(400, 800),
          builder: (BuildContext context, Widget? _) => MaterialApp(
            home: Builder(
              builder: (BuildContext context) => TextButton(
                onPressed: () => showHourlyRateSheet(context, cubit: cubit, currentRate: ''),
                child: const Text('open'),
              ),
            ),
          ),
        ));
        await tester.tap(find.text('open'));
        await tester.pumpAndSettle();
        final Finder field = find.byType(TextField);
        await tester.enterText(field, '${write('3')}$arabicDecimalMark${write('5')}');
        await tester.pump();
        expect(_textOf(tester, field), '3.5');
        await tester.tap(find.text('حفظ'));
        await tester.pumpAndSettle();
        expect(cubit.sent.map((String s) => s.trim()), <String>['3.5']);
        await tester.pump(const Duration(seconds: 6));
      });
    }

    testWidgets('a letter is still refused in the rate box', (WidgetTester tester) async {
      final _RateCubit cubit = _RateCubit();
      addTearDown(cubit.close);
      _tall(tester);
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          home: Builder(builder: (BuildContext context) => TextButton(onPressed: () => showHourlyRateSheet(context, cubit: cubit, currentRate: ''), child: const Text('open'))),
        ),
      ));
      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), 'x${arabicIndic('12')}y');
      expect(_textOf(tester, find.byType(TextField)), '12');
    });
  });

  group('add_work_dialog.dart: an addition\'s amount', () {
    for (final (String script, String Function(String) write) in _scripts) {
      testWidgets('$script digits arrive as 0-9 and «حفظ» sends the milestone with that amount', (WidgetTester tester) async {
        final List<ProjectStage> saved = <ProjectStage>[];
        await tester.pumpWidget(_host(Scaffold(
          body: AddWorkDialog(onSave: (ProjectStage s) async {
            saved.add(s);
            return false;
          }),
        )));
        await tester.pump();
        await tester.enterText(find.widgetWithText(TextField, 'اسم المرحلة'), 'ملحق السطح');
        final Finder amount = find.widgetWithText(TextField, '0');
        await tester.enterText(amount, write('12000'));
        await tester.pump();
        expect(_textOf(tester, amount), '12000');
        await tester.tap(find.text('حفظ'));
        await tester.pump();
        expect(saved.map((ProjectStage s) => s.amount), <num>[12000]);
        expect(find.text('اكتب مبلغًا صحيحًا لكل مرحلة'), findsNothing);
      });
    }
  });

  group('fal_check_card.dart: the FAL licence number (a licence number is typed in a box with no number keyboard)', () {
    for (final (String script, String Function(String) write) in _scripts) {
      testWidgets('$script digits arrive as 0-9 and «تحقق الآن» asks REGA with the number as 0-9', (WidgetTester tester) async {
        final _FakeRega rega = _FakeRega();
        RegaChecks.debugOverride = rega;
        addTearDown(() => RegaChecks.debugOverride = null);
        _tall(tester);
        await tester.pumpWidget(_host(Scaffold(body: SingleChildScrollView(child: FalCheckCard(onChanged: (FalView? _) {})))));
        await tester.pumpAndSettle();
        final Finder field = find.byKey(const ValueKey<String>('falField'));
        final Finder box = find.descendant(of: field, matching: find.byType(TextField));
        await tester.enterText(box, write('1100012345'));
        await tester.pump();
        expect(_textOf(tester, box), '1100012345');
        await tester.tap(find.byKey(const ValueKey<String>('falCheck')));
        await tester.pumpAndSettle();
        expect(rega.checked, <String>['1100012345']);
      });
    }
  });

  group('sponsored_ad_form_page.dart: the price (free text: a figure or «حسب الاتفاق»)', () {
    Future<Finder> pumpForm(WidgetTester tester) async {
      final SponsoredCubit sponsored = SponsoredCubit();
      final UsersCubit users = UsersCubit();
      addTearDown(sponsored.close);
      addTearDown(users.close);
      await tester.pumpWidget(_host(MultiBlocProvider(
        providers: <BlocProvider<dynamic>>[
          BlocProvider<SponsoredCubit>.value(value: sponsored),
          BlocProvider<UsersCubit>.value(value: users),
        ],
        child: SponsoredAdFormPage(
          user: UserModel.fromJson(<String, dynamic>{'name': 'السعيد', 'imageUrl': '', 'phone': '+966$_mobile', 'location': 'الرياض', 'wasCustomer': false}),
          cubit: users,
        ),
      )));
      await tester.pump();
      return find.byWidgetPredicate((Widget w) => w is TextField && w.decoration?.hintText == 'مثال: 5000 أو «حسب الاتفاق»', skipOffstage: false);
    }

    for (final (String script, String Function(String) write) in _scripts) {
      testWidgets('$script digits arrive as 0-9 and the words around them are kept as typed', (WidgetTester tester) async {
        final Finder price = await pumpForm(tester);
        expect(price, findsOneWidget);
        await tester.enterText(price, write('5000'));
        expect(_textOf(tester, price), '5000');
        await tester.enterText(price, 'من ${write('5000')} إلى ${write('8000')} ريال');
        expect(_textOf(tester, price), 'من 5000 إلى 8000 ريال');
        await tester.enterText(price, 'حسب الاتفاق');
        expect(_textOf(tester, price), 'حسب الاتفاق');
      });
    }
  });

  group('countries.dart: the dial-code search of the country picker', () {
    test('ASCII digits find the country (the control: what worked before)', () {
      expect(Countries.search('971').map((Country c) => c.iso), contains('AE'));
    });

    for (final (String script, String Function(String) write) in _scripts) {
      test('$script digits find the same countries as the ASCII ones, with or without «+»', () {
        final List<String> ascii = Countries.search('971').map((Country c) => c.iso).toList();
        expect(Countries.search(write('971')).map((Country c) => c.iso).toList(), ascii);
        expect(Countries.search('+${write('971')}').map((Country c) => c.iso).toList(), ascii);
        expect(ascii, isNotEmpty);
        expect(ascii.length, lessThan(Countries.all.length), reason: 'a real filter, not the whole list');
      });
    }

    test('a name still finds by its letters and an empty search still lists them all', () {
      expect(Countries.search('الإمارات').map((Country c) => c.iso), contains('AE'));
      expect(Countries.search('  '), Countries.all);
    });
  });
}
