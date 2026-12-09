// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE PAGE OF A CLOSED PROPERTY, opened by its owner or by the person who took it (pathwalk F34 and items 25 and 26; the owner, 25 Nov
// 2026, first-hand: «the owner and the buyer can still open the advertise» and «it should show for the buyer and the owner and it should
// just open the chat»). What the page draws: the advert as «تم البيع» or «تم التأجير», no heart and no report on it; to the person who took it
// «مراسلة», which opens THEIR chat with the publisher through the advert (the server answers with the thread the deal was agreed in, never a
// new one); to the owner none, as on every advert of theirs; to anybody else, whom the server never lets open it, none. And the sentence
// said when an advert is gone for good keeps its tanween: «لم يعد هذا العنصر متاحًا».
import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart' show ApiException;
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/properties_owner.dart';
import 'package:real_state/data/api/properties_writes.dart';
import 'package:real_state/data/api/public_profile_api.dart';
import 'package:real_state/data/api/saved_remote.dart' show isApiId;
import 'package:real_state/data/models/ratings_summary_model.dart' show RatingsSummary;
import 'package:real_state/data/models/chat_message_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/properties/property_schema.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone, isGuestUser;
import 'package:real_state/ui/pages/chat_room_page.dart';
import 'package:real_state/ui/pages/property_page.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart' show ShownPageNudge;
import 'package:real_state/ui/widgets/moderation/moderation_menu.dart' show ModerationMenu;
import 'package:real_state/ui/widgets/profile/profile_rating_card.dart' show kRatingCardNone;
import 'package:real_state/ui/widgets/properties/property_card.dart' show ClosedAdPill, closedAdWord;
import 'package:real_state/ui/widgets/properties/save_property_button.dart' show SavePropertyButton;
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552170078';
const String _ad = '01a1cfd3-2f24-73e0-aa5c-e3ba08f3c001';
const String _thread = '01a1cfd3-2f24-73e0-aa5c-e3ba08f3c316';
const String _publisher = '01a1cfd3-2f24-73e0-aa5c-e3ba08f3c999';
final String _future = DateTime.now().add(const Duration(days: 30)).toString();

Property _closed({
  bool takenByYou = false,
  PropertyOfferType offer = PropertyOfferType.sale,
  PropertyDealStatus deal = PropertyDealStatus.closed,
  String ownerPhone = '',
}) =>
    Property(
      id: _ad, title: 'شقة للبيع في حي النرجس', ownerPhone: ownerPhone, ownerName: 'السعيد', date: _future, propertyType: 'apartment',
      dealStatus: deal, status: PropertyStatus.approved, offerType: offer, expiresAt: _future, adLicenseNumber: '7200012345',
      adLicenseExpiry: '2999-01-01', adLicenceChecked: true, takenByYou: takenByYou, servedLive: false, priceNegotiable: true,
      // What the detail serves with no ratings read: zeros, which the page must not draw as «لا تقييمات» on a closed advert.
      ownerRatings: RatingsSummary.empty,
    );

/// The publisher's profile door: records what it was asked, answers nothing.
class _Profiles implements PublicProfileStore {
  final List<String> loads = <String>[];

  @override
  Future<PublicProfile?> load(ProfileDoor door, String key) async {
    loads.add('${door.segment} $key');
    return null;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Writes implements PropertiesWrites {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Owner implements PropertiesOwnerReads {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The cubit the page reads: no similar ads, no advert read whole again, and the server's word on whether the advert is the viewer's.
class _Properties extends PropertiesCubit {
  _Properties({this.isMine = false}) : super(propertiesWrites: _Writes(), propertiesOwner: _Owner());
  final bool isMine;

  /// What the public read answers from now on: the advert, or nothing; and whether that nothing is the server's 404 ([heardGone]).
  Property? whole;
  bool gone = false;
  int reads = 0;
  @override
  Future<List<Property>> loadSimilar(Property property) async => const <Property>[];
  @override
  Future<Property?> loadById(String id) async {
    reads++;
    return whole;
  }

  @override
  bool heardGone(String id) => whole == null && gone;
  @override
  Future<Property?> mineDetail(String id) async => null;
  @override
  Future<bool> ownsOnServer(String id) async => isMine;
}

/// A chat store that opens the conversation the deal was agreed in, as the server's find-only door does, and records how it was asked.
class _Chat implements ChatStore {
  final List<ChatParty> asked = <ChatParty>[];
  final StreamController<List<ChatMessageModel>> live = StreamController<List<ChatMessageModel>>.broadcast();

  /// A store that opens no room for an advert it does not know: the 404 of every other miss.
  bool refuse = false;

  @override
  bool canOpen(ChatParty other) => isApiId(other.accountId) || isApiId(other.propertyId);

  @override
  Future<ChatOpened> open({
    required String myPhone,
    required String myName,
    required ChatParty other,
    String projectSummary = '',
    String requestId = '',
  }) async {
    asked.add(other);
    if (refuse) throw const ApiException(404, 'not_found');
    return const ChatOpened(chatId: _thread, otherKey: _publisher);
  }

  @override
  Stream<List<ChatMessageModel>> watchRecentMessages(String chatId, {required String myPhone}) => live.stream;
  @override
  Future<void> markRead({required String chatId, required String myPhone}) async {}
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Future<_Chat> _open(WidgetTester tester, Property ad,
    {bool mine = false, double width = 400, double textScale = 1, PublicProfileStore? profiles, _Properties? cubit}) async {
  userPhone = _me;
  isGuestUser = false;
  final _Properties properties = cubit ?? _Properties(isMine: mine);
  final UsersCubit users = UsersCubit();
  final _Chat store = _Chat();
  final ChatCubit chat = ChatCubit(store: store);
  properties.bind(_me);
  addTearDown(properties.close);
  addTearDown(users.close);
  addTearDown(chat.close);
  addTearDown(store.live.close);
  tester.view.physicalSize = Size(width * 3, 2400);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      builder: (BuildContext context, Widget? child) => MediaQuery(
        data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(textScale)),
        child: child!,
      ),
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: MultiBlocProvider(
          providers: <BlocProvider<dynamic>>[
            BlocProvider<PropertiesCubit>.value(value: properties),
            BlocProvider<UsersCubit>.value(value: users),
            BlocProvider<ChatCubit>.value(value: chat),
          ],
          child: PropertyPage(property: ad, profiles: profiles),
        ),
      ),
    ),
  ));
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
  return store;
}

final Finder _pill = find.byKey(const ValueKey<String>('propertyClosedPill'));
final Finder _message = find.text('مراسلة');

void main() {
  setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));

  // A met «مطلوب» post says «تمت تلبية الطلب» since 0570 (closed only by the yes of the person who met it, as goods' wanted post).
  test('the closed word is the offer\'s own verb: a sale, a rental, a met wanted post, and a neutral one for the rest', () {
    expect(<String>[
      closedAdWord(PropertyOfferGroup.sale), closedAdWord(PropertyOfferGroup.rent),
      closedAdWord(PropertyOfferGroup.wanted), closedAdWord(PropertyOfferGroup.other), closedAdWord(null),
    ], <String>['تم البيع', 'تم التأجير', 'تمت تلبية الطلب', 'تمت الصفقة', 'تمت الصفقة']);
  });

  group('the person who TOOK it (the server says so: takenByYou)', () {
    testWidgets('sees the advert as «تم البيع» with no heart and no report, and «مراسلة»', (WidgetTester tester) async {
      await _open(tester, _closed(takenByYou: true));
      expect(find.text('شقة للبيع في حي النرجس'), findsOneWidget, reason: 'CONTROL: the advert is drawn');
      expect(_pill, findsOneWidget);
      expect(tester.widget<ClosedAdPill>(_pill).property.id, _ad);
      expect(find.descendant(of: _pill, matching: find.text('تم البيع')), findsOneWidget);
      expect(find.byType(SavePropertyButton), findsNothing, reason: 'nobody shortlists an advert that is no longer offered');
      expect(find.byType(ModerationMenu), findsNothing, reason: 'nobody reports an advert that is no longer offered');
      expect(find.byTooltip('مشاركة'), findsNothing, reason: 'its link answers everybody else 404');
      expect(find.text('قابل للتفاوض'), findsNothing, reason: 'nothing is negotiated on what is sold');
      expect(_message, findsOneWidget, reason: 'the buyer\'s way back to the publisher');
    });

    testWidgets('a rental reads «تم التأجير»', (WidgetTester tester) async {
      await _open(tester, _closed(takenByYou: true, offer: PropertyOfferType.monthlyRent));
      expect(find.descendant(of: _pill, matching: find.text('تم التأجير')), findsOneWidget);
    });

    testWidgets('«مراسلة» asks the server by THIS advert, and opens the conversation it answers: the room of the deal\'s chat', (WidgetTester tester) async {
      final _Chat store = await _open(tester, _closed(takenByYou: true));
      await tester.tap(_message);
      for (int i = 0; i < 6; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      expect(store.asked.length, 1, reason: 'one request, never one per tap');
      expect(store.asked.single.propertyId, _ad, reason: 'by the advert: the server finds the publisher and the thread');
      expect(store.asked.single.accountId, '', reason: 'never by an account the page does not hold');
      expect(find.byType(ChatRoomPage), findsOneWidget, reason: 'the chat opened');
      expect(tester.widget<ChatRoomPage>(find.byType(ChatRoomPage)).chatId, _thread, reason: 'THE deal\'s thread, as the server answered it');
    });

    testWidgets('a refusal (the server finds no thread) opens no room and says so', (WidgetTester tester) async {
      final _Chat store = await _open(tester, _closed(takenByYou: true));
      store.refuse = true;
      await tester.tap(_message);
      for (int i = 0; i < 6; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      expect(find.byType(ChatRoomPage), findsNothing);
      expect(find.byType(PropertyPage), findsOneWidget, reason: 'the page stays');
      expect(find.text(ChatCubit.openFailure(const ApiException(404, 'not_found'))), findsOneWidget, reason: 'and says why, in the app\'s own words');
      await tester.pump(const Duration(seconds: 6)); // the toast leaves
    });
  });

  // The owner, walking «محل للإيجار السنوي في حي السداد» on 25 Nov 2026: the taker read «تم التأجير» and the OWNER read «تم البيع / التأجير» on the
  // same page, two label paths for one fact. Every viewer reads the offer's own verb now, by whichever door they hold the advert.
  group('the closed word is the offer\'s own verb for EVERY viewer of the advert: the owner as well as the taker', () {
    const List<String> words = <String>['تم البيع', 'تم التأجير', 'تمت تلبية الطلب', 'تمت الصفقة', 'تم البيع / التأجير'];
    List<int> found() => <int>[for (final String w in words) find.text(w).evaluate().length];

    for (final (String offerName, PropertyOfferType offer, String word) in <(String, PropertyOfferType, String)>[
      ('a sale', PropertyOfferType.sale, 'تم البيع'),
      ('an annual rent', PropertyOfferType.yearlyRent, 'تم التأجير'),
      ('a monthly rent', PropertyOfferType.monthlyRent, 'تم التأجير'),
      ('a wanted post', PropertyOfferType.wantedBuy, 'تمت تلبية الطلب'),
      ('a partnership', PropertyOfferType.partnership, 'تمت الصفقة'),
    ]) {
      for (final (String who, bool mine, bool taker, String ownerPhone) in <(String, bool, bool, String)>[
        ('the taker', false, true, ''),
        ('the owner, who holds the row (it names them)', false, false, _me),
        ('the owner, whom the server names', true, false, ''),
        ('a moderator or anybody the server let open it', false, false, ''),
      ]) {
        testWidgets('$offerName, read by $who: «$word», and no other', (WidgetTester tester) async {
          await _open(tester, _closed(offer: offer, takenByYou: taker, ownerPhone: ownerPhone), mine: mine);
          expect(find.text('شقة للبيع في حي النرجس'), findsOneWidget, reason: 'CONTROL: the advert is drawn');
          expect(found(), <int>[for (final String w in words) w == word ? 1 : 0]);
        });
      }
    }
  });

  group('NOBODY ELSE is offered «مراسلة» on a closed advert', () {
    testWidgets('the owner (the server says it is theirs): the pill, no «مراسلة», no heart, no report', (WidgetTester tester) async {
      await _open(tester, _closed(), mine: true);
      expect(_pill, findsOneWidget);
      expect(_message, findsNothing, reason: 'the owner has no chat with themselves');
      expect(find.byType(SavePropertyButton), findsNothing);
    });

    testWidgets('a reader the server did not name as the taker (a moderator who opened it): the pill and no «مراسلة»', (WidgetTester tester) async {
      await _open(tester, _closed());
      expect(_pill, findsOneWidget);
      expect(_message, findsNothing, reason: 'without takenByYou the advert names no door to the publisher');
    });
  });

  group('the publisher\'s row on a closed advert', () {
    final Finder row = find.byKey(const ValueKey<String>('propertyPublisherProfile'));
    final Finder stars = find.byKey(const ValueKey<String>('propertyPublisherStars'));

    testWidgets('names the publisher, and offers no stars, no tap and no profile read: the profile door answers a live advert only', (WidgetTester tester) async {
      final _Profiles profiles = _Profiles();
      await _open(tester, _closed(takenByYou: true), profiles: profiles);
      expect(find.descendant(of: row, matching: find.textContaining('السعيد')), findsOneWidget, reason: 'the page names its publisher, as the chat does');
      expect(stars, findsNothing, reason: 'zeros would read «لا تقييمات» over a publisher who has ratings');
      expect(find.text(kRatingCardNone), findsNothing);
      expect(tester.widget<InkWell>(row).onTap, isNull, reason: 'a tap that could only say «not available»');
      expect(profiles.loads, isEmpty, reason: 'a read the door would refuse');
    });

    testWidgets('CONTROL: the same advert live keeps its stars, its tap and its profile read', (WidgetTester tester) async {
      final _Profiles profiles = _Profiles();
      await _open(
          tester,
          Property(
            id: _ad, title: 'شقة حية', ownerPhone: '', ownerName: 'السعيد', date: _future, propertyType: 'apartment',
            dealStatus: PropertyDealStatus.available, status: PropertyStatus.approved, expiresAt: _future, adLicenseNumber: '7200012345',
            adLicenseExpiry: '2999-01-01', servedLive: true, ownerRatings: RatingsSummary.empty,
          ),
          profiles: profiles);
      expect(stars, findsOneWidget);
      expect(tester.widget<InkWell>(row).onTap, isNotNull);
      expect(profiles.loads, <String>['by-property $_ad']);
    });
  });

  group('a LIVE advert is as it was', () {
    testWidgets('no closed pill, the heart and «مراسلة» stay', (WidgetTester tester) async {
      await _open(
          tester,
          Property(
            id: _ad, title: 'شقة حية', ownerPhone: '', ownerName: 'السعيد', date: _future, propertyType: 'apartment',
            dealStatus: PropertyDealStatus.available, status: PropertyStatus.approved, expiresAt: _future, adLicenseNumber: '7200012345',
            adLicenseExpiry: '2999-01-01', servedLive: true, priceNegotiable: true,
          ));
      expect(_pill, findsNothing);
      expect(find.byTooltip('مشاركة'), findsOneWidget, reason: 'CONTROL: a live advert is shared');
      expect(find.text('قابل للتفاوض'), findsOneWidget, reason: 'CONTROL: and negotiable');
      expect(find.byType(SavePropertyButton), findsOneWidget);
      expect(find.byType(ModerationMenu), findsOneWidget, reason: 'CONTROL: the report menu is there on a live advert');
      expect(_message, findsOneWidget);
    });
  });

  // pathwalk, 9 Dec 2026 (goods' note): a stranger's page drawn LIVE whose advert closed with someone else, was withdrawn or was taken
  // down while it was open kept «مراسلة», a tap the server could only refuse. Now the server's 404 puts the line in its place; a read that
  // FAILED keeps what is drawn, as it always did.
  group('a LIVE advert the server since answers «no such advert» for this viewer', () {
    Property live() => Property(
          id: _ad, title: 'شقة حية', ownerPhone: '', ownerName: 'السعيد', date: _future, propertyType: 'apartment',
          dealStatus: PropertyDealStatus.available, status: PropertyStatus.approved, expiresAt: _future, adLicenseNumber: '7200012345',
          adLicenseExpiry: '2999-01-01', servedLive: true,
        );
    final Finder goneBar = find.byKey(const ValueKey<String>('propertyGoneBar'));

    Future<void> readAgain(WidgetTester tester) async {
      ShownPageNudge.pushHeard();
      for (int i = 0; i < 6; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
    }

    testWidgets('read again (a push, a return to the page): the 404 takes «مراسلة» away and says «لم يعد هذا الإعلان متاحًا»',
        (WidgetTester tester) async {
      final _Properties cubit = _Properties();
      await _open(tester, live(), cubit: cubit);
      expect(_message, findsOneWidget, reason: 'CONTROL: offered while the advert is live');
      cubit.gone = true;
      final int before = cubit.reads;
      await readAgain(tester);
      expect(cubit.reads, before + 1, reason: 'CONTROL: the page did read again');
      expect(_message, findsNothing);
      expect(find.descendant(of: goneBar, matching: find.text(kPropertyGoneLine)), findsOneWidget);
      expect(kPropertyGoneLine, 'لم يعد هذا الإعلان متاحًا');
    });

    testWidgets('a read that FAILED is not a closed advert: «مراسلة» stays', (WidgetTester tester) async {
      final _Properties cubit = _Properties();
      await _open(tester, live(), cubit: cubit);
      final int before = cubit.reads;
      await readAgain(tester);
      expect(cubit.reads, before + 1, reason: 'CONTROL: the page did read again');
      expect(_message, findsOneWidget);
      expect(goneBar, findsNothing);
    });

    testWidgets('a later read that finds the advert again (reopened) brings «مراسلة» back', (WidgetTester tester) async {
      final _Properties cubit = _Properties();
      await _open(tester, live(), cubit: cubit);
      cubit.gone = true;
      await readAgain(tester);
      expect(goneBar, findsOneWidget, reason: 'CONTROL: gone first');
      cubit.whole = live();
      await readAgain(tester);
      expect(goneBar, findsNothing);
      expect(_message, findsOneWidget);
    });

    testWidgets('the same 404 on an advert NOT drawn live changes nothing: the taker\'s closed advert keeps its «مراسلة»',
        (WidgetTester tester) async {
      final _Properties cubit = _Properties()..gone = true;
      await _open(tester, _closed(takenByYou: true), cubit: cubit);
      await readAgain(tester);
      expect(_message, findsOneWidget);
      expect(goneBar, findsNothing);
    });

    testWidgets('a tap the server answers 404 opens no room, says the line, and the bar stops offering the tap', (WidgetTester tester) async {
      final _Chat store = await _open(tester, live());
      store.refuse = true;
      await tester.tap(_message);
      for (int i = 0; i < 6; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      expect(store.asked.length, 1);
      expect(find.byType(ChatRoomPage), findsNothing);
      expect(_message, findsNothing);
      expect(find.descendant(of: goneBar, matching: find.text(kPropertyGoneLine)), findsOneWidget);
      expect(find.text(kPropertyGoneLine), findsNWidgets(2), reason: 'the bar and the toast');
      await tester.pump(const Duration(seconds: 6)); // the toast leaves
    });
  });

  test('the sentence for an advert that is gone keeps its tanween wherever the app says it: «لم يعد هذا العنصر متاحًا»', () {
    const String right = 'لم يعد هذا العنصر متاحًا';
    const String wrong = 'لم يعد هذا العنصر متاحا';
    final List<String> where = <String>[];
    for (final FileSystemEntity f in Directory('lib').listSync(recursive: true)) {
      if (f is! File || !f.path.endsWith('.dart')) continue;
      final String text = f.readAsStringSync();
      if (text.contains(wrong)) where.add(f.path);
    }
    expect(where, isEmpty, reason: 'the old spelling is still said in: $where');
    expect(File('lib/ui/pages/chat_room_page.dart').readAsStringSync(), contains("const String gone = '$right';"),
        reason: 'CONTROL: the chat\'s «بخصوص العقار» link says the corrected sentence');
    expect(File('lib/ui/pages/notifications_page.dart').readAsStringSync(), contains("const String notificationGoneMessage = '$right';"),
        reason: 'CONTROL: so does a tap on a notice whose item is gone');
  });
}
