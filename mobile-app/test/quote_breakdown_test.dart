// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/quote_comparison.dart';
import 'package:real_state/data/models/service_application_model.dart';

/// The itemised quote, and the one thing it changes: what "cheapest" means.
void main() {
  ServiceApplication offer({
    String phone = '+966500000002',
    num price = 0,
    QuoteVat vat = QuoteVat.unspecified,
    num vatRate = 0,
    num labour = 0,
    num materials = 0,
    num equipment = 0,
    num other = 0,
    String date = '2026-09-09 01:00:00.000000',
    ServiceApplicationStatus status = ServiceApplicationStatus.pending,
  }) =>
      ServiceApplication(
        contractorPhone: phone,
        contractorName: 'مقاول',
        contractorImageUrl: '',
        message: 'عرضي',
        date: date,
        status: status,
        price: price,
        vat: vat,
        vatRate: vatRate,
        costLabour: labour,
        costMaterials: materials,
        costEquipment: equipment,
        costOther: other,
      );

  group('payablePrice', () {
    test('VAT-exclusive offers are lifted; the others are left alone', () {
      expect(offer(price: 100000, vat: QuoteVat.excluded, vatRate: 15)
          .payablePrice, 115000);
      expect(offer(price: 115000, vat: QuoteVat.included).payablePrice, 115000);
      expect(
          offer(price: 115000, vat: QuoteVat.unspecified).payablePrice, 115000);
    });

    test('an excluded offer with no rate uses the standard one', () {
      // A contractor who ticked «غير شامل الضريبة» and left the rate blank meant
      // the ordinary rate; reading it as zero would make their offer look
      // cheaper than the one that spelled it out.
      expect(offer(price: 100000, vat: QuoteVat.excluded).payablePrice, 115000);
      expect(offer(price: 100000, vat: QuoteVat.excluded).effectiveVatRate, 15);
    });

    test('an unpriced offer stays unpriced, whatever the VAT says', () {
      // `0` means «بعد المعاينة» and must never become a number.
      expect(offer(price: 0, vat: QuoteVat.excluded, vatRate: 15).payablePrice, 0);
      expect(offer(price: 0).hasPrice, isFalse);
    });

    test('the rate is clamped and unknown values degrade', () {
      final ServiceApplication a = ServiceApplication.fromJson(
          <String, dynamic>{'price': 100, 'vat': 'excluded', 'vatRate': 900});
      expect(a.vatRate, kMaxVatRate);
      final ServiceApplication b = ServiceApplication.fromJson(
          <String, dynamic>{'price': 100, 'vat': 'somethingNewer'});
      expect(b.vat, QuoteVat.unspecified);
      expect(b.payablePrice, 100);
    });
  });

  group('the breakdown', () {
    test('sums, and reports whether it agrees with the stated total', () {
      final ServiceApplication a = offer(
          price: 100000, labour: 45000, materials: 40000, equipment: 12000,
          other: 3000);
      expect(a.breakdownTotal, 100000);
      expect(a.hasBreakdown, isTrue);
      expect(a.breakdownMatchesPrice, isTrue);

      // A riyal of rounding is not a disagreement.
      expect(offer(price: 100000, labour: 100001).breakdownMatchesPrice, isTrue);
      expect(offer(price: 100000, labour: 90000).breakdownMatchesPrice, isFalse);
    });

    test('an offer with no breakdown never reads as disagreeing', () {
      // The whole back catalogue. A card that said "the lines do not add up" on
      // every legacy offer would be noise on every screen.
      expect(offer(price: 100000).hasBreakdown, isFalse);
      expect(offer(price: 100000).breakdownMatchesPrice, isTrue);
    });

    test('negative and absurd lines are clamped, not trusted', () {
      // These arrive from a client with no Firebase Auth, and a negative line
      // would read to the customer as a discount.
      final ServiceApplication a = ServiceApplication.fromJson(<String, dynamic>{
        'costLabour': -5000,
        'costMaterials': 999999999999,
      });
      expect(a.costLabour, 0);
      expect(a.costMaterials, kMaxQuotePrice);
    });

    test('a legacy offer parses with every new field at its default', () {
      final ServiceApplication a = ServiceApplication.fromJson(
          <String, dynamic>{'contractorPhone': '+966500000002', 'price': 500});
      expect(a.costLabour, 0);
      expect(a.vat, QuoteVat.unspecified);
      expect(a.vatRate, 0);
      expect(a.payablePrice, 500);
      expect(a.hasBreakdown, isFalse);
    });

    test('all six fields round-trip', () {
      final ServiceApplication a = offer(
          price: 100000, vat: QuoteVat.excluded, vatRate: 15,
          labour: 45000, materials: 40000, equipment: 12000, other: 3000);
      final ServiceApplication b = ServiceApplication.fromJson(a.toJson());
      expect(b.costLabour, 45000);
      expect(b.costMaterials, 40000);
      expect(b.costEquipment, 12000);
      expect(b.costOther, 3000);
      expect(b.vat, QuoteVat.excluded);
      expect(b.vatRate, 15);
    });
  });

  group('comparison', () {
    test('THE ONE THAT MATTERS: cheapest ranks on what is actually paid', () {
      // 100,000 + VAT is 115,000. The other offer is 110,000 all in. Ordering
      // on the raw figure puts the first on top and prints «الأقل سعراً» on the
      // dearer offer.
      final ServiceApplication exclusive = offer(
          phone: '+966500000002', price: 100000, vat: QuoteVat.excluded,
          date: '2026-09-09 01:00:00.000000');
      final ServiceApplication inclusive = offer(
          phone: '+966500000003', price: 110000, vat: QuoteVat.included,
          date: '2026-09-09 02:00:00.000000');

      final List<ServiceApplication> ranked = sortApplications(
          <ServiceApplication>[exclusive, inclusive], QuoteSort.cheapest);
      expect(ranked.first.contractorPhone, inclusive.contractorPhone);
    });

    test('the summary reports payable figures', () {
      final QuoteSummary s = QuoteSummary.of(<ServiceApplication>[
        offer(phone: '+966500000002', price: 100000, vat: QuoteVat.excluded),
        offer(phone: '+966500000003', price: 110000, vat: QuoteVat.included),
      ]);
      expect(s.lowestPrice, 110000);
      expect(s.highestPrice, 115000);
      expect(s.quotedCount, 2);
      expect(s.isComparable, isTrue);
    });

    test('vatMixed is a disagreement, not an absence', () {
      // Every offer saying nothing is not a mixture — it is a platform that
      // never asked, which is the whole back catalogue.
      expect(
          QuoteSummary.of(<ServiceApplication>[
            offer(phone: '+966500000002', price: 1000),
            offer(phone: '+966500000003', price: 2000),
          ]).vatMixed,
          isFalse);
      expect(
          QuoteSummary.of(<ServiceApplication>[
            offer(phone: '+966500000002', price: 1000, vat: QuoteVat.included),
            offer(phone: '+966500000003', price: 2000, vat: QuoteVat.included),
          ]).vatMixed,
          isFalse);
      expect(
          QuoteSummary.of(<ServiceApplication>[
            offer(phone: '+966500000002', price: 1000, vat: QuoteVat.included),
            offer(phone: '+966500000003', price: 2000, vat: QuoteVat.excluded),
          ]).vatMixed,
          isTrue);
    });

    test('breakdownCount counts only live offers that broke their price down',
        () {
      final QuoteSummary s = QuoteSummary.of(<ServiceApplication>[
        offer(phone: '+966500000002', price: 1000, labour: 1000),
        offer(phone: '+966500000003', price: 2000),
        offer(
            phone: '+966500000004',
            price: 3000,
            labour: 3000,
            status: ServiceApplicationStatus.withdrawn),
      ]);
      expect(s.breakdownCount, 1);
    });

    test('an unpriced offer still sinks and never sets the floor', () {
      final QuoteSummary s = QuoteSummary.of(<ServiceApplication>[
        offer(phone: '+966500000002', price: 0),
        offer(phone: '+966500000003', price: 50000, vat: QuoteVat.included),
      ]);
      expect(s.lowestPrice, 50000);
      expect(s.quotedCount, 1);
      expect(s.isComparable, isFalse);

      final List<ServiceApplication> ranked = sortApplications(
          <ServiceApplication>[
            offer(phone: '+966500000002', price: 0),
            offer(phone: '+966500000003', price: 50000),
          ],
          QuoteSort.cheapest);
      expect(ranked.first.price, 50000);
    });
  });

  group('staged bids', () {
    ServiceApplication staged(List<ProposedStage> stages, {num price = 0}) =>
        ServiceApplication(
          contractorPhone: '+966500000002',
          contractorName: 'مقاول',
          contractorImageUrl: '',
          message: 'عرضي',
          date: '2026-09-09 01:00:00.000000',
          price: price,
          proposedStages: stages,
        );

    test('a lump-sum offer is not staged; a staged one sums and times', () {
      expect(offer(price: 100000).isStaged, isFalse);

      final ServiceApplication a = staged(<ProposedStage>[
        ProposedStage(
            id: 'p1', title: 'الأساسات', amount: 40000, durationDays: 20,
            note: 'حفر وصب قواعد ورقاب أعمدة'),
        ProposedStage(
            id: 'p2', title: 'العظم', amount: 60000, durationDays: 45),
      ], price: 100000);
      expect(a.isStaged, isTrue);
      expect(a.stagedTotal, 100000);
      expect(a.stagedDurationDays, 65);
      expect(a.stagedMatchesPrice, isTrue);
      expect(a.proposedStages.first.note, 'حفر وصب قواعد ورقاب أعمدة');
    });

    test('a mismatch is reported, not refused', () {
      // A contractor may quote a round number that is not the sum of their own
      // schedule, and denying the write over it is a form nobody can submit.
      expect(
          staged(<ProposedStage>[
            ProposedStage(id: 'p1', title: 'الأساسات', amount: 40000),
          ], price: 100000).stagedMatchesPrice,
          isFalse);
      // A lump sum never reads as mismatched.
      expect(offer(price: 100000).stagedMatchesPrice, isTrue);
    });

    test('the list is capped and junk elements dropped', () {
      expect(
          staged(<ProposedStage>[
            for (int i = 0; i < kMaxProposedStages + 5; i++)
              ProposedStage(id: 'p$i', title: 'م'),
          ]).proposedStages.length,
          kMaxProposedStages);

      final ServiceApplication parsed =
          ServiceApplication.fromJson(<String, dynamic>{
        'proposedStages': <dynamic>['nonsense', 7, <String, dynamic>{'title': 'الأساسات'}],
      });
      expect(parsed.proposedStages.length, 1);
      expect(parsed.proposedStages.first.title, 'الأساسات');
    });

    test('each milestone clamps its own money and days', () {
      final ProposedStage p = ProposedStage.fromJson(<String, dynamic>{
        'title': 'م', 'amount': -5, 'durationDays': 99999,
        'note': 'ن' * 400,
      });
      expect(p.amount, 0);
      expect(p.durationDays, kMaxQuoteDurationDays);
      expect(p.note.length, ProposedStage.maxNoteLength);
    });

    test('a legacy offer is a lump sum, and round-trips as one', () {
      final ServiceApplication a =
          ServiceApplication.fromJson(<String, dynamic>{'price': 500});
      expect(a.proposedStages, isEmpty);
      expect(a.isStaged, isFalse);

      final ServiceApplication b = ServiceApplication.fromJson(
          staged(<ProposedStage>[
            ProposedStage(id: 'p1', title: 'الأساسات', amount: 1, durationDays: 2, note: 'ن'),
          ]).toJson());
      expect(b.proposedStages.single.title, 'الأساسات');
      expect(b.proposedStages.single.durationDays, 2);
      expect(b.proposedStages.single.note, 'ن');
    });
  });
}
