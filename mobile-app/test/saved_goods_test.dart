import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/saved_remote.dart';
import 'package:real_state/data/models/good_model.dart';
import 'package:real_state/logic/favourites/saved_contractors.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053';

/// L1–L3 that take everything, so the signed-in save below reaches for no network.
class _Takes implements SavedRemote {
  @override
  Future<List<String>> fetchSaved(String ownerPhone) async => const <String>[];

  @override
  Future<void> save({required String ownerPhone, required String itemId}) async {}

  @override
  Future<void> unsave({required String ownerPhone, required String itemId}) async {}
}

GoodModel _good({
  String name = 'حفارة كوماتسو',
  String comment = 'موديل 2019 بحالة ممتازة',
  String? location = 'الرياض',
}) {
  return GoodModel(
    name: name,
    date: '2026-08-20 10:00:00.000',
    phone: '+966500000001',
    comment: comment,
    price: '5000',
    user: 'بائع',
    wasLargeEquipment: true,
    location: location,
    imagesUrl: '',
  );
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    SavedContractors.instance.remoteForTesting = _Takes();
    SavedContractors.instance.clearInMemory();
    SavedGoods.instance.clearInMemory();
    await SavedContractors.instance.load(owner: _me);
    await SavedGoods.instance.load(owner: _me);
  });
  tearDown(() => SavedContractors.instance.remoteForTesting = null);

  group('the two shortlists share code but not storage', () {
    test('saving a contractor does not touch the listings shortlist', () async {
      await SavedContractors.instance.save('01a0c1d2-0000-7000-8000-0000000000d1', ownerPhone: _me);
      expect(SavedContractors.instance.isEmpty, isFalse, reason: 'CONTROL: it saved');
      expect(SavedGoods.instance.isEmpty, isTrue);
    });
  });

  group('goods search', () {
    test('an empty query matches everything', () {
      expect(_good().matchesQuery(''), isTrue);
      expect(_good().matchesQuery('   '), isTrue);
    });

    test('matches the name, the description and the city', () {
      expect(_good().matchesQuery('كوماتسو'), isTrue);
      expect(_good().matchesQuery('2019'), isTrue);
      expect(_good().matchesQuery('الرياض'), isTrue);
      expect(_good().matchesQuery('رافعة'), isFalse);
    });

    test('folds Arabic, so a realistic typo still finds the listing', () {
      expect(_good(name: 'حفارة').matchesQuery('حفاره'), isTrue);
      expect(_good(name: 'إسمنت').matchesQuery('اسمنت'), isTrue);
    });

    test('a listing with no city does not crash the search', () {
      // `location` is nullable by design.
      expect(_good(location: null).matchesQuery('الرياض'), isFalse);
      expect(_good(location: null).matchesQuery('كوماتسو'), isTrue);
    });
  });
}
