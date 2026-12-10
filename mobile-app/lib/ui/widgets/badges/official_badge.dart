// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../styles/app_theme.dart';

/// The three marks a check by an official body gives a person or an advert (the owner, 19 Nov 2026, first-hand): «نفاذ» for
/// an account verified through النفاذ الوطني, «فال» for a broker whose FAL licence is current, and الهيئة العامة للعقار's
/// mark beside an advert's ad licence number. Where a person carries both, the order is «نفاذ», then «فال».
///
/// NO MARK OF THE PLATFORM'S OWN (legal issue 17; the owner, 10 Dec 2026: «don't display the mokalwon verifcation badge
/// only»). The platform's «موثّق» seal, the Mokawlon logo in a seal like Nafath's (27 Nov 2026), is drawn nowhere: a moderator
/// still reviews a contractor's documents, and the contractor reads where that stands on their own profile, but no viewer is
/// told the platform vouches for anyone. Its value is gone from this enum, so nothing can draw it again by accident.
///
/// NO OTHER BODY'S LOGO (legal issue 9; the owner, 8 Dec 2026: «replace the logos yes of course keep them as they are but
/// remove the parties logos»). REGA's advertising rules (2026, Article 7) forbid a government body's logo without its written
/// permission, so nobody takes an ad for an official one. Nafath's, FAL's and REGA's logos are gone from the app's bundle: their
/// badges keep the seal, the word and what a screen reader says, with a plain icon in the seal.
enum OfficialMark {
  nafath('نفاذ', 'موثّق عبر النفاذ الوطني', Icons.fingerprint),
  fal('فال', 'مرخّص من فال', Icons.badge_outlined),
  rega('الهيئة العامة للعقار', 'ترخيص إعلان من الهيئة العامة للعقار', Icons.apartment);

  const OfficialMark(this.label, this.meaning, this.icon);

  /// The word beside the badge.
  final String label;

  /// What a screen reader says of it.
  final String meaning;

  /// What the seal holds: a plain icon for Nafath, FAL and REGA, never their logo (above).
  final IconData icon;
}

/// A verified badge with a mark in place of the tick (the owner, 19 Nov 2026: «you see the verification icon with the true
/// sign inside it, you have to make the same but instead of the true sign you put nafath official icon and beside it
/// nafath»), and [OfficialMark.label] beside it unless [labelled] is false. Since 8 Dec 2026 the mark is a plain icon (legal
/// issue 9, at [OfficialMark]).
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
          // The tick's place, emptied, and the body's plain icon in it.
          Container(
            width: side * 0.58,
            height: side * 0.58,
            decoration: const BoxDecoration(color: Colors.white, shape: BoxShape.circle),
            child: ClipOval(
              child: Icon(mark.icon, key: ValueKey<String>('officialBadgeIcon-${mark.name}'), size: side * 0.42, color: ink),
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
