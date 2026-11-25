// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «تحديث التفاصيل» (offrw B2, push 4a; plan §6.5e, §3.3 A7, B4a's door `PATCH /requests/:id/applications/me/details`, 0513).
// The offer is sent once. What the contractor may still say differently after it is sent is words and nothing else: the message
// to the customer, the warranty, the milestones' names and the parts' names. Every save is a step on the offer's path and the
// customer is told. The sheet draws the offer as it stands and sends ONLY what the contractor changed:
//   * the message — 10 to 500 CODE POINTS (`quote_message_limit.dart`: the same limit as the first send). A message loaded over
//     500 (an old offer: 0501 allowed 1000) is never cut: the counter goes red and says so, and a save that does not touch the
//     message goes through with it;
//   * the warranty — at most 120 code points; written empty it is cleared;
//   * the milestones' names — the offer's WHOLE set, each 1 to 120 after the trim; amounts and end dates are drawn, not typed;
//   * the parts' names — the offer's whole set of places, each 1 to 60; an old offer's four cost lines (`legacy`) are drawn read
//     only and NOTHING is sent for them (the server has no line rows to rename: it would answer `lines_changed` for ever).
// NO start date, NO amount and NO price live here (the owner, 23 Nov 2026: the start date is the schedule's, push 4b), and the
// draft the cubit takes cannot carry them.
//
// The door's answers are the one rule of every offer door (offer_door_run.dart): a 409 or a 404 says its sentence, closes the
// sheet and the page reads once; a 429 keeps the sheet and the send waits; no answer is read BEFORE it is said; a refusal sent
// again with the same words over the same offer is not offered again.
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/api/api_messages.dart' show writeFailureText;
import '../../../data/api/offer_edits.dart';
import '../../../data/api/quote_failure.dart' show offerStateFingerprint;
import '../../../data/api/quotes_api.dart' show detailsDraftToApi;
import '../../../data/models/asked_service_model.dart';
import '../../../data/models/offer_change_model.dart';
import '../../../data/models/service_application_model.dart';
import '../../../data/text_cut.dart';
import '../../../logic/users_cubit/user_cubit.dart';
import '../../../styles/my_style.dart';
import '../project_plan/plan_widgets.dart' show formatRiyals;
import '../reviews/review_words_limit.dart' show CodePointLimit;
import 'offer_door_run.dart';
import 'offer_path.dart' show kUpdateDetailsButton;
import 'price_talk_sheets.dart'
    show ReadOffer, editableParts, kOfferSheetAmber, kOfferSheetRed, offerSheetField, offerSheetFrame, showOfferSheet;
import 'quote_message_limit.dart';
import 'quote_terms.dart' show riyadhToday, stageEndLabel;

const String kDetailsSheetLine = 'يُبلَّغ العميل بكل تحديث. المبالغ والمواعيد والسعر لا تتغير من هنا.';
const String kDetailsMessageField = 'رسالتك للعميل';
const String kDetailsWarrantyField = 'الضمان (اختياري)';
const String kDetailsStagesHeading = 'أسماء المراحل';
const String kDetailsPartsHeading = 'أسماء البنود';
const String kDetailsLegacyHeading = 'بنود السعر';
const String kDetailsSend = 'تحديث';
const String kDetailsNothingChanged = 'لم تغيّر شيئًا';
const String kDetailsDone = 'تم تحديث التفاصيل';
const String kDetailsFailed = 'تعذر تحديث التفاصيل، حاول مرة أخرى';

/// The longest a warranty, a milestone's name and a part's name run, in code points (the API's and the columns').
const int kMaxStageTitle = 120;
const int kMaxLineLabel = 60;

/// How many «تحديث التفاصيل» steps the offer's path holds. A save merges into the latest step while the server's window is open, so
/// this alone does not prove a write: [detailsSentEvidence] also reads the values.
int detailsStepCount(ServiceApplication a) => a.changes.where((OfferChange c) => c.kind == OfferChangeKind.details).length;

/// What the sheet sends, from what its fields hold now: ONLY what differs from [offer], compared trimmed (as the server compares).
/// A warranty written empty is `''`, which clears it; the milestones' names go as the offer's WHOLE set, by key, and the parts' as
/// its whole set of places, when any one of them changed; an offer with no real part rows (nothing, or an old offer's cost lines)
/// sends no part names. An empty draft means nothing changed.
OfferDetailsDraft detailsDraftOf(
  ServiceApplication offer, {
  required String message,
  required String warranty,
  required List<String> stageTitles,
  required List<String> lineLabels,
}) {
  final List<ProposedStage> stages = offer.proposedStages;
  final List<QuotePriceLine> parts = editableParts(offer);
  final bool stagesChanged = stages.isNotEmpty &&
      stageTitles.length == stages.length &&
      <int>[for (int i = 0; i < stages.length; i++) i].any((int i) => stageTitles[i].trim() != stages[i].title.trim());
  final bool partsChanged = parts.isNotEmpty &&
      lineLabels.length == parts.length &&
      <int>[for (int i = 0; i < parts.length; i++) i].any((int i) => lineLabels[i].trim() != parts[i].label.trim());
  return OfferDetailsDraft(
    message: message.trim() != offer.message.trim() ? message.trim() : null,
    warranty: warranty.trim() != offer.warranty.trim() ? warranty.trim() : null,
    stageTitles: stagesChanged
        ? <({String stageKey, String title})>[
            for (int i = 0; i < stages.length; i++) (stageKey: stages[i].id, title: stageTitles[i].trim()),
          ]
        : null,
    lineLabels: partsChanged
        ? <({int ordinal, String label})>[for (int i = 0; i < parts.length; i++) (ordinal: i + 1, label: lineLabels[i].trim())]
        : null,
  );
}

/// The sentence that says what is wrong with what [draft] would send, or null: the message's bounds (only when the message is in
/// the draft: an old long message left alone is not asked), a warranty past 120, a name left blank. The API's own words.
String? detailsProblem(OfferDetailsDraft draft) {
  final String? m = draft.message;
  if (m != null) {
    final String? p = quoteMessageProblem(m);
    if (p != null) return p;
  }
  final String? w = draft.warranty;
  if (w != null && codePointCount(w) > kMaxWarrantyLength) {
    return writeFailureText('warranty_too_long', otherwise: 'الضمان أطول من 120 حرفًا');
  }
  if (draft.stageTitles != null && draft.stageTitles!.any((({String stageKey, String title}) t) => t.title.isEmpty)) {
    return writeFailureText('stage_unnamed', otherwise: 'اكتب اسمًا لكل مرحلة');
  }
  if (draft.lineLabels != null && draft.lineLabels!.any((({int ordinal, String label}) l) => l.label.isEmpty)) {
    return writeFailureText('line_unnamed', otherwise: 'اكتب اسمًا لكل بند');
  }
  return null;
}

/// Whether the fresh offer shows what [sent] wrote (the timeout rule): a new «تحديث التفاصيل» step beyond the [opened] the sheet
/// opened on, or every field sent now reads on the offer as it was sent (a save merged into the step before it adds no step).
bool detailsSentEvidence(ServiceApplication fresh, {required int opened, required OfferDetailsDraft sent}) {
  if (detailsStepCount(fresh) > opened) return true;
  if (sent.isEmpty) return false;
  if (sent.message != null && fresh.message.trim() != sent.message!.trim()) return false;
  if (sent.warranty != null && fresh.warranty.trim() != sent.warranty!.trim()) return false;
  final List<({String stageKey, String title})>? titles = sent.stageTitles;
  if (titles != null) {
    for (final ({String stageKey, String title}) t in titles) {
      final Iterable<ProposedStage> hit = fresh.proposedStages.where((ProposedStage s) => s.id == t.stageKey);
      if (hit.isEmpty || hit.first.title.trim() != t.title.trim()) return false;
    }
  }
  final List<({int ordinal, String label})>? labels = sent.lineLabels;
  if (labels != null) {
    final List<QuotePriceLine> parts = editableParts(fresh);
    for (final ({int ordinal, String label}) l in labels) {
      if (l.ordinal < 1 || l.ordinal > parts.length || parts[l.ordinal - 1].label.trim() != l.label.trim()) return false;
    }
  }
  return true;
}

/// «تحديث التفاصيل» over [application] (the contractor's own, pending): true once the details were sent. [readAgain] is the page's
/// own read of the offer, used only when the write got no answer.
Future<bool> showOfferDetailsSheet(
  BuildContext context, {
  required UsersCubit usersCubit,
  required AskedService askedService,
  required ServiceApplication application,
  ReadOffer? readAgain,
  OfferDoorTrace? trace,
}) async =>
    await showOfferSheet<bool>(
      context,
      (BuildContext _) => _DetailsSheet(
        usersCubit: usersCubit,
        askedService: askedService,
        application: application,
        readAgain: readAgain,
        trace: trace,
      ),
    ) ??
    false;

class _DetailsSheet extends StatefulWidget {
  const _DetailsSheet({
    required this.usersCubit,
    required this.askedService,
    required this.application,
    this.readAgain,
    this.trace,
  });

  final UsersCubit usersCubit;
  final AskedService askedService;
  final ServiceApplication application;
  final ReadOffer? readAgain;
  final OfferDoorTrace? trace;

  @override
  State<_DetailsSheet> createState() => _DetailsSheetState();
}

class _DetailsSheetState extends State<_DetailsSheet> with OfferMeterWait<_DetailsSheet> {
  late final TextEditingController _message = TextEditingController(text: widget.application.message);
  late final TextEditingController _warranty = TextEditingController(text: widget.application.warranty);
  late final List<TextEditingController> _stages = <TextEditingController>[
    for (final ProposedStage s in widget.application.proposedStages) TextEditingController(text: s.title),
  ];
  late final List<TextEditingController> _parts = <TextEditingController>[
    for (final QuotePriceLine l in editableParts(widget.application)) TextEditingController(text: l.label),
  ];
  // The «تحديث التفاصيل» steps the page had read when the sheet opened: read in initState (a `late final` is first read at the send).
  late final int _opened;
  String? _error;
  bool _sending = false;

  static const String _door = 'details';

  @override
  void initState() {
    super.initState();
    _opened = detailsStepCount(widget.application);
  }

  @override
  void dispose() {
    _message.dispose();
    _warranty.dispose();
    for (final TextEditingController c in _stages) {
      c.dispose();
    }
    for (final TextEditingController c in _parts) {
      c.dispose();
    }
    super.dispose();
  }

  OfferDetailsDraft get _draft => detailsDraftOf(
        widget.application,
        message: _message.text,
        warranty: _warranty.text,
        stageTitles: <String>[for (final TextEditingController c in _stages) c.text],
        lineLabels: <String>[for (final TextEditingController c in _parts) c.text],
      );

  String _body(OfferDetailsDraft d) => jsonEncode(detailsDraftToApi(d));

  /// The very send this door was just refused, over the very same offer (APP-RE-STUCK): not offered again.
  bool _stuck(OfferDetailsDraft d) => !d.isEmpty &&
      widget.usersCubit.offerRefusals.isStuck(_door, widget.application.quoteKey,
          body: _body(d), state: offerStateFingerprint(widget.application));

  Future<void> _send() async {
    final OfferDetailsDraft draft = _draft;
    if (draft.isEmpty || detailsProblem(draft) != null) return;
    setState(() {
      _sending = true;
      _error = null;
    });
    final String body = _body(draft);
    final String state = offerStateFingerprint(widget.application);
    final OfferDoorResult r = await runOfferDoor(
      door: () async => await widget.usersCubit
              .setOfferDetails(askedService: widget.askedService, application: widget.application, draft: draft) !=
          null,
      failure: () => widget.usersCubit.lastQuoteFailureDetail,
      readFresh: widget.readAgain ?? () async => null,
      sentEvidence: (ServiceApplication fresh) => detailsSentEvidence(fresh, opened: _opened, sent: draft),
      otherwise: kDetailsFailed,
    );
    if (!mounted) return;
    // A write that was answered says what it did here; one learned by reading says «تم الإرسال» (the helper).
    if (r.outcome == OfferDoorOutcome.sent && !r.recovered) sayOfferLine(context, kDetailsDone);
    if (settleOfferSheet(context, r,
        memory: widget.usersCubit.offerRefusals,
        door: _door,
        quote: widget.application.quoteKey,
        body: body,
        state: state,
        trace: widget.trace)) {
      return;
    }
    setState(() {
      _sending = false;
      _error = r.sentence;
    });
    if (r.wait) startMeterWait();
  }

  Widget _field(
    TextEditingController c, {
    required Key key,
    required String hint,
    required List<TextInputFormatter> formatters,
    int minLines = 1,
    int maxLines = 1,
  }) =>
      // 8 dp over the box: a filled field's label floats half above it, and sat on what was drawn over it (drawn in the phone's face).
      Padding(
        padding: EdgeInsets.only(top: 8.h),
        child: TextField(
          key: key,
          controller: c,
          minLines: minLines,
          maxLines: maxLines,
          inputFormatters: formatters,
          onChanged: (_) => setState(() {}),
          decoration: offerSheetField(hint),
        ),
      );

  /// A row that is drawn and not typed: what the part or milestone is worth, and when a milestone ends.
  Widget _readOnly(String text, {required String key}) => Padding(
        padding: EdgeInsets.only(top: 4.h),
        child: Text(text, key: ValueKey<String>(key), style: TextStyle(fontSize: 11.5.r, color: Colors.black54)),
      );

  @override
  Widget build(BuildContext context) {
    final ServiceApplication offer = widget.application;
    final OfferDetailsDraft draft = _draft;
    final String? problem = detailsProblem(draft);
    final bool nothing = draft.isEmpty;
    final String today = riyadhToday();
    final List<QuotePriceLine> legacy = offer.priceLines.where((QuotePriceLine l) => l.legacy && l.amount > 0).toList();
    final bool messageOver = quoteMessageLength(_message.text) > kMaxQuoteMessage;
    final String? messageProblem = draft.message == null ? null : quoteMessageProblem(draft.message!);
    final bool canSend = !_sending && !metered && !nothing && problem == null && !_stuck(draft);
    return offerSheetFrame(
      context,
      title: kUpdateDetailsButton,
      line: kDetailsSheetLine,
      error: _error,
      stuck: _stuck(draft),
      children: <Widget>[
        _field(_message,
            key: const ValueKey<String>('detailsSheetMessage'),
            hint: kDetailsMessageField,
            formatters: const <TextInputFormatter>[QuoteMessageLimit()],
            minLines: 3,
            maxLines: 6),
        QuoteMessageCounter(controller: _message),
        // The sentence for a message that is too SHORT. Too long has its own, under the counter; an old message loaded over the limit
        // and left alone is asked of nobody.
        if (messageProblem != null && !messageOver)
          Text(messageProblem,
              key: const ValueKey<String>('detailsMessageProblem'), style: TextStyle(fontSize: 11.5.r, color: kOfferSheetRed)),
        SizedBox(height: 10.h),
        _field(_warranty,
            key: const ValueKey<String>('detailsSheetWarranty'),
            hint: kDetailsWarrantyField,
            formatters: const <TextInputFormatter>[CodePointLimit(kMaxWarrantyLength)]),
        if (_stages.isNotEmpty) ...<Widget>[
          SizedBox(height: 14.h),
          Text(kDetailsStagesHeading, style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.bold)),
          SizedBox(height: 6.h),
          for (int i = 0; i < _stages.length; i++) ...<Widget>[
            _field(_stages[i],
                key: ValueKey<String>('detailsSheetStage-${offer.proposedStages[i].id}'),
                hint: 'اسم المرحلة',
                formatters: const <TextInputFormatter>[CodePointLimit(kMaxStageTitle)]),
            _readOnly(
              <String>[
                if (offer.proposedStages[i].amount > 0) formatRiyals(offer.proposedStages[i].amount),
                stageEndLabel(offer.proposedStages[i], today: today),
              ].where((String s) => s.isNotEmpty).join(' · '),
              key: 'detailsSheetStageInfo-${offer.proposedStages[i].id}',
            ),
            SizedBox(height: 8.h),
          ],
        ],
        if (_parts.isNotEmpty) ...<Widget>[
          SizedBox(height: 10.h),
          Text(kDetailsPartsHeading, style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.bold)),
          SizedBox(height: 6.h),
          for (int i = 0; i < _parts.length; i++) ...<Widget>[
            _field(_parts[i],
                key: ValueKey<String>('detailsSheetPart-${i + 1}'),
                hint: 'اسم البند',
                formatters: const <TextInputFormatter>[CodePointLimit(kMaxLineLabel)]),
            _readOnly(formatRiyals(editableParts(offer)[i].amount), key: 'detailsSheetPartInfo-${i + 1}'),
            SizedBox(height: 8.h),
          ],
        ],
        if (legacy.isNotEmpty) ...<Widget>[
          SizedBox(height: 10.h),
          Text(kDetailsLegacyHeading, style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.bold)),
          for (final QuotePriceLine l in legacy)
            Padding(
              padding: EdgeInsets.only(top: 4.h),
              child: Row(children: <Widget>[
                Expanded(child: Text(l.label, style: TextStyle(fontSize: 12.r))),
                Text(formatRiyals(l.amount),
                    key: const ValueKey<String>('detailsSheetLegacyLine'),
                    style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.w700)),
              ]),
            ),
        ],
        if (problem != null && problem != messageProblem)
          Padding(
            padding: EdgeInsets.only(top: 6.h),
            child: Text(problem, key: const ValueKey<String>('detailsProblem'), style: TextStyle(fontSize: 11.5.r, color: kOfferSheetRed)),
          ),
        if (nothing)
          Padding(
            padding: EdgeInsets.only(top: 6.h),
            child: Text(kDetailsNothingChanged,
                key: const ValueKey<String>('detailsSheetNothing'), style: TextStyle(fontSize: 11.5.r, color: kOfferSheetAmber)),
          ),
      ],
      button: SizedBox(
        height: 42.h,
        child: ElevatedButton(
          key: const ValueKey<String>('detailsSheetSend'),
          style: ElevatedButton.styleFrom(
            backgroundColor: MyStyles.c2,
            foregroundColor: Colors.white,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
          ),
          onPressed: canSend ? _send : null,
          child: _sending
              ? SizedBox(width: 18.r, height: 18.r, child: const CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
              : Text(kDetailsSend, style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.bold)),
        ),
      ),
    );
  }
}
