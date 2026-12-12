// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/foundation.dart' show Uint8List;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show TextInputFormatter;
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:pdfrx/pdfrx.dart';

import '../../data.dart';
import '../../data/api/api_client.dart';
import '../../data/api/api_messages.dart';
import '../../data/api/complaint_queue_api.dart';
import '../../data/api/secure_token_store.dart';
import '../../data/api/signed_reads.dart';
import '../../data/images/private_image.dart';
import '../../data/models/company_model.dart';
import '../../data/models/complaint.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../widgets/home/home_dialogs.dart' show showConfirmDialog;
import '../widgets/reads_again_when_shown.dart';
import '../widgets/reviews/review_words_limit.dart' show CodePointCounter, CodePointLimit;
import 'each_worker_page.dart';
import 'report_queue_api_page.dart' show kReportQueueNoPage;

/// «الشكاوى»: the complaints register, its open half and its closed half,
/// newest registered first (Q7); a case's file read when the moderator opens
/// it (Q8); and the four moves (Q9). It says what the Firebase app's page
/// (`ComplaintsAdminPage`, removed with that build) said wherever the two
/// could say the same — its tabs, its card, its action and note, its three rules
/// and its record of a closed case. The sentences only this backend needs are
/// the site's (`COMPLAINT_QUEUE_COPY`, webapp/src/lib/models/complaintQueueApi.ts).
///
/// What moved: the clock is the door's (business time, pauses taken out), and
/// the text, the contact details, the timeline and the files are the case's
/// file, one read per case opened rather than one per row. The national id is
/// not shown: no route opens it.
///
/// A refusal of the step-up (403) means the elevation lapsed: it is cleared
/// and the page leaves, and the hub behind it is the gate again.
class ComplaintQueueApiPage extends StatefulWidget {
  const ComplaintQueueApiPage({super.key, this.queue, this.reads, this.pdfView});

  /// The API's register, and the reads that open a case's files; the build's
  /// own when none are given.
  final ComplaintQueueApi? queue;
  final SignedReads? reads;

  /// How a PDF's bytes are drawn; PDFium's viewer (pdfrx) when none is given.
  /// A test hands one in: PDFium is native code a widget test does not load.
  final Widget Function(Uint8List bytes, String sourceName)? pdfView;

  @override
  State<ComplaintQueueApiPage> createState() => _ComplaintQueueApiPageState();
}

/// The sentences only the API's register says (the site's, word for word).
const String kComplaintQueueStuck = '⚠ لا يوجد مشرف بلا صلة بطرفي هذه الشكوى — يجوز لك البت فيها رغم صلتك، ويُسجَّل ذلك في الملف';
const String kComplaintQueueRouted = 'لا يمكنك البت في هذه الشكوى لصلتك بأحد طرفيها — يبت فيها مشرف آخر';
const String kComplaintQueueGone = 'لا توجد شكوى بهذا الرقم';

/// Q9's 409 `closed`, in the site's words (CLOSED-DECIDE).
const String kComplaintQueueClosed = 'أُغلقت هذه الشكوى قبل قرارك — لا يُتخذ قرار في شكوى مغلقة';

/// Q3's 409 `state_changed` on an OPEN case (SF-5): it moved since this screen drew it (a colleague's move, or the complainant's reply). Passive, as the
/// queues' sentences are: true whoever moved it. The case stays, so the sentence says the register was read again.
const String kComplaintQueueChanged = 'تغيّرت حالة هذه الشكوى قبل قرارك — لم يُحفظ قرارك وأُعيد تحميل السجل';
const String kComplaintQueueOpenFile = 'ملف الشكوى';

/// The picker's hint while no action is chosen for a case whose last action must be chosen afresh.
const String kComplaintQueuePickAction = 'اختر الإجراء';
const String kComplaintQueueFileFailed = 'تعذر تحميل ملف الشكوى، حاول مرة أخرى.';
const String kComplaintQueueInternal = 'داخلي';

/// A count in Arabic, as the number agrees: one and two by their own words,
/// three to ten with the plural, eleven up with the singular (rev22, N-2).
@visibleForTesting
String arabicCount(int n, {required String one, required String two, required String few, required String many}) {
  if (n == 1) return one;
  if (n == 2) return two;
  if (n >= 3 && n <= 10) return '$n $few';
  return '$n $many';
}

/// «السجل» on a row: its stages, and its documents when there are any — Q7's
/// count, which counts only a completed upload (0360).
@visibleForTesting
String complaintRecord(int stages, int files) {
  final String said = arabicCount(stages, one: 'مرحلة واحدة', two: 'مرحلتان', few: 'مراحل', many: 'مرحلة');
  if (files <= 0) return said;
  return '$said · ${arabicCount(files, one: 'مرفق واحد', two: 'مرفقان', few: 'مرفقات', many: 'مرفقًا')}';
}

const String kComplaintQueueUnfinished = 'لم يكتمل رفعه';
const String kComplaintQueueOverdue = ' · تجاوزت الموعد';

/// The sentence that stops a move before it is sent, or null — the Firebase
/// page's three rules, which the published procedure states: a closure records
/// its outcome, every move names its action, and a request to the complainant
/// says what is asked.
String? complaintMoveRefused(ComplaintStatus status, ComplaintAction action, String note) {
  final bool empty = note.trim().isEmpty;
  if ((status == ComplaintStatus.resolved || status == ComplaintStatus.rejected) && empty) {
    return 'اكتب سبب الإغلاق في خانة «ما يُسجَّل في السجل» أعلاه — لا تُغلق '
        'شكوى دون تسجيل النتيجة.';
  }
  if (action == ComplaintAction.none) {
    return 'اختر «الإجراء المتخذ» من القائمة أعلاه أولًا. اللائحة '
        'تلزم السجل بتسجيل الإجراء الذي تم بشأن الشكوى، والحالة وحدها '
        'ليست إجراءً.';
  }
  final Set<ComplaintAction> fits = complaintActionsFitting(status);
  if (!fits.contains(action)) {
    final List<String> named = <String>[
      for (final ComplaintAction a in ComplaintAction.values)
        if (fits.contains(a)) '«${a.label}»'
    ];
    return '«${action.label}» لا يناسب «${complaintMoveLabel(status)}». اختر من «الإجراء المتخذ» أعلاه '
        '${named.length == 1 ? named.single : 'ما يناسبه: ${named.join('، أو ')}'}.';
  }
  if (status == ComplaintStatus.awaitingComplainant && empty) {
    return 'اكتب ما تطلبه من مقدم الشكوى في الخانة أعلاه — يصله النص كما هو.';
  }
  return null;
}

/// The button that makes each move.
String complaintMoveLabel(ComplaintStatus status) => switch (status) {
      ComplaintStatus.inReview => 'بدء المعالجة',
      ComplaintStatus.awaitingComplainant => 'طلب إيضاح',
      ComplaintStatus.resolved => 'تمت المعالجة',
      ComplaintStatus.rejected => 'إغلاق دون إجراء',
      _ => status.label,
    };

/// The actions a move may record, as the server holds them (0581, `complaint_action_fits`): a closure «دون إجراء» records why
/// nothing was done, a closure «تمت المعالجة» what was done, a request for a clarification only that, and a case taken up anything
/// but those two kinds of closing reason and the request. The register printed «أُغلقت الشكوى دون إجراء» above «الإجراء المتخذ:
/// بدء دراسة الشكوى» to the complainant (e2e E2, 12 Dec 2026). A move this page never makes keeps every action.
Set<ComplaintAction> complaintActionsFitting(ComplaintStatus status) {
  const Set<ComplaintAction> taken = <ComplaintAction>{
    ComplaintAction.adCorrected,
    ComplaintAction.adRemoved,
    ComplaintAction.advertiserWarned,
    ComplaintAction.advertiserSuspended,
    ComplaintAction.listingLicenceChecked,
    ComplaintAction.refunded,
    ComplaintAction.platformFixed,
    ComplaintAction.referredToAuthority,
  };
  return switch (status) {
    ComplaintStatus.inReview => <ComplaintAction>{ComplaintAction.underStudy, ...taken},
    ComplaintStatus.awaitingComplainant => <ComplaintAction>{ComplaintAction.clarificationRequested},
    ComplaintStatus.resolved => taken,
    ComplaintStatus.rejected => <ComplaintAction>{ComplaintAction.noViolationFound, ComplaintAction.outOfScope, ComplaintAction.duplicate},
    _ => ComplaintAction.values.toSet(),
  };
}

/// The question a closing move asks before it is sent: a closed case does not open again but by the complainant's تظلم.
const String kComplaintCloseTitle = 'إغلاق الشكوى';
const String kComplaintCloseYes = 'نعم، أغلق الشكوى';
const String kComplaintCloseBack = 'رجوع';
String complaintCloseQuestion(String caseNumber, ComplaintStatus status, ComplaintAction action) =>
    'ستُغلق الشكوى \u2066$caseNumber\u2069 بحالة «${status.label}» والإجراء «${action.label}»، ويصل ذلك لمقدم الشكوى مع ما كتبته. '
    'لا يُعاد فتحها بعد الإغلاق إلا بتظلم من مقدمها.';

/// Whether [last] is an action that only says where the case WAS (a request for a clarification, a case taken up) and not what
/// the move now being made did. The register keeps it as the case's last action across the complainant's reply, so a closure
/// that took it over unseen filed «طلب إيضاح» as the action of the closing, in the record a regulator counts (pathwalk
/// round 5, «found 1»). For these two the picker starts empty and a move names its own action.
@visibleForTesting
bool complaintActionNeedsFreshPick(ComplaintAction last) =>
    last == ComplaintAction.clarificationRequested || last == ComplaintAction.underStudy;

class _ComplaintQueueApiPageState extends State<ComplaintQueueApiPage> with ReadsAgainWhenShown<ComplaintQueueApiPage> {
  late final ComplaintQueueApi _queue = widget.queue ?? ComplaintQueueApi.fromEnvironment();

  /// Q8's file door signs for five minutes, and each tap asks again: an
  /// address is kept for none. The picture is a second cache, under the
  /// account and the API's address, so every picture this page drew is let go
  /// of when the list is read again and when the page closes ([_letGo]) — a
  /// quiet read lets go of those of a file it closes ([_keepOpenedIn]) — as
  /// the verification queue lets its documents go.
  late final SignedReads _reads = widget.reads ?? SignedReads(ApiClient.fromEnvironment(tokens: SecureTokenStore()), keep: Duration.zero);

  List<QueuedComplaint> _rows = <QueuedComplaint>[];
  bool _showClosed = false;
  bool _loading = true;
  bool _loadingMore = false;

  /// Q7's next page, and only Q7 writes it: null is the register's end.
  String? _next;

  /// What a failed next page said, while it stands: the list stops asking on
  /// its own and offers «إعادة المحاولة» at its end. Not [_next]'s to say — a
  /// cursor nulled on failure read as the register's end (rev22, F-1).
  String? _moreFailed;
  String? _error;

  /// Which read is current: a tab changed mid-read drops the old tab's answer.
  int _read = 0;

  /// A quiet read from the top is out: no next page is asked meanwhile ([_more]).
  bool _readingAgain = false;

  /// Every change this page made to its rows, in order: the case, and the row
  /// the door answered a move with, or null for a case that left this list. A
  /// read asked before a change landed lays the changes made since over its
  /// answer ([_withChangesSince]).
  final List<(String, QueuedComplaint?)> _changedHere = <(String, QueuedComplaint?)>[];

  /// Shown again: the page of the party complained about («ضد») or a PDF
  /// closed above this page, or a push heard while it is shown. The tab shown
  /// read again from its first page, quietly.
  @override
  Future<void> readAgain() => _load(quiet: true);

  /// Case numbers mid-read or mid-write, so one row's buttons disable without
  /// freezing the rest of the register.
  final Set<String> _busy = <String>{};

  /// The action and note a moderator has picked, per case, before committing.
  final Map<String, ComplaintAction> _actions = <String, ComplaintAction>{};

  /// The action the picker shows for [c], and so the one a move sends: the moderator's pick, else the case's last action,
  /// else NOTHING for a last action that must be chosen afresh ([complaintActionNeedsFreshPick]). What is sent is always
  /// what the picker shows.
  ComplaintAction? _pickedFor(QueuedComplaint c) =>
      _actions[c.caseNumber] ?? (complaintActionNeedsFreshPick(c.lastAction) ? null : c.lastAction);

  /// The note box of each case, kept while the moderator works: a draft stays through a re-read, a refused move and another
  /// case's move. It holds only what the moderator typed for the NEXT move. A move the door accepted spends it ([_spendNote]),
  /// and the file's note on record never fills it: that is the last move's words, and the next move sends whatever is here.
  final Map<String, TextEditingController> _notes = <String, TextEditingController>{};

  /// Each case's file, once opened.
  final Map<String, ComplaintFile> _files = <String, ComplaintFile>{};

  /// The pictures opened, by their API address; and those drawn since the list
  /// was last read, to let go of.
  final Set<String> _shown = <String>{};
  final Set<String> _drawn = <String>{};

  /// The refusal, and which case it belongs to: beside the buttons that
  /// produced it, as on the Firebase page.
  String? _rowErrorCase;
  String? _rowError;
  bool _left = false;

  /// The account this page draws under, taken once when it opens (the
  /// verification queue's R22-V-2b).
  late final Future<String> _account;

  @override
  void initState() {
    super.initState();
    _account = _reads.accountId();
    _load();
  }

  @override
  void dispose() {
    _letGo();
    for (final TextEditingController c in _notes.values) {
      c.dispose();
    }
    super.dispose();
  }

  TextEditingController _noteFor(String caseNumber) => _notes.putIfAbsent(caseNumber, () => TextEditingController());

  /// The case's note box, emptied: its words were sent with a move the door accepted (or this page closed the case, or the
  /// door answered 409 closed or 404, and its draft goes with it). The controller stays in [_notes], cleared and not dropped:
  /// the field drawn keeps the same controller, `dispose` still reaches it (a dropped one is never disposed), and no other
  /// case's draft or the keyboard's focus is touched (a test holds the identity). Not called when a move is refused and the
  /// case stays on the card (the page's rule, routed, no network, any failure): the moderator corrects the words and sends
  /// them again (pathwalk round 5, batch B4).
  void _spendNote(String caseNumber) => _notes[caseNumber]?.clear();

  void _letGo() {
    if (_drawn.isEmpty) return;
    final List<String> drawn = _drawn.toList();
    _drawn.clear();
    _account.then((String account) {
      for (final String address in drawn) {
        imageCache.evict(PrivateImageKey(account, address));
      }
    }, onError: (Object _) {});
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

  void _say(String caseNumber, String message) => setState(() {
        _rowErrorCase = caseNumber;
        _rowError = message;
      });

  /// [quiet]: shown again. The rows stay drawn while the read runs (no
  /// spinner), a change made here meanwhile is laid over its answer, a file
  /// stays open only where its case came back unchanged ([_keepOpenedIn]), and
  /// a failure keeps the rows and says nothing; a lapsed elevation still
  /// leaves. A read, or a next page, still under way is let finish.
  Future<void> _load({bool quiet = false}) async {
    if (quiet && (_loading || _loadingMore || _left)) return;
    final int read = ++_read;
    final int changed = _changedHere.length;
    if (quiet) {
      _readingAgain = true;
    } else {
      _letGo();
      setState(() {
        _loading = true;
        _loadingMore = false;
        _moreFailed = null;
        _error = null;
        _rowError = null;
        _rowErrorCase = null;
      });
    }
    try {
      final ComplaintQueuePage page = await _queue.page(open: !_showClosed);
      if (!mounted || read != _read) return;
      final List<QueuedComplaint> rows = _withChangesSince(page.rows, changed);
      setState(() {
        if (quiet) {
          _keepOpenedIn(rows);
        } else {
          _files.clear();
          _shown.clear();
        }
        _rows = rows;
        _next = page.nextCursor;
        _moreFailed = null;
        _error = null;
        _loading = false;
      });
    } catch (e) {
      if (!mounted || read != _read) return;
      if (_lapsed(e)) return _stepUp();
      if (quiet) return;
      setState(() {
        _loading = false;
        _error = moderatorFailureText(e, page: 'تعذر تحميل الشكاوى — تأكد أنك مسجل بحساب مشرف');
      });
    } finally {
      if (read == _read) {
        _readingAgain = false;
        // The list's end drawn while the read was out asked nothing: drawn
        // again, it asks, with the cursor this read brought.
        if (quiet && mounted) setState(() {});
      }
    }
  }

  /// [rows] with the changes this page made since change number [since] laid
  /// over them, in order: a case that left this list stays out, and a case
  /// moved here shows the row the door answered the move with.
  List<QueuedComplaint> _withChangesSince(List<QueuedComplaint> rows, int since) {
    List<QueuedComplaint> laid = rows;
    for (final (String n, QueuedComplaint? now) in _changedHere.skip(since)) {
      laid = <QueuedComplaint>[
        for (final QueuedComplaint c in laid)
          if (c.caseNumber != n) c else if (now != null) now,
      ];
    }
    return laid;
  }

  /// A file opened before a quiet read stays open only where its case came
  /// back with the file still whole: as many stages, and as many completed
  /// files, as Q7 now counts (0360). Any other closes, and its pictures are let
  /// go of, so the moderator opens it again and reads what the case holds now.
  void _keepOpenedIn(List<QueuedComplaint> rows) {
    final Map<String, QueuedComplaint> back = <String, QueuedComplaint>{for (final QueuedComplaint c in rows) c.caseNumber: c};
    final List<String> closed = <String>[
      for (final MapEntry<String, ComplaintFile> f in _files.entries)
        if (!_whole(f.value, back[f.key])) f.key,
    ];
    final Set<String> pictures = <String>{
      for (final String n in closed)
        for (final ComplaintEvidence e in _files[n]!.evidence) e.address,
    };
    closed.forEach(_files.remove);
    _shown.removeAll(pictures);
    final List<String> drawn = <String>[
      for (final String address in _drawn)
        if (pictures.contains(address)) address
    ];
    if (drawn.isEmpty) return;
    _drawn.removeAll(drawn);
    _account.then((String account) {
      for (final String address in drawn) {
        imageCache.evict(PrivateImageKey(account, address));
      }
    }, onError: (Object _) {});
  }

  static bool _whole(ComplaintFile file, QueuedComplaint? row) =>
      row != null &&
      file.timeline.length == row.stageCount &&
      file.evidence.where((ComplaintEvidence e) => e.completed).length == row.evidenceCount;

  /// The next page, when the list's end is drawn — also when the moderator's
  /// own decisions emptied what was loaded. A failure is said once and stops
  /// the asking; the cursor stays, and the list's end offers the retry. None
  /// is asked while a quiet read is out: it would land under that read's first
  /// page from the old walk's cursor, and skip what came in at the top since.
  Future<void> _more() async {
    final String? cursor = _next;
    if (cursor == null || _loadingMore || _readingAgain) return;
    final int read = _read;
    _loadingMore = true;
    try {
      final ComplaintQueuePage page = await _queue.page(open: !_showClosed, cursor: cursor);
      if (!mounted || read != _read) return;
      setState(() {
        final Set<String> shown = <String>{for (final QueuedComplaint c in _rows) c.caseNumber};
        _rows = <QueuedComplaint>[..._rows, ...page.rows.where((QueuedComplaint c) => !shown.contains(c.caseNumber))];
        _next = page.nextCursor;
      });
    } catch (e) {
      if (!mounted || read != _read) return;
      if (_lapsed(e)) return _stepUp();
      final String said = e is ApiException && e.isNetwork ? apiMessage(e) : 'تعذر تحميل المزيد';
      // Nothing left on screen: the failure is the page's, with its retry,
      // where an empty list would say that no case is open.
      if (_rows.isEmpty) return setState(() => _error = said);
      showAlertToast(said, context);
      setState(() => _moreFailed = said);
    } finally {
      if (read == _read) _loadingMore = false;
    }
  }

  List<QueuedComplaint> _without(String caseNumber) => <QueuedComplaint>[
        for (final QueuedComplaint c in _rows)
          if (c.caseNumber != caseNumber) c
      ];

  /// A refusal the row cannot recover from here: the step-up, or a case no
  /// longer there. True when it was one of them.
  bool _final(Object e, String caseNumber) {
    if (_lapsed(e)) {
      _stepUp();
      return true;
    }
    if (e is ApiException && e.code == 'not_found') {
      _changedHere.add((caseNumber, null));
      _spendNote(caseNumber);
      setState(() => _rows = _without(caseNumber));
      showAlertToast(kComplaintQueueGone, context);
      return true;
    }
    return false;
  }

  /// Q8, the case's file: drawn in the card, with its timeline and the note of each stage. The note box is not touched: the
  /// file's note on record is what the complainant is reading now, the last move's words, and a box that started from it sent
  /// it again with the next move (a clarification request as the closing words, pathwalk round 5, batch B4). The Firebase
  /// page's box did start from it; the register here appends a stage for every move, so the timeline already says it.
  Future<void> _openFile(QueuedComplaint c) async {
    final String n = c.caseNumber;
    if (_busy.contains(n)) return;
    setState(() {
      _busy.add(n);
      if (_rowErrorCase == n) _rowError = null;
    });
    try {
      final ComplaintCase got = await _queue.file(n);
      if (!mounted) return;
      setState(() => _files[n] = got.file);
    } catch (e) {
      if (!mounted || _final(e, n)) return;
      _say(n, e is ApiException && e.isNetwork ? apiMessage(e) : kComplaintQueueFileFailed);
    } finally {
      if (mounted) setState(() => _busy.remove(n));
    }
  }

  /// Q9's 409 `closed` (CLOSED-DECIDE): the case was closed since the page was read — withdrawn by
  /// its complainant, or closed by another moderator — and nothing was saved. It was answered with
  /// the generic failure, which told a moderator to check they were signed in as one. Only the open
  /// half offers moves, so the case leaves it, as one closed here does, and the toast says why, in
  /// the site's words.
  void _closedSince(QueuedComplaint c) {
    final String n = c.caseNumber;
    _changedHere.add((n, null));
    setState(() {
      _rows = _without(n);
      _files.remove(n);
      _actions.remove(n);
      _spendNote(n);
    });
    showAlertToast(kComplaintQueueClosed, context);
  }

  /// Q9's 409 `routed`: the case is flipped to routed where it now stands in the list (the row read again since the press, if it was),
  /// and the change is kept in [_changedHere] so a read asked before it landed does not lay the old row back over it.
  void _routedSince(String caseNumber) {
    QueuedComplaint? now;
    setState(() {
      _rows = <QueuedComplaint>[
        for (final QueuedComplaint x in _rows)
          if (x.caseNumber == caseNumber) (now = x.asRouted()) else x,
      ];
    });
    final QueuedComplaint? flipped = now;
    if (flipped != null) _changedHere.add((caseNumber, flipped));
    showAlertToast(kComplaintQueueRouted, context);
  }

  Future<void> _decide(QueuedComplaint c, ComplaintStatus status) async {
    final String n = c.caseNumber;
    // Nothing shown is nothing sent: the refusal below is the one for «لا يوجد إجراء».
    final ComplaintAction action = _pickedFor(c) ?? ComplaintAction.none;
    final String note = _noteFor(n).text;
    final String? refused = complaintMoveRefused(status, action, note);
    if (refused != null) return _say(n, refused);
    // A closure is final for the moderator: one tap closed case 000003 by mistake (e2e E2). It is asked first, in what it sends.
    if (status == ComplaintStatus.resolved || status == ComplaintStatus.rejected) {
      final bool yes = await showConfirmDialog(
        context,
        title: kComplaintCloseTitle,
        message: complaintCloseQuestion(n, status, action),
        confirmText: kComplaintCloseYes,
        cancelText: kComplaintCloseBack,
        confirmColor: AppTheme.accent,
      );
      if (!yes || !mounted) return;
    }

    setState(() {
      _busy.add(n);
      _rowError = null;
      _rowErrorCase = null;
    });
    final ComplaintCase got;
    try {
      got = await _queue.decide(n, status: status, action: action, seen: c.status.key, note: note);
    } catch (e) {
      if (!mounted) return;
      setState(() => _busy.remove(n));
      if (_final(e, n)) return;
      if (e is ApiException && e.code == 'conflict' && e.reason == 'closed') return _closedSince(c);
      if (e is ApiException && e.code == 'conflict' && e.reason == 'routed') {
        // The case still waits, for a moderator with no connection to it: the card now says so up front and offers no move, instead of
        // the same buttons again (an older server that never sent the flag, or a tie made since the read). What was typed stays in
        // its box ([_notes]), for the day the tie is lifted and the moves come back; nothing was sent, so nothing was spent.
        return _routedSince(n);
      }
      if (e is ApiException && e.code == 'conflict' && e.reason == 'state_changed') {
        // Q3 (SF-5): the case moved since this screen drew it, and it is still open. Nothing was saved, so unlike a closed or a vanished case it
        // STAYS, with the words the moderator typed (nothing was sent, so nothing is spent; and it is no change made here, so it is not laid over
        // the read). The register is read again quietly: the row that comes back carries the status it holds now, and a file opened on it stays
        // open only where its stages still count the same ([_keepOpenedIn]).
        showAlertToast(kComplaintQueueChanged, context);
        // A next page still under way would make the quiet read stand down (`_load`'s first line), and the sentence says the register was
        // read again: the read below starts a new count, so that page's answer is dropped when it lands ([_more] checks it), and the read goes ahead.
        _loadingMore = false;
        _load(quiet: true);
        return;
      }
      return _say(n, moderatorFailureText(e, page: 'تعذر حفظ القرار — تأكد أنك مسجل الدخول بحساب مشرف.'));
    }
    if (!mounted) return;
    // The case as the door now holds it: closing takes it out of the open
    // half; otherwise it stays, as it now stands.
    final QueuedComplaint now = got.row.caseNumber == n ? got.row : c;
    final bool leaves = !_showClosed && !now.isOpen;
    _changedHere.add((n, leaves ? null : now));
    setState(() {
      _busy.remove(n);
      _files[n] = got.file;
      _actions.remove(n);
      _spendNote(n);
      _rows = leaves ? _without(n) : <QueuedComplaint>[for (final QueuedComplaint x in _rows) x.caseNumber == n ? now : x];
    });
    showDoneToast('تم حفظ القرار', context);
  }

  /// The party complained about's public page (C2, by their account), as the
  /// site links it. C2 answers a contractor who is listed; anyone else has no
  /// page to open.
  Future<void> _openAgainst(QueuedComplaint c) async {
    final String? id = c.againstId;
    if (id == null) return;
    final UsersCubit users = context.read<UsersCubit>();
    UserModel? against;
    try {
      against = await users.loadProfile(id);
    } catch (e) {
      if (!mounted) return;
      showAlertToast(e is ApiException ? apiMessage(e) : kReportQueueNoPage, context);
      return;
    }
    if (!mounted) return;
    final UserModel? page = against;
    if (page == null) {
      showAlertToast(kReportQueueNoPage, context);
      return;
    }
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => BlocProvider<UsersCubit>.value(value: users, child: EachWorkerPage(worker: page)),
      ),
    );
  }

  /// A PDF among the case's files: fetched into memory through Q8's file door
  /// — a GET signed for five minutes, followed with the store's client, as a
  /// picture's is — and drawn inside the app, on a page of its own. Never
  /// written to disk, and let go of when that page closes. Handed to the
  /// phone's viewer, the browser saved it to Downloads, where it outlived the
  /// address, the session and the app (rev22, F-2; the owner, 2 Nov 2026: shown
  /// in the app). A picture is drawn in the card instead ([_picture]).
  Future<void> _openDocument(ComplaintEvidence e) async {
    final String n = e.caseNumber;
    if (_busy.contains(n)) return;
    setState(() => _busy.add(n));
    Uint8List bytes;
    try {
      bytes = await _reads.fetch(e.address);
    } catch (err) {
      if (!mounted) return;
      setState(() => _busy.remove(n));
      if (_lapsed(err)) return _stepUp();
      return _say(n, err is ApiException && err.isNetwork ? apiMessage(err) : kComplaintQueueFileFailed);
    }
    if (!mounted) return;
    setState(() => _busy.remove(n));
    // Keyed by the API's own address, which names the case and the file: two
    // files share a name across cases, never an address.
    final Widget view = (widget.pdfView ?? _pdfium)(bytes, e.address);
    await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => _PdfPage(name: e.name, view: view)));
  }

  /// From the bytes, never a file: PDFium's `FPDF_LoadMemDocument`, or a read
  /// over the same bytes for a larger one (pdfrx_engine's `openData`).
  static Widget _pdfium(Uint8List bytes, String sourceName) => PdfViewer.data(bytes, sourceName: sourceName);

  // -------------------------------------------------------------------- build

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        backgroundColor: AppTheme.surface,
        appBar: AppTheme.appBar(context, 'الشكاوى'),
        body: SafeArea(
          top: false,
          child: Column(
            children: <Widget>[
              _tabs(),
              Expanded(child: _body()),
            ],
          ),
        ),
      ),
    );
  }

  Widget _tabs() {
    return Padding(
      padding: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 8.h),
      child: Row(
        children: <Widget>[
          Expanded(child: _tab('المفتوحة', !_showClosed, false)),
          SizedBox(width: 8.w),
          Expanded(child: _tab('المغلقة', _showClosed, true)),
        ],
      ),
    );
  }

  Widget _tab(String label, bool active, bool closed) {
    return GestureDetector(
      onTap: () {
        if (_showClosed == closed) return;
        setState(() => _showClosed = closed);
        _load();
      },
      child: Container(
        height: 42.h,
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

  Widget _body() {
    if (_loading) {
      return Center(child: CircularProgressIndicator(color: AppTheme.accent));
    }
    // The moderator's decisions emptied the list after a next page failed:
    // that failure is the page's now, never «لا توجد شكاوى مفتوحة».
    final String? failed = _error ?? (_rows.isEmpty ? _moreFailed : null);
    if (failed != null) {
      return Center(
        child: Padding(
          padding: EdgeInsets.all(24.r),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Text(failed, textAlign: TextAlign.center, style: AppTheme.caption.copyWith(height: 1.7)),
              SizedBox(height: 10.h),
              TextButton(onPressed: _load, child: const Text('إعادة المحاولة')),
            ],
          ),
        ),
      );
    }
    return RefreshIndicator(
      onRefresh: _load,
      color: AppTheme.accent,
      // Empty only when the server says so: a register the moderator's own
      // closures emptied still has its next page, which the list's end reads
      // (rev22's lesson on the queues, Q-2).
      child: _rows.isEmpty && _next == null
          ? ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              children: <Widget>[
                SizedBox(height: 160.h),
                Text(
                  _showClosed ? 'لم تُغلق أي شكوى بعد' : 'لا توجد شكاوى مفتوحة',
                  textAlign: TextAlign.center,
                  style: AppTheme.caption,
                ),
              ],
            )
          : ListView.builder(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: EdgeInsets.fromLTRB(16.w, 8.h, 16.w, 24.h),
              itemCount: _rows.length + (_next == null ? 0 : 1),
              itemBuilder: (BuildContext _, int i) {
                if (i < _rows.length) return _card(_rows[i]);
                // The end after a failed page: asked again only by hand, which
                // draws the end below again, and it asks.
                if (_moreFailed != null) {
                  return Center(
                    child: TextButton(
                      onPressed: () => setState(() => _moreFailed = null),
                      child: const Text('إعادة المحاولة'),
                    ),
                  );
                }
                // The end of what is loaded: the next page.
                WidgetsBinding.instance.addPostFrameCallback((_) => _more());
                return Padding(
                  padding: EdgeInsets.all(16.r),
                  child: const Center(child: CircularProgressIndicator(strokeWidth: 2)),
                );
              },
            ),
    );
  }

  Widget _card(QueuedComplaint c) {
    final bool busy = _busy.contains(c.caseNumber);
    final ComplaintFile? file = _files[c.caseNumber];
    // Another moderator decides this one (0529): said before anything else on the card, and no move is drawn below. Only an open case: a
    // closed one never had moves, and the server never says it of one. The file stays readable: the queue has always shown a tied moderator
    // the whole case, and hiding it would be a disclosure decision nobody has made.
    final bool routed = c.isOpen && c.routed;
    return Container(
      margin: EdgeInsets.only(bottom: 12.h),
      padding: EdgeInsets.all(14.r),
      decoration: BoxDecoration(
        color: AppTheme.card,
        borderRadius: BorderRadius.circular(14.r),
        border: Border.all(color: AppTheme.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          _headline(c),
          if (routed) ...<Widget>[
            SizedBox(height: 10.h),
            Container(
              key: ValueKey<String>('complaint-routed-${c.caseNumber}'),
              padding: EdgeInsets.all(10.r),
              decoration: BoxDecoration(color: AppTheme.tint, borderRadius: BorderRadius.circular(10.r)),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Icon(Icons.info_outline, size: 16.r, color: AppTheme.accent),
                  SizedBox(width: 8.w),
                  Expanded(
                    child: Text(
                      kComplaintQueueRouted,
                      textAlign: TextAlign.right,
                      style: TextStyle(fontSize: 12.r, height: 1.5, fontWeight: FontWeight.w600, color: AppTheme.textPrimary),
                    ),
                  ),
                ],
              ),
            ),
          ] else if (c.stuck) ...<Widget>[
            SizedBox(height: 10.h),
            Container(
              padding: EdgeInsets.all(10.r),
              decoration: BoxDecoration(color: Colors.amber.shade50, borderRadius: BorderRadius.circular(10.r)),
              child: Text(
                kComplaintQueueStuck,
                textAlign: TextAlign.right,
                style: TextStyle(fontSize: 11.r, height: 1.6, color: Colors.brown.shade800),
              ),
            ),
          ],
          SizedBox(height: 10.h),
          Text(
            c.subject,
            textAlign: TextAlign.right,
            style: AppTheme.body.copyWith(fontWeight: FontWeight.bold),
          ),
          SizedBox(height: 10.h),
          _kv('مقدم الشكوى', c.complainantName),
          _kv('جواله', c.complainantPhone, ltr: true),
          if (c.againstPhone.isNotEmpty) _kv('ضد', c.againstPhone, ltr: true, onTap: c.againstId == null ? null : () => _openAgainst(c)),
          _kv('السجل', complaintRecord(c.stageCount, c.evidenceCount)),
          if (file != null)
            _file(file, busy)
          else
            Align(
              alignment: Alignment.centerRight,
              child: TextButton(
                onPressed: busy ? null : () => _openFile(c),
                child: Text(kComplaintQueueOpenFile, style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.bold, color: AppTheme.accent)),
              ),
            ),
          if (!c.isOpen) ...<Widget>[
            SizedBox(height: 10.h),
            _closedRecord(c, file),
          ] else if (!routed) ...<Widget>[
            SizedBox(height: 12.h),
            _actionPicker(c),
            SizedBox(height: 10.h),
            _noteBox(c, busy),
          ],
          if (c.isOpen && !routed) ...<Widget>[
            SizedBox(height: 10.h),
            _buttons(c, busy),
          ],
          // Under the buttons, not above: when it went, every button moved up and a tap aimed at «بدء المعالجة» closed the case (e2e E2).
          if (_rowErrorCase == c.caseNumber && _rowError != null) ...<Widget>[
            SizedBox(height: 8.h),
            Container(
              padding: EdgeInsets.all(10.r),
              decoration: BoxDecoration(
                color: Colors.red.shade50,
                borderRadius: BorderRadius.circular(10.r),
              ),
              child: Text(
                _rowError!,
                textAlign: TextAlign.right,
                style: TextStyle(fontSize: 11.r, height: 1.6, color: Colors.red.shade700),
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _headline(QueuedComplaint c) {
    final String clock = c.clock.isEmpty ? '—' : c.clock;
    return Wrap(
      spacing: 6.w,
      runSpacing: 6.h,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: <Widget>[
        _chip(c.caseNumber, AppTheme.tint, AppTheme.accent, ltr: true),
        Text(c.category.shortLabel, style: AppTheme.caption),
        _chip(c.status.moderatorLabel, Colors.grey.shade100, AppTheme.textSecondary),
        if (c.appealCount > 0) _chip('تظلم ×${c.appealCount}', Colors.amber.shade50, Colors.brown.shade800),
        if (!c.isOpen)
          _chip('مدة المعالجة $clock', AppTheme.tint, AppTheme.accent)
        else if (c.paused)
          _chip('المدة متوقفة — بانتظار مقدم الشكوى', Colors.amber.shade50, Colors.brown.shade800)
        else
          _chip('مدة المعالجة $clock${c.overdue ? kComplaintQueueOverdue : ''}', c.overdue ? Colors.red.shade50 : Colors.transparent,
              c.overdue ? Colors.red.shade700 : AppTheme.textFaint),
        Text(
          'قُيدت ${_riyadh(c.registeredAt)} · الموعد ${_riyadh(c.dueAt, day: true)}',
          style: AppTheme.caption.copyWith(fontSize: 10.r),
        ),
      ],
    );
  }

  Widget _chip(String text, Color bg, Color fg, {bool ltr = false}) {
    final Widget label = Text(
      text,
      style: TextStyle(fontSize: 10.r, fontWeight: FontWeight.bold, color: fg),
    );
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 8.r, vertical: 4.r),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(20.r),
      ),
      child: ltr ? Directionality(textDirection: TextDirection.ltr, child: label) : label,
    );
  }

  /// Q8's file: the text as the complainant wrote it, how to reach them, the
  /// timeline with its internal stages marked, and the files.
  Widget _file(ComplaintFile file, bool busy) {
    return Padding(
      padding: EdgeInsets.only(top: 8.h),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          if (file.details.isNotEmpty) ...<Widget>[
            Container(
              padding: EdgeInsets.all(10.r),
              decoration: BoxDecoration(color: AppTheme.tint, borderRadius: BorderRadius.circular(10.r)),
              child: Text(
                file.details,
                textAlign: TextAlign.right,
                style: AppTheme.caption.copyWith(height: 1.7, color: AppTheme.textPrimary),
              ),
            ),
            SizedBox(height: 8.h),
          ],
          if (file.email.isNotEmpty) _kv('بريده', file.email, ltr: true),
          if (file.reference.isNotEmpty) _kv('مرجع الإعلان', file.reference, ltr: true),
          _kv('المصدر', file.fromApp ? 'التطبيق' : 'الموقع'),
          if (file.timeline.isNotEmpty) ...<Widget>[
            SizedBox(height: 6.h),
            for (final ComplaintFileStage t in file.timeline) _stage(t),
          ],
          if (file.evidence.isNotEmpty) ...<Widget>[
            SizedBox(height: 6.h),
            Wrap(
              spacing: 8.w,
              runSpacing: 4.h,
              children: <Widget>[for (final ComplaintEvidence e in file.evidence) _evidence(e, busy)],
            ),
            for (final ComplaintEvidence e in file.evidence)
              if (e.completed && e.isPicture && _shown.contains(e.address)) _picture(e.address),
          ],
        ],
      ),
    );
  }

  Widget _stage(ComplaintFileStage t) {
    return Padding(
      padding: EdgeInsets.only(bottom: 6.h),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Wrap(
            spacing: 6.w,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: <Widget>[
              Text(
                '${_riyadh(t.at)} · ${t.statusLabel} · ${t.actionLabel}',
                style: AppTheme.caption.copyWith(fontSize: 10.r, color: AppTheme.textPrimary),
              ),
              if (t.internal) _chip(kComplaintQueueInternal, AppTheme.tint, AppTheme.textSecondary),
            ],
          ),
          if (t.note.isNotEmpty) Text(t.note, textAlign: TextAlign.right, style: AppTheme.caption.copyWith(fontSize: 10.r, height: 1.6)),
        ],
      ),
    );
  }

  Widget _evidence(ComplaintEvidence e, bool busy) {
    final String name = e.name.isEmpty ? '#${e.ordinal}' : e.name;
    if (!e.completed) {
      return Text('$name ($kComplaintQueueUnfinished)', style: AppTheme.caption.copyWith(fontSize: 11.r));
    }
    return TextButton.icon(
      onPressed: busy
          ? null
          : e.isPicture
              ? () => setState(() {
                    _shown.add(e.address);
                    _drawn.add(e.address);
                  })
              : () => _openDocument(e),
      icon: Icon(e.isPicture ? Icons.image_outlined : Icons.picture_as_pdf_outlined, size: 16.r, color: AppTheme.accent),
      label: Text(name, style: TextStyle(fontSize: 11.r, color: AppTheme.accent)),
    );
  }

  /// One of the case's pictures, through Q8's file door: the moderator's own
  /// session, a five-minute address, never kept on disk.
  Widget _picture(String address) {
    return Padding(
      padding: EdgeInsets.only(top: 8.h),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(12.r),
        child: Image(
          image: PrivateImage(address, reads: _reads),
          width: double.infinity,
          fit: BoxFit.contain,
          loadingBuilder: (BuildContext ctx, Widget child, ImageChunkEvent? progress) => progress == null
              ? child
              : Container(
                  height: 160.h,
                  alignment: Alignment.center,
                  color: Colors.grey.shade100,
                  child: const CircularProgressIndicator(strokeWidth: 2),
                ),
          errorBuilder: (BuildContext ctx, Object error, StackTrace? stack) {
            // The file door refused the step-up: the gate, as a refused read is.
            if (_lapsed(error)) WidgetsBinding.instance.addPostFrameCallback((_) => _stepUp());
            return Container(
              height: 60.h,
              alignment: Alignment.center,
              color: Colors.grey.shade100,
              child: Text(kComplaintQueueFileFailed, style: TextStyle(fontSize: 12.r, color: AppTheme.textFaint)),
            );
          },
        ),
      ),
    );
  }

  /// A closed case is a record, not a work item: when it closed, how long it
  /// took, the action taken, and — once its file is read — the note the
  /// complainant was sent.
  Widget _closedRecord(QueuedComplaint c, ComplaintFile? file) {
    return Container(
      padding: EdgeInsets.all(12.r),
      decoration: BoxDecoration(
        color: AppTheme.tint,
        borderRadius: BorderRadius.circular(10.r),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          _kv('أُغلقت', c.closedAt == null ? '—' : _riyadh(c.closedAt)),
          _kv('مدة المعالجة', c.clock.isEmpty ? '—' : c.clock),
          _kv('الإجراء المتخذ', c.lastAction.label),
          if (file != null && file.resolutionNote.isNotEmpty) ...<Widget>[
            SizedBox(height: 6.h),
            Text(
              file.resolutionNote,
              textAlign: TextAlign.right,
              style: AppTheme.caption.copyWith(height: 1.7, color: AppTheme.textPrimary),
            ),
          ],
        ],
      ),
    );
  }

  Widget _actionPicker(QueuedComplaint c) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        Text(
          'الإجراء المتخذ *',
          textAlign: TextAlign.right,
          style: AppTheme.caption.copyWith(fontWeight: FontWeight.bold),
        ),
        SizedBox(height: 6.h),
        Container(
          padding: EdgeInsets.symmetric(horizontal: 10.r),
          decoration: BoxDecoration(
            border: Border.all(color: AppTheme.border),
            borderRadius: BorderRadius.circular(10.r),
          ),
          child: DropdownButtonHideUnderline(
            child: DropdownButton<ComplaintAction>(
              isExpanded: true,
              value: _pickedFor(c),
              hint: Text(kComplaintQueuePickAction, textAlign: TextAlign.right, style: AppTheme.caption.copyWith(fontSize: 12.r)),
              style: AppTheme.body.copyWith(fontSize: 12.r),
              items: ComplaintAction.values
                  .map((ComplaintAction a) => DropdownMenuItem<ComplaintAction>(
                        value: a,
                        child: Text(a.label, textAlign: TextAlign.right, style: TextStyle(fontSize: 12.r)),
                      ))
                  .toList(),
              onChanged: (ComplaintAction? a) {
                if (a == null) return;
                setState(() {
                  _actions[c.caseNumber] = a;
                  _rowError = null;
                });
              },
            ),
          ),
        ),
      ],
    );
  }

  /// [busy]: a move (or a file) of this case is out. The box takes no words then: they would be no draft for the next move, and
  /// the accept empties the box (they were wiped without a sign; the site disables its box while busy).
  Widget _noteBox(QueuedComplaint c, bool busy) {
    final TextEditingController note = _noteFor(c.caseNumber);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        Text(
          'ما يُسجَّل في السجل ويصل لمقدم الشكوى',
          textAlign: TextAlign.right,
          style: AppTheme.caption.copyWith(fontWeight: FontWeight.bold),
        ),
        SizedBox(height: 6.h),
        TextField(
          controller: note,
          readOnly: busy,
          maxLines: 3,
          // The note is bounded in CODE POINTS, which is what the route counts (`note` maxLength 1000, Ajv): the shared stop and a counter in the same unit, in place of the field's own
          // `maxLength`, which counts what a reader sees as one letter (a letter typed with its fatha passed it at twice the server's count). Pwr5-CPM, as goods' IN-2.
          inputFormatters: const <TextInputFormatter>[CodePointLimit(ComplaintQueueApi.noteMax)],
          textAlign: TextAlign.right,
          style: AppTheme.body.copyWith(fontSize: 12.r),
          onChanged: (_) {
            if (_rowError != null) setState(() => _rowError = null);
          },
          decoration: InputDecoration(
            counter: CodePointCounter(controller: note, max: ComplaintQueueApi.noteMax),
            hintText: 'يظهر هذا النص لمقدم الشكوى في شاشة متابعة شكواه.',
            hintStyle: AppTheme.caption.copyWith(fontSize: 10.r),
            border: OutlineInputBorder(
              borderRadius: BorderRadius.circular(10.r),
            ),
          ),
        ),
      ],
    );
  }

  Widget _buttons(QueuedComplaint c, bool busy) {
    return Wrap(
      spacing: 8.w,
      runSpacing: 8.h,
      children: <Widget>[
        if (c.status != ComplaintStatus.inReview) _button('بدء المعالجة', busy, false, () => _decide(c, ComplaintStatus.inReview)),
        if (c.status != ComplaintStatus.awaitingComplainant)
          _button('طلب إيضاح', busy, false, () => _decide(c, ComplaintStatus.awaitingComplainant)),
        _button('تمت المعالجة', busy, true, () => _decide(c, ComplaintStatus.resolved)),
        _button('إغلاق دون إجراء', busy, false, () => _decide(c, ComplaintStatus.rejected)),
      ],
    );
  }

  Widget _button(String label, bool busy, bool primary, VoidCallback onTap) {
    return SizedBox(
      height: 38.h,
      child: primary
          ? ElevatedButton(
              style: ElevatedButton.styleFrom(
                backgroundColor: AppTheme.accent,
                elevation: 0,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
              ),
              onPressed: busy ? null : onTap,
              child: Text(label, style: TextStyle(fontSize: 12.r, color: Colors.white)),
            )
          : OutlinedButton(
              style: OutlinedButton.styleFrom(
                side: BorderSide(color: AppTheme.accent),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
              ),
              onPressed: busy ? null : onTap,
              child: Text(label, style: TextStyle(fontSize: 12.r, color: AppTheme.accent)),
            ),
    );
  }

  Widget _kv(String label, String value, {bool ltr = false, VoidCallback? onTap}) {
    final TextStyle style = AppTheme.caption.copyWith(
      fontSize: 10.r,
      color: onTap == null ? AppTheme.textPrimary : AppTheme.accent,
      fontWeight: FontWeight.bold,
      decoration: onTap == null ? null : TextDecoration.underline,
    );
    final Widget text = Text(value, textAlign: TextAlign.left, style: style);
    final Widget shown = ltr ? Directionality(textDirection: TextDirection.ltr, child: text) : text;
    return Padding(
      padding: EdgeInsets.only(bottom: 3.h),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Text(label, style: AppTheme.caption.copyWith(fontSize: 10.r)),
          SizedBox(width: 8.w),
          Expanded(child: onTap == null ? shown : GestureDetector(onTap: onTap, child: shown)),
        ],
      ),
    );
  }

  /// A Riyadh wall-clock stamp, to the minute or the day, as the site prints
  /// the register's (Riyadh keeps UTC+3 all year).
  static String _riyadh(DateTime? at, {bool day = false}) {
    if (at == null) return '';
    final String s = at.toUtc().add(const Duration(hours: 3)).toIso8601String();
    return s.substring(0, day ? 10 : 16).replaceFirst('T', ' ');
  }
}

/// A complaint's PDF, full screen, from memory: leaving the page lets go of it.
class _PdfPage extends StatelessWidget {
  const _PdfPage({required this.name, required this.view});

  final String name;
  final Widget view;

  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: AppTheme.surface,
        appBar: AppTheme.appBar(context, name),
        body: SafeArea(top: false, child: view),
      );
}
