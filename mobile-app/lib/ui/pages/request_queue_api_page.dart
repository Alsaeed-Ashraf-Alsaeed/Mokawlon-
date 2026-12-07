// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show TextInputFormatter;
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/api/public_profile_api.dart' show PublicProfileStore;
import '../../data.dart';
import '../../data/api/api_client.dart';
import '../../data/api/api_messages.dart';
import '../../data/api/request_queue_api.dart';
import '../../data/models/asked_service_model.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../widgets/empty_state.dart';
import '../widgets/project_card.dart';
import 'full_asked_service_page.dart';
import '../../data/api/queue_tabs.dart';
import '../widgets/moderation/queue_history.dart';
import '../widgets/moderation/queue_person_line.dart';
import '../widgets/moderator_takedown.dart';
import '../widgets/reads_again_when_shown.dart';
import '../widgets/reviews/review_words_limit.dart' show CodePointCounter, CodePointLimit;

/// Preset refusal reasons for a project.
///
/// The property queue has `kPropertyRejectReasons` drawn from the REGA
/// advertising regulation; a project is not an advertisement and has no
/// equivalent law behind it, so these are the things that actually get a
/// project turned down. Presets rather than free text alone because the reason
/// is shown verbatim to the customer, and a moderator writing the same sentence
/// forty times writes it differently the fortieth.
const List<String> kProjectRejectReasons = <String>[
  'الوصف غير كافٍ — اشرح العمل المطلوب بتفصيل أوضح',
  'الصور لا تخص المشروع أو غير واضحة',
  'يحتوي على أرقام تواصل أو روابط داخل النص',
  'الطلب مكرر — لديك مشروع منشور بنفس التفاصيل',
  'محتوى مخالف أو غير مرتبط بأعمال المقاولات',
];

/// The moderators' card of a project that replaces a refused one (0511, M9; the site's queue says it word for word).
const String kResentAfterRefusalLine = 'أُعيد إرساله بعد رفض سابق';

/// «مراجعة المشاريع»: the projects waiting, oldest first (D20), each published
/// or refused with a reason the customer reads (D21), whose door tells the
/// customer — and, the first time, the contractors it fits — in the same
/// transaction (0264). It says what the Firebase app's page said wherever the
/// two could say the same; the sentences only this backend needs are the
/// site's (`PROJECT_QUEUE_COPY`, webapp/src/lib/models/projectQueueApi.ts).
///
/// What the API does not serve is not drawn: no «المرفوضة» bucket (D20 serves
/// the pending only), no paging (D20 is unpaged at fifty, and says so when
/// full, as the site does), and no customer's phone (D20 sends none).
///
/// A refusal of the step-up (403) means the elevation lapsed: it is cleared
/// and the page leaves, and the hub behind it is the gate again.
class RequestQueueApiPage extends StatefulWidget {
  const RequestQueueApiPage({super.key, this.queue, this.profiles});

  /// The API's queue; the build's own when none is given.
  final RequestQueueApi? queue;

  /// Where a row's publisher picture opens their profile (S-C3b); the API unless a test hands its own.
  final PublicProfileStore? profiles;

  @override
  State<RequestQueueApiPage> createState() => _RequestQueueApiPageState();
}

/// The sentences only the API's queue says (the site's, word for word).
const String kRequestQueueGone = 'لم يعد هذا المشروع بانتظار المراجعة';
/// Q3 (the owner, 28 Nov): a colleague decided it first. Passive: true whoever moved it, and no verdict is named.
const String kRequestQueueChanged = 'بُتّ في هذا المشروع قبل قرارك — لم يُحفظ قرارك وأُعيد تحميل القائمة';
const String kRequestNeedsReason = 'اكتب سبب الرفض أولاً — يصل نصه لصاحب المشروع';
String requestQueueTruncated(int shown) =>
    'يعرض هذا الجدول $shown مشروعاً فقط، وقد يكون هناك المزيد. راجع المعروض لتظهر البقية.';

class _RequestQueueApiPageState extends State<RequestQueueApiPage> with ReadsAgainWhenShown<RequestQueueApiPage> {
  /// G5: the tab showing; the queue opens on «قيد المراجعة».
  QueueTab _tab = QueueTab.first;

  late final RequestQueueApi _queue = widget.queue ?? RequestQueueApi.fromEnvironment();

  List<AskedService> _projects = <AskedService>[];
  bool _loading = true;

  /// The last read came back full: there may be more behind it, which show as
  /// these are decided. Fixed when the read returns, never recomputed from the
  /// list the moderator has since shrunk (rev22, Q-2).
  bool _full = false;
  String? _error;

  /// Per-row busy, not a global flag — deciding on one project must not lock
  /// the whole queue.
  final Set<String> _busy = <String>{};
  bool _left = false;

  /// Reads are numbered: an answer that comes back after a newer read began is dropped.
  int _reads = 0;

  /// The rows decided on this page, in order: a read asked before a decision landed must not put
  /// its row back ([_without] writes it).
  final List<String> _decided = <String>[];

  /// Shown again (a project opened from here closed): «قيد المراجعة» read again, quietly. A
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
    if (mounted) Navigator.of(context).maybePop();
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
      final List<AskedService> projects = await _queue.pending();
      if (!mounted || read != _reads) return;
      final Set<String> since = _decided.skip(decided).toSet();
      setState(() {
        _projects = <AskedService>[for (final AskedService x in projects) if (!since.contains(x.apiId)) x];
        _full = projects.length >= RequestQueueApi.pageSize;
        _loading = false;
        _error = null;
      });
    } catch (e) {
      if (!mounted || read != _reads) return;
      if (_lapsed(e)) return _stepUp();
      if (quiet) return;
      setState(() {
        _loading = false;
        _error = e is ApiException && e.isNetwork ? apiMessage(e) : 'تحقق من الاتصال ثم اسحب للتحديث';
      });
    }
  }

  Future<void> _reject(AskedService project) async {
    final String? note =
        await showDialog<String>(context: context, builder: (BuildContext ctx) => const _ReasonDialog());
    // `null` is a cancelled dialog; the dialog gives no empty reason.
    if (note == null || !mounted) return;
    await _decide(project, publish: false, note: note);
  }

  Future<void> _decide(AskedService project, {required bool publish, String note = ''}) async {
    setState(() => _busy.add(project.apiId));
    try {
      await _queue.decide(project.apiId, publish: publish, seen: project.status.name, note: note);
    } catch (e) {
      if (!mounted) return;
      setState(() => _busy.remove(project.apiId));
      if (_lapsed(e)) return _stepUp();
      if (e is ApiException && e.code == 'not_found') {
        setState(() => _projects = _without(project));
        showAlertToast(kRequestQueueGone, context);
        _readAgainIfEmptied();
      } else if (e is ApiException && e.code == 'conflict' && e.reason == 'state_changed') {
        // Q3: the project moved since this screen drew it. Nothing was written. The row leaves, is remembered as decided here (a read already
        // out cannot bring it back), the sentence says so, and the list is read again quietly for what is there now.
        setState(() => _projects = _without(project));
        showAlertToast(kRequestQueueChanged, context);
        _load(quiet: true);
      } else {
        showAlertToast('تعذر حفظ القرار، حاول مرة أخرى', context);
      }
      return;
    }
    if (!mounted) return;
    setState(() {
      _busy.remove(project.apiId);
      _projects = _without(project);
    });
    showDoneToast(publish ? 'تم نشر المشروع' : 'تم رفض المشروع', context);
    _readAgainIfEmptied();
  }


  /// A full read emptied by the moderator's own decisions may have more behind
  /// it: read again, rather than say that everything is reviewed (rev22, Q-2).
  void _readAgainIfEmptied() {
    if (_full && _projects.isEmpty) _load();
  }
  /// [project] taken off the list, and remembered as decided here ([_decided]).
  List<AskedService> _without(AskedService project) {
    _decided.add(project.apiId);
    return <AskedService>[for (final AskedService p in _projects) if (p.apiId != project.apiId) p];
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
    return _loading
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _load,
              child: _error != null || _projects.isEmpty
                  ? ListView(
                      physics: const AlwaysScrollableScrollPhysics(),
                      children: <Widget>[
                        SizedBox(height: 60.h),
                        if (_error != null)
                          AppEmptyState(
                            icon: Icons.fact_check_outlined,
                            title: 'تعذر تحميل القائمة',
                            message: _error,
                            actionLabel: 'إعادة المحاولة',
                            onAction: _load,
                          )
                        else
                          const AppEmptyState(
                            icon: Icons.fact_check_outlined,
                            title: 'لا توجد مشاريع بانتظار المراجعة',
                            message: 'كل ما وصل تمت مراجعته.',
                          ),
                      ],
                    )
                  : ListView.builder(
                      physics: const AlwaysScrollableScrollPhysics(),
                      padding: EdgeInsets.only(top: 4.h, bottom: 30.h),
                      itemCount: _projects.length + (_full ? 1 : 0),
                      itemBuilder: (BuildContext ctx, int index) {
                        if (_full && index == 0) return _truncated();
                        return _row(_projects[index - (_full ? 1 : 0)]);
                      },
                    ),
            );
  }

  void _openRequest(AskedService project) {
    final UsersCubit users = context.read<UsersCubit>();
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (BuildContext ctx) => BlocProvider<UsersCubit>.value(
          value: users,
          child: FullAskedServcePoge(askedService: project),
        ),
      ),
    );
  }

  /// The customer: a tap opens their profile (S-C3b), with their picture on this line. The card above no longer draws
  /// the poster (design «E», the owner, 15 Nov 2026), so the moderator's line is where the person is. The same line on
  /// a waiting row and on a history row.
  Widget _who(AskedService project) => QueuePersonLine(
        row: project,
        profiles: widget.profiles,
        avatar: true,
        child: Text(
          project.customerName.trim().isEmpty ? 'بدون اسم' : project.customerName,
          style: TextStyle(fontSize: 11.r, color: AppTheme.textFaint),
        ),
      );

  Widget _history() => QueueHistoryList<AskedService>(
        key: ValueKey<QueueTab>(_tab),
        tab: _tab,
        read: (QueueTab tab, String? cursor) => _queue.byTab(tab, cursor: cursor),
        person: _who,
        tile: (BuildContext ctx, AskedService r, Widget footer) => Padding(
          padding: EdgeInsets.fromLTRB(14.w, 6.h, 14.w, 0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[ProjectCard(askedService: r, onTap: () => _openRequest(r)), footer],
          ),
        ),
        badgeOf: (AskedService r) => r.status.label,
        isPublished: requestIsLive,
        isRejected: (AskedService r) => r.status == AskedServiceStatus.rejected,
        noteOf: (AskedService r) => r.reviewNote,
        open: _openRequest,
        hide: (AskedService r, String note) => _queue.decide(r.apiId, publish: false, seen: r.status.name, note: note),
        // W7: this takedown cancels the project, its offers and its booked visits, and the box says so before «إخفاء».
        hideWarning: kProjectTakedownWarning,
        // N4: the reason reaches the project's owner, «صاحب المشروع».
        hideReasonLabel: kTakedownCopy['reasonProject'],
        onLapsed: _stepUp,
      );

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppTheme.appBar(context, 'مراجعة المشاريع'),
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
      margin: EdgeInsets.fromLTRB(16.w, 8.h, 16.w, 8.h),
      padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 10.h),
      decoration: BoxDecoration(
        color: AppTheme.tint,
        borderRadius: BorderRadius.circular(14.r),
        border: Border.all(color: AppTheme.accent.withValues(alpha: 0.2)),
      ),
      child: Text(
        requestQueueTruncated(RequestQueueApi.pageSize),
        textAlign: TextAlign.right,
        style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.w600, color: AppTheme.accent),
      ),
    );
  }

  /// The Firebase page's row: the card a contractor would see, the previous
  /// refusal's note, the customer — by name only, as D20 sends no phone — and
  /// the two verdicts.
  Widget _row(AskedService project) {
    final bool busy = _busy.contains(project.apiId);
    return Padding(
      padding: EdgeInsets.fromLTRB(14.w, 6.h, 14.w, 0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          ProjectCard(
            askedService: project,
            // The whole project, from this row: its page reads nothing it can
            // show for one waiting (D2 and D8 answer 404 for a project not yet
            // shown), so it draws the row as given.
            onTap: () {
              final UsersCubit users = context.read<UsersCubit>();
              Navigator.of(context).push(
                MaterialPageRoute<void>(
                  builder: (BuildContext ctx) => BlocProvider<UsersCubit>.value(
                    value: users,
                    child: FullAskedServcePoge(askedService: project),
                  ),
                ),
              );
            },
          ),
          // The card draws urgency only while a project is open, and one
          // waiting here is not open yet; the site's queue says it (rev22,
          // Q-N2). The card's own chip.
          if (project.isUrgent)
            Padding(
              padding: EdgeInsets.only(top: 6.h),
              child: const Align(
                alignment: Alignment.centerRight,
                child: AppChip(label: 'عاجل', icon: Icons.bolt, color: Color(0xFFC62828), background: Color(0x14C62828)),
              ),
            ),
          if (project.previousRefusal != null || project.reviewNote.trim().isNotEmpty)
            Padding(
              padding: EdgeInsets.only(top: 6.h),
              child: Text(
                // A replacement says it answers a refusal (0511); a project refused in place keeps its own note's line.
                project.previousRefusal != null
                    ? (project.previousRefusal!.trim().isEmpty
                        ? kResentAfterRefusalLine
                        : '$kResentAfterRefusalLine: ${project.previousRefusal!.trim()}')
                    : 'سبب الرفض السابق: ${project.reviewNote}',
                textAlign: TextAlign.right,
                style: TextStyle(fontSize: 11.r, color: const Color(0xFF7A1F1A)),
              ),
            ),
          Padding(
            padding: EdgeInsets.only(top: 6.h, bottom: 4.h),
            // A wrap, not the Firebase page's row, so a long name never pushes
            // a verdict off the screen.
            child: Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              runSpacing: 6.h,
              children: <Widget>[
                _who(project),
                if (busy)
                  SizedBox(width: 18.r, height: 18.r, child: const CircularProgressIndicator(strokeWidth: 2))
                else
                  Row(
                    mainAxisSize: MainAxisSize.min,
                    children: <Widget>[
                      OutlinedButton(
                        onPressed: () => _reject(project),
                        style: OutlinedButton.styleFrom(
                          side: const BorderSide(color: Color(0xFFB3261E)),
                          visualDensity: VisualDensity.compact,
                        ),
                        child: Text('رفض', style: TextStyle(fontSize: 11.5.r, color: const Color(0xFFB3261E))),
                      ),
                      SizedBox(width: 8.w),
                      ElevatedButton(
                        onPressed: () => _decide(project, publish: true),
                        style: ElevatedButton.styleFrom(
                          elevation: 0,
                          backgroundColor: AppTheme.accent,
                          visualDensity: VisualDensity.compact,
                        ),
                        child: Text('اعتماد ونشر', style: TextStyle(fontSize: 11.5.r, color: Colors.white)),
                      ),
                    ],
                  ),
              ],
            ),
          ),
          Divider(height: 18.h, color: AppTheme.divider),
        ],
      ),
    );
  }
}

/// The refusal dialog: [kProjectRejectReasons] as one-tap chips that fill the
/// field, plus free text, up to D21's cap. It gives no refusal without a
/// reason: it stays open and says so, in the site's words.
class _ReasonDialog extends StatefulWidget {
  const _ReasonDialog();

  @override
  State<_ReasonDialog> createState() => _ReasonDialogState();
}

class _ReasonDialogState extends State<_ReasonDialog> {
  final TextEditingController _reason = TextEditingController();
  bool _needsReason = false;

  void _send() {
    final String reason = _reason.text.trim();
    if (reason.isEmpty) return setState(() => _needsReason = true);
    Navigator.of(context).pop(reason);
  }

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      backgroundColor: AppTheme.surface,
      title: Text('سبب الرفض', style: TextStyle(fontSize: 15.r)),
      content: SizedBox(
        width: double.maxFinite,
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              Wrap(
                spacing: 6.w,
                runSpacing: 6.h,
                children: <Widget>[
                  for (final String reason in kProjectRejectReasons)
                    ActionChip(
                      label: Text(reason, style: TextStyle(fontSize: 10.5.r)),
                      onPressed: () => setState(() {
                        _reason.text = reason;
                        _needsReason = false;
                      }),
                    ),
                ],
              ),
              SizedBox(height: 10.h),
              TextField(
                controller: _reason,
                // The note is bounded in CODE POINTS, which is what the route counts (`note` maxLength 500, Ajv): the shared stop and a counter in the same unit, in place of the field's own
                // `maxLength`, which counts what a reader sees as one letter (a letter typed with its fatha passed it at twice the server's count). Pwr5-CPM, as goods' IN-2.
                inputFormatters: const <TextInputFormatter>[CodePointLimit(RequestQueueApi.noteMax)],
                maxLines: 3,
                style: TextStyle(fontSize: 13.r),
                onChanged: (_) {
                  if (_needsReason) setState(() => _needsReason = false);
                },
                decoration: InputDecoration(
                  errorText: _needsReason ? kRequestNeedsReason : null,
                  // Two lines: one clipped the sentence beside the counter (rev22, Q-N1).
                  errorMaxLines: 2,
                  counter: CodePointCounter(controller: _reason, max: RequestQueueApi.noteMax),
                  hintText: 'يصل هذا النص لصاحب المشروع — اشرح ما يجب تعديله',
                  hintStyle: TextStyle(fontSize: 11.5.r, color: AppTheme.textFaint),
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(12.r)),
                ),
              ),
            ],
          ),
        ),
      ),
      actions: <Widget>[
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: Text('إلغاء', style: TextStyle(fontSize: 13.r)),
        ),
        ElevatedButton(
          onPressed: _send,
          style: ElevatedButton.styleFrom(elevation: 0, backgroundColor: const Color(0xFFB3261E)),
          child: Text('رفض المشروع', style: TextStyle(fontSize: 13.r, color: Colors.white)),
        ),
      ],
    );
  }
}
