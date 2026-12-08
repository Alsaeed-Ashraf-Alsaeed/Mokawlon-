// منصة مقاولون — an age on a card says itself again each minute: «منذ 5 دقائق», then «منذ 10 دقائق», without leaving the page (F-sweep F38).
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The offer path had its minute clock (offrw B6); every other age read the clock once, when the card was built, so a chats list
// left open said «منذ 5 دقائق» for an hour. The chats list, the inbox, the project cards, the review queue and the two advert pages
// now read the app's one clock ([MinuteClockScope], above the navigator in main.dart) through [MinuteClock]. Each test stands a card
// under a scope that starts five minutes after its moment, then lets five minutes pass.
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/chat_thread_model.dart';
import 'package:real_state/data/models/notification_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/widgets/chat/chat_card.dart';
import 'package:real_state/ui/widgets/my_project_card.dart';
import 'package:real_state/ui/widgets/notifications/notification_tile.dart';
import 'package:real_state/ui/widgets/project_card.dart';
import 'package:real_state/ui/widgets/quotes/minute_clock.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// The moment every card below carries, and the scope's first minute: five minutes after it.
final DateTime _at = DateTime.utc(2026, 11, 20, 10);
final DateTime _start = _at.add(const Duration(minutes: 5));

Future<void> _pump(WidgetTester tester, Widget card, {DateTime? now}) async {
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext _, Widget? __) => MaterialApp(
      home: BlocProvider<UsersCubit>(
        create: (_) => UsersCubit(),
        child: Scaffold(
          body: Directionality(
            textDirection: TextDirection.rtl,
            child: now == null ? ListView(children: <Widget>[card]) : MinuteClockScope(now: now, child: ListView(children: <Widget>[card])),
          ),
        ),
      ),
    ),
  ));
  await tester.pump();
}

/// [card] says «منذ 5 دقائق», and «منذ 10 دقائق» once five minutes have gone by on the page.
Future<void> _ticks(WidgetTester tester, Widget card) async {
  await _pump(tester, card, now: _start);
  expect(find.textContaining('منذ 5 دقائق'), findsOneWidget, reason: 'the scope\'s first minute');
  await tester.pump(const Duration(minutes: 5));
  expect(find.textContaining('منذ 10 دقائق'), findsOneWidget, reason: 'five minutes on the page');
  expect(find.textContaining('منذ 5 دقائق'), findsNothing);
}

ChatThreadModel _thread() => ChatThreadModel(
      id: 'c1',
      participants: const <String>['me', 'acct-a'],
      participantNames: const <String, String>{'acct-a': 'سلطان'},
      participantImages: const <String, String>{'acct-a': ''},
      lastMessageText: 'تمام',
      lastMessageAt: _at,
      lastMessageSender: 'acct-a',
      unread: const <String, int>{'me': 0},
    );

NotificationModel _notice() => NotificationModel(
      id: '01a1e09d-f496-7cb7-93c2-b057858dea01',
      type: NotificationType.newRating,
      title: 'تقييم جديد',
      body: 'ناصر قام بتقييمك بـ 4.5 من 5',
      read: false,
      createdAt: _at,
    );

AskedService _project() => AskedService.fromJson(<String, dynamic>{
      'apiId': '01a0c1d2-0000-7000-8000-00000000fc01', 'customerName': '', 'customerImageUrl': '', 'customerPhone': '+966500000001',
      'serviceDetails': 'ترميم مطبخ كامل', 'date': _at.toIso8601String(), 'location': 'الرياض', 'isOpen': true, 'status': 'open',
      'services': <String>['سباكة'], 'images': <String>[], 'projectType': 'bathroom', 'contractScope': 'supplyAndInstall',
      'applicationsCount': 0, 'views': 0,
    });

void main() {
  setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));

  testWidgets('the chats list\'s row', (WidgetTester tester) async => _ticks(tester, ChatCard(thread: _thread(), myPhone: 'me', onTap: () {})));
  testWidgets('the inbox\'s notice', (WidgetTester tester) async => _ticks(tester, NotificationTile(notification: _notice(), onTap: () {})));
  testWidgets('a project on the board', (WidgetTester tester) async => _ticks(tester, ProjectCard(askedService: _project(), onTap: () {})));
  testWidgets('a project on «طلباتي»', (WidgetTester tester) async => _ticks(tester, MyProjectCard(askedService: _project(), onTap: () {})));

  testWidgets('THE WRONG PICK: with no scope above, a card still keeps its own minute (its own timer), so no page can leave it static',
      (WidgetTester tester) async {
    await _pump(tester, ChatCard(thread: _thread(), myPhone: 'me', onTap: () {}));
    expect(find.byType(MinuteClockScope), findsOneWidget, reason: 'the card\'s MinuteClock made its own');
    await _pump(tester, ChatCard(thread: _thread(), myPhone: 'me', onTap: () {}), now: _start);
    expect(find.byType(MinuteClockScope), findsOneWidget, reason: 'under a scope it makes none: one timer for the list');
  });

  test('NO AGE IN lib/ READS THE CLOCK ONCE: every «منذ …» is told the minute it is drawn in (`now:`), by a MinuteClock or a clock it is given', () {
    final Map<String, List<String>> files = <String, List<String>>{
      for (final File f in Directory('lib').listSync(recursive: true).whereType<File>())
        if (f.path.endsWith('.dart')) f.path: f.readAsLinesSync(),
    };
    expect(files.length, greaterThan(300), reason: 'CONTROL: the scan reads the app, run from mobile-app/');
    expect(_found(files), greaterThan(10), reason: 'CONTROL: it finds the ages');
    expect(_static(files), isEmpty, reason: 'wrap the text in MinuteClock and pass its now');
  });

  test('ONE TIMER FOR THE APP: the clock stands above the navigator, so every card below shares it (a card with none makes its own, which a widget test cannot tell apart)', () {
    final String main = File('lib/main.dart').readAsStringSync();
    expect(main, contains('MinuteClockScope(child: SealFrame(child: navigator'), reason: 'main.dart\'s MaterialApp.builder wraps the navigator in the minute clock');
  });

  test('THE WRONG PICK of the scan: the chats list\'s old line is refused; a definition and a comment are not calls', () {
    expect(_static(<String, List<String>>{
      'lib/ui/widgets/chat/chat_card.dart': <String>['                    arabicRelativeTime(thread.lastMessageAt),'],
      'lib/ui/pages/verification_queue_api_page.dart': <String>['                child: Text(queueVerifiedAgo(row.decidedAt!),'],
    }), <String>['lib/ui/widgets/chat/chat_card.dart:1', 'lib/ui/pages/verification_queue_api_page.dart:1']);
    expect(_static(<String, List<String>>{
      'lib/x.dart': <String>[
        'String arabicRelativeTime(DateTime moment, {DateTime? now}) {',
        "String queueVerifiedAgo(DateTime decidedAt, {DateTime? now}) => 'تم التوثيق \${arabicRelativeTime(decidedAt, now: now)}';",
        '  /// «منذ 5 دقائق»: arabicRelativeTime(at) once read the clock at build',
      ],
    }), isEmpty);
  });
}

/// The functions that say an age, and so must be told the minute.
final RegExp _ageCall = RegExp(r'\b(arabicRelativeTime|queueVerifiedAgo|queueEarlierRemoval)\(');

bool _isCall(String line) => !line.trimLeft().startsWith('//') && _ageCall.hasMatch(line) && !RegExp(r'^\s*String (arabicRelativeTime|queueVerifiedAgo|queueEarlierRemoval)\(').hasMatch(line);

int _found(Map<String, List<String>> files) => <String>[for (final List<String> l in files.values) for (final String s in l) if (_isCall(s)) s].length;

List<String> _static(Map<String, List<String>> files) => <String>[
      for (final MapEntry<String, List<String>> f in files.entries)
        for (final (int i, String line) in f.value.indexed)
          if (_isCall(line) && !line.contains('now:')) '${f.key}:${i + 1}',
    ];
