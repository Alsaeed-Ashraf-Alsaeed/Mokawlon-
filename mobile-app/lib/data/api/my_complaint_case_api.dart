// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// TAP GAP part 2, the app's half (owner, 7 Nov, first-hand: every tap opens the linked page; for the
// account a complaint is against, "The case's status only"; server and site b2bef632 by main2): the
// case a complaint's notice opens, read for either party by GET /me/complaints/:id.
import 'package:flutter/foundation.dart' show visibleForTesting;

import 'api_client.dart';
import 'secure_token_store.dart';

/// One case as a party reads it: the number, the status in the reader's words, and the dates.
///
/// An allowlist on purpose: the door sends these keys and nothing else, and anything it might send
/// beside them — a name, a phone, the details, the files — has no field here to land in, so the
/// page cannot draw it for the account the complaint is against.
class MyComplaintCase {
  const MyComplaintCase({
    required this.caseNumber,
    required this.isComplainant,
    required this.statusLabel,
    required this.registeredAt,
    required this.dueAt,
    this.closedAt,
  });

  final String caseNumber;

  /// Only the door's `complainant` is; anything else reads as the respondent, the side shown less.
  final bool isComplainant;
  final String statusLabel;
  final String registeredAt;
  final String dueAt;
  final String? closedAt;

  /// Null where a field the page draws is missing: a case half-read is no case.
  static MyComplaintCase? fromJson(Object? json) {
    if (json is! Map) return null;
    String? text(String key) {
      final Object? v = json[key];
      return v is String && v.trim().isNotEmpty ? v.trim() : null;
    }

    final String? number = text('caseNumber');
    final String? label = text('statusLabel');
    final String? registered = text('registeredAt');
    final String? due = text('dueAt');
    if (number == null || label == null || registered == null || due == null) return null;
    return MyComplaintCase(
      caseNumber: number,
      isComplainant: json['role'] == 'complainant',
      statusLabel: label,
      registeredAt: registered,
      dueAt: due,
      closedAt: text('closedAt'),
    );
  }
}

class MyComplaintCaseApi {
  MyComplaintCaseApi(this._client);

  factory MyComplaintCaseApi.fromEnvironment() =>
      MyComplaintCaseApi(ApiClient.fromEnvironment(tokens: SecureTokenStore()));

  final ApiClient _client;

  static MyComplaintCaseApi? _shared;

  /// The one the notification tap reads through; a test sets its own.
  static MyComplaintCaseApi get shared => _shared ??= MyComplaintCaseApi.fromEnvironment();
  @visibleForTesting
  static set shared(MyComplaintCaseApi? api) => _shared = api;

  /// The case, or null where the door answers it is not the reader's — a stranger, no such case and
  /// a malformed id are one 404 — or the answer is not a case.
  Future<MyComplaintCase?> read(String id) async {
    final Map<String, dynamic> json =
        await _client.getJson('/me/complaints/${Uri.encodeComponent(id)}', auth: true);
    return MyComplaintCase.fromJson(json['complaint']);
  }
}
