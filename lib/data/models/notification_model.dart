import 'package:cloud_firestore/cloud_firestore.dart';

import 'json_parsing.dart';

/// The kinds of event that can land in a user's inbox.
///
/// Stored as the plain wire string in Firestore (`'newRating'`, ...) rather
/// than as an index, so re-ordering this enum can never re-label documents that
/// are already in production.
enum NotificationType {
  newRating,
  newComment,
  serviceRequested,
  goodInterest,
  system,
}

/// Wire encoding for [NotificationType].
extension NotificationTypeWire on NotificationType {
  String get wire {
    switch (this) {
      case NotificationType.newRating:
        return 'newRating';
      case NotificationType.newComment:
        return 'newComment';
      case NotificationType.serviceRequested:
        return 'serviceRequested';
      case NotificationType.goodInterest:
        return 'goodInterest';
      case NotificationType.system:
        return 'system';
    }
  }
}

/// Parses a stored `type`, falling back to [NotificationType.system].
///
/// A document written by a newer build (or a hand-edited one in the console)
/// must never take the inbox down: an unknown type simply renders as a generic
/// system notice.
NotificationType notificationTypeFromWire(dynamic value) {
  final String wire = asString(value);
  for (final NotificationType type in NotificationType.values) {
    if (type.wire == wire) return type;
  }
  return NotificationType.system;
}

/// The `targetType` values understood by the inbox's tap handler.
///
/// [targetId] conventions, one per target type:
///
/// * [worker]  - the contractor's phone, e.g. `+9665...`.
/// * [good]    - `'{ownerPhone}/{goodDate}'`; `goodDate` is the good document's
///   id (goods are stored at `users/{phone}/goods/{date}`).
/// * [request] - `'{customerPhone}/{askedServiceDate}'`, same shape as [good].
///
/// The composite form keeps deep-linking to exactly **one** document read: the
/// full path is already known, so no collection-group lookup is needed.
class NotificationTarget {
  const NotificationTarget._();

  static const String worker = 'worker';
  static const String good = 'good';
  static const String request = 'request';

  /// Builds the `'{ownerPhone}/{date}'` id used by [good] and [request].
  static String compose(String ownerPhone, String date) => '$ownerPhone/$date';

  /// Splits a [compose]d id back into its two halves, or `null` when the stored
  /// value does not have that shape.
  static NotificationTargetPath? split(String? targetId) {
    if (targetId == null) return null;
    final int separator = targetId.lastIndexOf('/');
    if (separator <= 0 || separator == targetId.length - 1) return null;
    return NotificationTargetPath(
      ownerPhone: targetId.substring(0, separator),
      date: targetId.substring(separator + 1),
    );
  }
}

/// The two halves of a [NotificationTarget.compose]d id.
class NotificationTargetPath {
  final String ownerPhone;
  final String date;

  const NotificationTargetPath({required this.ownerPhone, required this.date});
}

/// One entry of `users/{phone}/notifications/{id}`.
///
/// These are **in-app** notifications only: the inbox is read from Firestore
/// when the user opens the app. There is no push delivery.
///
/// TODO(push): layer FCM on top of this collection once the Firebase billing
/// account is reopened and a server exists to hold the service-account
/// credentials. The old client posted to `https://fcm.googleapis.com/fcm/send`
/// with a hard-coded server key; that endpoint was decommissioned in June 2024
/// and a key shipped inside the APK was never safe. The correct shape is a
/// Cloud Function (or any trusted backend) that watches this subcollection with
/// an `onCreate` trigger and calls the HTTP v1 API - which means the document
/// written here stays the single source of truth either way, and no field on
/// this model has to change.
class NotificationModel {
  /// Firestore document id. Empty only for a model that has not been written
  /// yet.
  final String id;
  final NotificationType type;
  final String title;
  final String body;
  final bool read;
  final DateTime createdAt;

  /// Identifies what tapping this notification should open. See
  /// [NotificationTarget] for the encoding.
  final String? targetId;
  final String? targetType;

  const NotificationModel({
    required this.id,
    required this.type,
    required this.title,
    required this.body,
    required this.read,
    required this.createdAt,
    this.targetId,
    this.targetType,
  });

  /// Whether tapping this entry can open anything.
  bool get hasTarget =>
      targetType != null &&
      targetType!.isNotEmpty &&
      targetId != null &&
      targetId!.isNotEmpty;

  Map<String, dynamic> toJson() {
    return {
      'type': type.wire,
      'title': title,
      'body': body,
      'read': read,
      'createdAt': Timestamp.fromDate(createdAt),
      'targetId': targetId,
      'targetType': targetType,
    };
  }

  /// [id] comes from the [DocumentSnapshot], never from the document body, so
  /// it cannot drift from the path the writes target.
  factory NotificationModel.fromJson(Map e, {required String id}) {
    return NotificationModel(
      id: id,
      type: notificationTypeFromWire(e['type']),
      title: asString(e['title']),
      body: asString(e['body']),
      read: asBool(e['read']),
      createdAt: parseNotificationDate(e['createdAt']),
      targetId: _asNullableString(e['targetId']),
      targetType: _asNullableString(e['targetType']),
    );
  }

  NotificationModel copyWith({
    String? id,
    bool? read,
  }) {
    return NotificationModel(
      id: id ?? this.id,
      type: type,
      title: title,
      body: body,
      read: read ?? this.read,
      createdAt: createdAt,
      targetId: targetId,
      targetType: targetType,
    );
  }
}

/// `null` for absent/blank values, so the UI can tell "no deep link" from "".
String? _asNullableString(dynamic value) {
  if (value == null) return null;
  final String result = asString(value);
  return result.isEmpty ? null : result;
}

/// Reads a stored `createdAt` in every shape production may hold.
///
/// Writes use [FieldValue.serverTimestamp], which resolves to a [Timestamp] on
/// the server but is echoed back to the *writing* client as `null` for one
/// frame; older/hand-written documents may hold epoch numbers or an ISO string.
/// Falling back to "now" keeps such an entry at the top of the newest-first
/// list instead of dropping it into 1970.
DateTime parseNotificationDate(dynamic value, {DateTime? fallback}) {
  if (value is Timestamp) return value.toDate();
  if (value is DateTime) return value;
  if (value is num && value.isFinite) {
    final int raw = value.toInt();
    // 1e11 milliseconds is March 1973: anything smaller is far too old to be a
    // millisecond epoch written by this app, so read it as seconds instead.
    return DateTime.fromMillisecondsSinceEpoch(
      raw.abs() < 100000000000 ? raw * 1000 : raw,
    );
  }
  if (value is String) {
    final DateTime? parsed = DateTime.tryParse(value.trim());
    if (parsed != null) return parsed;
  }
  return fallback ?? DateTime.now();
}
