import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:real_state/ui/pages/workers_page.dart';
import 'package:real_state/ui/widgets/home/home_style.dart';

/// Horizontal list of the service categories (`jobs`).
class ServicesCarousel extends StatelessWidget {
  const ServicesCarousel({super.key});

  @override
  Widget build(BuildContext context) {
    final UsersCubit usersCubit = context.read<UsersCubit>();

    return SizedBox(
      height: 62.h,
      child: ListView.separated(
        reverse: true,
        scrollDirection: Axis.horizontal,
        padding: EdgeInsets.symmetric(horizontal: HomeStyle.pagePaddingH),
        itemCount: jobs.length,
        separatorBuilder: (ctx, idx) => SizedBox(width: 10.w),
        itemBuilder: (ctx, idx) => InkWell(
          borderRadius: BorderRadius.circular(HomeStyle.chipRadius),
          onTap: () {
            Navigator.of(context).push(
              MaterialPageRoute(
                builder: (ctx) => BlocProvider.value(
                  value: usersCubit,
                  child: WorkersPage(job: jobs[idx]),
                ),
              ),
            );
          },
          child: Container(
            width: 104.w,
            clipBehavior: Clip.antiAlias,
            alignment: Alignment.center,
            padding: EdgeInsets.symmetric(horizontal: 6.w),
            decoration: HomeStyle.card(
              image: HomeStyle.texture,
              radius: HomeStyle.chipRadius,
            ),
            child: Text(
              jobs[idx],
              style: MyStyles.textMedium.copyWith(fontSize: 13.r),
              textAlign: TextAlign.center,
            ),
          ),
        ),
      ),
    );
  }
}
