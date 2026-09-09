// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../projects/project_schema.dart';
import 'asked_service_model.dart';

/// How ready a request is to be priced, and what is missing.
///
/// The sibling of [ProfileCompleteness], and the same idea pointed the other
/// way: that one measures whether work can reach a contractor, this one
/// measures whether a contractor can answer with a number instead of «السعر بعد
/// المعاينة».
///
/// ## Why this is derived and not stored
///
/// Every screen that shows it already holds the whole request document — the
/// card, the board, the detail page — so computing it costs nothing. A stored
/// `completeness` field would cost a rules bound, a backfill, and a number that
/// disagrees with the answers it summarises the first time somebody writes one
/// without the other. The only thing it would buy is `orderBy('completeness')`,
/// which nothing asks for.
///
/// ## Why three buckets and not a percentage
///
/// A percentage invites arguing with the percentage. Three labels say the one
/// thing the reader needs: whether this request can be priced as it stands.
enum RequestReadiness {
  /// A paragraph and a city. Every request written before the catalogue is
  /// here, and that is honest — a contractor opening one still has to phone.
  thin,

  /// Enough to judge whether the job is worth a visit.
  detailed,

  /// Enough to quote from.
  quotable;

  String get label {
    switch (this) {
      case RequestReadiness.thin:
        return 'مختصر';
      case RequestReadiness.detailed:
        return 'مفصّل';
      case RequestReadiness.quotable:
        return 'جاهز للتسعير';
    }
  }

  /// One line under the badge, addressed to whoever is reading it.
  String get hint {
    switch (this) {
      case RequestReadiness.thin:
        return 'يحتاج تفاصيل أكثر قبل أن يستطيع المقاول تسعيره';
      case RequestReadiness.detailed:
        return 'فيه ما يكفي لتقدير مبدئي';
      case RequestReadiness.quotable:
        return 'فيه ما يكفي لعرض سعر دقيق';
    }
  }
}

/// One thing this request has not said, and what it costs.
class RequestGap {
  const RequestGap({
    required this.label,
    required this.why,
    required this.weight,
  });

  final String label;

  /// Stated as a consequence, not a nag.
  final String why;

  /// Share of the score, out of 100.
  final int weight;
}

/// KEEP IN SYNC with `requestCompleteness` in
/// `webapp/src/lib/models/completeness.ts` — the two are pinned against each
/// other by tests on both sides, because a request that reads «مفصّل» on the
/// phone and «مختصر» in the browser is two products disagreeing about one
/// document.
class RequestCompleteness {
  const RequestCompleteness({required this.percent, required this.gaps});

  /// 0..100.
  final int percent;

  /// What is missing, most costly first.
  final List<RequestGap> gaps;

  RequestGap? get topGap => gaps.isEmpty ? null : gaps.first;

  RequestReadiness get readiness {
    if (percent >= 75) return RequestReadiness.quotable;
    if (percent >= 40) return RequestReadiness.detailed;
    return RequestReadiness.thin;
  }

  /// Scores [request] against what a contractor needs in order to quote.
  ///
  /// The weights are not arbitrary — they rank the gaps by what each one
  /// actually costs in offers that arrive without a price:
  ///
  ///  * the brief's own answers are nearly half of it, because they are the
  ///    facts the number is built from — area, access, materials, timing;
  ///  * a photograph of the site is next, and it is worth more than the budget:
  ///    it is the one thing a paragraph cannot say and the reason «السعر بعد
  ///    المعاينة» exists;
  ///  * the trades decide whether the request reaches anybody at all, so a
  ///    missing one is total rather than partial — but it is weighted low here
  ///    because the form no longer lets it happen;
  ///  * the budget and the map link are last: useful, and the two things
  ///    customers most reasonably decline to state.
  factory RequestCompleteness.of(AskedService request) {
    final List<RequestGap> gaps = <RequestGap>[];
    int score = 0;

    // 45 — the catalogue's questions, scored by how many were answered rather
    // than as a yes/no, because a half-answered brief is genuinely half a brief.
    const int briefWeight = 45;
    final ProjectTypeSpec? spec = request.spec;
    if (spec == null) {
      gaps.add(const RequestGap(
        label: 'نوع المشروع وتفاصيله',
        why: 'بدونها يقرأ المقاول فقرة ويتصل ليسأل عن كل شيء',
        weight: briefWeight,
      ));
    } else {
      final List<SpecField> fields = fieldsFor(spec, request.scope);
      final int answered = fields
          .where((SpecField f) => !specAnswerMissing(request.specs[f.key]))
          .length;
      final int earned =
          fields.isEmpty ? briefWeight : (briefWeight * answered) ~/ fields.length;
      score += earned;
      if (earned < briefWeight) {
        gaps.add(RequestGap(
          label: 'بقية أسئلة المشروع',
          why: 'أجبت عن $answered من ${fields.length} — الباقي هو ما يبني السعر',
          weight: briefWeight - earned,
        ));
      }
    }

    // 18 — the one thing a paragraph cannot say.
    if (request.hasImages) {
      score += 18;
    } else {
      gaps.add(const RequestGap(
        label: 'صور الموقع',
        why: 'صورة واحدة توفّر زيارة معاينة، وتغني عن «السعر بعد المعاينة»',
        weight: 18,
      ));
    }

    // 12 — a range, not a number. Declining to state one is reasonable.
    if (request.hasBudget) {
      score += 12;
    } else {
      gaps.add(const RequestGap(
        label: 'الميزانية التقريبية',
        why: 'نطاق تقريبي يمنع العروض التي لا تناسبك أصلاً',
        weight: 12,
      ));
    }

    // 10 — distance is half of pricing.
    if (request.hasSiteLocation) {
      score += 10;
    } else {
      gaps.add(const RequestGap(
        label: 'موقع المشروع على الخرائط',
        why: 'المسافة نصف التسعير، وبدونها يسأل عنها كل مقاول على حدة',
        weight: 10,
      ));
    }

    // 8 — the form now makes this almost impossible to miss, but a request
    // written before it could, and an uncategorised request reaches nobody.
    if (request.services.isNotEmpty) {
      score += 8;
    } else {
      gaps.add(const RequestGap(
        label: 'التخصصات المطلوبة',
        why: 'بدونها لا يصل الطلب إلى أي مقاول',
        weight: 8,
      ));
    }

    // 7 — the words around the numbers.
    if (_words(request.serviceDetails) >= 15) {
      score += 7;
    } else {
      gaps.add(const RequestGap(
        label: 'وصف أوضح',
        why: 'سطران يشرحان ما لا تلتقطه الخانات',
        weight: 7,
      ));
    }

    gaps.sort((RequestGap a, RequestGap b) => b.weight.compareTo(a.weight));
    return RequestCompleteness(
      percent: score > 100 ? 100 : score,
      gaps: gaps,
    );
  }
}

int _words(String text) =>
    text.trim().split(RegExp(r'\s+')).where((String w) => w.isNotEmpty).length;
