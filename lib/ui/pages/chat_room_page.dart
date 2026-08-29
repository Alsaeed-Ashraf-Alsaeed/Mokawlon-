import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/models/chat_message_model.dart';
import '../../data/models/content_report_model.dart';
import '../../logic/chat_cubit/chat_cubit.dart';
import '../../logic/chat_cubit/chat_states.dart';
import '../../styles/app_theme.dart';
import '../../styles/motion.dart';
import '../../styles/my_style.dart';
import '../widgets/empty_state.dart';
import '../widgets/home/animations.dart';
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

  /// Whether the composer holds anything worth sending. Tracked so the send
  /// button can show that it is live, instead of looking identical whether or
  /// not tapping it will do something.
  bool _canSend = false;

  @override
  void initState() {
    super.initState();
    _cubit = BlocProvider.of<ChatCubit>(context);
    _cubit.watchRoom(widget.chatId);
    _cubit.markRead(chatId: widget.chatId, myPhone: widget.myPhone);
    _scroll.addListener(_onScroll);
    _composer.addListener(_onComposerChanged);
  }

  void _onComposerChanged() {
    final bool can = _composer.text.trim().isNotEmpty;
    if (can == _canSend) return;
    setState(() => _canSend = can);
  }

  @override
  void dispose() {
    _scroll
      ..removeListener(_onScroll)
      ..dispose();
    _composer
      ..removeListener(_onComposerChanged)
      ..dispose();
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
      // White chrome like the rest of the app, and the other party's avatar
      // beside their name — a conversation screen whose header is just a
      // string could be with anybody.
      appBar: AppBar(
        backgroundColor: AppTheme.surface,
        surfaceTintColor: AppTheme.surface,
        elevation: 0,
        foregroundColor: AppTheme.textPrimary,
        titleSpacing: 0,
        title: Row(
          children: <Widget>[
            // An initial, not a photo: this screen is handed a name and two
            // phone numbers, never an image URL, so a RemoteAvatar here would
            // render the same generic placeholder for every conversation.
            _InitialAvatar(name: widget.otherName),
            SizedBox(width: 10.w),
            Expanded(
              child: Text(
                widget.otherName,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 16.r,
                  fontWeight: FontWeight.bold,
                  color: AppTheme.textPrimary,
                ),
              ),
            ),
          ],
        ),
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
                  return const _MessageSkeleton();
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

  Widget _empty() => const AppEmptyState(
        icon: Icons.forum_outlined,
        title: 'ابدأ المحادثة برسالة',
        message: 'اكتب رسالتك في الأسفل — سيصل إشعار للطرف الآخر فوراً.',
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
          // An incoming bubble was pure white on a pure white page, with no
          // border and no shadow — invisible except for the text inside it.
          color: mine ? MyStyles.c2 : const Color(0xFFF1F3F2),
          border: mine
              ? null
              : Border.all(color: Colors.black.withValues(alpha: 0.05)),
          // Directional, not physical: the *side* a bubble sits on is chosen
          // with `AlignmentDirectional` above, so the clipped corner that
          // points back at its sender has to follow the same axis. Naming
          // bottomLeft/bottomRight put the tail on the wrong corner as soon as
          // the app started resolving RTL — under which the sender's own
          // bubbles move to the left. See the `locale:` note in `main.dart`.
          borderRadius: BorderRadiusDirectional.only(
            topStart: Radius.circular(14.r),
            topEnd: Radius.circular(14.r),
            bottomStart: Radius.circular(mine ? 14.r : 2.r),
            bottomEnd: Radius.circular(mine ? 2.r : 14.r),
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
                  fillColor: MyStyles.c1.withValues(alpha: 0.4),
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
            // Dims and shrinks slightly while there is nothing to send.
            AnimatedScale(
              scale: _canSend ? 1 : 0.9,
              duration: AppMotion.fast,
              curve: AppMotion.enter,
              child: AnimatedOpacity(
                opacity: _canSend ? 1 : 0.45,
                duration: AppMotion.fast,
                child: CircleAvatar(
                  radius: 20.r,
                  backgroundColor: MyStyles.c2,
                  child: IconButton(
                    icon: Icon(Icons.send, size: 18.r, color: Colors.white),
                    onPressed: _canSend ? _send : null,
                  ),
                ),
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

/// Placeholder bubbles while the first page of a conversation loads.
///
/// Alternating sides and widths so it reads as a conversation arriving rather
/// than as a list of identical grey bars.
class _MessageSkeleton extends StatelessWidget {
  const _MessageSkeleton();

  static const List<bool> _sides = <bool>[false, true, false, false, true];
  static const List<double> _widths = <double>[0.55, 0.4, 0.7, 0.35, 0.6];

  @override
  Widget build(BuildContext context) {
    final double maxWidth = MediaQuery.sizeOf(context).width;

    return ShimmerScope(
      child: ListView.builder(
        reverse: true,
        physics: const NeverScrollableScrollPhysics(),
        padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 12.h),
        itemCount: _sides.length,
        itemBuilder: (BuildContext context, int index) => Align(
          alignment: _sides[index]
              ? AlignmentDirectional.centerEnd
              : AlignmentDirectional.centerStart,
          child: Padding(
            padding: EdgeInsets.symmetric(vertical: 5.h),
            child: SkeletonBox(
              width: maxWidth * _widths[index],
              height: 40.h,
              radius: 14.r,
            ),
          ),
        ),
      ),
    );
  }
}

/// A circle carrying the first letter of the other party's name.
class _InitialAvatar extends StatelessWidget {
  const _InitialAvatar({required this.name});

  final String name;

  /// First non-space character, or a person glyph when the name is empty or is
  /// really just a phone number.
  String? get _initial {
    final String trimmed = name.trim();
    if (trimmed.isEmpty) return null;
    final String first = trimmed.characters.first;
    return RegExp(r'[0-9+]').hasMatch(first) ? null : first;
  }

  @override
  Widget build(BuildContext context) {
    final String? initial = _initial;

    return Container(
      width: 34.r,
      height: 34.r,
      decoration: BoxDecoration(color: AppTheme.tint, shape: BoxShape.circle),
      alignment: Alignment.center,
      child: initial == null
          ? Icon(Icons.person, size: 19.r, color: AppTheme.accent)
          : Text(
              initial,
              style: TextStyle(
                fontSize: 15.r,
                fontWeight: FontWeight.bold,
                color: AppTheme.accent,
              ),
            ),
    );
  }
}
