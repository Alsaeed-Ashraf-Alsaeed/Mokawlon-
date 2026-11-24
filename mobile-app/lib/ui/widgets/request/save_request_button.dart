// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/asked_service_model.dart';
import '../../../logic/favourites/saved_contractors.dart';
import '../../../styles/app_theme.dart';
import '../require_sign_in.dart';
import '../viewer_is.dart';

/// The bookmark on a project.
///
/// Same construction as [SaveListingButton], same store family underneath —
/// listens to the shortlist rather than holding a local `bool`, so saving from
/// the detail page updates the card behind it and unsaving anywhere updates
/// every copy on screen at once.
///
/// A bookmark rather than a heart, on purpose: the heart is how a customer
/// keeps people and things they *like*; this is how a contractor keeps work
/// they intend to *answer*. Two different verbs deserve two different glyphs,
/// and a contractor's saved-jobs list drawn with hearts would read as odd on
/// a job about a broken sewer.
///
/// A guest sees the bookmark, drawn as not saved, and a tap saves nothing and says «سجل الدخول لاستخدام حسابك»
/// ([signedInOrToast]): the list belongs to an account (the owner, 24 Nov 2026).
class SaveRequestButton extends StatelessWidget {
  const SaveRequestButton({
    Key? key,
    required this.askedService,
    this.size,
  }) : super(key: key);

  final AskedService askedService;
  final double? size;

  @override
  Widget build(BuildContext context) {
    // The API's own id (`idOf`); a row with none offers no bookmark.
    final String id = SavedRequests.idOf(askedService);
    if (id.isEmpty) return const SizedBox.shrink();
    // Bookmarking your own project is nonsense (you have «مشاريعي»): none where the row says it is the viewer's. A board's row
    // names no customer, so it cannot say; the project's page asks the server and hides it there.
    if (viewerOwnsRequest(context, askedService)) return const SizedBox.shrink();

    return AnimatedBuilder(
      animation: SavedRequests.instance,
      builder: (BuildContext context, Widget? _) {
        final bool saved = SavedRequests.instance.contains(id);
        final double dimension = size ?? 20.r;

        return IconButton(
          tooltip: saved ? 'إزالة من الطلبات المحفوظة' : 'حفظ الطلب',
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
            final bool nowSaved = await SavedRequests.instance.toggle(
              id,
              ownerPhone: owner,
            );
            if (!context.mounted) return;
            ScaffoldMessenger.of(context).showSnackBar(
              SnackBar(
                duration: const Duration(seconds: 2),
                content: Text(
                  nowSaved
                      ? 'حُفظ الطلب — تجده في «الطلبات المحفوظة»'
                      : 'أُزيل الطلب من المحفوظة',
                  textAlign: TextAlign.right,
                ),
              ),
            );
          },
          icon: Icon(
            saved ? Icons.bookmark : Icons.bookmark_border,
            size: dimension,
            color: saved ? AppTheme.accent : AppTheme.textFaint,
          ),
        );
      },
    );
  }
}
