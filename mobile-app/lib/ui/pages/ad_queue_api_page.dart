// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show TextInputFormatter;
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/api/public_profile_api.dart' show PublicProfileStore;
import '../../data.dart';
import '../../data/api/ad_queue_api.dart';
import '../../data/api/api_client.dart';
import '../../data/api/api_messages.dart';
import '../../data/models/sponsored_ad_model.dart';
import '../../logic/sponsored_cubit/sponsored_cubit.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../widgets/sponsored/sponsored_card.dart';
import '../widgets/sponsored/sponsored_strip.dart';
import 'sponsored_ad_page.dart';
import '../widgets/moderation/review_decision_bar.dart';
import '../widgets/moderation/run_days_sheet.dart';
import '../../data/api/queue_tabs.dart';
import '../widgets/moderation/queue_history.dart';
import '../widgets/moderation/queue_person_line.dart';
import '../widgets/moderator_takedown.dart';
import '../widgets/reads_again_when_shown.dart';
import '../widgets/reviews/review_words_limit.dart' show CodePointCounter, CodePointLimit;

/// «إدارة الإعلانات»: the adverts waiting, oldest first (I10), each approved
/// or refused with a note the publisher reads (I11), whose door tells the
/// publisher in the same transaction (0253). It says what the Firebase app's
/// page (`SponsoredAdminPage`, removed with that build) said wherever the two
/// could say the same; the sentences only this backend needs are the site's
/// (`AD_QUEUE_COPY`, webapp/src/lib/models/adQueueApi.ts).
///
/// What the API does not serve is not drawn: no filter (I10 serves the pending
/// only), no delete (no moderator's delete of an advert on this backend), no
/// paging (I10 is unpaged at fifty, and says so when full, as the site does).
///
/// A refusal of the step-up (403) means the elevation lapsed: it is cleared
/// and the page leaves, and the hub behind it is the gate again.
class AdQueueApiPage extends StatefulWidget {
  const AdQueueApiPage({super.key, this.queue, this.profiles});

  /// The API's queue; the build's own when none is given.
  final AdQueueApi? queue;

  /// Where a row's publisher picture opens their profile (S-C3b); the API unless a test hands its own.
  final PublicProfileStore? profiles;

  @override
  State<AdQueueApiPage> createState() => _AdQueueApiPageState();
}

/// The sentences only the API's queue says (the site's, word for word).
const String kAdQueueGone = 'لم يعد هذا الإعلان بانتظار المراجعة';
/// Q3 (the owner, 28 Nov): a colleague decided it first. Passive: true whoever moved it, and no verdict is named.
const String kAdQueueChanged = 'بُتّ في هذا الإعلان قبل قرارك — لم يُحفظ قرارك وأُعيد تحميل القائمة';
String adQueueTruncated(int shown) =>
    'يعرض هذا الجدول $shown إعلانًا فقط، وقد يكون هناك المزيد. راجع المعروض لتظهر البقية.';

class _AdQueueApiPageState extends State<AdQueueApiPage> with ReadsAgainWhenShown<AdQueueApiPage> {
  /// G5: the tab showing; the queue opens on «قيد المراجعة».
  QueueTab _tab = QueueTab.first;

  late final AdQueueApi _queue = widget.queue ?? AdQueueApi.fromEnvironment();

  List<SponsoredAd> _ads = <SponsoredAd>[];
  bool _loading = true;

  /// The last read came back full: there may be more behind it, which show as
  /// these are decided. Fixed when the read returns, never recomputed from the
  /// list the moderator has since shrunk (rev22, Q-2).
  bool _full = false;
  String? _error;

  /// Ids being decided, so a row's buttons disable themselves without
  /// freezing the rest of the queue.
  final Set<String> _busy = <String>{};
  bool _left = false;

  /// Reads are numbered: an answer that comes back after a newer read began is dropped.
  int _reads = 0;

  /// The rows decided on this page, in order: a read asked before a decision landed must not put
  /// its row back ([_without] writes it).
  final List<String> _decided = <String>[];

  /// Shown again (an advert opened from here closed): «قيد المراجعة» read again, quietly. A
  /// history tab reads itself ([QueueHistoryList]).
  @override
  Future<void> readAgain() async {
    if (_tab == QueueTab.pending) await _load(quiet: true);
  }

  @override
  void initState() {
    super.initState();
    _load();
  }

  /// The elevation lapsed: forgotten, and the page leaves for the gate — once,
  /// however many of its reads are refused.
  void _stepUp() {
    if (_left) return;
    _left = true;
    ModeratorSession.instance.clear();
    if (!mounted) return;
    // An advert opened from here, its decision bar the one refused, is closed first: the queue
    // is what leaves for the gate, not the page above it.
    final NavigatorState navigator = Navigator.of(context);
    final ModalRoute<Object?>? queue = ModalRoute.of(context);
    if (queue != null && !queue.isCurrent) navigator.popUntil((Route<dynamic> r) => r == queue);
    navigator.maybePop();
  }

  bool _lapsed(Object e) => e is ApiException && e.code == 'forbidden';

  /// [quiet]: shown again. The rows stay drawn while the read runs (no spinner), a row decided
  /// meanwhile stays out, and a failure keeps them and says nothing; a lapsed elevation still leaves.
  /// The opening read, or a pull, still under way is let finish.
  Future<void> _load({bool quiet = false}) async {
    if (quiet && (_loading || _left)) return;
    final int read = ++_reads;
    final int decided = _decided.length;
    if (!quiet) {
      setState(() {
        _loading = true;
        _error = null;
      });
    }
    try {
      final List<SponsoredAd> ads = await _queue.pending();
      if (!mounted || read != _reads) return;
      final Set<String> since = _decided.skip(decided).toSet();
      setState(() {
        _ads = <SponsoredAd>[for (final SponsoredAd x in ads) if (!since.contains(x.id)) x];
        _full = ads.length >= AdQueueApi.pageSize;
        _loading = false;
        _error = null;
      });
    } catch (e) {
      if (!mounted || read != _reads) return;
      if (_lapsed(e)) return _stepUp();
      if (quiet) return;
      setState(() {
        _loading = false;
        _error = moderatorFailureText(e, page: 'تعذر تحميل الإعلانات — تأكد أنك مسجل بحساب مشرف');
      });
    }
  }

  /// The runs a moderator can choose from, the property queue's six: the advert's own thirty days among them, pre-marked.
  static const List<int> _runOptions = <int>[7, 14, 30, 60, 90, 180];

  /// Approves [ad]. An advert with no run yet (a first approval, or a renewal) asks «مدة النشر» first, as the property and goods queues do (the
  /// owner, 25 Nov 2026, pathwalk item 39 «3-yes»); a dismissed sheet decides nothing. One that already holds a run (an approved advert its
  /// publisher edited) keeps it through the approval, because the server never extends what was sold (0253): asking would promise what it
  /// does not do, so it is approved at once, sending no run.
  Future<bool> _approve(SponsoredAd ad) async {
    if (!ad.awaitsItsRun) return _decide(ad, approve: true);
    final int? runDays = await showRunDaysSheet(
      context,
      days: _runOptions,
      initial: kSponsoredAdDurationDays,
      note: 'يظهر الإعلان بين العقارات والمشاريع والمنتجات حتى نهاية المدة، ثم يتوقف تلقائيًا.',
    );
    // `null` is a dismissed sheet; nothing was decided.
    if (runDays == null || !mounted) return false;
    return _decide(ad, approve: true, runDays: runDays);
  }

  /// Refuses [ad], asking for a reason first. Optional but prompted for, as on
  /// the Firebase page: the note is the only thing the publisher is told about
  /// what to change.
  Future<bool> _reject(SponsoredAd ad) async {
    final String? note =
        await showDialog<String>(context: context, builder: (BuildContext ctx) => const _ReasonDialog());
    // `null` is a cancelled dialog; an empty string a refusal with no reason.
    if (note == null || !mounted) return false;
    return _decide(ad, approve: false, note: note);
  }

  Future<bool> _decide(SponsoredAd ad, {required bool approve, String note = '', int? runDays}) async {
    setState(() => _busy.add(ad.id));
    try {
      await _queue.decide(ad.id, approve: approve, seen: ad.status.name, note: note, runDays: runDays);
    } catch (e) {
      if (!mounted) return false;
      setState(() => _busy.remove(ad.id));
      if (_lapsed(e)) {
        _stepUp();
        return false;
      }
      if (e is ApiException && e.code == 'not_found') {
        setState(() => _ads = _without(ad));
        showAlertToast(kAdQueueGone, context);
        _readAgainIfEmptied();
        // The row is gone, so the page opened on it goes too: a decided or withdrawn advert keeps no live «اعتماد».
        return true;
      }
      if (e is ApiException && e.code == 'conflict' && e.reason == 'state_changed') {
        // Q3: the advert moved since this screen drew it. Nothing was written. The row leaves, is remembered as decided here (a read already
        // out cannot bring it back), the sentence says so, and the list is read again quietly for what is there now.
        setState(() => _ads = _without(ad));
        showAlertToast(kAdQueueChanged, context);
        _load(quiet: true);
        return true;
      }
      showAlertToast(approve ? 'تعذر اعتماد الإعلان' : 'تعذر رفض الإعلان', context);
      return false;
    }
    if (!mounted) return true;
    setState(() {
      _busy.remove(ad.id);
      _ads = _without(ad);
    });
    showDoneToast(approve ? 'تم اعتماد الإعلان' : 'تم رفض الإعلان وإبلاغ صاحبه', context);
    _readAgainIfEmptied();
    return true;
  }


  /// A full read emptied by the moderator's own decisions may have more behind
  /// it: read again, rather than say that everything is reviewed (rev22, Q-2).
  void _readAgainIfEmptied() {
    if (_full && _ads.isEmpty) _load();
  }
  /// [ad] taken off the list, and remembered as decided here ([_decided]).
  List<SponsoredAd> _without(SponsoredAd ad) {
    _decided.add(ad.id);
    return <SponsoredAd>[for (final SponsoredAd a in _ads) if (a.id != ad.id) a];
  }

  void _open(SponsoredAd ad) {
    final SponsoredCubit sponsored = context.read<SponsoredCubit>();
    final UsersCubit users = context.read<UsersCubit>();
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (BuildContext ctx) => MultiBlocProvider(
          providers: [
            BlocProvider<SponsoredCubit>.value(value: sponsored),
            BlocProvider<UsersCubit>.value(value: users),
          ],
          child: SponsoredAdPage(
            ad: ad,
            reviewBar: ReviewDecisionBar(onApprove: () => _approve(ad), onReject: () => _reject(ad), check: kSponsoredNoPropertyCheck),
          ),
        ),
      ),
    );
  }

  /// A tab chosen. Back on «قيد المراجعة» the queue is read again: a decision taken from the
  /// history, or by another moderator meanwhile, is not left standing on a list read earlier.
  void _selectTab(QueueTab t) {
    if (t == _tab) return;
    setState(() => _tab = t);
    if (t == QueueTab.pending) _load();
  }

  /// «قيد المراجعة»: the queue as it was.
  Widget _pendingBody() {
    return SafeArea(
        child: _loading
            ? const Center(child: CircularProgressIndicator())
            : _error != null
                ? _errorView()
                : RefreshIndicator(
                    color: AppTheme.accent,
                    onRefresh: _load,
                    child: _ads.isEmpty
                        ? ListView(
                            physics: const AlwaysScrollableScrollPhysics(),
                            children: const <Widget>[
                              SponsoredEmptyState(
                                message: 'لا توجد إعلانات بانتظار المراجعة.\nكل شيء تمت مراجعته.',
                                icon: Icons.inbox_outlined,
                              ),
                            ],
                          )
                        : ListView.builder(
                            physics: const AlwaysScrollableScrollPhysics(),
                            padding: EdgeInsets.only(top: 12.h, bottom: 24.h),
                            // The check first (legal issue 10), then «there may be more» when the page is full, then the rows.
                            itemCount: _ads.length + (_full ? 2 : 1),
                            itemBuilder: (BuildContext ctx, int index) {
                              if (index == 0) return _noPropertyCheck();
                              if (_full && index == 1) return _truncated();
                              final SponsoredAd ad = _ads[index - (_full ? 2 : 1)];
                              return SponsoredAdListTile(ad: ad, onTap: () => _open(ad), trailing: _controls(ad));
                            },
                          ),
                  ),
      );
  }

  /// Legal issue 10: what every waiting advert is checked for before it is approved (at [kSponsoredNoPropertyCheck]).
  Widget _noPropertyCheck() {
    return Container(
      key: const ValueKey<String>('adQueueNoPropertyCheck'),
      margin: EdgeInsets.fromLTRB(16.w, 0, 16.w, 12.h),
      padding: EdgeInsets.all(12.r),
      decoration: BoxDecoration(
        color: const Color(0xFFFDF0EE),
        borderRadius: AppTheme.radius,
        border: Border.all(color: const Color(0xFFE3A99C)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Icon(Icons.fact_check_outlined, size: 20.r, color: const Color(0xFFB4442F)),
          SizedBox(width: 8.w),
          Expanded(
            child: Text(kSponsoredNoPropertyCheck,
                textAlign: TextAlign.right,
                style: TextStyle(fontSize: 13.r, height: 1.4, fontWeight: FontWeight.bold, color: const Color(0xFF8A2F1E))),
          ),
        ],
      ),
    );
  }

  /// A history row's ad, as anyone sees it: no decision bar, decisions stay on «قيد المراجعة».
  void _openPublished(SponsoredAd ad) {
    final SponsoredCubit sponsored = context.read<SponsoredCubit>();
    final UsersCubit users = context.read<UsersCubit>();
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (BuildContext ctx) => MultiBlocProvider(
          providers: [
            BlocProvider<SponsoredCubit>.value(value: sponsored),
            BlocProvider<UsersCubit>.value(value: users),
          ],
          child: SponsoredAdPage(ad: ad),
        ),
      ),
    );
  }

  /// The publisher, with their picture: a tap opens their profile (S-C3b). The same line on a waiting row and on a
  /// history row. No name is «بدون اسم», as the properties' and the projects' queues say (pathwalk, 28 Nov 2026, Q2 item 3; the A1 review's L1):
  /// the advert's contact number is not the publisher's name, and it stood in the name's place here. The app draws that number NOWHERE now: since
  /// 10 Nov contact is through the app only (the owner), the advert's page has no call button, and the server publishes the number nowhere
  /// (`backend/core/src/ads.ts`); a moderator does not see it either (the lead's call D-1, 28 Nov).
  Widget _who(SponsoredAd ad) => QueuePersonLine(
        row: ad,
        profiles: widget.profiles,
        child: Text(
          ad.publisherName.trim().isNotEmpty ? ad.publisherName : 'بدون اسم',
          textAlign: TextAlign.right,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(fontSize: 11.r, color: AppTheme.textSecondary),
        ),
      );

  Widget _history() => QueueHistoryList<SponsoredAd>(
        key: ValueKey<QueueTab>(_tab),
        tab: _tab,
        read: (QueueTab tab, String? cursor) => _queue.byTab(tab, cursor: cursor),
        person: _who,
        tile: (BuildContext ctx, SponsoredAd a, Widget footer) =>
            SponsoredAdListTile(ad: a, onTap: () => _openPublished(a), trailing: footer),
        badgeOf: (SponsoredAd a) => a.status.label,
        isPublished: adIsLive,
        isRejected: (SponsoredAd a) => a.status == SponsoredAdStatus.rejected,
        noteOf: (SponsoredAd a) => a.reviewNote,
        open: _openPublished,
        hide: (SponsoredAd a, String note) => _queue.decide(a.id, approve: false, seen: a.status.name, note: note),
        onLapsed: _stepUp,
      );

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppTheme.appBar(context, 'إدارة الإعلانات'),
      body: Column(
        children: <Widget>[
          QueueTabBar(selected: _tab, onSelected: _selectTab),
          Expanded(child: _tab == QueueTab.pending ? _pendingBody() : _history()),
        ],
      ),
    );
  }

  Widget _truncated() {
    return Container(
      margin: EdgeInsets.fromLTRB(16.w, 0, 16.w, 12.h),
      padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 10.h),
      decoration: BoxDecoration(
        color: AppTheme.tint,
        borderRadius: BorderRadius.circular(14.r),
        border: Border.all(color: AppTheme.accent.withValues(alpha: 0.2)),
      ),
      child: Text(
        adQueueTruncated(AdQueueApi.pageSize),
        textAlign: TextAlign.right,
        style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.w600, color: AppTheme.accent),
      ),
    );
  }

  Widget _errorView() {
    return Center(
      child: Padding(
        padding: EdgeInsets.all(24.r),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Text(_error!, textAlign: TextAlign.center, style: TextStyle(fontSize: 13.r, color: AppTheme.textSecondary)),
            SizedBox(height: 10.h),
            TextButton(onPressed: _load, child: const Text('إعادة المحاولة')),
          ],
        ),
      ),
    );
  }

  /// Who wrote the advert and the two verdicts — the Firebase page's row,
  /// without its delete, which this backend has no door for.
  Widget _controls(SponsoredAd ad) {
    final bool busy = _busy.contains(ad.id);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        Row(
          children: <Widget>[
            const Spacer(),
            Flexible(child: _who(ad)),
            SizedBox(width: 6.w),
            AppChip(
              label: SponsoredAdStatus.pending.label,
              color: SponsoredPalette.ink,
              background: SponsoredPalette.ink.withValues(alpha: 0.12),
            ),
          ],
        ),
        SizedBox(height: 8.h),
        Row(
          children: <Widget>[
            SizedBox(
              height: 34.h,
              child: OutlinedButton.icon(
                onPressed: busy ? null : () => _reject(ad),
                icon: Icon(Icons.close, size: 15.r, color: const Color(0xFFB4442F)),
                label: Text('رفض', style: TextStyle(fontSize: 12.r, color: const Color(0xFFB4442F))),
                style: OutlinedButton.styleFrom(
                  padding: EdgeInsets.symmetric(horizontal: 10.w),
                  side: BorderSide(color: const Color(0xFFB4442F).withValues(alpha: 0.6)),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
                ),
              ),
            ),
            const Spacer(),
            SizedBox(
              height: 34.h,
              child: ElevatedButton.icon(
                onPressed: busy ? null : () => _approve(ad),
                icon: Icon(Icons.check, size: 15.r, color: Colors.white),
                label: Text('اعتماد ونشر',
                    style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.bold, color: Colors.white)),
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppTheme.accent,
                  disabledBackgroundColor: AppTheme.accent.withValues(alpha: 0.5),
                  padding: EdgeInsets.symmetric(horizontal: 12.w),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
                ),
              ),
            ),
          ],
        ),
      ],
    );
  }
}

/// The refusal's reason, in the Firebase page's words. The dialog owns its
/// controller, disposed with it once its route has gone.
class _ReasonDialog extends StatefulWidget {
  const _ReasonDialog();

  @override
  State<_ReasonDialog> createState() => _ReasonDialogState();
}

class _ReasonDialogState extends State<_ReasonDialog> {
  final TextEditingController _reason = TextEditingController();

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      backgroundColor: Colors.white,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20.r)),
      title: Text(
        'سبب الرفض',
        textAlign: TextAlign.end,
        style: TextStyle(fontSize: 16.r, fontWeight: FontWeight.bold, color: AppTheme.accent),
      ),
      content: Directionality(
        textDirection: TextDirection.rtl,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            // Legal issue 10: the refusal of an advert that offers a property, in one tap, in words the publisher can act on.
            ActionChip(
              key: const ValueKey<String>('adRejectNoProperty'),
              avatar: Icon(Icons.home_work_outlined, size: 16.r, color: const Color(0xFFB4442F)),
              label: Text(kSponsoredNoPropertyReasonChip, style: TextStyle(fontSize: 12.r, color: const Color(0xFF8A2F1E))),
              backgroundColor: const Color(0xFFFDF0EE),
              side: const BorderSide(color: Color(0xFFE3A99C)),
              onPressed: () => setState(() => _reason.value = const TextEditingValue(
                    text: kSponsoredNoPropertyReason,
                    selection: TextSelection.collapsed(offset: kSponsoredNoPropertyReason.length),
                  )),
            ),
            SizedBox(height: 8.h),
            TextField(
              controller: _reason,
              autofocus: true,
              maxLines: 3,
              // The note is bounded in CODE POINTS, which is what the route counts (`note` maxLength 300, Ajv): the shared stop and a counter in the same unit, in place of the field's own
              // `maxLength`, which counts what a reader sees as one letter (a letter typed with its fatha passed it at twice the server's count). Pwr5-CPM, as goods' IN-2.
              inputFormatters: const <TextInputFormatter>[CodePointLimit(AdQueueApi.noteMax)],
              textAlign: TextAlign.right,
              style: TextStyle(fontSize: 14.r),
              decoration: InputDecoration(
                counter: CodePointCounter(controller: _reason, max: AdQueueApi.noteMax),
                hintText: 'يصل هذا النص لصاحب الإعلان — اشرح ما يجب تعديله',
                hintStyle: TextStyle(fontSize: 12.r, color: AppTheme.textFaint),
                border: const OutlineInputBorder(),
              ),
            ),
          ],
        ),
      ),
      actionsAlignment: MainAxisAlignment.spaceBetween,
      actions: <Widget>[
        ElevatedButton(
          style: ElevatedButton.styleFrom(
            backgroundColor: Colors.redAccent,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
          ),
          onPressed: () => Navigator.of(context).pop(_reason.text.trim()),
          child: Text('رفض الإعلان', style: TextStyle(fontSize: 13.r, color: Colors.white)),
        ),
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: Text('إلغاء', style: TextStyle(fontSize: 13.r, color: Colors.black54)),
        ),
      ],
    );
  }
}
