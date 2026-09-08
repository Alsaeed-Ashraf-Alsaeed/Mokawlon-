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
      _requests = _requests.where((AskedService r) {
        final String id = SavedRequests.idFor(
          customerPhone: r.customerPhone,
          date: r.date,
        );
        return SavedRequests.instance.contains(id);
      }).toList();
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
