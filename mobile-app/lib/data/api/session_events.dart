// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

/// The end of a signed-in session, heard across the whole process (58a).
///
/// Every [ApiClient] over a token store reports here when IT emptied a store
/// that held tokens because the API refused the session. It is the default of
/// the client itself, so the five places that build one need not each
/// remember to wire a callback — a forgotten one would be a session that ends
/// silently, with a signed-in shell left standing on top of it.
///
/// The event carries the code the API ended it with: `session_revoked`,
/// `token_invalid` or `unauthenticated`. Heard by the app layer, which takes
/// the device back to the sign-in screen.
class SessionEvents {
  SessionEvents._();

  static final StreamController<String> _ended = StreamController<String>.broadcast();

  static Stream<String> get ended => _ended.stream;

  static void reportEnded(String code) => _ended.add(code);
}
