// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../data/nafath/nafath_gate.dart';
import '../../../data/nafath/nafath_mfa.dart';
import '../../../styles/app_theme.dart';
import '../latin_digits_formatter.dart';

/// The Nafath sheet: the introduction (when [intro]), the national id, the number to pick in تطبيق نفاذ with its
/// countdown, and the word it ends on. The same sheet opens on the home (the introduction) and from the property form's
/// last step and «حسابي» (straight to the id). Pops with true once the account is verified.
class NafathVerifySheet extends StatefulWidget {
  const NafathVerifySheet({
    Key? key,
    this.intro = false,
    this.gate = NafathGate.off,
    this.resume,
    this.onVerified,
    this.why,
    this.pollEvery = const Duration(seconds: 3),
  }) : super(key: key);

  final bool intro;
  final NafathGate gate;

  /// Why the sheet opened, said on the national id's step: a door that publishes or contacts asked first
  /// ([requireNafath], kNafathFirstLine). Null from the home, «حسابي» and the property form, which say it themselves.
  final String? why;

  /// A live attempt to show again (the app was closed while its number was up).
  final NafathAttempt? resume;

  /// Called once on verified, to read the account again so the badge shows everywhere.
  final Future<void> Function()? onVerified;

  final Duration pollEvery;

  @override
  State<NafathVerifySheet> createState() => _NafathVerifySheetState();
}

enum _Phase { intro, id, number, done, failed }

class _NafathVerifySheetState extends State<NafathVerifySheet> with WidgetsBindingObserver {
  late _Phase _phase;
  final TextEditingController _id = TextEditingController();
  final NafathMfa _mfa = NafathMfa.choose();
  NafathAttempt? _attempt;
  String? _error;
  String _failure = 'error';
  bool _sending = false;
  bool _polling = false;
  bool _foreground = true;
  Timer? _poll;
  Timer? _tick;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    final NafathAttempt? resume = widget.resume;
    if (resume != null && resume.open) {
      _show(resume);
    } else {
      _phase = widget.intro ? _Phase.intro : _Phase.id;
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _poll?.cancel();
    _tick?.cancel();
    _id.dispose();
    super.dispose();
  }

  // The server is asked only while the sheet is on screen and the app is in front; back in front, at once.
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    _foreground = state == AppLifecycleState.resumed;
    if (_foreground && _phase == _Phase.number) unawaited(_ask());
  }

  void _show(NafathAttempt a) {
    _attempt = a;
    _phase = _Phase.number;
    _poll?.cancel();
    _tick?.cancel();
    _poll = Timer.periodic(widget.pollEvery, (_) => _ask());
    _tick = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted) setState(() {});
    });
  }

  void _end(_Phase phase, [String failure = 'error']) {
    _poll?.cancel();
    _tick?.cancel();
    setState(() {
      _phase = phase;
      _failure = failure;
    });
  }

  Future<void> _ask() async {
    final NafathAttempt? a = _attempt;
    if (a == null || _polling || !_foreground || !mounted || _phase != _Phase.number) return;
    _polling = true;
    try {
      final NafathAttempt next = await _mfa.poll(a.id);
      if (!mounted || _phase != _Phase.number) return;
      _land(next);
    } on NafathMfaFailure catch (_) {
      // A poll that did not land is asked again on the next tick; the server closes the attempt in its time.
    } finally {
      _polling = false;
    }
  }

  void _land(NafathAttempt next) {
    if (next.status == 'verified') {
      _end(_Phase.done);
      unawaited(widget.onVerified?.call());
    } else if (next.open) {
      setState(() => _attempt = next);
      // Well past its time with no word: said as expired here too (the server closes it as well). Only while it waits for
      // the person: once Nafath approved (`binding`), the person is done and the server finishes on its own clock, so an
      // approval is never told it expired (the owner, 19 Nov 2026: «the sheet does not go»).
      if (next.status == 'waiting' && DateTime.now().isAfter(next.expiresAt.add(const Duration(seconds: 90)))) {
        _end(_Phase.failed, 'expired');
      }
    } else {
      _end(_Phase.failed, next.status);
    }
  }

  Future<void> _send() async {
    final String id = _id.text.trim();
    if (!nafathIdLooksValid(id)) {
      setState(() => _error = nafathMfaMessage('invalid_national_id'));
      return;
    }
    setState(() {
      _sending = true;
      _error = null;
    });
    try {
      final NafathAttempt a = await _mfa.start(id);
      if (!mounted) return;
      _id.clear();
      if (a.status == 'verified') {
        _end(_Phase.done);
        unawaited(widget.onVerified?.call());
      } else if (a.open) {
        setState(() => _show(a));
      } else {
        _end(_Phase.failed, a.status);
      }
    } on NafathMfaFailure catch (e) {
      if (!mounted) return;
      if (e.code == 'already_verified') {
        _end(_Phase.done);
        unawaited(widget.onVerified?.call());
      } else {
        setState(() => _error = nafathMfaMessage(e.code));
      }
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  Future<void> _openNafath() async {
    bool opened = false;
    try {
      opened = await launchUrl(Uri.parse('nafath://'), mode: LaunchMode.externalApplication);
    } catch (_) {}
    if (!opened && mounted) {
      ScaffoldMessenger.maybeOf(context)?.showSnackBar(
          const SnackBar(content: Text('افتح تطبيق نفاذ على جوالك واختر الرقم الظاهر هنا.')));
    }
  }

  Widget _primary(String key, String label, VoidCallback? onPressed) => SizedBox(
        height: 46.h,
        child: ElevatedButton(
          key: ValueKey<String>(key),
          onPressed: onPressed,
          style: ElevatedButton.styleFrom(
            backgroundColor: AppTheme.accent,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
          ),
          child: Text(label, style: TextStyle(fontSize: 14.r, fontWeight: FontWeight.bold, color: Colors.white)),
        ),
      );

  Widget _secondary(String key, String label, VoidCallback onPressed) => SizedBox(
        height: 44.h,
        child: OutlinedButton(
          key: ValueKey<String>(key),
          onPressed: onPressed,
          style: OutlinedButton.styleFrom(shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r))),
          child: Text(label, style: TextStyle(fontSize: 14.r, color: AppTheme.textSecondary)),
        ),
      );

  void _close([bool verified = false]) => Navigator.of(context).maybePop(verified);

  String _left() {
    final Duration d = (_attempt?.expiresAt ?? DateTime.now()).difference(DateTime.now());
    if (d.isNegative) return '0:00';
    return '${d.inMinutes}:${(d.inSeconds % 60).toString().padLeft(2, '0')}';
  }

  List<Widget> _intro() {
    final NafathCopy copy = NafathCopy.of(widget.gate, soon: false);
    return <Widget>[
      Text(copy.title, style: AppTheme.title),
      SizedBox(height: 10.h),
      Text(copy.body, style: AppTheme.caption.copyWith(height: 1.9)),
      SizedBox(height: 20.h),
      _primary('nafathCta', 'توثيق الآن', () => setState(() => _phase = _Phase.id)),
      SizedBox(height: 8.h),
      _secondary('nafathLater', 'لاحقًا', _close),
    ];
  }

  List<Widget> _idStep() => <Widget>[
        Text('التوثيق عبر النفاذ الوطني', style: AppTheme.title),
        SizedBox(height: 8.h),
        if (widget.why != null) ...<Widget>[
          Text(widget.why!, key: const ValueKey<String>('nafathWhy'), style: AppTheme.body.copyWith(height: 1.8)),
          SizedBox(height: 8.h),
        ],
        Text('اكتب رقم الهوية الوطنية أو الإقامة، وسيصلك طلب في تطبيق نفاذ لتختار فيه الرقم الذي يظهر هنا.',
            style: AppTheme.caption.copyWith(height: 1.8)),
        SizedBox(height: 14.h),
        TextField(
          key: const ValueKey<String>('nafathId'),
          controller: _id,
          keyboardType: TextInputType.number,
          textDirection: TextDirection.ltr,
          maxLength: 10,
          enabled: !_sending,
          inputFormatters: <TextInputFormatter>[const LatinDigitsFormatter(), FilteringTextInputFormatter.digitsOnly],
          decoration: InputDecoration(
            labelText: 'رقم الهوية أو الإقامة',
            counterText: '',
            errorText: _error,
            errorMaxLines: 3,
            border: OutlineInputBorder(borderRadius: BorderRadius.circular(10.r)),
          ),
          onSubmitted: (_) => _send(),
        ),
        SizedBox(height: 14.h),
        _primary('nafathSend', _sending ? 'جارٍ الإرسال…' : 'إرسال الطلب إلى نفاذ', _sending ? null : _send),
        SizedBox(height: 8.h),
        _secondary('nafathLater', 'إلغاء', _close),
      ];

  List<Widget> _number() {
    final NafathAttempt a = _attempt!;
    final bool binding = a.status == 'binding';
    // Approved: the person is done in تطبيق نفاذ, so the number and «فتح تطبيق نفاذ» go and only the finishing line stays
    // while the server binds. A tester id on the test server lands here straight from «إرسال الطلب إلى نفاذ», never on a
    // number nobody can pick (the owner, 7 Dec 2026: «the test nafath sheets should not apear for test codes»).
    if (binding) {
      return <Widget>[
        SizedBox(height: 8.h),
        Center(
          child: SizedBox(
            key: const ValueKey<String>('nafathBinding'),
            width: 40.r,
            height: 40.r,
            child: CircularProgressIndicator(color: AppTheme.accent),
          ),
        ),
        SizedBox(height: 16.h),
        Text('تمت الموافقة، جارٍ إكمال التوثيق…',
            key: const ValueKey<String>('nafathWaiting'), textAlign: TextAlign.center, style: AppTheme.body),
        SizedBox(height: 18.h),
        _secondary('nafathLater', 'إغلاق', _close),
      ];
    }
    return <Widget>[
      Text('افتح تطبيق نفاذ واختر الرقم', style: AppTheme.title, textAlign: TextAlign.center),
      SizedBox(height: 16.h),
      Center(
        child: Container(
          key: const ValueKey<String>('nafathNumber'),
          width: 120.r,
          height: 120.r,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: AppTheme.accent.withValues(alpha: 0.08),
            shape: BoxShape.circle,
            border: Border.all(color: AppTheme.accent, width: 2.r),
          ),
          child: Text(a.random,
              textDirection: TextDirection.ltr,
              style: TextStyle(fontSize: 48.r, fontWeight: FontWeight.bold, color: AppTheme.accent)),
        ),
      ),
      SizedBox(height: 14.h),
      Text(
        'ينتهي الطلب خلال ${_left()}',
        key: const ValueKey<String>('nafathWaiting'),
        textAlign: TextAlign.center,
        style: AppTheme.caption,
      ),
      SizedBox(height: 18.h),
      _primary('nafathOpenApp', 'فتح تطبيق نفاذ', _openNafath),
      SizedBox(height: 8.h),
      _secondary('nafathLater', 'إغلاق', _close),
    ];
  }

  List<Widget> _done() => <Widget>[
        Icon(Icons.verified, color: Colors.green.shade700, size: 56.r),
        SizedBox(height: 10.h),
        Text('تم توثيق هويتك عبر نفاذ', key: const ValueKey<String>('nafathDone'),
            style: AppTheme.title, textAlign: TextAlign.center),
        SizedBox(height: 6.h),
        Text('تظهر علامة «موثّق عبر نفاذ» على حسابك، ويمكنك الآن النشر والتواصل على المنصة.',
            style: AppTheme.caption.copyWith(height: 1.8), textAlign: TextAlign.center),
        SizedBox(height: 18.h),
        _primary('nafathFinish', 'تم', () => _close(true)),
      ];

  List<Widget> _failed() => <Widget>[
        Icon(Icons.error_outline, color: Colors.orange.shade800, size: 48.r),
        SizedBox(height: 10.h),
        Text(nafathMfaMessage(_failure), key: const ValueKey<String>('nafathFailed'),
            style: AppTheme.body.copyWith(height: 1.8), textAlign: TextAlign.center),
        SizedBox(height: 18.h),
        if (_failure != 'identity_taken' && _failure != 'identity_mismatch') ...<Widget>[
          _primary('nafathRetry', 'حاول مرة أخرى', () => setState(() {
                _attempt = null;
                _error = null;
                _phase = _Phase.id;
              })),
          SizedBox(height: 8.h),
        ],
        _secondary('nafathLater', 'إغلاق', _close),
      ];

  @override
  Widget build(BuildContext context) {
    final List<Widget> body = switch (_phase) {
      _Phase.intro => _intro(),
      _Phase.id => _idStep(),
      _Phase.number => _number(),
      _Phase.done => _done(),
      _Phase.failed => _failed(),
    };
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Padding(
        padding: EdgeInsets.fromLTRB(20.w, 20.h, 20.w, 24.h + MediaQuery.of(context).viewInsets.bottom),
        child: SingleChildScrollView(
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: body),
        ),
      ),
    );
  }
}

/// [NafathVerifySheet] over [context]'s page. Answers whether the account came out verified.
Future<bool> showNafathVerifySheet(
  BuildContext context, {
  bool intro = false,
  NafathGate gate = NafathGate.off,
  NafathAttempt? resume,
  Future<void> Function()? onVerified,
  String? why,
}) async =>
    await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppTheme.card,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20.r))),
      builder: (_) => NafathVerifySheet(intro: intro, gate: gate, resume: resume, onVerified: onVerified, why: why),
    ) ??
    false;
