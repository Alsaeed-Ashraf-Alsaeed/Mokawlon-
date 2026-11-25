// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The offer card's heading in the customer's right-to-left page (offrw B6b; the B6 re-check's NIT, reviewer B): a Latin name that ends in a full stop,
// «Al Waha Contracting & Maintenance Est.», drew «.Al Waha … Est» with the stop at the wrong end, because a neutral character at the end of a line takes
// the page's direction. The name is an isolate now (U+2068…U+2069), as the path's writer names are (B6), so the stop stays at the end of the name.
// What is held is where the glyphs go (the paragraph's own boxes), not only which characters the Text carries.
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/widgets/quotes/quote_terms.dart' as terms;

import 'schedule_support.dart';

// The heading is one line cut with an ellipsis, and the test font draws every letter as a full square, wider than any phone's: a name short enough to be
// drawn whole here is the one whose stop can be placed. The long one is held as a string below, and drawn in the phone's own fonts in the renders.
const String _latin = 'Al Waha Est.';
const String _long = 'Al Waha Contracting & Maintenance Est.';

void main() {
  late bool wasGuest;
  late String? wasPhone;
  late DateTime Function() wasNow;
  setUp(() {
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    wasNow = terms.quoteNow;
    isGuestUser = false;
    terms.quoteNow = () => schedNow;
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
    terms.quoteNow = wasNow;
  });

  Future<void> card(WidgetTester tester, String name) async {
    userPhone = schedCustomer;
    final Map<String, dynamic> offer = schedOffer(stages: false)..['contractorName'] = name;
    await schedPump(tester, schedOwnProject(), SchedCubit(SchedStore(offer), schedCustomer));
  }

  Finder heading(String name) => find.byWidgetPredicate((Widget w) => w is Text && (w.data ?? '').contains(name));

  /// Where the glyph at [at] of the heading's text is drawn: the left edge of its box.
  double leftOf(WidgetTester tester, Finder f, int at) {
    final RenderParagraph p = tester.renderObject<RenderParagraph>(f);
    return p.getBoxesForSelection(TextSelection(baseOffset: at, extentOffset: at + 1)).single.left;
  }

  testWidgets('A LATIN NAME that ends in a full stop keeps the stop at ITS END: the stop is drawn to the right of the name\'s last letter, not before its first', (tester) async {
    await card(tester, _latin);
    final Finder f = heading('Al Waha');
    expect(f, findsOneWidget);
    expect(tester.renderObject<RenderParagraph>(f).didExceedMaxLines, isFalse, reason: 'CONTROL: the name is drawn whole, so every letter has a box');
    final String text = tester.widget<Text>(f).data!;
    final int stop = text.lastIndexOf('.'), first = text.indexOf('A'), last = text.lastIndexOf('t');
    expect(leftOf(tester, f, stop), greaterThan(leftOf(tester, f, last)), reason: 'the stop follows «Est» in the name\'s own direction');
    expect(leftOf(tester, f, stop), greaterThan(leftOf(tester, f, first)), reason: 'and it is not drawn before «Al»');
  });

  testWidgets('THE HEADING IS THE NAME AS AN ISOLATE: U+2068, the name, U+2069 — an Arabic name too, which reads as before', (tester) async {
    await card(tester, _long);
    expect(tester.widget<Text>(heading('Al Waha')).data, '\u2068$_long\u2069');
    await card(tester, 'مؤسسة النور للمقاولات');
    expect(tester.widget<Text>(heading('مؤسسة النور')).data, '\u2068مؤسسة النور للمقاولات\u2069');
  });

  // N-2 of the B6b review: a Latin name too long for the line was cut with its ellipsis at the LEFT, beside «Al», because the paragraph was right to left. The
  // heading takes the direction of the name's own first letter.
  testWidgets('A LONG LATIN NAME is cut at its END: laid out left to right, its first letter is at the paragraph\'s left edge and the ellipsis follows the last visible one', (tester) async {
    await card(tester, _long);
    final Finder f = heading('Al Waha');
    expect(tester.widget<Text>(f).textDirection, TextDirection.ltr, reason: 'the direction of the name\'s first letter');
    final RenderParagraph p = tester.renderObject<RenderParagraph>(f);
    expect(p.didExceedMaxLines, isTrue, reason: 'CONTROL: the name is too long for the line, so it is cut');
    final String text = tester.widget<Text>(f).data!;
    final int first = text.indexOf('A');
    expect(leftOf(tester, f, first), lessThan(2), reason: 'at the left edge (it sat a whole ellipsis, about 15 px, to the right of it when the ellipsis was at the left)');
    expect(leftOf(tester, f, first + 1), greaterThan(leftOf(tester, f, first)), reason: 'and the letters run left to right from there');
  });

  testWidgets('A LONG ARABIC NAME and a short one keep the page\'s direction: right to left, as before', (tester) async {
    const String name = 'مؤسسة النور الحديثة للمقاولات العامة والتشطيبات الداخلية والخارجية';
    await card(tester, name);
    expect(tester.widget<Text>(heading('مؤسسة النور')).textDirection, TextDirection.rtl);
    await card(tester, 'شركة الإتقان');
    expect(tester.widget<Text>(heading('شركة الإتقان')).textDirection, TextDirection.rtl);
    await card(tester, '1234');
    expect(tester.widget<Text>(heading('1234')).textDirection, TextDirection.rtl, reason: 'a name with no letter keeps the page\'s direction');
  });
}
