// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «نشاطي» on «حسابي», DRAWN. The owner, 14 Nov 2026, first-hand: «in the profile page the listtiles should be the ask
// for a project then ads then the properties then the goods for the normal user there are two goods listtile make them
// one that let them add a good only, for the contractor, the ads then the properties then the goods, add a descriptive
// hint below each»; and of the one goods row, later the same day: «the only listtile should be my goods with a button
// add more». And of «عروضي», 16 Nov 2026, first-hand: «my offers in the contractor shoud be on the top of all the listiles ,
// and add a discrition like here you moniter all the porjects offers and can messgae the user if they accept your offer».
// ProfilePage is pumped with the account that a customer's and a contractor's `GET /me` give, sized as the
// walk's phone sizes it, in a view tall enough for the lazy list to build every row. Each test finds «الإعدادات», the
// last row of the page (the CONTROL), so a row missing above it is missing, not unbuilt.
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/ideabooks_remote.dart';
import 'package:real_state/data/api/listings_reads.dart';
import 'package:real_state/data/api/me_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/idea_model.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/logic/favourites/saved_contractors.dart';
import 'package:real_state/logic/ideas/ideabooks_store.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/listing_form_page.dart';
import 'package:real_state/ui/pages/my_listings_page.dart';
import 'package:real_state/ui/pages/my_requests_page.dart';
import 'package:real_state/ui/pages/profile_page.dart';
import 'package:real_state/ui/pages/request_form_page.dart';
import 'package:real_state/ui/widgets/marketplace/listings_carousel.dart';
import 'package:real_state/ui/widgets/profile/profile_shell.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'signed_in_saved_stores_support.dart' show TakesEverything;

/// Who is signed in: not a phone number, because nothing here dials or checks one.
const String _myPhone = 'p-me';

// The rows and the hints under them, in the owner's words' order, written out here rather than read from the page.
const String _ask = 'أطلب تنفيذ خدمة أو مشروع';
const String _projects = 'مشاريعي';
const String _ads = 'إعلاناتي';
const String _properties = 'عقاراتي';
const String _goods = 'عروضي في السوق';
const String _saved = 'المفضلة';
const String _savedJobs = 'الطلبات المحفوظة';
const String _ideas = 'دفاتر أفكاري';
const String _offers = 'عروضي';

const Map<String, String> _hint = <String, String>{
  _ask: 'اكتب ما تحتاجه، ويرسل لك المقاولون عروض أسعارهم',
  _projects: 'المشاريع التي نشرتها: تابع عروض المقاولين عليها أو أغلقها',
  _ads: 'إعلاناتك الممولة: تابع مراجعتها وعدّلها أو أعد نشرها',
  _properties: 'إعلاناتك العقارية: تابع مراجعتها وعدّلها وحدّث حالة الصفقة',
  _goods: 'عروضك من مواد البناء والمعدات: تابع مراجعتها وعدّلها، وأضف عرضًا جديدًا',
  _saved: 'المقاولون والعقارات وإعلانات السوق التي حفظتها',
  _savedJobs: 'مشاريع العملاء التي حفظتها لتقدّم عروضك عليها لاحقًا',
  _ideas: 'صور أعمال المقاولين التي حفظتها لتعود إليها',
  _offers: 'هنا تتابع كل عروضك على المشاريع، ويمكنك مراسلة العميل إذا قبل عرضك',
};

/// The goods row that went: its form is opened from the list's own button now.
const String _addGoods = 'أضف عرضًا للسوق';

/// The market's strip with nothing in it: the home strip's empty row is the one that draws the call to add a good.
class _EmptyMarket implements ListingsReads {
  @override
  Future<ListingsPage> fetchStrip({int? limit}) async => const ListingsPage(listings: <Listing>[], cursor: null, exhausted: true);

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The account as B1 answers it, in the server's words.
Map<String, dynamic> _me(String role) => <String, dynamic>{
      'id': 'c-me', 'slug': 'حساب-الاختبار', 'phone': _myPhone, 'name': 'حساب الاختبار', 'role': role,
      'imageUrl': '', 'aboutMe': '', 'city': <String, dynamic>{'id': 10, 'name': 'الرياض'},
      'verificationStatus': 'unverified', 'verifiedAt': null, 'nafathVerified': false,
      'createdAt': '2026-01-01T00:00:00.000Z',
      if (role == 'contractor')
        'contractor': <String, dynamic>{
          'trades': <Map<String, dynamic>>[<String, dynamic>{'id': 3, 'label': 'سباكة'}],
          'isAvailable': true,
          'hourlyRateText': null,
        },
    };

/// Every request the page sends, answered «not found»: nothing on «نشاطي» is read from the server.
ApiClient _client(List<String> heard) => ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
      tokens: MemoryTokenStore(Tokens(
          accountId: 'c-me', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref',
          refreshValidUntil: DateTime.utc(2027))),
      client: MockClient((http.Request r) async {
        heard.add('${r.method} ${r.url.path}');
        return http.Response(jsonEncode(<String, dynamic>{'error': 'not_found'}), 404,
            headers: <String, String>{'content-type': 'application/json; charset=utf-8'});
      }),
    );

Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 30; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// «حسابي» signed in as [role], every row built. The view is the phone's width (1080 at 2.625) and many screens tall,
/// so the lazy list builds the whole page; the app's sizes are told the phone's own screen (1080x2400), not the view's.
/// Through ScreenUtilInit they would follow the view, and its heights (`.h`) grow with the screen's height: a view
/// tall enough for one page made the page taller with it, and one row more left «الإعدادات» unbuilt (mutate17's Q8 and
/// Q11 failed the CONTROL of a test they do not aim at).
Future<void> _open(WidgetTester tester, String role) async {
  tester.view
    ..physicalSize = const Size(1080, 24000)
    ..devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  ScreenUtil.configure(
    data: const MediaQueryData(size: Size(1080 / 2.625, 2400 / 2.625), devicePixelRatio: 2.625),
    designSize: const Size(400, 800),
    minTextAdapt: false,
    splitScreenMode: false,
    fontSizeResolver: FontSizeResolvers.width,
  );
  final List<String> heard = <String>[];
  final UsersCubit users = UsersCubit()
    ..meApi = MeApi(_client(heard))
    ..phone = _myPhone
    ..currentUserModel = userModelFromMe(_me(role));
  addTearDown(users.close);
  final NotificationsCubit notifications = NotificationsCubit()..phone = _myPhone;
  addTearDown(notifications.close);
  final ListingsCubit listings = ListingsCubit();
  addTearDown(listings.close);
  await tester.pumpWidget(MaterialApp(
    home: MultiBlocProvider(
      providers: <BlocProvider<dynamic>>[
        BlocProvider<UsersCubit>.value(value: users),
        BlocProvider<NotificationsCubit>.value(value: notifications),
        BlocProvider<ListingsCubit>.value(value: listings),
      ],
      child: const Directionality(textDirection: TextDirection.rtl, child: Scaffold(body: ProfilePage(phone: _myPhone))),
    ),
  ));
  await _frames(tester);
  expect(find.text('الإعدادات'), findsOneWidget, reason: 'CONTROL: the last row of the page is built');
}

/// [rows] are drawn top to bottom in this order, each once, with its hint ([hints], or the row's own) under its name and
/// above the next row's name.
void _expectRows(WidgetTester tester, List<String> rows, {Map<String, String> hints = const <String, String>{}}) {
  for (int i = 0; i < rows.length; i++) {
    final String row = rows[i];
    final String hint = hints[row] ?? _hint[row]!;
    expect(find.text(row), findsOneWidget, reason: row);
    expect(find.text(hint), findsOneWidget, reason: 'the hint under «$row»');
    final Rect name = tester.getRect(find.text(row));
    final Rect under = tester.getRect(find.text(hint));
    expect(under.top, greaterThanOrEqualTo(name.bottom), reason: 'the hint of «$row» is under its name');
    if (i + 1 < rows.length) {
      final Rect next = tester.getRect(find.text(rows[i + 1]));
      expect(name.top, lessThan(next.top), reason: '«$row» above «${rows[i + 1]}»');
      expect(under.bottom, lessThanOrEqualTo(next.top), reason: 'the hint of «$row» is above «${rows[i + 1]}»');
    }
  }
}

/// N1–N4 that take everything and hold nothing.
class _TakesBooks implements IdeabooksRemote {
  @override
  Future<IdeabooksPull> pull(String ownerPhone, Map<String, String> mine) async => const IdeabooksPull();

  @override
  Future<String?> save({required String ownerPhone, required Ideabook book}) async => null;

  @override
  Future<void> delete({required String ownerPhone, required String bookId}) async {}
}

void main() {
  setUp(() async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    isGuestUser = false;
    userPhone = _myPhone;
    SavedRequests.instance.clearInMemory();
    Ideabooks.instance.clearInMemory();
  });
  tearDown(() {
    isGuestUser = false;
    userPhone = null;
    SavedRequests.instance.clearInMemory();
    Ideabooks.instance.clearInMemory();
  });

  testWidgets('A CUSTOMER: the ask for a project, then ads, then properties, then the ONE goods row, then the rest; '
      'a hint under each', (WidgetTester tester) async {
    await _open(tester, 'customer');
    _expectRows(tester, <String>[_ask, _projects, _ads, _properties, _goods, _saved, _ideas]);
    expect(find.text(_addGoods), findsNothing, reason: 'the two goods rows are one');
    expect(find.text(_savedJobs), findsNothing, reason: 'a contractor\'s row');
    expect(find.text(_offers), findsNothing, reason: 'a contractor\'s row');
  });

  testWidgets('A CONTRACTOR: «عروضي» first (16 Nov), then ads, then properties, then the ONE goods row, then the rest; '
      'a hint under each', (WidgetTester tester) async {
    await _open(tester, 'contractor');
    _expectRows(tester, <String>[_offers, _ads, _properties, _goods, _saved, _savedJobs, _ideas]);
    expect(find.text(_addGoods), findsNothing, reason: 'the two goods rows are one');
    expect(find.text(_ask), findsNothing, reason: 'a customer\'s row');
    expect(find.text(_projects), findsNothing, reason: 'a customer\'s row (16 Nov: «for the normal user»)');
  });

  // The two absences above hold a string that «حسابي» does not draw. They are not vacuous only while the string is DRAWN somewhere, in the words the owner reads: the home strip's empty row, spelled as the form's
  // page spells it («ًا», B8a). Read the other way, the old spelling is drawn by nothing.
  testWidgets('THE BUTTON THAT LEFT «حسابي» IS THE HOME STRIP\'S EMPTY ROW\'S: «أضف عرضًا للسوق», in the form\'s spelling', (WidgetTester tester) async {
    final ListingsCubit cubit = ListingsCubit(listingsReads: _EmptyMarket())..bind('');
    addTearDown(cubit.close);
    await cubit.loadStrip();
    await tester.pumpWidget(
      ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          locale: const Locale('ar'),
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: BlocProvider<ListingsCubit>.value(value: cubit, child: Scaffold(body: SingleChildScrollView(child: ListingsCarousel(onAddListing: () {})))),
          ),
        ),
      ),
    );
    await tester.pump(const Duration(seconds: 2));
    expect(find.text('لا توجد عروض في السوق حاليًا'), findsOneWidget, reason: 'CONTROL: the strip is read and empty');
    expect(find.text(_addGoods), findsOneWidget);
    expect(find.text('أضف عرضاً للسوق'), findsNothing, reason: 'the old spelling (tanween on the alef)');
  });

  testWidgets('«عروضي» IS THE FIRST ROW OF «حسابي» for a contractor: above every other row on the page, whatever its group',
      (WidgetTester tester) async {
    await _open(tester, 'contractor');
    final Finder offers = find.widgetWithText(ProfileTile, _offers);
    expect(offers, findsOneWidget);
    final double top = tester.getRect(offers).top;
    final List<Element> rows = find.byType(ProfileTile).evaluate().toList();
    expect(rows.length, greaterThan(8), reason: 'CONTROL: the other groups\' rows are built too («أعلن», «الحساب»)');
    for (final Element row in rows) {
      final ProfileTile tile = row.widget as ProfileTile;
      if (tile.title == _offers) continue;
      expect(tester.getRect(find.byWidget(tile)).top, greaterThan(top), reason: '«${tile.title}» is below «$_offers»');
    }
  });

  testWidgets('A ROW THAT COUNTS keeps its hint: the count comes after it, never instead of it', (WidgetTester tester) async {
    // An account's lists: a guest saves nothing (the owner, 24 Nov 2026), and the mirrors take everything.
    SavedRequests.instance.remoteForTesting = TakesEverything();
    Ideabooks.instance.remoteForTesting = _TakesBooks();
    addTearDown(() {
      SavedRequests.instance.remoteForTesting = null;
      Ideabooks.instance.remoteForTesting = null;
    });
    await tester.runAsync(() async {
      await SavedRequests.instance.load(owner: _myPhone);
      await SavedRequests.instance.save('r-1', ownerPhone: _myPhone);
      await Ideabooks.instance.load(owner: _myPhone);
      await Ideabooks.instance.createBook('مطبخي', ownerPhone: _myPhone);
    });
    expect(SavedRequests.instance.count, 1, reason: 'CONTROL: one project saved');
    expect(Ideabooks.instance.bookCount, 1, reason: 'CONTROL: one book');
    await _open(tester, 'contractor');
    _expectRows(tester, <String>[_offers, _saved, _savedJobs, _ideas], hints: <String, String>{
      _savedJobs: '${_hint[_savedJobs]} · مشروع واحد محفوظ',
      _ideas: '${_hint[_ideas]} · 1 دفتر · 0 صورة',
    });
  });

  testWidgets('THE ONE GOODS ROW OPENS ONE\'S GOODS, and its «إضافة عرض» opens the form for another', (WidgetTester tester) async {
    await _open(tester, 'customer');
    expect(find.byType(MyListingsPage), findsNothing, reason: 'CONTROL: no list before the tap');
    await tester.tap(find.text(_goods));
    await _frames(tester);
    expect(find.byType(MyListingsPage), findsOneWidget);
    expect(find.byType(ListingFormPage), findsNothing, reason: 'the row opens the list, not the form');
    await tester.tap(find.text('إضافة عرض'));
    await _frames(tester);
    expect(find.byType(ListingFormPage), findsOneWidget);
  });

  testWidgets('«مشاريعي» OPENS THE CUSTOMER\'S OWN PUBLISHED PROJECTS (the owner, 16 Nov 2026), with a way back',
      (WidgetTester tester) async {
    await _open(tester, 'customer');
    expect(find.byType(MyRequestsPage), findsNothing, reason: 'CONTROL: no list before the tap');
    await tester.tap(find.text(_projects));
    await _frames(tester);
    final MyRequestsPage page = tester.widget<MyRequestsPage>(find.byType(MyRequestsPage));
    expect(page.onlyMine, isTrue, reason: 'their own projects, never the board');
    expect(page.onCreateRequest, isNull, reason: 'one way to a new project on the page: its floating button, none in the empty list');
    final Finder add = find.byKey(const ValueKey<String>('myProjectsAdd'));
    expect(find.descendant(of: add, matching: find.text('أضف مشروع')), findsOneWidget,
        reason: 'the bar\'s «أضف مشروع» is here now (the owner, 16 Nov 2026)');
    expect(find.descendant(of: add, matching: find.byIcon(Icons.add)), findsOneWidget);
    final Finder back = find.widgetWithIcon(IconButton, Icons.arrow_back);
    expect(back, findsOneWidget, reason: 'pushed, it has a way back');
    await tester.tap(back);
    await _frames(tester);
    expect(find.byType(MyRequestsPage), findsNothing);
    expect(find.text(_projects), findsOneWidget);
  });

  testWidgets('«أضف مشروع» ON «مشاريعي» OPENS THE PROJECT FORM, the one «أطلب تنفيذ خدمة أو مشروع» opens', (WidgetTester tester) async {
    await _open(tester, 'customer');
    await tester.tap(find.text(_projects));
    await _frames(tester);
    expect(find.byType(RequestFormPage), findsNothing, reason: 'CONTROL: no form before the tap');
    await tester.tap(find.byKey(const ValueKey<String>('myProjectsAdd')));
    await _frames(tester);
    expect(find.byType(RequestFormPage), findsOneWidget);
  });
}
