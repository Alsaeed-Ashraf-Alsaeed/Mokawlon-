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

/// The lines of [source] where a `///` block ends on a blank line or a plain comment.
List<String> strandedDocs(String source, String path) {
  final List<String> lines = source.split('\n');
  final List<String> found = <String>[];
  for (int i = 0; i < lines.length - 1; i++) {
    if (!lines[i].trim().startsWith('///')) continue;
    final String next = lines[i + 1].trim();
    final bool plainComment =
        next.startsWith('//') && !next.startsWith('///') && !RegExp(r'^//\s*ignore(_for_file)?:').hasMatch(next);
    if (next.isEmpty || plainComment) found.add('$path:${i + 1}');
  }
  return found;
}

void main() {
  test('THE DETECTOR sees a stranded block and passes an attached one — an ignore directive between them included (the control)', () {
    expect(strandedDocs('/// Orphan.\n\n/// Real.\nclass A {}\n', 'a'), <String>['a:1']);
    expect(strandedDocs('/// Doc.\n// ---- section\nvoid f() {}\n', 'b'), <String>['b:1']);
    expect(strandedDocs('/// Doc.\n// ignore: unused_field\nconst int x = 1;\n/// Doc.\nclass B {}\n', 'c'), isEmpty);
  });

  test('EVERY `///` BLOCK in lib/ and test/ ends on its own declaration', () {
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
