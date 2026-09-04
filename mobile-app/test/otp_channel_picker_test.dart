import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/ui/widgets/otp_channel_picker.dart';

/// Guideline 4.2.3(i), 4 September 2026: "We were required to install the
/// WhatsApp app before we could log in to the app."
///
/// The answer is not that SMS exists somewhere — it is that a working
/// non-WhatsApp option is *visible on the screen that asks for the number*. A
/// reviewer who cannot see one rejects the app again, whatever the release
/// notes claim.
///
/// So these assert the thing that must never regress: both channels rendered,
/// both selectable, and SMS still on screen when the picker is disabled
/// mid-request. If someone later moves SMS behind a menu, an overflow, or a
/// "more options" link, this fails.
Widget _host(Widget child) => ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: Scaffold(body: child),
        ),
      ),
    );

void main() {
  testWidgets('both channels are on screen, whichever is selected',
      (WidgetTester tester) async {
    for (final String selected in <String>['whatsapp', 'sms']) {
      await tester.pumpWidget(_host(OtpChannelPicker(
        channel: selected,
        onChanged: (_) {},
      )));
      await tester.pumpAndSettle();

      expect(find.text('رسالة نصية'), findsOneWidget,
          reason: 'the login that needs no other app must be visible');
      expect(find.text('واتساب'), findsOneWidget);
    }
  });

  testWidgets('tapping رسالة نصية selects the SMS channel',
      (WidgetTester tester) async {
    String? picked;
    await tester.pumpWidget(_host(OtpChannelPicker(
      channel: 'whatsapp',
      onChanged: (String value) => picked = value,
    )));
    await tester.pumpAndSettle();

    await tester.tap(find.text('رسالة نصية'));
    await tester.pumpAndSettle();

    expect(picked, 'sms',
        reason: 'a reviewer must be able to reach the SMS route in one tap');
  });

  testWidgets('tapping واتساب selects WhatsApp', (WidgetTester tester) async {
    String? picked;
    await tester.pumpWidget(_host(OtpChannelPicker(
      channel: 'sms',
      onChanged: (String value) => picked = value,
    )));
    await tester.pumpAndSettle();

    await tester.tap(find.text('واتساب'));
    await tester.pumpAndSettle();

    expect(picked, 'whatsapp');
  });

  testWidgets('SMS stays visible while a request is in flight',
      (WidgetTester tester) async {
    // `enabled: false` is what the screens pass while waiting on the server.
    // Disabled is fine; disappearing is not — the option has to be legible to
    // somebody deciding whether this app can be signed into at all.
    await tester.pumpWidget(_host(OtpChannelPicker(
      channel: 'whatsapp',
      enabled: false,
      onChanged: (_) {},
    )));
    await tester.pumpAndSettle();

    expect(find.text('رسالة نصية'), findsOneWidget);
    expect(find.text('واتساب'), findsOneWidget);
  });

  testWidgets('a disabled picker does not change the channel',
      (WidgetTester tester) async {
    String? picked;
    await tester.pumpWidget(_host(OtpChannelPicker(
      channel: 'whatsapp',
      enabled: false,
      onChanged: (String value) => picked = value,
    )));
    await tester.pumpAndSettle();

    await tester.tap(find.text('رسالة نصية'), warnIfMissed: false);
    await tester.pumpAndSettle();

    expect(picked, isNull);
  });
}
