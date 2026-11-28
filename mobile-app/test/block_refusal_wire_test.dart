// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// offrw's block batch, BL0 (the app half that ships FIRST, before the server refuses anything). A customer cannot block the
// contractor he hired («block_hired»); a hired contractor cannot block his customer («block_working»); a blocked contractor
// cannot apply («apply_blocked»), nor one who blocked the customer («apply_i_blocked»); an offer a block ended says so
// («quote_blocked»); the invite sheet has its own two («invitation_blocked», «invitation_quote_blocked»). Held here: how M2 and
// M2b's 409 reads, the sentences the two tables say (the owner approved every one, 27 and 28 Nov 2026, word for word), which
// refusals are facts of the pair and not of the offer, and that against a server that sends none of it nothing changes. Every
// word expected is written out here, never read from the code.
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/blocked_api.dart';
import 'package:real_state/data/api/blocked_remote.dart';
import 'package:real_state/data/api/content_ref.dart';
import 'package:real_state/data/api/quote_failure.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/ui/widgets/moderation/block_refusal_dialog.dart';

const String _a = '01a0c1d2-0000-7000-8000-0000000000a1';
const String _project = '01a0c1d2-0000-7000-8000-00000000ee71';
const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};

// The sentences, as the owner approved them (PLAN §6 S1, S5, S6, S8, S9, S21; v2.3 S28).
const String _s1 =
    'لا يمكنك حظر هذا المقاول الآن لأنه يعمل على أحد مشاريعك. ألغِ المشروع أولًا من صفحته بزر «إلغاء المشروع» (سيُبلَّغ المقاول بالإلغاء)، ثم احظره.';
const String _s28 =
    'لا يمكنك حظر هذا العميل الآن لأنك تعمل على أحد مشاريعه. يمكنك الإبلاغ عنه بدلًا من ذلك وسيراجع المشرفون بلاغك، ويمكنك حظره بعد انتهاء المشروع أو إلغائه.';
const String _s5 = 'لا يمكنك تقديم عرض على هذا المشروع بسبب حظر صاحبه لك. يمكنك التقديم على مشاريع أخرى.';
const String _s6 = 'لا يمكنك تقديم عرض على هذا المشروع لأنك حظرت صاحبه.';
const String _s8First = 'لا يمكنك دعوة حساب حظرته.';
const String _s9 = 'أُلغي عرض هذا المقاول على هذا المشروع لأنك حظرته، فلا يمكنك دعوته إليه مرة أخرى';
const String _s21 = 'أُلغي عرضك بسبب حظر العميل لك، فلا يمكن تعديله أو إرسال عرض آخر على هذا المشروع';

Tokens _live() => Tokens(
    accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2099), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2099));

http.Response _conflict(String reason, {Map<String, dynamic> extra = const <String, dynamic>{}}) => http.Response(
    jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'conflict', 'reason': reason, ...extra}}), 409, headers: _json);

void main() {
  group('M2 and M2b read the two refusals (BlockedApi)', () {
    final List<http.Request> sent = <http.Request>[];
    BlockedApi api(http.Response Function(http.Request) answer) => BlockedApi(ApiClient(
          baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: MemoryTokenStore(_live()),
          client: MockClient((http.Request r) async {
            sent.add(r);
            return answer(r);
          }),
        ));
    setUp(sent.clear);

    test('M2: a 409 «block_hired» is BlockHired, with the project, its label and the table\'s sentence', () async {
      await expectLater(
          api((_) => _conflict('block_hired', extra: <String, dynamic>{'projectId': _project, 'label': 'ترميم مطبخ'}))
              .block(ownerPhone: '', blockedId: _a),
          throwsA(isA<BlockHired>()
              .having((BlockHired e) => e.projectId, 'projectId', _project)
              .having((BlockHired e) => e.label, 'label', 'ترميم مطبخ')
              .having((BlockHired e) => e.blockedId, 'blockedId', _a)
              .having((BlockHired e) => e.sentence, 'sentence', _s1)));
    });

    test('M2: a 409 «block_working» is BlockWorking, not BlockHired; its sentence is the table\'s', () async {
      await expectLater(
          api((_) => _conflict('block_working', extra: <String, dynamic>{'projectId': _project, 'label': 'دهان'}))
              .block(ownerPhone: '', blockedId: _a),
          throwsA(isA<BlockWorking>()
              .having((BlockWorking e) => e.projectId, 'projectId', _project)
              .having((BlockWorking e) => e.label, 'label', 'دهان')
              .having((BlockWorking e) => e.sentence, 'sentence', _s28)));
      await expectLater(api((_) => _conflict('block_hired')).block(ownerPhone: '', blockedId: _a), throwsA(isNot(isA<BlockWorking>())));
    });

    test('the label may be empty or absent (a project the caller cannot read): kept as empty, and the refusal still stands', () async {
      for (final Map<String, dynamic> extra in <Map<String, dynamic>>[
        <String, dynamic>{'projectId': _project, 'label': ''},
        <String, dynamic>{'projectId': _project},
        <String, dynamic>{'projectId': _project, 'label': 7},
        <String, dynamic>{},
      ]) {
        await expectLater(
            api((_) => _conflict('block_hired', extra: extra)).block(ownerPhone: '', blockedId: _a),
            throwsA(isA<BlockHired>().having((BlockHired e) => e.label, 'label', '')),
            reason: '$extra');
      }
    });

    test('M2b: the same two, by content: nothing is named, so the blocked id is empty', () async {
      const ContentRef content = ContentRef(ContentRefKind.request, _project);
      await expectLater(
          api((_) => _conflict('block_hired', extra: <String, dynamic>{'projectId': _project, 'label': 'سباكة'})).blockByContent(content),
          throwsA(isA<BlockHired>().having((BlockHired e) => e.blockedId, 'blockedId', '').having((BlockHired e) => e.label, 'label', 'سباكة')));
      await expectLater(
          api((_) => _conflict('block_working', extra: <String, dynamic>{'projectId': _project})).blockByContent(content),
          throwsA(isA<BlockWorking>()));
    });

    test('AGAINST AN OLD SERVER nothing changes: a 409 «self» is still BlockRefused, another 409 and a 500 are still the store\'s to keep and send again',
        () async {
      await expectLater(api((_) => _conflict('self')).block(ownerPhone: '', blockedId: _a), throwsA(isA<BlockRefused>()));
      await expectLater(api((_) => _conflict('something_new')).block(ownerPhone: '', blockedId: _a), throwsA(isA<ApiException>()));
      await expectLater(api((_) => http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'internal'}}), 500, headers: _json))
          .block(ownerPhone: '', blockedId: _a), throwsA(isA<ApiException>()));
      await expectLater(api((_) => _conflict('self')).blockByContent(const ContentRef(ContentRefKind.property, _project)),
          throwsA(isA<ApiException>().having((ApiException e) => e.reason, 'reason', 'self')),
          reason: "M2b's own-content refusal stays the plain exception the menu reads (isOwnContentRefusal)");
      expect(api((_) => http.Response('', 204)).block(ownerPhone: '', blockedId: _a), completes, reason: 'a 204 is a block taken');
    });
    test('only a 409 is a block refusal: another status that happens to carry the reason is the plain exception', () async {
      for (final int status in <int>[400, 403, 422, 500]) {
        final http.Response odd = http.Response(
            jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'forbidden', 'reason': 'block_hired', 'projectId': _project, 'label': 'x'}}), status,
            headers: _json);
        await expectLater(api((_) => odd).block(ownerPhone: '', blockedId: _a), throwsA(isA<ApiException>()), reason: 'M2, $status');
        await expectLater(api((_) => odd).blockByContent(const ContentRef(ContentRefKind.request, _project)), throwsA(isA<ApiException>()), reason: 'M2b, $status');
      }
    });
  });

  group('THE TABLES say the approved sentences', () {
    test('the seven new conflict reasons, word for word', () {
      expect(kApiConflictMessages['block_hired'], _s1);
      expect(kApiConflictMessages['block_working'], _s28);
      expect(kApiConflictMessages['apply_blocked'], _s5);
      expect(kApiConflictMessages['apply_i_blocked'], _s6);
      expect(kApiConflictMessages['quote_blocked'], _s21);
      expect(kApiConflictMessages['invitation_blocked'], _s8First,
          reason: "S8's first sentence only: its second, built from the list's path, is BL3's");
      expect(kApiConflictMessages['invitation_quote_blocked'], _s9);
    });

    test('apiMessage says each of them for a 409 of that reason', () {
      const Map<String, String> said = <String, String>{
        'block_hired': _s1,
        'block_working': _s28,
        'apply_blocked': _s5,
        'apply_i_blocked': _s6,
        'quote_blocked': _s21,
        'invitation_blocked': _s8First,
        'invitation_quote_blocked': _s9,
      };
      for (final MapEntry<String, String> e in said.entries) {
        expect(apiMessage(ApiException(409, 'conflict', extra: <String, dynamic>{'reason': e.key})), e.value, reason: e.key);
      }
    });

    test('the dialog builds S1 and S28 from ONE template each: with no project it is the table\'s sentence; with a label it names the project', () {
      expect(blockHiredSentence(''), _s1);
      expect(blockHiredSentence('   '), _s1, reason: 'a blank label names nothing');
      expect(blockWorkingSentence(''), _s28);
      expect(blockHiredSentence('ترميم مطبخ'),
          'لا يمكنك حظر هذا المقاول الآن لأنه يعمل على مشروع "ترميم مطبخ". ألغِ المشروع أولًا من صفحته بزر «إلغاء المشروع» (سيُبلَّغ المقاول بالإلغاء)، ثم احظره.');
      expect(blockWorkingSentence('ترميم مطبخ'),
          'لا يمكنك حظر هذا العميل الآن لأنك تعمل على مشروعه "ترميم مطبخ". يمكنك الإبلاغ عنه بدلًا من ذلك وسيراجع المشرفون بلاغك، ويمكنك حظره بعد انتهاء المشروع أو إلغائه.');
      expect(blockWorkingAfterReportSentence('ترميم مطبخ'),
          'لا يمكنك حظر هذا العميل الآن لأنك تعمل على مشروعه "ترميم مطبخ". وصل بلاغك وسيراجعه المشرفون، ويمكنك حظره بعد انتهاء المشروع أو إلغائه.');
      expect(blockWorkingAfterReportSentence(''),
          'لا يمكنك حظر هذا العميل الآن لأنك تعمل على أحد مشاريعه. وصل بلاغك وسيراجعه المشرفون، ويمكنك حظره بعد انتهاء المشروع أو إلغائه.');
    });

    test('the dialog\'s buttons are the approved words', () {
      expect(kOpenProjectButton, 'فتح المشروع');
      expect(kBlockReportButton, 'إبلاغ');
      expect(kBlockRefusalCloseButton, 'إغلاق');
    });
  });

  group('WHICH REFUSALS THE STUCK MEMORY KEEPS', () {
    QuoteFailure failure(String reason) => QuoteFailure.of(ApiException(409, 'conflict', extra: <String, dynamic>{'reason': reason}));

    test('«apply_blocked» and «apply_i_blocked» are facts of the PAIR (an unblock lifts them): the offer\'s memory does not hold them', () {
      expect(kRefusalsFromOutsideTheOffer, containsAll(<String>['apply_blocked', 'apply_i_blocked']));
      expect(failure('apply_blocked').explainedByTheOffer, isFalse);
      expect(failure('apply_i_blocked').explainedByTheOffer, isFalse);
    });

    test('«quote_blocked» is a fact of the OFFER (closed for good, 0525): it stays remembered, like «quote_refused»', () {
      expect(kRefusalsFromOutsideTheOffer, isNot(contains('quote_blocked')));
      expect(failure('quote_blocked').explainedByTheOffer, isTrue);
      expect(failure('quote_refused').explainedByTheOffer, isTrue, reason: 'the control');
    });
  });
}
