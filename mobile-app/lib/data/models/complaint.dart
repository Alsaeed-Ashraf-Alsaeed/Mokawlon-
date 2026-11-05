// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/// The complaints register, on the phone.
///
/// Twin of `webapp/src/lib/models/complaint.ts` and of `backend/functions/complaints.js`.
/// Three copies of the category, status and action keys: the clients draw the
/// pickers, the server validates them, and a value they disagree on is a form
/// that fails on submit with nothing the user can fix. **KEEP THE THREE IN
/// SYNC.** (Who moderates is the database's own list, B1; `Moderators.phones`
/// only feeds the support sheet's numbers and decides nothing, V4.)
///
/// The Arabic in [complaintProcedure] and [complaintPolicy] is the platform's
/// published position on how complaints are handled, and it must say the same
/// thing the website says. It exists because
/// `اللائحة التنظيمية للتسويق والإعلانات العقارية، المادة الثامنة، البند ٨`
/// requires it be published:
///
///   > "صفحة في المنصة لاستقبال الشكاوى، على أن تتضمن نموذج تقديم الشكوى
///   >  ورقم قيد الشكوى وتاريخها، والإجراءات التي تمت بشأنها ومدة معالجتها"
///
/// Treat a change here as a change to a commitment, not as a copy edit.
library;

/// What a complaint can be about. The `key` is what crosses the wire.
enum ComplaintCategory {
  ad(
    'ad',
    'إعلان عقاري مخالف أو غير دقيق',
    'إعلان عقاري',
    'سعر غير صحيح، صور لا تخص العقار، بيانات مضللة، إعلان بلا ترخيص',
  ),
  advertiser(
    'advertiser',
    'سلوك معلن أو مقاول',
    'سلوك معلن',
    'امتناع عن الرد، مماطلة، سوء تعامل، انتحال صفة',
  ),
  service(
    'service',
    'خدمات المنصة والحساب',
    'خدمات المنصة',
    'عطل في التطبيق، تسجيل دخول، حساب موقوف، إشعارات',
  ),
  payment(
    'payment',
    'مبالغ ورسوم',
    'مبالغ ورسوم',
    'رسوم غير مستحقة، مبلغ لم يُرد، خلاف على دفعة',
  ),
  privacy(
    'privacy',
    'الخصوصية والبيانات الشخصية',
    'الخصوصية',
    'نشر بياناتك دون إذن، طلب حذف بياناتك، إساءة استخدامها',
  ),
  other('other', 'أخرى', 'أخرى', 'ما لا ينطبق عليه ما سبق');

  const ComplaintCategory(this.key, this.label, this.shortLabel, this.hint);

  /// The wire value. `COMPLAINT_CATEGORIES` in `backend/functions/complaints.js`
  /// refuses anything else.
  final String key;

  /// The full line, for the picker.
  final String label;

  /// The compact form, for a row in a list.
  final String shortLabel;

  /// What this category is for. Without it "أخرى" absorbs everything and the
  /// register cannot be counted by category.
  final String hint;

  static ComplaintCategory fromKey(String? raw) => ComplaintCategory.values
      .firstWhere((ComplaintCategory c) => c.key == raw,
          orElse: () => ComplaintCategory.other);
}

/// The lifecycle, and the whole lifecycle.
///
/// [received] is written by the server at registration, which is what lets the
/// form hand over a case number on the spot instead of promising one.
/// [awaitingComplainant] is what makes the published duration honest: a case
/// waiting on an answer from the person who filed it is not a case we are late
/// on, and the clock stops while it sits there. [withdrawn] and [appealed]
/// belong to the complainant and can only be set through the endpoints that
/// verify their phone.
enum ComplaintStatus {
  received('received', 'مقيّدة ومستلمة',
      'تم قيد شكواك في السجل وإصدار رقم القيد. لم تبدأ المراجعة بعد.'),
  inReview('inReview', 'قيد المعالجة',
      'يعمل فريق الامتثال على شكواك حالياً.'),
  awaitingComplainant('awaitingComplainant', 'بانتظار إيضاح منك',
      'طلبنا منك إيضاحاً لاستكمال دراسة الشكوى. مدة المعالجة متوقفة حتى نستلم ردك.'),
  appealed('appealed', 'تظلم قيد النظر',
      'استلمنا تظلمك ونعيد النظر في الشكوى.'),
  resolved('resolved', 'تمت المعالجة',
      'اكتملت المعالجة واتُخذ الإجراء المذكور أدناه.'),
  rejected('rejected', 'مغلقة دون إجراء',
      'أُغلقت الشكوى دون إجراء، والسبب موضح أدناه.'),
  withdrawn('withdrawn', 'مسحوبة بطلبك',
      'سحبت هذه الشكوى، وأُغلقت بناءً على طلبك.');

  const ComplaintStatus(this.key, this.label, this.note);

  final String key;
  final String label;

  /// What this state means to the person waiting, in one line.
  final String note;

  static ComplaintStatus fromKey(String? raw) => ComplaintStatus.values
      .firstWhere((ComplaintStatus s) => s.key == raw,
          orElse: () => ComplaintStatus.received);

  /// The same state in a moderator's words. [label] addresses the complainant
  /// («منك», «بطلبك»); on the moderator's screen those name the complainant
  /// instead (rev22, N-1).
  String get moderatorLabel {
    switch (this) {
      case ComplaintStatus.awaitingComplainant:
        return 'بانتظار إيضاح من مقدم الشكوى';
      case ComplaintStatus.withdrawn:
        return 'سحبها مقدم الشكوى';
      default:
        return label;
    }
  }

  /// A stage's status as a moderator reads it: the server's own words, but for
  /// the states whose words address the complainant.
  static String moderatorWords(String key, String serverLabel) {
    for (final ComplaintStatus s in ComplaintStatus.values) {
      if (s.key == key && s.moderatorLabel != s.label) return s.moderatorLabel;
    }
    return serverLabel;
  }
}

/// **الإجراءات التي تمت بشأنها** — the actions taken, as a closed vocabulary.
///
/// The fifth thing المادة الثامنة/٨ requires the register to carry, and the
/// reason it is a fixed list rather than free text: a regulator auditing this
/// register needs to count how many complaints ended with an advertisement
/// removed, and prose cannot be counted. The note explains; the action is what
/// the record is made of.
enum ComplaintAction {
  underStudy('underStudy', 'بدء دراسة الشكوى'),
  clarificationRequested('clarificationRequested', 'طلب إيضاح من مقدم الشكوى'),
  adCorrected('adCorrected', 'تصحيح بيانات الإعلان'),
  adRemoved('adRemoved', 'إزالة الإعلان من المنصة'),
  advertiserWarned('advertiserWarned', 'تنبيه المعلن'),
  advertiserSuspended('advertiserSuspended', 'إيقاف حساب المعلن'),
  listingLicenceChecked('listingLicenceChecked', 'التحقق من ترخيص الإعلان'),
  refunded('refunded', 'رد المبالغ المستحقة'),
  platformFixed('platformFixed', 'تصحيح خطأ في المنصة'),
  referredToAuthority('referredToAuthority', 'إحالة إلى الجهة المختصة'),
  noViolationFound('noViolationFound', 'لم يثبت وجود مخالفة'),
  outOfScope('outOfScope', 'خارج نطاق اختصاص المنصة'),
  duplicate('duplicate', 'شكوى مكررة'),
  none('none', 'لا يوجد إجراء');

  const ComplaintAction(this.key, this.label);

  final String key;
  final String label;

  static ComplaintAction fromKey(String? raw) => ComplaintAction.values
      .firstWhere((ComplaintAction a) => a.key == raw,
          orElse: () => ComplaintAction.none);
}

/// One dated stage in a complaint's history, as the server recorded it.
class ComplaintStage {
  const ComplaintStage({
    required this.status,
    required this.action,
    required this.actor,
    required this.at,
    required this.note,
  });

  final ComplaintStatus status;
  final ComplaintAction action;

  /// `platform` or `complainant` — who took this step.
  final String actor;
  final String at;
  final String note;

  bool get isMine => actor == 'complainant';

  /// What to show as this stage's headline: the action when there was one,
  /// and the status otherwise. A stage that reads "قيد المعالجة" three times
  /// in a row tells the reader nothing about what was done.
  String get headline =>
      action == ComplaintAction.none ? status.label : action.label;

  factory ComplaintStage.fromJson(Map<String, dynamic> json) => ComplaintStage(
        status: ComplaintStatus.fromKey(json['status'] as String?),
        action: ComplaintAction.fromKey(json['action'] as String?),
        actor: (json['actor'] as String?) ?? 'platform',
        at: (json['at'] as String?) ?? '',
        note: (json['note'] as String?) ?? '',
      );
}

/// An attached document, as the complainant sees it listed.
class ComplaintAttachment {
  const ComplaintAttachment({required this.name, required this.at});

  final String name;
  final String at;

  factory ComplaintAttachment.fromJson(Map<String, dynamic> json) =>
      ComplaintAttachment(
        name: (json['name'] as String?) ?? '',
        at: (json['at'] as String?) ?? '',
      );
}

/// A complaint as the register answers it to the person who filed it: Q2–Q5
/// and Q6b (`TrackedComplaint` in `backend/core/src/complaints.ts`).
class TrackedComplaint {
  const TrackedComplaint({
    required this.caseNumber,
    required this.createdAt,
    required this.dueAt,
    required this.closedAt,
    required this.status,
    required this.category,
    required this.subject,
    required this.details,
    required this.reference,
    required this.lastAction,
    required this.resolutionNote,
    required this.processingLabel,
    required this.overdue,
    required this.paused,
    required this.appealCount,
    required this.canAppeal,
    required this.canWithdraw,
    required this.canRespond,
    required this.evidence,
    required this.timeline,
    this.slotsLeft,
  });

  /// The register's own number, e.g. `MK-2026-000123-K4QM` — year, sequence,
  /// and four random characters. The token is half of the credential that
  /// guards a case; see `formatCaseNumber` in `backend/functions/complaints.js`.
  final String caseNumber;

  /// The registration date, Riyadh wall-clock, server-stamped.
  final String createdAt;

  /// The committed closing date, five business days from registration.
  final String dueAt;
  final String closedAt;

  final ComplaintStatus status;
  final ComplaintCategory category;
  final String subject;
  final String details;
  final String reference;
  final ComplaintAction lastAction;
  final String resolutionNote;

  /// **مدة معالجتها**, already rendered in Arabic by the server so the app and
  /// the website cannot phrase the same duration two different ways.
  final String processingLabel;

  final bool overdue;
  final bool paused;
  final int appealCount;
  final bool canAppeal;
  final bool canWithdraw;
  final bool canRespond;
  final List<ComplaintAttachment> evidence;

  /// The audit trail. Server-owned — the register writes it and no client
  /// can, moderators included — which is what makes it worth showing.
  final List<ComplaintStage> timeline;

  /// What is left of the five by the register's own count (`slotsLeft`, 0353):
  /// the files it lists AND the uploads still able to finish. A PUT that died
  /// holds its place until its signature's life is out, which no list of
  /// documents shows (rev22, INTAKE F-5; rev11's SI-a on the site). Null when
  /// the answer did not carry a whole number from 0 to 5.
  final int? slotsLeft;

  /// How many more documents this case takes: the register's remainder when it
  /// said one, else five less the documents listed.
  int get evidenceLeft {
    final int? left = slotsLeft;
    if (left != null) return left;
    final int listed = ComplaintLimits.maxEvidenceFiles - evidence.length;
    return listed < 0 ? 0 : listed;
  }

  factory TrackedComplaint.fromJson(Map<String, dynamic> json) {
    List<T> listOf<T>(Object? raw, T Function(Map<String, dynamic>) make) =>
        raw is List
            ? raw.whereType<Map<String, dynamic>>().map(make).toList()
            : <T>[];

    return TrackedComplaint(
      caseNumber: (json['caseNumber'] as String?) ?? '',
      createdAt: (json['registeredAt'] as String?) ?? '',
      dueAt: (json['dueAt'] as String?) ?? '',
      closedAt: (json['closedAt'] as String?) ?? '',
      status: ComplaintStatus.fromKey(json['status'] as String?),
      category: ComplaintCategory.fromKey(json['category'] as String?),
      subject: (json['subject'] as String?) ?? '',
      details: (json['details'] as String?) ?? '',
      reference: (json['reference'] as String?) ?? '',
      lastAction: ComplaintAction.fromKey(json['lastAction'] as String?),
      resolutionNote: (json['resolutionNote'] as String?) ?? '',
      processingLabel: (json['processingLabel'] as String?) ?? '',
      overdue: json['overdue'] == true,
      paused: json['paused'] == true,
      appealCount: (json['appealCount'] as num?)?.toInt() ?? 0,
      canAppeal: json['canAppeal'] == true,
      canWithdraw: json['canWithdraw'] == true,
      canRespond: json['canRespond'] == true,
      evidence: listOf(json['evidence'], ComplaintAttachment.fromJson),
      timeline: listOf(json['timeline'], ComplaintStage.fromJson),
      slotsLeft: _slotsOf(json['slotsLeft']),
    );
  }

  static int? _slotsOf(Object? raw) =>
      raw is int && raw >= 0 && raw <= ComplaintLimits.maxEvidenceFiles ? raw : null;
}

/// One stage of the published handling procedure.
class ComplaintProcedureStep {
  const ComplaintProcedureStep(this.title, this.time, this.body);

  final String title;
  final String time;
  final String body;
}

/// The published procedure — the sixth of REGA's refusal points, in full.
///
/// Stages with a stated time, because "نعالج الشكاوى بسرعة" is not a procedure.
/// Every stage corresponds to something the register can evidence: the number
/// and date come from registration, the stage changes and their actions from
/// the timeline, the duration from the case's own clock, and the closing note
/// from the moderator's words stored against it.
const List<ComplaintProcedureStep> complaintProcedure =
    <ComplaintProcedureStep>[
  ComplaintProcedureStep(
    '١. القيد والاستلام',
    'فوراً',
    'بمجرد إرسال النموذج تُقيَّد الشكوى في سجل الشكاوى ويصدر لها رقم قيد '
        'وتاريخ قيد يظهران لك مباشرة، وتجد بهما في شاشة متابعة الشكوى الموعد '
        'المتوقع للإغلاق.',
  ),
  ComplaintProcedureStep(
    '٢. الفرز والتصنيف',
    'خلال يوم عمل واحد',
    'يراجع فريق الامتثال الشكوى ويصنفها ويتحقق من اكتمال بياناتها. إن نقص ما '
        'يلزم للبت فيها طلبنا منك إيضاحاً، وتتوقف مدة المعالجة عن الاحتساب '
        'حتى يصلنا ردك.',
  ),
  ComplaintProcedureStep(
    '٣. الدراسة واتخاذ الإجراء',
    'خلال ٥ أيام عمل من القيد',
    'تُدرس الشكوى ويُتخذ الإجراء المناسب من قائمة الإجراءات المعتمدة: تصحيح '
        'الإعلان أو إزالته، تنبيه المعلن أو إيقاف حسابه، التحقق من ترخيص '
        'الإعلان، رد المبالغ المستحقة، تصحيح خطأ في المنصة، أو الإحالة إلى '
        'الجهة المختصة. ويُسجَّل كل إجراء بتاريخه في سجل الشكوى.',
  ),
  ComplaintProcedureStep(
    '٤. الإبلاغ بالنتيجة والإغلاق',
    'خلال ٥ أيام عمل من القيد',
    'تظهر نتيجة الشكوى والإجراء المتخذ ومدة معالجتها في شاشة متابعة الشكوى '
        'برقم القيد وجوالك. لا تُغلق أي شكوى دون تسجيل سبب الإغلاق والإجراء '
        'المتخذ في السجل.',
  ),
  ComplaintProcedureStep(
    '٥. التظلم',
    'خلال ١٥ يوماً من الإغلاق',
    'إن لم تقتنع بالنتيجة يمكنك تقديم تظلم على نفس رقم القيد من شاشة متابعة '
        'الشكوى. يُعاد فتح الشكوى وتُدرس من جديد خلال ٥ أيام عمل، ويبقى سجل '
        'الشكوى كاملاً كما هو.',
  ),
  ComplaintProcedureStep(
    '٦. التصعيد للجهة المختصة',
    'في أي وقت',
    'لك في كل وقت — قبل تقديم الشكوى للمنصة أو بعدها — الحق في التقدم مباشرة '
        'إلى الهيئة العامة للعقار عبر الرقم الموحد ١٩٩١١ أو موقع الهيئة '
        'rega.gov.sa. تقديم الشكوى للمنصة لا يسقط هذا الحق ولا يشترط '
        'استنفاده.',
  ),
];

/// A clause of the published complaints policy.
class ComplaintPolicySection {
  const ComplaintPolicySection(this.title, this.body);

  final String title;
  final List<String> body;
}

/// سياسة معالجة الشكاوى — the policy as a document.
///
/// The procedure above says what happens to a complaint. This says what the
/// platform is *bound to*: scope, who may complain, what we can and cannot do,
/// what rights the complainant keeps, how long the record is held. It is what
/// a regulator reads to decide whether the mechanism is real, and it must match
/// `COMPLAINT_POLICY` in the web model word for word.
const List<ComplaintPolicySection> complaintPolicy = <ComplaintPolicySection>[
  ComplaintPolicySection('أولاً: نطاق هذه السياسة', <String>[
    'تنظم هذه السياسة استقبال الشكاوى المتعلقة بمنصة مقاولون ومعالجتها والبت '
        'فيها، وهي صادرة استيفاءً لما تقتضيه اللائحة التنظيمية للتسويق '
        'والإعلانات العقارية الصادرة عن الهيئة العامة للعقار، ولا سيما ما ورد '
        'في المادة الثامنة بشأن التزامات المنصات الإلكترونية العقارية.',
    'تسري هذه السياسة على كل شكوى تتعلق بإعلان عقاري منشور على المنصة، أو '
        'بسلوك معلن أو مقاول مسجل فيها، أو بخدمات المنصة نفسها، أو بمبالغ '
        'ورسوم، أو بالخصوصية والبيانات الشخصية.',
  ]),
  ComplaintPolicySection('ثانياً: من يحق له تقديم الشكوى', <String>[
    'يحق لكل شخص تقديم شكوى، سواء كان مستخدماً مسجلاً في المنصة أو لم يكن، '
        'ودون اشتراط إنشاء حساب أو تسجيل دخول.',
    'يُشترط لقيد الشكوى تقديم اسم مقدمها ورقم جوال صحيح للتواصل، لأن الشكوى '
        'التي لا يمكن الرد على صاحبها لا يمكن معالجتها. وتبقى بقية البيانات '
        'اختيارية.',
  ]),
  ComplaintPolicySection('ثالثاً: قيد الشكوى', <String>[
    'تُقيَّد كل شكوى في سجل الشكاوى فور استلامها، ويصدر لها رقم قيد فريد '
        'وتاريخ قيد يُثبتان في السجل ويظهران لمقدم الشكوى مباشرة عند قيدها.',
    'رقم القيد متسلسل ولا يتكرر، ولا يجوز حذف أي شكوى من السجل بعد قيدها. '
        'وإذا سحب مقدم الشكوى شكواه أُثبت السحب في السجل ولم تُحذف الشكوى.',
  ]),
  ComplaintPolicySection('رابعاً: إجراءات المعالجة ومددها', <String>[
    'تُعالج الشكاوى وفق المراحل والمدد المعلنة: الفرز خلال يوم عمل واحد، '
        'والدراسة واتخاذ الإجراء والإبلاغ بالنتيجة خلال خمسة أيام عمل من '
        'تاريخ القيد.',
    'تُحتسب المدد بأيام العمل الرسمية في المملكة، وتتوقف عن الاحتساب خلال '
        'المدة التي تكون فيها الشكوى بانتظار إيضاح من مقدمها، وتُستأنف فور '
        'استلام الرد.',
    'يُسجَّل في سجل كل شكوى الإجراء المتخذ بشأنها من قائمة إجراءات معتمدة، '
        'وتاريخ كل مرحلة، ومدة معالجتها الإجمالية. ويطّلع مقدم الشكوى على ذلك '
        'كله من شاشة متابعة الشكوى.',
  ]),
  ComplaintPolicySection('خامساً: الإجراءات التي قد تُتخذ', <String>[
    'تشمل الإجراءات التي قد تتخذها المنصة: تصحيح بيانات الإعلان، أو إزالته، '
        'أو تنبيه المعلن، أو إيقاف حسابه، أو التحقق من ترخيص الإعلان، أو رد '
        'المبالغ المستحقة، أو تصحيح خطأ في المنصة، أو إحالة الموضوع إلى الجهة '
        'المختصة.',
    'لا تفصل المنصة في المنازعات بين الأطراف ولا تقوم مقام القضاء أو الجهات '
        'الرقابية، وإنما تتخذ ما يدخل في نطاق إشرافها على المحتوى المنشور '
        'لديها وعلى حسابات مستخدميها.',
  ]),
  ComplaintPolicySection('سادساً: حقوق مقدم الشكوى', <String>[
    'الاطلاع في أي وقت على حالة شكواه وتاريخ قيدها والإجراءات المتخذة بشأنها '
        'ومدة معالجتها، باستخدام رقم القيد ورقم الجوال الذي قدمها به.',
    'إرفاق المستندات المؤيدة لشكواه، والرد على ما يُطلب منه من إيضاحات.',
    'سحب الشكوى في أي وقت قبل إغلاقها.',
    'التظلم من نتيجة الشكوى خلال خمسة عشر يوماً من إغلاقها، على نفس رقم القيد.',
    'التقدم بشكواه مباشرة إلى الهيئة العامة للعقار في أي وقت، قبل تقديمها '
        'للمنصة أو بعدها، دون أن يسقط ذلك أياً من حقوقه.',
  ]),
  ComplaintPolicySection('سابعاً: سرية الشكاوى وحفظها', <String>[
    'لا يطّلع على بيانات الشكوى إلا فريق الامتثال المخوّل بمعالجتها، ولا تُفصح '
        'المنصة عن هوية مقدم الشكوى للطرف المشتكى عليه إلا بالقدر اللازم '
        'للمعالجة أو متى طُلب ذلك رسمياً من جهة مختصة.',
    'لا يمكن الاطلاع على أي شكوى برقم قيدها وحده، إذ يُشترط معه رقم الجوال '
        'الذي قُدمت به.',
    'تُحفظ الشكاوى والمستندات المرفقة بها وسجل إجراءاتها حفظاً دائماً، لتكون '
        'متاحة للهيئة العامة للعقار أو أي جهة مختصة متى طُلبت.',
  ]),
];

/// Field ceilings, mirroring `COMPLAINT_LIMITS` in `backend/functions/complaints.js`.
abstract class ComplaintLimits {
  static const int name = 80;
  static const int phone = 20;
  static const int email = 120;
  static const int nationalId = 10;
  static const int subject = 120;
  static const int details = 2000;
  static const int reference = 200;
  static const int message = 1500;

  /// The shortest complaint the server will register. Not arbitrary: a
  /// register whose rows say "مشكلة" is one nobody can act on.
  static const int minDetails = 20;

  /// Evidence ceilings, mirroring the server's.
  static const int maxEvidenceFiles = 5;
  static const int maxEvidenceBytes = 4 * 1024 * 1024;
}

/// How long after closure a تظلم may still be filed, as published.
const int appealWindowDays = 15;

/// A complaint as a **moderator** sees it.
///
/// Distinct from [TrackedComplaint], which is the redacted view the server
/// hands the person who filed it. This one carries what triage needs and the
/// complainant is never shown: their contact details, the reported party, the
/// SLA clock, and who signed each decision.
///
/// Read straight from Firestore rather than through an endpoint, because
/// `firestore.rules` restricted the collection to `isModerator()` — the same
/// asymmetry `AdminFirestore` relied on for reports and verifications. The
/// new backend's register reads its own (`complaint_queue_api.dart`).
class AdminComplaint {
  const AdminComplaint({
    required this.caseNumber,
    required this.createdAt,
    required this.dueAt,
    required this.closedAt,
    required this.status,
    required this.category,
    required this.subject,
    required this.details,
    required this.complainantName,
    required this.complainantPhone,
    required this.complainantEmail,
    required this.complainantNationalId,
    required this.againstPhone,
    required this.reference,
    required this.source,
    required this.lastAction,
    required this.resolutionNote,
    required this.resolvedBy,
    required this.processingLabel,
    required this.slaPausedMs,
    required this.slaPausedSince,
    required this.appealCount,
    required this.stages,
    required this.evidenceCount,
  });

  final String caseNumber;
  final String createdAt;
  final String dueAt;
  final String closedAt;
  final ComplaintStatus status;
  final ComplaintCategory category;
  final String subject;
  final String details;
  final String complainantName;
  final String complainantPhone;
  final String complainantEmail;
  final String complainantNationalId;
  final String againstPhone;
  final String reference;
  final String source;
  final ComplaintAction lastAction;
  final String resolutionNote;
  final String resolvedBy;

  /// Frozen at closure by `onComplaintDecided`; empty while the case is open,
  /// where [openFor] is the live figure instead.
  final String processingLabel;

  final int slaPausedMs;
  final String slaPausedSince;
  final int appealCount;
  final int stages;
  final int evidenceCount;

  bool get isClosed => const <ComplaintStatus>[
        ComplaintStatus.resolved,
        ComplaintStatus.rejected,
        ComplaintStatus.withdrawn,
      ].contains(status);

  /// True while the clock is stopped waiting on the complainant.
  bool get isPaused => slaPausedSince.trim().isNotEmpty;

  /// How long the case has been open, excluding time spent waiting on the
  /// person who filed it — the same arithmetic the server does, so the queue
  /// and the complainant read one number.
  Duration? get openFor {
    final DateTime? started = DateTime.tryParse(createdAt);
    if (started == null) return null;
    final DateTime end = DateTime.tryParse(closedAt) ?? DateTime.now();
    int paused = slaPausedMs;
    final DateTime? since = DateTime.tryParse(slaPausedSince);
    if (since != null) paused += end.difference(since).inMilliseconds;
    final int ms = end.difference(started).inMilliseconds - paused;
    return Duration(milliseconds: ms < 0 ? 0 : ms);
  }

  /// Past the committed closing date, and still ours to answer.
  bool get isOverdue {
    if (isClosed || isPaused) return false;
    final DateTime? due = DateTime.tryParse(dueAt);
    return due != null && DateTime.now().isAfter(due);
  }

  factory AdminComplaint.fromJson(Map<String, dynamic> e, {required String id}) {
    String s(String key) => (e[key] as String?) ?? '';
    return AdminComplaint(
      caseNumber: s('caseNumber').isEmpty ? id : s('caseNumber'),
      createdAt: s('createdAt'),
      dueAt: s('dueAt'),
      closedAt: s('closedAt'),
      status: ComplaintStatus.fromKey(e['status'] as String?),
      category: ComplaintCategory.fromKey(e['category'] as String?),
      subject: s('subject'),
      details: s('details'),
      complainantName: s('complainantName'),
      complainantPhone: s('complainantPhone'),
      complainantEmail: s('complainantEmail'),
      complainantNationalId: s('complainantNationalId'),
      againstPhone: s('againstPhone'),
      reference: s('reference'),
      source: s('source').isEmpty ? 'web' : s('source'),
      lastAction: ComplaintAction.fromKey(e['lastAction'] as String?),
      resolutionNote: s('resolutionNote'),
      resolvedBy: s('resolvedBy'),
      processingLabel: s('processingLabel'),
      slaPausedMs: (e['slaPausedMs'] as num?)?.toInt() ?? 0,
      slaPausedSince: s('slaPausedSince'),
      appealCount: (e['appealCount'] as num?)?.toInt() ?? 0,
      stages: e['timeline'] is List ? (e['timeline'] as List).length : 0,
      evidenceCount: e['evidence'] is List ? (e['evidence'] as List).length : 0,
      // Deliberately not read: `ip`, which is abuse triage and has no place on
      // a review screen, and `timeline`, which is the audit trail — server
      // owned, refused to every client by the rules, and not something a
      // moderator action here can or should touch.
    );
  }
}

/// The states in which a complaint is still ours to answer.
const List<ComplaintStatus> openComplaintStatuses = <ComplaintStatus>[
  ComplaintStatus.received,
  ComplaintStatus.inReview,
  ComplaintStatus.awaitingComplainant,
  ComplaintStatus.appealed,
];

/// The states in which it is finished.
const List<ComplaintStatus> closedComplaintStatuses = <ComplaintStatus>[
  ComplaintStatus.resolved,
  ComplaintStatus.rejected,
  ComplaintStatus.withdrawn,
];

/// The statuses a **moderator** may set.
///
/// `withdrawn` and `appealed` are the complainant's alone — on Firestore they
/// arrived through `withdrawComplaint` and `appealComplaint`, which verified
/// the phone the case was filed under, and `firestore.rules` refused them here.
const List<ComplaintStatus> moderatorComplaintStatuses = <ComplaintStatus>[
  ComplaintStatus.inReview,
  ComplaintStatus.awaitingComplainant,
  ComplaintStatus.resolved,
  ComplaintStatus.rejected,
];
