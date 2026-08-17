import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/models/chat_message_model.dart';
import '../../data/models/content_report_model.dart';
import '../../logic/chat_cubit/chat_cubit.dart';
import '../../logic/chat_cubit/chat_states.dart';
import '../../styles/my_style.dart';
import '../widgets/moderation/moderation_menu.dart';

/// One conversation. Newest at the bottom, older loaded by scrolling up.
class ChatRoomPage extends StatefulWidget {
  const ChatRoomPage({
    Key? key,
    required this.chatId,
    required this.myPhone,
    required this.otherPhone,
    required this.otherName,
  }) : super(key: key);

  final String chatId;
  final String myPhone;
  final String otherPhone;
  final String otherName;

  @override
  State<ChatRoomPage> createState() => _ChatRoomPageState();
}

class _ChatRoomPageState extends State<ChatRoomPage> {
  final TextEditingController _composer = TextEditingController();
  final ScrollController _scroll = ScrollController();
  late final ChatCubit _cubit;

  @override
  void initState() {
    super.initState();
    _cubit = BlocProvider.of<ChatCubit>(context);
    _cubit.watchRoom(widget.chatId);
    _cubit.markRead(chatId: widget.chatId, myPhone: widget.myPhone);
    _scroll.addListener(_onScroll);
  }

  @override
  void dispose() {
    _scroll
      ..removeListener(_onScroll)
      ..dispose();
    _composer.dispose();
    // Detach the live listener — leaving it attached keeps billing reads.
    _cubit.leaveRoom();
    super.dispose();
  }

  void _onScroll() {
    // The list is reversed, so "max extent" is the OLDEST end.
    if (!_scroll.hasClients) return;
    if (_scroll.position.pixels >= _scroll.position.maxScrollExtent - 200) {
      _cubit.loadOlder();
    }
  }

  Future<void> _send() async {
    final String text = _composer.text.trim();
    if (text.isEmpty) return;
    _composer.clear();

    final bool ok = await _cubit.send(
      chatId: widget.chatId,
      senderPhone: widget.myPhone,
      recipientPhone: widget.otherPhone,
      text: text,
    );

    if (!mounted) return;
    if (!ok) {
      // Put the text back so a failed send does not lose what they typed.
      _composer.text = text;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('تعذر إرسال الرسالة، حاول مرة أخرى')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.white,
      appBar: AppBar(
        backgroundColor: MyStyles.c2,
        foregroundColor: Colors.white,
        title: Text(widget.otherName, style: MyStyles.textsmall),
        actions: <Widget>[
          ModerationMenu(
            authorPhone: widget.otherPhone,
            authorName: widget.otherName,
            kind: ReportedContentKind.chatMessage,
            contentId: widget.chatId,
            // One-to-one chat is the surface Apple probes hardest on 1.2, and
            // the moderator needs the thread id to read what was actually sent.
            contentSummary: 'محادثة بين ${widget.myPhone} و ${widget.otherPhone}',
            onBlocked: () => Navigator.of(context).maybePop(),
          ),
        ],
      ),
      body: Column(
        children: [
          Expanded(
            child: BlocBuilder<ChatCubit, ChatStates>(
              buildWhen: (_, s) => s is ChatRoomState,
              builder: (context, state) {
                if (state is! ChatRoomState) {
                  return const SizedBox.shrink();
                }
                if (state.loading && state.messages.isEmpty) {
                  return Center(
                    child: CircularProgressIndicator(color: MyStyles.c2),
                  );
                }
                if (state.messages.isEmpty) {
                  return _empty();
                }
                return _messageList(state);
              },
            ),
          ),
          _composerBar(),
        ],
      ),
    );
  }

  Widget _empty() => Center(
        child: Padding(
          padding: EdgeInsets.all(24.r),
          child: Text(
            'ابدأ المحادثة برسالة',
            style: MyStyles.textsmall.copyWith(color: Colors.black54),
          ),
        ),
      );

  Widget _messageList(ChatRoomState state) {
    // Reversed so new messages appear at the bottom without manual scrolling.
    final List<ChatMessageModel> ordered = state.messages.reversed.toList();

    return ListView.builder(
      controller: _scroll,
      reverse: true,
      padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 12.h),
      itemCount: ordered.length + (state.loadingOlder ? 1 : 0),
      itemBuilder: (context, index) {
        if (index >= ordered.length) {
          return Padding(
            padding: EdgeInsets.all(12.r),
            child: Center(
              child: SizedBox(
                width: 20.r,
                height: 20.r,
                child: CircularProgressIndicator(
                    strokeWidth: 2, color: MyStyles.c2),
              ),
            ),
          );
        }
        return _bubble(ordered[index]);
      },
    );
  }

  Widget _bubble(ChatMessageModel message) {
    final bool mine = message.isMine(widget.myPhone);

    return Align(
      // Side follows who sent it...
      alignment: mine
          ? AlignmentDirectional.centerEnd
          : AlignmentDirectional.centerStart,
      child: Container(
        constraints: BoxConstraints(maxWidth: 280.w),
        margin: EdgeInsets.symmetric(vertical: 4.h),
        padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 10.h),
        decoration: BoxDecoration(
          color: mine ? MyStyles.c2 : Colors.white,
          borderRadius: BorderRadius.only(
            topLeft: Radius.circular(14.r),
            topRight: Radius.circular(14.r),
            bottomLeft: Radius.circular(mine ? 14.r : 2.r),
            bottomRight: Radius.circular(mine ? 2.r : 14.r),
          ),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            // ...but text direction follows the content, so an English
            // message still reads correctly inside an Arabic screen.
            Text(
              message.text,
              textDirection: _directionOf(message.text),
              style: MyStyles.textsmall.copyWith(
                color: mine ? Colors.white : Colors.black87,
              ),
            ),
            SizedBox(height: 2.h),
            Text(
              _time(message.sentAt),
              style: TextStyle(
                fontSize: 9.r,
                color: mine ? Colors.white70 : Colors.black45,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _composerBar() {
    return Container(
      color: Colors.white,
      padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 8.h),
      child: SafeArea(
        top: false,
        child: Row(
          children: [
            Expanded(
              child: TextField(
                controller: _composer,
                minLines: 1,
                maxLines: 4,
                textInputAction: TextInputAction.send,
                onSubmitted: (_) => _send(),
                decoration: InputDecoration(
                  hintText: 'اكتب رسالتك',
                  hintStyle: MyStyles.textsmall.copyWith(color: Colors.black38),
                  filled: true,
                  fillColor: MyStyles.c1.withOpacity(0.4),
                  contentPadding:
                      EdgeInsets.symmetric(horizontal: 14.w, vertical: 10.h),
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(20.r),
                    borderSide: BorderSide.none,
                  ),
                ),
              ),
            ),
            SizedBox(width: 6.w),
            CircleAvatar(
              radius: 20.r,
              backgroundColor: MyStyles.c2,
              child: IconButton(
                icon: Icon(Icons.send, size: 18.r, color: Colors.white),
                onPressed: _send,
              ),
            ),
          ],
        ),
      ),
    );
  }

  /// First strong character decides direction.
  TextDirection _directionOf(String text) {
    for (final int rune in text.runes) {
      if (rune >= 0x0600 && rune <= 0x06FF) return TextDirection.rtl;
      if ((rune >= 0x41 && rune <= 0x5A) || (rune >= 0x61 && rune <= 0x7A)) {
        return TextDirection.ltr;
      }
    }
    return TextDirection.rtl;
  }

  String _time(DateTime at) {
    final String h = at.hour.toString().padLeft(2, '0');
    final String m = at.minute.toString().padLeft(2, '0');
    return '$h:$m';
  }
}
