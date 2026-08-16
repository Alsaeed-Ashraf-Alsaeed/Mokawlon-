import 'json_parsing.dart';

/// Outcome of a contractor's application to a service request.
///
/// Persisted by `.name`, not by index, so reordering this enum can never
/// relabel documents already written in production.
enum ServiceApplicationStatus { pending, approved, rejected }

ServiceApplicationStatus _statusFrom(dynamic value) {
  final String raw = asString(value).trim();
  for (final ServiceApplicationStatus status in ServiceApplicationStatus.values) {
    if (status.name == raw) return status;
  }
  // Unknown or missing values degrade to pending rather than throwing — a
  // document written by a newer build must not crash an older one.
  return ServiceApplicationStatus.pending;
}

/// One contractor applying to one service request.
///
/// Stored at `users/{customerPhone}/askedServices/{date}/applications/{contractorPhone}`.
/// The contractor's phone **is** the document id, which is what structurally
/// guarantees one application per contractor per request — re-applying updates
/// the existing document instead of spamming the customer with duplicates.
///
/// The contractor's name and photo are denormalised onto the application on
/// purpose. Without them, rendering ten applications would cost ten extra user
/// reads every time the customer opens the list, and Firestore reads are a live
/// cost concern on this project.
class ServiceApplication {
  ServiceApplication({
    required this.contractorPhone,
    required this.contractorName,
    required this.contractorImageUrl,
    required this.message,
    required this.date,
    this.status = ServiceApplicationStatus.pending,
  });

  final String contractorPhone;
  final String contractorName;
  final String contractorImageUrl;

  /// The contractor's pitch to the customer.
  final String message;

  /// ISO-ish timestamp string, matching how the rest of this app stores dates.
  final String date;

  /// Mutable: the cubit updates it in place *after* the server write lands.
  ServiceApplicationStatus status;

  bool get isPending => status == ServiceApplicationStatus.pending;
  bool get isApproved => status == ServiceApplicationStatus.approved;
  bool get isRejected => status == ServiceApplicationStatus.rejected;

  Map<String, dynamic> toJson() => <String, dynamic>{
        'contractorPhone': contractorPhone,
        'contractorName': contractorName,
        'contractorImageUrl': contractorImageUrl,
        'message': message,
        'date': date,
        'status': status.name,
      };

  /// Tolerates missing and wrong-typed fields — one malformed application must
  /// never take down the whole list.
  factory ServiceApplication.fromJson(Map<String, dynamic> json) {
    return ServiceApplication(
      contractorPhone: asString(json['contractorPhone']),
      contractorName: asString(json['contractorName'], fallback: 'مقاول'),
      contractorImageUrl: asString(json['contractorImageUrl']),
      message: asString(json['message']),
      date: asString(json['date']),
      status: _statusFrom(json['status']),
    );
  }
}
