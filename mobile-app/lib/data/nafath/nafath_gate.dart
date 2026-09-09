// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// النفاذ الوطني الموحد, on the phone.
///
/// The web half is `webapp/src/lib/nafath.ts` and the two must stay word for
/// word identical — `AGENTS.md` requires the same screens, the same validation
/// and the same Arabic in both front ends, and a verification that reads
/// differently depending on which one somebody opened is exactly the failure
/// that rule exists to prevent.
///
/// Nothing here decides anything. The badge is server-owned, the gate is a
/// server document, and `firestore.rules` enforces both. This file only decides
/// what to *say* and whether to show the introduction.

/// Whether publishing a property currently requires the badge.
@immutable
class NafathGate {
  const NafathGate({required this.requiredForPublishers});

  /// `/config/nafath.requiredForPublishers`. Absent or false means publishing
  /// is untouched, which is how the feature ships and how it will stay until
  /// Elm/TCC issue credentials.
  final bool requiredForPublishers;

  static const NafathGate off = NafathGate(requiredForPublishers: false);

  @override
  bool operator ==(Object other) =>
      other is NafathGate &&
      other.requiredForPublishers == requiredForPublishers;

  @override
  int get hashCode => requiredForPublishers.hashCode;
}

/// Reads [NafathGate] from `/config/nafath`, and remembers the Arabic.
class NafathConfig {
  const NafathConfig._();

  static const String _collection = 'config';
  static const String _document = 'nafath';

  /// Fetches the gate.
  ///
  /// Called **lazily** — when the property composer opens, or the verification
  /// screen does — never at launch. The overwhelming majority of sessions never
  /// publish anything, and a document read on every cold start to decide the
  /// wording of a screen nobody opened is a bill for nothing.
  ///
  /// Every failure path returns [NafathGate.off], the same discipline
  /// `AppVersionGate` follows and for a sharper reason: nobody carries the
  /// badge yet, so a gate that switched itself on during a Firestore hiccup
  /// would refuse every publisher on the platform at once.
  static Future<NafathGate> fetch({FirebaseFirestore? firestore}) async {
    try {
      final DocumentSnapshot<Map<String, dynamic>> snap =
          await (firestore ?? FirebaseFirestore.instance)
              .collection(_collection)
              .doc(_document)
              .get()
              .timeout(const Duration(seconds: 5));
      return decide(snap.exists ? snap.data() : null);
    } catch (e) {
      debugPrint('NafathConfig: gate unreadable, leaving publishing open: $e');
      return NafathGate.off;
    }
  }

  /// The one read this app makes, reused for the rest of the run.
  ///
  /// The banner is on the profile tab and the prompt fires after every sign-in,
  /// so an uncached read here would be a document on every visit to «حسابي»,
  /// forever, to decide the wording of one paragraph.
  ///
  /// Caching a *gate* is normally the mistake `wathq.js` records — a five
  /// minute cache made an emergency switch take five minutes to bite. It is
  /// safe here for one specific reason: this gate decides only what the screens
  /// SAY. What they are allowed to do is decided by `firestore.rules`, which
  /// reads `/config/nafath` itself on every write. A stale value can word a
  /// screen a session late; it can never let a publish through.
  static Future<NafathGate>? _inFlight;

  static Future<NafathGate> cached({FirebaseFirestore? firestore}) {
    return _inFlight ??= fetch(firestore: firestore);
  }

  /// Signing out drops it: the next account may be told something different,
  /// and a gate held across accounts is a fact about nobody.
  static void forget() => _inFlight = null;

  /// The decision, separated from the IO so every malformed shape is testable
  /// without a network. Mirrors `gateFrom` in `webapp/src/lib/nafath.ts`.
  @visibleForTesting
  static NafathGate decide(Map<String, dynamic>? config) {
    if (config == null) return NafathGate.off;
    // Exactly `true`. A string "true" typed into the Firebase console is not an
    // instruction to block every publisher — unlike `AppVersionGate`, which
    // tolerates a string because failing to parse there *disables* its gate.
    // Here a lenient parse would enable one.
    return NafathGate(requiredForPublishers: config['requiredForPublishers'] == true);
  }
}

/// What the banner, the prompt and the publish block say.
///
/// Two states, and the difference is not cosmetic: saying «التوثيق مطلوب للنشر»
/// while the gate is off would be the product lying about itself, because the
/// rules would let the write through.
@immutable
class NafathCopy {
  const NafathCopy._({
    required this.title,
    required this.body,
    required this.cta,
    required this.blocked,
  });

  final String title;
  final String body;
  final String cta;

  /// The refusal shown at publish time. Empty while the gate is off, because
  /// there is nothing being refused.
  final String blocked;

  factory NafathCopy.of(NafathGate gate) => gate.requiredForPublishers
      ? const NafathCopy._(
          title: 'التوثيق عبر النفاذ الوطني مطلوب',
          body: 'تشترط الهيئة العامة للعقار توثيق هوية كل من ينشر إعلاناً '
              'عقارياً عبر النفاذ الوطني الموحد. وثّق هويتك مرة واحدة لتتمكن '
              'من النشر.',
          cta: 'وثّق هويتك عبر النفاذ',
          blocked:
              'لا يمكن نشر إعلان عقاري قبل توثيق هويتك عبر النفاذ الوطني الموحد.',
        )
      : const NafathCopy._(
          title: 'وثّق هويتك عبر النفاذ الوطني',
          body: 'التوثيق عبر النفاذ الوطني الموحد يضيف علامة موثّق إلى حسابك، '
              'ويؤهلك لنشر الإعلانات العقارية عندما يبدأ العمل به.',
          cta: 'وثّق هويتك عبر النفاذ',
          blocked: '',
        );
}

/// The server's refusal vocabulary, in Arabic.
///
/// The keys are what `nafathStart` puts in its `HttpsError` message and what
/// `nafathCallback` puts in `?nafath=`. Transcribed rather than imported
/// because Dart and the function share no module — the same arrangement
/// `OtpErrorCode` already has, and `NAFATH_MESSAGE` in `webapp/src/lib/nafath.ts`
/// is the other copy. Change one, change all three.
const Map<String, String> kNafathMessages = <String, String>{
  'ok': 'تم توثيق هويتك عبر النفاذ الوطني بنجاح.',

  // The honest state today, and until the credentials exist. It must not read
  // like a fault on the user's side.
  'not_configured':
      'خدمة التوثيق عبر النفاذ الوطني غير متاحة حالياً. نعمل على استكمال الربط.',
  'too_many_attempts': 'حاولت كثيراً. انتظر قليلاً ثم أعد المحاولة.',

  // `nafathStart` could not open a transaction — Firestore blinked. The one
  // refusal on this list where trying again IS the right advice, so it says so
  // rather than borrowing the "we have not finished the integration" wording.
  'start_failed': 'تعذر بدء التوثيق. حاول مرة أخرى بعد قليل.',

  // The user pressed «إلغاء» on the consent screen. NOT an error, and showing
  // one for a choice somebody made deliberately reads as the product failing
  // at the moment it obeyed. See [isNafathFailure].
  'cancelled': 'أُلغي التوثيق. يمكنك المحاولة متى شئت.',

  'unknown_state': 'انتهت جلسة التوثيق. ابدأ من جديد.',
  'state_used': 'تم استخدام هذه الجلسة من قبل. ابدأ من جديد.',
  'state_expired': 'انتهت مهلة التوثيق. ابدأ من جديد.',
  'nonce_mismatch': 'تعذر التحقق من جلسة التوثيق. ابدأ من جديد.',
  'bad_request': 'طلب غير مكتمل.',
  'bad_code': 'تعذر التحقق من استجابة النفاذ.',

  // The claims came back carrying nothing readable as رقم الهوية.
  'no_identity': 'لم نستلم رقم هوية صالحاً من النفاذ الوطني.',

  // One identity, one account — what the reverse index exists for.
  'identity_taken':
      'هذه الهوية موثقة على حساب آخر. لا يمكن توثيق أكثر من حساب بهوية واحدة.',

  'error': 'تعذر إكمال التوثيق. حاول مرة أخرى.',
};

/// Whether an outcome should be drawn as a failure.
///
/// `ok` and `cancelled` are the two that must not be: one succeeded and the
/// other is what the user asked for. Everything else went wrong.
bool isNafathFailure(String? code) {
  if (code == null || code.isEmpty) return false;
  return code != 'ok' && code != 'cancelled';
}

/// Turns a server code into Arabic. An unknown code is still an error, never a
/// raw identifier put in front of somebody.
String nafathMessage(String? code) {
  if (code == null || code.isEmpty) return '';
  return kNafathMessages[code] ?? kNafathMessages['error']!;
}

/// Whether the post-sign-in introduction should appear, and remembering that it
/// should not.
///
/// The dismissal is deliberately **device-local** rather than a field on
/// `users/{phone}`: it is a display preference, not a security fact, and
/// putting it on the user document would mean widening an update rule that is
/// narrow for good reason. Being asked again on a new phone is correct.
///
/// Note what dismissing does NOT do: the banner and the red dot stay. The
/// prompt is the introduction, not the reminder.
class NafathPromptPrefs {
  const NafathPromptPrefs._();

  static String _foreverKey(String phone) => 'nafathPromptOff|$phone';

  /// In-memory, so it lasts exactly one run of the app — the phone's equivalent
  /// of the web's `sessionStorage`. Killing and reopening the app asks again,
  /// which is the behaviour «تخطٍّ الآن» promises.
  static final Set<String> _skippedThisRun = <String>{};

  /// PURE, and the mirror of `shouldPrompt` in `webapp/src/lib/nafath.ts`.
  @visibleForTesting
  static bool shouldPrompt({
    required bool verified,
    required bool dismissedForever,
    required bool dismissedThisRun,
  }) {
    if (verified) return false;
    if (dismissedForever) return false;
    if (dismissedThisRun) return false;
    return true;
  }

  /// Reads both dismissals. A preferences read that throws must never cost
  /// anybody a screen, so failure means "not dismissed" — the prompt simply
  /// appears, and it is skippable.
  static Future<bool> shouldShow({
    required String phone,
    required bool verified,
    SharedPreferences? prefs,
  }) async {
    if (verified || phone.isEmpty) return false;
    bool forever = false;
    try {
      final SharedPreferences p = prefs ?? await SharedPreferences.getInstance();
      forever = p.getBool(_foreverKey(phone)) ?? false;
    } catch (e) {
      debugPrint('NafathPromptPrefs: unreadable, showing the prompt: $e');
    }
    return shouldPrompt(
      verified: verified,
      dismissedForever: forever,
      dismissedThisRun: _skippedThisRun.contains(phone),
    );
  }

  /// «تخطٍّ الآن» — gone until the app is opened again.
  static void skipThisRun(String phone) => _skippedThisRun.add(phone);

  /// «لا تظهر هذه الرسالة مرة أخرى» — gone on this device.
  static Future<void> neverAgain(String phone, {SharedPreferences? prefs}) async {
    _skippedThisRun.add(phone);
    try {
      final SharedPreferences p = prefs ?? await SharedPreferences.getInstance();
      await p.setBool(_foreverKey(phone), true);
    } catch (e) {
      debugPrint('NafathPromptPrefs: could not remember the dismissal: $e');
    }
  }

  /// For tests, which must not leak a skip from one case into the next.
  @visibleForTesting
  static void resetForTest() => _skippedThisRun.clear();
}
