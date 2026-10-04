// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A `///` comment documents the NEXT declaration, and the analyzer does not stop at a blank line or
// a plain `//` comment: it starts a declaration's documentation at the first `///` line before it
// and joins every later one — unless a `/** */` follows, or a doc sits under the annotations: the
// documentation then starts there, and the lines above document nothing (analyzer 13: `findDartDoc`,
// `_findComment`, `DocCommentBuilder.build`). So a doc block left behind when its declaration moved
// — or a member inserted between a doc and its method — quietly becomes part of another member's
// documentation, or of none, and nothing else notices. On 28 Sep there were twelve such blocks in
// lib/ and eight in test/. This holds the line: a `///` block ends directly on its declaration, its
// annotations or an analyzer directive (`// ignore:`) — never on a blank line, another comment or a
// closing bracket, and never above annotations that carry a doc of their own.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

/// The lines of [source] where a `///` block ends on a blank line, a comment or a closing bracket —
/// looking past any analyzer directive (`// ignore:`), which the analyzer also looks past — or where
/// the annotations under it are followed by another doc, which the analyzer takes instead; or where
/// a `///` trails code on its line, which documents whatever is declared next.
///
/// Two limits, both a line-by-line scan meeting something that spans lines, and both only ever a
/// miss, never a false flag: an annotation written over several lines, and a block comment of
/// several lines under the annotations, end the scan early, so a doc beyond either goes unseen
/// (finder, DOC-1: WP1 and NOTE Q).
List<String> strandedDocs(String source, String path) {
  final List<String> lines = source.split('\n');
  final List<String> found = <String>[];
  final RegExp directive = RegExp(r'^//\s*ignore(_for_file)?:');
  bool isComment(String s) => (s.startsWith('//') && !s.startsWith('///')) || s.startsWith('/*');
  bool closes(String s) => s.startsWith('}') || s.startsWith(')') || s.startsWith(']');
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
    if (next.isEmpty || isComment(next) || closes(next)) {
      found.add('$path:${i + 1}');
      continue;
    }
    // Under the annotations the analyzer looks for a doc of their own first, across blank lines and
    // plain comments as well as directives (`_findComment`, then `findDartDoc`).
    bool passes(String s) =>
        s.startsWith('@') || s.isEmpty || directive.hasMatch(s) || (s.startsWith('//') && !s.startsWith('///')) || (s.startsWith('/*') && !s.startsWith('/**'));
    int k = j;
    while (k < lines.length && passes(lines[k].trim())) {
      k++;
    }
    if (next.startsWith('@') && k < lines.length && (lines[k].trim().startsWith('///') || lines[k].trim().startsWith('/**'))) {
      found.add('$path:${i + 1}');
    }
  }
  return found;
}

void main() {
  test('THE DETECTOR sees a stranded block and passes an attached one — an ignore directive between them included (the control)', () {
    expect(strandedDocs('/// Orphan.\n\n/// Real.\nclass A {}\n', 'a'), <String>['a:1']);
    expect(strandedDocs('/// Doc.\n// ---- section\nvoid f() {}\n', 'b'), <String>['b:1']);
    expect(strandedDocs('/// Doc.\n// ignore: unused_field\nconst int x = 1;\n/// Doc.\nclass B {}\n', 'c'), isEmpty);
  });

  test('…AND WHAT SITS PAST THE DIRECTIVE, a block comment, a closing bracket, a doc under the annotations, and a doc trailing code — the shapes a one-line look missed (finder, DOC-1 LOW M, N and O)', () {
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
    // A doc on a closing bracket documents nothing; and a doc under the annotations takes the
    // declaration's documentation from the one above them (analyzer 13: `_findComment`).
    expect(strandedDocs('class A {\n  int a = 1;\n  /// Left behind.\n}\n', 'r9'), <String>['r9:3']);
    expect(strandedDocs("/// Above.\n@Deprecated('x')\n/// Below.\nvoid f() {}\n", 'r10'), <String>['r10:1']);
    expect(strandedDocs("/// Above.\n@Deprecated('x')\n/** Below. */\nvoid f() {}\n", 'r11'), <String>['r11:1']);
    // Every closing bracket: a parameter list's, and a list literal's.
    expect(strandedDocs('void f(\n  int a,\n  /// Left behind.\n) {}\n', 'r12'), <String>['r12:3']);
    expect(strandedDocs('const List<int> l = <int>[\n  1,\n  /// Left behind.\n];\n', 'r13'), <String>['r13:3']);
    expect(strandedDocs("/// Doc.\n@Deprecated('x')\n\nvoid f() {}\n", 'ann'), isEmpty);
    // ...and the analyzer looks for that doc across blank lines and plain comments too.
    expect(strandedDocs("/// Above.\n@Deprecated('x')\n\n/// Below.\nvoid f() {}\n", 'r14'), <String>['r14:1']);
    expect(strandedDocs("/// Above.\n@Deprecated('x')\n// a note\n/** Below. */\nvoid f() {}\n", 'r15'), <String>['r15:1']);
    expect(strandedDocs("/// Doc.\n@Deprecated('x')\n\n// a note\nvoid f() {}\n", 'ann2'), isEmpty);
    expect(strandedDocs("/// Above.\n@Deprecated('x')\n/* c */\n/// Below.\nvoid f() {}\n", 'r16'), <String>['r16:1']);
    // Without an annotation there is no doc of their own to look for: across a directive, two docs
    // are one documentation.
    expect(strandedDocs('/// a\n// ignore: unused_element\n/// b\nvoid f() {}\n', 'ok2'), isEmpty);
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
