// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// EVERYTHING A PUBLISHER ADDS TO A PROPERTY IS ON ITS PAGE, for the buyer and for the owner (pathwalk F27 and F28, items 18-20;
// owner, 23 Nov 2026: «18-add it 19-fix it 20-fix it this is very imporant anyting the user adds to the property has to be
// displayed of course things that has to be seen by the customers»).
//
//  * every type under every offer it takes: each question the form asks it, once answered, is a row of «المواصفات» in words
//    (the pure walk); and the page itself draws, for every type, the title, the description, the offer, the place, the price
//    and what it is by, «قابل للتفاوض», the area in the type's own words, every answered question, the advertiser's capacity, the
//    REGA licence number and the disclosure of disputes, the photographs' counter, a licence's badge in place of its number;
//  * the owner's page: opened from «عقاراتي»'s row (no description, no specs, no district, one photograph) it reads the advert
//    whole by the owner's own door and draws what a buyer's page draws — without the heart and the red «إخفاء المحتوى», which a
//    listed moderator would also have been offered on his own advert;
//  * the words: «عمر العقار» of a new unit is «جديد», the ground floor «الأرضي», «4,722 ريال/م²» has its thousands comma.
import 'dart:async' show Completer;
import 'dart:io' show File;
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show ByteData, FontLoader;
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data.dart' show ModeratorSession;
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/properties_owner.dart';
import 'package:real_state/data/api/properties_reads.dart';
import 'package:real_state/data/api/properties_writes.dart';
import 'package:real_state/data/api/public_profile_api.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/ui/widgets/properties/property_facts.dart';
import 'package:real_state/data/properties/property_schema.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/property_page.dart';
import 'package:real_state/ui/widgets/moderation/moderation_menu.dart';
import 'package:real_state/ui/widgets/own_content_banner.dart';
import 'package:real_state/ui/widgets/properties/save_property_button.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552170078';
const String _id = '01a0c1d2-0000-7000-8000-00000000aa01';
const String _licence = '7200012345';
final String _future = DateTime.now().add(const Duration(days: 30)).toString();

// -------------------------------------------------------------------------------------------------------- the pure half

/// An answer for [f] that any reader can tell by its words: 7 (or the nearest the question's range allows), 7.5, «نعم», the
/// question's first offered option, its first two options, a text with no digit (a licence's with some).
Object _answerFor(SpecField f) {
  switch (f.kind) {
    case SpecKind.integer:
      return math.max((f.min ?? 0).toInt(), math.min(7, (f.max ?? 7).toInt()));
    case SpecKind.decimal:
      return math.max((f.min ?? 0).toDouble(), math.min(7.5, (f.max ?? 7.5).toDouble()));
    case SpecKind.boolean:
      return true;
    case SpecKind.choice:
      return f.options.firstWhere((String o) => !f.retired.contains(o));
    case SpecKind.multiChoice:
      return f.options.take(2).toList();
    case SpecKind.text:
      return kLicenceSpecBadges.containsKey(f.key) ? 'ر-98765' : 'نص ${f.key}';
  }
}

/// Every question [spec] asks under [offer] answered, the ones that wait on a «نعم» too.
Map<String, dynamic> _answerAll(PropertyTypeSpec spec, PropertyOfferType offer) {
  final Map<String, dynamic> answers = <String, dynamic>{};
  for (int pass = 0; pass < 4; pass++) {
    for (final SpecField f in askedFields(spec, offer, answers)) {
      answers.putIfAbsent(f.key, () => _answerFor(f));
    }
  }
  return answers;
}

/// What [_answerFor] reads as on the page, written out here and not taken from the code under test.
String _wordsOf(SpecField f, Object v) {
  switch (f.kind) {
    case SpecKind.boolean:
      return 'نعم';
    case SpecKind.choice:
    case SpecKind.text:
      return '$v';
    case SpecKind.multiChoice:
      return (v as List<dynamic>).join('، ');
    case SpecKind.integer:
    case SpecKind.decimal:
      final num n = v as num;
      final String s = n == n.roundToDouble() ? '${n.toInt()}' : '$n';
      if (f.key == 'ageYears') return n == 0 ? 'جديد' : (n == 7 ? '7 سنوات' : fail('${f.key} = $n is not a case this oracle knows'));
      if (f.key == 'floorNumber' && n == 0) return 'الأرضي';
      if (f.unit == 'شهر') return n == 7 ? '7 أشهر' : fail('${f.key} = $n is not a case this oracle knows');
      if (f.unit == 'سنة') return n == 7 ? '7 سنوات' : fail('${f.key} = $n is not a case this oracle knows');
      expect(n, lessThan(1000), reason: '${f.key}: a number of a thousand or more is grouped; the oracle keeps to small ones');
      return f.unit == null ? s : '$s ${f.unit}';
  }
}

Property _ad(PropertyTypeSpec spec, PropertyOfferType offer,
    {Map<String, dynamic>? specs, bool disputes = false, String rights = '', String owner = '', num area = 180, num price = 850000,
    bool card = false, String id = _id, String description = 'وصف العقار كما كتبه صاحبه', int photos = 3, String district = 'النرجس'}) {
  final bool wanted = offer.group == PropertyOfferGroup.wanted;
  return Property(
    id: id, title: 'عنوان إعلان ${spec.label}', ownerPhone: owner, ownerName: 'سلطان', date: _future, propertyType: spec.key,
    offerType: offer, description: description, city: 'الرياض', district: district, area: area, price: price, priceNegotiable: true,
    advertiserRole: AdvertiserRole.broker, status: PropertyStatus.approved, expiresAt: _future,
    adLicenseNumber: wanted ? '' : _licence, adLicenseExpiry: wanted ? '' : '2999-01-01', adLicenceChecked: !wanted,
    hasDisputes: disputes, rightsNotes: rights, isCard: card,
    images: wanted ? const <String>[] : <String>[for (int i = 0; i < photos; i++) 'https://img.test/p$i.jpg'],
    specs: specs ?? _answerAll(spec, offer),
  );
}

// -------------------------------------------------------------------------------------------------------- the page

class _Writes implements PropertiesWrites {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Chat implements ChatStore {
  @override
  bool canOpen(ChatParty other) => true;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Owner implements PropertiesOwnerReads {
  @override
  Future<PropertiesPage> fetchByOwner(String phone, {startAfter, int? limit, String? deal}) async => PropertiesPage.end;
  @override
  Future<Property?> fetchMineDetail(String id, {required String phone}) async => null;
}

class _Profiles implements PublicProfileStore {
  @override
  Future<PublicProfile?> load(ProfileDoor door, String key) async => null;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The cubit the page reads: the owner's own door answers [mine], the public one [pub], and each says how often it was asked.
class _Properties extends PropertiesCubit {
  _Properties({this.ownerAnswer, this.publicAnswer, this.mineGate, this.ownsGate}) : super(propertiesWrites: _Writes(), propertiesOwner: _Owner());
  final Property? ownerAnswer;
  final Property? publicAnswer;

  /// The owner's door answers when this completes, when given.
  final Completer<void>? mineGate;

  /// GET /me/properties/:id (is it the viewer's?) answers with this when it completes; at once with «no» when not given.
  final Completer<bool>? ownsGate;
  final List<String> asked = <String>[];

  @override
  Future<Property?> mineDetail(String id) async {
    asked.add('mine');
    await mineGate?.future;
    return ownerAnswer;
  }

  @override
  Future<Property?> loadById(String id) async {
    asked.add('public');
    return publicAnswer;
  }

  @override
  Future<List<Property>> loadSimilar(Property property) async => const <Property>[];
  @override
  Future<bool> ownsOnServer(String id) async => ownsGate == null ? false : await ownsGate!.future;
}

Future<_Properties> _pump(WidgetTester tester, Property page,
    {Property? mine, Property? pub, String? phone, Completer<void>? mineGate, Completer<bool>? ownsGate, double width = 400, double textScale = 1}) async {
  userPhone = phone ?? '+966552160051';
  isGuestUser = false;
  final _Properties properties = _Properties(ownerAnswer: mine, publicAnswer: pub, mineGate: mineGate, ownsGate: ownsGate);
  final UsersCubit users = UsersCubit();
  final ChatCubit chat = ChatCubit(store: _Chat());
  properties.bind(phone ?? '+966552160051');
  addTearDown(chat.close);
  addTearDown(properties.close);
  addTearDown(users.close);
  // Tall, so a lazily built ListView builds every section: absence below the fold must not read as absence.
  tester.view.physicalSize = Size(width * 3, 7000 * 3);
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
          child: PropertyPage(key: UniqueKey(), property: page, profiles: _Profiles()),
        ),
      ),
    ),
  ));
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
  return properties;
}

Finder _row(String key) => find.byKey(ValueKey<String>('propertySpec-$key'));

/// [label] and [value] together on one row of the card.
void _expectRow(String key, String label, String value, {required String why}) {
  expect(_row(key), findsOneWidget, reason: '$why: no row for «$label»');
  expect(find.descendant(of: _row(key), matching: find.text(label)), findsOneWidget, reason: '$why: the row for «$label» has another label');
  expect(find.descendant(of: _row(key), matching: find.text(value)), findsOneWidget, reason: '$why: «$label» is not «$value»');
}

/// The offers the widget walk takes of a type: its first, its first rental and its first «مطلوب», when it has them (the pure
/// walk takes every one).
List<PropertyOfferType> _offersToDraw(PropertyTypeSpec spec) => <PropertyOfferType>{
      spec.offerTypes.first,
      ...spec.offerTypes.where((PropertyOfferType o) => o.group == PropertyOfferGroup.rent).take(1),
      ...spec.offerTypes.where((PropertyOfferType o) => o.group == PropertyOfferGroup.wanted).take(1),
    }.toList();

void main() {
  setUpAll(() async {
    // The app's own font, under the default family too: the test font draws every glyph a full em wide, which would lay out a
    // page no phone draws (as test/card_overall_stars_test.dart does).
    final ByteData font = ByteData.sublistView(File('assets/fonts/font.ttf').readAsBytesSync());
    for (final String family in <String>['font', 'Roboto']) {
      await (FontLoader(family)..addFont(Future<ByteData>.value(font))).load();
    }
  });
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    isGuestUser = false;
  });
  tearDown(ModeratorSession.instance.forget);

  group('the words', () {
    test('thousands are grouped with a comma, the way the price is', () {
      expect(groupThousands(4722), '4,722');
      expect(groupThousands(999), '999');
      expect(groupThousands(1000), '1,000');
      expect(groupThousands(1500000), '1,500,000');
      expect(groupThousands(1500000.5), '1,500,000.5');
      expect(groupThousands(12.5), '12.5');
      expect(groupThousands(0), '0');
    });

    test('«عمر العقار» of a new unit is «جديد», not «0 سنة»; the years are counted the Arabic way', () {
      expect(ageWords(0), 'جديد');
      expect(ageWords(1), 'سنة واحدة');
      expect(ageWords(2), 'سنتان');
      expect(ageWords(7), '7 سنوات');
      expect(ageWords(12), '12 سنة');
      final SpecField age = kPropertyTypes['apartment']!.fields.firstWhere((SpecField f) => f.key == 'ageYears');
      expect(specValueWords(age, 0), 'جديد');
      expect(specValueWords(age, 5), '5 سنوات');
    });

    test('the ground floor is «الأرضي» (the form says to write 0 for it), any other floor its number; a «لا» and an empty answer draw nothing', () {
      final SpecField floor = kPropertyTypes['apartment']!.fields.firstWhere((SpecField f) => f.key == 'floorNumber');
      expect(specValueWords(floor, 0), 'الأرضي');
      expect(specValueWords(floor, 3), '3');
      final SpecField lift = kPropertyTypes['apartment']!.fields.firstWhere((SpecField f) => f.key == 'elevator');
      expect(specValueWords(lift, true), 'نعم');
      expect(specValueWords(lift, false), isNull);
      final SpecField utilities = kPropertyTypes['villa']!.fields.firstWhere((SpecField f) => f.key == 'utilities');
      expect(specValueWords(utilities, <String>['كهرباء', 'ماء']), 'كهرباء، ماء');
      expect(specValueWords(utilities, <String>[]), isNull);
      expect(specValueWords(utilities, null), isNull);
    });

    test('an income and a price in the thousands are grouped, with their unit', () {
      final SpecField income = kPropertyTypes['residentialBuilding']!.fields.firstWhere((SpecField f) => f.key == 'annualIncome');
      expect(specValueWords(income, 1500000), '1,500,000 ريال');
      final SpecField months = kRentFields.firstWhere((SpecField f) => f.key == 'minimumTermMonths');
      expect(specValueWords(months, 3), '3 أشهر');
      expect(specValueWords(months, 12), '12 شهرًا');
      expect(specValueWords(months, 1), 'شهر واحد');
    });

    test('4722 riyals a metre reads «4,722 ريال/م²»; none for a type with no area, or an unstated price or area', () {
      final PropertyTypeSpec flat = kPropertyTypes['apartment']!;
      expect(pricePerMeterWords(_ad(flat, PropertyOfferType.sale, area: 180, price: 850000)), '4,722 ريال/م²');
      expect(pricePerMeterWords(_ad(flat, PropertyOfferType.sale, area: 0)), isNull);
      expect(pricePerMeterWords(_ad(flat, PropertyOfferType.sale, price: 0)), isNull);
      expect(pricePerMeterWords(_ad(kPropertyTypes['bedSpace']!, PropertyOfferType.monthlyRent)), isNull);
    });

    test('by the metre for a SALE and a YEARLY rent («ريال/م² سنويًا») — not a daily or monthly rent, a تقبيل, a partnership, or a «مطلوب»',
        () {
      final PropertyTypeSpec shop = kPropertyTypes['shop']!;
      String? at(PropertyOfferType o) => pricePerMeterWords(_ad(shop, o, area: 100, price: 450000));
      expect(at(PropertyOfferType.sale), '4,500 ريال/م²');
      expect(at(PropertyOfferType.offPlanSale), '4,500 ريال/م²');
      expect(at(PropertyOfferType.auction), '4,500 ريال/م²', reason: 'its opening price, over the area');
      expect(at(PropertyOfferType.yearlyRent), '4,500 ريال/م² سنويًا');
      expect(at(PropertyOfferType.investment), '4,500 ريال/م² سنويًا', reason: 'a rent by the year');
      for (final PropertyOfferType none in <PropertyOfferType>[
        PropertyOfferType.dailyRent, PropertyOfferType.monthlyRent, PropertyOfferType.keyMoney, PropertyOfferType.partnership,
        PropertyOfferType.wantedBuy, PropertyOfferType.wantedRent,
      ]) {
        expect(at(none), isNull, reason: none.name);
      }
    });

    test('the openings are counted the Arabic way and grouped in thousands', () {
      expect(<String>[for (final int n in <int>[0, 1, 2, 3, 10, 11, 12, 99, 100, 102, 103, 111, 1200, 1003, 1000000]) viewsWords(n)], <String>[
        '0 مشاهدة', 'مشاهدة واحدة', 'مشاهدتان', '3 مشاهدات', '10 مشاهدات', '11 مشاهدة', '12 مشاهدة', '99 مشاهدة', '100 مشاهدة',
        '102 مشاهدة', '103 مشاهدات', '111 مشاهدة', '1,200 مشاهدة', '1,003 مشاهدات', '1,000,000 مشاهدة',
      ]);
    });

    test('a minimum term of 0 months is not drawn; «عمر العقار» 0 of a USED property is «أقل من سنة», never «جديد» beside «مستعمل»', () {
      final SpecField months = kRentFields.firstWhere((SpecField f) => f.key == 'minimumTermMonths');
      expect(specValueWords(months, 0), isNull);
      expect(specValueWords(months, 6), '6 أشهر');
      final PropertyTypeSpec flat = kPropertyTypes['apartment']!;
      String? ageOf(String condition, num age) => propertyFacts(_ad(flat, PropertyOfferType.sale, specs: <String, dynamic>{
            'condition': condition, 'ageYears': age,
          })).where((PropertyFact f) => f.key == 'ageYears').map((PropertyFact f) => f.value).firstOrNull;
      expect(ageOf('مستعمل', 0), 'أقل من سنة');
      expect(ageOf('جديد', 0), 'جديد');
      expect(ageOf('مستعمل', 5), '5 سنوات');
      expect(ageOf('جديد', 5), '5 سنوات');
      final SpecField age = flat.fields.firstWhere((SpecField f) => f.key == 'ageYears');
      expect(specValueWords(age, 0, used: true), 'أقل من سنة');
      expect(specValueWords(age, 0), 'جديد', reason: 'with no condition said, as before');
    });
  });

  group('every question the form asks is a row of «المواصفات»: every type, every offer it takes', () {
    test('CONTROL: the catalogue is the whole one — 45+ types, and a type per group', () {
      expect(kPropertyTypes.length, greaterThanOrEqualTo(45));
      expect(<PropertyGroup>{for (final PropertyTypeSpec t in kPropertyTypes.values) t.group}, PropertyGroup.values.toSet());
    });

    test('each answered question has its row, in words, after the area, in the catalogue\'s order — and nothing else but a licence\'s '
        'number is held back', () {
      int checked = 0;
      for (final PropertyTypeSpec spec in kPropertyTypes.values) {
        for (final PropertyOfferType offer in spec.offerTypes) {
          final String why = '${spec.key} under ${offer.name}';
          final Map<String, dynamic> answers = _answerAll(spec, offer);
          final List<PropertyFact> facts = propertyFacts(_ad(spec, offer, specs: answers));
          final List<SpecField> asked = askedFields(spec, offer, answers);
          final List<String> expectedKeys = <String>[
            if (spec.area != null) 'area',
            for (final SpecField f in asked)
              if (!(kLicenceSpecBadges.containsKey(f.key) && licenceNumberGiven(answers[f.key]))) f.key,
          ];
          expect(<String>[for (final PropertyFact f in facts) f.key], expectedKeys, reason: why);
          for (final PropertyFact fact in facts) {
            if (fact.key == 'area') {
              final AreaQuestion q = offer.group == PropertyOfferGroup.wanted ? kWantedArea : spec.area!;
              expect(<String>[fact.label, fact.value], <String>[q.label, '180 م²'], reason: why);
              continue;
            }
            final SpecField f = asked.firstWhere((SpecField q) => q.key == fact.key);
            expect(<String>[fact.label, fact.value], <String>[f.label, _wordsOf(f, answers[f.key] as Object)], reason: why);
            checked++;
          }
        }
      }
      expect(checked, greaterThan(1500), reason: 'CONTROL: the walk did walk');
    });

    test('a moderator reads a licence\'s number in the table, as before; nobody else does', () {
      final PropertyTypeSpec spec = kPropertyTypes['villa']!;
      final Property ad = _ad(spec, PropertyOfferType.sale);
      expect(ad.specs['buildingPermit'], 'ر-98765');
      expect(propertyFacts(ad).any((PropertyFact f) => f.key == 'buildingPermit'), isFalse);
      expect(propertyFacts(ad, licenceNumbers: true).where((PropertyFact f) => f.key == 'buildingPermit').single.value, 'ر-98765');
    });

    test('the area is the type\'s own question: «مساحة الشقة», «مساحة الأرض»; «المساحة المطلوبة تقريبًا» when wanted; none for a bed, a bay, '
        'a board — whatever an old advert holds', () {
      String? areaLabel(String type, PropertyOfferType offer) {
        final List<PropertyFact> f = propertyFacts(_ad(kPropertyTypes[type]!, offer, specs: const <String, dynamic>{}));
        return f.where((PropertyFact x) => x.key == 'area').map((PropertyFact x) => x.label).firstOrNull;
      }

      expect(areaLabel('apartment', PropertyOfferType.sale), 'مساحة الشقة');
      expect(areaLabel('villa', PropertyOfferType.sale), 'مساحة الأرض');
      expect(areaLabel('apartment', PropertyOfferType.wantedBuy), 'المساحة المطلوبة تقريبًا');
      expect(areaLabel('bedSpace', PropertyOfferType.monthlyRent), isNull);
      expect(areaLabel('parking', PropertyOfferType.sale), isNull);
      expect(areaLabel('adSpace', PropertyOfferType.sale), isNull);
      expect(propertyFacts(_ad(kPropertyTypes['apartment']!, PropertyOfferType.sale, area: 0, specs: const <String, dynamic>{})), isEmpty,
          reason: 'an unstated area is not drawn as «0 م²»');
    });
  });

  group('the page draws every field a customer should see, for every type', () {
    for (final PropertyTypeSpec spec in kPropertyTypes.values) {
      for (final PropertyOfferType offer in _offersToDraw(spec)) {
        testWidgets('${spec.label} (${spec.key}) · ${offer.label}', (WidgetTester tester) async {
          final bool wanted = offer.group == PropertyOfferGroup.wanted;
          final Map<String, dynamic> answers = _answerAll(spec, offer);
          final Property ad = _ad(spec, offer, specs: answers);
          await _pump(tester, ad);
          final String why = '${spec.key} · ${offer.name}';

          // The headline, the place and the price.
          expect(find.text(ad.title), findsOneWidget, reason: why);
          expect(find.text('وصف العقار كما كتبه صاحبه'), findsOneWidget, reason: '$why: the description');
          expect(find.text('الرياض — النرجس'), findsOneWidget, reason: '$why: the place');
          expect(find.text('850,000'), findsOneWidget, reason: '$why: the price');
          expect(find.text(offer.priceUnitLabel), findsOneWidget, reason: '$why: what the price is by');
          expect(find.text('قابل للتفاوض'), findsOneWidget, reason: '$why: negotiable');
          expect(find.text('الميزانية'), wanted ? findsOneWidget : findsNothing, reason: '$why: a seeker\'s amount is a budget');
          // By the metre: a sale and a yearly rent only, and never for a type with no area (the owner, 23 Nov 2026).
          final bool byTheMetre = spec.area != null && <PropertyOfferType>{
            PropertyOfferType.sale, PropertyOfferType.offPlanSale, PropertyOfferType.auction, PropertyOfferType.yearlyRent, PropertyOfferType.investment,
          }.contains(offer);
          expect(find.byKey(const ValueKey<String>('propertyPricePerMeter')), byTheMetre ? findsOneWidget : findsNothing,
              reason: '$why: by the metre');

          // The specs card: the area, then each answered question, each with its words.
          if (spec.area != null) {
            _expectRow('area', (wanted ? kWantedArea : spec.area!).label, '180 م²', why: why);
          } else {
            expect(_row('area'), findsNothing, reason: '$why: this type asks no area');
          }
          for (final SpecField f in askedFields(spec, offer, answers)) {
            if (kLicenceSpecBadges.containsKey(f.key)) {
              // A licence is a badge to a viewer, never its number.
              expect(find.text(kLicenceSpecBadges[f.key]!), findsWidgets, reason: '$why: ${f.key}\'s badge');
              expect(_row(f.key), findsNothing, reason: '$why: ${f.key}\'s number is not a viewer\'s');
              expect(find.textContaining('98765'), findsNothing, reason: '$why: a licence number on a viewer\'s page');
              continue;
            }
            _expectRow(f.key, f.label, _wordsOf(f, answers[f.key] as Object), why: why);
          }

          // The advertiser, the REGA licence, the disclosure of disputes.
          expect(find.textContaining(AdvertiserRole.broker.label), findsOneWidget, reason: '$why: the advertiser\'s capacity');
          expect(find.text(_licence), wanted ? findsNothing : findsOneWidget, reason: '$why: REGA\'s ad licence number, on every property ad');
          expect(find.text('لا يوجد — بإفصاح المعلن'), wanted ? findsNothing : findsOneWidget, reason: '$why: the disclosure of disputes');

          // The photographs.
          expect(find.text('1 / 3'), wanted ? findsNothing : findsOneWidget, reason: '$why: the photograph counter');
        });
      }
    }
  });

  group('the disclosure of disputes, said either way', () {
    final PropertyTypeSpec flat = kPropertyTypes['apartment']!;

    testWidgets('declared: the note names what, and the «لا يوجد» line is not drawn', (WidgetTester tester) async {
      await _pump(tester, _ad(flat, PropertyOfferType.sale, disputes: true, rights: 'رهن لصالح بنك'));
      expect(find.text('نزاع أو حقوق على العقار: رهن لصالح بنك'), findsOneWidget);
      expect(find.text('لا يوجد — بإفصاح المعلن'), findsNothing);
    });

    testWidgets('declared with no words: the plain statement', (WidgetTester tester) async {
      await _pump(tester, _ad(flat, PropertyOfferType.sale, disputes: true));
      expect(find.text('أفصح المعلن عن وجود نزاع أو حقوق مرتبطة بهذا العقار.'), findsOneWidget);
    });

    testWidgets('none declared: «لا يوجد — بإفصاح المعلن» under «نزاع أو حقوق على العقار»', (WidgetTester tester) async {
      await _pump(tester, _ad(flat, PropertyOfferType.sale));
      expect(find.text('نزاع أو حقوق على العقار: '), findsOneWidget);
      expect(find.text('لا يوجد — بإفصاح المعلن'), findsOneWidget);
    });

    testWidgets('a board\'s card has no such field, so it claims nothing until the advert is read whole', (WidgetTester tester) async {
      await _pump(tester, _ad(flat, PropertyOfferType.sale, card: true));
      expect(find.text('لا يوجد — بإفصاح المعلن'), findsNothing, reason: 'the card was never asked: «لا يوجد» would be invented');
    });
  });

  group('the price line wraps instead of overflowing, at any text size and on a small phone', () {
    for (final (double width, double scale) in <(double, double)>[(360, 1.0), (360, 1.3), (360, 1.6), (360, 2.0), (300, 1.0), (300, 2.0)]) {
      for (final PropertyOfferType offer in <PropertyOfferType>[
        PropertyOfferType.sale, PropertyOfferType.dailyRent, PropertyOfferType.wantedBuy, PropertyOfferType.yearlyRent,
      ]) {
        testWidgets('${offer.name} · 45,000,000 on a $width phone at text ×$scale: negotiable, per metre, the budget — no overflow',
            (WidgetTester tester) async {
          final PropertyTypeSpec spec = kPropertyTypes['apartment']!;
          await _pump(tester, _ad(spec, offer, price: 45000000, area: 120), width: width, textScale: scale);
          expect(tester.takeException(), isNull, reason: 'the price line overflowed');
          expect(find.text('45,000,000'), findsOneWidget);
          expect(find.text('قابل للتفاوض'), findsOneWidget);
        });
      }
    }
  });

  group('the openings, and the short window before the server says whose the advert is', () {
    final PropertyTypeSpec flat = kPropertyTypes['apartment']!;

    testWidgets('the page counts its openings in Arabic: «مشاهدة واحدة», «3 مشاهدات», «1,200 مشاهدة»', (WidgetTester tester) async {
      for (final (int n, String words) in <(int, String)>[(1, 'مشاهدة واحدة'), (2, 'مشاهدتان'), (3, '3 مشاهدات'), (1200, '1,200 مشاهدة')]) {
        final Property ad = _ad(flat, PropertyOfferType.sale)..views = n;
        await _pump(tester, ad);
        expect(find.text(words), findsOneWidget, reason: '$n');
      }
    });

    testWidgets('an advert of one\'s own opened from the board (the row names no owner): no heart, and for a listed moderator no «إخفاء المحتوى», '
        'until the server answers; then «no» draws both for a stranger\'s and «yes» draws neither', (WidgetTester tester) async {
      ModeratorSession.instance.standing(listed: true, elevated: false);
      final Completer<bool> gate = Completer<bool>();
      await _pump(tester, _ad(flat, PropertyOfferType.sale, card: true, specs: const <String, dynamic>{}), ownsGate: gate);
      expect(find.byType(SavePropertyButton), findsNothing, reason: 'not known yet whose it is');
      expect(find.byKey(const ValueKey<String>('moderator-takedown')), findsNothing);
      gate.complete(false);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.byType(SavePropertyButton), findsOneWidget, reason: 'a stranger\'s: both are drawn once it is known');
      expect(find.byKey(const ValueKey<String>('moderator-takedown')), findsOneWidget);
    });

    testWidgets('the server\'s «yes» keeps both away for good', (WidgetTester tester) async {
      ModeratorSession.instance.standing(listed: true, elevated: false);
      final Completer<bool> gate = Completer<bool>();
      await _pump(tester, _ad(flat, PropertyOfferType.sale, card: true, specs: const <String, dynamic>{}), ownsGate: gate);
      gate.complete(true);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.byType(SavePropertyButton), findsNothing);
      expect(find.byKey(const ValueKey<String>('moderator-takedown')), findsNothing);
      expect(find.byType(OwnContentBanner), findsOneWidget);
    });

    testWidgets('the hold: the report menu waits with the heart, «مراسلة» does not; «no» draws the menu, and silence for 3 s draws '
        'the rest as for a stranger\'s — a late «yes» takes them all away again, «مراسلة» too', (WidgetTester tester) async {
      ModeratorSession.instance.standing(listed: true, elevated: false);
      final Completer<bool> gate = Completer<bool>();
      await _pump(tester, _ad(flat, PropertyOfferType.sale, card: true, specs: const <String, dynamic>{}), ownsGate: gate);
      await tester.pump(const Duration(seconds: 2));
      expect(find.byType(SavePropertyButton), findsNothing, reason: 'inside the hold');
      expect(find.byKey(const ValueKey<String>('moderator-takedown')), findsNothing);
      expect(find.byType(ModerationMenu), findsNothing);
      expect(find.text('مراسلة'), findsOneWidget, reason: '«مراسلة» is a buyer\'s main action: not held');
      await tester.pump(const Duration(seconds: 2));
      await tester.pump();
      expect(find.byType(SavePropertyButton), findsOneWidget, reason: 'the server is silent: a dead network must not hold a stranger\'s ad back');
      expect(find.byKey(const ValueKey<String>('moderator-takedown')), findsOneWidget);
      expect(find.byType(ModerationMenu), findsOneWidget);
      expect(find.text('مراسلة'), findsOneWidget);
      gate.complete(true);
      await tester.pump(const Duration(milliseconds: 200));
      expect(find.byType(SavePropertyButton), findsNothing, reason: 'the server later says it is his');
      expect(find.byKey(const ValueKey<String>('moderator-takedown')), findsNothing);
      expect(find.text('مراسلة'), findsNothing);
      expect(find.byType(OwnContentBanner), findsOneWidget);
    });

    testWidgets('«مراسلة» is drawn on the FIRST frame of a stranger\'s advert opened from the board, before the server says anything; '
        'the report menu comes with «no», and «yes» takes «مراسلة» away', (WidgetTester tester) async {
      final Completer<bool> gate = Completer<bool>();
      userPhone = '+966552160051';
      isGuestUser = false;
      final _Properties properties = _Properties(ownsGate: gate)..bind('+966552160051');
      final UsersCubit users = UsersCubit();
      final ChatCubit chat = ChatCubit(store: _Chat());
      addTearDown(chat.close);
      addTearDown(properties.close);
      addTearDown(users.close);
      tester.view.physicalSize = const Size(400 * 3, 7000 * 3);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: MultiBlocProvider(
              providers: <BlocProvider<dynamic>>[
                BlocProvider<PropertiesCubit>.value(value: properties),
                BlocProvider<UsersCubit>.value(value: users),
                BlocProvider<ChatCubit>.value(value: chat),
              ],
              child: PropertyPage(property: _ad(flat, PropertyOfferType.sale, card: true, specs: const <String, dynamic>{}), profiles: _Profiles()),
            ),
          ),
        ),
      ));
      // ONE frame: nothing the server could have said has arrived.
      expect(find.text('مراسلة'), findsOneWidget, reason: 'the first frame, with the server silent');
      expect(find.byType(ModerationMenu), findsNothing, reason: 'the report menu is still held');
      gate.complete(true);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 200));
      expect(find.text('مراسلة'), findsNothing, reason: 'the server says it is his');
    });

    testWidgets('the answer «no» inside the hold draws the report menu at once, and «مراسلة» stays', (WidgetTester tester) async {
      final Completer<bool> gate = Completer<bool>();
      await _pump(tester, _ad(flat, PropertyOfferType.sale, card: true, specs: const <String, dynamic>{}), ownsGate: gate);
      expect(find.byType(ModerationMenu), findsNothing);
      expect(find.text('مراسلة'), findsOneWidget);
      gate.complete(false);
      await tester.pump(const Duration(milliseconds: 200));
      expect(find.byType(ModerationMenu), findsOneWidget);
      expect(find.text('مراسلة'), findsOneWidget);
    });

    testWidgets('nobody signed in has no advert of his own to wait for: the heart is drawn at once', (WidgetTester tester) async {
      final Completer<bool> gate = Completer<bool>();
      await _pump(tester, _ad(flat, PropertyOfferType.sale, card: true, specs: const <String, dynamic>{}), ownsGate: gate, phone: '');
      expect(find.byType(SavePropertyButton), findsOneWidget);
    });
  });

  group('the owner\'s page is what a buyer\'s is, less what makes no sense on one\'s own ad', () {
    final PropertyTypeSpec flat = kPropertyTypes['apartment']!;
    // «عقاراتي»'s row: no description, no specs, no district, no negotiable flag, one photograph, area 0.
    Property row() => Property(
        id: _id, title: 'عنوان إعلان شقة', ownerPhone: _me, ownerName: '', date: _future, propertyType: 'apartment',
        offerType: PropertyOfferType.sale, price: 850000, status: PropertyStatus.approved, expiresAt: _future, adLicenseNumber: _licence,
        adLicenseExpiry: '2999-01-01', adLicenceChecked: true, images: const <String>['https://img.test/p0.jpg'], isCard: true);
    // GET /me/properties/:id, read the way the app reads it.
    Property whole() => _ad(flat, PropertyOfferType.sale, owner: _me, specs: const <String, dynamic>{
          'rooms': 3, 'bathrooms': 2, 'floorNumber': 0, 'ageYears': 0, 'elevator': true, 'condition': 'جديد',
        });

    testWidgets('opened from «عقاراتي»\'s row it reads the owner\'s door, draws description, specs, district, «قابل للتفاوض», the '
        'counter — and offers no heart, no «إخفاء المحتوى» (even to a listed moderator), no «مراسلة»', (WidgetTester tester) async {
      ModeratorSession.instance.standing(listed: true, elevated: false);
      final _Properties cubit = await _pump(tester, row(), mine: whole(), phone: _me);
      expect(cubit.asked, <String>['mine'], reason: 'the owner\'s own door, once, and not the public one first');
      expect(find.text('وصف العقار كما كتبه صاحبه'), findsOneWidget);
      expect(find.text('الرياض — النرجس'), findsOneWidget);
      expect(find.text('قابل للتفاوض'), findsOneWidget);
      expect(find.text('1 / 3'), findsOneWidget);
      _expectRow('area', 'مساحة الشقة', '180 م²', why: 'the owner');
      _expectRow('rooms', 'عدد غرف النوم', '3', why: 'the owner');
      _expectRow('floorNumber', 'الدور', 'الأرضي', why: 'the owner');
      _expectRow('ageYears', 'عمر العقار', 'جديد', why: 'the owner');
      expect(find.byType(SavePropertyButton), findsNothing);
      expect(find.byKey(const ValueKey<String>('moderator-takedown')), findsNothing);
      expect(find.byType(OwnContentBanner), findsOneWidget);
      expect(find.text('مراسلة'), findsNothing);
    });

    testWidgets('CONTROL: the same advert on a buyer\'s page has the heart, and a listed moderator\'s has «إخفاء المحتوى»; '
        'the public door is the one asked', (WidgetTester tester) async {
      ModeratorSession.instance.standing(listed: true, elevated: false);
      final Property card = _ad(flat, PropertyOfferType.sale, card: true, specs: const <String, dynamic>{}, description: '', photos: 1);
      final _Properties cubit = await _pump(tester, card, pub: whole().copyForTest(owner: ''));
      expect(cubit.asked, <String>['public']);
      expect(find.byType(SavePropertyButton), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('moderator-takedown')), findsOneWidget);
      expect(find.text('وصف العقار كما كتبه صاحبه'), findsOneWidget);
      _expectRow('area', 'مساحة الشقة', '180 م²', why: 'the buyer');
    });

    testWidgets('the owner\'s door failing and the public one answering does not make the page a stranger\'s', (WidgetTester tester) async {
      final _Properties cubit = await _pump(tester, row(), mine: null, pub: whole().copyForTest(owner: ''), phone: _me);
      expect(cubit.asked, <String>['mine', 'public']);
      expect(find.text('وصف العقار كما كتبه صاحبه'), findsOneWidget);
      expect(find.byType(SavePropertyButton), findsNothing, reason: 'the row was theirs; a read from the public door names no owner');
      expect(find.byType(OwnContentBanner), findsOneWidget);
    });

    testWidgets('while the owner\'s door has not answered, the row is drawn and nothing is claimed for it', (WidgetTester tester) async {
      final Completer<void> gate = Completer<void>();
      await _pump(tester, row(), mine: whole(), phone: _me, mineGate: gate);
      expect(find.text('عنوان إعلان شقة'), findsOneWidget);
      expect(find.text('وصف العقار كما كتبه صاحبه'), findsNothing);
      expect(find.text('لا يوجد — بإفصاح المعلن'), findsNothing, reason: 'the row was never asked about disputes');
      gate.complete();
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.text('وصف العقار كما كتبه صاحبه'), findsOneWidget);
    });
  });
}

extension on Property {
  /// The advert as the public door serves it: the same fields, no owner.
  Property copyForTest({required String owner}) => Property.fromJson(<String, dynamic>{...toJson(), 'ownerPhone': owner}, id: id);
}
