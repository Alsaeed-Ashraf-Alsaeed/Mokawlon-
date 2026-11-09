// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/// A project's trades follow its type (full walk, 9 Nov, HIGH): the form seeded the trades only
/// while the list was empty, so a type changed in the same form, or a restored draft, kept the
/// earlier type's trades — a steel hangar went out to plumbers, and a steel contractor filtering
/// by trade never saw it. The site's form had the same rule and takes the same fix.
library;

import 'project_schema.dart';

/// The trades when the type goes from [from] (null: none picked yet) to [to]: the old type's
/// trades go and the new type's come; a trade the customer added by hand — one [from] does not
/// seed — stays, first, so the cut at [max] never takes their own choice before a suggestion.
/// The same type picked again changes nothing, unless the list is empty.
List<String> tradesOnTypeChange({
  required List<String> current,
  required ProjectTypeSpec? from,
  required ProjectTypeSpec to,
  required int max,
}) {
  if (from?.key == to.key && current.isNotEmpty) return List<String>.of(current);
  final Set<String> seededByOld = from == null ? const <String>{} : from.trades.toSet();
  final List<String> next = <String>[];
  for (final String t in <String>[...current.where((String t) => !seededByOld.contains(t)), ...to.trades]) {
    if (next.length == max) break;
    if (!next.contains(t)) next.add(t);
  }
  return next;
}

/// The trades a restored draft brings back for [type]: as saved, unless none was saved or not one
/// of them is the type's own — a draft the old form saved after the type changed under trades
/// seeded for another — and then the type's, as a first pick seeds them.
List<String> tradesFromDraft({required List<String> saved, required ProjectTypeSpec? type, required int max}) {
  if (type == null || saved.any(type.trades.contains)) return saved.take(max).toList();
  return type.trades.take(max).toList();
}
