import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/asked_service_model.dart';

AskedService _service({Map<String, dynamic> extra = const <String, dynamic>{}}) {
  return AskedService.fromJson(<String, dynamic>{
    'customerName': 'عميل',
    'customerImageUrl': '',
    'customerPhone': '+966500000001',
    'serviceDetails': 'بناء ملحق خارجي',
    'date': '2026-01-01 10:00:00.000',
    'location': 'الرياض',
    ...extra,
  });
}

void main() {
  group('status derivation for documents that predate the lifecycle', () {
    test('no status and no isOpen reads as open, like the whole backlog', () {
      final AskedService service = _service();
      expect(service.status, AskedServiceStatus.open);
      expect(service.isOpen, isTrue);
    });

    test('no status falls back to the boolean', () {
      expect(_service(extra: <String, dynamic>{'isOpen': true}).status,
          AskedServiceStatus.open);
      expect(_service(extra: <String, dynamic>{'isOpen': false}).status,
          AskedServiceStatus.closed);
    });

    test('an unrecognised status from a newer build degrades to the boolean',
        () {
      final AskedService service = _service(extra: <String, dynamic>{
        'status': 'archived',
        'isOpen': false,
      });
      expect(service.status, AskedServiceStatus.closed);
    });
  });

  group('the lifecycle states', () {
    test('every status round-trips by name', () {
      for (final AskedServiceStatus status in AskedServiceStatus.values) {
        final AskedService service = _service(extra: <String, dynamic>{
          'status': status.name,
          // Deliberately contradictory, to prove the explicit status wins.
          'isOpen': true,
        });
        expect(service.status, status);
        expect(AskedService.fromJson(service.toJson()).status, status);
      }
    });

    test('only an open request accepts offers', () {
      expect(
          _service(extra: <String, dynamic>{'status': 'open'}).isOpen, isTrue);
      for (final String taken in <String>[
        'inProgress',
        'completed',
        'closed'
      ]) {
        expect(_service(extra: <String, dynamic>{'status': taken}).isOpen,
            isFalse,
            reason: '$taken must be off the market');
      }
    });

    test('toJson writes status and isOpen together, agreeing', () {
      final AskedService service =
          _service(extra: <String, dynamic>{'status': 'inProgress'});
      final Map<String, dynamic> json = service.toJson();
      expect(json['status'], 'inProgress');
      expect(json['isOpen'], isFalse);
    });

    test('completedAt survives the round trip', () {
      final AskedService service = _service(extra: <String, dynamic>{
        'status': 'completed',
        'completedAt': '2026-06-01 09:00:00.000',
      });
      expect(service.isCompleted, isTrue);
      expect(AskedService.fromJson(service.toJson()).completedAt,
          '2026-06-01 09:00:00.000');
    });

    test('the legacy isOpen setter only speaks open and closed', () {
      final AskedService service =
          _service(extra: <String, dynamic>{'status': 'inProgress'});
      // The manual toggle closing an in-progress project takes it to closed —
      // the toggle is hidden for that state in the UI, but the setter's
      // meaning stays total rather than throwing.
      service.isOpen = false;
      expect(service.status, AskedServiceStatus.closed);
      service.isOpen = true;
      expect(service.status, AskedServiceStatus.open);
    });

    test('the feed filters still ride on the boolean', () {
      final AskedService building =
          _service(extra: <String, dynamic>{'status': 'inProgress'});
      // A project being built is not "still looking for a contractor".
      expect(AskedServiceFilter.open.matches(building.isOpen), isFalse);
      expect(AskedServiceFilter.closed.matches(building.isOpen), isTrue);
      expect(AskedServiceFilter.all.matches(building.isOpen), isTrue);
    });
  });
}
