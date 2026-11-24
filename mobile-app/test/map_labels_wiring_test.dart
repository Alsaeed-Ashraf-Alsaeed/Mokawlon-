// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Every live Mapbox map in the app asks to be repainted when it settles (MapLabelsWokenWhenIdle: without it a map's street names wait
// 14 s to over a minute for a frame the SDK draws for another reason, pathwalk 24 Nov 2026). A platform view cannot be built in a widget
// test, so what is held is the source, with its comments and the insides of its strings blanked (a call that is commented out, or named
// in a string, is not a call):
//
//  * the files under lib that build a `MapWidget(` are exactly the ones listed here, so a third map fails this test until it is wired;
//  * in each, the number of `MapWidget(` calls equals the number of `onMapIdleListener:` handlers that call `labelsIdle()`, and every
//    call holds exactly one of them. A call is `MapWidget(`, `const MapWidget(`, `MapWidget.new(`, and any of them through the file's
//    own prefix for the Mapbox import (`import 'package:mapbox_maps_flutter/mapbox_maps_flutter.dart' as mb;` -> `mb.MapWidget(`).
//    A handler is read from its `onMapIdleListener:` to the next comma outside any bracket, so the order of a MapWidget's other
//    arguments does not matter, and it calls `labelsIdle()` only as a whole word (`_unlabelsIdle()` is another function);
//  * the State mixes the helper in and says which map it is.
//
// The reading itself is held on small sources first (the shapes a careless edit takes), so that a real file going red means the file.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

/// Every file under `lib` that builds a `MapWidget`. Add a file here only with its mixin and its idle listener.
const Set<String> _maps = <String>{
  'lib/ui/pages/properties_map_page.dart',
  'lib/ui/widgets/properties/pin_map.dart',
};

// ---------------------------------------------------------------------------------------------------------------- reading Dart

bool _isWord(String c) => RegExp(r'\w').hasMatch(c);

/// The index just past the string literal whose opening quote is at [at] in [source].
int _stringEnd(String source, int at) {
  final String q = source[at];
  final bool raw = at > 0 && source[at - 1] == 'r' && (at < 2 || !_isWord(source[at - 2]));
  final bool triple = source.startsWith(q * 3, at);
  int i = at + (triple ? 3 : 1);
  while (i < source.length) {
    final String c = source[i];
    if (!raw && c == r'\') {
      i += 2;
    } else if (!raw && c == r'$' && i + 1 < source.length && source[i + 1] == '{') {
      i = _braceEnd(source, i + 2);
    } else if (triple ? source.startsWith(q * 3, i) : c == q) {
      return i + (triple ? 3 : 1);
    } else {
      i++;
    }
  }
  return source.length;
}

/// The index just past the `}` that closes an interpolation whose content starts at [from].
int _braceEnd(String source, int from) {
  int depth = 1;
  int i = from;
  while (i < source.length) {
    final String c = source[i];
    if (c == "'" || c == '"') {
      i = _stringEnd(source, i);
      continue;
    }
    if (c == '{') depth++;
    if (c == '}' && --depth == 0) return i + 1;
    i++;
  }
  return source.length;
}

/// [source] with every comment (`//`, and `/* */`, which nests) and the inside of every string literal replaced by spaces, newlines
/// kept: what is left is code, the same length, at the same offsets.
String _code(String source) {
  final List<String> out = source.split('');
  void blank(int from, int to) {
    for (int k = from; k < to && k < out.length; k++) {
      if (out[k] != '\n') out[k] = ' ';
    }
  }

  int i = 0;
  while (i < source.length) {
    final String c = source[i];
    if (source.startsWith('//', i)) {
      int end = i;
      while (end < source.length && source[end] != '\n') {
        end++;
      }
      blank(i, end);
      i = end;
    } else if (source.startsWith('/*', i)) {
      int depth = 1;
      int end = i + 2;
      while (end < source.length && depth > 0) {
        if (source.startsWith('/*', end)) {
          depth++;
          end += 2;
        } else if (source.startsWith('*/', end)) {
          depth--;
          end += 2;
        } else {
          end++;
        }
      }
      blank(i, end);
      i = end;
    } else if (c == "'" || c == '"') {
      final int end = _stringEnd(source, i);
      final bool triple = source.startsWith(c * 3, i);
      blank(i + (triple ? 3 : 1), end - (triple ? 3 : 1));
      i = end;
    } else {
      i++;
    }
  }
  return out.join();
}

const String _open = '([{';
const String _close = ')]}';

/// The index of the bracket that closes the one opened just before [from] (code, strings already blanked).
int _closing(String code, int from) {
  int depth = 1;
  for (int i = from; i < code.length; i++) {
    if (_open.contains(code[i])) depth++;
    if (_close.contains(code[i]) && --depth == 0) return i;
  }
  return code.length;
}

/// The text of an argument that starts at [from]: up to the next comma outside any bracket, or the bracket that ends the arguments.
String _argument(String code, int from) {
  int depth = 0;
  for (int i = from; i < code.length; i++) {
    final String c = code[i];
    if (_open.contains(c)) depth++;
    if (_close.contains(c)) {
      if (depth == 0) return code.substring(from, i);
      depth--;
    }
    if (c == ',' && depth == 0) return code.substring(from, i);
  }
  return code.substring(from);
}

/// The prefixes the file gives the Mapbox package (`import '...mapbox_maps_flutter.dart' as mb;`). Read from the source itself: the
/// path is a string, and strings are blanked in code.
List<String> _prefixes(String source) => <String>[
      for (final RegExpMatch m in RegExp(
        r'''^import\s+['"]package:mapbox_maps_flutter/mapbox_maps_flutter\.dart['"]\s+as\s+(\w+)''',
        multiLine: true,
      ).allMatches(source))
        m.group(1)!,
    ];

/// A call that builds the widget, wherever on its line it stands: `MapWidget(`, `MapWidget.new(`, either one through a prefix of the
/// Mapbox import, and either one after `const`. Not `x.MapWidget(` on something that is not that prefix, not `MyMapWidget(`.
RegExp _builds(String source) {
  final List<String> prefixes = _prefixes(source);
  final String through = prefixes.isEmpty ? '' : '(?:(?:${prefixes.join('|')})\\.)?';
  return RegExp('(?<![\\w\$.])${through}MapWidget(?:\\.new)?\\(');
}

const String _listener = 'onMapIdleListener:';

/// `labelsIdle()` as a whole word: `_unlabelsIdle()` and `x.labelsIdle()` are other functions.
final RegExp _callsLabelsIdle = RegExp(r'(?<![\w$.])labelsIdle\(\)');

class _Reading {
  _Reading(this.calls, this.wiredListeners, this.callsHoldingOne);

  /// `MapWidget(` calls in the file.
  final int calls;

  /// `onMapIdleListener:` handlers, anywhere in the file, that call `labelsIdle()`.
  final int wiredListeners;

  /// MapWidget calls whose own argument list (to its closing paren) holds exactly one handler that calls `labelsIdle()`.
  final int callsHoldingOne;

  bool get wired => calls == wiredListeners && calls == callsHoldingOne;
}

_Reading _read(String source) {
  final String code = _code(source);
  bool calls(String handler) => _callsLabelsIdle.hasMatch(handler);
  int wiredAnywhere = 0;
  for (int at = code.indexOf(_listener); at >= 0; at = code.indexOf(_listener, at + 1)) {
    if (calls(_argument(code, at + _listener.length))) wiredAnywhere++;
  }
  int count = 0, holding = 0;
  for (final RegExpMatch m in _builds(source).allMatches(code)) {
    count++;
    final String call = code.substring(m.end, _closing(code, m.end));
    int mine = 0;
    for (int at = call.indexOf(_listener); at >= 0; at = call.indexOf(_listener, at + 1)) {
      if (calls(_argument(call, at + _listener.length))) mine++;
    }
    if (mine == 1) holding++;
  }
  return _Reading(count, wiredAnywhere, holding);
}

Iterable<String> _filesBuildingAMap() sync* {
  for (final FileSystemEntity e in Directory('lib').listSync(recursive: true)) {
    if (e is! File || !e.path.endsWith('.dart')) continue;
    final String source = e.readAsStringSync();
    if (_builds(source).hasMatch(_code(source))) yield e.path;
  }
}

// -------------------------------------------------------------------------------------------------------------------- the tests

void main() {
  group('the reading of a source', () {
    test('comments and the inside of strings are blanked, offsets kept', () {
      const String s = "a // MapWidget(\nb /* MapWidget( /* nested */ MapWidget( */ c 'MapWidget(' \"x // y\" d r'\\' e '''MapWidget(\n''' f";
      final String code = _code(s);
      expect(code.length, s.length);
      expect(code.contains('MapWidget'), isFalse);
      expect(code.contains('nested'), isFalse);
      expect(code.startsWith('a '), isTrue);
      expect(code.contains(' c '), isTrue);
      expect(code.contains(' d '), isTrue);
      expect(code.contains(' e '), isTrue);
      expect(code.trimRight().endsWith(' f'), isTrue, reason: 'code after a raw string, a triple string and a nested block comment is still code');
    });

    test('an interpolation with its own quotes does not end the string early', () {
      final String code = _code("x = '\${a ? 'b' : \"c\"} // not a comment'; MapWidget(");
      expect(_builds('').hasMatch(code), isTrue);
    });

    test('a MapWidget whose handler calls labelsIdle() is wired, whatever else it holds and in whatever order', () {
      expect(_read('Widget w() => MapWidget(onMapIdleListener: (MapIdleEventData _) => labelsIdle(), viewport: v);').wired, isTrue);
      expect(_read('Widget w() => MapWidget(viewport: v, onMapIdleListener: (MapIdleEventData _) => labelsIdle());').wired, isTrue);
      expect(
        _read('Widget w() => MapWidget(\n  viewport: v,\n  onMapIdleListener: (MapIdleEventData _) {\n    unawaited(labelsIdle());\n    other(a, b);\n  },\n  onTapListener: t,\n);').wired,
        isTrue,
        reason: 'commas inside the handler\'s braces and calls do not end it',
      );
    });

    test('a handler that does not call labelsIdle(), or only mentions it in a comment or a string, is not wired', () {
      expect(_read('w() => MapWidget(onMapIdleListener: (MapIdleEventData _) {});').wired, isFalse);
      expect(_read('w() => MapWidget(onMapIdleListener: (MapIdleEventData _) {\n // labelsIdle();\n});').wired, isFalse);
      expect(_read('w() => MapWidget(onMapIdleListener: (MapIdleEventData _) {} /* labelsIdle() */, viewport: v);').wired, isFalse);
      expect(_read("w() => MapWidget(onMapIdleListener: (MapIdleEventData _) { say('labelsIdle()'); });").wired, isFalse);
      expect(_read('w() => MapWidget(viewport: v);').wired, isFalse, reason: 'no listener at all');
    });

    test('a second MapWidget with no listener makes the file unwired, however the first one is', () {
      const String first = 'MapWidget(onMapIdleListener: (MapIdleEventData _) => labelsIdle())';
      expect(_read('a() => $first; b() => MapWidget(styleUri: u);').wired, isFalse);
      expect(_read('a() => $first; b() => $first;').wired, isTrue);
    });

    test('a listener that is wired outside any MapWidget does not stand in for a MapWidget that is not', () {
      expect(_read('w() => MapWidget(viewport: v); x() => Other(onMapIdleListener: (MapIdleEventData _) => labelsIdle());').wired, isFalse);
    });

    test('a handler that names another function ending in labelsIdle, or calls it on something else, is not wired', () {
      expect(_read('w() => MapWidget(onMapIdleListener: (MapIdleEventData _) => _unlabelsIdle());').wired, isFalse);
      expect(_read('w() => MapWidget(onMapIdleListener: (MapIdleEventData _) => other.labelsIdle());').wired, isFalse);
      expect(_read(r'w() => MapWidget(onMapIdleListener: (MapIdleEventData _) => $labelsIdle());').wired, isFalse);
      expect(_read('w() => MapWidget(onMapIdleListener: (MapIdleEventData _) => labelsIdle());').wired, isTrue);
    });

    test("a MapWidget built through the Mapbox import's prefix, with const, or with .new, is a call", () {
      const String import = "import 'package:mapbox_maps_flutter/mapbox_maps_flutter.dart' as mb;\n";
      expect(_read('${import}w() => mb.MapWidget(styleUri: u);').calls, 1);
      expect(_read('${import}w() => const mb.MapWidget();').calls, 1);
      expect(_read('${import}w() => mb.MapWidget.new(styleUri: u);').calls, 1);
      expect(_read('w() => MapWidget.new(styleUri: u);').calls, 1);
      expect(_read('w() => const MapWidget();').calls, 1);
      expect(_read('${import}w() => MapWidget(styleUri: u);').calls, 1, reason: 'the bare name still builds it when it is also imported without the prefix');
    });

    test('a second map built through the prefix, with no listener, makes the file unwired', () {
      const String import = "import 'package:mapbox_maps_flutter/mapbox_maps_flutter.dart' as mb;\n";
      const String first = 'MapWidget(onMapIdleListener: (MapIdleEventData _) => labelsIdle())';
      expect(_read('${import}a() => $first; b() => mb.MapWidget(styleUri: u);').wired, isFalse);
      expect(_read('${import}a() => $first; b() => const mb.MapWidget(styleUri: u);').wired, isFalse);
      expect(_read('a() => $first; b() => MapWidget.new(styleUri: u);').wired, isFalse);
      expect(_read('${import}a() => mb.MapWidget(onMapIdleListener: (MapIdleEventData _) => labelsIdle());').wired, isTrue);
    });

    test('another prefix is not the Mapbox one: x.MapWidget( on it is not a call, a commented-out import gives no prefix', () {
      expect(_read("import 'package:other/other.dart' as mb;\nw() => mb.MapWidget();").calls, 0);
      expect(_read("// import 'package:mapbox_maps_flutter/mapbox_maps_flutter.dart' as mb;\nw() => mb.MapWidget();").calls, 0);
    });

    test('a class named MapWidget, or a call on something else, is not a call', () {
      expect(_read('class MapWidget extends StatefulWidget { const MapWidget(); }').calls, 1, reason: 'a constructor declaration looks like a call');
      expect(_read('x.MapWidget(); MyMapWidget();').calls, 0);
    });
  });

  group('the app', () {
    test('the files that build a MapWidget are exactly the ones wired for their street names', () {
      expect(_filesBuildingAMap().toSet(), _maps);
    });

    for (final String path in _maps) {
      group(path, () {
        final String source = File(path).readAsStringSync();

        test('its State mixes in MapLabelsWokenWhenIdle and says which map it is', () {
          final String code = _code(source);
          expect(RegExp(r'with\s+[^{]*MapLabelsWokenWhenIdle<').hasMatch(code), isTrue);
          expect(code, contains('MapboxMap? get labelsMap => _map;'));
        });

        test('every MapWidget in it has an onMapIdleListener that calls labelsIdle(), and there is no other', () {
          final _Reading r = _read(source);
          expect(r.calls, greaterThan(0));
          expect(r.wiredListeners, r.calls, reason: 'handlers calling labelsIdle() against MapWidget( calls');
          expect(r.callsHoldingOne, r.calls, reason: 'each MapWidget( call holds exactly one such handler');
        });
      });
    }
  });
}
