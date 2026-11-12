// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/api/saved_remote.dart';
import '../../data/models/asked_service_model.dart';
import '../../logic/favourites/saved_contractors.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../styles/app_theme.dart';
import '../widgets/empty_state.dart';
import '../widgets/home/animations.dart';
import '../widgets/project_card.dart';
import '../widgets/reads_again_when_shown.dart';
import 'full_asked_service_page.dart';

/// "الطلبات المحفوظة" — the projects this device has bookmarked.
///
/// Built exactly like [SavedContractorsPage] and costed the same way: the
/// bookmark list is a set of ids held locally (the API's own ids), so opening
/// this screen costs **one read per saved request and nothing else** — no
/// query, no index, no cursor. Ids rather than copies for the same reason too:
/// a request whose owner edits it, closes it or gets more offers shows up here
/// current, not frozen as it was on the evening it was saved.
///
/// The ids are read five at a time, each one D2 read through the board's seam.
/// Nothing back is NOT taken for gone: D2 answers the same 404 for a project
/// withdrawn and for one whose customer is
/// suspended for a week — rightly, a suspension must not be told from a
/// deletion — and a suspension ends on its own. So such a project is left out of
/// this list and its bookmark is KEPT, on the device and on the server (rev,
/// SV-1 LOW-MEDIUM); a read that fails on the way is kept the same way. A
/// blocked customer's project is skipped too once D2 says so, its bookmark kept:
/// a D2 row names no customer, so the device has nothing to match, and D2 — read
/// signed — carries `customerBlockedByCaller` (the site lane's W-8g; its reviewer's
/// D3a). A server older than W-8g sends no flag, and there such a project is
/// drawn. D1 leaves such projects off the board; D2 still opens them by address.
///
/// Shown again (a project opened from here closed), the list is read again, its cards staying on
/// screen until the answer comes. A drawn project that comes back with nothing keeps its card then:
/// the read cannot tell one withdrawn from a read that failed, and a failed read must not empty the
/// list. The next opening read leaves it out, as above. One that comes back with D2's block flag is
/// left out at once.
///
/// A block made while this page is open is D2's flag, at the next open: a row
/// names no customer, so there is nothing on the device to drop its projects
/// by at once, and the project page offers no block on one (the phone lane's
/// reviewer, P29-2).
class SavedRequestsPage extends StatefulWidget {
  const SavedRequestsPage({Key? key}) : super(key: key);

  @override
  State<SavedRequestsPage> createState() => _SavedRequestsPageState();
}

class _SavedRequestsPageState extends State<SavedRequestsPage> with ReadsAgainWhenShown<SavedRequestsPage> {
  late final UsersCubit _usersCubit;

  List<AskedService> _requests = <AskedService>[];
  bool _loading = true;

  /// Reads are numbered: an answer that comes back after a newer read began is dropped.
  int _reads = 0;

  @override
  Future<void> readAgain() => _load(quiet: true);

  @override
  void initState() {
    super.initState();
    _usersCubit = BlocProvider.of<UsersCubit>(context);
    _load();
    SavedRequests.instance.addListener(_onSavedChanged);
  }

  @override
  void dispose() {
    SavedRequests.instance.removeListener(_onSavedChanged);
    super.dispose();
  }

  /// Un-bookmarking from a card here drops the row without re-reading.
  void _onSavedChanged() {
    if (!mounted) return;
    setState(() {
      _requests = _requests
          .where((AskedService r) => SavedRequests.instance.contains(SavedRequests.idOf(r)))
          .toList();
    });
  }

  /// [quiet]: shown again. The cards stay drawn while the reads run, and a drawn project that comes
  /// back with nothing keeps its card (see the class's note).
  Future<void> _load({bool quiet = false}) async {
    final int mine = ++_reads;
    final List<String> ids = SavedRequests.instance.all;
    if (ids.isEmpty) {
      setState(() {
        _requests = <AskedService>[];
        _loading = false;
      });
      return;
    }

    // The API's ids, five D2 reads at a time (see the class's note): nothing back,
    // or a failure, leaves the project out of this list and keeps its bookmark.
    final List<String> apiIds = ids.where(isApiId).toList();
    final Map<String, AskedService> drawn = quiet
        ? <String, AskedService>{for (final AskedService r in _requests) SavedRequests.idOf(r): r}
        : <String, AskedService>{};
    final List<AskedService?> fromApi =
        await readInChunks<AskedService>(apiIds, _usersCubit.loadBoardProject);
    final Map<String, AskedService?> byApiId =
        Map<String, AskedService?>.fromIterables(apiIds, fromApi);

    final List<AskedService> loaded = <AskedService>[];
    for (final String id in apiIds) {
      final AskedService? request = byApiId[id] ?? drawn[id];
      if (request != null && !request.customerBlockedByCaller) loaded.add(request);
    }

    if (!mounted || mine != _reads) return;
    setState(() {
      _requests = loaded;
      _loading = false;
    });
  }

  void _open(AskedService request) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (BuildContext ctx) => BlocProvider<UsersCubit>.value(
          value: _usersCubit,
          child: FullAskedServcePoge(askedService: request),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        backgroundColor: AppTheme.surface,
        appBar: AppTheme.appBar(context, 'الطلبات المحفوظة'),
        body: SafeArea(
          top: false,
          child: _body(),
        ),
      ),
    );
  }

  Widget _body() {
    if (_loading) {
      return SkeletonList(
        count: 4,
        itemHeight: 150.h,
        padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 12.h),
      );
    }

    if (_requests.isEmpty) {
      return const AppEmptyState(
        icon: Icons.bookmark_border,
        title: 'لا توجد طلبات محفوظة',
        message: 'اضغط على علامة الحفظ في أي مشروع لتعود إليه لاحقًا '
            'وتقدّم عرضك.',
      );
    }

    return ListView.separated(
      padding: EdgeInsets.fromLTRB(14.w, 12.h, 14.w, 24.h),
      itemCount: _requests.length,
      separatorBuilder: (BuildContext ctx, int idx) => SizedBox(height: 12.h),
      itemBuilder: (BuildContext ctx, int idx) => EntranceAnimation(
        index: idx,
        horizontal: false,
        child: ProjectCard(
          askedService: _requests[idx],
          onTap: () => _open(_requests[idx]),
        ),
      ),
    );
  }
}
