// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Owner, 8 Nov, item 2 of the full walk: a picked chat image must sit in the message box until the
// user taps send, like text. Before this, picking it uploaded and sent it at once. Now: picked, it
// waits with its own «إزالة الصورة»; nothing goes up until «إرسال», which sends the photograph and
// the words as one message; a failed send puts both back. And the box stops at the server's 4000
// characters, as the site's does (main2's sweep, rule 1).
import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image_picker/image_picker.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/models/chat_message_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/ui/pages/chat_room_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053', _other = '+966552160050';
const String _chat = '966552160050_966552160053';

class _Room implements ChatStore {
  final List<String> said = <String>[];
  bool refuse = false;

  @override
  Stream<List<ChatMessageModel>> watchRecentMessages(String chatId, {required String myPhone}) =>
      StreamController<List<ChatMessageModel>>().stream;

  @override
  Future<void> markRead({required String chatId, required String myPhone}) async {}

  @override
  Future<void> sendMessage(
      {required String chatId,
      required String senderPhone,
      required String recipientPhone,
      required String text,
      String uploadId = ''}) async {
    if (refuse) throw const SocketException('offline');
    said.add('send "$text" photo "$uploadId"');
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Finder _tip(String tooltip) => find.byTooltip(tooltip);
final Finder _preview = find.byKey(const ValueKey<String>('chat-pending-photo'));

IconButton _sendButton(WidgetTester tester) => tester.widget<IconButton>(find.ancestor(of: _tip('إرسال'), matching: find.byType(IconButton)).first);

void main() {
  late File picture;
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    picture = File('${Directory.systemTemp.createTempSync('chat-photo').path}/p.jpg')..writeAsBytesSync(<int>[0xFF, 0xD8, 0xFF]);
  });

  Future<(_Room, List<String>)> pump(WidgetTester tester) async {
    final _Room room = _Room();
    final List<String> uploads = <String>[];
    final ChatCubit chat = ChatCubit(store: room, uploadPhoto: (File f) async {
      uploads.add(f.path);
      return 'up-${uploads.length}';
    });
    addTearDown(chat.close);
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => BlocProvider<ChatCubit>.value(
        value: chat,
        child: MaterialApp(
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: ChatRoomPage(
              chatId: _chat,
              myPhone: _me,
              otherPhone: _other,
              otherName: 'الطرف الآخر',
              pickPhoto: () async => XFile(picture.path),
            ),
          ),
        ),
      ),
    ));
    await tester.pump();
    return (room, uploads);
  }

  testWidgets('A PICKED PHOTO WAITS: nothing goes up until «إرسال», which sends it with the words as one message',
      (WidgetTester tester) async {
    final (_Room room, List<String> uploads) = await pump(tester);
    expect(_sendButton(tester).onPressed, isNull, reason: 'an empty box sends nothing');

    await tester.tap(_tip('إرفاق صورة'));
    await tester.pump();
    expect(_preview, findsOneWidget, reason: 'the photograph sits in the box');
    expect(uploads, isEmpty, reason: 'picking must not upload');
    expect(room.said, isEmpty, reason: 'picking must not send');
    expect(_sendButton(tester).onPressed, isNotNull, reason: 'a photograph alone is worth sending');

    await tester.enterText(find.byType(TextField), '  صورة الواجهة  ');
    await tester.pump();
    expect(room.said, isEmpty);

    await tester.tap(_tip('إرسال'));
    await tester.pump();
    await tester.pump();
    expect(uploads, <String>[picture.path]);
    expect(room.said, <String>['send "صورة الواجهة" photo "up-1"'], reason: 'one message, the words and the photograph');
    expect(_preview, findsNothing, reason: 'sent, the box is empty again');
    expect(tester.widget<TextField>(find.byType(TextField)).controller!.text, isEmpty);
  });

  testWidgets('«إزالة الصورة» takes it out of the box, and nothing is sent', (WidgetTester tester) async {
    final (_Room room, List<String> uploads) = await pump(tester);
    await tester.tap(_tip('إرفاق صورة'));
    await tester.pump();
    expect(_preview, findsOneWidget);

    await tester.tap(_tip('إزالة الصورة'));
    await tester.pump();
    expect(_preview, findsNothing);
    expect(_sendButton(tester).onPressed, isNull, reason: 'nothing left to send');
    expect(uploads, isEmpty);
    expect(room.said, isEmpty);
  });

  testWidgets('A FAILED SEND puts the photograph and the words back in the box', (WidgetTester tester) async {
    final (_Room room, List<String> uploads) = await pump(tester);
    room.refuse = true;
    await tester.tap(_tip('إرفاق صورة'));
    await tester.pump();
    await tester.enterText(find.byType(TextField), 'المقاس');
    await tester.tap(_tip('إرسال'));
    await tester.pump();
    await tester.pump();
    expect(room.said, isEmpty);
    expect(_preview, findsOneWidget, reason: 'the photograph is not lost');
    expect(tester.widget<TextField>(find.byType(TextField)).controller!.text, 'المقاس');
    expect(_sendButton(tester).onPressed, isNotNull, reason: 'and can be sent again');
    expect(uploads, hasLength(1));
  });

  testWidgets('the box stops at the server\'s 4000 characters', (WidgetTester tester) async {
    await pump(tester);
    final TextField field = tester.widget<TextField>(find.byType(TextField));
    expect(field.maxLength, 4000);
    expect(kMaxChatMessageChars, 4000);
    await tester.enterText(find.byType(TextField), 'أ' * 4100);
    await tester.pump();
    expect(field.controller!.text.length, 4000);
  });
}
