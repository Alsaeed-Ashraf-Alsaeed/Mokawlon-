// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The goods publish form, walked as a seller walks it (goods plan B4): opened empty, over a draft it restores, or over a good being edited; a chip tapped, a field typed
// in, «التالي», the send. Shared by the tests of step 1, step 3, the draft and the edit, so each says what it checks and not how the form is opened.
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/listings_owner.dart';
import 'package:real_state/data/api/listings_writes.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/marketplace/listing_form_plan.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/listing_form_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String kSeller = '+966552170078';

/// The photograph a draft already holds, uploaded.
const Map<String, String> kDraftPhoto = <String, String>{
  'url': 'https://files.test/a.webp',
  'uploadId': '01a0c1d2-0000-7000-8000-000000000001',
};

/// What a draft holds when nothing of step 1, 2 or 3 is picked yet: the place, the title and a photograph, so a walk can reach the send by chips alone.
Map<String, dynamic> placeAndTitleDraft({String title = 'عرض اختبار للنموذج', bool photo = true}) => <String, dynamic>{
      'savedAt': DateTime.now().toString(),
      'city': 'الرياض',
      'title': title,
      if (photo) 'images': <Map<String, String>>[kDraftPhoto],
    };

/// A seller's answer to every required question of [spec] under [offer] at step 2: the first allowed answer. For a draft or a saved good.
Map<String, dynamic> filledSpecs(ListingTypeSpec spec, ListingOfferType offer) => <String, dynamic>{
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

/// The API's writes: what was sent, and a refusal when there is one.
class ApiWrites implements ListingsWrites {
  /// [refuseOnce]: the first write is refused with [refuse] and every later one is taken (a refusal the form answers, then a save).
  ApiWrites({Object? refuse, this.refuseOnce = false}) : _refuse = refuse;
  Object? _refuse;
  Object? get refuse => _refuse;
  final bool refuseOnce;
  final List<Listing> published = <Listing>[];
  final List<Listing> updated = <Listing>[];
  /// Every good handed to a write, a refused one included.
  final List<Listing> tried = <Listing>[];

  void _maybeRefuse(Listing listing) {
    tried.add(listing);
    final Object? r = _refuse;
    if (r == null) return;
    if (refuseOnce) _refuse = null;
    throw r;
  }

  @override
  Future<String> publish(Listing listing) async {
    _maybeRefuse(listing);
    published.add(listing);
    return 'L${published.length}';
  }

  @override
  Future<ListingStatus> updateContent(Listing listing) async {
    _maybeRefuse(listing);
    updated.add(listing);
    return ListingStatus.pending;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

UserModel testUser() => UserModel(
      name: 'مورد', location: 'الرياض', date: '', serial: '', services: <dynamic>[], comments: <dynamic>[], phone: kSeller, stars: '',
      wasCustomer: true, jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '', hourlyRate: '', goods: <dynamic>[],
      projects: <dynamic>[], aboutMe: '',
    );

/// The session a walk runs in, put back after it: call from `setUp` / `tearDown` of the file.
class GoodsFormSession {
  GoodsFormSession() : _phone = userPhone, _guest = isGuestUser;
  final String? _phone;
  final bool _guest;
  void restore() {
    userPhone = _phone;
    isGuestUser = _guest;
  }
}

/// The form on its first step: empty, over a [draft] it restores, or over [existing] being edited. Tall, so every chip of a step is built and drawn; the
/// design size is the view's own, so nothing is scaled.
///
/// [screen] is the view in logical pixels (800 x 2600 by default, tall, so nothing needs a scroll). A test of what the form scrolls to gives a SHORT one, which
/// is also the design size, so nothing is scaled and a pixel is a pixel. [openOnStep] opens the form on a later step than the first (a send's problem in a step
/// already passed cannot be made by tapping). [localized]: the Material words of Arabic are loaded, for a test that opens a Material date picker.
///
/// [refuseOnce]: [refuse] answers the first write only. [owner]: the seller's own reads (the edit's read again after `taken_since`).
Future<ApiWrites> openGoodsForm(WidgetTester tester, {Map<String, dynamic>? draft, Listing? existing, Object? refuse, bool refuseOnce = false,
    ListingsOwnerReads? owner, Map<String, Object>? prefs, Size screen = const Size(800, 2600), int openOnStep = 0, bool localized = false}) async {
  tester.view.physicalSize = screen * 2;
  tester.view.devicePixelRatio = 2;
  addTearDown(tester.view.reset);
  userPhone = kSeller;
  isGuestUser = false;
  SharedPreferences.setMockInitialValues(<String, Object>{
    if (draft != null) 'listingDraft|$kSeller': jsonEncode(draft),
    ...?prefs,
  });
  final ApiWrites api = ApiWrites(refuse: refuse, refuseOnce: refuseOnce);
  final ListingsCubit cubit = ListingsCubit(listingsWrites: api, listingsOwner: owner);
  cubit.bind(kSeller);
  final UsersCubit users = UsersCubit();
  addTearDown(cubit.close);
  addTearDown(users.close);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: screen,
    builder: (BuildContext context, Widget? _) => MaterialApp(
      locale: const Locale('ar'),
      // [localized]: a test that opens a Material picker (the date picker) needs the Material words of the language it is drawn in.
      localizationsDelegates: localized ? GlobalMaterialLocalizations.delegates : null,
      supportedLocales: localized ? const <Locale>[Locale('ar'), Locale('en')] : const <Locale>[Locale('en', 'US')],
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: MultiBlocProvider(
          providers: <BlocProvider<dynamic>>[
            BlocProvider<ListingsCubit>.value(value: cubit),
            BlocProvider<UsersCubit>.value(value: users),
          ],
          child: ListingFormPage(user: testUser(), existing: existing, openOnStep: openOnStep),
        ),
      ),
    ),
  ));
  if (openOnStep == 0) {
    await tester.pumpAndSettle();
  } else {
    // A form opened on the last step holds a photograph, and a photograph never stops animating: frames, not settling.
    for (int i = 0; i < 8; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }
  return api;
}

/// The sentence the banner on top of the form says, or null while there is no banner.
String? bannerText(WidgetTester tester) {
  final Finder banner = find.byKey(const ValueKey<String>('goods-error-banner'));
  if (banner.evaluate().isEmpty) return null;
  return tester.widget<Text>(find.descendant(of: banner, matching: find.byType(Text))).data;
}

/// The sentence drawn in red under the field marked [id] ([ListingFieldIds]), or null while it is not marked.
String? markUnder(WidgetTester tester, String id) {
  final Finder said = find.byKey(ValueKey<String>('goods-error-$id'), skipOffstage: false);
  if (said.evaluate().isEmpty) return null;
  return tester.widget<Text>(said).data;
}

/// The frame around the field [id]: its border's colour, so a test can tell red from the frame that is always there.
Color frameBorderOf(WidgetTester tester, String id) {
  final Finder frame = _frameFinder(id);
  expect(frame, findsOneWidget, reason: 'the field «$id» is framed once');
  final Container box = tester.widget<Container>(find.descendant(of: frame, matching: find.byType(Container), skipOffstage: false).first);
  return ((box.decoration! as BoxDecoration).border! as Border).top.color;
}

/// Where the frame of the field [id] is on the screen.
Rect frameRectOf(WidgetTester tester, String id) {
  final Finder frame = _frameFinder(id);
  expect(frame, findsOneWidget, reason: 'the field «$id» is framed once');
  return tester.getRect(frame);
}

/// The frame of the field [id], wherever the list has built it: `skipOffstage` is off because a lazy list builds a little beyond the screen, and `find` does not see
/// what is built there unless it is told to.
Finder _frameFinder(String id) => find.byKey(ValueKey<String>('goods-frame-$id'), skipOffstage: false);

/// Whether the field [id] is drawn at all now. The step is a lazy list: a field far below the screen is not built until a scroll to it needs it.
bool frameBuilt(String id) => _frameFinder(id).evaluate().isNotEmpty;

/// Whether the field [id] starts below the foot of the step's list: it is built and its top is under the foot, or it is not built at all (the lazy list builds only what
/// is near the screen). The control of a test that a scroll brings a field up from below the screen.
bool startsBelowTheView(WidgetTester tester, String id) => !frameBuilt(id) || frameRectOf(tester, id).top > stepView(tester).bottom;

/// The step's own list: the vertical scroll the page of the step is in (the pager scrolls the other way).
Finder get stepScroll => find.descendant(of: find.byType(PageView), matching: find.byWidgetPredicate((Widget w) => w is ListView && w.scrollDirection == Axis.vertical));

/// How far the step's list is scrolled, and the part of the screen it shows.
double stepOffset(WidgetTester tester) => tester.state<ScrollableState>(find.descendant(of: stepScroll, matching: find.byType(Scrollable)).first).position.pixels;

Rect stepView(WidgetTester tester) => tester.getRect(stepScroll);

/// The field [id] is marked with [sentence], and the banner says it too (when it is the first, which is the one the banner says).
void expectMarked(WidgetTester tester, String id, String sentence, {bool banner = true}) {
  expect(markUnder(tester, id), sentence, reason: 'the sentence under «$id»');
  expect(frameBorderOf(tester, id), const Color(0xFFB3261E), reason: '«$id» is framed red');
  if (banner) expect(bannerText(tester), sentence, reason: 'the banner');
}

/// «التالي» [times] times. Pumped for the page change rather than settled: a step holding a photograph never stops animating.
Future<void> nextStep(WidgetTester tester, [int times = 1]) async {
  for (int i = 0; i < times; i++) {
    await tester.tap(find.text('التالي'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    await tester.pump(const Duration(milliseconds: 400));
  }
}

/// «السابق» [times] times, each pumped for the page change as [nextStep] is.
Future<void> prevStep(WidgetTester tester, [int times = 1]) async {
  for (int i = 0; i < times; i++) {
    await tester.tap(find.text('السابق'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    await tester.pump(const Duration(milliseconds: 400));
  }
}

/// A chip of the form by its words (the one chip: a word two chips share is asked for by a key instead).
Finder chip(String word) => find.widgetWithText(ChoiceChip, word);

bool chipDrawn(String word) => chip(word).evaluate().isNotEmpty;

bool chipSelected(WidgetTester tester, String word) => tester.widget<ChoiceChip>(chip(word)).selected;

Future<void> tapChip(WidgetTester tester, String word) async {
  expect(chip(word), findsOneWidget, reason: 'the chip «$word» is drawn once');
  await tester.tap(chip(word));
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 100));
}

Future<void> tapKey(WidgetTester tester, String key) async {
  expect(find.byKey(ValueKey<String>(key)), findsOneWidget, reason: 'the control $key is drawn once');
  await tester.tap(find.byKey(ValueKey<String>(key)));
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 100));
}

/// The text field inside the [CustomField] keyed [key].
Finder fieldIn(String key) => find.descendant(of: find.byKey(ValueKey<String>(key)), matching: find.byType(TextFormField));

Future<void> typeInto(WidgetTester tester, String key, String text) async {
  expect(fieldIn(key), findsOneWidget, reason: 'the field $key is drawn once');
  await tester.enterText(fieldIn(key), text);
  await tester.pump();
}

String textOf(WidgetTester tester, String key) => tester.widget<TextFormField>(fieldIn(key)).controller!.text;

bool fieldEnabled(WidgetTester tester, String key) => tester.widget<TextField>(find.descendant(of: fieldIn(key), matching: find.byType(TextField))).enabled ?? true;

/// The pill drawn inside the field keyed [key], or null when there is none.
String? pillIn(WidgetTester tester, String key) {
  final Finder pill = find.descendant(of: find.byKey(ValueKey<String>(key)), matching: find.byKey(const ValueKey<String>('field-pill')));
  if (pill.evaluate().isEmpty) return null;
  return tester.widget<Text>(find.descendant(of: pill, matching: find.byType(Text))).data;
}

/// Scrolls the step's list down until [at] is built (the list is lazy: a field far below the screen is not drawn yet), then to where it can be tapped.
Future<void> bringIntoView(WidgetTester tester, Finder at) async {
  if (at.evaluate().isEmpty) {
    await tester.scrollUntilVisible(at, 60, scrollable: find.descendant(of: stepScroll, matching: find.byType(Scrollable)).first, maxScrolls: 400);
  }
  // A lazy list estimates what it has not laid out, so the first move may fall short; a second finds the real place.
  for (int i = 0; i < 4 && at.hitTestable().evaluate().isEmpty; i++) {
    await tester.ensureVisible(at);
    await tester.pump();
  }
}

/// Answers every required question step 2 asks, the first allowed answer to each, by tapping it: the walk of a seller who wants to get to the price.
Future<void> answerStepTwo(WidgetTester tester, String typeKey, ListingOfferType offer) async {
  final ListingTypeSpec spec = kListingTypes[typeKey]!;
  for (final SpecField f in askedInStepTwo(spec, offer)) {
    if (!f.required) continue;
    final Finder scope = find.byKey(ValueKey<String>('$typeKey|${offer.name}|${f.key}'));
    switch (f.kind) {
      case SpecKind.choice:
        final Finder option = find.descendant(of: scope, matching: find.widgetWithText(ChoiceChip, f.options.first));
        await bringIntoView(tester, option);
        await tester.tap(option);
        await tester.pump();
      case SpecKind.multiChoice:
        final Finder option = find.descendant(of: scope, matching: find.widgetWithText(ChoiceChip, f.options.first));
        await bringIntoView(tester, option);
        await tester.tap(option);
        await tester.pump();
      case SpecKind.boolean:
        final Finder sw = find.descendant(of: scope, matching: find.byType(Switch));
        await bringIntoView(tester, sw);
        await tester.tap(sw);
        await tester.pump();
      case SpecKind.integer:
      case SpecKind.decimal:
      case SpecKind.text:
        final Finder input = find.descendant(of: scope, matching: find.byType(TextField));
        await bringIntoView(tester, input);
        await tester.enterText(input, f.kind == SpecKind.text ? 'مطلوب' : '${f.min ?? 1}');
        await tester.pump();
    }
  }
}

/// Step 1 picked: the family, the group, the type and the [choice] chip (and the way of wanting after «مطلوب», when there is one).
Future<void> pickOffer(WidgetTester tester, String typeKey, String choiceLabel, {String? wantedKind}) async {
  final ListingTypeSpec spec = kListingTypes[typeKey]!;
  final ListingFamily family = spec.group.family;
  if (family != ListingFamily.materials) await tapChip(tester, family.label);
  await tapChip(tester, spec.group.label);
  await tapChip(tester, spec.label);
  await tapKey(tester, 'offer-choice-${choiceKeyOf(choiceLabel)}');
  if (wantedKind != null) await tapKey(tester, 'wanted-kind-$wantedKind');
}

String choiceKeyOf(String label) => const <String, String>{'للبيع': 'sale', 'للإيجار': 'rent', 'مطلوب': 'wanted'}[label]!;

/// The good the form sent, the one.
Listing sentOne(ApiWrites api, {bool edit = false}) {
  final List<Listing> sent = edit ? api.updated : api.published;
  expect(sent, hasLength(1), reason: 'the form was sent once');
  return sent.single;
}

/// What `listings_writes.dart` makes of [sent], the good the form handed it: the body the API is given (`DRAFT_BODY`, listing-routes.ts). The form's places are the
/// catalogue's «الرياض» and nothing finer, so the one city is all it needs to know.
Map<String, dynamic> wireBodyOf(Listing sent, {bool edit = false}) => listingDraftToApi(
      sent,
      PlaceNames.fromJson(<String, dynamic>{
        'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
        'cities': <Map<String, dynamic>>[<String, dynamic>{'id': 7, 'name': 'الرياض', 'regionId': 1, 'isRegion': false}],
        'districts': <Map<String, dynamic>>[],
      }),
      edit: edit,
    );

/// The send, from the last step.
Future<void> sendForm(WidgetTester tester, {bool edit = false}) async {
  await tester.tap(find.text(edit ? 'إعادة الإرسال للمراجعة' : 'إرسال للمراجعة'));
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 500));
  await tester.pump(const Duration(seconds: 5));
}

/// A good saved earlier, as «عروضي» hands it to an edit.
Listing savedListing({
  required String type,
  required ListingOfferType offer,
  ListingPriceUnit? priceUnit,
  String unit = '',
  num quantity = 0,
  num minOrder = 0,
  num price = 0,
  String priceText = '',
  bool priceNegotiable = false,
  Map<String, dynamic>? specs,
  List<String> images = const <String>['https://files.test/saved.webp'],
  String city = 'الرياض',
  String brand = '',
  String model = '',
  num? soldQuantity,
  bool mustRestate = false,
  String status = 'approved',
}) {
  return Listing.fromJson(<String, dynamic>{
    'ownerPhone': kSeller, 'ownerName': 'مورد', 'title': 'عرض محفوظ للتعديل', 'description': 'وصف كافٍ للاختبار', 'category': type,
    'offerType': offer.name, 'condition': 'new', 'city': city, 'placeTags': <String>[city], 'images': images, 'brand': brand, 'model': model,
    'price': price, 'priceUnit': priceUnit == null ? '' : priceUnitToJson(priceUnit), 'priceText': priceText, 'priceNegotiable': priceNegotiable, 'unit': unit,
    'quantity': quantity, 'minOrder': minOrder, 'specs': specs ?? filledSpecs(kListingTypes[type]!, offer),
    'date': '2026-09-01 10:00:00.000000', 'expiresAt': '', 'status': status, 'isActive': true,
    if (soldQuantity != null) 'soldQuantity': soldQuantity,
    if (mustRestate) ...<String, dynamic>{'mustRestate': true, 'takesInPart': true, 'dealStatus': 'sold'},
  }, id: 'M1', uploadIds: <String?>[for (int i = 0; i < images.length; i++) '01a0c1d2-0000-7000-8000-00000000000${i + 1}']);
}
