// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/company_model.dart';
import '../../../data/nafath/nafath_gate.dart';
import '../../../logic/users_cubit/user_cubit.dart';
import '../../../logic/users_cubit/users_states.dart';
import '../../../styles/app_theme.dart';
import '../../pages/nafath_page.dart';

// Three surfaces for one fact, and the differences between them are the point.
// The web half is `webapp/src/components/me/NafathNotice.tsx` and the Arabic
// in both must stay identical.

/// The standing reminder, on the profile.
///
/// **Not dismissible**, unlike [NafathPromptSheet]: it is the state of the
/// account rather than a message about it. Hiding it and then refusing the
/// account at publish time would be the unkind way to tell somebody.
///
/// Draws nothing once the badge exists.
class NafathBanner extends StatelessWidget {
  const NafathBanner({
    Key? key,
    required this.verified,
    required this.gate,
  }) : super(key: key);

  final bool verified;
  final NafathGate gate;

  @override
  Widget build(BuildContext context) {
    if (verified) return const SizedBox.shrink();
    final NafathCopy copy = NafathCopy.of(gate);

    return Container(
      margin: EdgeInsets.only(bottom: 12.h),
      padding: EdgeInsets.all(14.r),
      decoration: BoxDecoration(
        color: Colors.orange.shade50,
        borderRadius: AppTheme.radius,
        border: Border.all(color: Colors.orange.shade200),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Row(
            children: <Widget>[
              Icon(Icons.gpp_maybe_outlined,
                  color: Colors.orange.shade800, size: 20.r),
              SizedBox(width: 8.w),
              Expanded(child: Text(copy.title, style: AppTheme.sectionTitle)),
              if (copy.soon) const NafathSoonPill(),
            ],
          ),
          SizedBox(height: 6.h),
          Text(copy.body, style: AppTheme.caption.copyWith(height: 1.8)),
          if (!copy.soon) ...<Widget>[
            SizedBox(height: 10.h),
            Align(
              alignment: AlignmentDirectional.centerStart,
              child: TextButton(
                key: const ValueKey<String>('nafathCta'),
                onPressed: () => Navigator.of(context).push(
                  MaterialPageRoute<void>(
                      builder: (_) => const NafathPage()),
                ),
                child: Text(copy.cta,
                    style: TextStyle(
                        fontSize: 13.r,
                        fontWeight: FontWeight.bold,
                        color: AppTheme.accent)),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// «قريبًا»: the word that says Nafath is not open yet ([kNafathComingSoon]), on the card and on the sheet.
class NafathSoonPill extends StatelessWidget {
  const NafathSoonPill({Key? key}) : super(key: key);

  @override
  Widget build(BuildContext context) {
    return Container(
      key: const ValueKey<String>('nafathSoon'),
      padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 3.h),
      decoration: BoxDecoration(
        color: Colors.orange.shade100,
        borderRadius: BorderRadius.circular(20.r),
      ),
      child: Text(kNafathSoonWord,
          style: TextStyle(
              fontSize: 11.r,
              fontWeight: FontWeight.bold,
              color: Colors.orange.shade900)),
    );
  }
}

/// The introduction, shown once after signing in, and skippable twice over.
///
/// «تخطٍّ الآن» dismisses it until the app is opened again; the checkbox
/// dismisses it for good on this device. Neither removes [NafathBanner] or the
/// red dot — the prompt is the introduction, not the reminder.
///
/// Asked for with [NafathPromptWhenShown.askNafathPrompt], which does the
/// preference read first so a user who turned it off never sees it flash, and
/// opens it only over the page that asked for it.
class NafathPromptSheet extends StatefulWidget {
  const NafathPromptSheet({
    Key? key,
    required this.phone,
    required this.gate,
  }) : super(key: key);

  final String phone;
  final NafathGate gate;

  @override
  State<NafathPromptSheet> createState() => _NafathPromptSheetState();
}

class _NafathPromptSheetState extends State<NafathPromptSheet> {
  bool _never = false;

  Future<void> _close() async {
    if (_never) {
      await NafathPromptPrefs.neverAgain(widget.phone);
    } else {
      NafathPromptPrefs.skipThisRun(widget.phone);
    }
    if (!mounted) return;
    Navigator.of(context).maybePop();
  }

  @override
  Widget build(BuildContext context) {
    final NafathCopy copy = NafathCopy.of(widget.gate);

    return Directionality(
      textDirection: TextDirection.rtl,
      child: Padding(
        padding: EdgeInsets.fromLTRB(20.w, 20.h, 20.w, 24.h),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            Row(
              children: <Widget>[
                Expanded(child: Text(copy.title, style: AppTheme.title)),
                if (copy.soon) const NafathSoonPill(),
              ],
            ),
            SizedBox(height: 10.h),
            Text(copy.body, style: AppTheme.caption.copyWith(height: 1.9)),
            SizedBox(height: 20.h),
            if (!copy.soon) SizedBox(
              height: 46.h,
              child: ElevatedButton(
                key: const ValueKey<String>('nafathCta'),
                onPressed: () {
                  // Skipping for this run either way: they have seen it, and
                  // being asked again on the way back from the browser would be
                  // the app nagging about the thing it just sent them to do.
                  NafathPromptPrefs.skipThisRun(widget.phone);
                  Navigator.of(context).pop();
                  Navigator.of(context).push(
                    MaterialPageRoute<void>(
                        builder: (_) => const NafathPage()),
                  );
                },
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppTheme.accent,
                  shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(10.r)),
                ),
                child: Text(copy.cta,
                    style: TextStyle(
                        fontSize: 14.r,
                        fontWeight: FontWeight.bold,
                        color: Colors.white)),
              ),
            ),
            if (!copy.soon) SizedBox(height: 6.h),
            InkWell(
              onTap: () => setState(() => _never = !_never),
              child: Padding(
                padding: EdgeInsets.symmetric(vertical: 8.h),
                child: Row(
                  children: <Widget>[
                    Checkbox(
                      value: _never,
                      onChanged: (bool? v) =>
                          setState(() => _never = v ?? false),
                    ),
                    Expanded(
                      child: Text('لا تظهر هذه الرسالة مرة أخرى',
                          style: AppTheme.caption),
                    ),
                  ],
                ),
              ),
            ),
            SizedBox(
              height: 44.h,
              child: OutlinedButton(
                onPressed: _close,
                style: OutlinedButton.styleFrom(
                  shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(10.r)),
                ),
                child: Text('تخطٍّ الآن',
                    style: TextStyle(
                        fontSize: 14.r, color: AppTheme.textSecondary)),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// The page that asks for [NafathPromptSheet] (the home shell), and opens it only while that page is the one on top.
///
/// A cold start from a notification opens the tapped page (a chat) over the shell while the profile is still loading,
/// and the sheet, which waits for the profile, opened over the chat (general, 15 Nov 2026). Now, a page covering the
/// one that asked keeps the sheet waiting, and it opens the moment that page is closed. [ModalRoute.isCurrentOf],
/// read in [didChangeDependencies], is what tells the page: it turns false the moment a page is pushed over it, before
/// any of it is drawn, and true again on the pop. Once per ask.
mixin NafathPromptWhenShown<T extends StatefulWidget> on State<T> {
  String _promptPhone = '';
  NafathGate? _promptOwed;
  bool _promptQueued = false;

  /// Shows [NafathPromptSheet] if it is owed, now or once this page is the one on top again, and does nothing otherwise.
  ///
  /// Reads the preference **before** presenting anything, so a user who chose
  /// «لا تظهر هذه الرسالة مرة أخرى» never sees a flash of it. The gate read is
  /// deliberately after that check: somebody who dismissed it costs no document
  /// at all.
  Future<void> askNafathPrompt({required String phone, required bool verified}) async {
    final bool show = await NafathPromptPrefs.shouldShow(phone: phone, verified: verified);
    if (!show || !mounted) return;

    final NafathGate gate = await NafathConfig.cached();
    if (!mounted) return;

    _promptPhone = phone;
    _promptOwed = gate;
    _openWhenOnTop();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    // Read on every call, so the page hears each time a page is pushed over it or popped off it.
    if (ModalRoute.isCurrentOf(context) ?? true) _openWhenOnTop();
  }

  bool get _onTop => ModalRoute.isCurrentOf(context) ?? true;

  void _openWhenOnTop() {
    if (_promptOwed == null || _promptQueued || !_onTop) return;
    _promptQueued = true;
    // After the frame: didChangeDependencies runs inside a build, and a route is not pushed from one.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _promptQueued = false;
      final NafathGate? gate = _promptOwed;
      if (gate == null || !mounted || !_onTop) return;
      _promptOwed = null;
      unawaited(presentNafathPrompt(context, phone: _promptPhone, gate: gate));
    });
    // The frame the callback waits for, when the ask lands with no frame coming.
    WidgetsBinding.instance.ensureVisualUpdate();
  }
}

/// [NafathPromptSheet] itself, over [context]'s page. Asked for through [NafathPromptWhenShown.askNafathPrompt].
Future<void> presentNafathPrompt(
  BuildContext context, {
  required String phone,
  required NafathGate gate,
}) =>
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppTheme.card,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20.r)),
      ),
      builder: (_) => NafathPromptSheet(phone: phone, gate: gate),
    );

/// A profile banner that fetches its own gate, so the profile page does not
/// have to hold one. One document per app run at most — see
/// [NafathConfig.cached] — and none at all for a verified account, which never
/// reaches the fetch.
class NafathBannerLoader extends StatefulWidget {
  const NafathBannerLoader({Key? key, required this.verified}) : super(key: key);

  final bool verified;

  @override
  State<NafathBannerLoader> createState() => _NafathBannerLoaderState();
}

class _NafathBannerLoaderState extends State<NafathBannerLoader> {
  NafathGate? _gate;

  @override
  void initState() {
    super.initState();
    if (!widget.verified) _load();
  }

  Future<void> _load() async {
    final NafathGate gate = await NafathConfig.cached();
    if (!mounted) return;
    setState(() => _gate = gate);
  }

  @override
  Widget build(BuildContext context) {
    if (widget.verified) return const SizedBox.shrink();
    // Nothing until the gate lands. The two wordings differ, and drawing the
    // softer one and swapping it a moment later reads as the app changing its
    // mind about whether the account may publish.
    final NafathGate? gate = _gate;
    if (gate == null) return const SizedBox.shrink();
    return NafathBanner(verified: false, gate: gate);
  }
}

/// A red dot over the «حسابي» tab icon while the account has no النفاذ badge.
///
/// The site's equivalent is the dot on the header's account link, driven by the
/// `mokawlon_nafath` cookie; here the account document is already in the cubit,
/// so the dot costs nothing at all — no read, no listener.
///
/// Deliberately NOT suppressed by dismissing the prompt. «تخطٍّ الآن» silences
/// the introduction, not the fact.
class NafathTabDot extends StatelessWidget {
  const NafathTabDot({Key? key, required this.child}) : super(key: key);

  final Widget child;

  @override
  Widget build(BuildContext context) {
    return BlocBuilder<UsersCubit, UserStates>(
      buildWhen: (UserStates previous, UserStates current) =>
          current is UserDataStates,
      builder: (BuildContext context, UserStates state) {
        final UserModel? me = context.read<UsersCubit>().currentUserModel;
        // A guest has no account to verify, and an account still loading is
        // not yet known to be unverified — neither earns a dot.
        if (me == null || me.nafathVerified) return child;

        return Stack(
          clipBehavior: Clip.none,
          children: <Widget>[
            child,
            PositionedDirectional(
              top: -1.h,
              start: -2.w,
              child: Container(
                width: 8.r,
                height: 8.r,
                decoration: BoxDecoration(
                  color: Colors.red.shade600,
                  shape: BoxShape.circle,
                  border: Border.all(color: Colors.white, width: 1.5.r),
                ),
              ),
            ),
          ],
        );
      },
    );
  }
}
