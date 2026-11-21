// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The offer sheet's draft, kept on the phone until the offer is sent (the offer plan, §1.4b item 7 and §14.8): a swipe down, a
// call or a closed app loses nothing typed. Local only: no server read or write. Keyed by the account AND the project; dropped
// once the offer changed after the draft began (an edit, a round, a decision), after [kQuoteDraftKeptFor] as the app's other
// drafts are, and at sign-out ([QuoteDrafts.forgetAll], from `resetToGuest`).
import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

import '../../../data/models/service_application_model.dart';
import 'quote_form.dart' show QuoteSheetValues;

/// The start of every offer draft's key: `quoteDraft|<the signed-in phone>|<the project's address>`.
const String kQuoteDraftPrefix = 'quoteDraft|';

/// How long a draft is kept, as the request, property and listing forms keep theirs.
const Duration kQuoteDraftKeptFor = Duration(days: 7);

String quoteDraftKey(String account, String project) => '$kQuoteDraftPrefix$account|$project';

/// What a draft was begun over: the contractor's offer as the server last sent it, in every part an edit, a round or a
/// decision moves; '' where there was no offer yet. A draft whose base is not the offer's now is older than the offer's last
/// change, and is dropped (§14.8). Server copy against server copy: no clock on the phone decides it.
String quoteDraftBase(ServiceApplication? a) {
  if (a == null) return '';
  int cents(num n) => (n * 100).round();
  return jsonEncode(<Object?>[
    a.apiId,
    a.date,
    a.status.name,
    a.lostToHire,
    a.negotiation.name,
    a.message,
    cents(a.price),
    cents(a.filedPrice),
    a.durationDays,
    a.filedDurationDays,
    a.priceMode.name,
    <Object?>[for (final QuotePriceLine l in a.priceLines) <Object?>[l.label, cents(l.amount)]],
    <int>[cents(a.costLabour), cents(a.costMaterials), cents(a.costEquipment), cents(a.costOther)],
    a.startsOn,
    a.endsOn,
    a.warranty,
    a.materials.name,
    a.vat.name,
    cents(a.vatRate),
    a.validDays,
    <Object?>[
      for (final ProposedStage s in a.proposedStages) <Object?>[s.id, s.title, cents(s.amount), s.durationDays, s.note, s.endsOn],
    ],
    <Object?>[
      for (final QuoteRound r in a.rounds) <Object?>[r.by.name, r.kind.name, cents(r.price), r.durationDays, r.note, r.at],
    ],
  ]);
}

/// The drafts on this phone. Every call is quiet: a draft that cannot be read or written never stands in the sheet's way, and a
/// draft that cannot be keyed (nobody signed in, a project with no address) is neither read nor kept.
class QuoteDrafts {
  QuoteDrafts._();

  /// [account]'s draft for [project], when one was begun over [base] less than [kQuoteDraftKeptFor] ago; null otherwise. A
  /// draft of this project that is not (begun over another offer, too old, or unreadable) is forgotten here, and so is every
  /// other project's that is too old or unreadable: one look over the drafts each time the sheet opens, none per keystroke.
  static Future<QuoteSheetValues?> read({
    required String account,
    required String project,
    required String base,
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
        if (k == key && fresh && kept.base == base) {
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

  /// Keeps [values] as [account]'s draft for [project], begun over [base].
  static Future<void> write({
    required String account,
    required String project,
    required String base,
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
          'base': base,
          'values': values.toJson(),
        }),
      );
    } catch (_) {
      // A draft that fails to persist must never break the sheet it shadows.
    }
  }

  /// [account]'s draft for [project] is not kept: the offer went, or the sheet is back to the offer as it is.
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
  const _Kept(this.savedAt, this.base, this.values);

  final DateTime savedAt;
  final String base;
  final QuoteSheetValues values;

  static _Kept? decode(String? raw) {
    if (raw == null) return null;
    try {
      final Object? d = jsonDecode(raw);
      if (d is! Map) return null;
      final Object? savedAt = d['savedAt'], base = d['base'];
      final DateTime? at = savedAt is String ? DateTime.tryParse(savedAt) : null;
      final QuoteSheetValues? values = QuoteSheetValues.fromJson(d['values']);
      if (at == null || base is! String || values == null) return null;
      return _Kept(at, base, values);
    } catch (_) {
      return null;
    }
  }
}
