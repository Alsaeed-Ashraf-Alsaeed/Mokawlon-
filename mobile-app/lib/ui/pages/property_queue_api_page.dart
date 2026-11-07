// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data.dart';
import '../../data/api/api_client.dart';
import '../../data/api/api_messages.dart';
import '../../data/api/property_queue_api.dart';
import '../../data/models/property_model.dart';
import '../../data/properties/property_schema.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../widgets/properties/property_card.dart';
import '../widgets/properties/property_strip.dart';
import '../widgets/moderation/review_decision_bar.dart';
import '../../data/api/queue_tabs.dart';
import '../widgets/moderation/queue_history.dart';
import '../widgets/moderator_takedown.dart';

/// «مراجعة العقارات»: the advertisements waiting, oldest first (G13), each
/// approved for a run or refused with a reason the owner reads (G14), whose
/// door tells the owner in the same transaction (0249). It says what the
/// Firebase app's page (`PropertiesAdminPage`, removed with that build) said
/// wherever the two could say the same; the sentences only this backend needs
/// are the site's (`PROPERTY_QUEUE_COPY`,
/// webapp/src/lib/models/propertyQueueApi.ts).
///
/// What the API does not serve is not drawn: no filter (G13 serves the pending
/// only), no delete (no moderator's delete of an advertisement on this
/// backend), no paging (G13 is unpaged at fifty, and says so when full, as the
/// site does), and no account phone of the owner's (G13 sends the number the
/// advertisement publishes instead, which the site shows as «رقم التواصل»).
///
/// A refusal of the step-up (403) means the elevation lapsed: it is cleared
/// and the page leaves, and the hub behind it is the gate again.
class PropertyQueueApiPage extends StatefulWidget {
  const PropertyQueueApiPage({super.key, this.queue});

  /// The API's queue; the build's own when none is given.
  final PropertyQueueApi? queue;

  @override
  State<PropertyQueueApiPage> createState() => _PropertyQueueApiPageState();
}

/// The sentences only the API's queue says (the site's, word for word).
const String kPropertyQueueGone = 'لم يعد هذا الإعلان بانتظار المراجعة';
const String kPropertyQueueContact = 'رقم التواصل';
String propertyQueueTruncated(int shown) =>
    'يعرض هذا الجدول $shown إعلاناً فقط، وقد يكون هناك المزيد. راجع المعروض لتظهر البقية.';

class _PropertyQueueApiPageState extends State<PropertyQueueApiPage> {
  /// G5: the tab showing; the queue opens on «قيد المراجعة».
  QueueTab _tab = QueueTab.first;

  late final PropertyQueueApi _queue = widget.queue ?? PropertyQueueApi.fromEnvironment();

  List<Property> _properties = <Property>[];
  bool _loading = true;

  /// The last read came back full: there may be more behind it, which show as
  /// these are decided. Fixed when the read returns, never recomputed from the
  /// list the moderator has since shrunk (rev22, Q-2).
  bool _full = false;
  String? _error;

  /// Per-row busy, not a global flag — deciding on one advertisement must not
  /// lock the whole queue.
  final Set<String> _busy = <String>{};
  bool _left = false;

  /// The runs a moderator can choose from — the Firebase page's and the
  /// site's, the composer's default in the middle.
  static const List<int> _runOptions = <int>[7, 14, 30, kPropertyDurationDays, 90, 180];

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

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final List<Property> properties = await _queue.pending();
      if (!mounted) return;
      setState(() {
        _properties = properties;
        _full = properties.length >= PropertyQueueApi.pageSize;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      if (_lapsed(e)) return _stepUp();
      setState(() {
        _loading = false;
        _error = e is ApiException && e.isNetwork ? apiMessage(e) : 'تعذر تحميل القائمة، تحقق من الاتصال';
      });
    }
  }

  Future<bool> _approve(Property property) async {
    final int? runDays = await _askForRun();
    // `null` is a dismissed sheet; nothing was decided.
    if (runDays == null || !mounted) return false;
    return _decide(property, approve: true, runDays: runDays);
  }

  Future<bool> _reject(Property property) async {
    final String? note =
        await showDialog<String>(context: context, builder: (BuildContext ctx) => const _ReasonDialog());
    // `null` is a cancelled dialog; an empty string is a deliberate refusal
    // with no reason given, which the Firebase page sent and the site sends.
    if (note == null || !mounted) return false;
    return _decide(property, approve: false, note: note);
  }

  Future<bool> _decide(Property property, {required bool approve, int runDays = kPropertyDurationDays, String note = ''}) async {
    setState(() => _busy.add(property.id));
    try {
      await _queue.decide(property.id, approve: approve, runDays: runDays, note: note);
    } catch (e) {
      if (!mounted) return false;
      setState(() => _busy.remove(property.id));
      if (_lapsed(e)) {
        _stepUp();
        return false;
      }
      if (e is ApiException && e.code == 'not_found') {
        setState(() => _properties = _without(property));
        showAlertToast(kPropertyQueueGone, context);
        _readAgainIfEmptied();
      } else {
        showAlertToast(approve ? 'تعذر اعتماد الإعلان' : 'تعذر رفض الإعلان', context);
      }
      return false;
    }
    if (!mounted) return true;
    setState(() {
      _busy.remove(property.id);
      _properties = _without(property);
    });
    // The decision only: G14 answers its status, and whether the advert goes
    // live also turns on its licence (0350), which the server judges (rev22,
    // Q-1).
    showDoneToast(approve ? 'تم اعتماد الإعلان' : 'تم رفض الإعلان وإبلاغ صاحبه', context);
    _readAgainIfEmptied();
    return true;
  }


  /// A full read emptied by the moderator's own decisions may have more behind
  /// it: read again, rather than say that everything is reviewed (rev22, Q-2).
  void _readAgainIfEmptied() {
    if (_full && _properties.isEmpty) _load();
  }
  List<Property> _without(Property property) =>
      <Property>[for (final Property p in _properties) if (p.id != property.id) p];

  /// "Approve for how long?" — the Firebase page's sheet, the default
  /// pre-selected.
  Future<int?> _askForRun() {
    return showModalBottomSheet<int>(
      context: context,
      backgroundColor: Colors.white,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20.r))),
      builder: (BuildContext ctx) => SafeArea(
        child: Padding(
          padding: EdgeInsets.fromLTRB(20.w, 16.h, 20.w, 12.h),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              Text('مدة النشر', textAlign: TextAlign.start, style: TextStyle(fontSize: 16.r, fontWeight: FontWeight.bold)),
              SizedBox(height: 4.h),
              Text(
                'يظهر الإعلان في القسم حتى نهاية المدة، ثم يتوقف تلقائياً.',
                textAlign: TextAlign.start,
                style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary),
              ),
              SizedBox(height: 12.h),
              Wrap(
                spacing: 8.w,
                runSpacing: 8.h,
                children: <Widget>[
                  for (final int days in _runOptions)
                    ChoiceChip(
                      label: Text('$days يوماً'),
                      selected: days == kPropertyDurationDays,
                      selectedColor: AppTheme.accent.withValues(alpha: 0.12),
                      labelStyle: TextStyle(
                        fontSize: 13.r,
                        fontWeight: days == kPropertyDurationDays ? FontWeight.bold : FontWeight.normal,
                        color: days == kPropertyDurationDays ? AppTheme.accent : Colors.black87,
                      ),
                      onSelected: (_) => Navigator.of(ctx).pop(days),
                    ),
                ],
              ),
              SizedBox(height: 8.h),
            ],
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
    return _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? _errorView()
              : RefreshIndicator(
                  onRefresh: _load,
                  child: _properties.isEmpty
                      ? ListView(
                          physics: const AlwaysScrollableScrollPhysics(),
                          children: const <Widget>[
                            // The site's words (PROPERTY_QUEUE_COPY.empty), rev22's Q-N4.
                            PropertiesEmptyState(
                                icon: Icons.fact_check_outlined, message: 'لا توجد إعلانات عقارية بانتظار المراجعة'),
                          ],
                        )
                      : ListView.builder(
                          physics: const AlwaysScrollableScrollPhysics(),
                          padding: EdgeInsets.only(top: 4.h, bottom: 30.h),
                          itemCount: _properties.length + (_full ? 1 : 0),
                          itemBuilder: (BuildContext ctx, int index) {
                            if (_full && index == 0) return _truncated();
                            final Property property = _properties[index - (_full ? 1 : 0)];
                            return PropertyListTile(
                              property: property,
                              onTap: () => openPropertyPage(context, property,
                                  reviewBar: ReviewDecisionBar(
                                      onApprove: () => _approve(property), onReject: () => _reject(property))),
                              trailing: _reviewFooter(property),
                            );
                          },
                        ),
                );
  }

  Widget _history() => QueueHistoryList<Property>(
        key: ValueKey<QueueTab>(_tab),
        tab: _tab,
        read: (QueueTab tab, String? cursor) => _queue.byTab(tab, cursor: cursor),
        tile: (BuildContext ctx, Property p, Widget footer) =>
            PropertyListTile(property: p, onTap: () => openPropertyPage(context, p), trailing: footer),
        badgeOf: (Property p) => p.status.label,
        isPublished: propertyIsLive,
        isRejected: (Property p) => p.status == PropertyStatus.rejected,
        noteOf: (Property p) => p.reviewNote,
        open: (Property p) => openPropertyPage(context, p),
        hide: (Property p, String note) => _queue.decide(p.id, approve: false, note: note),
        onLapsed: _stepUp,
      );

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppTheme.appBar(context, 'مراجعة العقارات'),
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
        propertyQueueTruncated(PropertyQueueApi.pageSize),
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

  /// The Firebase page's footer: the compliance facts an approval is
  /// supposed to have checked, surfaced instead of remembered, and the
  /// verdicts — without its delete, which this backend has no door for. The
  /// advertiser by name and role; in place of the account's phone, which G13
  /// does not send, the number the advertisement publishes, in the site's
  /// words.
  Widget _reviewFooter(Property property) {
    final bool busy = _busy.contains(property.id);
    final bool licenceProblem = property.isLicenceExpired && property.offerGroup != PropertyOfferGroup.wanted;
    final String contact = property.contactPhone.trim();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        Container(
          margin: EdgeInsets.only(bottom: 8.h),
          padding: EdgeInsets.all(10.r),
          decoration: BoxDecoration(
            color: licenceProblem ? const Color(0xFFFDEDED) : AppTheme.tint.withValues(alpha: .4),
            borderRadius: BorderRadius.circular(12.r),
          ),
          child: Text(
            <String>[
              // No name is «بدون اسم», as the site and the projects queue say (rev22, Q-N4).
              'المعلن: ${property.ownerName.trim().isEmpty ? 'بدون اسم' : property.ownerName} (${property.advertiserRole.label})',
              // An isolate, so the digits keep their order inside the Arabic line.
              if (contact.isNotEmpty) '$kPropertyQueueContact: \u2066$contact\u2069',
              if (property.offerGroup != PropertyOfferGroup.wanted)
                licenceProblem
                    ? '⚠ ترخيص الإعلان منتهٍ أو غير قابل للقراءة'
                    : 'الترخيص: ${property.adLicenseNumber} حتى ${property.adLicenseExpiry.split(' ').first}',
              if (property.falLicenseNumber.trim().isNotEmpty) 'فال: ${property.falLicenseNumber}',
              if (property.hasDisputes) '⚠ أفصح عن نزاع: ${property.rightsNotes}',
            ].join('\n'),
            style: TextStyle(
              fontSize: 11.r,
              height: 1.7,
              color: licenceProblem ? const Color(0xFF7A1F1A) : AppTheme.textSecondary,
            ),
          ),
        ),
        // A wrap, not the Firebase page's row: the pill and the verdicts share
        // a line while they fit and the verdicts drop below when they do not,
        // so a long pill or a large font never pushes a button off the card.
        Wrap(
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          runSpacing: 6.h,
          children: <Widget>[
            PropertyStatusPill(property: property),
            if (busy)
              SizedBox(width: 18.r, height: 18.r, child: const CircularProgressIndicator(strokeWidth: 2))
            else
              Row(
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  OutlinedButton(
                    onPressed: () => _reject(property),
                    style: OutlinedButton.styleFrom(visualDensity: VisualDensity.compact),
                    child: Text('رفض', style: TextStyle(fontSize: 11.5.r)),
                  ),
                  SizedBox(width: 8.w),
                  ElevatedButton(
                    onPressed: () => _approve(property),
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
      ],
    );
  }
}

/// The refusal dialog, the Firebase page's: the Art. 7 preset reasons
/// ([kPropertyRejectReasons]) as one-tap chips that fill the field, plus free
/// text; a refusal with none is allowed, as there and on the site. The dialog
/// owns its controller, disposed with it once its route has gone.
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
                  for (final String reason in kPropertyRejectReasons)
                    ActionChip(
                      label: Text(reason, style: TextStyle(fontSize: 10.5.r)),
                      onPressed: () => _reason.text = reason,
                    ),
                ],
              ),
              SizedBox(height: 10.h),
              TextField(
                controller: _reason,
                maxLength: PropertyQueueApi.noteMax,
                maxLines: 3,
                style: TextStyle(fontSize: 13.r),
                decoration: InputDecoration(
                  hintText: 'يصل هذا النص لصاحب الإعلان — اشرح ما يجب تعديله',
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
          onPressed: () => Navigator.of(context).pop(_reason.text.trim()),
          style: ElevatedButton.styleFrom(elevation: 0, backgroundColor: const Color(0xFFB3261E)),
          child: Text('رفض الإعلان', style: TextStyle(fontSize: 13.r, color: Colors.white)),
        ),
      ],
    );
  }
}
