// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «إضافة عرض» OVER «عروضي في السوق» (pathwalk item 51, the owner on 27 Nov 2026: «51-fix it»; the goods lane's file, which had no work in
// flight). The same two faults as the boards': MID-SCROLL the button sat over a card's bottom row (its «إيقاف مؤقت» and «…») and took the
// taps meant for it, and the room under the last row was a flat `90.h`. Now the button slides away while the list scrolls DOWN, is back when
// it scrolls up or reaches its end, shows whenever no list is under it (the spinner, no offer); the room is `floatingButtonRoom`. Measured on
// four faces (floating_button_harness.dart) from the real button and the real rows. Lines changed: my_listings_page.dart's floating button
// (now in a BlocBuilder over a HidesWhileScrollingDown) and the list's bottom padding.
// Fixtures: backend/etl/fixtures/known-numbers.txt.
import 'package:flutter/gestures.dart' show HitTestEntry, HitTestResult;
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/listings_owner.dart';
import 'package:real_state/data/api/listings_reads.dart';
import 'package:real_state/data/api/listings_writes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/listing_form_page.dart';
import 'package:real_state/ui/pages/my_listings_page.dart';
import 'package:real_state/ui/widgets/list_footer.dart';
import 'package:real_state/ui/widgets/marketplace/listing_card.dart';

import 'floating_button_harness.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _seller = '+966552170078';

final String _future = DateTime.now().add(const Duration(days: 30)).toString();

UserModel _user() => UserModel(
      name: 'مورد', location: 'الرياض', date: '', serial: '', services: <dynamic>[], comments: <dynamic>[],
      phone: _seller, stars: '', wasCustomer: true, jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '',
      hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[], aboutMe: '',
    );

Listing _listing(int i) => Listing.fromJson(<String, dynamic>{
      'ownerPhone': _seller, 'ownerName': 'مورد', 'title': 'عرض للاختبار $i', 'description': 'وصف كافٍ للاختبار',
      'category': 'cement', 'offerType': 'sell', 'city': 'الرياض', 'placeTags': <String>['الرياض'],
      'images': <String>[], 'date': DateTime.now().toString(), 'expiresAt': _future,
      'status': 'approved', 'dealStatus': 'available', 'isActive': true,
    }, id: 'M$i');

class _Owner implements ListingsOwnerReads {
  _Owner(this.count);

  /// How many offers the next read answers.
  int count;

  @override
  Future<ListingsPage> fetchMine(String phone, {PageCursor? startAfter, int? limit}) async =>
      ListingsPage(listings: <Listing>[for (int i = 0; i < count; i++) _listing(i)], cursor: null, exhausted: true);

  @override
  Future<Listing?> fetchMineDetail(String id, {required String phone}) async => null;
}

class _Writes implements ListingsWrites {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Finder _key(String k) => find.byKey(ValueKey<String>(k));

final Finder _wrapper = _key('myListingsAddButton');

Future<(ListingsCubit, _Owner)> _open(WidgetTester tester, Face face, {int count = 12}) async {
  showFace(tester, face);
  WidgetController.hitTestWarningShouldBeFatal = true;
  addTearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);
  final _Owner owner = _Owner(count);
  final ListingsCubit listings = ListingsCubit(listingsWrites: _Writes(), listingsOwner: owner)..bind(_seller);
  final UsersCubit users = UsersCubit();
  addTearDown(listings.close);
  addTearDown(users.close);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MultiBlocProvider(
      providers: <BlocProvider<dynamic>>[
        BlocProvider<ListingsCubit>.value(value: listings),
        BlocProvider<UsersCubit>.value(value: users),
      ],
      child: MaterialApp(
        locale: const Locale('ar'),
        home: Directionality(textDirection: TextDirection.rtl, child: MyListingsPage(user: _user())),
      ),
    ),
  ));
  await settle(tester, frames: 12);
  return (listings, owner);
}

bool _touchReachesButton(WidgetTester tester, Offset at) {
  final HitTestResult result = tester.hitTestOnBinding(at);
  final RenderObject button = tester.renderObject(fab);
  return result.path.any((HitTestEntry e) => identical(e.target, button));
}

bool _touchReachesACard(WidgetTester tester, Offset at) {
  final HitTestResult result = tester.hitTestOnBinding(at);
  final Set<RenderObject> cards = <RenderObject>{for (final Element e in find.byType(ListingCard).evaluate()) e.renderObject!};
  return result.path.any((HitTestEntry e) => cards.contains(e.target));
}

void main() {
  for (final Face face in faces) {
    group(face.name, () {
      testWidgets('AT THE TOP the button is there, as big as the room is measured in, and takes the tap: it opens the form',
          (WidgetTester tester) async {
        await _open(tester, face);
        expect(find.text('عرض للاختبار 0'), findsOneWidget, reason: 'CONTROL: the list is drawn');
        expect(fab, findsOneWidget);
        expectRealButtonMatchesTheRoom(tester, face);
        expect(opacityOf(tester, _wrapper), 1);
        expect(fab.hitTestable(), findsOneWidget);
        expect(find.byType(ListingFormPage), findsNothing, reason: 'CONTROL: no form before the tap');
        await tester.tap(fab);
        await settle(tester);
        expect(find.byType(ListingFormPage), findsOneWidget, reason: 'the button works');
      });

      testWidgets('scrolling DOWN hides it: faded, off the screen, out of the touch and accessibility trees; a card takes the tap where it was; scrolling UP brings it back',
          (WidgetTester tester) async {
        final SemanticsHandle handle = tester.ensureSemantics();
        await _open(tester, face);
        final Rect shown = tester.getRect(fab);
        expect(_touchReachesButton(tester, shown.center), isTrue, reason: 'CONTROL: a touch at its centre reaches it');
        expect(labelsOf(tester, 'إضافة عرض'), greaterThan(0), reason: 'CONTROL: a screen reader finds it');

        await scrollDown(tester, 400);
        expect(positionOf(tester).extentBefore, greaterThan(300), reason: 'CONTROL: the list scrolled');
        expect(positionOf(tester).extentAfter, greaterThan(300), reason: 'CONTROL: and is nowhere near its end');
        expect(opacityOf(tester, _wrapper), 0, reason: 'faded');
        expect(tester.getRect(fab).top, greaterThanOrEqualTo(face.height - face.gestureBar), reason: 'slid off the screen\'s foot');
        expect(fab.hitTestable(), findsNothing, reason: 'takes no tap');
        final List<Offset> grid = <Offset>[
          for (int x = 0; x < 5; x++)
            for (int y = 0; y < 5; y++) Offset(shown.left + shown.width * (x + 0.5) / 5, shown.top + shown.height * (y + 0.5) / 5),
        ];
        bool aCardIsThere = false;
        for (int step = 0; step < 40 && !aCardIsThere; step++) {
          expect(opacityOf(tester, _wrapper), 0, reason: 'hidden all the way down (step $step)');
          expect(grid.where((Offset at) => _touchReachesButton(tester, at)), isEmpty, reason: 'a touch where it stood does not reach it (step $step)');
          aCardIsThere = grid.any((Offset at) => _touchReachesACard(tester, at));
          if (!aCardIsThere) await scrollDown(tester, 40);
        }
        expect(aCardIsThere, isTrue, reason: 'a card came under the place the button stood: the taps there are the card\'s');
        expect(labelsOf(tester, 'إضافة عرض'), 0, reason: 'a screen reader is not offered a button that is not there');

        await scrollUp(tester, 100);
        expect(opacityOf(tester, _wrapper), 1);
        expect(tester.getRect(fab), shown, reason: 'back where it was');
        expect(fab.hitTestable(), findsOneWidget);
        handle.dispose();
      });

      testWidgets('AT THE END the last card and the footer stand clear of the button, by the gap', (WidgetTester tester) async {
        await _open(tester, face, count: 12);
        await toTheEnd(tester);
        expect(find.text('عرض للاختبار 11'), findsOneWidget, reason: 'CONTROL: the last offer is drawn');
        expectRealButtonMatchesTheRoom(tester, face);
        expectClear(tester, find.ancestor(of: find.text('عرض للاختبار 11'), matching: find.byType(ListingListTile)).first, 'the last card');
        expectClear(tester, find.byType(ListEndFooter), 'the footer');
        expect(tester.getRect(fab).top - tester.getRect(find.byType(ListEndFooter)).bottom, closeTo(16, 1),
            reason: 'the gap under the footer is the room\'s one more');
        expect(opacityOf(tester, _wrapper), 1, reason: 'the end of the list: the button shows');
      });
    });
  }

  group('a button that is hidden is brought back when nothing is left to scroll', () {
    testWidgets('the list read again to NOTHING while it is hidden (every offer withdrawn on another phone): the button shows',
        (WidgetTester tester) async {
      final (ListingsCubit listings, _Owner owner) = await _open(tester, faces.first);
      await scrollDown(tester, 400);
      expect(opacityOf(tester, _wrapper), 0, reason: 'CONTROL: hidden');
      owner.count = 0;
      await listings.readMineAgain();
      await settle(tester);
      expect(find.text('عرض للاختبار 0'), findsNothing, reason: 'CONTROL: no offer is drawn');
      expect(opacityOf(tester, _wrapper), 1);
      expect(fab.hitTestable(), findsOneWidget);
    });

    testWidgets('no offer at all: the button shows from the start (it is the way to the first)', (WidgetTester tester) async {
      await _open(tester, faces.first, count: 0);
      expect(find.text('عرض للاختبار 0'), findsNothing, reason: 'CONTROL: empty');
      expect(opacityOf(tester, _wrapper), 1);
      expect(fab.hitTestable(), findsOneWidget);
    });
  });
}
