// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:cloud_firestore/cloud_firestore.dart';

import 'json_parsing.dart';

/// One message inside `chats/{chatId}/messages/{id}`.
class ChatMessageModel {
  ChatMessageModel({
    required this.id,
    required this.senderPhone,
    required this.text,
    required this.sentAt,
    this.imageUrl = '',
  });

  final String id;

  /// Phone string of the sender — this app identifies users by phone, not uid.
  final String senderPhone;

  final String text;
  final DateTime sentAt;

  /// Download URL of an attached photo, or `''` for a text-only message.
  ///
  /// A URL rather than a storage path: chat photos go through the same
  /// [Storage.uploadImage] ladder as every public photo in the app, under the
  /// world-readable `images/` prefix — the thread itself is already readable
  /// under the deployed rules, so the photo is no more exposed than the text
  /// beside it.
  final String imageUrl;

  bool get hasImage => imageUrl.isNotEmpty;

  factory ChatMessageModel.fromJson(Map<String, dynamic> json, String id) {
    return ChatMessageModel(
      id: id,
      senderPhone: asString(json['senderPhone']),
      text: asString(json['text']),
      sentAt: parseChatDate(json['sentAt']),
      imageUrl: asString(json['imageUrl']),
    );
  }

  /// `sentAt` is written as a server timestamp so ordering cannot be skewed by
  /// a device with a wrong clock.
  ///
  /// `imageUrl` is omitted, not written empty, on a text message — the rules
  /// validate fields only when present, and every message sent before photos
  /// existed already lacks the key, so absence is the canonical "no image".
  Map<String, dynamic> toJson() => <String, dynamic>{
        'senderPhone': senderPhone,
        'text': text,
        'sentAt': FieldValue.serverTimestamp(),
        if (imageUrl.isNotEmpty) 'imageUrl': imageUrl,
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
