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
      };

  factory ProjectStage.fromJson(Map<dynamic, dynamic> json) {
    return ProjectStage(
      id: asNonEmptyString(json['id'], fallback: asString(json['title'])),
      title: asNonEmptyString(json['title'], fallback: 'مرحلة'),
      amount: asNum(json['amount']),
      status: _statusFrom(json['status']),
      updatedAt: asString(json['updatedAt']),
    );
  }

  ProjectStage copyWith({String? title, num? amount}) {
    return ProjectStage(
      id: id,
      title: title ?? this.title,
      amount: amount ?? this.amount,
      status: status,
      updatedAt: updatedAt,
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

  String acceptedAt;
  final String createdAt;
  String updatedAt;

  /// The default schedule offered when a customer starts a plan from scratch,
  /// following the way villa work is normally staged and paid for in Saudi
  /// Arabia. Amounts are left at zero for the customer to fill in.
  static List<ProjectStage> defaultStages() {
    const List<String> titles = <String>[
      'تجهيز الموقع والحفر',
      'الأساسات والقواعد',
      'الهيكل الخرساني (العظم)',
      'التشطيبات الداخلية',
      'التسليم النهائي',
    ];
    final List<ProjectStage> stages = <ProjectStage>[];
    for (int i = 0; i < titles.length; i++) {
      stages.add(ProjectStage(
        id: 's${i + 1}',
        title: titles[i],
        amount: 0,
      ));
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
      acceptedAt: asString(json['acceptedAt']),
      createdAt: asString(json['createdAt']),
      updatedAt: asString(json['updatedAt']),
    );
  }
}
