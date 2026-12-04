// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE SCANNER BEHIND `every_number_box_reads_arabic_digits_test.dart`: it finds every text-input call in a Dart source and says whether the
// call is a NUMBER BOX and whether it reads Arabic digits. Plain text, no analyzer: the calls it has to read are written the same few ways.
//
// A CALL is `TextField(`, `TextFormField(`, `CupertinoTextField(` or one of the app's own wrappers around them ([kInputCalls]), matched by
// its parentheses from the constructor name, with strings and comments skipped, so `')'` in a hint or a commented-out box does not move the match.
//
// A call is a NUMBER BOX when its text, with a variable it names resolved (`inputFormatters: _priceFormatters`, `keyboardType: keys`), has
//   * a number or phone keyboard (`TextInputType.number`, `.phone`, `numberWithOptions`), or
//   * `FilteringTextInputFormatter.digitsOnly`, or
//   * a `FilteringTextInputFormatter.allow(RegExp(...0-9...))`, or
//   * a hint that shows an example number of six digits or more (`hint: 'مثال: 1100012345'`: a licence number is typed in a box with no number keyboard).
//
// It READS ARABIC DIGITS when its formatters name a converter, and the converter comes BEFORE the first ASCII-only filter (`digitsOnly`, a 0-9 `allow`),
// because those match ASCII only and delete an Arabic digit before a converter behind them ever sees it.

/// The widgets whose call is a text input: Flutter's own, and the app's wrappers around them. A new wrapper is added HERE, and its CALLS are then judged
/// (the wrapper's own inner `TextField` has `keyboardType: keyType`, a name and not a number keyboard, so only the calls tell).
const Set<String> kInputCalls = <String>{'TextField', 'TextFormField', 'CupertinoTextField', 'CustomField', 'AuthField'};

/// A source with its comments blanked to spaces (offsets and line numbers kept) and a mask of the characters inside a string literal.
class Lexed {
  Lexed(this.text, this.inString);

  final String text;
  final List<bool> inString;

  int lineAt(int offset) => '\n'.allMatches(text.substring(0, offset)).length + 1;
}

class _Mode {
  _Mode.code({this.interpolation = false})
      : quote = '',
        triple = false,
        raw = false;
  _Mode.string(this.quote, {required this.triple, required this.raw}) : interpolation = false;

  final bool interpolation;
  final String quote;
  final bool triple;
  final bool raw;
  int depth = 0;

  bool get isString => quote.isNotEmpty;
}

bool _identChar(String c) => RegExp(r'[A-Za-z0-9_$]').hasMatch(c);

/// [raw] lexed: `//` and `/* */` comments become spaces; string literals (raw, triple, with `${...}`) are masked.
Lexed lex(String raw) {
  final List<int> out = raw.codeUnits.toList();
  final List<bool> mask = List<bool>.filled(raw.length, false);
  final List<_Mode> stack = <_Mode>[_Mode.code()];
  final int n = raw.length;
  int i = 0;
  while (i < n) {
    final _Mode m = stack.last;
    final String c = raw[i];
    if (m.isString) {
      mask[i] = true;
      if (!m.raw && c == r'\') {
        if (i + 1 < n) mask[i + 1] = true;
        i += 2;
        continue;
      }
      if (!m.raw && c == r'$' && i + 1 < n && raw[i + 1] == '{') {
        mask[i + 1] = true;
        stack.add(_Mode.code(interpolation: true));
        i += 2;
        continue;
      }
      if (c == m.quote) {
        if (!m.triple) {
          stack.removeLast();
        } else if (i + 2 < n && raw[i + 1] == m.quote && raw[i + 2] == m.quote) {
          mask[i + 1] = true;
          mask[i + 2] = true;
          stack.removeLast();
          i += 3;
          continue;
        }
      }
      i++;
      continue;
    }
    if (c == '/' && i + 1 < n && raw[i + 1] == '/') {
      while (i < n && raw[i] != '\n') {
        out[i] = 0x20;
        i++;
      }
      continue;
    }
    if (c == '/' && i + 1 < n && raw[i + 1] == '*') {
      int depth = 1;
      out[i] = 0x20;
      out[i + 1] = 0x20;
      i += 2;
      while (i < n && depth > 0) {
        if (raw[i] == '/' && i + 1 < n && raw[i + 1] == '*') {
          depth++;
          out[i] = 0x20;
          out[i + 1] = 0x20;
          i += 2;
          continue;
        }
        if (raw[i] == '*' && i + 1 < n && raw[i + 1] == '/') {
          depth--;
          out[i] = 0x20;
          out[i + 1] = 0x20;
          i += 2;
          continue;
        }
        if (raw[i] != '\n') out[i] = 0x20;
        i++;
      }
      continue;
    }
    if (m.interpolation) {
      if (c == '{') m.depth++;
      if (c == '}') {
        if (m.depth == 0) {
          mask[i] = true;
          stack.removeLast();
          i++;
          continue;
        }
        m.depth--;
      }
    }
    if (c == '"' || c == "'") {
      final bool isRaw = i > 0 && raw[i - 1] == 'r' && !(i > 1 && _identChar(raw[i - 2]));
      final bool triple = i + 2 < n && raw[i + 1] == c && raw[i + 2] == c;
      stack.add(_Mode.string(c, triple: triple, raw: isRaw));
      mask[i] = true;
      if (triple) {
        mask[i + 1] = true;
        mask[i + 2] = true;
        i += 3;
      } else {
        i++;
      }
      continue;
    }
    i++;
  }
  return Lexed(String.fromCharCodes(out), mask);
}

/// The index of the bracket that closes the one at [open], skipping strings; -1 if there is none.
int closeOf(Lexed l, int open) {
  int depth = 0;
  for (int i = open; i < l.text.length; i++) {
    if (l.inString[i]) continue;
    final String c = l.text[i];
    if (c == '(' || c == '[' || c == '{') {
      depth++;
    } else if (c == ')' || c == ']' || c == '}') {
      depth--;
      if (depth == 0) return i;
    }
  }
  return -1;
}

/// The arguments between [open] `(` and its [close], split at the commas that are not inside a bracket or a string.
List<String> topLevelParts(Lexed l, int open, int close) {
  final List<String> parts = <String>[];
  int depth = 0;
  int from = open + 1;
  for (int i = open + 1; i < close; i++) {
    if (l.inString[i]) continue;
    final String c = l.text[i];
    if (c == '(' || c == '[' || c == '{') {
      depth++;
    } else if (c == ')' || c == ']' || c == '}') {
      depth--;
    } else if (c == ',' && depth == 0) {
      parts.add(l.text.substring(from, i));
      from = i + 1;
    }
  }
  parts.add(l.text.substring(from, close));
  return parts;
}

/// What [name] is set to in [l]: `name = <expr>;` and `get name => <expr>;`, every one found, each up to its `;`.
List<String> declarationsOf(Lexed l, String name) {
  final List<String> found = <String>[];
  for (final RegExpMatch m in RegExp('(?<![\\w.\$])${RegExp.escape(name)}\\s*(?:=>|=(?![=>]))').allMatches(l.text)) {
    if (l.inString[m.start]) continue;
    int depth = 0;
    int end = l.text.length;
    for (int i = m.end; i < l.text.length; i++) {
      if (l.inString[i]) continue;
      final String c = l.text[i];
      if (c == '(' || c == '[' || c == '{') {
        depth++;
      } else if (c == ')' || c == ']' || c == '}') {
        depth--;
        if (depth < 0) {
          end = i;
          break;
        }
      } else if (c == ';' && depth == 0) {
        end = i;
        break;
      }
    }
    found.add(l.text.substring(m.end, end));
  }
  return found;
}

final RegExp _numberKeyboard = RegExp(r'TextInputType\s*\.\s*(?:number|phone)\b|numberWithOptions');
final RegExp _digitsOnly = RegExp(r'FilteringTextInputFormatter\s*\.\s*digitsOnly');
final RegExp _allowAscii = RegExp(r'''FilteringTextInputFormatter\s*\.\s*allow\s*\(\s*RegExp\s*\(\s*r?['"][^'"]*0-9''');
final RegExp _hintNumber = RegExp(r'''\bhint(?:Text)?\s*:\s*['"][^'"\n]*[0-9]{6,}''');

/// One text-input call.
class InputCall {
  InputCall({
    required this.file,
    required this.line,
    required this.constructor,
    required this.keyboard,
    required this.formatters,
    required this.args,
  });

  /// Path under `lib/`.
  final String file;
  final int line;
  final String constructor;

  /// The `keyboardType:` / `keyType:` value, with a variable it names resolved.
  final String keyboard;

  /// The `inputFormatters:` value, with a variable it names resolved. Empty when the call has none.
  final String formatters;

  /// The whole argument text.
  final String args;

  bool get isNumberBox =>
      _numberKeyboard.hasMatch(keyboard) ||
      _digitsOnly.hasMatch(formatters) ||
      _allowAscii.hasMatch(formatters) ||
      _digitsOnly.hasMatch(args) ||
      _allowAscii.hasMatch(args) ||
      _numberKeyboard.hasMatch(args) ||
      _hintNumber.hasMatch(args);

  /// Why this call does not read Arabic digits, or null when it does. [converters] are the class names that turn them into 0-9.
  String? gap(Set<String> converters) {
    final RegExp named = RegExp('\\b(?:${converters.map(RegExp.escape).join('|')})\\b');
    final RegExpMatch? converter = named.firstMatch(formatters);
    if (converter == null) {
      return '$file:$line  $constructor is a number box and names no converter. Put `const LatinDigitsFormatter()` FIRST in its '
          '`inputFormatters`, before `FilteringTextInputFormatter.digitsOnly` (a box that takes a fraction: `LatinDigitsFormatter(decimal: true)`). '
          'Without it an Arabic-numeral keyboard types digits the box deletes or keeps as Arabic.';
    }
    int firstAscii = -1;
    for (final RegExp r in <RegExp>[_digitsOnly, _allowAscii]) {
      final RegExpMatch? hit = r.firstMatch(formatters);
      if (hit != null && (firstAscii < 0 || hit.start < firstAscii)) firstAscii = hit.start;
    }
    if (firstAscii >= 0 && converter.start > firstAscii) {
      return '$file:$line  $constructor puts ${converter.group(0)} AFTER an ASCII-only filter (`digitsOnly` / a 0-9 `allow`). Those match 0-9 only and delete '
          'an Arabic digit before the converter sees it: move the converter FIRST.';
    }
    return null;
  }
}

/// Every input call in [source] (the text of the lib file [file]); [lib] is every lib file by path, for a `kName` constant that lives in another file.
List<InputCall> inputCallsIn(String file, String source, {Map<String, String> lib = const <String, String>{}}) {
  final Lexed l = lex(source);
  final List<InputCall> calls = <InputCall>[];
  final RegExp start = RegExp('(?<![\\w.\$])(${kInputCalls.join('|')})\\s*\\(');
  for (final RegExpMatch m in start.allMatches(l.text)) {
    if (l.inString[m.start]) continue;
    final int open = m.end - 1;
    final int close = closeOf(l, open);
    if (close < 0) continue;
    final String args = l.text.substring(open + 1, close);
    // A constructor's own declaration (`const AuthField({... this.keyboardType ...})`) is not a call.
    if (RegExp(r'\bthis\s*\.\s*\w+').hasMatch(args)) continue;
    final List<String> parts = topLevelParts(l, open, close);
    String valueOf(List<String> names) {
      for (final String part in parts) {
        final RegExpMatch? kv = RegExp(r'^\s*(\w+)\s*:\s*([\s\S]*?)\s*$').firstMatch(part);
        if (kv != null && names.contains(kv.group(1))) return _resolve(kv.group(2)!, l, lib);
      }
      return '';
    }

    calls.add(InputCall(
      file: file,
      line: l.lineAt(m.start),
      constructor: m.group(1)!,
      keyboard: valueOf(<String>['keyboardType', 'keyType']),
      formatters: valueOf(<String>['inputFormatters']),
      args: args,
    ));
  }
  return calls;
}

/// [expr], and when it is one bare name (`_priceFormatters`, `keys`, `widget.formatters`), what that name is set to in the same file, or, for a `kName`
/// constant, in any lib file.
String _resolve(String expr, Lexed l, Map<String, String> lib) {
  final RegExpMatch? id = RegExp(r'^(?:this\.|widget\.)?([A-Za-z_]\w*)$').firstMatch(expr.trim());
  if (id == null) return expr;
  final String name = id.group(1)!;
  List<String> decls = declarationsOf(l, name);
  if (decls.isEmpty && RegExp(r'^k[A-Z]').hasMatch(name)) {
    for (final String other in lib.values) {
      if (!other.contains(name)) continue;
      decls = declarationsOf(lex(other), name);
      if (decls.isNotEmpty) break;
    }
  }
  return '$expr ${decls.join(' ')}';
}
