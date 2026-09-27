// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The milestone statuses the app knows are the database's, one for one (E-1). E1 sends a stage's
// status as a bare string — its route schema names no enum — and `planFromApi` reads one it does
// not know as `pending`. So a status the database gained and the app did not would draw a paid or
// approved milestone as not started, and no test of the mapping alone would notice. Read from the
// migration that declares the type, with a control that the declaration was found.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/project_plan_model.dart';

void main() {
  test('StageStatus IS stage_status: the same names in the same order, and nothing added to the type since', () {
    final List<File> migrations = Directory('../backend/db/migrations')
        .listSync()
        .whereType<File>()
        .where((File f) => f.path.endsWith('.sql'))
        .toList();
    expect(migrations, isNotEmpty, reason: 'CONTROL: the migrations were found from mobile-app/');
    final String sql = migrations.map((File f) => f.readAsStringSync()).join('\n');
    final RegExpMatch? declared = RegExp(r'CREATE TYPE stage_status AS ENUM \(([^)]*)\)').firstMatch(sql);
    expect(declared, isNotNull, reason: 'CONTROL: the type\'s declaration was found');
    final List<String> database =
        RegExp(r"'([^']+)'").allMatches(declared!.group(1)!).map((RegExpMatch m) => m.group(1)!).toList();
    expect(RegExp(r'ALTER TYPE stage_status').hasMatch(sql), isFalse,
        reason: 'a value added to the type later belongs in StageStatus too — and in this test');
    expect(StageStatus.values.map((StageStatus s) => s.name).toList(), database);
  });
}
