// The two feeds whose identity lives in the row's ANCESTORS, not its payload:
// an offer (users/{customerPhone}/askedServices/{serviceDate}/applications/{id})
// and a project under review (users/{owner}/askedServices/{date}). Before
// `PageRow` these read `doc.reference.parent.parent` and had no test; a JSON
// row carries no path, so the rule is held here rather than by a comment.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _customer = '+966552180135';
const String _stale = '+966552180136';

Map<String, dynamic> _application() => <String, dynamic>{
      'contractorPhone': '+966552180137',
      'status': 'pending',
      'message': 'عرض',
      'price': 1000,
    };

void main() {
  group('an offer is identified by its ancestors', () {
    test('customer phone and service date come from the path, outermost first',
        () {
      final MyOffer? offer = UsersCubit.offerFrom(PageRow(
        id: 'app-1',
        data: _application(),
        ancestors: <String>[_customer, '2026-09-23 10:00:00.000'],
      ));
      expect(offer, isNotNull);
      expect(offer!.customerPhone, _customer);
      expect(offer.serviceDate, '2026-09-23 10:00:00.000');
    });

    test('a row too shallow to be an offer on a project is skipped, not guessed',
        () {
      expect(
        UsersCubit.offerFrom(PageRow(
          id: 'app-1',
          data: _application(),
          ancestors: <String>[_customer],
        )),
        isNull,
      );
      expect(
        UsersCubit.offerFrom(PageRow(id: 'app-1', data: _application())),
        isNull,
      );
    });

    test('a row with no payload is not an offer', () {
      expect(
        UsersCubit.offerFrom(const PageRow(
          id: 'app-1',
          data: <String, dynamic>{},
          ancestors: <String>[_customer, 'd'],
        )),
        isNull,
      );
    });
  });

  group('a project under review is owned by its parent, not its payload', () {
    test('the parent id overrides a stale customerPhone in the payload', () {
      final AskedService? project = UsersCubit.projectForReviewFrom(const PageRow(
        id: '2026-09-23 10:00:00.000',
        data: <String, dynamic>{
          'customerPhone': _stale,
          'serviceDetails': 'ترميم واجهة',
          'status': 'pending',
        },
        ancestors: <String>[_customer],
      ));
      expect(project, isNotNull);
      expect(project!.customerPhone, _customer);
    });

    test('with no ancestor the payload stands; with no payload there is no row',
        () {
      final AskedService? project = UsersCubit.projectForReviewFrom(const PageRow(
        id: 'd',
        data: <String, dynamic>{'customerPhone': _stale},
      ));
      expect(project?.customerPhone, _stale);
      expect(
        UsersCubit.projectForReviewFrom(
            const PageRow(id: 'd', data: <String, dynamic>{})),
        isNull,
      );
    });
  });

  test('a page post-filtered to nothing keeps the server\'s verdict', () {
    const QueryPage page = QueryPage(<PageRow>[
      PageRow(id: 'a', data: <String, dynamic>{'isOpen': false}),
    ], exhausted: false);
    final QueryPage narrowed = page.withRows(const <PageRow>[]);
    expect(narrowed.isEmpty, isTrue);
    expect(narrowed.exhausted, isFalse);
    expect(QueryPage.end.exhausted, isTrue);
  });
}
