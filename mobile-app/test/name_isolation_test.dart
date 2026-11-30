// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// offrw's small batch, A-NAME (B6b-hire N-3): a name such as «Al Waha Contracting & Maintenance Est.» was interpolated BARE into four Arabic
// sentences, so its closing full stop was drawn at the wrong end of the Latin run («… Al Waha Contracting & .Maintenance Est بمبلغ» in the
// phone-face render RF1c-longest-720x1480@2-x1.3). The four builders in `applications_section.dart` now trim the name and wrap it as ONE isolate,
// U+2068 … U+2069, and say nothing at all for a name that is empty:
//   * `hireConfirmLine` (both branches: with a price, and with none), `rejectConfirmLine`, `closeSentLine` and `cancelProjectWarning`;
//   * `cancelProjectWarning`'s «المقاول» for a quote that names nobody stays bare: there is no name to isolate.
//
// The expectations below are SPELLED with the escapes U+2068 and U+2069 and never built with `isolated()`: an expectation derived from the code under
// test would stay green with the isolate taken out of it.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/ui/widgets/applications_section.dart';

const String _fsi = '\u2068';
const String _pdi = '\u2069';

/// The name the render RF1c showed wrong, and an Arabic one, so the isolate is shown to be said whatever the script.
const String _latin = 'Al Waha Contracting & Maintenance Est.';
const String _arabic = 'مؤسسة الواحة';

ServiceApplication _offer(String name, {num price = 40000}) => ServiceApplication(
    contractorPhone: '', contractorName: name, contractorImageUrl: '', message: '', date: '', price: price);

/// The four sentences by name, each as a function of the contractor's name alone. `hireConfirmLine` is held in both of its branches.
final Map<String, String Function(String)> _builders = <String, String Function(String)>{
  'hireConfirmLine (a price)': (String n) => hireConfirmLine(_offer(n), opensChat: true),
  'hireConfirmLine (no price)': (String n) => hireConfirmLine(_offer(n, price: 0), opensChat: true),
  'rejectConfirmLine': rejectConfirmLine,
  'closeSentLine': closeSentLine,
  'cancelProjectWarning': cancelProjectWarning,
};

int _count(String text, String part) => part.allMatches(text).length;

void main() {
  group('N1: a name is said as ONE isolate, trimmed, in all four sentences', () {
    for (final MapEntry<String, String Function(String)> b in _builders.entries) {
      test('${b.key}: a Latin name, an Arabic name, a name with spaces round it', () {
        for (final String name in <String>[_latin, _arabic]) {
          final String said = b.value(name);
          expect(_count(said, '$_fsi$name$_pdi'), 1, reason: '${b.key}: «$name» is said once, as one isolate: $said');
          expect(_count(said, _fsi), 1, reason: '${b.key}: one opening mark in all: $said');
          expect(_count(said, _pdi), 1, reason: '${b.key}: one closing mark in all: $said');
          expect(said.replaceFirst('$_fsi$name$_pdi', ''), isNot(contains(name)), reason: '${b.key}: the name is said nowhere else');
        }
        // Spaces round the name are trimmed BEFORE the isolate, in all four (the review's LOW-4): never a space inside the marks.
        final String spaced = b.value('  $_latin \n');
        expect(_count(spaced, '$_fsi$_latin$_pdi'), 1, reason: '${b.key}: trimmed, then isolated: $spaced');
        expect(spaced, isNot(contains('$_fsi ')), reason: '${b.key}: no space after the opening mark');
        expect(spaced, isNot(contains(' $_pdi')), reason: '${b.key}: no space before the closing mark');
        expect(spaced, b.value(_latin), reason: '${b.key}: «  name  » says what «name» says');
      });

      test('${b.key}: a name that is already isolated is isolated once more (nested isolates, harmless), never trimmed away', () {
        const String once = '$_fsi$_latin$_pdi';
        final String said = b.value(once);
        expect(said.contains('$_fsi$once$_pdi'), isTrue, reason: '${b.key}: wrapped again: $said');
        expect(_count(said, _fsi), 2, reason: '${b.key}: two opening marks, the name\'s own and the sentence\'s: $said');
        expect(_count(said, _pdi), 2, reason: '${b.key}: two closing marks: $said');
      });
    }

    test('the four sentences keep every word round the name, byte for byte (a mark added, nothing else moved)', () {
      expect(hireConfirmLine(_offer('x'), opensChat: true), 'سيتم قبول عرض ${_fsi}x$_pdi بمبلغ 40,000 ريال، وفتح محادثة بينكما.');
      expect(hireConfirmLine(_offer('x'), opensChat: false), 'سيتم قبول عرض ${_fsi}x$_pdi بمبلغ 40,000 ريال.');
      expect(hireConfirmLine(_offer('x', price: 0), opensChat: true), 'سيتم قبول عرض ${_fsi}x$_pdi وفتح محادثة بينكما.');
      expect(hireConfirmLine(_offer('x', price: 0), opensChat: false), 'سيتم قبول عرض ${_fsi}x$_pdi.');
      expect(
          rejectConfirmLine('x'),
          'سيتم رفض عرض ${_fsi}x$_pdi وإبلاغه بذلك، ويُغلق العرض: لا يمكن للمقاول تعديله أو إرسال عرض آخر على مشروعك، '
          'ولا يمكنك دعوته إليه مرة أخرى. ويبقى مشروعك مفتوحًا لبقية العروض. هل تريد المتابعة؟');
      expect(closeSentLine('x'), 'تم إرسال طلب الإغلاق إلى ${_fsi}x$_pdi');
      expect(cancelProjectWarning('x'),
          'انتبه: قبلت عرض ${_fsi}x$_pdi. إذا ألغيت المشروع يتوقف العمل معه نهائيًا، ويصله إشعار بذلك، ولا يمكن إعادة فتح المشروع.');
    });
  });

  group('N2 (denial): a name that is empty or blank gets NO isolate', () {
    for (final MapEntry<String, String Function(String)> b in _builders.entries) {
      test('${b.key}: an empty name and a blank one carry no pair of invisible marks round nothing', () {
        for (final String name in <String>['', ' ', ' \t\n ']) {
          final String said = b.value(name);
          expect(said, isNot(contains(_fsi)), reason: '${b.key}: «${name.length}» blank characters: no opening mark: $said');
          expect(said, isNot(contains(_pdi)), reason: '${b.key}: no closing mark: $said');
        }
      });
    }

    test('«المقاول» is cancelProjectWarning\'s word for a quote that names nobody, said bare', () {
      for (final String name in <String>['', ' ', '   ']) {
        expect(cancelProjectWarning(name),
            'انتبه: قبلت عرض المقاول. إذا ألغيت المشروع يتوقف العمل معه نهائيًا، ويصله إشعار بذلك، ولا يمكن إعادة فتح المشروع.');
      }
    });
  });

  group('N3: where the name\'s full stop is DRAWN (the engine under flutter_test lays out right-to-left text as the phone does)', () {
    /// The box of the character at [index] in [text] laid out right to left on one line, as the sentence's dialog or toast does.
    TextBox boxAt(String text, int index) {
      final TextPainter painter = TextPainter(
        text: TextSpan(text: text, style: const TextStyle(fontSize: 14)),
        textDirection: TextDirection.rtl,
      )..layout(maxWidth: 10000);
      final List<TextBox> boxes = painter.getBoxesForSelection(TextSelection(baseOffset: index, extentOffset: index + 1));
      expect(boxes, hasLength(1), reason: 'one box for one character at $index of «$text»');
      return boxes.single;
    }

    for (final MapEntry<String, String Function(String)> b in _builders.entries) {
      test('${b.key}: isolated, the stop is drawn straight after the name\'s last letter; bare, it is drawn at the other end of the run', () {
        final String said = b.value(_latin);
        // Isolated: the stop is the name's last character, and the last letter ‹t› is the one before it.
        final int stop = said.indexOf('$_fsi$_latin$_pdi') + 1 + _latin.length - 1;
        expect(said[stop], '.', reason: 'the index is the name\'s own full stop: $said');
        final TextBox isolatedStop = boxAt(said, stop);
        final TextBox isolatedLetter = boxAt(said, stop - 1);
        expect(isolatedStop.left, closeTo(isolatedLetter.right, 0.01), reason: '${b.key}: the stop follows the letter it ends: $said');

        // CONTROL: the very same sentence with its marks taken out. The engine moves the stop to the wrong side of the Latin run, so the
        // assertion above is not vacuous (a probe that cannot fail proves nothing).
        final String bare = said.replaceAll(_fsi, '').replaceAll(_pdi, '');
        final int bareStop = bare.indexOf(_latin) + _latin.length - 1;
        expect(bare[bareStop], '.', reason: bare);
        final TextBox bareStopBox = boxAt(bare, bareStop);
        final TextBox bareLetter = boxAt(bare, bareStop - 1);
        expect(bareStopBox.left, lessThan(bareLetter.left), reason: '${b.key}: CONTROL, bare: the stop is left of the whole run: $bare');
      });
    }
  });
}
