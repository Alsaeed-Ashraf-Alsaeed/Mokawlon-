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
import '../../data/projects/project_schema.dart';
import 'project_plan/plan_widgets.dart' show formatAmount;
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

/// How many offers a project has, in Arabic number forms (`arabicCounted`): «عرض واحد», «عرضان», «3 عروض», «11 عرضًا».
String offersCountLabel(int n) => arabicCounted(n, const <String>['عرض واحد', 'عرضان', 'عروض', 'عرضًا']);

/// What a contractor reads first on a card with no offers yet, while the project still takes them.
const String kFirstOfferInvite = 'كن أول من يقدّم';

/// What the price box says where the customer stated no budget: grey, because an absent price must not shout.
const String kNoBudgetTop = 'بدون';
const String kNoBudgetBottom = 'ميزانية';

/// The project card's title: the project type's own name («تجديد حمامات»), where it has one the catalogue knows; else
/// the trades it was filed under, else «طلب مشروع» ([AskedService.publicHeading]). Never the poster's name: that
/// said nothing about the job (the owner, 15 Nov 2026: «add more details»); the poster has the card's bottom row.
String projectCardTitle(AskedService s) => s.spec?.label ?? s.publicHeading;

/// The line under the title: what the contract covers, then where — «توريد وتنفيذ · الرياض، الملقا». The scope only
/// when the row names one this build knows ([projectScopeFrom] reads anything else as the widest, which would be a
/// guess printed as a fact); the district only where the row names one.
String projectCardPlace(AskedService s) {
  final String raw = s.contractScope.trim();
  String scope = '';
  for (final ProjectScope known in ProjectScope.values) {
    if (known.name == raw) scope = known.label;
  }
  final String district = s.districtName.trim();
  final String place = district.isEmpty ? s.locationLabel : '${s.locationLabel}، $district';
  return scope.isEmpty ? place : '$scope · $place';
}

/// One line of the price box: the word that says which bound it is, and the amount.
typedef ProjectPriceLine = ({String word, String figure});

/// The price box, in words a customer and a contractor both read the same way (the owner, 15 Nov 2026, first-hand: «the
/// price card in the projects cards looks bad add from to because i can't understand it»): «من 20,000» over «إلى 40,000»
/// for a range; «حتى 15,000» where only the most was stated; «من 80,000» where only the least; the one amount, with no
/// word, where both bounds are the same. «ريال» closes the last line. Null where no budget was stated.
List<ProjectPriceLine>? projectCardPrice(AskedService s) {
  final bool hasMin = s.budgetMin > 0;
  final bool hasMax = s.budgetMax > 0;
  if (hasMin && hasMax) {
    if (s.budgetMin == s.budgetMax) return <ProjectPriceLine>[(word: '', figure: formatAmount(s.budgetMax))];
    return <ProjectPriceLine>[(word: 'من', figure: formatAmount(s.budgetMin)), (word: 'إلى', figure: formatAmount(s.budgetMax))];
  }
  if (hasMax) return <ProjectPriceLine>[(word: 'حتى', figure: formatAmount(s.budgetMax))];
  if (hasMin) return <ProjectPriceLine>[(word: 'من', figure: formatAmount(s.budgetMin))];
  return null;
}

/// «موعد البدء» for the card's line of counts: «البدء: خلال أسبوع». Null where the row carries none, and for «غير محدد»,
/// which tells a contractor nothing a missing line does not.
String? projectCardStart(AskedService s) {
  final String start = s.startWindow;
  if (start.isEmpty || start == 'غير محدد') return null;
  return 'البدء: $start';
}

/// One published project (service request), the same on every surface that lists projects: the home carousel, all
/// projects, saved, «طلباتي», a public profile and the moderators' queue.
///
/// The owner's design B (15 Nov 2026, first-hand: «B is good but add also the avatar of the publisher»): the price in a
/// dark green box at the top end, the biggest text on the card (the owner: «the price more highlighted»); the project
/// type as the title, the contract and the place under it; two lines of description; the trades in grey; a line of
/// counts (offers in Arabic forms, views, photos); and a bottom row with the poster's picture and first name, the age
/// and the save button. The customer's phone number is deliberately absent — contact happens through the chat that
/// approval creates.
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

  /// The viewer's own project: a «طلباتي» row names the bearer's phone, and no other row names one.
  bool get _own => askedService.customerPhone.isNotEmpty;

  @override
  Widget build(BuildContext context) {
    // The signed-in account is read only for a row that can be the viewer's own (it names a phone and carries no
    // picture): a board's card names nobody, and asks nothing.
    final UserModel? me = _own && askedService.customerImageUrl.trim().isEmpty ? signedInUser(context) : null;
    final Widget? counts = _counts();
    return InkWell(
      onTap: onTap,
      borderRadius: AppTheme.radius,
      child: Container(
        width: width,
        padding: EdgeInsets.all(14.r),
        decoration: AppTheme.cardDecoration,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          // The carousel hands every card the same fixed height: the description takes the slack, so the bottom row
          // sits on the same baseline across the row.
          mainAxisSize: compact ? MainAxisSize.max : MainAxisSize.min,
          children: <Widget>[
            _header(),
            SizedBox(height: 10.h),
            if (compact) Expanded(child: _description()) else _description(),
            if (askedService.services.isNotEmpty) ...<Widget>[
              SizedBox(height: 8.h),
              if (compact)
                Align(
                  alignment: AlignmentDirectional.centerStart,
                  child: TradeChips(services: askedService.services, compact: true, max: 2, oneLine: true, neutral: true),
                )
              else
                TradeChips(services: askedService.services, max: 3, neutral: true),
            ],
            if (counts != null) ...<Widget>[SizedBox(height: 10.h), counts],
            SizedBox(height: 10.h),
            Divider(height: 1.h, color: AppTheme.divider),
            SizedBox(height: 8.h),
            _footer(me),
          ],
        ),
      ),
    );
  }

  /// The badge line, the title and the place line at the start; the price box at the end. The title and the place take
  /// a second line rather than cut: beside the price box at the largest text, «تجديد حمامات» drew «تجديد ح…».
  Widget _header() {
    final Widget? badge = _badge();
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              if (badge != null) ...<Widget>[
                // Scaled down rather than overflow where a long pill («أُخفي بعد مراجعة بلاغ») meets the price box.
                Align(
                  alignment: AlignmentDirectional.centerStart,
                  child: FittedBox(fit: BoxFit.scaleDown, alignment: AlignmentDirectional.centerStart, child: badge),
                ),
                SizedBox(height: 6.h),
              ],
              Text(
                projectCardTitle(askedService),
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(fontSize: 16.r, fontWeight: FontWeight.w800, color: AppTheme.textPrimary),
              ),
              SizedBox(height: 2.h),
              Text(
                projectCardPlace(askedService),
                // One line on the carousel's card, whose height is fixed for the fullest card: the scope and the city
                // lead, and a long district is what is cut.
                maxLines: compact ? 1 : 2,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(fontSize: 11.r, color: AppTheme.textSecondary),
              ),
            ],
          ),
        ),
        SizedBox(width: 8.w),
        _PriceBox(price: projectCardPrice(askedService), compact: compact),
      ],
    );
  }

  /// «عاجل» while the project is open; otherwise its status. The open pill only on the viewer's own list, where open
  /// is news beside pending and rejected: on the board every project is open, and «مفتوح» on each said nothing.
  Widget? _badge() {
    // TAKEDOWN READ-ONLY: served on the owner's own list alone, so no board card is ever one.
    if (askedService.takenDown) return const TakenDownPill();
    final AskedServiceStatus status = askedService.status;
    if (status == AskedServiceStatus.open) {
      if (askedService.isUrgent) return const _UrgentChip();
      if (!_own) return null;
      return AppChip(label: 'مفتوح', icon: Icons.lock_open, color: AppTheme.accent, background: AppTheme.tint);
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

  /// The photos the card's small picture shows: a project's own read carries them all; a board card carries its first
  /// site photo alone (the owner, 15 Nov 2026: a real photo on the card, and of three placements, «A»). Empty: no
  /// picture, and the description takes the row.
  List<String> get _photos {
    if (askedService.hasImages) return askedService.images;
    final String cover = askedService.coverPhoto;
    return cover.isEmpty ? const <String>[] : <String>[cover];
  }

  /// The description, with the project's photo beside it where the row carries one: 64 on a list card, with three
  /// lines beside it (three lines are 56 tall, within the photo's 64). The carousel's card keeps as many
  /// WHOLE lines as its fixed height leaves (two at most), never one cut through its middle, and the photo only where
  /// that height holds one of at least 40 (52 at most): at the largest text the fullest card has no room for it, and a
  /// sliver of a photo shows nothing.
  Widget _description() {
    final TextStyle style = TextStyle(fontSize: 12.5.r, color: const Color(0xB3000000), height: 1.5);
    Text text(int lines) => Text(
          askedService.serviceDetails,
          textAlign: TextAlign.start,
          maxLines: lines,
          overflow: TextOverflow.ellipsis,
          style: style,
        );
    final List<String> photos = _photos;
    Widget beside(double side, Widget words) => Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            SitePhotoThumbnail(key: const ValueKey<String>('projectCardPhoto'), urls: photos, size: side),
            SizedBox(width: 10.w),
            Expanded(child: words),
          ],
        );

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
          // A pixel of grace: the foot of a line at 1.5 is its leading, and losing it shows nothing.
          final int lines = line <= 0 ? 2 : ((box.maxHeight + 1) / line).floor().clamp(0, 2);
          final Widget words =
              lines == 0 ? const SizedBox.shrink() : Align(alignment: AlignmentDirectional.topStart, child: text(lines));
          if (photos.isEmpty || box.maxHeight < 40.r) return words;
          return beside(box.maxHeight < 52.r ? box.maxHeight : 52.r, words);
        },
      );
    }

    if (photos.isEmpty) return text(2);
    return beside(64.r, text(3));
  }

  /// The photo COUNT where no thumbnail shows the photos: always on the carousel's card, and on a board card, which
  /// carries a count and not the photos (H5-0b).
  bool get _countsPhotos => askedService.photoTotal > 0 && (compact || !askedService.hasImages);

  /// Whether a contractor is told no offer has been made yet: on an open project that is not the viewer's own.
  bool get _invites => askedService.applicationsCount == 0 && askedService.isOpen && !_own;

  /// The line a contractor judges a project by besides its price: how many offers already (competition), how many
  /// looked, how many photos, and whether it has sat open long enough to check before quoting. Null when it says
  /// nothing. The carousel's card leaves the views to the project's page. And when the work starts («موعد البدء»).
  Widget? _counts() {
    final List<Widget> items = <Widget>[
      if (askedService.applicationsCount > 0)
        _Meta(icon: Icons.people_alt_outlined, label: offersCountLabel(askedService.applicationsCount))
      else if (_invites)
        _Meta(icon: Icons.people_alt_outlined, label: kFirstOfferInvite, colour: AppTheme.accent),
      if (askedService.views > 0 && !compact)
        _Meta(icon: Icons.visibility_outlined, label: '${askedService.views}'),
      if (_countsPhotos) _Meta(icon: Icons.photo_camera_outlined, label: photoCountLabel(askedService.photoTotal)),
      if (projectCardStart(askedService) case final String start) _Meta(icon: Icons.event_outlined, label: start),
      if (_isStale) const _Meta(icon: Icons.history, label: 'طلب قديم', colour: Color(0xFFB07A05)),
    ];
    if (items.isEmpty) return null;
    return Wrap(spacing: 12.w, runSpacing: 4.h, crossAxisAlignment: WrapCrossAlignment.center, children: items);
  }

  /// Who posted it, and when; the save button at the end (not on the carousel's narrow card, nor on a project hidden
  /// after a report, which is read-only). The picture: the row's (or, on the viewer's own row, the viewer's); where
  /// there is none, the first letter of the name, never the stock picture.
  Widget _footer(UserModel? me) {
    final String name = _posterName(me);
    return Row(
      children: <Widget>[
        RemoteAvatar(
          key: const ValueKey<String>('projectCardPosterAvatar'),
          url: projectPosterPicture(askedService, me),
          radius: 12.r,
          backgroundColor: AppTheme.tint,
          fallbackAsset: 'assets/images/owner1.png',
          fallbackLetter: name.isEmpty ? '' : name.characters.first,
        ),
        SizedBox(width: 6.w),
        Expanded(
          child: Text(
            name,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(fontSize: 11.5.r, fontWeight: FontWeight.w700, color: AppTheme.textSecondary),
          ),
        ),
        SizedBox(width: 6.w),
        Icon(Icons.schedule, size: 12.r, color: AppTheme.textFaint),
        SizedBox(width: 3.w),
        Text(
          _dateLabel,
          maxLines: 1,
          style: TextStyle(fontSize: 11.r, color: AppTheme.textFaint),
        ),
        if (!compact && !askedService.takenDown) ...<Widget>[
          SizedBox(width: 4.w),
          SaveRequestButton(askedService: askedService, size: 18.r),
        ],
      ],
    );
  }

  /// The customer's name where the row carries one (the moderators' queue); else the poster's first name (0318); else,
  /// on the viewer's own row, the first word of the viewer's own name.
  String _posterName(UserModel? me) {
    if (askedService.customerName.trim().isNotEmpty) return askedService.customerName.trim();
    if (askedService.posterFirstName.trim().isNotEmpty) return askedService.posterFirstName.trim();
    final String mine = me?.name.trim() ?? '';
    return mine.isEmpty ? '' : mine.split(RegExp(r'\s+')).first;
  }

  /// The project's age, read the way a person would say it («منذ 4 أشهر»): a truncated timestamp made every project
  /// look equally current. Falls back to the old truncation for a date that will not parse.
  String get _dateLabel {
    final String raw = askedService.date;
    final DateTime? posted = DateTime.tryParse(raw);
    if (posted != null) return arabicRelativeTime(posted);
    return raw.length >= 10 ? raw.substring(0, 10) : raw;
  }

  /// Open for ninety days or more: «check before you quote», not «this is dead». Only on an open project.
  bool get _isStale {
    if (!askedService.isOpen) return false;
    final DateTime? posted = DateTime.tryParse(askedService.date);
    if (posted == null) return false;
    return DateTime.now().difference(posted).inDays >= 90;
  }
}

/// The price box at the card's top end: the figure in white on the app's dark green, the biggest text on the card;
/// grey «بدون / ميزانية» where none was stated. The figure scales down rather than overflow (100,000,000 at the largest
/// text), and never ellipsises: a cut budget reads as another budget.
class _PriceBox extends StatelessWidget {
  const _PriceBox({required this.price, required this.compact});

  final List<ProjectPriceLine>? price;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final List<ProjectPriceLine>? lines = price;
    // Smaller than the title (the owner, 15 Nov 2026: «the size of the price reduce it the size of the cards is the
    // same»): the green box carries the price, not the size of its digits, and two lines of these are shorter than the
    // one large figure and its note were, so no card grows.
    final TextStyle figure = TextStyle(fontSize: (compact ? 14 : 15).r, fontWeight: FontWeight.w800, color: Colors.white, height: 1.25);
    final TextStyle small = TextStyle(fontSize: 10.r, fontWeight: FontWeight.w700, color: Colors.white70);
    return ConstrainedBox(
      constraints: BoxConstraints(maxWidth: compact ? 112.w : 136.w, minWidth: 64.w),
      child: Container(
        key: const ValueKey<String>('projectCardPrice'),
        padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 8.h),
        decoration: BoxDecoration(
          color: lines == null ? const Color(0xFFF1F3F2) : AppTheme.accent,
          borderRadius: BorderRadius.circular(14.r),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: lines == null
              ? <Widget>[
                  Text(kNoBudgetTop, maxLines: 1, style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.w800, color: AppTheme.textSecondary)),
                  Text(kNoBudgetBottom, maxLines: 1, style: TextStyle(fontSize: 10.r, color: AppTheme.textFaint)),
                ]
              : <Widget>[
                  for (int i = 0; i < lines.length; i++)
                    // One line, scaled down rather than cut: «إلى 100,000,000 ريال» is wider than the box.
                    FittedBox(
                      fit: BoxFit.scaleDown,
                      alignment: AlignmentDirectional.centerStart,
                      child: Row(
                        key: ValueKey<String>('projectCardPriceLine$i'),
                        mainAxisSize: MainAxisSize.min,
                        crossAxisAlignment: CrossAxisAlignment.center,
                        children: <Widget>[
                          if (lines[i].word.isNotEmpty) ...<Widget>[Text(lines[i].word, style: small), SizedBox(width: 4.w)],
                          Text(
                            lines[i].figure,
                            key: ValueKey<String>('projectCardPriceFigure$i'),
                            maxLines: 1,
                            textDirection: TextDirection.ltr,
                            style: figure,
                          ),
                          if (i == lines.length - 1) ...<Widget>[SizedBox(width: 4.w), Text('ريال', style: small)],
                        ],
                      ),
                    ),
                ],
        ),
      ),
    );
  }
}

/// One count on the card's counts line: a small grey icon and its words; [colour] for the one that is news.
class _Meta extends StatelessWidget {
  const _Meta({required this.icon, required this.label, this.colour});

  final IconData icon;
  final String label;
  final Color? colour;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        Icon(icon, size: 13.r, color: colour ?? AppTheme.textFaint),
        SizedBox(width: 3.w),
        Flexible(
          child: Text(
            label,
            style: TextStyle(
              fontSize: 11.r,
              color: colour ?? AppTheme.textSecondary,
              fontWeight: colour == null ? FontWeight.w400 : FontWeight.w700,
            ),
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

