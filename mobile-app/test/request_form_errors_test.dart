// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «انشر مشروعك»: every problem named, on its field, red, and a tap away (the owner, 15 Nov 2026,
// first-hand: «at the end sometimes I get a generic error, some fields is not correct; you have to be
// specific and show each error, and when the error is tapped it navigates to that field and the field
// should be red»). In the phone's face: 1080x2400 at 2.625, the demo phone's.
// Fixtures: backend/etl/fixtures/known-numbers.txt (+966500000001).
import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/photo_uploads.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/projects/project_schema.dart';
import 'package:real_state/data/projects/request_draft_rules.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone;
import 'package:real_state/ui/pages/request_form_page.dart';
import 'package:real_state/ui/widgets/request/site_photos.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _phone = '+966500000001';
const String _key = 'requestFormDraft|$_phone';
const String _good = 'تجديد حمامين في شقة مسكونة بحي الملقا';

/// The walk's short description: three words, fourteen letters. The form let it through; the API
/// asks twenty, and the customer read «أحد الحقول غير صحيح».
const String _short = 'دهان شقة كاملة';

String _draft({String details = _good, List<String> inspiration = const <String>[]}) => jsonEncode(<String, dynamic>{
      'savedAt': DateTime.now().toString(),
      'typeKey': 'bathroom',
      'scope': ProjectScope.supplyAndInstall.name,
      'specs': <String, dynamic>{
        'bathroomCount': 2,
        'propertyKind': 'شقة',
        'propertyStatus': 'مسكون حالياً',
        'accessRoad': 'شارع فرعي',
        'startWindow': 'خلال أسبوع',
        'materialsBy': 'على المقاول بالكامل',
      },
      'city': 'الرياض',
      'locationUrl': '',
      'budgetMin': '20000',
      'budgetMax': '40000',
      'services': kProjectTypes['bathroom']!.trades.take(1).toList(),
      'isUrgent': false,
      'details': details,
      'images': <dynamic>[],
      'inspiration': inspiration,
    });

/// The publish: refused with [refusal] while it is set, else counted.
class _Users extends UsersCubit {
  final List<AskedService> published = <AskedService>[];
  Object? refusal;

  /// The addresses copied at publish, and whether the copy fails.
  final List<String> copies = <String>[];
  bool copyFails = false;

  @override
  Future<PickedPhoto> copyPublicPhoto(String url) async {
    copies.add(url);
    if (copyFails) throw const ApiException(0, 'photo_not_uploaded');
    return PickedPhoto(url: 'https://store.example/copy-${copies.length}.jpg', uploadId: 'u-copy-${copies.length}');
  }

  @override
  Future uploadAskedService(AskedService askedService, BuildContext context) async {
    final Object? no = refusal;
    if (no != null) throw no;
    published.add(askedService);
  }

  /// A picked photo's upload, held open until the test lets it land.
  final List<Completer<PickedPhoto>> held = <Completer<PickedPhoto>>[];

  @override
  Future<PickedPhoto> uploadPublicPhoto(File file) {
    final Completer<PickedPhoto> upload = Completer<PickedPhoto>();
    held.add(upload);
    return upload.future;
  }
}

/// An edit refused as the cubit reports it: false, the refusal kept whole beside its token.
class _Editor extends UsersCubit {
  int edits = 0;

  @override
  Future<bool> updateAskedServiceFromCubit(AskedService edited, BuildContext context) async {
    edits++;
    lastRequestError = const ApiException(400, 'validation_failed',
        issues: <String>['/details must NOT have fewer than 20 characters']);
    lastRequestFailure = 'validation_failed';
    return false;
  }
}

const Color _red = Color(0xFFB3261E);

void main() {
  late String? wasPhone;
  setUp(() => wasPhone = userPhone);
  tearDown(() => userPhone = wasPhone);

  Future<_Users> open(WidgetTester tester, {String details = _good, List<String> inspiration = const <String>[]}) async {
    userPhone = _phone;
    SharedPreferences.setMockInitialValues(<String, Object>{_key: _draft(details: details, inspiration: inspiration)});
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 2.625;
    addTearDown(tester.view.reset);
    final _Users users = _Users();
    addTearDown(users.close);
    final UserModel user = UserModel.fromJson(<String, dynamic>{'phone': _phone, 'name': 'سلطان', 'location': 'الرياض'});
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: RequestFormPage(cubit: users, user: user),
        ),
      ),
    ));
    await tester.pumpAndSettle();
    return users;
  }

  /// The last step holds a photograph loading from an address no test can reach, whose spinner never
  /// settles: frames, then, not settling.
  Future<void> frames(WidgetTester tester) async {
    for (int i = 0; i < 12; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  Future<void> toLastStep(WidgetTester tester, {bool photos = false}) async {
    for (int step = 1; step < 6; step++) {
      await tester.tap(find.text('التالي'));
      if (photos) {
        await frames(tester);
      } else {
        await tester.pumpAndSettle();
      }
      expect(find.textContaining('الخطوة ${step + 1} من 6'), findsOneWidget, reason: 'step ${step + 1} not reached');
    }
  }

  /// The frame around [id]'s field: its border's colour, red or not.
  bool isRed(WidgetTester tester, String id) {
    final Finder frame = find.byWidgetPredicate((Widget w) =>
        w is Container && w.key is GlobalKey && (w.key! as GlobalKey).toString().contains('request-$id'));
    expect(frame, findsOneWidget, reason: 'no frame around «$id»');
    final BoxDecoration d = tester.widget<Container>(frame).decoration! as BoxDecoration;
    return (d.border! as Border).top.color == _red;
  }

  bool detailsFocused(WidgetTester tester) => tester
      .widgetList<EditableText>(find.byType(EditableText))
      .any((EditableText e) => e.focusNode.hasFocus && e.controller.text.contains('شقة'));

  testWidgets('A SHORT DESCRIPTION is named on the field, red, focused — and the publish never leaves the phone',
      (WidgetTester tester) async {
    final _Users users = await open(tester, details: _short);
    await toLastStep(tester);
    expect(isRed(tester, 'details'), isFalse, reason: 'red before anything was pressed');

    await tester.tap(find.text('أنشر طلبك'));
    await tester.pumpAndSettle();
    expect(users.published, isEmpty, reason: 'a description the API refuses was sent');
    expect(find.text('يوجد خطأ واحد — اضغط عليه للانتقال إليه'), findsOneWidget);
    expect(find.text('الخطوة 6 · $kRequestDetailsShort (كتبت 14)'), findsOneWidget, reason: 'the summary row');
    expect(find.text('$kRequestDetailsShort (كتبت 14)'), findsOneWidget, reason: 'the sentence under the field');
    expect(isRed(tester, 'details'), isTrue);
    expect(detailsFocused(tester), isTrue, reason: 'the cursor is not in the field');
    expect(find.text(kApiMessages['validation_failed']!), findsNothing);
    final BoxDecoration bar =
        tester.widget<Container>(find.byKey(const ValueKey<String>('request-step-bar-5'))).decoration! as BoxDecoration;
    expect(bar.color, _red, reason: 'the step bar does not show where the problem is');

    // Fixed as it is typed: the red goes the moment the twentieth letter does, the cursor stays.
    await tester.enterText(find.byType(EditableText).first, '$_short في الرياض');
    await tester.pumpAndSettle();
    expect(isRed(tester, 'details'), isFalse, reason: 'the fixed field stayed red');
    expect(find.byKey(const ValueKey<String>('request-problems')), findsNothing);
    expect(detailsFocused(tester), isTrue, reason: 'the field lost its cursor as it turned back');

    await tester.tap(find.text('أنشر طلبك'));
    await tester.pumpAndSettle();
    expect(users.published.single.serviceDetails, '$_short في الرياض');
  });

  testWidgets('THE SERVER\'S REFUSAL lands on its field, on an EARLIER step, and stays there until it changes',
      (WidgetTester tester) async {
    final _Users users = await open(tester);
    users.refusal = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'unknown_city', 'field': 'cityId'});
    await toLastStep(tester);

    await tester.tap(find.text('أنشر طلبك'));
    await tester.pumpAndSettle();
    expect(find.textContaining('الخطوة 3 من 6'), findsOneWidget, reason: 'the form did not go to the city\'s step');
    expect(find.text(kApiMessages['unknown_city']!), findsOneWidget, reason: 'the sentence under the city');
    expect(isRed(tester, 'city'), isTrue);
    expect(find.text(kApiMessages['validation_failed']!), findsNothing);
    expect(find.text('تعذّر حفظ الطلب، حاول مرة أخرى'), findsNothing);

    // Away and back by the summary: still there (nothing changed), and the row goes to it again.
    await tester.tap(find.text('التالي'));
    await tester.pumpAndSettle();
    expect(find.textContaining('الخطوة 4 من 6'), findsOneWidget);
    await tester.tap(find.byKey(const ValueKey<String>('request-problem-0')));
    await tester.pumpAndSettle();
    expect(find.textContaining('الخطوة 3 من 6'), findsOneWidget, reason: 'a tap on the row did not go to the step');
    expect(isRed(tester, 'city'), isTrue);
  });

  testWidgets('A 400 NAMING TWO FIELDS: both listed, the first shown, a tap takes the cursor to the other',
      (WidgetTester tester) async {
    final _Users users = await open(tester);
    users.refusal = const ApiException(400, 'validation_failed', issues: <String>[
      '/details must NOT have fewer than 20 characters',
      '/budgetMax must be <= 100000000',
    ]);
    await toLastStep(tester);
    await tester.tap(find.text('أنشر طلبك'));
    await tester.pumpAndSettle();

    expect(find.text('يوجد خطآن — اضغط على أي منها للانتقال إليه'), findsOneWidget);
    expect(find.text('الخطوة 5 · $kRequestBudgetMaxTooBig'), findsOneWidget);
    expect(find.text('الخطوة 6 · $kRequestDetailsShort'), findsOneWidget);
    expect(find.textContaining('الخطوة 5 من 6'), findsOneWidget, reason: 'the first (the budget) is not the one shown');
    expect(isRed(tester, 'budget'), isTrue);

    await tester.tap(find.byKey(const ValueKey<String>('request-problem-1')));
    await tester.pumpAndSettle();
    expect(find.textContaining('الخطوة 6 من 6'), findsOneWidget);
    expect(isRed(tester, 'details'), isTrue);
    expect(detailsFocused(tester), isTrue);
    final Rect field = tester.getRect(find.byType(EditableText).first);
    expect(field.top, greaterThanOrEqualTo(0));
    expect(field.bottom, lessThanOrEqualTo(tester.view.physicalSize.height / tester.view.devicePixelRatio));

    // The customer changes the description: the server's word on it no longer stands; the budget's does.
    await tester.enterText(find.byType(EditableText).first, '$_good مع المطبخ');
    await tester.pumpAndSettle();
    expect(isRed(tester, 'details'), isFalse);
    expect(find.text('يوجد خطأ واحد — اضغط عليه للانتقال إليه'), findsOneWidget);
  });

  testWidgets('A REFUSAL THAT NAMES NO FIELD is said in the line above, as before — never dressed as a field\'s',
      (WidgetTester tester) async {
    final _Users users = await open(tester);
    users.refusal = const ApiException(409, 'duplicate_request');
    await toLastStep(tester);
    await tester.tap(find.text('أنشر طلبك'));
    await tester.pumpAndSettle();
    expect(find.text(kApiMessages['duplicate_request']!), findsOneWidget);
    expect(find.byKey(const ValueKey<String>('request-problems')), findsNothing);
    expect(find.textContaining('الخطوة 6 من 6'), findsOneWidget);
  });

  testWidgets('«التالي» on an empty first step: the type\'s frame is red, the step bar\'s first segment too',
      (WidgetTester tester) async {
    userPhone = _phone;
    await open(tester);
    await tester.tap(find.text('تجاهل'));
    await tester.pumpAndSettle();
    expect(isRed(tester, 'type'), isFalse);
    await tester.tap(find.text('التالي'));
    await tester.pumpAndSettle();
    expect(find.text(kRequestPickType), findsOneWidget);
    expect(find.text('الخطوة 1 · $kRequestPickType'), findsOneWidget);
    expect(isRed(tester, 'type'), isTrue);
    expect(find.textContaining('الخطوة 1 من 6'), findsOneWidget);
    // A step not reached yet is never red.
    final BoxDecoration later =
        tester.widget<Container>(find.byKey(const ValueKey<String>('request-step-bar-5'))).decoration! as BoxDecoration;
    expect(later.color, isNot(_red));
  });

  testWidgets('AN EDIT refused by the server: the same — its field red, never «أحد الحقول غير صحيح»',
      (WidgetTester tester) async {
    userPhone = _phone;
    SharedPreferences.setMockInitialValues(<String, Object>{});
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 2.625;
    addTearDown(tester.view.reset);
    final _Editor users = _Editor();
    addTearDown(users.close);
    users.currentUserModel = UserModel.fromJson(<String, dynamic>{'phone': _phone, 'name': 'سلطان', 'location': 'الرياض'});
    final Map<String, dynamic> d = jsonDecode(_draft()) as Map<String, dynamic>;
    final AskedService mine = AskedService(
      customerName: 'سلطان',
      customerImageUrl: '',
      customerPhone: _phone,
      serviceDetails: _good,
      date: DateTime.now().toString(),
      location: 'الرياض',
      services: (d['services'] as List<dynamic>).cast<String>(),
      projectType: 'bathroom',
      contractScope: ProjectScope.supplyAndInstall.name,
      specs: Map<String, dynamic>.from(d['specs'] as Map),
      apiId: 'p-1',
    );
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: RequestFormPage(cubit: users, user: users.currentUserModel!, existing: mine),
      ),
    ));
    await tester.pumpAndSettle();
    await toLastStep(tester);
    await tester.tap(find.text('حفظ التعديلات'));
    await tester.pumpAndSettle();
    expect(users.edits, 1);
    expect(isRed(tester, 'details'), isTrue);
    expect(find.text(kRequestDetailsShort), findsOneWidget);
    expect(find.text(kApiMessages['validation_failed']!), findsNothing);
  });

  testWidgets('«اطلب هذا»: an idea\'s photograph is UPLOADED AGAIN as the customer\'s own, and the project carries the copy',
      (WidgetTester tester) async {
    const String idea = 'https://store.example/ideas/villa.jpg';
    final _Users users = await open(tester, inspiration: const <String>[idea]);
    await toLastStep(tester, photos: true);
    await tester.tap(find.text('أنشر طلبك'));
    await frames(tester);
    expect(users.copies, <String>[idea]);
    final AskedService sent = users.published.single;
    expect(sent.inspirationUploadIds, <String?>['u-copy-1'], reason: 'the project went out without its photograph\'s upload');
    expect(sent.inspirationImages, <String>['https://store.example/copy-1.jpg']);
    expect(find.text(kApiMessages['photo_not_uploaded']!), findsNothing);
  });

  testWidgets('a copy that FAILS: the gallery is red with what to do, nothing is sent, and the next publish tries again',
      (WidgetTester tester) async {
    const String idea = 'https://store.example/ideas/villa.jpg';
    final _Users users = await open(tester, inspiration: const <String>[idea]);
    users.copyFails = true;
    await toLastStep(tester, photos: true);
    expect(isRed(tester, 'inspiration'), isFalse, reason: 'red before the copy was even tried');
    await tester.tap(find.text('أنشر طلبك'));
    await frames(tester);
    expect(users.published, isEmpty);
    expect(isRed(tester, 'inspiration'), isTrue);
    expect(find.text('الخطوة 6 · $kRequestInspirationNotUploaded'), findsOneWidget);
    expect(find.text(kApiMessages['photo_not_uploaded']!), findsNothing);

    users.copyFails = false;
    await tester.tap(find.text('أنشر طلبك'));
    await frames(tester);
    expect(users.copies, <String>[idea, idea], reason: 'the second publish did not try the copy again');
    expect(users.published.single.inspirationUploadIds, <String?>['u-copy-2']);
  });

  testWidgets('A PHOTO STILL UPLOADING holds the publish (the owner, 18 Nov 2026: a project posted while its photo uploaded went '
      'out with none): the button says «جارٍ رفع الصور…», a tap sends nothing and says to wait; once it lands, it publishes',
      (WidgetTester tester) async {
    final _Users users = await open(tester);
    await toLastStep(tester);
    final SitePhotoPicker site = tester.widget<SitePhotoPicker>(find.byType(SitePhotoPicker).first);
    site.onUploadingChanged!(1);
    await tester.pumpAndSettle();
    expect(find.text('أنشر طلبك'), findsNothing);
    await tester.tap(find.text('جارٍ رفع الصور…'));
    await tester.pumpAndSettle();
    expect(users.published, isEmpty, reason: 'posted while a photo was still uploading');
    expect(find.text(RequestFormPageWait.text), findsOneWidget);

    site.onUploadingChanged!(0);
    await tester.pumpAndSettle();
    expect(find.text(RequestFormPageWait.text), findsNothing, reason: 'the wait line outlived the upload');
    await tester.tap(find.text('أنشر طلبك'));
    await tester.pumpAndSettle();
    expect(users.published.length, 1);
  });

  /// The gallery, stood in for: every pick answers one real file.
  void gallery() {
    final Directory dir = Directory.systemTemp.createTempSync('request_form_photo');
    addTearDown(() => dir.deleteSync(recursive: true));
    final File photo = File('${dir.path}/p.jpg')..writeAsBytesSync(<int>[0xFF, 0xD8, 0xFF, 0xD9]);
    const MethodChannel channel = MethodChannel('plugins.flutter.io/image_picker');
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
        channel, (MethodCall call) async => call.method == 'pickMultiImage' ? <String>[photo.path] : photo.path);
    addTearDown(() => TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(channel, null));
  }

  testWidgets('«السابق» WHILE A PHOTO UPLOADS: the photo lands while the customer is a step back, and the publish is free '
      'again and carries it (18 Nov 2026: the step was disposed with its picker, the photo dropped, and the form read '
      '«جارٍ رفع الصور…» for good — published none)', (WidgetTester tester) async {
    gallery();
    final _Users users = await open(tester);
    await toLastStep(tester);
    await tester.tap(find.text('أضف صورة').first);
    await frames(tester);
    expect(users.held.length, 1, reason: 'the pick went to the upload, or nothing below proves anything');
    expect(find.text('جارٍ رفع الصور…'), findsOneWidget);

    await tester.tap(find.text('السابق'));
    await frames(tester);
    expect(find.textContaining('الخطوة 5 من 6'), findsOneWidget, reason: 'a step back while the photo is on its way');
    users.held.single.complete(const PickedPhoto(url: 'https://files.mokawlon.com/public/images/t2_back.webp', uploadId: 'u-back'));
    await frames(tester);
    await tester.tap(find.text('التالي'));
    await frames(tester);

    expect(find.text('جارٍ رفع الصور…'), findsNothing, reason: 'held for good by a photo that had landed');
    await tester.tap(find.text('أنشر طلبك'));
    await frames(tester);
    expect(users.published.length, 1);
    expect(users.published.single.siteUploadIds, <String?>['u-back'], reason: 'the photo that landed a step back');
  });

  // Both galleries: the site's photos, and the reference photos an idea brought.
  for (final bool reference in <bool>[false, true]) {
    testWidgets('A FORM CLOSED WHILE A ${reference ? 'REFERENCE' : 'SITE'} PHOTO UPLOADS says nothing after it is gone: the '
        'picker\'s «0» and the upload landing later both find it closed', (WidgetTester tester) async {
      gallery();
      final _Users users = await open(tester,
          inspiration: reference ? <String>['https://files.mokawlon.com/public/images/t2_idea.webp'] : const <String>[]);
      await toLastStep(tester, photos: reference);
      final Finder add = find.text('أضف صورة');
      expect(add, findsNWidgets(reference ? 2 : 1), reason: 'the gallery to pick in, or nothing below proves anything');
      await tester.ensureVisible(reference ? add.last : add.first);
      await tester.tap(reference ? add.last : add.first);
      await frames(tester);
      expect(users.held.length, 1, reason: 'the pick went to the upload, or nothing below proves anything');

      await tester.pumpWidget(const SizedBox());
      await tester.pump();
      users.held.single.complete(const PickedPhoto(url: 'https://files.mokawlon.com/public/images/t2_gone.webp', uploadId: 'u-gone'));
      await tester.pump();
      expect(tester.takeException(), isNull);
      expect(users.published, isEmpty);
    });
  }
}
