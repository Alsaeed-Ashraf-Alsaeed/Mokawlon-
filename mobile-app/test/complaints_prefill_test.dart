// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// PATHWALK ROUND 5, ITEM 48 (F58) and «found 2»: the complaint form filled the phone and left the name empty, though the account has
// one; and a complainant who followed their case's notice to «متابعة الشكوى» met an EMPTY lookup, and had to type the case number
// the page above them was showing.
//
// The name is read in ONE place, inside the page, from the signed-in user, once, when the page is built: so both ways in
// (the profile's «الشكاوى» and the case page's «متابعة الشكوى», which can switch to «تقديم شكوى») have it, and a profile that
// loads later never writes over what the person has typed. It is cut to what the register keeps, 80 CODE POINTS (the server's
// `left(btrim(name), 80)`), in whole letters: not UTF-16 units, and not the 80 «characters» a reader counts, which with their marks
// are more than 80 code points. A guest, an account with no name, a profile not loaded yet: an empty field, never a stand-in.
// The case number is prefilled on the way in from a case page, and nothing is looked up until the person asks.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:real_state/data/api/my_complaint_case_api.dart';
import 'package:real_state/data/text_cut.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/ui/pages/complaints_page.dart';
import 'package:real_state/ui/pages/my_complaint_case_page.dart';

import 'complaints_page_support.dart';

const String _accountName = 'عمر بن سعد';
const String _caseNo = 'MK-2026-000123-K4QM';

RegisterStub _register() => RegisterStub(<String, http.Response Function(http.Request)>{
      '/complaints': (_) => okBody(<String, dynamic>{'caseNumber': kCaseNumber, 'registeredAt': kRegistered, 'dueAt': kDue}),
    });

/// A signed-in cubit whose profile LOADS later: the name changes under a page that is already built.
class _LateUsers extends SignedInUsers {
  _LateUsers(super.name);

  void profileLoads(String name) {
    currentUserModel = userNamed(name);
    emit(UserDataStates(userModel: currentUserModel!));
  }
}

Future<void> _fileWith(WidgetTester tester, {String? name}) async {
  if (name != null) await tester.enterText(fieldUnder('الاسم'), name);
  await tester.enterText(fieldUnder('الموضوع'), 'إعلان بسعر غير صحيح');
  await tester.enterText(fieldUnder('تفاصيل الشكوى'), 'السعر المكتوب في الإعلان غير السعر الذي طلبه المعلن');
  await tapIt(tester, categoryCard('service'));
  await tapIt(tester, find.text('إرسال الشكوى وقيدها'));
}

/// What the case page's notice hands the complainant: the case the door answered, as its complainant.
MyComplaintCase _myCase() => MyComplaintCase.fromJson(<String, dynamic>{
      'caseNumber': _caseNo, 'role': 'complainant', 'status': 'inReview', 'statusLabel': 'قيد المعالجة',
      'registeredAt': '2026-11-07T10:41:00.000Z', 'dueAt': '2026-11-20T22:30:00.000Z', 'closedAt': null,
    })!;

void main() {
  group('the name, from the account', () {
    testWidgets('A SIGNED-IN COMPLAINANT\'S FORM starts with the account\'s name beside their number, and files it untouched',
        (WidgetTester tester) async {
      final RegisterStub s = _register();
      await pumpPage(tester, ComplaintsPage(phone: kPhone, api: s.client()), users: SignedInUsers(_accountName));
      expect(textOf(tester, fieldUnder('الاسم')), _accountName);
      expect(textOf(tester, fieldUnder('رقم الجوال')), kPhone);

      await _fileWith(tester);
      expect(s.paths, <String>['/complaints']);
      expect(s.body(0)['name'], _accountName);
      await toastsOut(tester);
    });

    testWidgets('AN EDITED NAME wins: the register gets the one in the field, not the account\'s (a complaint may be filed for another)',
        (WidgetTester tester) async {
      final RegisterStub s = _register();
      await pumpPage(tester, ComplaintsPage(phone: kPhone, api: s.client()), users: SignedInUsers(_accountName));
      await _fileWith(tester, name: 'مثال مختلف');
      expect(s.body(0)['name'], 'مثال مختلف');
      expect(s.body(0)['name'], isNot(_accountName), reason: 'the wrong-pick fixture: the account\'s name differs from the typed one');
      await toastsOut(tester);
    });

    testWidgets('THE CASE PAGE\'S WAY IN, which can switch to «تقديم شكوى», has the name too: not a track-only door (review B-48-1)',
        (WidgetTester tester) async {
      await pumpPage(tester, MyComplaintCasePage(complaint: _myCase(), phone: kPhone), users: SignedInUsers(_accountName));
      await tapIt(tester, find.byKey(const ValueKey<String>('my-complaint-track')));
      expect(find.byType(ComplaintsPage), findsOneWidget);
      expect(find.text('بيانات مقدم الشكوى'), findsNothing, reason: 'it opens on the lookup');

      await tapIt(tester, find.text('تقديم شكوى'));
      expect(find.text('بيانات مقدم الشكوى'), findsOneWidget);
      expect(textOf(tester, fieldUnder('الاسم')), _accountName);
      expect(textOf(tester, fieldUnder('رقم الجوال')), kPhone);
    });

    testWidgets('A GUEST has an empty name even where a profile is still held, and no stand-in; an account with NO name has none either, '
        'and sending says so', (WidgetTester tester) async {
      await pumpPage(tester, ComplaintsPage(phone: 'guest', api: _register().client()), users: SignedInUsers(_accountName));
      expect(textOf(tester, fieldUnder('الاسم')), '');
      expect(textOf(tester, fieldUnder('رقم الجوال')), '');

      final RegisterStub s = _register();
      await pumpPage(tester, ComplaintsPage(phone: kPhone, api: s.client()), users: SignedInUsers(''));
      expect(textOf(tester, fieldUnder('الاسم')), '', reason: 'a fresh account: left for the person to type, never «مستخدم»');
      await tester.enterText(fieldUnder('الموضوع'), 'إعلان بسعر غير صحيح');
      await tester.enterText(fieldUnder('تفاصيل الشكوى'), 'السعر المكتوب في الإعلان غير السعر الذي طلبه المعلن');
      await tapIt(tester, categoryCard('ad'));
      await tapIt(tester, find.text('إرسال الشكوى وقيدها'));
      expect(s.api, isEmpty);
      expect(find.text('برجاء إدخال الاسم كاملاً'), findsOneWidget);
    });

    testWidgets('A PROFILE NOT LOADED YET, and a tree with no account cubit at all, start empty: nothing waits and nothing throws',
        (WidgetTester tester) async {
      await pumpPage(tester, ComplaintsPage(phone: kPhone, api: _register().client()), users: SignedInUsers(null));
      expect(textOf(tester, fieldUnder('الاسم')), '');
      await pumpPage(tester, ComplaintsPage(phone: kPhone, api: _register().client()));
      expect(textOf(tester, fieldUnder('الاسم')), '');
      expect(tester.takeException(), isNull);
    });

    testWidgets('A PROFILE THAT LOADS LATER never writes over what the person has typed, nor fills a field they have emptied',
        (WidgetTester tester) async {
      final _LateUsers users = _LateUsers(null);
      await pumpPage(tester, ComplaintsPage(phone: kPhone, api: _register().client()), users: users);
      await tester.enterText(fieldUnder('الاسم'), 'اسم كتبه صاحبه');
      users.profileLoads(_accountName);
      // The page is built again (a tap on a type): a name read in build would be laid over the field now.
      await tapIt(tester, categoryCard('ad'));
      expect(textOf(tester, fieldUnder('الاسم')), 'اسم كتبه صاحبه');

      await tester.enterText(fieldUnder('الاسم'), '');
      users.profileLoads('اسم آخر للحساب');
      await tapIt(tester, categoryCard('service'));
      expect(textOf(tester, fieldUnder('الاسم')), '', reason: 'derived once, at construction: never synced');
    });

    testWidgets('«تقديم شكوى أخرى» keeps the name, as the number: the same person files the second', (WidgetTester tester) async {
      final RegisterStub s = _register();
      await pumpPage(tester, ComplaintsPage(phone: kPhone, api: s.client()), users: SignedInUsers(_accountName));
      await _fileWith(tester);
      await toastsOut(tester);
      await tapIt(tester, find.text('تقديم شكوى أخرى'));
      expect(textOf(tester, fieldUnder('الاسم')), _accountName);
    });

    testWidgets('A LONG ACCOUNT NAME is cut at 80 code points before the form shows it, and what is filed is what the field shows',
        (WidgetTester tester) async {
      final RegisterStub s = _register();
      final String long = 'ب' * 100;
      await pumpPage(tester, ComplaintsPage(phone: kPhone, api: s.client()), users: SignedInUsers(long));
      expect(codePointCount(textOf(tester, fieldUnder('الاسم'))), 80);
      await _fileWith(tester);
      expect(codePointCount(s.body(0)['name'] as String), 80);
      expect(s.body(0)['name'], 'ب' * 80);
      await toastsOut(tester);
    });
  });

  group('the cut, in the register\'s unit', () {
    test('a name within the limit is only trimmed; nothing and nothing but blanks are empty', () {
      expect(ComplaintsPage.nameFor('  عمر بن سعد  '), 'عمر بن سعد');
      expect(ComplaintsPage.nameFor(null), '');
      expect(ComplaintsPage.nameFor(''), '');
      expect(ComplaintsPage.nameFor('   '), '');
      expect(ComplaintsPage.nameFor('ب' * 80), 'ب' * 80);
    });

    test('an emoji at the limit stays whole: 79 letters and one emoji are 80 code points, 81 UTF-16 units (a unit cut splits the pair)', () {
      final String name = '${'ب' * 79}😀${'ج' * 10}';
      final String cut = ComplaintsPage.nameFor(name);
      expect(cut, '${'ب' * 79}😀');
      expect(codePointCount(cut), 80);
      expect(cut.length, 81, reason: 'a substring(0, 80) would have ended on half of the emoji');
    });

    test('80 LETTERS EACH CARRYING A MARK are 160 code points, and are cut to 40 whole ones: the server keeps 80 code points, so the field '
        'must not show more than it stores (review B-48-2)', () {
      final String name = List<String>.filled(80, 'بّ').join(); // beh + shadda: one letter to the reader, two code points
      expect(name.characters.length, 80);
      expect(codePointCount(name), 160);
      final String cut = ComplaintsPage.nameFor(name);
      expect(codePointCount(cut), 80);
      expect(cut.characters.length, 40);
      expect(cut.characters.every((String c) => c == 'بّ'), isTrue, reason: 'no letter left without its mark');
    });

    test('a letter that would run over the limit with its marks is left out whole, not kept without them', () {
      final String cut = ComplaintsPage.nameFor('${'ب' * 79}بّ');
      expect(cut, 'ب' * 79);
      expect(codePointCount(cut), 79);
    });
  });

  group('the case number, on the way in from a case page (found 2)', () {
    testWidgets('«متابعة الشكوى» opens the lookup with the case NUMBER and the phone in their fields, and looks NOTHING up: the register is '
        'asked once, when the person presses the button, with the number and phone that were filled (review S-1)', (WidgetTester tester) async {
      final RegisterStub s = RegisterStub(<String, FutureOr<http.Response> Function(http.Request)>{
        '/complaints/track': (_) => okBody(<String, dynamic>{'complaint': trackedCase(caseNumber: _caseNo)}),
      });
      await pumpPage(tester, MyComplaintCasePage(complaint: _myCase(), phone: kPhone, complaintsApi: s.client()),
          users: SignedInUsers(_accountName));
      await tapIt(tester, find.byKey(const ValueKey<String>('my-complaint-track')));
      await tester.pump(const Duration(seconds: 5));
      await tester.pumpAndSettle();

      expect(find.text('رقم قيد الشكوى'), findsOneWidget);
      expect(textOf(tester, fieldUnder('رقم قيد الشكوى')), _caseNo);
      expect(textOf(tester, fieldUnder('رقم الجوال')), kPhone);
      expect(s.count('/complaints/track'), 0, reason: 'an automatic lookup on the way in is not asked for (found 2)');
      expect(find.text('سجل الإجراءات'), findsNothing);
      expect(find.text('عرض حالة الشكوى'), findsOneWidget);

      await tapIt(tester, find.text('عرض حالة الشكوى'));
      expect(s.paths, <String>['/complaints/track']);
      expect(s.body(0), <String, dynamic>{'caseNumber': _caseNo, 'phone': kPhone});
      await toastsOut(tester);
    });

    testWidgets('A PAGE OPENED WITHOUT A CASE has an empty number, as before: the profile\'s way in, and the page on its own',
        (WidgetTester tester) async {
      await pumpPage(tester, ComplaintsPage(phone: kPhone, track: true, api: _register().client()));
      expect(textOf(tester, fieldUnder('رقم قيد الشكوى')), '');
    });
  });
}
