// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// ONE LOOK FOR EVERY BOX OF THE PROPERTY FORM (pathwalk PROP-BOX-BORDER, the twin of goods B19). The property form's own boxes (the area, the price, the
// title, the description, the ad licence, the FAL, the extra licence and the rights notes) were drawn black and square (3 px corners, Flutter's black line)
// among the question boxes' light round ones (14 px corners, the light grey line). Now each draws the question boxes' border: light and round at rest and
// while waiting, green while focused.
//
// Driven through the REAL form, walked step by step from a saved draft (an edit for the FAL box, which only an advertisement of the retired «agent» role
// shows). Every expectation is a literal written here: 14 px corners at the design size (the view is 400 dp wide against the 400-dp design, so `.r` is 1),
// the light grey 0xFFE0E0E0, the brand green rgb(48, 101, 67); and, on the step that has both, the border a question box draws.
// Fixtures: backend/etl/fixtures/known-numbers.txt (+966500000001); the ad licence is the mock family 70000000XX, the FAL 80000000XX.
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/properties_writes.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/nafath/nafath_mfa.dart';
import 'package:real_state/data/properties/property_schema.dart';
import 'package:real_state/data/rega/rega_checks.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/property_form_page.dart';
import 'package:real_state/ui/widgets/custom_textformfield.dart';
import 'package:real_state/ui/widgets/properties/spec_field_input.dart';
import 'package:shared_preferences/shared_preferences.dart';

const Color _lightGrey = Color(0xFFE0E0E0);
const Color _brandGreen = Color.fromRGBO(48, 101, 67, 1.0);

const String _phone = '+966500000001';
const String _draftKey = 'propertyDraft|$_phone';
const String _checkId = '7d3f0a52-8c1e-4f5b-9a77-2b1c0e4d9f10';
const String _licence = '7000000010';
const String _fal = '8000000010';

class _Writes implements PropertiesWrites {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Rega extends RegaChecks {
  @override
  Future<AdLicenceCheck> adLicence({required String number, required String propertyType, required String city, String? propertyId}) async =>
      const AdLicenceCheck(status: 'valid', checkId: _checkId, expiresOn: '2030-03-01');

  @override
  Future<FalView> fal() async => const FalView(number: '', current: false, expiresOn: '');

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

UserModel _user() => UserModel.fromJson(<String, dynamic>{'phone': _phone, 'name': 'السعيد', 'location': 'الرياض', 'nafathVerified': true});

/// A new flat's draft under [offer] that passes every step as it stands, the disputes switch ON so the rights-notes box is drawn.
Map<String, Object?> _draft(PropertyOfferType offer) => <String, Object?>{
      'savedAt': DateTime.now().toString(),
      'draftVersion': 2,
      'typeKey': 'apartment',
      'offer': offer.name,
      'title': 'إعلان للاختبار في حي النرجس',
      'description': 'وصف للاختبار يزيد على عشرين حرفًا بكثير.',
      'city': 'الرياض',
      'district': 'النرجس',
      'lat': 24.83,
      'lng': 46.65,
      'specs': <String, dynamic>{'rooms': 3, 'bathrooms': 2, 'condition': 'جديد', 'floorNumber': 1},
      'price': '850000',
      'area': '180',
      'images': <Object>[
        for (int i = 1; i <= 3; i++) <String, String>{'url': 'https://files.mokawlon.com/public/images/t5_f$i.webp', 'uploadId': 'u-b-$i'},
      ],
      'role': 'owner',
      'adLicense': _licence,
      'adCheck': <String, Object?>{
        'checkId': _checkId, 'expiresOn': '2030-03-01', 'key': '$_licence|apartment|الرياض',
        'at': DateTime.now().subtract(const Duration(hours: 1)).toIso8601String(),
      },
      'extraLicense': '',
      'rightsNotes': '',
      'hasDisputes': true,
    };

/// An approved advertisement of the retired «agent» role, opened for an edit: the only form that draws the FAL box.
Property _agentAdvert() => Property(
      id: 'p-1', title: 'إعلان للاختبار في حي النرجس', description: 'وصف للاختبار يزيد على عشرين حرفًا بكثير.',
      ownerPhone: _phone, ownerName: 'السعيد', date: '2026-11-01 10:00:00.000000', propertyType: 'apartment',
      offerType: PropertyOfferType.sale, advertiserRole: AdvertiserRole.agent, city: 'الرياض', district: 'النرجس', lat: 24.83, lng: 46.65,
      area: 180, price: 850000, specs: <String, dynamic>{'rooms': 3, 'bathrooms': 2, 'condition': 'جديد', 'floorNumber': 1},
      images: <String>[for (int i = 1; i <= 3; i++) 'https://files.mokawlon.com/public/images/t5_f$i.webp'],
      adLicenseNumber: _licence, adLicenseExpiry: '2030-12-31', adLicenceChecked: true, expiresAt: '2030-12-31 00:00:00.000',
      falLicenseNumber: _fal,
      status: PropertyStatus.approved, isActive: true,
    );

/// The repo's face (`assets/fonts/font.ttf`, as the app's family and as Roboto): the test's own face draws every glyph as a wide square, and the edit's
/// «إعادة الإرسال للمراجعة» would overflow its button in it at 400 dp.
Future<void> _fonts() async {
  final ByteData font = ByteData.sublistView(File('assets/fonts/font.ttf').readAsBytesSync());
  for (final String family in <String>['font', 'Roboto']) {
    await (FontLoader(family)..addFont(Future<ByteData>.value(font))).load();
  }
}

Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// The decoration the box under [box] hands its decorator.
InputDecoration _decorationIn(WidgetTester tester, Finder box) => tester.widget<InputDecorator>(find.descendant(of: box, matching: find.byType(InputDecorator)).first).decoration;

/// The question boxes' border in [color], at the design size: written out here, not read from the app.
void _expectRound(InputBorder? border, Color color, String where) {
  expect(border, isA<OutlineInputBorder>(), reason: '$where: an outline');
  final OutlineInputBorder o = border! as OutlineInputBorder;
  expect(o.borderRadius, BorderRadius.circular(14), reason: '$where: round 14 px corners, as the question boxes');
  expect(o.borderSide.color, color, reason: '$where: the line\'s colour');
  expect(o.borderSide.width, 1.0, reason: '$where: a hairline, as the question boxes');
}

/// Every border [box] can draw: light and round at rest and while waiting, green while focused.
void _expectQuestionLook(WidgetTester tester, Finder box, String where) {
  final InputDecoration d = _decorationIn(tester, box);
  _expectRound(d.enabledBorder, _lightGrey, '$where at rest');
  _expectRound(d.focusedBorder, _brandGreen, '$where focused');
  _expectRound(d.disabledBorder, _lightGrey, '$where waiting (disabled)');
}

void main() {
  late String? wasPhone;
  late bool wasGuest;
  setUp(() {
    WidgetController.hitTestWarningShouldBeFatal = true;
    wasPhone = userPhone;
    wasGuest = isGuestUser;
    RegaChecks.debugOverride = _Rega();
    NafathMfa.debugOverride = _Nafath();
  });
  tearDown(() {
    WidgetController.hitTestWarningShouldBeFatal = false;
    userPhone = wasPhone;
    isGuestUser = wasGuest;
    RegaChecks.debugOverride = null;
    NafathMfa.debugOverride = null;
  });

  /// The form from [draft] (a new advertisement) or on [existing] (an edit), on a phone of the design's own size (400x800 dp, so `.r` is 1). A taller
  /// view would not do: `.h` grows with the height, and the form's rows are sized by it.
  Future<void> open(WidgetTester tester, {Map<String, Object?>? draft, Property? existing}) async {
    userPhone = _phone;
    isGuestUser = false;
    await _fonts();
    SharedPreferences.setMockInitialValues(<String, Object>{if (draft != null) _draftKey: jsonEncode(draft)});
    tester.view
      ..physicalSize = const Size(800, 1600)
      ..devicePixelRatio = 2.0;
    addTearDown(tester.view.reset);
    final PropertiesCubit properties = PropertiesCubit(propertiesWrites: _Writes());
    properties.bind(_phone);
    if (existing != null) properties.mine = <Property>[existing];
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
            child: PropertyFormPage(user: _user(), cubit: users, existing: existing),
          ),
        ),
      ),
    ));
    await _frames(tester);
  }

  /// What [walk] checks at one place of step [step].
  void check(WidgetTester tester, int step, Set<String> seen, Set<String> besideQuestion) {
    final Finder questionBoxes =
        find.descendant(of: find.byType(SpecFieldInput), matching: find.byType(InputDecorator));
    final InputDecoration? question = questionBoxes.evaluate().isEmpty ? null : tester.widget<InputDecorator>(questionBoxes.first).decoration;
    if (question != null) {
      _expectRound(question.enabledBorder, _lightGrey, 'CONTROL: the question box of step $step at rest');
      _expectRound(question.focusedBorder, _brandGreen, 'CONTROL: the question box of step $step focused');
    }
    for (final Element e in find.byType(CustomField).evaluate().toList()) {
      final CustomField field = e.widget as CustomField;
      final String name = (field.key! as ValueKey<String>).value;
      final Finder box = find.byWidget(field);
      _expectQuestionLook(tester, box, '$name (step $step)');
      if (question != null) {
        final InputDecoration d = _decorationIn(tester, box);
        expect(d.enabledBorder, question.enabledBorder, reason: '$name at rest: the border of the question box beside it');
        expect(d.focusedBorder, question.focusedBorder, reason: '$name focused: the border of the question box beside it');
        besideQuestion.add(name);
      }
      seen.add(name);
    }
  }

  /// Walks the five steps from the first. Each step is a lazy list, so it is read from its top to its end, 300 dp at a time on an 800-dp screen: at each
  /// place, every own box ON SCREEN (a [CustomField]) is checked for the question look, and where a question box that is a box is on screen with it, for
  /// that box's very borders. Every box of the step passes through the screen on the way.
  /// Returns the keys of the boxes checked, and those that stood beside a question box.
  Future<({Set<String> seen, Set<String> besideQuestion})> walk(WidgetTester tester) async {
    final Set<String> seen = <String>{}, besideQuestion = <String>{};
    for (int step = 1; step <= 5; step++) {
      expect(find.textContaining('الخطوة $step من 5'), findsWidgets, reason: 'step $step not reached');
      final ScrollPosition list = tester.state<ScrollableState>(find.descendant(of: find.byType(ListView).last, matching: find.byType(Scrollable)).first).position;
      for (double at = 0;; at += 300) {
        list.jumpTo(at.clamp(0, list.maxScrollExtent));
        await tester.pump();
        check(tester, step, seen, besideQuestion);
        if (at >= list.maxScrollExtent) break;
      }
      list.jumpTo(0);
      await tester.pump();
      if (step < 5) {
        await tester.tap(find.text('التالي'));
        await _frames(tester);
      }
    }
    return (seen: seen, besideQuestion: besideQuestion);
  }

  testWidgets('A SALE: the area, price, title, description, ad licence and rights-notes boxes draw the question boxes\' border, step by step', (WidgetTester tester) async {
    await open(tester, draft: _draft(PropertyOfferType.sale));
    final ({Set<String> seen, Set<String> besideQuestion}) r = await walk(tester);
    expect(r.seen, <String>{'areaField', 'priceField', 'propertyTitleField', 'propertyDescriptionField', 'adLicenceField', 'rightsNotesField'},
        reason: 'every own box of a sale, each checked');
    expect(r.besideQuestion, contains('areaField'), reason: 'the area box stands among the question boxes and draws their very border');
  });

  testWidgets('A DAILY RENT: its extra licence box («مرفق الضيافة السياحي») draws the question boxes\' border too', (WidgetTester tester) async {
    await open(tester, draft: _draft(PropertyOfferType.dailyRent));
    final ({Set<String> seen, Set<String> besideQuestion}) r = await walk(tester);
    expect(r.seen, contains('extraLicenceField'), reason: 'the extra licence box was drawn and checked');
  });

  testWidgets('AN EDIT OF AN «agent» ADVERTISEMENT: the FAL box draws the question boxes\' border', (WidgetTester tester) async {
    await open(tester, existing: _agentAdvert());
    final ({Set<String> seen, Set<String> besideQuestion}) r = await walk(tester);
    expect(r.seen, contains('falLicenceField'), reason: 'the FAL box was drawn and checked');
  });
}
