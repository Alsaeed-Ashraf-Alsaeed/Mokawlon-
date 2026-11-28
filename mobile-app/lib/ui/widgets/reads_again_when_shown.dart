import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart' show DefaultTabController, TabController;
import 'package:flutter/scheduler.dart';
import 'package:flutter/widgets.dart';

import '../../data/api/chat_nudge.dart';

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
/// A push heard while the app is open reads the page on screen again too ([ShownPageNudge]): a page
/// covered, or a hidden tab, ignores it, and reads when it is shown again. So does the app coming
/// back from the background, where a push is shown by the system and never heard here.
///
/// The first read stays the page's own, in `initState`: only a return reads again. The read runs
/// after the frame that showed the page (the signal fires while a frame is being built), only if
/// the page is still shown then, and never twice at once.
mixin ReadsAgainWhenShown<T extends StatefulWidget> on State<T> {
  ValueListenable<TickerModeData>? _shown;
  bool _wasShown = true;
  bool _readScheduled = false;
  bool _reading = false;

  /// A read asked for at once ([readAgainAtOnce]) while one was out: read once more when it ends.
  bool _readAgainAfter = false;
  StreamSubscription<void>? _nudged;

  /// Whether the page is shown now: no opaque page covers it, and it is not a tab left behind. For a page that holds a read of its
  /// own back (one owed to a gap, made by a timer) until it is shown, as the mixin's own signals do.
  @protected
  bool get shownNow => mounted && (_shown?.value.enabled ?? false);

  /// The page's own read, done again: the first page of its list, or the thing it shows read whole.
  /// A failure is the page's to show or to swallow; one thrown here is dropped, and the page keeps
  /// what it showed.
  Future<void> readAgain();

  /// Told when the page stops being shown: a page covered it, or its tab was left. Most pages need not know which; one
  /// that does reads its route here (the chats tab, `ChatsPage`).
  @protected
  void hiddenNow() {}

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _listenToShown();
    _nudged ??= ShownPageNudge.stream.listen((_) => _pushHeard());
    ShownPageNudge._watchTheApp();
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
    unawaited(_nudged?.cancel());
    _nudged = null;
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
    final bool wentAway = !now && _wasShown;
    _wasShown = now;
    if (wentAway) hiddenNow();
    if (cameBack) _scheduleRead();
  }

  /// A push heard while the app is open: the page reads again if it is on screen after the next frame (the one check,
  /// in [_scheduleRead]). One covered, or a hidden tab, reads when it is shown again, as it would have anyway.
  void _pushHeard() {
    if (mounted) _scheduleRead();
  }

  /// A read the page asks for itself, at once, for a signal it trusts more than a push (the server's own event that what it shows
  /// moved): single-flight with ONE trailing read, whether it is the page on screen or not. A read already out (this one's, or a push's
  /// or a return's) is not doubled; one more is asked when it ends, because a signal that came while it was out may be of something it
  /// had not yet read. [_pushHeard] reads nothing while this one is out ([_reading]), so a move that comes by its stream and by its
  /// push is one read, not three.
  @protected
  void readAgainAtOnce() {
    if (!mounted) return;
    if (_reading) {
      _readAgainAfter = true;
      return;
    }
    unawaited(_readOnce());
  }

  void _scheduleRead() {
    if (_readScheduled) return;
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
      do {
        _readAgainAfter = false;
        try {
          await readAgain();
        } catch (_) {
          // The page keeps what it showed; its own error state, if any, is set inside readAgain.
        }
      } while (_readAgainAfter && mounted);
    } finally {
      _reading = false;
      _readAgainAfter = false;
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

/// A push heard while the app is open (the owner, 12 Nov 2026, first-hand: «every push FCM notification should refresh its
/// relevant page»): the page on screen reads again ([ReadsAgainWhenShown]). A push names what moved, but the page on
/// screen is the one that can be stale while watched: any other page reads when it is shown again. So the push is not
/// matched to the page; the page shown reads once, quietly, which costs one read per push heard with the app open. A chat
/// push is not told here: its conversation is read again through `ChatNudge`, and chat pushes come in runs.
class ShownPageNudge {
  ShownPageNudge._();

  static final StreamController<void> _pushes = StreamController<void>.broadcast();

  /// The pushes, as they come; each page with [ReadsAgainWhenShown] listens while it lives.
  static Stream<void> get stream => _pushes.stream;

  /// Whether a page listens now: the only way a test can see that a page closed stopped listening.
  @visibleForTesting
  static bool get hasListener => _pushes.hasListener;

  /// Tells the page on screen that a push was heard.
  static void pushHeard() => _pushes.add(null);

  /// The app's comings and goings, watched once, by the first page that reads again ([appIs]).
  static _AppWatch? _watch;

  /// Whether the app went to the background (hidden, then paused) since it was last in the foreground.
  static bool _away = false;

  static void _watchTheApp() {
    if (_watch != null) return;
    WidgetsBinding.instance.addObserver(_watch = _AppWatch());
  }

  /// The app's lifecycle, as Flutter says it ([_AppWatch]). Back in the foreground from the background, the page on screen
  /// reads again, as it does on a push heard (E8, 13 Nov 2026): a push that came while the app was away was shown by the
  /// system and never heard here, so coming back is the one moment the page can catch up — a deal asked, an advert approved,
  /// a case answered. Away means hidden or paused (another app, the home screen, the screen locked). A glance at the
  /// notification shade or a system dialog over the app only makes it inactive: nothing is read then, because the app is
  /// still in the foreground and a push in that time is heard as usual. One read per return of the page on screen; a page
  /// covered or a hidden tab reads when it is shown again, as with a push.
  ///
  /// An open chat room's messages are not its page's read: they come on the room's own stream, which may be quietly gone
  /// after a while away. So the return is told to every open room too ([ChatNudge.appBack]), covered or not: each asks
  /// again at once, replayed after its last message, as on a chat push naming it (13 Nov 2026).
  @visibleForTesting
  static void appIs(AppLifecycleState state) {
    switch (state) {
      case AppLifecycleState.hidden:
      case AppLifecycleState.paused:
        _away = true;
      case AppLifecycleState.resumed:
        if (_away) {
          _away = false;
          _pushes.add(null);
          ChatNudge.theAppCameBack();
        }
      case AppLifecycleState.inactive:
      case AppLifecycleState.detached:
        break;
    }
  }
}

/// Tells [ShownPageNudge] what the app's lifecycle does; one for the whole app, added by the first page that reads again.
class _AppWatch with WidgetsBindingObserver {
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) => ShownPageNudge.appIs(state);
}
