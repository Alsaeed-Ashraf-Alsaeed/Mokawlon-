// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The publisher's picture on a moderator's queue row, and the tap that opens their public profile (S-C3b; the owner, 12 Nov
// 2026, through taker: «the same avatar on the admin page»). The same avatar as the ad's own page: [RemoteAvatar] on the tint,
// at the head of the row's name line. The profile is opened through the moderators' door (`by-account`, 0432) by the account
// id the queue gave the row (see queue_person.dart), so it opens for a row still waiting for review, which the ad's own door
// (`by-property`, live ads only) answers with its one 404.
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/api/public_profile_api.dart' show ProfileDoor, PublicProfileStore;
import '../../../data/api/queue_person.dart';
import '../../../styles/app_theme.dart';
import '../../pages/public_profile_page.dart';
import '../home/remote_image.dart';

/// [child], the row's name line, headed by the picture of the person [row] was read with; a tap opens their profile. A row
/// the queue named nobody on draws [child] alone, with no picture and no tap.
class QueuePersonLine extends StatelessWidget {
  const QueuePersonLine({super.key, required this.row, required this.child, this.profiles, this.avatar = true});

  /// The model the queue read (a Property, Listing, AskedService or SponsoredAd).
  final Object row;
  final Widget child;

  /// Where the profile is read; the API unless a test hands its own.
  final PublicProfileStore? profiles;

  /// Whether the line draws the picture. A projects row does not: its card's header already draws the same person's
  /// picture (the queue hands it to the card), and one row shows one picture. The tap stays on the name.
  final bool avatar;

  @override
  Widget build(BuildContext context) {
    final QueuePerson? who = queuePersonOf(row);
    if (who == null) return child;
    return InkWell(
      key: ValueKey<String>('queuePerson:${who.id}'),
      borderRadius: BorderRadius.circular(8.r),
      onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(
          builder: (_) => PublicProfilePage(door: ProfileDoor.account, thing: who.id, store: profiles))),
      child: !avatar
          ? child
          : Row(
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                RemoteAvatar(url: who.imageUrl, radius: 12.r, backgroundColor: AppTheme.tint),
                SizedBox(width: 6.w),
                Flexible(child: child),
              ],
            ),
    );
  }
}
