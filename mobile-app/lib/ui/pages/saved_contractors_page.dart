// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/models/company_model.dart';
import '../../logic/favourites/saved_contractors.dart';
import '../../logic/moderation/blocked_users.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../styles/app_theme.dart';
import '../widgets/contractor_card.dart';
import 'each_worker_page.dart';

/// "المفضلة" — the contractors this device has shortlisted.
///
/// The shortlist itself is just a set of phone numbers held locally, so opening
/// this screen costs **one read per saved contractor and nothing else** — no
/// query, no index, no cursor. That is the whole reason the list is stored as
/// ids rather than as denormalised copies: a contractor who changes their name,
/// rate or availability shows up here correct, instead of frozen as they were
/// on the day they were saved.
///
/// The reads are paid once and held in memory for the life of the screen.
class SavedContractorsPage extends StatefulWidget {
  const SavedContractorsPage({Key? key}) : super(key: key);

  @override
  State<SavedContractorsPage> createState() => _SavedContractorsPageState();
}

class _SavedContractorsPageState extends State<SavedContractorsPage> {
  late final UsersCubit _usersCubit;

  List<UserModel> _contractors = <UserModel>[];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _usersCubit = BlocProvider.of<UsersCubit>(context);
    _load();
    SavedContractors.instance.addListener(_onSavedChanged);
  }

  @override
  void dispose() {
    SavedContractors.instance.removeListener(_onSavedChanged);
    super.dispose();
  }

  /// Unsaving from a card here drops the row without re-reading anything.
  void _onSavedChanged() {
    if (!mounted) return;
    setState(() {
      _contractors = _contractors
          .where((UserModel c) => SavedContractors.instance.contains(c.phone))
          .toList();
    });
  }

  Future<void> _load() async {
    final List<String> phones = SavedContractors.instance.all;
    if (phones.isEmpty) {
      setState(() {
        _contractors = <UserModel>[];
        _loading = false;
        _error = null;
      });
      return;
    }

    try {
      final List<UserModel> loaded = <UserModel>[];
      for (final String phone in phones) {
        // A contractor who has since deleted their account, or who the user has
        // since blocked, is skipped rather than rendered as an empty card.
        if (BlockedUsers.instance.contains(phone)) continue;
        try {
          final UserModel worker =
              await _usersCubit.getEachWorkerDataFromCubit(phone);
          if (worker.phone.trim().isEmpty) continue;
          loaded.add(worker);
        } catch (_) {
          continue;
        }
      }
      if (!mounted) return;
      setState(() {
        _contractors = loaded;
        _loading = false;
        _error = null;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = 'تعذر تحميل المفضلة، حاول مرة أخرى';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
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
