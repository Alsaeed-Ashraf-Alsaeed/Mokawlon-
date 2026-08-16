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
import 'package:real_state/ui/widgets/home/home_style.dart';
import 'package:real_state/ui/widgets/home/recently_viewed.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart';
import 'package:real_state/ui/widgets/home/section_header.dart';

/// "الأفضل تَقْيِيمَا" carousel.
class RatedWorkersCarousel extends StatelessWidget {
  const RatedWorkersCarousel({super.key, this.onBrowse});

  /// Optional call to action shown when no contractor is available yet.
  final VoidCallback? onBrowse;

  static double get _cardHeight => 196.h;

  @override
  Widget build(BuildContext context) {
    return BlocBuilder<UsersCubit, UserStates>(
      buildWhen: (previous, current) => current is WorkersByRatingStates,
      builder: (context, states) {
        if (states is! WorkersByRatingStates) {
          return SkeletonCarousel(height: _cardHeight, itemWidth: 172.w);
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

  /// Null when the worker has no usable rating (no assessments, a null
  /// `commulativeRating`, or a NaN value - all of which used to crash).
  double? get _rating {
    if (worker.assessments.isEmpty) return null;
    final double? value = worker.commulativeRating?.toDouble();
    if (value == null || value.isNaN) return null;
    return value.clamp(0.0, 5.0);
  }

  @override
  Widget build(BuildContext context) {
    final double width = 172.w;
    final double height = 192.h;
    final double? rating = _rating;

    return PressableCard(
      onTap: () {
        if (isGuestUser) {
          showToast('الرجاء تسجيل الدخول للوصول إلى هذه الصفحة',
              context: context);
          return;
        }
        RecentlyViewedStore.record(worker);
        Navigator.of(context).push(
          MaterialPageRoute(builder: (ctx) => EachWorkerPage(worker: worker)),
        );
      },
      child: Container(
        width: width,
        height: height,
        clipBehavior: Clip.antiAlias,
        decoration: HomeStyle.card(
          color: const Color.fromRGBO(241, 237, 237, 1.0),
        ),
        child: Stack(
          fit: StackFit.expand,
          children: [
            RemoteImage(
              url: worker.imageUrl,
              width: width,
              height: height,
              fallbackAsset: 'assets/images/default.png',
            ),
            Positioned(
              left: 0,
              right: 0,
              bottom: 0,
              child: Container(
                padding: EdgeInsets.symmetric(horizontal: 6.w, vertical: 6.h),
                decoration: BoxDecoration(
                  color: Colors.black.withValues(alpha: 0.75),
                ),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.center,
                  children: [
                    Text(
                      worker.name,
                      overflow: TextOverflow.ellipsis,
                      style: MyStyles.textsmall.copyWith(fontSize: 13.r),
                    ),
                    SizedBox(height: 3.h),
                    Text(
                      worker.services.join('  *  '),
                      overflow: TextOverflow.ellipsis,
                      textAlign: TextAlign.center,
                      style: MyStyles.textsmall.copyWith(
                        color: Colors.white54,
                        fontSize: 12.r,
                      ),
                    ),
                    SizedBox(height: 4.h),
                    if (rating == null)
                      Text(
                        'لا يوجد تقيمات حتي الأن',
                        style: MyStyles.textsmall.copyWith(
                          color: Colors.orangeAccent,
                          fontSize: 13.r,
                        ),
                      )
                    else
                      Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Text(
                            '${rating.toStringAsPrecision(2)} ',
                            style: MyStyles.textsmall.copyWith(
                              color: Colors.orangeAccent,
                              fontSize: 14.r,
                            ),
                          ),
                          RatingBar.builder(
                            textDirection: TextDirection.rtl,
                            ignoreGestures: true,
                            initialRating: rating,
                            itemSize: 15.r,
                            unratedColor: Colors.white54,
                            minRating: 0,
                            direction: Axis.horizontal,
                            allowHalfRating: true,
                            itemCount: 5,
                            itemPadding:
                                const EdgeInsets.symmetric(horizontal: 2.0),
                            itemBuilder: (context, _) => Icon(
                              Icons.star,
                              color: Colors.amber,
                              size: 10.r,
                            ),
                            onRatingUpdate: (value) {},
                          ),
                        ],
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
