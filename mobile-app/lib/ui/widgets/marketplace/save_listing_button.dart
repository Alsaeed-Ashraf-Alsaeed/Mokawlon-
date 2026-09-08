// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/listing_model.dart';
import '../../../logic/favourites/saved_contractors.dart';
import '../../../main.dart';
import '../../../styles/app_theme.dart';

/// The heart on a marketplace listing.
///
/// Listens to the shortlist rather than holding a local `bool`, so saving from
/// the detail page updates the card behind it and unsaving anywhere updates
/// every copy on screen at once.
///
/// Works for guests: the shortlist is device-local first, and somebody
/// comparing three excavators before deciding to sign up is exactly who needs
/// it.
///
/// Keyed by the bare document id — see [SavedListings] for why that changed
/// and what happened to the ids saved before the migration.
class SaveListingButton extends StatelessWidget {
  const SaveListingButton({
    super.key,
    required this.listing,
    this.size,
    this.onDark = false,
  });

  final Listing listing;
  final double? size;
  final bool onDark;

  @override
  Widget build(BuildContext context) {
    if (listing.id.isEmpty) return const SizedBox.shrink();

    return AnimatedBuilder(
      animation: SavedListings.instance,
      builder: (BuildContext context, Widget? _) {
        final bool saved = SavedListings.instance.contains(listing.id);
        final double dimension = size ?? 20.r;

        return IconButton(
          tooltip: saved ? 'إزالة من المفضلة' : 'حفظ في المفضلة',
          visualDensity: VisualDensity.compact,
          constraints: BoxConstraints(
            minWidth: dimension * 2,
            minHeight: dimension * 2,
          ),
          padding: EdgeInsets.zero,
          onPressed: () async {
            final bool nowSaved = await SavedListings.instance.toggle(
              listing.id,
              ownerPhone: isGuestUser ? '' : (userPhone ?? ''),
            );
            if (!context.mounted) return;
            ScaffoldMessenger.of(context).showSnackBar(
              SnackBar(
                duration: const Duration(seconds: 2),
                content: Text(
                  nowSaved
                      ? 'تمت الإضافة إلى المفضلة'
                      : 'تمت الإزالة من المفضلة',
                  textAlign: TextAlign.right,
                ),
              ),
            );
          },
          icon: Icon(
            saved ? Icons.favorite : Icons.favorite_border,
            size: dimension,
            color: saved
                ? const Color(0xFFD1435B)
                : (onDark ? Colors.white70 : AppTheme.textFaint),
          ),
        );
      },
    );
  }
}
