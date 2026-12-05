// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «انشر مشروعك»: EVERY problem with a draft, each tied to the field it is about (the owner, 15 Nov
// 2026, first-hand: «at the end sometimes I get a generic error, some fields is not correct; you have
// to be specific and show each error, and when the error is tapped it navigates to that field and the
// field should be red»).
//
// The generic one was the server's: the form asked for three words of description, the API for
// twenty characters (`backend/api/src/request-routes.ts`, DRAFT_BODY), so «دهان شقة كاملة» passed
// the form and came back as a 400 the form could only word as «أحد الحقول غير صحيح». The bounds here
// are the API's, in the API's unit (code points, which is what ajv's `minLength` counts), and a test
// reads them out of request-routes.ts so the two cannot drift again.
import '../amount_box_text.dart';
import '../api/api_client.dart';
import '../api/api_messages.dart';
import '../api/photo_uploads.dart';
import '../catalogue/spec_answer_problem.dart';
import '../form_number_text.dart' show NumberBoxKind;
import '../text_cut.dart';
import 'project_schema.dart';

/// The description's floor and ceiling, in CODE POINTS of the trimmed text (what is sent): the API's
/// `details: { minLength: 20, maxLength: 4000 }`.
const int kRequestDetailsMinChars = 20;
const int kRequestDetailsMaxChars = 4000;

/// The three-word floor the form has always asked, kept beside the API's: twenty letters of one word
/// say nothing a contractor can price.
const int kRequestDetailsMinWords = 3;

/// The API's budget ceiling (`budgetMin`/`budgetMax` maximum) and the trades' (`tradeIds` maxItems).
const num kRequestBudgetCeiling = 100000000;
const int kRequestMaxTrades = 5;

/// The API's pin bounds (`lat` 15..33, `lng` 34..56): the Kingdom's box.
const double kRequestLatMin = 15, kRequestLatMax = 33, kRequestLngMin = 34, kRequestLngMax = 56;

/// The six steps' count, and the step each catalogue section is asked on (`sectionsFor`'s order).
const int kRequestSteps = 6;
const List<int> kRequestSectionSteps = <int>[1, 2, 3, 4];

/// What a problem is about. `budgetMin` and `budgetMax` share one frame on the screen (one row), and
/// differ in which of the two takes the cursor.
enum RequestField { type, scope, spec, city, pin, budgetMin, budgetMax, trades, details, sitePhotos, inspiration }

/// One thing wrong with the draft: which field, and the sentence the field shows under it.
class RequestProblem {
  const RequestProblem(this.field, this.message, {this.specKey});

  final RequestField field;

  /// The catalogue question's key, for [RequestField.spec]; null for the others, and for a problem the
  /// server reported against the answers as a whole.
  final String? specKey;

  final String message;

  /// The frame on the screen this problem turns red: one per field, the two budgets one row.
  String get frame => switch (field) {
    RequestField.spec => 'spec:${specKey ?? ''}',
    RequestField.budgetMin || RequestField.budgetMax => 'budget',
    _ => field.name,
  };

  @override
  bool operator ==(Object other) =>
      other is RequestProblem && other.field == field && other.specKey == specKey && other.message == message;

  @override
  int get hashCode => Object.hash(field, specKey, message);

  @override
  String toString() => 'RequestProblem(${field.name}${specKey == null ? '' : ':$specKey'}, $message)';
}

/// The step (0-based) a problem's field is asked on, for this type and scope.
int requestProblemStep(RequestProblem p, ProjectTypeSpec? spec, ProjectScope? scope) {
  switch (p.field) {
    case RequestField.type:
    case RequestField.scope:
      return 0;
    case RequestField.spec:
      if (spec != null && scope != null && p.specKey != null) {
        final List<SpecSection> sections = sectionsFor(spec, scope);
        for (int i = 0; i < sections.length; i++) {
          if (sections[i].fields.any((SpecField f) => f.key == p.specKey)) return kRequestSectionSteps[i];
        }
      }
      return kRequestSectionSteps.first;
    case RequestField.city:
    case RequestField.pin:
      return 2;
    case RequestField.budgetMin:
    case RequestField.budgetMax:
    case RequestField.trades:
      return 4;
    case RequestField.details:
    case RequestField.sitePhotos:
    case RequestField.inspiration:
      return 5;
  }
}

/// The sentences, one place, so a test and the page say the same thing.
const String kRequestPickType = 'اختر نوع المشروع';
const String kRequestPickScope = 'اختر نطاق التعاقد';
const String kRequestPickCity = 'اختر مدينة المشروع';
const String kRequestCityRefused = 'المدينة غير مقبولة — اخترها من القائمة من جديد';
const String kRequestPinRefused = 'الموقع على الخريطة غير مقبول — أزل الدبوس أو ضعه داخل المملكة';
const String kRequestBudgetBackwards = 'أقل ميزانية يجب أن تكون أصغر من أعلى ميزانية';
const String kRequestBudgetMinTooBig = 'أقل ميزانية أكبر من المسموح — 100,000,000 ريال كحد أقصى';
const String kRequestBudgetMaxTooBig = 'أعلى ميزانية أكبر من المسموح — 100,000,000 ريال كحد أقصى';
const String kRequestPickTrade = 'اختر تخصصاً واحداً على الأقل ليصل طلبك للمقاولين';
const String kRequestTooManyTrades = 'التخصصات أكثر من المسموح — $kRequestMaxTrades كحد أقصى';
const String kRequestTradesRefused = 'التخصصات غير مقبولة — اخترها من القائمة من جديد';
const String kRequestDetailsEmpty = 'اكتب تفاصيل المشروع';
const String kRequestDetailsFewWords = 'لا يمكن أن تكون تفاصيل الخدمة أقل من ثلاث كلمات';
const String kRequestDetailsShort = 'تفاصيل المشروع قصيرة — اكتب $kRequestDetailsMinChars حرفًا على الأقل';
const String kRequestDetailsLong = 'تفاصيل المشروع أطول من المسموح — $kRequestDetailsMaxChars حرف كحد أقصى';
const String kRequestDetailsRefused = 'تفاصيل المشروع غير مقبولة — راجع ما كتبته';
const String kRequestSitePhotoNotUploaded = 'تعذّر رفع صورة من صور الموقع — تحقق من الاتصال وأعد المحاولة، أو أزلها';
const String kRequestInspirationNotUploaded =
    'تعذّر رفع صورة من الصور المرجعية — تحقق من الاتصال وأعد المحاولة، أو أزلها';
const String kRequestSitePhotosRefused = 'صور الموقع غير مقبولة — أزلها وأضفها من جديد';
const String kRequestInspirationRefused = 'الصور المرجعية غير مقبولة — أزلها وأضفها من جديد';
const String kRequestTooManyPhotos = 'الصور أكثر من المسموح — $kMaxRequestPhotos كحد أقصى';
const String kRequestTypeRefused = 'نوع المشروع غير مقبول — اختره من القائمة من جديد';
const String kRequestScopeRefused = 'نطاق التعاقد غير مقبول — اختره من القائمة من جديد';
const String kRequestSpecsRefused = 'إجابات تفاصيل المشروع غير مقبولة — راجعها';

/// Each gallery's ceiling (the API's `maxItems: 6`, the model's `kMaxRequestImages`).
const int kMaxRequestPhotos = 6;

/// What is wrong with the description, or null: empty, under three words, under
/// [kRequestDetailsMinChars] code points (the count said, so the customer knows how far they are), or
/// over [kRequestDetailsMaxChars].
String? requestDetailsProblem(String raw) {
  final String text = raw.trim();
  if (text.isEmpty) return kRequestDetailsEmpty;
  final int words = text.split(RegExp(r'\s+')).where((String w) => w.isNotEmpty).length;
  if (words < kRequestDetailsMinWords) return kRequestDetailsFewWords;
  final int chars = codePointCount(text);
  if (chars < kRequestDetailsMinChars) return '$kRequestDetailsShort (كتبت $chars)';
  if (chars > kRequestDetailsMaxChars) return kRequestDetailsLong;
  return null;
}

/// The answers a submit sends: only the questions this type and scope ask, and none left empty. A
/// draft from another type keeps that type's answers in the map (the form never forgets them, so a
/// customer who goes back finds them), and the API drops a key it does not declare — but it counts
/// them first, against `maxProperties`.
Map<String, dynamic> requestSpecsToSend(ProjectTypeSpec spec, ProjectScope scope, Map<String, dynamic> specs) {
  // A follow-up ([SpecField.whenTrue]) is asked only while the question it follows is answered yes, so its answer
  // goes only then: one given before the customer changed the parent to no is not a fact about this project.
  final Set<String> asked = <String>{
    for (final SpecField f in fieldsFor(spec, scope))
      if (!followUpHidden(f, specs)) f.key,
  };
  return <String, dynamic>{
    for (final MapEntry<String, dynamic> e in specs.entries)
      if (asked.contains(e.key) && !specAnswerMissing(e.value)) e.key: e.value,
  };
}

/// What a budget box holds, read by the one reader every door uses (goods B20, 5 Dec 2026; offrw's K1, lib/data/amount_box_text.dart): whole riyals, up to the API's
/// ceiling. The rules (the gate at «التالي» and the live line in the frame) and the wire all ask THIS, so the screen and the send can never read a text two ways
/// («38,000» is 38000 here, never 0 as `num.tryParse` made it). The draft keeps the TEXT and only regroups an old digits-only one (requestBudgetDraftText), the
/// opener only groups a stored number (requestBudgetBoxText), and the compare key and the focus jump read texts and fields, not numbers.
AmountBoxReading readBudgetBox(String text) => readAmountBox(text, NumberBoxKind.whole, max: kRequestBudgetCeiling);

/// The one number a budget box sends: its own where it is readable, 0 for a blank box and 0 for a held one (the gate has refused the send by name before any
/// number is used, and the draft keeps the text, not this 0).
num budgetBoxValue(String text) => amountBoxValueOf(readBudgetBox(text));

/// The problems the two budget boxes hold on their own, min first, then max: a box that holds what it cannot read (named, not a number, over the ceiling).
/// Never the backwards line (that is judged between two readable boxes, at the step's gate). The over-range sentence is the one the form has always said, naming
/// the box and the ceiling; any other is K1's own sentence, labelled with the box («أقل ميزانية: » / «أعلى ميزانية: ») so two held boxes never say one line twice.
/// The gate (`requestProblems`) and the frame under the boxes both ask this function, so the words the person sees as they type are the gate's own.
List<RequestProblem> requestBudgetHeldProblems(String budgetMin, String budgetMax) {
  RequestProblem? held(RequestField field, String text, String label, String tooBig) {
    final AmountBoxState state = readBudgetBox(text).state;
    if (!amountBoxHoldsProblem(state)) return null;
    return RequestProblem(field, state == AmountBoxState.overRange ? tooBig : '$label: ${amountBoxSentence(state, zeroValid: true)}');
  }

  final RequestProblem? min = held(RequestField.budgetMin, budgetMin, 'أقل ميزانية', kRequestBudgetMinTooBig);
  final RequestProblem? max = held(RequestField.budgetMax, budgetMax, 'أعلى ميزانية', kRequestBudgetMaxTooBig);
  return <RequestProblem>[if (min != null) min, if (max != null) max];
}

/// What the budget frame says: the boxes' own held lines first, in box order, then whatever else the page already shows for that frame (the backwards line once
/// «التالي» was pressed, a server problem that still stands), each problem once. [shown] is the page's list; a held line is in it too after «التالي», so it is
/// kept out of the second half (`RequestProblem ==` is field, key and message).
List<RequestProblem> requestBudgetFrameProblems({required List<RequestProblem> shown, required String budgetMin, required String budgetMax}) {
  final List<RequestProblem> live = requestBudgetHeldProblems(budgetMin, budgetMax);
  return <RequestProblem>[
    ...live,
    for (final RequestProblem p in shown) if (p.frame == 'budget' && !live.contains(p)) p,
  ];
}

/// The text a budget box opens on for a number already stored (an edit, a discarded draft): none for no budget, the number grouped («750,000») for a whole
/// one, and a stored FRACTION as its exact text («4500.5»), so the box names it and the save is refused until it is corrected, instead of `toInt()` cutting it
/// to 4500 and sending that without a word.
String requestBudgetBoxText(num stored) {
  if (stored <= 0) return '';
  if (stored == stored.truncate()) return groupAmountDigits(stored.truncate().toString());
  return stored.toString();
}

/// The text a restored draft puts in a budget box: a text of plain digits that can be grouped opens grouped (a draft saved before the boxes grouped holds
/// «38000», and the box shows «38,000»); any other text comes back exactly as it was saved (a named text stays as typed, so it is named again).
String requestBudgetDraftText(String saved) {
  if (saved.isEmpty || !RegExp(r'^[0-9]+$').hasMatch(saved)) return saved;
  return regroupableAmountDigits(saved) ? groupAmountDigits(saved) : saved;
}

/// Every problem with the draft, in the order the form asks its questions.
///
/// [rejects] is the content filter (`ContentFilter.rejectionReason`), passed in because this file is
/// data and the filter is logic. [creating] is true for a new project: a create cannot keep a photograph
/// by its address alone, only by its upload (`createUploadsToApi`), so the publish uploads a copy of
/// each such one first (`copyPhotoByAddress`); [uncopied] names the galleries where that copy failed,
/// and only there is a photograph with no upload a problem.
List<RequestProblem> requestProblems({
  required ProjectTypeSpec? spec,
  required ProjectScope? scope,
  required Map<String, dynamic> specs,
  required bool cityChosen,
  required double? lat,
  required double? lng,
  required String budgetMin,
  required String budgetMax,
  required List<String> trades,
  required String details,
  required List<PickedPhoto> sitePhotos,
  required List<PickedPhoto> inspiration,
  required bool creating,
  Set<RequestField> uncopied = const <RequestField>{},
  required String? Function(String text) rejects,
}) {
  final List<RequestProblem> out = <RequestProblem>[];

  // Step 1.
  if (spec == null) {
    out.add(const RequestProblem(RequestField.type, kRequestPickType));
  } else if (scope == null || !spec.scopes.contains(scope)) {
    out.add(const RequestProblem(RequestField.scope, kRequestPickScope));
  }

  // Steps 2-5's catalogue questions: each one's own problem, then the rule no single field can see.
  if (spec != null && scope != null && spec.scopes.contains(scope)) {
    final List<SpecSection> sections = sectionsFor(spec, scope);
    final Set<String> asked = <String>{for (final SpecField f in fieldsFor(spec, scope)) f.key};
    for (int i = 0; i < sections.length; i++) {
      for (final SpecField field in sections[i].fields) {
        // Not drawn, not sent, not checked (followUpHidden): a follow-up behind a «لا» never holds a step.
        if (followUpHidden(field, specs)) continue;
        final Object? value = specs[field.key];
        String? problem = specAnswerProblem(field, value);
        if (problem == null && value is String) {
          final String? rude = rejects(value);
          if (rude != null) problem = '${field.label}: $rude';
        }
        if (problem == null && value is List) {
          for (final Object? v in value) {
            final String? rude = v is String ? rejects(v) : null;
            if (rude != null) {
              problem = '${field.label}: $rude';
              break;
            }
          }
        }
        if (problem != null) out.add(RequestProblem(RequestField.spec, problem, specKey: field.key));
      }
    }
    final String? deadline = projectDeadlineProblem(specs);
    if (deadline != null) {
      final String key = asked.contains('hardDeadline') ? 'hardDeadline' : 'startWindow';
      if (asked.contains(key) && !out.any((RequestProblem p) => p.specKey == key)) {
        out.add(RequestProblem(RequestField.spec, deadline, specKey: key));
      }
    }
  }

  // Step 3.
  if (!cityChosen) out.add(const RequestProblem(RequestField.city, kRequestPickCity));
  final bool pinOutside =
      (lat != null && (lat < kRequestLatMin || lat > kRequestLatMax)) ||
      (lng != null && (lng < kRequestLngMin || lng > kRequestLngMax)) ||
      ((lat == null) != (lng == null));
  if (pinOutside) out.add(const RequestProblem(RequestField.pin, kRequestPinRefused));

  // Step 5. A box that holds what it cannot read is a problem on ITS field; the backwards line is judged only between two boxes that are read.
  out.addAll(requestBudgetHeldProblems(budgetMin, budgetMax));
  final AmountBoxReading minRead = readBudgetBox(budgetMin), maxRead = readBudgetBox(budgetMax);
  // Caught rather than swapped silently: a customer who typed 500,000 then 300,000 meant something.
  if (minRead.state == AmountBoxState.readable && maxRead.state == AmountBoxState.readable) {
    final num min = minRead.value!, max = maxRead.value!;
    if (min > 0 && max > 0 && min > max) out.add(const RequestProblem(RequestField.budgetMin, kRequestBudgetBackwards));
  }
  // The API publishes an uncategorised project to nobody, so a trade is required.
  if (trades.isEmpty) {
    out.add(const RequestProblem(RequestField.trades, kRequestPickTrade));
  } else if (trades.length > kRequestMaxTrades) {
    out.add(const RequestProblem(RequestField.trades, kRequestTooManyTrades));
  }

  // Step 6.
  final String? detailsProblem = requestDetailsProblem(details) ?? rejects(details.trim());
  if (detailsProblem != null) out.add(RequestProblem(RequestField.details, detailsProblem));
  bool unsent(PickedPhoto p) => p.uploadId == null || p.uploadId!.isEmpty;
  if (sitePhotos.length > kMaxRequestPhotos) {
    out.add(const RequestProblem(RequestField.sitePhotos, kRequestTooManyPhotos));
  } else if (creating && uncopied.contains(RequestField.sitePhotos) && sitePhotos.any(unsent)) {
    out.add(const RequestProblem(RequestField.sitePhotos, kRequestSitePhotoNotUploaded));
  }
  if (inspiration.length > kMaxRequestPhotos) {
    out.add(const RequestProblem(RequestField.inspiration, kRequestTooManyPhotos));
  } else if (creating && uncopied.contains(RequestField.inspiration) && inspiration.any(unsent)) {
    out.add(const RequestProblem(RequestField.inspiration, kRequestInspirationNotUploaded));
  }
  return out;
}

/// The field a property of the API's draft body is, by its name (`issues`' path, or `extra.field`).
RequestField? _fieldOfApiName(String name) {
  if (name.startsWith('inspiration')) return RequestField.inspiration;
  switch (name) {
    case 'details':
      return RequestField.details;
    case 'cityId':
    case 'districtId':
      return RequestField.city;
    case 'lat':
    case 'lng':
    case 'locationUrl':
      return RequestField.pin;
    case 'budgetMin':
      return RequestField.budgetMin;
    case 'budgetMax':
      return RequestField.budgetMax;
    case 'tradeIds':
      return RequestField.trades;
    case 'specs':
      return RequestField.spec;
    case 'siteUploadIds':
    case 'sitePhotos':
      return RequestField.sitePhotos;
    case 'projectTypeKey':
      return RequestField.type;
    case 'contractScope':
      return RequestField.scope;
  }
  return null;
}

/// What a 400's issue means, for the field it names, in the form's words.
String _issueSentence(RequestField field, String said) {
  switch (field) {
    case RequestField.details:
      if (said.contains('fewer than')) return kRequestDetailsShort;
      if (said.contains('more than')) return kRequestDetailsLong;
      return kRequestDetailsRefused;
    case RequestField.city:
      return kRequestCityRefused;
    case RequestField.pin:
      return kRequestPinRefused;
    case RequestField.budgetMin:
      return kRequestBudgetMinTooBig;
    case RequestField.budgetMax:
      return kRequestBudgetMaxTooBig;
    case RequestField.trades:
      return said.contains('more than') ? kRequestTooManyTrades : kRequestTradesRefused;
    case RequestField.spec:
      return kRequestSpecsRefused;
    case RequestField.sitePhotos:
      return said.contains('more than') ? kRequestTooManyPhotos : kRequestSitePhotosRefused;
    case RequestField.inspiration:
      return said.contains('more than') ? kRequestTooManyPhotos : kRequestInspirationRefused;
    case RequestField.type:
      return kRequestTypeRefused;
    case RequestField.scope:
      return kRequestScopeRefused;
  }
}

/// The problems a refused save names, each on its field; empty when the refusal names none (the
/// network, a duplicate project, a body-level 400), which the page says in its own line instead.
///
/// A 400 (`validation_failed`) carries ajv's `issues`, «/details must NOT have fewer than 20
/// characters»: the path's first segment is the field. A 409/422 carries `extra.field` beside its
/// reason, which the message table words.
List<RequestProblem> problemsFromApi(ApiException e) {
  final List<RequestProblem> out = <RequestProblem>[];
  void add(RequestProblem p) {
    if (!out.contains(p)) out.add(p);
  }

  if (e.status == 400 && e.code == 'validation_failed') {
    for (final String issue in e.issues) {
      final RegExpMatch? m = RegExp(r'^/([A-Za-z]+)(\S*)\s+(.*)$').firstMatch(issue);
      if (m == null) continue;
      final RequestField? field = _fieldOfApiName(m.group(1)!);
      if (field == null) continue;
      add(RequestProblem(field, _issueSentence(field, m.group(3) ?? '')));
    }
    return out;
  }
  final Object? named = e.extra['field'];
  if (named is String && (e.status == 409 || e.status == 422)) {
    final RequestField? field = _fieldOfApiName(named);
    if (field != null) {
      add(RequestProblem(field, writeFailureText(e.reason ?? e.code, otherwise: _issueSentence(field, ''))));
    }
  }
  return out;
}
