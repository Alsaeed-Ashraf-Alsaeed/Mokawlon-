// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The users cubit's projects board through the public read seam (H5-0b): the board is asked of the
// seam — with the contractor's trades, which the API narrows on the server — and Firestore's board
// query is never reached on that path; the rows keep the API's address and a withheld description;
// the filter that narrows by label stays harmless on rows the server already narrowed.
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:real_state/data/posted_since.dart';
import 'package:real_state/data/api/requests_reads.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/web_services/users_firestore/notifications_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/users_firestore.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser;

const String _p1 = '01a0c1d2-0000-7000-8000-00000000cc01', _p2 = '01a0c1d2-0000-7000-8000-00000000cc02';

/// A row as `RequestsApi` builds one: no customer, the API's address, and — for [p1] — the description withheld.
Map<String, dynamic> _row(String id, {List<String> services = const <String>['سباكة'], bool withheld = true}) => <String, dynamic>{
      'apiId': id, 'customerName': '', 'customerImageUrl': '', 'customerPhone': '',
      'serviceDetails': withheld ? '' : 'ترميم مطبخ', 'detailsWithheld': withheld,
      'date': '2026-09-24T10:00:00.000Z', 'location': 'الرياض', 'isOpen': true, 'status': 'open',
      'services': services, 'photoCount': 2,
    };

class _Board implements RequestsReads {
  _Board(this.rows);
  final List<Map<String, dynamic>> rows;
  final List<String> asked = <String>[];
  @override
  bool get holdsClosed => false;
  @override
  Future<QueryPage> fetchBoard({bool reset = false, AskedServiceFilter filter = AskedServiceFilter.open, String? postedAfter, List<String> trades = const <String>[]}) async {
    asked.add('reset=$reset filter=${filter.name} since=${postedAfter ?? '-'} trades=${trades.join(',')}');
    return QueryPage(<PageRow>[for (final Map<String, dynamic> r in rows) PageRow(id: '${r['apiId']}', data: r)], exhausted: true);
  }
  @override
  Future<AskedService?> fetchOne(String idOrSlug) async => null;
  final List<String> viewed = <String>[];
  @override
  Future<bool> recordView(AskedService project) async {
    viewed.add(project.apiId);
    return true;
  }
}

/// Firestore, whose board query and view counter the API path must never reach.
class _Firestore extends UsersFirestore {
  @override
  Future<QueryPage> paginateAskedServices({bool reset = false, AskedServiceFilter filter = AskedServiceFilter.all, String? postedAfter}) =>
      throw StateError('Firestore was asked for the board on the API path');
  @override
  Future<void> incrementAskedServiceViews({required String customerPhone, required String serviceDate}) =>
      throw StateError('Firestore was asked to count a view on the API path');
}

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _viewer = '+966552170080';

/// A signed-in viewer: `phone` reads Firebase Auth's session in the app, which a unit test has none
/// of, so the test names the viewer here.
class _Signed extends UsersCubit {
  _Signed() : super(notificationsFirestore: _Bell());
  @override
  String get phone => _viewer;
}

class _Bell implements NotificationsFirestore {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

UsersCubit _cubit(RequestsReads board) =>
    UsersCubit(notificationsFirestore: _Bell())
      ..usersFirestore = _Firestore()
      ..requestsReads = board;

void main() {
  test('THE BOARD IS ASKED OF THE SEAM, with the contractor\'s trades — Firestore\'s board query is never reached — and the rows keep the address and the withheld description', () async {
    final _Board board = _Board(<Map<String, dynamic>>[_row(_p1), _row(_p2, services: const <String>[], withheld: false)]);
    final UsersCubit cubit = _cubit(board);
    await cubit.paginateAllAskedServices(filter: AskedServiceFilter.open, trades: <String>['سباكة', 'كهرباء'], reset: true);
    expect(board.asked.first, 'reset=true filter=open since=- trades=سباكة,كهرباء');
    expect(cubit.askedServices.map((AskedService r) => r.apiId), <String>[_p1, _p2],
        reason: 'the uncategorised row passes the label filter, as `matchesServices` has always let it');
    expect(<Object>[cubit.askedServices[0].detailsWithheld, cubit.askedServices[0].serviceDetails], <Object>[true, '']);
    expect(<Object>[cubit.askedServices[1].detailsWithheld, cubit.askedServices[1].serviceDetails], <Object>[false, 'ترميم مطبخ']);
    expect(cubit.askedServices[0].photoTotal, 2);
  });

  test('«منذ» reaches the seam as the Riyadh date the store takes', () async {
    final _Board board = _Board(const <Map<String, dynamic>>[]);
    final UsersCubit cubit = _cubit(board);
    await cubit.paginateAllAskedServices(filter: AskedServiceFilter.open, since: kPostedSinceOptions[1], reset: true);
    expect(board.asked.first, contains('since=${kPostedSinceOptions[1].cutoff}'));
    expect(kPostedSinceOptions[1].cutoff, isNotNull, reason: 'the second option is a real window, or this proves nothing');
  });

  test('A VIEW of an API row goes to the seam — D8, by the address — under a key of its own, once; Firestore is never written', () async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    final bool wasGuest = isGuestUser;
    isGuestUser = false;
    try {
      final _Board board = _Board(const <Map<String, dynamic>>[]);
      final UsersCubit cubit = _Signed()
        ..usersFirestore = _Firestore()
        ..requestsReads = board;
      final AskedService row = AskedService.fromJson(_row(_p1));
      await cubit.registerAskedServiceView(row);
      await cubit.registerAskedServiceView(row);
      expect(board.viewed, <String>[_p1], reason: 'counted once: the second open is held by the key');
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      expect(prefs.getBool('viewed|$_viewer|api:$_p1'), isTrue);
      expect(prefs.getKeys().where((String k) => k.startsWith('viewed|$_viewer||')), isEmpty,
          reason: 'the phone-and-date key would be empty-phoned for every API row');
    } finally {
      isGuestUser = wasGuest;
    }
  });
}
