// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «السعر لكل» ON THE GOODS FORM (pathwalk item 30, the walk's F42; the owner, 25 Nov 2026: «30-fix it»). It defaulted to «الإجمالي»
// (45 riyals for 500 م² read as the lot's price) and offered «لكل ساعة / يوم / أسبوع / شهر» on an item for sale. Now: an item for
// sale is priced by its own unit («لكل م²») unless the seller says «الإجمالي»; the hour, day, week and month are offered only on an
// offer that is a hire (or a wish to hire); a hire defaults to its own period; an EDIT keeps the choice the listing was saved with
// (and a migrated sale saved with a time unit keeps that one too, which the API accepts unchanged). The nine offer types are written
// out below, not read from the code. The form is walked as a seller walks it: a draft restored, three steps, the chips read, the five
// steps and the send.
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/listings_writes.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/listing_form_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _seller = '+966552170078';

typedef _Units = List<ListingPriceUnit>;

const ListingPriceUnit _perUnit = ListingPriceUnit.perUnit,
    _total = ListingPriceUnit.total,
    _hour = ListingPriceUnit.perHour,
    _day = ListingPriceUnit.perDay,
    _week = ListingPriceUnit.perWeek,
    _month = ListingPriceUnit.perMonth;

/// The chips' words, written out: «لكل طن» is the item's own unit once one is picked.
const String _perTon = 'لكل طن', _totalWord = 'الإجمالي', _hourWord = 'لكل ساعة', _dayWord = 'لكل يوم', _weekWord = 'لكل أسبوع', _monthWord = 'لكل شهر';
const List<String> _timedWords = <String>[_hourWord, _dayWord, _weekWord, _monthWord];

/// What a seller's answers to a type's required questions come to: each one's first allowed answer.
Map<String, dynamic> _filled(ListingTypeSpec spec, ListingOfferType offer) => <String, dynamic>{
      for (final SpecField f in fieldsFor(spec, offer))
        if (f.required)
          f.key: switch (f.kind) {
            SpecKind.choice => f.options.first,
            SpecKind.multiChoice => <String>[f.options.first],
            SpecKind.boolean => true,
            SpecKind.integer || SpecKind.decimal => f.min ?? 1,
            SpecKind.text => 'مطلوب',
          },
    };

/// The first type that takes [offer] and sells in «طن», whose filled specification passes the form's own check.
String _typeFor(ListingOfferType offer) => kListingTypes.entries
    .firstWhere((MapEntry<String, ListingTypeSpec> e) =>
        e.value.offerTypes.contains(offer) && e.value.units.contains('طن') && validateListingSpecs(e.value, offer, _filled(e.value, offer)) == null)
    .key;

/// A draft the form restores: [offer] made, 500 طن at 2990, a city, a title, one uploaded photograph. [pick] is the seller's choice of
/// «السعر لكل», when there is one; [oldPriceUnit] the key the form's draft used before this change.
Map<String, dynamic> _draftFor(ListingOfferType offer, {String? pick, String? oldPriceUnit}) {
  final String key = _typeFor(offer);
  return <String, dynamic>{
    'savedAt': DateTime.now().toString(),
    'typeKey': key,
    'offer': offer.name,
    'specs': _filled(kListingTypes[key]!, offer),
    'quantity': '500',
    'minOrder': '',
    'unit': 'طن',
    'price': '2990',
    if (pick != null) 'priceUnitPick': pick,
    if (oldPriceUnit != null) 'priceUnit': oldPriceUnit,
    'city': 'الرياض',
    'title': 'عرض اختبار لسعر الوحدة',
    'images': <Map<String, String>>[
      <String, String>{'url': 'https://files.test/a.webp', 'uploadId': '01a0c1d2-0000-7000-8000-000000000001'},
    ],
  };
}

/// A listing saved earlier, as a seller opens it to edit: [offer] in a type that sells in «طن», 500 طن at 2990 by [priceUnit].
Listing _saved(ListingOfferType offer, ListingPriceUnit priceUnit, {String? type}) {
  final String key = type ?? _typeFor(offer);
  return Listing.fromJson(<String, dynamic>{
    'ownerPhone': _seller, 'ownerName': 'مورد', 'title': 'عرض محفوظ للتعديل', 'description': 'وصف كافٍ للاختبار', 'category': key,
    'offerType': offer.name, 'condition': 'new', 'city': 'الرياض', 'placeTags': <String>['الرياض'],
    'images': <String>['https://files.test/saved.webp'], 'price': 2990, 'priceUnit': priceUnitToJson(priceUnit), 'unit': 'طن', 'quantity': 500,
    'specs': _filled(kListingTypes[key]!, offer), 'date': '2026-09-01 10:00:00.000000', 'expiresAt': '', 'status': 'approved',
    'isActive': true,
  }, id: 'M1', uploadIds: const <String?>['01a0c1d2-0000-7000-8000-000000000001']);
}

class _ApiWrites implements ListingsWrites {
  _ApiWrites({this.refuse});
  final Object? refuse;
  final List<Listing> published = <Listing>[];
  final List<Listing> updated = <Listing>[];
  @override
  Future<String> publish(Listing listing) async {
    if (refuse != null) throw refuse!;
    published.add(listing);
    return 'L${published.length}';
  }

  @override
  Future<ListingStatus> updateContent(Listing listing) async {
    if (refuse != null) throw refuse!;
    updated.add(listing);
    return ListingStatus.pending;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

UserModel _user() => UserModel(
      name: 'مورد', location: 'الرياض', date: '', serial: '', services: <dynamic>[], comments: <dynamic>[], phone: _seller, stars: '',
      wasCustomer: true, jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '', hourlyRate: '', goods: <dynamic>[],
      projects: <dynamic>[], aboutMe: '',
    );

/// The form over a [draft] restored, or over [existing] being edited, on its first step.
Future<_ApiWrites> _open(WidgetTester tester, {Map<String, dynamic>? draft, Listing? existing, Object? refuse}) async {
  // Tall, so the step's lazy list builds every chip: a hire's unit row is longer than a sale's and pushes «السعر لكل» below the fold.
  // The design size is the view's own, so nothing is scaled: the test font is wider than the app's, and the edit's long send button
  // overflows once the text is scaled up (a layout error the test counts as a failure, which is the font's and not the form's).
  tester.view.physicalSize = const Size(1600, 5200);
  tester.view.devicePixelRatio = 2;
  addTearDown(tester.view.reset);
  userPhone = _seller;
  isGuestUser = false;
  SharedPreferences.setMockInitialValues(draft == null ? <String, Object>{} : <String, Object>{'listingDraft|$_seller': jsonEncode(draft)});
  final _ApiWrites api = _ApiWrites(refuse: refuse);
  final ListingsCubit cubit = ListingsCubit(listingsWrites: api);
  cubit.bind(_seller);
  final UsersCubit users = UsersCubit();
  addTearDown(cubit.close);
  addTearDown(users.close);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(800, 2600),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      locale: const Locale('ar'),
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: MultiBlocProvider(
          providers: <BlocProvider<dynamic>>[
            BlocProvider<ListingsCubit>.value(value: cubit),
            BlocProvider<UsersCubit>.value(value: users),
          ],
          child: ListingFormPage(user: _user(), existing: existing),
        ),
      ),
    ),
  ));
  await tester.pumpAndSettle();
  return api;
}

/// «التالي» [times] times. Pumped for the page change rather than settled: a step holding a photograph never stops animating.
Future<void> _next(WidgetTester tester, int times) async {
  for (int i = 0; i < times; i++) {
    await tester.tap(find.text('التالي'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    await tester.pump(const Duration(milliseconds: 400));
  }
}

/// The form on «الكمية والسعر»: the third step.
Future<_ApiWrites> _onPriceStep(WidgetTester tester, {Map<String, dynamic>? draft, Listing? existing}) async {
  final _ApiWrites api = await _open(tester, draft: draft, existing: existing);
  await _next(tester, 2);
  expect(find.text('السعر لكل'), findsOneWidget, reason: 'the third step is the price step');
  return api;
}

bool _drawn(String word) => find.widgetWithText(ChoiceChip, word).evaluate().isNotEmpty;
bool _selected(WidgetTester tester, String word) => tester.widget<ChoiceChip>(find.widgetWithText(ChoiceChip, word)).selected;

/// Every chip of «السعر لكل» drawn, by its words, and which one is selected.
Map<String, bool> _chips(WidgetTester tester) => <String, bool>{
      for (final String word in <String>[_perTon, _totalWord, ..._timedWords])
        if (_drawn(word)) word: _selected(tester, word),
    };

/// Walks the rest of the form and sends it: the last «التالي» taps, then the send; the unit the writes were given.
Future<ListingPriceUnit> _sendFromPriceStep(WidgetTester tester, _ApiWrites api, {bool edit = false}) async {
  await _next(tester, 2);
  await tester.tap(find.text(edit ? 'إعادة الإرسال للمراجعة' : 'إرسال للمراجعة'));
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 500));
  final List<Listing> sent = edit ? api.updated : api.published;
  expect(sent, hasLength(1), reason: 'the form was walked to its end and sent once');
  await tester.pump(const Duration(seconds: 5)); // «تم إرسال عرضك للمراجعة»'s toast, gone
  return sent.single.priceUnit;
}

void main() {
  final String? savedPhone = userPhone;
  final bool savedGuest = isGuestUser;
  tearDown(() {
    userPhone = savedPhone;
    isGuestUser = savedGuest;
  });

  group('the offers, written out: the nine the form writes, and `rent`, which it does not yet (goods B2)', () {
    test('WHAT EACH OFFER OFFERS for «السعر لكل», in the order it is drawn, and what it defaults to', () {
      final Map<ListingOfferType, _Units> offered = <ListingOfferType, _Units>{
        ListingOfferType.sale: <ListingPriceUnit>[_perUnit, _total],
        ListingOfferType.clearance: <ListingPriceUnit>[_perUnit, _total],
        ListingOfferType.exchange: <ListingPriceUnit>[_perUnit, _total],
        ListingOfferType.dailyRent: <ListingPriceUnit>[_hour, _day, _week, _month, _total, _perUnit],
        ListingOfferType.weeklyRent: <ListingPriceUnit>[_hour, _day, _week, _month, _total, _perUnit],
        ListingOfferType.monthlyRent: <ListingPriceUnit>[_hour, _day, _week, _month, _total, _perUnit],
        ListingOfferType.withOperator: <ListingPriceUnit>[_hour, _day, _week, _month, _total, _perUnit],
        ListingOfferType.wantedBuy: <ListingPriceUnit>[_total, _perUnit],
        ListingOfferType.wantedRent: <ListingPriceUnit>[_total, _hour, _day, _week, _month, _perUnit],
        // «للإيجار» (goods B2): a hire like the four above it. No type offers it yet, so no form draws these; the row is what the function answers.
        ListingOfferType.rent: <ListingPriceUnit>[_hour, _day, _week, _month, _total, _perUnit],
      };
      expect(offered.length, ListingOfferType.values.length, reason: 'an eleventh offer type is an eleventh row here');
      for (final MapEntry<ListingOfferType, _Units> e in offered.entries) {
        expect(priceUnitsFor(e.key), e.value, reason: '${e.key.name} offers');
      }
      expect(<ListingPriceUnit>[for (final ListingOfferType o in ListingOfferType.values) defaultPriceUnitFor(o)], <ListingPriceUnit>[
        _perUnit, // sale
        _perUnit, // clearance
        _perUnit, // exchange
        _day, // dailyRent
        _week, // weeklyRent
        _month, // monthlyRent
        _day, // withOperator: its own price line says «ريال / يوم»
        _total, // wantedBuy
        _total, // wantedRent
        _day, // rent
      ]);
      expect(ListingOfferType.values.map((ListingOfferType o) => o.name).toList(), <String>[
        'sale', 'clearance', 'exchange', 'dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'wantedBuy', 'wantedRent', 'rent',
      ], reason: 'the rows above are in the enum\'s order');
    });

    test('THE HOUR, DAY, WEEK AND MONTH belong to the four rents and to a wish to rent — and to nothing else', () {
      expect(<String>[for (final ListingOfferType o in ListingOfferType.values) if (o.takesTimedPrice) o.name],
          <String>['dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'wantedRent', 'rent']);
      for (final ListingOfferType o in ListingOfferType.values) {
        expect(priceUnitsFor(o).any((ListingPriceUnit u) => u.isTimed), o.takesTimedPrice, reason: '${o.name}: offered iff it takes them');
        expect(priceUnitsFor(o), contains(defaultPriceUnitFor(o)), reason: '${o.name}: its default is one of its choices');
      }
      // The server's `TIMED_PRICE_UNITS`, six since goods B1a (0516): the two long periods count as time, so a sale priced «لكل سنة» is the same refusal as
      // one priced «لكل ساعة». And no offer's choices carry either of them yet: the rent form that offers them is a later batch.
      expect(<String>[for (final ListingPriceUnit u in ListingPriceUnit.values) if (u.isTimed) u.name],
          <String>['perHour', 'perDay', 'perWeek', 'perMonth', 'perSixMonths', 'perYear']);
      for (final ListingOfferType o in ListingOfferType.values) {
        expect(priceUnitsFor(o), isNot(contains(ListingPriceUnit.perSixMonths)), reason: '${o.name} offers «لكل 6 أشهر» before its form exists');
        expect(priceUnitsFor(o), isNot(contains(ListingPriceUnit.perYear)), reason: '${o.name} offers «لكل سنة» before its form exists');
      }
    });

    test('THE PRICE LINE of a listing priced by each default reads as the offer says it', () {
      String line(ListingOfferType offer) => Listing.fromJson(<String, dynamic>{
            'title': 'x', 'category': 'cement', 'offerType': offer.name, 'price': 2990, 'unit': 'طن',
            'priceUnit': priceUnitToJson(defaultPriceUnitFor(offer)), 'date': '2026-09-01 10:00:00.000000', 'status': 'approved',
          }, id: 'M1').priceLabel;
      expect(line(ListingOfferType.sale), '2,990 ريال / طن');
      expect(line(ListingOfferType.dailyRent), '2,990 ريال / يوم');
      expect(line(ListingOfferType.weeklyRent), '2,990 ريال / أسبوع');
      expect(line(ListingOfferType.monthlyRent), '2,990 ريال / شهر');
      expect(line(ListingOfferType.withOperator), '2,990 ريال / يوم');
      expect(line(ListingOfferType.rent), '2,990 ريال / يوم');
      // A wish states a budget, not a price (goods B2): «الميزانية …», whole, as it was entered.
      expect(line(ListingOfferType.wantedBuy), 'الميزانية 2,990 ريال');
      expect(line(ListingOfferType.wantedRent), 'الميزانية 2,990 ريال');
    });
  });

  group('the form, as a seller walks it', () {
    testWidgets('A SALE: «لكل طن» is chosen before anything is touched, «الإجمالي» is the other choice, and no hour, day, week or month is offered',
        (WidgetTester tester) async {
      await _onPriceStep(tester, draft: _draftFor(ListingOfferType.sale));
      expect(_chips(tester), <String, bool>{_perTon: true, _totalWord: false});
      for (final String word in _timedWords) {
        expect(find.text(word), findsNothing, reason: '$word on an item for sale');
      }
    });

    testWidgets('A SALE sent without a choice says the item\'s own unit; with «الإجمالي» chosen, the total', (WidgetTester tester) async {
      final _ApiWrites api = await _onPriceStep(tester, draft: _draftFor(ListingOfferType.sale));
      expect(await _sendFromPriceStep(tester, api), ListingPriceUnit.perUnit);
      expect(api.published.single.priceLabel, '2,990 ريال / طن');
    });

    testWidgets('A SALE with «الإجمالي» chosen sends the total, and the choice moves as it is tapped', (WidgetTester tester) async {
      final _ApiWrites api = await _onPriceStep(tester, draft: _draftFor(ListingOfferType.sale));
      await tester.tap(find.widgetWithText(ChoiceChip, _totalWord));
      await tester.pump();
      expect(_chips(tester), <String, bool>{_perTon: false, _totalWord: true});
      expect(await _sendFromPriceStep(tester, api), ListingPriceUnit.total);
      // 500 طن at 2,990 «الإجمالي»: the whole lot's price, said so (goods B2), not a bare «ريال» a buyer reads as each.
      expect(api.published.single.priceLabel, '2,990 ريال للكمية كاملة');
    });

    testWidgets('A CLEARANCE and an EXCHANGE are for sale too: no time unit offered', (WidgetTester tester) async {
      for (final ListingOfferType offer in <ListingOfferType>[ListingOfferType.clearance, ListingOfferType.exchange]) {
        final bool any = kListingTypes.values.any((ListingTypeSpec s) => s.offerTypes.contains(offer) && s.units.contains('طن'));
        if (!any) continue;
        await _onPriceStep(tester, draft: _draftFor(offer));
        expect(_chips(tester), <String, bool>{_perTon: true, _totalWord: false}, reason: offer.name);
        await tester.pumpWidget(const SizedBox.shrink());
      }
    });

    testWidgets('A DAILY HIRE: the four periods are offered, «لكل يوم» is chosen, and it is what is sent', (WidgetTester tester) async {
      final _ApiWrites api = await _onPriceStep(tester, draft: _draftFor(ListingOfferType.dailyRent));
      expect(_chips(tester), <String, bool>{_hourWord: false, _dayWord: true, _weekWord: false, _monthWord: false, _perTon: false, _totalWord: false});
      expect(await _sendFromPriceStep(tester, api), ListingPriceUnit.perDay);
    });

    testWidgets('A MONTHLY HIRE: «لكل شهر» is chosen without a tap; a tap on «لكل أسبوع» is what is sent', (WidgetTester tester) async {
      final _ApiWrites api = await _onPriceStep(tester, draft: _draftFor(ListingOfferType.monthlyRent));
      expect(_selected(tester, _monthWord), isTrue);
      await tester.tap(find.widgetWithText(ChoiceChip, _weekWord));
      await tester.pump();
      expect(<bool>[_selected(tester, _weekWord), _selected(tester, _monthWord)], <bool>[true, false]);
      expect(await _sendFromPriceStep(tester, api), ListingPriceUnit.perWeek);
    });

    testWidgets('A «مطلوب» TO BUY keeps no time unit; its budget is the whole', (WidgetTester tester) async {
      final bool any = kListingTypes.values.any((ListingTypeSpec s) => s.offerTypes.contains(ListingOfferType.wantedBuy) && s.units.contains('طن'));
      if (!any) return;
      await _onPriceStep(tester, draft: _draftFor(ListingOfferType.wantedBuy));
      expect(_chips(tester), <String, bool>{_perTon: false, _totalWord: true});
    });

    testWidgets('A CHOICE THE OFFER DOES NOT TAKE is dropped, not sent: a draft that chose «لكل يوم» and then made a sale is a sale priced by its unit',
        (WidgetTester tester) async {
      final _ApiWrites api = await _onPriceStep(tester, draft: _draftFor(ListingOfferType.sale, pick: 'perDay'));
      expect(_chips(tester), <String, bool>{_perTon: true, _totalWord: false});
      expect(await _sendFromPriceStep(tester, api), ListingPriceUnit.perUnit);
    });

    testWidgets('A DRAFT SAVED BEFORE THIS (its old key held «الإجمالي» for a seller who chose nothing) is not read as a choice',
        (WidgetTester tester) async {
      await _onPriceStep(tester, draft: _draftFor(ListingOfferType.sale, oldPriceUnit: 'total'));
      expect(_chips(tester), <String, bool>{_perTon: true, _totalWord: false});
    });

    testWidgets('A DRAFT KEEPS THE SELLER\'S CHOICE: «الإجمالي» chosen, the form closed, the draft opened again', (WidgetTester tester) async {
      await _onPriceStep(tester, draft: _draftFor(ListingOfferType.sale, pick: 'total'));
      expect(_chips(tester), <String, bool>{_perTon: false, _totalWord: true});
    });

    testWidgets('A DRAFT IS SAVED WITH THE CHOICE MADE and with none when none was: the key reads null for a seller who touched nothing',
        (WidgetTester tester) async {
      await _onPriceStep(tester, draft: _draftFor(ListingOfferType.sale));
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      final Map<String, dynamic> kept = jsonDecode(prefs.getString('listingDraft|$_seller')!) as Map<String, dynamic>;
      expect(kept.containsKey('priceUnitPick'), isTrue);
      expect(kept['priceUnitPick'], isNull, reason: 'nothing was chosen: the default is not saved as a choice');
      expect(kept.containsKey('priceUnit'), isFalse);

      await _onPriceStep(tester, draft: kept);
      await tester.tap(find.widgetWithText(ChoiceChip, _totalWord));
      await tester.pump();
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      // A fresh handle: `_open` replaced the mock store, and the one read above is the old store's.
      final Map<String, dynamic> chosen =
          jsonDecode((await SharedPreferences.getInstance()).getString('listingDraft|$_seller')!) as Map<String, dynamic>;
      expect(chosen['priceUnitPick'], 'total');
    });
  });

  group('an edit keeps what the listing was saved with', () {
    testWidgets('A SALE SAVED AS «الإجمالي» stays so — not changed to the default for a new one', (WidgetTester tester) async {
      final _ApiWrites api = await _onPriceStep(tester, existing: _saved(ListingOfferType.sale, ListingPriceUnit.total));
      expect(_chips(tester), <String, bool>{_perTon: false, _totalWord: true});
      expect(await _sendFromPriceStep(tester, api, edit: true), ListingPriceUnit.total);
    });

    testWidgets('A SALE SAVED PER UNIT stays per unit', (WidgetTester tester) async {
      final _ApiWrites api = await _onPriceStep(tester, existing: _saved(ListingOfferType.sale, ListingPriceUnit.perUnit));
      expect(_chips(tester), <String, bool>{_perTon: true, _totalWord: false});
      expect(await _sendFromPriceStep(tester, api, edit: true), ListingPriceUnit.perUnit);
    });

    testWidgets('A HIRE SAVED PER WEEK on a monthly offer stays per week — not the offer\'s own «لكل شهر»', (WidgetTester tester) async {
      final _ApiWrites api = await _onPriceStep(tester, existing: _saved(ListingOfferType.monthlyRent, ListingPriceUnit.perWeek));
      expect(_selected(tester, _weekWord), isTrue);
      expect(await _sendFromPriceStep(tester, api, edit: true), ListingPriceUnit.perWeek);
    });

    testWidgets('A LISTING SAVED WITH NO PRICE (its unit unstated) meets the offer\'s default once a price is typed', (WidgetTester tester) async {
      final _ApiWrites api = await _onPriceStep(tester, existing: _saved(ListingOfferType.sale, ListingPriceUnit.unstated));
      expect(_chips(tester), <String, bool>{_perTon: true, _totalWord: false});
      expect(await _sendFromPriceStep(tester, api, edit: true), ListingPriceUnit.perUnit);
    });

    testWidgets('A MIGRATED SALE SAVED «لكل يوم» KEEPS IT, shown beside the sale\'s own two; and moving it to «لكل وحدة» takes the choice away for good',
        (WidgetTester tester) async {
      final _ApiWrites api = await _onPriceStep(tester, existing: _saved(ListingOfferType.sale, ListingPriceUnit.perDay));
      expect(_chips(tester), <String, bool>{_perTon: false, _totalWord: false, _dayWord: true});
      expect(find.text(_hourWord), findsNothing, reason: 'only the unit it was saved with is kept, not the whole set');
      await tester.tap(find.widgetWithText(ChoiceChip, _perTon));
      await tester.pump();
      expect(_chips(tester), <String, bool>{_perTon: true, _totalWord: false, _dayWord: false});
      expect(await _sendFromPriceStep(tester, api, edit: true), ListingPriceUnit.perUnit);
    });

    testWidgets('THE SAME MIGRATED SALE, left alone, sends «لكل يوم» as it was (the API accepts an unchanged one)', (WidgetTester tester) async {
      final _ApiWrites api = await _onPriceStep(tester, existing: _saved(ListingOfferType.sale, ListingPriceUnit.perDay));
      expect(await _sendFromPriceStep(tester, api, edit: true), ListingPriceUnit.perDay);
    });

    // The review of pwK, N1: the API spares the unit only on the offer the row already holds, so the form keeps it only there.
    testWidgets('THE MIGRATED SALE moved to «تصفية», another sale, loses «لكل يوم» (the API refuses the new pairing) and is priced by its unit; '
        'moved back to «للبيع» the day is the saved choice again', (WidgetTester tester) async {
      final String type = kListingTypes.entries
          .firstWhere((MapEntry<String, ListingTypeSpec> e) =>
              e.value.offerTypes.contains(ListingOfferType.sale) &&
              e.value.offerTypes.contains(ListingOfferType.clearance) &&
              e.value.units.contains('طن') &&
              validateListingSpecs(e.value, ListingOfferType.sale, _filled(e.value, ListingOfferType.sale)) == null &&
              validateListingSpecs(e.value, ListingOfferType.clearance, _filled(e.value, ListingOfferType.sale)) == null)
          .key;
      final _ApiWrites api = await _open(tester, existing: _saved(ListingOfferType.sale, ListingPriceUnit.perDay, type: type));
      await tester.tap(find.widgetWithText(ChoiceChip, ListingOfferType.clearance.label));
      await tester.pump();
      await _next(tester, 2);
      expect(_chips(tester), <String, bool>{_perTon: true, _totalWord: false}, reason: 'another offer: the saved day is not kept');
      expect(find.text(_dayWord), findsNothing);
      // Back on step 0 and back to «للبيع»: the pairing the row holds is whole again.
      for (int i = 0; i < 2; i++) {
        await tester.tap(find.text('السابق'));
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 400));
        await tester.pump(const Duration(milliseconds: 400));
      }
      await tester.tap(find.widgetWithText(ChoiceChip, ListingOfferType.sale.label));
      await tester.pump();
      await _next(tester, 2);
      expect(_chips(tester), <String, bool>{_perTon: false, _totalWord: false, _dayWord: true});
      expect(api.updated, isEmpty);
    });
  });

  group('the API\'s refusal of a time unit on an offer that is not a hire', () {
    test('HAS ITS SENTENCE, in both tables, and it is not the generic line', () {
      const String said = 'السعر لكل ساعة أو يوم أو أسبوع أو شهر للإيجار فقط، اختر السعر لكل وحدة أو الإجمالي';
      expect(kApiMessages['price_unit_not_for_offer'], said);
      expect(kApiConflictMessages['price_unit_not_for_offer'], said);
      expect(
          apiMessage(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'price_unit_not_for_offer', 'field': 'priceUnit'})),
          said);
    });

    testWidgets('A SEND THE SERVER REFUSES that way says it on the form, in its own sentence — not the general one', (WidgetTester tester) async {
      // The form would not send it; a stale build, or a client that did, gets the server's word and the seller reads what to change.
      const String said = 'السعر لكل ساعة أو يوم أو أسبوع أو شهر للإيجار فقط، اختر السعر لكل وحدة أو الإجمالي';
      const String general = 'تعذر إرسال العرض، برجاء المحاولة مرة أخرى';
      final _ApiWrites api = await _open(tester,
          draft: _draftFor(ListingOfferType.sale),
          refuse: const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'price_unit_not_for_offer', 'field': 'priceUnit'}));
      await _next(tester, 4);
      await tester.tap(find.text('إرسال للمراجعة'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 500));
      expect(<int>[find.text(said).evaluate().length, find.text(general).evaluate().length], <int>[1, 0]);
      expect(api.published, isEmpty);
    });
  });
}
