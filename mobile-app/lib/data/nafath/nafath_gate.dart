// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

import '../api/api_client.dart';


// النفاذ الوطني الموحد, on the phone.
//
// The web half is `webapp/src/lib/nafath.ts` and the two must stay word for
// word identical — `AGENTS.md` requires the same screens, the same validation
// and the same Arabic in both front ends, and a verification that reads
// differently depending on which one somebody opened is exactly the failure
// that rule exists to prevent.
//
// Nothing here decides anything. The badge is server-owned, the gate is the
// server's (`GET /config/nafath`), and the API enforces both
// (`nafath_required`). This file only decides
// what to *say* and whether to show the introduction.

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

  /// Fetches the gate.
  ///
  /// Called **lazily** — when the property composer opens, or the verification
  /// screen does — never at launch. The overwhelming majority of sessions never
  /// publish anything, and a document read on every cold start to decide the
  /// wording of a screen nobody opened is a bill for nothing.
  ///
  /// Every failure path returns [NafathGate.off], the same discipline
  /// `AppVersionGate` follows and for a sharper reason: nobody carries the
  /// badge yet, so a gate that switched itself on during a failed read
  /// would refuse every publisher on the platform at once.
  static Future<NafathGate> fetch({NafathGateSource? source}) async {
    try {
      return decide(await (source ?? chooseSource()).read().timeout(const Duration(seconds: 5)));
    } catch (e) {
      debugPrint('NafathConfig: gate unreadable, leaving publishing open: $e');
      return NafathGate.off;
    }
  }

  /// Where the gate is read: `GET /config/nafath`, which serves the one field
  /// [decide] reads (core's `nafathGate`). A test hands [client] to answer the
  /// route through the source the screens build.
  static NafathGateSource chooseSource({http.Client? client}) =>
      debugSource ?? ApiNafathGateSource(ApiClient.fromEnvironment(client: client));

  /// A test's gate in place of `GET /config/nafath`, wherever the source is chosen ([chooseSource]).
  @visibleForTesting
  static NafathGateSource? debugSource;

  /// The one read this app makes, reused for the rest of the run.
  ///
  /// The banner is on the profile tab and the prompt fires after every sign-in,
  /// so an uncached read here would be a document on every visit to «حسابي»,
  /// forever, to decide the wording of one paragraph.
  ///
  /// Caching a *gate* is normally the mistake `wathq.js` records — a five
  /// minute cache made an emergency switch take five minutes to bite. It is
  /// safe here for one specific reason: this gate decides only what the screens
  /// SAY. What they are allowed to do is decided on every write by the API's
  /// `trg_property_nafath`, reading the gate itself. A stale
  /// value can word a screen a session late; it can never let a publish through.
  static Future<NafathGate>? _inFlight;

  static Future<NafathGate> cached({NafathGateSource? source}) {
    return _inFlight ??= fetch(source: source);
  }

  /// Signing out drops it: the next account may be told something different,
  /// and a gate held across accounts is a fact about nobody.
  static void forget() => _inFlight = null;

  /// The decision, separated from the IO so every malformed shape is testable
  /// without a network. Mirrors `gateFrom` in `webapp/src/lib/nafath.ts`.
  @visibleForTesting
  static NafathGate decide(Map<String, dynamic>? config) {
    if (config == null) return NafathGate.off;
    // Exactly `true`. A string "true" in the stored config is not an
    // instruction to block every publisher — unlike `AppVersionGate`, which
    // tolerates a string because failing to parse there *disables* its gate.
    // Here a lenient parse would enable one.
    return NafathGate(requiredForPublishers: config['requiredForPublishers'] == true);
  }
}

/// Where [NafathConfig.fetch] reads the gate: the document [NafathConfig.decide]
/// reads, or null when there is none.
abstract class NafathGateSource {
  Future<Map<String, dynamic>?> read();
}

/// `GET /config/nafath`: core's `nafathGate`, the reading of
/// the stored value the API holds to. Unsigned: it names nobody.
class ApiNafathGateSource implements NafathGateSource {
  const ApiNafathGateSource(this._client);

  final ApiClient _client;

  @override
  Future<Map<String, dynamic>?> read() => _client.getJson('/config/nafath');
}

/// Nafath is NOT OPEN YET (owner, 12 Nov 2026: "not open yet", read as: no sign-up gate and no blocked publisher, only a banner
/// that says so). While this is true the card and the sheet carry [kNafathSoonWord] and [kNafathSoonLine] and offer no button, so
/// nobody is sent to a start that the server answers with `not_configured`. It changes in the commit that opens Nafath, when the
/// keys exist and T1 starts a session; the gate wording below (`requiredForPublishers`) is untouched by it.
const bool kNafathComingSoon = false;

/// The word on the card and the sheet while Nafath is not open.
const String kNafathSoonWord = 'قريبًا';

/// The line under the title while Nafath is not open: the owner's words.
const String kNafathSoonLine = 'التوثيق عبر النفاذ الوطني سيتوفر قريبًا';

/// What the banner, the prompt and the publish block say.
///
/// Two states, and the difference is not cosmetic: saying «التوثيق مطلوب للنشر»
/// while the gate is off would be the product lying about itself, because the
/// rules would let the write through. A third, [soon], rides on the gate-off wording only: while Nafath is not open the card says
/// so and has no button. A gate that is ON means the server has Nafath working, so its wording is never replaced by it.
@immutable
class NafathCopy {
  const NafathCopy._({
    required this.title,
    required this.body,
    required this.cta,
    required this.blocked,
    this.soon = false,
  });

  final String title;
  final String body;
  final String cta;

  /// Nafath is not open yet: the card and the sheet show [kNafathSoonWord] and no button.
  final bool soon;

  /// The refusal shown at publish time. Empty while the gate is off, because
  /// there is nothing being refused.
  final String blocked;

  factory NafathCopy.of(NafathGate gate, {bool soon = kNafathComingSoon}) => gate.requiredForPublishers
      ? const NafathCopy._(
          // Every publish and every contact since 0498 (the owner, 20 Nov 2026: «no one can publish a project or a good or
          // contacting anyone without nafath verficatIon»), no longer property adverts alone.
          title: 'التوثيق عبر النفاذ الوطني مطلوب',
          body: 'لا يمكن النشر أو التواصل مع أحد على المنصة قبل توثيق هويتك '
              'عبر النفاذ الوطني الموحد. وثّق هويتك مرة واحدة لتتمكن من النشر '
              'والتواصل.',
          cta: 'وثّق هويتك عبر النفاذ',
          blocked:
              'لا يمكن النشر أو التواصل قبل توثيق هويتك عبر النفاذ الوطني الموحد.',
        )
      : soon
          ? const NafathCopy._(
              title: 'وثّق هويتك عبر النفاذ الوطني',
              body: kNafathSoonLine,
              cta: 'وثّق هويتك عبر النفاذ',
              blocked: '',
              soon: true,
            )
          : const NafathCopy._(
              title: 'وثّق هويتك عبر النفاذ الوطني',
              body: 'وثّق هويتك مرة واحدة عبر تطبيق نفاذ، لتظهر علامة «موثّق عبر نفاذ» '
                  'على حسابك وتتمكن من نشر الإعلانات العقارية.',
              cta: 'وثّق هويتك عبر النفاذ',
              blocked: '',
            );
}

/// The server's refusal vocabulary, in Arabic.
///
/// The keys are what [NafathStart] makes of T1's answer and what the callback
/// puts in `?nafath=`. Transcribed rather than imported because Dart and the
/// server share no module; `NAFATH_MESSAGE` in `webapp/src/lib/nafath.ts` is
/// the other copy. Change one, change both.
const Map<String, String> kNafathMessages = <String, String>{
  'ok': 'تم توثيق هويتك عبر النفاذ الوطني بنجاح.',

  // The honest state today, and until the credentials exist. It must not read
  // like a fault on the user's side.
  'not_configured':
      'خدمة التوثيق عبر النفاذ الوطني غير متاحة حاليًا. نعمل على استكمال الربط.',
  'too_many_attempts': 'حاولت كثيراً. انتظر قليلاً ثم أعد المحاولة.',

  // T1 failed or could not be reached ([NafathStart]). The one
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
