import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/service_application_model.dart';

AskedService _request({
  List<String>? services,
  num budgetMin = 0,
  num budgetMax = 0,
}) {
  return AskedService(
    customerName: 'عميل',
    customerImageUrl: '',
    customerPhone: '+966500000000',
    serviceDetails: 'مشروع',
    date: '2026-08-20 10:00:00.000',
    location: 'الرياض',
    services: services,
    budgetMin: budgetMin,
    budgetMax: budgetMax,
  );
}

void main() {
  group('AskedService.matchesServices', () {
    test('an uncategorised request reaches every contractor', () {
      // The rule the whole matched feed rests on. Every request posted before
      // categories existed has an empty list, and dropping those would delete
      // the back catalogue from the only screen contractors use.
      final AskedService legacy = _request();
      expect(legacy.services, isEmpty);
      expect(legacy.matchesServices(<String>['كهربائي']), isTrue);
      expect(legacy.matchesServices(<String>[]), isTrue);
    });

    test('matches on any overlapping trade, not all of them', () {
      final AskedService request =
          _request(services: <String>['كهربائي', 'سباك']);
      expect(request.matchesServices(<String>['سباك']), isTrue);
      expect(request.matchesServices(<String>['دهان', 'كهربائي']), isTrue);
    });

    test('a contractor in another trade does not see it', () {
      final AskedService request = _request(services: <String>['كهربائي']);
      expect(request.matchesServices(<String>['نجار مسلح']), isFalse);
      expect(request.matchesServices(<String>[]), isFalse);
    });

    test('matching survives the padded entry in the jobs list', () {
      // `jobs` contains ' نقل عفش' with a leading space. Comparing raw strings
      // silently never matches it, so that trade would be the one category
      // whose requests reached nobody.
      final AskedService request = _request(services: <String>['نقل عفش']);
      expect(request.matchesServices(<String>[' نقل عفش']), isTrue);
    });
  });

  group('AskedService budget', () {
    test('no budget stated is the default and covers nothing', () {
      final AskedService request = _request();
      expect(request.hasBudget, isFalse);
      // There is nothing to be "within" — this must not read as approval.
      expect(request.budgetCovers(100000), isFalse);
    });

    test('a full range covers only what falls inside it', () {
      final AskedService request =
          _request(budgetMin: 300000, budgetMax: 500000);
      expect(request.budgetCovers(400000), isTrue);
      expect(request.budgetCovers(300000), isTrue);
      expect(request.budgetCovers(500000), isTrue);
      expect(request.budgetCovers(299999), isFalse);
      expect(request.budgetCovers(500001), isFalse);
    });

    test('a lone ceiling means "no more than", not "exactly"', () {
      final AskedService request = _request(budgetMax: 500000);
      expect(request.budgetCovers(50), isTrue);
      expect(request.budgetCovers(500001), isFalse);
    });

    test('a lone floor means "at least"', () {
      final AskedService request = _request(budgetMin: 300000);
      expect(request.budgetCovers(9000000), isTrue);
      expect(request.budgetCovers(299999), isFalse);
    });

    test('a non-positive offer is never inside a budget', () {
      // An offer priced "after a site visit" carries 0 and must not be
      // reported as within budget.
      final AskedService request = _request(budgetMax: 500000);
      expect(request.budgetCovers(0), isFalse);
      expect(request.budgetCovers(-1), isFalse);
    });
  });

  group('AskedService parsing', () {
    test('a request written before this feature reads as uncategorised', () {
      final AskedService request = AskedService.fromJson(<String, dynamic>{
        'customerName': 'عميل',
        'customerPhone': '+966500000000',
        'serviceDetails': 'بناء فيلا',
        'date': '2026-01-01 00:00:00.000',
      });

      expect(request.services, isEmpty);
      expect(request.hasBudget, isFalse);
      expect(request.isOpen, isTrue); // the pre-existing legacy guarantee
    });

    test('junk inside the services array is dropped, not stringified', () {
      // A stray number here would otherwise render as a trade chip reading '3'
      // and could never match any contractor.
      final AskedService request = AskedService.fromJson(<String, dynamic>{
        'services': <dynamic>['كهربائي', 3, '', '   ', null, 'سباك'],
      });
      expect(request.services, <String>['كهربائي', 'سباك']);
    });

    test('services are trimmed on the way in', () {
      final AskedService request = AskedService.fromJson(<String, dynamic>{
        'services': <dynamic>[' نقل عفش'],
      });
      expect(request.services, <String>['نقل عفش']);
    });

    test('a negative or absurd budget is refused', () {
      // Every document in this project is writable by anyone — there is no
      // Firebase Auth — so a hostile budget must not become a rendered range.
      final AskedService request = AskedService.fromJson(<String, dynamic>{
        'budgetMin': -5000,
        'budgetMax': 1e30,
      });
      expect(request.budgetMin, 0);
      expect(request.budgetMax, 100000000);
    });

    test('services and budget round-trip through toJson', () {
      final AskedService request = _request(
        services: <String>['كهربائي'],
        budgetMin: 100,
        budgetMax: 200,
      );
      final AskedService back =
          AskedService.fromJson(Map<String, dynamic>.from(request.toJson()));

      expect(back.services, <String>['كهربائي']);
      expect(back.budgetMin, 100);
      expect(back.budgetMax, 200);
    });
  });

  group('budget and quote together', () {
    ServiceApplication offer(num price) => ServiceApplication(
          contractorPhone: '+966500000001',
          contractorName: 'مقاول',
          contractorImageUrl: '',
          message: 'عرض',
          date: '2026-08-20 10:00:00.000',
          price: price,
        );

    test('an offer is judged against the stated range', () {
      final AskedService request =
          _request(budgetMin: 300000, budgetMax: 500000);

      expect(request.budgetCovers(offer(420000).price), isTrue);
      expect(request.budgetCovers(offer(620000).price), isFalse);
      // Priced after a site visit: no verdict is possible.
      expect(request.budgetCovers(offer(0).price), isFalse);
    });
  });
}
