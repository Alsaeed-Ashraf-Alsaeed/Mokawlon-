// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// PATHWALK ROUND 5, ITEM 45 (F55): «a complaint saved as إعلان عقاري although خدمات المنصة والحساب was tapped». The server stores
// exactly the type it is sent, so the fault was the form: it STARTED with «إعلان عقاري» chosen, drew «chosen» by colour alone, and
// left the gap between two cards outside the card's tap, so a tap that did not land read as a choice and a complaint went out
// under a type nobody had picked. And no test ever tapped a type: the old ones filed on the default.
//
// The form now starts with NO type; the chosen card says so by its fill, its outline and a check mark; the gap below a card is
// part of it; filing with none says «برجاء اختيار نوع الشكوى» under the picker, with nothing sent; «تقديم شكوى أخرى» starts the
// next complaint with none again. The report sheet's twin is in test/report_sheet_reason_pick_test.dart.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:real_state/data/models/complaint.dart';
import 'package:real_state/ui/pages/complaints_page.dart';

import 'complaints_page_support.dart';

const String _pickSentence = 'برجاء اختيار نوع الشكوى';

RegisterStub _register() => RegisterStub(<String, http.Response Function(http.Request)>{
      '/complaints': (_) => okBody(<String, dynamic>{'caseNumber': kCaseNumber, 'registeredAt': kRegistered, 'dueAt': kDue}),
    });

/// The form with everything but the type filled, as a person leaves it before they choose.
Future<void> _fillWithoutType(WidgetTester tester) async {
  await tester.enterText(fieldUnder('الاسم'), 'مشتكي التجربة');
  await tester.enterText(fieldUnder('الموضوع'), 'إعلان بسعر غير صحيح');
  await tester.enterText(fieldUnder('تفاصيل الشكوى'), 'السعر المكتوب في الإعلان غير السعر الذي طلبه المعلن');
}

/// Whether a text field has the keyboard now.
bool _focusedField(WidgetTester tester) =>
    tester.widgetList<EditableText>(find.byType(EditableText)).any((EditableText e) => e.focusNode.hasFocus);

/// The decoration of a card's coloured box (the one inside the tap).
BoxDecoration _boxOf(WidgetTester tester, String key) => tester
    .widget<Container>(find.descendant(of: categoryCard(key), matching: find.byType(Container)).first)
    .decoration! as BoxDecoration;

void main() {
  setUp(() => WidgetController.hitTestWarningShouldBeFatal = true);
  tearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);

  testWidgets('THE FORM STARTS WITH NO TYPE: no card carries the check, the outline or the fill of a chosen one, and none says «selected»',
      (WidgetTester tester) async {
    final SemanticsHandle semantics = tester.ensureSemantics();
    await pumpPage(tester, ComplaintsPage(phone: kPhone, api: _register().client()));
    expect(categoryChecks, findsNothing);
    final Set<Color?> fills = <Color?>{
      for (final ComplaintCategory c in ComplaintCategory.values) (_boxOf(tester, c.key).color),
    };
    expect(fills, hasLength(1), reason: 'six cards, one look: nothing is chosen');
    for (final ComplaintCategory c in ComplaintCategory.values) {
      expect((_boxOf(tester, c.key).border! as Border).top.color, Colors.transparent, reason: c.key);
      expect(tester.getSemantics(categoryCard(c.key)), isSemantics(isSelected: false, isButton: true), reason: c.key);
    }
    expect(find.byKey(const ValueKey<String>('complaint-category-missing')), findsNothing, reason: 'the sentence waits for a send');
    semantics.dispose();
  });

  for (final ComplaintCategory option in ComplaintCategory.values) {
    testWidgets('TAPPING «${option.label}» files THAT type, ${option.key}: what is sent is what was tapped, and the old default is never it',
        (WidgetTester tester) async {
      final RegisterStub s = _register();
      await pumpPage(tester, ComplaintsPage(phone: kPhone, api: s.client()));
      await _fillWithoutType(tester);
      await tapIt(tester, categoryCard(option.key));
      expect(categoryChecks, findsOneWidget);
      expect(find.descendant(of: categoryCard(option.key), matching: categoryChecks), findsOneWidget, reason: 'the check is on the card tapped');
      await tapIt(tester, find.text('إرسال الشكوى وقيدها'));

      expect(s.paths, <String>['/complaints']);
      expect(s.body(0)['category'], option.key);
      if (option != ComplaintCategory.ad) expect(s.body(0)['category'], isNot('ad'), reason: 'the wrong-pick fixture: the old default');
      await toastsOut(tester);
    });
  }

  testWidgets('A TAP ON ANOTHER TYPE moves the choice: B is what is sent, and exactly one card carries the check, the outline and the fill',
      (WidgetTester tester) async {
    final SemanticsHandle semantics = tester.ensureSemantics();
    final RegisterStub s = _register();
    await pumpPage(tester, ComplaintsPage(phone: kPhone, api: s.client()));
    await _fillWithoutType(tester);
    await tapIt(tester, categoryCard('service'));
    await tapIt(tester, categoryCard('payment'));

    expect(categoryChecks, findsOneWidget);
    expect(find.descendant(of: categoryCard('payment'), matching: categoryChecks), findsOneWidget);
    expect(find.descendant(of: categoryCard('service'), matching: categoryChecks), findsNothing, reason: 'the first choice let go');
    final BoxDecoration chosen = _boxOf(tester, 'payment');
    final BoxDecoration other = _boxOf(tester, 'service');
    expect(<Object?>[(chosen.border! as Border).top.color != Colors.transparent, (other.border! as Border).top.color],
        <Object?>[true, Colors.transparent], reason: 'the outline is told apart from the fill: it is not colour alone');
    expect(chosen.color, isNot(other.color));
    expect(tester.getSemantics(categoryCard('payment')), isSemantics(isSelected: true, isButton: true));
    expect(tester.getSemantics(categoryCard('service')), isSemantics(isSelected: false, isButton: true));

    await tapIt(tester, find.text('إرسال الشكوى وقيدها'));
    expect(s.paths, <String>['/complaints']);
    expect(s.body(0)['category'], 'payment');
    await toastsOut(tester);
    semantics.dispose();
  });

  testWidgets('FILING WITH NO TYPE sends nothing and says «برجاء اختيار نوع الشكوى» under the picker; a tap on a type takes the sentence away',
      (WidgetTester tester) async {
    final RegisterStub s = _register();
    await pumpPage(tester, ComplaintsPage(phone: kPhone, api: s.client()));
    await _fillWithoutType(tester);
    await tapIt(tester, find.text('إرسال الشكوى وقيدها'));

    expect(s.api, isEmpty, reason: 'the old form filed this as «إعلان عقاري»');
    expect(find.text(_pickSentence), findsOneWidget);
    final double sentenceAt = tester.getTopLeft(find.text(_pickSentence)).dy;
    expect(sentenceAt, greaterThan(tester.getBottomLeft(categoryCard('other')).dy - 1), reason: 'under the last card');
    expect(sentenceAt, lessThan(tester.getTopLeft(fieldUnder('الموضوع')).dy), reason: 'above the fields that follow the picker');
    expect(find.text('برجاء إدخال الاسم كاملاً'), findsNothing, reason: 'the sentence is the type\'s, not another refusal');

    await tapIt(tester, categoryCard('other'));
    expect(find.text(_pickSentence), findsNothing);
  });

  testWidgets('A REFUSAL ABOVE THE PICKER comes first, as the form reads top to bottom: no name and no type says the name, under the button',
      (WidgetTester tester) async {
    final RegisterStub s = _register();
    await pumpPage(tester, ComplaintsPage(phone: kPhone, api: s.client()));
    await tester.enterText(fieldUnder('الموضوع'), 'إعلان بسعر غير صحيح');
    await tester.enterText(fieldUnder('تفاصيل الشكوى'), 'السعر المكتوب في الإعلان غير السعر الذي طلبه المعلن');
    await tapIt(tester, find.text('إرسال الشكوى وقيدها'));

    expect(s.api, isEmpty);
    expect(find.text('برجاء إدخال الاسم كاملاً'), findsOneWidget);
    expect(find.text(_pickSentence), findsNothing, reason: 'one refusal at a time');
  });

  testWidgets('THE GAP BETWEEN TWO CARDS is part of the upper one: a tap that lands in it chooses that card, and not nothing',
      (WidgetTester tester) async {
    await pumpPage(tester, ComplaintsPage(phone: kPhone, api: _register().client()));
    final Rect card = tester.getRect(categoryCard('advertiser'));
    final Rect painted = tester.getRect(find.descendant(of: categoryCard('advertiser'), matching: find.byType(Container)).first);
    expect(card.bottom - painted.bottom, greaterThan(4), reason: 'the card\'s tap reaches below what is painted');
    await tester.tapAt(Offset(card.center.dx, card.bottom - 2));
    await tester.pumpAndSettle();
    expect(find.descendant(of: categoryCard('advertiser'), matching: categoryChecks), findsOneWidget);
    expect(categoryChecks, findsOneWidget);
  });

  testWidgets('ON A PHONE the sentence is brought into view: the picker, far above the button, is not built there, and the page goes back to it',
      (WidgetTester tester) async {
    final RegisterStub s = _register();
    await pumpPage(tester, ComplaintsPage(phone: kPhone, api: s.client()), logicalHeight: 800);
    final Finder page = find.byType(Scrollable).first;
    await tester.enterText(fieldUnder('الاسم'), 'مشتكي التجربة');
    await tester.scrollUntilVisible(find.text('الموضوع *'), 300, scrollable: page);
    await tester.enterText(fieldUnder('الموضوع'), 'إعلان بسعر غير صحيح');
    await tester.scrollUntilVisible(find.text('تفاصيل الشكوى *'), 300, scrollable: page);
    await tester.enterText(fieldUnder('تفاصيل الشكوى'), 'السعر المكتوب في الإعلان غير السعر الذي طلبه المعلن');
    await tester.scrollUntilVisible(find.text('إرسال الشكوى وقيدها'), 300, scrollable: page);
    await tester.tap(find.text('إرسال الشكوى وقيدها'));
    await tester.pump();
    expect(categoryCard('ad'), findsNothing, reason: 'the picker is above what a lazy list built: this is the case the page must handle');
    await tester.pumpAndSettle();

    expect(s.api, isEmpty);
    expect(find.text(_pickSentence), findsOneWidget);
    final Rect at = tester.getRect(find.text(_pickSentence));
    expect(<bool>[at.top >= 0, at.bottom <= 800], <bool>[true, true], reason: 'the sentence is on screen, not above or below it: $at');
  });

  /// A phone (800 high) with the keyboard up (300 high), the details just typed, the send button pressed. [name] is what the name
  /// field holds; [pickType] chooses a type first. Returns the page's list: the band the person can see.
  Future<Rect> pressSendWithKeyboard(WidgetTester tester, RegisterStub s, {required String name, bool pickType = false}) async {
    await pumpPage(tester, ComplaintsPage(phone: kPhone, api: s.client()), logicalHeight: 800);
    final Finder page = find.byType(Scrollable).first;
    await tester.enterText(fieldUnder('الاسم'), name);
    if (pickType) await tapIt(tester, categoryCard('service'));
    await tester.scrollUntilVisible(find.text('الموضوع *'), 300, scrollable: page);
    await tester.enterText(fieldUnder('الموضوع'), 'إعلان بسعر غير صحيح');
    await tester.scrollUntilVisible(find.text('تفاصيل الشكوى *'), 300, scrollable: page);
    await tester.enterText(fieldUnder('تفاصيل الشكوى'), 'السعر المكتوب في الإعلان غير السعر الذي طلبه المعلن');
    // The keyboard is up: 300 logical px at the bottom (900 physical at 3x), and the field being typed in has the focus.
    tester.view.viewInsets = const FakeViewPadding(bottom: 900);
    addTearDown(tester.view.resetViewInsets);
    await tester.pumpAndSettle();
    expect(_focusedField(tester), isTrue, reason: 'the person is typing');
    await tester.scrollUntilVisible(find.text('إرسال الشكوى وقيدها'), 300, scrollable: page);
    await tester.tap(find.text('إرسال الشكوى وقيدها'));
    await tester.pumpAndSettle();
    return tester.getRect(find.byType(ListView).first);
  }

  testWidgets('WITH THE KEYBOARD UP a send with no type puts the keyboard down and brings the SENTENCE into view, not the top of the picker '
      '(whose foot it is, 430 px lower): the person sees why the button did nothing (review S-3, P4)', (WidgetTester tester) async {
    final RegisterStub s = _register();
    final Rect band = await pressSendWithKeyboard(tester, s, name: 'مشتكي التجربة');
    expect(band.bottom, lessThan(560), reason: 'the keyboard took its 300: this is the room the person has');
    expect(s.api, isEmpty);
    expect(_focusedField(tester), isFalse, reason: 'the keyboard goes down');
    final Rect at = tester.getRect(find.text(_pickSentence));
    expect(<bool>[at.top >= band.top, at.bottom <= band.bottom], <bool>[true, true], reason: 'the sentence is in $band, and stands at $at');
  });

  testWidgets('WITH THE KEYBOARD UP any other refusal puts the keyboard down and stands in view the same way: the name, here', (WidgetTester tester) async {
    final RegisterStub s = _register();
    final Rect band = await pressSendWithKeyboard(tester, s, name: '', pickType: true);
    expect(s.api, isEmpty);
    expect(_focusedField(tester), isFalse);
    final Rect at = tester.getRect(find.text('برجاء إدخال الاسم كاملاً'));
    expect(<bool>[at.top >= band.top, at.bottom <= band.bottom], <bool>[true, true], reason: 'the sentence is in $band, and stands at $at');
  });

  testWidgets('«تقديم شكوى أخرى» STARTS WITH NO TYPE AGAIN: the name and number stay, the choice does not, and sending without one files nothing',
      (WidgetTester tester) async {
    final RegisterStub s = _register();
    await pumpPage(tester, ComplaintsPage(phone: kPhone, api: s.client()));
    await _fillWithoutType(tester);
    await tapIt(tester, categoryCard('privacy'));
    await tapIt(tester, find.text('إرسال الشكوى وقيدها'));
    expect(s.body(0)['category'], 'privacy');
    await toastsOut(tester);

    await tapIt(tester, find.text('تقديم شكوى أخرى'));
    expect(categoryChecks, findsNothing, reason: 'a new complaint is a new choice');
    expect(textOf(tester, fieldUnder('الاسم')), 'مشتكي التجربة');
    expect(textOf(tester, fieldUnder('رقم الجوال')), kPhone);
    await tester.enterText(fieldUnder('الموضوع'), 'شكوى ثانية عن إعلان آخر');
    await tester.enterText(fieldUnder('تفاصيل الشكوى'), 'السعر المكتوب في الإعلان الثاني غير السعر الذي طلبه المعلن');
    await tapIt(tester, find.text('إرسال الشكوى وقيدها'));
    expect(s.paths, <String>['/complaints'], reason: 'the second complaint was not sent under the first one\'s type');
    expect(find.text(_pickSentence), findsOneWidget);

    await tapIt(tester, categoryCard('service'));
    await tapIt(tester, find.text('إرسال الشكوى وقيدها'));
    expect(s.paths, <String>['/complaints', '/complaints']);
    expect(s.body(1)['category'], 'service');
    await toastsOut(tester);
  });
}
