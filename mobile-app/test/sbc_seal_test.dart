// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/sbc_seal.dart';

// The Saudi Business Center's seal (owner, 13 October 2026). The expectation is written out, so a
// change to the token or the address fails here; and the site's copy of the token is read from its
// source, so the app and the site cannot show two different seals.
void main() {
  test('the profile row opens the centre\'s seal page the site frames, in Arabic', () {
    expect(
      sbcSealPageUri().toString(),
      'https://eauthenticate.saudibusiness.gov.sa/EAuthSealApi/seal?token=aTNQNFVxTTJTOG1VVW56bXBoa3d0Zz09&lang=ar&pos=bottom',
    );
  });

  test('and the profile screen carries the row, wired to that page', () {
    final page = File('lib/ui/pages/profile_page.dart').readAsStringSync();
    expect(page, contains("title: 'متجر موثّق'"));
    expect(page, contains('onTap: _openSbcSeal'));
    // The verification page itself, directly (owner, 12 Nov 2026), as the band opens it: test/sbc_verification_test.dart holds what that is.
    expect(RegExp(r'_openSbcSeal\(\) async \{\s*await openSbcVerification\(context\);').hasMatch(page), isTrue);
    // Guests included: the seal is a fact about the store, not about anybody's account. So the row is
    // no collection-if's child — the code just before its ProfileTile closes the previous tile.
    final row = page.lastIndexOf('ProfileTile(', page.indexOf("title: 'متجر موثّق'"));
    final before = page.substring(0, row).trimRight().split('\n')
        .map((l) => l.trim()).where((l) => l.isNotEmpty && !l.startsWith('//')).last;
    expect(before, '),', reason: 'the seal row sits under a condition: $before');
  });

  test('and the site carries the same token', () {
    final site = File('../webapp/src/lib/sbcSeal.ts').readAsStringSync();
    final token = RegExp(r'SBC_SEAL_TOKEN = "([^"]+)"').firstMatch(site)?.group(1);
    expect(token, sbcSealToken);
  });
}
