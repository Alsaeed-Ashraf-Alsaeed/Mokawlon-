// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «متجر موثّق» OPENS THE VERIFICATION PAGE DIRECTLY (owner, 12 Nov 2026: «when the user press to check the app verification you have to
// go to the page directly, not another page to press on»). The centre's seal page is a badge that opens a card whose «عرض التحقق» is the
// page that checks the store; that link carries a one-time token only the seal page mints, and the certificate page without one sends the
// visitor on to the centre's inquiry form. So a tap reads the seal page (never at launch), takes that link out of it and opens it, and opens
// the seal page itself, as the app always did, when it cannot be read in time or carries no link it knows. The seal page below is the
// markup the centre served on 12 Nov 2026, cut to the badge and the card, with the token made up.
import 'dart:async';
import 'dart:convert' show utf8;

import 'package:flutter/services.dart' show MethodCall, MethodChannel;
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/sbc_seal.dart';
import 'package:real_state/ui/widgets/sbc_seal_strip.dart';

const String _certificate = 'https://eauthenticate.saudibusiness.gov.sa/certificate-details/0000334048?vt=1.WGT.1794511788.4iuDNQxsR95v.abc-DEF_123';

String _card({String link = _certificate}) => '''<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"></head><body>
 <div class="sbc-wrap pos-bottom">
  <div class="sbc-badge"><span class="sbc-btext">متجر موثّق</span></div>
  <div class="sbc-card">
   <div class="sbc-title">موثّــق لدى</div>
   <div class="sbc-site">https://mokawlon.com/</div>
   <div class="sbc-date">تاريــخ التحقق: 2026.11.12</div>
   <a class="sbc-link" href="$link" target="_blank" rel="noopener">عرض التحقق</a>
  </div>
 </div></body></html>''';

void main() {
  group('THE LINK IN THE SEAL PAGE', () {
    test('is the certificate page with its token, as the card holds it', () {
      expect(sbcCertificateUriIn(_card())?.toString(), _certificate);
    });

    test('a link that is not exactly the centre\'s certificate page for this store, with a token, is never taken', () {
      for (final String link in <String>[
        'https://evil.example/certificate-details/0000334048?vt=1.WGT.x', // another host
        'https://eauthenticate.saudibusiness.gov.sa.evil.example/certificate-details/0000334048?vt=1.WGT.x', // a look-alike host
        'http://eauthenticate.saudibusiness.gov.sa/certificate-details/0000334048?vt=1.WGT.x', // not https
        'https://eauthenticate.saudibusiness.gov.sa/certificate-details/0000999999?vt=1.WGT.x', // another certificate
        'https://eauthenticate.saudibusiness.gov.sa/certificate-details/0000334048', // no token: the inquiry form
        'https://eauthenticate.saudibusiness.gov.sa/certificate-details/0000334048?vt=', // an empty token
        'https://eauthenticate.saudibusiness.gov.sa/certificate-details/0000334048/1.WGT.x', // another route
        'https://eauthenticate.saudibusiness.gov.sa/inquiry?vt=1.WGT.x', // another page
        'https://user@eauthenticate.saudibusiness.gov.sa/certificate-details/0000334048?vt=1.WGT.x', // credentials
        'https://eauthenticate.saudibusiness.gov.sa:8443/certificate-details/0000334048?vt=1.WGT.x', // another port
        'javascript:alert(1)',
      ]) {
        expect(sbcCertificateUriIn(_card(link: link)), isNull, reason: link);
      }
      expect(sbcCertificateUriIn('<html><body>no link at all</body></html>'), isNull);
      expect(sbcCertificateUriIn(''), isNull);
    });

    test('the first good one is taken when a bad one comes before it; single quotes and &amp; read as the browser reads them', () {
      final String markup = '<a href="https://evil.example/x">x</a> <a href=\'${_certificate.replaceFirst('?vt=', '?lang=ar&amp;vt=')}\'>عرض التحقق</a>';
      expect(sbcCertificateUriIn(markup)?.queryParameters['vt'], '1.WGT.1794511788.4iuDNQxsR95v.abc-DEF_123');
      expect(sbcCertificateUriIn(markup)?.host, sbcHost);
    });
  });

  group('WHAT A TAP OPENS', () {
    test('the certificate page, after reading exactly the seal page, once', () async {
      final List<Uri> asked = <Uri>[];
      final Uri page = await sbcVerificationUri(read: (Uri u) async {
        asked.add(u);
        return _card();
      });
      expect(page.toString(), _certificate);
      expect(asked, <Uri>[sbcSealPageUri()]);
    });

    test('the seal page, as before, when it cannot be read, is not the centre\'s answer, has no link, or does not come in time', () async {
      final Uri seal = sbcSealPageUri();
      expect(await sbcVerificationUri(read: (Uri _) async => throw http.ClientException('no network')), seal, reason: 'a read that fails');
      expect(await sbcVerificationUri(read: (Uri _) async => '<html>maintenance</html>'), seal, reason: 'a page with no link');
      expect(await sbcVerificationUri(read: (Uri _) async => _card(link: 'https://evil.example/certificate-details/0000334048?vt=1')), seal,
          reason: 'a link that is not the centre\'s');
      final Completer<String> never = Completer<String>();
      expect(await sbcVerificationUri(read: (Uri _) => never.future, timeout: const Duration(milliseconds: 20)), seal, reason: 'a page that never comes');
    });

    test('THE READ: the seal page\'s own address, asked for html, its Arabic read as UTF-8; anything but 200 is a failure', () async {
      final List<http.Request> seen = <http.Request>[];
      final String body = await http.runWithClient(
        () => readSbcSealPage(sbcSealPageUri()),
        () => MockClient((http.Request r) async {
          seen.add(r);
          return http.Response.bytes(utf8.encode(_card()), 200, headers: const <String, String>{'content-type': 'text/html; charset=utf-8'});
        }),
      );
      expect(seen.single.url, sbcSealPageUri());
      expect(seen.single.headers['accept'], 'text/html');
      expect(body, contains('متجر موثّق'));
      expect(sbcCertificateUriIn(body)?.toString(), _certificate);
      await expectLater(
        http.runWithClient(() => readSbcSealPage(sbcSealPageUri()), () => MockClient((http.Request _) async => http.Response('', 404))),
        throwsA(isA<http.ClientException>()),
      );
    });
  });

  group('THE TAP', () {
    late List<String> launched;

    setUp(() {
      launched = <String>[];
    });

    /// The browser, which a test has none of: every launch is written down.
    void fakeBrowser(WidgetTester tester) {
      const MethodChannel launcher = MethodChannel('plugins.flutter.io/url_launcher');
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(launcher, (MethodCall call) async {
        if (call.method == 'launch') launched.add('${(call.arguments as Map<Object?, Object?>)['url']}');
        return true;
      });
      addTearDown(() => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(launcher, null));
    }

    Future<BuildContext> host(WidgetTester tester) async {
      late BuildContext context;
      await tester.pumpWidget(Builder(builder: (BuildContext c) {
        context = c;
        return const SizedBox();
      }));
      return context;
    }

    testWidgets('opens what was found, in the browser, and nothing else', (WidgetTester tester) async {
      fakeBrowser(tester);
      final BuildContext context = await host(tester);
      await openSbcVerification(context, find: () async => Uri.parse(_certificate));
      expect(launched, <String>[_certificate]);
    });

    testWidgets('a second tap while the first is on its way opens nothing more; the next tap after it opens again', (WidgetTester tester) async {
      fakeBrowser(tester);
      final BuildContext context = await host(tester);
      final Completer<Uri> slow = Completer<Uri>();
      int asked = 0;
      final Future<void> first = openSbcVerification(context, find: () {
        asked++;
        return slow.future;
      });
      await openSbcVerification(context, find: () async {
        asked++;
        return Uri.parse('https://example.invalid/second');
      });
      expect(asked, 1, reason: 'the second tap asked for nothing');
      slow.complete(Uri.parse(_certificate));
      await first;
      expect(launched, <String>[_certificate], reason: 'one page, not two');
      await openSbcVerification(context, find: () async => sbcSealPageUri());
      expect(launched, <String>[_certificate, sbcSealPageUri().toString()], reason: 'the guard is let go');
    });

    testWidgets('a finder that fails lets the guard go, so the next tap is not swallowed', (WidgetTester tester) async {
      fakeBrowser(tester);
      final BuildContext context = await host(tester);
      await expectLater(openSbcVerification(context, find: () async => throw StateError('x')), throwsStateError);
      await openSbcVerification(context, find: () async => Uri.parse(_certificate));
      expect(launched, <String>[_certificate]);
    });
  });
}
