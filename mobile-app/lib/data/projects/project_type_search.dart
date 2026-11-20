// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/// The search on the project form's first step: a customer types what they need («سباك»، «مكيف»، «تركيب شاشة») and
/// gets the services that do it, from every family at once (owner, 20 Nov 2026: «every single service should be
/// there»). Seventy-odd services in six families are too many to find by browsing alone.
///
/// Runs over the catalogue in memory: no request, nothing read.
library;

import '../arabic_text.dart';
import 'project_schema.dart';

/// [text] as the search compares it: Arabic letter forms and marks folded ([normalizeArabic]), Latin lower-cased,
/// runs of spaces made one.
String foldForTypeSearch(String text) =>
    normalizeArabic(text).toLowerCase().replaceAll(RegExp(r'\s+'), ' ').trim();

/// Every offered type whose words hold each word of [query], best first: a hit in the label before one in the
/// keywords, before one only in the hint or the trades; catalogue order within each. Empty for an empty query.
List<ProjectTypeSpec> searchProjectTypes(String query) {
  final List<String> words =
      foldForTypeSearch(query).split(' ').where((String w) => w.isNotEmpty).toList(growable: false);
  if (words.isEmpty) return const <ProjectTypeSpec>[];

  final List<({ProjectTypeSpec type, int rank})> hits = <({ProjectTypeSpec type, int rank})>[];
  for (final ProjectTypeSpec t in kProjectTypes.values) {
    if (!t.offered) continue;
    final String label = foldForTypeSearch(t.label);
    final String keywords = foldForTypeSearch(t.keywords.join(' '));
    final String rest = foldForTypeSearch('${t.hint} ${t.trades.join(' ')}');
    final String all = '$label $keywords $rest';
    if (!words.every(all.contains)) continue;
    final int rank = words.any(label.contains) ? 0 : (words.any(keywords.contains) ? 1 : 2);
    hits.add((type: t, rank: rank));
  }
  // A stable sort keeps the catalogue order inside each rank.
  final List<({ProjectTypeSpec type, int rank})> sorted = <({ProjectTypeSpec type, int rank})>[
    for (int r = 0; r <= 2; r++) ...hits.where((h) => h.rank == r),
  ];
  return <ProjectTypeSpec>[for (final h in sorted) h.type];
}
