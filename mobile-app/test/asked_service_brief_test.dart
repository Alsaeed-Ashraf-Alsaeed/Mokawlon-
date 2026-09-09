// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/projects/project_schema.dart';

/// The three fields that turn a paragraph into a brief, and the back
/// catalogue's right to keep reading exactly as it always did.
///
/// Every request in production predates all of this. None of them can be
/// allowed to render differently, throw, or lose an answer on a round trip
/// through a build that does not know the type they name.
void main() {
  AskedService bare({Map<String, dynamic>? extra}) =>
      AskedService.fromJson(<String, dynamic>{
        'customerName': 'سعيد',
        'customerPhone': '+966500000001',
        'serviceDetails': 'ترميم حمام',
        'date': '2026-09-09 01:00:00.000000',
        'location': 'الرياض',
        ...?extra,
      });

  group('the back catalogue', () {
    test('a request written before the catalogue reads as a brief-less one',
        () {
      final AskedService r = bare();
      expect(r.projectType, '');
      expect(r.contractScope, '');
      expect(r.specs, isEmpty);
      expect(r.spec, isNull);
      expect(r.hasBrief, isFalse);
      // Not a crash and not a guess: the scope degrades to the one whose
      // questions are the superset, so nothing is hidden.
      expect(r.scope, ProjectScope.supplyAndInstall);
    });

    test('a type this build does not know is kept, not dropped', () {
      // A request written by a newer build must survive a round trip through an
      // older one. Rendering nothing is correct; erasing the field is not,
      // because the next write would send the erasure back to the server.
      final AskedService r = bare(extra: <String, dynamic>{
        'projectType': 'somethingNewer',
        'specs': <String, dynamic>{'unknownKey': 'قيمة'},
      });
      expect(r.projectType, 'somethingNewer');
      expect(r.spec, isNull);
      expect(r.hasBrief, isFalse);
      expect(r.specs['unknownKey'], 'قيمة');
      expect(r.toJson()['projectType'], 'somethingNewer');
      expect((r.toJson()['specs'] as Map)['unknownKey'], 'قيمة');
    });
  });

  group('specs parsing fails closed', () {
    test('a list where a map belongs reads as no answers', () {
      // This document is writable by any signed-in user. A list reaching
      // `specs[field.key]` throws on somebody else's screen.
      expect(bare(extra: <String, dynamic>{'specs': <String>['a', 'b']}).specs,
          isEmpty);
      expect(bare(extra: <String, dynamic>{'specs': 'nonsense'}).specs, isEmpty);
      expect(bare(extra: <String, dynamic>{'specs': 42}).specs, isEmpty);
      expect(bare(extra: <String, dynamic>{'specs': null}).specs, isEmpty);
    });

    test('nulls are dropped rather than kept', () {
      // A cleared answer is an absent one, and a stored null would spend an
      // entry against the rules ceiling for nothing.
      final AskedService r = bare(extra: <String, dynamic>{
        'specs': <String, dynamic>{'propertyKind': 'شقة', 'floors': null},
      });
      expect(r.specs.containsKey('floors'), isFalse);
      expect(r.specs['propertyKind'], 'شقة');
    });

    test('a map larger than the rules will store is truncated, not refused',
        () {
      // The rules refuse the write; the model must not be the thing that
      // throws, and must not hand the form a map it cannot submit.
      final Map<String, dynamic> huge = <String, dynamic>{
        for (int i = 0; i < kMaxProjectSpecEntries + 25; i++) 'k$i': i,
      };
      expect(bare(extra: <String, dynamic>{'specs': huge}).specs.length,
          kMaxProjectSpecEntries);
      // The constructor caps it too, so no construction path can produce one.
      expect(
          AskedService(
            customerName: 'س',
            customerImageUrl: '',
            customerPhone: '+966500000001',
            serviceDetails: 'x',
            date: 'd',
            location: 'الرياض',
            specs: huge,
          ).specs.length,
          kMaxProjectSpecEntries);
    });

    test('non-string keys are dropped', () {
      final AskedService r = bare(extra: <String, dynamic>{
        'specs': <dynamic, dynamic>{7: 'x', 'propertyKind': 'فيلا'},
      });
      expect(r.specs.length, 1);
      expect(r.specs['propertyKind'], 'فيلا');
    });
  });

  group('a request posted through the catalogue', () {
    test('round-trips its brief', () {
      final AskedService r = bare(extra: <String, dynamic>{
        'projectType': 'bathroom',
        'contractScope': 'labourOnly',
        'specs': <String, dynamic>{'bathroomCount': 2, 'stripToSlab': true},
      });
      expect(r.spec?.key, 'bathroom');
      expect(r.scope, ProjectScope.labourOnly);
      expect(r.hasBrief, isTrue);

      final AskedService again = AskedService.fromJson(r.toJson());
      expect(again.projectType, 'bathroom');
      expect(again.contractScope, 'labourOnly');
      expect(again.specs['bathroomCount'], 2);
      expect(again.specs['stripToSlab'], true);
    });

    test('toJson writes all three, so the rules see the same shape the site '
        'writes', () {
      final Map<String, dynamic> json = bare().toJson();
      expect(json.containsKey('projectType'), isTrue);
      expect(json.containsKey('contractScope'), isTrue);
      expect(json.containsKey('specs'), isTrue);
    });

    test('the document stays well inside the 60-field rules ceiling', () {
      // `sizeOk()` refuses a document with 60 or more top-level fields, and the
      // answers deliberately live in one map rather than as fields for exactly
      // this reason.
      expect(bare().toJson().length, lessThan(60));
    });

    test('a stored scope this build does not know degrades to the superset',
        () {
      final AskedService r =
          bare(extra: <String, dynamic>{'contractScope': 'somethingNewer'});
      expect(r.contractScope, 'somethingNewer');
      expect(r.scope, ProjectScope.supplyAndInstall);
    });
  });
}
