import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Blocking is what App Store Guideline 1.2 actually checks: the blocking user
/// must stop seeing the blocked user. It is local-first by design — the check
/// is synchronous because feeds filter while scrolling, it has to work offline
/// and for guests, and a failed server mirror must never cost the block on this
/// device. These pin that contract down.
void main() {
  const String me = '+966500000001';
  const String them = '+966500000002';

  // Guest: an empty owner phone short-circuits the Firestore mirror, so these
  // exercise the local path without needing a live database.
  const String guest = '';

  setUp(() async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    BlockedUsers.instance.clearInMemory();
    await BlockedUsers.instance.load();
  });

  group('contains', () {
    test('is false for an unblocked number', () {
      expect(BlockedUsers.instance.contains(them), isFalse);
    });

    test('is null-tolerant, so feeds can pass a model field straight in', () {
      expect(BlockedUsers.instance.contains(null), isFalse);
    });

    test('is true once blocked', () async {
      await BlockedUsers.instance.block(them, ownerPhone: guest);

      expect(BlockedUsers.instance.contains(them), isTrue);
    });

    test('is synchronous, which is what stops a blocked card rendering first',
        () async {
      await BlockedUsers.instance.block(them, ownerPhone: guest);

      // No await: a feed maps documents inside build and cannot wait.
      expect(BlockedUsers.instance.contains(them), isTrue);
    });
  });

  group('block', () {
    test('works for a guest, who can browse and therefore needs it', () async {
      await BlockedUsers.instance.block(them, ownerPhone: guest);

      expect(BlockedUsers.instance.contains(them), isTrue);
    });

    test('persists to disk so it survives a relaunch', () async {
      await BlockedUsers.instance.block(them, ownerPhone: guest);

      // Simulate a cold start: drop memory, reload from prefs.
      BlockedUsers.instance.clearInMemory();
      await BlockedUsers.instance.load();

      expect(BlockedUsers.instance.contains(them), isTrue);
    });

    test('ignores an empty number', () async {
      await BlockedUsers.instance.block('', ownerPhone: guest);

      expect(BlockedUsers.instance.all, isEmpty);
    });

    test('is idempotent', () async {
      await BlockedUsers.instance.block(them, ownerPhone: guest);
      await BlockedUsers.instance.block(them, ownerPhone: guest);

      expect(BlockedUsers.instance.all.where((String p) => p == them).length, 1);
    });

    test('notifies listeners so an open feed rebuilds', () async {
      int notifications = 0;
      void listener() => notifications++;
      BlockedUsers.instance.addListener(listener);

      await BlockedUsers.instance.block(them, ownerPhone: guest);
      BlockedUsers.instance.removeListener(listener);

      expect(notifications, greaterThan(0));
    });
  });

  group('unblock', () {
    test('removes the block and persists the removal', () async {
      await BlockedUsers.instance.block(them, ownerPhone: guest);
      await BlockedUsers.instance.unblock(them, ownerPhone: guest);

      BlockedUsers.instance.clearInMemory();
      await BlockedUsers.instance.load();

      expect(BlockedUsers.instance.contains(them), isFalse);
    });

    test('is a no-op for a number that was never blocked', () async {
      int notifications = 0;
      void listener() => notifications++;
      BlockedUsers.instance.addListener(listener);

      await BlockedUsers.instance.unblock(them, ownerPhone: guest);
      BlockedUsers.instance.removeListener(listener);

      expect(notifications, 0);
    });
  });

  group('clearInMemory', () {
    test('does not unblock anyone on disk', () async {
      // Signing out must not silently unblock everybody: the list is this
      // device's, and it covers guests too.
      await BlockedUsers.instance.block(them, ownerPhone: guest);
      BlockedUsers.instance.clearInMemory();

      expect(BlockedUsers.instance.contains(them), isFalse);

      await BlockedUsers.instance.load();
      expect(BlockedUsers.instance.contains(them), isTrue);
    });
  });

  group('all', () {
    test('lists the blocked numbers for the management screen', () async {
      await BlockedUsers.instance.block(them, ownerPhone: guest);
      await BlockedUsers.instance.block(me, ownerPhone: guest);

      expect(BlockedUsers.instance.all, containsAll(<String>[me, them]));
    });

    test('is unmodifiable, so the screen cannot edit the set behind its back',
        () async {
      await BlockedUsers.instance.block(them, ownerPhone: guest);

      expect(() => BlockedUsers.instance.all.add('x'), throwsUnsupportedError);
    });
  });

  group('Moderators', () {
    test('recognises a listed moderator', () {
      expect(Moderators.contains(Moderators.phones.first), isTrue);
    });

    test('rejects everyone else, including null', () {
      expect(Moderators.contains('+966000000000'), isFalse);
      expect(Moderators.contains(null), isFalse);
      expect(Moderators.contains(''), isFalse);
    });

    test('every listed moderator is a well-formed phone', () {
      // firestore.rules matches '^\\+[0-9]{6,15}$'; a typo here would silently
      // grant nothing rather than fail loudly.
      for (final String phone in Moderators.phones) {
        expect(RegExp(r'^\+[0-9]{6,15}$').hasMatch(phone), isTrue,
            reason: phone);
      }
    });
  });
}
