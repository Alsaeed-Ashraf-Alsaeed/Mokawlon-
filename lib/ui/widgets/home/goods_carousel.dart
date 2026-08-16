import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/good_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:real_state/ui/pages/full_good_page.dart';
import 'package:real_state/ui/widgets/home/animations.dart';
import 'package:real_state/ui/widgets/home/home_style.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart';
import 'package:real_state/ui/widgets/home/section_header.dart';

/// "معرض المنتجات" carousel.
class GoodsCarousel extends StatelessWidget {
  const GoodsCarousel({super.key, this.onAddGood});

  /// Optional call to action shown when nothing is on sale yet.
  final VoidCallback? onAddGood;

  static double get _cardHeight => 128.h;

  @override
  Widget build(BuildContext context) {
    return BlocBuilder<UsersCubit, UserStates>(
      buildWhen: (previous, current) => current is UserGoodsStates,
      builder: (context, states) {
        if (states is! UserGoodsStates) {
          return SkeletonCarousel(height: _cardHeight, itemWidth: 104.w);
        }

        final List<GoodModel> goods = states.goods;
        if (goods.isEmpty) {
          return SectionPlaceholder(
            height: _cardHeight,
            message: 'لا توجد منتجات معروضة حاليا',
            icon: Icons.sell_outlined,
            actionText: onAddGood == null ? null : 'إضافه سلعة للبيع',
            onAction: onAddGood,
          );
        }

        return SizedBox(
          height: _cardHeight,
          child: ListView.separated(
            reverse: true,
            scrollDirection: Axis.horizontal,
            padding: EdgeInsets.symmetric(horizontal: HomeStyle.pagePaddingH),
            itemCount: goods.length,
            separatorBuilder: (ctx, idx) => SizedBox(width: 12.w),
            itemBuilder: (ctx, idx) => EntranceAnimation(
              index: idx,
              child: _GoodCard(good: goods[idx]),
            ),
          ),
        );
      },
    );
  }
}

class _GoodCard extends StatelessWidget {
  const _GoodCard({required this.good});

  final GoodModel good;

  @override
  Widget build(BuildContext context) {
    final double width = 104.w;
    final double height = 124.h;

    return PressableCard(
      onTap: () {
        Navigator.of(context).push(
          MaterialPageRoute(builder: (ctx) => FullGoodPage(good: good)),
        );
      },
      child: Container(
        width: width,
        height: height,
        clipBehavior: Clip.antiAlias,
        decoration: HomeStyle.card(),
        child: Stack(
          fit: StackFit.expand,
          children: [
            RemoteImage(
              url: good.imagesUrl,
              width: width,
              height: height,
              fallbackIcon: Icons.sell_outlined,
            ),
            Positioned(
              left: 0,
              right: 0,
              bottom: 0,
              child: Container(
                padding: EdgeInsets.symmetric(horizontal: 4.w, vertical: 5.h),
                decoration: BoxDecoration(
                  color: Colors.black.withValues(alpha: 0.72),
                ),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.center,
                  children: [
                    Text(
                      good.name,
                      overflow: TextOverflow.ellipsis,
                      textAlign: TextAlign.center,
                      style: MyStyles.textMedium.copyWith(fontSize: 10.r),
                    ),
                    SizedBox(height: 2.h),
                    Text(
                      good.price,
                      overflow: TextOverflow.ellipsis,
                      textAlign: TextAlign.center,
                      style: MyStyles.textMedium.copyWith(fontSize: 10.r),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
