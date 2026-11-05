// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The complaints register, on the client side.
 *
 * Everything here has a twin in `backend/functions/complaints.js` and in
 * `mobile-app/lib/data/models/complaint.dart`. Three copies is two more than
 * anyone wants, and the reason is the one that governs `Moderators.phones`:
 * the clients draw the pickers, the server validates them, and a value the two
 * disagree on is a form that fails on submit with nothing the user can do
 * about it. **Keep the category, status and action keys in sync.**
 *
 * The Arabic in `COMPLAINT_PROCEDURE`, `COMPLAINT_SLA` and
 * `COMPLAINT_POLICY` is the platform's published position on how complaints
 * are handled. It is what a regulator reads, and what
 * `اللائحة التنظيمية للتسويق والإعلانات العقارية، المادة الثامنة، البند ٨`
 * requires be published. Treat a change to it as a change to a commitment,
 * not as a copy edit.
 */

/** What a complaint can be about. Server twin: `COMPLAINT_CATEGORIES`. */
export const COMPLAINT_CATEGORIES = [
  "ad",
  "advertiser",
  "service",
  "payment",
  "privacy",
  "other",
] as const;

export type ComplaintCategory = (typeof COMPLAINT_CATEGORIES)[number];

export const COMPLAINT_CATEGORY_LABEL: Record<ComplaintCategory, string> = {
  ad: "إعلان عقاري مخالف أو غير دقيق",
  advertiser: "سلوك معلن أو مقاول",
  service: "خدمات المنصة والحساب",
  payment: "مبالغ ورسوم",
  privacy: "الخصوصية والبيانات الشخصية",
  other: "أخرى",
};

/** What each category is for, so the picker is a decision and not a guess. */
export const COMPLAINT_CATEGORY_HINT: Record<ComplaintCategory, string> = {
  ad: "سعر غير صحيح، صور لا تخص العقار، بيانات مضللة، إعلان بلا ترخيص",
  advertiser: "امتناع عن الرد، مماطلة، سوء تعامل، انتحال صفة",
  service: "عطل في المنصة، تسجيل دخول، حساب موقوف، إشعارات",
  payment: "رسوم غير مستحقة، مبلغ لم يُرد، خلاف على دفعة",
  privacy: "نشر بياناتك دون إذن، طلب حذف بياناتك، إساءة استخدامها",
  other: "ما لا ينطبق عليه ما سبق",
};

export const COMPLAINT_CATEGORY_SHORT: Record<ComplaintCategory, string> = {
  ad: "إعلان عقاري",
  advertiser: "سلوك معلن",
  service: "خدمات المنصة",
  payment: "مبالغ ورسوم",
  privacy: "الخصوصية",
  other: "أخرى",
};

/**
 * The lifecycle, and the whole lifecycle.
 *
 * `received` is written by the server at registration — which is what lets the
 * form hand over a case number on the spot instead of promising one.
 * `awaitingComplainant` is what makes the published duration honest: a case
 * waiting on an answer from the person who filed it is not a case we are late
 * on. `withdrawn` and `appealed` belong to the complainant and can only be set
 * through the endpoints that verify their phone.
 */
export const COMPLAINT_STATUSES = [
  "received",
  "inReview",
  "awaitingComplainant",
  "appealed",
  "resolved",
  "rejected",
  "withdrawn",
] as const;

export type ComplaintStatus = (typeof COMPLAINT_STATUSES)[number];

export const COMPLAINT_STATUS_LABEL: Record<ComplaintStatus, string> = {
  received: "مقيّدة ومستلمة",
  inReview: "قيد المعالجة",
  awaitingComplainant: "بانتظار إيضاح منك",
  appealed: "تظلم قيد النظر",
  resolved: "تمت المعالجة",
  rejected: "مغلقة دون إجراء",
  withdrawn: "مسحوبة بطلبك",
};

/**
 * The same states in a moderator's words. Two of the complainant's address them («منك», «بطلبك»); on a moderator's
 * screen those name the complainant instead, as the app's ComplaintStatus.moderatorLabel does (rev22's N-1).
 */
export const COMPLAINT_STATUS_MODERATOR_LABEL: Record<ComplaintStatus, string> = {
  ...COMPLAINT_STATUS_LABEL,
  awaitingComplainant: "بانتظار إيضاح من مقدم الشكوى",
  withdrawn: "سحبها مقدم الشكوى",
};

/** What each state means to the person waiting, in one line. */
export const COMPLAINT_STATUS_NOTE: Record<ComplaintStatus, string> = {
  received: "تم قيد شكواك في السجل وإصدار رقم القيد. لم تبدأ المراجعة بعد.",
  inReview: "يعمل فريق الامتثال على شكواك حالياً.",
  awaitingComplainant:
    "طلبنا منك إيضاحاً لاستكمال دراسة الشكوى. مدة المعالجة متوقفة حتى نستلم ردك.",
  appealed: "استلمنا تظلمك ونعيد النظر في الشكوى.",
  resolved: "اكتملت المعالجة واتُخذ الإجراء المذكور أدناه.",
  rejected: "أُغلقت الشكوى دون إجراء، والسبب موضح أدناه.",
  withdrawn: "سحبت هذه الشكوى، وأُغلقت بناءً على طلبك.",
};

export const COMPLAINT_STATUS_TONE: Record<
  ComplaintStatus,
  "neutral" | "active" | "waiting" | "good" | "closed"
> = {
  received: "neutral",
  inReview: "active",
  awaitingComplainant: "waiting",
  appealed: "active",
  resolved: "good",
  rejected: "closed",
  withdrawn: "closed",
};

/** The states in which the case is still ours to answer. */
export const OPEN_STATUSES: readonly ComplaintStatus[] = [
  "received",
  "inReview",
  "awaitingComplainant",
  "appealed",
];

/**
 * **الإجراءات التي تمت بشأنها** — the actions taken, as a closed vocabulary.
 *
 * The fifth thing المادة الثامنة/٨ requires the page to carry, and the reason
 * it is a fixed list rather than free text: a regulator auditing this register
 * needs to count how many complaints ended with an advertisement removed, and
 * prose cannot be counted. The note explains; the action is what the record is
 * made of.
 */
export const COMPLAINT_ACTIONS = [
  "underStudy",
  "clarificationRequested",
  "adCorrected",
  "adRemoved",
  "advertiserWarned",
  "advertiserSuspended",
  "listingLicenceChecked",
  "refunded",
  "platformFixed",
  "referredToAuthority",
  "noViolationFound",
  "outOfScope",
  "duplicate",
  "none",
] as const;

export type ComplaintAction = (typeof COMPLAINT_ACTIONS)[number];

export const COMPLAINT_ACTION_LABEL: Record<ComplaintAction, string> = {
  underStudy: "بدء دراسة الشكوى",
  clarificationRequested: "طلب إيضاح من مقدم الشكوى",
  adCorrected: "تصحيح بيانات الإعلان",
  adRemoved: "إزالة الإعلان من المنصة",
  advertiserWarned: "تنبيه المعلن",
  advertiserSuspended: "إيقاف حساب المعلن",
  listingLicenceChecked: "التحقق من ترخيص الإعلان",
  refunded: "رد المبالغ المستحقة",
  platformFixed: "تصحيح خطأ في المنصة",
  referredToAuthority: "إحالة إلى الجهة المختصة",
  noViolationFound: "لم يثبت وجود مخالفة",
  outOfScope: "خارج نطاق اختصاص المنصة",
  duplicate: "شكوى مكررة",
  none: "لا يوجد إجراء",
};

export function asComplaintStatus(raw: string): ComplaintStatus {
  return (COMPLAINT_STATUSES as readonly string[]).includes(raw)
    ? (raw as ComplaintStatus)
    : "received";
}

export function asComplaintCategory(raw: string): ComplaintCategory {
  return (COMPLAINT_CATEGORIES as readonly string[]).includes(raw)
    ? (raw as ComplaintCategory)
    : "other";
}

export function asComplaintAction(raw: string): ComplaintAction {
  return (COMPLAINT_ACTIONS as readonly string[]).includes(raw)
    ? (raw as ComplaintAction)
    : "none";
}

/** One dated stage in a complaint's history, as the server recorded it. */
export interface ComplaintStage {
  status: string;
  statusLabel: string;
  action: string;
  actionLabel: string;
  /** `platform` or `complainant` — who took this step. */
  actor: string;
  at: string;
  note: string;
}

/** An attached document, as the complainant sees it listed. */
export interface ComplaintAttachment {
  name: string;
  at: string;
}

/** A complaint as `trackComplaint` returns it to the person who filed it. */
export interface TrackedComplaint {
  caseNumber: string;
  createdAt: string;
  dueAt: string;
  closedAt: string;
  status: ComplaintStatus;
  category: ComplaintCategory;
  subject: string;
  details: string;
  reference: string;
  lastAction: ComplaintAction;
  resolutionNote: string;
  resolvedAt: string;
  /** **مدة معالجتها**, already rendered in Arabic by the server. */
  processingLabel: string;
  processingMinutes: number;
  overdue: boolean;
  paused: boolean;
  metSla: boolean | null;
  appealCount: number;
  canAppeal: boolean;
  canWithdraw: boolean;
  canRespond: boolean;
  evidence: ComplaintAttachment[];
  timeline: ComplaintStage[];
  /** What is left of the five by the register's own count, the files it holds and the uploads still able to finish
   *  (the new backend's `slotsLeft`, 0353); null where the source does not say (the Cloud Function). */
  slotsLeft: number | null;
}

/**
 * The published procedure — the sixth of REGA's refusal points, in full.
 *
 * Stages with a named owner and a stated time, because "نعالج الشكاوى بسرعة"
 * is not a procedure. Every stage corresponds to something the register can
 * evidence: the number and date come from registration, the stage changes and
 * their actions from the timeline, the duration from the case's own clock, and
 * the closing note from the moderator's words stored against it.
 *
 * The escalation stage matters as much as the rest. A complaints process with
 * no route past us is one that ends wherever we decide it ends, so the
 * authority this platform is licensed by is named, with its channels, and
 * filing here is stated not to be a precondition.
 */
export const COMPLAINT_PROCEDURE: {
  title: string;
  time: string;
  body: string;
}[] = [
  {
    title: "١. القيد والاستلام",
    time: "فوراً",
    body:
      "بمجرد إرسال النموذج تُقيَّد الشكوى في سجل الشكاوى ويصدر لها رقم قيد " +
      "وتاريخ قيد يظهران لك مباشرة، وتجد بهما في شاشة متابعة الشكوى الموعد " +
      "المتوقع للإغلاق.",
  },
  {
    title: "٢. الفرز والتصنيف",
    time: "خلال يوم عمل واحد",
    body:
      "يراجع فريق الامتثال الشكوى ويصنفها ويتحقق من اكتمال بياناتها. إن نقص " +
      "ما يلزم للبت فيها طلبنا منك إيضاحاً، وتتوقف مدة المعالجة عن الاحتساب " +
      "حتى يصلنا ردك — يمكنك الرد وإرفاق المستندات من صفحة متابعة الشكوى.",
  },
  {
    title: "٣. الدراسة واتخاذ الإجراء",
    time: "خلال ٥ أيام عمل من القيد",
    body:
      "تُدرس الشكوى ويُتخذ الإجراء المناسب من قائمة الإجراءات المعتمدة: تصحيح " +
      "الإعلان أو إزالته، تنبيه المعلن أو إيقاف حسابه، التحقق من ترخيص " +
      "الإعلان، رد المبالغ المستحقة، تصحيح خطأ في المنصة، أو الإحالة إلى " +
      "الجهة المختصة. ويُسجَّل كل إجراء بتاريخه في سجل الشكوى.",
  },
  {
    title: "٤. الإبلاغ بالنتيجة والإغلاق",
    time: "خلال ٥ أيام عمل من القيد",
    body:
      "تظهر نتيجة الشكوى والإجراء المتخذ ومدة معالجتها في شاشة متابعة الشكوى " +
      "برقم القيد وجوالك. لا تُغلق أي شكوى دون تسجيل سبب الإغلاق والإجراء " +
      "المتخذ في السجل.",
  },
  {
    title: "٥. التظلم",
    time: "خلال ١٥ يوماً من الإغلاق",
    body:
      "إن لم تقتنع بالنتيجة يمكنك تقديم تظلم على نفس رقم القيد من صفحة متابعة " +
      "الشكوى. يُعاد فتح الشكوى بتظلمك وتُدرس من جديد خلال ٥ أيام عمل، ويبقى " +
      "سجل الشكوى كاملاً كما هو.",
  },
  {
    title: "٦. التصعيد للجهة المختصة",
    time: "في أي وقت",
    body:
      "لك في كل وقت — قبل تقديم الشكوى للمنصة أو بعدها — الحق في التقدم " +
      "مباشرة إلى الهيئة العامة للعقار عبر الرقم الموحد ١٩٩١١ أو موقع الهيئة " +
      "rega.gov.sa. تقديم الشكوى للمنصة لا يسقط هذا الحق ولا يشترط استنفاده.",
  },
];

/**
 * The headline commitments, held as data so the summary at the top of the page
 * and the procedure below it can never disagree — these are the numbers in
 * stages 2, 3 and 5.
 */
export const COMPLAINT_SLA: { label: string; value: string }[] = [
  { label: "إصدار رقم القيد", value: "فوراً" },
  { label: "أول رد على الشكوى", value: "يوم عمل واحد" },
  { label: "إغلاق الشكوى", value: "٥ أيام عمل" },
  { label: "مهلة التظلم", value: "١٥ يوماً" },
];

/**
 * The complaints policy, as a document.
 *
 * The procedure above says what happens to a complaint. This says what the
 * platform is *bound to* — scope, who may complain, what we can and cannot do,
 * what rights the complainant keeps, how long we hold the record. It is the
 * page a regulator reads to decide whether the mechanism is real, and it is
 * rendered at `/complaints/policy`.
 */
export const COMPLAINT_POLICY: { title: string; body: string[] }[] = [
  {
    title: "أولاً: نطاق هذه السياسة",
    body: [
      "تنظم هذه السياسة استقبال الشكاوى المتعلقة بمنصة مقاولون ومعالجتها " +
        "والبت فيها، وهي صادرة استيفاءً لما تقتضيه اللائحة التنظيمية للتسويق " +
        "والإعلانات العقارية الصادرة عن الهيئة العامة للعقار، ولا سيما ما " +
        "ورد في المادة الثامنة بشأن التزامات المنصات الإلكترونية العقارية.",
      "تسري هذه السياسة على كل شكوى تتعلق بإعلان عقاري منشور على المنصة، أو " +
        "بسلوك معلن أو مقاول مسجل فيها، أو بخدمات المنصة نفسها، أو بمبالغ " +
        "ورسوم، أو بالخصوصية والبيانات الشخصية.",
    ],
  },
  {
    title: "ثانياً: من يحق له تقديم الشكوى",
    body: [
      "يحق لكل شخص تقديم شكوى، سواء كان مستخدماً مسجلاً في المنصة أو لم يكن، " +
        "ودون اشتراط إنشاء حساب أو تسجيل دخول.",
      "يُشترط لقيد الشكوى تقديم اسم مقدمها ورقم جوال صحيح للتواصل، لأن الشكوى " +
        "التي لا يمكن الرد على صاحبها لا يمكن معالجتها. وتبقى بقية البيانات " +
        "اختيارية.",
    ],
  },
  {
    title: "ثالثاً: قيد الشكوى",
    body: [
      "تُقيَّد كل شكوى في سجل الشكاوى فور استلامها، ويصدر لها رقم قيد فريد " +
        "وتاريخ قيد يُثبتان في السجل ويظهران لمقدم الشكوى مباشرة عند قيدها.",
      "رقم القيد متسلسل ولا يتكرر، ولا يجوز حذف أي شكوى من السجل بعد قيدها. " +
        "وإذا سحب مقدم الشكوى شكواه أُثبت السحب في السجل ولم تُحذف الشكوى.",
    ],
  },
  {
    title: "رابعاً: إجراءات المعالجة ومددها",
    body: [
      "تُعالج الشكاوى وفق المراحل والمدد المعلنة في صفحة الشكاوى: الفرز خلال " +
        "يوم عمل واحد، والدراسة واتخاذ الإجراء والإبلاغ بالنتيجة خلال خمسة " +
        "أيام عمل من تاريخ القيد.",
      "تُحتسب المدد بأيام العمل الرسمية في المملكة، وتتوقف عن الاحتساب خلال " +
        "المدة التي تكون فيها الشكوى بانتظار إيضاح من مقدمها، وتُستأنف فور " +
        "استلام الرد.",
      "يُسجَّل في سجل كل شكوى الإجراء المتخذ بشأنها من قائمة إجراءات معتمدة، " +
        "وتاريخ كل مرحلة، ومدة معالجتها الإجمالية. ويطّلع مقدم الشكوى على ذلك " +
        "كله من صفحة متابعة الشكوى.",
    ],
  },
  {
    title: "خامساً: الإجراءات التي قد تُتخذ",
    body: [
      "تشمل الإجراءات التي قد تتخذها المنصة: تصحيح بيانات الإعلان، أو إزالته، " +
        "أو تنبيه المعلن، أو إيقاف حسابه، أو التحقق من ترخيص الإعلان، أو رد " +
        "المبالغ المستحقة، أو تصحيح خطأ في المنصة، أو إحالة الموضوع إلى الجهة " +
        "المختصة.",
      "لا تفصل المنصة في المنازعات بين الأطراف ولا تقوم مقام القضاء أو الجهات " +
        "الرقابية، وإنما تتخذ ما يدخل في نطاق إشرافها على المحتوى المنشور لديها " +
        "وعلى حسابات مستخدميها.",
    ],
  },
  {
    title: "سادساً: حقوق مقدم الشكوى",
    body: [
      "الاطلاع في أي وقت على حالة شكواه وتاريخ قيدها والإجراءات المتخذة بشأنها " +
        "ومدة معالجتها، باستخدام رقم القيد ورقم الجوال الذي قدمها به.",
      "إرفاق المستندات المؤيدة لشكواه، والرد على ما يُطلب منه من إيضاحات.",
      "سحب الشكوى في أي وقت قبل إغلاقها.",
      "التظلم من نتيجة الشكوى خلال خمسة عشر يوماً من إغلاقها، على نفس رقم القيد.",
      "التقدم بشكواه مباشرة إلى الهيئة العامة للعقار في أي وقت، قبل تقديمها " +
        "للمنصة أو بعدها، دون أن يسقط ذلك أياً من حقوقه.",
    ],
  },
  {
    title: "سابعاً: سرية الشكاوى وحفظها",
    body: [
      "لا يطّلع على بيانات الشكوى إلا فريق الامتثال المخوّل بمعالجتها، ولا " +
        "تُفصح المنصة عن هوية مقدم الشكوى للطرف المشتكى عليه إلا بالقدر " +
        "اللازم للمعالجة أو متى طُلب ذلك رسمياً من جهة مختصة.",
      "لا يمكن الاطلاع على أي شكوى برقم قيدها وحده، إذ يُشترط معه رقم الجوال " +
        "الذي قُدمت به.",
      "تُحفظ الشكاوى والمستندات المرفقة بها وسجل إجراءاتها حفظاً دائماً، " +
        "لتكون متاحة للهيئة العامة للعقار أو أي جهة مختصة متى طُلبت.",
    ],
  },
];

/**
 * Field ceilings, mirroring `COMPLAINT_LIMITS` in `backend/functions/complaints.js`.
 * The form enforces these so a refusal appears under the field that caused it,
 * while the user still has it in front of them, rather than after a round trip.
 */
export const COMPLAINT_LIMITS = {
  name: 80,
  phone: 20,
  email: 120,
  nationalId: 15,
  subject: 120,
  details: 2000,
  reference: 200,
  message: 1500,
} as const;

export const MIN_COMPLAINT_DETAILS = 20;

/**
 * What the tracker says once one of the complainant's actions is in, in the app's words (rev22's O-2 on the app's
 * COMPLAINTS-INTAKE): a reply restarts the clock only on a case that was waiting on them, so only then is that said.
 */
export function complainantActionDone(action: "respond" | "appeal" | "withdraw", wasAwaiting: boolean): string {
  if (action === "respond") {
    return wasAwaiting ? "وصلنا ردك وسُجل في سجل الشكوى، واستؤنفت مدة المعالجة." : "وصلنا ردك وسُجل في سجل الشكوى.";
  }
  return action === "appeal" ? "سُجل تظلمك وأُعيد فتح الشكوى للدراسة." : "سُحبت شكواك وأُغلقت بناءً على طلبك.";
}

/**
 * The uploader's refusal, said where the uploader stood once the case takes no documents (rev11, the post-push of FR13,
 * F): a refusal asks the register again (attachInOrder), a case that answer redraws closed draws no uploader, and the
 * sentence the uploader held left with it, so the alert stood empty. The evidence door refuses a closed case only when
 * it is withdrawn or past its appeal window, so the sentence kept is the door's own, which offers no appeal (lib/api
 * complaints EVIDENCE_CLOSED; rev11's F-c). Null while the uploader is drawn (it says its own), or when nothing was refused.
 */
export function standingRefusal(canAttach: boolean, refused: string | null): string | null {
  return canAttach ? null : refused;
}

/** A case with no action left, in the app's words (rev22's O-2): one the complainant withdrew says so; any other is closed
 *  with its appeal window out. */
export function noActionLeft(status: ComplaintStatus): string {
  return status === "withdrawn"
    ? "سُحبت هذه الشكوى بطلبك وأُغلقت. يمكنك تقديم شكوى جديدة، أو التقدم مباشرة إلى الهيئة العامة للعقار على الرقم الموحد ١٩٩١١."
    : "هذه الشكوى مغلقة وانتهت مهلة التظلم عليها. يمكنك تقديم شكوى جديدة، أو التقدم مباشرة إلى الهيئة العامة للعقار على الرقم الموحد ١٩٩١١.";
}

/** Evidence ceilings, mirroring the server's. */
export const EVIDENCE_MAX_FILES = 5;
export const EVIDENCE_MAX_BYTES = 4 * 1024 * 1024;
/**
 * How many more documents a case takes. The register's own remainder when the case said it (`slotsLeft`, 0353): the
 * door caps every upload it signed, and one whose PUT died holds its place until its signature's life is out, which no
 * list of documents shows (rev11's SI-a). Else the register's own list, from the last case an attachment answered,
 * when there is one (the new backend's Q6b answers the case: SITE-INTAKE); else what the case listed when the uploader
 * was drawn and what this uploader has attached since (the Cloud Function answers a count).
 */
export function evidenceLeft(alreadyAttached: number, attachedHere: number, listed: number | null, slots: number | null = null): number {
  if (slots !== null) return Math.min(EVIDENCE_MAX_FILES, Math.max(0, slots));
  return Math.max(0, EVIDENCE_MAX_FILES - (listed ?? alreadyAttached + attachedHere));
}

export const EVIDENCE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;

/** How long after closure a تظلم may still be filed, as published. */
export const APPEAL_WINDOW_DAYS = 15;
