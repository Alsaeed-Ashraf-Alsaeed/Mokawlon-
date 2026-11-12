// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A PERSON'S PUBLIC PROFILE (S-C1; owner, 12 Nov 2026: «I want that the same rating to appear to the users main profile so other
// users can see it»). Anybody, contractor or not, reached through a thing (a rating's rater, and later an ad's publisher or a chat's
// other party): the name, the picture, the kind, the city, since when, the two verifications, and THE SAME rating card as the
// account's own, which opens every rating of the three kinds, read only, with the person's own answers under them. No contact of any
// kind: the server sends none, and the page has nowhere to draw one.
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/api/public_profile_api.dart';
import 'package:real_state/data/models/ratings_summary_model.dart';
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/ui/pages/ratings_page.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart';

const String kPublicProfileTitle = 'الملف الشخصي';
const String kPublicProfileGone = 'هذا الملف غير متاح';
const String kPublicProfileFailed = 'تعذر تحميل الملف';
const String kPublicProfileRetry = 'إعادة المحاولة';
const String kPublicContractor = 'مقاول';
const String kPublicCustomer = 'عميل';
const String kPublicVerified = 'حساب موثق';
const String kPublicNafath = 'موثق عبر النفاذ الوطني';
const String kPublicRatingsOpen = 'عرض كل التقييمات';

/// The person's ratings page: the account's own page, read only, under the person's name.
void openPublicRatings(BuildContext context, PublicProfileStore store, ProfileDoor door, String thing, {required String name, RatingsSummary? seed}) {
  Navigator.of(context).push(MaterialPageRoute<void>(
    builder: (_) => RatingsPage(
      store: store.ratings(door, thing),
      seed: seed,
      title: 'تقييمات $name',
      readOnly: true,
      replyLabel: 'رد $name',
    ),
  ));
}

class PublicProfilePage extends StatefulWidget {
  const PublicProfilePage({super.key, required this.door, required this.thing, this.store});

  final ProfileDoor door;

  /// The key of the thing the profile is reached through: a rating's id, an ad's id, a thread's id, or a contractor's slug.
  final String thing;

  /// The API unless a test hands it another.
  final PublicProfileStore? store;

  @override
  State<PublicProfilePage> createState() => _PublicProfilePageState();
}

class _PublicProfilePageState extends State<PublicProfilePage> {
  late final PublicProfileStore _store = widget.store ?? PublicProfileApi.fromEnvironment();
  late Future<PublicProfile?> _profile = _store.load(widget.door, widget.thing);

  void _retry() => setState(() => _profile = _store.load(widget.door, widget.thing));

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppTheme.appBar(context, kPublicProfileTitle),
      body: FutureBuilder<PublicProfile?>(
        future: _profile,
        builder: (BuildContext context, AsyncSnapshot<PublicProfile?> snap) {
          if (snap.connectionState != ConnectionState.done) {
            return const Center(child: CircularProgressIndicator(strokeWidth: 2));
          }
          if (snap.hasError) {
            return _Line(text: kPublicProfileFailed, action: kPublicProfileRetry, onAction: _retry);
          }
          final PublicProfile? p = snap.data;
          if (p == null) return const _Line(text: kPublicProfileGone);
          return ListView(
            padding: EdgeInsets.fromLTRB(16.w, 20.h, 16.w, 24.h),
            children: <Widget>[
              Center(child: RemoteAvatar(url: p.imageUrl ?? '', radius: 44.r, backgroundColor: AppTheme.tint)),
              SizedBox(height: 12.h),
              Text(
                p.name,
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 20.r, fontWeight: FontWeight.bold, color: AppTheme.textPrimary),
              ),
              SizedBox(height: 8.h),
              Wrap(
                alignment: WrapAlignment.center,
                spacing: 6.w,
                runSpacing: 6.h,
                children: <Widget>[
                  AppChip(label: p.isContractor ? kPublicContractor : kPublicCustomer),
                  if (p.verified) const AppChip(label: kPublicVerified, icon: Icons.verified),
                  if (p.nafathVerified) const AppChip(label: kPublicNafath, icon: Icons.shield_outlined),
                ],
              ),
              SizedBox(height: 10.h),
              if (p.city != null) _Fact(icon: Icons.place_outlined, text: p.city!),
              _Fact(icon: Icons.event_outlined, text: 'عضو منذ ${p.joinedAt}'),
              SizedBox(height: 16.h),
              PublicRatingsCard(door: widget.door, thing: widget.thing, name: p.name, profile: p, store: _store),
            ],
          );
        },
      ),
    );
  }
}

/// The person's combined rating, the same card as the account's own, and a tap opens every rating. Given the [profile] it draws at
/// once; otherwise it reads the profile through [door] itself (one small read: the contractor page has no counts of the three kinds)
/// and draws nothing for a miss, since the page around it already says who this is.
class PublicRatingsCard extends StatefulWidget {
  const PublicRatingsCard({super.key, required this.door, required this.thing, required this.name, this.profile, this.store});

  final ProfileDoor door;
  final String thing;
  final String name;
  final PublicProfile? profile;
  final PublicProfileStore? store;

  @override
  State<PublicRatingsCard> createState() => _PublicRatingsCardState();
}

class _PublicRatingsCardState extends State<PublicRatingsCard> {
  late final PublicProfileStore _store = widget.store ?? PublicProfileApi.fromEnvironment();
  late final Future<PublicProfile?> _profile =
      widget.profile != null ? Future<PublicProfile?>.value(widget.profile) : _store.load(widget.door, widget.thing).catchError((Object _) => null);

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<PublicProfile?>(
      future: _profile,
      builder: (BuildContext context, AsyncSnapshot<PublicProfile?> snap) {
        final PublicProfile? p = snap.data;
        if (p == null) return const SizedBox.shrink();
        return InkWell(
          borderRadius: BorderRadius.circular(14.r),
          onTap: () => openPublicRatings(context, _store, widget.door, widget.thing, name: widget.name, seed: p.ratings),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              RatingsOverallCard(rating: p.ratings.overall),
              Padding(
                padding: EdgeInsets.only(top: 6.h),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.end,
                  children: <Widget>[
                    Text(kPublicRatingsOpen, style: TextStyle(fontSize: 12.r, color: AppTheme.accent, fontWeight: FontWeight.w600)),
                    Icon(Icons.chevron_left, size: 18.r, color: AppTheme.accent),
                  ],
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}

class _Fact extends StatelessWidget {
  const _Fact({required this.icon, required this.text});

  final IconData icon;
  final String text;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(bottom: 4.h),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: <Widget>[
          Icon(icon, size: 14.r, color: AppTheme.textFaint),
          SizedBox(width: 4.w),
          Text(text, style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary)),
        ],
      ),
    );
  }
}

class _Line extends StatelessWidget {
  const _Line({required this.text, this.action, this.onAction});

  final String text;
  final String? action;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Text(text, style: TextStyle(fontSize: 14.r, color: AppTheme.textSecondary, fontWeight: FontWeight.w600)),
          if (action != null) ...<Widget>[
            SizedBox(height: 10.h),
            OutlinedButton(onPressed: onAction, child: Text(action!)),
          ],
        ],
      ),
    );
  }
}
