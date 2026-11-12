// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/api/saved_remote.dart';
import '../../data/models/company_model.dart';
import '../../logic/favourites/saved_contractors.dart';
import '../../logic/moderation/blocked_users.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../styles/app_theme.dart';
import '../widgets/contractor_card.dart';
import '../widgets/reads_again_when_shown.dart';
import 'each_worker_page.dart';

/// "المفضلة" — the contractors this device has shortlisted.
///
/// The shortlist itself is just a set of ids held locally (the API's own ids),
/// so opening this screen costs **one read per saved
/// contractor and nothing else** — no query, no index, no cursor. That is the
/// whole reason the list is stored as ids rather than as denormalised copies: a
/// contractor who changes their name, rate or availability shows up here
/// correct, instead of frozen as they were on the day they were saved.
///
/// The reads are paid once and held in memory for the life of the screen.
///
/// The ids are read five at a time, each one C2 read (`loadProfile`). Nothing
/// back is NOT taken for gone: C2 answers the
/// same 404 for a deleted account and for one suspended for a week — rightly, a
/// suspension must not be told from a deletion — and a suspension ends on its
/// own. So such a contractor is left out of this list and the heart is KEPT, on
/// the device and on the server (rev, SV-2 LOW-MEDIUM); a read that fails on the
/// way is kept the same way. A blocked contractor is skipped by their account
/// (M1–M3).
///
/// [embedded]: drawn as the «المقاولون» tab of [SavedPage], under its bar, rather than as a page
/// of its own.
///
/// Shown again (a contractor's profile opened from here closed), the list is read again
/// ([ReadsAgainAsATab]: as a tab, only when in view), its cards staying on screen until the answer
/// comes. A drawn contractor who comes back with nothing keeps the card then: the read cannot tell
/// one gone from a read that failed, and a failed read must not empty the list. The next opening
/// read leaves such a contractor out, as above.
class SavedContractorsPage extends StatefulWidget {
  const SavedContractorsPage({Key? key, this.embedded = false, this.tabIndex}) : super(key: key);

  final bool embedded;

  /// Where this stands in [SavedPage]'s tabs, when [embedded] ([ReadsAgainAsATab.tabIndex]).
  final int? tabIndex;

  @override
  State<SavedContractorsPage> createState() => _SavedContractorsPageState();
}

class _SavedContractorsPageState extends State<SavedContractorsPage>
    with AutomaticKeepAliveClientMixin, ReadsAgainWhenShown<SavedContractorsPage>, ReadsAgainAsATab<SavedContractorsPage> {
  late final UsersCubit _usersCubit;

  List<UserModel> _contractors = <UserModel>[];
  bool _loading = true;
  String? _error;

  /// Reads are numbered: an answer that comes back after a newer read began is dropped.
  int _reads = 0;

  @override
  int? get tabIndex => widget.embedded ? widget.tabIndex : null;

  @override
  Future<void> readTabAgain() => _load(quiet: true);

  @override
  void initState() {
    super.initState();
    _usersCubit = BlocProvider.of<UsersCubit>(context);
    _load();
    SavedContractors.instance.addListener(_onSavedChanged);
    BlockedUsers.instance.addListener(_onBlocksChanged);
  }

  @override
  void dispose() {
    SavedContractors.instance.removeListener(_onSavedChanged);
    BlockedUsers.instance.removeListener(_onBlocksChanged);
    super.dispose();
  }

  /// A block made while the page is open — from a contractor's profile opened here, whose
  /// menu pops back onto it — drops that card without re-reading anything (the phone lane's
  /// reviewer, P28-1). An unblock shows the card again at the page's next open.
  void _onBlocksChanged() {
    if (!mounted) return;
    setState(() {
      _contractors = _contractors
          .where((UserModel c) => !BlockedUsers.instance.contains(SavedContractors.idOf(c)))
          .toList();
    });
  }

  /// Unsaving from a card here drops the row without re-reading anything.
  void _onSavedChanged() {
    if (!mounted) return;
    setState(() {
      _contractors = _contractors
          .where((UserModel c) => SavedContractors.instance.contains(SavedContractors.idOf(c)))
          .toList();
    });
  }

  /// [quiet]: shown again. The cards stay drawn while the reads run, a drawn contractor who comes
  /// back with nothing keeps the card (see the class's note), and a failure says nothing.
  Future<void> _load({bool quiet = false}) async {
    final int mine = ++_reads;
    final List<String> ids = SavedContractors.instance.all;
    if (ids.isEmpty) {
      setState(() {
        _contractors = <UserModel>[];
        _loading = false;
        _error = null;
      });
      return;
    }

    final Map<String, UserModel> drawn = quiet
        ? <String, UserModel>{for (final UserModel c in _contractors) SavedContractors.idOf(c): c}
        : <String, UserModel>{};
    try {
      // The API's ids, five C2 reads at a time (see the class's note): nothing back,
      // or a failure, leaves the contractor out of this list and keeps the heart.
      final List<String> apiIds = ids.where(isApiId).toList();
      final List<UserModel?> fromApi =
          await readInChunks<UserModel>(apiIds, _usersCubit.loadProfile);
      final Map<String, UserModel?> byApiId =
          Map<String, UserModel?>.fromIterables(apiIds, fromApi);

      final List<UserModel> loaded = <UserModel>[];
      for (final String id in apiIds) {
        final UserModel? worker = byApiId[id] ?? drawn[id];
        // A contractor who has since deleted their account is skipped rather than
        // rendered as an empty card.
        if (worker == null) continue;
        // Blocked, by the account (M1–M3): the bookmark is kept, the card is not drawn.
        if (BlockedUsers.instance.contains(id)) continue;
        loaded.add(worker);
      }
      if (!mounted || mine != _reads) return;
      setState(() {
        _contractors = loaded;
        _loading = false;
        _error = null;
      });
    } catch (_) {
      if (!mounted || mine != _reads) return;
      if (quiet && !_loading) return;
      setState(() {
        _loading = false;
        _error = 'تعذر تحميل المفضلة، حاول مرة أخرى';
      });
    }
  }

  // As a tab, kept while the other tabs are shown, so swiping back reads nothing again.
  @override
  bool get wantKeepAlive => widget.embedded;

  @override
  Widget build(BuildContext context) {
    super.build(context);
    if (widget.embedded) return _body();
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        backgroundColor: AppTheme.surface,
        appBar: AppTheme.appBar(context, 'المفضلة'),
        body: SafeArea(
          top: false,
          child: _body(),
        ),
      ),
    );
  }

  Widget _body() {
    if (_loading) {
      return Center(child: CircularProgressIndicator(color: AppTheme.accent));
    }

    if (_error != null) {
      return Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Text(_error!, style: AppTheme.body),
            TextButton(
              onPressed: () {
                setState(() => _loading = true);
                _load();
              },
              child: Text('إعادة المحاولة',
                  style: TextStyle(color: AppTheme.accent)),
            ),
          ],
        ),
      );
    }

    if (_contractors.isEmpty) {
      return Center(
        child: Padding(
          padding: EdgeInsets.all(24.r),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Icon(Icons.favorite_border,
                  size: 46.r, color: AppTheme.textFaint),
              SizedBox(height: 12.h),
              Text('لا يوجد مقاولون في المفضلة',
                  textAlign: TextAlign.center, style: AppTheme.title),
              SizedBox(height: 8.h),
              Text(
                'اضغط على القلب في ملف أي مقاول لحفظه هنا والرجوع إليه لاحقًا.',
                textAlign: TextAlign.center,
                style: AppTheme.caption.copyWith(height: 1.7),
              ),
            ],
          ),
        ),
      );
    }

    return ListView.separated(
      padding: EdgeInsets.fromLTRB(16.w, 16.h, 16.w, 24.h),
      itemCount: _contractors.length,
      separatorBuilder: (_, __) => SizedBox(height: 12.h),
      itemBuilder: (BuildContext ctx, int index) {
        final UserModel worker = _contractors[index];
        return ContractorCard(
          worker: worker,
          onTap: () => Navigator.of(context).push(
            MaterialPageRoute<void>(
              builder: (_) => BlocProvider<UsersCubit>.value(
                value: _usersCubit,
                child: EachWorkerPage(worker: worker),
              ),
            ),
          ),
        );
      },
    );
  }
}
