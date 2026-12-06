// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/api/deals_api.dart';
import '../../../logic/deal_cubit/deal_cubit.dart';
import '../../../styles/app_theme.dart';
import '../../../styles/my_style.dart';
import '../quotes/step_comment.dart' show isolatedPersonName;
import '../reviews/review_widgets.dart' show ReviewStars, kStarGold;
import 'deal_review_sheet.dart';

// THE PROPERTY DEAL IN THE CHAT (S-A/A-1; owner, 10 Nov 2026: in the chat opened from a property ad "someone will contact them
// through the app with one button; is it done? if yes the other rates and the property is closed"). The words are the contract's
// (contract-deal-rating-profile.md, A-1): the publisher's question and button, the confirmation, the other person's question.

/// The other party's name when the room has none to give.
const String kDealFallbackName = 'الطرف الآخر';

/// The name every one of a deal's sentences says (pathwalk NAME-ISO, 6 Dec 2026): the other party's, trimmed, as ONE isolate
/// ([isolatedPersonName]), so a Latin name such as «Al Waha Contracting & Maintenance Est.» keeps its full stop at its own end inside
/// the Arabic sentence; [kDealFallbackName] bare when the room gives none. The strip and the answer dialog take their name from here and
/// hand it, isolated, to the sentence builders below and to [showDealReviewSheet], which therefore never isolate it again: a second
/// isolate would draw two nested pairs. The builders keep the name as they are given it (the site's tests read their lines).
String dealSaidName(String otherName) => otherName.trim().isEmpty ? kDealFallbackName : isolatedPersonName(otherName);

// GOODS TOO (S-G2; owner, 12 Nov 2026: «goods too, like property, with a button in the chat ... both accepts then the who buys
// can rate the one who published the same as the property»): the same sentences, with «السلعة» where a property's say «العقار».

/// «العقار» or «السلعة»: the one word a deal's sentences change by kind.
String dealThingWord(DealThing thing) => thing == DealThing.good ? 'السلعة' : 'العقار';

/// The kind every one of [candidates] shares, or null when the publisher's ads this person contacted are of both kinds.
DealThing? dealThingOfAll(List<DealCandidate> candidates) {
  final Set<DealThing> kinds = <DealThing>{for (final DealCandidate c in candidates) c.thing};
  return kinds.length == 1 ? kinds.single : null;
}

String dealProposeTitle(String name) => 'اتفقت مع $name؟';

/// Under the publisher's button; [thing] null when the ads offered are of both kinds.
String dealProposeSubtitle(DealThing? thing) =>
    '${thing == null ? 'تأكيد الاتفاق' : 'تأكيد أخذ ${dealThingWord(thing)}'} يتيح له تقييمك، وتقييمك يظهر للجميع فيزيد ثقتهم بك';
const String kDealProposeButton = 'تم الاتفاق';

/// Which ads, when more than one of the publisher's was contacted by this person (at most five).
String dealSeveralAds(int count) =>
    count == 2 ? 'تواصل معك بشأن إعلانين من إعلاناتك' : 'تواصل معك بشأن $count إعلانات من إعلاناتك';

/// The dialog's title, by the kind of the ad picked in it.
String dealDialogTitle(DealThing thing) => 'تأكيد أخذ ${dealThingWord(thing)}';
String dealDialogBody(String name) =>
    'سيُغلق الإعلان، ويُطلب من $name تأكيد الأمر ثم تقييمك. التقييمات تظهر للآخرين على إعلاناتك وتزيد ثقة الناس بك.';
const String kDealDialogPick = 'اختر الإعلان الذي اتفقتما عليه';
const String kDealDialogConfirm = 'تأكيد';
const String kDealDialogBack = 'رجوع';

String dealWaitingText(String name, String title, {DealThing thing = DealThing.property}) =>
    title.isEmpty ? 'بانتظار تأكيد $name لأخذ ${dealThingWord(thing)}' : 'بانتظار تأكيد $name لأخذ «$title»';
const String kDealWithdraw = 'سحب الطلب';

String dealAnswerTitle(String name, {DealThing thing = DealThing.property}) =>
    '$name يؤكد أنك أخذت ${dealThingWord(thing)}. هل هذا صحيح؟';
String dealYes(DealThing thing) => 'نعم، أخذت ${dealThingWord(thing)}';
const String kDealNo = 'لا';
/// The dialog's third answer (E6): not now. The band in the top card keeps asking.
const String kDealLater = 'لاحقًا';

String _ad(String title) => title.isEmpty ? '' : ' «$title»';
String dealConfirmedOwner(String name, String title) => 'تم الاتفاق مع $name وأُغلق الإعلان${_ad(title)}';
String dealConfirmedTaker(String title, {DealThing thing = DealThing.property}) =>
    'أكدت أخذ ${dealThingWord(thing)} وأُغلق الإعلان${_ad(title)}';
String dealDeclinedOwner(String name, String title, {DealThing thing = DealThing.property}) =>
    '$name لم يؤكد أخذ ${dealThingWord(thing)}${_ad(title)}';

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

/// THE ROOM'S TOP CARD (owner, 13 Nov 2026, first-hand: «make the card better and more compact attached to the top chat to be in
/// the same card as the property about this»): what the conversation is about ([header], the room's ChatAboutBand) and, under it
/// in the SAME card, the deal: the publisher's «تم الاتفاق», the wait, the other person's question, or what came of it. The deal's
/// part draws nothing while [hidden] (the keyboard is up: the conversation keeps its room) and nothing for a thread with no deal;
/// the card draws nothing at all when it has neither. When the advert closed (0447), a line says so between the two
/// ([closedLine]), and a read-only chat offers no deal at all ([deals]).
class DealStrip extends StatelessWidget {
  const DealStrip({
    super.key,
    required this.cubit,
    required this.otherName,
    this.hidden = false,
    this.keyboardUp = false,
    this.header,
    this.aboutAdvertId,
    this.closedLine,
    this.agreed = false,
    this.deals = true,
  });

  final DealCubit cubit;
  final String otherName;

  /// The room says so, not this widget: a Scaffold hands its body a MediaQuery with the keyboard's inset taken out, so only
  /// the page above it can tell the keyboard is up.
  final bool hidden;

  /// [hidden] is because the keyboard is up (and not because the other account is gone, which the room never says here): what the
  /// deal came to is still SAID, in one line, where its band is not drawn. The publisher's open proposal (pathwalk F33, the owner on
  /// 25 Nov 2026: nothing said the person named had not answered), and then its outcome, in the band's own words and with no button:
  /// the refusal «لم يؤكد …» and the closing «تم الاتفاق …» (a withdrawn or voided deal has no band, so it has no line either).
  /// Said to the publisher only: the person who answered knows what they answered.
  final bool keyboardUp;

  /// The card's first row: what the conversation is about. Null for the pair's general conversation, which is about no advert.
  final Widget? header;

  /// The advert the conversation is about. A band about that same advert does not repeat its title: the header says it already.
  final String? aboutAdvertId;

  /// What became of the advert (0447), in the room's words: closed, or closed with the two of them agreed ([agreed]). Drawn
  /// under the header and above the deal; null while the advert is open. Hidden with the deal while [hidden]. The agreed line
  /// is not drawn over a confirmed deal's band, which says the same («تم الاتفاق مع … وأُغلق الإعلان», «أكدت أخذ … وأُغلق
  /// الإعلان») with the rating under it, and the composer below says the rest: the card stays compact (the owner, 13 Nov
  /// 2026). It is drawn where no band says it: a project, which has no deal band, or a deal not read yet.
  final String? closedLine;

  /// [closedLine] says the two of them agreed: drawn as the deal's good news, not as a closing.
  final bool agreed;

  /// Whether any deal is offered or answered here: not in a chat the advert's closing made read-only, where nothing about it
  /// can be proposed or answered (the owner's approved chats plan, 13 Nov 2026).
  final bool deals;

  String get _name => dealSaidName(otherName);

  /// The title a band names for [advertId]'s advert: [title], unless the card's header already names that advert.
  String _titleOf(String advertId, String title) => header != null && advertId == aboutAdvertId ? '' : title;

  @override
  Widget build(BuildContext context) {
    return BlocConsumer<DealCubit, DealStripState>(
      bloc: cubit,
      listenWhen: (DealStripState a, DealStripState b) => b.errors != a.errors && b.error != null,
      listener: (BuildContext context, DealStripState s) =>
          ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(s.error!))),
      builder: (BuildContext context, DealStripState s) {
        final List<DealBand> bands = hidden || !deals ? const <DealBand>[] : dealBandsOf(s.data);
        final bool saidByBand = agreed && bands.any((DealBand b) => b.kind == DealBandKind.confirmed);
        final String? line = hidden || saidByBand ? null : closedLine;
        // THE WAIT, AND WHAT BECAME OF IT, ARE NEVER LEFT UNSAID: while the keyboard hides the bands, the publisher's open proposal is one
        // quiet line, so the person who is typing still reads that the person named has not answered (pathwalk F33), and the answer
        // when it comes (the refusal, the closing: the band's own words), where a wait that simply went said nothing (review of 0520, M1).
        // Only that: no button, nothing else; a deal with nothing to say (the question not yet asked, a withdrawn or voided one) is none.
        final DealBand? quiet = hidden && keyboardUp && deals ? _quietBandOf(s.data) : null;
        if (bands.isEmpty && header == null && line == null && quiet == null) return const SizedBox.shrink();
        return _Card(
          header: header,
          note: line == null ? null : _ClosedLine(text: line, agreed: agreed),
          deal: bands.isEmpty
              ? (quiet == null ? null : _quietLine(quiet))
              : Column(
                  key: const ValueKey<String>('dealStrip'),
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: <Widget>[
                    for (int i = 0; i < bands.length; i++) ...<Widget>[
                      if (i > 0) const _Rule(),
                      _band(context, bands[i], s.busy),
                    ],
                  ],
                ),
        );
      },
    );
  }

  /// The one band of [data] that a quiet line can say: the PUBLISHER's wait, closing or refusal (the person who answered knows what
  /// they answered). The question put to the person named ([DealBandKind.answer]) is asked in a dialog of its own and the ads to
  /// propose make a button, so neither is a line.
  DealBand? _quietBandOf(ThreadDeal? data) {
    for (final DealBand b in dealBandsOf(data)) {
      final bool says = b.kind == DealBandKind.waiting || b.kind == DealBandKind.confirmed || b.kind == DealBandKind.declined;
      if (says && b.deal?.mine == DealSide.owner) return b;
    }
    return null;
  }

  /// [band] as one line: its words, its icon and its ink, and no button.
  Widget _quietLine(DealBand band) {
    final Deal deal = band.deal!;
    final String title = _dealTitle(deal);
    switch (band.kind) {
      case DealBandKind.waiting:
        return _QuietLine(
            lineKey: 'dealWaitingLine',
            icon: Icons.hourglass_top_rounded,
            color: AppTheme.accent,
            text: dealWaitingText(_name, title, thing: deal.thing));
      case DealBandKind.confirmed:
        return _QuietLine(
            lineKey: 'dealQuietLine-confirmed',
            icon: Icons.task_alt_outlined,
            color: _confirmedInk,
            text: dealConfirmedOwner(_name, title));
      case DealBandKind.declined:
        return _QuietLine(
            lineKey: 'dealQuietLine-declined',
            icon: Icons.highlight_off_outlined,
            color: _declinedInk,
            text: dealDeclinedOwner(_name, title, thing: deal.thing));
      case DealBandKind.propose:
      case DealBandKind.answer:
        return const SizedBox.shrink();
    }
  }

  Widget _band(BuildContext context, DealBand band, bool busy) {
    switch (band.kind) {
      case DealBandKind.propose:
        final List<DealCandidate> ads = band.candidates;
        return _ProposeBand(
          name: _name,
          candidates: ads,
          title: ads.length == 1 ? _titleOf(ads.single.advertId, ads.single.title) : '',
          busy: busy,
          onPressed: () async {
            // LET GO OF THE COMPOSER BEFORE THE DIALOG: closing a dialog hands the focus back to the field that held it, and its keyboard
            // rises again, over the band that now says «بانتظار تأكيد …», which the room draws no part of while the keyboard is up
            // (pathwalk F33: «the agreement banner disappears and nothing says …»). Unfocusing the field itself is what stops it.
            FocusManager.instance.primaryFocus?.unfocus();
            final DealCandidate? pick = await showDealProposeDialog(context, name: _name, candidates: band.candidates);
            if (pick != null) await cubit.propose(pick);
          },
        );
      case DealBandKind.waiting:
        return _WaitingBand(name: _name, thing: band.deal!.thing, title: _dealTitle(band.deal!), busy: busy, onWithdraw: cubit.withdraw);
      case DealBandKind.answer:
        return _AnswerBand(
          name: _name,
          thing: band.deal!.thing,
          title: _dealTitle(band.deal!),
          busy: busy,
          onYes: () => cubit.answer(true),
          onNo: () => cubit.answer(false),
        );
      case DealBandKind.confirmed:
        return _ConfirmedBand(
          deal: band.deal!,
          title: _dealTitle(band.deal!),
          name: _name,
          busy: busy,
          onRate: () async {
            // The deal this sheet is opened for: by the time it is sent the strip can show another (the publisher confirms
            // another ad, a read comes back), and the rating goes to this deal or to none (DealCubit.rate).
            final String dealId = band.deal!.id;
            bool taken = false;
            // Sent from the box, which keeps the stars and the words until the rating is taken (the ratings audit, 16 Nov
            // 2026): a send that failed while the deal is still this person's to rate is said in the box, for another try;
            // one the deal no longer offers closes it, and the strip says why, as it says every refusal.
            Future<String?>? out;
            await showDealReviewSheet(context, name: _name, onSend: (DealReviewDraft d) => out = () async {
                  final ({bool done, String? retry}) sent = await cubit.rateFromBox(dealId, d.rate, d.body);
                  taken = sent.done;
                  return sent.retry;
                }());
            // What the send did, however the box closed (a box swiped away while its send was out still ends in its answer).
            if (out != null) await out;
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
          text: dealDeclinedOwner(_name, _dealTitle(band.deal!), thing: band.deal!.thing),
        );
    }
  }

  String _dealTitle(Deal deal) => _titleOf(deal.advertId, deal.advertTitle);
}

// The deal's greens and red are the notification tiles' (a yes, a no), so the strip and the inbox row say it in one colour.
const Color _confirmedInk = Color(0xFF2F8F5B);
const Color _declinedInk = Color(0xFFB3402B);

/// ONE card on the white page, under the room's header and above the messages: what the conversation is about, then each band
/// of the deal, a hairline between rows. It replaces a band under the header plus a card per band, which stacked two boxes, and
/// with two bands three, before the first message.
class _Card extends StatelessWidget {
  const _Card({this.header, this.note, this.deal});

  final Widget? header;

  /// What became of the advert ([_ClosedLine]), between the header and the deal.
  final Widget? note;
  final Widget? deal;

  @override
  Widget build(BuildContext context) {
    final BorderRadius round = BorderRadius.circular(14.r);
    final List<Widget> rows = <Widget>[if (header != null) header!, if (note != null) note!, if (deal != null) deal!];
    return Container(
      key: const ValueKey<String>('chatTopCard'),
      width: double.infinity,
      margin: EdgeInsets.fromLTRB(10.w, 6.h, 10.w, 2.h),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: round,
        border: Border.all(color: AppTheme.accent.withValues(alpha: 0.22)),
        boxShadow: <BoxShadow>[BoxShadow(color: Colors.black.withValues(alpha: 0.06), blurRadius: 10.r, offset: Offset(0, 2.h))],
      ),
      // The header's wash and its tap's ripple stay inside the card's corners.
      child: ClipRRect(
        borderRadius: round,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            for (int i = 0; i < rows.length; i++) ...<Widget>[
              if (i > 0) const _Rule(),
              rows[i],
            ],
          ],
        ),
      ),
    );
  }
}

/// What became of the advert the conversation is about (0447): a row of the card. Closed reads in the quiet ink, with a lock;
/// the two who agreed read in the confirmed deal's green.
class _ClosedLine extends StatelessWidget {
  const _ClosedLine({required this.text, required this.agreed});

  final String text;
  final bool agreed;

  @override
  Widget build(BuildContext context) {
    final Color ink = agreed ? _confirmedInk : AppTheme.textSecondary;
    return Padding(
      key: const ValueKey<String>('chatClosedLine'),
      padding: EdgeInsets.fromLTRB(12.w, 10.h, 12.w, 10.h),
      child: Row(
        children: <Widget>[
          Icon(agreed ? Icons.task_alt_outlined : Icons.lock_outline, size: _icon, color: ink),
          SizedBox(width: _gap),
          Expanded(
            child: Text(text, style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.w600, color: ink, height: 1.35)),
          ),
        ],
      ),
    );
  }
}

/// The hairline between the card's rows.
class _Rule extends StatelessWidget {
  const _Rule();

  @override
  Widget build(BuildContext context) => Divider(height: 1, thickness: 1, color: AppTheme.accent.withValues(alpha: 0.14));
}

/// One band of the deal: a row of the card.
class _Section extends StatelessWidget {
  const _Section({required this.bandKey, required this.child});

  final String bandKey;
  final Widget child;

  @override
  Widget build(BuildContext context) =>
      Padding(key: ValueKey<String>('dealBand-$bandKey'), padding: EdgeInsets.fromLTRB(12.w, 10.h, 12.w, 10.h), child: child);
}

/// A band's icon, and the gap after it: a band's later lines start where its words do ([_indent]).
double get _icon => 19.r;
double get _gap => 8.w;
double get _indent => _icon + _gap;

TextStyle get _titleStyle => TextStyle(fontSize: 13.5.r, fontWeight: FontWeight.bold, color: AppTheme.textPrimary, height: 1.35);
TextStyle get _adStyle => TextStyle(fontSize: 12.r, fontWeight: FontWeight.w600, color: AppTheme.accent, height: 1.35);
TextStyle get _noteStyle => TextStyle(fontSize: 11.5.r, color: AppTheme.textSecondary, height: 1.4);

/// A button's words in the theme's own label face, as the words beside it are: a bare TextStyle here drops the theme's family,
/// so a label was drawn in the engine's default face (a box per letter in a test's render).
TextStyle _label(BuildContext context) =>
    (Theme.of(context).textTheme.labelLarge ?? const TextStyle()).copyWith(fontSize: 13.r, fontWeight: FontWeight.bold);

ButtonStyle _primary(BuildContext context) => ElevatedButton.styleFrom(
      backgroundColor: AppTheme.accent,
      foregroundColor: Colors.white,
      elevation: 0,
      minimumSize: Size(0, 34.h),
      padding: EdgeInsets.symmetric(horizontal: 14.w),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
      textStyle: _label(context),
    );

ButtonStyle _secondary(BuildContext context) => OutlinedButton.styleFrom(
      foregroundColor: AppTheme.accent,
      minimumSize: Size(0, 34.h),
      padding: EdgeInsets.symmetric(horizontal: 14.w),
      side: BorderSide(color: AppTheme.accent.withValues(alpha: 0.5)),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
      textStyle: _label(context),
    );

class _ProposeBand extends StatelessWidget {
  const _ProposeBand({required this.name, required this.candidates, required this.title, required this.busy, required this.onPressed});

  final String name;
  final List<DealCandidate> candidates;

  /// The one ad's title, or '' (several ads, or the card's header names it already).
  final String title;
  final bool busy;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    return _Section(
      bandKey: 'propose',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              Icon(Icons.handshake_outlined, size: _icon, color: AppTheme.accent),
              SizedBox(width: _gap),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Text(dealProposeTitle(name), maxLines: 2, overflow: TextOverflow.ellipsis, style: _titleStyle),
                    if (title.isNotEmpty) Text('«$title»', maxLines: 1, overflow: TextOverflow.ellipsis, style: _adStyle),
                    if (candidates.length > 1) Text(dealSeveralAds(candidates.length), style: _adStyle),
                  ],
                ),
              ),
              SizedBox(width: 8.w),
              ElevatedButton(
                key: const ValueKey<String>('dealPropose'),
                style: _primary(context),
                onPressed: busy ? null : onPressed,
                child: const Text(kDealProposeButton),
              ),
            ],
          ),
          Padding(
            padding: EdgeInsetsDirectional.only(start: _indent, top: 2.h),
            child: Text(dealProposeSubtitle(dealThingOfAll(candidates)), style: _noteStyle),
          ),
        ],
      ),
    );
  }
}

/// A band's words in ONE line, for while the keyboard is up ([DealStrip.keyboardUp]): the wait, the closing or the refusal, as the
/// band says them, with the band's ink on its icon and no button. The wait keeps its own key (`dealWaitingLine`).
class _QuietLine extends StatelessWidget {
  const _QuietLine({required this.lineKey, required this.icon, required this.color, required this.text});

  final String lineKey;
  final IconData icon;
  final Color color;
  final String text;

  @override
  Widget build(BuildContext context) {
    return Padding(
      key: ValueKey<String>(lineKey),
      padding: EdgeInsets.fromLTRB(12.w, 6.h, 12.w, 6.h),
      child: Row(
        children: <Widget>[
          Icon(icon, size: 14.r, color: color),
          SizedBox(width: 6.w),
          Expanded(child: Text(text, maxLines: 1, overflow: TextOverflow.ellipsis, style: _noteStyle)),
        ],
      ),
    );
  }
}

class _WaitingBand extends StatelessWidget {
  const _WaitingBand({required this.name, required this.thing, required this.title, required this.busy, required this.onWithdraw});

  final String name;
  final DealThing thing;
  final String title;
  final bool busy;
  final Future<bool> Function() onWithdraw;

  @override
  Widget build(BuildContext context) {
    return _Section(
      bandKey: 'waiting',
      child: Row(
        children: <Widget>[
          Icon(Icons.hourglass_top_rounded, size: _icon, color: AppTheme.accent),
          SizedBox(width: _gap),
          Expanded(child: Text(dealWaitingText(name, title, thing: thing), maxLines: 3, overflow: TextOverflow.ellipsis, style: _titleStyle)),
          SizedBox(width: 8.w),
          OutlinedButton(
            key: const ValueKey<String>('dealWithdraw'),
            style: _secondary(context),
            onPressed: busy ? null : () => onWithdraw(),
            child: const Text(kDealWithdraw),
          ),
        ],
      ),
    );
  }
}

class _AnswerBand extends StatelessWidget {
  const _AnswerBand(
      {required this.name, required this.thing, required this.title, required this.busy, required this.onYes, required this.onNo});

  final String name;
  final DealThing thing;
  final String title;
  final bool busy;
  final Future<bool> Function() onYes;
  final Future<bool> Function() onNo;

  @override
  Widget build(BuildContext context) {
    return _Section(
      bandKey: 'answer',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              Icon(Icons.handshake_outlined, size: _icon, color: AppTheme.accent),
              SizedBox(width: _gap),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Text(dealAnswerTitle(name, thing: thing), style: _titleStyle),
                    if (title.isNotEmpty) Text('«$title»', maxLines: 1, overflow: TextOverflow.ellipsis, style: _adStyle),
                  ],
                ),
              ),
            ],
          ),
          SizedBox(height: 6.h),
          Row(
            children: <Widget>[
              Expanded(
                flex: 3,
                child: ElevatedButton(
                  key: const ValueKey<String>('dealYes'),
                  style: _primary(context),
                  onPressed: busy ? null : () => onYes(),
                  child: Text(dealYes(thing)),
                ),
              ),
              SizedBox(width: 8.w),
              Expanded(
                flex: 1,
                child: OutlinedButton(
                  key: const ValueKey<String>('dealNo'),
                  style: _secondary(context),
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
  const _ConfirmedBand({required this.deal, required this.title, required this.name, required this.busy, required this.onRate});

  final Deal deal;

  /// The ad's title as the line names it: '' when the card's header names it already.
  final String title;
  final String name;
  final bool busy;
  final Future<void> Function() onRate;

  @override
  Widget build(BuildContext context) {
    final bool owner = deal.mine == DealSide.owner;
    final DealNote note = dealNoteOf(deal);
    final DealReview? review = deal.review;
    return _Section(
      bandKey: 'confirmed',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              Icon(Icons.task_alt_outlined, size: _icon, color: _confirmedInk),
              SizedBox(width: _gap),
              Expanded(
                child: Text(
                  owner ? dealConfirmedOwner(name, title) : dealConfirmedTaker(title, thing: deal.thing),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.w600, color: _confirmedInk, height: 1.35),
                ),
              ),
            ],
          ),
          if (note == DealNote.rate) ...<Widget>[
            SizedBox(height: 8.h),
            Row(
              key: const ValueKey<String>('dealRatePrompt'),
              children: <Widget>[
                Icon(Icons.star_rounded, size: _icon, color: kStarGold),
                SizedBox(width: _gap),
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
                  style: _primary(context),
                  onPressed: busy ? null : () => onRate(),
                  child: const Text(kDealRateButton),
                ),
              ],
            ),
          ],
          if (note == DealNote.rated && review != null) ...<Widget>[
            SizedBox(height: 6.h),
            Padding(
              key: const ValueKey<String>('dealRated'),
              padding: EdgeInsetsDirectional.only(start: _indent),
              child: Column(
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
                    SizedBox(height: 2.h),
                    Text(review.body, maxLines: 3, overflow: TextOverflow.ellipsis, style: _noteStyle),
                  ],
                ],
              ),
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
    return _Section(
      bandKey: kind.name,
      child: Row(
        children: <Widget>[
          Icon(icon, size: _icon, color: color),
          SizedBox(width: _gap),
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

/// «تأكيد أخذ العقار» (or «السلعة»): the publisher confirms before the person named is asked. With several ads this person contacted, the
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
        dealDialogTitle(ads[_picked].thing),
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

/// The proposals this app has asked about in a dialog (E6), by id: each is asked ONCE in a run of the app, whichever room shows
/// it, so «لاحقًا» is not undone by the next read, the next push or the room opened again. The band in the top card asks for as
/// long as the proposal waits.
class DealQuestionsAsked {
  DealQuestionsAsked._();

  static final Set<String> _ids = <String>{};

  /// True the first time the proposal [id] is offered, which records it; false ever after.
  static bool first(String id) => _ids.add(id);

  @visibleForTesting
  static void forget() => _ids.clear();
}

/// E6 (the owner, 13 Nov 2026, first-hand: «the notfication should update the chat and show the dialog»): the person named is
/// ASKED in a dialog the question the band asks, in the same words, with the same two answers through the same cubit, and
/// «لاحقًا», which leaves the question to the band. The dialog carries the proposal it was opened for: an answer goes to that
/// proposal only ([DealCubit.answer]'s `dealId`), and the dialog closes itself once that proposal stops waiting on this person
/// (answered here or elsewhere, withdrawn, voided).
Future<void> showDealAnswerDialog(BuildContext context, {required DealCubit cubit, required Deal deal, required String name}) =>
    showDialog<void>(
      context: context,
      builder: (BuildContext _) => _AnswerDialog(cubit: cubit, deal: deal, name: dealSaidName(name)),
    );

class _AnswerDialog extends StatefulWidget {
  const _AnswerDialog({required this.cubit, required this.deal, required this.name});

  final DealCubit cubit;
  final Deal deal;
  final String name;

  @override
  State<_AnswerDialog> createState() => _AnswerDialogState();
}

class _AnswerDialogState extends State<_AnswerDialog> {
  /// Closed once: two reads landing after the proposal left would otherwise pop the room under the dialog too.
  bool _closed = false;

  /// Whether [s] still has [_AnswerDialog.deal] waiting on this person.
  bool _waits(DealStripState s) {
    final Deal? now = s.data?.deal;
    return now != null && now.id == widget.deal.id && now.phase == DealPhase.proposed && now.mine == DealSide.taker;
  }

  void _close() {
    if (_closed || !mounted) return;
    _closed = true;
    Navigator.of(context).pop();
  }

  @override
  Widget build(BuildContext context) {
    final DealThing thing = widget.deal.thing;
    return BlocConsumer<DealCubit, DealStripState>(
      bloc: widget.cubit,
      listenWhen: (_, DealStripState s) => !_waits(s),
      listener: (_, __) => _close(),
      builder: (BuildContext context, DealStripState s) => AlertDialog(
        key: const ValueKey<String>('dealAnswerDialog'),
        icon: Icon(Icons.handshake_outlined, color: AppTheme.accent),
        title: Text(dealAnswerTitle(widget.name, thing: thing), textAlign: TextAlign.center),
        content: widget.deal.advertTitle.isEmpty
            ? null
            : Text('«${widget.deal.advertTitle}»', textAlign: TextAlign.center, maxLines: 2, overflow: TextOverflow.ellipsis),
        actionsAlignment: MainAxisAlignment.center,
        actions: <Widget>[
          ElevatedButton(
            key: const ValueKey<String>('dealAnswerYes'),
            style: _primary(context),
            onPressed: s.busy ? null : () => widget.cubit.answer(true, dealId: widget.deal.id),
            child: Text(dealYes(thing)),
          ),
          OutlinedButton(
            key: const ValueKey<String>('dealAnswerNo'),
            style: _secondary(context),
            onPressed: s.busy ? null : () => widget.cubit.answer(false, dealId: widget.deal.id),
            child: const Text(kDealNo),
          ),
          TextButton(
            key: const ValueKey<String>('dealAnswerLater'),
            onPressed: _close,
            child: const Text(kDealLater),
          ),
        ],
      ),
    );
  }
}
