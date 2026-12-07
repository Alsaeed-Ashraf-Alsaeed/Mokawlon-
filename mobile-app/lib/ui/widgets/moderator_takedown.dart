// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// G3, the app's half (owner, 6 Nov: "Hide it, keep the record"; server doors as they stand, site
// half by main2): a listed moderator takes down LIVE content from its own page — a property, a
// market listing, a sponsored ad, an open request. It is the review door's rejection: the row is
// kept with the note, it leaves every board and page, and the owner is told the note and may edit
// and resubmit. Nothing is erased. The words and the bound are the site's.
import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show TextInputFormatter;
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data.dart' show Moderators, ModeratorSession;
import '../../data/api/api_client.dart' show ApiException;
import '../../data/models/asked_service_model.dart';
import '../../data/models/listing_model.dart';
import '../../data/models/property_model.dart';
import '../../data/models/sponsored_ad_model.dart';
import '../../shared.dart';
import '../pages/admin_hub_page.dart';
import 'moderator_elevation.dart';
import 'reviews/review_words_limit.dart' show CodePointCounter, CodePointLimit;

// W7 (the owner's words of 30 Nov 2026): the sentence a project's takedown shows above the reason field. It lives in the modcancel batch's one table of words and is
// re-exported here beside [kTakedownCopy], which is where a reader of this file looks for what the box says.
export '../../data/mod_cancel_words.dart' show kProjectTakedownWarning;

/// The control's words, the site's word for word.
const Map<String, String> kTakedownCopy = <String, String>{
  'open': 'إخفاء المحتوى',
  'reason': 'سبب الإخفاء (يصل لصاحب الإعلان)',
  // A PROJECT's box (offrw walkfix N4; the walk of 7 Dec 2026 read the adverts' «الإعلان» on a project): its owner is «صاحب المشروع».
  'reasonProject': 'سبب الإخفاء (يصل لصاحب المشروع)',
  'hide': 'إخفاء',
  'cancel': 'إلغاء',
  'done': 'تم إخفاء المحتوى',
  'notElevated': 'فعّل صلاحيات الإشراف أولاً',
  'failed': 'تعذر إخفاء المحتوى',
  // Q3 (the owner, 28 Nov): the content moved since this screen drew it (a colleague decided it, its owner withdrew it, or it is gone), so
  // nothing was saved. Passive: true whoever moved it. The app's own sentence; the site keeps its own copy of it.
  'changed': 'تغيّرت حالة هذا المحتوى قبل قرارك — لم يُحفظ قرارك',
};

/// The reason's bound, the site's: trimmed, at least 3 characters (account_suspend's floor for a
/// moderator's reason), at most 300 (the tightest of the four routes' caps, so one rule).
const int kTakedownNoteMin = 3;
const int kTakedownNoteMax = 300;

/// The note to send, trimmed, or null where it is too short to send.
String? takedownNote(String raw) {
  final String t = raw.trim();
  if (t.runes.length < kTakedownNoteMin) return null;
  return t.runes.length > kTakedownNoteMax ? String.fromCharCodes(t.runes.take(kTakedownNoteMax)) : t;
}

/// Q3: a takedown the door refused because the content is no longer what the screen drew: it moved since (409 `conflict`, reason `state_changed`: a
/// colleague decided it, or its owner changed it), or it is gone (404 `not_found`). Nothing was saved, and either way the screen is out of date: one
/// sentence, [kTakedownCopy] `changed`, and never `failed`, which tells the moderator to try again at a screen that no longer says what is there.
bool takedownRowMoved(Object e) =>
    e is ApiException && ((e.code == 'conflict' && e.reason == 'state_changed') || e.code == 'not_found');

/// What is live, and so taken down from its page: an approved property, listing or ad, and an
/// open request the API names. Anything waiting is decided in its queue; a hired request is past it.
bool propertyIsLive(Property p) => p.status == PropertyStatus.approved;
bool listingIsLive(Listing l) => l.status == ListingStatus.approved;
bool adIsLive(SponsoredAd a) => a.status == SponsoredAdStatus.approved;
bool requestIsLive(AskedService r) => r.status == AskedServiceStatus.open && r.apiId.isNotEmpty;

/// «إخفاء المحتوى» in a live page's bar, for a listed moderator only. [hide] is the review door's
/// rejection with the note; on success the page is left, since the content now answers nothing,
/// to the moderator too.
class ModeratorTakedownButton extends StatelessWidget {
  const ModeratorTakedownButton({super.key, required this.live, required this.hide, this.warning, this.reasonLabel});

  /// Whether the content is live (approved, or an open request): only live content is taken down
  /// here; anything waiting is decided in its queue.
  final bool live;
  final Future<void> Function(String note) hide;

  /// What the confirm box says above the reason field, or null for the box as it was (nothing above it). A PROJECT's takedown passes W7
  /// ([kProjectTakedownWarning]), since it cancels the project, its offers and its booked visits; a property's, a listing's and an
  /// advert's pass nothing and keep their text.
  final String? warning;

  /// The reason field's label, or null for [kTakedownCopy] `reason` (a property's, a listing's and an advert's). A PROJECT's takedown passes
  /// `reasonProject`: the reason reaches the project's owner, «صاحب المشروع» (N4).
  final String? reasonLabel;

  static void _askToStepUp(BuildContext context) {
    showAlertToast(kTakedownCopy['notElevated']!, context);
    Navigator.of(context).push(MaterialPageRoute<void>(
      builder: (_) => const ModeratorGate(showBack: true, child: AdminHubPage()),
    ));
  }

  Future<void> _open(BuildContext context) async {
    if (!ModeratorSession.instance.isElevated) {
      _askToStepUp(context);
      return;
    }
    final String? note = await showDialog<String>(context: context, builder: (_) => TakedownDialog(warning: warning, reasonLabel: reasonLabel));
    if (note == null || !context.mounted) return;
    try {
      await hide(note);
    } on ApiException catch (e) {
      if (!context.mounted) return;
      // The queues' rule: `forbidden` is a step-up that lapsed on the server. It is forgotten here
      // too, so the gate asks for the code rather than trusting the clock it no longer matches.
      if (e.code == 'forbidden') {
        ModeratorSession.instance.clear();
        _askToStepUp(context);
      } else if (takedownRowMoved(e)) {
        // Q3: the page shows content that is no longer what it drew, so it is left, as on success, after the sentence.
        showAlertToast(kTakedownCopy['changed']!, context);
        Navigator.of(context).maybePop();
      } else {
        showAlertToast(kTakedownCopy['failed']!, context);
      }
      return;
    } catch (_) {
      if (context.mounted) showAlertToast(kTakedownCopy['failed']!, context);
      return;
    }
    if (!context.mounted) return;
    showDoneToast(kTakedownCopy['done']!, context);
    Navigator.of(context).maybePop();
  }

  @override
  Widget build(BuildContext context) {
    if (!live || !Moderators.drawsTab()) return const SizedBox.shrink();
    return IconButton(
      key: const ValueKey<String>('moderator-takedown'),
      tooltip: kTakedownCopy['open'],
      icon: Icon(Icons.visibility_off_outlined, size: 20.r, color: Colors.red.shade700),
      onPressed: () => _open(context),
    );
  }
}

/// The reason box. Answers the trimmed note, or null for «إلغاء». [warning], where a caller gives one, is drawn above the reason field (W7, a project's takedown only).
class TakedownDialog extends StatefulWidget {
  const TakedownDialog({super.key, this.warning, this.reasonLabel});

  /// The sentence above the reason field, or null: the box as it was, nothing above the field.
  final String? warning;

  /// The reason field's label, or null for [kTakedownCopy] `reason`, the box as it was (N4: a project's says «صاحب المشروع»).
  final String? reasonLabel;

  @override
  State<TakedownDialog> createState() => _TakedownDialogState();
}

class _TakedownDialogState extends State<TakedownDialog> {
  final TextEditingController _note = TextEditingController();

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  /// The reason field, and above it [TakedownDialog.warning] where there is one.
  Widget _field() {
    final TextField field = TextField(
      key: const ValueKey<String>('takedown-note'),
      controller: _note,
      autofocus: true,
      minLines: 2,
      maxLines: 5,
      // The reason is bounded in CODE POINTS, which is what the routes count (`note` maxLength 300 at the tightest, Ajv; [takedownNote] cuts in them too): the shared stop and a
      // counter in the same unit, in place of the field's own `maxLength`, which counts what a reader sees as one letter. Pwr5-CPM, as goods' IN-2.
      inputFormatters: const <TextInputFormatter>[CodePointLimit(kTakedownNoteMax)],
      onChanged: (_) => setState(() {}),
      decoration: InputDecoration(
        labelText: widget.reasonLabel ?? kTakedownCopy['reason'],
        counter: CodePointCounter(controller: _note, max: kTakedownNoteMax),
      ),
    );
    final String? warning = widget.warning;
    if (warning == null) return field;
    return SingleChildScrollView(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Text(
            warning,
            key: const ValueKey<String>('takedown-warning'),
            textAlign: TextAlign.right,
            style: TextStyle(fontSize: 12.5.r, height: 1.6, color: Colors.red.shade700),
          ),
          SizedBox(height: 12.h),
          field,
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final String? note = takedownNote(_note.text);
    return Directionality(
      textDirection: TextDirection.rtl,
      child: AlertDialog(
        title: Text(kTakedownCopy['open']!),
        content: _field(),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.of(context).pop(),
            child: Text(kTakedownCopy['cancel']!),
          ),
          TextButton(
            key: const ValueKey<String>('takedown-hide'),
            onPressed: note == null ? null : () => Navigator.of(context).pop(note),
            child: Text(kTakedownCopy['hide']!, style: TextStyle(color: note == null ? null : Colors.red.shade700)),
          ),
        ],
      ),
    );
  }
}
