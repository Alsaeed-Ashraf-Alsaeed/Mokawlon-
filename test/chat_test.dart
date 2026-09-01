import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/chat_message_model.dart';
import 'package:real_state/data/models/chat_thread_model.dart';

/// A chat thread's id is derived, not stored, so it has to come out identical
/// from both sides of the conversation every time. If it does not, each party
/// writes into their own thread and neither ever sees the other's messages.
void main() {
  group('ChatThreadModel.idFor', () {
    test('is the same whichever way round the pair is given', () {
      const String a = '+966500000001';
      const String b = '+966500000002';

      expect(ChatThreadModel.idFor(a, b), ChatThreadModel.idFor(b, a));
    });

    test('strips punctuation and spacing', () {
      expect(
        ChatThreadModel.idFor('+966 50 000 0001', '+966500000002'),
        ChatThreadModel.idFor('+966500000001', '+966500000002'),
      );
    });

    test('is stable when one number omits the leading +', () {
      // Sorting the raw strings put '+966…2' before '966…1', so a mixed pair
      // produced a second, orphaned thread for the same two people.
      expect(
        ChatThreadModel.idFor('+966500000002', '966500000001'),
        ChatThreadModel.idFor('+966500000001', '+966500000002'),
      );
    });

    test('orders the two halves by digits', () {
      expect(
        ChatThreadModel.idFor('+966500000002', '+966500000001'),
        '966500000001_966500000002',
      );
    });

    test('separates the two halves with a single underscore', () {
      final String id =
          ChatThreadModel.idFor('+966500000001', '+966500000002');

      expect(id.split('_').length, 2);
    });

    test('distinct pairs produce distinct ids', () {
      expect(
        ChatThreadModel.idFor('+966500000001', '+966500000002'),
        isNot(ChatThreadModel.idFor('+966500000001', '+966500000003')),
      );
    });
  });

  group('ChatThreadModel.fromJson', () {
    ChatThreadModel build(Map<String, dynamic> json) =>
        ChatThreadModel.fromJson(json, 'thread1');

    test('reads participants, names and unread counts', () {
      final ChatThreadModel thread = build(<String, dynamic>{
        'participants': <String>['+966500000001', '+966500000002'],
        'participantNames': <String, dynamic>{
          '+966500000001': 'أحمد',
          '+966500000002': 'سارة',
        },
        'lastMessageText': 'السلام عليكم',
        'lastMessageSender': '+966500000001',
        'unread': <String, dynamic>{'+966500000002': 2},
      });

      expect(thread.id, 'thread1');
      expect(thread.participants.length, 2);
      expect(thread.otherParticipant('+966500000001'), '+966500000002');
      expect(thread.otherName('+966500000001'), 'سارة');
      expect(thread.unreadFor('+966500000002'), 2);
      expect(thread.unreadFor('+966500000001'), 0);
    });

    test('falls back to the number when the other party has no stored name',
        () {
      final ChatThreadModel thread = build(<String, dynamic>{
        'participants': <String>['+966500000001', '+966500000002'],
        'participantNames': <String, dynamic>{'+966500000001': 'أحمد'},
      });

      expect(thread.otherName('+966500000001'), '+966500000002');
    });

    test('survives a malformed document', () {
      // A thread with no participants array must render as an empty row rather
      // than throw inside the list builder.
      final ChatThreadModel thread = build(<String, dynamic>{});

      expect(thread.participants, isEmpty);
      expect(thread.lastMessageText, '');
      expect(thread.unreadFor('+966500000001'), 0);
    });

    test('drops empty entries from the participants array', () {
      final ChatThreadModel thread = build(<String, dynamic>{
        'participants': <dynamic>['+966500000001', '', null],
      });

      expect(thread.participants, <String>['+966500000001']);
    });

    test('reads an unread count stored as a string or a double', () {
      final ChatThreadModel thread = build(<String, dynamic>{
        'unread': <String, dynamic>{'+966500000001': '3', '+966500000002': 2.0},
      });

      expect(thread.unreadFor('+966500000001'), 3);
      expect(thread.unreadFor('+966500000002'), 2);
    });

    test('otherParticipant degrades to the caller in a one-sided thread', () {
      final ChatThreadModel thread = build(<String, dynamic>{
        'participants': <String>['+966500000001'],
      });

      expect(thread.otherParticipant('+966500000001'), '+966500000001');
    });
  });

  group('ChatMessageModel', () {
    test('reads a message and identifies its sender', () {
      final ChatMessageModel message = ChatMessageModel.fromJson(
        <String, dynamic>{
          'senderPhone': '+966500000001',
          'text': 'متى تبدأ؟',
        },
        'm1',
      );

      expect(message.id, 'm1');
      expect(message.text, 'متى تبدأ؟');
      expect(message.isMine('+966500000001'), isTrue);
      expect(message.isMine('+966500000002'), isFalse);
    });

    test('reads a photo message', () {
      final ChatMessageModel message = ChatMessageModel.fromJson(
        <String, dynamic>{
          'senderPhone': '+966500000001',
          'text': '',
          'imageUrl': 'https://example.com/photo.webp',
        },
        'm1',
      );

      expect(message.hasImage, isTrue);
      expect(message.imageUrl, 'https://example.com/photo.webp');
    });

    test('a message written before photos existed reads as text-only', () {
      // No `imageUrl` key at all — the shape of every message already in the
      // database. It must parse, and must not claim to carry a photo.
      final ChatMessageModel message = ChatMessageModel.fromJson(
        <String, dynamic>{'senderPhone': '+966500000001', 'text': 'مرحبا'},
        'm1',
      );

      expect(message.hasImage, isFalse);
      expect(message.imageUrl, '');
    });

    test('omits imageUrl from a text message rather than writing it empty', () {
      // Absence is the canonical "no image": the rules validate the field only
      // when present, and legacy messages already lack the key.
      final Map<String, dynamic> json = ChatMessageModel(
        id: 'm1',
        senderPhone: '+966500000001',
        text: 'مرحبا',
        sentAt: DateTime.utc(2026),
      ).toJson();

      expect(json.containsKey('imageUrl'), isFalse);
    });

    test('writes imageUrl on a photo message', () {
      final Map<String, dynamic> json = ChatMessageModel(
        id: 'm1',
        senderPhone: '+966500000001',
        text: '',
        sentAt: DateTime.utc(2026),
        imageUrl: 'https://example.com/photo.webp',
      ).toJson();

      expect(json['imageUrl'], 'https://example.com/photo.webp');
    });

    test('writes sentAt as a server timestamp, not a device clock', () {
      // Ordering must not be skewed by a phone with the wrong time set.
      final Map<String, dynamic> json = ChatMessageModel(
        id: 'm1',
        senderPhone: '+966500000001',
        text: 'مرحبا',
        sentAt: DateTime.utc(2026),
      ).toJson();

      expect(json['sentAt'], isA<FieldValue>());
    });
  });

  group('parseChatDate', () {
    test('reads an ISO string', () {
      expect(parseChatDate('2026-08-29T10:00:00.000Z'),
          DateTime.utc(2026, 8, 29, 10));
    });

    test('reads a DateTime straight through', () {
      final DateTime when = DateTime.utc(2026, 8, 29);
      expect(parseChatDate(when), when);
    });

    test('reads epoch milliseconds', () {
      final DateTime when = DateTime.utc(2026, 8, 29);

      // Compared as instants: fromMillisecondsSinceEpoch returns a local-time
      // DateTime, and Dart's == also compares the isUtc flag.
      expect(
        parseChatDate(when.millisecondsSinceEpoch).toUtc(),
        when,
      );
    });

    test('reads epoch seconds, distinguishing them from milliseconds', () {
      final DateTime when = DateTime.utc(2026, 8, 29);
      final int seconds = when.millisecondsSinceEpoch ~/ 1000;

      // The threshold in parseChatDate is what tells a seconds value from a
      // milliseconds one; getting it wrong dates every message to 1970.
      expect(parseChatDate(seconds).toUtc(), when);
    });

    test('falls back to now rather than 1970 for a pending serverTimestamp',
        () {
      // A serverTimestamp reads back null on the writing client for one frame;
      // sending that message to the epoch would jump it to the top of the list.
      final DateTime before = DateTime.now();
      final DateTime parsed = parseChatDate(null);

      expect(parsed.isBefore(before.subtract(const Duration(seconds: 5))),
          isFalse);
    });

    test('falls back to now for an unparseable string', () {
      final DateTime before =
          DateTime.now().subtract(const Duration(seconds: 5));

      expect(parseChatDate('not a date').isAfter(before), isTrue);
    });
  });
}
