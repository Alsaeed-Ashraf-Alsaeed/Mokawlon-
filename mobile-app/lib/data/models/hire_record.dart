// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'json_parsing.dart';

/// Proof that one customer hired one contractor, at
/// `users/{customerPhone}/hires/{contractorPhone}`.
///
/// ## Why this exists
///
/// A review is only worth reading if the person writing it actually had the
/// work done. Until now any customer account could rate any contractor in the
/// directory, having never met them — which is the one thing that makes a
/// ratings system worthless, and the reason every platform in this category
/// ties a review to a job.
///
/// The fact itself was already in the database: an application whose `status`
/// is `approved` under one of the customer's own projects. But it is stored in
/// a place that cannot be *asked* — answering "did I hire this contractor?" on
/// a profile screen would mean walking every project the customer has ever
/// posted and reading every offer on each of them. So the approval writes this
/// index as well, keyed by the contractor's phone, and the question costs one
/// document read by known path.
///
/// Keyed by contractor rather than by project, deliberately. The question the
/// profile asks is about a *person*, and re-hiring the same contractor for a
/// second project updates [serviceDate] in place — which is exactly what
/// re-opens the right to review, since a review is stamped with the project it
/// is about. See `RateModel.projectDate`.
///
/// It duplicates only what is already public: applications are world-readable
/// and carry their own status, so who was approved on what could always be
/// read. This adds no exposure, only an index.
class HireRecord {
  const HireRecord({
    required this.contractorPhone,
    required this.serviceDate,
    this.serviceDates = const <String>[],
    this.contractorName = '',
    this.projectSummary = '',
    this.hiredAt = '',
  });

  final String contractorPhone;

  /// The most recent project they were hired for — the id of the
  /// `askedServices` document, which is also its timestamp. Shown; not checked.
  final String serviceDate;

  /// **Every** project they were hired for, and the field the review rule
  /// actually matches against.
  ///
  /// A list, and that is the whole design. This index is one document per
  /// (customer, contractor) so a profile can ask "have I hired them?" in a
  /// single read — but a customer who hires the same contractor a second time
  /// would then overwrite the first project, and since a review names the
  /// project it is about, the review for the earlier job would be refused
  /// forever. Accumulating keeps both the one-read lookup and one review per
  /// job.
  ///
  /// Empty on records written before this field existed; [covers] falls back to
  /// [serviceDate] so those still work.
  final List<String> serviceDates;

  /// Whether this hire entitles its owner to review [projectDate].
  bool covers(String projectDate) {
    final String wanted = projectDate.trim();
    if (wanted.isEmpty) return false;
    if (serviceDates.isNotEmpty) return serviceDates.contains(wanted);
    return serviceDate.trim() == wanted;
  }

  /// The project a new review should be filed against: the most recent hire.
  String get latestProject =>
      serviceDate.trim().isNotEmpty
          ? serviceDate.trim()
          : (serviceDates.isEmpty ? '' : serviceDates.last);

  final String contractorName;

  /// A short excerpt of the project, so a "قيّم من عملت معهم" prompt can say
  /// which job it means without reading the request back.
  final String projectSummary;

  final String hiredAt;

  Map<String, dynamic> toJson() => <String, dynamic>{
        'contractorPhone': contractorPhone,
        'serviceDate': serviceDate,
        'serviceDates': serviceDates,
        'contractorName': contractorName,
        'projectSummary': projectSummary,
        'hiredAt': hiredAt,
      };

  factory HireRecord.fromJson(Map<String, dynamic> json) => HireRecord(
        contractorPhone: asString(json['contractorPhone']),
        serviceDate: asString(json['serviceDate']),
        serviceDates: asList(json['serviceDates'])
            .map((dynamic e) => asString(e))
            .where((String e) => e.isNotEmpty)
            .toList(),
        contractorName: asString(json['contractorName']),
        projectSummary: asString(json['projectSummary']),
        hiredAt: asString(json['hiredAt']),
      );
}
