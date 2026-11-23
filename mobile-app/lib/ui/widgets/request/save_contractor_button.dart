// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/company_model.dart';
import '../../../logic/favourites/saved_contractors.dart';
import '../../../main.dart';
import '../../../styles/app_theme.dart';
import '../viewer_is.dart';

/// The heart on a contractor.
///
/// Listens to [SavedContractors] rather than holding its own boolean, so
/// saving from the profile updates the card behind it, and unsaving from the
/// shortlist screen updates every other copy of that contractor on screen at
/// once. A local `bool` would leave three stale hearts behind.
///
/// Works for guests: the shortlist is device-local first, and a guest browsing
/// the directory is exactly the person most likely to want to keep a name
/// before deciding to sign up.
class SaveContractorButton extends StatelessWidget {
  const SaveContractorButton({
    Key? key,
    required this.contractor,
    this.size,
    this.onDark = false,
  }) : super(key: key);

  final UserModel contractor;
  final double? size;

  /// Set where the button sits on the brand green rather than on a card.
  final bool onDark;

  @override
  Widget build(BuildContext context) {
    // The API's own id (`idOf`); a row with none offers no heart.
    final String id = SavedContractors.idOf(contractor);
    if (id.isEmpty) return const SizedBox.shrink();
    // Saving yourself to your own shortlist is nonsense: nothing on one's own card (the directory's, the home carousel's, the
    // shortlist's), as nothing on one's own profile ([each_worker_page.dart] hides it there too).
    if (viewerIsContractor(context, contractor)) return const SizedBox.shrink();

    return AnimatedBuilder(
      animation: SavedContractors.instance,
      builder: (BuildContext context, Widget? _) {
        final bool saved = SavedContractors.instance.contains(id);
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
            final bool nowSaved = await SavedContractors.instance.toggle(
              id,
              // Guests save locally only; there is no account to mirror onto.
              ownerPhone: isGuestUser ? '' : (userPhone ?? ''),
            );
            if (!context.mounted) return;
            ScaffoldMessenger.of(context).showSnackBar(
              SnackBar(
                duration: const Duration(seconds: 2),
                content: Text(
                  nowSaved ? 'تمت الإضافة إلى المفضلة' : 'تمت الإزالة من المفضلة',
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
