import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_styled_toast/flutter_styled_toast.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/good_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:real_state/ui/pages/each_worker_page.dart';
import 'package:real_state/ui/pages/full_asked_service_page.dart';
import 'package:real_state/ui/pages/full_good_page.dart';
import 'package:real_state/ui/widgets/home/animations.dart';
import 'package:real_state/ui/widgets/home/home_style.dart';
import 'package:real_state/ui/widgets/home/recently_viewed.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart';

/// Quick-find box at the top of the feed.
class FeedSearchField extends StatelessWidget {
  const FeedSearchField({
    super.key,
    required this.controller,
    required this.onChanged,
    required this.onClear,
  });

  final TextEditingController controller;
  final ValueChanged<String> onChanged;
  final VoidCallback onClear;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(
        HomeStyle.pagePaddingH,
        12.h,
        HomeStyle.pagePaddingH,
        4.h,
      ),
      child: Container(
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(14.r),
          boxShadow: HomeStyle.softShadow,
        ),
        child: TextField(
          controller: controller,
          onChanged: onChanged,
          textDirection: TextDirection.rtl,
          textAlign: TextAlign.right,
          textInputAction: TextInputAction.search,
          style: TextStyle(fontSize: 14.r, color: Colors.black87),
          decoration: InputDecoration(
            border: InputBorder.none,
            contentPadding:
                EdgeInsets.symmetric(horizontal: 12.w, vertical: 12.h),
            hintText: 'ابحث عن مقاول أو خدمة أو منتج',
            hintTextDirection: TextDirection.rtl,
            hintStyle: TextStyle(fontSize: 13.r, color: Colors.black38),
            suffixIcon: Icon(Icons.search, color: MyStyles.c2, size: 22.r),
            prefixIcon: controller.text.isEmpty
                ? null
                : IconButton(
                    onPressed: onClear,
                    icon: Icon(Icons.close, size: 18.r, color: Colors.black45),
                  ),
          ),
        ),
      ),
    );
  }
}

/// Client-side results over everything already loaded into the cubit - no
/// extra Firestore reads.
class FeedSearchResults extends StatelessWidget {
  const FeedSearchResults({super.key, required this.query});

  final String query;

  @override
  Widget build(BuildContext context) {
    final UsersCubit usersCubit = context.read<UsersCubit>();
    final String q = query.trim().toLowerCase();

    final List<UserModel> workers = usersCubit.workersByRating
        .where((w) =>
            w.name.toLowerCase().contains(q) ||
            w.services.any((s) => s.toString().toLowerCase().contains(q)))
        .take(12)
        .toList();

    final List<GoodModel> goods = usersCubit.goods
        .where((g) =>
            g.name.toLowerCase().contains(q) ||
            g.user.toLowerCase().contains(q))
        .take(12)
        .toList();

    final List<AskedService> requests = usersCubit.askedServices
        .where((s) =>
            s.serviceDetails.toLowerCase().contains(q) ||
            s.customerName.toLowerCase().contains(q))
        .take(12)
        .toList();

    if (workers.isEmpty && goods.isEmpty && requests.isEmpty) {
      return Padding(
        padding: EdgeInsets.symmetric(
          horizontal: HomeStyle.pagePaddingH,
          vertical: 40.h,
        ),
        child: Column(
          children: [
            Icon(
              Icons.search_off,
              size: 44.r,
              color: MyStyles.c2.withValues(alpha: 0.6),
            ),
            SizedBox(height: 10.h),
            Text(
              'لا توجد نتائج مطابقة',
              textAlign: TextAlign.center,
              style: HomeStyle.emptyState,
            ),
          ],
        ),
      );
    }

    int index = 0;
    final List<Widget> children = <Widget>[];

    if (workers.isNotEmpty) {
      children.add(_groupTitle('المقاولون'));
      for (final UserModel worker in workers) {
        children.add(
          EntranceAnimation(
            index: index++,
            horizontal: false,
            child: _ResultTile(
              title: worker.name,
              subtitle: worker.services.join('  *  '),
              imageUrl: worker.imageUrl,
              fallbackAsset: 'assets/images/default.png',
              onTap: () {
                if (isGuestUser) {
                  showToast('الرجاء تسجيل الدخول للوصول إلى هذه الصفحة',
                      context: context);
                  return;
                }
                RecentlyViewedStore.record(worker);
                Navigator.of(context).push(
                  MaterialPageRoute(
                    builder: (ctx) => EachWorkerPage(worker: worker),
                  ),
                );
              },
            ),
          ),
        );
      }
    }

    if (goods.isNotEmpty) {
      children.add(_groupTitle('معرض المنتجات'));
      for (final GoodModel good in goods) {
        children.add(
          EntranceAnimation(
            index: index++,
            horizontal: false,
            child: _ResultTile(
              title: good.name,
              subtitle: good.price,
              imageUrl: good.imagesUrl,
              fallbackIcon: Icons.sell_outlined,
              onTap: () {
                Navigator.of(context).push(
                  MaterialPageRoute(
                    builder: (ctx) => FullGoodPage(good: good),
                  ),
                );
              },
            ),
          ),
        );
      }
    }

    if (requests.isNotEmpty) {
      children.add(_groupTitle('المشاريع المعروضة'));
      for (final AskedService request in requests) {
        children.add(
          EntranceAnimation(
            index: index++,
            horizontal: false,
            child: _ResultTile(
              title: request.customerName,
              subtitle: request.serviceDetails,
              imageUrl: request.customerImageUrl,
              fallbackAsset: 'assets/images/owner1.png',
              onTap: () {
                if (isGuestUser) {
                  showToast('الرجاء تسجيل الدخول للوصول إلى هذه الصفحة',
                      context: context);
                  return;
                }
                Navigator.of(context).push(
                  MaterialPageRoute(
                    builder: (ctx) => BlocProvider.value(
                      value: usersCubit,
                      child: FullAskedServcePoge(askedService: request),
                    ),
                  ),
                );
              },
            ),
          ),
        );
      }
    }

    return Column(children: children);
  }

  Widget _groupTitle(String title) {
    return Padding(
      padding: EdgeInsets.fromLTRB(
        HomeStyle.pagePaddingH,
        16.h,
        HomeStyle.pagePaddingH,
        6.h,
      ),
      child: Text(
        title,
        textAlign: TextAlign.end,
        style: HomeStyle.sectionTitle.copyWith(fontSize: 15.r),
      ),
    );
  }
}

class _ResultTile extends StatelessWidget {
  const _ResultTile({
    required this.title,
    required this.subtitle,
    required this.imageUrl,
    required this.onTap,
    this.fallbackAsset,
    this.fallbackIcon,
  });

  final String title;
  final String subtitle;
  final String imageUrl;
  final VoidCallback onTap;
  final String? fallbackAsset;
  final IconData? fallbackIcon;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.symmetric(
        horizontal: HomeStyle.pagePaddingH,
        vertical: 4.h,
      ),
      child: PressableCard(
        onTap: onTap,
        child: Container(
          padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 10.h),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(14.r),
            boxShadow: HomeStyle.softShadow,
          ),
          child: Row(
            children: [
              Icon(
                Icons.arrow_back_ios_new,
                size: 12.r,
                color: MyStyles.c2.withValues(alpha: 0.5),
              ),
              const Expanded(child: SizedBox()),
              Flexible(
                flex: 4,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      title,
                      textAlign: TextAlign.end,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: MyStyles.textsmall.copyWith(
                        color: MyStyles.c2,
                        fontSize: 13.r,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                    if (subtitle.trim().isNotEmpty) ...[
                      SizedBox(height: 2.h),
                      Text(
                        subtitle,
                        textAlign: TextAlign.end,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: MyStyles.textsmall.copyWith(
                          color: Colors.black54,
                          fontSize: 11.r,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
              SizedBox(width: 10.w),
              ClipRRect(
                borderRadius: BorderRadius.circular(10.r),
                child: RemoteImage(
                  url: imageUrl,
                  width: 44.r,
                  height: 44.r,
                  fallbackAsset: fallbackAsset,
                  fallbackIcon: fallbackIcon,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
