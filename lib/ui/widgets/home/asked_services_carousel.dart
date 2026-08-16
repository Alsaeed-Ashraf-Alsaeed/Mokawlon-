import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_styled_toast/flutter_styled_toast.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/main.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:real_state/ui/pages/full_asked_service_page.dart';
import 'package:real_state/ui/widgets/home/animations.dart';
import 'package:real_state/ui/widgets/home/home_style.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart';
import 'package:real_state/ui/widgets/home/section_header.dart';

/// "المشاريع المعروضة" carousel (customer requests).
class AskedServicesCarousel extends StatelessWidget {
  const AskedServicesCarousel({super.key, this.onCreateRequest});

  /// Optional call to action shown when nothing has been published yet.
  final VoidCallback? onCreateRequest;

  static double get _cardHeight => 150.h;

  @override
  Widget build(BuildContext context) {
    return BlocBuilder<UsersCubit, UserStates>(
      buildWhen: (previous, current) => current is CustomersAskedServices,
      builder: (context, states) {
        if (states is! CustomersAskedServices) {
          return SkeletonCarousel(height: _cardHeight, itemWidth: 160.w);
        }

        final List<AskedService> askedServices = states.askedServices;
        if (askedServices.isEmpty) {
          return SectionPlaceholder(
            height: _cardHeight,
            message: 'لا توجد مشاريع معروضة حاليا',
            icon: Icons.home_repair_service_outlined,
            actionText: onCreateRequest == null ? null : 'أنشر طلبك',
            onAction: onCreateRequest,
          );
        }

        return SizedBox(
          height: _cardHeight,
          child: ListView.separated(
            reverse: true,
            scrollDirection: Axis.horizontal,
            padding: EdgeInsets.symmetric(horizontal: HomeStyle.pagePaddingH),
            itemCount: askedServices.length,
            separatorBuilder: (ctx, idx) => SizedBox(width: 12.w),
            itemBuilder: (ctx, idx) => EntranceAnimation(
              index: idx,
              child: _AskedServiceCard(askedService: askedServices[idx]),
            ),
          ),
        );
      },
    );
  }
}

class _AskedServiceCard extends StatelessWidget {
  const _AskedServiceCard({required this.askedService});

  final AskedService askedService;

  @override
  Widget build(BuildContext context) {
    final UsersCubit usersCubit = context.read<UsersCubit>();

    return PressableCard(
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
              child: FullAskedServcePoge(askedService: askedService),
            ),
          ),
        );
      },
      child: Container(
        width: 160.w,
        clipBehavior: Clip.antiAlias,
        padding: EdgeInsets.all(8.r),
        decoration: HomeStyle.card(image: HomeStyle.texture),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          crossAxisAlignment: CrossAxisAlignment.center,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.center,
              children: [
                Expanded(
                  child: Text(
                    askedService.customerName,
                    style: MyStyles.textsmall.copyWith(fontSize: 12.r),
                    textAlign: TextAlign.end,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
                SizedBox(width: 6.w),
                RemoteAvatar(
                  url: askedService.customerImageUrl,
                  radius: 18.r,
                  backgroundColor: Colors.black54,
                  fallbackAsset: 'assets/images/owner1.png',
                ),
              ],
            ),
            SizedBox(height: 8.h),
            Expanded(
              child: Container(
                width: double.infinity,
                padding: EdgeInsets.all(6.r),
                decoration: BoxDecoration(
                  color: Colors.black.withValues(alpha: 0.28),
                  borderRadius: BorderRadius.circular(10.r),
                ),
                child: Text(
                  askedService.serviceDetails,
                  style: MyStyles.textsmall.copyWith(fontSize: 12.r),
                  textAlign: TextAlign.end,
                  overflow: TextOverflow.ellipsis,
                  maxLines: 3,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
