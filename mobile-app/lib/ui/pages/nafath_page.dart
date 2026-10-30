// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/models/company_model.dart';
import '../../data/nafath/nafath_gate.dart';
import '../../data/nafath/nafath_start.dart';
import '../../data/web_services/functions_api.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../logic/users_cubit/users_states.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';

/// "التوثيق عبر النفاذ الوطني" — where an account picks up the state's badge.
///
/// ## The client decides nothing
///
/// Not whether the feature is on, not which provider runs, not whether this
/// account is already verified. It asks the server for a URL and goes there —
/// `nafathStart` on the Firestore build, T1 on the API build ([NafathStart]);
/// the badge is written on the server — by `nafathCallback` through the Admin
/// SDK, or by T2 and the worker behind it — and no client write can touch it.
/// Every refusal of the start on this screen is the server's, rendered in
/// Arabic by [nafathMessage]; a sign-in that has ended is said in the
/// sign-in's own words on the API build, which refuses by itself, before
/// anything is sent, when it holds no session ([ApiNafathStart]). The web half
/// is `webapp/src/components/me/NafathPanel.tsx` and the two say the same
/// words, but two: a token stale by the clock whose refresh is refused, which
/// the site says in the refresh's own refusal (session_revoked's sentence for
/// an ended session) and this page as ApiClient's `unauthenticated` — the
/// app's teardown then says the refusal's own over the welcome screen; and a
/// 401 that carries no sign-in code — a page from something in front of the
/// API, or the envelope with no code — which this page says as start_failed's
/// sentence and the site as `internal`'s, «حدث خطأ غير متوقع، برجاء المحاولة
/// مرة أخرى» (its panel takes any 401 into apiMessage).
///
/// ## Why there is a "تحديث" button
///
/// Nafath is a redirect flow that ends on the **web**: `nafathCallback` (T2 on
/// the API build) sends the browser to `mokawlon.com/me/nafath?nafath=…`,
/// because that redirect URI is the one that will be registered with Elm and it
/// cannot be a custom app scheme without their agreement. So the phone leaves
/// for a browser and comes back with nothing to hand it.
///
/// Rather than guess, this screen re-reads the account document when the app
/// is resumed, and offers the same read as a button. One document read, only
/// when somebody has actually been away and come back.
class NafathPage extends StatefulWidget {
  const NafathPage({Key? key}) : super(key: key);

  @override
  State<NafathPage> createState() => _NafathPageState();
}

class _NafathPageState extends State<NafathPage> with WidgetsBindingObserver {
  /// Off until the document says otherwise — the same default the gate itself
  /// has, so a slow or failed read never words this screen as a blocker.
  NafathGate _gate = NafathGate.off;

  bool _starting = false;
  bool _refreshing = false;

  /// True once the browser has been opened, so the screen can say what to do
  /// next instead of leaving the user looking at the same button.
  bool _sentToNafath = false;

  String? _error;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _loadGate();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // Only after we sent them out, and only on the way back in. Refreshing on
    // every resume would bill a read for every notification glance.
    if (state == AppLifecycleState.resumed && _sentToNafath) _refresh();
  }

  /// Read lazily and only here — see [NafathConfig.fetch]. It costs one
  /// document, and only on the two screens whose wording depends on it.
  Future<void> _loadGate() async {
    final NafathGate gate = await NafathConfig.cached();
    if (!mounted) return;
    setState(() => _gate = gate);
  }

  Future<void> _start() async {
    if (_starting) return;
    setState(() {
      _starting = true;
      _error = null;
    });

    String? url;
    try {
      url = await NafathStart.choose().start();
    } on NafathStartFailure catch (e) {
      if (!mounted) return;
      setState(() {
        _starting = false;
        _error = e.message;
      });
      return;
    }

    if (!mounted) return;
    final bool opened = await openExternalUri(
      context,
      Uri.parse(url),
      failureMessage: 'تعذر فتح المتصفح لإكمال التوثيق.',
    );
    if (!mounted) return;
    setState(() {
      _starting = false;
      _sentToNafath = opened;
    });
  }

  /// Re-reads the account document, which is where the badge lands.
  Future<void> _refresh() async {
    if (_refreshing) return;
    final UsersCubit users = context.read<UsersCubit>();
    final String phone = users.currentUserModel?.phone ?? users.phone;
    if (phone.isEmpty) return;

    setState(() => _refreshing = true);
    try {
      await users.getCurrentUserData(phone);
    } catch (_) {
      // A failed refresh is not a failed verification. Say nothing and leave
      // the button; the badge is on the server either way.
    }
    if (!mounted) return;
    setState(() => _refreshing = false);
  }

  @override
  Widget build(BuildContext context) {
    final NafathCopy copy = NafathCopy.of(_gate);

    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        backgroundColor: AppTheme.surface,
        appBar: AppTheme.appBar(context, 'التوثيق عبر النفاذ الوطني'),
        body: SafeArea(
          top: false,
          // Rebuilds when `getCurrentUserData` emits, which is how the badge
          // appears without having to leave the screen and come back.
          child: BlocBuilder<UsersCubit, UserStates>(
            builder: (BuildContext context, UserStates state) {
              final UserModel? me =
                  context.read<UsersCubit>().currentUserModel;
              final bool verified = me?.nafathVerified ?? false;
              return ListView(
                padding: EdgeInsets.fromLTRB(16.w, 16.h, 16.w, 24.h),
                children: verified ? _verified(me!) : _unverified(copy),
              );
            },
          ),
        ),
      ),
    );
  }

  List<Widget> _verified(UserModel me) {
    return <Widget>[
      Container(
        padding: EdgeInsets.all(16.r),
        decoration: BoxDecoration(
          color: AppTheme.tint,
          borderRadius: AppTheme.radius,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            Row(
              children: <Widget>[
                Icon(Icons.verified_user, color: AppTheme.accent, size: 22.r),
                SizedBox(width: 8.w),
                Expanded(
                  child: Text('هويتك موثقة عبر النفاذ الوطني',
                      style: AppTheme.sectionTitle),
                ),
              ],
            ),
            if (me.nafathVerifiedAt.isNotEmpty) ...<Widget>[
              SizedBox(height: 6.h),
              Text('بتاريخ ${me.nafathVerifiedAt.split(' ').first}',
                  style: AppTheme.caption),
            ],
            SizedBox(height: 12.h),
            Text(
              'لا نعرض رقم الهوية في أي شاشة، ولا يمكن لأي حساب — بما في ذلك '
              'حسابك — قراءته. المحفوظ لدينا هو أن الهيئة أكدت هويتك، لا الرقم '
              'نفسه.',
              style: AppTheme.caption.copyWith(height: 1.8),
            ),
          ],
        ),
      ),
    ];
  }

  List<Widget> _unverified(NafathCopy copy) {
    return <Widget>[
      Text(copy.title, style: AppTheme.title),
      SizedBox(height: 10.h),
      Text(copy.body, style: AppTheme.caption.copyWith(height: 1.8)),

      if (_error != null) ...<Widget>[
        SizedBox(height: 16.h),
        Container(
          width: double.infinity,
          padding: EdgeInsets.all(12.r),
          decoration: BoxDecoration(
            color: Colors.red.shade50,
            borderRadius: BorderRadius.circular(10.r),
          ),
          child: Text(_error!,
              style: AppTheme.caption.copyWith(color: Colors.red.shade700)),
        ),
      ],

      SizedBox(height: 20.h),
      SizedBox(
        height: 46.h,
        child: ElevatedButton(
          onPressed: _starting ? null : _start,
          style: ElevatedButton.styleFrom(
            backgroundColor: AppTheme.accent,
            shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(10.r)),
          ),
          child: Text(
            _starting ? 'جارٍ التحويل…' : copy.cta,
            style: TextStyle(
                fontSize: 14.r,
                fontWeight: FontWeight.bold,
                color: Colors.white),
          ),
        ),
      ),

      if (_sentToNafath) ...<Widget>[
        SizedBox(height: 14.h),
        Text(
          'بعد إتمام التوثيق في المتصفح، عد إلى التطبيق واضغط «تحديث».',
          style: AppTheme.caption.copyWith(height: 1.8),
        ),
        SizedBox(height: 8.h),
        SizedBox(
          height: 44.h,
          child: OutlinedButton(
            onPressed: _refreshing ? null : _refresh,
            style: OutlinedButton.styleFrom(
              shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(10.r)),
            ),
            child: Text(_refreshing ? 'جارٍ التحديث…' : 'تحديث',
                style: TextStyle(fontSize: 14.r, color: AppTheme.accent)),
          ),
        ),
      ],

      SizedBox(height: 22.h),
      Text(
        'سيتم تحويلك إلى النفاذ الوطني الموحد لتأكيد هويتك. لا نحتفظ برقم '
        'هويتك في أي شاشة عامة.',
        style: AppTheme.caption.copyWith(color: AppTheme.textFaint, height: 1.8),
      ),
    ];
  }
}
