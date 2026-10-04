// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A `///` comment documents the NEXT declaration, and the analyzer does not stop at a blank line or
// a plain `//` comment: it starts a declaration's documentation at the first `///` line before it
// and joins every later one (analyzer 13: `findDartDoc`, `DocCommentBuilder.build`). So a doc block
// left behind when its declaration moved — or a member inserted between a doc and its method —
// quietly becomes part of another member's documentation, and nothing else notices. On 28 Sep there
// were twelve such blocks in lib/ and eight in test/. This holds the line: a `///` block ends
// directly on its declaration, or on an analyzer directive (`// ignore:`), never on a blank line or
// another comment.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

/// The lines of [source] where a `///` block ends on a blank line or a comment — looking past any
/// analyzer directive (`// ignore:`), which the analyzer also looks past — or where a `///` trails
/// code on its line, which documents whatever is declared next.
List<String> strandedDocs(String source, String path) {
  final List<String> lines = source.split('\n');
  final List<String> found = <String>[];
  final RegExp directive = RegExp(r'^//\s*ignore(_for_file)?:');
  bool isComment(String s) => (s.startsWith('//') && !s.startsWith('///')) || s.startsWith('/*');
  for (int i = 0; i < lines.length; i++) {
    final String here = lines[i].trim();
    if (!here.startsWith('///')) {
      if (RegExp(r'[;,{}]\s*///').hasMatch(here)) found.add('$path:${i + 1}');
      continue;
    }
    if (i + 1 < lines.length && lines[i + 1].trim().startsWith('///')) continue;
    int j = i + 1;
    while (j < lines.length && directive.hasMatch(lines[j].trim())) {
      j++;
    }
    final String next = j < lines.length ? lines[j].trim() : '';
    if (next.isEmpty || isComment(next)) found.add('$path:${i + 1}');
  }
  return found;
}

void main() {
  test('THE DETECTOR sees a stranded block and passes an attached one — an ignore directive between them included (the control)', () {
    expect(strandedDocs('/// Orphan.\n\n/// Real.\nclass A {}\n', 'a'), <String>['a:1']);
    expect(strandedDocs('/// Doc.\n// ---- section\nvoid f() {}\n', 'b'), <String>['b:1']);
    expect(strandedDocs('/// Doc.\n// ignore: unused_field\nconst int x = 1;\n/// Doc.\nclass B {}\n', 'c'), isEmpty);
  });

  test('…AND WHAT SITS PAST THE DIRECTIVE, a block comment, and a doc trailing code — the four shapes the analyzer joins that a one-line look missed (finder, DOC-1 LOW M)', () {
    // Past an ignore directive, as the analyzer reads past it: a plain comment, or a blank line.
    expect(strandedDocs('/// Doc.\n// ignore: unused_field\n// ---- section\nconst int x = 1;\n', 'r3'), <String>['r3:1']);
    expect(strandedDocs('/// Doc.\n// ignore: unused_field\n\nconst int x = 1;\n', 'r4'), <String>['r4:1']);
    // A `/* */` comment between a doc and its declaration — and a `/** */` one too: the analyzer
    // starts the documentation at the `/**`, so the `///` lines above it document nothing.
    expect(strandedDocs('/// Doc.\n/* note */\nvoid f() {}\n', 'r2'), <String>['r2:1']);
    expect(strandedDocs('/// Doc.\n/** More doc. */\nvoid f() {}\n', 'r2doc'), <String>['r2doc:1']);
    // A doc trailing code documents whatever is declared next. (The literal is split so that this
    // line of source is not itself a doc trailing code: the guard reads lines, not strings.)
    expect(strandedDocs('int a = 1; /' '// Trailing.\nint b = 2;\n', 'r1'), <String>['r1:1']);
    // The control: a doc, a directive and its declaration (listing_form's idiom) is attached.
    expect(strandedDocs('  /// Doc.\n  // ignore: prefer_final_fields\n  int _x = 0;\n', 'ok'), isEmpty);
  });

  test('EVERY `///` BLOCK in lib/ and test/ ends directly on a declaration', () {
    final List<String> found = <String>[];
    int files = 0;
    for (final String dir in <String>['lib', 'test']) {
      for (final File f in Directory(dir).listSync(recursive: true).whereType<File>().where((File f) => f.path.endsWith('.dart'))) {
        files++;
        found.addAll(strandedDocs(f.readAsStringSync(), f.path));
      }
    }
    expect(files, greaterThan(200), reason: 'CONTROL: the sources were read, from mobile-app/');
    expect(found, isEmpty, reason: 'a doc block that does not end on its declaration joins the next one\'s documentation');
  });
}
