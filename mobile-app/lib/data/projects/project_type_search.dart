// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/// The search on the project form's first step: a customer types what they need («سباك»، «مكيف»، «تركيب شاشة») and
/// gets the services that do it, from every family at once (owner, 20 Nov 2026: «every single service should be
/// there»). Seventy-odd services in six families are too many to find by browsing alone.
///
/// Runs over the catalogue in memory: no request, nothing read.
///
/// ## How a service is found, and ranked
///
/// Every word typed must appear in the service: its label, its keywords, or the rest (its hint, its trades, and the
/// choices of its first question, which name what it covers: «بق الفراش»، «فتح باب مقفل»، «رافعة أو ونش»). Words that
/// name no service («فني»، «معلم»، «أبغى»، «في») are dropped while another word is left.
///
/// Each word then scores by HOW it appears (as a whole word, at the start of one, or inside one) before WHERE (label,
/// keywords, rest), and a service's score is the sum over the words; catalogue order breaks a tie. So «عمال» finds
/// «توفير عمالة» before «حفر وأساسات وأعمال موقع», which holds it only inside «أعمال», and «ري» finds «صيانة الحدائق
/// والري» before «ملاعب ومنشآت رياضية». A written word is also read without a leading «و»، «ال»، «وال»، «بال»، «لل»…,
/// and a typed word without a leading «ال», so «والري» holds «ري» and «الفراش» finds «فراش».
library;

import '../arabic_text.dart';
import 'project_schema.dart';

/// [text] as the search compares it: Arabic letter forms and marks folded ([normalizeArabic]), Latin lower-cased,
/// runs of spaces made one.
String foldForTypeSearch(String text) =>
    normalizeArabic(text).toLowerCase().replaceAll(RegExp(r'\s+'), ' ').trim();

/// Words a customer types around a service that name none: «فني تكييف»، «معلم بناء»، «أبغى سباك»، «تسريب في السقف».
const List<String> _fillerWords = <String>[
  'فني', 'فنيين', 'معلم', 'مقاول', 'شركة', 'مؤسسة', 'أبغى', 'أبغي', 'أبي', 'أحتاج', 'مطلوب', 'أريد', 'ابحث',
  'عن', 'في', 'من', 'إلى', 'على', 'عند', 'عندي', 'لي',
];

final Set<String> _filler = <String>{for (final String w in _fillerWords) foldForTypeSearch(w)};

/// What a written word can carry in front of the one a customer types, longest first.
const List<String> _clitics = <String>['وال', 'بال', 'فال', 'كال', 'لل', 'ال', 'و'];

/// Splits folded text into its words: anything that is not a letter or a digit separates.
final RegExp _separators = RegExp(r'[^\p{L}\p{N}]+', unicode: true);

/// A text the search reads: whole, and as the words in it with each one's clitic-free forms.
class _Text {
  _Text(String raw) : whole = foldForTypeSearch(raw) {
    for (final String token in whole.split(_separators)) {
      if (token.isEmpty) continue;
      forms.add(token);
      for (final String c in _clitics) {
        if (token.length - c.length >= 2 && token.startsWith(c)) forms.add(token.substring(c.length));
      }
    }
  }

  final String whole;
  final List<String> forms = <String>[];

  /// How [word] sits here: 0 a whole word, 1 the start of one, 2 inside one; null when it is not here at all.
  int? hit(String word) {
    int? best;
    for (final String form in forms) {
      if (form == word) return 0;
      if (best == null && form.startsWith(word)) best = 1;
    }
    return best ?? (whole.contains(word) ? 2 : null);
  }
}

/// One offered service, read once: label, keywords, and the rest.
class _Entry {
  _Entry(ProjectTypeSpec t)
      : type = t,
        texts = <_Text>[
          _Text(t.label),
          _Text(t.keywords.join(' ')),
          _Text(<String>[t.hint, ...t.trades, ..._firstChoices(t)].join(' ')),
        ];

  final ProjectTypeSpec type;
  final List<_Text> texts;

  /// [word]'s score here, lower is better: how it appears first, where second. Null when it is nowhere.
  int? score(String word) {
    int? best;
    for (int where = 0; where < texts.length; where++) {
      final int? how = texts[where].hit(word);
      if (how == null) continue;
      final int s = how * texts.length + where;
      if (best == null || s < best) best = s;
    }
    return best;
  }
}

/// The choices of [t]'s first question when it is a choice: what the service covers, in the customer's words.
List<String> _firstChoices(ProjectTypeSpec t) {
  if (t.fields.isEmpty) return const <String>[];
  final SpecField first = t.fields.first;
  return first.kind == SpecKind.choice || first.kind == SpecKind.multiChoice ? first.options : const <String>[];
}

final List<_Entry> _index = <_Entry>[
  for (final ProjectTypeSpec t in kProjectTypes.values)
    if (t.offered) _Entry(t),
];

/// Every offered service that holds each word of [query], best first (see the library comment); catalogue order
/// within a score. Empty for an empty query.
List<ProjectTypeSpec> searchProjectTypes(String query) {
  final List<String> typed =
      foldForTypeSearch(query).split(_separators).where((String w) => w.isNotEmpty).toList(growable: false);
  final List<String> meant = typed.where((String w) => !_filler.contains(w)).toList(growable: false);
  final List<String> words = meant.isEmpty ? typed : meant;
  if (words.isEmpty) return const <ProjectTypeSpec>[];

  final List<({ProjectTypeSpec type, int score})> hits = <({ProjectTypeSpec type, int score})>[];
  for (final _Entry e in _index) {
    int total = 0;
    bool all = true;
    for (final String w in words) {
      int? s = e.score(w);
      if (w.length >= 5 && w.startsWith('ال')) {
        final int? bare = e.score(w.substring(2));
        if (bare != null && (s == null || bare < s)) s = bare;
      }
      if (s == null) {
        all = false;
        break;
      }
      total += s;
    }
    if (all) hits.add((type: e.type, score: total));
  }
  // List.sort is not stable; the index breaks a tie, so catalogue order holds within a score.
  final List<int> order = List<int>.generate(hits.length, (int i) => i)
    ..sort((int a, int b) {
      final int byScore = hits[a].score.compareTo(hits[b].score);
      return byScore != 0 ? byScore : a.compareTo(b);
    });
  return <ProjectTypeSpec>[for (final int i in order) hits[i].type];
}
