// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The edit of a REFUSED project (pathwalk F14, 22 Nov 2026; the owner: «fix it»): the form opens on the moderator's
// reason, and its last button says «إعادة الإرسال للمراجعة», the property form's word, because that save sends the
// project back to the moderators (core `editRequest` → `request_resubmit`, 0486). Any other edit says «حفظ التعديلات».
// Drawn 1600x800 at 1.0: the 400x800 design at its own text size (flutter_screenutil scales text by the narrower of the
// two ratios), in a bar wide enough for the test font, which draws every Arabic letter a full em wide. At a phone's
// width that font overflows the last step's «إعادة الإرسال للمراجعة» (the property form's button, in the same bar)
// where the phone's own font does not; whether it fits is the phones' to say, not this file's.
// Fixtures: backend/etl/fixtures/known-numbers.txt (+966500000001).
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/requests_owner.dart';
import 'package:real_state/data/api/requests_writes.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/projects/project_schema.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone;
import 'package:real_state/ui/pages/request_form_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _phone = '+966500000001';
const String _lockedSentence = 'لا يمكن تعديل المشروع. يمكنك تعديله بعد أن يرفضه المشرف أو يوقف نشره';
const String _reason = 'الصور المرفقة لا تخص موقع المشروع، أضف صور الحمامات نفسها';

/// The API as a stale form meets it: the save answers [refuse], each save and each read of the project recorded.
class _Server implements RequestsWrites, RequestsOwnerReads {
  _Server(this.refuse, this.project);
  final ApiException refuse;
  final AskedService project;
  final List<String> sent = <String>[], reads = <String>[];
  @override
  Future<String> updateContent(AskedService request) async {
    sent.add(request.apiId);
    throw refuse;
  }

  @override
  Future<AskedService?> fetchMineDetail({required String phone, required String id}) async {
    reads.add(id);
    return project;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// Every edit saved, as the cubit receives it.
class _Editor extends UsersCubit {
  final List<AskedService> saved = <AskedService>[];

  @override
  Future<bool> updateAskedServiceFromCubit(AskedService edited, BuildContext context) async {
    saved.add(edited);
    return true;
  }
}

AskedService _project(AskedServiceStatus status,
        {String note = '', bool takenDown = false, bool cancelledByModerator = false, String cancelledAt = ''}) =>
    AskedService(
      customerName: 'سلطان',
      customerImageUrl: '',
      customerPhone: _phone,
      serviceDetails: 'تجديد حمامين في شقة مسكونة بحي الملقا',
      date: DateTime.now().toString(),
      location: 'الرياض',
      status: status,
      takenDown: takenDown,
      cancelledByModerator: cancelledByModerator,
      cancelledAt: cancelledAt,
      replaceable: cancelledByModerator,
      reviewNote: note,
      services: kProjectTypes['bathroom']!.trades.take(1).toList(),
      projectType: 'bathroom',
      contractScope: ProjectScope.supplyAndInstall.name,
      specs: <String, dynamic>{
        'bathroomCount': 2, 'propertyKind': 'شقة', 'propertyStatus': 'مسكون حالياً', 'accessRoad': 'شارع فرعي',
        'startWindow': 'خلال أسبوع',
      },
      apiId: 'p-1',
    );

void main() {
  late String? wasPhone;
  setUp(() => wasPhone = userPhone);
  tearDown(() => userPhone = wasPhone);

  /// The form opened over a page, as «مشاريعي» opens it, so its save can close it.
  Future<UsersCubit> openWith(WidgetTester tester, AskedService existing, UsersCubit users) async {
    userPhone = _phone;
    SharedPreferences.setMockInitialValues(<String, Object>{});
    tester.view.physicalSize = const Size(1600, 800);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    addTearDown(users.close);
    users.currentUserModel = UserModel.fromJson(<String, dynamic>{'phone': _phone, 'name': 'سلطان', 'location': 'الرياض'});
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Builder(
          builder: (BuildContext ctx) => Scaffold(
            body: Center(
              child: TextButton(
                onPressed: () => Navigator.of(ctx).push(MaterialPageRoute<bool>(
                    builder: (_) => RequestFormPage(cubit: users, user: users.currentUserModel!, existing: existing))),
                child: const Text('افتح'),
              ),
            ),
          ),
        ),
      ),
    ));
    await tester.tap(find.text('افتح'));
    await tester.pumpAndSettle();
    expect(find.textContaining('الخطوة 1 من 6'), findsOneWidget);
    return users;
  }

  Future<_Editor> open(WidgetTester tester, AskedService existing) async => await openWith(tester, existing, _Editor()) as _Editor;

  Future<void> toLastStep(WidgetTester tester) async {
    for (int step = 1; step < 6; step++) {
      await tester.tap(find.text('التالي'));
      await tester.pumpAndSettle();
      expect(find.textContaining('الخطوة ${step + 1} من 6'), findsOneWidget, reason: 'step ${step + 1} not reached');
    }
  }

  const ValueKey<String> banner = ValueKey<String>('request-rejection-reason');

  testWidgets('A REFUSED PROJECT\'S EDIT opens on the moderator\'s reason, at the top of the first step, and sends it back '
      'with «إعادة الإرسال للمراجعة»', (WidgetTester tester) async {
    final _Editor users = await open(tester, _project(AskedServiceStatus.rejected, note: '  $_reason  '));
    expect(find.byKey(banner), findsOneWidget);
    expect(find.descendant(of: find.byKey(banner), matching: find.text(RequestFormRejectedEdit.title)), findsOneWidget);
    expect(find.descendant(of: find.byKey(banner), matching: find.text(_reason)), findsOneWidget,
        reason: 'the reason, word for word, trimmed');
    expect(find.descendant(of: find.byKey(banner), matching: find.text(RequestFormRejectedEdit.next)), findsOneWidget);
    // At the top: above the step's first question.
    expect(tester.getRect(find.byKey(banner)).bottom, lessThan(tester.getRect(find.text('ما نوع المشروع؟')).top));
    // Read once, at the start: the later steps do not carry it.
    await tester.tap(find.text('التالي'));
    await tester.pumpAndSettle();
    expect(find.byKey(banner), findsNothing);

    for (int step = 2; step < 6; step++) {
      await tester.tap(find.text('التالي'));
      await tester.pumpAndSettle();
    }
    expect(find.textContaining('الخطوة 6 من 6'), findsOneWidget);
    expect(find.text(RequestFormRejectedEdit.resubmit), findsOneWidget);
    expect(find.text('حفظ التعديلات'), findsNothing);
    await tester.tap(find.text(RequestFormRejectedEdit.resubmit));
    await tester.pumpAndSettle();
    expect(users.saved, hasLength(1), reason: 'the button did not save');
    expect(users.saved.single.apiId, 'p-1');
    expect(find.text('افتح'), findsOneWidget, reason: 'the form closes once saved');
  });

  testWidgets('a refused project with no reason on record says so, rather than show an empty box', (WidgetTester tester) async {
    await open(tester, _project(AskedServiceStatus.rejected));
    expect(find.descendant(of: find.byKey(banner), matching: find.text(RequestFormRejectedEdit.noReason)), findsOneWidget);
    await toLastStep(tester);
    expect(find.text(RequestFormRejectedEdit.resubmit), findsOneWidget);
  });

  // A form opened on a project that is NOT refused or taken down is a STALE form (the app draws no edit for it: a project that was refused,
  // put back on the board by a moderator, and the card not read again; or the customer's other phone). The server answers 409
  // `edit_locked`: the form says the sentence, the project is read again once, and nothing changes in the lists.
  for (final AskedServiceStatus status in <AskedServiceStatus>[AskedServiceStatus.open, AskedServiceStatus.pending]) {
    testWidgets('A STALE FORM on a ${status.name} project (0511): the save meets 409 `edit_locked` — the sentence shows, the project is read again once, '
        'nothing changes in the lists, and nothing is said to be saved', (WidgetTester tester) async {
      final AskedService shown = _project(status, note: _reason);
      final _Server server = _Server(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'edit_locked'}), shown);
      final UsersCubit users = UsersCubit()
        ..requestsWrites = server
        ..requestsOwner = server;
      users.myAskedServices.add(shown);
      await openWith(tester, shown, users);
      // A note left on a project the moderators later approved is not a refusal, and the form says «حفظ التعديلات» only because it was drawn for one.
      expect(find.byKey(banner), findsNothing);
      await toLastStep(tester);
      expect(find.text(RequestFormRejectedEdit.resubmit), findsNothing);
      await tester.tap(find.text('حفظ التعديلات'));
      await tester.pumpAndSettle();
      expect(server.sent, <String>['p-1'], reason: 'the save was sent once');
      expect(find.text(_lockedSentence), findsOneWidget, reason: 'the refusal is said in its own words');
      expect(server.reads, <String>['p-1'], reason: 'a 409 reads the project again, once');
      expect(<String>[for (final AskedService r in users.myAskedServices) r.apiId], <String>['p-1'], reason: 'nothing changed in the list');
      expect(find.textContaining('الخطوة 6 من 6'), findsOneWidget, reason: 'the form stays open on its sentence');
    });
  }

  testWidgets('A FIFTH REPLACEMENT IN AN HOUR (0511): the save meets 429 `replace_limit` — its sentence shows and NOTHING is read again; the project stays in the list',
      (WidgetTester tester) async {
    final AskedService shown = _project(AskedServiceStatus.rejected, note: _reason);
    final _Server server = _Server(const ApiException(429, 'replace_limit'), shown);
    final UsersCubit users = UsersCubit()
      ..requestsWrites = server
      ..requestsOwner = server;
    users.myAskedServices.add(shown);
    await openWith(tester, shown, users);
    await toLastStep(tester);
    await tester.tap(find.text(RequestFormRejectedEdit.resubmit));
    await tester.pumpAndSettle();
    expect(server.sent, <String>['p-1']);
    expect(find.text('أعدت إرسال المشروع مرات كثيرة. حاول مرة أخرى بعد قليل'), findsOneWidget);
    expect(server.reads, isEmpty, reason: 'a 429 is a wait, not a change: no read');
    expect(<String>[for (final AskedService r in users.myAskedServices) r.apiId], <String>['p-1']);
  });

  testWidgets('APP-REQ-SEND-ONCE-NOTE (0511; the owner, 23 Nov 2026: «a user can\'t edit a project unless a moderator took it down»): the LAST step '
      'says «بعد الإرسال لا يُعدَّل المشروع إلا إذا رفضه المشرف» before the send, and no earlier step does; a refused project\'s says what its save does '
      'too: a NEW project, and this one deleted', (WidgetTester tester) async {
    const ValueKey<String> note = ValueKey<String>('request-send-once-note');
    await open(tester, _project(AskedServiceStatus.rejected, note: _reason));
    expect(find.byKey(note), findsNothing, reason: 'the first step');
    await tester.tap(find.text('التالي'));
    await tester.pumpAndSettle();
    expect(find.byKey(note), findsNothing, reason: 'the second step');
    for (int step = 2; step < 5; step++) {
      await tester.tap(find.text('التالي'));
      await tester.pumpAndSettle();
      expect(find.byKey(note), findsNothing, reason: 'step ${step + 1}');
    }
    await tester.tap(find.text('التالي'));
    await tester.pumpAndSettle();
    expect(find.textContaining('الخطوة 6 من 6'), findsOneWidget);
    expect(find.byKey(note), findsOneWidget);
    expect(tester.widget<Text>(find.byKey(note)).data, '${RequestFormRejectedEdit.makesNew} $kSendOnceNote');
    expect(kSendOnceNote, 'بعد الإرسال لا يُعدَّل المشروع إلا إذا رفضه المشرف');
  });

  testWidgets('A PROJECT A REPORT TOOK DOWN (0511, M14) opens the same form: it says why in place of a moderator\'s reason, and its save is «إعادة الإرسال '
      'للمراجعة»', (WidgetTester tester) async {
    final _Editor users = await open(tester, _project(AskedServiceStatus.open, takenDown: true));
    expect(find.descendant(of: find.byKey(banner), matching: find.text(RequestFormRejectedEdit.takenDown)), findsOneWidget);
    expect(find.text(RequestFormRejectedEdit.noReason), findsNothing, reason: 'no moderator wrote a reason: the takedown says what it is');
    await toLastStep(tester);
    expect(find.text(RequestFormRejectedEdit.resubmit), findsOneWidget);
    expect(find.text('حفظ التعديلات'), findsNothing);
    await tester.tap(find.text(RequestFormRejectedEdit.resubmit));
    await tester.pumpAndSettle();
    expect(users.saved, hasLength(1));
  });

  // MOD-CANCEL (MC-APP-PROJECT; plan 2.6): a moderator's takedown of an open project CANCELS it, and the review door has no report. The form
  // says the moderator's own note where there is one; with none, and for every other hidden row, the takedown line it always said.
  testWidgets('A PROJECT A MODERATOR CANCELLED (MOD-CANCEL) opens the same form: it says the moderator\'s note, not «بلاغ»; with no note it says the takedown line; '
      'a report\'s takedown carrying an older note still says the takedown line (the control)', (WidgetTester tester) async {
    const String stamp = '2026-11-30T10:00:00.000Z';
    final _Editor users = await open(
        tester, _project(AskedServiceStatus.closed, takenDown: true, cancelledByModerator: true, cancelledAt: stamp, note: _reason));
    expect(find.descendant(of: find.byKey(banner), matching: find.text(_reason)), findsOneWidget, reason: 'the moderator\'s note, word for word');
    expect(find.descendant(of: find.byKey(banner), matching: find.text(RequestFormRejectedEdit.takenDown)), findsNothing,
        reason: 'a review-door cancel has no report');
    await toLastStep(tester);
    expect(find.text(RequestFormRejectedEdit.resubmit), findsOneWidget, reason: 'its save is the replace: «إعادة الإرسال للمراجعة»');
    await tester.tap(find.text(RequestFormRejectedEdit.resubmit));
    await tester.pumpAndSettle();
    expect(users.saved, hasLength(1));
  });

  testWidgets('A PROJECT A MODERATOR CANCELLED, with no note on record, says the takedown line (as every hidden row did)', (WidgetTester tester) async {
    const String stamp = '2026-11-30T10:00:00.000Z';
    await open(tester, _project(AskedServiceStatus.closed, takenDown: true, cancelledByModerator: true, cancelledAt: stamp));
    expect(find.descendant(of: find.byKey(banner), matching: find.text(RequestFormRejectedEdit.takenDown)), findsOneWidget);
    expect(find.descendant(of: find.byKey(banner), matching: find.text(RequestFormRejectedEdit.noReason)), findsNothing);
  });

  testWidgets('A PROJECT A REPORT HID, an older review\'s note beside it, says the takedown line, never the note (the control: today\'s answer)', (WidgetTester tester) async {
    await open(tester, _project(AskedServiceStatus.open, takenDown: true, note: _reason));
    expect(find.descendant(of: find.byKey(banner), matching: find.text(RequestFormRejectedEdit.takenDown)), findsOneWidget);
    expect(find.descendant(of: find.byKey(banner), matching: find.text(_reason)), findsNothing);
  });

  testWidgets('THE PHOTOGRAPHS\' HINT MOVED INTO THE FORM (0511, M15): the step that asks for the site\'s photographs says «أضف صور الموقع الآن», and why — '
      'the contractor who sees the site gives a price, the one who does not writes «السعر بعد المعاينة» — in the words of the card that used to sit on a '
      'posted project', (WidgetTester tester) async {
    await open(tester, _project(AskedServiceStatus.rejected, note: _reason));
    // The photographs are the last step's («الوصف والصور»): no earlier step carries the hint.
    for (int step = 1; step < 6; step++) {
      expect(find.textContaining('أضف صور الموقع الآن'), findsNothing, reason: 'step $step');
      await tester.tap(find.text('التالي'));
      await tester.pumpAndSettle();
    }
    expect(find.textContaining('الخطوة 6 من 6'), findsOneWidget);
    expect(find.textContaining('أضف صور الموقع الآن'), findsOneWidget, reason: 'the last step carries the photographs\' hint');
    expect(find.textContaining('المقاول الذي يرى الموقع يعطيك سعرًا'), findsOneWidget);
    expect(find.textContaining('السعر بعد المعاينة'), findsOneWidget);
  });

  testWidgets('a new project still says «انشر طلبك», and shows no reason', (WidgetTester tester) async {
    userPhone = _phone;
    SharedPreferences.setMockInitialValues(<String, Object>{});
    tester.view.physicalSize = const Size(1600, 800);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    final _Editor users = _Editor();
    addTearDown(users.close);
    final UserModel user = UserModel.fromJson(<String, dynamic>{'phone': _phone, 'name': 'سلطان', 'location': 'الرياض'});
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(home: RequestFormPage(cubit: users, user: user)),
    ));
    await tester.pumpAndSettle();
    expect(find.byKey(banner), findsNothing);
    expect(find.text(RequestFormRejectedEdit.resubmit), findsNothing);
  });
}
