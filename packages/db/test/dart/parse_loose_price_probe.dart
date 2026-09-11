// منصة مقاولون — the Dart that `parse_loose_price` was ported FROM, run.
//
// `packages/db/README.md` carried this as debt: «the 0090 price test compares
// SQL against a reimplementation of the SQL». The test held a third
// implementation of `parseLoosePrice`, written in JavaScript by somebody
// reading the Dart, and asserted that the SQL agreed with it. Two ports of one
// function can be wrong the same way, and these were — the JS truncated
// `5.000.000` at the first dot where the Dart returns the whole number, and it
// carried a cap the Dart does not have. The SQL was right and the comparison
// could not have told anybody so.
//
// So this runs the real thing. It imports `json_parsing.dart` by path — that
// file has no imports of its own, no Flutter, no package: URI — reads a JSON
// array of strings on stdin and writes a JSON array of results. One process
// per test run.
import 'dart:convert';
import 'dart:io';
import '../../../../mobile-app/lib/data/models/json_parsing.dart';

void main() {
  final String line = stdin.readLineSync(encoding: utf8) ?? '[]';
  final List<dynamic> inputs = jsonDecode(line) as List<dynamic>;
  stdout.write(jsonEncode([
    for (final dynamic x in inputs) parseLoosePrice(x as String),
  ]));
}
