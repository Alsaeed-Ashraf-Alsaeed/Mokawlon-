// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The code a source scan reads, line by line (offrw A2 follow-up, the price pins' scanner; re-check R2). Shared by the two price pins
// (offer_amounts_drawn_as_stored_test.dart and budget_drawn_as_stored_test.dart): each holds its own grid of shapes run through its own scan.
//
// A line-by-line test for «the import ends here» did not know block comments: `show formatRiyals /* see https://… */;` read the `//` of the
// URL as a line comment, lost its `;`, and the scan skipped the next line as part of the import; an import that ended in `/* why */` did the
// same; and code after an import's `;` on its own line was never read. This reads the whole text once, as Dart does: a comment is no code
// wherever it is, and a string is never a comment.

/// The code of each line of [text], in the same order and number as `text.split('\n')`:
/// - comments are taken out, each replaced by one space: `//` to the end of its line, and `/* … */` across lines and nested, as Dart nests them;
/// - strings are kept as written (a `//` or `/*` inside a string is no comment; raw `r'…'` and triple-quoted strings across lines included),
///   and the code inside an interpolation `${…}` is code (its own strings and braces followed);
/// - an `import` / `export` statement (one whose line's first code is the word) is taken out up to its `;`, its `show` lists across lines
///   included, and any code after that `;` on the same line is kept.
List<String> dartCodeLines(String text) {
  final StringBuffer out = StringBuffer();
  // What the lexer is inside: the root code, a string, or the code of an interpolation inside a string.
  final List<_Mode> stack = <_Mode>[_Mode.code()];
  int comment = 0; // the depth of `/* … */` comments open
  bool directive = false; // inside an import / export statement, before its `;`
  bool lineStart = true; // nothing but blanks yet on this line
  int i = 0;
  void emit(String s) {
    if (!directive) out.write(s);
  }

  while (i < text.length) {
    final String c = text[i];
    final String next = i + 1 < text.length ? text[i + 1] : '';
    if (c == '\n') {
      out.write('\n');
      // A one-line string cannot cross a line: close it (the scan stays on the code, whatever the file's error).
      while (stack.last.isString && !stack.last.triple) {
        stack.removeLast();
      }
      lineStart = true;
      i++;
      continue;
    }
    if (comment > 0) {
      if (c == '/' && next == '*') {
        comment++;
        i += 2;
      } else if (c == '*' && next == '/') {
        comment--;
        i += 2;
        if (comment == 0) emit(' ');
      } else {
        i++;
      }
      continue;
    }
    final _Mode mode = stack.last;
    if (mode.isString) {
      lineStart = false;
      if (!mode.raw && c == r'\' && next.isNotEmpty && next != '\n') {
        emit(c + next);
        i += 2;
      } else if (!mode.raw && c == r'$' && next == '{') {
        emit(r'${');
        stack.add(_Mode.code());
        i += 2;
      } else if (c == mode.quote && (!mode.triple || text.startsWith(mode.quote * 3, i))) {
        final int n = mode.triple ? 3 : 1;
        emit(text.substring(i, i + n));
        stack.removeLast();
        i += n;
      } else {
        emit(c);
        i++;
      }
      continue;
    }
    // Code.
    if (c == '/' && next == '/') {
      final int end = text.indexOf('\n', i);
      emit(' ');
      i = end < 0 ? text.length : end;
      continue;
    }
    if (c == '/' && next == '*') {
      comment = 1;
      i += 2;
      continue;
    }
    if (lineStart && c.trim().isEmpty) {
      emit(c);
      i++;
      continue;
    }
    if (lineStart && stack.length == 1 && RegExp(r'(import|export)\b').matchAsPrefix(text, i) != null) {
      directive = true;
    }
    lineStart = false;
    if (c == "'" || c == '"') {
      final bool triple = text.startsWith(c * 3, i);
      final bool raw = i > 0 && text[i - 1] == 'r' && (i < 2 || !RegExp(r'[A-Za-z0-9_$]').hasMatch(text[i - 2]));
      final int n = triple ? 3 : 1;
      emit(text.substring(i, i + n));
      stack.add(_Mode.string(c, triple: triple, raw: raw));
      i += n;
      continue;
    }
    if (stack.length > 1) {
      // The code of an interpolation: its braces are counted, and its last `}` goes back to the string.
      if (c == '{') {
        mode.braces++;
      } else if (c == '}') {
        if (mode.braces == 0) {
          emit(c);
          stack.removeLast();
          i++;
          continue;
        }
        mode.braces--;
      }
    }
    if (directive && c == ';' && stack.length == 1) {
      directive = false;
      i++;
      continue;
    }
    emit(c);
    i++;
  }
  return out.toString().split('\n');
}

class _Mode {
  _Mode.code()
      : isString = false,
        quote = '',
        triple = false,
        raw = false;
  _Mode.string(this.quote, {required this.triple, required this.raw}) : isString = true;

  final bool isString;
  final String quote;
  final bool triple;
  final bool raw;

  /// In the code of an interpolation: the `{` opened inside it and not yet closed.
  int braces = 0;
}

/// One cell of the scanner grid: a Dart text, and the 1-based lines a rounding-label scan must name in it.
typedef ScanShape = ({String name, String text, List<int> named});

/// The shapes a rounding-label scan must read right, generated rather than planted one at a time (`docs/LESSONS.md`, 2026-10-04: a check that
/// exempts a line stops looking at it). {import, export} × each way a statement can end × {a call, a tear-off} × {on the line after the
/// statement, on its own line after the `;`}, and the code-only shapes beside them. Every expectation is written from the rule, never read from
/// the scan: the planted label is named on the line it was planted on; the statement's own `show formatRiyals`, and every comment, are not.
List<ScanShape> scannerGrid() {
  const String head = 'final String a = priceLabelOf(q.price);';
  const String tail = 'final String z = priceLabelOf(q.price); // formatRiyals(q.price) is what this said once';
  // A statement's lines; `{P}` is where a plant on the statement's own line goes (right after its `;`).
  const List<(String, List<String>)> statements = <(String, List<String>)>[
    ('no comment', <String>["K 'p.dart' show formatRiyals;{P}"]),
    ('a // comment after the ;', <String>["K 'p.dart' show formatRiyals;{P} // formatAmount(x) is why"]),
    ('a /* */ before the ; (a URL in it)', <String>["K 'p.dart' show formatRiyals /* see https://example.invalid/x formatAmount(x) */;{P}"]),
    ('a /* */ after the ;', <String>["K 'p.dart' show formatRiyals;{P} /* why: formatAmount(x) */"]),
    ('/* and */ on different lines, before the ;', <String>["K 'p.dart' show formatRiyals /* a note", '    formatAmount(x), still the note */;{P}']),
    ('/* and */ on different lines, after the ;', <String>["K 'p.dart' show formatRiyals;{P} /* a note", '    formatAmount(x), still the note */']),
    ('a ; inside a /* */ before the real ;', <String>["K 'p.dart' /* ; */", '    show formatRiyals;{P}']),
    ('a // inside the quoted path', <String>["K 'https://example.invalid/p.dart' show formatRiyals;{P}"]),
    ('a /* inside the quoted path', <String>["K 'p/*.dart' show formatRiyals;{P}"]),
    ('a ; inside the quoted path', <String>["K 'p;.dart' show formatRiyals;{P}"]),
    ('a show list across lines, a // in it', <String>["K 'p.dart'", '    show formatAmount, // formatRiyals(x): the next line continues', '        formatRiyals;{P}']),
  ];
  const List<(String, String)> plants = <(String, String)>[
    ('a call', 'final String b = formatRiyals(q.price);'),
    ('a tear-off', 'final String Function(num) c = formatAmount;'),
  ];
  final List<ScanShape> grid = <ScanShape>[];
  for (final String keyword in <String>['import', 'export']) {
    for (final (String, List<String>) s in statements) {
      for (final (String, String) p in plants) {
        for (final bool sameLine in <bool>[false, true]) {
          final List<String> lines = <String>[head];
          for (int k = 0; k < s.$2.length; k++) {
            final bool last = s.$2[k].contains('{P}');
            lines.add(s.$2[k].replaceFirst('K', keyword).replaceFirst('{P}', last && sameLine ? ' ${p.$2}' : ''));
          }
          // The plant's line: the statement's line holding the `;` (its own line), or a line of its own after the statement's last line.
          final int at = sameLine ? 2 + s.$2.indexWhere((String l) => l.contains('{P}')) : lines.length + 1;
          if (!sameLine) lines.add(p.$2);
          lines.add(tail);
          grid.add((
            name: '$keyword, ${s.$1}, ${p.$1} ${sameLine ? 'after the ; on its line' : 'on the next line'}',
            text: lines.join('\n'),
            named: <int>[at],
          ));
        }
      }
    }
  }
  // Code with no statement: a comment holds no code wherever it is, and a string is never a comment.
  const String call = 'final String b = formatRiyals(q.price);';
  grid.addAll(<ScanShape>[
    (name: 'a /* */ holding a label, then code', text: '/* formatRiyals(x) */ $head', named: <int>[]),
    (name: 'code, then a /* */', text: '$call /* why */', named: <int>[1]),
    (name: 'a /* */ across lines holding a label, a nested one inside, then code after it', text: '/* a note\n   formatRiyals(x) /* nested */ formatAmount(y)\n   */ $head\n$call', named: <int>[4]),
    (name: 'an escaped quote before a // in a string', text: "final String s = 'it\\'s // no comment'; $call", named: <int>[1]),
    (name: 'a string inside an interpolation, holding a //', text: "final String s = '\${f('https://example.invalid')}'; $call", named: <int>[1]),
    (name: 'a triple-quoted string holding a quote and a //', text: "final String s = '''a ' // b'''; $call", named: <int>[1]),
    (name: 'a triple-quoted string across lines holding a /*', text: "final String s = '''a /* b\nc''';\n$call", named: <int>[3]),
    (name: 'a line whose first word only begins with «import» (no statement: its label before any ;)', text: 'importsTotal = formatRiyals(q.price);', named: <int>[1]),
    (name: 'a line whose first word only begins with «export» (no statement: its label before any ;)', text: 'exportedTotal = formatAmount(q.price);', named: <int>[1]),
  ]);
  return grid;
}
