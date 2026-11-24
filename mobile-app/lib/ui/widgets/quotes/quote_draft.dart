// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The first send's draft, kept on the phone until the offer is sent (the offer plan, §1.4b item 7 and §14.8): a swipe down, a
// call or a closed app loses nothing typed. Local only: no server read or write. Keyed by the account AND the project; dropped
// once the offer is sent, once the page reads that a quote exists (an offer is sent once, so a draft over a sent offer is an
// orphan: 23 Nov 2026), after [kQuoteDraftKeptFor] as the app's other drafts are, and at sign-out ([QuoteDrafts.forgetAll],
// from `resetToGuest`). The new sheets («حدد السعر», «تحديث التفاصيل») keep none.
import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

import 'quote_form.dart' show QuoteSheetValues;

/// The start of every offer draft's key: `quoteDraft|<the signed-in phone>|<the project's address>`.
const String kQuoteDraftPrefix = 'quoteDraft|';

/// How long a draft is kept, as the request, property and listing forms keep theirs.
const Duration kQuoteDraftKeptFor = Duration(days: 7);

String quoteDraftKey(String account, String project) => '$kQuoteDraftPrefix$account|$project';

/// The drafts on this phone. Every call is quiet: a draft that cannot be read or written never stands in the sheet's way, and a
/// draft that cannot be keyed (nobody signed in, a project with no address) is neither read nor kept.
class QuoteDrafts {
  QuoteDrafts._();

  /// [account]'s draft for [project], when one was begun less than [kQuoteDraftKeptFor] ago; null otherwise. A draft of this
  /// project that is not (begun over an offer, as an edit's was before the offer was sent once; too old; or unreadable) is
  /// forgotten here, and so is every other project's that is too old or unreadable: one look over the drafts each time the
  /// sheet opens, none per keystroke.
  static Future<QuoteSheetValues?> read({
    required String account,
    required String project,
    DateTime? now,
  }) async {
    if (account.isEmpty || project.isEmpty) return null;
    try {
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      final DateTime at = now ?? DateTime.now();
      final String key = quoteDraftKey(account, project);
      QuoteSheetValues? found;
      for (final String k in prefs.getKeys().where((String k) => k.startsWith(kQuoteDraftPrefix)).toList()) {
        final _Kept? kept = _Kept.decode(prefs.getString(k));
        final bool fresh = kept != null && at.difference(kept.savedAt) <= kQuoteDraftKeptFor;
        if (k == key && fresh) {
          found = kept.values;
        } else if (k == key || !fresh) {
          await prefs.remove(k);
        }
      }
      return found;
    } catch (_) {
      return null;
    }
  }

  /// Keeps [values] as [account]'s draft for [project].
  static Future<void> write({
    required String account,
    required String project,
    required QuoteSheetValues values,
    DateTime? now,
  }) async {
    if (account.isEmpty || project.isEmpty) return;
    try {
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      await prefs.setString(
        quoteDraftKey(account, project),
        jsonEncode(<String, dynamic>{
          'savedAt': (now ?? DateTime.now()).toUtc().toIso8601String(),
          'values': values.toJson(),
        }),
      );
    } catch (_) {
      // A draft that fails to persist must never break the sheet it shadows.
    }
  }

  /// [account]'s draft for [project] is not kept: the offer went (or the page read that one exists), or the sheet is back to
  /// its standing answers.
  static Future<void> forget({required String account, required String project}) async {
    if (account.isEmpty || project.isEmpty) return;
    try {
      await (await SharedPreferences.getInstance()).remove(quoteDraftKey(account, project));
    } catch (_) {}
  }

  /// Every offer draft on this phone, whoever's: the sign-out's (§14.8), so the next person on the handset finds none.
  static Future<void> forgetAll() async {
    try {
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      for (final String k in prefs.getKeys().where((String k) => k.startsWith(kQuoteDraftPrefix)).toList()) {
        await prefs.remove(k);
      }
    } catch (_) {}
  }
}

/// One kept draft as it is stored.
class _Kept {
  const _Kept(this.savedAt, this.values);

  final DateTime savedAt;
  final QuoteSheetValues values;

  static _Kept? decode(String? raw) {
    if (raw == null) return null;
    try {
      final Object? d = jsonDecode(raw);
      if (d is! Map) return null;
      final Object? savedAt = d['savedAt'], base = d['base'];
      final DateTime? at = savedAt is String ? DateTime.tryParse(savedAt) : null;
      final QuoteSheetValues? values = QuoteSheetValues.fromJson(d['values']);
      // A draft begun over a sent offer (`base` was the offer as read) is an edit's, from before an offer was sent once: it
      // has no sheet to open on, so it reads as none and is forgotten.
      if (at == null || (base != null && base != '') || values == null) return null;
      return _Kept(at, values);
    } catch (_) {
      return null;
    }
  }
}
