import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/asked_service_model.dart';

AskedService _request({
  String details = 'بناء فيلا دورين',
  String location = 'الرياض',
  List<String>? services,
}) {
  return AskedService(
    customerName: 'عميل',
    customerImageUrl: '',
    customerPhone: '+966500000000',
    serviceDetails: details,
    date: '2026-08-20 10:00:00.000',
    location: location,
    services: services,
  );
}

void main() {
  group('feed search', () {
    test('an empty query matches everything', () {
      // A cleared search box must restore the feed, not empty it.
      final AskedService request = _request();
      expect(request.matchesQuery(''), isTrue);
      expect(request.matchesQuery('   '), isTrue);
    });

    test('matches on the project details', () {
      expect(_request().matchesQuery('فيلا'), isTrue);
      expect(_request().matchesQuery('مسبح'), isFalse);
    });

    test('matches on the city and on a trade', () {
      final AskedService request =
          _request(location: 'جازان', services: <String>['كهربائي']);
      expect(request.matchesQuery('جازان'), isTrue);
      expect(request.matchesQuery('كهربائي'), isTrue);
    });

    test('folds Arabic, so a realistic typo still finds the project', () {
      // Raw string comparison fails nearly every real Arabic query — which is
      // why the app already folds text for the contractor directory.
      final AskedService request =
          _request(details: 'صيانة وتشطيب', services: <String>['كهربائي']);
      expect(request.matchesQuery('كهربايي'), isTrue);
      expect(request.matchesQuery('صيانه'), isTrue);
    });

    test('ignores surrounding whitespace in the query', () {
      expect(_request().matchesQuery('  فيلا  '), isTrue);
    });
  });
}
