// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/models/asked_service_model.dart';
import '../../logic/favourites/saved_contractors.dart';
import '../../logic/moderation/blocked_users.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../main.dart' show isGuestUser, userPhone;
import '../../styles/app_theme.dart';
import '../widgets/empty_state.dart';
import '../widgets/home/animations.dart';
import '../widgets/project_card.dart';
import 'full_asked_service_page.dart';

/// "الطلبات المحفوظة" — the projects this device has bookmarked.
///
/// Built exactly like [SavedContractorsPage] and costed the same way: the
/// bookmark list is a set of `customerPhone|date` ids held locally, so opening
/// this screen costs **one read per saved request and nothing else** — no
/// query, no index, no cursor. Ids rather than copies for the same reason too:
/// a request whose owner edits it, closes it or gets more offers shows up here
/// current, not frozen as it was on the evening it was saved.
///
/// A request whose owner has since deleted it is dropped from the list — and
/// from the store, so it is not re-fetched on every open forever.
///
/// On an API build the ids are the API's own, and each is one D2 read through
/// the board's seam: a project no longer shown — withdrawn, rejected, its
/// customer gone — answers nothing and is dropped the same way. A blocked
/// customer's project is NOT skipped there: the row names no customer, and the
/// block list is keyed by phone until blocks come to the API (M1–M3) — D1
/// leaves such projects off the board, D2 opens them.
class SavedRequestsPage extends StatefulWidget {
  const SavedRequestsPage({Key? key}) : super(key: key);

  @override
  State<SavedRequestsPage> createState() => _SavedRequestsPageState();
}

/// The API's ids are uuids; a Firestore one is `customerPhone|date`.
final RegExp _apiId =
    RegExp(r'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$', caseSensitive: false);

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

  Future<void> _load() async {
    final List<String> ids = SavedRequests.instance.all;
    if (ids.isEmpty) {
      setState(() {
        _requests = <AskedService>[];
        _loading = false;
      });
      return;
    }

    final List<AskedService> loaded = <AskedService>[];
    for (final String id in ids) {
      // The API's id: one D2 read (`loadBoardProject`). Nothing back means the
      // project is no longer shown, and the bookmark goes, here and on the server.
      if (_apiId.hasMatch(id)) {
        try {
          final AskedService? request = await _usersCubit.loadBoardProject(id);
          if (request == null) {
            await SavedRequests.instance.unsave(
              id,
              ownerPhone: isGuestUser ? '' : (userPhone ?? ''),
            );
            continue;
          }
          loaded.add(request);
        } catch (_) {
          // A transient failure keeps the bookmark, as below.
        }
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
