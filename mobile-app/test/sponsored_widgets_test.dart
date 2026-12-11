import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/sponsored_ads_writes.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/sponsored_ad_model.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone;
import 'package:real_state/ui/pages/sponsored_ad_form_page.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart';
import 'package:real_state/ui/widgets/request/trade_picker.dart';
import 'package:real_state/ui/widgets/sponsored/sponsored_card.dart';

// What a reader actually sees of الإعلانات الممولة.
//
// The arithmetic and the degradation rules are covered in
// `sponsored_ads_test.dart`; these cover the parts no pure test can:
//
//  * that the disclosure is really drawn — an advertisement that does not say
//    it is one is the single thing this feature must never ship;
//  * that the publish form lays out at the app's design size without
//    overflowing, which is the failure mode a form of nine fields actually
//    has;
//  * that every card is the same height (the group of adverts a board draws
//    from stands among the listings, and an empty one draws nothing: that is
//    `board_ads_pages_test.dart`'s).
//
// The two on-device surfaces these stand in for were the ones a screenshot run
// could not reach without swearing the commission pledge on somebody's account,
// until the owner removed the pledge (24 Oct 2026).

/// Mirrors `main.dart`'s design size, so `.r` / `.h` resolve as they do in the
/// app — and mirrors its `Directionality`, because these widgets are laid out
/// right to left and a mirrored test would prove nothing about the real screen.
Future<void> _pump(WidgetTester tester, Widget child) {
  return tester.pumpWidget(
    ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        locale: const Locale('ar'),
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: child,
        ),
      ),
    ),
  );
}

SponsoredAd _ad({
  String title = 'مقاول تشطيبات',
  SponsoredAdKind kind = SponsoredAdKind.offering,
  SponsoredAdStatus status = SponsoredAdStatus.approved,
  String price = '5000',
  String location = 'الرياض',
  String details = 'تنفيذ تشطيبات فلل وشقق بالرياض بخبرة عشر سنوات.',
  List<String> images = const <String>[],
  bool isActive = true,
  String publisherName = 'السعيد',
  List<String> services = const <String>[],
}) {
  return SponsoredAd(
    id: 'ad1',
    title: title,
    details: details,
    images: images,
    kind: kind,
    publisherPhone: '+966500000001',
    publisherName: publisherName,
    location: location,
    price: price,
    services: services,
    status: status,
    isActive: isActive,
    expiresAt: '2999-01-01 00:00:00.000000',
    date: '2026-08-31 10:00:00.000000',
  );
}

void main() {
  group('the disclosure', () {
    testWidgets('every card says the word "مُموّل"', (WidgetTester tester) async {
      // Not a colour, a word. Amber is not a disclosure to somebody who cannot
      // distinguish it from green, and this is the app telling a reader that
      // what follows was placed by whoever wrote it rather than chosen by
      // مقاولون.
      await _pump(
        tester,
        Scaffold(body: SponsoredAdCard(ad: _ad(), onTap: () {})),
      );
      expect(find.text('مُموّل'), findsOneWidget);
    });

    testWidgets("a card names its advertiser — the display name trimmed, «أحد المستخدمين» for an account with none (pathwalk item 37)",
        (WidgetTester tester) async {
      await _pump(tester, Scaffold(body: SponsoredAdCard(ad: _ad(publisherName: '  مؤسسة النور  '), onTap: () {})));
      expect(find.text('مؤسسة النور'), findsOneWidget, reason: 'the name, cut of the spaces round it');
      expect(find.text('أحد المستخدمين'), findsNothing);
      await tester.pumpWidget(const SizedBox.shrink());
      for (final String none in <String>['', '   ']) {
        await _pump(tester, Scaffold(body: SponsoredAdCard(ad: _ad(publisherName: none), onTap: () {})));
        expect(find.text('أحد المستخدمين'), findsOneWidget, reason: "'$none'");
        await tester.pumpWidget(const SizedBox.shrink());
      }
    });

    testWidgets('a card says its price in riyals, and the author\'s own words as typed (pathwalk item 38)', (WidgetTester tester) async {
      for (final (String typed, String drawn) in <(String, String)>[('25', '25 ريال'), ('5000', '5,000 ريال'), ('حسب الاتفاق', 'حسب الاتفاق')]) {
        await _pump(tester, Scaffold(body: SponsoredAdCard(ad: _ad(price: typed), onTap: () {})));
        expect(find.text(drawn), findsOneWidget, reason: "'$typed'");
        await tester.pumpWidget(const SizedBox.shrink());
      }
    });

    testWidgets('a card names which direction the ad runs in',
        (WidgetTester tester) async {
      // `textContaining`, not `text`: the direction shares the header's
      // subtitle line with the city ("يقدم خدمة · الرياض") rather than sitting
      // in a chip of its own. Joining them is what keeps the card the same
      // height whatever the city is called — see `SponsoredAdCard._subtitle`.
      await _pump(
        tester,
        Scaffold(body: SponsoredAdCard(ad: _ad(), onTap: () {})),
      );
      expect(find.textContaining('يقدم خدمة'), findsOneWidget);

      await _pump(
        tester,
        Scaffold(
          body: SponsoredAdCard(
            ad: _ad(kind: SponsoredAdKind.seeking),
            onTap: () {},
          ),
        ),
      );
      expect(find.textContaining('يبحث عن'), findsOneWidget);
    });

    testWidgets('a card names its publisher, since it is laid out as a post',
        (WidgetTester tester) async {
      await _pump(
        tester,
        Scaffold(body: SponsoredAdCard(ad: _ad(), onTap: () {})),
      );
      expect(find.text('السعيد'), findsOneWidget);
      expect(find.text('عرض التفاصيل'), findsOneWidget);
    });

    testWidgets('a card lays out with no photo, no price and no city',
        (WidgetTester tester) async {
      // All three are optional and all three are common. This is the shape a
      // one-line ad from somebody in a hurry actually has.
      await _pump(
        tester,
        Scaffold(
          body: SponsoredAdCard(
            ad: _ad(price: '', location: ''),
            onTap: () {},
          ),
        ),
      );
      expect(tester.takeException(), isNull);
      // The author is in the header regardless; with no city the subtitle
      // narrows to the direction alone rather than rendering a stray separator.
      expect(find.text('السعيد'), findsOneWidget);
      expect(find.text('يقدم خدمة'), findsOneWidget);
    });

    testWidgets('a long title is trimmed rather than overflowing',
        (WidgetTester tester) async {
      await _pump(
        tester,
        Scaffold(
          body: SponsoredAdCard(ad: _ad(title: 'مقاول ' * 40), onTap: () {}),
        ),
      );
      expect(tester.takeException(), isNull);
    });
  });

  group('the height', () {
    // The card is composed backwards from `kSponsoredCardHeight`, so a stray
    // line of text silently changes it, and an advert between two listings is
    // then taller or shorter than the next one. It is worth pinning here
    // rather than rediscovering it on the emulator.
    Future<double> heightOf(WidgetTester tester, SponsoredAd ad) async {
      // The design size itself, at DPR 1, so `.h` and `.r` resolve one to one
      // and the number this returns is the number in the source.
      tester.view.physicalSize = const Size(400, 800);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await _pump(
        tester,
        Scaffold(
          body: Center(
            child: SizedBox(
              width: 380,
              child: SponsoredAdCard(ad: ad, onTap: () {}),
            ),
          ),
        ),
      );
      expect(tester.takeException(), isNull);
      return tester.getSize(find.byType(SponsoredAdCard)).height;
    }

    testWidgets('every card is the same height, whatever is in it',
        (WidgetTester tester) async {
      // The things that vary between one ad and the next: a photo, a price, a
      // city, a title of any length, a body of any length. None of them may
      // move the card.
      expect(await heightOf(tester, _ad()), kSponsoredCardHeight);
      expect(
        await heightOf(tester, _ad(images: <String>['https://x/a.jpg'])),
        kSponsoredCardHeight,
      );
      expect(
        await heightOf(tester, _ad(price: '', location: '', details: '')),
        kSponsoredCardHeight,
      );
      expect(
        await heightOf(
          tester,
          _ad(title: 'مقاول ' * 40, details: 'تفاصيل ' * 80),
        ),
        kSponsoredCardHeight,
      );
    });
  });

  group('the publish form', () {
    UserModel author({String imageUrl = ''}) => UserModel.fromJson(<String, dynamic>{
          'name': 'السعيد',
          'imageUrl': imageUrl,
          'phone': '+966500000001',
          'location': 'الرياض',
          'wasCustomer': false,
        });

    Future<void> pumpForm(WidgetTester tester, {SponsoredAd? existing, SponsoredAdsWrites? writes, String imageUrl = ''}) async {
      final SponsoredCubit sponsored = SponsoredCubit(adsWrites: writes);
      final UsersCubit users = UsersCubit();
      addTearDown(sponsored.close);
      addTearDown(users.close);


      await _pump(
        tester,
        MultiBlocProvider(
          providers: [
            BlocProvider<SponsoredCubit>.value(value: sponsored),
            BlocProvider<UsersCubit>.value(value: users),
          ],
          child: SponsoredAdFormPage(
            user: author(imageUrl: imageUrl),
            cubit: users,
            existing: existing,
          ),
        ),
      );
      await tester.pump();
    }

    /// Scrolls the form until [finder] has been built, and returns it.
    ///
    /// The form is a `ListView`, so anything below the fold does not exist yet
    /// and a plain finder reports "not found" whether the widget is correct or
    /// missing — which would make every assertion below vacuous.
    ///
    /// Two approaches that look like they should work and do not, recorded so
    /// they are not tried again:
    ///
    ///  * enlarging the test viewport. `ScreenUtilInit` scales `.h` by viewport
    ///    height over design height, so a 2000pt window makes every gap and
    ///    field 2.5x taller and the button stays exactly as far down the list;
    ///  * `tester.drag` on the list. It starts the gesture at the centre of the
    ///    viewport, and once `TradePicker`'s 44 chips are under that point the
    ///    drag is consumed there and the page stops advancing partway down.
    ///
    /// Driving the scroll position directly avoids both. The scrollable is
    /// located as a descendant of the `ListView` specifically, because every
    /// `TextField` on this form carries a scrollable of its own and
    /// `find.byType(Scrollable).first` picks one of those.
    Future<Finder> scrollTo(WidgetTester tester, Finder finder) async {
      final ScrollableState list = tester.state(
        find
            .descendant(
              of: find.byType(ListView),
              matching: find.byType(Scrollable),
            )
            .first,
      );
      for (double offset = 0; finder.evaluate().isEmpty; offset += 200) {
        final double max = list.position.maxScrollExtent;
        list.position.jumpTo(offset > max ? max : offset);
        await tester.pump();
        // `maxScrollExtent` grows as further items are built, so the end is
        // only real once asking for more stops moving anything.
        if (offset > max && max == list.position.maxScrollExtent) break;
      }
      return finder;
    }

    testWidgets('lays out at the app design size without overflowing',
        (WidgetTester tester) async {
      await pumpForm(tester);
      expect(tester.takeException(), isNull);
    });

    // LEGAL ISSUE 10 (the owner, 8 Dec 2026, choosing «block property in sponsored ads»: «a a form. and the admin will check
    // this»). The words are written out here, not read from the constants, so a changed sentence fails.
    testWidgets('legal issue 10: before its first field the form says a sponsored advert offers no property, why, and where one goes; new and edit alike',
        (WidgetTester tester) async {
      for (final SponsoredAd? existing in <SponsoredAd?>[null, _ad(title: 'إعلان قديم')]) {
        await pumpForm(tester, existing: existing);
        final Finder box = find.byKey(const ValueKey<String>('sponsoredAdNoProperty'));
        expect(box, findsOneWidget, reason: existing == null ? 'a new advert' : 'an edit');
        expect(find.descendant(of: box, matching: find.text('لا يُقبل عرض عقار للبيع أو الإيجار في الإعلان الممول')), findsOneWidget);
        expect(
            find.descendant(
                of: box,
                matching: find.text('يشترط نظام الهيئة العامة للعقار ترخيص إعلان لكل عقار يُعرض. لعرض عقارك أضفه من «أضف عقارك» '
                    'في صفحة العقارات مع رقم ترخيص الإعلان. ويُرفض عند المراجعة كل إعلان ممول يعرض عقارًا للبيع أو الإيجار.')),
            findsOneWidget);
        expect(tester.getRect(box).bottom, lessThanOrEqualTo(tester.getRect(find.text('نوع الإعلان')).top),
            reason: 'said before the first field, not learnt from the refusal');
        expect(tester.takeException(), isNull);
      }
    });

    // LEGAL ISSUE 19 (the owner, 11 Dec 2026: «delete it yes»): «عامل» is retired, and the server refuses it (0575, trade_retired).
    testWidgets('legal issue 19: an advert holding «عامل» opens without it, and keeps its other trade', (WidgetTester tester) async {
      await pumpForm(tester, existing: _ad(title: 'إعلان قديم', services: <String>['عامل', 'سباك']));
      final Finder picker = await scrollTo(tester, find.byType(TradePicker));
      expect(tester.widget<TradePicker>(picker).selected, <String>['سباك']);
      expect(tester.takeException(), isNull);
    });

    testWidgets("the form asks for no contact number — none, no hint, no account number (owner, 10 Nov 2026: contact is through the app only)",
        (WidgetTester tester) async {
      await pumpForm(tester, writes: _NewBackend());
      expect(await scrollTo(tester, find.text('صور الإعلان')), findsOneWidget, reason: 'the form is built down to its photos');
      expect(find.text('رقم التواصل', skipOffstage: false), findsNothing);
      expect(find.text('اختياري — بدونه لا تظهر أزرار التواصل في الإعلان', skipOffstage: false), findsNothing);
      expect(find.text('+966500000001', skipOffstage: false), findsNothing);
    });

    testWidgets('the photos promise no GIF (the owner, 19 Nov 2026: «no gifs for ads»): the hint names the count and the wide '
        'cover only', (WidgetTester tester) async {
      await pumpForm(tester, writes: _NewBackend());
      expect(await scrollTo(tester, find.text('صور الإعلان')), findsOneWidget, reason: 'the form is built down to its photos');
      expect(find.text('اختياري — حتى 4 صور. الصور العريضة (بالعرض) تظهر أفضل في الغلاف', skipOffstage: false), findsOneWidget);
      expect(find.textContaining('GIF', skipOffstage: false), findsNothing);
    });

    testWidgets('says the ad is reviewed before it appears',
        (WidgetTester tester) async {
      // Load-bearing: without "reviewed", an author whose ad does not appear
      // republishes it four times. The intro deliberately no longer states a
      // price or a duration — both are policy, and printed policy outlives
      // every change to it — so the test pins their absence too.
      await pumpForm(tester);
      expect(find.textContaining('مراجعة'), findsWidgets);
      expect(find.textContaining('مجاني'), findsNothing);
    });

    testWidgets('says where the ad shows: between the listings of the three boards, alternating with the others, never the home page '
        '(the owner, 27 Nov 2026: the adverts leave the top of the home page; «2-appproved» for these words)',
        (WidgetTester tester) async {
      await pumpForm(tester);
      // The form is a long lazy list: each sentence is scrolled to, not looked for where it may not be built yet.
      for (final String said in <String>[
        'إعلانك يظهر بين العقارات والمشاريع والمنتجات، بالتناوب مع الإعلانات الأخرى',
        'تتم مراجعة كل إعلان قبل ظهوره.',
        'هكذا سيظهر إعلانك بين العقارات والمشاريع والمنتجات',
      ]) {
        expect(await scrollTo(tester, find.text(said)), findsOneWidget, reason: said);
      }
      expect(find.textContaining('الصفحة الرئيسية', skipOffstage: false), findsNothing);
    });

    testWidgets('offers both directions as visible options',
        (WidgetTester tester) async {
      await pumpForm(tester);
      expect(find.text('أقدم خدمة أو منتج'), findsOneWidget);
      expect(find.text('أبحث عن خدمة أو منتج'), findsOneWidget);
    });

    testWidgets('defaults the city to the author\'s own',
        (WidgetTester tester) async {
      // Right far more often than it is wrong, and it saves the commonest ad a
      // trip through a picker of every city in the Kingdom.
      await pumpForm(tester);
      expect(await scrollTo(tester, find.text('الرياض')), findsWidgets);
    });


    testWidgets('refuses an empty submission instead of publishing a blank ad',
        (WidgetTester tester) async {
      await pumpForm(tester);
      await tester.tap(await scrollTo(tester, find.text('إرسال للمراجعة')));
      await tester.pump();

      // The banner renders at the top of the form, which the scroll to the
      // button has just left behind — and a `ListView` does not keep offscreen
      // children alive, so it has to be scrolled back to rather than found
      // with `skipOffstage`.
      expect(await scrollTo(tester, find.textContaining('عنوانًا')),
          findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('opens on the existing ad when editing',
        (WidgetTester tester) async {
      await pumpForm(tester, existing: _ad(title: 'إعلان قديم'));
      expect(find.text('إعلان قديم'), findsOneWidget);

      final Finder button =
          await scrollTo(tester, find.text('إعادة الإرسال للمراجعة'));
      expect(button, findsOneWidget,
          reason: 'an edit goes back to review, and says so on the button');
    });

    testWidgets("the preview is the home card: the advertiser's own name and the price in riyals, «25 ريال», not «25» (pathwalk items 37 and 38)",
        (WidgetTester tester) async {
      await pumpForm(tester, existing: _ad(price: '25'));
      final Finder card = await scrollTo(tester, find.byType(SponsoredAdCard));
      expect(card, findsOneWidget);
      expect(find.descendant(of: card, matching: find.text('السعيد')), findsOneWidget, reason: 'the account\'s name, as the home card will say it');
      expect(find.descendant(of: card, matching: find.text('25 ريال')), findsOneWidget);
      expect(find.descendant(of: card, matching: find.text('25')), findsNothing);
    });

    testWidgets("the preview draws no picture of the author, as the published card draws none (pathwalk item 37: the preview says what the card will)",
        (WidgetTester tester) async {
      const String photo = 'https://files.example.invalid/the-authors-own-photo.webp';
      await pumpForm(tester, existing: _ad(price: '25'), imageUrl: photo);
      final Finder card = await scrollTo(tester, find.byType(SponsoredAdCard));
      expect(card, findsOneWidget);
      final List<String> urls = <String>[
        for (final Element e in find.descendant(of: card, matching: find.byType(RemoteImage)).evaluate()) (e.widget as RemoteImage).url,
      ];
      expect(urls, isNotEmpty, reason: 'the card draws its avatar, or the list below is empty for the wrong reason');
      expect(urls, everyElement(isEmpty), reason: 'no image url: not the author\'s photo, which the home card never draws');
    });

    testWidgets("an edit sent from the form carries no picture of the author either (the API reads none)", (WidgetTester tester) async {
      final String? session = userPhone;
      userPhone = '+966500000001';
      addTearDown(() => userPhone = session);
      final _Answering writes = _Answering(SponsoredAdStatus.pending);
      await pumpForm(tester, existing: _ad(), writes: writes, imageUrl: 'https://files.example.invalid/the-authors-own-photo.webp');
      await tester.tap(await scrollTo(tester, find.text('إعادة الإرسال للمراجعة')));
      await tester.pump();
      expect(writes.sent, hasLength(1), reason: 'the edit reached the store, or nothing below proves anything');
      expect(writes.sent.single.publisherImageUrl, isEmpty);
      await tester.pump(const Duration(seconds: 5)); // the toast, gone
    });

    // R22-P45-3: a save that fails says whose failure it was — the API's 503 as the API says it.
    for (final MapEntry<Object, String> arm in <Object, String>{
      const ApiException(503, 'unavailable'): 'الخدمة غير متاحة حاليًا، برجاء المحاولة لاحقا',
    }.entries) {
      testWidgets('an edit that fails with ${arm.key} says «${arm.value}»', (WidgetTester tester) async {
        // Signed in: the form refuses to send without a session.
        final String? session = userPhone;
        userPhone = '+966500000001';
        addTearDown(() => userPhone = session);
        final _Refusing writes = _Refusing(arm.key);
        await pumpForm(tester, existing: _ad(), writes: writes);
        await tester.tap(await scrollTo(tester, find.text('إعادة الإرسال للمراجعة')));
        await tester.pumpAndSettle();
        expect(writes.asked, 1, reason: 'the edit reached the store, or nothing below proves anything');
        expect(await scrollTo(tester, find.text(arm.value)), findsOneWidget);
      });
    }

    // R22-W13-1: an edit says what became of it. The store answers the status it left the announcement in — kept when the
    // save changed nothing (0347) — and the form says that, where it said «تم إرسال إعلانك للمراجعة» whatever the answer.
    for (final MapEntry<String, String> arm in <String, String>{
      'approved': 'لم يتغيّر شيء في الإعلان، فبقي كما كان',
      'rejected': 'لم يتغيّر شيء في الإعلان، فبقي كما كان',
      'pending': 'تم إرسال التعديل للمراجعة',
    }.entries) {
      testWidgets('an edit the store answers «${arm.key}» says «${arm.value}»', (WidgetTester tester) async {
        final String? session = userPhone;
        userPhone = '+966500000001';
        addTearDown(() => userPhone = session);
        final _Answering writes = _Answering(SponsoredAdStatus.values.byName(arm.key));
        await pumpForm(tester, existing: _ad(), writes: writes);
        await tester.tap(await scrollTo(tester, find.text('إعادة الإرسال للمراجعة')));
        await tester.pump();
        expect(writes.asked, 1, reason: 'the edit reached the store, or nothing below proves anything');
        expect(<int>[
          find.text(arm.value).evaluate().length,
          find.text('تم إرسال إعلانك للمراجعة').evaluate().length,
        ], <int>[1, 0]);
        await tester.pump(const Duration(seconds: 5)); // the toast, gone
      });
    }
  });
}

/// A store whose every edit is answered with [answer].
class _Answering implements SponsoredAdsWrites {
  _Answering(this.answer);

  final SponsoredAdStatus answer;
  int asked = 0;
  final List<SponsoredAd> sent = <SponsoredAd>[];

  @override
  Future<SponsoredAdStatus> updateContent(SponsoredAd ad) async {
    asked++;
    sent.add(ad);
    return answer;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// A store whose every edit fails with [failure].
class _Refusing implements SponsoredAdsWrites {
  _Refusing(this.failure);

  final Object failure;
  int asked = 0;

  @override
  Future<SponsoredAdStatus> updateContent(SponsoredAd ad) async {
    asked++;
    throw failure;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The new backend's writes, as the form asks them: an advert without a contact number shows none.
class _NewBackend implements SponsoredAdsWrites {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}
