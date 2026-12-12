// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:image_picker/image_picker.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../data/images/photo_ladder.dart' show imageWithoutMetadata;
import '../../data/models/complaint.dart';
import '../../data/api/complaints_api.dart';
import '../../data/riyadh_time.dart';
import '../../data/text_cut.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../widgets/latin_digits_formatter.dart';
import '../widgets/reads_again_when_shown.dart';
import 'complaints_policy_page.dart';

/// THE DAY'S BUDGET OF THE TRACKED COMPLAINT'S QUIET READS (pathwalk, 28 Nov 2026, Q2 item 5; the B2 review's N-5). The gap of 120 seconds
/// between quiet reads ([_ComplaintsPageState._readGap]) bounds them by the HOUR (30), not by the day: `/complaints/track` shares ONE meter per
/// address with the person's own reply, appeal, withdrawal and attachments (60 an hour, 200 a day), and about 6.7 hours of pushes with the
/// screen on spent the day's 200 on quiet reads, after which the person's own reply was refused. So the quiet reads (a push heard, the page
/// shown again, the read owed to a gap) are [perDay] per RIYADH day, and after that only what the person presses reads: the lookup, a move, an
/// upload ([_ComplaintsPageState._look], `_act`, `_upload` never come here).
///
/// Counted for the whole app, not for a page: leaving «متابعة شكوى» and opening it again does not hand the budget back. It lives in memory, so
/// an app restart does start the day's count again; that is accepted (a restart is a person's own act, and the gap still spaces the reads
/// after it, so a day of restarts cannot spend more than the hour allows).
abstract final class ComplaintQuietReads {
  /// Quiet reads a Riyadh day allows: 60, which leaves the meter's 200 a day with 140 for the person's own presses.
  static const int perDay = 60;

  static String? _day;
  static int _spent = 0;

  /// The clock the day is read from: the phone's, unless a test sets its own.
  @visibleForTesting
  static DateTime Function() clock = DateTime.now;

  /// The Riyadh day [clock] is in (`riyadh_time.dart`'s: the Kingdom's midnight, whatever zone the phone is set to), as one string.
  static String _today() {
    final DateTime d = riyadhDate(clock());
    return '${d.year}-${d.month}-${d.day}';
  }

  /// A quiet read is about to be made: true, and it is counted, while today's budget lasts; false, and nothing is counted, once it is spent.
  static bool spend() {
    final String today = _today();
    if (_day != today) {
      _day = today;
      _spent = 0;
    }
    if (_spent >= perDay) return false;
    _spent++;
    return true;
  }

  /// How many quiet reads today's budget has paid for.
  @visibleForTesting
  static int get spentToday => _day == _today() ? _spent : 0;

  /// The app started again: nothing is spent.
  @visibleForTesting
  static void forget() {
    _day = null;
    _spent = 0;
  }
}

/// "الشكاوى" — filing a complaint, and following one already filed.
///
/// REGA refused this platform's FAL licence on eight points, five of which are
/// this screen and its web twin. The clause they come from is one sentence,
/// `اللائحة التنظيمية للتسويق والإعلانات العقارية، المادة الثامنة، البند ٨`:
///
///   > "صفحة في المنصة لاستقبال الشكاوى، على أن تتضمن نموذج تقديم الشكوى
///   >  ورقم قيد الشكوى وتاريخها، والإجراءات التي تمت بشأنها ومدة معالجتها"
///
/// Every one of those six is on this screen. The page and the form are the two
/// halves below; the number and the date are issued by the server inside the
/// transaction that registers the complaint and shown on the receipt; the
/// actions are the timeline, each stage carrying a named action from a fixed
/// vocabulary rather than a status label; and the duration is `processingLabel`,
/// computed by the server in business days and excluding any time the case
/// spent waiting on the complainant rather than on us.
///
/// **Reachable by guests, and that must not change.** Someone harmed by a
/// listing on this platform may have no account and no reason to want one, and
/// a complaints channel behind a sign-up wall is a complaints channel with a
/// filter on it. A signed-in user gets their number prefilled; nothing else
/// differs.
/// The title of the box that shows a case's note on record, or null when it is not shown: a closure by a moderator's decision says its
/// result, a request for a clarification what it asks; at every other status the note is the last move's and the log keeps it.
const String kComplaintNoteResult = 'نتيجة المعالجة';
const String kComplaintNoteAsked = 'المطلوب منك';

@visibleForTesting
String? complaintNoteTitle(ComplaintStatus status) => switch (status) {
      ComplaintStatus.resolved || ComplaintStatus.rejected => kComplaintNoteResult,
      ComplaintStatus.awaitingComplainant => kComplaintNoteAsked,
      _ => null,
    };

class ComplaintsPage extends StatefulWidget {
  const ComplaintsPage(
      {Key? key, this.phone = '', this.caseNumber = '', this.api, this.pickImage, this.cleanImage, this.track = false})
      : super(key: key);

  /// Opens on «متابعة شكوى» rather than the form: a party's case page sends the complainant here.
  final bool track;

  /// The case the complainant came from, put in the lookup's number field so it is not typed again (their case page's
  /// «متابعة الشكوى»). Only prefilled: nothing is looked up until the person presses «عرض حالة الشكوى».
  final String caseNumber;

  /// The signed-in phone, when there is one. Prefills the contact field and
  /// the lookup; empty for a guest, which is a supported case, not a fallback.
  final String phone;

  /// The register's client; the build's own API when null. A test hands one in.
  final ComplaintsApi? api;

  /// Where an attachment comes from; the gallery when null. A test hands one in.
  final Future<XFile?> Function()? pickImage;

  /// What the picked bytes become before anything is sent: [imageWithoutMetadata]
  /// when null — re-encoded with the camera's metadata (GPS included) dropped,
  /// or `null`, which refuses the file. A test, which has no platform plugin,
  /// hands one in.
  final Future<Uint8List?> Function(Uint8List bytes)? cleanImage;

  /// The type the signed PUT is bound to, read from the bytes that are sent,
  /// or null for bytes that are none of the register's images. The picker
  /// re-encodes what it bounds (JPEG, or PNG where the image has alpha) and
  /// keeps the name it was given, so a name describes the file before the
  /// picker, not what reaches the store (rev22, INTAKE F-4: every opaque PNG
  /// and every WebP was stored as JPEG bytes labelled png and webp).
  @visibleForTesting
  static String? imageTypeOf(Uint8List bytes) {
    bool at(int offset, List<int> signature) {
      if (bytes.length < offset + signature.length) return false;
      for (int i = 0; i < signature.length; i++) {
        if (bytes[offset + i] != signature[i]) return false;
      }
      return true;
    }

    if (at(0, const <int>[0xFF, 0xD8, 0xFF])) return 'image/jpeg';
    if (at(0, const <int>[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])) return 'image/png';
    // RIFF, four bytes of length, then WEBP.
    if (at(0, const <int>[0x52, 0x49, 0x46, 0x46]) && at(8, const <int>[0x57, 0x45, 0x42, 0x50])) {
      return 'image/webp';
    }
    return null;
  }

  /// The picked name, its extension made to say what [type] the bytes are:
  /// the register lists the name, and `scaled_29.png` over JPEG bytes is a
  /// name that lies about its file.
  @visibleForTesting
  static String evidenceName(String picked, String type) {
    final List<String> fits = type == 'image/png'
        ? const <String>['png']
        : type == 'image/webp'
            ? const <String>['webp']
            : const <String>['jpg', 'jpeg'];
    final int dot = picked.lastIndexOf('.');
    final String stem = dot > 0 ? picked.substring(0, dot) : picked;
    final String ext = dot > 0 ? picked.substring(dot + 1).toLowerCase() : '';
    if (fits.contains(ext)) return picked;
    return '${stem.isEmpty ? 'مستند' : stem}.${fits.first}';
  }

  /// The phone a guest's HomePage carries is the word `guest`, not a number:
  /// a guest's form starts empty (rev22, INTAKE O-1).
  static String _signedInPhone(String phone) => phone == 'guest' ? '' : phone;

  /// The name the form starts with, from the signed-in account's own (item 48): trimmed, and cut to what the register keeps,
  /// [ComplaintLimits.name] CODE POINTS (the server stores `left(btrim(name), 80)`, and a code point is what its `left`
  /// counts), never inside a letter with its marks. Empty for a name that is empty or not there, and no stand-in is written.
  @visibleForTesting
  static String nameFor(String? accountName) => cutTextToCodePoints((accountName ?? '').trim(), ComplaintLimits.name);

  @override
  State<ComplaintsPage> createState() => _ComplaintsPageState();
}

class _ComplaintsPageState extends State<ComplaintsPage> with ReadsAgainWhenShown<ComplaintsPage> {
  /// Which half of the screen is showing. One page rather than two, because on
  /// a phone the two are the same errand a day apart.
  late bool _tracking = widget.track;

  late final ComplaintsApi _api = widget.api ?? ComplaintsApi.fromEnvironment();

  /// Which way the page is scrolled: the filing form is one long lazy list, and a refusal that belongs to a card above the
  /// button has to bring that card back into view ([_showPicker]).
  final ScrollController _scroll = ScrollController();

  // ------------------------------------------------------------ filing state
  /// Starts as the signed-in account's name, read once in [initState] ([_accountName]); never synced afterwards, so a
  /// profile that finishes loading later cannot overwrite what the person is typing.
  final TextEditingController _name = TextEditingController();
  late final TextEditingController _phone =
      TextEditingController(text: ComplaintsPage._signedInPhone(widget.phone));
  final TextEditingController _email = TextEditingController();
  final TextEditingController _nationalId = TextEditingController();
  final TextEditingController _subject = TextEditingController();
  final TextEditingController _details = TextEditingController();
  final TextEditingController _againstPhone = TextEditingController();
  final TextEditingController _reference = TextEditingController();

  /// The type the complainant chose: NOTHING until they tap one (item 45). A type already drawn as chosen made a tap that
  /// missed look like a choice, and filed the complaint as «إعلان عقاري» under a person who had picked another.
  ComplaintCategory? _category;

  /// Sending with no type chosen: the sentence stands under the picker, which the page scrolls back to.
  bool _categoryMissing = false;
  final GlobalKey _pickerKey = GlobalKey();

  /// The two sentences a refused send says, so the page can bring the SENTENCE itself into view ([_bringIntoView]): the type's
  /// under the picker, and every other refusal's above the button.
  final GlobalKey _categorySentenceKey = GlobalKey();
  final GlobalKey _errorKey = GlobalKey();

  bool _sending = false;
  String? _error;
  _Receipt? _receipt;

  // --------------------------------------------------------- tracking state
  late final TextEditingController _caseNumber = TextEditingController(text: widget.caseNumber);
  late final TextEditingController _trackPhone =
      TextEditingController(text: ComplaintsPage._signedInPhone(widget.phone));
  final TextEditingController _message = TextEditingController();

  bool _looking = false;
  String? _trackError;
  TrackedComplaint? _found;

  /// The phone [_found] was looked up under: every move on that case is sent
  /// with it, never with whatever the phone field holds by then.
  String _foundPhone = '';

  /// Which case action the complainant has opened, if any.
  _CaseAction? _openAction;
  bool _acting = false;
  String? _actionDone;

  bool _uploading = false;

  /// Which write of [_found] the page is on: a lookup, an action and an upload each begin a new one, so a quiet read
  /// ([readAgain]) that was out when one began cannot lay its older answer over it.
  int _writes = 0;

  /// Set for [_readGap] after each read of the case: a quiet read inside it is not made but owed, and made once when the
  /// gap ends, if the page is shown then (one that is covered waits to be shown again, and that read starts the next gap).
  /// `/complaints/track` shares ONE per-address meter with this complainant's reply, appeal, withdrawal and attachments (60 an
  /// hour, 200 a day, per address), and a push is heard for every notice on the phone, so reads that came as fast as pushes
  /// could spend the meter the person's own action needs.
  ///
  /// «A push about THIS case» is not built: the push nudge ([ShownPageNudge]) carries no case id, so every push on the phone
  /// reads the page on screen, and the gap is the only bound on what that costs.
  Timer? _cooling;
  bool _owed = false;

  /// What is left of the five on the case just filed: all five until the
  /// register answers the case (Q6b, or Q2 after a refused upload).
  int _receiptLeft = ComplaintLimits.maxEvidenceFiles;

  /// The cases whose upload the evidence door refused as closed (Q6a's `case_closed`): its
  /// sentence stands where the uploader stood, on the receipt and on a tracked case alike. Q2
  /// draws the case closed without its uploader, and its `slotsLeft` still counts places, so
  /// without this the tracked case lost the sentence and the receipt kept offering a door that
  /// refuses every press (rev11's F-c on the site, relayed by main2). Never cleared: the door
  /// refuses only a withdrawn case or one past its appeal window, and neither opens again.
  final Set<String> _takesNoEvidence = <String>{};

  /// 120 seconds: quiet reads are at most 30 an hour, half of the meter's 60, whatever comes in (one push every ten seconds
  /// made 120 an hour with the first gap of 30, twice what the address is allowed; the review of 28 Nov).
  static const Duration _readGap = Duration(seconds: 120);

  @override
  void initState() {
    super.initState();
    _name.text = _accountName();
  }

  /// The signed-in account's name, which BOTH ways in get (the profile's «الشكاوى» and the case page's «متابعة الشكوى»,
  /// which can switch to «تقديم شكوى»): read here, from the user, not handed down by whoever opens the page. A guest, an
  /// account whose name is empty, a profile not loaded yet, or a tree that holds no [UsersCubit] start empty.
  String _accountName() {
    if (widget.phone == 'guest') return '';
    try {
      return ComplaintsPage.nameFor(context.read<UsersCubit>().currentUserModel?.name);
    } on ProviderNotFoundException {
      return '';
    }
  }

  @override
  void dispose() {
    _cooling?.cancel();
    _scroll.dispose();
    for (final TextEditingController c in <TextEditingController>[
      _name, _phone, _email, _nationalId, _subject, _details,
      _againstPhone, _reference, _caseNumber, _trackPhone, _message,
    ]) {
      c.dispose();
    }
    super.dispose();
  }

  // ------------------------------------------------------------------ filing

  /// The client's copy of the server's rules. Returns Arabic, or null.
  ///
  /// Duplicated from `backend/functions/complaints.js` deliberately: the server's copy
  /// decides, and this one exists so a refusal appears while the user still has
  /// the field in front of them rather than after a round trip.
  String? _localProblem() {
    if (_name.text.trim().length < 2) return 'برجاء إدخال الاسم كاملًا';
    if (_phone.text.trim().length < 8) return 'رقم الجوال غير صحيح';
    final String email = _email.text.trim();
    if (email.isNotEmpty &&
        !RegExp(r'^[^@\s]+@[^@\s.]+\.[^@\s]+$').hasMatch(email)) {
      return 'البريد الإلكتروني غير صحيح';
    }
    final String id = _nationalId.text.trim();
    if (id.isNotEmpty && !RegExp(r'^[12]\d{9}$').hasMatch(id)) {
      return 'رقم الهوية غير صحيح — عشرة أرقام تبدأ بـ 1 أو 2';
    }
    // The type is not chosen for the person: with none tapped the form says so under the picker ([_submit]).
    if (_category == null) return _pickCategory;
    if (_subject.text.trim().length < 5) return 'برجاء كتابة موضوع الشكوى';
    if (_details.text.trim().length < ComplaintLimits.minDetails) {
      return 'برجاء شرح الشكوى في ${ComplaintLimits.minDetails} حرفًا على '
          'الأقل حتى نتمكن من دراستها';
    }
    return null;
  }

  /// «برجاء اختيار نوع الشكوى»: the register's own sentence for a type it was not given.
  static final String _pickCategory = const ComplaintApiResult(false, errorCode: 'invalid_category').message;

  Future<void> _submit() async {
    final String? problem = _localProblem();
    final ComplaintCategory? category = _category;
    if (problem != null || category == null) {
      // The missing type is said under the picker, where it is chosen, and the page goes back to it; every other
      // refusal stands above the button as before.
      final bool noType = category == null && problem == _pickCategory;
      // The keyboard goes down: the person was typing, and what the refusal says stands where the keyboard would cover it.
      FocusManager.instance.primaryFocus?.unfocus();
      setState(() {
        _categoryMissing = noType;
        _error = noType ? null : problem;
      });
      // After the frame that draws the sentence, so it can be found and measured.
      WidgetsBinding.instance.addPostFrameCallback((_) => noType ? _showPicker() : _bringIntoView(_errorKey));
      return;
    }

    setState(() {
      _categoryMissing = false;
      _sending = true;
      _error = null;
    });

    final String phone = _phone.text.trim();
    final ComplaintApiResult result = await _api.submit(
      name: _name.text.trim(),
      phone: phone,
      email: _email.text.trim(),
      nationalId: _nationalId.text.trim(),
      category: category,
      subject: _subject.text.trim(),
      details: _details.text.trim(),
      againstPhone: _againstPhone.text.trim(),
      reference: _reference.text.trim(),
    );

    if (!mounted) return;
    setState(() {
      _sending = false;
      if (result.success) {
        _receiptLeft = ComplaintLimits.maxEvidenceFiles;
        _receipt = _Receipt(
          caseNumber: result.caseNumber ?? '',
          phone: phone,
          createdAt: result.createdAt ?? '',
          dueAt: result.dueAt ?? '',
        );
      } else {
        _error = result.message;
      }
    });

    if (result.success && mounted) showDoneToast('تم قيد شكواك', context);
  }

  // ---------------------------------------------------------------- tracking

  Future<void> _look() async {
    if (_caseNumber.text.trim().isEmpty || _trackPhone.text.trim().length < 8) {
      setState(() => _trackError =
          'برجاء إدخال رقم القيد ورقم الجوال الذي قدمت به الشكوى');
      return;
    }

    _writes++;
    // The lookup is the read: one that was owed to the gap has nothing left to add.
    _owed = false;
    _cool();
    setState(() {
      _looking = true;
      _trackError = null;
      _found = null;
      _actionDone = null;
    });

    final String phone = _trackPhone.text.trim();
    final ComplaintApiResult result = await _api.track(
      caseNumber: _caseNumber.text.trim(),
      phone: phone,
    );

    if (!mounted) return;
    setState(() {
      _looking = false;
      if (result.success) {
        _found = result.complaint;
        _foundPhone = phone;
        // Opened by default when we are the ones waiting: the case is blocked
        // on this box, and making them find it first is how a request for
        // clarification turns into a stalled complaint.
        _openAction = _found?.status == ComplaintStatus.awaitingComplainant
            ? _CaseAction.respond
            : null;
      } else {
        _trackError = result.message;
      }
    });
  }

  Future<void> _runAction() async {
    final _CaseAction? action = _openAction;
    final TrackedComplaint? c = _found;
    if (action == null || c == null) return;

    final String text = _message.text.trim();
    if (action != _CaseAction.withdraw && text.length < 10) {
      setState(() => _trackError = 'برجاء كتابة جملة واحدة على الأقل');
      return;
    }

    _writes++;
    setState(() {
      _acting = true;
      _trackError = null;
    });

    final String phone = _foundPhone;
    final bool wasPaused = c.status == ComplaintStatus.awaitingComplainant;
    final ComplaintApiResult result;
    switch (action) {
      case _CaseAction.respond:
        result = await _api.respond(
            caseNumber: c.caseNumber, phone: phone, message: text);
        break;
      case _CaseAction.appeal:
        result = await _api.appeal(
            caseNumber: c.caseNumber, phone: phone, reason: text);
        break;
      case _CaseAction.withdraw:
        result = await _api.withdraw(
            caseNumber: c.caseNumber, phone: phone, reason: text);
        break;
    }

    if (!mounted) return;
    setState(() {
      _acting = false;
      if (result.success) {
        _found = result.complaint;
        // The move's own answer is the case as it now stands: a read owed to the gap has nothing left to add.
        _owed = false;
        _message.clear();
        _openAction = null;
        _actionDone = _doneMessage(action, wasPaused: wasPaused);
      } else {
        _trackError = result.message;
      }
    });
  }

  // ------------------------------------------------------- reading it again

  /// The case on screen, read again QUIETLY (item 47, the complainant's half): a moderator's move, a request for a
  /// clarification, the closing, shows here when a push is heard while the page is shown and when it is shown again, with no
  /// second press of «عرض حالة الشكوى». Nothing is read for a page that holds no case, that is on the filing half, or that is
  /// in the middle of a lookup, an action or an upload.
  ///
  /// It asks under the phone the case was FOUND under ([_foundPhone]), never the field's, so an edited field cannot lose the
  /// case. What the person has typed ([_message], the action opened) is kept; an action the case no longer offers (closed
  /// while they typed) is put away, and its TEXT stays, as when they switch boxes by hand (the three share it): a case that
  /// moved under a long clarification must not erase it. A failure, or a refusal for the meter, says nothing and keeps the page
  /// as it was.
  ///
  /// At most once per [_readGap]: the signals come as fast as pushes do and share the address's meter with the person's own
  /// reply ([_cooling]). One that comes inside the gap is made once, when it ends, and only if the page is shown then. And at most
  /// [ComplaintQuietReads.perDay] a Riyadh day, for the whole app: the gap bounds them by the hour, not by the day.
  @override
  Future<void> readAgain() async {
    final TrackedComplaint? held = _found;
    if (!_tracking || held == null || _looking || _acting || _uploading) return;
    if (_cooling != null) {
      _owed = true;
      return;
    }
    _owed = false;
    // The day's budget of quiet reads ([ComplaintQuietReads]): once it is spent nothing here reads until the next Riyadh day, and only the
    // person's own presses do (the lookup, a move, an upload). Asked after the gap, so a signal that was only owed spends nothing, and counted
    // only when the read is about to be made; a refused one starts no gap, since it asks the register nothing.
    if (!ComplaintQuietReads.spend()) return;
    _cool();
    final int write = _writes;
    final ComplaintApiResult result = await _api.track(caseNumber: held.caseNumber, phone: _foundPhone);
    final TrackedComplaint? fresh = result.complaint;
    if (!mounted || !result.success || fresh == null || write != _writes) return;
    setState(() {
      _found = fresh;
      final _CaseAction? open = _openAction;
      if (open != null && !_offers(fresh, open)) _openAction = null;
      // The case just became ours to answer and nothing is open: opened for them, as a lookup does.
      if (_openAction == null &&
          fresh.status == ComplaintStatus.awaitingComplainant &&
          held.status != ComplaintStatus.awaitingComplainant) {
        _openAction = _CaseAction.respond;
      }
    });
  }

  /// Whether [c] still lets the complainant do [action].
  bool _offers(TrackedComplaint c, _CaseAction action) {
    switch (action) {
      case _CaseAction.respond:
        return c.canRespond;
      case _CaseAction.appeal:
        return c.canAppeal;
      case _CaseAction.withdraw:
        return c.canWithdraw;
    }
  }

  /// A read of the case was just made: the next quiet one waits [_readGap].
  void _cool() {
    _cooling?.cancel();
    _cooling = Timer(_readGap, () {
      _cooling = null;
      // An owed read is made for a page somebody is looking at. One that is covered by another page, or in a background
      // app, stays owed: it is made when the page is shown again (the mixin's own signal), and starts the next gap.
      if (_owed && _lookedAt) readAgainAtOnce();
    });
  }

  /// Whether the page is on screen for a person now: shown (no page above it, not a tab left behind) and the app in front.
  bool get _lookedAt {
    if (!shownNow) return false;
    final AppLifecycleState? app = WidgetsBinding.instance.lifecycleState;
    return app == null || app == AppLifecycleState.resumed || app == AppLifecycleState.inactive;
  }

  /// What to tell the complainant once their action landed.
  ///
  /// A plain switch, not a Dart 3 switch expression: this app's SDK constraint
  /// predates those, and raising it on a shipping build to save four lines is
  /// not a trade worth making.
  ///
  /// The clock resumes only where it had stopped: a reply to a case that was
  /// not waiting on the complainant restarts nothing (rev22, INTAKE O-2).
  String _doneMessage(_CaseAction action, {required bool wasPaused}) {
    switch (action) {
      case _CaseAction.respond:
        return wasPaused
            ? 'وصلنا ردك وسُجل في سجل الشكوى، واستؤنفت مدة المعالجة.'
            : 'وصلنا ردك وسُجل في سجل الشكوى.';
      case _CaseAction.appeal:
        return 'سُجل تظلمك وأُعيد فتح الشكوى للدراسة.';
      case _CaseAction.withdraw:
        return 'سُحبت شكواك وأُغلقت بناءً على طلبك.';
    }
  }

  /// The label above the box each action asks the complainant to fill in.
  String _actionFieldLabel(_CaseAction action) {
    switch (action) {
      case _CaseAction.respond:
        return 'ردك أو الإيضاح المطلوب';
      case _CaseAction.appeal:
        return 'سبب التظلم';
      case _CaseAction.withdraw:
        return 'سبب السحب (اختياري)';
    }
  }

  // ------------------------------------------------------------------ evidence

  /// Attaching a document to a registered case.
  ///
  /// Images only from the app: the picker this project already ships takes
  /// photographs and gallery images, and adding a document picker for the sake
  /// of PDFs would be a new dependency for a file people overwhelmingly send
  /// as a photograph anyway. The website accepts PDFs, and the same case
  /// accepts them from there.
  ///
  /// The page can hold two cases at once — the receipt of the case just filed
  /// and a case looked up by number — so each button passes its own case's
  /// number and the phone that case is reached by, and Q6b's answer goes only
  /// into the case it names (rev22, INTAKE F-3: attach took its phone by which
  /// state was set, and wrote its answer into both).
  ///
  /// [remaining] is the register's own count (`slotsLeft`). A refused upload
  /// answers no case, and one whose PUT died still holds its place, so the
  /// register is asked once more (Q2) and its count drawn again (rev22, INTAKE
  /// F-5; the site's attachInOrder does the same).
  Future<void> _attach(String caseNumber, String phone, int remaining) async {
    if (remaining <= 0) {
      showAlertToast('بلغت الحد الأقصى للمرفقات', context);
      return;
    }

    final XFile? picked = await (widget.pickImage ?? _fromGallery)();
    if (picked == null || !mounted) return;

    _writes++;
    setState(() => _uploading = true);

    // THE CAMERA'S METADATA NEVER GOES. The picker copies the original's EXIF —
    // the GPS coordinates included — into what it hands over, so the bytes are
    // re-encoded without it first, and a file that cannot be is refused rather
    // than sent with a person's home in it (privacy lane, 7 Dec 2026).
    final Uint8List? bytes = await (widget.cleanImage ?? imageWithoutMetadata)(await picked.readAsBytes());
    if (bytes == null) {
      if (!mounted) return;
      setState(() => _uploading = false);
      showAlertToast(const ComplaintApiResult(false, errorCode: 'unsupported_type').message, context);
      return;
    }

    if (bytes.length > ComplaintLimits.maxEvidenceBytes) {
      if (!mounted) return;
      setState(() => _uploading = false);
      showAlertToast('حجم الملف كبير — الحد الأقصى 4 ميجابايت', context);
      return;
    }

    final String? type = ComplaintsPage.imageTypeOf(bytes);
    if (type == null) {
      if (!mounted) return;
      setState(() => _uploading = false);
      showAlertToast(const ComplaintApiResult(false, errorCode: 'unsupported_type').message, context);
      return;
    }

    final ComplaintApiResult result = await _api.attach(
      caseNumber: caseNumber,
      phone: phone,
      evidence: ComplaintEvidence(
        name: ComplaintsPage.evidenceName(picked.name, type),
        contentType: type,
        bytes: bytes,
      ),
    );

    // Q6b answers the case as it now stands, so the attachment appears in its
    // own record — and the receipt counts toward the ceiling — with no second
    // lookup spending the address's meter. A refusal answers no case: only
    // then is the register asked again, once, and a failure of that is silent
    // (the refusal is what the complainant is told).
    TrackedComplaint? now = result.complaint;
    if (!result.success && now == null) {
      final ComplaintApiResult again = await _api.track(caseNumber: caseNumber, phone: phone);
      if (again.success) now = again.complaint;
    }

    if (!mounted) return;
    setState(() {
      _uploading = false;
      if (result.errorCode == 'evidence_closed') _takesNoEvidence.add(caseNumber);
      // Into the case it names only: the receipt and a tracked case may both
      // be on the page.
      if (now == null) return;
      if (_found?.caseNumber == now.caseNumber) {
        _found = now;
        _owed = false; // the upload's answer is the case as it now stands, as a move's is
      }
      if (_receipt?.caseNumber == now.caseNumber) _receiptLeft = now.evidenceLeft;
    });

    if (!result.success) {
      showAlertToast(result.message, context);
      return;
    }
    showDoneToast('تم إرفاق المستند وتسجيله في سجل الشكوى', context);
  }

  static Future<XFile?> _fromGallery() => ImagePicker().pickImage(
        source: ImageSource.gallery,
        // Bounded at the source: a photographed contract stays legible far below
        // a modern phone's full resolution, and this keeps the document inside
        // the register's four-megabyte ceiling without a second compress.
        maxWidth: 2000,
        imageQuality: 85,
      );

  // --------------------------------------------------------------------- ui

  /// Back to the type picker, where its sentence stands: the SENTENCE is brought into view, a little below the top, with the cards
  /// above it as far as the room allows (with the keyboard up the room is half of a phone, and the picker is taller than that:
  /// aligned by its top, the sentence at its foot was under the keyboard).
  void _showPicker() => _bringIntoView(_categorySentenceKey, alignment: 0.7);

  /// Brings the sentence under [key] into view, at [alignment] of the room the person has (0.5: the middle). The form is one long
  /// lazy list: when what is wanted is far above the button it is not built, so the page goes to the top first and then to it.
  /// Always moved, even when it is already on screen: a lazy list moves its content a little when the sentence is inserted (the
  /// name's, above the button, was left under the bar), and a page that decides by where the sentence is would have to measure
  /// that after the move.
  void _bringIntoView(GlobalKey key, {double alignment = 0.5}) {
    if (!mounted) return;
    void toIt() {
      final BuildContext? at = key.currentContext;
      if (at != null && at.mounted) Scrollable.ensureVisible(at, duration: const Duration(milliseconds: 250), alignment: alignment);
    }

    if (key.currentContext != null) {
      toIt();
    } else if (_scroll.hasClients) {
      _scroll.animateTo(0, duration: const Duration(milliseconds: 250), curve: Curves.easeOut).then((_) {
        if (mounted) toIt();
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        backgroundColor: AppTheme.surface,
        appBar: AppTheme.appBar(context, 'الشكاوى'),
        body: SafeArea(
          top: false,
          child: ListView(
            controller: _scroll,
            padding: EdgeInsets.fromLTRB(16.w, 16.h, 16.w, 28.h),
            children: <Widget>[
              _modeSwitch(),
              SizedBox(height: 18.h),
              if (_tracking) ..._trackingSection() else ..._filingSection(),
            ],
          ),
        ),
      ),
    );
  }

  Widget _modeSwitch() {
    return Row(
      children: <Widget>[
        Expanded(child: _modeTab('تقديم شكوى', !_tracking, () {
          setState(() => _tracking = false);
        })),
        SizedBox(width: 8.w),
        Expanded(child: _modeTab('متابعة شكوى', _tracking, () {
          setState(() => _tracking = true);
        })),
      ],
    );
  }

  Widget _modeTab(String label, bool active, VoidCallback onTap) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        height: 44.h,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: active ? AppTheme.accent : AppTheme.tint,
          borderRadius: BorderRadius.circular(12.r),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 13.r,
            fontWeight: FontWeight.bold,
            color: active ? Colors.white : AppTheme.textSecondary,
          ),
        ),
      ),
    );
  }

  // ------------------------------------------------------------------ filing

  List<Widget> _filingSection() {
    final _Receipt? receipt = _receipt;
    if (receipt != null) return _receiptSection(receipt);

    return <Widget>[
      Text(
        'تُقيَّد كل شكوى في سجل الشكاوى بمجرد إرسالها، ويصدر لها رقم قيد '
        'وتاريخ قيد يظهران لك مباشرة. لا يلزم أن يكون لديك حساب.',
        textAlign: TextAlign.right,
        style: AppTheme.caption.copyWith(height: 1.7),
      ),
      SizedBox(height: 18.h),

      _sectionTitle('بيانات مقدم الشكوى'),
      SizedBox(height: 10.h),
      _field(
        label: 'الاسم',
        controller: _name,
        maxLength: ComplaintLimits.name,
        required: true,
      ),
      _field(
        label: 'رقم الجوال',
        controller: _phone,
        maxLength: ComplaintLimits.phone,
        required: true,
        digitsOnly: true,
        hint: '05XXXXXXXX',
        help: 'نرد عليك على هذا الرقم، وبه تتابع شكواك لاحقًا.',
      ),
      _field(
        label: 'البريد الإلكتروني (اختياري)',
        controller: _email,
        maxLength: ComplaintLimits.email,
        keyboardType: TextInputType.emailAddress,
      ),
      _field(
        label: 'رقم الهوية أو الإقامة (اختياري)',
        controller: _nationalId,
        maxLength: ComplaintLimits.nationalId,
        digitsOnly: true,
        help: 'يساعد على إحالة الشكوى للجهة المختصة عند الحاجة.',
      ),

      SizedBox(height: 8.h),
      _sectionTitle('موضوع الشكوى'),
      SizedBox(height: 10.h),
      _categoryPicker(),
      SizedBox(height: 14.h),
      _field(
        label: 'الموضوع',
        controller: _subject,
        maxLength: ComplaintLimits.subject,
        required: true,
        hint: 'جملة واحدة تلخص الشكوى',
      ),
      _field(
        label: 'تفاصيل الشكوى',
        controller: _details,
        maxLength: ComplaintLimits.details,
        required: true,
        lines: 6,
        hint: 'اشرح ما حدث، ومتى حدث، وما الذي تطلبه.',
        help: 'لا تكتب أرقام بطاقات بنكية أو كلمات مرور.',
      ),

      SizedBox(height: 8.h),
      _sectionTitle('الجهة المشتكى عليها (اختياري)'),
      SizedBox(height: 10.h),
      _field(
        label: 'جوال المعلن أو المقاول',
        controller: _againstPhone,
        maxLength: ComplaintLimits.phone,
        digitsOnly: true,
      ),
      _field(
        label: 'رقم ترخيص الإعلان أو رابطه',
        controller: _reference,
        maxLength: ComplaintLimits.reference,
        fold: true,
      ),

      if (_error != null) ...<Widget>[
        SizedBox(height: 4.h),
        Text(
          _error!,
          key: _errorKey,
          textAlign: TextAlign.right,
          style: TextStyle(fontSize: 12.r, color: Colors.red.shade700),
        ),
        SizedBox(height: 8.h),
      ],

      SizedBox(height: 8.h),
      _primaryButton(
        label: 'إرسال الشكوى وقيدها',
        busy: _sending,
        onPressed: _submit,
      ),
      SizedBox(height: 8.h),
      Text(
        'يصدر رقم القيد فور الإرسال، ويمكنك إرفاق المستندات بعده.',
        textAlign: TextAlign.right,
        style: AppTheme.caption.copyWith(fontSize: 11.r),
      ),

      SizedBox(height: 26.h),
      _procedureSection(),
      SizedBox(height: 14.h),
      _policyLink(),
      SizedBox(height: 14.h),
      _escalationNote(),
    ];
  }

  /// The registration number and the registration date, on screen, the moment
  /// the complaint is registered. This block is REGA's points 4 and 5.
  List<Widget> _receiptSection(_Receipt r) {
    return <Widget>[
      Container(
        padding: EdgeInsets.all(16.r),
        decoration: BoxDecoration(
          color: AppTheme.tint,
          borderRadius: BorderRadius.circular(14.r),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            Row(
              children: <Widget>[
                Icon(Icons.check_circle, size: 22.r, color: AppTheme.accent),
                SizedBox(width: 8.w),
                Text(
                  'تم قيد شكواك',
                  style: AppTheme.body.copyWith(
                      fontWeight: FontWeight.bold, fontSize: 16.r),
                ),
              ],
            ),
            SizedBox(height: 10.h),
            Text(
              'قُيدت شكواك في سجل الشكاوى. احتفظ برقم القيد التالي — به تتابع '
              'شكواك وترد على ما يُطلب منك وتتظلم من النتيجة إن لزم. انسخه أو '
              'احفظ صورة لهذه الشاشة، فلا نرسله في رسالة.',
              textAlign: TextAlign.right,
              style: AppTheme.caption.copyWith(height: 1.7),
            ),
            SizedBox(height: 14.h),
            _receiptRow('رقم قيد الشكوى', r.caseNumber, emphasis: true),
            SizedBox(height: 8.h),
            _receiptRow('تاريخ القيد', riyadhMinute(r.createdAt)),
            SizedBox(height: 8.h),
            _receiptRow('الموعد الملتزم به للإغلاق', riyadhDay(r.dueAt)),
          ],
        ),
      ),
      SizedBox(height: 16.h),

      _sectionTitle('إرفاق مستندات (اختياري)'),
      SizedBox(height: 6.h),
      Text(
        'صورة الإعلان، عقد، إيصال، أو أي مستند يؤيد شكواك. لا يطّلع عليها أحد '
        'غير فريق الامتثال.',
        textAlign: TextAlign.right,
        style: AppTheme.caption.copyWith(height: 1.7),
      ),
      SizedBox(height: 10.h),
      _attachButton(r.caseNumber, r.phone, _receiptLeft),

      SizedBox(height: 18.h),
      _primaryButton(
        label: 'متابعة الشكوى',
        busy: false,
        onPressed: () {
          // Straight into the lookup with the case already filled in: the
          // number is on screen, and asking someone to copy it by hand into the
          // next tab is the kind of friction that makes a register feel like
          // paperwork.
          setState(() {
            _caseNumber.text = r.caseNumber;
            _trackPhone.text = r.phone;
            _tracking = true;
          });
          _look();
        },
      ),
      SizedBox(height: 10.h),
      SizedBox(
        height: 44.h,
        child: OutlinedButton(
          style: OutlinedButton.styleFrom(
            side: BorderSide(color: AppTheme.accent),
            shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12.r)),
          ),
          onPressed: () {
            // A fresh form, but the identity stays: someone filing a second
            // complaint is the same person, and retyping their own name and
            // number is friction with no purpose.
            setState(() {
              _receipt = null;
              // A new complaint is a new choice of type; the person stays.
              _category = null;
              _categoryMissing = false;
              _subject.clear();
              _details.clear();
              _againstPhone.clear();
              _reference.clear();
              _error = null;
            });
          },
          child: Text('تقديم شكوى أخرى',
              style: TextStyle(fontSize: 13.r, color: AppTheme.accent)),
        ),
      ),
    ];
  }

  Widget _receiptRow(String label, String value, {bool emphasis = false}) {
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 12.r, vertical: 10.r),
      decoration: BoxDecoration(
        color: AppTheme.surface,
        borderRadius: BorderRadius.circular(10.r),
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: <Widget>[
          Expanded(child: Text(label, style: AppTheme.caption)),
          // LTR: a case number and a timestamp are Latin-ordered strings, and
          // under this page's RTL they would otherwise be reordered on screen.
          Directionality(
            textDirection: TextDirection.ltr,
            child: SelectableText(
              value,
              style: TextStyle(
                fontSize: emphasis ? 16.r : 13.r,
                fontWeight: FontWeight.bold,
                color: emphasis ? AppTheme.accent : AppTheme.textPrimary,
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _attachButton(String caseNumber, String phone, int remaining) {
    if (_takesNoEvidence.contains(caseNumber)) {
      return Text(
        const ComplaintApiResult(false, errorCode: 'evidence_closed').message,
        textAlign: TextAlign.right,
        style: AppTheme.caption,
      );
    }
    if (remaining <= 0) {
      return Text(
        'بلغت الحد الأقصى للمرفقات (${ComplaintLimits.maxEvidenceFiles}).',
        textAlign: TextAlign.right,
        style: AppTheme.caption,
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        SizedBox(
          height: 42.h,
          child: OutlinedButton.icon(
            style: OutlinedButton.styleFrom(
              side: BorderSide(color: AppTheme.accent),
              shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(10.r)),
            ),
            onPressed: _uploading ? null : () => _attach(caseNumber, phone, remaining),
            icon: _uploading
                ? SizedBox(
                    width: 15.r,
                    height: 15.r,
                    child: CircularProgressIndicator(
                        strokeWidth: 2, color: AppTheme.accent),
                  )
                : Icon(Icons.attach_file, size: 17.r, color: AppTheme.accent),
            label: Text(
              _uploading ? 'جارٍ الرفع...' : 'إرفاق صورة مستند',
              style: TextStyle(fontSize: 13.r, color: AppTheme.accent),
            ),
          ),
        ),
        SizedBox(height: 6.h),
        Text(
          'صور حتى 4 ميجابايت · $remaining متبقية',
          textAlign: TextAlign.right,
          style: AppTheme.caption.copyWith(fontSize: 10.r),
        ),
      ],
    );
  }

  // ---------------------------------------------------------------- tracking

  List<Widget> _trackingSection() {
    final TrackedComplaint? c = _found;

    return <Widget>[
      Text(
        'أدخل رقم قيد الشكوى ورقم الجوال الذي قدمتها به لعرض حالتها ومدة '
        'معالجتها وسجل الإجراءات المتخذة بشأنها.',
        textAlign: TextAlign.right,
        style: AppTheme.caption.copyWith(height: 1.7),
      ),
      SizedBox(height: 16.h),
      _field(
        label: 'رقم قيد الشكوى',
        controller: _caseNumber,
        maxLength: 40,
        hint: 'MK-2026-000123-K4QM',
        ltr: true,
        fold: true,
      ),
      _field(
        label: 'رقم الجوال',
        controller: _trackPhone,
        maxLength: ComplaintLimits.phone,
        digitsOnly: true,
        hint: '05XXXXXXXX',
        help: 'نفس الرقم الذي قدمت به الشكوى.',
      ),
      if (_trackError != null) ...<Widget>[
        SizedBox(height: 4.h),
        Text(
          _trackError!,
          textAlign: TextAlign.right,
          style: TextStyle(
              fontSize: 12.r, color: Colors.red.shade700, height: 1.6),
        ),
        SizedBox(height: 8.h),
      ],
      SizedBox(height: 8.h),
      _primaryButton(
        label: 'عرض حالة الشكوى',
        busy: _looking,
        onPressed: _look,
      ),
      if (_actionDone != null) ...<Widget>[
        SizedBox(height: 14.h),
        Container(
          padding: EdgeInsets.all(12.r),
          decoration: BoxDecoration(
            color: AppTheme.tint,
            borderRadius: BorderRadius.circular(10.r),
          ),
          child: Text(
            _actionDone!,
            textAlign: TextAlign.right,
            style: AppTheme.caption
                .copyWith(height: 1.7, color: AppTheme.textPrimary),
          ),
        ),
      ],
      if (c != null) ...<Widget>[
        SizedBox(height: 20.h),
        _result(c),
        SizedBox(height: 16.h),
        _caseActions(c),
      ],
      SizedBox(height: 22.h),
      Text(
        'نطلب رقم الجوال مع رقم القيد لأن الشكوى تحتوي على بياناتك الشخصية '
        'وتفاصيل نزاع، ولا يجوز أن يطّلع عليها أحد سواك.',
        textAlign: TextAlign.right,
        style: AppTheme.caption.copyWith(fontSize: 11.r, height: 1.7),
      ),
    ];
  }

  Widget _result(TrackedComplaint c) {
    return Container(
      padding: EdgeInsets.all(14.r),
      decoration: BoxDecoration(
        color: AppTheme.card,
        borderRadius: BorderRadius.circular(14.r),
        border: Border.all(color: AppTheme.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: <Widget>[
              Directionality(
                textDirection: TextDirection.ltr,
                child: SelectableText(
                  c.caseNumber,
                  style: TextStyle(
                    fontSize: 15.r,
                    fontWeight: FontWeight.bold,
                    color: AppTheme.accent,
                  ),
                ),
              ),
              Container(
                padding: EdgeInsets.symmetric(horizontal: 10.r, vertical: 5.r),
                decoration: BoxDecoration(
                  color: AppTheme.tint,
                  borderRadius: BorderRadius.circular(20.r),
                ),
                child: Text(
                  c.status.label,
                  style: TextStyle(
                    fontSize: 11.r,
                    fontWeight: FontWeight.bold,
                    color: AppTheme.accent,
                  ),
                ),
              ),
            ],
          ),
          SizedBox(height: 10.h),
          Text(
            c.status.note,
            textAlign: TextAlign.right,
            style: AppTheme.caption.copyWith(height: 1.7),
          ),
          if (c.overdue) ...<Widget>[
            SizedBox(height: 10.h),
            Container(
              padding: EdgeInsets.all(10.r),
              decoration: BoxDecoration(
                color: Colors.amber.shade50,
                borderRadius: BorderRadius.circular(10.r),
              ),
              child: Text(
                'تجاوزت هذه الشكوى الموعد الملتزم به للإغلاق. نعتذر عن التأخير '
                '— ولك الحق في التصعيد مباشرة إلى الهيئة العامة للعقار على '
                '19911.',
                textAlign: TextAlign.right,
                style: AppTheme.caption
                    .copyWith(height: 1.7, color: Colors.brown.shade800),
              ),
            ),
          ],
          SizedBox(height: 12.h),
          // The four facts المادة الثامنة/٨ names.
          _kv('تاريخ القيد', riyadhMinute(c.createdAt)),
          _kv(
            'مدة المعالجة',
            c.paused
                ? '${c.processingLabel} (متوقفة بانتظار ردك)'
                : (c.processingLabel.isEmpty ? '—' : c.processingLabel),
          ),
          _kv(
            c.closedAt.isEmpty ? 'الموعد الملتزم به' : 'تاريخ الإغلاق',
            c.closedAt.isEmpty ? riyadhDay(c.dueAt) : riyadhMinute(c.closedAt),
          ),
          _kv('نوع الشكوى', c.category.shortLabel),
          if (c.appealCount > 0) _kv('عدد التظلمات', '${c.appealCount}'),
          SizedBox(height: 10.h),
          Text(
            c.subject,
            textAlign: TextAlign.right,
            style: AppTheme.body.copyWith(fontWeight: FontWeight.bold),
          ),
          if (c.details.isNotEmpty) ...<Widget>[
            SizedBox(height: 6.h),
            Text(
              c.details,
              textAlign: TextAlign.right,
              style: AppTheme.caption.copyWith(height: 1.7),
            ),
          ],
          // The note on record answers the move that wrote it, so its box says which: a closure's RESULT, or what a request for a
          // clarification ASKS. Once the case moves on (appealed, withdrawn, or taken up again) that note is history: the log below keeps
          // it with its stage, and a box above the log still calling it «نتيجة المعالجة» showed an answer the case no longer has
          // (e2e E2/L29, 12 Dec 2026).
          if (c.resolutionNote.isNotEmpty && complaintNoteTitle(c.status) != null) ...<Widget>[
            SizedBox(height: 12.h),
            Container(
              padding: EdgeInsets.all(12.r),
              decoration: BoxDecoration(
                color: AppTheme.tint,
                borderRadius: BorderRadius.circular(10.r),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: <Widget>[
                  Text(
                    complaintNoteTitle(c.status)!,
                    textAlign: TextAlign.right,
                    style: TextStyle(
                      fontSize: 12.r,
                      fontWeight: FontWeight.bold,
                      color: AppTheme.accent,
                    ),
                  ),
                  if (c.lastAction != ComplaintAction.none && complaintNoteTitle(c.status) == kComplaintNoteResult) ...<Widget>[
                    SizedBox(height: 4.h),
                    Text(
                      'الإجراء المتخذ: ${c.lastAction.label}',
                      textAlign: TextAlign.right,
                      style: AppTheme.caption.copyWith(
                        fontWeight: FontWeight.bold,
                        color: AppTheme.textPrimary,
                      ),
                    ),
                  ],
                  SizedBox(height: 4.h),
                  Text(
                    c.resolutionNote,
                    textAlign: TextAlign.right,
                    style: AppTheme.caption.copyWith(height: 1.7),
                  ),
                ],
              ),
            ),
          ],
          if (c.evidence.isNotEmpty) ...<Widget>[
            SizedBox(height: 12.h),
            Text(
              'المستندات المرفقة',
              textAlign: TextAlign.right,
              style: AppTheme.body.copyWith(fontWeight: FontWeight.bold),
            ),
            SizedBox(height: 6.h),
            for (final ComplaintAttachment a in c.evidence)
              Padding(
                padding: EdgeInsets.only(bottom: 4.h),
                child: Row(
                  children: <Widget>[
                    Icon(Icons.description_outlined,
                        size: 14.r, color: AppTheme.accent),
                    SizedBox(width: 6.w),
                    Expanded(
                      child: Text(a.name,
                          textAlign: TextAlign.right, style: AppTheme.caption),
                    ),
                    Text(riyadhMinute(a.at),
                        style: AppTheme.caption.copyWith(fontSize: 10.r)),
                  ],
                ),
              ),
          ],
          // الإجراءات التي تمت بشأنها — server-written on every stage and
          // refused to every client by `firestore.rules`, which is what makes
          // it worth showing: it is the record, not a summary of one.
          if (c.timeline.isNotEmpty) ...<Widget>[
            SizedBox(height: 14.h),
            Divider(color: AppTheme.divider, height: 1),
            SizedBox(height: 12.h),
            Text(
              'سجل الإجراءات',
              textAlign: TextAlign.right,
              style: AppTheme.body.copyWith(fontWeight: FontWeight.bold),
            ),
            SizedBox(height: 10.h),
            for (final ComplaintStage stage in c.timeline)
              Padding(
                padding: EdgeInsets.only(bottom: 10.h),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Container(
                      margin: EdgeInsets.only(top: 5.h),
                      width: 8.r,
                      height: 8.r,
                      decoration: BoxDecoration(
                        color: stage.isMine
                            ? AppTheme.textFaint
                            : AppTheme.accent,
                        shape: BoxShape.circle,
                      ),
                    ),
                    SizedBox(width: 8.w),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: <Widget>[
                          Text(
                            stage.headline,
                            textAlign: TextAlign.right,
                            style: AppTheme.body
                                .copyWith(fontWeight: FontWeight.bold),
                          ),
                          Text(
                            stage.isMine
                                ? '${riyadhMinute(stage.at)} · منك'
                                : riyadhMinute(stage.at),
                            textAlign: TextAlign.right,
                            style: AppTheme.caption.copyWith(fontSize: 11.r),
                          ),
                          if (stage.note.isNotEmpty)
                            Text(
                              stage.note,
                              textAlign: TextAlign.right,
                              style: AppTheme.caption.copyWith(height: 1.6),
                            ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
          ],
        ],
      ),
    );
  }

  /// What the complainant can do about their own case.
  ///
  /// Each exists because the published procedure promises it. Stage 2 says we
  /// may ask for a clarification — so there has to be a reply channel, or the
  /// promise is decorative. Stage 5 grants a تظلم within fifteen days — so it
  /// has to be reachable without telephoning. And withdrawal exists because
  /// someone who settled privately should not have to leave a grievance
  /// standing against a named person, in a register where deleting the row is
  /// not an option.
  Widget _caseActions(TrackedComplaint c) {
    final bool any = c.canRespond || c.canAppeal || c.canWithdraw;
    if (!any) {
      // A withdrawn case was never open to a تظلم, so no deadline ran out on
      // it (rev22, INTAKE O-2).
      final Widget closed = Text(
        c.status == ComplaintStatus.withdrawn
            ? 'سُحبت هذه الشكوى بطلبك وأُغلقت. يمكنك تقديم شكوى جديدة، أو '
                'التقدم مباشرة إلى الهيئة العامة للعقار على الرقم الموحد 19911.'
            : 'هذه الشكوى مغلقة وانتهت مهلة التظلم عليها. يمكنك تقديم شكوى جديدة، أو '
                'التقدم مباشرة إلى الهيئة العامة للعقار على الرقم الموحد 19911.',
        textAlign: TextAlign.right,
        style: AppTheme.caption.copyWith(height: 1.7),
      );
      // A case the evidence door refused while the page drew its uploader keeps
      // the door's sentence where the uploader stood (main2's parity note).
      if (!_takesNoEvidence.contains(c.caseNumber)) return closed;
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[closed, ..._documents(c)],
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        _sectionTitle('إجراءاتك على الشكوى'),
        SizedBox(height: 10.h),
        Wrap(
          spacing: 8.w,
          runSpacing: 8.h,
          children: <Widget>[
            if (c.canRespond)
              _actionChip(
                c.status == ComplaintStatus.awaitingComplainant
                    ? 'الرد على طلب الإيضاح'
                    : 'إضافة إيضاح',
                _CaseAction.respond,
              ),
            if (c.canAppeal) _actionChip('تقديم تظلم', _CaseAction.appeal),
            if (c.canWithdraw) _actionChip('سحب الشكوى', _CaseAction.withdraw),
          ],
        ),
        if (_openAction != null) ...<Widget>[
          SizedBox(height: 12.h),
          _field(
            label: _actionFieldLabel(_openAction!),
            controller: _message,
            maxLength: ComplaintLimits.message,
            lines: 4,
          ),
          if (_openAction == _CaseAction.withdraw)
            Text(
              'يُثبت السحب في سجل الشكوى ولا تُحذف الشكوى — هذا سجل رسمي. '
              'يمكنك تقديم شكوى جديدة في أي وقت.',
              textAlign: TextAlign.right,
              style: AppTheme.caption.copyWith(fontSize: 10.r, height: 1.6),
            ),
          if (_openAction == _CaseAction.appeal)
            Text(
              'يُعاد فتح الشكوى على نفس رقم القيد وتُدرس خلال 5 أيام عمل. '
              'مهلة التظلم $appealWindowDays يومًا من تاريخ الإغلاق.',
              textAlign: TextAlign.right,
              style: AppTheme.caption.copyWith(fontSize: 10.r, height: 1.6),
            ),
          SizedBox(height: 10.h),
          _primaryButton(label: 'إرسال', busy: _acting, onPressed: _runAction),
        ],
        if (c.canRespond || c.canWithdraw) ..._documents(c),
      ],
    );
  }

  /// The tracked case's documents: its uploader, or the door's sentence where
  /// the door refused it ([_attachButton]).
  List<Widget> _documents(TrackedComplaint c) => <Widget>[
        SizedBox(height: 16.h),
        _sectionTitle('إرفاق مستندات'),
        SizedBox(height: 8.h),
        _attachButton(c.caseNumber, _foundPhone, c.evidenceLeft),
      ];

  Widget _actionChip(String label, _CaseAction action) {
    final bool active = _openAction == action;
    return GestureDetector(
      onTap: () => setState(() {
        _openAction = active ? null : action;
        _trackError = null;
      }),
      child: Container(
        padding: EdgeInsets.symmetric(horizontal: 14.r, vertical: 9.r),
        decoration: BoxDecoration(
          color: active ? AppTheme.accent : AppTheme.tint,
          borderRadius: BorderRadius.circular(10.r),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 12.r,
            fontWeight: FontWeight.bold,
            color: active ? Colors.white : AppTheme.textSecondary,
          ),
        ),
      ),
    );
  }

  // -------------------------------------------------------------- procedure

  /// The published procedure — REGA's sixth refusal point.
  ///
  /// On the screen where complaints are filed rather than buried in the terms,
  /// because a complaints form that does not say what happens next tells you
  /// how to complain without telling you whether it is worth your time.
  Widget _procedureSection() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        _sectionTitle('إجراءات معالجة الشكاوى'),
        SizedBox(height: 6.h),
        Text(
          'هذه هي المراحل التي تمر بها كل شكوى، والمدة الملتزم بها في كل '
          'مرحلة. يُسجَّل الإجراء المتخذ في كل مرحلة بتاريخه في سجل الشكوى.',
          textAlign: TextAlign.right,
          style: AppTheme.caption.copyWith(height: 1.7),
        ),
        SizedBox(height: 12.h),
        for (final ComplaintProcedureStep step in complaintProcedure)
          Container(
            margin: EdgeInsets.only(bottom: 10.h),
            padding: EdgeInsets.all(12.r),
            decoration: BoxDecoration(
              color: AppTheme.card,
              borderRadius: BorderRadius.circular(12.r),
              border: Border.all(color: AppTheme.border),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: <Widget>[
                    Expanded(
                      child: Text(
                        step.title,
                        textAlign: TextAlign.right,
                        style: AppTheme.body
                            .copyWith(fontWeight: FontWeight.bold),
                      ),
                    ),
                    SizedBox(width: 8.w),
                    Container(
                      padding:
                          EdgeInsets.symmetric(horizontal: 8.r, vertical: 4.r),
                      decoration: BoxDecoration(
                        color: AppTheme.tint,
                        borderRadius: BorderRadius.circular(20.r),
                      ),
                      child: Text(
                        step.time,
                        style: TextStyle(
                          fontSize: 10.r,
                          fontWeight: FontWeight.bold,
                          color: AppTheme.accent,
                        ),
                      ),
                    ),
                  ],
                ),
                SizedBox(height: 6.h),
                Text(
                  step.body,
                  textAlign: TextAlign.right,
                  style: AppTheme.caption.copyWith(height: 1.7),
                ),
              ],
            ),
          ),
      ],
    );
  }

  Widget _policyLink() {
    return SizedBox(
      height: 44.h,
      child: OutlinedButton.icon(
        style: OutlinedButton.styleFrom(
          side: BorderSide(color: AppTheme.accent),
          shape:
              RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
        ),
        onPressed: () => Navigator.of(context).push(
          MaterialPageRoute<void>(
              builder: (_) => const ComplaintsPolicyPage()),
        ),
        icon: Icon(Icons.article_outlined, size: 17.r, color: AppTheme.accent),
        label: Text('سياسة معالجة الشكاوى',
            style: TextStyle(fontSize: 13.r, color: AppTheme.accent)),
      ),
    );
  }

  /// The route past us.
  ///
  /// A complaints process with no escalation ends wherever we decide it ends,
  /// so the authority this platform is licensed by is named here with its
  /// channels — and filing with us is stated not to be a precondition.
  Widget _escalationNote() {
    return Container(
      padding: EdgeInsets.all(12.r),
      decoration: BoxDecoration(
        color: AppTheme.tint,
        borderRadius: BorderRadius.circular(12.r),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Row(
            children: <Widget>[
              Icon(Icons.account_balance_outlined,
                  size: 16.r, color: AppTheme.accent),
              SizedBox(width: 8.w),
              Text('التصعيد للجهة المختصة',
                  style: AppTheme.body.copyWith(fontWeight: FontWeight.bold)),
            ],
          ),
          SizedBox(height: 6.h),
          Text(
            'لك في كل وقت الحق في التقدم بشكواك مباشرة إلى الهيئة العامة '
            'للعقار على الرقم الموحد 19911 أو عبر موقع الهيئة. تقديم الشكوى '
            'للمنصة لا يسقط هذا الحق ولا يشترط استنفاده.',
            textAlign: TextAlign.right,
            style: AppTheme.caption.copyWith(height: 1.7),
          ),
          SizedBox(height: 10.h),
          Row(
            children: <Widget>[
              Expanded(
                child: OutlinedButton(
                  style: OutlinedButton.styleFrom(
                    side: BorderSide(color: AppTheme.accent),
                    shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(10.r)),
                  ),
                  onPressed: () => _open(Uri.parse('tel:19911')),
                  child: Text('19911',
                      style: TextStyle(fontSize: 12.r, color: AppTheme.accent)),
                ),
              ),
              SizedBox(width: 8.w),
              Expanded(
                child: OutlinedButton(
                  style: OutlinedButton.styleFrom(
                    side: BorderSide(color: AppTheme.accent),
                    shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(10.r)),
                  ),
                  onPressed: () => _open(Uri.parse('https://rega.gov.sa')),
                  child: Text('rega.gov.sa',
                      style: TextStyle(fontSize: 12.r, color: AppTheme.accent)),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Future<void> _open(Uri uri) async {
    try {
      final bool opened =
          await launchUrl(uri, mode: LaunchMode.externalApplication);
      if (!opened && mounted) showAlertToast('تعذر فتح الرابط', context);
    } catch (_) {
      if (mounted) showAlertToast('تعذر فتح الرابط', context);
    }
  }

  // ------------------------------------------------------------- form parts

  Widget _sectionTitle(String text) => Text(
        text,
        textAlign: TextAlign.right,
        style: AppTheme.body.copyWith(
          fontWeight: FontWeight.bold,
          fontSize: 15.r,
        ),
      );

  Widget _kv(String label, String value) {
    return Padding(
      padding: EdgeInsets.only(bottom: 4.h),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Text(label, style: AppTheme.caption),
          SizedBox(width: 10.w),
          Expanded(
            child: Text(
              value,
              textAlign: TextAlign.left,
              style: AppTheme.caption.copyWith(
                color: AppTheme.textPrimary,
                fontWeight: FontWeight.bold,
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _categoryPicker() {
    return Column(
      key: _pickerKey,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        Text(
          'نوع الشكوى *',
          textAlign: TextAlign.right,
          style: AppTheme.body.copyWith(fontWeight: FontWeight.bold),
        ),
        SizedBox(height: 8.h),
        for (final ComplaintCategory option in ComplaintCategory.values) _categoryCard(option),
        if (_categoryMissing)
          Padding(
            key: const ValueKey<String>('complaint-category-missing'),
            padding: EdgeInsets.only(bottom: 4.h),
            child: Text(
              _pickCategory,
              key: _categorySentenceKey,
              textAlign: TextAlign.right,
              style: TextStyle(fontSize: 12.r, color: Colors.red.shade700),
            ),
          ),
      ],
    );
  }

  /// One type. The chosen one is told by its fill, its outline AND a check mark, never by colour alone, and its space
  /// below is part of what answers a tap: a thumb that lands between two cards chooses the one above it, not nothing.
  Widget _categoryCard(ComplaintCategory option) {
    final bool chosen = option == _category;
    return Semantics(
      button: true,
      selected: chosen,
      child: GestureDetector(
        key: ValueKey<String>('complaint-category-${option.key}'),
        behavior: HitTestBehavior.opaque,
        onTap: () => setState(() {
          _category = option;
          _categoryMissing = false;
          _error = null;
        }),
        child: Padding(
          padding: EdgeInsets.only(bottom: 8.h),
          child: Container(
            padding: EdgeInsets.all(12.r),
            decoration: BoxDecoration(
              color: chosen ? AppTheme.accent : AppTheme.tint,
              borderRadius: BorderRadius.circular(10.r),
              // Always there, so choosing moves nothing.
              border: Border.all(color: chosen ? AppTheme.textPrimary : Colors.transparent, width: 2),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                Row(
                  children: <Widget>[
                    Expanded(
                      child: Text(
                        option.label,
                        textAlign: TextAlign.right,
                        style: TextStyle(
                          fontSize: 12.r,
                          fontWeight: FontWeight.bold,
                          color: chosen ? Colors.white : AppTheme.textPrimary,
                        ),
                      ),
                    ),
                    if (chosen) ...<Widget>[
                      SizedBox(width: 8.w),
                      Icon(Icons.check_circle, key: const ValueKey<String>('complaint-category-check'), size: 18.r, color: Colors.white),
                    ],
                  ],
                ),
                SizedBox(height: 3.h),
                // The hint is what turns the picker into a decision. Without
                // it "أخرى" absorbs everything and the register cannot be
                // counted by category.
                Text(
                  option.hint,
                  textAlign: TextAlign.right,
                  style: TextStyle(
                    fontSize: 10.r,
                    height: 1.5,
                    color: chosen ? Colors.white70 : AppTheme.textSecondary,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _field({
    required String label,
    required TextEditingController controller,
    required int maxLength,
    bool required = false,
    bool digitsOnly = false,
    bool ltr = false,
    bool fold = false,
    int lines = 1,
    String? hint,
    String? help,
    TextInputType? keyboardType,
  }) {
    return Padding(
      padding: EdgeInsets.only(bottom: 14.h),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Text(
            required ? '$label *' : label,
            textAlign: TextAlign.right,
            style: AppTheme.body.copyWith(fontWeight: FontWeight.bold),
          ),
          SizedBox(height: 6.h),
          TextField(
            controller: controller,
            maxLines: lines,
            maxLength: maxLength,
            keyboardType: keyboardType ??
                (digitsOnly
                    ? TextInputType.phone
                    : lines > 1
                        ? TextInputType.multiline
                        : TextInputType.text),
            // Digits only where the server wants digits. Arabic-Indic and
            // Persian digits are folded to 0-9 FIRST, as every number box in
            // the app does (`digitsOnly` is ASCII-only and would delete them).
            // The boxes that hold letters AND digits (the case number, the
            // licence number or link) pass `fold`: they take the fold and
            // nothing else, so what is typed in Arabic digits reaches the
            // server as 0-9 whether or not the box is left-to-right.
            inputFormatters: digitsOnly
                ? <TextInputFormatter>[const LatinDigitsFormatter(), FilteringTextInputFormatter.digitsOnly]
                : fold
                    ? <TextInputFormatter>[const LatinDigitsFormatter()]
                    : null,
            textDirection:
                ltr || digitsOnly ? TextDirection.ltr : TextDirection.rtl,
            textAlign: TextAlign.right,
            style: AppTheme.body,
            onChanged: (_) {
              if (_error != null) setState(() => _error = null);
              if (_trackError != null) setState(() => _trackError = null);
            },
            decoration: InputDecoration(
              counterText: '',
              hintText: hint,
              hintStyle: AppTheme.caption,
              border: OutlineInputBorder(
                borderRadius: BorderRadius.circular(10.r),
              ),
            ),
          ),
          if (help != null) ...<Widget>[
            SizedBox(height: 4.h),
            Text(
              help,
              textAlign: TextAlign.right,
              style: AppTheme.caption.copyWith(fontSize: 10.r),
            ),
          ],
        ],
      ),
    );
  }

  Widget _primaryButton({
    required String label,
    required bool busy,
    required VoidCallback onPressed,
  }) {
    return SizedBox(
      height: 46.h,
      child: ElevatedButton(
        style: ElevatedButton.styleFrom(
          backgroundColor: AppTheme.accent,
          elevation: 0,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(12.r),
          ),
        ),
        onPressed: busy ? null : onPressed,
        child: busy
            ? SizedBox(
                width: 18.r,
                height: 18.r,
                child: const CircularProgressIndicator(
                    strokeWidth: 2, color: Colors.white),
              )
            : Text(label,
                style: TextStyle(fontSize: 14.r, color: Colors.white)),
      ),
    );
  }
}

/// Which action the complainant has opened on their own case.
enum _CaseAction { respond, appeal, withdraw }

/// What the register handed back: the case number, the date it was registered,
/// and the date we committed to closing it by.
///
/// A class rather than a record because this app's SDK constraint predates
/// Dart 3 records, and raising it on a shipping build to save a few lines is
/// not a trade worth making.
class _Receipt {
  const _Receipt({
    required this.caseNumber,
    required this.phone,
    required this.createdAt,
    required this.dueAt,
  });

  final String caseNumber;

  /// The phone the case was filed under: what an attachment from the receipt
  /// is sent with, and what «متابعة الشكوى» looks it up by.
  final String phone;
  final String createdAt;
  final String dueAt;
}
