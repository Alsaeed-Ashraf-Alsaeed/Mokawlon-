// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../../data/arabic_text.dart';

/// Refuses obviously objectionable text before it is written anywhere.
///
/// App Store Guideline 1.2 asks for four things from an app carrying
/// user-generated content. Three of them already existed: reporting
/// (`ReportSheet`), blocking (`BlockedUsers`), and published contact details.
/// This is the fourth — "a method for filtering objectionable material from
/// being posted to the app" — and it is the one a reviewer can test in thirty
/// seconds by typing an obscenity into the first text field they find.
///
/// WHAT THIS IS NOT
///
/// A word list is not moderation. It cannot read intent, it cannot judge a
/// photo, and anyone determined to get a slur through will space it out or
/// misspell it. The real safety net is still the `reports` collection and a
/// human reading it. This exists to stop casual abuse at the point of typing,
/// which is where most of it actually happens, and to make the Guideline 1.2
/// answer demonstrable rather than aspirational.
///
/// MATCHING
///
/// Arabic is folded through [normalizeArabic] first, so أ/إ/آ, ة/ه and ى/ي
/// variants and any harakat cannot be used to slip a term past the list —
/// exactly the normalisation the search and duplicate-request code already
/// relies on. Latin text is lowercased, and the common letter-for-digit
/// substitutions are undone so `sh1t` reads as `shit`.
///
/// Matching is on whole words, not substrings. That distinction is the whole
/// difference between a filter people tolerate and one they route around: the
/// English `ass` appears inside "assessment", "class" and "passage", and the
/// Arabic نيك inside "الأمريكنيك"; a substring match would reject all of them
/// and teach users the filter is broken.
/// This package is pinned to language version 2.19 (see the pubspec's SDK
/// constraint), so the Dart 3 `abstract final class` spelling does not compile
/// here — a private constructor is how a static-only holder is sealed at 2.19.
class ContentFilter {
  ContentFilter._();

  /// Returns null when [text] may be posted, or a ready-to-show Arabic message
  /// naming the problem when it may not.
  ///
  /// The message deliberately does not repeat the matched word back: quoting a
  /// slur into a toast puts it on screen, which is what we are preventing.
  static String? rejectionReason(String? text) {
    if (text == null || text.trim().isEmpty) return null;

    for (final String token in _tokenize(text)) {
      if (_matches(token)) {
        return 'تعذر النشر: النص يحتوي على كلمات غير لائقة. '
            'برجاء تعديل الصياغة والمحاولة مرة أخرى.';
      }
    }
    return null;
  }

  /// Convenience for call sites that only branch on the outcome.
  static bool isClean(String? text) => rejectionReason(text) == null;

  /// Checks several fields as one submission, returning the first problem.
  ///
  /// A listing is one post from the user's point of view, so a title that
  /// passes and a description that does not is a single rejection, not two.
  static String? rejectionReasonForAll(Iterable<String?> fields) {
    for (final String? field in fields) {
      final String? reason = rejectionReason(field);
      if (reason != null) return reason;
    }
    return null;
  }

  /// Whether [token] is a blocked word, allowing for Arabic proclitics.
  ///
  /// Arabic writes the definite article and several one-letter particles joined
  /// to the word, so "القحبه" is one token where English would have given two.
  /// Comparing the bare token alone let every blocked word through simply by
  /// being written with "ال" — which is how it is normally written.
  ///
  /// Only the prefix is stripped, never a suffix, and the remainder must still
  /// match a full entry. That keeps real construction vocabulary safe:
  /// "الكسارة" (the crusher) strips to "كساره", which is not "كس", so it posts.
  static bool _matches(String token) {
    if (_blocked.contains(token)) return true;

    for (final String prefix in _proclitics) {
      if (token.length > prefix.length && token.startsWith(prefix)) {
        if (_blocked.contains(token.substring(prefix.length))) return true;
      }
    }
    return false;
  }

  /// Longest first, so "وال" is tried before "و".
  static const List<String> _proclitics = <String>[
    'وال', 'فال', 'بال', 'كال', 'لل', 'ال', 'و', 'ف', 'ب', 'ل', 'ك',
  ];

  /// Splits [text] into comparable words.
  static Iterable<String> _tokenize(String text) {
    final String folded = normalizeArabic(text.toLowerCase());
    final String deLeetified = folded
        .replaceAll('0', 'o')
        .replaceAll('1', 'i')
        .replaceAll('3', 'e')
        .replaceAll('4', 'a')
        .replaceAll('5', 's')
        .replaceAll('7', 't')
        .replaceAll('@', 'a')
        .replaceAll(r'$', 's');

    // Split on anything that is not a letter. `\w` is ASCII-only in Dart, and
    // Arabic has to survive the split, so the separator is defined by what it
    // is not: Arabic block, Latin letters, digits.
    return deLeetified
        .split(RegExp(r'[^؀-ۿa-z0-9]+'))
        .where((String t) => t.isNotEmpty);
  }

  /// Terms rejected outright.
  ///
  /// Kept deliberately short and unambiguous. Every entry here is a word with
  /// no innocent reading in a construction marketplace — profanity, sexual
  /// content, and slurs. Borderline or context-dependent words are left out on
  /// purpose: a false positive on a legitimate project description costs a real
  /// user a sale and teaches them to distrust the app, while a false negative
  /// is still caught by the report button.
  ///
  /// Stored already folded, because [_tokenize] folds before comparing.
  static final Set<String> _blocked = <String>{
    // Arabic profanity and sexual terms.
    //
    // Everything here is obscene in any context. Ordinary insults that double
    // as ordinary words are deliberately absent — كلب (dog), حمار (donkey),
    // غبي (stupid), مص (to suck), ابن (son) all have innocent readings a
    // construction listing can legitimately need, and blocking them would
    // reject honest posts. Those are the report button's job, not the filter's.
    ..._fold(<String>[
      'كس', 'كسم', 'كسمك', 'طيز', 'زبر', 'نيك', 'ناك', 'انيك', 'ينيك',
      'متناك', 'متناكه', 'شرموط', 'شرموطه', 'شراميط', 'عاهر', 'عاهره',
      'قحبه', 'قحاب', 'خول', 'لوطي', 'زاني', 'زانيه', 'سكس', 'عرص', 'معرص',
      'منيك', 'منيوك', 'اغتصاب',
    ]),
    // English profanity and slurs.
    'fuck', 'fucking', 'fucker', 'motherfucker', 'shit', 'bullshit', 'bitch',
    'bastard', 'cunt', 'dick', 'cock', 'pussy', 'whore', 'slut', 'porn',
    'porno', 'sex', 'anal', 'blowjob', 'nigger', 'nigga', 'faggot', 'retard',
    'rape', 'rapist', 'asshole',
  };

  static Iterable<String> _fold(List<String> words) =>
      words.map((String w) => normalizeArabic(w.toLowerCase()));
}
