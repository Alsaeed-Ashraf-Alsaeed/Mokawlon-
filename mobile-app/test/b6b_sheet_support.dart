// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// What the tests of the price and schedule SHEETS of offrw B6b share: one cubit and one store for both sides (schedule_support.dart's, imported
// and never edited; the store here also refuses a round on request), the offer as JSON in each state a sheet is opened over, and a host that
// opens a sheet by its public opener on a PHONE-sized view (ScreenUtil is configured to the phone: a taller capture surface would inflate every
// `.h`, docs/LESSONS.md, offrw B6).
import 'dart:async';
import 'dart:io' show File;
import 'dart:typed_data' show ByteData;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show FontLoader;
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart' show ApiException;
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';

import 'schedule_support.dart';

export 'schedule_support.dart';

/// The shared store, which refuses a round when [refuseRounds] is set (a 409 the offer explains: the sheet closes and remembers it).
class SheetStore extends SchedStore {
  SheetStore(super.offer);

  /// What the next `fileRound` throws, or null to land it.
  ApiException? refuseRounds;

  @override
  Future<void> fileRound(AskedService project, ServiceApplication quote, QuoteRound round, NegotiationStatus next,
      {List<ProposedStage>? stages, List<num>? lineAmounts, int? seenRounds}) async {
    if (refuseRounds != null) throw refuseRounds!;
    return super.fileRound(project, quote, round, next, stages: stages, lineAmounts: lineAmounts, seenRounds: seenRounds);
  }
}

/// A 409 the OFFER explains, so the memory keeps it (`rounds_full`).
const ApiException kOfferExplained409 = ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'rounds_full'});

/// [n] price rounds, every one a counter with a message, alternating sides and ending with the one by [lastBy] ('customer' or 'contractor'): round
/// [n] is [lastBy]'s, round [n] - 1 the other side's, and so on back. Round 1 is at 41,000 and each one is 100 lower than the one before.
List<Map<String, dynamic>> alternatingRounds(int n, {required String lastBy}) => <Map<String, dynamic>>[
      for (int i = 1; i <= n; i++)
        <String, dynamic>{
          'by': (n - i).isEven ? lastBy : (lastBy == 'customer' ? 'contractor' : 'customer'),
          'kind': 'counter',
          'price': 41000 - 100 * i,
          'note': 'جولة $i',
          'at': schedAgo(60 - i),
        },
    ];

/// [n] rows of a schedule talk that a side may still file over: proposals (odd rows) each refused by the other side (even rows), so the talk
/// ends on a refusal when [n] is even, and on the proposal of [lastProposer] ('customer' or 'contractor') when [n] is odd; the last PROPOSAL in
/// the list is always [lastProposer]'s, the ones before it alternate. Every proposal dates the same period, with a message.
List<Map<String, dynamic>> alternatingSchedule(int n, {required String lastProposer}) {
  final int lastProposal = n.isOdd ? n : n - 1;
  String other(String by) => by == 'customer' ? 'contractor' : 'customer';
  return <Map<String, dynamic>>[
    for (int i = 1; i <= n; i++)
      if (i.isOdd)
        schedRow(i, 'proposed', ((lastProposal - i) ~/ 2).isEven ? lastProposer : other(lastProposer),
            start: '2026-12-0${(i % 5) + 2}', end: '2026-12-30', note: 'اقتراح $i')
      else
        schedRow(i, 'refused', ((lastProposal - (i - 1)) ~/ 2).isEven ? other(lastProposer) : lastProposer, note: 'رفض $i'),
  ];
}

/// [n] rows of a schedule talk whose LAST row is a proposal by [proposer] ('customer' or 'contractor') waiting to be answered: the rows before it
/// are refusals (the state reads only the last row and the count). The last proposal dates the same period with a message.
List<Map<String, dynamic>> scheduleTalkWaiting(int n, {required String proposer}) => <Map<String, dynamic>>[
      for (int i = 1; i < n; i++) schedRow(i, 'refused', i.isEven ? 'customer' : 'contractor', note: 'رفض $i'),
      schedRow(n, 'proposed', proposer, start: '2026-12-05', end: '2026-12-25', note: 'أقترح هذا'),
    ];

/// The project a sheet is opened over: the customer's own (her phone is its owner's), or the public one the contractor reads.
AskedService projectFor(bool contractor) => contractor ? schedPublicProject() : schedOwnProject();

/// The offer for the CONTRACTOR's own sheet (his phone, so the store's `fetchMyQuote` and the cubit's turn rule see him).
ServiceApplication asContractorOffer(Map<String, dynamic> json) => ServiceApplication.fromJson(<String, dynamic>{...json, 'contractorPhone': schedContractor});

/// The offer for the CUSTOMER's sheet (no phone of the contractor's: the API sends none).
ServiceApplication asCustomerOffer(Map<String, dynamic> json) => ServiceApplication.fromJson(<String, dynamic>{...json, 'contractorPhone': ''});

/// A phone-sized host with a button, [openKey], that runs [open] (a sheet's public opener). Returns once the page is up.
Future<void> mountSheetHost(
  WidgetTester tester,
  UsersCubit cubit,
  Future<void> Function(BuildContext context) open, {
  Size size = const Size(360, 740),
  double scale = 1.0,
  double dpr = 2,
}) async {
  final ByteData font = ByteData.sublistView(File('assets/fonts/font.ttf').readAsBytesSync());
  for (final String family in <String>['font', 'Roboto']) {
    await (FontLoader(family)..addFont(Future<ByteData>.value(font))).load();
  }
  tester.view.devicePixelRatio = dpr;
  tester.view.physicalSize = size * dpr;
  addTearDown(tester.view.reset);
  tester.platformDispatcher.textScaleFactorTestValue = scale;
  addTearDown(tester.platformDispatcher.clearAllTestValues);
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: BlocProvider<UsersCubit>.value(
          value: cubit,
          child: BlocProvider<ChatCubit>(
            create: (_) => ChatCubit(),
            child: Scaffold(
              body: Builder(
                builder: (BuildContext context) => Center(
                  child: TextButton(key: const ValueKey<String>('hostOpen'), onPressed: () => open(context), child: const Text('افتح')),
                ),
              ),
            ),
          ),
        ),
      ),
    ),
  ));
  await tester.pump();
}

/// Taps the host's button and lets the sheet come up.
Future<void> openHostSheet(WidgetTester tester) async {
  await tester.tap(find.byKey(const ValueKey<String>('hostOpen')));
  await schedFrames(tester, 8);
}

/// Types [text] into the field with [fieldKey].
Future<void> typeInto(WidgetTester tester, String fieldKey, String text) async {
  await tester.enterText(find.byKey(ValueKey<String>(fieldKey)), text);
  await tester.pump();
}

/// What the sheet's text field of [fieldKey] holds, and the text of the keyed widget.
String textOfKey(WidgetTester tester, String key) => tester.widget<Text>(find.byKey(ValueKey<String>(key))).data ?? '';

/// An uncompleted wait so a test can hold a read; unused by default.
typedef Hold = Completer<void>;
