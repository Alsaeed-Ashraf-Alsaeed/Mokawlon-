// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A PROJECT'S MILESTONES IN ITS CHAT (design D; the owner, 18 Nov 2026). Every request and answer is a message (0481): a request
// is a card on its sender's side, and only the newest card of a request still open carries buttons — the other side's «قبول» and
// «رفض مع السبب», the asker's «سحب الطلب»; an answer or a withdrawal is a line across the chat. The «+» beside the camera (P1)
// proposes a milestone (F1) or asks the close (C1), whose warning names ONE milestone not done. Nothing is offered where the
// doors would refuse it: a hire that ended, an account that is gone, a chat closed. Once the hire has ended, closed or
// cancelled, the R3 card at the foot of the chat asks each side to rate the other, in the box the project's page opens.

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart' show ApiException;
import 'package:real_state/data/api/api_messages.dart' show apiMessage;
import 'package:real_state/data/api/chat_nudge.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/deals_api.dart';
import 'package:real_state/data/api/milestones_api.dart';
import 'package:real_state/data/api/project_reviews.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/chat_about_model.dart';
import 'package:real_state/data/models/chat_message_model.dart';
import 'package:real_state/data/models/chat_thread_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/project_milestones.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/data/riyadh_time.dart' show riyadhDate;
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/deal_cubit/deal_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/chat_room_page.dart';
import 'package:real_state/ui/pages/project_milestones_page.dart';
import 'package:real_state/ui/widgets/chat/chats_contract.dart';
import 'package:real_state/ui/widgets/milestones/milestone_chat_cards.dart';
import 'package:real_state/ui/widgets/milestones/milestone_sheets.dart' show closeAnswerWarning;
import 'package:real_state/ui/widgets/reviews/review_widgets.dart';

// Fixture numbers (backend/etl/fixtures/known-numbers.txt).
const String _me = '+966552160053';
const String _other = '01a0c1d2-0000-7000-8000-0000000000a7';
const String _name = 'مؤسسة البناء الحديث';
/// The other side's name as every sentence of the chat says it: ONE isolate (offrw A1), spelled with the escapes and never made with `isolated()`.
const String _nameIso = '\u2068مؤسسة البناء الحديث\u2069';
const String _project = '01a0c1d2-0000-7000-8000-00000000ef31';
const String _chat = '01a0c1d2-0000-7000-8000-00000000ef3f';

Map<String, dynamic> _values({String title = 'التبليط', num amount = 12000, String details = '', String ends = '2026-12-20'}) =>
    <String, dynamic>{'title': title, 'details': details, 'startsOn': '2026-12-01', 'endsOn': ends, 'amount': amount};

/// A card's `ask` as the messages carry it (core's messageAsk).
Map<String, dynamic> _ask(String id,
        {String step = 'asked',
        String kind = 'add',
        String state = 'open',
        bool mine = false,
        bool latest = true,
        Map<String, dynamic>? values,
        Map<String, dynamic>? was,
        String? reason}) =>
    <String, dynamic>{
      'id': id, 'step': step, 'kind': kind, 'state': state, 'mine': mine, 'latest': latest,
      'milestoneId': kind == 'close' ? null : 'ms-$id',
      'values': kind == 'close' ? null : (values ?? _values()),
      'was': was, 'reason': reason,
    };

/// A message of the room: sent by me or by the other one, a card when it carries [ask], the hire's card when it carries [offer].
ChatMessageModel _msg(String id,
        {bool fromMe = false, String text = 'مرحبا', Map<String, dynamic>? ask, Map<String, dynamic>? offer, int minute = 0}) =>
    ChatMessageModel(
      id: id,
      senderPhone: fromMe ? _me : _other,
      text: text,
      sentAt: DateTime(2026, 11, 18, 10, minute),
      ask: MessageAsk.tryParse(ask),
      offerMilestones: OfferMilestones.tryParse(offer),
    );

/// One milestone of the hire's card of the offer's milestones as the messages carry it (core's offerCard, 0503).
Map<String, dynamic> _offerOne(String id,
        {String title = 'التبليط', num amount = 12000, String starts = '2026-12-01', String ends = '2026-12-20', String? offered,
        String state = 'active'}) =>
    <String, dynamic>{
      'id': id, 'title': title, 'amount': amount, 'startsOn': starts, 'endsOn': ends, 'offeredEndsOn': offered, 'state': state,
    };

/// The year in Riyadh now: a day of it is said without its year.
int get _riyadhYear => DateTime.now().toUtc().add(const Duration(hours: 3)).year;

/// The project chat of the hire: [hire] and the top card's milestones row (0482) as J3 names them.
///
/// [stripped] is the card of a project a moderator's takedown cancelled (modcancel MC-S1, the wire flag): status `cancelled`, `takenDown: true`, the title,
/// `mine` and `hire` and nothing else (no quote, no price, no milestones); [mine] is the reader's side.
ChatThreadModel _thread(
        {String hire = 'hired', bool milestones = true, bool otherGone = false, String closedAs = '', String kind = 'request', bool stripped = false, bool mine = true, String status = 'inProgress'}) =>
    ChatThreadModel(
      id: _chat,
      participants: const <String>[_me, _other],
      participantNames: const <String, String>{_other: _name},
      lastMessageText: '',
      lastMessageAt: DateTime(2026, 11, 18),
      lastMessageSender: '',
      unread: const <String, int>{},
      advertKind: kind,
      advertId: _project,
      projectSummary: 'ترميم مطبخ كامل',
      otherGone: otherGone,
      closedAs: closedAs,
      closedAt: closedAs.isEmpty ? null : DateTime(2026, 11, 18),
      about: ChatAbout.fromWire(stripped
          ? <String, dynamic>{
              'kind': kind, 'status': 'cancelled', 'title': 'ترميم مطبخ كامل', 'mine': mine, 'takenDown': true,
              if (hire.isNotEmpty) 'hire': hire,
            }
          : <String, dynamic>{
        'kind': kind, 'status': status, 'title': 'ترميم مطبخ كامل', 'mine': true, 'quote': 'approved', 'hire': hire,
        'agreedPrice': 95000,
        if (milestones)
          'milestones': <String, dynamic>{
            'current': <String, dynamic>{'id': 'm1', 'title': 'التبليط', 'startsOn': '2026-12-01', 'endsOn': '2026-12-20', 'state': 'active'},
            'allDone': false,
            'waitsForMe': true,
          },
      }, advertKind: kind),
    );

/// The room's chat store: its window is [windows]' newest, fed by the test, newest first; J3 answers [one], each read counted.
class _Store implements ChatStore {
  final List<StreamController<List<ChatMessageModel>>> windows = <StreamController<List<ChatMessageModel>>>[];
  ChatThreadModel? one;
  int threadReads = 0;
  @override
  bool canOpen(ChatParty other) => false;
  @override
  Future<ChatThreadModel?> thread(String chatId, {required String myPhone}) async {
    threadReads++;
    return one;
  }

  @override
  Stream<List<ChatMessageModel>> watchRecentMessages(String chatId, {required String myPhone}) {
    final StreamController<List<ChatMessageModel>> c = StreamController<List<ChatMessageModel>>();
    windows.add(c);
    return c.stream;
  }

  @override
  Future<void> markRead({required String chatId, required String myPhone}) async {}
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The milestones' store: every step said in [said]; [refuse] refuses the next step; [gate] holds the steps until completed.
class _Plans implements MilestoneStore {
  final List<String> said = <String>[];
  Object? refuse;
  Completer<void>? gate;
  List<Map<String, dynamic>> milestones = <Map<String, dynamic>>[];

  /// The page's reader and hire (R3 reads `canReview` from it once the hire has ended).
  String role = 'customer';
  String hire = 'hired';
  bool otherGone = false;
  bool canReview = false;

  /// The open close, as the page names it (0481's `closing`); null when none is asked.
  Map<String, dynamic>? closing;

  ProjectMilestones get _page => ProjectMilestones.tryParse(<String, dynamic>{
        'requestId': _project, 'role': role, 'hire': hire, 'otherGone': otherGone, 'closing': closing, 'canReview': canReview,
        'milestones': milestones,
      })!;

  Future<ProjectMilestones> _step(String what) async {
    said.add(what);
    if (gate != null) await gate!.future;
    final Object? no = refuse;
    refuse = null;
    if (no != null) throw no;
    return _page;
  }

  @override
  Future<ProjectMilestones> page(String chatId) => _step('page $chatId');
  @override
  Future<ProjectMilestones> propose(String chatId, MilestoneValues v) =>
      _step('propose $chatId ${milestoneDayWire(v.startsOn)} ${milestoneDayWire(v.endsOn)} ${v.amount} ${v.title}');
  @override
  Future<ProjectMilestones> askClose(String chatId) => _step('close $chatId');
  @override
  Future<ProjectMilestones> answer(String askId, {required bool accept, String reason = '', int? revision}) =>
      _step('answer $askId ${accept ? 'yes' : 'no $reason'}${revision == null ? '' : ' r$revision'}');
  @override
  Future<ProjectMilestones> withdraw(String askId) => _step('withdraw $askId');
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Map<String, dynamic> _milestone(String id, String state, {String title = 'التبليط', String starts = '2026-12-01'}) =>
    <String, dynamic>{
      'id': id, 'title': title, 'details': '', 'startsOn': starts, 'endsOn': '2026-12-28', 'amount': 1000, 'state': state,
      'mine': false, 'fromOffer': false, 'createdAt': '2026-11-18T09:00:00.000Z', 'ask': null,
    };

/// The two rating stores (R3): each write said in [wrote] — whose review, of which project, of which account; [refuse] refuses the
/// next write; [onWrite] is the server's answer moving with it.
class _Ratings implements ProjectReviews, PartyReviews {
  final List<String> wrote = <String>[];
  Object? refuse;
  void Function()? onWrite;

  Future<void> _write(String what) async {
    wrote.add(what);
    onWrite?.call();
    final Object? no = refuse;
    refuse = null;
    if (no != null) throw no;
  }

  @override
  bool canAddress(ServiceApplication quote) => quote.contractorId.isNotEmpty;
  @override
  Future<ReviewStanding> standingOn(AskedService project, ServiceApplication quote) async => ReviewStanding.none;
  @override
  Future<void> review(AskedService project, ServiceApplication quote, RateModel review) =>
      _write('of the contractor ${quote.contractorId} on ${project.apiId}');
  @override
  Future<ReviewStanding> partyStanding(AskedService project) async => ReviewStanding.none;
  @override
  Future<void> reviewParty(AskedService project, RateModel review) => _write('of the customer on ${project.apiId}');
}

class _Deals implements DealStore {
  @override
  Future<ThreadDeal> threadDeal(String chatId) async => const ThreadDeal();
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Users extends UsersCubit {
  _Users() : super() {
    currentUserModel = UserModel(
      name: 'حساب', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[],
      comments: <dynamic>[], phone: _me, stars: '0', wasCustomer: true, jobsDone: <dynamic>[],
      assessments: <dynamic>[], imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[],
    );
  }
  @override
  String get phone => _me;
}

Finder _key(String key) => find.byKey(ValueKey<String>(key));

/// [text] inside the widget keyed [key], the keyed widget itself included (LESSONS 18 Nov: a key-scoped finder skips its root).
Finder _in(String key, String text) => find.descendant(of: _key(key), matching: find.text(text), matchRoot: true);

/// [text] somewhere inside the widget keyed [key], as part of a longer line.
Finder _inSome(String key, String text) =>
    find.descendant(of: _key(key), matching: find.textContaining(text), matchRoot: true);

Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 10; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _tap(WidgetTester tester, Finder f) async {
  await tester.ensureVisible(f);
  await tester.pump();
  await tester.tap(f);
  await _frames(tester);
}

class _Room {
  _Room(this.store, this.plans);
  final _Store store;
  final _Plans plans;

  /// The window as the server would send it, newest first.
  Future<void> show(WidgetTester tester, List<ChatMessageModel> newestFirst) async {
    store.windows.last.add(newestFirst);
    await _frames(tester);
  }
}

/// The room of the hire's chat, opened from [thread] (the list's row), its own read answering [read] (the same by default).
Future<_Room> _open(WidgetTester tester,
    {ChatThreadModel? thread, ChatThreadModel? read, bool noRead = false, Size size = const Size(400, 1600), _Plans? plans, _Ratings? ratings}) async {
  // [noRead]: the room's own read of the thread finds nothing (offline, or not yet), so what it draws is what the list's row said.
  final _Store store = _Store()..one = noRead ? null : (read ?? thread ?? _thread());
  plans ??= _Plans();
  tester.view
    ..physicalSize = size * 3
    ..devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  final ChatCubit chat = ChatCubit(store: store);
  addTearDown(chat.close);
  final DealCubit deals = DealCubit(_Deals(), _chat);
  addTearDown(deals.close);
  final _Users users = _Users();
  addTearDown(users.close);
  await tester.pumpWidget(MultiBlocProvider(
    providers: <BlocProvider<dynamic>>[
      BlocProvider<ChatCubit>.value(value: chat),
      BlocProvider<UsersCubit>.value(value: users),
    ],
    child: ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: ChatRoomPage(
            chatId: _chat, myPhone: _me, otherPhone: _other, otherName: _name, deals: deals,
            thread: thread ?? _thread(), milestones: plans, contractorReviews: ratings, customerReviews: ratings,
          ),
        ),
      ),
    ),
  ));
  await _frames(tester);
  addTearDown(() {
    // Not awaited: a window still listened to is closed when its done event is delivered, which nothing pumps here.
    for (final StreamController<List<ChatMessageModel>> c in store.windows) {
      unawaited(c.close());
    }
  });
  return _Room(store, plans);
}

void main() {
  setUp(() {
    ChatsContractPrefs.shownForTesting(_me);
  });

  test('THE CARD\'S WIRE: every name read exactly; a milestone\'s card says which milestone, a change what it changes from; '
      'the close has none; anything else is no card', () {
    final MessageAsk add = MessageAsk.tryParse(_ask('k1', mine: true, values: _values(details: '  بلاط  ')))!;
    expect(<Object?>[add.id, add.step, add.kind, add.state, add.mine, add.latest, add.milestoneId, add.values?.details, add.title,
          add.isEnd], <Object?>['k1', AskStep.asked, ProjectAskKind.add, AskState.open, true, true, 'ms-k1', 'بلاط', 'التبليط', false]);
    final MessageAsk change = MessageAsk.tryParse(_ask('k2', kind: 'change', values: _values(title: 'الجديد'), was: _values()))!;
    expect(<Object?>[change.title, change.values?.title, change.was?.title], <Object?>['التبليط', 'الجديد', 'التبليط'],
        reason: 'a change is named by the milestone as the two know it');
    final MessageAsk close = MessageAsk.tryParse(<String, dynamic>{
      ..._ask('k3', kind: 'close'), 'milestoneId': 'ms-x', 'values': _values(),
    })!;
    expect(<Object?>[close.values, close.milestoneId, close.title], <Object?>[null, '', '']);
    for (final String step in <String>['accepted', 'rejected', 'withdrawn']) {
      expect(MessageAsk.tryParse(_ask('k4', step: step))!.isEnd, isTrue, reason: step);
    }
    expect(MessageAsk.tryParse(_ask('k4', step: 'revised'))!.isEnd, isFalse);
    expect(MessageAsk.tryParse(<String, dynamic>{..._ask('k5'), 'mine': 'true', 'latest': 1}), isA<MessageAsk>()
        .having((MessageAsk a) => a.mine, 'mine', false).having((MessageAsk a) => a.latest, 'latest', false));
    expect(MessageAsk.tryParse(<String, dynamic>{..._ask('k6', step: 'rejected'), 'reason': '  غالي  '})!.reason, 'غالي');
    expect(MessageAsk.tryParse(<String, dynamic>{..._ask('k7'), 'revision': 2})!.revision, 2,
        reason: 'the version of the request the card was read at (0487)');
    for (final Object? none in <Object?>[null, 0, '2', 1.5]) {
      expect(MessageAsk.tryParse(<String, dynamic>{..._ask('k7'), 'revision': none})!.revision, isNull, reason: '$none');
    }
    expect(MessageAsk.tryParse(_ask('k7'))!.revision, isNull, reason: 'a server before 0487 sends none');
    // No card: each of these is drawn as its plain sentence.
    final List<Object?> none = <Object?>[
      null,
      'k1',
      <String, dynamic>{..._ask('k1'), 'id': ''},
      <String, dynamic>{..._ask('k1'), 'id': 7},
      _ask('k1', step: 'answered'),
      _ask('k1', kind: 'pay'),
      _ask('k1', state: 'closed'),
      <String, dynamic>{..._ask('k1'), 'values': null},
      <String, dynamic>{..._ask('k1'), 'values': _values(ends: '2026-02-30')},
      _ask('k1', kind: 'change'),
      _ask('k1', kind: 'change', was: <String, dynamic>{'title': 'x'}),
    ];
    for (final Object? wire in none) {
      expect(MessageAsk.tryParse(wire), isNull, reason: '$wire');
    }
    // CONTROL: a remove and a done need only their milestone's values.
    for (final String kind in <String>['remove', 'done']) {
      expect(MessageAsk.tryParse(_ask('k7', kind: kind)), isNotNull, reason: kind);
    }
  });

  test('THE WORDS: a card\'s heading names who asked when it is the other side; an end says what came of it, without names', () {
    String head(String kind, {bool mine = false, String step = 'asked'}) =>
        milestoneCardHeading(MessageAsk.tryParse(_ask('k', kind: kind, mine: mine, step: step, was: _values()))!, otherName: _name);
    expect(head('add', mine: true), 'طلب مرحلة جديدة');
    expect(head('add'), 'طلب مرحلة جديدة من $_nameIso');
    expect(head('add', step: 'revised'), 'تعديل المرحلة المقترحة من $_nameIso');
    expect(head('change'), 'طلب تعديل مرحلة من $_nameIso');
    expect(head('remove', mine: true), 'طلب حذف مرحلة');
    expect(head('done'), 'طلب تأكيد إنجاز مرحلة من $_nameIso');
    expect(head('close'), 'طلب إغلاق المشروع من $_nameIso');
    String end(String kind, String step) =>
        milestoneEndLine(MessageAsk.tryParse(_ask('k', kind: kind, step: step, state: step, was: _values()))!);
    expect(<String>[for (final String s in <String>['accepted', 'rejected', 'withdrawn']) end('add', s)],
        <String>['تمت الموافقة على مرحلة «التبليط»', 'لم تتم الموافقة على مرحلة «التبليط»', 'سُحب طلب مرحلة «التبليط»']);
    expect(<String>[for (final String s in <String>['accepted', 'rejected', 'withdrawn']) end('change', s)],
        <String>['عُدّلت مرحلة «التبليط»', 'لم تتم الموافقة على تعديل مرحلة «التبليط»', 'سُحب طلب تعديل مرحلة «التبليط»']);
    expect(<String>[for (final String s in <String>['accepted', 'rejected', 'withdrawn']) end('remove', s)],
        <String>['حُذفت مرحلة «التبليط»', 'لم تتم الموافقة على حذف مرحلة «التبليط»', 'سُحب طلب حذف مرحلة «التبليط»']);
    expect(<String>[for (final String s in <String>['accepted', 'rejected', 'withdrawn']) end('done', s)],
        <String>['اكتملت مرحلة «التبليط»', 'لم يُؤكَّد إنجاز مرحلة «التبليط»', 'سُحب طلب تأكيد إنجاز مرحلة «التبليط»']);
    expect(<String>[for (final String s in <String>['accepted', 'rejected', 'withdrawn']) end('close', s)],
        <String>['تم إغلاق المشروع', 'لم تتم الموافقة على إغلاق المشروع', 'سُحب طلب إغلاق المشروع']);
    expect(<String>[for (final ProjectAskKind k in ProjectAskKind.values) milestoneRefuseHeading(k)],
        <String>['رفض المرحلة', 'رفض التعديل', 'رفض الحذف', 'لم تكتمل بعد', 'رفض إغلاق المشروع']);
  });

  test('C1\'S WARNING names ONE milestone not done, never a count: the earliest agreed one, else the earliest proposal; none when '
      'all are done; and says when there are none', () {
    ProjectMilestones page(List<Map<String, dynamic>> rows) => ProjectMilestones.tryParse(<String, dynamic>{
          'requestId': _project, 'role': 'customer', 'hire': 'hired', 'milestones': rows,
        })!;
    const String sure = 'انتبه: بعد موافقة $_nameIso يُغلق المشروع نهائيًا، ولا يمكن التراجع.';
    String warn(List<Map<String, dynamic>> rows) => closeAskWarning(page(rows), otherName: _name);
    expect(warn(<Map<String, dynamic>>[_milestone('a', 'active')]), '$sure ما زالت مرحلة «التبليط» لم تكتمل.');
    // Latest first, as sent: the earliest agreed one is named, before an earlier proposal.
    expect(warn(<Map<String, dynamic>>[
      _milestone('c', 'active', title: 'الدهان', starts: '2026-12-20'),
      _milestone('b', 'active', title: 'السباكة', starts: '2026-12-10'),
      _milestone('a', 'proposed', title: 'الهدم', starts: '2026-12-01'),
    ]), '$sure ما زالت مراحل لم تكتمل، منها «السباكة».');
    expect(warn(<Map<String, dynamic>>[
      _milestone('c', 'proposed', title: 'الدهان', starts: '2026-12-20'),
      _milestone('b', 'proposed', title: 'السباكة', starts: '2026-12-10'),
      _milestone('a', 'done', title: 'الهدم', starts: '2026-12-01'),
    ]), '$sure ما زالت مراحل لم تكتمل، منها «السباكة».');
    expect(warn(<Map<String, dynamic>>[_milestone('b', 'done'), _milestone('a', 'proposed', title: 'الهدم')]),
        '$sure ما زالت مرحلة «الهدم» لم تكتمل.', reason: 'one not done beside one done is one');
    expect(warn(<Map<String, dynamic>>[_milestone('a', 'done')]), sure);
    expect(warn(<Map<String, dynamic>>[]), '$sure لم تُسجّل مراحل لهذا المشروع.');
  });

  test('THE OFFER\'S CARD ON THE WIRE (0503): the hire\'s day and each milestone read exactly, a moved one with the end the offer '
      'had; a milestone this build cannot draw is left out, never the card; anything else is no card', () {
    final OfferMilestones card = OfferMilestones.tryParse(<String, dynamic>{
      'hiredOn': '2026-12-06',
      'milestones': <Object?>[
        _offerOne('o1', title: '  التبليط ', offered: '2026-12-15'),
        _offerOne('o2', state: 'done', starts: '2026-12-21', ends: '2027-01-15', amount: 8000.5),
        _offerOne('o3', state: 'dropped'),
        <String, dynamic>{..._offerOne('o4'), 'endsOn': '2026-02-30'},
        _offerOne('o5', title: '   '),
        <String, dynamic>{..._offerOne('o6'), 'amount': '12000'},
        <String, dynamic>{..._offerOne('o7'), 'id': ''},
        'a milestone',
      ],
    })!;
    String day(DateTime? d) => d == null ? '-' : milestoneDayWire(d);
    expect(card.hiredOn, '2026-12-06');
    expect(<String>[
      for (final OfferCardMilestone m in card.milestones)
        '${m.id} ${m.title} ${m.amount} ${day(m.startsOn)} ${day(m.endsOn)} ${day(m.offeredEndsOn)} ${m.state.name}',
    ], <String>['o1 التبليط 12000 2026-12-01 2026-12-20 2026-12-15 active', 'o2 التبليط 8000.5 2026-12-21 2027-01-15 - done']);
    final OfferMilestones odd = OfferMilestones.tryParse(<String, dynamic>{'hiredOn': '2026-13-01', 'milestones': 'all'})!;
    expect(<Object?>[odd.hiredOn, odd.milestones], <Object?>['', isEmpty], reason: 'no day, no list: still the card');
    for (final Object? none in <Object?>[null, 'card', 3, <Object?>[]]) {
      expect(OfferMilestones.tryParse(none), isNull, reason: '$none');
    }
    final OfferMilestones many = OfferMilestones.tryParse(<String, dynamic>{
      'hiredOn': '2026-12-06',
      'milestones': <Object?>[for (int i = 0; i < 60; i++) _offerOne('x$i')],
    })!;
    expect(many.milestones.length, 50, reason: 'no more than the page holds (core\'s MILESTONES_MAX)');
  });

  test('THE OFFER\'S CARD lists the earliest start first whatever order it arrives in (the owner, 22 Nov 2026, «9-fix it»); a tie '
      'keeps the order sent', () {
    List<String> ids(List<Object?> rows) => <String>[
          for (final OfferCardMilestone m in OfferMilestones.tryParse(<String, dynamic>{'hiredOn': '', 'milestones': rows})!.milestones)
            m.id,
        ];
    expect(
        ids(<Object?>[
          _offerOne('roof', starts: '2027-01-10', ends: '2027-02-20'),
          _offerOne('base', starts: '2026-11-20', ends: '2026-12-31'),
          _offerOne('walls-b', starts: '2026-12-01', ends: '2026-12-31'),
          _offerOne('walls-a', starts: '2026-12-01', ends: '2026-12-31'),
        ]),
        <String>['base', 'walls-b', 'walls-a', 'roof']);
  });

  testWidgets('THE OFFER\'S CARD IN THE ROOM (0503): the hire\'s card, not its sentence: each milestone\'s name, amount and when it '
      'ends, earliest first; beside a date the hire moved, why, and nowhere else; «حُذفت مراحل العرض كلها» once none is left; a tap '
      'opens the milestones page', (WidgetTester tester) async {
    final int y = _riyadhYear;
    final _Room room = await _open(tester);
    await room.show(tester, <ChatMessageModel>[
      // A card whose hire day did not arrive: its moved milestone says its date, and no hint without the day it names.
      _msg('m4', fromMe: true, minute: 4, text: 'مرحلة المشروع من العرض المقبول: "العزل" حتى 20 ديسمبر', offer: <String, dynamic>{
        'hiredOn': '',
        'milestones': <Object?>[_offerOne('o9', title: 'العزل', ends: '$y-12-20', offered: '$y-12-15')],
      }),
      _msg('m3', fromMe: true, minute: 3, text: 'مرحلة المشروع من العرض المقبول: "الدهان" حتى 1 مارس',
          offer: <String, dynamic>{'hiredOn': '$y-12-06', 'milestones': <Object?>[]}),
      _msg('m2', fromMe: true, minute: 2, text: 'مراحل المشروع من العرض المقبول، أولها "التبليط" حتى 20 ديسمبر', offer: <String, dynamic>{
        'hiredOn': '$y-12-06',
        'milestones': <Object?>[
          _offerOne('o1', starts: '$y-12-06', ends: '$y-12-20', offered: '$y-12-15'),
          _offerOne('o2', title: 'الدهان', amount: 8000, starts: '$y-12-21', ends: '${y + 1}-01-15'),
        ],
      }),
      _msg('m1', text: 'السلام عليكم', minute: 1),
    ]);
    expect(_in('chatBubble-m1', 'السلام عليكم'), findsOneWidget, reason: 'CONTROL: a plain message is a bubble');
    expect(_key('offerMilestonesCard-m2'), findsOneWidget);
    expect(_key('chatBubble-m2'), findsNothing, reason: 'the card, not its sentence');
    expect(_inSome('offerMilestonesCard-m2', 'أولها'), findsNothing);
    expect(_in('offerMilestonesHeading-m2', 'مراحل المشروع من العرض المقبول'), findsOneWidget);
    expect(<String>[
      for (final String k in <String>['offerMilestoneTitle-o1', 'offerMilestoneAmount-o1', 'offerMilestoneEnd-o1',
        'offerMilestoneMoved-o1', 'offerMilestoneTitle-o2', 'offerMilestoneAmount-o2', 'offerMilestoneEnd-o2'])
        tester.widget<Text>(_key(k)).data ?? '',
    ], <String>['التبليط', '12,000 ريال', 'حتى 20 ديسمبر', 'نُقل إلى هذا التاريخ لأن العرض قُبل في 6 ديسمبر', 'الدهان', '8,000 ريال',
      'حتى 15 يناير ${y + 1}']);
    expect(_key('offerMilestoneMoved-o2'), findsNothing, reason: 'its dates did not move');
    expect(_in('offerMilestoneEnd-o9', 'حتى 20 ديسمبر'), findsOneWidget, reason: 'CONTROL: the card with no hire day is drawn');
    expect(_key('offerMilestoneMoved-o9'), findsNothing, reason: 'no day to name');
    expect(tester.getRect(_key('offerMilestone-o1')).top, lessThan(tester.getRect(_key('offerMilestone-o2')).top),
        reason: 'earliest first, as sent');
    expect(_in('offerMilestonesNone-m3', 'حُذفت مراحل العرض كلها'), findsOneWidget);
    expect(_key('offerMilestone-o1').evaluate().length, 1, reason: 'the emptied card lists nothing');
    expect(room.plans.said, isNot(contains('page $_chat')), reason: 'CONTROL: the page is not read before the tap');
    await _tap(tester, _key('offerMilestonesHeading-m2'));
    expect(find.byType(ProjectMilestonesPage), findsOneWidget);
    expect(room.plans.said, contains('page $_chat'));
    expect(tester.takeException(), isNull);
  });

  testWidgets('THE CARDS: a request on its sender\'s side, an end across the chat; the buttons on the newest card of a request '
      'still open only — the other side\'s answer, my own withdrawal — and what came of one already answered',
      (WidgetTester tester) async {
    final _Room room = await _open(tester);
    await room.show(tester, <ChatMessageModel>[
      _msg('m5', text: 'لم تتم الموافقة على المرحلة: الدهان', minute: 5,
          ask: _ask('k3', step: 'rejected', state: 'rejected', values: _values(title: 'الدهان'), reason: 'السعر مرتفع')),
      _msg('m4', fromMe: true, minute: 4, ask: _ask('k3', mine: true, values: _values(title: 'الدهان'))),
      _msg('m3', minute: 3, ask: _ask('k2', kind: 'change', values: _values(amount: 15000), was: _values())),
      _msg('m2', fromMe: true, minute: 2, ask: _ask('k1', mine: true, values: _values(title: 'السباكة', details: 'تمديدات المياه'))),
      _msg('m1', text: 'السلام عليكم', minute: 1),
    ]);
    // The plain message is a bubble; each card is a card.
    expect(_in('chatBubble-m1', 'السلام عليكم'), findsOneWidget);
    for (final String id in <String>['m2', 'm3', 'm4']) {
      expect(_key('milestoneCard-$id'), findsOneWidget, reason: id);
      expect(_key('chatBubble-$id'), findsNothing, reason: id);
    }
    // My request, on my side, waits on the other: mine to take back.
    expect(_in('milestoneCardHeading-m2', 'طلب مرحلة جديدة'), findsOneWidget);
    expect(_in('milestoneCardState-m2', 'بانتظار موافقة $_nameIso'), findsOneWidget);
    expect(_key('milestoneCardWithdraw-m2'), findsOneWidget);
    expect(_key('milestoneCardAccept-m2'), findsNothing);
    // The other side's change, on their side: theirs to answer, with what it changes.
    expect(_in('milestoneCardHeading-m3', 'طلب تعديل مرحلة من $_nameIso'), findsOneWidget);
    expect(_inSome('milestoneCard-m2', 'تمديدات المياه'), findsOneWidget, reason: 'a new milestone shows its details');
    expect(
        tester
            .widgetList<Text>(find.descendant(of: _key('milestoneCardChange-m3'), matching: find.byType(Text)))
            .map((Text t) => t.data),
        <String>['المبلغ: 15,000 ريال بدلًا من 12,000 ريال', 'يبقى الحالي ساريًا حتى توافق'],
        reason: 'only what it changes');
    expect(_inSome('milestoneCard-m3', '· 12,000 ريال'), findsOneWidget, reason: 'named by what it says now');
    expect(_in('milestoneCardAccept-m3', 'قبول التعديل'), findsOneWidget);
    expect(_in('milestoneCardReject-m3', 'رفض مع السبب'), findsOneWidget);
    expect(_key('milestoneCardWithdraw-m3'), findsNothing);
    expect(tester.getRect(_key('milestoneCard-m2')).center.dx, greaterThan(tester.getRect(_key('milestoneCard-m3')).center.dx),
        reason: 'mine from the right of an Arabic screen, theirs on the left');
    // My request the other side refused: its answer came after it, so its card carries no button and says what came of it.
    expect(_in('milestoneCardState-m4', 'لم تتم الموافقة'), findsOneWidget);
    for (final String b in <String>['Withdraw', 'Accept', 'Reject']) {
      expect(_key('milestoneCard$b-m4'), findsNothing, reason: b);
    }
    // The refusal is a line across the chat, with its reason, and no sender's picture.
    expect(_in('milestoneLine-m5', 'لم تتم الموافقة على مرحلة «الدهان»'), findsOneWidget);
    expect(_in('milestoneLine-m5', 'السبب: السعر مرتفع'), findsOneWidget);
    expect(_key('chatAvatar-m5'), findsNothing);
    expect(_key('chatAvatar-m4'), findsOneWidget, reason: 'CONTROL: a card has its sender\'s picture');
    final Rect line = tester.getRect(_key('milestoneLine-m5'));
    expect((line.center.dx - 200).abs(), lessThan(1), reason: 'centred: $line');
  });

  testWidgets('NEWEST CARD ONLY: a proposal revised before its answer keeps its buttons on the newer card; a card the server read '
      'as not the newest carries none; a request read after its end says so', (WidgetTester tester) async {
    final _Room room = await _open(tester);
    await room.show(tester, <ChatMessageModel>[
      // The newest card of a request, read when the room opened; an older card of it, read later (scrolling up), says it ended.
      _msg('m6', minute: 6, ask: _ask('k5', step: 'revised', values: _values(title: 'النوافذ'))),
      _msg('m5', minute: 5, ask: _ask('k5', state: 'accepted', latest: false, values: _values(title: 'النوافذ'))),
      _msg('m4', minute: 4, ask: _ask('k2', state: 'accepted', values: _values(title: 'الكهرباء'))),
      _msg('m3', minute: 3, ask: _ask('k1', step: 'revised')),
      // Read before its revision came: the server said it was the newest then.
      _msg('m2', minute: 2, ask: _ask('k1')),
      _msg('m1', minute: 1, ask: _ask('k9', latest: false, values: _values(title: 'العزل'))),
      _msg('m0', fromMe: true, ask: _ask('k8', kind: 'done', mine: true, values: _values(title: 'الهدم', details: 'إزالة البلاط القديم'))),
    ]);
    expect(_in('milestoneCardState-m0', 'بانتظار تأكيد $_nameIso'), findsOneWidget);
    expect(_key('milestoneCardWithdraw-m0'), findsOneWidget);
    expect(_inSome('milestoneCard-m0', 'هل اكتملت هذه المرحلة؟'), findsNothing, reason: 'mine: nothing to confirm');
    expect(_inSome('milestoneCard-m0', 'إزالة البلاط القديم'), findsNothing, reason: 'only a new milestone shows its details');
    expect(_inSome('milestoneCard-m0', 'الهدم'), findsOneWidget, reason: 'CONTROL: drawn');
    expect(_in('milestoneCardHeading-m3', 'تعديل المرحلة المقترحة من $_nameIso'), findsOneWidget);
    expect(_key('milestoneCardAccept-m3'), findsOneWidget);
    expect(_key('milestoneCardAccept-m2'), findsNothing, reason: 'the older card of the same request, in the window');
    expect(_key('milestoneCard-m2'), findsOneWidget, reason: 'CONTROL: drawn');
    expect(_key('milestoneCardAccept-m1'), findsNothing, reason: 'the server read it as not the newest');
    expect(_key('milestoneCardAccept-m4'), findsNothing, reason: 'read after it was accepted');
    expect(_key('milestoneCardAccept-m6'), findsNothing, reason: 'another card of it, read later, says it ended');
    expect(_in('milestoneCardState-m6', 'تمت الموافقة'), findsOneWidget);
    expect(_in('milestoneCardState-m4', 'تمت الموافقة'), findsOneWidget);
    // The older card of a request still open says nothing of its own state: the newer one does.
    expect(_key('milestoneCardState-m2'), findsNothing);
    expect(_key('milestoneCardState-m3'), findsNothing, reason: 'the other side\'s, to answer: the buttons say it');
  });

  testWidgets('ANSWERING: «قبول» sends the answer once, every button waits meanwhile, and the card ends here; the top card reads '
      'again; «سحب الطلب» takes mine back', (WidgetTester tester) async {
    final _Room room = await _open(tester);
    await room.show(tester, <ChatMessageModel>[
      _msg('m2', minute: 2, ask: _ask('k2', kind: 'change', values: _values(amount: 15000), was: _values())),
      _msg('m1', fromMe: true, minute: 1, ask: _ask('k1', mine: true, values: _values(title: 'السباكة'))),
    ]);
    final int reads = room.store.threadReads;
    room.plans.gate = Completer<void>();
    await _tap(tester, _key('milestoneCardAccept-m2'));
    // E8: with the agreed price known, a change's «قبول» reads the hire's page first, to weigh the new sum against the price; the
    // buttons wait from the read on.
    expect(room.plans.said, <String>['page $_chat']);
    expect(tester.widget<TextButton>(_key('milestoneCardWithdraw-m1')).onPressed, isNull, reason: 'waits while one is out');
    expect(tester.widget<FilledButton>(_key('milestoneCardAccept-m2')).onPressed, isNull);
    expect(tester.widget<OutlinedButton>(_key('milestoneCardReject-m2')).onPressed, isNull);
    await tester.tap(_key('milestoneCardAccept-m2'), warnIfMissed: false);
    await _frames(tester);
    expect(room.plans.said, <String>['page $_chat'], reason: 'one press');
    room.plans.gate!.complete();
    room.plans.gate = null;
    await _frames(tester);
    expect(room.plans.said, <String>['page $_chat', 'answer k2 yes'], reason: 'within the price: answered with no question');
    expect(_key('milestoneCardAccept-m2'), findsNothing, reason: 'answered here: its answer card has not come yet');
    expect(_in('milestoneCardState-m2', 'تمت الموافقة'), findsOneWidget);
    expect(_in('milestoneCardChange-m2', 'يبقى الحالي ساريًا حتى توافق'), findsNothing, reason: 'no longer waiting');
    expect(_in('milestoneCardChange-m2', 'المبلغ: 15,000 ريال بدلًا من 12,000 ريال'), findsOneWidget, reason: 'CONTROL');
    expect(room.store.threadReads, greaterThan(reads), reason: 'the top card reads again');
    expect(tester.widget<TextButton>(_key('milestoneCardWithdraw-m1')).onPressed, isNotNull, reason: 'free again');
    await _tap(tester, _key('milestoneCardWithdraw-m1'));
    expect(room.plans.said, <String>['page $_chat', 'answer k2 yes', 'withdraw k1']);
    expect(_key('milestoneCardWithdraw-m1'), findsNothing);
    expect(_in('milestoneCardState-m1', 'سُحب الطلب'), findsOneWidget);
  });

  testWidgets('E8: A REQUEST THAT WOULD TAKE THE AGREED MILESTONES PAST THE PRICE asks once more (warn only): «تراجع» answers nothing, '
      '«قبول رغم ذلك» accepts', (WidgetTester tester) async {
    final _Room room = await _open(tester);
    // One agreed milestone of 1,000 (the fixture's), the price 95,000; the request asks 94,500 more.
    room.plans.milestones = <Map<String, dynamic>>[_milestone('a', 'active'), _milestone('p', 'proposed', title: 'الإنارة')];
    await room.show(tester, <ChatMessageModel>[_msg('m2', minute: 2, ask: _ask('k2', values: _values(title: 'الدهانات', amount: 94500)))]);
    await _tap(tester, _key('milestoneCardAccept-m2'));
    expect(find.text('المراحل تتجاوز السعر المتفق عليه'), findsOneWidget);
    expect(find.text('إذا قبلتها يصبح مجموع المراحل 95,500 ريال، أكثر من السعر المتفق عليه 95,000 ريال. يمكنك القبول، أو الرفض مع ذكر السبب.'),
        findsOneWidget, reason: 'the proposal still waiting (الإنارة) is not counted');
    await _tap(tester, _key('milestoneConfirmNo'));
    expect(room.plans.said, <String>['page $_chat'], reason: '«تراجع» answered');
    await _tap(tester, _key('milestoneCardAccept-m2'));
    expect(_in('milestoneConfirmYes', 'قبول رغم ذلك'), findsOneWidget);
    await _tap(tester, _key('milestoneConfirmYes'));
    expect(room.plans.said, <String>['page $_chat', 'page $_chat', 'answer k2 yes']);
  });

  testWidgets('E8: A CHANGE counts its new amount in place of the old; within the price it is answered with no question', (WidgetTester tester) async {
    final _Room room = await _open(tester);
    room.plans.milestones = <Map<String, dynamic>>[
      <String, dynamic>{..._milestone('ms-k3', 'active'), 'amount': 50000},
      _milestone('b', 'active', title: 'السباكة'),
    ];
    await room.show(tester, <ChatMessageModel>[
      _msg('m3', minute: 3, ask: _ask('k3', kind: 'change', values: _values(amount: 94500), was: _values(amount: 50000))),
    ]);
    await _tap(tester, _key('milestoneCardAccept-m3'));
    expect(find.text('إذا قبلت التعديل يصبح مجموع المراحل 95,500 ريال، أكثر من السعر المتفق عليه 95,000 ريال. يمكنك القبول، أو الرفض مع ذكر السبب.'),
        findsOneWidget, reason: '1,000 beside it, and 94,500 in place of 50,000');
    await _tap(tester, _key('milestoneConfirmNo'));
    await room.show(tester, <ChatMessageModel>[
      _msg('m4', minute: 4, ask: _ask('k4', kind: 'change', values: _values(amount: 94000), was: _values(amount: 50000))),
    ]);
    room.plans.milestones = <Map<String, dynamic>>[<String, dynamic>{..._milestone('ms-k4', 'active'), 'amount': 50000}, _milestone('b', 'active')];
    room.plans.said.clear();
    await _tap(tester, _key('milestoneCardAccept-m4'));
    expect(find.text('المراحل تتجاوز السعر المتفق عليه'), findsNothing, reason: '1,000 + 94,000 is within the price');
    expect(room.plans.said, <String>['page $_chat', 'answer k4 yes']);
  });

  testWidgets('E9: «تم الإنجاز» ASKED BEFORE THE MILESTONE\'S FIRST DAY says so on the card waiting on the reader; one begun says nothing',
      (WidgetTester tester) async {
    final _Room room = await _open(tester);
    Map<String, dynamic> days(String starts) =>
        <String, dynamic>{'title': 'التبليط', 'details': '', 'startsOn': starts, 'endsOn': '2099-02-01', 'amount': 1000};
    await room.show(tester, <ChatMessageModel>[
      _msg('m6', minute: 6, ask: _ask('k6', kind: 'done', values: days('2099-01-05'))),
      _msg('m5', minute: 5, ask: _ask('k5', kind: 'done', values: days('2026-01-05'))),
    ]);
    expect(_in('milestoneCardEarly-m6', 'لم يبدأ موعد هذه المرحلة بعد: تبدأ 5 يناير 2099'), findsOneWidget);
    expect(_key('milestoneCardEarly-m5'), findsNothing, reason: 'begun already');
    expect(_key('milestoneCardAccept-m6'), findsOneWidget, reason: 'the answer is still the reader\'s');
  });

  testWidgets('REFUSING: «رفض مع السبب» asks the reason in its sheet and sends it; a refusal from the server is said in its words, '
      'and the conversation asked again', (WidgetTester tester) async {
    final _Room room = await _open(tester);
    await room.show(tester, <ChatMessageModel>[
      _msg('m2', minute: 2, ask: _ask('k2', kind: 'done')),
      _msg('m1', minute: 1, ask: _ask('k1')),
    ]);
    expect(_in('milestoneCardAccept-m2', 'نعم، اكتملت'), findsOneWidget);
    expect(_in('milestoneCardReject-m2', 'لم تكتمل بعد'), findsOneWidget);
    expect(_inSome('milestoneCard-m2', 'هل اكتملت هذه المرحلة؟'), findsOneWidget);
    await _tap(tester, _key('milestoneCardReject-m1'));
    expect(_in('milestoneReasonHeading', 'رفض المرحلة'), findsOneWidget);
    await tester.enterText(_key('milestoneReason'), 'السعر أعلى من المتفق عليه');
    await _tap(tester, _key('milestoneReasonSend'));
    expect(room.plans.said, <String>['answer k1 no السعر أعلى من المتفق عليه']);
    expect(_key('milestoneReasonHeading'), findsNothing);
    expect(_key('milestoneCardReject-m1'), findsNothing);
    expect(_in('milestoneCardState-m1', 'لم تتم الموافقة'), findsOneWidget);
    // Answered already (from the page, or by the other phone): said, and the conversation is asked again.
    final List<String> nudged = <String>[];
    final StreamSubscription<String> sub = ChatNudge.stream.listen(nudged.add);
    addTearDown(sub.cancel);
    room.plans.refuse = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'ask_settled'});
    await _tap(tester, _key('milestoneCardAccept-m2'));
    expect(room.plans.said.last, 'answer k2 yes');
    expect(find.text('سبق الرد على هذا الطلب، أو سُحب'), findsOneWidget);
    expect(nudged, <String>[_chat]);
    expect(_key('milestoneCardAccept-m2'), findsOneWidget, reason: 'not answered here: what came of it is the server\'s');
  });

  testWidgets('THE VERSION SEEN (0487): a card\'s «قبول» and «لا» name the version of the request it was read at; a «لا» refused '
      'because the request changed since is said in the sheet, and the conversation is asked again behind it',
      (WidgetTester tester) async {
    final _Room room = await _open(tester);
    await room.show(tester, <ChatMessageModel>[
      _msg('m2', minute: 2, ask: <String, dynamic>{..._ask('k2', kind: 'done'), 'revision': 1}),
      _msg('m1', minute: 1, ask: <String, dynamic>{..._ask('k1'), 'revision': 3}),
    ]);
    await _tap(tester, _key('milestoneCardAccept-m2'));
    expect(room.plans.said, <String>['answer k2 yes r1']);
    final List<String> nudged = <String>[];
    final StreamSubscription<String> sub = ChatNudge.stream.listen(nudged.add);
    addTearDown(sub.cancel);
    final int reads = room.store.threadReads;
    room.plans.refuse = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'stale'});
    await _tap(tester, _key('milestoneCardReject-m1'));
    await tester.enterText(_key('milestoneReason'), 'السعر أعلى من المتفق عليه');
    await _tap(tester, _key('milestoneReasonSend'));
    expect(room.plans.said.last, 'answer k1 no السعر أعلى من المتفق عليه r3');
    expect(find.text('تغيّر هذا الطلب بعد أن فتحته، راجعه ثم ردّ'), findsOneWidget, reason: 'said in the sheet');
    expect(_key('milestoneReasonHeading'), findsOneWidget, reason: 'the sheet stays: nothing was answered');
    expect(nudged, <String>[_chat], reason: 'the conversation is asked again behind the sheet');
    expect(room.store.threadReads, greaterThan(reads), reason: 'and the top card');
  });

  testWidgets('THE CLOSE\'S CARD: the other side\'s close is confirmed in a second dialog — it is final — or refused with a '
      'reason; mine says it waits', (WidgetTester tester) async {
    final _Room room = await _open(tester);
    await room.show(tester, <ChatMessageModel>[
      _msg('m2', minute: 2, ask: _ask('kc', kind: 'close')),
      _msg('m1', fromMe: true, minute: 1, ask: _ask('kx', kind: 'close', mine: true, latest: false)),
    ]);
    expect(_in('milestoneCardHeading-m2', 'طلب إغلاق المشروع من $_nameIso'), findsOneWidget);
    expect(_in('milestoneCardNote-m2', 'إذا وافقت يُغلق المشروع نهائيًا ولا يمكن التراجع، ثم يقيّم كل منكما الآخر.'),
        findsOneWidget);
    expect(_in('milestoneCardNote-m1', 'بعد موافقة $_nameIso يُغلق المشروع نهائيًا.'), findsOneWidget);
    expect(_in('milestoneCardAccept-m2', 'تأكيد الإغلاق'), findsOneWidget);
    expect(_in('milestoneCardReject-m2', 'رفض'), findsOneWidget);
    await _tap(tester, _key('milestoneCardAccept-m2'));
    expect(find.text('إغلاق المشروع نهائي ولا يمكن التراجع عنه.'), findsOneWidget);
    await _tap(tester, _key('milestoneConfirmNo'));
    expect(room.plans.said, <String>['page $_chat'], reason: 'taken back: the page was read for the warning, nothing sent');
    await _tap(tester, _key('milestoneCardAccept-m2'));
    await _tap(tester, _key('milestoneConfirmYes'));
    expect(room.plans.said, <String>['page $_chat', 'page $_chat', 'answer kc yes']);
    // A refusal of the close asks its reason.
    await room.show(tester, <ChatMessageModel>[_msg('m3', minute: 3, ask: _ask('kd', kind: 'close'))]);
    await _tap(tester, _key('milestoneCardReject-m3'));
    expect(_in('milestoneReasonHeading', 'رفض إغلاق المشروع'), findsOneWidget);
  });

  testWidgets('C-a: THE ONE WHO CONFIRMS A CLOSE IS TOLD WHICH MILESTONE IS NOT DONE, as the page stands now; a read that fails '
      'answers nothing', (WidgetTester tester) async {
    final _Room room = await _open(tester);
    room.plans.milestones = <Map<String, dynamic>>[_milestone('a', 'active')];
    await room.show(tester, <ChatMessageModel>[_msg('m2', minute: 2, ask: _ask('kc', kind: 'close'))]);
    await _tap(tester, _key('milestoneCardAccept-m2'));
    // E8: and the part of the agreed price (95,000) outside the one agreed milestone (1,000).
    expect(find.text('إغلاق المشروع نهائي ولا يمكن التراجع عنه. ما زالت مرحلة «التبليط» لم تكتمل. '
        '94,000 ريال من السعر المتفق عليه خارج المراحل.'), findsOneWidget);
    await _tap(tester, _key('milestoneConfirmNo'));
    room.plans.said.clear();
    room.plans.refuse = Exception('offline');
    await _tap(tester, _key('milestoneCardAccept-m2'));
    expect(_key('milestoneConfirmYes'), findsNothing, reason: 'no question without the page (the card\'s own button says '
        '«تأكيد الإغلاق» too, so the dialog is found by its answer)');
    expect(room.plans.said, <String>['page $_chat'], reason: 'read, and nothing answered');
  });

  test('C-a\'S WARNING: final, then ONE milestone not done by name, in the asker\'s words; nothing more when all are done or there '
      'are none', () {
    ProjectMilestones page(List<Map<String, dynamic>> rows) => ProjectMilestones.tryParse(<String, dynamic>{
          'requestId': _project, 'role': 'customer', 'hire': 'hired', 'milestones': rows,
        })!;
    const String sure = 'إغلاق المشروع نهائي ولا يمكن التراجع عنه.';
    expect(closeAnswerWarning(page(<Map<String, dynamic>>[_milestone('a', 'active')])), '$sure ما زالت مرحلة «التبليط» لم تكتمل.');
    expect(closeAnswerWarning(page(<Map<String, dynamic>>[
      _milestone('c', 'active', title: 'الدهان', starts: '2026-12-20'),
      _milestone('b', 'active', title: 'السباكة', starts: '2026-12-10'),
    ])), '$sure ما زالت مراحل لم تكتمل، منها «السباكة».');
    expect(closeAnswerWarning(page(<Map<String, dynamic>>[_milestone('a', 'done')])), sure);
    expect(closeAnswerWarning(page(<Map<String, dynamic>>[])), sure);
  });

  testWidgets('NOTHING IS OFFERED where the doors refuse: a hire that ended, an account that is gone, a chat closed, a server '
      'before milestones, a chat that is not a project\'s — no buttons and no «+»', (WidgetTester tester) async {
    final List<ChatMessageModel> window = <ChatMessageModel>[_msg('m1', minute: 1, ask: _ask('k1'))];
    // CONTROL: the hire under way offers both.
    _Room room = await _open(tester);
    await room.show(tester, window);
    expect(_key('milestoneCardAccept-m1'), findsOneWidget);
    expect(_key('chatPlanPlus'), findsOneWidget);
    for (final (String why, ChatThreadModel t) in <(String, ChatThreadModel)>[
      ('closed', _thread(hire: 'done')),
      ('cancelled', _thread(hire: 'cancelled')),
      ('gone', _thread(otherGone: true)),
      ('read-only', _thread(closedAs: ChatThreadModel.readOnly)),
      ('agreed and closed to others: still offered', _thread(closedAs: ChatThreadModel.agreed)),
      ('before milestones', _thread(milestones: false)),
    ]) {
      await tester.pumpWidget(const SizedBox());
      room = await _open(tester, thread: t);
      await room.show(tester, window);
      final bool offered = why.startsWith('agreed');
      expect(_key('milestoneCard-m1'), findsOneWidget, reason: '$why: the card is drawn');
      expect(_key('milestoneCardAccept-m1'), offered ? findsOneWidget : findsNothing, reason: why);
      expect(_key('chatPlanPlus'), offered ? findsOneWidget : findsNothing, reason: why);
    }
    // The conversation ended while open (a block closed it): the window says so, and nothing is offered.
    await tester.pumpWidget(const SizedBox());
    room = await _open(tester);
    await room.show(tester, window);
    expect(_key('milestoneCardAccept-m1'), findsOneWidget, reason: 'CONTROL: before it ended');
    room.store.windows.last.addError(const ApiException(404, 'not_found'));
    unawaited(room.store.windows.last.close());
    await _frames(tester);
    expect(_key('milestoneCard-m1'), findsOneWidget);
    expect(_key('milestoneCardAccept-m1'), findsNothing, reason: 'ended');
    expect(_key('chatPlanPlus'), findsNothing);
    // A property's chat has no milestones at all, whatever its row says.
    await tester.pumpWidget(const SizedBox());
    room = await _open(tester, thread: _thread(kind: 'property'));
    expect(_key('chatPlanPlus'), findsNothing);
    // The room's own read is newer than the list's row: a hire closed since, no «+».
    await tester.pumpWidget(const SizedBox());
    room = await _open(tester, thread: _thread(), read: _thread(hire: 'done'));
    await room.show(tester, window);
    expect(_key('chatPlanPlus'), findsNothing);
    expect(_key('milestoneCardAccept-m1'), findsNothing);
  });

  testWidgets('THE «+» (P1): «إضافة مرحلة» opens the add form (F1), which proposes it in this chat; the top card reads again',
      (WidgetTester tester) async {
    final _Room room = await _open(tester, size: const Size(400, 800));
    await room.show(tester, <ChatMessageModel>[]);
    await _tap(tester, _key('chatPlanPlus'));
    expect(_in('chatPlanTitle', 'ترميم مطبخ كامل'), findsOneWidget);
    expect(_inSome('chatPlanAdd', 'إضافة مرحلة'), findsOneWidget);
    expect(_inSome('chatPlanAdd', 'عنوان وتفاصيل وتاريخ ومبلغ، وتُضاف بعد موافقة $_nameIso'), findsOneWidget);
    expect(_inSome('chatPlanClose', 'هل تم إنجاز المشروع؟'), findsOneWidget);
    expect(_inSome('chatPlanClose', 'سيتم تحديد المشروع كمنجز بعد موافقة $_nameIso'), findsOneWidget);
    expect(_inSome('chatPlanClose', 'إغلاق المشروع'), findsNothing, reason: 'the owner, 20 Nov 2026: «إغلاق المشروع» read as a cancel');
    expect(_inSome('chatPlanCancel', 'تراجع'), findsOneWidget, reason: '«إلغاء» under the red «إغلاق المشروع» read as «إلغاء المشروع»');
    await _tap(tester, _key('chatPlanCancel'));
    expect(_key('chatPlanAdd'), findsNothing);
    expect(room.plans.said, <String>['page $_chat'], reason: 'the «+» reads the hire first (a close asked stops it), nothing more');
    await _tap(tester, _key('chatPlanPlus'));
    await _tap(tester, _key('chatPlanAdd'));
    expect(_in('milestoneSheetHeading', 'مرحلة جديدة'), findsOneWidget);
    final int reads = room.store.threadReads;
    await tester.enterText(_key('milestoneTitle'), 'التبليط');
    await _tap(tester, _key('milestoneStarts'));
    await _tap(tester, find.text('تم'));
    await _tap(tester, _key('milestoneEnds'));
    await _tap(tester, find.text('تم'));
    await tester.enterText(_key('milestoneAmount'), '12000');
    await _tap(tester, _key('milestoneSheetSend'));
    // Riyadh's day, the one the sheet's pickers open on: the machine's own day differs from it for hours of every night.
    final String today = milestoneDayWire(riyadhDate());
    expect(room.plans.said, <String>['page $_chat', 'page $_chat', 'propose $_chat $today $today 12000 التبليط']);
    expect(_key('milestoneSheetHeading'), findsNothing);
    expect(room.store.threadReads, greaterThan(reads));
  });

  // Seen on the device in the offer sheet (the offer walk, 22 Nov 2026), and the same picker here: a day picked just after a field
  // was typed in raised that field's keyboard again over the sheet, as the picker closed and handed the focus back.
  testWidgets('A DAY PICKED RAISES NO KEYBOARD: after «تم» in «من» and «إلى», no field of the milestone sheet holds the focus and '
      'no keyboard is asked for', (WidgetTester tester) async {
    final _Room room = await _open(tester, size: const Size(400, 800));
    await room.show(tester, <ChatMessageModel>[]);
    await _tap(tester, _key('chatPlanPlus'));
    await _tap(tester, _key('chatPlanAdd'));
    expect(_in('milestoneSheetHeading', 'مرحلة جديدة'), findsOneWidget);
    Finder focused() => find.byWidgetPredicate((Widget w) => w is EditableText && w.focusNode.hasFocus);
    for (final String picker in <String>['milestoneStarts', 'milestoneEnds']) {
      await tester.enterText(_key('milestoneAmount'), '12000');
      await tester.pump();
      expect(focused(), findsOneWidget, reason: 'control: the amount holds the focus');
      expect(tester.testTextInput.isVisible, isTrue, reason: 'control: its keyboard is up');
      await _tap(tester, _key(picker));
      expect(find.byType(DatePickerDialog), findsOneWidget, reason: '$picker: the picker opened');
      await _tap(tester, find.text('تم'));
      expect(find.byType(DatePickerDialog), findsNothing, reason: '$picker: the picker closed');
      expect(focused(), findsNothing, reason: '$picker: the focus went back to the amount');
      expect(tester.testTextInput.isVisible, isFalse, reason: '$picker: its keyboard rose again');
    }
  });

  testWidgets('THE «+» (C1): «إغلاق المشروع» reads the hire first and warns naming ONE milestone not done; «تراجع» sends nothing, '
      '«نعم، أرسل الطلب» asks the close; a read that fails is said, and nothing is asked', (WidgetTester tester) async {
    final _Room room = await _open(tester, size: const Size(400, 800));
    await room.show(tester, <ChatMessageModel>[]);
    room.plans.milestones = <Map<String, dynamic>>[
      _milestone('b', 'proposed', title: 'الدهان', starts: '2026-12-20'),
      _milestone('a', 'active', title: 'التبليط', starts: '2026-12-01'),
    ];
    await _tap(tester, _key('chatPlanPlus'));
    await _tap(tester, _key('chatPlanClose'));
    expect(room.plans.said, <String>['page $_chat']);
    expect(find.text('إرسال طلب إغلاق المشروع؟'), findsOneWidget);
    // E8: and the part of the agreed price (95,000) outside the agreed milestone (1,000; the proposal is not agreed).
    expect(find.text('انتبه: بعد موافقة $_nameIso يُغلق المشروع نهائيًا، ولا يمكن التراجع. ما زالت مراحل لم تكتمل، منها «التبليط». '
        '94,000 ريال من السعر المتفق عليه خارج المراحل.'), findsOneWidget);
    await _tap(tester, _key('milestoneConfirmNo'));
    expect(room.plans.said, <String>['page $_chat']);
    final int reads = room.store.threadReads;
    await _tap(tester, _key('chatPlanPlus'));
    await _tap(tester, _key('chatPlanClose'));
    expect(_in('milestoneConfirmYes', 'نعم، أرسل الطلب'), findsOneWidget);
    await _tap(tester, _key('milestoneConfirmYes'));
    expect(room.plans.said, <String>['page $_chat', 'page $_chat', 'close $_chat']);
    expect(room.store.threadReads, greaterThan(reads));
    // The read fails: said, no sheet, no dialog, nothing asked.
    room.plans.refuse = const ApiException(429, 'rate_limited');
    await _tap(tester, _key('chatPlanPlus'));
    expect(find.text('أرسلت طلبات كثيرة خلال وقت قصير، حاول لاحقًا'), findsOneWidget);
    expect(_key('chatPlanClose'), findsNothing);
    expect(find.text('إرسال طلب إغلاق المشروع؟'), findsNothing);
    expect(room.plans.said, <String>['page $_chat', 'page $_chat', 'close $_chat', 'page $_chat']);
  });

  testWidgets('A REQUEST STILL OPEN WHEN THE HIRE ENDED (audit 18 Nov, lanes 2-4: closed, finished or cancelled before anyone '
      'answered it) reads «انتهى المشروع قبل الرد» — no «بانتظار…», no «هل اكتملت…؟», no close note, no buttons; the '
      'server\'s own `ended` reads the same, and a request answered before the end keeps what came of it',
      (WidgetTester tester) async {
    for (final String hire in <String>['done', 'cancelled']) {
      await tester.pumpWidget(const SizedBox());
      final _Room room = await _open(tester, thread: _thread(), read: _thread(hire: hire));
      await room.show(tester, <ChatMessageModel>[
        _msg('c1', fromMe: true, ask: _ask('kc', kind: 'close', mine: true), minute: 4),
        _msg('d1', ask: _ask('kd', kind: 'done'), minute: 3),
        _msg('a1', fromMe: true, ask: _ask('ka', mine: true, state: 'ended'), minute: 2),
        _msg('r1', ask: _ask('kr', kind: 'remove', state: 'accepted'), minute: 1),
      ]);
      for (final String id in <String>['c1', 'd1', 'a1']) {
        expect(_in('milestoneCardState-$id', 'انتهى المشروع قبل الرد'), findsOneWidget, reason: '$hire $id');
      }
      expect(_in('milestoneCardState-r1', 'تمت الموافقة'), findsOneWidget, reason: '$hire: answered before the end');
      expect(find.textContaining('بانتظار'), findsNothing, reason: hire);
      expect(find.text('هل اكتملت هذه المرحلة؟'), findsNothing, reason: hire);
      expect(_key('milestoneCardNote-c1'), findsNothing, reason: '$hire: what a «yes» would do, when none can be said');
      for (final String id in <String>['c1', 'd1', 'a1']) {
        expect(_key('milestoneCardAccept-$id'), findsNothing, reason: '$hire $id');
        expect(_key('milestoneCardWithdraw-$id'), findsNothing, reason: '$hire $id');
      }
    }
    // CONTROL: the same cards while the hire is under way wait on someone, and carry their buttons.
    await tester.pumpWidget(const SizedBox());
    final _Room live = await _open(tester);
    await live.show(tester, <ChatMessageModel>[
      _msg('c1', fromMe: true, ask: _ask('kc', kind: 'close', mine: true), minute: 4),
      _msg('d1', ask: _ask('kd', kind: 'done'), minute: 3),
    ]);
    expect(_in('milestoneCardState-c1', 'بانتظار موافقة $_nameIso'), findsOneWidget);
    expect(_key('milestoneCardNote-c1'), findsOneWidget);
    expect(find.text('هل اكتملت هذه المرحلة؟'), findsOneWidget);
    expect(_key('milestoneCardAccept-d1'), findsOneWidget);
  });

  testWidgets('THE «+» WHILE A CLOSE IS ASKED (audit 18 Nov, lane 2): nothing new can be asked, so the sheet does not open — '
      'the room says whose close waits: mine waits on the other side, theirs waits on my answer; nothing is asked',
      (WidgetTester tester) async {
    final _Room room = await _open(tester, size: const Size(400, 800));
    await room.show(tester, <ChatMessageModel>[]);
    room.plans.closing = <String, dynamic>{'id': 'k-close', 'kind': 'close', 'mine': true, 'askedAt': '2026-12-15T08:00:00.000Z'};
    await _tap(tester, _key('chatPlanPlus'));
    expect(_key('chatPlanAdd'), findsNothing);
    expect(_key('chatPlanClose'), findsNothing);
    expect(find.text('طلبت إغلاق المشروع، وهو بانتظار رد $_nameIso'), findsOneWidget);
    room.plans.closing = <String, dynamic>{'id': 'k-close', 'kind': 'close', 'mine': false, 'askedAt': '2026-12-15T08:00:00.000Z'};
    await tester.pump(const Duration(seconds: 5));
    await _frames(tester);
    await _tap(tester, _key('chatPlanPlus'));
    expect(_key('chatPlanAdd'), findsNothing);
    expect(find.text('طلب $_nameIso إغلاق المشروع، ردّ على طلبه أولًا'), findsOneWidget);
    expect(room.plans.said, <String>['page $_chat', 'page $_chat'], reason: 'read, and nothing asked');
    // CONTROL: no close asked, the sheet opens.
    room.plans.closing = null;
    await tester.pump(const Duration(seconds: 5));
    await _frames(tester);
    await _tap(tester, _key('chatPlanPlus'));
    expect(_key('chatPlanAdd'), findsOneWidget);
  });

  testWidgets('A CARD FROM THE OTHER SIDE reads the top card again (its «المراحل» row may have moved); a plain message does not',
      (WidgetTester tester) async {
    final _Room room = await _open(tester, size: const Size(400, 800));
    await room.show(tester, <ChatMessageModel>[_msg('m1', minute: 1)]);
    final int reads = room.store.threadReads;
    await room.show(tester, <ChatMessageModel>[_msg('m2', minute: 2, text: 'تمام'), _msg('m1', minute: 1)]);
    expect(room.store.threadReads, reads, reason: 'a plain message');
    await room.show(tester, <ChatMessageModel>[
      _msg('m3', minute: 3, ask: _ask('k1')),
      _msg('m2', minute: 2, text: 'تمام'),
      _msg('m1', minute: 1),
    ]);
    expect(room.store.threadReads, reads + 1, reason: 'a card');
  });

  // ---- R3: the rating, once the hire has ended.

  /// One star in the open box, the pledge when the box has one, and «أرسل التقييم».
  Future<void> sendBox(WidgetTester tester) async {
    final Finder star = find.descendant(of: find.byType(StarInput), matching: find.byIcon(Icons.star_border_rounded)).first;
    await tester.ensureVisible(star);
    await tester.tap(star);
    await tester.pump();
    if (find.byType(CheckboxListTile).evaluate().isNotEmpty) {
      await tester.ensureVisible(find.byType(CheckboxListTile));
      await tester.tap(find.byType(CheckboxListTile));
      await tester.pump();
    }
    await tester.ensureVisible(find.text('أرسل التقييم'));
    await tester.tap(find.text('أرسل التقييم'));
    await _frames(tester);
  }

  Finder snack(String text) => find.descendant(of: find.byType(SnackBar), matching: find.text(text));

  /// The close, asked by me and accepted by the other side: the end of the hire, as the chat shows it.
  final List<ChatMessageModel> closed = <ChatMessageModel>[
    _msg('m2', minute: 2, ask: _ask('k9', kind: 'close', step: 'accepted', state: 'accepted', latest: true)),
    _msg('m1', fromMe: true, minute: 1, ask: _ask('k9', kind: 'close', state: 'accepted', mine: true, latest: false)),
  ];

  testWidgets('THE RATING (R3): once the hire has ended — closed here — a card at the foot of the chat asks the customer «كيف '
      'كان تعاملك مع …؟», and «قيّم …» opens the box the project\'s page opens; it files the contractor\'s review by their '
      'account and this project; thanks, and the card is gone for good, whatever a later read says', (WidgetTester tester) async {
    final _Plans plans = _Plans()
      ..hire = 'done'
      ..canReview = true;
    final _Ratings ratings = _Ratings();
    final _Room room = await _open(tester, thread: _thread(hire: 'done'), plans: plans, ratings: ratings);
    await room.show(tester, closed);
    expect(_key('chatRateCard'), findsOneWidget);
    expect(_in('chatRateCard', 'كيف كان تعاملك مع $_nameIso؟'), findsOneWidget);
    expect(_in('chatRateCard', 'قيّم $_nameIso'), findsOneWidget);
    expect(_in('milestoneLine-m2', 'تم إغلاق المشروع'), findsOneWidget, reason: 'CONTROL: the close\'s line above it');
    expect(tester.getRect(_key('chatRateCard')).top, greaterThanOrEqualTo(tester.getRect(_key('chatRow-m2')).bottom),
        reason: 'at the foot of the chat, under its newest message');
    expect(plans.said, contains('page $_chat'), reason: 'the hire\'s page says whether one may rate');

    // A read of the page sent now and answered after the rating lands, with the word from before it (held at the gate).
    plans.gate = Completer<void>();
    final int reads = plans.said.length;
    await room.show(tester, <ChatMessageModel>[
      _msg('m3', minute: 3, ask: _ask('k8', step: 'withdrawn', state: 'withdrawn')),
      ...closed,
    ]);
    expect(_key('milestoneLine-m3'), findsOneWidget, reason: 'CONTROL: the newer card was drawn');
    expect(plans.said.sublist(reads), <String>['page $_chat'], reason: 'CONTROL: the newer card sent a read of the page');

    await _tap(tester, _key('chatRateButton'));
    expect(find.byType(ReviewComposerSheet), findsOneWidget, reason: 'the customer rates the contractor in the full box');
    expect(find.byType(CustomerReviewSheet), findsNothing);
    expect(tester.widget<ReviewComposerSheet>(find.byType(ReviewComposerSheet)).contractorName, _name);
    expect(tester.widget<FilledButton>(_key('chatRateButton')).onPressed, isNull, reason: 'the card waits while its box is up');
    await sendBox(tester);
    expect(ratings.wrote, <String>['of the contractor $_other on $_project']);
    expect(find.byType(ReviewComposerSheet), findsNothing, reason: 'the box closed on the store\'s word');
    expect(snack('شكرًا على تقييمك'), findsOneWidget);
    expect(_key('chatRateCard'), findsNothing, reason: 'rated: nothing more to offer');

    plans.gate!.complete();
    await _frames(tester);
    expect(_key('chatRateCard'), findsNothing, reason: 'the read from before the rating does not bring it back');
  });

  testWidgets('THE RATING, the contractor\'s, after a CANCEL too (both may rate, the owner, 18 Nov 2026): the customer\'s box, '
      'filed by the project alone; «already» said in its words and the page read again, which offers nothing more',
      (WidgetTester tester) async {
    final _Plans plans = _Plans()
      ..role = 'contractor'
      ..hire = 'cancelled'
      ..canReview = true;
    final _Ratings ratings = _Ratings()..refuse = const AlreadyReviewedException();
    ratings.onWrite = () => plans.canReview = false;
    final _Room room = await _open(tester, thread: _thread(hire: 'cancelled'), plans: plans, ratings: ratings);
    await room.show(tester, <ChatMessageModel>[_msg('m1', minute: 1)]);
    expect(_in('chatRateCard', 'كيف كان تعاملك مع $_nameIso؟'), findsOneWidget);
    await _tap(tester, _key('chatRateButton'));
    expect(find.byType(CustomerReviewSheet), findsOneWidget, reason: 'the contractor rates the customer in the customer\'s box');
    expect(find.byType(ReviewComposerSheet), findsNothing);
    // The box says who is rated and which project, from what the room holds: the other side's name (the chat's own header) and the
    // project's title, as the customer's box carries them.
    expect(tester.widget<Text>(find.byKey(const ValueKey<String>('rating-box-title'))).data, 'قيّم $_nameIso');
    expect(tester.widget<Text>(find.byKey(const ValueKey<String>('rating-box-purpose'))).data, kRateCustomerPurpose);
    expect(find.descendant(of: find.byKey(const ValueKey<String>('rating-box-project')), matching: find.text('ترميم مطبخ كامل')), findsOneWidget);
    final int reads = plans.said.where((String w) => w == 'page $_chat').length;
    await sendBox(tester);
    expect(ratings.wrote, <String>['of the customer on $_project']);
    expect(snack(kRateCustomerAlready), findsOneWidget);
    expect(plans.said.where((String w) => w == 'page $_chat').length, reads + 1, reason: 'the page read again after «already»');
    expect(_key('chatRateCard'), findsNothing, reason: 'the page says no rating may be written now');
  });

  testWidgets('THE RATING REFUSED by name is said in its words, once the box has closed; the card stays and asks again — and the '
      'customer\'s «already» is said in the customer\'s words', (WidgetTester tester) async {
    final _Plans plans = _Plans()
      ..hire = 'done'
      ..canReview = true;
    final _Ratings ratings = _Ratings()..refuse = const ApiException(404, 'not_found');
    final _Room room = await _open(tester, thread: _thread(hire: 'done'), plans: plans, ratings: ratings);
    await room.show(tester, closed);
    await _tap(tester, _key('chatRateButton'));
    await sendBox(tester);
    expect(ratings.wrote, hasLength(1));
    expect(find.byType(ReviewComposerSheet), findsNothing, reason: 'a refusal by name closes the box');
    expect(snack(apiMessage(const ApiException(404, 'not_found'))), findsOneWidget);
    expect(_key('chatRateCard'), findsOneWidget, reason: 'nothing was rated');
    expect(tester.widget<FilledButton>(_key('chatRateButton')).onPressed, isNotNull, reason: 'the button asks again');

    // The refusal's line is let go first: a second line waits behind the one showing.
    tester.state<ScaffoldMessengerState>(find.byType(ScaffoldMessenger)).removeCurrentSnackBar();
    await tester.pump();
    ratings.refuse = const AlreadyReviewedException();
    await _tap(tester, _key('chatRateButton'));
    await sendBox(tester);
    expect(snack('سبق أن قيّمت هذا المقاول على هذا المشروع'), findsOneWidget);
  });

  testWidgets('NO RATING is offered while the hire is under way (nothing read for it), nor where the page says none may be '
      'written, nor about an account that is gone; an empty conversation of an ended hire still offers it',
      (WidgetTester tester) async {
    final List<ChatMessageModel> window = <ChatMessageModel>[_msg('m1', minute: 1)];
    final _Plans live = _Plans()..canReview = true;
    _Room room = await _open(tester, plans: live);
    await room.show(tester, window);
    expect(_key('chatRateCard'), findsNothing, reason: 'under way');
    expect(live.said.where((String w) => w.startsWith('page')), isEmpty, reason: 'a live hire\'s page is not read for a rating');
    for (final (String why, ChatThreadModel t, _Plans p) in <(String, ChatThreadModel, _Plans)>[
      ('none may be written', _thread(hire: 'done'), _Plans()..hire = 'done'),
      ('gone, as the thread says', _thread(hire: 'done', otherGone: true), _Plans()..hire = 'done'..canReview = true),
      ('gone, as the page says', _thread(hire: 'done'), _Plans()..hire = 'done'..canReview = true..otherGone = true),
    ]) {
      await tester.pumpWidget(const SizedBox());
      room = await _open(tester, thread: t, plans: p);
      await room.show(tester, window);
      expect(_key('chatRow-m1'), findsOneWidget, reason: '$why: CONTROL, the conversation is drawn');
      expect(_key('chatRateCard'), findsNothing, reason: why);
      if (t.otherGone) {
        expect(p.said.where((String w) => w.startsWith('page')), isEmpty, reason: 'nothing is read about an account that is gone');
      }
    }
    // CONTROL for the three: the same ended hire, which the page lets this person rate.
    await tester.pumpWidget(const SizedBox());
    room = await _open(tester, thread: _thread(hire: 'done'), plans: _Plans()..hire = 'done'..canReview = true);
    await room.show(tester, window);
    expect(_key('chatRateCard'), findsOneWidget);
    // And with nothing in the conversation: the card, not the invitation to write.
    await tester.pumpWidget(const SizedBox());
    room = await _open(tester, thread: _thread(hire: 'done'), plans: _Plans()..hire = 'done'..canReview = true);
    await room.show(tester, const <ChatMessageModel>[]);
    expect(_key('chatRateCard'), findsOneWidget);
    expect(find.text('ابدأ المحادثة برسالة'), findsNothing);
  });

  testWidgets('THE RATING FROM A STRIPPED CARD (a moderator\'s takedown cancelled the project; modcancel MC-APP-OFFERS, delta MEDIUM-4): the card carries `hire: cancelled` alone, so BOTH sides '
      'are asked to rate (the owner\'s B-1 (b)), and the top card draws no offer row and no milestones row', (WidgetTester tester) async {
    for (final bool contractor in <bool>[true, false]) {
      await tester.pumpWidget(const SizedBox());
      final _Plans plans = _Plans()
        ..role = contractor ? 'contractor' : 'customer'
        ..hire = 'cancelled'
        ..canReview = true;
      final _Ratings ratings = _Ratings();
      final ChatThreadModel card = _thread(hire: 'cancelled', stripped: true, mine: !contractor);
      final _Room room = await _open(tester, thread: card, plans: plans, ratings: ratings);
      await room.show(tester, <ChatMessageModel>[_msg('m1', minute: 1)]);
      final String side = contractor ? 'the contractor' : 'the customer';
      expect(_key('chatAboutBand'), findsOneWidget, reason: '$side: CONTROL, the project\'s row is drawn');
      expect(_key('chatOfferRow'), findsNothing, reason: '$side: no offer row on the stripped card');
      expect(_key('chatOfferLabel'), findsNothing, reason: side);
      expect(_key('chatMilestonesRow'), findsNothing, reason: '$side: no milestones row, the card carries none');
      expect(_key('chatMilestonesLine'), findsNothing, reason: side);
      expect(_key('projectCancelledBanner'), findsOneWidget, reason: '$side: the room says the project was cancelled, from the card (the board answers nothing for a hidden project)');
      expect(_key('chatRateCard'), findsOneWidget, reason: '$side: the rating card is shown');
      expect(plans.said, contains('page $_chat'), reason: '$side: the hire\'s page says whether one may rate');
      await _tap(tester, _key('chatRateButton'));
      expect(find.byType(contractor ? CustomerReviewSheet : ReviewComposerSheet), findsOneWidget, reason: '$side: the button opens the box');
      // Close the box: nothing is sent here.
      Navigator.of(tester.element(find.byType(contractor ? CustomerReviewSheet : ReviewComposerSheet))).pop();
      await _frames(tester);
    }
  });

  testWidgets('THE STRIPPED CARD KEEPS THE R3 CARD AND THE BANNER ON A READ, TOO: the room opened from a row that has none and reads the card after the cancel (a push read), and the banner appears with it',
      (WidgetTester tester) async {
    final _Plans plans = _Plans()
      ..role = 'contractor'
      ..hire = 'cancelled'
      ..canReview = true;
    // The list's row was read before the cancel: the whole card, the hire under way. The room's own read is after it: the stripped card.
    final _Room room = await _open(tester,
        thread: _thread(milestones: false, mine: false), read: _thread(hire: 'cancelled', stripped: true, mine: false), plans: plans, ratings: _Ratings());
    await room.show(tester, <ChatMessageModel>[_msg('m1', minute: 1)]);
    expect(_key('projectCancelledBanner'), findsOneWidget);
    expect(_key('chatOfferRow'), findsNothing, reason: 'the offer row of the old card went with the read');
    expect(_key('chatRateCard'), findsOneWidget);
  });

  testWidgets('THE ROOM OPENED FROM A STRIPPED ROW says the project was cancelled at once, before and without its own read of the thread (the list\'s row carried the flag)',
      (WidgetTester tester) async {
    final _Room room = await _open(tester, thread: _thread(hire: 'cancelled', stripped: true, mine: false), noRead: true, plans: _Plans()..role = 'contractor');
    await room.show(tester, <ChatMessageModel>[_msg('m1', minute: 1)]);
    expect(room.store.threadReads, 1, reason: 'CONTROL: the room did ask, and was answered nothing');
    expect(_key('projectCancelledBanner'), findsOneWidget);
    expect(_key('chatOfferRow'), findsNothing);
    // CONTROL: the same room opened from the whole row, read of nothing, draws no banner.
    await tester.pumpWidget(const SizedBox());
    final _Room whole = await _open(tester, thread: _thread(hire: 'hired'), noRead: true);
    await whole.show(tester, <ChatMessageModel>[_msg('m1', minute: 1)]);
    expect(_key('projectCancelledBanner'), findsNothing);
  });

  testWidgets('AGAINST AN OLD SERVER the card has no flag, and the room is as it was: a card that says `cancelled` with no flag draws its banner only from the board\'s read of the project, never from the card',
      (WidgetTester tester) async {
    // The board answers nothing here (a test builds the room with no API): a banner would come from the card alone, and a card with no flag is no takedown.
    final _Room room = await _open(tester, thread: _thread(hire: 'cancelled', status: 'cancelled', milestones: false));
    await room.show(tester, <ChatMessageModel>[_msg('m1', minute: 1)]);
    expect(_key('projectCancelledBanner'), findsNothing, reason: 'no flag, no banner from the card');
    expect(_key('chatOfferRow'), findsOneWidget, reason: 'and the whole card keeps its offer row, as it was');
  });
}
