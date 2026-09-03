import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/ui/pages/full_asked_service_page.dart';
import 'package:real_state/ui/widgets/home/animations.dart';
import 'package:real_state/ui/widgets/home/home_style.dart';
import 'package:real_state/ui/widgets/home/section_header.dart';
import 'package:real_state/ui/widgets/project_card.dart';

/// "المشاريع المعروضة" carousel (customer requests).
class AskedServicesCarousel extends StatelessWidget {
  const AskedServicesCarousel({super.key, this.onCreateRequest});

  /// Optional call to action shown when nothing has been published yet.
  final VoidCallback? onCreateRequest;

  // Sized to the card's own content — header, three lines of description,
  // a chip row, the footer — rather than to the tallest one that could exist.
  // The footer is pinned to the bottom of the card now, so a short request no
  // longer floats its divider halfway up an oversized box.
  /// Sized to the compact card's own content — header row, three lines of
  /// description, footer — with the slack taken out. Was 176.h, which left a
  /// visible band of nothing under the footer rule on a small phone.
  static double get _cardHeight => 150.h;

  @override
  Widget build(BuildContext context) {
    return BlocBuilder<UsersCubit, UserStates>(
      buildWhen: (previous, current) => current is CustomersAskedServices,
      builder: (context, states) {
        if (states is! CustomersAskedServices) {
          return SkeletonCarousel(height: _cardHeight, itemWidth: 250.w);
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
            // Not reversed: RTL already lays this out from the right. See `locale:` in main.dart.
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

    return ProjectCard(
      askedService: askedService,
      width: 250.w,
      compact: true,
      // Open to guests, for the reasons set out on the same tap handler in
      // `workers_page.dart`. [FullAskedServcePoge] already expects one: its
      // `_isOwner` is false for a guest, the edit and delete controls are
      // hidden, and [ApplicationsSection] renders empty rather than reading
      // quotes the rules would refuse.
      onTap: () {
        Navigator.of(context).push(
          MaterialPageRoute<void>(
            builder: (ctx) => BlocProvider.value(
              value: usersCubit,
              child: FullAskedServcePoge(askedService: askedService),
            ),
          ),
        );
      },
    );
  }
}
