import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/models/chat_thread_model.dart';
import '../../logic/chat_cubit/chat_cubit.dart';
import '../../logic/chat_cubit/chat_states.dart';
import '../../styles/my_style.dart';
import 'chat_room_page.dart';

/// Conversation list. One query, paginated — the thread carries its own last
/// message so no per-row read is needed.
class ChatsPage extends StatefulWidget {
  const ChatsPage({
    Key? key,
    required this.myPhone,
    this.asTab = false,
  }) : super(key: key);

  final String myPhone;

  /// Embedded in the bottom-nav shell rather than pushed.
  final bool asTab;

  @override
  State<ChatsPage> createState() => _ChatsPageState();
}

class _ChatsPageState extends State<ChatsPage> {
  final ScrollController _scroll = ScrollController();
  late final ChatCubit _cubit;

  @override
  void initState() {
    super.initState();
    _cubit = BlocProvider.of<ChatCubit>(context);
    _cubit.loadThreads(widget.myPhone, reset: true);
    _scroll.addListener(_onScroll);
  }

  @override
  void dispose() {
    _scroll
      ..removeListener(_onScroll)
      ..dispose();
    super.dispose();
  }

  void _onScroll() {
    if (!_scroll.hasClients) return;
    // Roughly one viewport from the end — page size is 20, so triggering
    // earlier would just buy pages nobody scrolls to.
    if (_scroll.position.pixels >=
        _scroll.position.maxScrollExtent - _scroll.position.viewportDimension) {
      _cubit.loadThreads(widget.myPhone);
    }
  }

  Future<void> _open(ChatThreadModel thread) async {
    final String other = thread.otherParticipant(widget.myPhone);
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => BlocProvider<ChatCubit>.value(
          value: _cubit,
          child: ChatRoomPage(
            chatId: thread.id,
            myPhone: widget.myPhone,
            otherPhone: other,
            otherName: thread.otherName(widget.myPhone),
          ),
        ),
      ),
    );
    if (!mounted) return;
    // Unread counts and previews change while inside a room.
    await _cubit.loadThreads(widget.myPhone, reset: true);
  }

  @override
  Widget build(BuildContext context) {
    final Widget body = BlocBuilder<ChatCubit, ChatStates>(
      buildWhen: (_, s) => s is ChatThreadsState,
      builder: (context, state) {
        if (state is! ChatThreadsState) {
          return Center(child: CircularProgressIndicator(color: MyStyles.c2));
        }
        if (state.loading && state.threads.isEmpty) {
          return Center(child: CircularProgressIndicator(color: MyStyles.c2));
        }
        if (state.hasError && state.threads.isEmpty) {
          return _errorView(state.error!);
        }
        if (state.isEmpty) return _emptyView();
        return _list(state);
      },
    );

    if (widget.asTab) {
      return Container(color: MyStyles.c1, child: body);
    }
    return Scaffold(
      backgroundColor: Colors.white,
      appBar: AppBar(
        backgroundColor: MyStyles.c2,
        foregroundColor: Colors.white,
        title: Text('المحادثات', style: MyStyles.textsmall),
      ),
      body: body,
    );
  }

  Widget _list(ChatThreadsState state) {
    return RefreshIndicator(
      color: MyStyles.c2,
      onRefresh: () => _cubit.loadThreads(widget.myPhone, reset: true),
      child: ListView.builder(
        controller: _scroll,
        padding: EdgeInsets.symmetric(vertical: 8.h),
        itemCount: state.threads.length + 1,
        itemBuilder: (context, index) {
          if (index == state.threads.length) return _footer(state);
          return _tile(state.threads[index]);
        },
      ),
    );
  }

  /// Distinguishes "loading more", "failed" and "that's everything" — the rest
  /// of this app used to render all three as the same blank space.
  Widget _footer(ChatThreadsState state) {
    if (state.loadingMore) {
      return Padding(
        padding: EdgeInsets.all(16.r),
        child: Center(
          child: SizedBox(
            width: 20.r,
            height: 20.r,
            child:
                CircularProgressIndicator(strokeWidth: 2, color: MyStyles.c2),
          ),
        ),
      );
    }
    if (state.hasError) {
      return Padding(
        padding: EdgeInsets.all(16.r),
        child: Column(
          children: [
            Text(state.error!,
                style: MyStyles.textsmall.copyWith(color: Colors.red[700])),
            TextButton(
              onPressed: () => _cubit.loadThreads(widget.myPhone),
              child: Text('إعادة المحاولة',
                  style: MyStyles.textsmall.copyWith(color: MyStyles.c2)),
            ),
          ],
        ),
      );
    }
    return SizedBox(height: 12.h);
  }

  Widget _tile(ChatThreadModel thread) {
    final int unread = thread.unreadFor(widget.myPhone);
    final String name = thread.otherName(widget.myPhone);

    return Container(
      margin: EdgeInsets.symmetric(horizontal: 10.w, vertical: 4.h),
      decoration: BoxDecoration(
        color: unread > 0 ? Colors.white : Colors.white70,
        borderRadius: BorderRadius.circular(12.r),
      ),
      child: ListTile(
        onTap: () => _open(thread),
        leading: CircleAvatar(
          backgroundColor: MyStyles.c2,
          child: Text(
            name.isEmpty ? '؟' : name.characters.first,
            style: const TextStyle(color: Colors.white),
          ),
        ),
        title: Text(
          name,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: MyStyles.textsmall.copyWith(
            color: Colors.black87,
            fontWeight: unread > 0 ? FontWeight.bold : FontWeight.normal,
          ),
        ),
        subtitle: Text(
          thread.lastMessageText.isEmpty
              ? 'لا توجد رسائل بعد'
              : thread.lastMessageText,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: MyStyles.textsmall
              .copyWith(color: Colors.black54, fontSize: 11.r),
        ),
        trailing: unread > 0
            ? Container(
                padding: EdgeInsets.all(6.r),
                decoration:
                    BoxDecoration(color: MyStyles.c2, shape: BoxShape.circle),
                child: Text(
                  unread > 99 ? '99+' : '$unread',
                  style: TextStyle(color: Colors.white, fontSize: 10.r),
                ),
              )
            : null,
      ),
    );
  }

  Widget _emptyView() => Center(
        child: Padding(
          padding: EdgeInsets.all(24.r),
          child: Text(
            'لا توجد محادثات',
            style: MyStyles.textsmall.copyWith(color: Colors.black54),
          ),
        ),
      );

  Widget _errorView(String message) => Center(
        child: Padding(
          padding: EdgeInsets.all(24.r),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(Icons.cloud_off, size: 40.r, color: Colors.red[300]),
              SizedBox(height: 8.h),
              Text(message,
                  textAlign: TextAlign.center,
                  style: MyStyles.textsmall.copyWith(color: Colors.black87)),
              SizedBox(height: 8.h),
              ElevatedButton(
                style: ElevatedButton.styleFrom(backgroundColor: MyStyles.c2),
                onPressed: () =>
                    _cubit.loadThreads(widget.myPhone, reset: true),
                child: Text('إعادة المحاولة', style: MyStyles.textsmall),
              ),
            ],
          ),
        ),
      );
}
