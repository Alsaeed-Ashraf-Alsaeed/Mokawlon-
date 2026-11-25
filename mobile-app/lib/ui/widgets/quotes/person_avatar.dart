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
/// THE CUSTOMER'S BUBBLE IS THE STOCK PICTURE BY THE PLAN'S CHOICE, not because the photograph is secret (PLAN-v2 §6.9; the owner's
/// answer «5a» of 23 Nov 2026: «the customer's always the default to the contractor»). The project page draws the poster's photograph
/// to every reader, contractors included (the owner, 16 Nov 2026), and the contractor's [QuoteJourney] is handed that url through its
/// `project`. The path's builder simply never gives a customer's bubble a url (`offerPathWriter`), so this avatar is built with none
/// and draws what it is given: the customer's stock picture. design_a_path_test.dart's «DISCLOSURE PIN» holds the choice, so a change
/// of it (the owner's call) is a change of that test.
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
