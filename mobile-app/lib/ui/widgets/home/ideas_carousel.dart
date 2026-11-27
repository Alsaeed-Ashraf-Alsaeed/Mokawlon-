// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/idea_model.dart';
import '../../../logic/ideas/ideabooks_store.dart';
import '../../../logic/users_cubit/user_cubit.dart';
import '../require_sign_in.dart' show ideabookOwner;
import '../../../logic/users_cubit/users_states.dart';
import '../../pages/idea_photo_page.dart';
import '../ideas/idea_tile.dart';
import '../ideas/save_to_ideabook_sheet.dart';
import 'animations.dart';
import 'home_style.dart';
import 'section_header.dart';

/// "أفكار من أعمال المقاولين" — the feed's window onto معرض الأفكار.
///
/// A carousel rather than a grid because the home tab is a summary, not a copy
/// of every other tab — the same rule the requests and goods sections follow.
/// What it does differently is lead with pictures at a size worth looking at:
/// this is the one section on the feed where the content *is* the image, and a
/// row of 130px cards would have made it indistinguishable from the product
/// listings above it.
class IdeasCarousel extends StatelessWidget {
  const IdeasCarousel({super.key, this.onAddProject});

  /// Shown to a contractor with nothing published yet — the empty state on this
  /// section is an invitation to fill it, because they are the only people who
  /// can.
  final VoidCallback? onAddProject;

  static double get _height => 170.w;

  static double get _width => 140.w;

  @override
  Widget build(BuildContext context) {
    return BlocBuilder<UsersCubit, UserStates>(
      buildWhen: (UserStates previous, UserStates current) =>
          current is IdeasStates,
      builder: (BuildContext context, UserStates current) {
        // The list held, not the cubit's state ([UsersCubit.heldIdeas]).
        final IdeasStates? state = context.read<UsersCubit>().heldIdeas;
        if (state == null) {
          return SkeletonCarousel(height: _height, itemWidth: _width);
        }

        final List<IdeaPhoto> photos = state.ideas;
        if (photos.isEmpty) {
          // A failed load and an empty gallery are not the same thing, and
          // rendering them identically is how a broken query hides. That is
          // not hypothetical here: this section shipped without the composite
          // index its query needs, and the only thing on screen was
          // "لا توجد أعمال منشورة حاليًا" — which reads as a quiet platform,
          // not as a request that was refused.
          if (state.error != null) {
            return SectionPlaceholder(
              height: _height,
              message: 'تعذر تحميل المعرض — اسحب لأسفل لإعادة المحاولة',
              icon: Icons.wifi_off_outlined,
            );
          }

          return SectionPlaceholder(
            height: _height,
            message: onAddProject == null
                ? 'لا توجد أعمال منشورة حاليًا'
                : 'انشر صور أعمالك السابقة لتظهر هنا لكل العملاء',
            icon: Icons.photo_library_outlined,
            actionText: onAddProject == null ? null : 'أضف عملا سابقا',
            onAction: onAddProject,
          );
        }

        final UsersCubit cubit = context.read<UsersCubit>();

        return SizedBox(
          height: _height,
          child: ListView.separated(
            // Not reversed: RTL already lays this out from the right. See
            // `locale:` in main.dart.
            scrollDirection: Axis.horizontal,
            padding: EdgeInsets.symmetric(horizontal: HomeStyle.pagePaddingH),
            // Bounded: the feed shows a taste, and the header's "الكل" is what
            // opens the full grid. Without the cap this row would grow every
            // time the gallery paged, which the user cannot see and pays for in
            // decoded bitmaps.
            itemCount: photos.length > 12 ? 12 : photos.length,
            separatorBuilder: (_, __) => SizedBox(width: 10.w),
            itemBuilder: (BuildContext ctx, int index) {
              final IdeaPhoto photo = photos[index];
              return EntranceAnimation(
                index: index,
                child: SizedBox(
                  width: _width,
                  child: IdeaTile(
                    photo: photo,
                    onTap: () => Navigator.of(context).push(
                      MaterialPageRoute<void>(
                        builder: (BuildContext c) =>
                            BlocProvider<UsersCubit>.value(
                          value: cubit,
                          child: IdeaPhotoPage(photo: photo),
                        ),
                      ),
                    ),
                    onToggleSave: () async {
                      if (Ideabooks.instance.isSaved(photo.id)) {
                        await Ideabooks.instance.removeEverywhere(
                          photo.id,
                          ownerPhone: ideabookOwner(cubit.phone),
                        );
                        return;
                      }
                      if (!context.mounted) return;
                      await showSaveToIdeabookSheet(
                        context,
                        photo: photo,
                        ownerPhone: ideabookOwner(cubit.phone),
                      );
                    },
                  ),
                ),
              );
            },
          ),
        );
      },
    );
  }
}
