// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:shared_preferences/shared_preferences.dart';

import 'api_client.dart';
import 'secure_token_store.dart';

/// What a view is counted against: G11 a property, H8 a listing, I7 a sponsored advert. A
/// project's view is D8, `RequestsReads.recordView`, which keys it by the project's address.
enum ViewTarget {
  property('properties'),
  listing('listings'),
  ad('ads');

  const ViewTarget(this.path);

  /// The route's collection: `POST /<path>/:id/views`.
  final String path;
}

/// G11, H8, I7: one opening of an advert's page, counted by the server once per viewer per day,
/// and never the owner's own (the server knows the owner whatever the row carries: it answers
/// `counted: false`). VIEW-COUNTS (the owner, 6 Nov 2026): the old app counted these, and the
/// API build stopped when Firestore went.
class ViewCounter {
  ViewCounter(this._client);

  factory ViewCounter.fromEnvironment() => ViewCounter(ApiClient.fromEnvironment(tokens: SecureTokenStore()));

  final ApiClient _client;

  /// True when this view was counted, false when it was not (seen today already, or the owner's
  /// own). Signed, as D8 is on this app: the account is the dedup key, so no guest key is sent.
  /// Null on a 404 — not on the board (pending, paused, ended), so not there to be seen, and
  /// worth asking again once it is; any other refusal is thrown.
  Future<bool?> record(ViewTarget target, String id) async {
    if (id.isEmpty) return null;
    try {
      final Map<String, dynamic> json = await _client.postJson(
          '/${target.path}/${Uri.encodeComponent(id)}/views', const <String, dynamic>{}, auth: true);
      return json['counted'] == true;
    } on ApiException catch (e) {
      if (e.status == 404) return null;
      rethrow;
    }
  }
}

/// Counts one opening of a page, once per device, the shape `UsersCubit.registerAskedServiceView`
/// has: signed-in viewers only (a guest has no key to deduplicate by, so one refreshing guest
/// could inflate the number without limit); the device's flag is set only AFTER the server
/// answered for an advert on the board, so a failed call, or a 404 for one not on the board yet,
/// is asked again on the next visit rather than silently swallowed.
/// [onCounted] runs when the server counted it, for the page to add the one it just made.
///
/// Never throws: it runs unawaited from a page's first frame.
Future<void> countOpening({
  required ViewCounter counter,
  required ViewTarget target,
  required String id,
  required bool signedIn,
  void Function()? onCounted,
  void Function(Object error, StackTrace stack)? onError,
}) async {
  if (!signedIn || id.isEmpty) return;
  final String key = '${target.name}Viewed|api:$id';
  try {
    final SharedPreferences prefs = await SharedPreferences.getInstance();
    if (prefs.getBool(key) == true) return;
    final bool? counted = await counter.record(target, id);
    if (counted == null) return;
    await prefs.setBool(key, true);
    if (counted) onCounted?.call();
  } catch (e, s) {
    onError?.call(e, s);
  }
}
