// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// offrw's block batch, BL3 (the server half is BL1 + BL2; the site is paused): the two sentences that tell a person where to lift a block, built from
// pathwalk's one constant for the blocked list's path (`kBlockedListPath`, item 44; the owner approved the words 27 and 28 Nov 2026):
//   * S7, after S6 on the apply sheet, for a contractor who blocked the customer (`apply_i_blocked`):
//       «لا يمكنك تقديم عرض على هذا المشروع لأنك حظرت صاحبه.» + « » + «يمكنك إلغاء الحظر من: حسابي ← الإعدادات ← الحسابات المحظورة.»
//   * S8's second sentence, after its first on the invite sheet, for a customer who blocked the contractor (`invitation_blocked`):
//       «لا يمكنك دعوة حساب حظرته.» + « » + «ألغِ الحظر أولًا من: حسابي ← الإعدادات ← الحسابات المحظورة» (no full stop: the owner wrote it so)
// The conflict TABLE keeps S6 and S8's first sentence alone (the site's table holds the same, word for word; its path is its own). Nothing else
// gets a path: S5 (the customer blocked him), S9 and the house's «blocked» are as they were. Every word expected is written out here, never read
// from the code.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/quote_failure.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/ui/pages/profile_page.dart' show kBlockedListPath;
import 'package:real_state/ui/widgets/quotes/offer_door_run.dart';
import 'package:real_state/ui/widgets/request/invite_to_bid_sheet.dart';

const String _path = 'حسابي\u00A0←\u00A0الإعدادات\u00A0←\u00A0الحسابات المحظورة';
const String _s5 = 'لا يمكنك تقديم عرض على هذا المشروع بسبب حظر صاحبه لك. يمكنك التقديم على مشاريع أخرى.';
const String _s6 = 'لا يمكنك تقديم عرض على هذا المشروع لأنك حظرت صاحبه.';
const String _s7 = 'يمكنك إلغاء الحظر من: حسابي\u00A0←\u00A0الإعدادات\u00A0←\u00A0الحسابات المحظورة.';
const String _s8First = 'لا يمكنك دعوة حساب حظرته.';
const String _s8Second = 'ألغِ الحظر أولًا من: حسابي\u00A0←\u00A0الإعدادات\u00A0←\u00A0الحسابات المحظورة';
const String _s9 = 'أُلغي عرض هذا المقاول على هذا المشروع لأنك حظرته، فلا يمكنك دعوته إليه مرة أخرى';

ApiException _conflict(String reason) => ApiException(409, 'conflict', extra: <String, dynamic>{'reason': reason});

/// What `runOfferDoor` answers for a door refused with [e], the failure being the cubit's own (`QuoteFailure.of`): every door's.
Future<OfferDoorResult> _run(ApiException e) => runOfferDoor(
      door: () async => false,
      failure: () => QuoteFailure.of(e),
      readFresh: () async => null,
      sentEvidence: (ServiceApplication _) => false,
    );

/// What the apply sheet's `onSend` throws for that refusal: the first send's own, [applyRefusalOf].
Future<QuoteSendRefused> _apply(ApiException e) async => applyRefusalOf(await _run(e))!;

void main() {
  group('THE PATH is pathwalk\'s constant, in the owner\'s words', () {
    test('the constant says «حسابي ← الإعدادات ← الحسابات المحظورة» (a rename changes the sentences with it, and this test with it)', () {
      expect(kBlockedListPath, _path);
    });

    test('S7 and S8\'s second sentence are the owner\'s words with that path, written out', () {
      expect(kApplyBlockedListLine, _s7);
      expect(kInviteBlockedListLine, _s8Second);
    });

    test('both are BUILT from the constant in the source, never typed with arrows (a rename of a tab cannot strand them)', () {
      String code(String path) => File(path).readAsLinesSync().where((String l) => !l.trimLeft().startsWith('//')).join('\n');
      expect(code('lib/ui/widgets/quotes/offer_door_run.dart'), contains(r"const String kApplyBlockedListLine = 'يمكنك إلغاء الحظر من: $kBlockedListPath.';"));
      expect(code('lib/ui/widgets/request/invite_to_bid_sheet.dart'), contains(r"const String kInviteBlockedListLine = 'ألغِ الحظر أولًا من: $kBlockedListPath';"));
      for (final String path in <String>['lib/ui/widgets/quotes/offer_door_run.dart', 'lib/ui/widgets/request/invite_to_bid_sheet.dart']) {
        expect(code(path), isNot(contains('←')), reason: '$path types no arrow');
        expect(code(path), isNot(contains('الإعدادات')), reason: '$path names no label of the path');
      }
    });
  });

  group('S7: a contractor who blocked the customer presses «تقديم عرض»', () {
    test('THE APPLY SHEET says S6, a space, then S7, whole; the sheet closes after its sentence, as for every 409', () async {
      final QuoteSendRefused r = await _apply(_conflict('apply_i_blocked'));
      expect(r.sentence, 'لا يمكنك تقديم عرض على هذا المشروع لأنك حظرت صاحبه. يمكنك إلغاء الحظر من: حسابي\u00A0←\u00A0الإعدادات\u00A0←\u00A0الحسابات المحظورة.');
      expect(r.sentence, '$_s6 $_s7');
      expect(<Object>[r.closeSheet, r.wait], <Object>[true, false], reason: 'a 409: the page reads again once, as before');
    });

    test('EVERY OTHER DOOR says the wire\'s own S6 with no path (the door\'s answer is unchanged): the path is the apply sheet\'s alone', () async {
      final OfferDoorResult door = await _run(_conflict('apply_i_blocked'));
      expect(door.outcome, OfferDoorOutcome.refusedReadAgain);
      expect(door.sentence, _s6, reason: 'runOfferDoor, which every door (the withdrawal, the visit, the talk, the hire) uses, keeps the table\'s sentence');
      expect(refusalOf(door)!.sentence, _s6);
      expect(door.failure?.sentence, _s6);
    });

    test('THE TABLE keeps S6 alone (no path): the site\'s table holds the same word for word', () {
      expect(kApiConflictMessages['apply_i_blocked'], _s6);
      expect(apiMessage(_conflict('apply_i_blocked')), _s6);
    });

    test('NOTHING ELSE gets the path on the apply sheet: S5 (he was blocked: he cannot lift it), the offer\'s own closed sentence, another reason', () async {
      expect((await _apply(_conflict('apply_blocked'))).sentence, _s5);
      expect((await _apply(_conflict('quote_blocked'))).sentence, 'أُلغي عرضك بسبب حظر العميل لك، فلا يمكن تعديله أو إرسال عرض آخر على هذا المشروع');
      expect((await _apply(_conflict('not_open'))).sentence, 'لم يعد هذا الطلب يستقبل عروضًا');
      expect(_s5, isNot(contains('←')));
      expect(_s6, isNot(contains('←')));
    });

    test('a send that landed throws nothing', () async {
      expect(applyRefusalOf(const OfferDoorResult(OfferDoorOutcome.sent)), isNull);
    });
  });

  group('S8: a customer who blocked the contractor presses «ادعُ للتقديم»', () {
    InviteRefusal of(String reason) => InviteRefusal.of(_conflict(reason));

    test('THE SHEET says S8 whole: its first sentence, a space, its second, the path last with no full stop; an alert, the row kept', () {
      final InviteRefusal r = of('invitation_blocked');
      expect(r.sentence, 'لا يمكنك دعوة حساب حظرته. ألغِ الحظر أولًا من: حسابي\u00A0←\u00A0الإعدادات\u00A0←\u00A0الحسابات المحظورة');
      expect(r.sentence, '$_s8First $_s8Second');
      expect(r.sentence, isNot(endsWith('.')), reason: 'the owner wrote S8 without a full stop after the path');
      expect(<Object>[r.alert, r.dropsRow], <Object>[true, false]);
    });

    test('THE TABLE keeps S8\'s first sentence alone', () {
      expect(kApiConflictMessages['invitation_blocked'], _s8First);
    });

    test('NOTHING ELSE on the sheet gets a path: S9, the house\'s «blocked» (he blocked the customer: the customer cannot lift that), the rest', () {
      for (final String reason in <String>['invitation_quote_blocked', 'quote_blocked']) {
        expect(of(reason).sentence, _s9, reason: reason);
      }
      for (final String reason in <String>['blocked', 'invitation_blocked_them']) {
        expect(of(reason).sentence, 'لا يمكن التواصل مع هذا الحساب', reason: reason);
      }
      for (final String sentence in <String>[...InviteRefusal.sentences, ...InviteRefusal.closedQuote]) {
        expect(sentence, isNot(contains('←')));
      }
    });
  });
}
