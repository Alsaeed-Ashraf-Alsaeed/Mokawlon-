// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../styles/app_theme.dart';
import '../home/remote_image.dart' show RemoteAvatar, personPictureAsset;

/// The picture of the person who wrote a step's message (Design A, offrw B6; plan §6.9), 28 logical pixels across: the smallest rung
/// of the image ladder, so a path of a dozen messages pulls a dozen avatars of about 8 KB each.
///
/// A [RemoteAvatar] with the stock picture of the person's role where [url] is empty or fails to load (`personPictureAsset`: the
/// worker with the plans for a contractor, the man in the thobe for a customer, the pictures every other avatar of the app falls back
/// to, so the same person is the same picture on every page). No role icons of its own: no new asset, no new bytes.
///
/// THE CUSTOMER'S BUBBLE ON THE CONTRACTOR'S SIDE draws the photograph the project page already shows every reader for the poster,
/// contractors included (S-C3a's `posterImageUrl`, the project's `customerImageUrl`; the owner, 16 Nov 2026), by the owner's decision of
/// 25 Nov 2026 («b real photo», over his «5a» of 23 Nov, which had the stock picture: PLAN-v2 §6.9). The stock picture of a customer
/// stands in where the project carries no url, an empty one, or the image fails to load. Nothing else of the customer reaches the
/// contractor: her FIRST name only (0318), no full name, no other url. design_a_path_test.dart's «DISCLOSURE PIN» holds exactly that.
class PersonAvatar extends StatelessWidget {
  const PersonAvatar({super.key, required this.url, required this.contractor});

  /// The person's photograph, or '' for the stock picture.
  final String url;

  /// The person's role here, which picks the stock picture: a contractor's or a customer's.
  final bool contractor;

  /// Across, in logical pixels before the design scale: the diameter of the circle.
  static const double size = 28;

  @override
  Widget build(BuildContext context) => SizedBox(
        width: size.r,
        height: size.r,
        child: RemoteAvatar(
          url: url.trim(),
          radius: size.r / 2,
          backgroundColor: AppTheme.tint,
          fallbackAsset: personPictureAsset(contractor: contractor),
        ),
      );
}
