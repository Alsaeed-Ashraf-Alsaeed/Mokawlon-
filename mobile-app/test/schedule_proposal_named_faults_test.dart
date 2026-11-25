// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The schedule PROPOSAL sheet names the milestone at fault, as the acceptance's fit sheet does (offrw B6b; b2cfix «Left» 3). Before, a
// contractor who moved a milestone onto another's day, or shrank the period under one he had set, was told «لكل مرحلة تاريخ انتهاء مختلف» or
// «تاريخ انتهاء إحدى المراحل خارج مدة التنفيذ» with two or three milestones on the sheet and none named. Now the sentence says which
// («مرحلتا «الحفر» و«التشطيب» …», «تاريخ انتهاء مرحلة «الحفر» خارج مدة الموعد الجديد»), the rows at fault are marked red, and the send is still
// refused before the door. Driven through the real sheet, the real date picker and the real length field.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/ui/widgets/quotes/quote_terms.dart' as terms;
import 'package:real_state/ui/widgets/quotes/schedule_sheets.dart';

import 'b6b_sheet_support.dart';

Finder _k(String key) => find.byKey(ValueKey<String>(key));

/// The contractor's proposal sheet over an offer of two milestones (الحفر on 15 December, التشطيب on 31 December, from 1 to 31 December).
Future<SheetStore> _open(WidgetTester tester, {Size size = const Size(360, 740), double scale = 1.0}) async {
  final SheetStore store = SheetStore(schedOffer());
  final SchedCubit cubit = SchedCubit(store, schedContractor);
  final ServiceApplication offer = asContractorOffer(store.offer);
  await mountSheetHost(
    tester,
    cubit,
    (BuildContext context) =>
        showScheduleProposalSheet(context, usersCubit: cubit, askedService: projectFor(true), application: offer, asContractor: true),
    size: size,
    scale: scale,
  );
  await openHostSheet(tester);
  expect(_k('scheduleSend'), findsOneWidget, reason: 'CONTROL: the proposal sheet is open');
  expect(_k('scheduleStage-k1'), findsOneWidget, reason: 'CONTROL: it carries the milestones');
  return store;
}

/// Picks [day] of December for the milestone [key] in the date picker.
Future<void> _pickStage(WidgetTester tester, String key, String day) async {
  await tester.ensureVisible(_k('scheduleStage-$key'));
  await tester.pump();
  await tester.tap(_k('scheduleStage-$key'));
  await schedFrames(tester, 8);
  expect(find.byType(DatePickerDialog), findsOneWidget, reason: 'CONTROL: the picker opened');
  await tester.tap(find.descendant(of: find.byType(DatePickerDialog), matching: find.text(day)));
  await tester.pump();
  await tester.tap(find.text('تم'));
  await schedFrames(tester, 8);
  expect(find.byType(DatePickerDialog), findsNothing, reason: 'CONTROL: the picker closed');
}

Future<void> _send(WidgetTester tester) async {
  await tester.ensureVisible(_k('scheduleSend'));
  await tester.pump();
  await tester.tap(_k('scheduleSend'));
  await schedFrames(tester, 8);
}

String? _error(WidgetTester tester) => _k('priceSheetError').evaluate().isEmpty ? null : tester.widget<Text>(_k('priceSheetError')).data;

bool _red(WidgetTester tester, String key) => tester.widget<ScheduleDayField>(_k('scheduleStage-$key')).red;

void main() {
  late DateTime Function() wasNow;
  setUp(() {
    wasNow = terms.quoteNow;
    terms.quoteNow = () => DateTime.utc(2026, 11, 25, 9);
  });
  tearDown(() => terms.quoteNow = wasNow);

  testWidgets('two milestones on the same day: the sentence names both, both rows are red, and nothing reaches the door', (WidgetTester tester) async {
    final SheetStore store = await _open(tester);
    await typeInto(tester, 'priceSheetMessage', 'نقدّم الحفر');
    expect(_red(tester, 'k1') || _red(tester, 'k2'), isFalse, reason: 'CONTROL: nothing is red before the fault');
    await _pickStage(tester, 'k1', '31');
    expect(_red(tester, 'k1') && _red(tester, 'k2'), isTrue, reason: 'both milestones on the one day are marked');
    await _send(tester);
    expect(_error(tester), 'مرحلتا «الحفر» و«التشطيب» تنتهيان في اليوم نفسه، لكل مرحلة تاريخ انتهاء مختلف');
    expect(store.sent, isEmpty, reason: 'refused before the door');
    expect(find.byKey(const ValueKey<String>('scheduleConfirm')), findsNothing, reason: 'and before the confirm');
    expect(tester.takeException(), isNull);
  });

  testWidgets('the period shrunk under a milestone the contractor had set: the sentence names the first milestone outside, the rows outside are red', (WidgetTester tester) async {
    final SheetStore store = await _open(tester);
    await typeInto(tester, 'priceSheetMessage', 'نقدّم الحفر');
    await _pickStage(tester, 'k1', '20');
    await typeInto(tester, 'scheduleLength', '10');
    await _send(tester);
    expect(_error(tester), 'تاريخ انتهاء مرحلة «الحفر» خارج مدة الموعد الجديد');
    expect(_red(tester, 'k1') && _red(tester, 'k2'), isTrue, reason: 'both are past the new end');
    expect(store.sent, isEmpty);
    expect(tester.takeException(), isNull);
  });

  testWidgets('the milestone that is fine is not named, and not red: only the second is outside', (WidgetTester tester) async {
    final SheetStore store = await _open(tester);
    await typeInto(tester, 'priceSheetMessage', 'نقدّم الحفر');
    await _pickStage(tester, 'k1', '5');
    await typeInto(tester, 'scheduleLength', '20');
    await _send(tester);
    expect(_error(tester), 'تاريخ انتهاء مرحلة «التشطيب» خارج مدة الموعد الجديد', reason: 'the first (5 December) is inside 1-20 December, the second (31) is not');
    expect(_red(tester, 'k1'), isFalse);
    expect(_red(tester, 'k2'), isTrue);
    expect(store.sent, isEmpty);
  });

  testWidgets('a good proposal still reaches the confirm: the named rules refuse nothing that was fine (control)', (WidgetTester tester) async {
    final SheetStore store = await _open(tester);
    await typeInto(tester, 'priceSheetMessage', 'نقدّم الحفر');
    await _pickStage(tester, 'k1', '10');
    await _send(tester);
    expect(_error(tester), isNull);
    expect(find.byKey(const ValueKey<String>('scheduleConfirm')), findsOneWidget, reason: 'the confirm is next');
    expect(store.sent, isEmpty, reason: 'nothing goes before it is answered');
  });

  testWidgets('on the smallest phone at the largest text the named sentence fits above the send', (WidgetTester tester) async {
    await _open(tester, size: const Size(320, 568), scale: 1.3);
    await typeInto(tester, 'priceSheetMessage', 'نقدّم الحفر');
    await _pickStage(tester, 'k1', '31');
    await _send(tester);
    expect(_error(tester), startsWith('مرحلتا «الحفر» و«التشطيب»'));
    expect(tester.takeException(), isNull);
    expect(tester.getRect(_k('priceSheetError')).bottom, lessThanOrEqualTo(tester.getRect(_k('scheduleSend')).top));
    expect(tester.getRect(_k('scheduleSend')).bottom, lessThanOrEqualTo(568));
  });
}
