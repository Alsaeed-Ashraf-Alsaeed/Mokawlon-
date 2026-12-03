// What the API build starts as, from its two stores (55b fix, c8): a stored
// phone with no tokens behind it is signed out; tokens with no stored phone
// ask /me; both present is the phone; neither is a guest.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/session_bootstrap.dart';
import 'package:real_state/data/api/tokens.dart';

Tokens _live() => Tokens(accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027));

void main() {
  test('a stored phone with NO tokens is a half-session: forgotten, guest launch', () async {
    int forgotten = 0;
    final String? phone = await resolveStoredPhone(
      storedPhone: '+966552180152', tokens: MemoryTokenStore(),
      phoneFromMe: () async => fail('must not ask /me with no tokens'),
      storePhone: (_) async => fail('must not store'),
      forgetPhone: () async => forgotten++,
    );
    expect(phone, isNull);
    expect(forgotten, 1);
  });

  test('tokens with no stored phone ask /me and keep its answer; /me not answering keeps the tokens and launches without a phone', () async {
    String? stored;
    expect(await resolveStoredPhone(storedPhone: null, tokens: MemoryTokenStore(_live()), phoneFromMe: () async => '+966552180152', storePhone: (String p) async => stored = p, forgetPhone: () async => fail('no')), '+966552180152');
    expect(stored, '+966552180152');
    final MemoryTokenStore kept = MemoryTokenStore(_live());
    expect(await resolveStoredPhone(storedPhone: null, tokens: kept, phoneFromMe: () async => throw Exception('down'), storePhone: (_) async => fail('no'), forgetPhone: () async => fail('no')), isNull);
    expect(await kept.read(), isNotNull, reason: 'the tokens stand; the next launch asks again');
    expect(kept.clears, 0);
  });

  test('both present is the phone as stored; neither is a guest — no store is touched', () async {
    expect(await resolveStoredPhone(storedPhone: '+966552180152', tokens: MemoryTokenStore(_live()), phoneFromMe: () async => fail('no'), storePhone: (_) async => fail('no'), forgetPhone: () async => fail('no')), '+966552180152');
    expect(await resolveStoredPhone(storedPhone: null, tokens: MemoryTokenStore(), phoneFromMe: () async => fail('no'), storePhone: (_) async => fail('no'), forgetPhone: () async => fail('no')), isNull);
  });
}
