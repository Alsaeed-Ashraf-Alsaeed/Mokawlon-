// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/models/asked_service_model.dart';
import '../../data/models/company_model.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../styles/app_theme.dart';
import 'asked_service_status.dart';
import 'home/remote_image.dart';
import 'notifications/arabic_relative_time.dart';
import 'request/budget_chip.dart';
import 'request/save_request_button.dart';
import 'request/site_photos.dart';
import 'request/trade_picker.dart';
import 'taken_down.dart';

/// One published project (service request).
///
/// Used by the home feed and the projects tab so a project looks the same
/// wherever it appears. White card, green accents — the sign-in screen's
/// language — instead of the dark green slab with white text it replaces.
///
/// Carries the facts a contractor decides on: who posted it, where, when, how
/// many have already applied, how many have looked, and whether it is still
/// open. The customer's phone number is deliberately absent — contact happens
/// through the chat that approval creates.
/// "عاجل" — the one red element on a card family that is otherwise green.
///
/// Red precisely because nothing else here is: a colour used once is a signal,
/// used twice is a theme. Drawn only while the request is open.
class _UrgentChip extends StatelessWidget {
  const _UrgentChip();

  @override
  Widget build(BuildContext context) {
    return const AppChip(
      label: 'عاجل',
      icon: Icons.bolt,
      color: Color(0xFFC62828),
      background: Color(0x14C62828),
    );
  }
}

/// The picture a project's poster is drawn with, on its card and on its page: the one the row carries (a queue's, or the page's own
/// read, S-C3a's `posterImageUrl`), else, on the viewer's OWN project, the viewer's own picture. «طلباتي» rows are the bearer's own
/// and the API withholds the customer on them (`requestJsonFromMine`), so they carry none (phone's look at 14b5e4a2, 12 Nov 2026:
/// your own property's «المعلن» row showed your picture while your own project showed the stock one). '' otherwise: the stock picture.
String projectPosterPicture(AskedService s, UserModel? me) {
  final String carried = s.customerImageUrl.trim();
  if (carried.isNotEmpty) return carried;
  final bool mine = me != null && s.customerPhone.isNotEmpty && s.customerPhone == me.phone;
  return mine ? me.imageUrl.trim() : '';
}

/// The signed-in account, where a [UsersCubit] is above [context]; null where none is (a test's bare card).
UserModel? signedInUser(BuildContext context) {
  try {
    return context.read<UsersCubit>().currentUserModel;
  } on ProviderNotFoundException {
    return null;
  }
}

class ProjectCard extends StatelessWidget {
  const ProjectCard({
    Key? key,
    required this.askedService,
    required this.onTap,
    this.width,
    this.compact = false,
  }) : super(key: key);

  final AskedService askedService;
  final VoidCallback onTap;

  /// Set for the horizontal carousel on the home feed.
  final double? width;

  /// Carousel form: fewer lines, fixed height.
  final bool compact;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: AppTheme.radius,
      child: Container(
        width: width,
        padding: EdgeInsets.all(14.r),
        decoration: AppTheme.cardDecoration,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          // The carousel hands every card the same fixed height, so a short
          // request left a band of empty white above the footer while a long
          // one filled the card — the two read as different components. Taking
          // the whole height and letting the description absorb the slack puts
          // the footer on the same baseline across the row.
          mainAxisSize: compact ? MainAxisSize.max : MainAxisSize.min,
          children: [
            // The signed-in account is read only for a row that can be the viewer's own (it names a phone and carries no
            // picture): a board's card names nobody, and asks nothing.
            _header(askedService.customerPhone.isNotEmpty && askedService.customerImageUrl.trim().isEmpty ? signedInUser(context) : null),
            SizedBox(height: 10.h),
            if (compact) Expanded(child: _description()) else _description(),
            // What a contractor scans for before reading the description: is
            // this my trade, and is the money in my range. Both render nothing
            // when unstated, so an uncategorised request keeps the card it
            // always had.
            if (askedService.services.isNotEmpty ||
                askedService.hasBudget ||
                _countsPhotos) ...[
              SizedBox(height: 10.h),
              if (compact)
                ..._carouselChips()
              else
                Wrap(
                  spacing: 5.w,
                  runSpacing: 5.h,
                  alignment: WrapAlignment.end,
                  children: [
                    // The board's card counts the photos when it has none to show (the API's board, H5-0b).
                    if (_countsPhotos)
                      AppChip(
                        label: photoCountLabel(askedService.photoTotal),
                        icon: Icons.photo_camera_outlined,
                      ),
                    // The trades before the budget, the order the reader asks in: a range is the
                    // widest chip and takes a row of its own, and after the trades it no longer
                    // pushes them onto a third (rev22's F-2 on HOME-LARGE-TEXT).
                    TradeChips(services: askedService.services, max: 3),
                    BudgetChip(askedService: askedService),
                  ],
                ),
            ],
            SizedBox(height: 10.h),
            Divider(height: 1.h, color: AppTheme.divider),
            SizedBox(height: 8.h),
            _footer(),
          ],
        ),
      ),
    );
  }

  /// The description, with the site photo beside it when there is one.
  ///
  /// Beside rather than above: a photo banner across the top of every card
  /// would push the trade, the budget and the age below the fold, and those are
  /// what the list is scanned for. A thumbnail answers "what is this job" at a
  /// glance and the viewer is one tap away on the detail page.
  ///
  /// The compact carousel card is left as text only. It is already showing
  /// three lines in a 200-wide box, and taking half that width for a 64px
  /// square would leave room for about four words.
  /// The photo COUNT goes on the chip row where no thumbnail can show it: always on the compact
  /// carousel card, and on the board card when the row carries a count but not the photos — the
  /// API's board, whose card has no photo to show (H5-0b).
  bool get _countsPhotos =>
      askedService.photoTotal > 0 && (compact || !askedService.hasImages);

  /// The carousel card's chips on two lines at most, whatever the trades are called: the photos and the trades on ONE
  /// line that never wraps ([TradeChips.oneLine]: as many trades as fit, the rest counted), the budget on the next.
  /// The carousel hands every card one fixed height ([AskedServicesCarousel.cardHeight]); in the wrap, two long trades
  /// and a third took a line each for the photos, the two trades, the «+1» and the budget, and pushed the footer out
  /// of the card (the owner, 14 Nov 2026, first-hand: «projects has overflow», on the home page: «ملاعب رياضية»,
  /// «تنسيق حدائق و عشب صناعي» and one more).
  List<Widget> _carouselChips() {
    final bool trades = askedService.services.isNotEmpty;
    return <Widget>[
      if (_countsPhotos || trades)
        Row(
          mainAxisAlignment: MainAxisAlignment.end,
          children: <Widget>[
            if (_countsPhotos)
              AppChip(
                label: photoCountLabel(askedService.photoTotal),
                icon: Icons.photo_camera_outlined,
              ),
            if (_countsPhotos && trades) SizedBox(width: 5.w),
            if (trades)
              Flexible(
                child: TradeChips(services: askedService.services, compact: true, max: 2, oneLine: true),
              ),
          ],
        ),
      if (askedService.hasBudget) ...<Widget>[
        if (_countsPhotos || trades) SizedBox(height: 5.h),
        Align(
          alignment: AlignmentDirectional.centerEnd,
          child: BudgetChip(askedService: askedService, compact: true),
        ),
      ],
    ];
  }

  Widget _description() {
    final TextStyle style = TextStyle(
      fontSize: 13.r,
      color: AppTheme.textPrimary,
      height: 1.5,
    );
    Text text(int lines) => Text(
          askedService.serviceDetails,
          textAlign: TextAlign.right,
          textDirection: TextDirection.rtl,
          maxLines: lines,
          overflow: TextOverflow.ellipsis,
          style: style,
        );

    // The carousel's card hands the description the height the rest leaves, which is never a whole number of lines: as many
    // WHOLE lines as fit there (three at most), the last ending in «…», and never one cut through its middle (as on 5556,
    // 14 Nov 2026, once the chips took their two lines).
    if (compact) {
      return LayoutBuilder(
        builder: (BuildContext context, BoxConstraints box) {
          final TextPainter one = TextPainter(
            text: TextSpan(text: 'م', style: DefaultTextStyle.of(context).style.merge(style)),
            textDirection: TextDirection.rtl,
            textScaler: MediaQuery.textScalerOf(context),
            maxLines: 1,
          )..layout();
          final double line = one.height;
          one.dispose();
          // A pixel of grace: the foot of a line at 1.5 is its leading, and losing it shows nothing, where losing the line
          // would leave the card without its description (19px left for a 19.5px line at 411 wide).
          final int lines = line <= 0 ? 3 : ((box.maxHeight + 1) / line).floor().clamp(0, 3);
          if (lines == 0) return const SizedBox.shrink();
          return Align(alignment: AlignmentDirectional.topStart, child: text(lines));
        },
      );
    }

    if (!askedService.hasImages) return text(4);

    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SitePhotoThumbnail(urls: askedService.images, size: 64.r),
        SizedBox(width: 10.w),
        Expanded(child: text(4)),
      ],
    );
  }

  /// Avatar first, status pill last.
  ///
  /// Written in *logical* order — leading child first — and left to the
  /// ambient `Directionality` to place, which puts the avatar on the right and
  /// the pill on the left in this app's RTL. It used to be written back to
  /// front, with the pill first and the avatar last, because the app had no
  /// locale and every layout resolved as LTR; that hand-mirroring produced the
  /// right picture only for as long as the direction stayed wrong. See the
  /// `locale:` note in `main.dart`.
  Widget _header(UserModel? me) {
    return Row(
      children: [
        RemoteAvatar(
          key: const ValueKey<String>('projectCardPosterAvatar'),
          url: projectPosterPicture(askedService, me),
          radius: 21.r,
          backgroundColor: AppTheme.tint,
          fallbackAsset: 'assets/images/owner1.png',
        ),
        SizedBox(width: 10.w),
        Expanded(
          flex: 5,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                // The customer's name where the row has one, else the
                // poster's first name (0318), else the job.
                askedService.heading,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                textAlign: TextAlign.start,
                style: TextStyle(
                  fontSize: 14.r,
                  fontWeight: FontWeight.bold,
                  color: AppTheme.textPrimary,
                ),
              ),
              SizedBox(height: 2.h),
              Row(
                mainAxisAlignment: MainAxisAlignment.start,
                children: [
                  Icon(Icons.place_outlined,
                      size: 12.r, color: AppTheme.textFaint),
                  SizedBox(width: 3.w),
                  // One line, cut like the heading above it: beside a wide
                  // pill on a narrow phone, a long city ran off the card.
                  Flexible(
                    child: Text(
                      askedService.locationLabel,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                          fontSize: 11.r, color: AppTheme.textSecondary),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
        const Spacer(),
        // Urgency next to the status, because they answer the same question —
        // "should I open this one first?" — and only while the request is
        // still open: a closed urgent job is finished business.
        if (askedService.isUrgent && askedService.isOpen) ...[
          const _UrgentChip(),
          SizedBox(width: 5.w),
        ],
        _statusPill(),
        // The carousel card is too narrow for a third control in this row. A project hidden after
        // a report is read-only, so it offers no save either, and its longer pill needs the room.
        if (!compact && !askedService.takenDown) SaveRequestButton(askedService: askedService, size: 18.r),
      ],
    );
  }

  Widget _statusPill() {
    // TAKEDOWN READ-ONLY: served on the owner's own list alone, so no board card is ever one.
    if (askedService.takenDown) return const TakenDownPill();
    final AskedServiceStatus status = askedService.status;
    // The open pill keeps the app's own accent instead of the raw palette
    // green, exactly as it always has; the other three states take their
    // shared lifecycle colours so a card and the detail page agree.
    if (status == AskedServiceStatus.open) {
      return AppChip(
        label: 'مفتوح',
        icon: Icons.lock_open,
        color: AppTheme.accent,
        background: AppTheme.tint,
      );
    }
    final Color colour = askedServiceStatusColor(status);
    return AppChip(
      // «ملغي» for a project its customer cancelled (0390), on their own list alone.
      label: askedService.statusLabel,
      icon: askedServiceStatusIcon(status),
      color: colour,
      background: colour.withValues(alpha: 0.10),
    );
  }

  /// The numbers a contractor uses to judge whether it is worth applying:
  /// how much competition there already is, and how much attention the post
  /// has had. Both are hidden at zero rather than shown as "0", because a
  /// project posted before these counters existed would otherwise read as
  /// ignored.
  /// The project's age, read the way a person would say it.
  ///
  /// A truncated timestamp made every project look equally current, so a
  /// four-month-old request — usually one that is already built — sat in the
  /// feed looking exactly like this morning's. "منذ 4 أشهر" is the cheapest
  /// signal a contractor has for not wasting an evening pricing it.
  ///
  /// Falls back to the old truncation for a date that will not parse, rather
  /// than showing nothing.
  String get _dateLabel {
    final String raw = askedService.date;
    final DateTime? posted = DateTime.tryParse(raw);
    if (posted != null) return arabicRelativeTime(posted);

    final int cut = compact ? 10 : 16;
    return raw.length >= cut ? raw.substring(0, cut) : raw;
  }

  /// Whether this project has been sitting open long enough to be worth
  /// flagging.
  ///
  /// Only ever shown on an *open* project: a closed one is finished business
  /// and its age is not news. Ninety days is deliberately conservative — real
  /// construction requests do stay open for months, so this says "check before
  /// you quote", not "this is dead".
  bool get _isStale {
    if (!askedService.isOpen) return false;
    final DateTime? posted = DateTime.tryParse(askedService.date);
    if (posted == null) return false;
    return DateTime.now().difference(posted).inDays >= 90;
  }

  /// The counters, and when it was posted.
  ///
  /// Wraps, the time onto its own line when the chips leave it no room: as one row, «1 متقدم» and
  /// «1 مشاهدة» with the date ran 8.8px past the home carousel's card at the largest text size
  /// (rev22's F-2 on HOME-LARGE-TEXT). On one line the chips stay together at the start and the time
  /// at the end, as they were. The carousel's card leaves out the views.
  Widget _footer() {
    return Wrap(
      alignment: WrapAlignment.spaceBetween,
      crossAxisAlignment: WrapCrossAlignment.center,
      runSpacing: 4.h,
      children: [
        Wrap(
          spacing: 6.w,
          runSpacing: 4.h,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            if (askedService.applicationsCount > 0)
              AppChip(
                label: '${askedService.applicationsCount} متقدم',
                icon: Icons.how_to_reg,
              ),
            if (_isStale)
              const AppChip(
                label: 'طلب قديم',
                icon: Icons.history,
                color: Color(0xFFB07A05),
                background: Color(0x14B07A05),
              ),
            // Not on the carousel's card: the request's page shows the views among its facts,
            // and on this card they took the row the date needs.
            if (askedService.views > 0 && !compact)
              AppChip(
                label: '${askedService.views} مشاهدة',
                icon: Icons.visibility_outlined,
                color: AppTheme.textSecondary,
                background: Colors.grey.shade100,
              ),
          ],
        ),
        // The compact form drops the clock time and keeps just the date.
        Padding(
          padding: EdgeInsetsDirectional.only(start: 6.w),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(Icons.schedule, size: 12.r, color: AppTheme.textFaint),
              SizedBox(width: 4.w),
              Flexible(
                child: Text(
                  _dateLabel,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  textAlign: TextAlign.start,
                  style: TextStyle(fontSize: 11.r, color: AppTheme.textFaint),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

/// A count of pictures in Arabic, the site's words (main2, 6 Nov 2026): «صورة واحدة», «صورتان»,
/// «N صور» for three to ten, and «N صورة» above ten — where the chip said «2 صور» for two.
String photoCountLabel(int n) {
  if (n == 1) return 'صورة واحدة';
  if (n == 2) return 'صورتان';
  if (n >= 3 && n <= 10) return '$n صور';
  return '$n صورة';
}

