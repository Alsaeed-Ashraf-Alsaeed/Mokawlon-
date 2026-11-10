// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/request_completeness.dart';
import 'package:real_state/data/projects/project_schema.dart';

/// The readiness score, and the promise that the site computes the same one.
///
/// The exact numbers here are asserted rather than a range, because the web
/// twin (`webapp/src/lib/__tests__/completeness.test.ts`) asserts the same ones
/// against the same inputs. A request that reads «مفصّل» on the phone and
/// «مختصر» in the browser is two products disagreeing about one document.
void main() {
  AskedService request({
    String projectType = '',
    String contractScope = '',
    Map<String, dynamic>? specs,
    List<String> images = const <String>[],
    num budgetMin = 0,
    num budgetMax = 0,
    String locationUrl = '',
    List<String> services = const <String>[],
    String details = 'ترميم حمام',
  }) =>
      AskedService(
        customerName: 'عميل',
        customerImageUrl: '',
        customerPhone: '+966500000001',
        serviceDetails: details,
        date: '2026-09-09 01:00:00.000000',
        location: 'الرياض',
        projectType: projectType,
        contractScope: contractScope,
        specs: specs,
        images: images,
        budgetMin: budgetMin,
        budgetMax: budgetMax,
        locationUrl: locationUrl,
        services: services,
      );

  /// Every question a bathroom under توريد وتنفيذ asks, answered.
  Map<String, dynamic> fullBathroom() {
    final ProjectTypeSpec spec = kProjectTypes['bathroom']!;
    final Map<String, dynamic> answers = <String, dynamic>{};
    for (final SpecField f in fieldsFor(spec, ProjectScope.supplyAndInstall)) {
      switch (f.kind) {
        case SpecKind.integer:
        case SpecKind.decimal:
          answers[f.key] = f.min ?? 1;
          break;
        case SpecKind.boolean:
          answers[f.key] = true;
          break;
        case SpecKind.choice:
          answers[f.key] = f.options.first;
          break;
        case SpecKind.multiChoice:
          answers[f.key] = <String>[f.options.first];
          break;
        case SpecKind.text:
          answers[f.key] = 'نص';
          break;
      }
    }
    return answers;
  }

  test('the back catalogue scores as thin, and says why', () {
    // A paragraph and a city — every request written before the catalogue.
    final RequestCompleteness c = RequestCompleteness.of(request());
    expect(c.percent, 0);
    expect(c.readiness, RequestReadiness.thin);
    expect(c.readiness.label, 'مختصر');
    // The brief is the biggest single gap, so it is what to fix first.
    expect(c.topGap?.label, 'نوع المشروع وتفاصيله');
    expect(c.topGap?.weight, 45);
  });

  test('a fully answered request scores 100 and reads as quotable', () {
    final RequestCompleteness c = RequestCompleteness.of(request(
      projectType: 'bathroom',
      contractScope: 'supplyAndInstall',
      specs: fullBathroom(),
      images: <String>['https://x/a.webp'],
      budgetMin: 20000,
      budgetMax: 40000,
      locationUrl: 'https://maps.app.goo.gl/abc',
      services: <String>['سباك'],
      details: 'ترميم حمامين في شقة مسكونة مع تغيير السباكة بالكامل وعزل '
          'مائي جديد وتبديل الأطقم والخلاطات كلها قبل نهاية الشهر القادم',
    ));
    expect(c.percent, 100);
    expect(c.gaps, isEmpty);
    expect(c.readiness, RequestReadiness.quotable);
    expect(c.topGap, isNull);
  });

  test('a half-answered brief earns half of its weight, not none', () {
    // The point of scoring the brief by fraction: a request that answered the
    // access questions and skipped the timing is genuinely further along than
    // one that answered nothing, and a yes/no would call them the same.
    final ProjectTypeSpec spec = kProjectTypes['bathroom']!;
    final List<SpecField> fields =
        fieldsFor(spec, ProjectScope.supplyAndInstall);
    final Map<String, dynamic> full = fullBathroom();
    final Map<String, dynamic> half = <String, dynamic>{
      for (final SpecField f in fields.take(fields.length ~/ 2))
        f.key: full[f.key],
    };

    final RequestCompleteness c = RequestCompleteness.of(request(
      projectType: 'bathroom',
      contractScope: 'supplyAndInstall',
      specs: half,
    ));
    final int answered = half.length;
    expect(c.percent, (45 * answered) ~/ fields.length);
    expect(c.gaps.any((RequestGap g) => g.label == 'بقية أسئلة المشروع'), isTrue);
  });

  test('each fact is worth exactly what the web twin says it is', () {
    // Asserted one at a time so a weight cannot drift on one side unnoticed.
    int only({
      List<String> images = const <String>[],
      num budgetMin = 0,
      String locationUrl = '',
      List<String> services = const <String>[],
      String details = 'ترميم حمام',
    }) =>
        RequestCompleteness.of(request(
          images: images,
          budgetMin: budgetMin,
          locationUrl: locationUrl,
          services: services,
          details: details,
        )).percent;

    expect(only(images: <String>['https://x/a.webp']), 18);
    expect(only(budgetMin: 5000), 12);
    expect(only(locationUrl: 'https://maps.app.goo.gl/abc'), 10);
    expect(only(services: <String>['سباك']), 8);
    expect(only(details: List<String>.filled(15, 'كلمة').join(' ')), 7);
    // Fourteen words is not fifteen.
    expect(only(details: List<String>.filled(14, 'كلمة').join(' ')), 0);
  });

  test('a rejected maps link counts as no link', () {
    // `mapsUrlOrEmpty` drops anything that is not a known maps host on the way
    // into the model, so a phishing URL cannot buy a request ten points.
    expect(
      RequestCompleteness.of(request(locationUrl: 'https://evil.example/x'))
          .percent,
      0,
    );
  });

  test('a pin on the map is a site location: the form has no link field since 10 Nov 2026', () {
    // The owner: "google map link remove it". A project posted with only a pin must still earn the ten
    // points and show the detail page's «افتح موقع المشروع» button; both read `hasSiteLocation`.
    final AskedService pinned = request()
      ..lat = 24.7136
      ..lng = 46.6753;
    expect(pinned.hasSiteLocation, isTrue);
    expect(RequestCompleteness.of(pinned).percent, 10);

    // One coordinate is not a place.
    final AskedService half = request()..lat = 24.7136;
    expect(half.hasSiteLocation, isFalse);
    expect(RequestCompleteness.of(half).percent, 0);
  });

  test('the bucket boundaries are exactly 40 and 75', () {
    RequestReadiness at(int images, num budget, String url, List<String> t,
            String details) =>
        RequestCompleteness.of(request(
          images: images > 0 ? <String>['https://x/a.webp'] : const <String>[],
          budgetMin: budget,
          locationUrl: url,
          services: t,
          details: details,
        )).readiness;

    // 18 + 12 + 8 = 38 → still thin.
    expect(at(1, 5000, '', <String>['سباك'], 'ترميم حمام'),
        RequestReadiness.thin);
    // 18 + 12 + 10 = 40 → detailed.
    expect(at(1, 5000, 'https://maps.app.goo.gl/abc', const <String>[],
            'ترميم حمام'),
        RequestReadiness.detailed);
  });
}
