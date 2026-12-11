// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/// One user's report of another user's content.
///
/// Exists to satisfy App Store Review Guideline 1.2, which requires a
/// marketplace carrying user-generated content to give users a way to flag
/// objectionable material. Reports are filed with the API's O1
/// (`ReportsApi`), signed when there is a session, and read by moderators on
/// the reports queue (O2).
///
/// [reporterPhone] is not sent: the API knows a signed-in reporter from the
/// bearer.
library;

/// What the reporter says is wrong with the content.
///
/// The wire value is the enum name, so these must not be renamed without a
/// migration — existing report documents would stop mapping back.
enum ReportReason {
  spam,
  offensive,
  scam,
  prohibitedGoods,
  impersonation,
  // Legal issue 20 (11 Dec 2026): the platform does not check the commercial registry, so a business that is not what it says
  // it is has a reason of its own. Before `other`, which stays last. The server's vocabulary: migration 0576, and the reason's
  // row and label come from this file through the reference seed (backend/db/seeds/gen-seeds.mjs).
  fakeBusiness,
  other,
}

extension ReportReasonLabel on ReportReason {
  /// The Arabic label shown in the report sheet.
  String get label {
    switch (this) {
      case ReportReason.spam:
        return 'محتوى مكرر أو إعلان مزعج';
      case ReportReason.offensive:
        return 'محتوى مسيء أو غير لائق';
      case ReportReason.scam:
        return 'محاولة نصب أو احتيال';
      case ReportReason.prohibitedGoods:
        return 'سلعة أو خدمة ممنوعة';
      case ReportReason.impersonation:
        return 'انتحال شخصية أو حساب مزيف';
      case ReportReason.fakeBusiness:
        return 'نشاط تجاري وهمي أو بيانات منشأة غير صحيحة';
      case ReportReason.other:
        return 'سبب آخر';
    }
  }
}

/// The kind of thing being reported, so a moderator can find it again.
/// What is being reported.
///
/// `offer` closes a real gap: a contractor's pitch is free text written by one
/// user and shown to another, exactly like a comment or a chat message, and it
/// was the only such surface in the app with no way to report it. Guideline 1.2
/// asks for a mechanism to report objectionable content — every kind of it, not
/// most kinds.
enum ReportedContentKind {
  profile,
  good,
  askedService,
  chatMessage,
  comment,
  offer,

  /// A photograph of finished work, published by a contractor as part of their
  /// portfolio and shown to everyone in معرض الأفكار.
  ///
  /// Its own kind rather than folded into [profile], because the two are
  /// different reports: a photo can be objectionable on a profile that is
  /// otherwise fine, and a moderator acting on "حساب" would be looking at the
  /// wrong thing. The gallery is the app's most-browsed surface of other
  /// people's images, so this is the report a Guideline 1.2 reviewer is most
  /// likely to reach for.
  ideaPhoto,

  /// A customer's written review of a contractor.
  ///
  /// The newest free-text surface in the app, and a **permanent** one: the API
  /// has no door by which anybody deletes a review (review-routes.ts), which is
  /// what makes a review something a contractor cannot quietly remove. That is
  /// the right trade for a reputation system, and it makes reporting mandatory
  /// rather than optional — a defamatory review would otherwise have no route
  /// out of the app at all. A moderator's takedown is where this report ends up.
  review,

  /// A sponsored announcement from the strip at the top of the home screen.
  ///
  /// Its own kind rather than folded into [profile] or [good], because it is
  /// neither: it is free text and photos placed above every feed, and a
  /// moderator acting on "حساب" would be looking at the account instead of the
  /// placement. It is also the one surface a user is shown *without having
  /// scrolled to it*, which makes it the report most likely to matter.
  ///
  /// Ads are reviewed by an admin before they appear, so a report here is the
  /// second line rather than the first — it catches what review let through,
  /// and it is what a Guideline 1.2 reviewer will look for on a promoted card.
  sponsoredAd,

  /// A property listing from قسم العقارات.
  ///
  /// Its own kind for the same reason [sponsoredAd] has one: it is free text
  /// and photos on a public browsing surface, reviewed before publication —
  /// so a report here is the second line, catching what review let through,
  /// and a moderator acting on "حساب" would be looking at the wrong thing.
  property,
}

extension ReportedContentKindLabel on ReportedContentKind {
  String get label {
    switch (this) {
      case ReportedContentKind.profile:
        return 'حساب';
      case ReportedContentKind.good:
        return 'سلعة';
      case ReportedContentKind.askedService:
        return 'طلب خدمة';
      case ReportedContentKind.chatMessage:
        return 'محادثة';
      case ReportedContentKind.comment:
        return 'تعليق';
      case ReportedContentKind.offer:
        return 'عرض سعر';
      case ReportedContentKind.ideaPhoto:
        return 'صورة عمل';
      case ReportedContentKind.review:
        return 'تقييم';
      case ReportedContentKind.sponsoredAd:
        return 'إعلان ممول';
      case ReportedContentKind.property:
        return 'إعلان عقاري';
    }
  }
}

/// Where a report stands in triage. Persisted by `.name`; unknown values read
/// as [pending] so a newer build's state can never hide a report from an older
/// moderator build.
enum ReportStatus {
  /// Filed and unread by a moderator.
  pending,

  /// A moderator acted on it — removed the content, blocked the account, or
  /// otherwise dealt with what was reported.
  resolved,

  /// A moderator looked and found nothing to act on.
  dismissed;

  String get label {
    switch (this) {
      case ReportStatus.pending:
        return 'بانتظار المراجعة';
      case ReportStatus.resolved:
        return 'تمت المعالجة';
      case ReportStatus.dismissed:
        return 'لا يستدعي إجراء';
    }
  }
}

ReportStatus reportStatusFrom(dynamic value) {
  final String raw = value is String ? value.trim() : '';
  for (final ReportStatus status in ReportStatus.values) {
    if (status.name == raw) return status;
  }
  return ReportStatus.pending;
}

class ContentReport {
  ContentReport({
    required this.reporterPhone,
    required this.reportedPhone,
    required this.kind,
    required this.reason,
    required this.details,
    required this.contentId,
    required this.contentSummary,
    required this.createdAt,
    this.status = 'pending',
    this.id = '',
    this.resolvedBy = '',
    this.resolvedAt = '',
    this.resolutionNote = '',
  });

  /// Who filed it. Empty for a guest — guests can browse, so they can report.
  final String reporterPhone;

  /// Whose content it is, by phone. The block and the report go by the
  /// account instead (ModerationMenu), and O1 is never sent the phone.
  final String reportedPhone;

  final ReportedContentKind kind;
  final ReportReason reason;

  /// Free text the reporter typed. May be empty.
  final String details;

  /// Document id / date key of the reported item, so a moderator can locate it.
  /// Empty when the whole account is being reported.
  final String contentId;

  /// A short excerpt of the reported content, captured at report time.
  ///
  /// Kept because the author can delete the content the moment it is reported,
  /// which would otherwise leave the moderator with nothing to judge.
  final String contentSummary;

  final DateTime createdAt;

  /// `pending` until a moderator resolves it — see [ReportStatus]. Kept as the
  /// raw string on this write model so [toJson] stays exactly the shape the
  /// create rule validates.
  final String status;

  /// Document id, when this was read back from the collection. Empty on a
  /// report being filed — the server assigns the id.
  final String id;

  /// Triage record: which moderator closed it, when, and what they did.
  /// All empty while [status] is `pending`.
  final String resolvedBy;
  final String resolvedAt;
  final String resolutionNote;

  ReportStatus get triageStatus => reportStatusFrom(status);

  Map<String, dynamic> toJson() => <String, dynamic>{
        'reporterPhone': reporterPhone,
        'reportedPhone': reportedPhone,
        'kind': kind.name,
        'reason': reason.name,
        'details': details,
        'contentId': contentId,
        'contentSummary': contentSummary,
        'createdAt': createdAt.toIso8601String(),
        'status': status,
      };

  /// Tolerant of missing and wrong-typed fields, like every read model here —
  /// one malformed report must never take down the whole queue.
  factory ContentReport.fromJson(Map<String, dynamic> json, {String id = ''}) {
    ReportedContentKind kindFrom(dynamic value) {
      final String raw = value is String ? value.trim() : '';
      for (final ReportedContentKind kind in ReportedContentKind.values) {
        if (kind.name == raw) return kind;
      }
      return ReportedContentKind.profile;
    }

    ReportReason reasonFrom(dynamic value) {
      final String raw = value is String ? value.trim() : '';
      for (final ReportReason reason in ReportReason.values) {
        if (reason.name == raw) return reason;
      }
      return ReportReason.other;
    }

    String str(dynamic value) => value is String ? value : '';

    return ContentReport(
      id: id,
      reporterPhone: str(json['reporterPhone']),
      reportedPhone: str(json['reportedPhone']),
      kind: kindFrom(json['kind']),
      reason: reasonFrom(json['reason']),
      details: str(json['details']),
      contentId: str(json['contentId']),
      contentSummary: str(json['contentSummary']),
      createdAt:
          DateTime.tryParse(str(json['createdAt'])) ?? DateTime(2000),
      status: str(json['status']).isEmpty ? 'pending' : str(json['status']),
      resolvedBy: str(json['resolvedBy']),
      resolvedAt: str(json['resolvedAt']),
      resolutionNote: str(json['resolutionNote']),
    );
  }
}
