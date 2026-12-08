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
///
/// NO OTHER BODY'S LOGO (legal issue 9; the owner, 8 Dec 2026: «replace the logos yes of course keep them as they are but
/// remove the parties logos»). REGA's advertising rules (2026, Article 7) forbid a government body's logo without its written
/// permission, so nobody takes an ad for an official one. Nafath's, FAL's and REGA's logos are gone from the app's bundle: their
/// badges keep the seal, the word and what a screen reader says, with a plain icon in the seal. Only the platform's own seal
/// draws a logo, the owner's.
enum OfficialMark {
  mokawlon('موثّق', 'موثّق من منصة مقاولون', 'assets/images/official/mokawlon.png', Icons.verified_user),
  nafath('نفاذ', 'موثّق عبر النفاذ الوطني', null, Icons.fingerprint),
  fal('فال', 'مرخّص من فال', null, Icons.badge_outlined),
  rega('الهيئة العامة للعقار', 'ترخيص إعلان من الهيئة العامة للعقار', null, Icons.apartment);

  const OfficialMark(this.label, this.meaning, this.asset, this.icon);

  /// The word beside the badge.
  final String label;

  /// What a screen reader says of it.
  final String meaning;

  /// The platform's logo, and only the platform's: the owner's own (`assets/images/icon_logo.png`, the white handshake «M»
  /// on the brand green) WHOLE, resampled to 128 px RGB: whole, because the figures reach 63 % of the square and a tighter
  /// crop clips their feet in the badge's circle. Null for every other body's mark: no other body's logo is drawn (above).
  final String? asset;

  /// What the seal holds where there is no logo: a plain icon for Nafath, FAL and REGA, never theirs; and the platform's
  /// stand-in, only if its file cannot be read.
  final IconData icon;
}

/// A verified badge with a mark in place of the tick (the owner, 19 Nov 2026: «you see the verification icon with the true
/// sign inside it, you have to make the same but instead of the true sign you put nafath official icon and beside it
/// nafath»), and [OfficialMark.label] beside it unless [labelled] is false. Since 8 Dec 2026 the mark is the platform's logo
/// in its own seal and a plain icon in every other (legal issue 9, at [OfficialMark]).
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
          // The tick's place, emptied, and the mark in it: the platform's logo, or another body's plain icon.
          Container(
            width: side * 0.58,
            height: side * 0.58,
            decoration: const BoxDecoration(color: Colors.white, shape: BoxShape.circle),
            child: ClipOval(
              child: switch (mark.asset) {
                final String asset => Image.asset(
                    asset,
                    key: ValueKey<String>('officialBadgeLogo-${mark.name}'),
                    fit: BoxFit.contain,
                    errorBuilder: (BuildContext _, Object __, StackTrace? ___) =>
                        Icon(mark.icon, key: ValueKey<String>('officialBadgeStand-${mark.name}'), size: side * 0.42, color: ink),
                  ),
                null => Icon(mark.icon, key: ValueKey<String>('officialBadgeIcon-${mark.name}'), size: side * 0.42, color: ink),
              },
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
