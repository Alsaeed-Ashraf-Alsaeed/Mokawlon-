// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/nafath/nafath_gate.dart';
import 'package:real_state/data/nafath/nafath_mfa.dart';

/// النفاذ الوطني الموحد, on the phone — the decisions that must hold without a
/// network.
///
/// The one with teeth is [NafathConfig.decide]. It decides whether the composer
/// tells somebody they may not publish, and it reads a document the client does
/// not control. Every unreadable shape has to answer "off": nobody carries the
/// badge yet, so a gate that switched itself on would tell every publisher on
/// the platform they are blocked while the rules happily accept their write.
///
/// The Arabic here is checked against `webapp/src/lib/nafath.ts`. `AGENTS.md`
/// requires both front ends to say the same words, and a verification that
/// reads differently depending on which one somebody opened is the failure that
/// rule exists to prevent.
void main() {
  group('the publish gate', () {
    test('is off for anything that is not an explicit true', () {
      final List<Map<String, dynamic>?> shapes = <Map<String, dynamic>?>[
        null,
        <String, dynamic>{},
        <String, dynamic>{'requiredForPublishers': false},
        // A string typed into the Firebase console is not an instruction to
        // block every publisher on the platform.
        <String, dynamic>{'requiredForPublishers': 'true'},
        <String, dynamic>{'requiredForPublishers': 1},
        <String, dynamic>{'requiredForPublishers': null},
        <String, dynamic>{'RequiredForPublishers': true},
      ];
      for (final Map<String, dynamic>? shape in shapes) {
        expect(NafathConfig.decide(shape), NafathGate.off, reason: '$shape');
      }
    });

    test('is on only for the exact field, exactly true', () {
      expect(
        NafathConfig.decide(<String, dynamic>{'requiredForPublishers': true}),
        const NafathGate(requiredForPublishers: true),
      );
    });
  });

  group('reading the gate', () {
    test('a source that fails reads off', () async {
      expect(await NafathConfig.fetch(source: const _Fails()), NafathGate.off);
    });

    testWidgets('a source that never answers holds for five seconds, then reads off', (WidgetTester t) async {
      NafathGate? read;
      NafathConfig.fetch(source: _Silent()).then((NafathGate gate) => read = gate);
      await t.pump(const Duration(seconds: 4));
      expect(read, isNull, reason: 'it gave up early');
      await t.pump(const Duration(seconds: 2));
      expect(read, NafathGate.off);
    });

    test('the run keeps its first answer until sign-out forgets it', () async {
      NafathConfig.forget();
      addTearDown(NafathConfig.forget);
      final _Answers first = _Answers(<String, dynamic>{'requiredForPublishers': true});
      expect(await NafathConfig.cached(source: first), const NafathGate(requiredForPublishers: true));
      expect(await NafathConfig.cached(source: _Answers(null)), const NafathGate(requiredForPublishers: true),
          reason: 'a second screen in the same run read again');
      expect(first.reads, 1);
      NafathConfig.forget();
      expect(await NafathConfig.cached(source: _Answers(null)), NafathGate.off);
    });
  });

  group('the copy', () {
    test('never claims publishing is blocked while the gate is off', () {
      // Today's state, and until Elm/TCC issue credentials. Saying otherwise
      // would be the product lying about itself: the rules let the write
      // through.
      final NafathCopy copy = NafathCopy.of(NafathGate.off, soon: false);
      expect(copy.blocked, isEmpty);
      expect(copy.soon, isFalse);
      expect(copy.title, 'وثّق هويتك عبر النفاذ الوطني');
      expect(copy.body, contains('موثّق عبر نفاذ'));
      expect(copy.body, isNot(contains('مطلوب')));
    });

    test('OPEN (owner, 18 Nov 2026: Nafath in the app): the gate-off copy invites, and no longer says «قريبًا»', () {
      expect(kNafathComingSoon, isFalse, reason: 'the commit that opened Nafath flipped it, and this pin with it');
      final NafathCopy copy = NafathCopy.of(NafathGate.off);
      expect(copy.soon, isFalse);
      expect(copy.title, 'وثّق هويتك عبر النفاذ الوطني');
      expect(copy.body, contains('تطبيق نفاذ'));
      expect(copy.body, isNot(contains(kNafathSoonLine)));
      expect(copy.blocked, isEmpty, reason: 'the gate is off: the server refuses nobody for it');
    });

    test('a gate that is ON is never worded as "soon": the server has Nafath working then', () {
      final NafathCopy copy = NafathCopy.of(const NafathGate(requiredForPublishers: true));
      expect(copy.soon, isFalse);
      expect(copy.blocked, isNotEmpty);
      expect(NafathCopy.of(const NafathGate(requiredForPublishers: true), soon: true).soon, isFalse);
    });

    test('says so plainly once the gate is on', () {
      final NafathCopy copy =
          NafathCopy.of(const NafathGate(requiredForPublishers: true));
      expect(copy.blocked, isNotEmpty);
      expect(copy.title, 'التوثيق عبر النفاذ الوطني مطلوب');
      // Every publish and every contact since 0498 (the owner, 20 Nov 2026), no longer REGA's property adverts alone.
      expect(copy.body, contains('لا يمكن النشر أو التواصل مع أحد على المنصة'));
    });

    test('the call to action is the same either way', () {
      // It goes to the same screen and does the same thing; changing the words
      // with the gate would make the button look like two different features.
      expect(NafathCopy.of(NafathGate.off).cta,
          NafathCopy.of(const NafathGate(requiredForPublishers: true)).cta);
    });
  });

  group('the server vocabulary', () {
    test('every code the functions can return has Arabic', () {
      // Transcribed from `backend/functions/index.js` and `backend/functions/nafath.js`. A code
      // missing here reaches a user as the fallback, which is honest but says
      // nothing useful — and `identity_taken` in particular has to explain
      // itself or it reads as a bug.
      for (final String code in <String>[
        'ok',
        'not_configured',
        'too_many_attempts',
        'unknown_state',
        'state_used',
        'state_expired',
        'nonce_mismatch',
        'bad_request',
        'bad_code',
        'no_identity',
        'identity_taken',
        // `nafathStart` throws this when it cannot open a transaction. It was
        // missing from both vocabularies and fell through to the generic
        // fallback, which happened to give the right advice by accident.
        'start_failed',
        // Not a failure at all — the user pressed «إلغاء».
        'cancelled',
        'error',
      ]) {
        expect(kNafathMessages, contains(code));
        expect(kNafathMessages[code], isNotEmpty);
      }
    });

    test('a cancel is not drawn as a failure, and a refusal is', () {
      // «إلغاء» is a choice. Reporting it in red is the product announcing a
      // failure at the moment it did what it was told.
      expect(isNafathFailure('cancelled'), isFalse);
      expect(isNafathFailure('ok'), isFalse);
      expect(isNafathFailure(null), isFalse);
      expect(isNafathFailure(''), isFalse);
      for (final String bad in <String>[
        'identity_taken', 'not_configured', 'state_expired', 'error',
      ]) {
        expect(isNafathFailure(bad), isTrue, reason: bad);
      }
    });

    test('an unknown code is still Arabic, never a raw identifier', () {
      expect(nafathMessage('something_new'), kNafathMessages['error']);
      expect(nafathMessage(''), '');
      expect(nafathMessage(null), '');
    });

    test('not_configured does not read as the user\'s fault', () {
      // The honest state today. It is our integration that is unfinished.
      final String message = kNafathMessages['not_configured']!;
      expect(message, contains('غير متاحة'));
      expect(message, isNot(contains('حاول')));
    });
  });

  group('the prompt, again (owner, 18 Nov 2026: every open)', () {
    test('back after half an hour or more in the background asks again; sooner, or never away, does not', () {
      final DateTime now = DateTime(2026, 11, 18, 12);
      expect(kNafathAskAgainAfter, const Duration(minutes: 30));
      expect(nafathAsksAgain(backgroundSince: null, now: now), isFalse, reason: 'never in the background');
      expect(nafathAsksAgain(backgroundSince: now.subtract(const Duration(minutes: 29, seconds: 59)), now: now), isFalse);
      expect(nafathAsksAgain(backgroundSince: now.subtract(const Duration(minutes: 30)), now: now), isTrue);
      expect(nafathAsksAgain(backgroundSince: now.subtract(const Duration(hours: 5)), now: now), isTrue);
    });
  });

  group('the badge on the model', () {
    test('every account written before this field existed is unverified', () {
      // The opposite default would hand the badge to the entire existing user
      // base the moment this shipped — and the badge is what lets an account
      // publish a regulated advertisement.
      final UserModel user = UserModel.fromJson(<String, dynamic>{
        'name': 'أحمد',
        'phone': '+966500000001',
      });
      expect(user.nafathVerified, isFalse);
      expect(user.nafathVerifiedAt, isEmpty);
    });

    test('only an exact true is a badge', () {
      for (final Object? raw in <Object?>['true', 1, 'yes', null]) {
        final UserModel user = UserModel.fromJson(<String, dynamic>{
          'phone': '+966500000001',
          'nafathVerified': raw,
        });
        expect(user.nafathVerified, isFalse, reason: '$raw');
      }
      expect(
        UserModel.fromJson(<String, dynamic>{
          'phone': '+966500000001',
          'nafathVerified': true,
          'nafathVerifiedAt': '2026-09-09 10:00:00.000',
        }).nafathVerified,
        isTrue,
      );
    });

    test('the badge is never sent back to Firestore', () {
      // Server-owned. `firestore.rules` refuses a client write that touches it,
      // so emitting it here would fail every ordinary profile save the moment
      // somebody got verified — the exact bug `commulativeRating` already
      // caused on this map.
      final UserModel user = UserModel.fromJson(<String, dynamic>{
        'phone': '+966500000001',
        'nafathVerified': true,
        'nafathVerifiedAt': '2026-09-09 10:00:00.000',
      });
      final Map<String, dynamic> json = user.toJson();
      expect(json.containsKey('nafathVerified'), isFalse);
      expect(json.containsKey('nafathVerifiedAt'), isFalse);
    });

    test('and the national ID never touches this model at all', () {
      // `users/{phone}` is world-readable. The number lives in
      // `users/{phone}/private/identity`, which no client may read.
      final UserModel user = UserModel.fromJson(<String, dynamic>{
        'phone': '+966500000001',
        'nationalId': '1012345678',
      });
      expect(user.toJson().containsKey('nationalId'), isFalse);
      expect(user.toJson().values.contains('1012345678'), isFalse);
    });
  });
}

class _Fails implements NafathGateSource {
  const _Fails();

  @override
  Future<Map<String, dynamic>?> read() async => throw StateError('unreachable');
}

class _Silent implements NafathGateSource {
  @override
  Future<Map<String, dynamic>?> read() => Completer<Map<String, dynamic>?>().future;
}

class _Answers implements NafathGateSource {
  _Answers(this.document);

  final Map<String, dynamic>? document;
  int reads = 0;

  @override
  Future<Map<String, dynamic>?> read() async {
    reads++;
    return document;
  }
}
