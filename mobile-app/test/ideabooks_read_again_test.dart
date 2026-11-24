// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «دفاتر أفكاري» and one دفتر read the server's shelf when they open and each time they are shown again (the owner,
// 12 Nov 2026, first-hand: «update any page you navigate to it», «every push FCM notification should refresh its
// relevant page»): inside the store's day-long sync window too, which only a launch keeps to.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/ideabooks_remote.dart';
import 'package:real_state/data/models/idea_model.dart';
import 'package:real_state/logic/ideas/ideabooks_store.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/ideabook_page.dart';
import 'package:real_state/ui/pages/ideabooks_page.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';
import 'package:real_state/ui/widgets/require_sign_in.dart' show kSignInToUseAccount;
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _owner = '+966552160052';
const String _b1 = '01a0c1d2-0000-7000-8000-0000000000b1';
const String _before = '2026-11-01T10:00:00.000Z';
const String _after = '2026-11-02T10:00:00.000Z';

Ideabook _book(String title, String updatedAt) => Ideabook(id: _b1, title: title, createdAt: '', updatedAt: updatedAt);

/// N1–N4 as the store sees them: what a pull answers, and what each pull was told this device holds.
class _Shelf implements IdeabooksRemote {
  IdeabooksPull next = const IdeabooksPull();
  final List<Map<String, String>> asked = <Map<String, String>>[];

  @override
  Future<IdeabooksPull> pull(String ownerPhone, Map<String, String> mine) async {
    asked.add(Map<String, String>.of(mine));
    return next;
  }

  @override
  Future<String?> save({required String ownerPhone, required Ideabook book}) async => null;

  @override
  Future<void> delete({required String ownerPhone, required String bookId}) async {}
}

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

void main() {
  /// The app over a shelf of one book, «قبل», held for [owner] ('' for a guest) and synced a moment ago: inside the
  /// store's day-long window.
  Future<(_Shelf, GlobalKey<NavigatorState>)> pumpApp(WidgetTester tester, {String owner = _owner}) async {
    final String key = owner.isEmpty ? 'ideabooks' : 'ideabooks|$owner';
    SharedPreferences.setMockInitialValues(<String, Object>{
      key: <String>[_book('قبل', _before).encode()],
      '$key|syncedAt': DateTime.now().millisecondsSinceEpoch,
    });
    final _Shelf server = _Shelf();
    Ideabooks.instance.remoteForTesting = server;
    Ideabooks.instance.clearInMemory();
    await Ideabooks.instance.load(owner: owner);
    addTearDown(() {
      Ideabooks.instance.remoteForTesting = null;
      Ideabooks.instance.clearInMemory();
    });
    final UsersCubit users = UsersCubit()..phone = owner;
    addTearDown(users.close);
    final GlobalKey<NavigatorState> navigator = GlobalKey<NavigatorState>();
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => BlocProvider<UsersCubit>.value(
        value: users,
        child: MaterialApp(
          navigatorKey: navigator,
          builder: (BuildContext context, Widget? child) => Directionality(textDirection: TextDirection.rtl, child: child!),
          home: const Scaffold(body: Center(child: Text('الرئيسية'))),
        ),
      ),
    ));
    return (server, navigator);
  }

  void open(GlobalKey<NavigatorState> navigator, Widget page) =>
      unawaited(navigator.currentState!.push(MaterialPageRoute<void>(builder: (_) => page)));

  const Widget above = Scaffold(body: Center(child: Text('معرض الأفكار')));

  testWidgets('«دفاتر أفكاري»: opening reads the server\'s shelf, inside the day-long window too; shown again it reads it again and draws a book renamed there; covered, a push heard waits',
      (WidgetTester tester) async {
    final (_Shelf server, GlobalKey<NavigatorState> navigator) = await pumpApp(tester);
    open(navigator, const IdeabooksPage());
    await _settle(tester);
    expect(server.asked, <Map<String, String>>[<String, String>{_b1: _before}],
        reason: 'the opening read, with this device\'s books and stamps, though the shelf was synced a moment ago');
    expect(find.text('قبل'), findsOneWidget, reason: 'this device\'s copy, drawn at once');

    server.next = IdeabooksPull(books: <Ideabook>[_book('بعد', _after)]);
    open(navigator, above);
    await _settle(tester);
    ShownPageNudge.pushHeard();
    await _settle(tester);
    expect(server.asked, hasLength(1), reason: 'covered: a push heard waits for the shelf to be shown again');

    navigator.currentState!.pop();
    await _settle(tester);
    expect(server.asked, hasLength(2), reason: 'a page above it closing reads the shelf again');
    expect(find.text('بعد'), findsOneWidget, reason: 'the book as the server now holds it');
    expect(find.text('قبل'), findsNothing);

    ShownPageNudge.pushHeard();
    await _settle(tester);
    expect(server.asked, hasLength(3), reason: 'a push heard while the shelf is shown reads it again');
  });

  testWidgets('one دفتر: opening reads the shelf, and shown again it reads it again and draws the book as the server now holds it',
      (WidgetTester tester) async {
    final (_Shelf server, GlobalKey<NavigatorState> navigator) = await pumpApp(tester);
    open(navigator, const IdeabookPage(bookId: _b1));
    await _settle(tester);
    expect(server.asked, hasLength(1), reason: 'the opening read');
    expect(find.text('قبل'), findsOneWidget);

    server.next = IdeabooksPull(books: <Ideabook>[_book('بعد', _after)]);
    open(navigator, above);
    await _settle(tester);
    navigator.currentState!.pop();
    await _settle(tester);
    expect(server.asked, hasLength(2), reason: 'a page above it closing reads it again');
    expect(find.text('بعد'), findsOneWidget, reason: 'renamed on the site: the new title is drawn');
    expect(find.text('قبل'), findsNothing);

    ShownPageNudge.pushHeard();
    await _settle(tester);
    expect(server.asked, hasLength(3), reason: 'a push heard while the book is shown reads it again');
  });

  testWidgets('a guest\'s page reads nothing, opened or shown again: there is no server copy, and no shelf — the old local one is not drawn, he is asked to sign in',
      (WidgetTester tester) async {
    final (_Shelf server, GlobalKey<NavigatorState> navigator) = await pumpApp(tester, owner: '');
    open(navigator, const IdeabooksPage());
    await _settle(tester);
    open(navigator, above);
    await _settle(tester);
    navigator.currentState!.pop();
    await _settle(tester);
    ShownPageNudge.pushHeard();
    await _settle(tester);
    expect(server.asked, isEmpty);
    expect(find.text('قبل'), findsNothing, reason: 'a shelf this device kept for a guest before 24 Nov 2026 is not shown');
    expect(find.text(kSignInToUseAccount), findsOneWidget, reason: 'he is asked to sign in, not told the shelf is empty');
    expect(find.text('لا توجد دفاتر بعد'), findsNothing);
  });
}
