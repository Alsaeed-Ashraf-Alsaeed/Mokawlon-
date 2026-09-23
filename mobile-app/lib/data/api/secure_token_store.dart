// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:convert';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import 'tokens.dart';

/// The tokens in the platform keystore — Keychain on iOS, an encrypted
/// preferences file under the Android Keystore — never in SharedPreferences,
/// which is a readable XML file in the sandbox and would hold a ninety-day
/// bearer secret in clear. One key, one JSON document.
class SecureTokenStore implements TokenStore {
  SecureTokenStore({FlutterSecureStorage? storage}) : _storage = storage ?? const FlutterSecureStorage();

  static const String key = 'mk_tokens';

  /// The storage key, not this object (58d): every call site builds its own
  /// `SecureTokenStore()`, and all of them hold the ONE refresh token.
  @override
  Object get flightKey => 'secure:$key';

  final FlutterSecureStorage _storage;

  @override
  Future<Tokens?> read() async {
    try {
      final String? raw = await _storage.read(key: key);
      if (raw == null || raw.isEmpty) return null;
      final dynamic json = jsonDecode(raw);
      return json is Map ? Tokens.fromStored(Map<String, dynamic>.from(json)) : null;
    } catch (_) {
      // An unreadable store is "signed out", never a crash on launch.
      return null;
    }
  }

  /// No catch here, on purpose (unlike [read]): a session that cannot be
  /// persisted must be visible at sign-in, not discovered at the next launch.
  @override
  Future<void> write(Tokens tokens) => _storage.write(key: key, value: jsonEncode(tokens.toJson()));

  @override
  Future<void> clear() => _storage.delete(key: key);
}
