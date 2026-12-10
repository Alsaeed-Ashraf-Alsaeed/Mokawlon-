// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE CHAT CARD (the owner, 13 Nov 2026, first-hand: «all these details should appear in the chats page in the cards» ~17:42; «3-no
// photos neede the card is compact but has more detaisl» ~18:10; «good the compact looks good» ~18:13; the people tab ~18:38), cut
// down on 14 Nov 2026 (first-hand: «the cards holds all the details about the listing , the name and the proce in hte middle of the
// same row and the status are engoht»). The conversation first, then a listing's ONE row (kind and title, the price in the middle,
// never cut, the status at the end) and nothing else about it, or a person's line, a sponsored ad's one line, or a loaded chat's
// old label. Each field per kind, present and absent; the board's own words; the widest values; RTL; the unread emphasis; gone; and
// never a status on a people card.
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/models/chat_about_model.dart';
import 'package:real_state/data/models/chat_thread_model.dart';
import 'package:real_state/data/properties/property_schema.dart' show PropertyOfferType;
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/ui/widgets/chat/chat_card.dart';
import 'package:real_state/ui/widgets/sponsored/sponsored_card.dart' show SponsoredPalette;

const String _me = 'me', _other = 'acct-a';

ChatThreadModel _t(String id,
        {String kind = '',
        String name = 'سلطان المطيري',
        String summary = '',
        String closedAs = '',
        ChatAbout? about,
        ChatPerson? person,
        int unread = 0,
        bool gone = false,
        String picture = ''}) =>
    ChatThreadModel(
      id: id,
      participants: const <String>[_me, _other],
      participantNames: <String, String>{_other: gone ? ChatApi.gone : name},
      participantImages: <String, String>{_other: picture},
      lastMessageText: 'تمام، متى نوقّع العقد؟',
      lastMessageAt: DateTime.now().subtract(const Duration(minutes: 5)),
      lastMessageSender: _other,
      unread: <String, int>{_me: unread},
      projectSummary: summary,
      advertKind: kind,
      advertId: kind.isEmpty ? '' : 'ad-$id',
      otherGone: gone,
      closedAs: closedAs,
      closedAt: closedAs.isEmpty ? null : DateTime.utc(2026, 11, 13, 9),
      about: about,
      person: person,
    );

const ChatAboutProperty _apartment = ChatAboutProperty(
  status: ChatAboutStatus.live,
  title: 'شقة للإيجار في حي الملقا',
  mine: false,
  propertyType: 'apartment',
  offerType: 'yearlyRent',
  offerGroup: 'rent',
  price: 85000,
  area: 120,
  bedrooms: 3,
  bathrooms: 2,
  cityId: 11,
  districtId: 101,
  city: 'الرياض',
  district: 'الملقا',
  deal: ChatDeal(state: ChatDealState.proposed, mine: false),
);

const ChatAboutListing _rebar = ChatAboutListing(
  status: ChatAboutStatus.sold,
  title: 'حديد تسليح سابك 12 مم',
  mine: true,
  categoryKey: 'rebar',
  condition: 'isNew',
  price: 2450,
  priceUnit: 'perUnit',
  unit: 'طن',
  city: 'جدة',
  district: 'الروضة',
  deal: ChatDeal(state: ChatDealState.confirmed, mine: true),
);

const ChatAboutRequest _villa = ChatAboutRequest(
  status: ChatAboutStatus.open,
  title: 'ترميم فيلا دورين مع ملحق',
  mine: false,
  projectTypeKey: 'renovation',
  budgetMin: 50000,
  budgetMax: 80000,
  isUrgent: true,
  applicationsCount: 5,
  city: 'الدمام',
  district: 'الشاطئ',
  quote: 'pending',
);

const ChatPerson _contractor = ChatPerson(
  contractor: true,
  city: 'الرياض',
  verified: true,
  ratingAvg: 4.6,
  ratingCount: 12,
  trades: <String>['سباكة', 'كهرباء', 'دهانات'],
);

Future<void> _pump(WidgetTester tester, List<ChatThreadModel> threads, {double scale = 1.0}) async {
  tester.view.physicalSize = const Size(400 * 2.625, 800 * 2.625);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      builder: (BuildContext context, Widget? child) => MediaQuery(
        data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(scale)),
        child: Directionality(textDirection: TextDirection.rtl, child: child!),
      ),
      home: Scaffold(
        body: ListView(
          children: <Widget>[for (final ChatThreadModel t in threads) ChatCard(thread: t, myPhone: _me, onTap: () {})],
        ),
      ),
    ),
  ));
  await tester.pump();
}

Finder _in(String id, String key) => find.byKey(ValueKey<String>('$key-$id'));
String? _text(WidgetTester tester, String id, String key) {
  final Finder f = _in(id, key);
  if (f.evaluate().isEmpty) return null;
  final Widget w = tester.widget(f);
  if (w is Text) return w.data ?? w.textSpan?.toPlainText();
  final Finder inner = find.descendant(of: f, matching: find.byType(Text));
  return inner.evaluate().isEmpty ? null : tester.widgetList<Text>(inner).map((Text t) => t.data ?? t.textSpan?.toPlainText()).join('|');
}

void main() {
  setUp(() => WidgetController.hitTestWarningShouldBeFatal = true);
  tearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);

  group('A LISTING\'S CARD, field by field, in the board\'s words', () {
    testWidgets('a property: «المعلن», title, «متاح», the price and its unit', (WidgetTester tester) async {
      await _pump(tester, <ChatThreadModel>[_t('p', kind: 'property', about: _apartment)]);
      expect(tester.takeException(), isNull);
      expect(<String?>[
        _text(tester, 'p', 'chatCardName'),
        _text(tester, 'p', 'chatCardRole'),
        _text(tester, 'p', 'chatCardTitle'),
        _text(tester, 'p', 'chatCardStatus'),
        _text(tester, 'p', 'chatCardPrice'),
      ], <String?>['سلطان المطيري', 'المعلن', 'شقة للإيجار في حي الملقا', 'متاح', '85,000 ريال / سنويًا']);
      expect(find.descendant(of: _in('p', 'chatCardPanel'), matching: find.byIcon(Icons.home_work_outlined)), findsOneWidget);
    });

    testWidgets('a good, the caller\'s: «مهتم», «تم البيع» with its lock, the board\'s price', (WidgetTester tester) async {
      await _pump(tester, <ChatThreadModel>[_t('l', kind: 'listing', about: _rebar, closedAs: ChatThreadModel.agreed)]);
      expect(<String?>[_text(tester, 'l', 'chatCardRole'), _text(tester, 'l', 'chatCardStatus'), _text(tester, 'l', 'chatCardPrice')],
          <String?>['مهتم', 'تم البيع', '2,450 ريال / طن']);
      expect(find.descendant(of: _in('l', 'chatCardStatus'), matching: find.byIcon(Icons.lock_outline)), findsOneWidget);
      expect(find.descendant(of: _in('l', 'chatCardPanel'), matching: find.byIcon(Icons.storefront_outlined)), findsOneWidget);
    });

    // A good the wire names: its offer word and board, as `backend/core/src/chat.ts` sends them since the goods P3 follow-up.
    ChatAboutListing good(String offerType, String offerGroup, {required bool mine}) => ChatAboutListing(
        status: ChatAboutStatus.live, title: 'حديد تسليح 12 مم', mine: mine, categoryKey: 'rebar', offerType: offerType,
        offerGroup: offerGroup);

    testWidgets('a good that is a WISH says the board\'s parties (goods plan §4.3; pathwalk\'s walk, 9 Dec): on the caller\'s own wish the '
        'one who answered it, «المورّد» or «المؤجّر», never a sale\'s «مهتم»; on someone else\'s, «صاحب الطلب»', (WidgetTester tester) async {
      await _pump(tester, <ChatThreadModel>[
        _t('wb', kind: 'listing', about: good('wantedBuy', 'wanted', mine: true)),
        _t('wr', kind: 'listing', about: good('wantedRent', 'wanted', mine: true)),
        _t('ob', kind: 'listing', about: good('wantedBuy', 'wanted', mine: false)),
        _t('or', kind: 'listing', about: good('wantedRent', 'wanted', mine: false)),
      ]);
      expect(tester.takeException(), isNull);
      expect(<String?>[for (final String id in <String>['wb', 'wr', 'ob', 'or']) _text(tester, id, 'chatCardRole')],
          <String?>['المورّد', 'المؤجّر', 'صاحب الطلب', 'صاحب الطلب']);
    });

    testWidgets('a sale and a rent keep «مهتم» / «المعلن»; so do an older server that names no offer and an offer word this build does not '
        'know, even on the wanted board: a parser\'s fallback is not a fact (LESSONS)', (WidgetTester tester) async {
      await _pump(tester, <ChatThreadModel>[
        _t('sm', kind: 'listing', about: good('sale', 'sale', mine: true)),
        _t('so', kind: 'listing', about: good('sale', 'sale', mine: false)),
        _t('rm', kind: 'listing', about: good('rent', 'rent', mine: true)),
        _t('ro', kind: 'listing', about: good('rent', 'rent', mine: false)),
      ]);
      expect(tester.takeException(), isNull);
      expect(<String?>[for (final String id in <String>['sm', 'so', 'rm', 'ro']) _text(tester, id, 'chatCardRole')],
          <String?>['مهتم', 'المعلن', 'مهتم', 'المعلن']);
      await _pump(tester, <ChatThreadModel>[
        _t('nm', kind: 'listing', about: good('', '', mine: true)),
        _t('no', kind: 'listing', about: good('', '', mine: false)),
        _t('um', kind: 'listing', about: good('wantedSwap', 'wanted', mine: true)),
        _t('uo', kind: 'listing', about: good('wantedSwap', 'wanted', mine: false)),
      ]);
      expect(tester.takeException(), isNull);
      expect(<String?>[for (final String id in <String>['nm', 'no', 'um', 'uo']) _text(tester, id, 'chatCardRole')],
          <String?>['مهتم', 'المعلن', 'مهتم', 'المعلن']);
    });

    // A property the wire names: its offer word and board, as `backend/core/src/chat.ts` sends them (offerType, offerGroup).
    ChatAboutProperty home(String offerType, String offerGroup, {required bool mine}) => ChatAboutProperty(
        status: ChatAboutStatus.live, title: 'شقة في النرجس', mine: mine, propertyType: 'apartment', offerType: offerType,
        offerGroup: offerGroup);

    testWidgets('a WANTED property says who is who as a wanted good does (pathwalk, 9 Dec, goods\' note): on the caller\'s own wanted post '
        'the one who answered it, «البائع» or «المؤجّر», never a sale\'s «مهتم»; on someone else\'s, «صاحب الطلب»', (WidgetTester tester) async {
      await _pump(tester, <ChatThreadModel>[
        _t('wb', kind: 'property', about: home('wantedBuy', 'wanted', mine: true)),
        _t('wr', kind: 'property', about: home('wantedRent', 'wanted', mine: true)),
        _t('ob', kind: 'property', about: home('wantedBuy', 'wanted', mine: false)),
        _t('or', kind: 'property', about: home('wantedRent', 'wanted', mine: false)),
      ]);
      expect(tester.takeException(), isNull);
      expect(<String?>[for (final String id in <String>['wb', 'wr', 'ob', 'or']) _text(tester, id, 'chatCardRole')],
          <String?>['البائع', 'المؤجّر', 'صاحب الطلب', 'صاحب الطلب']);
    });

    testWidgets('every other property offer keeps «مهتم» / «المعلن», and so do an older server that names no offer and an offer word this '
        'build does not know, even on the wanted board: the parser would guess a wanted buy there, and its fallback is not a fact',
        (WidgetTester tester) async {
      final List<PropertyOfferType> others = <PropertyOfferType>[
        for (final PropertyOfferType t in PropertyOfferType.values)
          if (t != PropertyOfferType.wantedBuy && t != PropertyOfferType.wantedRent) t,
      ];
      expect(others, hasLength(PropertyOfferType.values.length - 2));
      // Two offers to a pump: a list builds only the rows on screen, so a longer one would read null for the rest (LESSONS).
      for (int i = 0; i < others.length; i += 2) {
        final List<PropertyOfferType> pair = others.sublist(i, i + 2 > others.length ? others.length : i + 2);
        await _pump(tester, <ChatThreadModel>[
          for (final PropertyOfferType t in pair) ...<ChatThreadModel>[
            _t('m-${t.name}', kind: 'property', about: home(t.name, t.group.name, mine: true)),
            _t('o-${t.name}', kind: 'property', about: home(t.name, t.group.name, mine: false)),
          ],
        ]);
        expect(tester.takeException(), isNull);
        for (final PropertyOfferType t in pair) {
          expect(<String?>[_text(tester, 'm-${t.name}', 'chatCardRole'), _text(tester, 'o-${t.name}', 'chatCardRole')],
              <String?>['مهتم', 'المعلن'], reason: t.name);
        }
      }
      await _pump(tester, <ChatThreadModel>[
        _t('nm', kind: 'property', about: home('', '', mine: true)),
        _t('no', kind: 'property', about: home('', '', mine: false)),
        _t('gm', kind: 'property', about: home('', 'wanted', mine: true)),
        _t('um', kind: 'property', about: home('wantedSwap', 'wanted', mine: true)),
        _t('uo', kind: 'property', about: home('wantedSwap', 'wanted', mine: false)),
      ]);
      expect(tester.takeException(), isNull);
      expect(<String?>[for (final String id in <String>['nm', 'no', 'gm', 'um', 'uo']) _text(tester, id, 'chatCardRole')],
          <String?>['مهتم', 'المعلن', 'مهتم', 'مهتم', 'المعلن']);
    });

    testWidgets('a project: «العميل», «يستقبل العروض», the budget; the customer\'s side: «مقاول», no budget for none', (WidgetTester tester) async {
      await _pump(tester, <ChatThreadModel>[
        _t('r', kind: 'request', about: _villa),
        _t('m', kind: 'request', about: const ChatAboutRequest(status: ChatAboutStatus.open, title: 'تشطيب', mine: true, quote: 'pending')),
      ]);
      expect(<String?>[_text(tester, 'r', 'chatCardRole'), _text(tester, 'r', 'chatCardStatus'), _text(tester, 'r', 'chatCardPrice')],
          <String?>['العميل', 'يستقبل العروض', 'من 50,000 إلى 80,000 ريال']);
      expect(<String?>[_text(tester, 'm', 'chatCardRole'), _text(tester, 'm', 'chatCardPrice')], <String?>['مقاول', null]);
    });

    testWidgets('a project says its status alone, never the hire: «قيد التنفيذ», «مكتمل», «ملغي»; cancelled after a hire, never «اكتمل»',
        (WidgetTester tester) async {
      await _pump(tester, <ChatThreadModel>[
        _t('h', kind: 'request', about: const ChatAboutRequest(status: ChatAboutStatus.inProgress, title: 'أ', mine: false, hire: 'hired', quote: 'approved')),
        _t('d', kind: 'request', closedAs: ChatThreadModel.agreed,
            about: const ChatAboutRequest(status: ChatAboutStatus.completed, title: 'ب', mine: false, hire: 'done')),
        _t('c', kind: 'request', closedAs: ChatThreadModel.agreed,
            about: const ChatAboutRequest(status: ChatAboutStatus.cancelled, title: 'ج', mine: true, hire: 'hired')),
      ]);
      expect(<String?>[_text(tester, 'h', 'chatCardStatus'), _text(tester, 'd', 'chatCardStatus'), _text(tester, 'c', 'chatCardStatus')],
          <String?>['قيد التنفيذ', 'مكتمل', 'ملغي']);
      for (final String word in <String>['تم التعاقد', 'اكتمل العمل']) {
        expect(find.textContaining(word), findsNothing, reason: word);
      }
      expect(find.descendant(of: _in('c', 'chatCard'), matching: find.textContaining('اكتمل')), findsNothing);
      expect(find.descendant(of: _in('c', 'chatCard'), matching: find.textContaining('مكتمل')), findsNothing);
    });

    testWidgets('NOTHING ELSE about the listing (the owner, 14 Nov): no facts or place, no deal or hire, no closed footer, open or closed',
        (WidgetTester tester) async {
      await _pump(tester, <ChatThreadModel>[
        _t('p', kind: 'property', about: _apartment),
        _t('a', kind: 'property', closedAs: ChatThreadModel.agreed, about: _apartment),
        _t('o', kind: 'property', closedAs: ChatThreadModel.readOnly, about: _apartment),
        _t('l', kind: 'listing', closedAs: ChatThreadModel.agreed, about: _rebar),
        _t('r', kind: 'request', about: _villa),
      ]);
      // CONTROL: every card is built (a lazy list leaves out what is below its build line, and an absence there proves nothing).
      for (final String id in <String>['p', 'a', 'o', 'l', 'r']) {
        expect(_in(id, 'chatCard'), findsOneWidget, reason: id);
      }
      expect(<String?>[_text(tester, 'o', 'chatCardPrice'), _text(tester, 'l', 'chatCardStatus'), _text(tester, 'r', 'chatCardTitle')],
          <String?>['85,000 ريال / سنويًا', 'تم البيع', 'ترميم فيلا دورين مع ملحق'], reason: 'CONTROL: the row is drawn');
      for (final String word in <String>[
        'إيجار سنوي', 'غرف نوم', 'دورات مياه', 'م²', 'الرياض', 'جديد', 'جدة', 'الروضة', 'ترميم وتجديد', 'متقدم', 'عاجل', 'الدمام', 'الشاطئ',
        'بانتظار التأكيد', 'تم الاتفاق', 'بانتظار الرد', 'المحادثة مستمرة', 'للقراءة فقط',
      ]) {
        expect(find.textContaining(word), findsNothing, reason: word);
      }
    });

    testWidgets('absent: a server before `about` names the title alone (the label, or the kind\'s own words); no role, chip or price',
        (WidgetTester tester) async {
      await _pump(tester, <ChatThreadModel>[
        _t('old', kind: 'property', summary: 'فيلا في النرجس'),
        _t('bare', kind: 'listing'),
      ]);
      expect(<String?>[_text(tester, 'old', 'chatCardTitle'), _text(tester, 'bare', 'chatCardTitle')], <String?>['فيلا في النرجس', 'بخصوص سلعة']);
      for (final String key in <String>['chatCardRole', 'chatCardStatus', 'chatCardPrice']) {
        expect(<Finder>[_in('old', key), _in('bare', key)].map((Finder f) => f.evaluate().length).toList(), <int>[0, 0], reason: key);
      }
    });

    testWidgets('a listing withdrawn or removed: its chip and no price, whatever the row says (disclosure)', (WidgetTester tester) async {
      await _pump(tester, <ChatThreadModel>[
        _t('w', kind: 'property', closedAs: ChatThreadModel.readOnly,
            about: const ChatAboutProperty(status: ChatAboutStatus.withdrawn, title: 'أرض', mine: false, propertyType: 'residentialLand', price: 10, city: 'الرياض')),
        _t('x', kind: 'listing', about: const ChatAboutListing(status: ChatAboutStatus.removed, title: '', mine: false, price: 5, city: 'جدة'), summary: 'أسمنت'),
      ]);
      expect(<String?>[_text(tester, 'w', 'chatCardStatus'), _text(tester, 'x', 'chatCardStatus'), _text(tester, 'x', 'chatCardTitle')],
          <String?>['محذوف', 'غير متاح', 'أسمنت']);
      expect(<int>[_in('w', 'chatCardPrice').evaluate().length, _in('x', 'chatCardPrice').evaluate().length], <int>[0, 0]);
    });

    test('THE STATUS CHIPS, kind by kind (PLAN §11.2): words, inks and the lock of the closed family', () {
      ChatCardChip? chip(ChatAbout a, [String closedAs = '']) => chatStatusChip(a, closedAs: closedAs);
      const ChatAboutProperty rent = ChatAboutProperty(status: ChatAboutStatus.closed, title: '', mine: false, offerType: 'monthlyRent');
      const ChatAboutProperty sale = ChatAboutProperty(status: ChatAboutStatus.closed, title: '', mine: false, offerGroup: 'sale');
      const ChatAboutProperty wanted = ChatAboutProperty(status: ChatAboutStatus.closed, title: '', mine: false, offerType: 'wantedBuy');
      expect(<ChatCardChip?>[chip(rent, ChatThreadModel.agreed), chip(sale, ChatThreadModel.readOnly), chip(wanted)], <ChatCardChip?>[
        const ChatCardChip('تم التأجير', kChatConfirmedInk, icon: Icons.lock_outline),
        const ChatCardChip('تم البيع', kChatDeclinedInk, icon: Icons.lock_outline),
        // A met wanted post (0570): «تمت تلبية الطلب», as goods' wanted post says it.
        const ChatCardChip('تمت تلبية الطلب', kChatDeclinedInk, icon: Icons.lock_outline),
      ]);
      ChatCardChip? of(ChatAboutStatus s) => chip(ChatAboutRequest(status: s, title: '', mine: false));
      expect(<String?>[for (final ChatAboutStatus s in ChatAboutStatus.values) of(s)?.label], <String?>[
        null, 'متاح', 'محجوز', 'مغلق', 'تم البيع', 'موقوف مؤقتًا', 'انتهى العرض', 'قيد المراجعة', 'يستقبل العروض', 'قيد التنفيذ', 'مكتمل',
        'ملغي', 'محذوف', 'غير متاح',
      ]);
      expect(<bool>[for (final ChatAboutStatus s in ChatAboutStatus.values) of(s)?.icon == Icons.lock_outline],
          <bool>[false, false, false, true, true, false, false, false, false, false, true, true, true, false],
          reason: 'the lock on what closes a chat: closed, sold, completed, cancelled, withdrawn');
    });

    test('the inks are the room\'s deal strip\'s, copied while the room is phone\'s batch: pinned to the originals', () {
      final String strip = File('lib/ui/widgets/chat/deal_strip.dart').readAsStringSync();
      expect(strip, contains('const Color _confirmedInk = Color(0x${kChatConfirmedInk.toARGB32().toRadixString(16).toUpperCase()});'));
      expect(strip, contains('const Color _declinedInk = Color(0x${kChatDeclinedInk.toARGB32().toRadixString(16).toUpperCase()});'));
    });
  });

  group('A PEOPLE CARD', () {
    testWidgets('a verified contractor: «مقاول», NO platform seal (legal issue 17), city · ★ rating (count) · three trades; no panel, no status',
        (WidgetTester tester) async {
      await _pump(tester, <ChatThreadModel>[_t('g', name: 'نورة القحطاني', person: _contractor, unread: 1)]);
      expect(<String?>[_text(tester, 'g', 'chatCardRole'), _text(tester, 'g', 'chatCardPerson')],
          <String?>['مقاول', 'الرياض · ￼ 4.6 (12) · سباكة · كهرباء · دهانات']);
      expect(_contractor.verified, isTrue, reason: 'CONTROL: the fixture is a verified contractor');
      // The platform's «موثّق» is drawn nowhere (the owner, 10 Dec 2026: «don't display the mokalwon verifcation badge only»): no seal, no tick,
      // nothing read aloud as it.
      expect(<int>[_in('g', 'chatCardVerified').evaluate().length, _in('g', 'chatCardNafath').evaluate().length], <int>[0, 0]);
      expect(find.bySemanticsLabel('موثّق من منصة مقاولون'), findsNothing);
      expect(find.byIcon(Icons.verified), findsNothing);
      expect(find.byIcon(Icons.verified_rounded), findsNothing, reason: 'the plain tick is gone');
      for (final String key in <String>['chatCardPanel', 'chatCardStatus', 'chatCardPrice', 'chatCardAd', 'chatCardLabel']) {
        expect(_in('g', key), findsNothing, reason: key);
      }
    });

    testWidgets('a customer with the Nafath seal; each missing part of the line dropped with its dot; no line with nothing to say',
        (WidgetTester tester) async {
      await _pump(tester, <ChatThreadModel>[
        _t('c', person: const ChatPerson(contractor: false, city: 'الرياض', nafathVerified: true, ratingAvg: 5, ratingCount: 2)),
        _t('t', person: const ChatPerson(contractor: true, trades: <String>['عزل'])),
        _t('n', person: const ChatPerson(contractor: false)),
      ]);
      expect(<String?>[_text(tester, 'c', 'chatCardRole'), _text(tester, 'c', 'chatCardPerson')], <String?>['صاحب مشروع أو عقار', 'الرياض · ￼ 5.0 (2)']);
      expect(<int>[_in('c', 'chatCardVerified').evaluate().length, _in('c', 'chatCardNafath').evaluate().length], <int>[0, 1]);
      expect(find.descendant(of: _in('c', 'chatCardNafath'), matching: find.byKey(const ValueKey<String>('officialBadge-nafath'))), findsOneWidget,
          reason: '«نفاذ»\'s seal, not the shield icon');
      expect(find.descendant(of: _in('c', 'chatCardNafath'), matching: find.byKey(const ValueKey<String>('officialBadgeIcon-nafath'))), findsOneWidget,
          reason: 'a plain icon in the seal, not Nafath\'s logo (legal issue 9)');
      expect(find.byIcon(Icons.shield_outlined), findsNothing);
      expect(_in('c', 'chatCardFal'), findsNothing, reason: 'no FAL, no «مرخّص من فال»');
      expect(_text(tester, 't', 'chatCardPerson'), 'عزل');
      expect(_in('n', 'chatCardPerson'), findsNothing);
    });

    testWidgets('a broker whose FAL is current: the FAL badge beside the marks, read «مرخّص من فال» (0488)', (WidgetTester tester) async {
      await _pump(tester, <ChatThreadModel>[
        _t('f', person: ChatPerson.fromWire(const <String, Object?>{'kind': 'customer', 'nafathVerified': true, 'falVerified': true})),
      ]);
      expect(_in('f', 'chatCardFal'), findsOneWidget);
      expect(find.descendant(of: _in('f', 'chatCardFal'), matching: find.byKey(const ValueKey<String>('officialBadgeIcon-fal'))), findsOneWidget,
          reason: 'a plain icon in the seal, not FAL\'s logo (legal issue 9)');
      expect(find.bySemanticsLabel('مرخّص من فال'), findsOneWidget, reason: 'read aloud in the seal\'s own words');
      expect(find.descendant(of: _in('f', 'chatCardFal'), matching: find.byIcon(Icons.verified)), findsOneWidget,
          reason: 'inside the seal, not the badge icon alone');
      expect(_in('f', 'chatCardNafath'), findsOneWidget, reason: 'CONTROL: the other mark stays');
    });

    // THE CAP, in the TEST FACE (REVIEW S2). This font draws every glyph a full em wide, so the marks' cap engages here at text ×1.3, where it never does on
    // the phone's font (chat_card_seals_phone_face_test.dart holds that face). Measured as PAINTED (`getRect` applies the FittedBox's scale): the layout size
    // (`getSize`) is 16 whatever the scale and cannot tell a seal that shrank from one that did not, nor one that GREW to fill its cap (`BoxFit.contain`).
    testWidgets('THE CAP where it engages (the test face): the two state seals are never painted larger than 16, are 16 while the row has room, shrink inside the row '
        'when it has none, in the order «نفاذ», «فال» (right to left), no platform seal, and nothing overflows at text ×1, ×1.3 and ×2', (WidgetTester tester) async {
      final List<double> widths = <double>[];
      for (final double scale in <double>[1.0, 1.3, 2.0]) {
        tester.view.physicalSize = const Size(360 * 3, 800 * 3);
        tester.view.devicePixelRatio = 3;
        addTearDown(tester.view.reset);
        await tester.pumpWidget(ScreenUtilInit(
          designSize: const Size(400, 800),
          builder: (BuildContext context, Widget? _) => MaterialApp(
            builder: (BuildContext context, Widget? child) => MediaQuery(
              data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(scale)),
              child: Directionality(textDirection: TextDirection.rtl, child: child!),
            ),
            home: Scaffold(
              body: ListView(children: <Widget>[
                ChatCard(
                  thread: _t('all', name: 'مؤسسة قمم الحديثة للمقاولات العامة والتجارة',
                      person: const ChatPerson(contractor: true, verified: true, nafathVerified: true, falVerified: true, city: 'الرياض')),
                  myPhone: _me, onTap: () {}),
              ]),
            ),
          ),
        ));
        await tester.pump();
        expect(_in('all', 'chatCardVerified'), findsNothing, reason: 'text ×$scale: the platform\'s seal is drawn nowhere (legal issue 17)');
        final List<Finder> seals = <Finder>[_in('all', 'chatCardNafath'), _in('all', 'chatCardFal')];
        for (final Finder seal in seals) {
          expect(seal, findsOneWidget, reason: 'text ×$scale');
          final Rect painted = tester.getRect(seal);
          expect(painted.width, lessThanOrEqualTo(16.r + 0.01), reason: 'text ×$scale: never painted larger than its 16 (painted $painted)');
          expect(painted.width, greaterThan(0), reason: 'text ×$scale: painted $painted');
          expect(painted.left, greaterThanOrEqualTo(0), reason: 'text ×$scale: painted $painted');
          expect(painted.right, lessThanOrEqualTo(360), reason: 'text ×$scale: painted $painted');
        }
        final List<Rect> rects = <Rect>[for (final Finder s in seals) tester.getRect(s)];
        widths.add(rects.first.width);
        expect(rects[0].center.dx > rects[1].center.dx, isTrue,
            reason: '«نفاذ», «فال»: right to left (x: ${rects.map((Rect r) => r.center.dx).toList()})');
        expect(_in('all', 'chatCardRole'), findsOneWidget, reason: 'CONTROL: the role chip shares the line');
        expect(_in('all', 'chatCardName'), findsOneWidget, reason: 'CONTROL: and the name');
        // On one line, the two after the chip: neither wraps under the name.
        final double line = tester.getCenter(_in('all', 'chatCardName')).dy;
        for (final Rect r in rects) {
          expect((r.center.dy - line).abs(), lessThan(8), reason: 'a seal on the name\'s line');
        }
        expect(tester.takeException(), isNull, reason: 'text ×$scale: no overflow');
      }
      expect(widths.first, closeTo(16.r, 0.01), reason: 'while the row has room (×1) the seal is its own 16: not grown to fill the cap');
      // With two seals (three until legal issue 17) this face still has room at ×1.3 (measured: 16 there too) and none at ×2.
      expect(widths[1], lessThanOrEqualTo(widths.first + 0.01), reason: 'at ×1.3 never grown past its 16');
      expect(widths[2], lessThan(widths[1]), reason: 'at ×2 this face leaves no room: the seals shrink inside the row, they do not run past it');
    });

    testWidgets('a sponsored ad\'s chat: «بخصوص الإعلان: ‹title›» and its status; the caller\'s own: «بخصوص إعلانك: ‹title›»; nothing else',
        (WidgetTester tester) async {
      await _pump(tester, <ChatThreadModel>[
        _t('a', kind: 'sponsoredAd', person: const ChatPerson(contractor: true, city: 'جدة'),
            about: const ChatAboutSponsoredAd(status: ChatAboutStatus.live, title: 'عروض العزل الحراري لشهر نوفمبر', mine: false)),
        _t('b', kind: 'sponsoredAd', person: const ChatPerson(contractor: false),
            about: const ChatAboutSponsoredAd(status: ChatAboutStatus.paused, title: 'خصم 20% على أعمال العزل', mine: true)),
      ]);
      expect(<String?>[_text(tester, 'a', 'chatCardAd'), _text(tester, 'a', 'chatCardAdStatus')],
          <String?>['بخصوص الإعلان: عروض العزل الحراري لشهر نوفمبر|متاح', 'متاح']);
      expect(<String?>[_text(tester, 'b', 'chatCardAd'), _text(tester, 'b', 'chatCardRole')],
          <String?>['بخصوص إعلانك: خصم 20% على أعمال العزل|موقوف مؤقتًا', 'صاحب مشروع أو عقار']);
      for (final String id in <String>['a', 'b']) {
        for (final String key in <String>['chatCardPanel', 'chatCardStatus', 'chatCardPrice', 'chatCardLabel']) {
          expect(_in(id, key), findsNothing, reason: '$id $key');
        }
      }
    });

    testWidgets('a loaded chat\'s old label: «بخصوص: ‹label›», faint, with the history icon; none with no label', (WidgetTester tester) async {
      await _pump(tester, <ChatThreadModel>[_t('o', summary: 'ترميم مطبخ وحمامين'), _t('e')]);
      expect(_text(tester, 'o', 'chatCardLabel'), 'بخصوص: ترميم مطبخ وحمامين');
      expect(find.descendant(of: _in('o', 'chatCardLabel'), matching: find.byIcon(Icons.history_rounded)), findsOneWidget);
      expect(_in('e', 'chatCardLabel'), findsNothing);
    });

    testWidgets('GONE: «حساب غير موجود», faint, the person-off avatar; no role, no marks, no line', (WidgetTester tester) async {
      await _pump(tester, <ChatThreadModel>[_t('z', gone: true, person: _contractor)]);
      expect(_text(tester, 'z', 'chatCardName'), 'حساب غير موجود');
      expect(tester.widget<Text>(_in('z', 'chatCardName')).style!.color, AppTheme.textFaint);
      expect(find.descendant(of: _in('z', 'chatCardAvatar'), matching: find.byIcon(Icons.person_off_outlined)), findsOneWidget);
      for (final String key in <String>['chatCardRole', 'chatCardVerified', 'chatCardNafath', 'chatCardFal', 'chatCardPerson']) {
        expect(_in('z', key), findsNothing, reason: key);
      }
    });
  });

  group('THE CONVERSATION', () {
    testWidgets('unread, HIGHLIGHTED (the owner, 14 Nov 2026: «chats that has unread messages should be on top and should be '
        'highlighted»): the light green wash, the green edge, the count, the darker last message, «99+» above 99; read: white, the '
        'grey hairline, no count', (WidgetTester tester) async {
      await _pump(tester, <ChatThreadModel>[_t('u', unread: 3), _t('w', unread: 120), _t('r')]);
      BoxDecoration box(String id) => tester.widget<Container>(_in(id, 'chatCard')).decoration! as BoxDecoration;
      BorderSide edge(String id) => (box(id).border! as Border).top;
      expect(<Object?>[box('u').color, edge('u').color, edge('u').width, _text(tester, 'u', 'chatCardUnread')],
          <Object?>[AppTheme.tint.withValues(alpha: 0.42), AppTheme.accent.withValues(alpha: 0.6), 1.5, '3']);
      expect(<Object?>[box('w').color, _text(tester, 'w', 'chatCardUnread')], <Object?>[box('u').color, '99+']);
      expect(<Object?>[box('r').color, edge('r').color, edge('r').width, _in('r', 'chatCardUnread').evaluate().length],
          <Object?>[Colors.white, Colors.black.withValues(alpha: 0.08), 1.0, 0]);
      expect(box('u').color, isNot(box('r').color), reason: 'an unread card stands out of the list');
      expect(tester.widget<Text>(_in('u', 'chatCardName')).style!.fontWeight, FontWeight.bold);
      expect(tester.widget<Text>(_in('r', 'chatCardName')).style!.fontWeight, FontWeight.w600);
      TextStyle last(String id) =>
          tester.widget<Text>(find.descendant(of: _in(id, 'chatCard'), matching: find.text('تمام، متى نوقّع العقد؟'))).style!;
      expect(<Object?>[last('u').fontWeight, last('u').color, last('r').fontWeight, last('r').color],
          <Object?>[FontWeight.w600, AppTheme.textPrimary, FontWeight.normal, AppTheme.textSecondary]);
    });

    testWidgets('the look (the owner, 14 Nov 2026: «look bad»): the role a grey word, the panels light grey, the status the one '
        'colour in its panel', (WidgetTester tester) async {
      await _pump(tester, <ChatThreadModel>[
        _t('p', kind: 'property', about: _apartment, unread: 2),
        _t('a', kind: 'sponsoredAd', person: const ChatPerson(contractor: true, city: 'جدة'),
            about: const ChatAboutSponsoredAd(status: ChatAboutStatus.live, title: 'عروض العزل', mine: false)),
      ]);
      Color fill(Finder f) => (tester.widget<Container>(f).decoration! as BoxDecoration).color!;
      Finder box(String id, String key) => find.descendant(of: _in(id, key), matching: find.byType(Container)).first;
      Text words(String id, String key) => tester.widget<Text>(find.descendant(of: _in(id, key), matching: find.byType(Text)));
      expect(<Color>[fill(_in('p', 'chatCardPanel')), fill(_in('a', 'chatCardAd'))], everyElement(ChatCard.panelFill));
      expect(ChatCard.panelFill, Colors.black.withValues(alpha: 0.035));
      expect(<Object?>[words('p', 'chatCardRole').style!.color, fill(box('p', 'chatCardRole'))],
          <Object?>[AppTheme.textSecondary, Colors.black.withValues(alpha: 0.05)]);
      expect(<Object?>[words('p', 'chatCardStatus').style!.color, fill(box('p', 'chatCardStatus'))],
          <Object?>[AppTheme.accent, AppTheme.accent.withValues(alpha: 0.10)], reason: 'CONTROL: «متاح» keeps its green');
      final CircleAvatar avatar = tester.widget<CircleAvatar>(_in('p', 'chatCardAvatar'));
      expect(<Object?>[avatar.radius, avatar.backgroundColor], <Object?>[20, AppTheme.tint.withValues(alpha: 0.8)],
          reason: 'one light disc, unread or not');
    });

    testWidgets('the picture once the thread names one, else the initial', (WidgetTester tester) async {
      await _pump(tester, <ChatThreadModel>[_t('i'), _t('j', picture: 'https://files.invalid/a.webp')]);
      expect(find.descendant(of: _in('i', 'chatCardAvatar'), matching: find.text('س')), findsOneWidget);
      expect(find.descendant(of: _in('j', 'chatCardAvatar'), matching: find.byType(Image)), findsOneWidget);
    });

    testWidgets('RTL: the avatar, the name, then the time at the far end; ONE ROW: the title at the start, its price right after it, '
        'the status at the end', (WidgetTester tester) async {
      // A short title, price and chip, so that they share the row in the test's face too (it draws each letter a full em wide).
      await _pump(tester, <ChatThreadModel>[
        _t('p', kind: 'property', about: const ChatAboutProperty(status: ChatAboutStatus.live, title: 'شقة', mine: false, offerType: 'sale', price: 500)),
      ]);
      double x(String key) => tester.getCenter(_in('p', key)).dx;
      expect(x('chatCardAvatar') > x('chatCardName'), isTrue);
      expect(x('chatCardName') > x('chatCardRole'), isTrue);
      expect(x('chatCardRole') > x('chatCardTime'), isTrue);
      final Rect panel = tester.getRect(_in('p', 'chatCardPanel'));
      final Rect title = tester.getRect(_in('p', 'chatCardTitle'));
      final Rect price = tester.getRect(_in('p', 'chatCardPrice'));
      final Rect status = tester.getRect(_in('p', 'chatCardStatus'));
      expect(<double>[(price.center.dy - title.center.dy).abs(), (status.center.dy - title.center.dy).abs()], everyElement(lessThan(4)),
          reason: 'one row');
      expect(title.left > price.right && price.left > status.right, isTrue, reason: 'the title, then the price, then the status');
      expect(<double>[panel.right - 10 - 14 - 5 - title.right, status.left - (panel.left + 10)], everyElement(closeTo(0, 1)),
          reason: 'the title (after the kind\'s icon) at the start, the status at the end');
      expect(title.left - price.right, closeTo(8, 1), reason: 'the price right after its title, never floating in what the row leaves');
      expect(price.left - status.right, greaterThan(40), reason: 'what the row leaves sits between the price and the status');
    });

    testWidgets('the price takes a line of its own, whole, only when the row cannot hold it beside a third of the title: at text scale '
        '1.3, not at 1.0', (WidgetTester tester) async {
      for (final double scale in <double>[1.0, 1.3]) {
        await _pump(
            tester,
            <ChatThreadModel>[
              _t('p', kind: 'property', about: const ChatAboutProperty(status: ChatAboutStatus.live, title: 'شقة', mine: false, offerType: 'sale', price: 5000)),
            ],
            scale: scale);
        expect(tester.takeException(), isNull, reason: '$scale');
        final Rect title = tester.getRect(_in('p', 'chatCardTitle'));
        final Rect price = tester.getRect(_in('p', 'chatCardPrice'));
        expect(<Object>[_text(tester, 'p', 'chatCardPrice')!, price.top >= title.bottom],
            <Object>['5,000 ريال', scale > 1.0], reason: 'at $scale: its own line only past the row');
      }
    });
  });

  group('THE WIDEST VALUES', () {
    const String longTitle = 'فيلا فاخرة جديدة للبيع بتشطيب سوبر لوكس مع مسبح خاص وحديقة واسعة وملحق خارجي في أرقى أحياء شمال الرياض';
    for (final double scale in <double>[1.0, 1.3]) {
      testWidgets('at text scale $scale: every chip, the longest title, name and places, and a price of 100,000,000 drawn whole',
          (WidgetTester tester) async {
        const ChatAboutProperty wide = ChatAboutProperty(
          status: ChatAboutStatus.closed,
          title: longTitle,
          mine: false,
          propertyType: 'villa',
          offerType: 'sale',
          offerGroup: 'sale',
          price: 100000000,
          area: 12500,
          bedrooms: 12,
          bathrooms: 14,
          city: 'الرياض',
          district: 'حي الأمير عبدالعزيز بن مساعد بن جلوي',
          deal: ChatDeal(state: ChatDealState.confirmed, mine: false),
        );
        await _pump(
            tester,
            <ChatThreadModel>[
              _t('w', kind: 'property', name: 'مؤسسة البناء الحديث للمقاولات العامة والصيانة والتشغيل', closedAs: ChatThreadModel.agreed, about: wide, unread: 150),
              _t('v', kind: 'sponsoredAd', name: 'مؤسسة البناء الحديث للمقاولات العامة والصيانة والتشغيل',
                  person: const ChatPerson(contractor: false, city: 'حفر الباطن', verified: true, nafathVerified: true, ratingAvg: 4.25, ratingCount: 1234),
                  about: const ChatAboutSponsoredAd(status: ChatAboutStatus.review, title: longTitle, mine: true)),
            ],
            scale: scale);
        expect(tester.takeException(), isNull, reason: 'nothing runs off the card');
        final Text price = tester.widget<Text>(_in('w', 'chatCardPrice'));
        expect(<Object?>[price.data, price.maxLines, price.overflow], <Object?>['100,000,000 ريال', null, null]);
        final RenderParagraph drawn = tester.renderObject<RenderParagraph>(find.descendant(of: _in('w', 'chatCardPrice'), matching: find.byType(RichText)));
        expect(<Object>[drawn.text.toPlainText(), drawn.didExceedMaxLines], <Object>['100,000,000 ريال', false]);
        final Set<int> lines = drawn
            .getBoxesForSelection(const TextSelection(baseOffset: 0, extentOffset: '100,000,000 ريال'.length))
            .map((b) => b.top.round())
            .toSet();
        expect(lines, hasLength(1), reason: 'the number on one line, never broken across two');
        expect(tester.getRect(_in('w', 'chatCardPrice')).top >= tester.getRect(_in('w', 'chatCardTitle')).bottom, isTrue,
            reason: 'too wide for the row beside the title: a line of its own');
        for (final String key in <String>['chatCardStatus', 'chatCardRole', 'chatCardUnread']) {
          expect(_in('w', key), findsOneWidget, reason: key);
        }
        final Rect card = tester.getRect(_in('w', 'chatCard'));
        for (final String key in <String>['chatCardPrice', 'chatCardStatus', 'chatCardTime', 'chatCardUnread']) {
          final Rect r = tester.getRect(_in('w', key));
          expect(r.left >= card.left && r.right <= card.right, isTrue, reason: '$key inside the card');
        }
        expect(_text(tester, 'w', 'chatCardUnread'), '99+');
      });
    }

    testWidgets('never a phone number or a licence number on any card', (WidgetTester tester) async {
      await _pump(tester, <ChatThreadModel>[
        _t('p', kind: 'property', about: _apartment),
        _t('l', kind: 'listing', about: _rebar),
        _t('r', kind: 'request', about: _villa),
        _t('g', person: _contractor),
      ]);
      final Iterable<String> words = tester.widgetList<Text>(find.byType(Text)).map((Text t) => t.data ?? t.textSpan?.toPlainText() ?? '');
      expect(words.where((String w) => RegExp(r'\d{6,}').hasMatch(w.replaceAll(',', 'x'))), isEmpty);
    });
  });

  group(
      'THE KIND ON EVERY CARD (the owner, 14 Nov 2026, first-hand: «every chat card should have an icon representing if this is a '
      'good a project or a property so if the user opened the chats page all they can differentiate between them»)', () {
    test('each kind its own icon, colour and name; the pair\'s own chat and a kind this build does not know, theirs; no two alike', () {
      final List<ChatKindMark> marks = <String>['property', 'request', 'listing', 'sponsoredAd', '', 'auction'].map(chatKindMark).toList();
      expect(marks, const <ChatKindMark>[
        ChatKindMark(Icons.home_work, Color(0xFF2E6FA8), 'عقار'),
        ChatKindMark(Icons.assignment, Color(0xFF7A5AA8), 'مشروع'),
        ChatKindMark(Icons.storefront, Color(0xFFC1612B), 'سلعة'),
        ChatKindMark(Icons.campaign, SponsoredPalette.ink, 'إعلان'),
        ChatKindMark(Icons.person, Color(0xFF1F7A8C), 'محادثة مباشرة'),
        ChatKindMark(Icons.chat_bubble, Color(0xFF5B6B60), 'محادثة'),
      ]);
      expect(<int>[
        marks.map((ChatKindMark m) => m.icon).toSet().length,
        marks.map((ChatKindMark m) => m.ink).toSet().length,
        marks.map((ChatKindMark m) => m.label).toSet().length,
      ], <int>[
        6,
        6,
        6
      ], reason: 'no two kinds look alike');
    });

    for (final double scale in <double>[1.0, 1.3]) {
      testWidgets(
          'at text scale $scale: every card of a mixed «الكل» wears ITS kind, in its colour, on its avatar at the corner by '
          'the name, below; a deleted account\'s and a picture\'s too', (WidgetTester tester) async {
        // Two screens' worth, one at a time: a lazy list leaves out what is below its build line, and a card not built is not checked.
        final List<List<ChatThreadModel>> screens = <List<ChatThreadModel>>[
          <ChatThreadModel>[
            _t('p', kind: 'property', about: _apartment),
            _t('r', kind: 'request', about: _villa, unread: 2),
            _t('l', kind: 'listing', about: _rebar),
            _t('a',
                kind: 'sponsoredAd',
                person: const ChatPerson(contractor: true, city: 'جدة'),
                about: const ChatAboutSponsoredAd(status: ChatAboutStatus.live, title: 'عروض العزل', mine: false)),
          ],
          <ChatThreadModel>[
            _t('d', person: _contractor),
            _t('z', kind: 'property', gone: true, about: _apartment),
            _t('j', picture: 'https://files.invalid/a.webp'),
          ],
        ];
        const Map<String, String> wires = <String, String>{
          'p': 'property',
          'r': 'request',
          'l': 'listing',
          'a': 'sponsoredAd',
          'd': '',
          'z': 'property',
          'j': '',
        };
        final Set<String> seen = <String>{};
        for (final List<ChatThreadModel> screen in screens) {
          await _pump(tester, screen, scale: scale);
          expect(tester.takeException(), isNull);
          for (final ChatThreadModel t in screen) {
            final String id = t.id;
            seen.add(id);
            final ChatKindMark mark = chatKindMark(wires[id]!);
            expect(_in(id, 'chatCardKind'), findsOneWidget, reason: id);
            final BoxDecoration box = tester.widget<Container>(_in(id, 'chatCardKind')).decoration! as BoxDecoration;
            expect(<Object?>[box.color, box.shape, (box.border! as Border).top.color], <Object?>[mark.ink, BoxShape.circle, Colors.white],
                reason: '$id: its colour, in a white ring');
            final Icon glyph = tester.widget<Icon>(find.descendant(of: _in(id, 'chatCardKind'), matching: find.byType(Icon)));
            expect(<Object?>[glyph.icon, glyph.color], <Object?>[mark.icon, Colors.white], reason: id);
            final Semantics said =
                tester.widget<Semantics>(find.ancestor(of: _in(id, 'chatCardKind'), matching: find.byType(Semantics)).first);
            expect(said.properties.label, mark.label, reason: '$id: its name for a screen reader');
            final Rect badge = tester.getRect(_in(id, 'chatCardKind'));
            final Rect avatar = tester.getRect(_in(id, 'chatCardAvatar'));
            final Rect card = tester.getRect(_in(id, 'chatCard'));
            expect(badge.overlaps(avatar), isTrue, reason: '$id: on the avatar');
            expect(<bool>[badge.center.dx < avatar.center.dx, badge.center.dy > avatar.center.dy], <bool>[true, true],
                reason: '$id: at the corner by the name (in RTL, its left), below');
            expect(<bool>[
              badge.left > card.left,
              badge.right < card.right,
              badge.top > card.top,
              badge.bottom < card.bottom
            ], everyElement(isTrue), reason: '$id: inside its card');
          }
        }
        expect(seen, wires.keys.toSet(), reason: 'CONTROL: every card checked');
      });
    }
  });
}
