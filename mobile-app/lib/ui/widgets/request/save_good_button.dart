// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/good_model.dart';
import '../../../logic/favourites/saved_contractors.dart';
import '../../../main.dart';
import '../../../styles/app_theme.dart';

/// The heart on a listing.
///
/// Same design as [SaveContractorButton], sharing the same underlying store —
/// listens to the shortlist rather than holding a local `bool`, so saving from
/// the listing page updates the card behind it and unsaving anywhere updates
/// every copy on screen at once.
///
/// Works for guests: the shortlist is device-local first, and somebody
/// comparing three excavators before deciding to sign up is exactly who needs
/// it.
class SaveGoodButton extends StatelessWidget {
  const SaveGoodButton({Key? key, required this.good, this.size, this.onDark = false})
      : super(key: key);

  final GoodModel good;
  final double? size;
  final bool onDark;

  @override
  Widget build(BuildContext context) {
    if (good.phone.isEmpty || good.date.isEmpty) {
      return const SizedBox.shrink();
    }

    final String id =
        SavedGoods.idFor(ownerPhone: good.phone, date: good.date);

    return AnimatedBuilder(
      animation: SavedGoods.instance,
      builder: (BuildContext context, Widget? _) {
        final bool saved = SavedGoods.instance.contains(id);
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
            final bool nowSaved = await SavedGoods.instance.toggle(
              id,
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
