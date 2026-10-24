// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/foundation.dart' show visibleForTesting;

import '../../data/api/api_config.dart';
import '../../data/web_services/users_firestore/session.dart';
import '../../main.dart' show userPhone;

/// Who is signed in on this build, for a screen that refuses to publish
/// without somebody or keys a draft by them.
class SignedIn {
  const SignedIn._();

  /// The signed-in phone, or `''` when nobody is — a guest included.
  ///
  /// The two builds keep identity in different places. The Firestore build's
  /// is the Firebase session, whose uid is what every rule compares, so it is
  /// read directly ([Session.phone]) rather than from a stored copy that could
  /// disagree with it. The API build has no Firebase session at all: the
  /// keystore's tokens are the identity, and [userPhone] is the phone `/me`
  /// named for them — assigned at launch (`setUserPhone`) and at every sign-in
  /// (`rememberSignedIn`), cleared at sign-out. Asking [Session.phone] there
  /// answered `''` for every account, so the listing, property and ad forms
  /// refused to publish with «انتهت جلسة الدخول» and no form kept a draft.
  ///
  /// Not `UsersCubit.phone`, which answers a different question — the phone
  /// the cubit's own calls carry. In the Firestore build it falls back to the
  /// phone the home screen was opened with when there is no Firebase session,
  /// which is exactly the state in which every write is refused, so a gate
  /// asking it would let the form through to a denial.
  ///
  /// Never throws: Firebase is not initialised in a widget test, and a
  /// throwing getter would take down the `initState` that restores a draft.
  static String get phone {
    if (ApiConfig.enabled) return userPhone ?? '';
    try {
      return firebasePhone() ?? '';
    } catch (_) {
      return '';
    }
  }

  /// The Firebase session's phone, which the Firestore build asks. A unit test
  /// has no Firebase app, so this is where one answers for it.
  @visibleForTesting
  static String? Function() firebasePhone = _session;

  static String? _session() => Session.phone;
}
