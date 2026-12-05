// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «انشر مشروعك»'s rules (the owner, 15 Nov 2026, first-hand: «sometimes I get a generic error, some
// fields is not correct; be specific and show each error»). The generic one was a 400 the form let
// through: three words of description passed it, and the API asks twenty characters.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/photo_uploads.dart';
import 'package:real_state/data/projects/project_schema.dart';
import 'package:real_state/data/projects/request_draft_rules.dart';

/// A whole bathroom project's answers, every required one given.
Map<String, dynamic> _specs() => <String, dynamic>{
      'bathroomCount': 2,
      'propertyKind': 'شقة',
      'propertyStatus': 'مسكون حالياً',
      'accessRoad': 'شارع فرعي',
      'startWindow': 'خلال أسبوع',
      'materialsBy': 'على المقاول بالكامل',
    };

const String _good = 'تجديد حمامين في شقة مسكونة بحي الملقا';

List<RequestProblem> _problems({
  String type = 'bathroom',
  ProjectScope? scope = ProjectScope.supplyAndInstall,
  Map<String, dynamic>? specs,
  bool city = true,
  double? lat,
  double? lng,
  String min = '',
  String max = '',
  List<String>? trades,
  String details = _good,
  List<PickedPhoto> site = const <PickedPhoto>[],
  List<PickedPhoto> inspiration = const <PickedPhoto>[],
  bool creating = true,
  Set<RequestField> uncopied = const <RequestField>{},
  String? Function(String)? rejects,
}) =>
    requestProblems(
      spec: kProjectTypes[type],
      scope: scope,
      specs: specs ?? _specs(),
      cityChosen: city,
      lat: lat,
      lng: lng,
      budgetMin: min,
      budgetMax: max,
      trades: trades ?? <String>['سباكة'],
      details: details,
      sitePhotos: site,
      inspiration: inspiration,
      creating: creating,
      uncopied: uncopied,
      rejects: rejects ?? (_) => null,
    );

void main() {
  group('THE DESCRIPTION, counted as the API counts it', () {
    test('«دهان شقة كاملة» — three words, fourteen letters — is short, and says how short', () {
      expect(requestDetailsProblem('دهان شقة كاملة'), '$kRequestDetailsShort (كتبت 14)');
    });

    test('19 code points is short, 20 is enough, and the text is TRIMMED first, as it is sent', () {
      const String twenty = 'دهان شقة كاملة بالرل'; // 20 code points, 3 words.
      expect(twenty.runes.length, 20);
      expect(requestDetailsProblem(twenty), isNull);
      expect(requestDetailsProblem(twenty.substring(0, 19)), isNotNull);
      expect(requestDetailsProblem('   ${twenty.substring(0, 19)}      '), '$kRequestDetailsShort (كتبت 19)',
          reason: 'spaces around the text are not sent, so they do not count');
    });

    test('a letter\'s marks are code points of their own: the API counts them, and so does this', () {
      // Twelve letters, each with a fatha: 24 code points, though a reader sees twelve letters.
      const String marked = 'بَيْتٌ كَبِيرٌ جِدًّا';
      expect(marked.runes.length, greaterThanOrEqualTo(20));
      expect(requestDetailsProblem(marked), isNull);
    });

    test('4000 code points is the ceiling: an emoji is ONE code point and two UTF-16 units', () {
      const String head = 'كلمة كلمة ';
      final String at = head + '😀' * (kRequestDetailsMaxChars - head.runes.length);
      expect(at.runes.length, kRequestDetailsMaxChars);
      expect(at.length, greaterThan(kRequestDetailsMaxChars), reason: 'or this does not tell code points from units');
      expect(requestDetailsProblem(at), isNull);
      expect(requestDetailsProblem('$at😀'), kRequestDetailsLong);
    });

    test('empty, and fewer than three words, each have their own sentence', () {
      expect(requestDetailsProblem('   '), kRequestDetailsEmpty);
      expect(requestDetailsProblem('ترميمشاملللحماماتوالمطبخ والصالة'), kRequestDetailsFewWords);
    });
  });

  test('THE BOUNDS ARE THE API\'S: read out of request-routes.ts DRAFT_BODY', () {
    final String routes = File('../backend/api/src/request-routes.ts').readAsStringSync();
    final String body = routes.substring(routes.indexOf('const DRAFT_BODY'), routes.indexOf('const draftRefusal'));
    expect(body, contains("details: { type: 'string', minLength: $kRequestDetailsMinChars, maxLength: $kRequestDetailsMaxChars }"));
    expect(body, contains("lat: { type: ['number', 'null'], minimum: ${kRequestLatMin.toInt()}, maximum: ${kRequestLatMax.toInt()} }"));
    expect(body, contains("lng: { type: ['number', 'null'], minimum: ${kRequestLngMin.toInt()}, maximum: ${kRequestLngMax.toInt()} }"));
    expect(body, contains("budgetMin: { type: 'number', minimum: 0, maximum: ${kRequestBudgetCeiling.toInt()} }"));
    expect(body, contains("budgetMax: { type: 'number', minimum: 0, maximum: ${kRequestBudgetCeiling.toInt()} }"));
    expect(RegExp("tradeIds: \\{\\s*type: 'array', maxItems: $kRequestMaxTrades,").hasMatch(body), isTrue);
    expect(RegExp("siteUploadIds: \\{\\s*type: 'array', maxItems: $kMaxRequestPhotos,").hasMatch(body), isTrue);
    expect(RegExp("inspirationUploadIds: \\{\\s*type: 'array', maxItems: $kMaxRequestPhotos,").hasMatch(body), isTrue);
  });

  group('EVERY PROBLEM, each on its field and its step', () {
    test('a whole project has none', () {
      expect(_problems(), isEmpty);
    });

    test('several at once are all listed, in the order the form asks, each on its step', () {
      final List<RequestProblem> all = _problems(
        specs: <String, dynamic>{..._specs()}..remove('bathroomCount')..remove('startWindow'),
        city: false,
        trades: <String>[],
        details: 'دهان شقة كاملة',
      );
      expect(all.map((RequestProblem p) => p.frame).toList(),
          <String>['spec:bathroomCount', 'spec:startWindow', 'city', 'trades', 'details']);
      final ProjectTypeSpec spec = kProjectTypes['bathroom']!;
      expect(all.map((RequestProblem p) => requestProblemStep(p, spec, ProjectScope.supplyAndInstall)).toList(),
          <int>[1, 3, 2, 4, 5]);
      expect(all.firstWhere((RequestProblem p) => p.field == RequestField.city).message, kRequestPickCity);
      expect(all.firstWhere((RequestProblem p) => p.field == RequestField.trades).message, kRequestPickTrade);
    });

    test('no type: the type; a type without a scope (or with one it does not offer): the scope', () {
      expect(_problems(type: 'nope').map((RequestProblem p) => p.field), contains(RequestField.type));
      expect(_problems(scope: null).single.field, RequestField.scope);
      final ProjectTypeSpec spec = kProjectTypes['bathroom']!;
      final ProjectScope foreign = ProjectScope.values.firstWhere((ProjectScope s) => !spec.scopes.contains(s));
      expect(_problems(scope: foreign).single.field, RequestField.scope);
    });

    test('a deadline with no start date is the DEADLINE\'s problem, on the timing step', () {
      final List<RequestProblem> p =
          _problems(specs: <String, dynamic>{..._specs(), 'startWindow': 'غير محدد', 'hardDeadline': 'قبل رمضان'});
      expect(p.single.specKey, 'hardDeadline');
      expect(p.single.message, projectDeadlineProblem(<String, dynamic>{'startWindow': 'غير محدد', 'hardDeadline': 'x'}));
      expect(requestProblemStep(p.single, kProjectTypes['bathroom'], ProjectScope.supplyAndInstall), 3);
    });

    test('a pin outside the Kingdom\'s box, or half a pin, is the map\'s problem', () {
      expect(_problems(lat: 24.7, lng: 46.7), isEmpty);
      expect(_problems(lat: 51.5, lng: 46.7).single.field, RequestField.pin);
      expect(_problems(lat: 24.7, lng: -0.1).single.field, RequestField.pin);
      expect(_problems(lat: 24.7).single.field, RequestField.pin);
    });

    test('the budget: backwards is the lower one\'s, over the ceiling is each one\'s own', () {
      expect(_problems(min: '500000', max: '300000').single, const RequestProblem(RequestField.budgetMin, kRequestBudgetBackwards));
      expect(_problems(min: '100000001').single.field, RequestField.budgetMin);
      expect(_problems(max: '100000001').single.field, RequestField.budgetMax);
      expect(_problems(min: '100000000', max: '100000000'), isEmpty);
      expect(_problems(min: '300000', max: '300000'), isEmpty);
    });

    test('the content filter: on the description, or on the catalogue answer that holds the word', () {
      String? rude(String t) => t.contains('بذيء') ? 'كلمة غير لائقة' : null;
      expect(_problems(details: '$_good بذيء', rejects: rude).single.field, RequestField.details);
      final List<RequestProblem> spec =
          _problems(specs: <String, dynamic>{..._specs(), 'hardDeadline': 'بذيء'}, rejects: rude);
      expect(spec.single.specKey, 'hardDeadline');
      expect(spec.single.message, contains('كلمة غير لائقة'));
    });

    test('a photograph with no upload stops a CREATE only where its copy FAILED; never an edit', () {
      const PickedPhoto bare = PickedPhoto(url: 'https://x/1.jpg');
      const PickedPhoto sent = PickedPhoto(url: 'https://x/2.jpg', uploadId: 'u-2');
      const Set<RequestField> both = <RequestField>{RequestField.sitePhotos, RequestField.inspiration};
      expect(_problems(site: const <PickedPhoto>[sent], uncopied: both), isEmpty);
      expect(_problems(site: const <PickedPhoto>[sent, bare], inspiration: const <PickedPhoto>[bare]), isEmpty,
          reason: 'before a copy was tried, the publish copies them: nothing to tell the customer yet');
      expect(_problems(site: const <PickedPhoto>[sent, bare], uncopied: const <RequestField>{RequestField.sitePhotos}).single,
          const RequestProblem(RequestField.sitePhotos, kRequestSitePhotoNotUploaded));
      expect(
          _problems(inspiration: const <PickedPhoto>[bare], uncopied: const <RequestField>{RequestField.inspiration}).single,
          const RequestProblem(RequestField.inspiration, kRequestInspirationNotUploaded));
      expect(_problems(inspiration: const <PickedPhoto>[bare], uncopied: const <RequestField>{RequestField.sitePhotos}),
          isEmpty, reason: 'one gallery\'s failed copy is not the other\'s');
      expect(
          _problems(
              site: const <PickedPhoto>[bare], inspiration: const <PickedPhoto>[bare], uncopied: both, creating: false),
          isEmpty);
    });
  });

  test('ONLY WHAT THE PAIR ASKS IS SENT: another type\'s answers, and empty ones, stay behind', () {
    final ProjectTypeSpec bathroom = kProjectTypes['bathroom']!;
    final Set<String> asked = <String>{
      for (final SpecField f in fieldsFor(bathroom, ProjectScope.supplyAndInstall)) f.key,
    };
    // A question another type asks and this one does not: what a type change leaves in the form.
    final String foreign = kProjectTypes.values
        .expand((ProjectTypeSpec t) => t.fields)
        .map((SpecField f) => f.key)
        .firstWhere((String k) => !asked.contains(k));
    final Map<String, dynamic> sent = requestSpecsToSend(bathroom, ProjectScope.supplyAndInstall,
        <String, dynamic>{..._specs(), foreign: 3, 'hardDeadline': '  ', 'notAQuestion': 'x'});
    // «توريد المواد» stays behind too: «توريد وتنفيذ» is its answer, and the form does not ask it (pathwalk F05).
    expect(sent, <String, dynamic>{..._specs()}..remove('materialsBy'));
    expect(requestSpecsToSend(bathroom, ProjectScope.supplyAndInstall, _specs()), isNot(contains('materialsBy')));
  });

  group('A FOLLOW-UP NOBODY IS SHOWN never blocks a step (the site lane, porting pform, 23 Nov 2026)', () {
    // `requestProblems` is what the form gates «التالي» and the publish on. It checked every question of a step, the
    // follow-ups behind a «لا» too, while the catalogue's own validators skip them (`followUpHidden`): a hidden question
    // could hold the customer on a step with nothing on screen to fix.
    const SpecField parent = SpecField(key: 'tFollowParent', label: 'يوجد شيء', kind: SpecKind.boolean, hint: 'سؤال');
    const SpecField child = SpecField(
        key: 'tFollowChild', label: 'كم منه', kind: SpecKind.integer, min: 1, max: 9, required: true,
        whenTrue: 'tFollowParent', hint: 'سؤال يتبعه');
    const ProjectTypeSpec spec = ProjectTypeSpec(
        key: 'tFollow', label: 'نوع للاختبار', family: ProjectFamily.service, hint: 'للاختبار',
        fields: <SpecField>[parent, child], trades: <String>['سباك'], scopes: <ProjectScope>[ProjectScope.labourOnly],
        shared: <String>['accessNotes', 'startWindow', 'warrantyExpected']);
    List<RequestProblem> problems(Map<String, dynamic> specs) => requestProblems(
          spec: spec, scope: ProjectScope.labourOnly, specs: <String, dynamic>{'startWindow': 'فوراً', ...specs},
          cityChosen: true, lat: null, lng: null, budgetMin: '', budgetMax: '', trades: <String>['سباك'],
          details: _good, sitePhotos: const <PickedPhoto>[], inspiration: const <PickedPhoto>[], creating: true,
          rejects: (_) => null);
    List<String?> keys(Map<String, dynamic> specs) => problems(specs).map((RequestProblem p) => p.specKey).toList();

    test('a REQUIRED follow-up under «لا», or under no answer, is not asked, so it is not missing', () {
      expect(keys(<String, dynamic>{'tFollowParent': false}), isEmpty);
      expect(keys(<String, dynamic>{}), isEmpty);
      // The same validators the stepper's own section check uses agree.
      expect(validateProjectSpecsSection(spec, ProjectScope.labourOnly, <String, dynamic>{'tFollowParent': false}, 0),
          isNull);
    });

    test('a stale answer left behind a «لا» is not checked: it is not sent either', () {
      expect(keys(<String, dynamic>{'tFollowParent': false, 'tFollowChild': 99}), isEmpty);
      expect(requestSpecsToSend(spec, ProjectScope.labourOnly, <String, dynamic>{'tFollowParent': false, 'tFollowChild': 3}),
          isNot(contains('tFollowChild')));
      // The catalogue's own case: «ساعات التشغيل من البطاريات» (1 to 72) behind «مطلوب بطاريات تخزين: لا».
      final List<RequestProblem> solar = requestProblems(
          spec: kProjectTypes['solar'], scope: ProjectScope.supplyAndInstall,
          specs: <String, dynamic>{
            'solarSubType': kProjectTypes['solar']!.fields.first.options.first, 'propertyKind': 'فيلا',
            'propertyStatus': 'مسكون حالياً', 'startWindow': 'فوراً', 'solarBatteries': false, 'solarBackupHours': 500,
          },
          cityChosen: true, lat: null, lng: null, budgetMin: '', budgetMax: '', trades: <String>['طاقة شمسية'],
          details: _good, sitePhotos: const <PickedPhoto>[], inspiration: const <PickedPhoto>[], creating: true,
          rejects: (_) => null);
      expect(solar.map((RequestProblem p) => p.specKey), isNot(contains('solarBackupHours')));
    });

    test('once the parent is «نعم» the follow-up is asked, and checked like any question', () {
      expect(keys(<String, dynamic>{'tFollowParent': true}), <String>['tFollowChild']);
      expect(keys(<String, dynamic>{'tFollowParent': true, 'tFollowChild': 99}), <String>['tFollowChild']);
      expect(keys(<String, dynamic>{'tFollowParent': true, 'tFollowChild': 3}), isEmpty);
    });
  });

  group('a supply-only contract\'s delivery question, left unanswered', () {
    test('is a problem on ITS question, in the owner\'s words — not «اختر مطلوب التوصيل للموقع»', () {
      final List<RequestProblem> p = _problems(
        type: 'kitchenCloset',
        scope: ProjectScope.supplyOnly,
        specs: <String, dynamic>{
          'unitKind': 'مطبخ', 'propertyKind': 'فيلا', 'propertyStatus': 'جديد غير مسكون', 'accessRoad': 'شارع فرعي',
          'startWindow': 'خلال أسبوع', 'quantitiesKnown': 'تقديرية',
        },
      );
      expect(p.map((RequestProblem x) => x.specKey), <String?>['deliveryToSite']);
      expect(p.single.message, 'حدّد إن كان التوصيل للموقع مطلوبًا');
      expect(p.single.message, isNot('اختر مطلوب التوصيل للموقع'));
    });
  });

  group('THE SERVER\'S REFUSAL, on the field it names', () {
    test('a 400\'s issues: each path\'s first segment is the field, in the form\'s words', () {
      final List<RequestProblem> p = problemsFromApi(const ApiException(400, 'validation_failed', issues: <String>[
        '/details must NOT have fewer than 20 characters',
        '/cityId must be >= 1',
        '/lat must be <= 33',
        '/tradeIds must NOT have more than 5 items',
        '/inspirationUploadIds/0 must match pattern "^[0-9a-f-]{36}\$"',
        '/sitePhotos must NOT have more than 6 items',
        '/budgetMax must be <= 100000000',
        '/projectTypeKey must NOT have more than 60 characters',
        '/contractScope must be string,null',
        'body must have required property \'details\'',
        'body must match exactly one schema in oneOf',
      ]));
      expect(p, <RequestProblem>[
        const RequestProblem(RequestField.details, kRequestDetailsShort),
        const RequestProblem(RequestField.city, kRequestCityRefused),
        const RequestProblem(RequestField.pin, kRequestPinRefused),
        const RequestProblem(RequestField.trades, kRequestTooManyTrades),
        const RequestProblem(RequestField.inspiration, kRequestInspirationRefused),
        const RequestProblem(RequestField.sitePhotos, kRequestTooManyPhotos),
        const RequestProblem(RequestField.budgetMax, kRequestBudgetMaxTooBig),
        const RequestProblem(RequestField.type, kRequestTypeRefused),
        const RequestProblem(RequestField.scope, kRequestScopeRefused),
      ], reason: 'the two body-level issues name no field, and are left to the line above the form');
      expect(
          problemsFromApi(const ApiException(400, 'validation_failed',
                  issues: <String>['/details must NOT have more than 4000 characters']))
              .single
              .message,
          kRequestDetailsLong);
    });

    test('a 409/422\'s field, in the message table\'s words for its reason', () {
      expect(
          problemsFromApi(const ApiException(409, 'conflict',
                  extra: <String, dynamic>{'reason': 'unknown_city', 'field': 'cityId'}))
              .single,
          RequestProblem(RequestField.city, kApiMessages['unknown_city']!));
      expect(
          problemsFromApi(const ApiException(422, 'budget_backwards', extra: <String, dynamic>{'field': 'budgetMax'}))
              .single,
          RequestProblem(RequestField.budgetMax, kApiMessages['budget_backwards']!));
    });

    test('Goods E6S: a 400 spec_not_whole names a catalogue key no box of this form owns, so it marks none and the page shows its one line', () {
      // `problemsFromApi` reads a `field` only for a 409 or a 422; a 400's is for the paused site and the logs. The request form's
      // failure line (`writeFailureText`, the code table) is what says it, so nothing here may turn it into a box's problem.
      expect(problemsFromApi(const ApiException(400, 'spec_not_whole', extra: <String, dynamic>{'field': 'bathroomCount'})), isEmpty);
    });

    test('a duplicate project is the DESCRIPTION\'s: the server measures it there, and changing it is the way past', () {
      expect(
          problemsFromApi(const ApiException(409, 'duplicate_request', extra: <String, dynamic>{'field': 'details'}))
              .single,
          RequestProblem(RequestField.details, kApiMessages['duplicate_request']!));
      expect(
          problemsFromApi(const ApiException(422, 'duplicate_photo', extra: <String, dynamic>{'field': 'inspirationPhotos'}))
              .single,
          RequestProblem(RequestField.inspiration, kApiMessages['duplicate_photo']!));
    });

    test('a refusal that names no field names none: the network, a duplicate, an unknown field', () {
      expect(problemsFromApi(const ApiException(0, 'network')), isEmpty);
      expect(problemsFromApi(const ApiException(409, 'duplicate_request')), isEmpty);
      expect(problemsFromApi(const ApiException(0, 'photo_not_uploaded')), isEmpty);
      expect(problemsFromApi(const ApiException(409, 'conflict', extra: <String, dynamic>{'field': 'whatever'})),
          isEmpty);
      expect(problemsFromApi(const ApiException(400, 'validation_failed')), isEmpty);
    });
  });

  // The budget boxes through K1 (goods B20, 5 Dec 2026): the one reader (`readBudgetBox`), the labelled lines, the live frame's union, and the two texts a box
  // opens on. Every sentence below is a LITERAL, never K1's own constant: a reworded sentence must turn a row red here.
  group('the two budget boxes read riyals with K1', () {
    const String whole = 'اكتب المبلغ بالريال الكامل بلا كسور مثل 4500';
    const String digitsOnly = 'اكتب المبلغ بالأرقام فقط';
    const RequestProblem minTooBig = RequestProblem(RequestField.budgetMin, 'أقل ميزانية أكبر من المسموح — 100,000,000 ريال كحد أقصى');
    const RequestProblem maxTooBig = RequestProblem(RequestField.budgetMax, 'أعلى ميزانية أكبر من المسموح — 100,000,000 ريال كحد أقصى');
    const RequestProblem backwards = RequestProblem(RequestField.budgetMin, 'أقل ميزانية يجب أن تكون أصغر من أعلى ميزانية');
    const RequestProblem minNamed = RequestProblem(RequestField.budgetMin, 'أقل ميزانية: $whole');
    const RequestProblem maxNamed = RequestProblem(RequestField.budgetMax, 'أعلى ميزانية: $whole');
    const RequestProblem minNotNumber = RequestProblem(RequestField.budgetMin, 'أقل ميزانية: $digitsOnly');
    const RequestProblem maxNotNumber = RequestProblem(RequestField.budgetMax, 'أعلى ميزانية: $digitsOnly');

    test('a text the box cannot read is the problem of ITS box, in its own labelled words', () {
      for (final String text in <String>['4,5', '4.5', '10.5', '10.000', '1.2.3', '.', '.5', '4500.0', '4500.50', '10,', '100,000,000.50']) {
        expect(_problems(min: text), <RequestProblem>[minNamed], reason: 'min «$text»');
        expect(_problems(max: text), <RequestProblem>[maxNamed], reason: 'max «$text»');
      }
      for (final String text in <String>['abc', 'ريال', '4500 abc', '45a']) {
        expect(_problems(min: text), <RequestProblem>[minNotNumber], reason: 'min «$text»');
        expect(_problems(max: text), <RequestProblem>[maxNotNumber], reason: 'max «$text»');
      }
    });

    test('a number over the ceiling says the sentence the form always said, each box its own', () {
      for (final String text in <String>['100000001', '100,000,001', '1,000,000,000', '1234567890', '99999999999', '123456789012345678901234567890']) {
        expect(_problems(min: text), <RequestProblem>[minTooBig], reason: 'min «$text»');
        expect(_problems(max: text), <RequestProblem>[maxTooBig], reason: 'max «$text»');
      }
      expect(_problems(min: '100,000,000.5'), <RequestProblem>[minNamed], reason: 'a fraction over the ceiling is a fraction first');
    });

    test('a readable text is no problem, grouped or not, in any digits, with or without a unit word', () {
      for (final String text in <String>['', '   ', '0', '4500', '4,500', '38,000', '38000', '٤٥٠٠', '۴۵۰۰', '4 500', '4500 ريال', 'SAR 4500', '4500.', '000123', '0050', '100000000', '100,000,000']) {
        expect(_problems(min: text), isEmpty, reason: 'min «$text»');
        expect(_problems(max: text), isEmpty, reason: 'max «$text»');
      }
    });

    test('two held boxes are two problems, min first, never the same line twice', () {
      expect(_problems(min: '4,5', max: '10.5'), <RequestProblem>[minNamed, maxNamed]);
      expect(_problems(min: 'abc', max: '4,5'), <RequestProblem>[minNotNumber, maxNamed]);
      expect(_problems(min: '100000001', max: '200000000'), <RequestProblem>[minTooBig, maxTooBig]);
      expect(minNamed.message == maxNamed.message, isFalse);
    });

    test('backwards is judged only between two readable boxes, and is the minimum box\'s', () {
      expect(_problems(min: '500,000', max: '300,000'), <RequestProblem>[backwards]);
      expect(_problems(min: '500000', max: '300,000'), <RequestProblem>[backwards], reason: 'the grouped text is read, not 0');
      expect(_problems(min: '٥٠٠٠٠٠', max: '300000 ريال'), <RequestProblem>[backwards]);
      expect(_problems(min: '300,000', max: '300,000'), isEmpty);
      expect(_problems(min: '300,000', max: '500,000'), isEmpty);
      expect(_problems(min: '500,000', max: '0'), isEmpty, reason: 'a max of 0 is no max');
      expect(_problems(min: '0', max: '300,000'), isEmpty);
      expect(_problems(min: '4,5', max: '300,000'), <RequestProblem>[minNamed], reason: 'a held min is named, never backwards');
      expect(_problems(min: '500,000', max: 'abc'), <RequestProblem>[maxNotNumber]);
      expect(_problems(min: '500,000', max: '10.000'), <RequestProblem>[maxNamed], reason: '«10.000» is ten for goods\' reader, and held here');
      expect(_problems(min: '200,000,000', max: '300,000'), <RequestProblem>[minTooBig]);
    });

    test('requestBudgetHeldProblems: min then max, held only, never backwards', () {
      expect(requestBudgetHeldProblems('', ''), isEmpty);
      expect(requestBudgetHeldProblems('4,5', ''), <RequestProblem>[minNamed]);
      expect(requestBudgetHeldProblems('', 'abc'), <RequestProblem>[maxNotNumber]);
      expect(requestBudgetHeldProblems('10.5', '100000001'), <RequestProblem>[minNamed, maxTooBig]);
      expect(requestBudgetHeldProblems('500,000', '300,000'), isEmpty, reason: 'backwards is the gate\'s, never live');
    });

    test('requestBudgetFrameProblems: the held lines first, each problem once, only the budget frame\'s', () {
      const RequestProblem city = RequestProblem(RequestField.city, 'اختر مدينة المشروع');
      // After «التالي» the page's own list holds the held line too: one copy.
      expect(requestBudgetFrameProblems(shown: const <RequestProblem>[minNamed], budgetMin: '4,5', budgetMax: ''), <RequestProblem>[minNamed]);
      expect(requestBudgetFrameProblems(shown: const <RequestProblem>[minNamed, maxNamed], budgetMin: '4,5', budgetMax: '10.5'), <RequestProblem>[minNamed, maxNamed]);
      // Before «التالي» the page shows nothing: the held line is the frame's alone.
      expect(requestBudgetFrameProblems(shown: const <RequestProblem>[], budgetMin: '4,5', budgetMax: ''), <RequestProblem>[minNamed]);
      // The backwards line comes after the held ones, and stays alone when nothing is held.
      expect(requestBudgetFrameProblems(shown: const <RequestProblem>[backwards], budgetMin: '500,000', budgetMax: '300,000'), <RequestProblem>[backwards]);
      expect(requestBudgetFrameProblems(shown: const <RequestProblem>[maxTooBig, backwards], budgetMin: '4,5', budgetMax: '200000000'), <RequestProblem>[minNamed, maxTooBig, backwards]);
      // A problem the server named that still stands is kept once; one the text no longer holds is the page's to drop, and a held one is not doubled.
      const RequestProblem server = RequestProblem(RequestField.budgetMax, 'أعلى ميزانية أكبر من المسموح — 100,000,000 ريال كحد أقصى');
      expect(requestBudgetFrameProblems(shown: const <RequestProblem>[server, server], budgetMin: '', budgetMax: '100000001'), <RequestProblem>[maxTooBig]);
      expect(requestBudgetFrameProblems(shown: const <RequestProblem>[server], budgetMin: '', budgetMax: '5,000'), <RequestProblem>[server]);
      // Nothing held: the shown ones of the budget frame only, never another frame's.
      expect(requestBudgetFrameProblems(shown: const <RequestProblem>[city], budgetMin: '', budgetMax: ''), isEmpty);
      expect(requestBudgetFrameProblems(shown: const <RequestProblem>[city, backwards], budgetMin: '500,000', budgetMax: '300,000'), <RequestProblem>[backwards]);
      expect(requestBudgetFrameProblems(shown: const <RequestProblem>[city, minNamed], budgetMin: '4,5', budgetMax: ''), <RequestProblem>[minNamed]);
    });

    test('readBudgetBox and budgetBoxValue: the number the wire sends, 0 for blank and for held', () {
      expect(budgetBoxValue('38,000'), 38000, reason: 'the trap: num.tryParse(«38,000») is null, which was 0');
      expect(budgetBoxValue('38000'), 38000);
      expect(budgetBoxValue('٤٥٠٠'), 4500);
      expect(budgetBoxValue('4500 ريال'), 4500);
      expect(budgetBoxValue('4500.'), 4500);
      expect(budgetBoxValue('000123'), 123);
      expect(budgetBoxValue('100,000,000'), 100000000);
      expect(budgetBoxValue(''), 0);
      expect(budgetBoxValue('0'), 0);
      for (final String held in <String>['4,5', '10.5', '10.000', 'abc', '100,000,001', '.', '1.2.3']) {
        expect(budgetBoxValue(held), 0, reason: '«$held» is held, so it sends nothing');
      }
      expect(readBudgetBox('38,000').value, 38000);
      expect(readBudgetBox('4,5').value, isNull);
    });

    test('requestBudgetBoxText: the stored number grouped, a stored fraction as it is, nothing for none', () {
      expect(requestBudgetBoxText(750000), '750,000');
      expect(requestBudgetBoxText(1500000), '1,500,000');
      expect(requestBudgetBoxText(100000000), '100,000,000');
      expect(requestBudgetBoxText(4500), '4,500');
      expect(requestBudgetBoxText(4500.0), '4,500');
      expect(requestBudgetBoxText(999), '999');
      expect(requestBudgetBoxText(0), '');
      expect(requestBudgetBoxText(-1), '');
      expect(requestBudgetBoxText(4500.5), '4500.5');
      expect(requestBudgetBoxText(10.25), '10.25');
    });

    test('requestBudgetDraftText: an old digits-only draft reopens grouped, anything else as it was saved', () {
      expect(requestBudgetDraftText('38000'), '38,000');
      expect(requestBudgetDraftText('750000'), '750,000');
      expect(requestBudgetDraftText('100000000'), '100,000,000');
      expect(requestBudgetDraftText('0'), '0');
      expect(requestBudgetDraftText('500'), '500');
      expect(requestBudgetDraftText('0050'), '0050');
      expect(requestBudgetDraftText('000123'), '000123');
      expect(requestBudgetDraftText('38,000'), '38,000');
      expect(requestBudgetDraftText('4,5'), '4,5');
      expect(requestBudgetDraftText('10.5'), '10.5');
      expect(requestBudgetDraftText('4500 ريال'), '4500 ريال');
      expect(requestBudgetDraftText('٣٨٠٠٠'), '٣٨٠٠٠', reason: 'only plain digits are regrouped here; the reader and the box fold the rest');
      expect(requestBudgetDraftText(''), '');
    });
  });
}
