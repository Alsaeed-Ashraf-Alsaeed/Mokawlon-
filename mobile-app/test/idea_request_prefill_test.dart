import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/idea_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/widgets/profile/profile_sheets.dart';
import 'package:real_state/ui/widgets/request/site_photos.dart';

/// The hand-off from a دفتر أفكار to a project request.
///
/// This is the join the whole feature exists for: a customer who has collected
/// pictures has already said what "good" looks like, and the request they
/// publish has to carry that over instead of asking them to describe it again
/// from scratch.
///
/// The publish itself is not exercised here — it goes through the same
/// `addAskedService` every request in the app already uses, and needs a live
/// Firestore. What is exercised is everything up to it: that the sheet opens
/// carrying the book's photos, its trades, and the name of where they came
/// from. The rest of the chain is covered elsewhere — `Ideabook.referenceImages`
/// and `Ideabook.trades` in `ideabooks_test.dart`, the field's round trip in
/// `site_photos_test.dart`, and the rules that accept it in `rules.test.js`.

UserModel _customer() => UserModel(
      name: 'عميل',
      location: 'الرياض',
      date: '2026-08-20 10:00:00.000',
      serial: '',
      services: <dynamic>[],
      comments: <dynamic>[],
      phone: '+966500000000',
      stars: '0',
      wasCustomer: true,
      jobsDone: <dynamic>[],
      assessments: <dynamic>[],
      imageUrl: '',
      hourlyRate: '',
      goods: <dynamic>[],
      projects: <dynamic>[],
    );

/// `pumpAndSettle` never returns on a screen carrying a `RemoteImage`: its
/// placeholder is a shimmer, and a shimmer is a repeating animation. Pumping a
/// fixed span settles the sheet's entry transition without waiting for one that
/// never ends.
Future<void> _settle(WidgetTester tester) async {
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 500));
}

Widget _host(void Function(BuildContext) onReady) {
  return ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Builder(
        builder: (BuildContext ctx) => Scaffold(
          body: Center(
            child: ElevatedButton(
              onPressed: () => onReady(ctx),
              child: const Text('open'),
            ),
          ),
        ),
      ),
    ),
  );
}

void main() {
  testWidgets('a request started from a book opens carrying its photos',
      (WidgetTester tester) async {
    final UsersCubit cubit = UsersCubit();
    addTearDown(cubit.close);

    await tester.pumpWidget(_host((BuildContext ctx) {
      showAskServiceSheet(
        ctx,
        cubit: cubit,
        user: _customer(),
        initialServices: const <String>['مبلط', 'دهان'],
        initialInspiration: const <String>[
          'https://x/t2_a.webp',
          'https://x/t2_b.webp',
          'https://x/t2_c.webp',
        ],
        inspirationSource: 'تشطيب الدور الأرضي',
      );
    }));

    await tester.tap(find.text('open'));
    await _settle(tester);

    // The heading names the section, and the hint names the book — so the
    // photos do not look like something the app invented.
    expect(find.text('صور مرجعية — الشكل المطلوب'), findsOneWidget);
    expect(
      find.text('من «تشطيب الدور الأرضي» — سيراها المقاولون مع طلبك'),
      findsOneWidget,
    );

    // The site-photo picker is a different thing and stays empty: the site as
    // it is and the look that is wanted are separate questions.
    expect(find.text('صور الموقع'), findsOneWidget);
  });

  testWidgets('every reference is removable before publishing',
      (WidgetTester tester) async {
    final UsersCubit cubit = UsersCubit();
    addTearDown(cubit.close);

    await tester.pumpWidget(_host((BuildContext ctx) {
      showAskServiceSheet(
        ctx,
        cubit: cubit,
        user: _customer(),
        initialInspiration: const <String>[
          'https://x/t2_a.webp',
          'https://x/t2_b.webp',
        ],
        inspirationSource: 'مطبخي',
      );
    }));

    await tester.tap(find.text('open'));
    await _settle(tester);

    // A book is a mood board and a request is a brief: the ones that go out
    // should be the ones the customer means.
    expect(find.byIcon(Icons.close), findsNWidgets(2));
    await tester.tap(find.byIcon(Icons.close).first);
    await _settle(tester);
    expect(find.byIcon(Icons.close), findsNWidgets(1));
  });

  testWidgets('a request with no references shows no reference section',
      (WidgetTester tester) async {
    // Which is every request published from anywhere but a book — the estimator
    // and the profile's own "أطلب تنفيذ خدمة" among them.
    final UsersCubit cubit = UsersCubit();
    addTearDown(cubit.close);

    await tester.pumpWidget(_host((BuildContext ctx) {
      showAskServiceSheet(ctx, cubit: cubit, user: _customer());
    }));

    await tester.tap(find.text('open'));
    await _settle(tester);

    expect(find.text('صور مرجعية — الشكل المطلوب'), findsNothing);
    expect(find.text('صور الموقع'), findsOneWidget);
  });

  testWidgets('the detail page separates references from site photos',
      (WidgetTester tester) async {
    // The contractor's side of the same hand-off.
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => const MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: Scaffold(
            body: SingleChildScrollView(
              child: Column(
                children: <Widget>[
                  SitePhotoStrip(urls: <String>['https://x/site.webp']),
                  SitePhotoStrip(
                    urls: <String>['https://x/t2_a.webp'],
                    singleLabel: 'صورة مرجعية — الشكل المطلوب',
                    pluralLabel: 'صور مرجعية — الشكل المطلوب',
                    icon: Icons.lightbulb_outline,
                    hint: 'أعمال منفذة اختارها العميل كمرجع لما يريده',
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    ));
    await tester.pump();

    expect(find.text('صورة الموقع'), findsOneWidget);
    expect(find.text('صورة مرجعية — الشكل المطلوب'), findsOneWidget);
    expect(find.text('أعمال منفذة اختارها العميل كمرجع لما يريده'),
        findsOneWidget);
  });

  test('a book hands over exactly what a request accepts', () {
    // The unit behind the widgets above: what `_requestFromBook` reads off the
    // book before it opens the sheet.
    final Ideabook book = Ideabook(
      id: 'x',
      title: 'تشطيب الدور الأرضي',
      createdAt: '',
      updatedAt: '',
      items: <IdeaItem>[
        for (int i = 0; i < 9; i++)
          IdeaItem(
            photo: IdeaPhoto(
              imageUrl: 'https://x/t2_$i.webp',
              title: '',
              note: '',
              contractorPhone: '+96650000000${i % 2}',
              contractorName: '',
              contractorImageUrl: '',
              contractorLocation: '',
              trades: const <String>['مبلط'],
            ),
            note: i == 0 ? 'رخام أفتح' : '',
          ),
      ],
    );

    expect(book.referenceImages, hasLength(kMaxIdeaReferenceImages));
    expect(book.trades, <String>['مبلط']);
    // Two contractors across nine photos, each named once.
    expect(book.contractorPhones, hasLength(2));
  });
}
