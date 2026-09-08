// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/property_model.dart';
import '../../../logic/favourites/saved_contractors.dart';
import '../../../main.dart';
import '../../../styles/app_theme.dart';

/// The heart on a property listing — same design and same store family as
/// [SaveGoodButton], keyed by the bare document id (top-level collection).
///
/// Works for guests: the shortlist is device-local first, and somebody
/// comparing three apartments before deciding to sign up is exactly who
/// needs it.
class SavePropertyButton extends StatelessWidget {
  const SavePropertyButton({
    super.key,
    required this.property,
    this.size,
    this.onDark = false,
  });

  final Property property;
  final double? size;
  final bool onDark;

  @override
  Widget build(BuildContext context) {
    if (property.id.isEmpty) return const SizedBox.shrink();

    return AnimatedBuilder(
      animation: SavedProperties.instance,
      builder: (BuildContext context, Widget? _) {
        final bool saved = SavedProperties.instance.contains(property.id);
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
            final bool nowSaved = await SavedProperties.instance.toggle(
              property.id,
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
