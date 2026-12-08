// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 6 Nov 2026: a moderator approves or rejects INSIDE the opened advert, and is told so.
// The queue decides (and toasts); the bar closes the page only when a decision landed.
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/ui/widgets/moderation/review_decision_bar.dart';

Future<void> _open(WidgetTester tester, ReviewDecisionBar bar) async {
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (_, __) => MaterialApp(
      home: Builder(
        builder: (BuildContext context) => Scaffold(
          body: TextButton(
            onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(
                builder: (_) => Scaffold(body: const Text('the advert'), bottomNavigationBar: bar))),
            child: const Text('queue'),
          ),
        ),
      ),
    ),
  ));
  await tester.tap(find.text('queue'));
  await tester.pumpAndSettle();
  expect(find.text('the advert'), findsOneWidget);
}

void main() {
  testWidgets('a decision that landed closes the advert, back on the queue; one asked once', (WidgetTester tester) async {
    int approved = 0;
    await _open(tester, ReviewDecisionBar(onApprove: () async => ++approved > 0, onReject: () async => false));
    await tester.tap(find.byKey(const ValueKey<String>('review-approve')));
    await tester.pumpAndSettle();
    expect(<Object>[approved, find.text('the advert').evaluate().isEmpty, find.text('queue').evaluate().isNotEmpty],
        <Object>[1, true, true]);
  });

  testWidgets('a cancelled reason or a refused decision keeps the advert open, its buttons live again', (WidgetTester tester) async {
    int asked = 0;
    await _open(tester, ReviewDecisionBar(onApprove: () async => false, onReject: () async => ++asked < 0));
    await tester.tap(find.byKey(const ValueKey<String>('review-reject')));
    await tester.pumpAndSettle();
    expect(find.text('the advert'), findsOneWidget);
    await tester.tap(find.byKey(const ValueKey<String>('review-reject')));
    await tester.pumpAndSettle();
    expect(<Object>[asked, find.text('the advert').evaluate().length], <Object>[2, 1]);
  });

  // Legal issue 10: the opened sponsored advert says what to check above the two buttons; a bar given no check says nothing.
  testWidgets('legal issue 10: the check, above the two buttons, word for word', (WidgetTester tester) async {
    const String check = 'قبل الاعتماد: تحقق أن الإعلان لا يعرض عقارًا للبيع أو الإيجار. إن كان يعرض عقارًا فارفضه.';
    await _open(tester, ReviewDecisionBar(onApprove: () async => false, onReject: () async => false, check: check));
    final Finder line = find.byKey(const ValueKey<String>('review-check'));
    expect(find.descendant(of: line, matching: find.text(check)), findsOneWidget);
    expect(tester.getRect(line).bottom, lessThanOrEqualTo(tester.getRect(find.byKey(const ValueKey<String>('review-approve'))).top),
        reason: 'read before the decision');
    expect(tester.takeException(), isNull);
  });

  testWidgets('legal issue 10 CONTROL: a bar given no check says none (the property and goods queues)', (WidgetTester tester) async {
    await _open(tester, ReviewDecisionBar(onApprove: () async => false, onReject: () async => false));
    expect(find.byKey(const ValueKey<String>('review-check')), findsNothing);
    expect(find.byKey(const ValueKey<String>('review-approve')), findsOneWidget, reason: 'CONTROL: the bar itself is drawn');
  });

  test('each of the three queues hands its own approve and reject to the page it opens', () {
    for (final String queue in <String>['ad', 'property', 'listing']) {
      final String src = File('lib/ui/pages/${queue}_queue_api_page.dart').readAsStringSync();
      expect(RegExp(r'ReviewDecisionBar\(\s*onApprove: \(\) => _approve\(\w+\), onReject: \(\) => _reject\(\w+\)(, check: \w+)?\)').hasMatch(src),
          isTrue, reason: queue);
      // Legal issue 10: the sponsored adverts' queue, and only it, says what to check (no property for sale or rent).
      expect(src.contains('check: kSponsoredNoPropertyCheck'), queue == 'ad', reason: '$queue: the check line');
      expect(src, contains('return true;'), reason: '$queue: a decision that landed answers true');
    }
  });
}
