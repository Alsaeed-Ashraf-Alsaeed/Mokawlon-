// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// offrw's small batch, A-IMG (R-1): what a picture draws when its loads FAIL. The test's HTTP client and disk cache never fail a load on their
// own (a load just never answers, which is the in-flight state), so the failure is walked by hand: each `Image` still waiting on the network is
// replaced by what its own `errorBuilder` returns, which is exactly what `Image` does on a load error, round after round, until nothing but
// assets, skeletons and empty boxes is left. The model is the reviewer's probe (offrw-plan/b6-review/a/recheck/zz_b6a_failchain_test.dart).
import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

/// The `Image`s under [scope] (everywhere when null) that still wait on the network: not an asset, and able to say what a failed load draws.
List<Image> pendingNetworkImages(WidgetTester tester, {Finder? scope}) => <Image>[
      for (final Image i in tester.widgetList<Image>(scope == null ? find.byType(Image) : find.descendant(of: scope, matching: find.byType(Image))))
        if (i.image is! AssetImage && i.errorBuilder != null) i,
    ];

/// The address [image] asks for, through the decode-size wrapper.
String urlOf(Image image) {
  final ImageProvider<Object> provider = image.image is ResizeImage ? (image.image as ResizeImage).imageProvider : image.image;
  if (provider is CachedNetworkImageProvider) return provider.url;
  if (provider is NetworkImage) return provider.url;
  return provider.runtimeType.toString();
}

/// What [image]'s load turns into when it fails.
Widget failed(WidgetTester tester, Image image) => image.errorBuilder!(tester.element(find.byType(Image).first), Exception('404'), null);

/// A host for what a failure draws: a [size]-square box, as the avatar's (or a photograph's) own.
Widget failureHost(Widget child, {double width = 28, double height = 28}) =>
    MaterialApp(home: Center(child: SizedBox(width: width, height: height, child: child)));

/// Fails every network `Image` under [scope] and then every one that turns up in what that drew, until none waits: [rounds] rounds at most. The
/// last round's result stays pumped in [failureHost]; the result is one line per round, for a failure message.
Future<List<String>> walkFailures(WidgetTester tester, {required Finder scope, int rounds = 4, double width = 28, double height = 28}) async {
  final List<String> steps = <String>[];
  List<Image> pending = pendingNetworkImages(tester, scope: scope);
  for (int round = 0; round < rounds && pending.isNotEmpty; round++) {
    final List<Widget> after = <Widget>[for (final Image i in pending) failed(tester, i)];
    steps.add('round $round: ${pending.map(urlOf).join(', ')} fail -> ${after.map((Widget w) => w.runtimeType).join(', ')}');
    await tester.pumpWidget(failureHost(Stack(children: after), width: width, height: height));
    pending = pendingNetworkImages(tester);
  }
  return steps;
}

/// The asset names drawn now, in paint order.
List<String> assetsDrawn(WidgetTester tester) => <String>[
      for (final Image i in tester.widgetList<Image>(find.byType(Image)))
        if (i.image is AssetImage) (i.image as AssetImage).assetName,
    ];
