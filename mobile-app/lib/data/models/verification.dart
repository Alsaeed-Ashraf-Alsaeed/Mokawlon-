// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'json_parsing.dart';

/// Where a contractor's identity check has got to.
///
/// Persisted by `.name`, never by index, and an unknown value degrades to
/// [unverified] — the safe direction. A build that does not recognise a status
/// must never render an unrecognised one as a badge.
enum VerificationStatus {
  /// Nothing submitted. The default, and what every existing account reads as.
  unverified,

  /// Documents submitted, awaiting review.
  pending,

  /// Checked and confirmed. **Only ever set server-side** — see
  /// [VerificationRequest].
  verified,

  /// Reviewed and refused. Carries a reason the contractor can act on.
  rejected;

  String get label {
    switch (this) {
      case VerificationStatus.unverified:
        return 'غير موثق';
      case VerificationStatus.pending:
        return 'قيد المراجعة';
      case VerificationStatus.verified:
        return 'موثق';
      case VerificationStatus.rejected:
        return 'مرفوض';
    }
  }

  /// Whether a badge should be drawn to *other* people.
  ///
  /// Only [verified]. "Pending" is a private state between the contractor and
  /// the platform — showing a customer anything for it would let a contractor
  /// buy a half-badge by submitting nothing that ever passes.
  bool get isPublicBadge => this == VerificationStatus.verified;

  bool get canSubmit =>
      this == VerificationStatus.unverified || this == VerificationStatus.rejected;
}

VerificationStatus verificationStatusFrom(dynamic value) {
  final String raw = asString(value).trim();
  for (final VerificationStatus status in VerificationStatus.values) {
    if (status.name == raw) return status;
  }
  return VerificationStatus.unverified;
}

/// What kind of document a contractor is being checked against.
enum VerificationDocument {
  /// السجل التجاري — a Saudi commercial registration, for a company.
  commercialRegistration,

  /// وثيقة العمل الحر — the freelance certificate, for an individual.
  freelanceCertificate;

  String get label {
    switch (this) {
      case VerificationDocument.commercialRegistration:
        return 'السجل التجاري';
      case VerificationDocument.freelanceCertificate:
        return 'وثيقة العمل الحر';
    }
  }

  String get hint {
    switch (this) {
      case VerificationDocument.commercialRegistration:
        return 'رقم مكوّن من 10 أرقام';
      case VerificationDocument.freelanceCertificate:
        return 'رقم الوثيقة كما يظهر في منصة العمل الحر';
    }
  }
}

VerificationDocument verificationDocumentFrom(dynamic value) {
  final String raw = asString(value).trim();
  for (final VerificationDocument kind in VerificationDocument.values) {
    if (kind.name == raw) return kind;
  }
  return VerificationDocument.commercialRegistration;
}

/// A contractor's submission for identity checking.
///
/// Stored on Firestore at `verificationRequests/{contractorPhone}` — one live
/// request per contractor, so re-submitting replaced rather than queued.
///
/// ## The security model, stated plainly
///
/// That build had no Firebase Auth, so `firestore.rules` could not tell one
/// caller from another and **every field a client could write was a field a
/// client could lie about**. That is fatal for a trust badge: a "verified" flag
/// the client sets is worth less than no flag at all, because customers act on it.
///
/// So the status did **not** live where the client could reach it. Rules
/// refused any client write that changed `verificationStatus` on a user
/// document — it had to be absent or `unverified` at creation, and equal its
/// previous value on every update, forever. The only writer that could change
/// it was the Admin SDK, which bypasses rules: the `onVerificationRequestCreated`
/// Cloud Function, or a human in the Firebase console. On the API no write a
/// contractor makes takes it (`PATCH /me` answers 400, me-routes.ts).
///
/// A contractor can therefore submit a claim, and nothing more. That asymmetry
/// is the entire feature — and it is the thing the old badge lacked, which was
/// drawn for anyone who typed a non-empty string into a signup field.
class VerificationRequest {
  VerificationRequest({
    required this.contractorPhone,
    required this.contractorName,
    required this.document,
    required this.documentNumber,
    required this.submittedAt,
    this.documentPath = '',
    this.status = 'pending',
    this.note = '',
    this.documentScanned = false,
    this.documentMatches,
    this.documentScanNote = '',
    this.registryOutcome = '',
    this.registryName = '',
    this.decidedBy = '',
    this.decidedAt = '',
  });

  final String contractorPhone;
  final String contractorName;
  final VerificationDocument document;

  /// The registration or certificate number, digits only.
  final String documentNumber;

  final String submittedAt;

  /// Storage **path** of the document photo, or empty when none was attached.
  ///
  /// A path, deliberately, not a download URL: a Firebase download URL carries
  /// a token that grants access regardless of what `storage.rules` says, so
  /// persisting one would have handed out exactly the access those rules deny.
  /// The Cloud Function read the object by path through the Admin SDK.
  ///
  /// Optional. A photo lets the scan corroborate the number, but submitting
  /// without one is allowed — the number's format is checked either way, and
  /// the scan can only ever reject, never approve.
  final String documentPath;

  // ------------------------------------------------------------- triage state
  //
  // Read-only mirrors written by `onVerificationRequestCreated` (and, for the
  // decision fields, by the moderator triage screen). None of them go through
  // [toJson] — that stays exactly the submission shape the create rule
  // validates.

  /// `pending` / `verified` / `rejected`, as the trigger mirrored it.
  final String status;

  /// What the contractor was told about the current state.
  final String note;

  /// Whether OCR ran on the attached document, and whether the number the
  /// contractor typed appears in it. [documentMatches] is `null` when the scan
  /// never ran or failed — unknown, not "no".
  final bool documentScanned;
  final bool? documentMatches;
  final String documentScanNote;

  /// What the Wathq registry said, verbatim from the trigger's mirror.
  final String registryOutcome;
  final String registryName;

  /// The moderator who decided, and when — empty for automatic decisions.
  final String decidedBy;
  final String decidedAt;

  bool get isPendingTriage => verificationStatusFrom(status) ==
      VerificationStatus.pending;

  Map<String, dynamic> toJson() => <String, dynamic>{
        'contractorPhone': contractorPhone,
        'contractorName': contractorName,
        'document': document.name,
        'documentNumber': documentNumber,
        'submittedAt': submittedAt,
        'documentPath': documentPath,
        // Written by the client and re-checked by the function. Present so a
        // human reading the collection sees the same state the trigger did.
        'status': VerificationStatus.pending.name,
      };

  factory VerificationRequest.fromJson(Map<String, dynamic> json) {
    return VerificationRequest(
      contractorPhone: asString(json['contractorPhone']),
      contractorName: asString(json['contractorName'], fallback: 'مقاول'),
      document: verificationDocumentFrom(json['document']),
      documentNumber: asString(json['documentNumber']),
      submittedAt: asString(json['submittedAt']),
      documentPath: asString(json['documentPath']),
      status: asString(json['status'], fallback: 'pending'),
      note: asString(json['note']),
      documentScanned: json['documentScanned'] == true,
      documentMatches: json['documentMatches'] is bool
          ? json['documentMatches'] as bool
          : null,
      documentScanNote: asString(json['documentScanNote']),
      registryOutcome: asString(json['registryOutcome']),
      registryName: asString(json['registryName']),
      decidedBy: asString(json['decidedBy']),
      decidedAt: asString(json['decidedAt']),
    );
  }
}

/// Format rules for the numbers above.
///
/// Deliberately only a *format* check, and named so. A Saudi commercial
/// registration is ten digits; confirming that a given ten digits belongs to
/// this contractor needs the national registry (Wathq), which this project has
/// no credentials for. Checking the shape catches typos and obvious junk
/// immediately, at no cost, and is honest about being nothing more than that.
abstract class VerificationRules {
  const VerificationRules._();

  /// Saudi commercial registrations are exactly ten digits.
  static const int crLength = 10;

  static const int minFreelanceLength = 6;
  static const int maxFreelanceLength = 20;

  /// Strips anything that is not a digit — people paste these with spaces and
  /// dashes, and rejecting that would be pedantry, not validation.
  static String normalise(String raw) =>
      raw.replaceAll(RegExp(r'[^0-9]'), '');

  /// Why [raw] is not a usable number for [document], or `null` when it is.
  static String? describeProblem(
    String raw,
    VerificationDocument document,
  ) {
    final String digits = normalise(raw);
    if (digits.isEmpty) return 'أدخل رقم الوثيقة';

    switch (document) {
      case VerificationDocument.commercialRegistration:
        if (digits.length != crLength) {
          return 'رقم السجل التجاري يتكون من $crLength أرقام';
        }
        return null;
      case VerificationDocument.freelanceCertificate:
        if (digits.length < minFreelanceLength ||
            digits.length > maxFreelanceLength) {
          return 'رقم الوثيقة غير صحيح';
        }
        return null;
    }
  }

  static bool isWellFormed(String raw, VerificationDocument document) =>
      describeProblem(raw, document) == null;
}
