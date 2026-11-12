// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/api/deals_api.dart';
import '../../../logic/deal_cubit/deal_cubit.dart';
import '../../../styles/app_theme.dart';
import '../../../styles/my_style.dart';
import '../reviews/review_widgets.dart' show ReviewStars, kStarGold;
import 'deal_review_sheet.dart';

// THE PROPERTY DEAL IN THE CHAT (S-A/A-1; owner, 10 Nov 2026: in the chat opened from a property ad "someone will contact them
// through the app with one button; is it done? if yes the other rates and the property is closed"). The words are the contract's
// (contract-deal-rating-profile.md, A-1): the publisher's question and button, the confirmation, the other person's question.

/// The other party's name when the room has none to give.
const String kDealFallbackName = 'الطرف الآخر';

String dealProposeTitle(String name) => 'اتفقت مع $name؟';
const String kDealProposeSubtitle = 'تأكيد أخذ العقار يتيح له تقييمك، وتقييمك يظهر للجميع فيزيد ثقتهم بك';
const String kDealProposeButton = 'تم الاتفاق';

/// Which ads, when more than one of the publisher's was contacted by this person (at most five).
String dealSeveralAds(int count) =>
    count == 2 ? 'تواصل معك بشأن إعلانين من إعلاناتك' : 'تواصل معك بشأن $count إعلانات من إعلاناتك';

const String kDealDialogTitle = 'تأكيد أخذ العقار';
String dealDialogBody(String name) =>
    'سيُغلق الإعلان، ويُطلب من $name تأكيد الأمر ثم تقييمك. التقييمات تظهر للآخرين على إعلاناتك وتزيد ثقة الناس بك.';
const String kDealDialogPick = 'اختر الإعلان الذي اتفقتما عليه';
const String kDealDialogConfirm = 'تأكيد';
const String kDealDialogBack = 'رجوع';

String dealWaitingText(String name, String title) =>
    title.isEmpty ? 'بانتظار تأكيد $name لأخذ العقار' : 'بانتظار تأكيد $name لأخذ «$title»';
const String kDealWithdraw = 'سحب الطلب';

String dealAnswerTitle(String name) => '$name يؤكد أنك أخذت العقار. هل هذا صحيح؟';
const String kDealYes = 'نعم، أخذت العقار';
const String kDealNo = 'لا';

String _ad(String title) => title.isEmpty ? '' : ' «$title»';
String dealConfirmedOwner(String name, String title) => 'تم الاتفاق مع $name وأُغلق الإعلان${_ad(title)}';
String dealConfirmedTaker(String title) => 'أكدت أخذ العقار وأُغلق الإعلان${_ad(title)}';
String dealDeclinedOwner(String name, String title) => '$name لم يؤكد أخذ العقار${_ad(title)}';

// The rating (S-B): the person who took the property is asked to rate its publisher; both read the rating after.
String dealRateTitle(String name) => 'قيّم $name';
const String kDealRateNote = 'تقييمك يظهر للجميع ويساعدهم على اختيار من يتعاملون معه';
const String kDealRateButton = 'قيّم';
const String kDealRateThanks = 'شكرًا، تم تسجيل تقييمك';
String dealRatedByMe(String name) => 'قيّمت $name';
String dealRatedMe(String name) => '$name قيّمك';

/// What the strip is made of for one reading of a thread, in the order it is drawn.
enum DealBandKind { propose, waiting, answer, confirmed, declined }

class DealBand {
  const DealBand(this.kind, {this.deal, this.candidates = const <DealCandidate>[]});

  final DealBandKind kind;

  /// The deal a waiting, answer, confirmed or declined band is about.
  final Deal? deal;

  /// The ads a propose band offers.
  final List<DealCandidate> candidates;
}

/// The bands for [data], decided here and nowhere in a widget so every state is one line to test:
///  - an OPEN proposal is the only thing drawn: the question to the person named, or the publisher's wait. Whoever is asked
///    comes first even if they have ads of their own to propose (the server reads both ways round).
///  - otherwise, a confirmed deal is told to both sides, a declined one only to the publisher who asked, and the ads that can
///    be proposed make the question;
///  - withdrawn, voided and a state this build does not know draw nothing.
List<DealBand> dealBandsOf(ThreadDeal? data) {
  if (data == null) return const <DealBand>[];
  final Deal? deal = data.deal;
  if (deal != null && deal.phase == DealPhase.proposed) {
    return <DealBand>[DealBand(deal.mine == DealSide.taker ? DealBandKind.answer : DealBandKind.waiting, deal: deal)];
  }
  return <DealBand>[
    if (deal != null && deal.phase == DealPhase.confirmed) DealBand(DealBandKind.confirmed, deal: deal),
    if (deal != null && deal.phase == DealPhase.declined && deal.mine == DealSide.owner) DealBand(DealBandKind.declined, deal: deal),
    if (data.candidates.isNotEmpty) DealBand(DealBandKind.propose, candidates: data.candidates),
  ];
}

/// What a confirmed deal says under its line (S-B): the rating once there is one, to both sides; else, to the person who took the
/// property and only while the server says they may, the question. Decided here, like the bands, so each is one line to test.
enum DealNote { none, rate, rated }

DealNote dealNoteOf(Deal deal) {
  if (deal.review != null) return DealNote.rated;
  return deal.canRate && deal.mine == DealSide.taker ? DealNote.rate : DealNote.none;
}

/// The strip under the room's header: the publisher's «تم الاتفاق», the wait, the other person's question, or what came of it.
/// It draws nothing while [hidden] (the keyboard is up: the conversation keeps its room) and nothing for a thread with no deal.
class DealStrip extends StatelessWidget {
  const DealStrip({super.key, required this.cubit, required this.otherName, this.hidden = false});

  final DealCubit cubit;
  final String otherName;

  /// The room says so, not this widget: a Scaffold hands its body a MediaQuery with the keyboard's inset taken out, so only
  /// the page above it can tell the keyboard is up.
  final bool hidden;

  String get _name => otherName.trim().isEmpty ? kDealFallbackName : otherName.trim();

  @override
  Widget build(BuildContext context) {
    return BlocConsumer<DealCubit, DealStripState>(
      bloc: cubit,
      listenWhen: (DealStripState a, DealStripState b) => b.errors != a.errors && b.error != null,
      listener: (BuildContext context, DealStripState s) =>
          ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(s.error!))),
      builder: (BuildContext context, DealStripState s) {
        if (hidden) return const SizedBox.shrink();
        final List<DealBand> bands = dealBandsOf(s.data);
        if (bands.isEmpty) return const SizedBox.shrink();
        return Column(
          key: const ValueKey<String>('dealStrip'),
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[for (final DealBand b in bands) _band(context, b, s.busy)],
        );
      },
    );
  }

  Widget _band(BuildContext context, DealBand band, bool busy) {
    switch (band.kind) {
      case DealBandKind.propose:
        return _ProposeBand(
          name: _name,
          candidates: band.candidates,
          busy: busy,
          onPressed: () async {
            final DealCandidate? pick = await showDealProposeDialog(context, name: _name, candidates: band.candidates);
            if (pick != null) await cubit.propose(pick);
          },
        );
      case DealBandKind.waiting:
        return _WaitingBand(name: _name, title: band.deal!.propertyTitle, busy: busy, onWithdraw: cubit.withdraw);
      case DealBandKind.answer:
        return _AnswerBand(
          name: _name,
          title: band.deal!.propertyTitle,
          busy: busy,
          onYes: () => cubit.answer(true),
          onNo: () => cubit.answer(false),
        );
      case DealBandKind.confirmed:
        return _ConfirmedBand(
          deal: band.deal!,
          name: _name,
          busy: busy,
          onRate: () async {
            // The deal this sheet is opened for: by the time it is sent the strip can show another (the publisher confirms
            // another ad, a read comes back), and the rating goes to this deal or to none (DealCubit.rate).
            final String dealId = band.deal!.id;
            final DealReviewDraft? draft = await showDealReviewSheet(context, name: _name);
            if (draft == null) return;
            final bool taken = await cubit.rate(dealId, draft.rate, draft.body);
            if (taken && context.mounted) {
              ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text(kDealRateThanks)));
            }
          },
        );
      case DealBandKind.declined:
        return _ResultBand(
          kind: band.kind,
          icon: Icons.highlight_off_outlined,
          color: _declinedInk,
          text: dealDeclinedOwner(_name, band.deal!.propertyTitle),
        );
    }
  }
}

// The deal's greens and red are the notification tiles' (a yes, a no), so the strip and the inbox row say it in one colour.
const Color _confirmedInk = Color(0xFF2F8F5B);
const Color _declinedInk = Color(0xFFB3402B);

/// Every band sits in the same wash: a card on the white page, below the header and above the messages.
class _Frame extends StatelessWidget {
  const _Frame({required this.bandKey, required this.child});

  final String bandKey;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Container(
      key: ValueKey<String>('dealBand-$bandKey'),
      width: double.infinity,
      margin: EdgeInsets.fromLTRB(12.w, 8.h, 12.w, 0),
      padding: EdgeInsets.all(12.r),
      decoration: BoxDecoration(
        color: AppTheme.tint.withValues(alpha: 0.35),
        borderRadius: BorderRadius.circular(14.r),
        border: Border.all(color: AppTheme.accent.withValues(alpha: 0.25)),
      ),
      child: child,
    );
  }
}

TextStyle get _titleStyle => TextStyle(fontSize: 14.r, fontWeight: FontWeight.bold, color: AppTheme.textPrimary, height: 1.35);
TextStyle get _adStyle => TextStyle(fontSize: 12.r, fontWeight: FontWeight.w600, color: AppTheme.accent, height: 1.35);
TextStyle get _noteStyle => TextStyle(fontSize: 12.r, color: AppTheme.textSecondary, height: 1.45);

ButtonStyle get _primary => ElevatedButton.styleFrom(
      backgroundColor: AppTheme.accent,
      foregroundColor: Colors.white,
      minimumSize: Size(0, 36.h),
      padding: EdgeInsets.symmetric(horizontal: 14.w),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
      textStyle: TextStyle(fontSize: 13.r, fontWeight: FontWeight.bold),
    );

ButtonStyle get _secondary => OutlinedButton.styleFrom(
      foregroundColor: AppTheme.accent,
      minimumSize: Size(0, 36.h),
      padding: EdgeInsets.symmetric(horizontal: 14.w),
      side: BorderSide(color: AppTheme.accent.withValues(alpha: 0.5)),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
      textStyle: TextStyle(fontSize: 13.r, fontWeight: FontWeight.bold),
    );

class _ProposeBand extends StatelessWidget {
  const _ProposeBand({required this.name, required this.candidates, required this.busy, required this.onPressed});

  final String name;
  final List<DealCandidate> candidates;
  final bool busy;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    final String one = candidates.length == 1 ? candidates.single.title : '';
    return _Frame(
      bandKey: 'propose',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: <Widget>[
              Icon(Icons.handshake_outlined, size: 22.r, color: AppTheme.accent),
              SizedBox(width: 10.w),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Text(dealProposeTitle(name), maxLines: 2, overflow: TextOverflow.ellipsis, style: _titleStyle),
                    if (one.isNotEmpty) Text('«$one»', maxLines: 1, overflow: TextOverflow.ellipsis, style: _adStyle),
                    if (candidates.length > 1) Text(dealSeveralAds(candidates.length), style: _adStyle),
                  ],
                ),
              ),
              SizedBox(width: 8.w),
              ElevatedButton(
                key: const ValueKey<String>('dealPropose'),
                style: _primary,
                onPressed: busy ? null : onPressed,
                child: const Text(kDealProposeButton),
              ),
            ],
          ),
          SizedBox(height: 6.h),
          Text(kDealProposeSubtitle, style: _noteStyle),
        ],
      ),
    );
  }
}

class _WaitingBand extends StatelessWidget {
  const _WaitingBand({required this.name, required this.title, required this.busy, required this.onWithdraw});

  final String name;
  final String title;
  final bool busy;
  final Future<bool> Function() onWithdraw;

  @override
  Widget build(BuildContext context) {
    return _Frame(
      bandKey: 'waiting',
      child: Row(
        children: <Widget>[
          Icon(Icons.hourglass_top_rounded, size: 22.r, color: AppTheme.accent),
          SizedBox(width: 10.w),
          Expanded(child: Text(dealWaitingText(name, title), maxLines: 3, overflow: TextOverflow.ellipsis, style: _titleStyle)),
          SizedBox(width: 8.w),
          OutlinedButton(
            key: const ValueKey<String>('dealWithdraw'),
            style: _secondary,
            onPressed: busy ? null : () => onWithdraw(),
            child: const Text(kDealWithdraw),
          ),
        ],
      ),
    );
  }
}

class _AnswerBand extends StatelessWidget {
  const _AnswerBand({required this.name, required this.title, required this.busy, required this.onYes, required this.onNo});

  final String name;
  final String title;
  final bool busy;
  final Future<bool> Function() onYes;
  final Future<bool> Function() onNo;

  @override
  Widget build(BuildContext context) {
    return _Frame(
      bandKey: 'answer',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              Icon(Icons.handshake_outlined, size: 22.r, color: AppTheme.accent),
              SizedBox(width: 10.w),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Text(dealAnswerTitle(name), style: _titleStyle),
                    if (title.isNotEmpty) Text('«$title»', maxLines: 1, overflow: TextOverflow.ellipsis, style: _adStyle),
                  ],
                ),
              ),
            ],
          ),
          SizedBox(height: 10.h),
          Row(
            children: <Widget>[
              Expanded(
                flex: 3,
                child: ElevatedButton(
                  key: const ValueKey<String>('dealYes'),
                  style: _primary,
                  onPressed: busy ? null : () => onYes(),
                  child: const Text(kDealYes),
                ),
              ),
              SizedBox(width: 8.w),
              Expanded(
                flex: 1,
                child: OutlinedButton(
                  key: const ValueKey<String>('dealNo'),
                  style: _secondary,
                  onPressed: busy ? null : () => onNo(),
                  child: const Text(kDealNo),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

/// «تم الاتفاق»: what the deal came to, and under it (S-B) the question to the person who took the property, or the rating.
class _ConfirmedBand extends StatelessWidget {
  const _ConfirmedBand({required this.deal, required this.name, required this.busy, required this.onRate});

  final Deal deal;
  final String name;
  final bool busy;
  final Future<void> Function() onRate;

  @override
  Widget build(BuildContext context) {
    final bool owner = deal.mine == DealSide.owner;
    final DealNote note = dealNoteOf(deal);
    final DealReview? review = deal.review;
    return _Frame(
      bandKey: 'confirmed',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              Icon(Icons.task_alt_outlined, size: 20.r, color: _confirmedInk),
              SizedBox(width: 10.w),
              Expanded(
                child: Text(
                  owner ? dealConfirmedOwner(name, deal.propertyTitle) : dealConfirmedTaker(deal.propertyTitle),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.w600, color: _confirmedInk, height: 1.35),
                ),
              ),
            ],
          ),
          if (note == DealNote.rate) ...<Widget>[
            Divider(height: 18.h, color: AppTheme.accent.withValues(alpha: 0.2)),
            Row(
              key: const ValueKey<String>('dealRatePrompt'),
              children: <Widget>[
                Icon(Icons.star_rounded, size: 22.r, color: kStarGold),
                SizedBox(width: 10.w),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Text(dealRateTitle(name), maxLines: 1, overflow: TextOverflow.ellipsis, style: _titleStyle),
                      Text(kDealRateNote, style: _noteStyle),
                    ],
                  ),
                ),
                SizedBox(width: 8.w),
                ElevatedButton(
                  key: const ValueKey<String>('dealRate'),
                  style: _primary,
                  onPressed: busy ? null : () => onRate(),
                  child: const Text(kDealRateButton),
                ),
              ],
            ),
          ],
          if (note == DealNote.rated && review != null) ...<Widget>[
            Divider(height: 18.h, color: AppTheme.accent.withValues(alpha: 0.2)),
            Column(
              key: const ValueKey<String>('dealRated'),
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Row(
                  children: <Widget>[
                    Flexible(
                      child: Text(owner ? dealRatedMe(name) : dealRatedByMe(name), maxLines: 1, overflow: TextOverflow.ellipsis, style: _titleStyle),
                    ),
                    SizedBox(width: 8.w),
                    ReviewStars(rating: review.rate, size: 15.r),
                    SizedBox(width: 4.w),
                    Text(_scoreText(review.rate), style: _adStyle),
                  ],
                ),
                if (review.body.isNotEmpty) ...<Widget>[
                  SizedBox(height: 4.h),
                  Text(review.body, maxLines: 3, overflow: TextOverflow.ellipsis, style: _noteStyle),
                ],
              ],
            ),
          ],
        ],
      ),
    );
  }
}

/// One decimal always, as a project's tile writes it: 4.0 for a whole score, 4.5 for a half.
String _scoreText(double rate) => rate.toStringAsFixed(1);

class _ResultBand extends StatelessWidget {
  const _ResultBand({required this.kind, required this.icon, required this.color, required this.text});

  final DealBandKind kind;
  final IconData icon;
  final Color color;
  final String text;

  @override
  Widget build(BuildContext context) {
    return _Frame(
      bandKey: kind.name,
      child: Row(
        children: <Widget>[
          Icon(icon, size: 20.r, color: color),
          SizedBox(width: 10.w),
          Expanded(
            child: Text(
              text,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.w600, color: color, height: 1.35),
            ),
          ),
        ],
      ),
    );
  }
}

/// «تأكيد أخذ العقار»: the publisher confirms before the person named is asked. With several ads this person contacted, the
/// publisher says which one first. Answers the ad confirmed, or null for «رجوع» (and for tapping outside).
Future<DealCandidate?> showDealProposeDialog(
  BuildContext context, {
  required String name,
  required List<DealCandidate> candidates,
}) {
  assert(candidates.isNotEmpty, 'a proposal is made for an ad');
  return showDialog<DealCandidate>(
    context: context,
    builder: (BuildContext ctx) => _ProposeDialog(name: name, candidates: candidates),
  );
}

class _ProposeDialog extends StatefulWidget {
  const _ProposeDialog({required this.name, required this.candidates});

  final String name;
  final List<DealCandidate> candidates;

  @override
  State<_ProposeDialog> createState() => _ProposeDialogState();
}

class _ProposeDialogState extends State<_ProposeDialog> {
  /// The newest contact first, as the server sends them, so the likeliest ad is already chosen.
  int _picked = 0;

  @override
  Widget build(BuildContext context) {
    final List<DealCandidate> ads = widget.candidates;
    final DealCandidate only = ads.first;
    return AlertDialog(
      key: const ValueKey<String>('dealDialog'),
      backgroundColor: Colors.white,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20.r)),
      title: Text(
        kDealDialogTitle,
        textAlign: TextAlign.start,
        style: MyStyles.textMedium.copyWith(color: MyStyles.c2, fontSize: 16.r),
      ),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            if (ads.length == 1 && only.title.isNotEmpty) ...<Widget>[
              Text('«${only.title}»', style: _adStyle.copyWith(fontSize: 13.r)),
              SizedBox(height: 8.h),
            ],
            if (ads.length > 1) ...<Widget>[
              Text(kDealDialogPick, style: _titleStyle.copyWith(fontSize: 13.r)),
              SizedBox(height: 4.h),
              for (int i = 0; i < ads.length; i++) _choice(i, ads[i]),
              SizedBox(height: 8.h),
            ],
            Text(
              dealDialogBody(widget.name),
              style: MyStyles.textsmall.copyWith(color: Colors.black87, fontSize: 13.r),
            ),
          ],
        ),
      ),
      actionsAlignment: MainAxisAlignment.spaceBetween,
      actions: <Widget>[
        ElevatedButton(
          key: const ValueKey<String>('dealDialogConfirm'),
          style: ElevatedButton.styleFrom(
            backgroundColor: MyStyles.c2,
            foregroundColor: Colors.white,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
          ),
          onPressed: () => Navigator.of(context).pop(ads[_picked]),
          child: Text(kDealDialogConfirm, style: MyStyles.textsmall.copyWith(fontSize: 13.r)),
        ),
        OutlinedButton(
          key: const ValueKey<String>('dealDialogBack'),
          style: OutlinedButton.styleFrom(
            foregroundColor: MyStyles.c2,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
          ),
          onPressed: () => Navigator.of(context).pop(),
          child: Text(kDealDialogBack, style: MyStyles.textsmall.copyWith(fontSize: 13.r, color: MyStyles.c2)),
        ),
      ],
    );
  }

  Widget _choice(int index, DealCandidate ad) {
    final bool on = index == _picked;
    return Semantics(
      inMutuallyExclusiveGroup: true,
      selected: on,
      child: InkWell(
        key: ValueKey<String>('dealDialogPick-$index'),
        borderRadius: BorderRadius.circular(8.r),
        onTap: () => setState(() => _picked = index),
        child: Padding(
          padding: EdgeInsets.symmetric(vertical: 6.h),
          child: Row(
            children: <Widget>[
              Icon(on ? Icons.radio_button_checked : Icons.radio_button_off, size: 20.r, color: on ? MyStyles.c2 : Colors.black38),
              SizedBox(width: 8.w),
              Expanded(
                child: Text(
                  ad.title.isEmpty ? 'إعلان بلا عنوان' : ad.title,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontSize: 13.r, color: AppTheme.textPrimary, fontWeight: on ? FontWeight.bold : FontWeight.normal),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
