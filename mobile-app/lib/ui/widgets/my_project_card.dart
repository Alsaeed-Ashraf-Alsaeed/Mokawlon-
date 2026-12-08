// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/models/asked_service_model.dart';
import '../../styles/app_theme.dart';
import 'asked_service_status.dart';
import 'home/animations.dart';
import 'home/remote_image.dart';
import 'notifications/arabic_relative_time.dart';
import 'quotes/minute_clock.dart' show MinuteClock;
import 'project_card.dart';
import 'taken_down.dart';

/// The photo's side, square, in design units: «عقاراتي»'s (kMyPropertyThumb), so the owner's two lists match.
const double kMyProjectThumb = 104;

/// What the price line says where the customer stated no budget.
const String kMyProjectNoBudget = 'بدون ميزانية';

/// One of the customer's own projects in «مشاريعي», as the card the owner picked (design D, 16 Nov 2026: «D», of five
/// rendered): «عقاراتي»'s card (MyPropertyCard) for projects. Before, each project was the contractors' board card with
/// the close switch, «تعديل» and «حذف» drawn under it, outside its edge, where they read as the next project's.
///
/// The photo on the start side; beside it the status, the title, the budget, the place and the age. Under that, what the
/// customer must read about this project ([notices]: the offers waiting on them, the review, a refusal's reason). Last,
/// one row: the offers and the views at the start, the project's own [actions] at the end.
///
/// The board's card ([ProjectCard]) stays what contractors see; this one is the owner's list alone, so it carries no
/// «حفظ» (nobody saves their own project) and no description or trades (the project page has them).
class MyProjectCard extends StatelessWidget {
  const MyProjectCard({
    super.key,
    required this.askedService,
    required this.onTap,
    this.notices = const <Widget>[],
    this.actions,
    this.takenDown = false,
  });

  final AskedService askedService;
  final VoidCallback onTap;

  /// Drawn inside the card, under the photo row, in this order.
  final List<Widget> notices;

  /// The end of the bottom row: «تعديل» and the «إجراءات» menu. Null draws none.
  final Widget? actions;

  /// Hidden after a report was upheld: [TakenDownPill] in the status's place. The page draws the row read-only
  /// ([ReadOnlyRow]) and gives it no [actions].
  final bool takenDown;

  @override
  Widget build(BuildContext context) {
    final AskedService s = askedService;
    return PressableCard(
      onTap: onTap,
      child: Container(
        key: ValueKey<String>('myProjectCard-${s.apiId}'),
        clipBehavior: Clip.antiAlias,
        decoration: AppTheme.cardDecoration,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            Padding(
              padding: EdgeInsets.all(10.r),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  _thumb(),
                  SizedBox(width: 10.w),
                  // At least the photo's height; taller when a large text size needs it, never cut.
                  Expanded(
                    child: ConstrainedBox(
                      constraints: BoxConstraints(minHeight: kMyProjectThumb.w),
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: <Widget>[_head(), _foot()],
                      ),
                    ),
                  ),
                ],
              ),
            ),
            if (notices.isNotEmpty)
              Padding(
                padding: EdgeInsets.fromLTRB(10.w, 0, 10.w, 8.h),
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: notices),
              ),
            Divider(height: 1, thickness: 1, color: Colors.black.withValues(alpha: .07)),
            Padding(
              padding: EdgeInsetsDirectional.fromSTEB(12.w, 0, 2.w, 0),
              child: ConstrainedBox(
                constraints: BoxConstraints(minHeight: 44.r),
                child: LayoutBuilder(
                  builder: (BuildContext context, BoxConstraints row) => Row(
                    children: <Widget>[
                      Expanded(child: _stats()),
                      // The project's own actions first: up to most of the row, at their whole width. Past that, at a
                      // phone's width and a large text size, their label gives way (an ellipsis), never the row.
                      if (actions != null)
                        ConstrainedBox(constraints: BoxConstraints(maxWidth: row.maxWidth * .72), child: actions!),
                    ],
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  /// The first site photo, else the board's cover; the app's green with a tool where there is neither.
  String get _photo {
    if (askedService.images.isNotEmpty) return askedService.images.first;
    return askedService.coverPhoto;
  }

  Widget _thumb() {
    final double side = kMyProjectThumb.w;
    final String url = _photo;
    return ClipRRect(
      borderRadius: BorderRadius.circular(12.r),
      child: SizedBox(
        key: const ValueKey<String>('myProjectPhoto'),
        width: side,
        height: side,
        child: url.isEmpty
            ? Container(
                color: AppTheme.tint,
                alignment: Alignment.center,
                child: Icon(Icons.home_repair_service_outlined, size: 30.r, color: AppTheme.accent.withValues(alpha: .6)),
              )
            : RemoteImage(url: url, width: side, height: side, fallbackIcon: Icons.home_repair_service_outlined),
      ),
    );
  }

  Widget _head() {
    final AskedService s = askedService;
    final Color colour = askedServiceStatusColor(s.status);
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        // The hidden project's pill ([takenDownProjectPill]) is one row that does not wrap: scaled down to the column, never past its edge.
        if (takenDown)
          FittedBox(fit: BoxFit.scaleDown, child: takenDownProjectPill(s))
        else
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: AlignmentDirectional.centerStart,
            child: AppChip(
              key: const ValueKey<String>('myProjectStatus'),
              label: s.statusLabel,
              icon: askedServiceStatusIcon(s.status),
              color: colour,
              background: colour.withValues(alpha: 0.10),
            ),
          ),
        SizedBox(height: 4.h),
        Text(
          projectCardTitle(s),
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(fontSize: 14.r, height: 1.3, fontWeight: FontWeight.w800, color: AppTheme.textPrimary),
        ),
      ],
    );
  }

  Widget _foot() {
    final AskedService s = askedService;
    final String? price = projectPriceSentence(s);
    final String place = projectCardPlace(s);
    final DateTime? posted = DateTime.tryParse(s.date);
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        SizedBox(height: 4.h),
        // The budget whole, never cut: scaled down past the width, never «…».
        FittedBox(
          fit: BoxFit.scaleDown,
          alignment: AlignmentDirectional.centerStart,
          child: Text(
            price ?? kMyProjectNoBudget,
            key: const ValueKey<String>('myProjectPrice'),
            maxLines: 1,
            style: TextStyle(
              fontSize: (price == null ? 12.5 : 13.5).r,
              fontWeight: FontWeight.w800,
              color: price == null ? AppTheme.textSecondary : AppTheme.accent,
            ),
          ),
        ),
        if (place.isNotEmpty) ...<Widget>[
          SizedBox(height: 1.h),
          Text(place,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(fontSize: 11.r, color: AppTheme.textSecondary)),
        ],
        if (posted != null) ...<Widget>[
          SizedBox(height: 2.h),
          Row(
            children: <Widget>[
              Icon(Icons.schedule, size: 12.r, color: AppTheme.textFaint),
              SizedBox(width: 3.w),
              Flexible(
                // Each minute while the page is shown (F-sweep F38).
                child: MinuteClock(
                    builder: (BuildContext _, DateTime now) => Text(arabicRelativeTime(posted, now: now),
                        key: const ValueKey<String>('myProjectAge'),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(fontSize: 11.r, color: AppTheme.textFaint))),
              ),
            ],
          ),
        ],
      ],
    );
  }

  Widget _stats() {
    Widget one(IconData icon, String value, String key) => Row(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Icon(icon, size: 14.r, color: AppTheme.textSecondary),
            SizedBox(width: 3.w),
            Text(value,
                key: ValueKey<String>(key),
                maxLines: 1,
                style: TextStyle(fontSize: 11.5.r, color: AppTheme.textSecondary)),
          ],
        );
    return Wrap(
      spacing: 12.w,
      runSpacing: 2.h,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: <Widget>[
        one(Icons.people_alt_outlined, '${askedService.applicationsCount}', 'myProjectOffers'),
        one(Icons.visibility_outlined, '${askedService.views}', 'myProjectViews'),
      ],
    );
  }
}

/// A line inside the card, in the colour of what it is about: the offers waiting, the review, a refusal's reason.
class MyProjectNotice extends StatelessWidget {
  const MyProjectNotice({super.key, required this.icon, required this.text, required this.colour, this.background});

  final IconData icon;
  final String text;
  final Color colour;
  final Color? background;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 7.h),
      decoration: BoxDecoration(
        color: background ?? colour.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(10.r),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Padding(
            padding: EdgeInsets.only(top: 1.h),
            child: Icon(icon, size: 15.r, color: colour),
          ),
          SizedBox(width: 6.w),
          Expanded(
            child: Text(text,
                style: TextStyle(fontSize: 11.5.r, fontWeight: FontWeight.w700, color: colour, height: 1.5)),
          ),
        ],
      ),
    );
  }
}
