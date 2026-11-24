// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/property_model.dart';
import '../../../logic/favourites/saved_contractors.dart';
import '../../../styles/app_theme.dart';
import '../require_sign_in.dart';

/// The heart on a property listing — same design and same store family as
/// [SaveListingButton], keyed by the property's id ([SavedProperties]).
///
/// A guest sees the heart, drawn as not saved, and a tap saves nothing and says «سجل الدخول لاستخدام حسابك»
/// ([signedInOrToast]): the shortlist belongs to an account (the owner, 24 Nov 2026).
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
            // A guest saves nothing: the heart stays, drawn as not saved, and the tap says why (the owner, 24 Nov 2026).
            final String? owner = signedInOrToast(context);
            if (owner == null) return;
            final bool nowSaved = await SavedProperties.instance.toggle(
              property.id,
              ownerPhone: owner,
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
