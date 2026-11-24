// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

// Nobody publishes anything or contacts anyone without Nafath (the owner, 20 Nov 2026, first-hand: «no one can publish a
// project or a good or contacting anyone without nafath verficatIon»; «1- yes anythng should require nafath»): the app's
// half of 0498. G: the guard (requireNafath) asks only an unverified account while the platform's switch is on, through the
// Nafath sheet, and goes on once verified. D: every door that publishes or contacts asks it BEFORE its write, read from the
// source, door by door. M: the server's refusal said in words that say what to do.

import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/nafath/nafath_gate.dart';
import 'package:real_state/data/nafath/nafath_mfa.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/widgets/nafath/nafath_guard.dart';

class _Gate implements NafathGateSource {
  _Gate(this.on);
  final bool on;

  @override
  Future<Map<String, dynamic>?> read() async => <String, dynamic>{'requiredForPublishers': on};
}

/// Nafath answering every start with [status] at once.
class _Mfa extends NafathMfa {
  _Mfa(this.status);
  final String status;
  final List<String> started = <String>[];

  NafathAttempt _a() => NafathAttempt(id: 'a1', random: '47', expiresAt: DateTime.now().add(const Duration(minutes: 3)), status: status);

  @override
  Future<NafathAttempt?> current() async => null;
  @override
  Future<NafathAttempt> start(String nationalId) async {
    started.add(nationalId);
    return _a();
  }

  @override
  Future<NafathAttempt> poll(String id) async => _a();
}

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

// No phone: the sheet's re-read of the account (readMeAgain) is then skipped, as for any account it cannot name.
UserModel _me({required bool verified}) => UserModel(
      name: 'عميل', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[],
      comments: <dynamic>[], phone: '', stars: '0', wasCustomer: true, jobsDone: <dynamic>[], assessments: <dynamic>[],
      imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[],
    )..nafathVerified = verified;

/// A door: «نشر» asks the guard and keeps every answer it gave.
class _Door extends StatelessWidget {
  const _Door(this.answers);
  final List<bool> answers;

  @override
  Widget build(BuildContext context) => Scaffold(
        body: Center(
          child: ElevatedButton(onPressed: () async => answers.add(await requireNafath(context)), child: const Text('نشر')),
        ),
      );
}

Future<List<bool>> _open(WidgetTester tester, {required bool gateOn, UsersCubit? users}) async {
  NafathConfig.debugSource = _Gate(gateOn);
  final List<bool> answers = <bool>[];
  final Widget door = _Door(answers);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) =>
        MaterialApp(home: users == null ? door : BlocProvider<UsersCubit>.value(value: users, child: door)),
  ));
  return answers;
}

Finder _key(String k) => find.byKey(ValueKey<String>(k));

Future<void> _tapDoor(WidgetTester tester) async {
  await tester.tap(find.text('نشر'));
  await tester.pumpAndSettle();
}

void main() {
  tearDown(() {
    NafathMfa.debugOverride = null;
    NafathConfig.debugSource = null;
  });

  group('G the guard', () {
    testWidgets('G1 a verified account goes on with no sheet, the switch on', (WidgetTester tester) async {
      final List<bool> answers = await _open(tester, gateOn: true, users: UsersCubit()..currentUserModel = _me(verified: true));
      await _tapDoor(tester);
      expect(answers, <bool>[true]);
      expect(_key('nafathId'), findsNothing);
    });

    testWidgets('G2 the switch off: an unverified account goes on with no sheet', (WidgetTester tester) async {
      final List<bool> answers = await _open(tester, gateOn: false, users: UsersCubit()..currentUserModel = _me(verified: false));
      await _tapDoor(tester);
      expect(answers, <bool>[true]);
      expect(_key('nafathId'), findsNothing);
    });

    testWidgets('G3 the switch on, unverified: the sheet says why, and closed unverified the door does nothing',
        (WidgetTester tester) async {
      final List<bool> answers = await _open(tester, gateOn: true, users: UsersCubit()..currentUserModel = _me(verified: false));
      await _tapDoor(tester);
      expect(answers, isEmpty, reason: 'the door waits on the sheet');
      expect(_key('nafathId'), findsOneWidget);
      expect(tester.widget<Text>(_key('nafathWhy')).data, kNafathFirstLine);
      await tester.tap(_key('nafathLater'));
      await tester.pumpAndSettle();
      expect(answers, <bool>[false]);
    });

    testWidgets('G4 verified in the sheet: the door goes on, and the next door is not asked again', (WidgetTester tester) async {
      final _Mfa mfa = _Mfa('verified');
      NafathMfa.debugOverride = mfa;
      final UsersCubit users = UsersCubit()..currentUserModel = _me(verified: false);
      final List<bool> answers = await _open(tester, gateOn: true, users: users);
      await _tapDoor(tester);
      await tester.enterText(_key('nafathId'), _withCheck('100000012'));
      await tester.tap(_key('nafathSend'));
      await tester.pumpAndSettle();
      expect(_key('nafathDone'), findsOneWidget);
      await tester.tap(_key('nafathFinish'));
      await tester.pumpAndSettle();
      expect(answers, <bool>[true]);
      expect(mfa.started.length, 1);
      expect(users.currentUserModel!.nafathVerified, isTrue);
      await _tapDoor(tester);
      expect(answers, <bool>[true, true]);
      expect(_key('nafathId'), findsNothing);
      expect(mfa.started.length, 1);
    });

    testWidgets('G5 no account (a guest, or no cubit): the door goes on, its own sign-in question first', (WidgetTester tester) async {
      List<bool> answers = await _open(tester, gateOn: true, users: UsersCubit());
      await _tapDoor(tester);
      expect(answers, <bool>[true]);
      answers = await _open(tester, gateOn: true);
      await _tapDoor(tester);
      expect(answers, <bool>[true]);
      expect(_key('nafathId'), findsNothing);
    });
  });

  group('M the refusal', () {
    test('M1 a 403 by the reason nafath_required says what to do; a bare 403 stays «غير مسموح»', () {
      const ApiException nafath = ApiException(403, 'forbidden', extra: <String, dynamic>{'reason': 'nafath_required'});
      expect(apiMessage(nafath), kApiMessages['nafath_required']);
      expect(apiMessage(nafath), contains('النشر أو التواصل'));
      expect(apiMessage(const ApiException(403, 'forbidden')), 'غير مسموح');
      expect(writeFailureText('nafath_required', otherwise: 'x'), kApiMessages['nafath_required']);
    });

    test('M2 the gate on says every publish and every contact, no longer property adverts alone', () {
      final NafathCopy on = NafathCopy.of(const NafathGate(requiredForPublishers: true));
      expect(on.body, contains('النشر أو التواصل'));
      expect(on.blocked, contains('النشر أو التواصل'));
      expect(on.body, isNot(contains('عقاري')));
    });
  });

  group('D every door asks before its write (read from the source)', () {
    // (file, where the door starts, the write it makes): the guard's call lies between the two.
    const List<(String, String, String)> doors = <(String, String, String)>[
      ('lib/ui/pages/request_form_page.dart', 'Future<void> _submit() async {', '_busy = true'),
      ('lib/ui/widgets/asked_service_status.dart', 'Future<bool> toggleProjectOpen(', 'setAskedServiceOpenFromCubit('),
      ('lib/ui/pages/listing_form_page.dart', 'Future<void> _submit() async {', '_busy = true'),
      ('lib/ui/pages/my_listings_page.dart', "case 'toggleActive':", 'cubit.setAvailability(listing, isActive:'),
      ('lib/ui/pages/my_listings_page.dart', "case 'deal':", 'cubit.setAvailability(listing, dealStatus: next)'),
      ('lib/ui/pages/my_properties_page.dart', "case 'toggleActive':", 'cubit.setOwnerFlags('),
      ('lib/ui/pages/my_properties_page.dart', "case 'deal':", 'setOwnerFlags(property: property, dealStatus: next)'),
      ('lib/ui/pages/sponsored_ad_form_page.dart', 'Future<void> _submit() async {', '_busy = true'),
      ('lib/ui/pages/my_sponsored_ads_page.dart', 'Future<void> _togglePause(', 'cubit.setActive('),
      ('lib/ui/pages/my_sponsored_ads_page.dart', 'Future<void> _renew(', '.renew(ad)'),
      ('lib/ui/pages/sponsored_ad_page.dart', 'Future<void> _message() async {', 'chatCubit.open('),
      ('lib/ui/pages/property_page.dart', 'Future<void> _message(String phone) async {', 'chatCubit.open('),
      ('lib/ui/pages/listing_page.dart', 'Future<void> _message(String phone) async {', 'chatCubit.open('),
      ('lib/ui/pages/each_worker_page.dart', 'Future<void> _message() async {', 'chatCubit.open('),
      ('lib/ui/pages/each_worker_page.dart', 'Future<void> _openInviteSheet() async {', 'InviteToBidSheet('),
      ('lib/ui/pages/my_offers_page.dart', 'Future<void> _messageCustomer(', 'chat.open('),
      ('lib/ui/pages/chat_room_page.dart', 'Future<void> _send() async {', '_composer.clear()'),
      ('lib/ui/widgets/applications_section.dart', 'Future<void> _acceptPrice(', 'showAcceptPriceSheet('),
      ('lib/ui/widgets/applications_section.dart', 'Future<void> _declinePrice(', 'showDeclinePriceSheet('),
      ('lib/ui/widgets/applications_section.dart', 'Future<void> _openCounterSheet(', 'showNewPriceSheet('),
      ('lib/ui/widgets/applications_section.dart', 'Future<void> _openApplySheet() async {', 'showModalBottomSheet<void>('),
      ('lib/ui/widgets/applications_section.dart', 'Future<void> _openSetPriceSheet() async {', 'showModalBottomSheet<void>('),
      ('lib/ui/widgets/applications_section.dart', 'Future<void> _openDetailsSheet() async {', 'showOfferDetailsSheet('),
      ('lib/ui/widgets/applications_section.dart', 'Future<void> _openResplitSheet() async {', 'showResplitSheet('),
      ('lib/ui/widgets/applications_section.dart', 'Future<void> _writeVisit(', 'setSiteVisitFromCubit('),
      ('lib/ui/widgets/applications_section.dart', 'Future<void> _approve(', 'approveApplicationFromCubit('),
      ('lib/ui/widgets/applications_section.dart', 'Future<void> _message(ServiceApplication application) async {', 'chatCubit.open('),
      ('lib/ui/widgets/applications_section.dart', 'Future<void> _openCustomerChat() async {', 'chatCubit.open('),
    ];
    for (final (String file, String start, String write) in doors) {
      test('$file: $start asks before $write', () {
        final String text = File(file).readAsStringSync();
        expect(text.indexOf(start), isNot(-1), reason: 'the door is where this test looks');
        expect(text.indexOf(start), text.lastIndexOf(start), reason: 'one door by that start');
        final int from = text.indexOf(start);
        final int to = text.indexOf(write, from);
        expect(to, isNot(-1), reason: 'the write is where this test looks');
        expect(text.substring(from, to), contains('requireNafath(context)'));
      });
    }

    test('what takes something down or turns something away is never asked', () {
      final String status = File('lib/ui/widgets/asked_service_status.dart').readAsStringSync();
      expect(status, contains('} else if (!await requireNafath(context)'), reason: 'a close is never asked; a reopen is');
      final String section = File('lib/ui/widgets/applications_section.dart').readAsStringSync();
      expect(section, contains('if (status != SiteVisitStatus.declined && (!await requireNafath(context)'));
      for (final String f in <String>['lib/ui/pages/my_listings_page.dart', 'lib/ui/pages/my_properties_page.dart']) {
        final String t = File(f).readAsStringSync();
        expect(t, contains('.isActive && (!await requireNafath(context)'), reason: '$f: switching off is never asked');
      }
      final String ads = File('lib/ui/pages/my_sponsored_ads_page.dart').readAsStringSync();
      expect(ads, contains('if (!ad.isActive && (!await requireNafath(context)'));
      final String rejecting = section.substring(section.indexOf('Future<void> _reject('), section.indexOf('Future<void> _approve('));
      expect(rejecting, isNot(contains('requireNafath')), reason: 'a quote turned down is never asked');
    });

    test('the property form asks an edit too while the switch is on (its own sheet, its own card)', () {
      final String t = File('lib/ui/pages/property_form_page.dart').readAsStringSync();
      final int at = t.indexOf('bool get _nafathBlocks =>');
      final String getter = t.substring(at, t.indexOf(';', at));
      expect(getter, contains('_nafathGate.requiredForPublishers || (!_isEditing && _nafathOffered)'));
      expect(getter, isNot(startsWith('bool get _nafathBlocks =>\n      !_isEditing')));
    });
  });
}
