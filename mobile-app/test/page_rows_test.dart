// The two feeds whose identity lives in the row's ANCESTORS, not its payload:
// an offer (users/{customerPhone}/askedServices/{serviceDate}/applications/{id})
// and a project under review (users/{owner}/askedServices/{date}). Before
// `PageRow` these read `doc.reference.parent.parent` and had no test; a JSON
// row carries no path, so the rule is held here rather than by a comment.
import 'dart:io';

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
      // And too deep (51 fix, c8): a collection-group query matches the
      // collection at any depth; nearest-two would attach it to the wrong project.
      expect(
        UsersCubit.offerFrom(PageRow(
          id: 'app-1',
          data: _application(),
          ancestors: <String>['x', _customer, 'd'],
        )),
        isNull,
      );
    });

    // An offer the API answered (D19, H5-1b-3) has no path: its project's address is in the row.
    test('an offer the API answered is identified by its project\'s address — no path, no phone, and a key of its own', () {
      const String address = '01a0c1d2-0000-7000-8000-00000000ee10';
      final MyOffer? offer = UsersCubit.offerFrom(PageRow(
        id: 'q-1',
        data: <String, dynamic>{..._application(), 'projectApiId': address, 'date': '2026-09-27T08:00:00.000Z'},
      ));
      expect(offer, isNotNull);
      expect(<String>[offer!.projectApiId, offer.customerPhone, offer.serviceDate, offer.key],
          <String>[address, '', '2026-09-27T08:00:00.000Z', 'api:$address']);
    });

    test('a row WITH a path is judged by the path — an address in its payload is not honoured, and the depth rule still stands', () {
      final Map<String, dynamic> data = <String, dynamic>{..._application(), 'projectApiId': 'from-the-payload'};
      expect(UsersCubit.offerFrom(PageRow(id: 'app-1', data: data, ancestors: const <String>[_customer])), isNull,
          reason: 'too shallow for a Firestore offer, and it has a path, so it is not an API offer either');
      final MyOffer? byPath = UsersCubit.offerFrom(PageRow(id: 'app-1', data: data, ancestors: const <String>[_customer, 'd']));
      expect(<String>[byPath!.projectApiId, byPath.customerPhone], <String>['', _customer]);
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

  group('a malformed row is skipped, not rendered blank (51 fix, c8)', () {
    test('wellFormed drops the empty-payload rows and keeps the rest in order',
        () {
      const QueryPage page = QueryPage(<PageRow>[
        PageRow(id: 'a', data: <String, dynamic>{'name': 'أ'}),
        PageRow(id: 'gone', data: <String, dynamic>{}),
        PageRow(id: 'b', data: <String, dynamic>{'name': 'ب'}),
      ], exhausted: false);
      expect(page.wellFormed.map((PageRow r) => r.id).toList(), <String>['a', 'b']);
      expect(page.length, 3, reason: 'the page itself is not narrowed');
    });

    test('every feed in the cubit reads wellFormed, none reads rows', () {
      // A gate on the seam: the seven map sites cannot be unit-tested without
      // Firestore, so the identifier is pinned instead — `page.rows` in the
      // cubit is a site where a blank card came back.
      final String src =
          File('lib/logic/users_cubit/user_cubit.dart').readAsStringSync();
      expect(src.contains('page.rows'), isFalse);
      expect(RegExp(r'page\.wellFormed').allMatches(src).length,
          greaterThanOrEqualTo(8),
          reason: 'the control: the eight feed sites are there');
      // The ninth, the gallery's, moved with its Firestore query into the
      // gallery seam's Firestore twin (P-16): held there, by the same rule.
      final String fs = File(
              'lib/data/web_services/users_firestore/users_firestore.dart')
          .readAsStringSync();
      final int at = fs.indexOf('Future<IdeasPage> paginateIdeas(');
      expect(at, greaterThanOrEqualTo(0),
          reason: 'the control: the gallery\'s Firestore twin is there');
      final String twin = fs.substring(at, fs.indexOf('\n  }\n', at));
      expect(twin.contains('page.rows'), isFalse);
      expect(twin.contains('page.wellFormed'), isTrue);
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
