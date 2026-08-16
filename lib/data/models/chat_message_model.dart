import 'package:cloud_firestore/cloud_firestore.dart';

import 'json_parsing.dart';

/// One message inside `chats/{chatId}/messages/{id}`.
class ChatMessageModel {
  ChatMessageModel({
    required this.id,
    required this.senderPhone,
    required this.text,
    required this.sentAt,
  });

  final String id;

  /// Phone string of the sender — this app identifies users by phone, not uid.
  final String senderPhone;

  final String text;
  final DateTime sentAt;

  factory ChatMessageModel.fromJson(Map<String, dynamic> json, String id) {
    return ChatMessageModel(
      id: id,
      senderPhone: asString(json['senderPhone']),
      text: asString(json['text']),
      sentAt: parseChatDate(json['sentAt']),
    );
  }

  /// `sentAt` is written as a server timestamp so ordering cannot be skewed by
  /// a device with a wrong clock.
  Map<String, dynamic> toJson() => <String, dynamic>{
        'senderPhone': senderPhone,
        'text': text,
        'sentAt': FieldValue.serverTimestamp(),
      };

  bool isMine(String myPhone) => senderPhone == myPhone;
}

/// Tolerates every shape this field has been written in.
///
/// A `serverTimestamp` reads back as `null` on the writing client for one
/// frame, so falling back to "now" keeps an optimistic message in order
/// instead of throwing it to 1970.
DateTime parseChatDate(dynamic value) {
  if (value is Timestamp) return value.toDate();
  if (value is DateTime) return value;
  if (value is int) {
    return value > 99999999999
        ? DateTime.fromMillisecondsSinceEpoch(value)
        : DateTime.fromMillisecondsSinceEpoch(value * 1000);
  }
  if (value is String && value.isNotEmpty) {
    return DateTime.tryParse(value) ?? DateTime.now();
  }
  return DateTime.now();
}
