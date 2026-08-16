import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_rating_bar/flutter_rating_bar.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_styled_toast/flutter_styled_toast.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/main.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:real_state/ui/pages/each_worker_page.dart';
import 'package:real_state/ui/widgets/home/animations.dart';
import 'package:real_state/ui/widgets/contractor_card.dart';
import 'package:real_state/ui/widgets/home/home_style.dart';
import 'package:real_state/ui/widgets/home/recently_viewed.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart';
import 'package:real_state/ui/widgets/home/section_header.dart';

/// "الأفضل تَقْيِيمَا" carousel.
class RatedWorkersCarousel extends StatelessWidget {
  const RatedWorkersCarousel({super.key, this.onBrowse});

  /// Optional call to action shown when no contractor is available yet.
  final VoidCallback? onBrowse;

  static double get _cardHeight => 210.h;

  @override
  Widget build(BuildContext context) {
    return BlocBuilder<UsersCubit, UserStates>(
      buildWhen: (previous, current) => current is WorkersByRatingStates,
      builder: (context, states) {
        if (states is! WorkersByRatingStates) {
          return SkeletonCarousel(height: _cardHeight, itemWidth: 250.w);
        }

        final List<UserModel> workers = states.workersByRating;
        if (workers.isEmpty) {
          return SectionPlaceholder(
            height: _cardHeight,
            message: 'لا يوجد مقاولون لعرضهم حاليا',
            icon: Icons.engineering_outlined,
            actionText: onBrowse == null ? null : 'تصفح الخدمات',
            onAction: onBrowse,
          );
        }

        return SizedBox(
          height: _cardHeight,
          child: ListView.separated(
            reverse: true,
            scrollDirection: Axis.horizontal,
            padding: EdgeInsets.symmetric(horizontal: HomeStyle.pagePaddingH),
            itemCount: workers.length,
            separatorBuilder: (ctx, idx) => SizedBox(width: 12.w),
            itemBuilder: (ctx, idx) => EntranceAnimation(
              index: idx,
              child: _RatedWorkerCard(worker: workers[idx]),
            ),
          ),
        );
      },
    );
  }
}

class _RatedWorkerCard extends StatelessWidget {
  const _RatedWorkerCard({required this.worker});

  final UserModel worker;

  @override
  Widget build(BuildContext context) {
    return ContractorCard(
      worker: worker,
      width: 250.w,
      onTap: () {
        if (isGuestUser) {
          showToast('الرجاء تسجيل الدخول للوصول إلى هذه الصفحة',
              context: context);
          return;
        }
        Navigator.of(context).push(
          MaterialPageRoute<void>(
            builder: (ctx) => EachWorkerPage(worker: worker),
          ),
        );
      },
    );
  }
}
