import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/countries.dart';
import 'package:real_state/ui/widgets/auth/auth_widgets.dart';
import 'package:real_state/ui/widgets/country_code_picker.dart';

/// A phone number is a left-to-right run, in every locale.
///
/// The app runs under `Locale('ar')`, so every `Row` lays its children out
/// right-to-left by default. That put the dial-code picker to the *right* of
/// the digits, and the field read "5XXXXXXXX ▾966+" — the number back to
/// front, with the caret appearing to start at the wrong end.
///
/// Setting `textDirection` on the `TextField` did not fix it and could not:
/// that governs the glyphs inside the field, not where the field sits relative
/// to the picker beside it. The fix is a `Directionality` around the row, and
/// this test is written against *position* rather than the presence of that
/// widget, so it still passes if the composition is rewritten and still fails
/// if the behaviour regresses.
void main() {
  Future<void> pumpPhoneField(WidgetTester tester) async {
    await tester.pumpWidget(
      ScreenUtilInit(
        designSize: const Size(400, 800),
        // No `locale: ar` here: without the Arabic localization delegates that
        // only warns, and the warning fails the test. What the field actually
        // has to survive is the ambient direction, which is set explicitly
        // below — that is the real condition, and it is the one being tested.
        builder: (BuildContext context, Widget? child) => MaterialApp(
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: Scaffold(
              body: AuthPhoneField(
                controller: TextEditingController(),
                selected: Countries.saudiArabia,
                onCountryChanged: (_) {},
              ),
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  testWidgets('the dial code sits to the left of the digits under RTL',
      (WidgetTester tester) async {
    await pumpPhoneField(tester);

    final double picker =
        tester.getCenter(find.byType(CountryCodePicker)).dx;
    final double digits = tester.getCenter(find.byType(TextField)).dx;

    expect(
      picker,
      lessThan(digits),
      reason: 'the country code is the first component of a phone number, so '
          'it must render before the digits, not after them',
    );
  });

  testWidgets('the digits themselves are left-to-right',
      (WidgetTester tester) async {
    await pumpPhoneField(tester);

    final TextField field = tester.widget<TextField>(find.byType(TextField));
    expect(field.textDirection, TextDirection.ltr);
    expect(field.textAlign, TextAlign.left);
  });

  testWidgets('non-digits are refused as they are typed',
      (WidgetTester tester) async {
    await pumpPhoneField(tester);

    // A stray '+', spaces and letters all reach this field on a real keyboard
    // and none of them belong in a number the dial code is already supplied
    // for. An Arabic-Indic digit is the one thing in this string that DOES
    // belong: it is a digit, and it folds to its ASCII twin rather than being
    // deleted.
    //
    // This expectation used to be '966512' — the ٢ dropped on the floor. That
    // was not a decision, it was `FilteringTextInputFormatter.digitsOnly`
    // being `RegExp(r'[0-9]')`, which is ASCII-only, and the test written to
    // match what the code did. On a keyboard set to Arabic numerals, which is
    // the default on a great many phones in this product's own market, it made
    // the phone number impossible to type: every keystroke vanished as it was
    // made. The website hit the identical bug and fixed it — see the note at
    // the top of `webapp/src/lib/digits.ts`.
    await tester.enterText(find.byType(TextField), '+966 5a1٢2b');
    await tester.pump();

    expect(
      tester.widget<TextField>(find.byType(TextField)).controller?.text,
      '9665122',
    );
  });

  testWidgets('a number typed entirely in Arabic numerals arrives intact',
      (WidgetTester tester) async {
    await pumpPhoneField(tester);

    // ٥٠١٢٣٤٥٦٧ — what an Arabic keyboard actually produces. Before the fold
    // this left the field completely empty.
    await tester.enterText(find.byType(TextField), '٥٠١٢٣٤٥٦٧');
    await tester.pump();

    expect(
      tester.widget<TextField>(find.byType(TextField)).controller?.text,
      '501234567',
    );
  });
}
