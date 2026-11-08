// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../text_cut.dart';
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

/// The plan's own words for E2's two caps ([ProjectPlan.maxStages],
/// [ProjectStage.maxAmount]): said by the editor before anything is sent, and by
/// the API's store if a draft ever reaches it past the editor. E2's request
/// schema refuses both with a generic 400 before the door could name them
/// (finder, E-1 L3), so the sentence has to be said on this side or not at all.
/// The first takes its number from the constant; the second says «مئة مليون» in
/// words, and a test holds [ProjectStage.maxAmount] to it.
const String kPlanTooManyStages = 'يمكن تقسيم الخطة إلى ${ProjectPlan.maxStages} مرحلة كحد أقصى';
const String kPlanStageAmountTooLarge = 'لا يمكن أن يتجاوز مبلغ المرحلة الواحدة مئة مليون ريال';

/// What the plan card says when every milestone is paid on a schedule the
/// server has not completed ([ProjectPlan.allPaid] without [ProjectPlan.isComplete]).
/// E7: the most a contractor's reason for refusing to delete an agreed schedule may hold (0386's
/// `reason` `maxLength`, which the site holds to the same number).
const int kCloseRefusalReasonMax = 300;

const String kPlanPaidAwaitingAcceptance = 'كل الدفعات مسددة، ويكتمل المشروع حين يوافق المقاول على الخطة المعدّلة.';

/// Bounds a note to [ProjectStage.maxNoteLength], collapsing whitespace.
String _clampNote(String raw) {
  final String trimmed = raw.trim().replaceAll(RegExp(r'\s+'), ' ');
  return cutText(trimmed, ProjectStage.maxNoteLength);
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
/// Stages were stored as a list **inside a single document** on Firestore
/// rather than as a subcollection. A subcollection would have cost one billed
/// read per stage every time either party opened the plan; a project with eight
/// stages would have been eight reads instead of one. On the API the schedule
/// arrives whole, in one E1.
class ProjectStage {
  ProjectStage({
    required this.id,
    required this.title,
    required this.amount,
    this.status = StageStatus.pending,
    this.updatedAt = '',
    this.note = '',
    this.dueAt = '',
    List<String>? photos,
    this.apiId = '',
    this.afterHandover = false,
  }) : photos = <String>[...(photos ?? const <String>[]).take(maxStagePhotos)];

  /// Stable identifier, so reordering or renaming a stage never moves the
  /// status of another one onto it. On the API it is the milestone's KEY —
  /// what a redraft matches a milestone by (E2); its address is [apiId].
  final String id;

  /// The milestone's own id on the API, which a move and its photographs are
  /// addressed by (E4, E5); `''` when none was read. [toJson] leaves it out.
  final String apiId;

  /// G6 (owner, 7 Nov: "Additions as own phase"): work agreed after the project was handed over,
  /// drawn under «أعمال إضافية بعد التسليم». The API says which (0381): only its own save marks a
  /// milestone an addition, so no client sends it — [toJson] and E2's body leave it out.
  final bool afterHandover;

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

  /// When this stage is due, as an ISO-8601 date string. `''` when unset.
  ///
  /// Display and ordering only: nothing queries it, and there is deliberately
  /// **no scheduled function** watching for late stages. That would be an
  /// unbounded scan over a growing collection, billed every day forever, to
  /// produce a badge the open page computes for free.
  String dueAt;

  /// Up to [maxStagePhotos] photographs of the finished work.
  ///
  /// This is what turns «بانتظار اعتماد العميل» from a claim into something the
  /// customer can check. A contractor two hundred kilometres away submitting a
  /// stage and a customer approving it on trust is the arrangement this plan
  /// exists to replace.
  ///
  /// Attached when a stage moves to [StageStatus.submitted], and then **carried
  /// forward unchanged** — unlike [note], which each move overwrites. If they
  /// followed the note, the customer's approval would delete the contractor's
  /// evidence at the exact moment it starts to matter.
  List<String> photos;

  /// Three, not six. A stage is one piece of work, and the point is a check
  /// rather than a gallery.
  static const int maxStagePhotos = 3;

  /// Cap on [note]. Matched in the API's E4 (`maxLength: 280`, plan-routes.ts).
  static const int maxNoteLength = 280;

  /// Cap on [amount] on the API: E2's `maximum` (backend/api's plan routes). The
  /// editor's nine digits reach 999,999,999, so the cap is checked, not typed
  /// ([PlanStore.maxStageAmount]).
  static const num maxAmount = 100000000;

  /// The due date as a date, or null when unset or unparseable.
  DateTime? get dueDate => dueAt.trim().isEmpty ? null : DateTime.tryParse(dueAt);

  /// Whether this stage is late at [now].
  ///
  /// An approved or paid stage is never late: the work is done, and colouring
  /// a finished stage red for having taken a week longer than planned is a
  /// complaint, not information.
  bool isOverdueAt(DateTime now) {
    final DateTime? due = dueDate;
    if (due == null || isApproved) return false;
    return now.isAfter(due);
  }

  bool get hasPhotos => photos.isNotEmpty;

  bool get isPaid => status == StageStatus.paid;
  bool get isApproved => status == StageStatus.approved || isPaid;
  bool get isSubmitted => status == StageStatus.submitted;

  /// Whether [next] is a legal move from the current status.
  ///
  /// Steps forward one at a time, and allows exactly one backwards move —
  /// [StageStatus.submitted] back to [StageStatus.inProgress] — which is the
  /// customer saying "not done yet". Any other jump is rejected before it
  /// reaches the server.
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
        'dueAt': dueAt,
        'photos': photos,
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
      dueAt: asString(json['dueAt']),
      // Capped and type-filtered here because the rules cannot look inside a
      // stage at all — they can only bound the `stages` list itself.
      photos: <String>[
        for (final dynamic raw in asList(json['photos']))
          if (raw is String && raw.trim().isNotEmpty) raw.trim(),
      ],
    );
  }

  ProjectStage copyWith({String? title, num? amount, String? dueAt}) {
    return ProjectStage(
      id: id,
      title: title ?? this.title,
      amount: amount ?? this.amount,
      status: status,
      updatedAt: updatedAt,
      note: note,
      dueAt: dueAt ?? this.dueAt,
      photos: photos,
      apiId: apiId,
      afterHandover: afterHandover,
    );
  }
}

/// The shared payment schedule for one project, agreed between the customer who
/// posted it and the contractor whose application they approved.
///
/// It is the project's own schedule, read and moved at the project's address
/// (E1–E4, [apiRequestId]).
///
/// **This is a record, not an escrow.** No money moves through the app. Every
/// door checks which party is calling, and moves only what that party may move
/// (0060, 0267), and every step is visible to both sides, so neither party can
/// quietly change what was agreed without the other seeing it on their own
/// screen.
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
    this.acceptedTotal,
    this.closeAskedAt,
    this.createdAt = '',
    this.updatedAt = '',
    this.apiRequestId = '',
    this.structureVersion = '',
    this.myRole = '',
    this.contractorId = '',
  });

  /// The project's address on the API (E1–E6). [toJson] leaves it and the
  /// three API fields below out.
  final String apiRequestId;

  /// The version of the milestones the contractor is shown, which E3 accepts
  /// AT — a redraft in between makes the acceptance refuse (`changed`).
  final String structureVersion;

  /// The caller's side of this schedule as the API says it: `customer`,
  /// `contractor`, or `''` when it has not said.
  final String myRole;

  /// The contractor's account on the API.
  final String contractorId;

  /// The approved contractor this plan belongs to. Kept on the document so a
  /// plan cannot be silently inherited by whoever is approved next.
  final String contractorPhone;

  /// Denormalised so rendering the plan never costs an extra user read.
  final String contractorName;

  final List<ProjectStage> stages;

  /// The most milestones one schedule holds — matched where it is enforced:
  /// the API's E2 (`maxItems: 30`, `too_many_stages`). The editor stops at it,
  /// so the server is never the one to say so.
  static const int maxStages = 30;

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

  /// E1's `acceptedTotal`: the total the contractor agreed to, or null while they never have. A
  /// redraft clears [acceptedAt] and keeps this (the agreed floor, 0306), and plan_close refuses
  /// any schedule that has one (found on the phones, 8 Nov: a redrafted plan offered «حذف الخطة»
  /// and was refused every time).
  final num? acceptedTotal;

  /// E7, E1's `closeAskedAt`: when the customer asked to delete a schedule the contractor had
  /// agreed to, or null while no such ask stands. The contractor answers it; until then nothing
  /// moves.
  final String? closeAskedAt;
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
  /// are never sent without the customer pressing save.
  static const List<int> _defaultWeights = <int>[5, 15, 40, 30, 10];

  /// Stage schedules by trade, for the work whose staging is not a villa's.
  ///
  /// The five-stage default below is the Saudi residential shell-to-handover
  /// schedule, and seeding a تشطيب or a صيانة job with «الأساسات والقواعد» is
  /// how a plan stops being a record of anything. These are the customary
  /// shapes for the trades that come up most.
  ///
  /// **Flat parallel lists on purpose.** Titles and weights are separate
  /// `List<String>` / `List<int>` rather than a nested structure, so the web
  /// mirror's existing drift parser can pin them without new machinery.
  ///
  /// Append-only in spirit: a trade added here changes what a NEW plan opens
  /// on, never what a stored one holds. Every weight list sums to 100, and a
  /// test asserts it — a list that does not is a plan whose parts do not add up
  /// to the price both sides agreed.
  static const Map<String, List<String>> _tradeTitles =
      <String, List<String>>{
    'تشطيب': <String>[
      'التمديدات والمليس',
      'البلاط والأرضيات',
      'الدهانات والجبس',
      'الأبواب والتركيبات',
      'التسليم النهائي',
    ],
    'كهربائي': <String>[
      'التمديدات',
      'التأسيس والعلب',
      'التركيب والتشغيل',
      'الاختبار والتسليم',
    ],
    'سباك': <String>[
      'التمديدات',
      'الاختبار والضغط',
      'تركيب الأطقم',
      'التسليم النهائي',
    ],
    'مبلط': <String>[
      'التجهيز والتسوية',
      'التبليط',
      'اللحام والتنظيف والتسليم',
    ],
    'صيانة و تشغيل': <String>[
      'المعاينة والتشخيص',
      'الإصلاح',
      'التشغيل والتسليم',
    ],
    'نقل عفش': <String>[
      'الفك والتغليف',
      'النقل',
      'التركيب والتسليم',
    ],
  };

  static const Map<String, List<int>> _tradeWeights = <String, List<int>>{
    'تشطيب': <int>[20, 25, 25, 20, 10],
    'كهربائي': <int>[30, 25, 30, 15],
    'سباك': <int>[30, 20, 35, 15],
    'مبلط': <int>[20, 55, 25],
    'صيانة و تشغيل': <int>[20, 55, 25],
    'نقل عفش': <int>[30, 40, 30],
  };

  /// The schedule to open on for [trade], with [total] distributed across it.
  ///
  /// **Every unknown trade falls back to the villa default**, and that is not a
  /// gap — `jobs` is append-only free text with over eighty entries and 1,234
  /// distinct strings in production, so a lookup here must tolerate a miss.
  /// Compared trimmed, because that list has an entry with a leading space.
  static List<ProjectStage> stagesForTrade(String trade, num total) {
    final String key = trade.trim();
    final List<String>? titles = _tradeTitles[key];
    final List<int>? weights = _tradeWeights[key];
    if (titles == null || weights == null) return stagesFromQuote(total);
    return _distribute(titles, weights, total);
  }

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
  static List<ProjectStage> stagesFromQuote(num total) =>
      _distribute(_defaultTitles, _defaultWeights, total);

  /// [titles] as stages, with [total] shared out by [weights].
  ///
  /// The rounding remainder goes onto the largest stage so the parts always sum
  /// to exactly [total]. Spreading it, or dropping it, leaves the customer
  /// looking at a plan a few riyals off the price they accepted — small enough
  /// to look like a bug and big enough to be argued about.
  static List<ProjectStage> _distribute(
      List<String> titles, List<int> weights, num total) {
    final List<ProjectStage> stages = <ProjectStage>[
      for (int i = 0; i < titles.length; i++)
        ProjectStage(id: 's${i + 1}', title: titles[i], amount: 0),
    ];
    if (!total.isFinite || total <= 0) return stages;

    int assigned = 0;
    int largestIndex = 0;
    for (int i = 0; i < stages.length; i++) {
      final int amount = (total * weights[i] / 100).round();
      stages[i] = stages[i].copyWith(amount: amount);
      assigned += amount;
      if (weights[i] > weights[largestIndex]) largestIndex = i;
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
  /// An empty plan is not a paid-up one: `every` on an empty list is `true`,
  /// which would declare a plan with no stages paid the instant it was created.
  bool get allPaid {
    if (stages.isEmpty) return false;
    for (final ProjectStage stage in stages) {
      if (!stage.isPaid) return false;
    }
    return true;
  }

  /// Whether the project this schedule belongs to is finished — the moment the
  /// job is actually over, and so the moment worth asking for a rating. (The
  /// project's own open/closed flag says only that the customer stopped taking
  /// offers, which usually happens the week they hire somebody.)
  ///
  /// It is the SERVER's word — [jobRecorded], read from E1's `completedAt` —
  /// and never predicted here; [allPaid] answers only for a plan with no
  /// [apiRequestId], as it did on Firestore. The database completes a
  /// schedule only when every milestone is paid AND it is agreed, or pays at
  /// least what the contractor last agreed to (0306's `plan_recount`): the
  /// clause that stops a customer finishing a job by dropping the milestones
  /// they would rather not pay. Reading "all paid" as "complete" said
  /// «اكتمل المشروع» in exactly that state, while the database held the job
  /// open (finder, E-1 M1).
  bool get isComplete => apiRequestId.isNotEmpty ? jobRecorded : allPaid;

  /// E6: whether the customer may still drop this schedule, «حذف الخطة». plan_close's own rule:
  /// the contractor has never agreed to it ([acceptedTotal], which a redraft keeps), and no
  /// milestone has left pending.
  bool get closable => acceptedTotal == null && !acceptedByContractor && allPending;

  /// No milestone has left pending: E6's delete and E7's ask both need it.
  bool get allPending => stages.every((ProjectStage s) => s.status == StageStatus.pending);

  /// E7: a schedule the contractor agreed to ([acceptedTotal], which a redraft keeps) is deleted
  /// only if the contractor agrees. The customer may ask while every milestone is pending and no
  /// ask stands; the server refuses anything else.
  bool get closeAskable => acceptedTotal != null && closeAskedAt == null && allPending;

  /// E7: the customer's ask to delete the schedule stands, for the contractor to answer.
  bool get closeAsked => closeAskedAt != null;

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
