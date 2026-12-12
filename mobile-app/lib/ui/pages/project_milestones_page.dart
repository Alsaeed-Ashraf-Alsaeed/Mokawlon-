// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE MILESTONES PAGE («مراحل المشروع»; the owner, 17 and 18 Nov 2026, first-hand: design D — «the page = a timeline with plain
// dots», «sorted latest first», never a count and never a numbered stepper; «edit should be accepted by both sides», «yes both sides
// should agree» on a removal). Opened from the project chat's top card. One read (GET /chats/:id/milestones), again when the page
// is shown again or a push is heard while it is on screen (ReadsAgainWhenShown: every step tells the other side, 0481), and every
// step answers the page as it now stands, which is drawn as it comes. What waits on whom, and what each side may do, is read from
// the page: the server decides, and a door that refuses says why in a line. The timeline runs the way the work does, the earliest
// start first (the owner, 22 Nov 2026, «9-fix it», of the path walk's page read backwards; it was «sorted latest first»): the page's
// model sorts it (`ProjectMilestones.milestones`).
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/api/milestones_api.dart';
import '../../data/models/project_milestones.dart';
import '../../data/riyadh_time.dart' show riyadhDate;
import '../../styles/app_theme.dart';
import '../widgets/milestones/milestone_sheets.dart';
import '../widgets/notifications/arabic_relative_time.dart' show arabicMonth, arabicRelativeTime;
import '../widgets/quotes/price_talk_sheets.dart' show priceLabelOf;
import '../widgets/quotes/quote_terms.dart' show offerMovedHint;
import '../widgets/quotes/step_comment.dart' show isolatedPersonName;
import '../widgets/reads_again_when_shown.dart';

/// The page's title, as the top card's row opens it.
const String kMilestonesPageTitle = 'مراحل المشروع';

const Color _ground = Color(0xFFF6F7F6);
const Color _green = Color(0xFF2E7D32);
const Color _amberInk = kMilestoneAmberInk;
const Color _amberGround = kMilestoneAmberGround;

class ProjectMilestonesPage extends StatefulWidget {
  const ProjectMilestonesPage({
    super.key,
    required this.chatId,
    required this.otherName,
    this.projectTitle = '',
    this.agreedPrice,
    this.store,
    this.clock,
  });

  /// The project chat whose hire this is.
  final String chatId;

  /// The other one of the two, as the chat names them.
  final String otherName;
  final String projectTitle;

  /// The price the customer accepted (the chat's `about.agreedPrice`), for the foot's sum; null with none.
  final num? agreedPrice;

  /// The API's by default; a test hands its own.
  final MilestoneStore? store;

  @visibleForTesting
  final DateTime Function()? clock;

  @override
  State<ProjectMilestonesPage> createState() => _ProjectMilestonesPageState();
}

class _ProjectMilestonesPageState extends State<ProjectMilestonesPage> with ReadsAgainWhenShown<ProjectMilestonesPage> {
  late final MilestoneStore _store = widget.store ?? MilestonesApi.fromEnvironment();
  ProjectMilestones? _page;

  /// The first read's failure, while there is no page to show.
  Object? _failed;

  /// What is being sent (a milestone's id, an ask's): every button waits until it lands.
  String? _busy;

  /// Bumped by every page drawn: a read that began before a step's answer landed is older than it, and is dropped.
  int _drawn = 0;

  /// The other one's name AS THE CHAT NAMES THEM: the raw name, which the sheets and dialogs below are handed (they isolate it themselves).
  String get _name => widget.otherName;

  /// The same name as ONE isolate (trimmed, nothing for an empty one), for every sentence of THIS page that says it (offrw N2): bare, a Latin name that ends
  /// in a full stop («Al Waha Est.») draws the sentence's own stop or question mark at the wrong end of it. Never hand this to a sheet or a builder that
  /// isolates the name itself: that would draw two nested pairs.
  String get _who => isolatedPersonName(widget.otherName);

  /// Riyadh's today: «متأخرة», «جارية» and «قادمة» turn at Riyadh's midnight, as the server's day does (the offer plan,
  /// §14.10).
  DateTime get _today => riyadhDate((widget.clock ?? DateTime.now)());

  @override
  void initState() {
    super.initState();
    unawaited(_read());
  }

  @override
  Future<void> readAgain() => _read();

  Future<void> _read() async {
    final int asked = _drawn;
    try {
      final ProjectMilestones page = await _store.page(widget.chatId);
      if (!mounted || asked != _drawn) return;
      setState(() {
        _page = page;
        _failed = null;
        _drawn++;
      });
    } catch (error) {
      if (!mounted || _page != null) return;
      setState(() => _failed = error);
    }
  }

  /// One step: its buttons wait, its page is drawn; a refusal is said in a line and the page read again (it may have moved).
  Future<void> _step(String key, Future<ProjectMilestones> Function() call) async {
    if (_busy != null) return;
    setState(() => _busy = key);
    try {
      final ProjectMilestones page = await call();
      if (!mounted) return;
      setState(() {
        _page = page;
        _busy = null;
        _drawn++;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() => _busy = null);
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(milestoneFailureText(error))));
      unawaited(_read());
    }
  }

  /// A sheet's answer: the page it landed, drawn.
  void _landed(ProjectMilestones? page) {
    if (page == null || !mounted) return;
    setState(() {
      _page = page;
      _drawn++;
    });
  }

  Future<void> _add() async {
    if (_busy != null) return;
    _landed(await showMilestoneSheet(
      context,
      mode: MilestoneSheetMode.add,
      otherName: _name,
      clock: widget.clock,
      agreedPrice: widget.agreedPrice,
      othersHalalas: agreedMilestoneHalalas(_page?.milestones ?? const <ProjectMilestone>[]),
      send: (MilestoneValues v) => _store.propose(widget.chatId, v),
    ));
  }

  Future<void> _edit(ProjectMilestone m) async {
    if (_busy != null) return;
    _landed(await showMilestoneSheet(
      context,
      mode: m.state == MilestoneState.proposed ? MilestoneSheetMode.revise : MilestoneSheetMode.change,
      otherName: _name,
      initial: m.values,
      clock: widget.clock,
      agreedPrice: widget.agreedPrice,
      // A change replaces this milestone's amount; a proposal revised is not among the agreed ones yet.
      othersHalalas: agreedMilestoneHalalas(_page?.milestones ?? const <ProjectMilestone>[], except: m.id),
      send: (MilestoneValues v) => _store.change(m.id, v),
    ));
  }

  /// «لا» with its reason, in the reason sheet, which says its own refusals. A refused one reads the page again behind the sheet,
  /// as [_step] does: the request may have moved since it was read (0487's `stale`), so closing the sheet shows it as it stands.
  Future<void> _refuse(OpenAsk ask, String heading) async {
    if (_busy != null) return;
    _landed(await showMilestoneReasonSheet(
      context,
      heading: heading,
      otherName: _name,
      send: (String reason) async {
        try {
          return await _store.answer(ask.id, accept: false, reason: reason, revision: ask.revision);
        } catch (_) {
          if (mounted) unawaited(_read());
          rethrow;
        }
      },
    ));
  }

  Future<void> _askDone(ProjectMilestone m) async {
    final String? early = milestoneNotStartedLine(m.values, today: _today);
    final bool yes = await confirmMilestoneStep(
      context,
      title: 'هل اكتملت مرحلة «${m.title}»؟',
      body: <String>[if (early != null) '$early.', 'نرسل إلى $_who طلب التأكيد، وتُسجّل المرحلة مكتملة بعد موافقة $_who.'].join(' '),
      yes: 'إرسال الطلب',
    );
    if (yes && mounted) await _step(m.id, () => _store.askDone(m.id));
  }

  Future<void> _askRemove(ProjectMilestone m) async {
    final bool yes = await confirmMilestoneStep(
      context,
      title: 'حذف مرحلة «${m.title}»؟',
      body: 'نرسل إلى $_who طلب الحذف، وتُحذف المرحلة بعد موافقة $_who.',
      yes: 'إرسال الطلب',
      danger: true,
    );
    if (yes && mounted) await _step(m.id, () => _store.askRemove(m.id));
  }

  Future<void> _acceptClose(OpenAsk ask) async {
    final ProjectMilestones? page = _page;
    if (page == null) return;
    final bool yes = await confirmCloseAnswer(context, page: page, agreedPrice: widget.agreedPrice);
    if (yes && mounted) await _step(ask.id, () => _store.answer(ask.id, accept: true, revision: ask.revision));
  }

  @override
  Widget build(BuildContext context) {
    final ProjectMilestones? page = _page;
    return Scaffold(
      backgroundColor: _ground,
      appBar: AppTheme.appBar(context, kMilestonesPageTitle, actions: <Widget>[
        if (page != null && page.canAsk)
          Padding(
            padding: EdgeInsetsDirectional.only(end: 8.w),
            child: TextButton.icon(
              key: const ValueKey<String>('milestonesAdd'),
              onPressed: _busy == null ? _add : null,
              icon: Icon(Icons.add, size: 18.r, color: AppTheme.accent),
              label: Text('مرحلة', style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.bold, color: AppTheme.accent)),
            ),
          ),
      ]),
      body: page == null ? _waiting() : _body(page),
    );
  }

  Widget _waiting() {
    final Object? failed = _failed;
    if (failed == null) return const Center(child: CircularProgressIndicator());
    return Center(
      child: Padding(
        padding: EdgeInsets.all(24.r),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Icon(Icons.flag_outlined, size: 34.r, color: AppTheme.textFaint),
            SizedBox(height: 10.h),
            Text(milestoneFailureText(failed),
                key: const ValueKey<String>('milestonesFailed'),
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 13.5.r, color: AppTheme.textSecondary)),
            SizedBox(height: 12.h),
            OutlinedButton(
              key: const ValueKey<String>('milestonesRetry'),
              onPressed: () {
                setState(() => _failed = null);
                unawaited(_read());
              },
              child: const Text('إعادة المحاولة'),
            ),
          ],
        ),
      ),
    );
  }

  Widget _body(ProjectMilestones page) {
    final List<ProjectMilestone> agreed = <ProjectMilestone>[
      for (final ProjectMilestone m in page.milestones)
        if (m.state != MilestoneState.proposed) m,
    ];
    // At most fifty milestones (the server's bound), each a light card: built whole, so the timeline's line runs unbroken.
    return RefreshIndicator(
      onRefresh: _read,
      child: SingleChildScrollView(
        key: const ValueKey<String>('milestonesList'),
        physics: const AlwaysScrollableScrollPhysics(),
        padding: EdgeInsets.fromLTRB(14.w, 10.h, 14.w, 24.h),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
          if (widget.projectTitle.trim().isNotEmpty)
            Padding(
              padding: EdgeInsets.only(bottom: 10.h),
              child: Text('بخصوص المشروع: ${widget.projectTitle.trim()}',
                  key: const ValueKey<String>('milestonesProject'),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontSize: 12.5.r, color: AppTheme.textSecondary)),
            ),
          if (!page.live) _readOnly(page),
          // A close still asked when the hire ended waits on nobody (0481: every door answers `not_live`): not drawn.
          if (page.closing != null && !_ended(page)) _closing(page, page.closing!),
          if (page.milestones.isEmpty)
            _empty(page)
          else
            for (int i = 0; i < page.milestones.length; i++)
              _item(page, page.milestones[i], last: i == page.milestones.length - 1),
          if (agreed.isNotEmpty) _money(agreed),
          ],
        ),
      ),
    );
  }

  Widget _readOnly(ProjectMilestones page) {
    final String said = page.otherGone && page.hire == ProjectHire.hired
        ? 'حساب الطرف الآخر لم يعد متاحًا، والمراحل للاطلاع فقط'
        : switch (page.hire) {
            ProjectHire.done => 'أُغلق المشروع، والمراحل للاطلاع فقط',
            ProjectHire.cancelled => 'أُلغي المشروع، والمراحل للاطلاع فقط',
            _ => 'المراحل للاطلاع فقط',
          };
    return Container(
      key: const ValueKey<String>('milestonesReadOnly'),
      margin: EdgeInsets.only(bottom: 12.h),
      padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 10.h),
      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(12.r), border: Border.all(color: AppTheme.border)),
      child: Row(
        children: <Widget>[
          Icon(Icons.lock_outline, size: 17.r, color: AppTheme.textSecondary),
          SizedBox(width: 8.w),
          Expanded(child: Text(said, style: TextStyle(fontSize: 12.5.r, color: AppTheme.textSecondary))),
        ],
      ),
    );
  }

  /// The close, asked and waiting: pinned above the milestones (design D's page).
  Widget _closing(ProjectMilestones page, OpenAsk ask) {
    final bool idle = _busy == null;
    return Container(
      key: const ValueKey<String>('milestonesClosing'),
      margin: EdgeInsets.only(bottom: 12.h),
      padding: EdgeInsets.all(12.r),
      decoration: BoxDecoration(
        color: const Color(0xFFFFF5F5),
        borderRadius: BorderRadius.circular(12.r),
        border: Border.all(color: kMilestoneRed.withValues(alpha: 0.35)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Text(ask.mine ? 'طلبت إغلاق المشروع' : 'طلب إغلاق المشروع من $_who',
              key: const ValueKey<String>('milestonesClosingTitle'),
              style: TextStyle(fontSize: 14.r, fontWeight: FontWeight.bold, color: kMilestoneRed)),
          SizedBox(height: 4.h),
          Text(
            ask.mine
                ? 'بانتظار رد $_who. بعد الموافقة يُغلق المشروع نهائيًا.'
                : 'بعد التأكيد يُغلق المشروع نهائيًا ولا يمكن التراجع، ويقيّم كل منكما الآخر.',
            style: TextStyle(fontSize: 12.5.r, height: 1.5, color: AppTheme.textPrimary),
          ),
          if (page.live) ...<Widget>[
            SizedBox(height: 10.h),
            Wrap(
              spacing: 8.w,
              runSpacing: 6.h,
              children: ask.mine
                  ? <Widget>[
                      _textButton('closingWithdraw', 'سحب الطلب', idle ? () => _step(ask.id, () => _store.withdraw(ask.id)) : null,
                          color: kMilestoneRed),
                    ]
                  : <Widget>[
                      _filled('closingAccept', 'تأكيد الإغلاق', idle ? () => _acceptClose(ask) : null, color: kMilestoneRed),
                      _outlined('closingReject', 'رفض', idle ? () => _refuse(ask, 'رفض إغلاق المشروع') : null),
                    ],
            ),
          ],
        ],
      ),
    );
  }

  Widget _empty(ProjectMilestones page) {
    final bool canAdd = page.canAsk;
    return Container(
      key: const ValueKey<String>('milestonesEmpty'),
      padding: EdgeInsets.symmetric(horizontal: 18.w, vertical: 28.h),
      child: Column(
        children: <Widget>[
          Icon(Icons.flag_outlined, size: 34.r, color: AppTheme.textFaint),
          SizedBox(height: 10.h),
          Text(page.live ? 'لا مراحل بعد' : 'لم تُسجّل مراحل لهذا المشروع',
              style: TextStyle(fontSize: 15.r, fontWeight: FontWeight.bold, color: AppTheme.textPrimary)),
          if (canAdd) ...<Widget>[
            SizedBox(height: 6.h),
            Text(
              'قسّم العمل إلى مراحل: لكل مرحلة عنوان وتفاصيل وتاريخ ومبلغ. لا تُسجّل المرحلة إلا بموافقة $_who.',
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 12.5.r, height: 1.5, color: AppTheme.textSecondary),
            ),
            SizedBox(height: 12.h),
            _filled('milestonesAddFirst', 'إضافة أول مرحلة', _busy == null ? _add : null),
          ],
        ],
      ),
    );
  }

  /// One milestone on the timeline: its plain dot, then its card.
  Widget _item(ProjectMilestones page, ProjectMilestone m, {required bool last}) {
    return IntrinsicHeight(
      key: ValueKey<String>('milestone-${m.id}'),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          SizedBox(
            width: 22.w,
            child: Column(
              children: <Widget>[
                SizedBox(height: 14.h),
                _dot(m),
                if (!last) Expanded(child: Container(width: 2, color: AppTheme.border)),
              ],
            ),
          ),
          SizedBox(width: 8.w),
          Expanded(
            child: Padding(
              padding: EdgeInsets.only(bottom: 10.h),
              child: _card(page, m),
            ),
          ),
        ],
      ),
    );
  }

  Widget _dot(ProjectMilestone m) {
    final double size = 14.r;
    switch (m.state) {
      case MilestoneState.done:
        return Container(
          width: size,
          height: size,
          decoration: const BoxDecoration(color: _green, shape: BoxShape.circle),
          child: Icon(Icons.check, size: 10.r, color: Colors.white),
        );
      case MilestoneState.active:
        return Container(
          width: size,
          height: size,
          decoration: BoxDecoration(color: AppTheme.accent, shape: BoxShape.circle),
        );
      case MilestoneState.proposed:
        return Container(
          width: size,
          height: size,
          decoration: BoxDecoration(color: Colors.white, shape: BoxShape.circle, border: Border.all(color: _amberInk, width: 2)),
        );
    }
  }

  /// The hire has ended: the project closed, finished or cancelled. Nothing waits on anyone any more.
  bool _ended(ProjectMilestones page) => page.hire == ProjectHire.done || page.hire == ProjectHire.cancelled;

  /// The chip on a milestone: what it waits for, and on whom; else where it stands. Once the hire has [ended], where it was
  /// left: done, agreed and not done («لم تكتمل»), or proposed and never agreed («لم تُعتمد») — no «بانتظار…».
  (String, bool) _chip(ProjectMilestone m, {bool ended = false}) {
    final OpenAsk? ask = m.ask;
    if (m.state == MilestoneState.done) return ('مكتملة', false);
    if (ended) return m.state == MilestoneState.proposed ? ('لم تُعتمد', false) : ('لم تكتمل', false);
    if (m.state == MilestoneState.proposed) return m.mine ? ('بانتظار موافقة $_who', false) : ('بانتظار موافقتك', true);
    if (ask != null) {
      switch (ask.kind) {
        case ProjectAskKind.change:
          return ask.mine ? ('تعديل بانتظار $_who', false) : ('تعديل بانتظار موافقتك', true);
        case ProjectAskKind.done:
          return ask.mine ? ('بانتظار تأكيد $_who', false) : ('بانتظار تأكيدك', true);
        case ProjectAskKind.remove:
          return ask.mine ? ('حذف بانتظار $_who', false) : ('حذف بانتظار موافقتك', true);
        case ProjectAskKind.add:
        case ProjectAskKind.close:
          break;
      }
    }
    if (m.values.startsOn.isAfter(_today)) return ('قادمة', false);
    // Past its last day and not confirmed done: late, never «جارية» for a day gone.
    return m.values.endsOn.isBefore(_today) ? ('متأخرة', false) : ('جارية', false);
  }

  String _range(MilestoneValues v) => milestoneRange(v.startsOn, v.endsOn, thisYear: _today.year);

  String _sub(ProjectMilestone m, {bool ended = false}) {
    final List<String> parts = <String>[];
    switch (m.state) {
      case MilestoneState.proposed:
        final bool known = m.createdAt.millisecondsSinceEpoch > 0;
        final String when = known ? arabicRelativeTime(m.createdAt, now: (widget.clock ?? DateTime.now)()) : '';
        parts.add(m.mine ? (known ? 'اقترحتها $when' : 'اقترحتها') : (known ? 'مقترحة من $_who · $when' : 'مقترحة من $_who'));
      case MilestoneState.active:
        // Once the hire has ended its days are only history: the range above says them.
        if (ended) break;
        final DateTime end = m.values.endsOn;
        if (m.values.startsOn.isAfter(_today)) {
          parts.add('تبدأ ${m.values.startsOn.day} ${arabicMonth(m.values.startsOn.month)}');
        } else if (end.isBefore(_today)) {
          parts.add('انتهى موعدها ${end.day} ${arabicMonth(end.month)}');
        } else {
          parts.add('تنتهي ${end.day} ${arabicMonth(end.month)}');
        }
      case MilestoneState.done:
        break;
    }
    if (m.fromOffer) parts.add('من العرض');
    return parts.join(' · ');
  }

  Widget _card(ProjectMilestones page, ProjectMilestone m) {
    final bool ended = _ended(page);
    final (String chip, bool needsMe) = _chip(m, ended: ended);
    final String sub = _sub(m, ended: ended);
    final OpenAsk? ask = m.ask;
    return Container(
      padding: EdgeInsets.all(12.r),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12.r),
        border: Border.all(color: needsMe && page.live ? _amberInk.withValues(alpha: 0.45) : AppTheme.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Text(m.title,
              key: ValueKey<String>('milestoneTitle-${m.id}'),
              style: TextStyle(fontSize: 14.r, fontWeight: FontWeight.bold, color: AppTheme.textPrimary)),
          SizedBox(height: 6.h),
          Align(alignment: AlignmentDirectional.centerStart, child: _chipView(m.id, chip, needsMe: needsMe && page.live)),
          SizedBox(height: 6.h),
          Text('${_range(m.values)} · ${priceLabelOf(m.values.amount)}',
              key: ValueKey<String>('milestoneWhen-${m.id}'),
              style: TextStyle(fontSize: 12.5.r, fontWeight: FontWeight.w600, color: AppTheme.textPrimary)),
          // Its dates moved with the hire (an offer accepted after its start, 0503): why, beside them.
          if (m.offeredEndsOn != null && page.hiredOn.isNotEmpty) ...<Widget>[
            SizedBox(height: 3.h),
            Text(offerMovedHint(page.hiredOn, today: milestoneDayWire(_today)),
                key: ValueKey<String>('milestoneMoved-${m.id}'),
                style: TextStyle(fontSize: 12.r, color: _amberInk)),
          ],
          if (sub.isNotEmpty) ...<Widget>[
            SizedBox(height: 3.h),
            Text(sub, key: ValueKey<String>('milestoneSub-${m.id}'), style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary)),
          ],
          if (m.values.details.isNotEmpty) ...<Widget>[
            SizedBox(height: 6.h),
            Text(m.values.details, style: TextStyle(fontSize: 12.5.r, height: 1.5, color: AppTheme.textPrimary)),
          ],
          if (ask != null && !ended) ..._askLines(page, m, ask),
          // A request still open when the hire ended: nobody answered it, and nobody can now.
          if (ask != null && ended) ...<Widget>[
            SizedBox(height: 6.h),
            Text(kAskEndedLine,
                key: ValueKey<String>('milestoneAskEnded-${m.id}'),
                style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary)),
          ],
          ..._actions(page, m),
        ],
      ),
    );
  }

  /// What an open ask says beyond its chip: a change's old and new values; «تم الإنجاز» and a removal, who asked.
  List<Widget> _askLines(ProjectMilestones page, ProjectMilestone m, OpenAsk ask) {
    final TextStyle style = TextStyle(fontSize: 12.5.r, height: 1.5, color: AppTheme.textPrimary);
    final List<String> lines = <String>[];
    switch (ask.kind) {
      case ProjectAskKind.change:
        final MilestoneValues? to = ask.change;
        if (to == null) break;
        lines.addAll(milestoneChangeLines(to, m.values, thisYear: _today.year));
        lines.add(ask.mine ? 'يبقى الحالي ساريًا حتى موافقة $_who' : 'يبقى الحالي ساريًا حتى توافق');
        // E8: before the answer, what the sum would become against the price, when it passes it.
        if (!ask.mine) {
          final String? over = milestoneOverPriceLine(agreedMilestoneHalalas(page.milestones, except: m.id), to.amount, widget.agreedPrice,
              lead: 'إذا قبلت التعديل');
          if (over != null) lines.add(over);
        }
      case ProjectAskKind.done:
        if (!ask.mine) {
          lines.add('من $_who: هذه المرحلة اكتملت. هل تؤكد؟');
          // E9: a «done» asked before the milestone's first day is still the confirmer's to answer; the line says it.
          final String? early = milestoneNotStartedLine(m.values, today: _today);
          if (early != null) lines.add(early);
        }
      case ProjectAskKind.remove:
        if (!ask.mine) lines.add('طلب حذف هذه المرحلة من $_who');
      case ProjectAskKind.add:
        if (!ask.mine) {
          final String? over =
              milestoneOverPriceLine(agreedMilestoneHalalas(page.milestones), m.values.amount, widget.agreedPrice, lead: 'إذا قبلتها');
          if (over != null) lines.add(over);
        }
      case ProjectAskKind.close:
        break;
    }
    if (lines.isEmpty) return const <Widget>[];
    return <Widget>[
      SizedBox(height: 8.h),
      Container(
        key: ValueKey<String>('milestoneAsk-${m.id}'),
        padding: EdgeInsets.all(10.r),
        decoration: BoxDecoration(color: _amberGround.withValues(alpha: 0.6), borderRadius: BorderRadius.circular(10.r)),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[for (final String line in lines) Text(line, style: style)],
        ),
      ),
    ];
  }

  /// The buttons a milestone carries for this reader, while the hire is live: an answer to the other side's ask, the caller's
  /// own ask taken back (or a proposal revised), or, on an agreed milestone with nothing waiting, «تم الإنجاز», «تعديل» and
  /// «حذف المرحلة».
  List<Widget> _actions(ProjectMilestones page, ProjectMilestone m) {
    if (!page.live) return const <Widget>[];
    final bool idle = _busy == null;
    final OpenAsk? ask = m.ask;
    final List<Widget> buttons = <Widget>[];
    if (ask != null && !ask.mine) {
      final (String yes, String no, String heading) = switch (ask.kind) {
        ProjectAskKind.change => ('قبول التعديل', 'رفض مع السبب', 'رفض التعديل'),
        ProjectAskKind.done => ('نعم، اكتملت', 'لم تكتمل بعد', 'لم تكتمل بعد'),
        ProjectAskKind.remove => ('قبول الحذف', 'رفض مع السبب', 'رفض الحذف'),
        _ => ('قبول', 'رفض مع السبب', 'رفض المرحلة'),
      };
      buttons
        ..add(_filled('milestoneAccept-${m.id}', yes,
            idle ? () => _step(ask.id, () => _store.answer(ask.id, accept: true, revision: ask.revision)) : null))
        ..add(_outlined('milestoneReject-${m.id}', no, idle ? () => _refuse(ask, heading) : null));
    } else if (ask != null) {
      if (ask.kind == ProjectAskKind.add && page.canAsk) {
        buttons.add(_textButton('milestoneEdit-${m.id}', 'تعديل', idle ? () => _edit(m) : null, icon: Icons.edit_outlined));
      }
      buttons.add(_textButton('milestoneWithdraw-${m.id}', 'سحب الطلب', idle ? () => _step(ask.id, () => _store.withdraw(ask.id)) : null,
          color: kMilestoneRed));
    } else if (m.state == MilestoneState.active && page.canAsk) {
      buttons
        ..add(_filled('milestoneDone-${m.id}', 'تم الإنجاز', idle ? () => _askDone(m) : null))
        ..add(_textButton('milestoneEdit-${m.id}', 'تعديل', idle ? () => _edit(m) : null, icon: Icons.edit_outlined))
        ..add(_textButton('milestoneRemove-${m.id}', 'حذف المرحلة', idle ? () => _askRemove(m) : null, color: kMilestoneRed));
    }
    if (buttons.isEmpty) return const <Widget>[];
    return <Widget>[
      SizedBox(height: 10.h),
      Wrap(spacing: 8.w, runSpacing: 6.h, crossAxisAlignment: WrapCrossAlignment.center, children: buttons),
    ];
  }

  Widget _money(List<ProjectMilestone> agreed) {
    // Added in whole halalas and divided once: 1000.10 + 2000.20 in doubles is 3000.3000000000002, and each amount is said with its halalas, as the card says it
    // (offrw MONEY B2b).
    int halalas = 0;
    for (final ProjectMilestone m in agreed) {
      halalas += (m.values.amount * 100).round();
    }
    final num sum = halalas / 100;
    final num? price = widget.agreedPrice;
    // E8: how the sum stands against the price, under it, whenever the two differ.
    final String? against = milestonesAgainstPriceLine(halalas, price);
    return Padding(
      padding: EdgeInsets.only(top: 6.h),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Text(
            price == null
                ? 'مجموع المراحل المتفق عليها ${priceLabelOf(sum)}'
                : 'مجموع المراحل المتفق عليها ${priceLabelOf(sum)} من السعر المتفق عليه ${priceLabelOf(price)}',
            key: const ValueKey<String>('milestonesMoney'),
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary),
          ),
          if (against != null) ...<Widget>[
            SizedBox(height: 3.h),
            Text(against,
                key: const ValueKey<String>('milestonesAgainstPrice'),
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.w600, color: _amberInk)),
          ],
        ],
      ),
    );
  }

  Widget _chipView(String id, String text, {required bool needsMe}) => Container(
        key: ValueKey<String>('milestoneChip-$id'),
        padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 3.h),
        decoration: BoxDecoration(
          color: needsMe ? _amberGround : AppTheme.tint.withValues(alpha: 0.45),
          borderRadius: BorderRadius.circular(20.r),
        ),
        child: Text(text,
            style: TextStyle(fontSize: 11.r, fontWeight: FontWeight.bold, color: needsMe ? _amberInk : AppTheme.textPrimary)),
      );

  Widget _filled(String key, String text, VoidCallback? onPressed, {Color? color}) => FilledButton(
        key: ValueKey<String>(key),
        onPressed: onPressed,
        style: FilledButton.styleFrom(
          backgroundColor: color ?? AppTheme.accent,
          padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 8.h),
          minimumSize: Size(0, 36.h),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
        ),
        child: Text(text, style: TextStyle(fontSize: 12.5.r, fontWeight: FontWeight.bold)),
      );

  Widget _outlined(String key, String text, VoidCallback? onPressed) => OutlinedButton(
        key: ValueKey<String>(key),
        onPressed: onPressed,
        style: OutlinedButton.styleFrom(
          padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 8.h),
          minimumSize: Size(0, 36.h),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
        ),
        child: Text(text, style: TextStyle(fontSize: 12.5.r, fontWeight: FontWeight.w600)),
      );

  Widget _textButton(String key, String text, VoidCallback? onPressed, {Color? color, IconData? icon}) {
    final Color ink = color ?? AppTheme.accent;
    final Text label = Text(text, style: TextStyle(fontSize: 12.5.r, fontWeight: FontWeight.w600, color: onPressed == null ? null : ink));
    return icon == null
        ? TextButton(key: ValueKey<String>(key), onPressed: onPressed, child: label)
        : TextButton.icon(key: ValueKey<String>(key), onPressed: onPressed, icon: Icon(icon, size: 16.r, color: ink), label: label);
  }
}
