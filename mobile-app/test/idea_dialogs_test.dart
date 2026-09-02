import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/idea_model.dart';
import 'package:real_state/ui/pages/ideabooks_page.dart';

/// The dialogs behind دفاتر الأفكار — the book's name and the note on a saved
/// photo.
///
/// These exist because of a crash, not a hypothetical. The first version built
/// its `TextEditingController` at the call site and disposed it with
/// `showDialog(...).whenComplete(controller.dispose)`. That future completes
/// the instant `Navigator.pop` runs, while the route is still playing its exit
/// transition and the `TextField` is still mounted and still listening — so the
/// disposal tripped `'_dependents.isEmpty': is not true` and took the screen
/// down the moment anyone saved a note.
///
/// `pumpAndSettle` after the pop is the whole test: it runs the exit animation
/// to completion, which is where the disposal used to land.

Widget _host(void Function(BuildContext) onReady) {
  return ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Builder(
        builder: (BuildContext ctx) => Scaffold(
          body: Center(
            child: ElevatedButton(
              onPressed: () => onReady(ctx),
              child: const Text('open'),
            ),
          ),
        ),
      ),
    ),
  );
}

void main() {
  testWidgets('a title dialog returns its text and tears down cleanly',
      (WidgetTester tester) async {
    String? result;
    await tester.pumpWidget(_host((BuildContext ctx) async {
      result = await showIdeabookTitleDialog(ctx);
    }));

    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();

    expect(find.text('دفتر جديد'), findsOneWidget);
    // Pre-filled, so a person who taps حفظ on an untouched field still gets a
    // book rather than an error.
    expect(find.text(Ideabook.defaultTitle), findsOneWidget);

    await tester.enterText(find.byType(TextField), 'تشطيب الدور الأرضي');
    await tester.tap(find.text('حفظ'));
    // Past the exit transition — this is the frame the old code crashed on.
    await tester.pumpAndSettle();

    expect(tester.takeException(), isNull);
    expect(result, 'تشطيب الدور الأرضي');
  });

  testWidgets('dismissing it returns null and tears down cleanly',
      (WidgetTester tester) async {
    String? result = 'untouched';
    await tester.pumpWidget(_host((BuildContext ctx) async {
      result = await showIdeabookTitleDialog(ctx, initial: 'مطبخي');
    }));

    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();

    expect(find.text('إعادة تسمية الدفتر'), findsOneWidget);
    expect(find.text('مطبخي'), findsOneWidget);

    await tester.tap(find.text('إلغاء'));
    await tester.pumpAndSettle();

    expect(tester.takeException(), isNull);
    expect(result, isNull);
  });

  testWidgets('the note prompt takes several lines and tears down cleanly',
      (WidgetTester tester) async {
    String? result;
    await tester.pumpWidget(_host((BuildContext ctx) async {
      result = await showIdeaTextPrompt(
        ctx,
        title: 'ملاحظتك على الصورة',
        hint: 'مثلا: مثل هذا لكن رخام أفتح',
        maxLength: kMaxIdeaNoteLength,
        maxLines: 3,
      );
    }));

    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();

    await tester.enterText(find.byType(TextField), 'مثل هذا لكن رخام أفتح');
    await tester.tap(find.text('حفظ'));
    await tester.pumpAndSettle();

    expect(tester.takeException(), isNull);
    expect(result, 'مثل هذا لكن رخام أفتح');
  });

  testWidgets('a dialog opened twice does not reuse a dead controller',
      (WidgetTester tester) async {
    // The controller belongs to the dialog's State, so a second open builds a
    // second one. Reusing a disposed controller is the other half of the same
    // lifecycle bug.
    final List<String?> results = <String?>[];
    await tester.pumpWidget(_host((BuildContext ctx) async {
      results.add(await showIdeabookTitleDialog(ctx));
    }));

    for (int i = 0; i < 2; i++) {
      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), 'دفتر $i');
      await tester.tap(find.text('حفظ'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    }

    expect(results, <String>['دفتر 0', 'دفتر 1']);
  });
}
