// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The property form keeps up with what changes around it (G9 of the publisher checks, 18 Nov 2026):
//  * Nafath: only «not configured» hides the step; a server that did not answer keeps it (the owner: verify through
//    Nafath to continue). A verification heard through UsersCubit (another page, a read again) shows at once.
//  * Shown again, or a push heard while shown (the owner, 12 Nov 2026): Nafath and the FAL card are read again.
//  * The draft is kept as it is typed, not only on a step change; and a sent advertisement never comes back as one.
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/properties_writes.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/nafath/nafath_mfa.dart';
import 'package:real_state/data/properties/property_schema.dart' show PropertyOfferType;
import 'package:real_state/data/rega/rega_checks.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/main.dart' show userPhone, isGuestUser;
import 'package:real_state/ui/pages/property_form_page.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';
import 'package:real_state/ui/widgets/rega/fal_check_card.dart' show kFalLapsedText;
import 'package:shared_preferences/shared_preferences.dart';

const String _phone = '+966500000001';
const String _checkId = '7d3f0a52-8c1e-4f5b-9a77-2b1c0e4d9f10';
const String _draftKey = 'propertyDraft|$_phone';

class _Writes implements PropertiesWrites {
  final List<Property> published = <Property>[];

  @override
  Future<String> publish(Property property) async {
    published.add(property);
    return 'p-new';
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Rega extends RegaChecks {
  int falReads = 0;
  int adCalls = 0;
  FalView falView = const FalView(number: '1100012345', current: true, expiresOn: '2027-06-30');

  @override
  Future<AdLicenceCheck> adLicence(
          {required String number, required String propertyType, required String city, String? propertyId}) async {
    adCalls++;
    return const AdLicenceCheck(status: 'valid', checkId: _checkId, expiresOn: '2027-03-01');
  }

  @override
  Future<FalView> fal() async {
    falReads++;
    return falView;
  }

  @override
  Future<FalCheck> checkFal(String number) => throw UnimplementedError();
}

/// Nafath in the app, stood in for: `current()` fails with [code], or answers no attempt when it is null.
class _Nafath extends NafathMfa {
  _Nafath(this.code);
  String? code;
  int reads = 0;

  @override
  Future<NafathAttempt?> current() async {
    reads++;
    final String? c = code;
    if (c != null) throw NafathMfaFailure(c);
    return null;
  }

  @override
  Future<NafathAttempt> start(String nationalId) => throw UnimplementedError();

  @override
  Future<NafathAttempt> poll(String id) => throw UnimplementedError();
}

UserModel _user({bool nafath = false}) => UserModel.fromJson(
    <String, dynamic>{'phone': _phone, 'name': 'السعيد', 'location': 'الرياض', 'nafathVerified': nafath});

/// A new advertisement's draft that passes steps 1–4.
Map<String, Object?> _draft({String role = 'owner'}) => <String, Object?>{
      'savedAt': DateTime.now().toString(),
      // This build's draft: a role in one is a choice. Without the marker a draft is an earlier build's and comes back with no role chosen.
      'draftVersion': 2,
      'typeKey': 'apartment',
      'offer': PropertyOfferType.sale.name,
      'title': 'شقة 3 غرف حي النرجس',
      'description': 'شقة جديدة بدور أول مع مصعد وموقف خاص.',
      'city': 'الرياض',
      'district': 'النرجس',
      'lat': 24.83,
      'lng': 46.65,
      'specs': <String, dynamic>{'rooms': 3, 'bathrooms': 2, 'condition': 'جديد', 'floorNumber': 1},
      'price': '850000',
      'area': '180',
      'images': <Object>[
        for (int i = 1; i <= 3; i++)
          <String, String>{'url': 'https://files.mokawlon.com/public/images/t2_f$i.webp', 'uploadId': 'u-f-$i'},
      ],
      'role': role,
    };

/// One of the publisher's adverts waiting for review (the cap counts these).
Property _waiting(int i) => Property(
      id: 'w$i', title: 'إعلان ينتظر المراجعة $i', description: 'شقة', ownerPhone: _phone, ownerName: 'السعيد',
      date: '2026-11-01 10:00:00.000000', propertyType: 'apartment', city: 'الرياض', district: 'النرجس', area: 100,
      price: 1000, adLicenseNumber: '', adLicenseExpiry: '', expiresAt: '2999-01-01 00:00:00.000000',
      status: PropertyStatus.pending, isActive: true,
    );

/// A draft that kept a valid check (A9), made [ago] before now, for [number] (the key is number|type|city).
Map<String, Object?> _checkedDraft({Duration ago = const Duration(hours: 1), String number = '7200012345'}) =>
    <String, Object?>{
      ..._draft(),
      'adLicense': '7200012345',
      'adCheck': <String, Object?>{
        'checkId': _checkId, 'expiresOn': '2027-03-01', 'key': '$number|apartment|الرياض',
        'at': DateTime.now().subtract(ago).toIso8601String(),
      },
    };

Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

void main() {
  late String? wasPhone;
  late bool wasGuest;
  late _Rega rega;
  setUp(() {
    wasPhone = userPhone;
    wasGuest = isGuestUser;
    rega = _Rega();
    RegaChecks.debugOverride = rega;
  });
  tearDown(() {
    userPhone = wasPhone;
    isGuestUser = wasGuest;
    RegaChecks.debugOverride = null;
    NafathMfa.debugOverride = null;
  });

  final Finder scrollable = find.descendant(of: find.byType(ListView).last, matching: find.byType(Scrollable)).first;

  Future<void> show(WidgetTester tester, Finder f) async {
    final Finder built = find.descendant(of: find.byType(ListView).last, matching: f, skipOffstage: false);
    if (built.evaluate().isNotEmpty) {
      await tester.ensureVisible(built.first);
    } else {
      (tester.state(scrollable) as ScrollableState).position.jumpTo(0);
      await tester.pump();
      await tester.scrollUntilVisible(f, 150, scrollable: scrollable);
    }
    await _frames(tester);
  }

  /// A new advertisement from [draft], on step 5, with Nafath answering [nafath].
  Future<({_Writes writes, UsersCubit users, _Nafath nafath})> open(WidgetTester tester,
      {String? nafath = 'not_configured', bool verified = false, Map<String, Object?>? draft, int pending = 0}) async {
    userPhone = _phone;
    isGuestUser = false;
    SharedPreferences.setMockInitialValues(<String, Object>{_draftKey: jsonEncode(draft ?? _draft())});
    final _Nafath n = _Nafath(nafath);
    NafathMfa.debugOverride = n;
    final _Writes writes = _Writes();
    final PropertiesCubit properties = PropertiesCubit(propertiesWrites: writes);
    properties.bind(_phone);
    properties.mine = <Property>[for (int i = 0; i < pending; i++) _waiting(i)];
    final UsersCubit users = UsersCubit();
    addTearDown(properties.close);
    addTearDown(users.close);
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
            child: PropertyFormPage(user: _user(nafath: verified), cubit: users),
          ),
        ),
      ),
    ));
    await _frames(tester);
    for (int step = 0; step < 4; step++) {
      await tester.tap(find.text('التالي'));
      await _frames(tester);
    }
    expect(find.text('عنوان الإعلان'), findsOneWidget, reason: 'step 5, or nothing below proves anything');
    return (writes: writes, users: users, nafath: n);
  }

  final Finder nafathCard = find.byKey(const ValueKey<String>('nafathStepCard'), skipOffstage: false);
  final Finder nafathLine = find.byKey(const ValueKey<String>('nafathVerifiedLine'), skipOffstage: false);

  for (final String code in <String>['unavailable', 'provider_unavailable', 'error']) {
    testWidgets('Nafath not answering ($code) keeps the step: the card is there',
        (WidgetTester tester) async {
      await open(tester, nafath: code);
      expect(nafathCard, findsOneWidget, reason: 'a server that did not answer let the form skip Nafath');
    });
  }

  testWidgets('Nafath not configured hides the step (CONTROL of the cases above)', (WidgetTester tester) async {
    await open(tester, nafath: 'not_configured');
    expect(nafathCard, findsNothing);
  });

  testWidgets('Nafath on (an answer) shows the step', (WidgetTester tester) async {
    await open(tester, nafath: null);
    expect(nafathCard, findsOneWidget);
  });

  testWidgets('verified on another page: UsersCubit says so, and the card becomes «موثّق عبر نفاذ» at once',
      (WidgetTester tester) async {
    final ({_Writes writes, UsersCubit users, _Nafath nafath}) f = await open(tester, nafath: null);
    expect(nafathCard, findsOneWidget);
    expect(nafathLine, findsNothing);
    final UserModel now = _user(nafath: true);
    f.users.currentUserModel = now;
    // ignore: invalid_use_of_protected_member, invalid_use_of_visible_for_testing_member
    f.users.emit(UserDataStates(userModel: now));
    await _frames(tester);
    expect(nafathCard, findsNothing);
    expect(nafathLine, findsOneWidget);
  });

  testWidgets('UsersCubit saying the account is NOT verified does not hide the card (CONTROL)', (WidgetTester tester) async {
    final ({_Writes writes, UsersCubit users, _Nafath nafath}) f = await open(tester, nafath: null);
    final UserModel now = _user();
    f.users.currentUserModel = now;
    // ignore: invalid_use_of_protected_member, invalid_use_of_visible_for_testing_member
    f.users.emit(UserDataStates(userModel: now));
    await _frames(tester);
    expect(nafathCard, findsOneWidget);
  });

  testWidgets('a push heard while the form is shown reads Nafath again: turned off on the server, the step goes',
      (WidgetTester tester) async {
    final ({_Writes writes, UsersCubit users, _Nafath nafath}) f = await open(tester, nafath: 'unavailable');
    expect(nafathCard, findsOneWidget);
    final int before = f.nafath.reads;
    f.nafath.code = 'not_configured';
    ShownPageNudge.pushHeard();
    await _frames(tester);
    expect(f.nafath.reads, greaterThan(before));
    expect(nafathCard, findsNothing);
  });

  testWidgets('a push heard while the FAL card is shown reads the FAL again, quietly', (WidgetTester tester) async {
    await open(tester, verified: true, draft: _draft(role: 'broker'));
    await show(tester, find.byKey(const ValueKey<String>('falCard')));
    expect(find.byKey(const ValueKey<String>('falOk')), findsOneWidget);
    final int before = rega.falReads;
    ShownPageNudge.pushHeard();
    await _frames(tester);
    expect(rega.falReads, greaterThan(before), reason: 'the FAL card did not read again');
    expect(find.byKey(const ValueKey<String>('falOk')), findsOneWidget, reason: 'the quiet read lost the ✓');
  });

  testWidgets('a FAL that ended elsewhere: the push reads it, the ✓ goes and the card asks for the renewal',
      (WidgetTester tester) async {
    await open(tester, verified: true, draft: _draft(role: 'broker'));
    await show(tester, find.byKey(const ValueKey<String>('falCard')));
    expect(find.byKey(const ValueKey<String>('falOk')), findsOneWidget, reason: 'CONTROL: current before');
    rega.falView = const FalView(number: '1100012345', expiresOn: '2026-11-10', lapsed: true);
    ShownPageNudge.pushHeard();
    await _frames(tester);
    expect(find.byKey(const ValueKey<String>('falOk')), findsNothing, reason: 'the card kept a FAL that ended');
    expect(find.text(kFalLapsedText), findsOneWidget);
  });

  testWidgets('a licence typed on the last step is kept in the draft a moment later, with no step change',
      (WidgetTester tester) async {
    await open(tester, verified: true);
    await show(tester, find.byKey(const ValueKey<String>('adLicenceField')));
    await tester.enterText(
        find.descendant(of: find.byKey(const ValueKey<String>('adLicenceField')), matching: find.byType(EditableText)),
        '7200012345');
    await tester.pump(kDraftSaveAfter + const Duration(milliseconds: 100));
    await tester.pump();
    final SharedPreferences prefs = await SharedPreferences.getInstance();
    final Map<String, dynamic> kept = jsonDecode(prefs.getString(_draftKey)!) as Map<String, dynamic>;
    expect(kept['adLicense'], '7200012345');
  });

  testWidgets('at five waiting adverts the cap is said FIRST: no licence refusal before it, nothing sent', (WidgetTester tester) async {
    final ({_Writes writes, UsersCubit users, _Nafath nafath}) f =
        await open(tester, verified: true, pending: 5, draft: <String, Object?>{..._draft(), 'adLicense': '7200012345'});
    await show(tester, find.text('إرسال للمراجعة'));
    await tester.tap(find.text('إرسال للمراجعة'));
    await _frames(tester);
    expect(find.text(PropertyFormPageCap.text, skipOffstage: false), findsOneWidget);
    expect(find.text(PropertyFormPageLicence.adUnchecked, skipOffstage: false), findsNothing,
        reason: 'sent to verify a licence for an advert the cap refuses');
    expect(f.writes.published, isEmpty);
  });

  testWidgets('four waiting: the licence is asked (CONTROL of the cap)', (WidgetTester tester) async {
    await open(tester, verified: true, pending: 4, draft: <String, Object?>{..._draft(), 'adLicense': '7200012345'});
    await show(tester, find.text('إرسال للمراجعة'));
    await tester.tap(find.text('إرسال للمراجعة'));
    await _frames(tester);
    expect(find.text(PropertyFormPageLicence.adUnchecked, skipOffstage: false), findsOneWidget);
    expect(find.text(PropertyFormPageCap.text, skipOffstage: false), findsNothing);
  });

  testWidgets('A9: a check the draft kept comes back as ✓ and is the one sent; no second call to REGA', (WidgetTester tester) async {
    final ({_Writes writes, UsersCubit users, _Nafath nafath}) f = await open(tester, verified: true, draft: _checkedDraft());
    await show(tester, find.byKey(const ValueKey<String>('adLicenceOk')));
    expect(find.byKey(const ValueKey<String>('adLicenceOk')), findsOneWidget);
    await show(tester, find.text('إرسال للمراجعة'));
    await tester.tap(find.text('إرسال للمراجعة'));
    await _frames(tester);
    expect(f.writes.published.single.adLicenceCheckId, _checkId);
    expect(rega.adCalls, 0);
    await tester.pump(const Duration(seconds: 5));
  });

  testWidgets('A9: a kept check older than the server\'s 24 hours is asked again', (WidgetTester tester) async {
    await open(tester, verified: true, draft: _checkedDraft(ago: const Duration(hours: 25)));
    expect(find.byKey(const ValueKey<String>('adLicenceOk'), skipOffstage: false), findsNothing, reason: 'a stale check came back');
  });

  testWidgets('A9: a kept check for another number is asked again', (WidgetTester tester) async {
    await open(tester, verified: true, draft: _checkedDraft(number: '7200099999'));
    expect(find.byKey(const ValueKey<String>('adLicenceOk'), skipOffstage: false), findsNothing, reason: 'another number\'s check came back');
  });

  testWidgets('A9: a valid «تحقق الآن» is kept in the draft a moment later', (WidgetTester tester) async {
    await open(tester, verified: true);
    await show(tester, find.byKey(const ValueKey<String>('adLicenceField')));
    await tester.enterText(
        find.descendant(of: find.byKey(const ValueKey<String>('adLicenceField')), matching: find.byType(EditableText)),
        '7200012345');
    await _frames(tester);
    await show(tester, find.byKey(const ValueKey<String>('adLicenceCheck')));
    await tester.tap(find.byKey(const ValueKey<String>('adLicenceCheck')));
    await tester.pump(kDraftSaveAfter + const Duration(milliseconds: 100));
    await _frames(tester);
    final SharedPreferences prefs = await SharedPreferences.getInstance();
    final Map<String, dynamic> kept = jsonDecode(prefs.getString(_draftKey)!) as Map<String, dynamic>;
    expect((kept['adCheck'] as Map<String, dynamic>)['checkId'], _checkId);
    expect((kept['adCheck'] as Map<String, dynamic>)['key'], '7200012345|apartment|الرياض');
  });

  testWidgets('a sent advertisement does not come back as a draft when the form closes', (WidgetTester tester) async {
    final ({_Writes writes, UsersCubit users, _Nafath nafath}) f = await open(tester, verified: true);
    await show(tester, find.byKey(const ValueKey<String>('adLicenceField')));
    await tester.enterText(
        find.descendant(of: find.byKey(const ValueKey<String>('adLicenceField')), matching: find.byType(EditableText)),
        '7200012345');
    await _frames(tester);
    await show(tester, find.byKey(const ValueKey<String>('adLicenceCheck')));
    await tester.tap(find.byKey(const ValueKey<String>('adLicenceCheck')));
    await _frames(tester);
    expect(find.byKey(const ValueKey<String>('adLicenceOk')), findsOneWidget);
    await show(tester, find.text('إرسال للمراجعة'));
    await tester.tap(find.text('إرسال للمراجعة'));
    await _frames(tester);
    expect(f.writes.published, hasLength(1), reason: 'CONTROL: it was sent');
    // The form closes (the page under it, here none, is the app's): the draft stays gone.
    await tester.pumpWidget(const SizedBox());
    await tester.pump(kDraftSaveAfter + const Duration(milliseconds: 100));
    await tester.pump(const Duration(seconds: 5));
    final SharedPreferences prefs = await SharedPreferences.getInstance();
    expect(prefs.getString(_draftKey), isNull, reason: 'the sent advertisement was saved back as a draft');
  });
}
