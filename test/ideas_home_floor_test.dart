import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/web_services/users_firestore/users_firestore.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';

/// The home carousel's minimum length.
///
/// معرض الأفكار pages over *contractor* documents and flattens each one's
/// `projects` array, so how many photos a page yields has nothing to do with
/// how many documents it read — most accounts have an empty portfolio. The
/// loader used to stop at the first round that produced anything at all, which
/// on a platform whose newest contractor has published one job put exactly one
/// tile at the top of the home screen. These pin the floor that replaced it,
/// and the bound that still stops it from walking the collection.
void main() {
  group('paginateIdeas honours a minimum', () {
    test('keeps paging until the home floor is met', () async {
      final _FakeIdeasFirestore firestore = _FakeIdeasFirestore(<QueryPage>[
        // A full page of contractors carrying one photo between them — the
        // exact shape that used to end the load.
        _page(<int>[1]),
        _page(<int>[2]),
      ]);
      final UsersCubit cubit = UsersCubit()..usersFirestore = firestore;

      await cubit.paginateIdeas(minPhotos: UsersCubit.homeIdeasMinPhotos);

      expect(cubit.ideas.length, 3);
      expect(firestore.calls, 2);
      await cubit.close();
    });

    test('the first round still ends a default load', () async {
      final _FakeIdeasFirestore firestore = _FakeIdeasFirestore(<QueryPage>[
        _page(<int>[1]),
        _page(<int>[2]),
      ]);
      final UsersCubit cubit = UsersCubit()..usersFirestore = firestore;

      // What the gallery's "load more" asks for: one page, not a floor. A
      // scroll that fetched three photos' worth of pages per tick would undo
      // the read budget the round loop exists to protect.
      await cubit.paginateIdeas();

      expect(cubit.ideas.length, 1);
      expect(firestore.calls, 1);
      await cubit.close();
    });

    test('the floor is a floor on the list, not a quota per call', () async {
      final _FakeIdeasFirestore firestore = _FakeIdeasFirestore(<QueryPage>[
        _page(<int>[2]),
        _page(<int>[1]),
        _page(<int>[3]),
      ]);
      final UsersCubit cubit = UsersCubit()..usersFirestore = firestore;

      await cubit.paginateIdeas(minPhotos: UsersCubit.homeIdeasMinPhotos);
      expect(cubit.ideas.length, 3);
      expect(firestore.calls, 2);

      // Three already in hand, so the next home-shaped call asks for one more
      // page rather than another three photos.
      await cubit.paginateIdeas(minPhotos: UsersCubit.homeIdeasMinPhotos);
      expect(firestore.calls, 3);
      await cubit.close();
    });

    test('an exhausted collection ends the load below the floor', () async {
      final _FakeIdeasFirestore firestore = _FakeIdeasFirestore(<QueryPage>[
        _page(<int>[1], exhausted: true),
      ]);
      final UsersCubit cubit = UsersCubit()..usersFirestore = firestore;

      await cubit.paginateIdeas(minPhotos: UsersCubit.homeIdeasMinPhotos);

      // One photo is all there is. Asking for three must not turn that into
      // four more billed pages looking for pictures that do not exist.
      expect(cubit.ideas.length, 1);
      expect(firestore.calls, 1);
      await cubit.close();
    });

    test('a sparse platform still stops at the round bound', () async {
      // Ten pages of portfolio-less contractors. The floor must not become a
      // licence to walk the whole users collection.
      final _FakeIdeasFirestore firestore = _FakeIdeasFirestore(
        List<QueryPage>.generate(10, (_) => _page(<int>[])),
      );
      final UsersCubit cubit = UsersCubit()..usersFirestore = firestore;

      await cubit.paginateIdeas(minPhotos: UsersCubit.homeIdeasMinPhotos);

      expect(cubit.ideas, isEmpty);
      expect(firestore.calls, 5);
      await cubit.close();
    });
  });
}

/// One page of contractors. [portfolios] gives the number of published projects
/// each contributing contractor has; the rest of the page is padded out with
/// portfolio-less accounts, which is what real pages look like.
QueryPage _page(List<int> portfolios, {bool exhausted = false}) {
  final List<DocumentSnapshot> docs = <DocumentSnapshot>[];
  for (int i = 0; i < portfolios.length; i++) {
    docs.add(_contractor('c${_serial++}', portfolios[i]));
  }
  while (docs.length < UsersFirestore.pageSize) {
    docs.add(_contractor('c${_serial++}', 0));
  }
  return QueryPage(docs, exhausted: exhausted);
}

int _serial = 0;

DocumentSnapshot _contractor(String id, int projectCount) {
  return _FakeDoc(<String, dynamic>{
    'phone': id,
    'name': id,
    'wasCustomer': false,
    'services': <String>['سباكة'],
    'location': 'القاهرة',
    'projects': List<Map<String, dynamic>>.generate(
      projectCount,
      (int i) => <String, dynamic>{
        'name': 'مشروع $id-$i',
        'comment': '',
        'date': '2026-01-0${i + 1} 00:00:00.000',
        // Distinct per photo: the loader dedupes on the storage object name.
        'imageUrl': 'https://example.test/$id-$i.jpg',
      },
    ),
  });
}

class _FakeIdeasFirestore extends UsersFirestore {
  _FakeIdeasFirestore(this._pages);

  final List<QueryPage> _pages;

  int calls = 0;

  @override
  Future<QueryPage> paginateIdeaContractors({
    bool? reset,
    String? service,
    String? location,
  }) async {
    calls++;
    if (_pages.isEmpty) return QueryPage.end;
    return _pages.removeAt(0);
  }
}

// The diagnostic anchors on the doc comment, so the ignore has to sit above it.
// ignore: subtype_of_sealed_class
/// Only `data()` is ever called on these. Everything else on the interface is
/// forwarded to [noSuchMethod], which throws — a fake that quietly answered
/// calls the loader is not supposed to make would hide a regression.
///
/// `DocumentSnapshot` is sealed, and there is no seam to compose against:
/// [QueryPage] hands back real snapshots because that is what the SDK returns,
/// so a test that drives the paginator has to supply the same type. The
/// alternative is a parallel row abstraction threaded through every feed in
/// `UsersFirestore` for the sake of one test file.
class _FakeDoc implements DocumentSnapshot<Object?> {
  _FakeDoc(this._data);

  final Map<String, dynamic> _data;

  @override
  Object? data() => _data;

  @override
  dynamic noSuchMethod(Invocation invocation) =>
      throw UnimplementedError('${invocation.memberName} is not faked');
}
