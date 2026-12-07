// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// G4 + G5, the app's half (owner, 6 Nov: the old app's queue filters, and "Hide it, keep the
// record"; server 73c95a0d and the site's tabs by main2): the review queues read by status, and a
// published row taken down from its history. The words are the site's, word for word.
//
// Decisions stay on «قيد المراجعة», which is the queue as it was. The other three tabs are the
// history: a rejected row shows its reason and nothing else; a published row can be opened, or
// hidden with G3's box and answers; a waiting row under «الكل» shows its badge only.
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/api/api_client.dart' show ApiException;
import '../../../data/api/queue_tabs.dart';
import '../../../shared.dart';
import '../../../styles/app_theme.dart';
import '../moderator_takedown.dart';
import '../reads_again_when_shown.dart';

/// The history's words (the site's).
const Map<String, String> kQueueHistoryCopy = <String, String>{
  'empty': 'لا يوجد شيء في هذا التبويب',
  'next': 'الصفحة التالية',
  'first': 'أول القائمة',
  'reason': 'سبب الرفض:',
  'view': 'عرض',
  'loadFailed': 'تعذر تحميل القائمة، تحقق من الاتصال',
  'retry': 'إعادة المحاولة',
};

/// The tab row, in the order both front ends draw it. [tabs] is the queue's own set: «المكتملة» only where adverts have a deal.
class QueueTabBar extends StatelessWidget {
  const QueueTabBar({super.key, required this.selected, required this.onSelected, this.tabs = QueueTab.withoutDeal});

  final QueueTab selected;
  final ValueChanged<QueueTab> onSelected;
  final List<QueueTab> tabs;

  @override
  Widget build(BuildContext context) {
    // A wrap, not a scrolling row: every tab stays in view on a narrow phone.
    return Padding(
      padding: EdgeInsets.fromLTRB(16.w, 10.h, 16.w, 4.h),
      child: Wrap(
        spacing: 8.w,
        runSpacing: 6.h,
        children: <Widget>[
          for (final QueueTab tab in tabs)
            Padding(
              padding: EdgeInsets.zero,
              child: ChoiceChip(
                key: ValueKey<String>('queue-tab-${tab.wire}'),
                label: Text(tab.label, style: TextStyle(fontSize: 12.5.r)),
                selected: tab == selected,
                selectedColor: AppTheme.accent.withValues(alpha: 0.12),
                onSelected: (_) => onSelected(tab),
              ),
            ),
        ],
      ),
    );
  }
}

/// One kind's history tab: [read] a page of [tab], each row drawn by [tile] with the footer this
/// list builds. [onLapsed] is the queue's own step-up: the page leaves for the gate.
///
/// The footer opens on [person]: the row's publisher, the same name line its queue draws on «قيد المراجعة» (their
/// picture, and a tap that opens their profile; queue_person_line.dart). A row a moderator published or refused is read
/// for who sent it as much as a waiting one (S-C3b; the owner, 12 Nov 2026: «the same avatar on the admin page»).
class QueueHistoryList<T> extends StatefulWidget {
  const QueueHistoryList({
    super.key,
    required this.tab,
    required this.read,
    required this.tile,
    required this.person,
    required this.badgeOf,
    required this.isPublished,
    required this.isRejected,
    required this.noteOf,
    required this.open,
    required this.hide,
    required this.onLapsed,
    this.hideWarning,
    this.hideReasonLabel,
  }) : assert(tab != QueueTab.pending, 'the pending tab is the queue itself');

  final QueueTab tab;
  final Future<QueuePage<T>> Function(QueueTab tab, String? cursor) read;
  final Widget Function(BuildContext context, T item, Widget footer) tile;
  final Widget Function(T item) person;
  final String Function(T item) badgeOf;
  final bool Function(T item) isPublished;
  final bool Function(T item) isRejected;
  final String Function(T item) noteOf;
  final void Function(T item) open;
  final Future<void> Function(T item, String note) hide;
  final VoidCallback onLapsed;

  /// What the takedown's confirm box says above the reason field, or null for the box as it was. A PROJECT's «المنشورة» tab passes W7
  /// ([kProjectTakedownWarning]); the property, listing and advert tabs pass nothing and keep their text.
  final String? hideWarning;

  /// The takedown's reason label, or null for the box as it was. A PROJECT's «المنشورة» tab passes [kTakedownCopy] `reasonProject` (N4).
  final String? hideReasonLabel;

  @override
  State<QueueHistoryList<T>> createState() => _QueueHistoryListState<T>();
}

class _QueueHistoryListState<T> extends State<QueueHistoryList<T>> with ReadsAgainWhenShown<QueueHistoryList<T>> {
  List<T> _items = <T>[];
  String? _cursor;
  String? _next;
  bool _loading = true;
  String? _error;
  final Set<int> _busy = <int>{};

  /// Reads are numbered: an answer that comes back after a newer read began is dropped.
  int _reads = 0;

  /// Shown again (a row's page opened from here closed): the page of the tab shown read again from
  /// where it stood, quietly. A takedown under way reads it itself when it lands.
  @override
  Future<void> readAgain() async {
    if (_busy.isEmpty) await _load(_cursor, quiet: true);
  }

  @override
  void initState() {
    super.initState();
    _load(null);
  }

  bool _lapsed(Object e) => e is ApiException && e.code == 'forbidden';

  /// [quiet]: shown again. The rows stay drawn while the read runs (no spinner), and a failure keeps
  /// them and says nothing; a lapsed elevation still leaves. A read still under way is let finish.
  Future<void> _load(String? cursor, {bool quiet = false}) async {
    if (quiet && _loading) return;
    final int read = ++_reads;
    if (!quiet) {
      setState(() {
        _loading = true;
        _error = null;
      });
    }
    try {
      final QueuePage<T> page = await widget.read(widget.tab, cursor);
      if (!mounted || read != _reads) return;
      setState(() {
        _items = page.items;
        _cursor = cursor;
        _next = page.nextCursor;
        _busy.clear();
        _loading = false;
        _error = null;
      });
    } catch (e) {
      if (!mounted || read != _reads) return;
      if (_lapsed(e)) return widget.onLapsed();
      // A cursor the tab no longer accepts starts the tab again, rather than stranding the page.
      if (e is ApiException && e.code == 'bad_cursor' && cursor != null) return _load(null, quiet: quiet);
      if (quiet) return;
      setState(() {
        _loading = false;
        _error = kQueueHistoryCopy['loadFailed'];
      });
    }
  }

  Future<void> _hide(int index, T item) async {
    final String? note = await showDialog<String>(context: context, builder: (_) => TakedownDialog(warning: widget.hideWarning, reasonLabel: widget.hideReasonLabel));
    if (note == null || !mounted) return;
    setState(() => _busy.add(index));
    try {
      await widget.hide(item, note);
    } catch (e) {
      if (!mounted) return;
      setState(() => _busy.remove(index));
      if (_lapsed(e)) return widget.onLapsed();
      if (takedownRowMoved(e)) {
        // Q3: the row moved since this tab drew it (a colleague decided it, or it is gone): nothing was saved, the tab is read again so it says
        // what is there now. Quietly, and not by the success path's own read: the rows stay drawn while it runs.
        showAlertToast(kTakedownCopy['changed']!, context);
        _load(_cursor, quiet: true);
        return;
      }
      showAlertToast(kTakedownCopy['failed']!, context);
      return;
    }
    if (!mounted) return;
    showDoneToast(kTakedownCopy['done']!, context);
    // The row's status moved; this page is read again, from where it stood.
    _load(_cursor);
  }

  Widget _footer(int index, T item) {
    final bool busy = _busy.contains(index);
    final String note = widget.noteOf(item).trim();
    return Padding(
      padding: EdgeInsets.fromLTRB(12.w, 2.h, 12.w, 8.h),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          // Sized to the name, so the tap is the name's and not the row's width.
          Align(alignment: AlignmentDirectional.centerStart, child: widget.person(item)),
          SizedBox(height: 6.h),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: Container(
              key: const ValueKey<String>('queue-row-badge'),
              padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 3.h),
              decoration: BoxDecoration(color: AppTheme.tint, borderRadius: BorderRadius.circular(10.r)),
              child: Text(widget.badgeOf(item), style: TextStyle(fontSize: 11.r, fontWeight: FontWeight.w600, color: AppTheme.accent)),
            ),
          ),
          if (widget.isRejected(item) && note.isNotEmpty) ...<Widget>[
            SizedBox(height: 6.h),
            Text('${kQueueHistoryCopy['reason']} $note',
                style: TextStyle(fontSize: 12.r, color: Colors.red.shade700)),
          ],
          if (widget.isPublished(item)) ...<Widget>[
            SizedBox(height: 6.h),
            Row(
              children: <Widget>[
                TextButton(
                  key: const ValueKey<String>('queue-row-view'),
                  onPressed: busy ? null : () => widget.open(item),
                  child: Text(kQueueHistoryCopy['view']!),
                ),
                SizedBox(width: 8.w),
                OutlinedButton(
                  key: const ValueKey<String>('queue-row-hide'),
                  onPressed: busy ? null : () => _hide(index, item),
                  style: OutlinedButton.styleFrom(foregroundColor: Colors.red.shade700),
                  child: Text(kTakedownCopy['open']!),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    if (_error != null) {
      return Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Text(_error!, style: TextStyle(fontSize: 13.r, color: AppTheme.textSecondary)),
            TextButton(onPressed: () => _load(_cursor), child: Text(kQueueHistoryCopy['retry']!)),
          ],
        ),
      );
    }
    return RefreshIndicator(
      onRefresh: () => _load(_cursor),
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: EdgeInsets.only(top: 4.h, bottom: 30.h),
        children: <Widget>[
          if (_items.isEmpty)
            Padding(
              padding: EdgeInsets.symmetric(vertical: 60.h, horizontal: 24.w),
              child: Text(kQueueHistoryCopy['empty']!,
                  textAlign: TextAlign.center, style: TextStyle(fontSize: 13.r, color: AppTheme.textSecondary)),
            ),
          for (int i = 0; i < _items.length; i++) widget.tile(context, _items[i], _footer(i, _items[i])),
          if (_next != null || _cursor != null)
            Padding(
              padding: EdgeInsets.symmetric(horizontal: 16.w, vertical: 8.h),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: <Widget>[
                  if (_cursor != null)
                    TextButton(
                      key: const ValueKey<String>('queue-first'),
                      onPressed: () => _load(null),
                      child: Text(kQueueHistoryCopy['first']!),
                    ),
                  if (_next != null)
                    TextButton(
                      key: const ValueKey<String>('queue-next'),
                      onPressed: () => _load(_next),
                      child: Text(kQueueHistoryCopy['next']!),
                    ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}
