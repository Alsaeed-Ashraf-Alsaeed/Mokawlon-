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
    this.contractorName = '',
    this.projectSummary = '',
    this.hiredAt = '',
  });

  final String contractorPhone;

  /// The project they were hired for — the id of the `askedServices` document,
  /// which is also its timestamp.
  final String serviceDate;

  final String contractorName;

  /// A short excerpt of the project, so a "قيّم من عملت معهم" prompt can say
  /// which job it means without reading the request back.
  final String projectSummary;

  final String hiredAt;

  Map<String, dynamic> toJson() => <String, dynamic>{
        'contractorPhone': contractorPhone,
        'serviceDate': serviceDate,
        'contractorName': contractorName,
        'projectSummary': projectSummary,
        'hiredAt': hiredAt,
      };

  factory HireRecord.fromJson(Map<String, dynamic> json) => HireRecord(
        contractorPhone: asString(json['contractorPhone']),
        serviceDate: asString(json['serviceDate']),
        contractorName: asString(json['contractorName']),
        projectSummary: asString(json['projectSummary']),
        hiredAt: asString(json['hiredAt']),
      );
}
