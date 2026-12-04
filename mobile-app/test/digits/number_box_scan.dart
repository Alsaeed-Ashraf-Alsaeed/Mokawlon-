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
//   * an ASCII-ONLY FILTER ([asciiFilters]): `FilteringTextInputFormatter.digitsOnly`, an `allow(RegExp(...))` whose pattern lets 0-9 or `\d` through, a
//     `deny(RegExp(...))` whose pattern removes everything but digits (`[^0-9]`, `\D`), or the unnamed constructor in either mode, or
//   * a hint that shows an example number of six digits or more (`hint: 'مثال: 1100012345'`: a licence number is typed in a box with no number keyboard).
//
// It READS ARABIC DIGITS when its formatters name a converter, and in EVERY list of formatters that holds an ASCII-only filter (each branch of a ternary,
// each `if`) an unconditional converter comes BEFORE the first such filter, because those match ASCII only and delete an Arabic digit before a converter
// behind them ever sees it. A converter in one branch does not cover another branch.
//
// A FRACTION BOX (a `numberWithOptions` keyboard that is not `decimal: false`, or a filter that lets «.» through) must also name a converter that reads
// «٫» as the point (`kFractionConverters`; `LatinDigitsFormatter` only with `decimal: true`).
//
// A WRAPPER the scan does not know is a hole: a class outside [kInputCalls] whose inner text input takes its `keyboardType` / `inputFormatters` from the
// class's own constructor fields, with no converter of its own, hides every caller from the scan ([InputCall.wrapperGap]).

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

/// A fraction keyboard: `numberWithOptions(decimal: true)` and any `decimal:` that is not the literal `false` (`decimal: places > 0`, `decimal: !whole`).
final RegExp _fractionKeyboard = RegExp(r'numberWithOptions\s*\([^)]*\bdecimal\s*:\s*(?!false\b)\S');

final RegExp _hintNumber = RegExp(r'''\bhint(?:Text)?\s*:\s*['"][^'"\n]*[0-9]{6,}''');

final RegExp _digitsOnlyRe = RegExp(r'FilteringTextInputFormatter\s*\.\s*digitsOnly\b');
final RegExp _namedFilter = RegExp(r'''FilteringTextInputFormatter\s*\.\s*(allow|deny)\s*\(\s*RegExp\s*\(\s*r?(['"])(.*?)\2''');
final RegExp _ctorFilter = RegExp(r'''FilteringTextInputFormatter\s*\(\s*RegExp\s*\(\s*r?(['"])(.*?)\1\s*\)\s*,\s*allow\s*:\s*(true|false)''');

/// The pattern lets an ASCII digit through: `[0-9]`, `[0-9.]`, `\d`, `^\d*$`. (Dart's `\d` is ASCII only.)
bool _allowsDigits(String pattern) => pattern.contains('0-9') || pattern.contains(r'\d');

/// The pattern is the COMPLEMENT of the digits, so a `deny` of it keeps ASCII digits and deletes the rest: `[^0-9]`, `[^\d.]`, `\D`.
bool _deniesNonDigits(String pattern) => pattern.contains(r'\D') || RegExp(r'\[\^[^\]]*(?:0-9|\\d)').hasMatch(pattern);

/// The pattern names a point: `[0-9.]`, `\.`, `[^\d.]`.
bool _namesPoint(String pattern) => RegExp(r'\\\.|\[[^\]]*\.').hasMatch(pattern);

/// One ASCII-only filter found in a text.
class AsciiFilter {
  AsciiFilter(this.start, this.fraction);

  final int start;

  /// It lets «.» through, so the box it sits in takes a fraction.
  final bool fraction;
}

/// Every ASCII-only filter in [text], in order: `FilteringTextInputFormatter.digitsOnly`; `.allow(RegExp(...))` with a pattern that lets 0-9 or `\d`
/// through; `.deny(RegExp(...))` with a pattern that removes all but the digits (`[^0-9]`, `\D`); and the unnamed constructor with `allow: true` / `false`
/// read the same way. Each matches ASCII digits only, so it deletes an Arabic digit before a converter behind it sees it. A filter whose regex is held in a
/// variable (`allow(_digits)`) is not read: the scanner has no value for it.
List<AsciiFilter> asciiFilters(String text) {
  final List<AsciiFilter> found = <AsciiFilter>[];
  for (final RegExpMatch m in _digitsOnlyRe.allMatches(text)) {
    found.add(AsciiFilter(m.start, false));
  }
  for (final RegExpMatch m in _namedFilter.allMatches(text)) {
    final String pattern = m.group(3)!;
    if (m.group(1) == 'allow' ? _allowsDigits(pattern) : _deniesNonDigits(pattern)) found.add(AsciiFilter(m.start, _namesPoint(pattern)));
  }
  for (final RegExpMatch m in _ctorFilter.allMatches(text)) {
    final String pattern = m.group(2)!;
    if (m.group(3) == 'true' ? _allowsDigits(pattern) : _deniesNonDigits(pattern)) found.add(AsciiFilter(m.start, _namesPoint(pattern)));
  }
  found.sort((AsciiFilter a, AsciiFilter b) => a.start.compareTo(b.start));
  return found;
}

/// A list element that only sometimes applies: `if (c) x`, `for (...) x`, unless it is an `if ... else ...` whose two sides both name a converter.
bool _conditional(String element, RegExp named) {
  if (!RegExp(r'^\s*(?:if|for)\s*\(').hasMatch(element)) return false;
  final int els = element.indexOf(RegExp(r'\belse\b'));
  if (els < 0) return true;
  return !(named.hasMatch(element.substring(0, els)) && named.hasMatch(element.substring(els)));
}

/// The text of every OUTERMOST list literal in [text] (the branches of `c ? [a] : [b]` are two), and the rest of [text] with those lists blanked.
({List<String> lists, String rest}) _listsIn(String text) {
  final Lexed l = lex(text);
  final List<String> lists = <String>[];
  final List<int> chars = l.text.codeUnits.toList();
  int i = 0;
  while (i < l.text.length) {
    if (!l.inString[i] && l.text[i] == '[') {
      final int close = closeOf(l, i);
      if (close < 0) break;
      lists.add(l.text.substring(i, close + 1));
      for (int k = i; k <= close; k++) {
        chars[k] = 0x20;
      }
      i = close + 1;
      continue;
    }
    i++;
  }
  return (lists: lists, rest: String.fromCharCodes(chars));
}

/// Whether [formatters] names, as a call, a converter that reads «٫» as the point: a [fraction] key with a null value does always; one with a pattern does
/// when its call's arguments match it (`LatinDigitsFormatter(decimal: true)`, not `LatinDigitsFormatter()`).
bool _readsPoint(String formatters, Map<String, String?> fraction) {
  if (fraction.isEmpty) return false;
  final Lexed l = lex(formatters);
  for (final RegExpMatch m in RegExp('\\b(${fraction.keys.map(RegExp.escape).join('|')})\\b').allMatches(l.text)) {
    if (l.inString[m.start]) continue;
    final String? need = fraction[m.group(1)];
    if (need == null) return true;
    int at = m.end;
    while (at < l.text.length && l.text[at].trim().isEmpty) {
      at++;
    }
    if (at >= l.text.length || l.text[at] != '(') continue;
    final int close = closeOf(l, at);
    if (close > 0 && RegExp(need).hasMatch(l.text.substring(at + 1, close))) return true;
  }
  return false;
}

/// One text-input call.
class InputCall {
  InputCall({
    required this.file,
    required this.line,
    required this.constructor,
    required this.keyboard,
    required this.formatters,
    required this.args,
    this.wrapperClass,
    this.forwardedFields = const <String>[],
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

  /// The class this call sits in when its `keyboardType` / `inputFormatters` come from that class's own constructor fields (a widget that wraps a text
  /// input), and the fields. Null when they do not. Judged by [wrapperGap].
  final String? wrapperClass;
  final List<String> forwardedFields;

  bool get isNumberBox =>
      _numberKeyboard.hasMatch(keyboard) ||
      asciiFilters(formatters).isNotEmpty ||
      asciiFilters(args).isNotEmpty ||
      _numberKeyboard.hasMatch(args) ||
      _hintNumber.hasMatch(args);

  /// A box that takes a fraction: a `numberWithOptions` keyboard that is not `decimal: false`, or an ASCII-only filter that lets «.» through.
  bool get isFraction =>
      _fractionKeyboard.hasMatch(keyboard) ||
      _fractionKeyboard.hasMatch(args) ||
      asciiFilters(formatters).any((AsciiFilter f) => f.fraction) ||
      asciiFilters(args).any((AsciiFilter f) => f.fraction);

  /// Why this call does not read Arabic digits, or null when it does. [converters] are the class names that turn them into 0-9; [fraction] are the ones
  /// of those that also read «٫» as the point, each with what its call must say to (null: always), and a fraction box must name one.
  String? gap(Set<String> converters, {required Map<String, String?> fraction}) {
    final RegExp named = RegExp('\\b(?:${converters.map(RegExp.escape).join('|')})\\b');
    final RegExpMatch? converter = named.firstMatch(formatters);
    if (converter == null) {
      return '$file:$line  $constructor is a number box and names no converter. Put `const LatinDigitsFormatter()` FIRST in its '
          '`inputFormatters`, before `FilteringTextInputFormatter.digitsOnly` (a box that takes a fraction: `LatinDigitsFormatter(decimal: true)`). '
          'Without it an Arabic-numeral keyboard types digits the box deletes or keeps as Arabic.';
    }
    final ({List<String> lists, String rest}) split = _listsIn(formatters);
    for (final String segment in <String>[...split.lists, split.rest]) {
      final String? why = _listGap(segment, named);
      if (why != null) return '$file:$line  $constructor $why';
    }
    if (isFraction && !_readsPoint(formatters, fraction)) {
      return '$file:$line  $constructor is a box that takes a fraction and names no converter that reads «٫» as the point. '
          'Use `const LatinDigitsFormatter(decimal: true)` (a bare `LatinDigitsFormatter()` leaves the Arabic decimal mark in the box) or another converter that does.';
    }
    return null;
  }

  /// What is wrong with one list of formatters (one branch), or null.
  static String? _listGap(String list, RegExp named) {
    final bool isList = list.trimLeft().startsWith('[');
    final List<String> elements;
    if (isList) {
      final Lexed l = lex(list);
      elements = topLevelParts(l, list.indexOf('['), closeOf(l, list.indexOf('[')));
    } else {
      elements = <String>[list];
    }
    int firstAscii = -1;
    for (int i = 0; i < elements.length && firstAscii < 0; i++) {
      if (asciiFilters(elements[i]).isNotEmpty) firstAscii = i;
    }
    if (firstAscii < 0) return null;
    for (int i = 0; i <= firstAscii; i++) {
      final RegExpMatch? c = named.firstMatch(elements[i]);
      if (c == null) continue;
      if (i == firstAscii && c.start > asciiFilters(elements[i]).first.start) continue;
      if (_conditional(elements[i], named)) continue;
      return null;
    }
    final RegExpMatch? later = named.firstMatch(list);
    if (later != null && !_conditionalOnly(elements, named)) {
      return 'puts ${later.group(0)} AFTER an ASCII-only filter (`digitsOnly` / a 0-9 or `\\d` `allow` / a `deny` of the non-digits). Those match ASCII only and '
          'delete an Arabic digit before the converter sees it: move the converter FIRST.';
    }
    return 'has a list of formatters (a branch of a ternary or an `if`) with an ASCII-only filter and no unconditional converter before it. '
        'Each branch needs its own: a converter in another branch does not cover this one.';
  }

  static bool _conditionalOnly(List<String> elements, RegExp named) => elements.where(named.hasMatch).every((String e) => _conditional(e, named));

  /// Why this call hides its callers from the scan, or null: it sits in a class outside [kInputCalls] and takes its keyboard or its formatters from that
  /// class's constructor fields while naming no converter itself, so whatever a caller passes (a number keyboard and `digitsOnly` alone) is never read.
  String? wrapperGap(Set<String> converters) {
    final String? owner = wrapperClass;
    if (owner == null) return null;
    final RegExp named = RegExp('\\b(?:${converters.map(RegExp.escape).join('|')})\\b');
    if (named.hasMatch(formatters)) return null;
    return '$file:$line  `$owner` hands its constructor field${forwardedFields.length > 1 ? 's' : ''} ${forwardedFields.map((String f) => '`$f`').join(', ')} to a '
        '$constructor and is not in kInputCalls (test/digits/number_box_scan.dart): a caller can give it a number keyboard and `digitsOnly` alone and no scan '
        'reads that caller. Add `$owner` to kInputCalls so its calls are judged (or put a converter first inside it).';
  }
}

class _ClassSpan {
  _ClassSpan(this.name, this.open, this.close, this.stateOf);

  final String name;
  final int open;
  final int close;

  /// `class _FooState extends State<Foo>`: `Foo`, whose fields the state reads as `widget.x`.
  final String? stateOf;
}

List<_ClassSpan> _classSpans(Lexed l) {
  final List<_ClassSpan> spans = <_ClassSpan>[];
  for (final RegExpMatch m in RegExp(r'(?<![\w$])class\s+(\w+)[^{;]*\{').allMatches(l.text)) {
    if (l.inString[m.start]) continue;
    final int open = m.end - 1;
    final int close = closeOf(l, open);
    if (close < 0) continue;
    spans.add(_ClassSpan(m.group(1)!, open, close, RegExp(r'extends\s+State\s*<\s*(\w+)').firstMatch(m.group(0)!)?.group(1)));
  }
  return spans;
}

/// Every input call in [source] (the text of the lib file [file]); [lib] is every lib file by path, for a `kName` constant that lives in another file.
List<InputCall> inputCallsIn(String file, String source, {Map<String, String> lib = const <String, String>{}}) {
  final Lexed l = lex(source);
  final List<InputCall> calls = <InputCall>[];
  final List<_ClassSpan> spans = _classSpans(l);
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
    String rawOf(List<String> names) {
      for (final String part in parts) {
        final RegExpMatch? kv = RegExp(r'^\s*(\w+)\s*:\s*([\s\S]*?)\s*$').firstMatch(part);
        if (kv != null && names.contains(kv.group(1))) return kv.group(2)!;
      }
      return '';
    }

    final String rawKeyboard = rawOf(<String>['keyboardType', 'keyType']);
    final String rawFormatters = rawOf(<String>['inputFormatters']);
    final ({String? owner, List<String> fields}) forwarded = _forwardedFields(l, spans, m.start, <String>[rawKeyboard, rawFormatters]);
    calls.add(InputCall(
      file: file,
      line: l.lineAt(m.start),
      constructor: m.group(1)!,
      keyboard: rawKeyboard.isEmpty ? '' : _resolve(rawKeyboard, l, lib),
      formatters: rawFormatters.isEmpty ? '' : _resolve(rawFormatters, l, lib),
      args: args,
      wrapperClass: forwarded.owner,
      forwardedFields: forwarded.fields,
    ));
  }
  return calls;
}

/// Whether [offset] in [code] is inside the parentheses of a call (`f(...)`, `T<x>(...)`), as opposed to a grouping parenthesis (`(a ?? b)`).
bool _insideCall(String code, int offset) {
  final List<bool> stack = <bool>[];
  for (int i = 0; i < offset; i++) {
    final String c = code[i];
    if (c == '(') {
      int j = i - 1;
      while (j >= 0 && code[j].trim().isEmpty) {
        j--;
      }
      stack.add(j >= 0 && (RegExp(r'[\w$>]').hasMatch(code[j])));
    } else if (c == ')' && stack.isNotEmpty) {
      stack.removeLast();
    }
  }
  return stack.any((bool isCall) => isCall);
}

/// The class a call at [offset] sits in, when that class is not one of [kInputCalls] and one of the [exprs] (the call's keyboard and formatters values)
/// names one of its constructor fields (`this.x` in its constructor), as `x` or `widget.x`; and those fields. A State's fields are its widget's.
({String? owner, List<String> fields}) _forwardedFields(Lexed l, List<_ClassSpan> spans, int offset, List<String> exprs) {
  _ClassSpan? inner;
  for (final _ClassSpan s in spans) {
    if (s.open < offset && offset < s.close && (inner == null || s.open > inner.open)) inner = s;
  }
  if (inner == null) return (owner: null, fields: const <String>[]);
  _ClassSpan? widgetClass = inner;
  if (inner.stateOf != null) {
    widgetClass = null;
    for (final _ClassSpan s in spans) {
      if (s.name == inner.stateOf) widgetClass = s;
    }
  }
  if (widgetClass == null || kInputCalls.contains(widgetClass.name) || kInputCalls.contains(inner.name)) return (owner: null, fields: const <String>[]);
  final Set<String> fields = <String>{
    for (final RegExpMatch f in RegExp(r'\bthis\s*\.\s*([A-Za-z_]\w*)').allMatches(l.text.substring(widgetClass.open, widgetClass.close))) f.group(1)!,
  };
  final Set<String> used = <String>{};
  for (final String expr in exprs) {
    final Lexed e = lex(expr);
    final String code = String.fromCharCodes(<int>[for (int i = 0; i < e.text.length; i++) e.inString[i] ? 0x20 : e.text.codeUnitAt(i)]);
    for (final RegExpMatch id in RegExp(r'(?<![\w$.])(?:(?:widget|this)\s*\.\s*)?([A-Za-z_]\w*)\b').allMatches(code)) {
      // Only a field that IS the value (or a branch of it: `f ?? x`, `...?f`) hands the box its keyboard or formatters. A field inside a call
      // (`LengthLimitingTextInputFormatter(maxChars)`, `numberWithOptions(decimal: places > 0)`) is an argument: the call itself is what the scan reads.
      if (fields.contains(id.group(1)) && !_insideCall(code, id.start)) used.add(id.group(1)!);
    }
  }
  if (used.isEmpty) return (owner: null, fields: const <String>[]);
  return (owner: widgetClass.name, fields: used.toList()..sort());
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
