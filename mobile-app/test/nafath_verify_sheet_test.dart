// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// NAFATH IN THE APP (owner, 18 Nov 2026): the sheet on every open while not verified, and at the property form's last
// step. The introduction, the national id (checked here before anything is sent), the number to pick in تطبيق نفاذ with
// its countdown, the polls, and every word it can end on. The server is a fake NafathMfa; nothing leaves the test.
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/nafath/nafath_gate.dart';
import 'package:real_state/data/nafath/nafath_mfa.dart';
import 'package:real_state/ui/widgets/nafath/nafath_verify_sheet.dart';

/// A synthetic id with a valid check digit (the server's tests count up from 100000000 the same way).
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

final String _id = _withCheck('100000012');

class _Fake extends NafathMfa {
  _Fake({this.startFails, this.pastDue = false, this.startWord = 'waiting'});
  final String? startFails;

  /// What the start answers: `waiting` from real Nafath; the test server's mock answers a tester id at once.
  final String startWord;

  /// The attempt's time ran out five minutes ago (Nafath approved late, or the server's binding was slow).
  final bool pastDue;
  final List<String> started = <String>[];
  final List<String> polled = <String>[];
  final List<String> answers = <String>[];

  NafathAttempt _a(String status) =>
      NafathAttempt(id: 'a1', random: '47', expiresAt: DateTime.now().add(Duration(minutes: pastDue ? -5 : 3)), status: status);

  @override
  Future<NafathAttempt?> current() async => null;
  @override
  Future<NafathAttempt> start(String nationalId) async {
    started.add(nationalId);
    if (startFails != null) throw NafathMfaFailure(startFails!);
    return _a(startWord);
  }

  @override
  Future<NafathAttempt> poll(String id) async {
    polled.add(id);
    return _a(answers.isEmpty ? 'waiting' : answers.removeAt(0));
  }
}

Widget _host(Widget sheet) => ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(home: Scaffold(body: sheet)),
    );
Finder _key(String k) => find.byKey(ValueKey<String>(k));

void main() {
  tearDown(() => NafathMfa.debugOverride = null);

  test('the id is checked here as the server checks it: the pattern, and the check digit for 1… and 2…', () {
    expect(nafathIdLooksValid(_id), isTrue);
    expect(nafathIdLooksValid(_withCheck('200000038')), isTrue);
    final String wrong = _id.substring(0, 9) + ((int.parse(_id[9]) + 1) % 10).toString();
    expect(nafathIdLooksValid(wrong), isFalse);
    for (final String bad in <String>['', '123', '7${_id.substring(1)}', '0${_id.substring(1)}', '${_id}1']) {
      expect(nafathIdLooksValid(bad), isFalse, reason: bad);
    }
    expect(nafathIdLooksValid('3000000001'), isTrue, reason: "the other leading digits are Elm's to judge");
  });

  test('an attempt is read from the wire, an unknown word reads as error, and a broken shape is refused', () {
    final NafathAttempt? a = NafathAttempt.fromJson(
        <String, dynamic>{'id': 'x', 'random': '47', 'expiresAt': '2026-11-18T12:00:00.000Z', 'status': 'waiting'});
    expect(a?.open, isTrue);
    expect(NafathAttempt.fromJson(<String, dynamic>{'id': 'x', 'random': '47', 'expiresAt': '2026-11-18T12:00:00.000Z', 'status': 'odd'})?.status,
        'error');
    expect(NafathAttempt.fromJson(<String, dynamic>{'id': 'x', 'random': '47', 'status': 'waiting'}), isNull);
    expect(NafathAttempt.fromJson(null), isNull);
  });

  testWidgets('the introduction: «توثيق الآن» and «لاحقًا», and no «لا تظهر هذه الرسالة مرة أخرى» (owner: every open)',
      (WidgetTester tester) async {
    NafathMfa.debugOverride = _Fake();
    await tester.pumpWidget(_host(const NafathVerifySheet(intro: true, gate: NafathGate.off)));
    expect(find.text('وثّق هويتك عبر النفاذ الوطني'), findsOneWidget);
    expect(find.text('توثيق الآن'), findsOneWidget);
    expect(find.text('لاحقًا'), findsOneWidget);
    expect(find.text('لا تظهر هذه الرسالة مرة أخرى'), findsNothing);
    expect(find.text('قريبًا'), findsNothing);
    await tester.tap(_key('nafathCta'));
    await tester.pump();
    expect(_key('nafathId'), findsOneWidget, reason: '«توثيق الآن» opens the id step');
  });

  testWidgets('a wrong id is said at once and nothing is sent; a good one shows the number, polls, binds, and verifies',
      (WidgetTester tester) async {
    final _Fake fake = _Fake();
    NafathMfa.debugOverride = fake;
    int verified = 0;
    await tester.pumpWidget(_host(NafathVerifySheet(
        onVerified: () async => verified++, pollEvery: const Duration(seconds: 3))));
    await tester.enterText(_key('nafathId'), '1234567890');
    await tester.tap(_key('nafathSend'));
    await tester.pump();
    expect(find.text(nafathMfaMessage('invalid_national_id')), findsOneWidget);
    expect(fake.started, isEmpty, reason: 'a wrong id reached the server');

    await tester.enterText(_key('nafathId'), _id);
    await tester.tap(_key('nafathSend'));
    await tester.pump();
    expect(fake.started, <String>[_id]);
    expect(find.text('47'), findsOneWidget, reason: 'the number to pick');
    expect(find.textContaining('ينتهي الطلب خلال'), findsOneWidget, reason: 'the countdown');
    expect(find.text('فتح تطبيق نفاذ'), findsOneWidget);
    expect(find.text(_id), findsNothing, reason: 'the id is not drawn back');

    fake.answers.addAll(<String>['waiting', 'binding', 'verified']);
    await tester.pump(const Duration(seconds: 3));
    expect(fake.polled.length, 1);
    await tester.pump(const Duration(seconds: 3));
    expect(find.text('تمت الموافقة، جارٍ إكمال التوثيق…'), findsOneWidget);
    // Approved: the number and «فتح تطبيق نفاذ» are gone, only the finishing line and «إغلاق» stay.
    expect(find.text('47'), findsNothing, reason: 'the number stayed after Nafath approved');
    expect(_key('nafathOpenApp'), findsNothing);
    expect(find.text('افتح تطبيق نفاذ واختر الرقم'), findsNothing);
    expect(_key('nafathBinding'), findsOneWidget);
    expect(_key('nafathLater'), findsOneWidget);
    await tester.pump(const Duration(seconds: 3));
    expect(_key('nafathDone'), findsOneWidget);
    expect(verified, 1, reason: 'the account is read again once, so the badge shows');
    final int asked = fake.polled.length;
    await tester.pump(const Duration(seconds: 9));
    expect(fake.polled.length, asked, reason: 'a closed attempt was asked again');
  });

  // The owner, 7 Dec 2026: «the test nafath sheets should not apear for test codes». The test server's mock answers a
  // tester id in the start itself, so the sheet goes from «إرسال الطلب إلى نفاذ» to the finishing line, or to its word.
  testWidgets('a start answered «binding» never shows the number or «فتح تطبيق نفاذ»: the finishing line, then verified',
      (WidgetTester tester) async {
    final _Fake fake = _Fake(startWord: 'binding');
    NafathMfa.debugOverride = fake;
    int verified = 0;
    await tester.pumpWidget(_host(NafathVerifySheet(onVerified: () async => verified++, pollEvery: const Duration(seconds: 3))));
    await tester.enterText(_key('nafathId'), _id);
    await tester.tap(_key('nafathSend'));
    await tester.pump();
    expect(find.text('تمت الموافقة، جارٍ إكمال التوثيق…'), findsOneWidget);
    expect(_key('nafathBinding'), findsOneWidget);
    expect(find.text('47'), findsNothing, reason: 'a number nobody can pick');
    expect(find.text('فتح تطبيق نفاذ'), findsNothing);
    expect(find.text('افتح تطبيق نفاذ واختر الرقم'), findsNothing);
    expect(find.textContaining('ينتهي الطلب خلال'), findsNothing);
    fake.answers.add('verified');
    await tester.pump(const Duration(seconds: 3));
    expect(_key('nafathDone'), findsOneWidget);
    expect(verified, 1);
  });

  for (final String word in <String>['rejected', 'expired']) {
    testWidgets('a start answered «$word» says it at once, with no number and no poll', (WidgetTester tester) async {
      final _Fake fake = _Fake(startWord: word);
      NafathMfa.debugOverride = fake;
      await tester.pumpWidget(_host(const NafathVerifySheet(pollEvery: Duration(seconds: 3))));
      await tester.enterText(_key('nafathId'), _id);
      await tester.tap(_key('nafathSend'));
      await tester.pump();
      expect(find.text(nafathMfaMessage(word)), findsOneWidget);
      expect(find.text('47'), findsNothing);
      expect(find.text('فتح تطبيق نفاذ'), findsNothing);
      await tester.pump(const Duration(seconds: 9));
      expect(fake.polled, isEmpty, reason: 'a closed attempt was asked about');
    });
  }

  testWidgets('approved («binding») past the attempt\'s time is never told it expired: it waits for the server, then verifies '
      '(the owner, 19 Nov 2026: «the sheet does not go»)', (WidgetTester tester) async {
    final _Fake fake = _Fake(pastDue: true);
    NafathMfa.debugOverride = fake;
    int verified = 0;
    await tester.pumpWidget(_host(NafathVerifySheet(onVerified: () async => verified++, pollEvery: const Duration(seconds: 3))));
    await tester.enterText(_key('nafathId'), _id);
    await tester.tap(_key('nafathSend'));
    await tester.pump();
    fake.answers.addAll(<String>['binding', 'binding', 'verified']);
    await tester.pump(const Duration(seconds: 3));
    await tester.pump(const Duration(seconds: 3));
    expect(_key('nafathFailed'), findsNothing, reason: 'an approval was told it expired');
    expect(find.text('تمت الموافقة، جارٍ إكمال التوثيق…'), findsOneWidget);
    await tester.pump(const Duration(seconds: 3));
    expect(_key('nafathDone'), findsOneWidget);
    expect(verified, 1);
  });

  testWidgets('still WAITING past the attempt\'s time: said as expired (CONTROL of the case above)', (WidgetTester tester) async {
    final _Fake fake = _Fake(pastDue: true);
    NafathMfa.debugOverride = fake;
    await tester.pumpWidget(_host(const NafathVerifySheet(pollEvery: Duration(seconds: 3))));
    await tester.enterText(_key('nafathId'), _id);
    await tester.tap(_key('nafathSend'));
    await tester.pump();
    fake.answers.add('waiting');
    await tester.pump(const Duration(seconds: 3));
    expect(_key('nafathFailed'), findsOneWidget);
    expect(find.text(nafathMfaMessage('expired')), findsOneWidget);
  });

  for (final String word in <String>['rejected', 'expired', 'identity_taken']) {
    testWidgets('it ends on «$word» in its own words${word == 'identity_taken' ? ', with no retry' : ', and can be tried again'}',
        (WidgetTester tester) async {
      final _Fake fake = _Fake()..answers.add(word);
      NafathMfa.debugOverride = fake;
      await tester.pumpWidget(_host(const NafathVerifySheet()));
      await tester.enterText(_key('nafathId'), _id);
      await tester.tap(_key('nafathSend'));
      await tester.pump();
      await tester.pump(const Duration(seconds: 3));
      expect(find.text(nafathMfaMessage(word)), findsOneWidget);
      expect(_key('nafathRetry'), word == 'identity_taken' ? findsNothing : findsOneWidget);
      if (word != 'identity_taken') {
        await tester.tap(_key('nafathRetry'));
        await tester.pump();
        expect(_key('nafathId'), findsOneWidget);
      }
    });
  }

  for (final String code in <String>['request_pending', 'too_many_attempts', 'provider_unavailable', 'unavailable', 'identity_mismatch']) {
    testWidgets('a start refused with «$code» says it under the field, in Arabic', (WidgetTester tester) async {
      NafathMfa.debugOverride = _Fake(startFails: code);
      await tester.pumpWidget(_host(const NafathVerifySheet()));
      await tester.enterText(_key('nafathId'), _id);
      await tester.tap(_key('nafathSend'));
      await tester.pump();
      expect(find.text(nafathMfaMessage(code)), findsOneWidget);
      expect(kNafathMfaMessages.containsKey(code), isTrue);
      expect(_key('nafathId'), findsOneWidget);
    });
  }

  testWidgets('a live number is resumed: the sheet opens on it, not on the introduction', (WidgetTester tester) async {
    NafathMfa.debugOverride = _Fake();
    await tester.pumpWidget(_host(NafathVerifySheet(
        intro: true,
        resume: NafathAttempt(id: 'a1', random: '83', expiresAt: DateTime.now().add(const Duration(minutes: 2)), status: 'waiting'))));
    expect(find.text('83'), findsOneWidget);
    expect(find.text('توثيق الآن'), findsNothing);
    await tester.pumpWidget(const SizedBox());
  });
}
