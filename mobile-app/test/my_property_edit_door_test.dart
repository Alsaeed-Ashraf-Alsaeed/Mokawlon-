// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «عقاراتي» → «تعديل» FEEDS THE FORM FROM THE OWNER'S OWN COPY, NEVER THE PUBLIC PAGE (pwR5-PQ, review LOW-3; the lead's decision 2).
// Since pwR5-PQ the public door (`GET /properties/:id`, `PropertiesReads.fetchById`) carries NO licence number: each is taken out of
// `specs` and its question is named in `specLicences`. The owner's own door (`GET /me/properties/:id`, `PropertiesOwnerReads.fetchMineDetail`)
// still has every one. The edit form puts the advert back exactly as it holds it, and the server's `keptSpecs` treats a DECLARED key that
// is absent from an edit as «cleared»: a form fed the public copy would erase the building permit and the extra licence on the first save,
// with no word to the owner. Nothing held «تعديل» to the owner's door until this file: the page's only way into an edit is
// `cubit.mineDetail` (my_properties_page.dart, `_handle('edit')`), and a change to `loadById` there would have passed every other test.
// WRONG-PICK FIXTURE: the public door answers a copy without the licence answers (the real one's shape), the owner's door the full copy.
// The advert is PENDING (waiting for its review): a published one is not edited (legal issue 6, 7 Dec 2026), and its «تعديل» opens a
// dialog instead of the form — the last group below holds that.
// Fixtures: the seller's number is declared in backend/etl/fixtures/known-numbers.txt.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/properties_owner.dart';
import 'package:real_state/data/api/properties_reads.dart';
import 'package:real_state/data/api/properties_writes.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/nafath/nafath_mfa.dart';
import 'package:real_state/data/properties/property_schema.dart';
import 'package:real_state/data/rega/rega_checks.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone, isGuestUser;
import 'package:real_state/ui/pages/my_listings_page.dart' show kListingEditUnreadable;
import 'package:real_state/ui/pages/my_properties_page.dart';
import 'package:real_state/ui/pages/property_form_page.dart';
import 'package:real_state/ui/widgets/properties/deal_hint.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _seller = '+966552170078';
const String _id = 'p-1';
const String _checkId = '7d3f0a52-8c1e-4f5b-9a77-2b1c0e4d9f10';
const String _permit = 'BP-4471';
const String _extra = 'EX-7788';
final String _future = DateTime.now().add(const Duration(days: 30)).toString();

/// What the advert's answers are, minus the licence: the villa's required questions.
const Map<String, dynamic> _plain = <String, dynamic>{
  'rooms': 5, 'bathrooms': 4, 'condition': 'جديد', 'pool': false,
};

Property _ad({
  required Map<String, dynamic> specs,
  List<String> named = const <String>[],
  String extra = '',
  bool card = false,
  PropertyStatus status = PropertyStatus.pending,
}) =>
    Property(
      id: _id, title: 'إعلان للاختبار في حي النرجس', description: 'وصف للاختبار يزيد على عشرين حرفًا بكثير.',
      ownerPhone: _seller, ownerName: 'السعيد', date: '2026-11-01 10:00:00.000000', propertyType: 'villa',
      offerType: PropertyOfferType.sale, city: 'الرياض', district: 'النرجس', lat: 24.83, lng: 46.65, area: 400, price: 1200000,
      images: <String>[for (int i = 1; i <= 3; i++) 'https://files.mokawlon.com/public/images/t5_f$i.webp'],
      adLicenseNumber: '7200012345', adLicenseExpiry: '2999-01-01', adLicenceChecked: true, expiresAt: _future,
      status: status, isActive: true, specs: specs, specLicences: named, extraLicenseNumber: extra,
      isCard: card,
    );

/// The owner's own door: «عقاراتي»'s list (cards, no specs) and one of mine whole, with the numbers.
class _Owner implements PropertiesOwnerReads {
  _Owner({this.card = PropertyStatus.pending, this.whole = PropertyStatus.pending});

  /// The status the list's card says, and the status the owner's own copy says when it is read (a moderator may approve in between).
  final PropertyStatus card, whole;
  final List<String> details = <String>[];
  int pages = 0;
  /// The owner's door cannot be reached (no network, a timeout): the cubit answers null.
  bool fails = false;

  @override
  Future<PropertiesPage> fetchByOwner(String phone, {startAfter, int? limit, String? deal}) async {
    pages++;
    return PropertiesPage(
        properties: <Property>[_ad(specs: const <String, dynamic>{}, card: true, status: card)], cursor: null, exhausted: true);
  }

  @override
  Future<Property?> fetchMineDetail(String id, {required String phone}) async {
    details.add(id);
    if (fails) throw const ApiException(0, 'network');
    return _ad(specs: <String, dynamic>{..._plain, 'buildingPermit': _permit}, extra: _extra, status: whole);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The PUBLIC door, as the server now answers it: the same advert with every licence number taken out and its question named.
class _Public implements PropertiesReads {
  final List<String> asked = <String>[];

  @override
  Future<Property?> fetchById(String id) async {
    asked.add(id);
    return _ad(specs: _plain, named: <String>['buildingPermit']);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Writes implements PropertiesWrites {
  final List<Property> edited = <Property>[];

  @override
  Future<PropertyStatus> updateContent(Property property) async {
    edited.add(property);
    return PropertyStatus.pending;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Rega extends RegaChecks {
  @override
  Future<AdLicenceCheck> adLicence({required String number, required String propertyType, required String city, String? propertyId}) async =>
      const AdLicenceCheck(status: 'valid', checkId: _checkId, expiresOn: '2999-03-01');

  @override
  Future<FalView> fal() async => const FalView(number: '1100012345', current: true, expiresOn: '2999-06-30');

  @override
  Future<FalCheck> checkFal(String number) => throw UnimplementedError();
}

/// Nafath not configured on this server: the form shows no Nafath step.
class _Nafath extends NafathMfa {
  @override
  Future<NafathAttempt?> current() async => throw const NafathMfaFailure('not_configured');

  @override
  Future<NafathAttempt> start(String nationalId) => throw UnimplementedError();

  @override
  Future<NafathAttempt> poll(String id) => throw UnimplementedError();
}

UserModel _user() => UserModel.fromJson(<String, dynamic>{'phone': _seller, 'name': 'السعيد', 'location': 'الرياض', 'nafathVerified': true});

Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

void main() {
  late String? wasPhone;
  late bool wasGuest;
  setUp(() {
    wasPhone = userPhone;
    wasGuest = isGuestUser;
    RegaChecks.debugOverride = _Rega();
    NafathMfa.debugOverride = _Nafath();
    // The first-deal tip is seen: it sits above the list and is not what this file is about.
    SharedPreferences.setMockInitialValues(<String, Object>{kDealTipSeenKey: true});
  });
  tearDown(() {
    userPhone = wasPhone;
    isGuestUser = wasGuest;
    RegaChecks.debugOverride = null;
    NafathMfa.debugOverride = null;
  });

  /// «عقاراتي» as the app opens it, over the two doors the fakes stand for.
  Future<({_Owner owner, _Public public, _Writes writes})> open(WidgetTester tester, {_Owner? as}) async {
    userPhone = _seller;
    isGuestUser = false;
    final _Owner owner = as ?? _Owner();
    final _Public public = _Public();
    final _Writes writes = _Writes();
    final PropertiesCubit properties = PropertiesCubit(propertiesReads: public, propertiesWrites: writes, propertiesOwner: owner)..bind(_seller);
    final UsersCubit users = UsersCubit();
    addTearDown(properties.close);
    addTearDown(users.close);
    // The test surface is left at its default (800 x 600), as the other form tests leave it: the test font is as wide as it is tall, so a
    // 400-wide phone's last button would overflow here and not on a phone.
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        locale: const Locale('ar'),
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: MultiBlocProvider(
            providers: <BlocProvider<dynamic>>[
              BlocProvider<PropertiesCubit>.value(value: properties),
              BlocProvider<UsersCubit>.value(value: users),
            ],
            child: MyPropertiesPage(user: _user()),
          ),
        ),
      ),
    ));
    await _frames(tester);
    return (owner: owner, public: public, writes: writes);
  }

  testWidgets('«تعديل» feeds the form from the owner\'s own copy: the licence answers are in it, and the public page was never asked',
      (WidgetTester tester) async {
    final env = await open(tester);
    await tester.tap(find.byKey(const ValueKey<String>('myPropertyEdit-$_id')));
    await _frames(tester);
    expect(find.byType(PropertyFormPage), findsOneWidget, reason: 'CONTROL: the form opened');
    final Property? fed = tester.widget<PropertyFormPage>(find.byType(PropertyFormPage)).existing;
    expect(env.owner.details, <String>[_id], reason: 'the owner\'s own door was asked, once');
    expect(env.public.asked, isEmpty, reason: 'the public page has no licence number: a form fed from it would save over them');
    expect(fed?.specs['buildingPermit'], _permit, reason: 'the form holds the building permit the owner wrote');
    expect(fed?.extraLicenseNumber, _extra, reason: 'and the extra licence');
    expect(fed?.isCard, isFalse, reason: 'the whole advert, not the list\'s card (a card has no specs at all)');
  });

  testWidgets('the advert could not be read whole: the sentence word for word, NO form (a save from the card wiped the description, '
      'the specs and the pictures: goods\' F18), and the list read again', (WidgetTester tester) async {
    final env = await open(tester);
    env.owner.fails = true;
    final int before = env.owner.pages;
    await tester.tap(find.byKey(const ValueKey<String>('myPropertyEdit-$_id')));
    await _frames(tester);
    expect(env.owner.details, <String>[_id], reason: 'CONTROL: the owner\'s door was asked, and failed');
    expect(find.byType(PropertyFormPage), findsNothing, reason: 'the form opened from the card');
    expect(find.text('تعذّر فتح الإعلان للتعديل، تحقق من الاتصال وحاول مرة أخرى'), findsOneWidget);
    expect(kPropertyEditUnreadable, kListingEditUnreadable, reason: 'one sentence for the same case, the goods\' word for word');
    expect(env.owner.pages, greaterThan(before), reason: 'the list was not read again');
    expect(env.writes.edited, isEmpty);
    // The toast's own timer, run out before the test ends.
    await tester.pump(const Duration(seconds: 5));
  });

  testWidgets('and the save sends the licence answers: an edit that touches neither does not erase the building permit or the extra licence',
      (WidgetTester tester) async {
    final env = await open(tester);
    await tester.tap(find.byKey(const ValueKey<String>('myPropertyEdit-$_id')));
    await _frames(tester);
    for (int i = 0; i < 4; i++) {
      await tester.tap(find.text('التالي'));
      await _frames(tester);
    }
    expect(find.textContaining('الخطوة 5 من 5'), findsOneWidget, reason: 'on the last step, or the send below proves nothing');
    final Finder button = find.text('إعادة الإرسال للمراجعة', skipOffstage: false);
    await tester.ensureVisible(button);
    await _frames(tester);
    await tester.tap(button);
    await _frames(tester);
    // The «تم الإرسال» toast's own timer, run out before the test ends.
    await tester.pump(const Duration(seconds: 5));
    expect(env.writes.edited, hasLength(1), reason: 'CONTROL: the edit was sent');
    expect(env.writes.edited.single.specs['buildingPermit'], _permit, reason: 'a save without it would clear the answer on the server');
    expect(env.writes.edited.single.extraLicenseNumber, _extra);
    expect(env.public.asked, isEmpty);
  });

  // LEGAL ISSUE 6 (the owner, 7 Dec 2026, first-hand: «tell the user that the add can't be edited after publsihg as an alert dialog and
  // editing is not allowed due to regulations», «but they can delete and make a new one»; REGA's advertising rules, Art. 8(9)).
  group('a PUBLISHED advert is not edited: «تعديل» says why in a dialog', () {
    void saysWhy() {
      expect(find.byKey(const ValueKey<String>('publishedAdEditDialog')), findsOneWidget, reason: 'the dialog opened');
      expect(find.text('لا يمكن تعديل الإعلان بعد نشره'), findsOneWidget);
      expect(
          find.text('تمنع أنظمة الهيئة العامة للعقار تعديل محتوى الإعلان العقاري بعد نشره. إن أردت تغيير شيء فيه، '
              'فاحذف الإعلان من زر النقاط الثلاث في بطاقته، ثم أضف إعلانًا جديدًا بالبيانات الصحيحة، وسيُراجَع قبل نشره.'),
          findsOneWidget,
          reason: 'why (the regulations), and what the owner can do instead (delete it and add a new one)');
      expect(find.byType(PropertyFormPage), findsNothing, reason: 'and no form opened');
    }

    testWidgets('published: the dialog, no form, and the owner\'s copy is not even read', (WidgetTester tester) async {
      final env = await open(tester, as: _Owner(card: PropertyStatus.approved, whole: PropertyStatus.approved));
      expect(find.text('تعديل'), findsOneWidget, reason: 'CONTROL: the button is there, and its label offers no «إعادة الإرسال»');
      await tester.tap(find.byKey(const ValueKey<String>('myPropertyEdit-$_id')));
      await _frames(tester);
      saysWhy();
      expect(env.owner.details, isEmpty, reason: 'nothing read for a form that will not open');
      await tester.tap(find.byKey(const ValueKey<String>('publishedAdEditOk')));
      await _frames(tester);
      expect(find.byKey(const ValueKey<String>('publishedAdEditDialog')), findsNothing, reason: '«حسنًا» closes it');
      expect(find.byType(PropertyFormPage), findsNothing, reason: 'and still no form');
      expect(env.writes.edited, isEmpty, reason: 'nothing was sent');
    });

    testWidgets('approved while the list was open: the owner\'s copy is the fresher word, and it opens the dialog, not the form',
        (WidgetTester tester) async {
      final env = await open(tester, as: _Owner(card: PropertyStatus.pending, whole: PropertyStatus.approved));
      await tester.tap(find.byKey(const ValueKey<String>('myPropertyEdit-$_id')));
      await _frames(tester);
      expect(env.owner.details, <String>[_id], reason: 'CONTROL: the card said pending, so the copy was read');
      saysWhy();
    });

    testWidgets('CONTROL: a refused advert is still edited (it was never published)', (WidgetTester tester) async {
      await open(tester, as: _Owner(card: PropertyStatus.rejected, whole: PropertyStatus.rejected));
      expect(find.text('تعديل وإعادة الإرسال'), findsOneWidget);
      await tester.tap(find.byKey(const ValueKey<String>('myPropertyEdit-$_id')));
      await _frames(tester);
      expect(find.byType(PropertyFormPage), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('publishedAdEditDialog')), findsNothing);
    });
  });
}
