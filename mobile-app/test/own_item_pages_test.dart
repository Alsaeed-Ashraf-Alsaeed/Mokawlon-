// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// NOTHING AN OWNER CANNOT USE ON HIS OWN ITEM (pathwalk item 19, from the property page to its siblings; owner, 23 Nov 2026).
// The walk's owner was also a listed moderator, and his own property page offered «حفظ في المفضلة» and a red «إخفاء المحتوى»
// that would hide his own ad from himself. The goods listing's page had the same pair, and the sponsored advert's page the
// red one. On each: the viewer's own item, known by the row or by the server's word, draws neither; someone ELSE's item keeps
// both for a viewer, and the takedown for a listed moderator.
import 'dart:async' show Completer;

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data.dart' show ModeratorSession;
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/data/models/sponsored_ad_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/listing_page.dart';
import 'package:real_state/ui/pages/sponsored_ad_page.dart';
import 'package:real_state/ui/widgets/marketplace/save_listing_button.dart';
import 'package:real_state/ui/widgets/moderation/moderation_menu.dart';
import 'package:real_state/ui/widgets/own_content_banner.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart' show ShownPageNudge;
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _viewer = '+966552160053', _stranger = '+966552160051';
const String _id = '01a0c1d2-0000-7000-8000-00000000aa01';

const Key _takedown = ValueKey<String>('moderator-takedown');

/// What a stranger's advert offers a viewer beyond the heart: the report menu and «مراسلة»; none on one's own. The report menu waits
/// for the server's answer; «مراسلة» does not (a buyer's main action: drawn at once, hidden when the server says «yours»).
final Finder _report = find.byType(ModerationMenu);
final Finder _contact = find.text('مراسلة');

/// The hold on a page that does not yet know whose the advert is, past its [kOwnHoldFor] (3 s) with the server silent.
Future<void> _past(WidgetTester tester, Duration d) async {
  await tester.pump(d);
  await tester.pump();
}

class _Chat implements ChatStore {
  @override
  bool canOpen(ChatParty other) => true;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The server's word on whether the advert is the viewer's: GET /me/<kind>/:id answering 200 or not — at once ([serverSaysMine]), or
/// when [ownsGate] completes. For a listing, too, what the owner's door ([mineAnswer]) and the public one ([publicAnswer]) read
/// again say.
class _Listings extends ListingsCubit {
  _Listings(this.serverSaysMine, {this.ownsGate, this.mineAnswer, this.publicAnswer});
  final bool serverSaysMine;
  final Completer<bool>? ownsGate;
  final Listing? mineAnswer;
  final Listing? publicAnswer;
  @override
  Future<bool> ownsOnServer(String id) async => ownsGate == null ? serverSaysMine : await ownsGate!.future;
  @override
  Future<Listing?> mineDetailOrThrow(String id) async {
    _listingReads.add('mine');
    return mineAnswer;
  }

  @override
  Future<Listing?> loadByIdOrThrow(String id) async {
    _listingReads.add('public');
    return publicAnswer;
  }
}

/// Which door each read of a listing went to, in order.
final List<String> _listingReads = <String>[];

class _Sponsored extends SponsoredCubit {
  _Sponsored(this.serverSaysMine, {this.ownsGate});
  final bool serverSaysMine;
  final Completer<bool>? ownsGate;
  @override
  Future<bool> ownsOnServer(String id) async => ownsGate == null ? serverSaysMine : await ownsGate!.future;
}

Listing _listing({String owner = ''}) => Listing.fromJson(<String, dynamic>{
      'ownerPhone': owner, 'ownerName': 'مورد', 'contactPhone': _stranger, 'title': 'حديد تسليح للبيع', 'description': 'وصف',
      'category': 'cement', 'offerType': 'sale', 'condition': 'new', 'city': 'الرياض', 'images': <String>[], 'price': 100,
      'quantity': 5, 'date': '2026-09-01 10:00:00.000000', 'expiresAt': '', 'status': 'approved', 'isActive': true,
    }, id: _id);

SponsoredAd _ad({String owner = ''}) => SponsoredAd(
      id: _id, title: 'مؤسسة الإنشاءات', details: 'خدمات صيانة', publisherPhone: owner, publisherName: '',
      date: '2026-10-01T10:00:00.000Z', contactPhone: _stranger, status: SponsoredAdStatus.approved,
      expiresAt: '2099-01-01T00:00:00.000Z');

/// The page, signed in as [_viewer], a listed moderator (or not), the server saying [mine].
Future<void> _pump(WidgetTester tester, Widget page,
    {bool mine = false, bool moderator = true, Completer<bool>? ownsGate, Listing? mineAnswer, Listing? publicAnswer}) async {
  isGuestUser = false;
  userPhone = _viewer;
  _listingReads.clear();
  if (moderator) ModeratorSession.instance.standing(listed: true, elevated: false);
  final ChatCubit chat = ChatCubit(store: _Chat());
  final UsersCubit users = UsersCubit();
  addTearDown(chat.close);
  addTearDown(users.close);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: MultiBlocProvider(
        providers: <BlocProvider<dynamic>>[
          BlocProvider<NotificationsCubit>(create: (_) => NotificationsCubit()),
          BlocProvider<UsersCubit>.value(value: users),
          BlocProvider<PropertiesCubit>(create: (_) => PropertiesCubit()..phone = _viewer),
          BlocProvider<ListingsCubit>(
              create: (_) => _Listings(mine, ownsGate: ownsGate, mineAnswer: mineAnswer, publicAnswer: publicAnswer)..phone = _viewer),
          BlocProvider<SponsoredCubit>(create: (_) => _Sponsored(mine, ownsGate: ownsGate)..phone = _viewer),
          BlocProvider<ChatCubit>.value(value: chat),
        ],
        child: Directionality(textDirection: TextDirection.rtl, child: page),
      ),
    ),
  ));
  for (int i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// The page, signed in as [_viewer], with ONE frame pumped: the first, before anything the server says could have arrived.
Future<void> _pumpFirstFrame(WidgetTester tester, Widget page, {Completer<bool>? ownsGate}) async {
  await tester.pumpWidget(const SizedBox.shrink());
  isGuestUser = false;
  userPhone = _viewer;
  _listingReads.clear();
  ModeratorSession.instance.standing(listed: true, elevated: false);
  final ChatCubit chat = ChatCubit(store: _Chat());
  final UsersCubit users = UsersCubit();
  addTearDown(chat.close);
  addTearDown(users.close);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: MultiBlocProvider(
        providers: <BlocProvider<dynamic>>[
          BlocProvider<NotificationsCubit>(create: (_) => NotificationsCubit()),
          BlocProvider<UsersCubit>.value(value: users),
          BlocProvider<PropertiesCubit>(create: (_) => PropertiesCubit()..phone = _viewer),
          BlocProvider<ListingsCubit>(create: (_) => _Listings(false, ownsGate: ownsGate)..phone = _viewer),
          BlocProvider<SponsoredCubit>(create: (_) => _Sponsored(false, ownsGate: ownsGate)..phone = _viewer),
          BlocProvider<ChatCubit>.value(value: chat),
        ],
        child: Directionality(textDirection: TextDirection.rtl, child: page),
      ),
    ),
  ));
}

void main() {
  late bool wasGuest;
  late String? wasPhone;
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    wasGuest = isGuestUser;
    wasPhone = userPhone;
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
    ModeratorSession.instance.forget();
  });

  group('the goods listing\'s page', () {
    testWidgets('CONTROL: someone else\'s listing has the heart, and a listed moderator has «إخفاء المحتوى»', (WidgetTester tester) async {
      await _pump(tester, ListingPage(listing: _listing(owner: _stranger)));
      expect(find.byType(SaveListingButton), findsOneWidget);
      expect(find.byKey(_takedown), findsOneWidget);
      expect(find.byType(OwnContentBanner), findsNothing);
    });

    testWidgets('CONTROL: a viewer who is no moderator has the heart and no takedown', (WidgetTester tester) async {
      await _pump(tester, ListingPage(listing: _listing(owner: _stranger)), moderator: false);
      expect(find.byType(SaveListingButton), findsOneWidget);
      expect(find.byKey(_takedown), findsNothing);
    });

    testWidgets('one\'s OWN listing, by the row: no heart and no «إخفاء المحتوى», though he is a listed moderator',
        (WidgetTester tester) async {
      await _pump(tester, ListingPage(listing: _listing(owner: _viewer)));
      expect(find.byType(OwnContentBanner), findsOneWidget, reason: 'it is read as his own');
      expect(find.byType(SaveListingButton), findsNothing);
      expect(find.byKey(_takedown), findsNothing);
      expect(find.byTooltip('مشاركة'), findsOneWidget, reason: 'sharing stays: his own item can be shared');
    });

    testWidgets('one\'s OWN listing, by the server\'s word (the row names no owner): no heart and no «إخفاء المحتوى»',
        (WidgetTester tester) async {
      await _pump(tester, ListingPage(listing: _listing()), mine: true);
      expect(find.byType(OwnContentBanner), findsOneWidget);
      expect(find.byType(SaveListingButton), findsNothing);
      expect(find.byKey(_takedown), findsNothing);
    });
  });

  group('the goods listing\'s page: ownership survives a read again, and waits for the server where the row cannot say', () {
    testWidgets('an own listing read again after a push, the owner\'s door failing and the public one answering with no owner on it: '
        'still his — banner, no heart, no takedown, no «مراسلة»', (WidgetTester tester) async {
      await _pump(tester, ListingPage(listing: _listing(owner: _viewer)), mine: true, publicAnswer: _listing());
      expect(find.byType(OwnContentBanner), findsOneWidget);
      ShownPageNudge.pushHeard();
      for (int i = 0; i < 6; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      expect(_listingReads, <String>['mine', 'public'], reason: 'the push was heard: the owner\'s door failed, the public one answered');
      expect(find.byType(OwnContentBanner), findsOneWidget, reason: 'the public read names no owner; the page must stay his');
      expect(find.byType(SaveListingButton), findsNothing);
      expect(find.byKey(_takedown), findsNothing);
      expect(find.text('مراسلة'), findsNothing);
    });

    testWidgets('CONTROL: the same read again on someone else\'s listing changes nothing about whose it is', (WidgetTester tester) async {
      await _pump(tester, ListingPage(listing: _listing(owner: _stranger)), publicAnswer: _listing(owner: _stranger));
      ShownPageNudge.pushHeard();
      for (int i = 0; i < 6; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      expect(find.byType(OwnContentBanner), findsNothing);
      expect(find.byType(SaveListingButton), findsOneWidget);
    });

    testWidgets('a listing opened from the board (the row names no owner): no heart and no takedown until the server answers; «no» '
        'draws both, «yes» draws neither', (WidgetTester tester) async {
      final Completer<bool> gate = Completer<bool>();
      await _pump(tester, ListingPage(listing: _listing()), ownsGate: gate);
      expect(find.byType(SaveListingButton), findsNothing, reason: 'not known yet whose it is');
      expect(find.byKey(_takedown), findsNothing);
      gate.complete(false);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.byType(SaveListingButton), findsOneWidget);
      expect(find.byKey(_takedown), findsOneWidget);
    });

    testWidgets('…and the server\'s «yes» keeps both away', (WidgetTester tester) async {
      final Completer<bool> gate = Completer<bool>();
      await _pump(tester, ListingPage(listing: _listing()), ownsGate: gate);
      gate.complete(true);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.byType(SaveListingButton), findsNothing);
      expect(find.byKey(_takedown), findsNothing);
      expect(find.byType(OwnContentBanner), findsOneWidget);
    });
  });

  group('the sponsored advert\'s page', () {
    testWidgets('an advert opened with no publisher on its row: no «إخفاء المحتوى» until the server answers; «no» draws it for a listed '
        'moderator, «yes» does not', (WidgetTester tester) async {
      final Completer<bool> gate = Completer<bool>();
      await _pump(tester, SponsoredAdPage(ad: _ad()), ownsGate: gate);
      expect(find.byKey(_takedown), findsNothing, reason: 'not known yet whose it is');
      gate.complete(false);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.byKey(_takedown), findsOneWidget);
    });

    testWidgets('…and the server\'s «yes» keeps it away', (WidgetTester tester) async {
      final Completer<bool> gate = Completer<bool>();
      await _pump(tester, SponsoredAdPage(ad: _ad()), ownsGate: gate);
      gate.complete(true);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.byKey(_takedown), findsNothing);
    });

    testWidgets('CONTROL: someone else\'s advert has «إخفاء المحتوى» for a listed moderator, and no «حذف»', (WidgetTester tester) async {
      await _pump(tester, SponsoredAdPage(ad: _ad(owner: _stranger)));
      expect(find.byKey(_takedown), findsOneWidget);
      expect(find.byTooltip('حذف'), findsNothing);
      expect(find.byType(OwnContentBanner), findsNothing);
    });

    testWidgets('CONTROL: a viewer who is no moderator has no takedown on it', (WidgetTester tester) async {
      await _pump(tester, SponsoredAdPage(ad: _ad(owner: _stranger)), moderator: false);
      expect(find.byKey(_takedown), findsNothing);
    });

    testWidgets('one\'s OWN advert, by the row: no «إخفاء المحتوى» though he is a listed moderator; his own «حذف» stays',
        (WidgetTester tester) async {
      await _pump(tester, SponsoredAdPage(ad: _ad(owner: _viewer)));
      expect(find.byType(OwnContentBanner), findsOneWidget);
      expect(find.byKey(_takedown), findsNothing);
      expect(find.byTooltip('حذف'), findsOneWidget, reason: 'what an owner can use on his own advert stays');
    });

    testWidgets('one\'s OWN advert, by the server\'s word (the advert names no publisher): no «إخفاء المحتوى»', (WidgetTester tester) async {
      await _pump(tester, SponsoredAdPage(ad: _ad()), mine: true);
      expect(find.byType(OwnContentBanner), findsOneWidget);
      expect(find.byKey(_takedown), findsNothing);
    });
  });
  group('the hold ends by itself when the server is silent (a dead or hanging network), and a late «yours» hides it all again', () {
    for (final (String what, Widget Function() page, Finder heart) in <(String, Widget Function(), Finder)>[
      ('the goods listing\'s page', () => ListingPage(listing: _listing()), find.byType(SaveListingButton)),
      ('the sponsored advert\'s page', () => SponsoredAdPage(ad: _ad()), find.byKey(_takedown)),
    ]) {
      testWidgets('$what: held back at 2 s of silence; drawn as for a stranger\'s at 4 s; «yours» later takes them away',
          (WidgetTester tester) async {
        final Completer<bool> gate = Completer<bool>();
        await _pump(tester, page(), ownsGate: gate);
        await _past(tester, const Duration(seconds: 2));
        expect(heart, findsNothing, reason: 'still inside the hold');
        expect(find.byKey(_takedown), findsNothing);
        expect(_report, findsNothing, reason: 'the report menu waits too');
        expect(_contact, findsOneWidget, reason: '«مراسلة» does not: a buyer\'s main action is drawn at once');
        await _past(tester, const Duration(seconds: 2));
        expect(heart, findsOneWidget, reason: 'the hold is over: a stranger\'s advert');
        expect(find.byKey(_takedown), findsOneWidget);
        expect(_report, findsOneWidget);
        expect(_contact, findsOneWidget);
        gate.complete(true);
        await _past(tester, const Duration(milliseconds: 200));
        expect(heart, findsNothing, reason: 'the server later says it is his');
        expect(find.byKey(_takedown), findsNothing);
        expect(_contact, findsNothing, reason: '«yours» hides «مراسلة» again');
        expect(find.byType(OwnContentBanner), findsOneWidget);
      });

      testWidgets('$what: «مراسلة» is drawn on the FIRST frame of a stranger\'s advert, before the server has said anything; the report '
          'menu waits for «no»; «yes» takes «مراسلة» away', (WidgetTester tester) async {
        isGuestUser = false;
        final Completer<bool> no = Completer<bool>();
        await _pumpFirstFrame(tester, page(), ownsGate: no);
        expect(_contact, findsOneWidget, reason: 'the first frame, with the server silent');
        expect(_report, findsNothing, reason: 'the report menu is still held');
        no.complete(false);
        await _past(tester, const Duration(milliseconds: 200));
        expect(_report, findsOneWidget);
        expect(_contact, findsOneWidget);

        final Completer<bool> yes = Completer<bool>();
        await _pumpFirstFrame(tester, page(), ownsGate: yes);
        expect(_contact, findsOneWidget);
        yes.complete(true);
        await _past(tester, const Duration(milliseconds: 200));
        expect(_contact, findsNothing);
        expect(_report, findsNothing);
      });
    }
  });
}
