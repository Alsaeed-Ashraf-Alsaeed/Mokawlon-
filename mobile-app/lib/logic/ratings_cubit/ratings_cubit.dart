// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import 'package:flutter_bloc/flutter_bloc.dart';

import '../../data/api/api_client.dart' show ApiException, sendMayBeTriedAgain;
import '../../data/api/my_ratings_api.dart';
import '../../data/text_cut.dart';

/// One tab's list: the ratings read so far, where the next page starts, and what is on its way.
class RatingsTab {
  const RatingsTab(
      {this.items = const <RatingItem>[], this.next, this.loaded = false, this.loading = false, this.loadingMore = false, this.failed = false, this.stale = false});

  final List<RatingItem> items;

  /// Where the next page starts; null at the end, and before the first read.
  final String? next;

  /// A first page has been read (an empty one counts: "no ratings" is an answer).
  final bool loaded;

  /// The first page is on its way.
  final bool loading;

  /// A further page is on its way.
  final bool loadingMore;

  /// The last read of this tab failed and nothing is drawn for it yet: the page offers to read it again.
  final bool failed;

  /// Read before another tab was read again (a push, the page shown again, a pull): its list may be behind the counts the
  /// newer read brought, so choosing it reads it again (the ratings audit, 16 Nov 2026: «المشاريع (2)» over a list of one).
  final bool stale;

  RatingsTab copyWith(
          {List<RatingItem>? items, String? next, bool clearNext = false, bool? loaded, bool? loading, bool? loadingMore, bool? failed, bool? stale}) =>
      RatingsTab(
        items: items ?? this.items,
        next: clearNext ? null : (next ?? this.next),
        loaded: loaded ?? this.loaded,
        loading: loading ?? this.loading,
        loadingMore: loadingMore ?? this.loadingMore,
        failed: failed ?? this.failed,
        stale: stale ?? this.stale,
      );
}

class RatingsState {
  const RatingsState({
    this.summary,
    this.tab,
    this.tabs = const <RatingKind?, RatingsTab>{},
    this.replying = const <String>{},
    this.error,
    this.errors = 0,
  });

  /// The counts the server last gave; the account's own (from `/me`) until the first page answers, and null with neither.
  final RatingsSummary? summary;

  /// The kind shown; null is all three together.
  final RatingKind? tab;
  final Map<RatingKind?, RatingsTab> tabs;

  /// The ratings (kind and id) whose answer is on its way: a second tap waits.
  final Set<String> replying;

  /// The sentence the last failed call came to, said once by whoever listens to [errors].
  final String? error;

  /// How many calls have failed. The same sentence twice in a row is still two failures to say.
  final int errors;

  RatingsTab get current => tabs[tab] ?? const RatingsTab();

  RatingsState copyWith({
    RatingsSummary? summary,
    RatingKind? tab,
    bool allTabs = false,
    Map<RatingKind?, RatingsTab>? tabs,
    Set<String>? replying,
    String? error,
    int? errors,
  }) =>
      RatingsState(
        summary: summary ?? this.summary,
        tab: allTabs ? null : (tab ?? this.tab),
        tabs: tabs ?? this.tabs,
        replying: replying ?? this.replying,
        error: error ?? this.error,
        errors: errors ?? this.errors,
      );
}

/// The ratings page (S-R): the account's own ratings of all three kinds, one tab each and one for the three together, a page of
/// twenty at a time, and the one answer to a rating.
///
/// Reads are numbered per tab: an answer that comes back after a newer read of the same tab began is dropped, so a slow first page
/// can never put old ratings back over a list that was read again meanwhile.
class RatingsCubit extends Cubit<RatingsState> {
  RatingsCubit(this._store, {RatingsSummary? seed}) : super(RatingsState(summary: seed));

  final MyRatingsStore _store;

  final Map<RatingKind?, int> _reads = <RatingKind?, int>{};

  static String _key(RatingItem item) => '${item.kind.wire}/${item.id}';

  void _put(RatingKind? kind, RatingsTab tab, {RatingsSummary? summary, String? error, int? errors}) {
    if (isClosed) return;
    emit(state.copyWith(
      summary: summary,
      tabs: <RatingKind?, RatingsTab>{...state.tabs, kind: tab},
      error: error,
      errors: errors,
    ));
  }

  /// Reads the shown tab from the top: the first page, replacing what the tab held.
  Future<void> open() => _readFirst(state.tab);

  /// Reads the shown tab again from the top (pull to refresh, or "try again"), as far down as it had been read, and marks every
  /// other tab read before as [RatingsTab.stale].
  ///
  /// [quiet]: the page was shown again (a page above it closed). The ratings stay drawn while the read
  /// runs, as on a pull, and a failure keeps them and says nothing.
  Future<void> refresh({bool quiet = false}) {
    if (!isClosed) {
      emit(state.copyWith(tabs: <RatingKind?, RatingsTab>{
        for (final MapEntry<RatingKind?, RatingsTab> t in state.tabs.entries) t.key: t.key == state.tab || !t.value.loaded ? t.value : t.value.copyWith(stale: true),
      }));
    }
    return _readFirst(state.tab, quiet: quiet);
  }

  /// Shows [kind]'s tab (null: all three), reading its first page when it has not been read, and reading it again, quietly, when
  /// it is [RatingsTab.stale].
  Future<void> select(RatingKind? kind) async {
    if (isClosed) return;
    if (kind == state.tab && state.current.loaded && !state.current.stale) return;
    emit(state.copyWith(tab: kind, allTabs: kind == null));
    final RatingsTab held = state.tabs[kind] ?? const RatingsTab();
    if (held.loading) return;
    if (!held.loaded) {
      await _readFirst(kind);
    } else if (held.stale) {
      await _readFirst(kind, quiet: true);
    }
  }

  /// The most pages a read again walks to get back as far down as the tab had been read: twenty ratings each.
  static const int kReadAgainPages = 10;

  Future<void> _readFirst(RatingKind? kind, {bool quiet = false}) async {
    if (isClosed) return;
    final int mine = (_reads[kind] ?? 0) + 1;
    _reads[kind] = mine;
    final RatingsTab before = state.tabs[kind] ?? const RatingsTab();
    // As far down as it had been read: a read again that drew only the first page cut a long list to twenty, and lost the
    // place and a rating a notice had found further down (the ratings audit, 16 Nov 2026).
    final int walked = before.items.length;
    _put(kind, before.copyWith(loading: true, loadingMore: false, failed: false));
    try {
      final RatingsRead page = await _store.page(kind: kind);
      if (isClosed || _reads[kind] != mine) return;
      final List<RatingItem> items = <RatingItem>[...page.items];
      final Set<String> have = <String>{for (final RatingItem i in items) _key(i)};
      String? next = page.next;
      RatingsSummary summary = page.summary;
      for (int read = 1; next != null && items.length < walked && read < kReadAgainPages; read++) {
        final RatingsRead further;
        try {
          further = await _store.page(kind: kind, cursor: next);
        } catch (_) {
          break; // What was read stands, and «عرض المزيد» goes on from it.
        }
        if (isClosed || _reads[kind] != mine) return;
        items.addAll(further.items.where((RatingItem i) => have.add(_key(i))));
        next = further.next;
        summary = further.summary;
      }
      _put(
        kind,
        RatingsTab(items: items, next: next, loaded: true),
        summary: summary,
      );
    } catch (_) {
      if (isClosed || _reads[kind] != mine) return;
      // What was drawn before stays; a tab that was never read is marked so the page can offer to read it again.
      if (quiet) {
        _put(kind, before.copyWith(loading: false, failed: !before.loaded));
      } else {
        _put(kind, before.copyWith(loading: false, failed: !before.loaded), error: kRatingsLoadFailed, errors: state.errors + 1);
      }
    }
  }

  /// The next page of the shown tab, when it has one and none is already on its way.
  Future<void> more() async {
    if (isClosed) return;
    final RatingKind? kind = state.tab;
    final RatingsTab held = state.current;
    final String? cursor = held.next;
    if (cursor == null || held.loading || held.loadingMore) return;
    final int mine = (_reads[kind] ?? 0) + 1;
    _reads[kind] = mine;
    _put(kind, held.copyWith(loadingMore: true));
    try {
      final RatingsRead page = await _store.page(kind: kind, cursor: cursor);
      if (isClosed || _reads[kind] != mine) return;
      final RatingsTab now = state.tabs[kind] ?? held;
      // By kind and id: a page boundary that moved under a new rating must not draw one twice.
      final Set<String> have = <String>{for (final RatingItem i in now.items) _key(i)};
      _put(
        kind,
        now.copyWith(
          items: <RatingItem>[...now.items, ...page.items.where((RatingItem i) => !have.contains(_key(i)))],
          next: page.next,
          clearNext: page.next == null,
          loadingMore: false,
        ),
        summary: page.summary,
      );
    } catch (_) {
      if (isClosed || _reads[kind] != mine) return;
      _put(kind, (state.tabs[kind] ?? held).copyWith(loadingMore: false), error: kRatingsLoadFailed, errors: state.errors + 1);
    }
  }

  /// The rating a notice names (0458; the owner, 15 Nov 2026: «when a user get a rating show them a notifcation and a banner with
  /// reply to this notifcation»), looked for in «الكل» as the page reads it: the first page, then the next, at most [pages] pages
  /// (twenty each), so an old notice costs a bounded read. `item` is the rating, or null when it is not there; `ended` says the
  /// list was read to its end without it (taken down, or not this account's), as against stopped at the bound, or by a read that
  /// failed, or by the person choosing a kind's tab meanwhile.
  Future<({RatingItem? item, bool ended})> seek(String id, {int pages = 5}) async {
    RatingsTab all = state.tabs[null] ?? const RatingsTab();
    if (!all.loaded) {
      // The first read is the one [open] began; a seek never starts a second.
      final RatingsState now = await stream
          .firstWhere((RatingsState s) => (s.tabs[null]?.loaded ?? false) || (s.tabs[null]?.failed ?? false), orElse: () => state);
      all = now.tabs[null] ?? const RatingsTab();
    }
    for (int read = 1;; read++) {
      for (final RatingItem i in all.items) {
        if (i.id == id) return (item: i, ended: false);
      }
      if (!all.loaded || isClosed || state.tab != null) return (item: null, ended: false);
      if (all.next == null) return (item: null, ended: true);
      if (read >= pages) return (item: null, ended: false);
      final int before = all.items.length;
      await more();
      all = state.tabs[null] ?? const RatingsTab();
      // A further page that failed added nothing: stop rather than ask again.
      if (all.items.length == before && all.next != null) return (item: null, ended: false);
    }
  }

  /// The account's one answer to [item]. True when the server took it, and the answer is then drawn under the rating in every
  /// tab that holds it. A rating that was already answered (another device) is read again so its answer shows; one that is gone
  /// is said so. [text] is cut nowhere: the sheet stops it at the kind's bound in code points, and a longer one is refused here.
  Future<bool> reply(RatingItem item, String text) async => (await _reply(item, text, fromBox: false)).done;

  /// [reply] sent from the box it was written in ([BoxSend]; the ratings audit, 16 Nov 2026: a failed send emptied the box).
  /// `done`: the reply is published. `retry` null: the box closes, published or no longer to be sent (answered elsewhere, the
  /// rating gone, a send of it already out), which the page says as it says every refusal. Else the sentence the box shows while
  /// it stays open with the words, for another try; the page does not say it again beneath the box.
  Future<({bool done, String? retry})> replyFromBox(RatingItem item, String text) => _reply(item, text, fromBox: true);

  Future<({bool done, String? retry})> _reply(RatingItem item, String text, {required bool fromBox}) async {
    if (isClosed) return (done: false, retry: null);
    final int? max = item.kind.replyMax;
    final String clean = text.trim();
    if (max == null || clean.isEmpty || codePointCount(clean) > max) return (done: false, retry: null);
    final String key = _key(item);
    if (state.replying.contains(key)) return (done: false, retry: null);
    emit(state.copyWith(replying: <String>{...state.replying, key}));
    try {
      final DateTime at = (await _store.reply(item, clean)).toUtc();
      if (isClosed) return (done: true, retry: null);
      emit(state.copyWith(
        tabs: <RatingKind?, RatingsTab>{
          for (final MapEntry<RatingKind?, RatingsTab> t in state.tabs.entries)
            t.key: t.value.copyWith(items: <RatingItem>[
              for (final RatingItem i in t.value.items) _key(i) == key ? i.withReply(clean, at) : i,
            ]),
        },
        replying: <String>{...state.replying}..remove(key),
      ));
      return (done: true, retry: null);
    } catch (e) {
      if (isClosed) return (done: false, retry: null);
      // A refusal usually means the world moved (answered elsewhere, taken down): read the tab again, and the box closes.
      final bool moved = e is ApiException && (e.code == 'conflict' || e.code == 'not_found');
      final String say = ratingReplyFailureText(e);
      if (fromBox && sendMayBeTriedAgain(e)) {
        emit(state.copyWith(replying: <String>{...state.replying}..remove(key)));
        return (done: false, retry: say);
      }
      emit(state.copyWith(replying: <String>{...state.replying}..remove(key), error: say, errors: state.errors + 1));
      if (moved) unawaited(_readFirst(state.tab));
      return (done: false, retry: null);
    }
  }

}
