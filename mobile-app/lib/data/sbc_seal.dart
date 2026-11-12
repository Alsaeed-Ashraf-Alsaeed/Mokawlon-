// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:http/http.dart' as http;

/// The Saudi Business Center's verification seal — «متجر موثّق» — issued to the owner for
/// https://mokawlon.com/ (certificate 0000334048), which must be shown (owner, 13 October 2026).
///
/// The site shows it as the centre's embed does, a small frame of the centre's own page fixed to a
/// corner of every page (`webapp/src/lib/sbcSeal.ts`). An app has no page to pin a frame to, so the
/// profile screen carries a row that opens the centre's verification page in the browser, and a band under
/// every screen (`ui/widgets/sbc_seal_strip.dart`, owner, 10 Nov 2026) opens it too: the certificate page
/// itself, directly ([sbcVerificationUri]), and the seal page, with its badge and card, only when that cannot
/// be found. One token for both, held equal by `test/sbc_seal_test.dart`.
const String sbcSealToken = 'aTNQNFVxTTJTOG1VVW56bXBoa3d0Zz09';

/// What the profile row and the band under every screen call it, and say under it: one copy, held equal to
/// the profile screen's by `test/sbc_seal_strip_test.dart`.
const String sbcSealTitle = 'متجر موثّق';
const String sbcSealLine = 'موثّق لدى المركز السعودي للتنافسية والأعمال';

/// What the band under every screen adds at its end, so nobody has to guess that it can be pressed (owner,
/// 10 Nov 2026: "add tap to check label"). The band only; the profile row is a row, which already reads as
/// one.
const String sbcSealTapHint = 'اضغط للتحقق';

/// The centre's host: the only one the seal and the certificate are ever opened on.
const String sbcHost = 'eauthenticate.saudibusiness.gov.sa';

/// The centre's seal page for [sbcSealToken], in Arabic: the address the site frames.
Uri sbcSealPageUri() => Uri.https(sbcHost, '/EAuthSealApi/seal', {
      'token': sbcSealToken,
      'lang': 'ar',
      'pos': 'bottom',
    });

/// The certificate the centre issued for the store (the number in the header above): the path of the page its
/// seal's «عرض التحقق» opens.
const String sbcCertificateNumber = '0000334048';

/// THE VERIFICATION PAGE, DIRECTLY (owner, 12 Nov 2026: «when the user press to check the app verification you
/// have to go to the page directly, not another page to press on»). The seal page is a small badge that opens a
/// card, and the card's «عرض التحقق» is the page that checks the store: two presses on a page that is not the
/// answer. That last link carries a one-time token (`vt`, good for about eight hours) which only the seal page
/// mints, and the certificate page WITHOUT one sends the visitor on to the centre's inquiry form: so the page
/// cannot be built here, it has to be taken out of the seal page, the way the card holds it.
///
/// The link in [markup] (the seal page's), or null unless it is exactly the centre's own certificate page for
/// this store with a token. Whatever else the page carries, or says, is never opened: the host, the path and
/// the token are all checked, so a page that is not the centre's can send nobody anywhere.
Uri? sbcCertificateUriIn(String markup) {
  for (final RegExpMatch link in RegExp(r'''href\s*=\s*["']([^"']+)["']''').allMatches(markup)) {
    final Uri? uri = Uri.tryParse(link.group(1)!.replaceAll('&amp;', '&'));
    if (uri == null) continue;
    final bool ours = uri.scheme == 'https' &&
        uri.host == sbcHost &&
        (!uri.hasPort || uri.port == 443) &&
        uri.userInfo.isEmpty &&
        uri.path == '/certificate-details/$sbcCertificateNumber' &&
        (uri.queryParameters['vt'] ?? '').isNotEmpty;
    if (ours) return uri;
  }
  return null;
}

/// How long a tap waits for the centre's seal page before it opens that page instead.
const Duration sbcSealReadTimeout = Duration(seconds: 5);

/// The seal page's markup, one read, no cookies kept: the page the centre serves to its frame.
Future<String> readSbcSealPage(Uri page) async {
  final http.Response answer = await http.get(page, headers: const <String, String>{'accept': 'text/html'});
  if (answer.statusCode != 200) throw http.ClientException('the centre answered ${answer.statusCode}', page);
  return answer.body;
}

/// What a tap on «متجر موثّق» opens: the certificate page, with the token the seal page minted for this look; the
/// seal page itself (what the app opened until now) when it cannot be read within [timeout] or carries no such
/// link, so a tap is never a dead end. Read only when somebody taps: nothing is asked of the centre at launch.
Future<Uri> sbcVerificationUri({Future<String> Function(Uri page)? read, Duration timeout = sbcSealReadTimeout}) async {
  final Uri seal = sbcSealPageUri();
  try {
    return sbcCertificateUriIn(await (read ?? readSbcSealPage)(seal).timeout(timeout)) ?? seal;
  } catch (_) {
    return seal;
  }
}
