// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/listing_model.dart';
import '../../../logic/listings_cubit/listings_cubit.dart';
import '../../../logic/listings_cubit/listings_states.dart';
import '../../pages/listing_page.dart';
import '../home/animations.dart';
import '../home/home_style.dart';
import '../home/section_header.dart';
import 'listing_card.dart';

/// «سوق المواد والمعدات» on the home feed.
///
/// ## What it replaces
///
/// `GoodsCarousel`, which read `UsersCubit`'s goods list — so the marketplace
/// shared its paging state with chats, ideas and profiles, and a goods fetch
/// rebuilt screens with nothing to do with goods. It also drew unreviewed
/// content: every listing appeared the moment it was written.
///
/// Six listings, one cached page, paid once per cold start. The cubit filters
/// out anything paused, sold or expired before this ever sees it.
class ListingsCarousel extends StatelessWidget {
  const ListingsCarousel({super.key, this.onAddListing});

  /// Optional call to action shown when nothing is on offer yet.
  final VoidCallback? onAddListing;

  /// Matches [kListingCardHeight], in the same unit the card measures itself
  /// in. A value in `.h` against a card in `.w` disagrees by the display's
  /// aspect ratio, which is exactly the overflow the goods carousel carried.
  static double _cardHeight(BuildContext context) => listingCardHeight(context);

  @override
  Widget build(BuildContext context) {
    return BlocBuilder<ListingsCubit, ListingsStates>(
      buildWhen: (ListingsStates previous, ListingsStates current) =>
          current is ListingsStripState,
      builder: (BuildContext context, ListingsStates current) {
        // The strip held, not the cubit's state: built again after the market board was read, the
        // state is the board's, and this drew its skeleton until the next strip ([ListingsCubit.strip]).
        final ListingsStripState? state = context.read<ListingsCubit>().strip;
        if (state == null || state.loading) {
          return SkeletonCarousel(height: _cardHeight(context), itemWidth: 260.w);
        }
        if (state.isEmpty) {
          return SectionPlaceholder(
            height: _cardHeight(context),
            message: 'لا توجد عروض في السوق حالياً',
            icon: Icons.inventory_2_outlined,
            actionText: onAddListing == null ? null : 'أضف عرضاً للسوق',
            onAction: onAddListing,
          );
        }
        return SizedBox(
          height: _cardHeight(context),
          child: ListView.separated(
            // Not reversed: RTL already lays this out from the right. See
            // `locale:` in main.dart.
            scrollDirection: Axis.horizontal,
            padding: EdgeInsets.symmetric(horizontal: HomeStyle.pagePaddingH),
            itemCount: state.listings.length,
            separatorBuilder: (BuildContext ctx, int idx) =>
                SizedBox(width: 12.w),
            itemBuilder: (BuildContext ctx, int idx) {
              final Listing listing = state.listings[idx];
              return EntranceAnimation(
                index: idx,
                child: ListingCard(
                  listing: listing,
                  width: 260.w,
                  onTap: () => openListingPage(ctx, listing),
                ),
              );
            },
          ),
        );
      },
    );
  }
}
