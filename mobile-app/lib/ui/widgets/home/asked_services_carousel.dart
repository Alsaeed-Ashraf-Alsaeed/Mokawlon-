// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/ui/pages/full_asked_service_page.dart';
import 'package:real_state/ui/widgets/card_text_growth.dart';
import 'package:real_state/ui/widgets/home/animations.dart';
import 'package:real_state/ui/widgets/home/home_style.dart';
import 'package:real_state/ui/widgets/home/section_header.dart';
import 'package:real_state/ui/widgets/project_card.dart';

/// "المشاريع المعروضة" carousel (customer requests).
class AskedServicesCarousel extends StatelessWidget {
  const AskedServicesCarousel({super.key, this.onCreateRequest});

  /// Optional call to action shown when nothing has been published yet.
  final VoidCallback? onCreateRequest;

  /// Tall enough for the card that has everything on it.
  ///
  /// The carousel gives every card the same height, so this has to clear the
  /// *fullest* one: header row, three lines of description, the chip row, the
  /// divider and the footer. 150.h cleared only the cards without a chip row,
  /// and the difference is not hypothetical — a request carrying a budget or
  /// photographs grows that row, and the home screen answered with
  /// "BOTTOM OVERFLOWED BY 28 PIXELS" across the card.
  ///
  /// It stayed hidden because the requests already in the database predate
  /// budgets and site photos, so none of them grew the row. The first request
  /// posted with both — through the ordinary flow, nothing unusual about it —
  /// broke the home screen for everybody.
  ///
  /// Nothing is wasted on a short card: the description is `Expanded`, so it
  /// takes the slack, and the footer stays pinned to the bottom.
  ///
  /// It grows with the phone's text size by [kRequestCarouselGrowth] a step ([cardTextGrowth]). Fullest is the widest
  /// value each field takes, not a typical one: urgent, a budget of 100,000,000 to 100,000,000, the longest type and a
  /// long district, three long trades, 12 offers, six photos, the stale line, a long first name. Measured for design B
  /// (the owner, 15 Nov 2026) in the phone's font, 270.w wide, two description lines and a two-line title: 232 design
  /// units at 320 wide, 251 at 360 and 261 at 411 at the default size; 386, 422 and 452 at 2.0. The fit test's own frame
  /// (project_card_trades_fit_test.dart, «THE FULLEST CARD») needed 268 at 411, so the default was 270.h and the step 190.
  /// The board card's photo and «موعد البدء» (the owner's «A», 15 Nov 2026) add a line of counts on the fullest card
  /// («البدء: خلال ٣ أشهر», the longest choice): the same test then needed 283 and a step of 210 (205 cut the
  /// description to one line at 411, ×2.0), so the default is 285.h and the step 215. The photo itself costs no height:
  /// it sits beside the description and is left out where the description's room is under 40.
  /// Design «E» (the owner, 15 Nov 2026: «projects card to high», the poster's row removed, one grey last line with the
  /// age at its end): the same test then needed 260 and a step of 260 (258 cut the description to one line at 411, ×2.0,
  /// where the age and the save button leave the counts less room and they wrap), so 262.h and 265: shorter at the
  /// default size (285 before), taller only at the largest text.
  static double cardHeight(BuildContext context) => 262.h + cardTextGrowth(context, kRequestCarouselGrowth.h);

  /// How far the carousel's height grows for each step of text size above the default; measured as
  /// the most the fullest card needs.
  static const double kRequestCarouselGrowth = 265;

  @override
  Widget build(BuildContext context) {
    return BlocBuilder<UsersCubit, UserStates>(
      buildWhen: (previous, current) => current is CustomersAskedServices,
      builder: (context, current) {
        // The list held, not the cubit's state ([UsersCubit.heldRequests]).
        final CustomersAskedServices? states = context.read<UsersCubit>().heldRequests;
        if (states == null) {
          return SkeletonCarousel(height: cardHeight(context), itemWidth: 270.w);
        }

        final List<AskedService> askedServices = states.askedServices;
        if (askedServices.isEmpty) {
          return SectionPlaceholder(
            height: cardHeight(context),
            message: 'لا توجد مشاريع معروضة حاليا',
            icon: Icons.home_repair_service_outlined,
            actionText: onCreateRequest == null ? null : 'أنشر طلبك',
            onAction: onCreateRequest,
          );
        }

        return SizedBox(
          height: cardHeight(context),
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
      width: 270.w,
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
