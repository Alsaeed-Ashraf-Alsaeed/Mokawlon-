// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/api/saved_remote.dart';
import '../../data/models/asked_service_model.dart';
import '../../logic/favourites/saved_contractors.dart';
import '../../logic/moderation/blocked_users.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../styles/app_theme.dart';
import '../widgets/empty_state.dart';
import '../widgets/home/animations.dart';
import '../widgets/project_card.dart';
import 'full_asked_service_page.dart';

/// "الطلبات المحفوظة" — the projects this device has bookmarked.
///
/// Built exactly like [SavedContractorsPage] and costed the same way: the
/// bookmark list is a set of ids held locally (`customerPhone|date` on a
/// Firestore build), so opening this screen costs **one read per saved request
/// and nothing else** — no query, no index, no cursor. Ids rather than copies
/// for the same reason too: a request whose owner edits it, closes it or gets
/// more offers shows up here current, not frozen as it was on the evening it
/// was saved.
///
/// On a Firestore build, a request whose owner has since deleted it is dropped
/// from the list — and from the store, so it is not re-fetched on every open
/// forever.
///
/// On an API build the ids are the API's own, read five at a time, each one D2
/// read through the board's seam. Nothing back is NOT taken for gone: D2
/// answers the same 404 for a project withdrawn and for one whose customer is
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
/// A block made while this page is open — the likely way: a project opened from
/// it, ⋮, «حظر», and the menu pops back here — drops that customer's projects at
/// once, without re-reading, as [SavedContractorsPage] does (the phone lane's
/// reviewer, P29-2). That is a Firestore row's: an API row names no customer,
/// and the project page offers no block on one, so there it is D2's flag, at
/// the next open.
class SavedRequestsPage extends StatefulWidget {
  const SavedRequestsPage({Key? key}) : super(key: key);

  @override
  State<SavedRequestsPage> createState() => _SavedRequestsPageState();
}

class _SavedRequestsPageState extends State<SavedRequestsPage> {
  late final UsersCubit _usersCubit;

  List<AskedService> _requests = <AskedService>[];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _usersCubit = BlocProvider.of<UsersCubit>(context);
    _load();
    SavedRequests.instance.addListener(_onSavedChanged);
    BlockedUsers.instance.addListener(_onBlocksChanged);
  }

  @override
  void dispose() {
    SavedRequests.instance.removeListener(_onSavedChanged);
    BlockedUsers.instance.removeListener(_onBlocksChanged);
    super.dispose();
  }

  /// A customer blocked from here drops their projects without re-reading (see
  /// the class's note).
  void _onBlocksChanged() {
    if (!mounted) return;
    setState(() {
      _requests = _requests
          .where((AskedService r) => !BlockedUsers.instance.contains(r.customerPhone))
          .toList();
    });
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

  Future<void> _load() async {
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
    final List<AskedService?> fromApi =
        await readInChunks<AskedService>(apiIds, _usersCubit.loadBoardProject);
    final Map<String, AskedService?> byApiId =
        Map<String, AskedService?>.fromIterables(apiIds, fromApi);

    final List<AskedService> loaded = <AskedService>[];
    for (final String id in ids) {
      if (isApiId(id)) {
        final AskedService? request = byApiId[id];
        if (request != null && !request.customerBlockedByCaller) loaded.add(request);
        continue;
      }
      // 'customerPhone|date'. An id that does not split is not one this build
      // wrote; skip it rather than crash the whole list on it.
      final int separator = id.indexOf('|');
      if (separator <= 0 || separator == id.length - 1) continue;
      final String customerPhone = id.substring(0, separator);
      final String date = id.substring(separator + 1);

      if (BlockedUsers.instance.contains(customerPhone)) continue;

      try {
        final AskedService? request = await _usersCubit.usersFirestore
            .fetchAskedService(
                customerPhone: customerPhone, serviceDate: date);
        if (request == null) {
          // The owner withdrew it. Cleaned out of the store so this miss is
          // not paid for again on every future open.
          await SavedRequests.instance.unsave(
            id,
            ownerPhone: _usersCubit.phone,
          );
          continue;
        }
        loaded.add(request);
      } catch (_) {
        // A transient failure keeps the bookmark; the request is simply not
        // shown this time.
        continue;
      }
    }

    if (!mounted) return;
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
