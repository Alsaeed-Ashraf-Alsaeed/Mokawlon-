// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The closed-proposal lines do not promise a proposal the door refuses (offrw B6b path review, F6). A contractor's proposal that no longer matches
// the offer's milestones reads closed, and its two lines said «يمكنك اقتراح موعد جديد بعد أن يرفضه العميل» (to him) and «ويمكنك رفضه أو اقتراح موعد
// آخر» (to her) whatever the row count. The talk takes proposals while the rows that stand are fewer than nine: she may propose while
// `scheduleRead < 9` (her proposal is the next row), and he may propose again after her refusal only while `scheduleRead + 1 < 9` (the refusal is a row
// too), so his promise ends one row before hers. From there each line drops the promise clause and keeps the rest of its sentence; no new wording.
// Held against the MODEL (`canProposeSchedule`, written from the door's rule) for every row count from 1 to 9, and at the literal words at 7, 8 and 9.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/ui/widgets/quotes/offer_path.dart';
import 'package:real_state/ui/widgets/quotes/schedule_talk.dart';

import 'b6b_sheet_support.dart';

const String _reason = 'لم يعد بالإمكان قبول هذا الاقتراح لأن مراحل العرض تغيّرت';
const String _ownReason = 'لم يعد بالإمكان قبول اقتراحك لأن مراحل العرض تغيّرت';
const String _promiseHim = 'يمكنك اقتراح موعد جديد بعد أن يرفضه العميل';
const String _promiseHer = 'أو اقتراح موعد آخر';

/// [n] rows whose LAST is the contractor's proposal over milestones the offer no longer has (it reads closed); the rows before it are refusals.
List<Map<String, dynamic>> _talk(int n, {bool refusedAfter = false}) => <Map<String, dynamic>>[
      for (int i = 1; i < n; i++) schedRow(i, 'refused', i.isEven ? 'customer' : 'contractor', note: 'رفض $i'),
      schedRow(n, 'proposed', 'contractor',
          start: '2026-12-03', end: '2026-12-30', note: 'اقتراح', stages: <List<String>>[<String>['old1', '2026-12-10'], <String>['old2', '2026-12-30']]),
      if (refusedAfter) schedRow(n + 1, 'refused', 'customer', note: 'رفض العميل'),
    ];

/// What the schedule step of the CONTRACTOR's path says under the closed proposal, and the CUSTOMER's.
String _his(List<Map<String, dynamic>> talk) => offerPathItems(asContractorOffer(schedOffer(talk: talk)), viewerIsCustomer: false, now: schedNow)
    .where((OfferPathItem i) => i.kind == OfferPathKind.schedule)
    .map((OfferPathItem i) => i.sub)
    .join('\n');

String _hers(List<Map<String, dynamic>> talk, {bool answers = true}) => offerPathItems(asCustomerOffer(schedOffer(talk: talk)),
        viewerIsCustomer: true, now: schedNow, scheduleAnswers: answers ? const SizedBox() : null)
    .where((OfferPathItem i) => i.kind == OfferPathKind.schedule)
    .map((OfferPathItem i) => i.sub)
    .join('\n');

void main() {
  group('the words at the rows that matter', () {
    test('7 rows: both promises stand (he may propose after her refusal, row 9; she may propose now, row 8)', () {
      expect(_his(_talk(7)), contains('$_ownReason. $_promiseHim'));
      expect(_hers(_talk(7)), contains('$_reason، ويمكنك رفضه $_promiseHer'));
    });

    test('8 rows: HIS promise is gone (her refusal would be row 9, and his proposal row 10 is refused); hers stands (her proposal is row 9)', () {
      final String his = _his(_talk(8));
      expect(his, contains(_ownReason));
      expect(his, isNot(contains(_promiseHim)), reason: 'after her refusal nine rows stand and the door takes no proposal');
      expect(his.split('\n').where((String l) => l.startsWith(_ownReason)).single, _ownReason, reason: 'the rest of the sentence is kept, with nothing after it');
      expect(_hers(_talk(8)), contains('$_reason، ويمكنك رفضه $_promiseHer'));
    });

    test('9 rows: neither promise stands; each line keeps the rest of its sentence', () {
      final String his = _his(_talk(9));
      expect(his, contains(_ownReason));
      expect(his, isNot(contains(_promiseHim)));
      final String hers = _hers(_talk(9));
      expect(hers.split('\n').where((String l) => l.startsWith(_reason)).single, '$_reason، ويمكنك رفضه');
      expect(hers, isNot(contains(_promiseHer)));
    });

    test('where the doors are shut the customer\'s line is only the reason, at any count (no change)', () {
      for (final int n in <int>[3, 8, 9]) {
        expect(_hers(_talk(n), answers: false).split('\n').where((String l) => l.startsWith(_reason)).single, _reason, reason: '$n rows');
      }
    });
  });

  group('held to the model, for every row count', () {
    for (int n = 1; n <= 9; n++) {
      test('$n rows: each side\'s promise is made exactly where the model says that side can propose', () {
        final String his = _his(_talk(n));
        final String hers = _hers(_talk(n));
        // HER promise: she can propose now (her proposal is the next row).
        final bool sheCan = asCustomerOffer(schedOffer(talk: _talk(n))).canProposeSchedule(RoundBy.customer);
        // HIS promise: after the customer refuses, he can propose.
        final bool heCanAfter = asContractorOffer(schedOffer(talk: _talk(n, refusedAfter: true))).canProposeSchedule(RoundBy.contractor);
        expect(hers.contains(_promiseHer), sheCan, reason: '$n rows: she can propose=$sheCan');
        expect(his.contains(_promiseHim), heCanAfter, reason: '$n rows: he can propose after her refusal=$heCanAfter');
        expect(hers, contains(_reason), reason: 'the reason is always there');
        expect(his, contains(_ownReason));
        expect(_readsClosed(n), isTrue, reason: 'CONTROL: the proposal reads closed at $n rows');
      });
    }
  });
}

/// CONTROL used by the sweep: the closed proposal really reads closed (its milestone keys are not the offer's) at every count.
bool _readsClosed(int n) => !asContractorOffer(schedOffer(talk: _talk(n))).scheduleKeysMatch(asContractorOffer(schedOffer(talk: _talk(n))).latestSchedule!);
