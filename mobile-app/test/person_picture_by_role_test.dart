// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The path walk, 22 Nov 2026, item 13: «Mikael 2's photo differs between the two phones». He had no photo at all (the server's
// image_url was empty); his own «حسابي» drew the contractor's stock picture and the customer's offers drew the CUSTOMER's, a man
// in a white thobe, which read as an older photo of him. The cure is one picture per role, named in one place: every avatar that
// knows its person's role draws it through `personPictureAsset`, and no page names either picture's file itself.
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart';

void main() {
  test('the two pictures are the welcome screen\'s two roles, and personPictureAsset picks by role', () {
    expect(personPictureAsset(contractor: true), kContractorPictureAsset);
    expect(personPictureAsset(contractor: false), kCustomerPictureAsset);
    expect(kContractorPictureAsset, isNot(kCustomerPictureAsset));
    for (final String asset in <String>[kContractorPictureAsset, kCustomerPictureAsset]) {
      expect(File(asset).existsSync(), isTrue, reason: '$asset is not in the app');
    }
  });

  test('no page names a role\'s picture by its file: each goes through the one place that says whose it is', () {
    final List<String> naming = <String>[];
    for (final FileSystemEntity f in Directory('lib').listSync(recursive: true)) {
      if (f is! File || !f.path.endsWith('.dart') || f.path.endsWith('remote_image.dart')) continue;
      final String src = f.readAsStringSync();
      for (final String file in <String>[kContractorPictureAsset, kCustomerPictureAsset]) {
        if (src.contains(file)) naming.add('${f.path}: $file');
      }
    }
    expect(naming, isEmpty, reason: 'draw it with personPictureAsset / kContractorPictureAsset / kCustomerPictureAsset');
  });

  test('every avatar of a CONTRACTOR in the app draws the contractor\'s picture where he has none', () {
    // An avatar whose address is a contractor's (his `contractorImageUrl`, a worker card's `worker.imageUrl`, his page's
    // `eachWorker!.imageUrl`): its fallback is the contractor's picture, never the customer's and never none.
    final List<String> wrong = <String>[];
    int seen = 0;
    for (final FileSystemEntity f in Directory('lib').listSync(recursive: true)) {
      if (f is! File || !f.path.endsWith('.dart')) continue;
      for (final String args in _callArguments(f.readAsStringSync(), 'RemoteAvatar(')) {
        final RegExpMatch? url = RegExp(r'url:\s*([^,\n]+)').firstMatch(args);
        if (url == null) continue;
        final String address = url[1]!;
        if (!RegExp(r'contractorImageUrl|worker!?\.imageUrl|eachWorker!?\.imageUrl').hasMatch(address)) continue;
        seen++;
        if (!args.contains('kContractorPictureAsset')) wrong.add('${f.path}: $address');
      }
    }
    expect(seen, greaterThanOrEqualTo(5), reason: 'CONTROL: the scan found the contractor avatars (offers, card, carousel, page, idea)');
    expect(wrong, isEmpty);
  });

  testWidgets('an avatar with no address draws its role\'s picture', (WidgetTester tester) async {
    bool drawsAsset(Widget w, String asset) => w is Image && w.image is AssetImage && (w.image as AssetImage).assetName == asset;
    for (final bool contractor in <bool>[true, false]) {
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          home: Center(child: RemoteAvatar(url: '', radius: 30, fallbackAsset: personPictureAsset(contractor: contractor))),
        ),
      ));
      expect(find.byWidgetPredicate((Widget w) => drawsAsset(w, personPictureAsset(contractor: contractor))), findsOneWidget);
      expect(find.byWidgetPredicate((Widget w) => drawsAsset(w, personPictureAsset(contractor: !contractor))), findsNothing);
    }
  });
}

/// The argument text of every call of [opener] in [src], to its matching parenthesis; whole-line comments are left out first, so
/// a parenthesis in a comment cannot close the call early.
List<String> _callArguments(String src, String opener) {
  final String code = src.replaceAll(RegExp(r'^\s*//.*$', multiLine: true), '');
  final List<String> out = <String>[];
  for (int at = code.indexOf(opener); at >= 0; at = code.indexOf(opener, at + 1)) {
    if (at > 0 && RegExp(r'[A-Za-z0-9_]').hasMatch(code[at - 1])) continue; // a longer name ending in it
    int depth = 1;
    int i = at + opener.length;
    for (; i < code.length && depth > 0; i++) {
      if (code[i] == '(') depth++;
      if (code[i] == ')') depth--;
    }
    out.add(code.substring(at + opener.length, i - 1));
  }
  return out;
}
