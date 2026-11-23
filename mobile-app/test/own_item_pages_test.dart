// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// NOTHING AN OWNER CANNOT USE ON HIS OWN ITEM (pathwalk item 19, from the property page to its siblings; owner, 23 Nov 2026).
// The walk's owner was also a listed moderator, and his own property page offered «حفظ في المفضلة» and a red «إخفاء المحتوى»
// that would hide his own ad from himself. The goods listing's page had the same pair, and the sponsored advert's page the
// red one. On each: the viewer's own item, known by the row or by the server's word, draws neither; someone ELSE's item keeps
// both for a viewer, and the takedown for a listed moderator.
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
import 'package:real_state/ui/widgets/own_content_banner.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _viewer = '+966552160053', _stranger = '+966552160051';
const String _id = '01a0c1d2-0000-7000-8000-00000000aa01';

const Key _takedown = ValueKey<String>('moderator-takedown');

class _Chat implements ChatStore {
  @override
  bool canOpen(ChatParty other) => true;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The server's word, [serverSaysMine], on whether the advert is the viewer's: GET /me/<kind>/:id answering 200 or not.
class _Listings extends ListingsCubit {
  _Listings(this.serverSaysMine);
  final bool serverSaysMine;
  @override
  Future<bool> ownsOnServer(String id) async => serverSaysMine;
}

class _Sponsored extends SponsoredCubit {
  _Sponsored(this.serverSaysMine);
  final bool serverSaysMine;
  @override
  Future<bool> ownsOnServer(String id) async => serverSaysMine;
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
Future<void> _pump(WidgetTester tester, Widget page, {bool mine = false, bool moderator = true}) async {
  isGuestUser = false;
  userPhone = _viewer;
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
          BlocProvider<ListingsCubit>(create: (_) => _Listings(mine)..phone = _viewer),
          BlocProvider<SponsoredCubit>(create: (_) => _Sponsored(mine)..phone = _viewer),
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

  group('the sponsored advert\'s page', () {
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
}
