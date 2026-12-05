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
//
// A FORWARDING FUNCTION is the same hole written as a method or a function: its inner text input takes its `keyboardType` / `inputFormatters` from the
// function's own PARAMETERS (`_box(c, kb: TextInputType.number, f: [digitsOnly])` -> `TextField(keyboardType: kb, inputFormatters: f)`), with no converter of its
// own. It is listed in [kForwardingCalls]; its CALLS are then judged as input calls, reading the arguments for the parameters it forwards (named or positional,
// or the parameter's default). One that is not listed fails ([InputCall.forwarderGap]), naming it and saying how to list it.

/// The widgets whose call is a text input: Flutter's own, and the app's wrappers around them. A new wrapper is added HERE, and its CALLS are then judged
/// (the wrapper's own inner `TextField` has `keyboardType: keyType`, a name and not a number keyboard, so only the calls tell).
const Set<String> kInputCalls = <String>{'TextField', 'TextFormField', 'CupertinoTextField', 'CustomField', 'AuthField'};

/// The FUNCTIONS and METHODS (not classes: those go in [kInputCalls]) whose inner text input takes its keyboard or its formatters from a parameter and names no
/// converter of its own, each with the lane that owns it. Keyed `path/under/lib.dart::name`; a private name (`_box`) is read at the calls in its own file, a
/// public one at the calls in every file. A function listed here has its CALLS judged like a `TextField(`: the arguments it passes for the parameters it
/// forwards are the call's keyboard and formatters. A function that puts a converter first inside itself needs no line (`complaints_page.dart` `_field` does
/// that with its `digitsOnly` and `fold` flags). A line whose function no longer forwards anything fails the guard: delete it.
const Map<String, String> kForwardingCalls = <String, String>{
  // offers polish lane (offrw): the quote form's message and detail boxes take their formatters from the caller.
  'ui/widgets/quotes/quote_form.dart::_textField': 'offers polish lane (offrw): the quote form text box takes its formatters from the caller',
  // offers polish lane (offrw): the offer-details sheet's boxes take their formatters from the caller.
  'ui/widgets/quotes/offer_details_sheet.dart::_field': 'offers polish lane (offrw): the offer details sheet text box takes its formatters from the caller',
};

/// The names a scan looks for as input calls: the widgets in [kInputCalls] and the listed functions in [forwarders] (default [kForwardingCalls]).
Set<String> inputCallNames({Iterable<String>? forwarders}) => <String>{
      ...kInputCalls,
      for (final String key in forwarders ?? kForwardingCalls.keys)
        if (key.contains('::')) key.substring(key.indexOf('::') + 2),
    };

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
    this.forwardingFunction,
    this.forwardedParams = const <String>[],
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

  /// The function or method this call sits in when its `keyboardType` / `inputFormatters` come from that function's own parameters and the function is not
  /// in [kForwardingCalls], and the parameters. Null when they do not, or when it is listed. Judged by [forwarderGap].
  final String? forwardingFunction;
  final List<String> forwardedParams;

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

  /// Why this call hides its callers from the scan, or null: it sits in a function or method outside [kForwardingCalls] and takes its keyboard or its
  /// formatters from that function's parameters while naming no converter itself, so whatever a caller passes (a number keyboard and `digitsOnly` alone) is
  /// never read. The same hole as [wrapperGap], written as a method (`_box(c, kb: TextInputType.number, f: [digitsOnly])`).
  String? forwarderGap(Set<String> converters) {
    final String? owner = forwardingFunction;
    if (owner == null) return null;
    final RegExp named = RegExp('\\b(?:${converters.map(RegExp.escape).join('|')})\\b');
    if (named.hasMatch(formatters)) return null;
    return '$file:$line  the function `$owner` hands its parameter${forwardedParams.length > 1 ? 's' : ''} ${forwardedParams.map((String f) => '`$f`').join(', ')} to a '
        '$constructor and is not in kForwardingCalls (test/digits/number_box_scan.dart): a caller can give it a number keyboard and `digitsOnly` alone and no scan '
        'reads that caller. List it: add `\'$file::$owner\': \'<the lane that owns it>\'` to kForwardingCalls so its calls are judged (or put a converter first inside it).';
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

/// A parameter of a function or method: where a caller puts the argument for it.
class _Param {
  _Param(this.name, {required this.index, this.defaultValue});

  final String name;

  /// Its position among the positional parameters, or -1 for a named one.
  final int index;
  final String? defaultValue;

  bool get named => index < 0;
}

/// A function or method written in [source], with the span of its body.
class _Fn {
  _Fn(this.source, this.name, this.params, this.bodyStart, this.bodyEnd);

  final Lexed source;
  final String name;
  final List<_Param> params;
  final int bodyStart;
  final int bodyEnd;

  bool contains(int offset) => bodyStart <= offset && offset < bodyEnd;
}

/// The parameters a function hands to a text input as its keyboard and as its formatters.
class _Roles {
  final List<_Param> keyboard = <_Param>[];
  final List<_Param> formatters = <_Param>[];
}

/// What the app's text-input widgets are given a keyboard and formatters by.
final _Roles _standardRoles = _Roles()
  ..keyboard.addAll(<_Param>[_Param('keyboardType', index: -1), _Param('keyType', index: -1)])
  ..formatters.add(_Param('inputFormatters', index: -1));

const Set<String> _notAFunction = <String>{
  'if', 'for', 'while', 'switch', 'catch', 'return', 'assert', 'super', 'this', 'await', 'yield', 'throw', 'new', 'const', 'else', 'case', 'when', //
};

/// The end of the expression that starts at [from] (an arrow body): its `;`, or the bracket that closes what holds it.
int _expressionEnd(Lexed l, int from) {
  int depth = 0;
  for (int i = from; i < l.text.length; i++) {
    if (l.inString[i]) continue;
    final String c = l.text[i];
    if (c == '(' || c == '[' || c == '{') {
      depth++;
    } else if (c == ')' || c == ']' || c == '}') {
      depth--;
      if (depth < 0) return i;
    } else if (c == ';' && depth == 0) {
      return i;
    }
  }
  return l.text.length;
}

/// Whether the call whose `)` is at [close] is a DECLARATION (`name(...) {`, `name(...) =>`, `name(...) async {`): a call is never followed by a body.
bool _isDeclaration(Lexed l, int close) {
  int at = close + 1;
  while (at < l.text.length && l.text[at].trim().isEmpty) {
    at++;
  }
  if (at >= l.text.length) return false;
  if (l.text[at] == '{' || l.text.startsWith('=>', at)) return true;
  return RegExp(r'(?:async|sync)\s*\*?\s*(?:\{|=>)').matchAsPrefix(l.text, at) != null;
}

/// The parameters written between [open] `(` and [close]: named ones inside `{}`, positional ones before it or inside `[]`, each with its default.
List<_Param> _params(Lexed l, int open, int close) {
  final List<_Param> out = <_Param>[];
  bool named = false;
  bool group = false;
  int positional = 0;
  int depth = 0;
  int from = open + 1;
  void flush(int to) {
    final String piece = l.text.substring(from, to).trim();
    if (piece.isEmpty) return;
    final int eq = RegExp(r'=(?![=>])').firstMatch(piece)?.start ?? -1;
    final String decl = eq < 0 ? piece : piece.substring(0, eq);
    final Iterable<RegExpMatch> names = RegExp(r'[A-Za-z_]\w*').allMatches(decl);
    if (names.isEmpty) return;
    out.add(_Param(names.last.group(0)!, index: named ? -1 : positional++, defaultValue: eq < 0 ? null : piece.substring(eq + 1).trim()));
  }

  for (int i = open + 1; i < close; i++) {
    if (l.inString[i]) continue;
    final String c = l.text[i];
    if (depth == 0 && (c == '{' || c == '[') && l.text.substring(from, i).trim().isEmpty) {
      named = c == '{';
      group = true;
      from = i + 1;
    } else if (depth == 0 && group && (c == '}' || c == ']')) {
      flush(i);
      group = false;
      named = false;
      from = i + 1;
    } else if (c == '(' || c == '[' || c == '{' || c == '<') {
      depth++;
    } else if (c == ')' || c == ']' || c == '}' || (c == '>' && !(i > 0 && l.text[i - 1] == '='))) {
      depth--;
    } else if (c == ',' && depth == 0) {
      flush(i);
      from = i + 1;
    }
  }
  flush(close);
  return out;
}

/// Every named function and method written in [l] (closures have no name and are not read), nested ones too.
List<_Fn> _functions(Lexed l) {
  final List<_Fn> found = <_Fn>[];
  for (final RegExpMatch m in RegExp(r'(?<![\w$.])([A-Za-z_]\w*)\s*(?:<[^<>(){};]*>)?\s*\(').allMatches(l.text)) {
    if (l.inString[m.start] || _notAFunction.contains(m.group(1))) continue;
    final int open = m.end - 1;
    final int close = closeOf(l, open);
    if (close < 0) continue;
    int at = close + 1;
    while (at < l.text.length && l.text[at].trim().isEmpty) {
      at++;
    }
    at = RegExp(r'(?:async|sync)\s*\*?\s*').matchAsPrefix(l.text, at)?.end ?? at;
    if (at >= l.text.length) continue;
    final int bodyStart;
    final int bodyEnd;
    if (l.text[at] == '{') {
      bodyStart = at;
      bodyEnd = closeOf(l, at);
      if (bodyEnd < 0) continue;
    } else if (l.text.startsWith('=>', at)) {
      bodyStart = at + 2;
      bodyEnd = _expressionEnd(l, bodyStart);
    } else {
      continue;
    }
    found.add(_Fn(l, m.group(1)!, _params(l, open, close), bodyStart, bodyEnd));
  }
  return found;
}

/// Whether the `?` at [i] in [code] is a conditional's, and not `??`, `?.`, `?..`, `...?`, `?[` or a nullable type.
bool _isTernary(String code, int i) {
  final String prev = i > 0 ? code[i - 1] : ' ';
  final String next = i + 1 < code.length ? code[i + 1] : ' ';
  return prev != '?' && prev != '.' && next != '?' && next != '.' && next != '[' && next != '>' && next != ',' && next != ')';
}

/// [code] with the CONDITION of every ternary blanked (`digitsOnly ? a : b` -> `            a : b`): what the condition names does not become the value.
String _withoutConditions(String code) {
  final List<int> out = code.codeUnits.toList();
  for (int i = 0; i < code.length; i++) {
    if (code[i] != '?' || !_isTernary(code, i)) continue;
    int depth = 0;
    int j = i - 1;
    for (; j >= 0; j--) {
      final String c = code[j];
      if (c == ')' || c == ']' || c == '}') {
        depth++;
      } else if (c == '(' || c == '[' || c == '{') {
        if (depth == 0) break;
        depth--;
      } else if (depth == 0 && (c == ',' || c == ';' || c == ':' || (c == '?' && _isTernary(code, j)))) {
        break;
      }
    }
    for (int k = j + 1; k < i; k++) {
      out[k] = 0x20;
    }
  }
  return String.fromCharCodes(out);
}

/// The names [expr] can EVALUATE to: not inside a string, not inside a call's arguments (`LengthLimitingTextInputFormatter(maxChars)`,
/// `numberWithOptions(decimal: places > 0)`: the call itself is what the scan reads) and not in a ternary's condition (`digitsOnly ? a : b`: the flag
/// picks the value, it is not the value). `member` is true for `widget.x` / `this.x`, a field and not a parameter.
List<({String name, bool member})> _valueNames(String expr) {
  final Lexed e = lex(expr);
  // A spread (`...base`, `...?extra`) is the list it spreads: its dots are blanked, or the name behind them reads as a member access.
  final String code = _withoutConditions(String.fromCharCodes(<int>[for (int i = 0; i < e.text.length; i++) e.inString[i] ? 0x20 : e.text.codeUnitAt(i)]))
      .replaceAll('...', '   ');
  return <({String name, bool member})>[
    for (final RegExpMatch id in RegExp(r'(?<![\w$.])((?:widget|this)\s*\.\s*)?([A-Za-z_]\w*)\b').allMatches(code))
      if (!_insideCall(code, id.start)) (name: id.group(2)!, member: id.group(1) != null),
  ];
}

/// The argument a call [parts] gives for [specs]: by name, by position, or the parameter's default when the call leaves it out. Several specs are joined.
String _argFor(List<String> parts, List<_Param> specs) {
  final List<String> positional = <String>[
    for (final String p in parts)
      if (!RegExp(r'^\s*\w+\s*:(?!:)').hasMatch(p)) p.trim(),
  ];
  final List<String> found = <String>[];
  for (final _Param p in specs) {
    String? value;
    if (p.named) {
      for (final String part in parts) {
        final RegExpMatch? kv = RegExp(r'^\s*(\w+)\s*:\s*([\s\S]*?)\s*$').firstMatch(part);
        if (kv != null && kv.group(1) == p.name) value = kv.group(2);
      }
    } else if (p.index < positional.length) {
      value = positional[p.index];
    }
    value ??= p.defaultValue;
    if (value != null && value.trim().isNotEmpty) found.add(value);
  }
  return found.join(' ');
}

/// For each listed function in [keys] (`path::name`) that a scan of [file] can see calls of (a private name only in its own file): which of its parameters it
/// hands to a text input as the keyboard and as the formatters. Read from the function's body: an inner call of a widget in [kInputCalls], or of another
/// listed function, repeated until nothing new is found (a function that only forwards to a forwarder is read too).
Map<String, _Roles> _listedRoles(String file, Lexed local, List<_Fn> localFns, Map<String, String> lib, Iterable<String> keys) {
  final Map<String, List<_Fn>> declared = <String, List<_Fn>>{};
  final Map<String, List<_Fn>> byFile = <String, List<_Fn>>{file: localFns};
  for (final String key in keys) {
    final int sep = key.indexOf('::');
    if (sep < 0) continue;
    final String declFile = key.substring(0, sep);
    final String name = key.substring(sep + 2);
    if (name.startsWith('_') && declFile != file) continue;
    if (!byFile.containsKey(declFile)) {
      final String? src = lib[declFile];
      if (src == null) continue;
      byFile[declFile] = _functions(lex(src));
    }
    declared.putIfAbsent(name, () => <_Fn>[]).addAll(byFile[declFile]!.where((_Fn f) => f.name == name));
  }
  final Map<String, _Roles> roles = <String, _Roles>{for (final String n in declared.keys) n: _Roles()};
  for (int pass = 0; pass <= declared.length; pass++) {
    bool changed = false;
    final RegExp callee = RegExp('(?<![\\w.\\\$])(${<String>[...kInputCalls, ...roles.keys].join('|')})\\s*\\(');
    for (final MapEntry<String, List<_Fn>> e in declared.entries) {
      for (final _Fn fn in e.value) {
        for (final RegExpMatch m in callee.allMatches(fn.source.text, fn.bodyStart)) {
          if (m.start >= fn.bodyEnd) break;
          if (fn.source.inString[m.start]) continue;
          final int open = m.end - 1;
          final int close = closeOf(fn.source, open);
          if (close < 0 || _isDeclaration(fn.source, close)) continue;
          final List<String> parts = topLevelParts(fn.source, open, close);
          final _Roles its = roles[m.group(1)] ?? _standardRoles;
          for (final (List<_Param> specs, List<_Param> into) in <(List<_Param>, List<_Param>)>[
            (its.keyboard, roles[e.key]!.keyboard),
            (its.formatters, roles[e.key]!.formatters),
          ]) {
            for (final ({String name, bool member}) n in _valueNames(_argFor(parts, specs))) {
              if (n.member) continue;
              for (final _Param p in fn.params) {
                if (p.name == n.name && !into.any((_Param q) => q.name == p.name)) {
                  into.add(p);
                  changed = true;
                }
              }
            }
          }
        }
      }
    }
    if (!changed) break;
  }
  return roles;
}

/// What the listed function [key] (`path/under/lib.dart::name`) hands to a text input, as the names of its parameters: empty when it hands none (a stale
/// line), null when its file declares no function of that name (a stale line too).
List<String>? forwardedBy(String key, Map<String, String> lib, {Iterable<String>? forwarders}) {
  final int sep = key.indexOf('::');
  final String? src = sep < 0 ? null : lib[key.substring(0, sep)];
  if (src == null) return null;
  final String name = key.substring(sep + 2);
  final Lexed l = lex(src);
  final List<_Fn> fns = _functions(l);
  if (!fns.any((_Fn f) => f.name == name)) return null;
  final _Roles? roles = _listedRoles(key.substring(0, sep), l, fns, lib, forwarders ?? kForwardingCalls.keys)[name];
  return roles == null ? const <String>[] : <String>{...roles.keyboard.map((_Param p) => p.name), ...roles.formatters.map((_Param p) => p.name)}.toList()..sort();
}

/// Every input call in [source] (the text of the lib file [file]); [lib] is every lib file by path, for a `kName` constant that lives in another file and
/// for the declaration of a listed function [forwarders] (default [kForwardingCalls]) that is called from another file.
List<InputCall> inputCallsIn(String file, String source, {Map<String, String> lib = const <String, String>{}, Iterable<String>? forwarders}) {
  final Lexed l = lex(source);
  final List<InputCall> calls = <InputCall>[];
  final List<_ClassSpan> spans = _classSpans(l);
  final List<_Fn> fns = _functions(l);
  final Set<String> listedKeys = (forwarders ?? kForwardingCalls.keys).toSet();
  final Map<String, _Roles> listed = _listedRoles(file, l, fns, lib, listedKeys);
  final RegExp start = RegExp('(?<![\\w.\\\$])(${<String>[...kInputCalls, ...listed.keys].join('|')})\\s*\\(');
  for (final RegExpMatch m in start.allMatches(l.text)) {
    if (l.inString[m.start]) continue;
    final int open = m.end - 1;
    final int close = closeOf(l, open);
    if (close < 0) continue;
    // A declaration (`Widget _box(...) =>`, `const AuthField({... this.keyboardType ...})`) is not a call.
    if (_isDeclaration(l, close)) continue;
    final String args = l.text.substring(open + 1, close);
    if (RegExp(r'\bthis\s*\.\s*\w+').hasMatch(args)) continue;
    final List<String> parts = topLevelParts(l, open, close);
    final _Roles roles = listed[m.group(1)] ?? _standardRoles;
    final String rawKeyboard = _argFor(parts, roles.keyboard);
    final String rawFormatters = _argFor(parts, roles.formatters);
    final ({String? owner, List<String> fields}) forwarded = _forwardedFields(l, spans, m.start, <String>[rawKeyboard, rawFormatters]);
    final ({String? owner, List<String> fields}) forwardedByFunction = _forwardedParams(file, fns, listedKeys, m.start, <String>[rawKeyboard, rawFormatters]);
    calls.add(InputCall(
      file: file,
      line: l.lineAt(m.start),
      constructor: m.group(1)!,
      keyboard: rawKeyboard.isEmpty ? '' : _resolve(rawKeyboard, l, lib),
      formatters: rawFormatters.isEmpty ? '' : _resolve(rawFormatters, l, lib),
      args: args,
      wrapperClass: forwarded.owner,
      forwardedFields: forwarded.fields,
      forwardingFunction: forwardedByFunction.owner,
      forwardedParams: forwardedByFunction.fields,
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
    // Only a field that IS the value (or a branch of it: `f ?? x`, `...?f`) hands the box its keyboard or formatters: `_valueNames` leaves out a field inside a
    // call (`LengthLimitingTextInputFormatter(maxChars)`, `numberWithOptions(decimal: places > 0)`) and a field that only picks a branch (`digitsOnly ? a : b`).
    for (final ({String name, bool member}) id in _valueNames(expr)) {
      if (fields.contains(id.name)) used.add(id.name);
    }
  }
  if (used.isEmpty) return (owner: null, fields: const <String>[]);
  return (owner: widgetClass.name, fields: used.toList()..sort());
}

/// The function or method a call at [offset] sits in (the innermost one that hands over a parameter), when it is not listed in [listed] (`path::name` keys) and
/// one of the [exprs] (the call's keyboard and formatters values) names one of ITS parameters; and those parameters. A field (`widget.x`) is not a parameter.
({String? owner, List<String> fields}) _forwardedParams(String file, List<_Fn> fns, Set<String> listed, int offset, List<String> exprs) {
  final List<_Fn> around = fns.where((_Fn f) => f.contains(offset)).toList()..sort((_Fn a, _Fn b) => b.bodyStart.compareTo(a.bodyStart));
  final List<({String name, bool member})> names = <({String name, bool member})>[for (final String e in exprs) ..._valueNames(e)];
  for (final _Fn fn in around) {
    final Set<String> used = <String>{
      for (final ({String name, bool member}) n in names)
        if (!n.member && fn.params.any((_Param p) => p.name == n.name)) n.name,
    };
    if (used.isEmpty) continue;
    if (listed.contains('$file::${fn.name}')) return (owner: null, fields: const <String>[]);
    return (owner: fn.name, fields: used.toList()..sort());
  }
  return (owner: null, fields: const <String>[]);
}

/// [expr], and what EVERY name in a value position of it is set to (`_valueNames`: a branch of a ternary or a `??`, an element or a spread of a list; not a
/// ternary's condition, not a call's argument) in the same file, or, for a `kName` constant, in any lib file. So `digits ? _numKeys : TextInputType.text` and
/// `inputFormatters: digits ? _digitsList : null` are read through `_numKeys` and `_digitsList`, not only a value that is one bare name (`keys`,
/// `_priceFormatters`, `widget.formatters`). A declaration is read the same way, so a constant held in a constant is followed (three levels).
String _resolve(String expr, Lexed l, Map<String, String> lib, {int depth = 3, Set<String>? seen}) {
  final Set<String> done = seen ?? <String>{};
  final StringBuffer out = StringBuffer(expr);
  for (final ({String name, bool member}) n in _valueNames(expr)) {
    if (!done.add(n.name)) continue;
    List<String> decls = declarationsOf(l, n.name);
    if (decls.isEmpty && RegExp(r'^k[A-Z]').hasMatch(n.name)) {
      for (final String other in lib.values) {
        if (!other.contains(n.name)) continue;
        decls = declarationsOf(lex(other), n.name);
        if (decls.isNotEmpty) break;
      }
    }
    for (final String decl in decls) {
      out.write(' ');
      out.write(depth > 0 ? _resolve(decl, l, lib, depth: depth - 1, seen: done) : decl);
    }
  }
  return out.toString();
}
