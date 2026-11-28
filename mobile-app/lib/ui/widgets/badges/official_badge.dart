// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../styles/app_theme.dart';

/// The four marks a check gives a person or an advert (the owner, 19 Nov 2026, first-hand): «نفاذ» for an
/// account verified through النفاذ الوطني, «فال» for a broker whose FAL licence is current, and الهيئة العامة للعقار's
/// mark beside an advert's ad licence number; and the platform's own (the owner, 27 Nov 2026: «the app's own badge = the
/// Mokawlon icon inside a verification seal like Nafath's»): «موثّق» for an account whose documents a moderator checked and
/// confirmed (`verificationStatus == verified`, which no client can write). Where a person carries several, the order is the
/// platform's, then «نفاذ», then «فال».
enum OfficialMark {
  mokawlon('موثّق', 'موثّق من منصة مقاولون', 'assets/images/official/mokawlon.png', Icons.verified_user),
  nafath('نفاذ', 'موثّق عبر النفاذ الوطني', 'assets/images/official/nafath.png', Icons.fingerprint),
  fal('فال', 'مرخّص من فال', 'assets/images/official/fal.png', Icons.badge_outlined),
  rega('الهيئة العامة للعقار', 'ترخيص إعلان من الهيئة العامة للعقار', 'assets/images/official/rega.png', Icons.apartment);

  const OfficialMark(this.label, this.meaning, this.asset, this.stand);

  /// The word beside the badge.
  final String label;

  /// What a screen reader says of it.
  final String meaning;

  /// The organisation's own mark, as the owner supplied it (19 Nov 2026): Nafath's square, the F of «فال السعودية»'s
  /// logo redrawn as clean shapes from the sent 229x51 logo (the owner, 19 Nov 2026: «read the image I sent, make a
  /// better version and use it»; its frame left out, the badge's circle is the frame), and REGA's emblem cut from its vector logo, each 128 px (the badge draws it at most about 35 px). The
  /// platform's is the owner's own logo (`assets/images/icon_logo.png`, the white handshake «M» on the brand green) WHOLE, resampled to 128 px RGB like Nafath's: whole, because the
  /// figures reach 63 % of the square and a tighter crop clips their feet in the badge's circle. None is drawn here by hand. [stand] holds its place only if the file cannot be read.
  final String asset;
  final IconData stand;
}

/// A verified badge with the organisation's logo in place of the tick (the owner, 19 Nov 2026: «you see the
/// verification icon with the true sign inside it, you have to make the same but instead of the true sign you put
/// nafath official icon and beside it nafath»), and [OfficialMark.label] beside it unless [labelled] is false.
class OfficialBadge extends StatelessWidget {
  const OfficialBadge(this.mark, {super.key, this.size, this.labelled = true, this.text});

  final OfficialMark mark;

  /// The badge's side; 20 logical pixels at the 400-wide design when null.
  final double? size;
  final bool labelled;

  /// The words beside the badge in place of [OfficialMark.label], where the place calls for a sentence: «موثّق من الهيئة
  /// العامة للعقار» beside an advert's «للبيع» (the owner, 19 Nov 2026).
  final String? text;

  @override
  Widget build(BuildContext context) {
    final double side = size ?? 20.r;
    final Color ink = AppTheme.accent;
    final Widget badge = SizedBox(
      width: side,
      height: side,
      child: Stack(
        alignment: Alignment.center,
        children: <Widget>[
          Icon(Icons.verified, size: side, color: ink),
          // The tick's place, emptied, and the logo in it.
          Container(
            width: side * 0.58,
            height: side * 0.58,
            decoration: const BoxDecoration(color: Colors.white, shape: BoxShape.circle),
            child: ClipOval(
              child: Image.asset(
                mark.asset,
                key: ValueKey<String>('officialBadgeLogo-${mark.name}'),
                fit: BoxFit.contain,
                errorBuilder: (BuildContext _, Object __, StackTrace? ___) =>
                    Icon(mark.stand, key: ValueKey<String>('officialBadgeStand-${mark.name}'), size: side * 0.42, color: ink),
              ),
            ),
          ),
        ],
      ),
    );
    return Semantics(
      label: mark.meaning,
      container: true,
      child: ExcludeSemantics(
        child: Row(
          key: ValueKey<String>('officialBadge-${mark.name}'),
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            badge,
            if (labelled) ...<Widget>[
              SizedBox(width: 4.w),
              // Flexible, so a long [text] at a large text size wraps inside its line instead of running past it.
              Flexible(child: Text(text ?? mark.label, style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.bold, color: ink))),
            ],
          ],
        ),
      ),
    );
  }
}
