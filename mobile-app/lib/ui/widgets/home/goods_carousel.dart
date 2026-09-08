// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/good_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/ui/pages/full_good_page.dart';
import 'package:real_state/ui/widgets/good_card.dart';
import 'package:real_state/ui/widgets/home/animations.dart';
import 'package:real_state/ui/widgets/home/home_style.dart';
import 'package:real_state/ui/widgets/home/section_header.dart';

/// "معرض المنتجات" carousel.
class GoodsCarousel extends StatelessWidget {
  const GoodsCarousel({super.key, this.onAddGood});

  /// Optional call to action shown when nothing is on sale yet.
  final VoidCallback? onAddGood;

  /// Matches `GoodCard`'s own height, in the same unit it uses.
  ///
  /// This row hands each card a tight height, so a value measured in `.h` while
  /// the card measured itself in `.w` meant the two disagreed by the display's
  /// aspect ratio — the carousel happened to be the roomier of the two here,
  /// which is why the overflow only ever showed up in the vertical listing.
  /// Must match `GoodCard`'s own fixed height. Deliberately *not* trimmed
  /// when the feed was tightened: that figure is a fix for a real overflow —
  /// see the long note on `height:` in `good_card.dart` — and the room the
  /// fold needed was found in the chrome instead.
  static double get _cardHeight => 138.w;

  @override
  Widget build(BuildContext context) {
    return BlocBuilder<UsersCubit, UserStates>(
      buildWhen: (previous, current) => current is UserGoodsStates,
      builder: (context, states) {
        if (states is! UserGoodsStates) {
          return SkeletonCarousel(height: _cardHeight, itemWidth: 260.w);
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
            // Not reversed: RTL already lays this out from the right. See `locale:` in main.dart.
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
    return SizedBox(
      width: 260.w,
      child: GoodCard(
        good: good,
        onTap: () => Navigator.of(context).push(
          MaterialPageRoute<void>(builder: (ctx) => FullGoodPage(good: good)),
        ),
      ),
    );
  }
}
