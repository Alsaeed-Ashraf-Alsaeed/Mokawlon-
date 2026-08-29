import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/good_model.dart';
import 'package:real_state/logic/favourites/saved_contractors.dart';
import 'package:shared_preferences/shared_preferences.dart';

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
    SavedContractors.instance.clearInMemory();
    SavedGoods.instance.clearInMemory();
    await SavedContractors.instance.load();
    await SavedGoods.instance.load();
  });

  group('the two shortlists share code but not storage', () {
    test('saving a listing does not touch the contractor shortlist', () async {
      await SavedGoods.instance.save('+966500000001|d', ownerPhone: '');

      expect(SavedGoods.instance.contains('+966500000001|d'), isTrue);
      // A shared store with a shared key would have crossed these over.
      expect(SavedContractors.instance.isEmpty, isTrue);
    });

    test('saving a contractor does not touch the listings shortlist', () async {
      await SavedContractors.instance.save('+966500000001', ownerPhone: '');
      expect(SavedGoods.instance.isEmpty, isTrue);
    });

    test('each survives a restart independently', () async {
      await SavedContractors.instance.save('+966500000001', ownerPhone: '');
      await SavedGoods.instance.save('+966500000002|d', ownerPhone: '');

      SavedContractors.instance.clearInMemory();
      SavedGoods.instance.clearInMemory();
      await SavedContractors.instance.load();
      await SavedGoods.instance.load();

      expect(SavedContractors.instance.contains('+966500000001'), isTrue);
      expect(SavedGoods.instance.contains('+966500000002|d'), isTrue);
      expect(SavedContractors.instance.count, 1);
      expect(SavedGoods.instance.count, 1);
    });
  });

  group('SavedGoods.idFor', () {
    test('is scoped to the seller, not just the date', () {
      // Two sellers can post at the same millisecond; a bare date would let one
      // person's save shadow another's listing entirely.
      final String a =
          SavedGoods.idFor(ownerPhone: '+966500000001', date: 'd');
      final String b =
          SavedGoods.idFor(ownerPhone: '+966500000002', date: 'd');
      expect(a == b, isFalse);
    });

    test('is stable for the same listing', () {
      expect(
        SavedGoods.idFor(ownerPhone: '+966500000001', date: 'd'),
        SavedGoods.idFor(ownerPhone: '+966500000001', date: 'd'),
      );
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
