// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/idea_model.dart';
import '../../../logic/ideas/ideabooks_store.dart';
import '../../../styles/app_theme.dart';
import '../../../styles/motion.dart';
import '../badges/official_badge.dart';
import '../home/animations.dart';
import '../home/remote_image.dart';

/// One photograph in معرض الأفكار.
///
/// The whole tile is the photo. Attribution sits in a gradient scrim along the
/// bottom rather than in a caption row underneath, for a reason that only shows
/// up at scale: a caption row is a fixed height that every tile pays whether or
/// not it has anything to say, and over a two-column grid that is a third of
/// the screen spent on text nobody reads until they have already chosen a
/// picture.
class IdeaTile extends StatelessWidget {
  const IdeaTile({
    super.key,
    required this.photo,
    required this.onTap,
    this.onToggleSave,
    this.showAttribution = true,
  });

  final IdeaPhoto photo;
  final VoidCallback onTap;

  /// Null hides the bookmark — used inside a book, where every photo is saved
  /// by definition and the control that belongs there is "remove".
  final VoidCallback? onToggleSave;

  final bool showAttribution;

  @override
  Widget build(BuildContext context) {
    return PressableCard(
      onTap: onTap,
      scale: 0.97,
      child: ClipRRect(
        borderRadius: BorderRadius.circular(14.r),
        child: Stack(
          fit: StackFit.expand,
          children: <Widget>[
            // `double.infinity` is safe here and only here: the tile is laid
            // out by a grid delegate, so the box is bounded by the time this
            // paints. `RemoteImage` still guards the non-finite case.
            LayoutBuilder(
              builder: (BuildContext context, BoxConstraints constraints) =>
                  RemoteImage(
                url: photo.imageUrl,
                width: constraints.maxWidth,
                height: constraints.maxHeight,
                fallbackIcon: Icons.photo_library_outlined,
              ),
            ),
            if (showAttribution) _scrim(),
            if (showAttribution)
              PositionedDirectional(
                start: 8.w,
                end: 8.w,
                bottom: 7.h,
                child: _attribution(),
              ),
            if (onToggleSave != null)
              PositionedDirectional(
                top: 6.h,
                end: 6.w,
                child: IdeaSaveButton(
                  photoId: photo.id,
                  onTap: onToggleSave!,
                ),
              ),
          ],
        ),
      ),
    );
  }

  /// Dark only where the text is. A scrim over the whole picture would dull
  /// every tile in the grid, which is the one thing a gallery cannot afford.
  Widget _scrim() {
    return const DecoratedBox(
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.bottomCenter,
          end: Alignment.center,
          colors: <Color>[Color(0xB3000000), Color(0x00000000)],
        ),
      ),
    );
  }

  Widget _attribution() {
    final String name = photo.contractorName.trim();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        if (photo.title.trim().isNotEmpty)
          Text(
            photo.title,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            textAlign: TextAlign.right,
            style: TextStyle(
              fontSize: 12.r,
              fontWeight: FontWeight.bold,
              color: Colors.white,
            ),
          ),
        if (name.isNotEmpty)
          Row(
            children: <Widget>[
              if (photo.contractorVerified) ...<Widget>[
                // The platform's seal on the tile's dark photo: its accent rosette with the white disc stays legible there.
                OfficialBadge(OfficialMark.mokawlon, key: const ValueKey<String>('ideaTileMokawlon'), size: 14.r, labelled: false),
                SizedBox(width: 3.w),
              ],
              Expanded(
                child: Text(
                  name,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  textAlign: TextAlign.right,
                  style: TextStyle(
                    fontSize: 10.5.r,
                    color: Colors.white.withValues(alpha: 0.85),
                  ),
                ),
              ),
            ],
          ),
      ],
    );
  }
}

/// The bookmark, drawn filled when the photo sits in any book.
///
/// Listens to [IdeabooksStore] directly rather than being handed a boolean, so
/// a photo saved from the full-screen viewer is already filled when the user
/// swipes back to the grid — without the grid having to be rebuilt by whoever
/// pushed that route.
class IdeaSaveButton extends StatelessWidget {
  const IdeaSaveButton({
    super.key,
    required this.photoId,
    required this.onTap,
    this.size,
  });

  final String photoId;
  final VoidCallback onTap;
  final double? size;

  @override
  Widget build(BuildContext context) {
    final double dimension = size ?? 30.r;

    return AnimatedBuilder(
      animation: Ideabooks.instance,
      builder: (BuildContext context, Widget? child) {
        final bool saved = Ideabooks.instance.isSaved(photoId);
        return Semantics(
          button: true,
          label: saved ? 'محفوظ في دفتر أفكار' : 'حفظ في دفتر أفكار',
          child: GestureDetector(
            onTap: onTap,
            behavior: HitTestBehavior.opaque,
            child: Container(
              width: dimension,
              height: dimension,
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: 0.92),
                shape: BoxShape.circle,
                boxShadow: <BoxShadow>[
                  BoxShadow(
                    color: Colors.black.withValues(alpha: 0.18),
                    blurRadius: 6,
                    offset: const Offset(0, 2),
                  ),
                ],
              ),
              child: AnimatedSwitcher(
                duration: AppMotion.fast,
                transitionBuilder: (Widget child, Animation<double> anim) =>
                    ScaleTransition(scale: anim, child: child),
                child: Icon(
                  saved ? Icons.bookmark : Icons.bookmark_border,
                  key: ValueKey<bool>(saved),
                  size: dimension * 0.58,
                  color: AppTheme.accent,
                ),
              ),
            ),
          ),
        );
      },
    );
  }
}
