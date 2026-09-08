// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'json_parsing.dart';

/// Where one stage of the work has got to.
///
/// Persisted by `.name`, never by index — reordering this enum must not be able
/// to relabel documents already written in production. Unknown values read back
/// as [pending] rather than throwing, so a document written by a newer build
/// cannot take down an older one.
///
/// The order of the constants **is** the order of the workflow, and
/// [ProjectStage.canAdvance] relies on it.
enum StageStatus {
  /// Agreed but not started.
  pending,

  /// The contractor has started this stage.
  inProgress,

  /// The contractor says it is finished and is waiting for the customer to
  /// confirm. This is the step the whole feature exists for: it puts a
  /// timestamped claim on the record instead of a phone call nobody can prove.
  submitted,

  /// The customer has looked and agrees the work is done.
  approved,

  /// The customer confirms they have paid for it.
  paid;

  String get label {
    switch (this) {
      case StageStatus.pending:
        return 'لم تبدأ';
      case StageStatus.inProgress:
        return 'قيد التنفيذ';
      case StageStatus.submitted:
        return 'بانتظار اعتماد العميل';
      case StageStatus.approved:
        return 'معتمدة';
      case StageStatus.paid:
        return 'تم السداد';
    }
  }
}

/// Bounds a note to [ProjectStage.maxNoteLength], collapsing whitespace.
String _clampNote(String raw) {
  final String trimmed = raw.trim().replaceAll(RegExp(r'\s+'), ' ');
  if (trimmed.length <= ProjectStage.maxNoteLength) return trimmed;
  return trimmed.substring(0, ProjectStage.maxNoteLength);
}

StageStatus _statusFrom(dynamic value) {
  final String raw = asString(value).trim();
  for (final StageStatus status in StageStatus.values) {
    if (status.name == raw) return status;
  }
  return StageStatus.pending;
}

/// One agreed stage of the work, with the amount attached to it.
///
/// Stages are stored as a list **inside a single document** rather than as a
/// subcollection. A subcollection would cost one billed read per stage every
/// time either party opened the plan; a project with eight stages would be
/// eight reads instead of one. Firestore's 1MB document ceiling is nowhere near
/// a concern for a handful of short strings.
class ProjectStage {
  ProjectStage({
    required this.id,
    required this.title,
    required this.amount,
    this.status = StageStatus.pending,
    this.updatedAt = '',
    this.note = '',
  });

  /// Stable identifier, so reordering or renaming a stage never moves the
  /// status of another one onto it.
  final String id;

  final String title;

  /// Amount in Saudi riyals. `num`, because legacy-tolerant parsing may hand
  /// back either an `int` or a `double`.
  final num amount;

  /// Mutable: updated in place *after* the server write lands, never before.
  StageStatus status;

  /// When the status last moved. Display only.
  String updatedAt;

  /// What was said when the status last moved.
  ///
  /// The plan's whole stated purpose is to be a record both sides can point at
  /// — "بانتظار اعتماد العميل" with a timestamp beats a phone call nobody can
  /// prove. But a bare status change records only *that* something happened,
  /// never *what*: "أنجزت صب السقف الثاني" and "عاد العمل للتنفيذ لأن العزل غير
  /// مكتمل" are the sentences the record exists to hold, and until now there
  /// was nowhere to put them.
  ///
  /// Optional, short, and overwritten by each move rather than accumulated — a
  /// per-stage history would need a subcollection, and this plan is one
  /// document on purpose. Legacy stages read as empty.
  String note;

  /// Cap on [note]. Matched in `firestore.rules`.
  static const int maxNoteLength = 280;

  bool get isPaid => status == StageStatus.paid;
  bool get isApproved => status == StageStatus.approved || isPaid;
  bool get isSubmitted => status == StageStatus.submitted;

  /// Whether [next] is a legal move from the current status.
  ///
  /// Steps forward one at a time, and allows exactly one backwards move —
  /// [StageStatus.submitted] back to [StageStatus.inProgress] — which is the
  /// customer saying "not done yet". Any other jump is rejected before it
  /// reaches Firestore.
  bool canAdvance(StageStatus next) {
    if (next == status) return false;
    if (status == StageStatus.submitted &&
        next == StageStatus.inProgress) {
      return true;
    }
    return next.index == status.index + 1;
  }

  Map<String, dynamic> toJson() => <String, dynamic>{
        'id': id,
        'title': title,
        'amount': amount,
        'status': status.name,
        'updatedAt': updatedAt,
        'note': note,
      };

  factory ProjectStage.fromJson(Map<dynamic, dynamic> json) {
    return ProjectStage(
      id: asNonEmptyString(json['id'], fallback: asString(json['title'])),
      title: asNonEmptyString(json['title'], fallback: 'مرحلة'),
      amount: asNum(json['amount']),
      status: _statusFrom(json['status']),
      updatedAt: asString(json['updatedAt']),
      // Truncated on the way in as well as on the way out: this document is
      // writable by anyone, and an unbounded note would be rendered inside a
      // card on both parties' screens.
      note: _clampNote(asString(json['note'])),
    );
  }

  ProjectStage copyWith({String? title, num? amount}) {
    return ProjectStage(
      id: id,
      title: title ?? this.title,
      amount: amount ?? this.amount,
      status: status,
      updatedAt: updatedAt,
      note: note,
    );
  }
}

/// The shared payment schedule for one project, agreed between the customer who
/// posted it and the contractor whose application they approved.
///
/// Stored at `users/{customerPhone}/askedServices/{serviceDate}/plan/agreement`
/// — a single, fixed document id, so opening the plan is exactly one read and
/// two people opening it at once converge on the same document instead of
/// creating two.
///
/// **This is a record, not an escrow.** No money moves through the app, and
/// there is no Firebase Auth here, so the server cannot tell the customer from
/// the contractor. What it *can* do is make every step visible to both sides at
/// once: neither party can quietly change what was agreed without the other
/// seeing it on their own screen. That is the honest limit of what this
/// architecture supports, and it is still the thing both sides currently lack.
class ProjectPlan {
  ProjectPlan({
    required this.contractorPhone,
    required this.contractorName,
    required this.stages,
    this.acceptedByContractor = false,
    this.ratedByCustomer = false,
    this.ratedByContractor = false,
    this.jobRecorded = false,
    this.acceptedAt = '',
    this.createdAt = '',
    this.updatedAt = '',
  });

  /// The approved contractor this plan belongs to. Kept on the document so a
  /// plan cannot be silently inherited by whoever is approved next.
  final String contractorPhone;

  /// Denormalised so rendering the plan never costs an extra user read.
  final String contractorName;

  final List<ProjectStage> stages;

  /// Whether the contractor has confirmed they agree to these stages and
  /// amounts. The customer drafts the plan (they own the request); this is the
  /// contractor's half of the handshake, and it is what turns a wish list into
  /// something both sides have put their name to.
  bool acceptedByContractor;

  /// Whether the customer has already rated the contractor for this project.
  ///
  /// Kept on the plan rather than inferred from the contractor's `assessments`
  /// list: a customer may legitimately have rated this contractor before, on a
  /// different project, and reading their rating history would either suppress
  /// a rating they should be asked for or nag them for one they have given.
  /// One project, one prompt.
  bool ratedByCustomer;

  /// Whether the contractor has already rated the customer for this project.
  ///
  /// The other half of the ledger. Until now reputation ran one way only: a
  /// customer could look up a contractor's history before hiring, while a
  /// contractor had no way to know that the customer they were about to quote
  /// has left two previous jobs unpaid. The trades carry that risk, and the app
  /// held none of it.
  bool ratedByContractor;

  /// Whether this finished project has been added to the contractor's public
  /// count of completed work.
  ///
  /// `jobsDone` is rendered in three places — the profile stat "أعمال منجزة",
  /// the directory card, and the profile shell — and until now nothing ever
  /// wrote to it. Every contractor in the app displayed a prominent, permanent
  /// zero, which is worse than showing nothing at all: it reads as "has never
  /// completed a job".
  ///
  /// The flag lives on the plan, not on the contractor, so the record is
  /// idempotent per project without needing to scan the contractor's list.
  bool jobRecorded;

  String acceptedAt;
  final String createdAt;
  String updatedAt;

  /// Titles of the default schedule, following the way villa work is normally
  /// staged and paid for in Saudi Arabia.
  static const List<String> _defaultTitles = <String>[
    'تجهيز الموقع والحفر',
    'الأساسات والقواعد',
    'الهيكل الخرساني (العظم)',
    'التشطيبات الداخلية',
    'التسليم النهائي',
  ];

  /// Share of the contract value conventionally attached to each of
  /// [_defaultTitles]. Sums to exactly 100.
  ///
  /// These are the customary weights for staged payment on Saudi residential
  /// work: the shell carries the largest single share because steel and
  /// concrete are bought up front, and a retention-shaped slice is held back
  /// for handover. They are a *starting point the customer edits*, never a
  /// recommendation — which is why they only ever pre-fill an editable form and
  /// are never written to Firestore without the customer pressing save.
  static const List<int> _defaultWeights = <int>[5, 15, 40, 30, 10];

  /// The default schedule offered when a customer starts a plan from scratch.
  /// Amounts are left at zero for the customer to fill in.
  static List<ProjectStage> defaultStages() {
    final List<ProjectStage> stages = <ProjectStage>[];
    for (int i = 0; i < _defaultTitles.length; i++) {
      stages.add(ProjectStage(
        id: 's${i + 1}',
        title: _defaultTitles[i],
        amount: 0,
      ));
    }
    return stages;
  }

  /// The default schedule with [total] already distributed across the stages by
  /// [_defaultWeights].
  ///
  /// Used when the customer opens a payment plan for a project whose winning
  /// offer carried a price. Before quotes existed, this form opened on five
  /// zeros and the customer typed in amounts the contractor had never named —
  /// which is how a "shared record of what was agreed" ends up recording
  /// something neither side agreed to. Seeding it from the accepted offer means
  /// the plan starts at the number both parties actually shook hands on.
  ///
  /// Falls back to [defaultStages] for a non-positive or non-finite [total], so
  /// a corrupt price can only ever cost the customer the pre-fill.
  ///
  /// The rounding remainder is added to the largest stage, so the stages always
  /// sum to exactly [total]. Spreading it, or dropping it, would leave the
  /// customer looking at a plan whose total is a few riyals off the price they
  /// accepted — small enough to look like a bug and big enough to be argued
  /// about.
  static List<ProjectStage> stagesFromQuote(num total) {
    if (!total.isFinite || total <= 0) return defaultStages();

    final List<ProjectStage> stages = defaultStages();
    int assigned = 0;
    int largestIndex = 0;

    for (int i = 0; i < stages.length; i++) {
      final int amount = (total * _defaultWeights[i] / 100).round();
      stages[i] = stages[i].copyWith(amount: amount);
      assigned += amount;
      if (_defaultWeights[i] > _defaultWeights[largestIndex]) largestIndex = i;
    }

    final int remainder = total.round() - assigned;
    if (remainder != 0) {
      final ProjectStage largest = stages[largestIndex];
      stages[largestIndex] =
          largest.copyWith(amount: largest.amount + remainder);
    }

    return stages;
  }

  num get totalAmount {
    num total = 0;
    for (final ProjectStage stage in stages) {
      total += stage.amount;
    }
    return total;
  }

  /// Total already confirmed as paid by the customer.
  num get paidAmount {
    num total = 0;
    for (final ProjectStage stage in stages) {
      if (stage.isPaid) total += stage.amount;
    }
    return total;
  }

  /// Work the customer has accepted but not yet confirmed paying for — the
  /// number a contractor actually wants to see.
  num get dueAmount {
    num total = 0;
    for (final ProjectStage stage in stages) {
      if (stage.status == StageStatus.approved) total += stage.amount;
    }
    return total;
  }

  int get approvedCount {
    int count = 0;
    for (final ProjectStage stage in stages) {
      if (stage.isApproved) count++;
    }
    return count;
  }

  /// Whether every stage has been approved **and** paid for.
  ///
  /// This is the app's only real completion signal. The project's own
  /// open/closed flag says the customer stopped taking offers, which usually
  /// happens the week they hire somebody — months before the work is done. A
  /// fully paid plan is the moment the job is actually over, and it is
  /// therefore the moment worth asking for a rating.
  ///
  /// An empty plan is not a finished one: `every` on an empty list is `true`,
  /// which would declare a plan with no stages complete the instant it was
  /// created.
  bool get isComplete {
    if (stages.isEmpty) return false;
    for (final ProjectStage stage in stages) {
      if (!stage.isPaid) return false;
    }
    return true;
  }

  /// Whether now is the moment to ask this viewer for a rating.
  ///
  /// Both sides are asked, independently: one having rated must not silence the
  /// other, or whoever gets there first decides whether the other is heard.
  bool shouldRequestRatingFrom({required bool asCustomer}) {
    if (!isComplete) return false;
    return asCustomer ? !ratedByCustomer : !ratedByContractor;
  }

  /// Whether the customer still owes a rating. Kept for the customer-side
  /// prompt and for the tests that pin its behaviour.
  bool get shouldRequestRating => shouldRequestRatingFrom(asCustomer: true);

  /// Share of the work accepted, 0..1. Guards the division: an empty plan must
  /// not produce NaN — a stored NaN has already poisoned an `orderBy` in this
  /// codebase once.
  double get progress {
    if (stages.isEmpty) return 0;
    return approvedCount / stages.length;
  }

  Map<String, dynamic> toJson() => <String, dynamic>{
        'contractorPhone': contractorPhone,
        'contractorName': contractorName,
        'stages': stages.map((ProjectStage s) => s.toJson()).toList(),
        'acceptedByContractor': acceptedByContractor,
        'ratedByCustomer': ratedByCustomer,
        'ratedByContractor': ratedByContractor,
        'jobRecorded': jobRecorded,
        'acceptedAt': acceptedAt,
        'createdAt': createdAt,
        'updatedAt': updatedAt,
      };

  /// Tolerates missing and wrong-typed fields — one malformed stage must never
  /// blank the whole plan.
  factory ProjectPlan.fromJson(Map<String, dynamic> json) {
    final List<ProjectStage> stages = <ProjectStage>[];
    for (final dynamic raw in asList(json['stages'])) {
      if (raw is Map) {
        stages.add(ProjectStage.fromJson(raw));
      }
    }

    return ProjectPlan(
      contractorPhone: asString(json['contractorPhone']),
      contractorName:
          asNonEmptyString(json['contractorName'], fallback: 'المقاول'),
      stages: stages,
      acceptedByContractor: asBool(json['acceptedByContractor']),
      ratedByCustomer: asBool(json['ratedByCustomer']),
      ratedByContractor: asBool(json['ratedByContractor']),
      jobRecorded: asBool(json['jobRecorded']),
      acceptedAt: asString(json['acceptedAt']),
      createdAt: asString(json['createdAt']),
      updatedAt: asString(json['updatedAt']),
    );
  }
}
