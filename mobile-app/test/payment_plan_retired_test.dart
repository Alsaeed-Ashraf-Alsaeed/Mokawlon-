// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE PAYMENT PLAN IS RETIRED FROM THE APP (the owner, 27 Nov 2026, first-hand: «the payemnt plan remove it , but keep the
// notifcations as they are»; pathwalk D3). The plan was a project's schedule of stages with amounts, walked to PAID by the two
// parties, with evidence photographs, a close-by-both ask and its own rating card; the milestones agreed in the chat replace it
// (the owner, 18 Nov 2026). Its rows stay on the server (erase nothing, 17 Sep) and its old notices still open the project page
// (request_notice_opens_owner_page_test.dart, project_offers_page_test.dart). What this holds: no CODE in lib names the plan
// (comments may tell its history), its files are gone, the money words it used to hold live once in data/money_format.dart,
// and the bearer no longer goes to its photograph's address. kApiMessages kept «plan_unpaid» and «plan_unaccepted» until
// the server's doors went (0544, pathwalk D5b): the API answers neither now, and the table no longer holds them.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';

import 'dart_code_lines.dart';

/// The plan's names as code says them: its model, its stores, its cubit, its pages and cards, its uploads and its notices.
const List<String> _names = <String>[
  'ProjectPlan', 'ProjectStage', 'StageStatus', 'PlanStore', 'ApiPlanStore', 'PlansApi', 'ProjectPlanCubit', 'ProjectPlanStates',
  'ProjectPlanPage', 'ProjectPlanEditorPage', 'PlanEntryCard', 'PlanCompletionCard', 'PlanSummaryCard', 'PlanAcceptanceBanner',
  'StageTile', 'AddWorkDialog', 'RatingSend', 'planAsText', 'uploadEvidence', 'uploadStagePhoto',
  'planProposed', 'planAccepted', 'stageSubmitted', 'stageApproved', 'stagePaid',
];

/// Every rule the scan applies: each name as a whole word, the upload kind as the wire spells it, and the plan's route.
final List<(String, RegExp)> _rules = <(String, RegExp)>[
  for (final String name in _names) (name, RegExp('\\b$name\\b')),
  ('stage_evidence', RegExp(r'\bstage_evidence\b')),
  ('/plan', RegExp(r'/plan\b')),
];

/// What [code] (one file's text) names of the plan, read as Dart reads it: a comment names nothing, a string is read as written.
List<String> _named(String code) {
  final String lines = dartCodeLines(code).join('\n');
  return <String>[for (final (String what, RegExp rule) in _rules) if (rule.hasMatch(lines)) what];
}

Map<String, String> _lib() => <String, String>{
      for (final FileSystemEntity f in Directory('lib').listSync(recursive: true))
        if (f is File && f.path.endsWith('.dart')) f.path: f.readAsStringSync(),
    };

const List<String> _gone = <String>[
  'lib/ui/pages/project_plan_page.dart',
  'lib/ui/pages/project_plan_editor_page.dart',
  'lib/ui/widgets/project_plan/add_work_dialog.dart',
  'lib/ui/widgets/project_plan/plan_entry_card.dart',
  'lib/ui/widgets/project_plan/plan_share.dart',
  'lib/ui/widgets/project_plan/plan_widgets.dart',
  'lib/logic/project_plan_cubit/project_plan_cubit.dart',
  'lib/logic/project_plan_cubit/project_plan_states.dart',
  'lib/data/api/plan_store.dart',
  'lib/data/api/plans_api.dart',
  'lib/data/models/project_plan_model.dart',
];

const String _u = '01a0c1d2-0000-7000-8000-00000000ee95';

void main() {
  test('NO CODE IN LIB NAMES THE PLAN: not its model, stores, cubit, pages, cards, uploads, notices, upload kind or route', () {
    final Map<String, String> lib = _lib();
    final List<String> found = <String>[
      for (final MapEntry<String, String> f in lib.entries)
        for (final String what in _named(f.value)) '${f.key}: $what',
    ];
    expect(found, isEmpty);
  });

  test('THE CONTROL — the scan finds each name planted in code and in a string, and none told in a comment', () {
    for (final (String what, RegExp _) in _rules) {
      final String spelled = what == '/plan' ? "client.getJson('/requests/\$id/plan')" : what == 'stage_evidence' ? "sign(kind: 'stage_evidence')" : 'final $what x = y;';
      expect(_named('void f() {\n  $spelled\n}\n'), <String>[what], reason: 'planted: $spelled');
      expect(_named('// $spelled\n/* $spelled */\nvoid f() {}\n'), isEmpty, reason: 'a comment tells history: $spelled');
    }
    expect(_named("final String a = '/plans/x'; final int ProjectPlanned = 1;"), isEmpty, reason: 'whole words and the route alone');
    expect(_lib().length, greaterThan(300), reason: 'the scan reads lib: a scan that reads nothing is green for the wrong reason');
  });

  test('THE PLAN\'S FILES ARE GONE, and its two folders with them', () {
    expect(<String>[for (final String f in _gone) if (File(f).existsSync()) f], isEmpty);
    expect(<bool>[Directory('lib/ui/widgets/project_plan').existsSync(), Directory('lib/logic/project_plan_cubit').existsSync()],
        <bool>[false, false]);
  });

  test('THE MONEY WORDS the plan held live once, in data/money_format.dart', () {
    final Map<String, String> lib = _lib();
    for (final String fn in <String>['formatAmount', 'formatRiyals']) {
      final RegExp declared = RegExp('^String $fn\\(', multiLine: true);
      expect(<String>[for (final MapEntry<String, String> f in lib.entries) if (declared.hasMatch(dartCodeLines(f.value).join('\n'))) f.key],
          <String>['lib/data/money_format.dart'], reason: fn);
    }
  });

  test('THE BEARER no longer goes to a plan photograph\'s address; a chat photograph\'s still does (the control)', () {
    expect(ApiClient.isSignedRead('/api/v1/requests/$_u/plan/stages/$_u/photos/1'), isFalse);
    expect(ApiClient.isSignedRead('/api/v1/chats/$_u/messages/$_u/photo'), isTrue);
  });

  test('THE PLAN\'S TWO REFUSALS have no sentence: the server raises neither since 0544; the finish route\'s live ones still do', () {
    for (final String gone in <String>['plan_unpaid', 'plan_unaccepted']) {
      expect(kApiMessages.containsKey(gone), isFalse, reason: gone);
      expect(kApiConflictMessages.containsKey(gone), isFalse, reason: gone);
    }
    // CONTROL: the table is read, and the finish route's three answers are in it.
    for (final String live in <String>['not_in_progress', 'close_by_both', 'not_found']) {
      expect(kApiMessages.containsKey(live), isTrue, reason: live);
    }
  });
}
