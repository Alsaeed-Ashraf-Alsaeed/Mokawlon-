// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/// The Saudi Business Center's verification seal — «متجر موثّق» — issued to the owner for
/// https://mokawlon.com/ (certificate 0000334048), which must be shown (owner, 13 October 2026).
///
/// The site shows it as the centre's embed does, a small frame of the centre's own page fixed to a
/// corner of every page (`webapp/src/lib/sbcSeal.ts`). An app has no page to pin a frame to, so the
/// profile screen carries a row that opens the same page in the browser, where one tap opens the
/// verified card and the centre's «عرض التحقق», and a band under every screen
/// (`ui/widgets/sbc_seal_strip.dart`, owner, 10 Nov 2026) opens it too. One token for both, held equal by
/// `test/sbc_seal_test.dart`.
const String sbcSealToken = 'aTNQNFVxTTJTOG1VVW56bXBoa3d0Zz09';

/// What the profile row and the band under every screen call it, and say under it: one copy, held equal to
/// the profile screen's by `test/sbc_seal_strip_test.dart`.
const String sbcSealTitle = 'متجر موثّق';
const String sbcSealLine = 'موثّق لدى المركز السعودي للتنافسية والأعمال';

/// What the band under every screen adds at its end, so nobody has to guess that it can be pressed (owner,
/// 10 Nov 2026: "add tap to check label"). The band only; the profile row is a row, which already reads as
/// one.
const String sbcSealTapHint = 'اضغط للتحقق';

/// The centre's seal page for [sbcSealToken], in Arabic: the address the site frames.
Uri sbcSealPageUri() => Uri.https('eauthenticate.saudibusiness.gov.sa', '/EAuthSealApi/seal', {
      'token': sbcSealToken,
      'lang': 'ar',
      'pos': 'bottom',
    });
