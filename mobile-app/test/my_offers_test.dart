import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/service_application_model.dart';

ServiceApplication _application({
  num price = 0,
  ServiceApplicationStatus status = ServiceApplicationStatus.pending,
  String projectSummary = '',
  String projectLocation = '',
  String customerName = '',
}) {
  return ServiceApplication(
    contractorPhone: '+966500000001',
    contractorName: 'مقاول',
    contractorImageUrl: '',
    message: 'عرض',
    date: '2026-08-20 10:00:00.000',
    status: status,
    price: price,
    projectSummary: projectSummary,
    projectLocation: projectLocation,
    customerName: customerName,
  );
}

MyOffer _offer({
  num price = 0,
  ServiceApplicationStatus status = ServiceApplicationStatus.pending,
  String projectSummary = '',
  String serviceDate = '2026-08-20 10:00:00.000',
}) {
  return MyOffer(
    application: _application(
      price: price,
      status: status,
      projectSummary: projectSummary,
    ),
    customerPhone: '+966500000000',
    serviceDate: serviceDate,
  );
}

void main() {
  group('MyOffer', () {
    test('titles the row with the denormalised project excerpt', () {
      final MyOffer offer = _offer(projectSummary: 'بناء فيلا دورين');
      expect(offer.title, 'بناء فيلا دورين');
      expect(offer.hasContext, isTrue);
    });

    test('an offer filed before the excerpt existed still titles itself', () {
      // These rows must stay openable and legible rather than rendering blank
      // or costing a read of the parent request just to fill one line.
      final MyOffer offer = _offer(serviceDate: '2026-01-15 08:30:00.000');
      expect(offer.title, contains('2026-01-15'));
      expect(offer.hasContext, isFalse);
    });

    test('a malformed service date does not crash the title', () {
      final MyOffer offer = _offer(serviceDate: '2026');
      expect(offer.title, contains('2026'));
    });
  });

  group('project context round-trip', () {
    test('the excerpt, city and customer survive Firestore', () {
      final ServiceApplication written = _application(
        projectSummary: 'تشطيب شقة',
        projectLocation: 'الرياض',
        customerName: 'سعد',
      );
      final ServiceApplication read =
          ServiceApplication.fromJson(written.toJson());

      expect(read.projectSummary, 'تشطيب شقة');
      expect(read.projectLocation, 'الرياض');
      expect(read.customerName, 'سعد');
    });

    test('an offer written before the fields existed reads as blank', () {
      final ServiceApplication read =
          ServiceApplication.fromJson(<String, dynamic>{'price': 1000});
      expect(read.projectSummary, '');
      expect(read.projectLocation, '');
      expect(read.customerName, '');
    });
  });

  group('OfferFilter: «عروضي»\'s chips (the owner, 16 Nov 2026; their names, 17 Nov)', () {
    MyOffer offer({OfferFilter? chip, ServiceApplicationStatus status = ServiceApplicationStatus.pending}) =>
        MyOffer(application: _application(status: status), customerPhone: '', serviceDate: '', projectApiId: 'p', chip: chip);
    const List<OfferFilter> partition = <OfferFilter>[
      OfferFilter.open, OfferFilter.accepted, OfferFilter.done, OfferFilter.notAccepted, OfferFilter.withdrawn,
      OfferFilter.cancelled, OfferFilter.closed,
    ];

    test('the eight chips, in the owner\'s words and in this order, each its server name', () {
      expect(OfferFilter.values.map((OfferFilter f) => f.label),
          <String>['الكل', 'نشط', 'مقبول - جارٍ', 'مقبول - مكتمل', 'مرفوض', 'مسحوب', 'ملغي', 'مغلق']);
      expect(OfferFilter.values.map((OfferFilter f) => f.wire),
          <String>['all', 'open', 'accepted', 'done', 'notAccepted', 'withdrawn', 'cancelled', 'closed']);
      for (final OfferFilter f in OfferFilter.values) {
        expect(OfferFilter.fromWire(f.wire), f);
      }
      expect(<OfferFilter?>[OfferFilter.fromWire('pending'), OfferFilter.fromWire(null), OfferFilter.fromWire(3)], <OfferFilter?>[null, null, null]);
    });

    test('what each chip holds, in a line, and what it says when it holds nothing', () {
      expect(OfferFilter.values.map((OfferFilter f) => f.hint), <String>[
        'كل عروضك على المشاريع',
        'أرسلت عرضك ولم يختر العميل أحدًا بعد',
        'قبل العميل عرضك والعمل جارٍ',
        'قبل العميل عرضك واكتمل المشروع',
        'رفض العميل عرضك أو اختار عرضًا آخر',
        'سحبت عرضك',
        'قُبل عرضك ثم ألغى العميل المشروع',
        'أُغلق المشروع قبل أن يختار العميل أحدًا، أو لم يعد متاحًا',
      ]);
      expect(OfferFilter.values.map((OfferFilter f) => f.emptyLine), <String>[
        'لم تقدم أي عرض حتى الآن',
        'لا توجد عروض نشطة',
        'لا توجد عروض مقبولة قيد التنفيذ',
        'لا توجد عروض مكتملة بعد',
        'لا توجد عروض مرفوضة',
        'لا توجد عروض مسحوبة',
        'لا توجد عروض ملغاة',
        'لا توجد عروض مغلقة',
      ]);
    });

    test('AN OFFER\'S OWN CHIP is one of the seven: «الكل», an older build\'s «نشطة» (`active`) and an unknown name are none', () {
      for (final OfferFilter f in partition) {
        expect(OfferFilter.chipFromWire(f.wire), f);
      }
      expect(<OfferFilter?>[
        OfferFilter.chipFromWire('all'), OfferFilter.chipFromWire('active'), OfferFilter.chipFromWire('pending'),
        OfferFilter.chipFromWire(''), OfferFilter.chipFromWire(null), OfferFilter.chipFromWire(7),
      ], <OfferFilter?>[null, null, null, null, null, null]);
    });

    test('الكل keeps every offer, of every status, under every chip', () {
      for (final ServiceApplicationStatus status in ServiceApplicationStatus.values) {
        for (final OfferFilter chip in partition) {
          expect(OfferFilter.all.matches(offer(chip: chip, status: status)), isTrue);
        }
      }
    });

    test('A CHIP OF THE PARTITION holds exactly the offers the server put under it', () {
      for (final OfferFilter at in partition) {
        for (final OfferFilter chip in partition) {
          expect(chip.matches(offer(chip: at)), chip == at, reason: '«${chip.label}» and an offer under «${at.label}»');
        }
      }
    });

    test('THE SERVER\'S CHIP DECIDES, not the offer\'s status: a waiting offer on a closed project is «مغلق», never «نشط»; '
        'an accepted one on a cancelled project «ملغي», never «مقبول - جارٍ»', () {
      final MyOffer shut = offer(chip: OfferFilter.closed);
      expect(<bool>[OfferFilter.closed.matches(shut), OfferFilter.open.matches(shut)], <bool>[true, false]);
      expect(shut.standing.cardLabel, 'مغلق');
      final MyOffer finished = offer(chip: OfferFilter.done, status: ServiceApplicationStatus.approved);
      expect(<bool>[OfferFilter.done.matches(finished), OfferFilter.accepted.matches(finished)], <bool>[true, false]);
      expect(finished.standing.cardLabel, 'مقبول - مكتمل');
      final MyOffer called = offer(chip: OfferFilter.cancelled, status: ServiceApplicationStatus.approved);
      expect(<bool>[OfferFilter.cancelled.matches(called), OfferFilter.accepted.matches(called)], <bool>[true, false]);
      expect(called.standing.cardLabel, 'ملغي');
    });

    test('FROM A STORE THAT SENDS NO CHIP, the offer\'s own status says the nearest', () {
      expect(<OfferFilter>[
        offer().standing,
        offer(status: ServiceApplicationStatus.approved).standing,
        offer(status: ServiceApplicationStatus.rejected).standing,
        offer(status: ServiceApplicationStatus.withdrawn).standing,
      ], <OfferFilter>[OfferFilter.open, OfferFilter.accepted, OfferFilter.notAccepted, OfferFilter.withdrawn]);
    });

    test('each offer\'s word on its card is its chip\'s', () {
      expect(partition.map((OfferFilter f) => offer(chip: f).standing.cardLabel),
          <String>['نشط', 'مقبول - جارٍ', 'مقبول - مكتمل', 'مرفوض', 'مسحوب', 'ملغي', 'مغلق']);
    });
  });

  group('OfferSort and OfferCounts', () {
    test('the four orders, newest first the default', () {
      expect(OfferSort.values.map((OfferSort o) => o.label), <String>['الأحدث', 'الأقدم', 'الأعلى سعرًا', 'الأقل سعرًا']);
      expect(OfferSort.values.map((OfferSort o) => o.wire), <String>['latest', 'oldest', 'priceHigh', 'priceLow']);
      expect(OfferSort.values.first, OfferSort.latest);
    });

    test('the counts as the server sends them, every chip by its name; none from a page that sends none', () {
      final OfferCounts? c = OfferCounts.fromJson(<String, dynamic>{
        'all': 11, 'active': 2, 'open': 1, 'accepted': 1, 'done': 1, 'notAccepted': 2, 'withdrawn': 1, 'cancelled': 1, 'closed': 4,
      });
      // `active`, an older build's «نشطة», is no chip of this build's: its count is read by nobody here.
      expect(OfferFilter.values.map((OfferFilter f) => c?.of(f)), <int?>[11, 1, 1, 1, 2, 1, 1, 4]);
      expect(OfferCounts.fromJson(null), isNull);
      expect(OfferCounts.fromJson(<String, dynamic>{'open': 4})?.of(OfferFilter.closed), isNull, reason: 'a chip it did not say is not 0');
    });
  });

  group('OffersSummary', () {

    test('A WAITING OFFER ON A CLOSED PROJECT is not work in play: «قيد المراجعة» sums the open ones alone (16 Nov 2026)', () {
      MyOffer at(OfferFilter chip, int price) => MyOffer(
          application: _application(status: ServiceApplicationStatus.pending, price: price),
          customerPhone: '', serviceDate: '', projectApiId: 'p', chip: chip);
      final OffersSummary summary = OffersSummary.of(<MyOffer>[at(OfferFilter.open, 1000), at(OfferFilter.closed, 50000)]);
      expect(<num>[summary.total, summary.pending, summary.pendingValue], <num>[2, 1, 1000]);
    });
    test('an empty pipeline is all zeros, not a division by zero', () {
      const OffersSummary summary = OffersSummary.empty;
      expect(summary.total, 0);
      expect(summary.approvedValue, 0);
      expect(summary.commissionOnWon, 0);
      expect(OffersSummary.of(<MyOffer>[]).total, 0);
    });

    test('won and waiting work are totalled separately', () {
      final OffersSummary summary = OffersSummary.of(<MyOffer>[
        _offer(price: 400000, status: ServiceApplicationStatus.approved),
        _offer(price: 250000, status: ServiceApplicationStatus.approved),
        _offer(price: 100000),
        _offer(price: 60000),
      ]);

      expect(summary.total, 4);
      expect(summary.approved, 2);
      expect(summary.pending, 2);
      expect(summary.approvedValue, 650000);
      expect(summary.pendingValue, 160000);
    });

    test('a rejected offer counts in the total and in neither value', () {
      // Folding it into either figure would overstate the pipeline: it is
      // neither won work nor work still in play.
      final OffersSummary summary = OffersSummary.of(<MyOffer>[
        _offer(price: 900000, status: ServiceApplicationStatus.rejected),
        _offer(price: 100000, status: ServiceApplicationStatus.approved),
      ]);

      expect(summary.total, 2);
      expect(summary.approved, 1);
      expect(summary.pending, 0);
      expect(summary.approvedValue, 100000);
      expect(summary.pendingValue, 0);
    });

    test('offers with no price are counted but add nothing to the money', () {
      // Silently adding zero for a "price after a site visit" offer would make
      // the totals read low rather than read honestly, so the screen reports
      // how many are excluded.
      final OffersSummary summary = OffersSummary.of(<MyOffer>[
        _offer(status: ServiceApplicationStatus.approved),
        _offer(price: 300000, status: ServiceApplicationStatus.approved),
        _offer(),
      ]);

      expect(summary.total, 3);
      expect(summary.approved, 2);
      expect(summary.approvedValue, 300000);
      expect(summary.unpricedCount, 2);
    });

    test('commission is 1% of the work actually won', () {
      final OffersSummary summary = OffersSummary.of(<MyOffer>[
        _offer(price: 400000, status: ServiceApplicationStatus.approved),
        // Still pending: not owed, and must not be billed for.
        _offer(price: 1000000),
      ]);

      expect(summary.approvedValue, 400000);
      expect(summary.commissionOnWon, 4000);
    });
  });
}
