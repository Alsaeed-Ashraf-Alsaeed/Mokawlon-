import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/arabic_text.dart';
import 'package:real_state/logic/favourites/saved_contractors.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Saved contractors are kept by the API's account ids (L1–L3).
const String _a = '01a0c1d2-0000-7000-8000-0000000000d1';
const String _b = '01a0c1d2-0000-7000-8000-0000000000d2';
const String _c = '01a0c1d2-0000-7000-8000-0000000000d9';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    SavedContractors.instance.clearInMemory();
    await SavedContractors.instance.load();
  });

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
      await SavedContractors.instance.save(_a, ownerPhone: '');
      await SavedContractors.instance.save(_a, ownerPhone: '');
      expect(SavedContractors.instance.count, 1);
      expect(SavedContractors.instance.contains(_a), isTrue);
    });

    test('an empty id is never saved', () async {
      await SavedContractors.instance.save('', ownerPhone: '');
      expect(SavedContractors.instance.isEmpty, isTrue);
    });

    test('toggle reports which way it went', () async {
      expect(
        await SavedContractors.instance
            .toggle(_a, ownerPhone: ''),
        isTrue,
      );
      expect(
        await SavedContractors.instance
            .toggle(_a, ownerPhone: ''),
        isFalse,
      );
      expect(SavedContractors.instance.isEmpty, isTrue);
    });

    test('unsaving something not saved is a no-op', () async {
      await SavedContractors.instance.unsave(_c, ownerPhone: '');
      expect(SavedContractors.instance.isEmpty, isTrue);
    });

    test('a guest can save — the list is device-local first', () async {
      // Guests browse the directory and are exactly the people most likely to
      // want to keep a name before deciding to sign up.
      await SavedContractors.instance.save(_a, ownerPhone: '');
      expect(SavedContractors.instance.contains(_a), isTrue);
    });

    test('the list survives a restart', () async {
      await SavedContractors.instance.save(_a, ownerPhone: '');
      await SavedContractors.instance.save(_b, ownerPhone: '');

      // Simulate a fresh launch against the same on-disk store.
      SavedContractors.instance.clearInMemory();
      expect(SavedContractors.instance.isEmpty, isTrue);
      await SavedContractors.instance.load();

      expect(SavedContractors.instance.count, 2);
      expect(SavedContractors.instance.contains(_b), isTrue);
    });

    test('signing out does not discard the device shortlist', () async {
      await SavedContractors.instance.save(_a, ownerPhone: '');
      SavedContractors.instance.clearInMemory();
      await SavedContractors.instance.load();
      expect(SavedContractors.instance.contains(_a), isTrue);
    });

    test('listeners are notified so every heart on screen stays in sync',
        () async {
      int notifications = 0;
      void listener() => notifications++;
      SavedContractors.instance.addListener(listener);

      await SavedContractors.instance.save(_a, ownerPhone: '');
      await SavedContractors.instance.unsave(_a, ownerPhone: '');
      // A no-op must not notify, or every card rebuilds for nothing.
      await SavedContractors.instance.unsave(_a, ownerPhone: '');

      SavedContractors.instance.removeListener(listener);
      expect(notifications, 2);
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
