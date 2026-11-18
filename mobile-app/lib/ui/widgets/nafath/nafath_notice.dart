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
import '../../../data/nafath/nafath_mfa.dart';
import 'nafath_verify_sheet.dart';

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
                onPressed: () => showNafathVerifySheet(context, gate: gate, onVerified: readMeAgain(context)),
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

/// Reads the account again once Nafath has verified it, so the badge and the banner change on every page that shows
/// them. Built from [context] while it is mounted; safe to call after the sheet has closed.
Future<void> Function() readMeAgain(BuildContext context) {
  final UsersCubit users = context.read<UsersCubit>();
  return () async {
    final String? phone = users.currentUserModel?.phone;
    if (phone == null || phone.isEmpty) return;
    try {
      await users.getCurrentUserData(phone);
    } catch (_) {}
  };
}

/// The introduction (owner, 18 Nov 2026: on every open of the app while the account is not verified): the Nafath sheet
/// opened on its first step, «توثيق الآن» or «لاحقًا». «لاحقًا» closes it until the app is opened again, or comes back
/// after [kNafathAskAgainAfter] in the background ([NafathPromptWhenShown]). Neither removes [NafathBanner] or the red dot.
class NafathPromptSheet extends StatelessWidget {
  const NafathPromptSheet({Key? key, required this.phone, required this.gate, this.resume}) : super(key: key);

  final String phone;
  final NafathGate gate;
  final NafathAttempt? resume;

  @override
  Widget build(BuildContext context) =>
      NafathVerifySheet(intro: true, gate: gate, resume: resume, onVerified: readMeAgain(context));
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

  NafathAttempt? _promptResume;

  /// Shows [NafathPromptSheet] if it is owed, now or once this page is the one on top again, and does nothing otherwise.
  ///
  /// Owed to a signed-in account that is not verified, when the server offers Nafath in the app: `GET /nafath/mfa/current`
  /// answers 503 when it does not, and any failure to ask is read the same way (nothing is shown). The same read hands
  /// back a live number, so an app closed while its number was up reopens on it.
  Future<void> askNafathPrompt({required String phone, required bool verified}) async {
    if (verified || phone.isEmpty || !mounted) return;
    final NafathAttempt? live;
    try {
      live = await NafathMfa.choose().current();
    } on NafathMfaFailure catch (_) {
      return;
    }
    if (!mounted) return;
    final NafathGate gate = await NafathConfig.cached();
    if (!mounted) return;

    _promptPhone = phone;
    _promptOwed = gate;
    _promptResume = live;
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
      unawaited(presentNafathPrompt(context, phone: _promptPhone, gate: gate, resume: _promptResume));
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
  NafathAttempt? resume,
}) =>
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppTheme.card,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20.r)),
      ),
      builder: (_) => NafathPromptSheet(phone: phone, gate: gate, resume: resume),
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
