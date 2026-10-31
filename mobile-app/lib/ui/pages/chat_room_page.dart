// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:image_picker/image_picker.dart';

import '../../data/api/saved_remote.dart' show isApiId;
import '../../data/models/chat_message_model.dart';
import '../../data/models/content_report_model.dart';
import '../../logic/chat_cubit/chat_cubit.dart';
import '../../logic/chat_cubit/chat_states.dart';
import '../../styles/app_theme.dart';
import '../../styles/motion.dart';
import '../../styles/my_style.dart';
import '../widgets/empty_state.dart';
import '../widgets/home/animations.dart';
import '../widgets/home/remote_image.dart';
import '../widgets/moderation/moderation_menu.dart';
import '../widgets/request/site_photos.dart';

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

  /// The other party: their phone on a Firebase build, their account on an
  /// API build, where a conversation names its parties by account (J1, J3).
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

  /// Watches the room for messages the other party sends WHILE it is open.
  ///
  /// [ChatCubit.markRead] used to run only from `initState`, so anything that
  /// arrived after entry kept incrementing this reader's unread counter on the
  /// thread doc — the user read three messages live, walked back, and found
  /// the conversation bold with a "3" badge for exactly those messages.
  StreamSubscription<ChatStates>? _roomSub;

  /// Last incoming message already covered by a [ChatCubit.markRead] call, so
  /// re-emits of the same window don't fire a write per rebuild.
  String? _lastMarkedMessageId;

  /// This room's hold on the cubit's one live window ([ChatCubit.watchRoom]).
  /// A room opened over this one — a chat push tapped here — takes the window.
  late int _attachment;

  @override
  void initState() {
    super.initState();
    _cubit = BlocProvider.of<ChatCubit>(context);
    _attachment = _cubit.watchRoom(widget.chatId, myPhone: widget.myPhone);
    _cubit.markRead(chatId: widget.chatId, myPhone: widget.myPhone);
    _roomSub = _cubit.stream.listen(_markIncomingRead);
    _scroll.addListener(_onScroll);
    _composer.addListener(_onComposerChanged);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    // On top again, after a room opened over this one was left: that room took
    // the window, so this one watches its own conversation again — one fresh
    // window. A menu, a dialog or a photo closed over the room took nothing,
    // and nothing is read for it.
    if (ModalRoute.isCurrentOf(context) == true && !_cubit.attached(_attachment)) {
      _attachment = _cubit.watchRoom(widget.chatId, myPhone: widget.myPhone);
    }
  }

  void _markIncomingRead(ChatStates state) {
    // Only while this room holds the window: under another room the states are
    // that room's conversation, and a room over its own conversation marks it.
    if (!_cubit.attached(_attachment)) return;
    if (state is! ChatRoomState || state.messages.isEmpty) return;
    final ChatMessageModel last = state.messages.last;
    if (last.isMine(widget.myPhone)) return;
    if (last.id == _lastMarkedMessageId) return;
    _lastMarkedMessageId = last.id;
    _cubit.markRead(chatId: widget.chatId, myPhone: widget.myPhone);
  }

  void _onComposerChanged() {
    final bool can = _composer.text.trim().isNotEmpty;
    if (can == _canSend) return;
    setState(() => _canSend = can);
  }

  @override
  void dispose() {
    _roomSub?.cancel();
    _scroll
      ..removeListener(_onScroll)
      ..dispose();
    _composer
      ..removeListener(_onComposerChanged)
      ..dispose();
    // Detach the live listener — leaving it attached keeps billing reads, or
    // holds J7's connection open on an API build. Only if this room still
    // holds it: the room beneath, uncovered, has already watched again. The
    // kept chats tab learns of this conversation either way, by its own id.
    _cubit.leaveRoom(_attachment, chatId: widget.chatId, otherParty: widget.otherPhone);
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
      // Put the text back so a failed send does not lose what they typed —
      // unless they typed something NEW during the (possibly long, offline)
      // await, which restoring the old text would silently destroy. Why it
      // failed is the cubit's to say ([_say]).
      if (_composer.text.trim().isEmpty) _composer.text = text;
    }
  }

  /// Camera or gallery, then upload-and-send. The construction site is the
  /// whole reason photos are here — "شوف هذا الشرخ" is a camera sentence, so
  /// the camera gets equal billing with the gallery.
  Future<void> _sendPhoto() async {
    final ImageSource? source = await showModalBottomSheet<ImageSource>(
      context: context,
      backgroundColor: Colors.white,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(18.r)),
      ),
      builder: (BuildContext sheet) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            SizedBox(height: 8.h),
            ListTile(
              leading: Icon(Icons.photo_camera_outlined,
                  color: AppTheme.accent, size: 22.r),
              title: Text('التقط صورة', style: MyStyles.textsmall),
              onTap: () => Navigator.of(sheet).pop(ImageSource.camera),
            ),
            ListTile(
              leading: Icon(Icons.photo_library_outlined,
                  color: AppTheme.accent, size: 22.r),
              title: Text('اختر من المعرض', style: MyStyles.textsmall),
              onTap: () => Navigator.of(sheet).pop(ImageSource.gallery),
            ),
            SizedBox(height: 8.h),
          ],
        ),
      ),
    );
    if (source == null || !mounted) return;

    XFile? picked;
    try {
      picked = await ImagePicker().pickImage(source: source);
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(source == ImageSource.camera
              ? 'تعذر فتح الكاميرا'
              : 'تعذر فتح معرض الصور'),
        ),
      );
      return;
    }
    if (picked == null || !mounted) return;

    // Why it failed, if it does, is the cubit's to say ([_say]).
    await _cubit.sendImage(
      chatId: widget.chatId,
      senderPhone: widget.myPhone,
      recipientPhone: widget.otherPhone,
      file: File(picked.path),
    );
  }

  /// What one action in this room failed with — a send, a photo, an older
  /// page, the content filter's reason — said once, as it happens. The cubit
  /// records it in the room's state ([ChatRoomState.error]); nothing else
  /// draws it.
  void _say(BuildContext context, ChatStates state) {
    final String? error = (state as ChatRoomState).error;
    if (error == null) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(error)));
  }

  /// Whether [ChatRoomPage.otherPhone] names an account (an API build) rather
  /// than a phone.
  bool get _otherIsAccount => isApiId(widget.otherPhone);

  /// Whether [state] is this conversation's. A room under another room hears
  /// that room's states (ChatRoomState.chatId) and draws none of them.
  bool _isMine(ChatStates state) =>
      state is ChatRoomState && state.chatId == widget.chatId;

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
            // An API build reports and blocks by account, which is what
            // [otherPhone] holds there; a Firebase build, by the phone.
            authorPhone: _otherIsAccount ? '' : widget.otherPhone,
            authorId: _otherIsAccount ? widget.otherPhone : '',
            authorName: widget.otherName,
            kind: ReportedContentKind.chatMessage,
            contentId: widget.chatId,
            // One-to-one chat is the surface Apple probes hardest on 1.2, and
            // the moderator needs the thread id to read what was actually sent.
            // The site's sentence; no phone — the report names both parties
            // already, and a summary is kept as it was written.
            contentSummary: 'محادثة مع ${widget.otherName}',
            onBlocked: () => Navigator.of(context).maybePop(),
          ),
        ],
      ),
      body: BlocListener<ChatCubit, ChatStates>(
        listenWhen: (_, s) => _isMine(s) && (s as ChatRoomState).error != null,
        listener: _say,
        child: Column(
          children: [
            Expanded(
              child: BlocBuilder<ChatCubit, ChatStates>(
                buildWhen: (_, s) => _isMine(s),
                builder: (context, state) {
                  if (state is! ChatRoomState) {
                    return const SizedBox.shrink();
                  }
                  if (state.loading && state.messages.isEmpty) {
                    return const _MessageSkeleton();
                  }
                  // A conversation closed to the user, with nothing in it:
                  // why, where the invitation to write would be.
                  if (_closedEmpty(state)) {
                    return AppEmptyState(
                      icon: Icons.block,
                      title: state.notice!,
                      tone: EmptyStateTone.error,
                    );
                  }
                  // Not when a photo is on its way up — the first message in a
                  // thread can be an image, and "ابدأ المحادثة" over an upload
                  // already in progress reads as the upload having been lost.
                  if (state.messages.isEmpty && !state.uploadingImage) {
                    return _empty();
                  }
                  return _messageList(state);
                },
              ),
            ),
            // What the live window says, for as long as it holds — an outage,
            // or why the conversation ended — and the composer while the
            // conversation is open.
            BlocBuilder<ChatCubit, ChatStates>(
              buildWhen: (_, s) => _isMine(s),
              builder: (BuildContext context, ChatStates state) {
                final ChatRoomState? room =
                    _isMine(state) ? state as ChatRoomState : null;
                final String? notice = room?.notice;
                final bool ended = room?.ended ?? false;
                return Column(
                  mainAxisSize: MainAxisSize.min,
                  children: <Widget>[
                    if (notice != null && !_closedEmpty(room!))
                      _RoomNotice(text: notice, last: ended),
                    if (!ended) _composerBar(),
                  ],
                );
              },
            ),
          ],
        ),
      ),
    );
  }

  /// Ended with no message to show: the body says why, and nothing else does.
  bool _closedEmpty(ChatRoomState state) =>
      state.ended && state.notice != null && state.messages.isEmpty && !state.uploadingImage;

  Widget _empty() => const AppEmptyState(
        icon: Icons.forum_outlined,
        title: 'ابدأ المحادثة برسالة',
        message: 'اكتب رسالتك في الأسفل — سيصل إشعار للطرف الآخر فوراً.',
      );

  Widget _messageList(ChatRoomState state) {
    // Reversed so new messages appear at the bottom without manual scrolling.
    final List<ChatMessageModel> ordered = state.messages.reversed.toList();

    // In a reversed list index 0 is the NEWEST end — where an in-flight photo
    // belongs, exactly where its bubble will land when the upload finishes.
    final int pending = state.uploadingImage ? 1 : 0;

    return ListView.builder(
      controller: _scroll,
      reverse: true,
      padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 12.h),
      itemCount: ordered.length + pending + (state.loadingOlder ? 1 : 0),
      itemBuilder: (context, index) {
        if (pending == 1 && index == 0) return const _UploadingImageBubble();
        index -= pending;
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
        // A photo fills its bubble to the edges; the wide text padding around
        // one read as a picture in a frame.
        padding: message.hasImage
            ? EdgeInsets.all(5.r)
            : EdgeInsets.symmetric(horizontal: 14.w, vertical: 10.h),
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
            if (message.hasImage) ...<Widget>[
              GestureDetector(
                // The same pinch-zoom viewer the rest of the app opens photos
                // in — a crack is examined here exactly like on a request.
                onTap: () => SitePhotoViewer.open(
                  context,
                  urls: <String>[message.imageUrl],
                ),
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(10.r),
                  child: RemoteImage(
                    url: message.imageUrl,
                    width: 210.w,
                    height: 210.w,
                    backgroundColor:
                        mine ? Colors.black12 : AppTheme.tint,
                  ),
                ),
              ),
              SizedBox(height: 2.h),
            ],
            // ...but text direction follows the content, so an English
            // message still reads correctly inside an Arabic screen.
            if (message.text.isNotEmpty)
              Padding(
                // Restores the text inset a photo bubble's tight padding took.
                padding: message.hasImage
                    ? EdgeInsetsDirectional.only(start: 6.w, end: 6.w)
                    : EdgeInsets.zero,
                child: Text(
                  message.text,
                  textDirection: _directionOf(message.text),
                  style: MyStyles.textsmall.copyWith(
                    color: mine ? Colors.white : Colors.black87,
                  ),
                ),
              ),
            SizedBox(height: 2.h),
            Padding(
              padding: message.hasImage
                  ? EdgeInsetsDirectional.only(start: 6.w, bottom: 2.h)
                  : EdgeInsets.zero,
              child: Text(
                _time(message.sentAt),
                style: TextStyle(
                  fontSize: 9.r,
                  color: mine ? Colors.white70 : Colors.black45,
                ),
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
            // Dimmed, not spinning, while an upload runs — the progress lives
            // in the placeholder bubble, where the photo will appear. None
            // where the store takes words only ([ChatCubit.takesPhotos]).
            if (_cubit.takesPhotos)
              BlocBuilder<ChatCubit, ChatStates>(
                buildWhen: (_, s) => _isMine(s),
                builder: (BuildContext context, ChatStates state) {
                  final bool busy =
                      state is ChatRoomState && state.uploadingImage;
                  return IconButton(
                    onPressed: busy ? null : _sendPhoto,
                    icon: Icon(
                      Icons.add_a_photo_outlined,
                      size: 22.r,
                      color: busy ? Colors.black26 : AppTheme.accent,
                    ),
                    tooltip: 'إرسال صورة',
                  );
                },
              ),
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

/// What the room's live window says: an outage, until messages come again, or
/// why the conversation ended — the site's room draws it in the same place.
class _RoomNotice extends StatelessWidget {
  const _RoomNotice({required this.text, required this.last});

  final String text;

  /// Nothing below it — the conversation ended and the composer is gone — so it
  /// keeps clear of the system's bottom inset itself.
  final bool last;

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      top: false,
      bottom: last,
      child: Container(
        width: double.infinity,
        margin: EdgeInsets.fromLTRB(12.w, 4.h, 12.w, last ? 12.h : 4.h),
        padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 10.h),
        decoration: BoxDecoration(
          color: Colors.red.shade50,
          border: Border.all(color: Colors.red.shade200),
          borderRadius: BorderRadius.circular(12.r),
        ),
        child: Text(
          text,
          style: TextStyle(fontSize: 13.r, color: Colors.red.shade700),
        ),
      ),
    );
  }
}

/// The sender's own photo while it compresses and uploads.
///
/// Sits at the newest end of the list, sized and aligned like the bubble the
/// finished message will render as, so the photo appears to develop in place
/// rather than pop in from nowhere.
class _UploadingImageBubble extends StatelessWidget {
  const _UploadingImageBubble();

  @override
  Widget build(BuildContext context) {
    return Align(
      alignment: AlignmentDirectional.centerEnd,
      child: Container(
        width: 210.w + 10.r,
        height: 210.w + 10.r,
        margin: EdgeInsets.symmetric(vertical: 4.h),
        decoration: BoxDecoration(
          color: MyStyles.c2.withValues(alpha: 0.35),
          borderRadius: BorderRadiusDirectional.only(
            topStart: Radius.circular(14.r),
            topEnd: Radius.circular(14.r),
            bottomStart: Radius.circular(14.r),
            bottomEnd: Radius.circular(2.r),
          ),
        ),
        alignment: Alignment.center,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            SizedBox(
              width: 22.r,
              height: 22.r,
              child: const CircularProgressIndicator(
                strokeWidth: 2,
                color: Colors.white,
              ),
            ),
            SizedBox(height: 10.h),
            Text(
              'جارٍ إرسال الصورة…',
              style: TextStyle(fontSize: 11.r, color: Colors.white),
            ),
          ],
        ),
      ),
    );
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
