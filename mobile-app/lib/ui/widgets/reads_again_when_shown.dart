import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart' show DefaultTabController, TabController;
import 'package:flutter/scheduler.dart';
import 'package:flutter/widgets.dart';

/// A page that reads its data again each time it comes back into view (the owner, 12 Nov 2026,
/// first-hand: «update any page you navigate to it», «even if the user popped a page then the next
/// page should update»).
///
/// "Comes back into view" is one signal, [TickerMode], which Flutter turns off for what cannot be
/// seen and back on when it can again:
///
///  * the navigator's overlay turns it off for a page once an opaque page (every
///    `MaterialPageRoute`) has finished covering it, and back on the moment that page starts to
///    leave. So a pop reads the page under it again, and a dialog or a bottom sheet, which is not
///    opaque, does not;
///  * the home shell turns it off for every tab but the current one (`HomePage`'s `IndexedStack`,
///    which does not do it by itself). So choosing a tab again reads it again, and a hidden tab
///    stays quiet when a page above the shell pops.
///
/// The first read stays the page's own, in `initState`: only a return reads again. The read runs
/// after the frame that showed the page (the signal fires while a frame is being built), only if
/// the page is still shown then, and never twice at once.
mixin ReadsAgainWhenShown<T extends StatefulWidget> on State<T> {
  ValueListenable<TickerModeData>? _shown;
  bool _wasShown = true;
  bool _readScheduled = false;
  bool _reading = false;

  /// The page's own read, done again: the first page of its list, or the thing it shows read whole.
  /// A failure is the page's to show or to swallow; one thrown here is dropped, and the page keeps
  /// what it showed.
  Future<void> readAgain();

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _listenToShown();
  }

  @override
  void activate() {
    super.activate();
    // Moved under another TickerMode (a GlobalKey reparent): listen to that one.
    _listenToShown();
  }

  @override
  void dispose() {
    _shown?.removeListener(_shownChanged);
    _shown = null;
    super.dispose();
  }

  void _listenToShown() {
    final ValueListenable<TickerModeData> shown = TickerMode.getValuesNotifier(context);
    if (identical(shown, _shown)) return;
    _shown?.removeListener(_shownChanged);
    _shown = shown..addListener(_shownChanged);
    _wasShown = shown.value.enabled;
  }

  void _shownChanged() {
    final bool now = _shown?.value.enabled ?? false;
    final bool cameBack = now && !_wasShown;
    _wasShown = now;
    if (!cameBack || _readScheduled) return;
    _readScheduled = true;
    SchedulerBinding.instance.addPostFrameCallback((_) {
      _readScheduled = false;
      // Still shown after the frame: a back swipe begun and given up on shows the page for a moment
      // and covers it again.
      if (!mounted || !(_shown?.value.enabled ?? false) || _reading) return;
      _readOnce();
    });
    // The frame the callback waits for: the overlay's change already asked for one, a tab's
    // setState too; this is for a signal flipped with no frame coming.
    SchedulerBinding.instance.ensureVisualUpdate();
  }

  Future<void> _readOnce() async {
    _reading = true;
    try {
      await readAgain();
    } catch (_) {
      // The page keeps what it showed; its own error state, if any, is set inside readAgain.
    } finally {
      _reading = false;
    }
  }
}

/// A tab of a [DefaultTabController] that reads again when shown again ([ReadsAgainWhenShown]).
///
/// A [TabBarView] leaves [TickerMode] on for every tab it has built, so a page above them closing
/// would read them all. Only the tab in view reads then; a tab out of view is marked, and reads when
/// it is chosen next. Moving between tabs otherwise reads nothing: each was read when first shown,
/// moments before (the saved tabs' own cost note, kept).
mixin ReadsAgainAsATab<T extends StatefulWidget> on ReadsAgainWhenShown<T> {
  /// Where this tab stands in its controller; null when drawn as a page of its own.
  int? get tabIndex;

  /// The tab's own read, done again: what [ReadsAgainWhenShown.readAgain] is for a page.
  Future<void> readTabAgain();

  TabController? _tabs;
  bool _stale = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final TabController? tabs = tabIndex == null ? null : DefaultTabController.maybeOf(context);
    if (identical(tabs, _tabs)) return;
    _tabs?.removeListener(_tabChanged);
    _tabs = tabs?..addListener(_tabChanged);
  }

  @override
  void dispose() {
    _tabs?.removeListener(_tabChanged);
    _tabs = null;
    super.dispose();
  }

  bool get _inView => _tabs == null || _tabs!.index == tabIndex;

  @override
  Future<void> readAgain() async {
    if (!_inView) {
      _stale = true;
      return;
    }
    _stale = false;
    await readTabAgain();
  }

  void _tabChanged() {
    // Chosen with a tap, the controller says so twice: as the move starts, and as it ends.
    if (!_stale || !mounted || _tabs!.indexIsChanging || !_inView) return;
    _stale = false;
    readTabAgain().catchError((Object _) {});
  }
}
