import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/json_parsing.dart';

/// Every `fromJson` in the data layer funnels through these helpers, so a
/// regression here blanks or crashes a whole page rather than one field.
///
/// The cases below are the ones production documents actually contain: this
/// database has no schema, fields go missing, and numeric-looking values are
/// stored sometimes as `String`, sometimes `int`, sometimes `double`. Several
/// are recorded fixes — a stored `NaN` in `commulativeRating` once poisoned an
/// `orderBy`, and `e['rate'] as double` threw on every whole-number rating that
/// round-tripped through Firestore as an int.
void main() {
  group('asString', () {
    test('passes a string through unchanged', () {
      expect(asString('مقاول عام'), 'مقاول عام');
      expect(asString(''), '');
    });

    test('stringifies numbers, covering the numeric-but-stored-as-text fields',
        () {
      // hourlyRate / stars / price are declared String but arrive as either.
      expect(asString(120), '120');
      expect(asString(4.5), '4.5');
    });

    test('stringifies bools', () {
      expect(asString(true), 'true');
      expect(asString(false), 'false');
    });

    test('falls back for null and for types it cannot render', () {
      expect(asString(null), '');
      expect(asString(null, fallback: 'مقاول'), 'مقاول');
      expect(asString(<String>['a']), '');
      expect(asString(<String, String>{}), '');
    });

    test('falls back rather than emitting "NaN" or "Infinity" as text', () {
      // 'NaN' rendered into a price label is worse than an empty one.
      expect(asString(double.nan), '');
      expect(asString(double.infinity), '');
      expect(asString(double.negativeInfinity, fallback: '-'), '-');
    });
  });

  group('asNonEmptyString', () {
    test('falls back when the field is absent', () {
      expect(asNonEmptyString(null, fallback: 'الرياض'), 'الرياض');
    });

    test('falls back when the field is present but empty', () {
      // The distinction that matters: a document with location:'' must still
      // render a city, not a blank chip.
      expect(asNonEmptyString('', fallback: 'الرياض'), 'الرياض');
    });

    test('keeps a real value', () {
      expect(asNonEmptyString('جدة', fallback: 'الرياض'), 'جدة');
    });
  });

  group('asNum', () {
    test('reads numbers of either type', () {
      expect(asNum(7), 7);
      expect(asNum(7.5), 7.5);
    });

    test('parses numeric strings, trimming whitespace', () {
      expect(asNum('42'), 42);
      expect(asNum('  42.5  '), 42.5);
    });

    test('treats non-finite values as corrupt', () {
      expect(asNum(double.nan), 0);
      expect(asNum(double.infinity), 0);
      expect(asNum(double.nan, fallback: -1), -1);
    });

    test('rejects unparseable strings and nulls', () {
      expect(asNum('مقاول'), 0);
      expect(asNum(''), 0);
      expect(asNum(null), 0);
      expect(asNum(null, fallback: 3), 3);
    });

    test('encodes bools as 1 and 0', () {
      expect(asNum(true), 1);
      expect(asNum(false), 0);
    });

    test('does not let a string spell its way to infinity', () {
      // num.tryParse('Infinity') succeeds; storing that would poison an
      // orderBy the same way a raw NaN did.
      expect(asNum('Infinity'), 0);
      expect(asNum('NaN'), 0);
    });
  });

  group('asDouble', () {
    test('widens an int, which is how Firestore stores a whole rating', () {
      // Firestore collapses 4.0 to an int, so `as double` threw here.
      expect(asDouble(4), 4.0);
      expect(asDouble(4), isA<double>());
    });

    test('falls back for corrupt values', () {
      expect(asDouble(double.nan), 0.0);
      expect(asDouble('nope', fallback: 2.5), 2.5);
    });
  });

  group('asNullableNum', () {
    test('keeps null as null, because null means "not rated yet"', () {
      // Load-bearing: the UI reads null as "no rating" and force-unwraps
      // otherwise. Collapsing it to 0 would show every new contractor as
      // rated zero stars.
      expect(asNullableNum(null), isNull);
    });

    test('treats an empty string as absent', () {
      expect(asNullableNum(''), isNull);
      expect(asNullableNum('   '), isNull);
    });

    test('replaces a corrupt value without turning it into null', () {
      // A stored NaN is "present but broken", which is not the same as absent.
      expect(asNullableNum(double.nan), 0);
      expect(asNullableNum(double.infinity, corruptFallback: 1), 1);
    });

    test('keeps a real rating', () {
      expect(asNullableNum(4.5), 4.5);
      expect(asNullableNum('3'), 3);
    });
  });

  group('asBool', () {
    test('reads real bools', () {
      expect(asBool(true), isTrue);
      expect(asBool(false), isFalse);
    });

    test('reads the 0/1 encoding legacy documents use', () {
      expect(asBool(1), isTrue);
      expect(asBool(0), isFalse);
    });

    test('reads the string encoding, case and space insensitive', () {
      expect(asBool('true'), isTrue);
      expect(asBool('  TRUE '), isTrue);
      expect(asBool('false'), isFalse);
    });

    test('honours the fallback for absent and unrecognised values', () {
      expect(asBool(null), isFalse);
      // isOpen defaults true: every request written before the flag shipped
      // has no field at all and must keep reading as open.
      expect(asBool(null, fallback: true), isTrue);
      expect(asBool('نعم', fallback: true), isTrue);
    });
  });

  group('asList', () {
    test('copies a list', () {
      final List<dynamic> source = <dynamic>['a', 'b'];
      expect(asList(source), <dynamic>['a', 'b']);
    });

    test('returns a growable list, because the UI mutates these in place', () {
      // services / assessments / projects are appended to after deserialization.
      final List<dynamic> result = asList(const <dynamic>['a']);
      expect(() => result.add('b'), returnsNormally);
    });

    test('does not alias the source list', () {
      final List<dynamic> source = <dynamic>['a'];
      asList(source).add('b');
      expect(source, <dynamic>['a']);
    });

    test('materialises a lazy Iterable', () {
      expect(asList(<int>[1, 2, 3].map((int e) => e * 2)), <dynamic>[2, 4, 6]);
    });

    test('gives an empty list for null and for non-list values', () {
      expect(asList(null), isEmpty);
      expect(asList('مقاول'), isEmpty);
      expect(asList(42), isEmpty);
    });
  });
}
