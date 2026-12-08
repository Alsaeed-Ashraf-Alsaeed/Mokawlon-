// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/property_model.dart';
import '../../../logic/properties_cubit/properties_cubit.dart';
import '../../../logic/properties_cubit/properties_states.dart';
import '../../../logic/users_cubit/user_cubit.dart';
import '../../../shared.dart';
import '../../pages/property_page.dart';
import '../../pages/properties_page.dart';
import '../../pages/property_form_page.dart';
import '../home/animations.dart';
import '../home/home_style.dart';
import '../home/section_header.dart';
import 'property_card.dart';

/// قسم العقارات on the home screen: the newest live listings, directly below
/// the sponsored strip.
///
/// A horizontal browsing row of fixed-width cards, like the goods and ideas
/// carousels — NOT the sponsored `PageView`. The distinction is the one
/// `SponsoredAdCard`'s doc draws: an advertisement asks for a decision one at
/// a time; listings are inventory the reader scans many of at once.
///
/// Collapses to nothing when empty or failed, exactly like the sponsored
/// strip and for the same reason — this sits high on the home screen, and an
/// empty-state card there would push real content down in order to say
/// nothing. (The `SectionHeader` above it is drawn by `HomeFeedView` only
/// when this has content, via the same state.)
class PropertyStrip extends StatelessWidget {
  const PropertyStrip({super.key});

  @override
  Widget build(BuildContext context) {
    return BlocBuilder<PropertiesCubit, PropertiesStates>(
      buildWhen: (PropertiesStates previous, PropertiesStates current) =>
          current is PropertiesStripState,
      builder: (BuildContext context, PropertiesStates current) {
        // The strip held, not the cubit's state: built again after the board was read, the state is
        // the board's ([PropertiesCubit.strip]).
        final PropertiesStripState? state = context.read<PropertiesCubit>().strip;
        if (state == null || state.isEmpty) return const SizedBox.shrink();
        return SizedBox(
          height: propertyCardHeight(context),
          child: ListView.separated(
            // Not reversed: RTL already lays this out from the right.
            scrollDirection: Axis.horizontal,
            padding: EdgeInsets.symmetric(horizontal: HomeStyle.pagePaddingH),
            itemCount: state.properties.length,
            separatorBuilder: (BuildContext ctx, int idx) =>
                SizedBox(width: 12.w),
            itemBuilder: (BuildContext ctx, int idx) => EntranceAnimation(
              index: idx,
              child: PropertyCard(
                property: state.properties[idx],
                width: 250.w,
                onTap: () =>
                    openPropertyPage(context, state.properties[idx]),
              ),
            ),
          ),
        );
      },
    );
  }
}

/// Pushes the detail page with both cubits carried across — the route builds
/// outside this subtree, so `context.read` there would find neither.
void openPropertyPage(BuildContext context, Property property, {Widget? reviewBar, Future<Property?> Function(String id)? moderatorRow}) {
  final PropertiesCubit properties = context.read<PropertiesCubit>();
  final UsersCubit users = context.read<UsersCubit>();
  Navigator.of(context).push(
    MaterialPageRoute<void>(
      builder: (BuildContext ctx) => MultiBlocProvider(
        providers: [
          BlocProvider<PropertiesCubit>.value(value: properties),
          BlocProvider<UsersCubit>.value(value: users),
        ],
        child: PropertyPage(property: property, reviewBar: reviewBar, moderatorRow: moderatorRow),
      ),
    ),
  );
}


/// The whole home-screen section: header + strip, collapsing to nothing as
/// one unit — a `SectionHeader` over an empty strip would be a heading that
/// announces nothing, on every install, until the first listing is approved.
class PropertiesHomeSection extends StatelessWidget {
  const PropertiesHomeSection({super.key});

  @override
  Widget build(BuildContext context) {
    return BlocBuilder<PropertiesCubit, PropertiesStates>(
      buildWhen: (PropertiesStates previous, PropertiesStates current) =>
          current is PropertiesStripState,
      builder: (BuildContext context, PropertiesStates current) {
        // The strip held, not the cubit's state ([PropertiesCubit.strip]).
        final PropertiesStripState? state = context.read<PropertiesCubit>().strip;
        if (state == null || state.isEmpty) return const SizedBox.shrink();
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            SizedBox(height: 6.h),
            SectionHeader(
              title: 'عقارات',
              subtitle: 'شقق وفلل وأراضٍ وكل أنواع العقارات — بيع وإيجار',
              icon: Icons.home_work_outlined,
              onSeeMore: () => openPropertiesBoard(context),
            ),
            const PropertyStrip(),
          ],
        );
      },
    );
  }
}

/// Pushes the full board with the cubits carried across.
void openPropertiesBoard(BuildContext context) {
  final PropertiesCubit properties = context.read<PropertiesCubit>();
  final UsersCubit users = context.read<UsersCubit>();
  Navigator.of(context).push(
    MaterialPageRoute<void>(
      builder: (BuildContext ctx) => MultiBlocProvider(
        providers: [
          BlocProvider<PropertiesCubit>.value(value: properties),
          BlocProvider<UsersCubit>.value(value: users),
        ],
        child: const PropertiesPage(pushed: true),
      ),
    ),
  );
}

/// Pushes the publish form with the cubits carried across.
///
/// Lives beside [openPropertiesBoard] rather than in each caller because
/// «أضف عقارك» is now offered from three places — the board's own compose
/// button, the home feed's opening panel, and the empty state — and three
/// copies of the sign-in check is three chances for one of them to skip it.
void openPropertyComposer(BuildContext context) {
  final PropertiesCubit properties = context.read<PropertiesCubit>();
  final UsersCubit users = context.read<UsersCubit>();
  if (properties.phone.isEmpty) {
    showAlertToast('سجّل الدخول لنشر إعلان عقاري', context);
    return;
  }
  final user = users.currentUserModel;
  if (user == null) {
    showAlertToast('جارٍ تحميل بياناتك، حاول بعد لحظة', context);
    return;
  }
  Navigator.of(context).push(
    MaterialPageRoute<void>(
      builder: (BuildContext ctx) => MultiBlocProvider(
        providers: <BlocProvider<dynamic>>[
          BlocProvider<PropertiesCubit>.value(value: properties),
          BlocProvider<UsersCubit>.value(value: users),
        ],
        child: PropertyFormPage(user: user, cubit: users),
      ),
    ),
  );
}
