// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

/// What the API hands a signed-in phone (A2/A3/A4, app mode): a fifteen-minute
/// RS256 access token and a ninety-day refresh token that is ROTATED on every
/// refresh — a reused one revokes the whole family. Neither carries the phone;
/// the account is the uuid.
class Tokens {
  const Tokens({
    required this.accountId,
    required this.accessToken,
    required this.accessExpiresAt,
    required this.refreshToken,
    required this.refreshValidUntil,
  });

  factory Tokens.fromJson(Map<String, dynamic> json, {DateTime? now}) {
    final DateTime at = now ?? DateTime.now();
    final int seconds = json['accessExpiresIn'] is num ? (json['accessExpiresIn'] as num).toInt() : 900;
    return Tokens(
      accountId: '${json['accountId'] ?? ''}',
      accessToken: '${json['accessToken'] ?? ''}',
      accessExpiresAt: at.add(Duration(seconds: seconds)),
      refreshToken: '${json['refreshToken'] ?? ''}',
      refreshValidUntil: DateTime.tryParse('${json['refreshValidUntil'] ?? ''}') ?? at.add(const Duration(days: 90)),
    );
  }

  final String accountId;
  final String accessToken;
  final DateTime accessExpiresAt;
  final String refreshToken;
  final DateTime refreshValidUntil;

  bool get isComplete => accountId.isNotEmpty && accessToken.isNotEmpty && refreshToken.isNotEmpty;

  /// Stale a minute early, so a request never carries a token that lapses in
  /// flight.
  bool accessStaleAt(DateTime now) => !accessExpiresAt.subtract(const Duration(minutes: 1)).isAfter(now);

  Map<String, dynamic> toJson() => <String, dynamic>{
        'accountId': accountId,
        'accessToken': accessToken,
        'accessExpiresAt': accessExpiresAt.toUtc().toIso8601String(),
        'refreshToken': refreshToken,
        'refreshValidUntil': refreshValidUntil.toUtc().toIso8601String(),
      };

  static Tokens? fromStored(Map<String, dynamic> json) {
    final DateTime? access = DateTime.tryParse('${json['accessExpiresAt'] ?? ''}');
    final DateTime? refresh = DateTime.tryParse('${json['refreshValidUntil'] ?? ''}');
    if (access == null || refresh == null) return null;
    final Tokens t = Tokens(
      accountId: '${json['accountId'] ?? ''}',
      accessToken: '${json['accessToken'] ?? ''}',
      accessExpiresAt: access,
      refreshToken: '${json['refreshToken'] ?? ''}',
      refreshValidUntil: refresh,
    );
    return t.isComplete ? t : null;
  }
}

/// Where the tokens live between launches. A SEAM: the interface names no
/// storage type, so the implementation is one file. The refresh token is a
/// ninety-day bearer secret — the production implementation is the platform
/// keystore ([SecureTokenStore]); tests use [MemoryTokenStore].
abstract class TokenStore {
  Future<Tokens?> read();
  Future<void> write(Tokens tokens);
  Future<void> clear();

  /// What the refresh's single flight is keyed by (58d): the SECRET it guards,
  /// not the object that holds it. Two stores over the same storage are one
  /// refresh token, so they must be one flight.
  Object get flightKey;
}

class MemoryTokenStore implements TokenStore {
  MemoryTokenStore([this._tokens]);

  /// Its own storage: this instance, so two test stores never share a flight.
  @override
  Object get flightKey => this;

  Tokens? _tokens;
  int writes = 0;
  int clears = 0;

  @override
  Future<Tokens?> read() async => _tokens;

  @override
  Future<void> write(Tokens tokens) async {
    _tokens = tokens;
    writes++;
  }

  @override
  Future<void> clear() async {
    _tokens = null;
    clears++;
  }
}
