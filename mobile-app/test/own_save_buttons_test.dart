// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// NO HEART ON ONE'S OWN CARD (pathwalk item 19 carried to the cards; owner, 23 Nov 2026: «nothing an owner cannot use on his
// own item»). A contractor's own card in the directory and in the home carousel drew «حفظ في المفضلة», and a customer's own
// project drew the bookmark «حفظ الطلب». Both are gone where the card says whose it is: a contractor card names its account
// (and its phone where the API gives one), a project row names its customer where the reader is its owner. Another's card keeps
// both; a guest, and a tree with no account, are nobody's owner. A board's project row names no customer (the API withholds
// it), so it cannot say and keeps the bookmark; the project's own page asks the server and hides it there.
import 'dart:io' show File;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show ByteData, FontLoader;
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/favourites/saved_contractors.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/main.dart' show isGuestUser;
import 'package:real_state/ui/widgets/contractor_card.dart';
import 'package:real_state/ui/widgets/home/rated_workers_carousel.dart';
import 'package:real_state/ui/widgets/project_card.dart';
import 'package:real_state/ui/widgets/request/save_contractor_button.dart';
import 'package:real_state/ui/widgets/request/save_request_button.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053', _other = '+966552160051';
const String _myAccount = '01a0c1d2-0000-7000-8000-00000000cd01', _otherAccount = '01a0c1d2-0000-7000-8000-00000000cd02';

final Finder _contractorHeart = find.byTooltip('حفظ في المفضلة');
final Finder _bookmark = find.byTooltip('حفظ الطلب');

UserModel _viewer() => UserModel.fromJson(<String, dynamic>{'apiId': _myAccount, 'name': 'مقاول', 'phone': _me, 'wasCustomer': false});

UserModel _worker({String account = _otherAccount, String phone = '', String name = 'مؤسسة البناء'}) => UserModel.fromJson(<String, dynamic>{
      'apiId': account, 'name': name, 'location': 'الرياض', 'phone': phone, 'commulativeRating': 4.5, 'isAvailable': true,
      'image': '', 'personalImage': '',
    });

AskedService _request({String customer = ''}) => AskedService.fromJson(<String, dynamic>{
      'apiId': '01a0c1d2-0000-7000-8000-00000000cb01', 'customerName': '', 'customerImageUrl': '', 'customerPhone': customer,
      'serviceDetails': 'ترميم حمامين في شقة مسكونة', 'location': 'الرياض', 'isOpen': true, 'status': 'open',
      'date': DateTime.now().toUtc().subtract(const Duration(hours: 3)).toIso8601String(),
      'services': <String>['سباك'], 'posterFirstName': 'سلطان',
    });

class _Account extends UsersCubit {
  _Account(UserModel? me, [UserStates? initial]) {
    currentUserModel = me;
    if (initial != null) emit(initial);
  }

  /// The launch's read of «me» answering: the account is set, then the state is emitted, as `_readCurrentUserData` does.
  void signIn(UserModel me) {
    currentUserModel = me;
    emit(UserDataStates(userModel: me));
  }

  /// A state of the cubit that has nothing to do with whose account it is (a page of lists, a write's answer): a new state, the
  /// account field left exactly as it was.
  void emitUnrelated() => emit(UserDataStates(userModel: _viewer()));
}

Future<void> _pump(WidgetTester tester, Widget child, {UserModel? me, UserStates? states, bool tree = true, _Account? account}) async {
  tester.view.physicalSize = const Size(360 * 3, 2400);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  final Widget body = Directionality(textDirection: TextDirection.rtl, child: Scaffold(body: SingleChildScrollView(child: child)));
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: !tree
          ? body
          : account != null
              ? BlocProvider<UsersCubit>.value(value: account, child: body)
              : BlocProvider<UsersCubit>(create: (_) => _Account(me, states), child: body),
    ),
  ));
  await tester.pump(const Duration(milliseconds: 100));
}

/// The cubit's stream is asynchronous: its state reaches a widget that selected from it one frame later.
Future<void> _arrives(WidgetTester tester) async {
  await tester.pump();
  await tester.pump();
}

void main() {
  late bool wasGuest;
  setUpAll(() async {
    final ByteData font = ByteData.sublistView(File('assets/fonts/font.ttf').readAsBytesSync());
    for (final String family in <String>['font', 'Roboto']) {
      await (FontLoader(family)..addFont(Future<ByteData>.value(font))).load();
    }
  });
  setUp(() async {
    wasGuest = isGuestUser;
    isGuestUser = false;
    SharedPreferences.setMockInitialValues(<String, Object>{});
    SavedContractors.instance.clearInMemory();
    await SavedContractors.instance.load();
  });
  tearDown(() => isGuestUser = wasGuest);

  group('the directory\'s contractor card', () {
    testWidgets('CONTROL: another contractor\'s card has the heart', (WidgetTester tester) async {
      await _pump(tester, ContractorCard(worker: _worker(), onTap: () {}), me: _viewer());
      expect(_contractorHeart, findsOneWidget);
    });

    testWidgets('the viewer\'s OWN card, by account: no heart', (WidgetTester tester) async {
      await _pump(tester, ContractorCard(worker: _worker(account: _myAccount), onTap: () {}), me: _viewer());
      expect(find.text('مؤسسة البناء'), findsOneWidget, reason: 'it is drawn, as every contractor is');
      expect(_contractorHeart, findsNothing);
    });

    testWidgets('the viewer\'s OWN card, by the phone the API names (a different account id): no heart', (WidgetTester tester) async {
      await _pump(tester, ContractorCard(worker: _worker(phone: _me), onTap: () {}), me: _viewer());
      expect(_contractorHeart, findsNothing);
    });

    testWidgets('CONTROL: another\'s phone is not his; a guest, and a tree with no account, are nobody\'s owner',
        (WidgetTester tester) async {
      await _pump(tester, ContractorCard(worker: _worker(phone: _other), onTap: () {}), me: _viewer());
      expect(_contractorHeart, findsOneWidget);
      isGuestUser = true;
      await _pump(tester, ContractorCard(key: UniqueKey(), worker: _worker(account: _myAccount), onTap: () {}), me: _viewer());
      expect(_contractorHeart, findsOneWidget, reason: 'a guest has no account to be');
      isGuestUser = false;
      await _pump(tester, ContractorCard(key: UniqueKey(), worker: _worker(account: _myAccount), onTap: () {}), tree: false);
      expect(_contractorHeart, findsOneWidget, reason: 'no UsersCubit above: nothing says it is his');
    });
  });

  group('the home carousel of the best rated', () {
    testWidgets('own card among others: his has no heart, the others\' keep theirs', (WidgetTester tester) async {
      final List<UserModel> workers = <UserModel>[_worker(account: _myAccount, name: 'أنا'), _worker(name: 'غيري'), _worker(account: '01a0c1d2-0000-7000-8000-00000000cd03', name: 'ثالث')];
      await _pump(tester, const RatedWorkersSection(), me: _viewer(), states: WorkersByRatingStates(workersByRating: workers, completed: true));
      expect(find.text('أنا'), findsOneWidget);
      expect(find.text('غيري'), findsOneWidget);
      expect(_contractorHeart, findsNWidgets(2), reason: 'a heart on each card but his own');
    });
  });

  group('the project card', () {
    testWidgets('CONTROL: another customer\'s project has the bookmark, and so does a board\'s row (it names no customer)',
        (WidgetTester tester) async {
      await _pump(tester, ProjectCard(askedService: _request(customer: _other), onTap: () {}), me: _viewer());
      expect(_bookmark, findsOneWidget);
      await _pump(tester, ProjectCard(key: UniqueKey(), askedService: _request(), onTap: () {}), me: _viewer());
      expect(_bookmark, findsOneWidget);
    });

    testWidgets('the viewer\'s OWN project, where the row names its customer: no bookmark', (WidgetTester tester) async {
      await _pump(tester, ProjectCard(askedService: _request(customer: _me), onTap: () {}), me: _viewer());
      expect(find.textContaining('ترميم حمامين'), findsWidgets, reason: 'it is drawn');
      expect(_bookmark, findsNothing);
    });

    testWidgets('a guest keeps the bookmark', (WidgetTester tester) async {
      isGuestUser = true;
      await _pump(tester, ProjectCard(askedService: _request(customer: _me), onTap: () {}), me: _viewer());
      expect(_bookmark, findsOneWidget);
    });
  });
  group('a card drawn before the account has loaded', () {
    testWidgets('an own contractor card loses its heart the moment the account arrives, not at the next rebuild of its list',
        (WidgetTester tester) async {
      final _Account account = _Account(null);
      await _pump(tester, ContractorCard(worker: _worker(account: _myAccount), onTap: () {}), account: account);
      expect(_contractorHeart, findsOneWidget, reason: 'nothing says it is his yet');
      account.signIn(_viewer());
      await _arrives(tester);
      expect(_contractorHeart, findsNothing);
    });

    testWidgets('CONTROL: another account arriving changes nothing on someone else\'s card', (WidgetTester tester) async {
      final _Account account = _Account(null);
      await _pump(tester, ContractorCard(worker: _worker(), onTap: () {}), account: account);
      account.signIn(_viewer());
      await _arrives(tester);
      expect(_contractorHeart, findsOneWidget);
    });

    testWidgets('an own project\'s bookmark goes the same way', (WidgetTester tester) async {
      final _Account account = _Account(null);
      await _pump(tester, ProjectCard(askedService: _request(customer: _me), onTap: () {}), account: account);
      expect(_bookmark, findsOneWidget);
      account.signIn(_viewer());
      await _arrives(tester);
      expect(_bookmark, findsNothing);
    });

    // THE BUTTONS SELECT THE ACCOUNT, they do not watch the cubit: the cubit emits for every list it pages and every write, and a
    // board of cards that rebuilt with each of them would rebuild for nothing. Measured on the button itself, by the framework's own
    // report of each dirty element it rebuilds (`debugOnRebuildDirtyWidget`): a state that leaves `currentUserModel` alone is
    // emitted, two frames are pumped (the cubit's stream is asynchronous), and the button must not have been rebuilt — a `watch`
    // rebuilds it for every state. (The earlier version of this test counted the builds of an ancestor, which neither a `watch`
    // nor a `select` ever rebuilds, so it passed for both; and the element is not marked dirty until the frame, so it cannot be
    // asked between the emit and the pump.)
    for (final (String what, Widget Function() card, Type button) in <(String, Widget Function(), Type)>[
      ('a contractor card\'s heart', () => ContractorCard(worker: _worker(), onTap: () {}), SaveContractorButton),
      ('a project card\'s bookmark', () => ProjectCard(askedService: _request(), onTap: () {}), SaveRequestButton),
    ]) {
      testWidgets('$what is NOT rebuilt by a state of the cubit that leaves the account alone — and IS by the account changing',
          (WidgetTester tester) async {
        int rebuilt = 0;
        debugOnRebuildDirtyWidget = (Element element, bool builtOnce) {
          if (element.widget.runtimeType == button) rebuilt++;
        };
        addTearDown(() => debugOnRebuildDirtyWidget = null);

        final _Account account = _Account(_viewer());
        await _pump(tester, card(), account: account);
        rebuilt = 0;
        account.emitUnrelated();
        await _arrives(tester);
        account.emitUnrelated();
        await _arrives(tester);
        expect(rebuilt, 0, reason: 'a state that names the same account must not rebuild the button (that is a watch)');

        // CONTROL: the probe can see a rebuild at all — an account arriving after the card was drawn rebuilds it.
        final _Account later = _Account(null);
        await _pump(tester, card(), account: later);
        rebuilt = 0;
        later.signIn(_viewer());
        await _arrives(tester);
        expect(rebuilt, greaterThan(0), reason: 'CONTROL: the account it selected changed, so it is rebuilt');
      });
    }
  });
}
