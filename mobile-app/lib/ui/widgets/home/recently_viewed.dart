// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/shared.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:real_state/ui/pages/each_worker_page.dart';
import 'package:real_state/ui/widgets/home/animations.dart';
import 'package:real_state/ui/widgets/home/home_style.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// A contractor the user opened recently, cached locally.
class RecentContractor {
  const RecentContractor({
    required this.phone,
    required this.name,
    required this.imageUrl,
  });

  final String phone;
  final String name;
  final String imageUrl;

  Map<String, dynamic> toJson() =>
      {'phone': phone, 'name': name, 'imageUrl': imageUrl};

  factory RecentContractor.fromJson(Map<String, dynamic> json) =>
      RecentContractor(
        phone: (json['phone'] ?? '').toString(),
        name: (json['name'] ?? '').toString(),
        imageUrl: (json['imageUrl'] ?? '').toString(),
      );
}

/// "شوهد مؤخرا" - stored in shared_preferences only, so it costs no reads.
class RecentlyViewedStore {
  const RecentlyViewedStore._();

  static const String _key = 'recentlyViewedWorkers';
  static const int _max = 8;

  /// Bumped whenever the list changes so the feed row can refresh itself.
  static final ValueNotifier<int> revision = ValueNotifier<int>(0);

  static Future<List<RecentContractor>> load() async {
    try {
      final SharedPreferences pref = await SharedPreferences.getInstance();
      final List<String> raw = pref.getStringList(_key) ?? <String>[];
      return raw
          .map((e) => RecentContractor.fromJson(
              jsonDecode(e) as Map<String, dynamic>))
          .where((e) => e.phone.isNotEmpty)
          .toList();
    } catch (e) {
      return <RecentContractor>[];
    }
  }

  static Future<void> record(UserModel worker) async {
    try {
      final SharedPreferences pref = await SharedPreferences.getInstance();
      final List<String> raw = pref.getStringList(_key) ?? <String>[];
      final List<RecentContractor> current = raw
          .map((e) => RecentContractor.fromJson(
              jsonDecode(e) as Map<String, dynamic>))
          .where((e) => e.phone.isNotEmpty && e.phone != worker.phone)
          .toList();

      current.insert(
        0,
        RecentContractor(
          phone: worker.phone,
          name: worker.name,
          imageUrl: worker.imageUrl,
        ),
      );

      await pref.setStringList(
        _key,
        current
            .take(_max)
            .map((e) => jsonEncode(e.toJson()))
            .toList(growable: false),
      );
      revision.value++;
    } catch (e) {
      // Caching recents must never break navigation.
    }
  }
}

/// The horizontal row of recently viewed contractors shown on the feed.
class RecentlyViewedRow extends StatelessWidget {
  const RecentlyViewedRow({super.key});

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<int>(
      valueListenable: RecentlyViewedStore.revision,
      builder: (context, _, __) {
        return FutureBuilder<List<RecentContractor>>(
          future: RecentlyViewedStore.load(),
          builder: (context, snapshot) {
            final List<RecentContractor> items =
                snapshot.data ?? <RecentContractor>[];
            if (items.isEmpty) return const SizedBox.shrink();

            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                // Unlabelled, this row of faces read as decoration. Naming it
                // is what turns it into a way back to a contractor you were
                // just looking at.
                Padding(
                  padding: EdgeInsets.fromLTRB(
                    HomeStyle.pagePaddingH,
                    8.h,
                    HomeStyle.pagePaddingH,
                    6.h,
                  ),
                  child: Row(
                    children: <Widget>[
                      Icon(
                        Icons.history,
                        size: 15.r,
                        color: MyStyles.c2.withValues(alpha: 0.7),
                      ),
                      SizedBox(width: 6.w),
                      Text(
                        'شوهد مؤخرًا',
                        style: MyStyles.textsmall.copyWith(
                          color: Colors.black54,
                          fontSize: 12.r,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                    ],
                  ),
                ),
                SizedBox(
                  height: 92.h,
                  child: ListView.separated(
                    // Not reversed: RTL already lays this out from the right. See `locale:` in main.dart.
                    scrollDirection: Axis.horizontal,
                    padding: EdgeInsets.symmetric(
                        horizontal: HomeStyle.pagePaddingH),
                    itemCount: items.length,
                    separatorBuilder: (ctx, idx) => SizedBox(width: 12.w),
                    itemBuilder: (ctx, idx) => EntranceAnimation(
                      index: idx,
                      child: _RecentAvatar(contractor: items[idx]),
                    ),
                  ),
                ),
              ],
            );
          },
        );
      },
    );
  }
}

class _RecentAvatar extends StatefulWidget {
  const _RecentAvatar({required this.contractor});

  final RecentContractor contractor;

  @override
  State<_RecentAvatar> createState() => _RecentAvatarState();
}

class _RecentAvatarState extends State<_RecentAvatar> {
  bool loading = false;

  Future<void> _open() async {
    if (loading) return;
    setState(() => loading = true);
    try {
      final UserModel worker = await BlocProvider.of<UsersCubit>(context)
          .getEachWorkerDataFromCubit(widget.contractor.phone);
      if (!mounted) return;
      setState(() => loading = false);
      Navigator.of(context).push(
        MaterialPageRoute(builder: (ctx) => EachWorkerPage(worker: worker)),
      );
    } catch (e) {
      if (!mounted) return;
      setState(() => loading = false);
      showAlertToast('تعذر فتح صفحة المقاول', context);
    }
  }

  @override
  Widget build(BuildContext context) {
    return PressableCard(
      onTap: _open,
      child: SizedBox(
        width: 64.w,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Stack(
              alignment: Alignment.center,
              children: [
                RemoteAvatar(
                  url: widget.contractor.imageUrl,
                  radius: 26.r,
                  backgroundColor: Colors.black26,
                  fallbackAsset: 'assets/images/default.png',
                ),
                if (loading)
                  SizedBox(
                    width: 22.r,
                    height: 22.r,
                    child: const CircularProgressIndicator(
                      strokeWidth: 2,
                      color: Colors.white,
                    ),
                  ),
              ],
            ),
            SizedBox(height: 5.h),
            Text(
              widget.contractor.name,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              textAlign: TextAlign.center,
              style: MyStyles.textsmall.copyWith(
                color: MyStyles.c2,
                fontSize: 11.r,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
