import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/saved_remote.dart';
import 'package:real_state/data/arabic_text.dart';
import 'package:real_state/logic/favourites/saved_contractors.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Saved contractors are kept by the API's account ids (L1–L3).
const String _a = '01a0c1d2-0000-7000-8000-0000000000d1';
const String _b = '01a0c1d2-0000-7000-8000-0000000000d2';
const String _c = '01a0c1d2-0000-7000-8000-0000000000d9';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053';

/// L1–L3 that take everything: the store mirrors to it, so no test here reaches for a network.
class _Server implements SavedRemote {
  final List<String> list = <String>[];

  @override
  Future<List<String>> fetchSaved(String ownerPhone) async => List<String>.of(list);

  @override
  Future<void> save({required String ownerPhone, required String itemId}) async {
    if (!list.contains(itemId)) list.add(itemId);
  }

  @override
  Future<void> unsave({required String ownerPhone, required String itemId}) async => list.remove(itemId);
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    SavedContractors.instance.remoteForTesting = _Server();
    SavedContractors.instance.clearInMemory();
    // Somebody is signed in: a guest saves nothing (the owner, 24 Nov 2026), and the guest's tests are their own, below.
    await SavedContractors.instance.load(owner: _me);
  });
  tearDown(() => SavedContractors.instance.remoteForTesting = null);

  group('SavedContractors', () {
    test('starts empty and answers contains() synchronously', () {
      // Synchronous is the whole design constraint: cards decide whether to
      // draw a filled heart while the list scrolls past.
      expect(SavedContractors.instance.isEmpty, isTrue);
      expect(SavedContractors.instance.contains(_a), isFalse);
    });

    test('is null-tolerant so a card can pass a model field straight in', () {
      expect(SavedContractors.instance.contains(null), isFalse);
    });

    test('saving is idempotent', () async {
      await SavedContractors.instance.save(_a, ownerPhone: _me);
      await SavedContractors.instance.save(_a, ownerPhone: _me);
      expect(SavedContractors.instance.count, 1);
      expect(SavedContractors.instance.contains(_a), isTrue);
    });

    test('an empty id is never saved', () async {
      await SavedContractors.instance.save('', ownerPhone: _me);
      expect(SavedContractors.instance.isEmpty, isTrue);
    });

    test('toggle reports which way it went', () async {
      expect(
        await SavedContractors.instance
            .toggle(_a, ownerPhone: _me),
        isTrue,
      );
      expect(
        await SavedContractors.instance
            .toggle(_a, ownerPhone: _me),
        isFalse,
      );
      expect(SavedContractors.instance.isEmpty, isTrue);
    });

    test('unsaving something not saved is a no-op', () async {
      await SavedContractors.instance.unsave(_c, ownerPhone: _me);
      expect(SavedContractors.instance.isEmpty, isTrue);
    });

    test('the list survives a restart', () async {
      await SavedContractors.instance.save(_a, ownerPhone: _me);
      await SavedContractors.instance.save(_b, ownerPhone: _me);

      // Simulate a fresh launch against the same on-disk store.
      SavedContractors.instance.clearInMemory();
      expect(SavedContractors.instance.isEmpty, isTrue);
      await SavedContractors.instance.load(owner: _me);

      expect(SavedContractors.instance.count, 2);
      expect(SavedContractors.instance.contains(_b), isTrue);
    });

    test('signing out does not discard the account\'s shortlist: the same account signing in again finds it', () async {
      await SavedContractors.instance.save(_a, ownerPhone: _me);
      SavedContractors.instance.clearInMemory();
      await SavedContractors.instance.load(owner: _me);
      expect(SavedContractors.instance.contains(_a), isTrue);
    });

    test('listeners are notified so every heart on screen stays in sync',
        () async {
      int notifications = 0;
      void listener() => notifications++;
      SavedContractors.instance.addListener(listener);

      await SavedContractors.instance.save(_a, ownerPhone: _me);
      await SavedContractors.instance.unsave(_a, ownerPhone: _me);
      // A no-op must not notify, or every card rebuilds for nothing.
      await SavedContractors.instance.unsave(_a, ownerPhone: _me);

      SavedContractors.instance.removeListener(listener);
      expect(notifications, 2);
    });
  });

  // A GUEST SAVES NOTHING (the owner, 24 Nov 2026, first-hand: «the user can't save anything unless they are signed in»). With
  // nobody signed in the store holds nothing, loads nothing and writes nothing; the door says why.
  group('a guest\'s store', () {
    test('save, toggle and unsave with no account change nothing and persist nothing', () async {
      SavedContractors.instance.clearInMemory();
      await SavedContractors.instance.load();
      int notifications = 0;
      void listener() => notifications++;
      SavedContractors.instance.addListener(listener);

      await SavedContractors.instance.save(_a, ownerPhone: '');
      expect(await SavedContractors.instance.toggle(_b, ownerPhone: ''), isFalse, reason: 'it did not save');
      await SavedContractors.instance.unsave(_a, ownerPhone: '');
      SavedContractors.instance.removeListener(listener);

      expect(SavedContractors.instance.isEmpty, isTrue);
      expect(SavedContractors.instance.contains(_a) || SavedContractors.instance.contains(_b), isFalse);
      expect(notifications, 0, reason: 'nothing changed, so no heart is told');
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      expect(prefs.getKeys(), isEmpty, reason: 'a guest\'s list is not written, under the device\'s key or any other');
    });

    test('an unsave naming no account leaves what the account saved where it is', () async {
      await SavedContractors.instance.save(_a, ownerPhone: _me);
      await SavedContractors.instance.unsave(_a, ownerPhone: '');
      expect(SavedContractors.instance.contains(_a), isTrue, reason: 'a door with no account unsaves nothing');
      expect(await SavedContractors.instance.toggle(_a, ownerPhone: ''), isFalse);
      expect(SavedContractors.instance.contains(_a), isTrue);
    });

    test('a store loaded for nobody writes nothing, whoever a late save names: its key would be the device\'s, which no account reads', () async {
      SavedContractors.instance.clearInMemory();
      await SavedContractors.instance.load();
      await SavedContractors.instance.save(_a, ownerPhone: _me);
      expect((await SharedPreferences.getInstance()).getKeys(), isEmpty);
    });

    test('CONTROL: the same calls, signed in, save and write', () async {
      await SavedContractors.instance.save(_a, ownerPhone: _me);
      expect(SavedContractors.instance.contains(_a), isTrue);
      expect((await SharedPreferences.getInstance()).getKeys(), isNotEmpty);
    });

    test('a list this device kept for a guest before the rule is not loaded, and not handed to the account at sign-in', () async {
      // What the old build wrote under the device's unscoped key.
      SharedPreferences.setMockInitialValues(<String, Object>{
        'savedContractors.api': <String>[_a, _b],
      });
      SavedContractors.instance.clearInMemory();
      await SavedContractors.instance.load();
      expect(SavedContractors.instance.isEmpty, isTrue, reason: 'a guest sees nothing, not the old local list');

      await SavedContractors.instance.load(owner: _me);
      expect(SavedContractors.instance.isEmpty, isTrue, reason: 'the account did not inherit the device\'s unscoped list');
      expect((await SharedPreferences.getInstance()).getStringList('savedContractors.api'), <String>[_a, _b],
          reason: 'left where it is, unread: nothing is erased');
    });

    test('a guest after an account: the account\'s list is gone from memory and stays on its own key', () async {
      await SavedContractors.instance.save(_a, ownerPhone: _me);
      await SavedContractors.instance.load();
      expect(SavedContractors.instance.isEmpty, isTrue);
      await SavedContractors.instance.load(owner: _me);
      expect(SavedContractors.instance.contains(_a), isTrue);
    });
  });

  group('hamza folding', () {
    test('a hamza carrier folds onto its bare letter', () {
      // The commonest Arabic typo after the alef forms.
      expect(normalizeArabic('كهربائي'), normalizeArabic('كهربايي'));
      expect(normalizeArabic('مسؤول'), normalizeArabic('مسوول'));
      expect(normalizeArabic('إنشاء'), normalizeArabic('انشاا'));
    });

    test('widening it did not break the existing foldings', () {
      expect(normalizeArabic('صيانة'), normalizeArabic('صيانه'));
      expect(normalizeArabic('إشراف'), normalizeArabic('اشراف'));
      expect(normalizeArabic('مبنى'), normalizeArabic('مبني'));
    });

    test('unrelated words still do not collide', () {
      expect(normalizeArabic('دهان') == normalizeArabic('سباك'), isFalse);
    });
  });
}
