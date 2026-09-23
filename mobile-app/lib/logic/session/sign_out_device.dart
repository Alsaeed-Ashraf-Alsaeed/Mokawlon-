// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../data/api/api_client.dart';
import '../../data/api/auth_api.dart';
import '../../data/api/secure_token_store.dart';
import '../../data/api/sign_out.dart';
import '../../data/web_services/users_firestore/session.dart';
import '../push/push_service.dart';

/// The API build's sign-out of THIS device, wired to the app's services: the
/// one place the profile page's button (55c) and a session the API ended (58b)
/// both go through, so the two cannot drift. The order is `apiSignOut`'s.
///
/// [askTheApi] is false when the API has already ended the session: A5 would
/// only be refused, and the Postgres copy of the token is already undeliverable
/// (0294 — its sign-in is over) and is killed at FCM below regardless.
Future<void> signOutThisDevice({required bool askTheApi}) => apiSignOut(
      filedPushToken: () => PushService.instance.filedToken,
      unbindLocally: () => PushService.instance.unbind(forgetRemotely: false),
      logout: askTheApi
          ? (String? token) => AuthApi(ApiClient.fromEnvironment(tokens: SecureTokenStore())).logout(pushToken: token)
          : (String? _) async {},
      endFirebaseSession: Session.signOut,
      killDeviceToken: PushService.instance.killDeviceToken,
      forgetStoredPhone: () async => (await SharedPreferences.getInstance()).remove('phone'),
      // The type only: a message is not ours to print, and nothing here may echo
      // the push token.
      onFailure: (String step, Object e) => debugPrint('sign-out: $step failed (${e.runtimeType})'),
    );
