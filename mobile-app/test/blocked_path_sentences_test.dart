// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// pwR5-A2 (item 44): every sentence that tells a person where something is in the app names the path the app really has. The block
// dialog said «صفحة "الحسابات المحظورة" داخل حسابي», and the support page and the review notes gave a path that skipped «الإعدادات»,
// but that list is a tile INSIDE «الإعدادات» (profile_page.dart), one hop below «حسابي». The same shorthand skipped hops for the
// settings page's other rows («حذف الحساب», «الشكاوى», «سياسة الخصوصية») and for the idea gallery's empty state, which sent a
// contractor to «حسابي» for a tile that is inside «ملفي الشخصي».
//
// WHAT IT READS (and nothing else): `mobile-app/lib`, `backend/tools`, `site`, `docs/submit`, and `docs/APP_STORE_REVIEW_NOTES.md`.
// Not the whole of docs/ (a lesson or a plan quotes what was wrong, by nature), not webapp/ (the site's path is its own and its lane
// is paused), and not the legal texts: `lib/data.dart`'s terms and `lib/data/privacy_policy.dart` are the owner's, and the
// `<pre>…</pre>` of `site/privacy/index.html` is the policy text copied into that page, so it is cut out before the page is read.
// (The page's own note above it comes from `backend/tools/build_site.mjs`, which is read.) Directories are walked rather than asked
// of git: a review copy has no .git.
//
// WHAT IT HOLDS: a path is a chain of labels joined by «←» or «→», and the WHOLE chain must be the one the app has:
//  * «الحسابات المحظورة»: حسابي ← الإعدادات ← الحسابات المحظورة;
//  * «حذف الحساب» (only a signed-in account has the row): حسابي ← الإعدادات ← حذف الحساب;
//  * «أعمالي و مشاريعي السابقة» (a contractor's, inside «ملفي الشخصي»): حسابي ← ملفي الشخصي ← أعمالي و مشاريعي السابقة;
//  * «الشكاوى» and «سياسة الخصوصية», which a guest also reads (the group is drawn on «حسابي» itself for a guest): either the
//    signed-in path (حسابي ← الإعدادات ← X) or the guest's (حسابي ← X), and the pages say both.
// A label may be quoted («…», "…") and may carry its English name in brackets after it («الإعدادات (Settings)»): the App Review notes
// are English paragraphs, where an Arabic path alone is drawn in reverse to a left-to-right reader (fribidi, pwR5-A2), so each label
// carries its English name and the line reads in order.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

/// Each path a sentence may give to a label, whole, first hop first.
const Map<String, List<List<String>>> _paths = <String, List<List<String>>>{
  'الحسابات المحظورة': <List<String>>[
    <String>['حسابي', 'الإعدادات', 'الحسابات المحظورة'],
  ],
  'حذف الحساب': <List<String>>[
    <String>['حسابي', 'الإعدادات', 'حذف الحساب'],
  ],
  'أعمالي و مشاريعي السابقة': <List<String>>[
    <String>['حسابي', 'ملفي الشخصي', 'أعمالي و مشاريعي السابقة'],
  ],
  'الشكاوى': <List<String>>[
    <String>['حسابي', 'الإعدادات', 'الشكاوى'],
    <String>['حسابي', 'الشكاوى'],
  ],
  'سياسة الخصوصية': <List<String>>[
    <String>['حسابي', 'الإعدادات', 'سياسة الخصوصية'],
    <String>['حسابي', 'سياسة الخصوصية'],
  ],
};

/// Words that were the wrong path, in words rather than in an arrow.
const List<String> _oldWords = <String>['صفحة "الحسابات المحظورة"', 'من حسابي لتظهر'];

/// Legal text: the owner's, never edited to match a sentence of ours.
const List<String> _legal = <String>['lib/data.dart', 'lib/data/privacy_policy.dart'];

const List<String> _roots = <String>['lib', '../backend/tools', '../site', '../docs/submit'];
const List<String> _files = <String>['../docs/APP_STORE_REVIEW_NOTES.md'];
const List<String> _extensions = <String>['.dart', '.mjs', '.js', '.ts', '.html', '.md', '.txt'];

/// The policy text copied into the generated privacy page: the owner's, not read.
final RegExp _policyBody = RegExp(r'<pre>[\s\S]*?</pre>');

/// Every file the guard reads, with its text (the privacy page without its `<pre>` policy body).
Map<String, String> _scan() {
  final Map<String, String> files = <String, String>{};
  void read(File f) {
    final String path = f.path;
    if (path.contains('/node_modules/') || path.contains('/.dart_tool/') || path.contains('/build/')) return;
    if (!_extensions.any(path.endsWith) || _legal.contains(path)) return;
    try {
      final String text = f.readAsStringSync();
      files[path] = path == '../site/privacy/index.html' ? text.replaceAll(_policyBody, '') : text;
    } on FileSystemException {
      return;
    }
  }

  for (final String root in _roots) {
    final Directory dir = Directory(root);
    if (!dir.existsSync()) throw StateError('not found: $root (run from mobile-app/)');
    for (final FileSystemEntity e in dir.listSync(recursive: true, followLinks: false)) {
      if (e is File) read(e);
    }
  }
  for (final String path in _files) {
    final File f = File(path);
    if (!f.existsSync()) throw StateError('not found: $path (run from mobile-app/)');
    read(f);
  }
  return files;
}

// A label is words (Arabic or Latin) and single spaces. It may be quoted, and may carry its English name in brackets.
const String _open = '[«“"\']?';
const String _close = '[»”"\']?';
const String _english = r'(?:\s*\([A-Za-z][A-Za-z ]*\))?';
const String _word = '(?:[\u0621-\u064A]+|[A-Za-z]+)';
const String _letters = '$_word(?: $_word)*';
const String _arrow = r'\s*[←→]\s*';

/// Every path in [text] that ends in one of the labels of [_paths] and is not the whole of a path the app has, as the text found.
///
/// Each place where an arrow leads into a label of [_paths] is found first (cheap), and the chain is read from the stretch of text
/// just before it, so a long Arabic paragraph is never searched for chains that are not there.
List<String> badPaths(String text) {
  final List<String> bad = <String>[];
  for (final MapEntry<String, List<List<String>>> entry in _paths.entries) {
    final String tail = '$_open${RegExp.escape(entry.key)}$_close$_english(?![\u0621-\u064A])';
    final RegExp into = RegExp('[←→]\\s*$tail');
    final RegExp chain = RegExp('(?:$_open$_letters$_close$_english$_arrow)+$tail\$');
    for (final RegExpMatch arrow in into.allMatches(text)) {
      final String window = text.substring(arrow.start < 160 ? 0 : arrow.start - 160, arrow.end);
      final RegExpMatch? m = chain.firstMatch(window);
      if (m == null) {
        // An arrow into the label from something that is not a label at all: no path of the app's starts like that.
        bad.add(text.substring(arrow.start, arrow.end).replaceAll(RegExp(r'\s+'), ' '));
        continue;
      }
      final List<String> labels = m
          .group(0)!
          .split(RegExp('[←→]'))
          .map((String s) => s.replaceAll(RegExp(r'\([A-Za-z ]*\)'), '').replaceAll(RegExp('[«»“”"\']'), '').replaceAll(RegExp(r'\s+'), ' ').trim())
          .toList();
      bool whole = false;
      for (final List<String> path in entry.value) {
        // Prose may run into the first label («من حسابي ← …»); another hop before it may not.
        final List<String> given = <String>[...labels];
        if (given.first.endsWith(' ${path.first}')) given[0] = path.first;
        if (given.length == path.length && Iterable<int>.generate(path.length).every((int i) => given[i] == path[i])) whole = true;
      }
      if (!whole) bad.add(m.group(0)!.replaceAll(RegExp(r'\s+'), ' '));
    }
  }
  return bad;
}

void main() {
  final Map<String, String> files = _scan();

  group('THE GUARD ITSELF: what it accepts and what it refuses', () {
    test('the paths the app has, in either arrow, quoted or annotated, with prose running into the first label', () {
      for (final String good in <String>[
        'حسابي ← الإعدادات ← الحسابات المحظورة',
        // The text the two constants hold since pwR5-L8: the arrows between no-break spaces (U+00A0 is whitespace to the guard, as the plain one is).
        'حسابي\u00A0←\u00A0الإعدادات\u00A0←\u00A0الحسابات المحظورة.',
        'من: حسابي → الإعدادات → الحسابات المحظورة.',
        'under حسابي (Account) → الإعدادات (Settings) → الحسابات المحظورة (Blocked accounts).',
        'من حسابي ← الإعدادات ← الحسابات المحظورة',
        'حسابي ← «الإعدادات» ← «الحسابات المحظورة»',
        'حسابي → "الإعدادات" → "الحسابات المحظورة"',
        'under حسابي (Account) → الإعدادات (Settings) → الحسابات المحظورة (Blocked accounts).',
        'حسابي (Account) → الإعدادات (Settings) → حذف الحساب (Delete account) → confirm',
        'حسابي ← الإعدادات ← الشكاوى، أو حسابي ← الشكاوى إن كنت تتصفح كزائر',
        'حسابي ← الإعدادات ← سياسة الخصوصية، أو حسابي ← سياسة الخصوصية إن كنت تتصفح كزائر',
        'من: حسابي ← ملفي الشخصي ← أعمالي و مشاريعي السابقة، لتظهر هنا',
      ]) {
        expect(badPaths(good), isEmpty, reason: good);
      }
    });

    test('a hop skipped is refused: the old paths, in «←» and in «→»', () {
      for (final String bad in <String>[
        'حسابي ← الحسابات المحظورة',
        'حسابي\u00A0←\u00A0الحسابات المحظورة',
        'حسابي → الحسابات المحظورة',
        'حسابي (Account) → الحسابات المحظورة (Blocked accounts)',
        'حسابي ← حذف الحساب',
        'حسابي → حذف الحساب → confirm',
        'حسابي ← أعمالي و مشاريعي السابقة',
        'حسابي ← الإعدادات ← أعمالي و مشاريعي السابقة',
        'الإعدادات ← الحسابات المحظورة',
      ]) {
        expect(badPaths(bad), isNotEmpty, reason: bad);
      }
    });

    test('A QUOTED LABEL IS READ TOO (L2): «حسابي → «الحسابات المحظورة»» and the same in double quotes are refused', () {
      for (final String bad in <String>[
        'حسابي → «الحسابات المحظورة»',
        'حسابي ← "الحسابات المحظورة"',
        'حسابي ← «حذف الحساب» ← تأكيد',
        '«حسابي» → «الحسابات المحظورة»',
      ]) {
        expect(badPaths(bad), isNotEmpty, reason: bad);
      }
    });

    test('THE WHOLE CHAIN IS HELD (N3): an extra first hop is refused, not accepted for ending right', () {
      for (final String bad in <String>[
        'الرئيسية → حسابي → الإعدادات → الحسابات المحظورة',
        'الرئيسية ← حسابي ← الإعدادات ← الحسابات المحظورة',
        'Home → حسابي → الإعدادات → الحسابات المحظورة',
        'see Home (Home) → حسابي (Account) → الإعدادات (Settings) → الحسابات المحظورة (Blocked accounts)',
        '→ الحسابات المحظورة',
        'حسابي ← حسابي ← الإعدادات ← الحسابات المحظورة',
        'حسابي ← ملفي الشخصي ← الإعدادات ← الحسابات المحظورة',
      ]) {
        expect(badPaths(bad), isNotEmpty, reason: bad);
      }
    });
  });

  test('THE SCAN READS THE FILES IT CLAIMS TO, and only those (the control: a guard that read nothing would pass)', () {
    for (final String f in <String>[
      'lib/ui/widgets/moderation/report_sheet.dart',
      'lib/ui/pages/idea_gallery_page.dart',
      '../backend/tools/build_site.mjs',
      '../site/support/index.html',
      '../site/privacy/index.html',
      '../docs/APP_STORE_REVIEW_NOTES.md',
      '../docs/submit/review-notes.txt',
    ]) {
      expect(files.keys, contains(f));
    }
    // The owner's texts, and every doc but the two a reviewer follows.
    expect(files.keys, isNot(contains('lib/data/privacy_policy.dart')));
    expect(files.keys, isNot(contains('lib/data.dart')));
    expect(files.keys, isNot(contains('../docs/LESSONS.md')));
    expect(files.keys.where((String f) => f.startsWith('../docs/')).toSet(), <String>{
      '../docs/APP_STORE_REVIEW_NOTES.md',
      ...files.keys.where((String f) => f.startsWith('../docs/submit/')),
    });
    expect(files.keys.where((String f) => f.startsWith('../webapp')), isEmpty);
  });

  test('THE POLICY TEXT IS CUT OUT OF THE PRIVACY PAGE (L3): its note is read, its <pre> body is not', () {
    final String page = files['../site/privacy/index.html']!;
    expect(page, contains('النص أدناه مطابق لما يعرضه التطبيق داخل'), reason: 'the page\'s own note is read');
    expect(page, isNot(contains('<pre>')));
    // The policy still holds the owner's shorthand («حسابي ← حذف الحساب», «حسابي ← تواصل معنا»): it must not be what turns this red.
    expect(File('../site/privacy/index.html').readAsStringSync(), contains('حسابي ← حذف الحساب'), reason: 'CONTROL: the page does hold the policy text');
    expect(page, isNot(contains('حسابي ← حذف الحساب')));
    expect(badPaths(page), isEmpty);
  });

  test('EVERY PATH IN THE FILES READ IS THE WHOLE PATH THE APP HAS, in «←» and in «→»', () {
    final Map<String, List<String>> bad = <String, List<String>>{
      for (final MapEntry<String, String> f in files.entries)
        if (badPaths(f.value).isNotEmpty) f.key: badPaths(f.value),
    };
    expect(bad, isEmpty);
    for (final MapEntry<String, String> f in files.entries) {
      for (final String old in _oldWords) {
        expect(f.value, isNot(contains(old)), reason: '${f.key}: $old');
      }
    }
  });

  test('THE GUARD READ A PATH OF EACH KIND (non-vacuous): «←» in the builder and the page, «→» in both review notes, annotated', () {
    // How many of the labels in [_paths] a file reaches by an arrow.
    int pathsIn(String file) =>
        _paths.keys.where((String tail) => RegExp('[←→]\\s*[«“"\']?${RegExp.escape(tail)}').hasMatch(files[file]!)).length;
    for (final String f in <String>['../backend/tools/build_site.mjs', '../site/support/index.html']) {
      expect(files[f], contains('← الحسابات المحظورة'), reason: f);
      expect(pathsIn(f), greaterThanOrEqualTo(3), reason: f);
    }
    for (final String f in <String>['../docs/APP_STORE_REVIEW_NOTES.md', '../docs/submit/review-notes.txt']) {
      final String text = files[f]!;
      expect(text, contains('→'), reason: f);
      expect(text, isNot(contains('←')), reason: f);
      expect(pathsIn(f), 2, reason: '$f: the blocked-accounts line and the deletion line');
      // The form the notes use: an English name beside each label, so a left-to-right reader sees the path in order.
      expect(text, contains('حسابي (Account) → الإعدادات (Settings) → الحسابات المحظورة (Blocked accounts)'), reason: f);
      expect(text, contains('حسابي (Account) → الإعدادات (Settings) → حذف الحساب (Delete account) → confirm'), reason: f);
      // …and not the bare Arabic chain, which is drawn reversed in an English line.
      expect(text, isNot(contains('حسابي → الإعدادات')), reason: f);
    }
  });

  test('THE DELETE SENTENCE TAKES THE SIGNED-IN PATH, and keeps its words (the deletion wording is settled)', () {
    final String builder = files['../backend/tools/build_site.mjs']!;
    final String page = files['../site/support/index.html']!;
    for (final String text in <String>[builder, page]) {
      expect(text, contains('يمكنك حذف حسابك وبياناتك بنفسك من داخل التطبيق: حسابي ← الإعدادات ← حذف الحساب. لا يتطلب ذلك'));
      expect(text, isNot(contains('حسابي ← حذف الحساب')));
    }
  });

  test('«الشكاوى» AND «سياسة الخصوصية» NAME BOTH PATHS: the signed-in one, and the guest\'s on «حسابي» itself', () {
    final String builder = files['../backend/tools/build_site.mjs']!;
    final String support = files['../site/support/index.html']!;
    final String privacy = files['../site/privacy/index.html']!;
    const String signedComplaints = 'حسابي ← الإعدادات ← الشكاوى';
    const String guestComplaints = 'حسابي ← الشكاوى';
    const String signedPrivacy = 'حسابي ← الإعدادات ← سياسة الخصوصية';
    const String guestPrivacy = 'حسابي ← سياسة الخصوصية';
    for (final String text in <String>[builder, support]) {
      expect(text, contains(signedComplaints));
      expect(text, contains(guestComplaints));
    }
    for (final String text in <String>[builder, privacy]) {
      expect(text, contains(signedPrivacy));
      expect(text, contains(guestPrivacy));
    }
    // The guest's path is said for a guest: it is not the only path a signed-in reader is given.
    expect(support, contains('$signedComplaints، أو $guestComplaints إن كنت تتصفح كزائر'));
    expect(privacy, contains('$signedPrivacy، أو $guestPrivacy إن كنت تتصفح كزائر'));
  });

  test('THE REGA DOCS GIVE THE COMPLAINTS PATH IN BOTH FORMS too (read by name: they are not in the scan)', () {
    for (final String f in <String>['../docs/REGA_COMPLIANCE.md', '../docs/REGA_LAUNCH_CHECKLIST.md', '../docs/requests/rega-reply.md']) {
      final String text = File(f).readAsStringSync();
      expect(text, contains('حسابي ← الإعدادات ← الشكاوى، أو حسابي ← الشكاوى إن كنت تتصفح كزائر'), reason: f);
      expect(badPaths(text), isEmpty, reason: f);
    }
  });

  test('THE IDEA GALLERY\'S EMPTY STATE builds a contractor\'s path from the constant, never from words of its own (L5)', () {
    final String gallery = files['lib/ui/pages/idea_gallery_page.dart']!;
    expect(gallery, contains(r'من: $kMyWorkPath،'));
    expect(gallery, isNot(contains('من حسابي')));
    // Only a contractor has the tile; the others get the line that says what will be here.
    expect(gallery, contains('final bool contractor = !isGuestUser && me != null && !me.wasCustomer;'));
    expect(gallery, contains("'سيظهر هنا معرض أعمال المقاولين فور نشرها.'"));
  });
}
