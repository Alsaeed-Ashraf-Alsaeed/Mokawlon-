// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A cap on typed text cuts between characters as a reader sees them, never inside one: `cutText`, and
// each place that cuts a title, a note, a message, a notification or a label through it — called the
// way that place calls it.
import 'package:flutter/widgets.dart' show StringCharacters;
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/idea_model.dart';
import 'package:real_state/data/models/project_plan_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/data/notifications/notification_events.dart';
import 'package:real_state/data/text_cut.dart';
import 'package:real_state/logic/favourites/bid_defaults.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/widgets/applications_section.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// No surrogate without its partner: what UTF-8 can write as it was typed.
bool _whole(String s) {
  for (int i = 0; i < s.length; i++) {
    final int unit = s.codeUnitAt(i);
    if (unit >= 0xDC00 && unit <= 0xDFFF) return false;
    if (unit >= 0xD800 && unit <= 0xDBFF) {
      if (i + 1 >= s.length) return false;
      final int next = s.codeUnitAt(i + 1);
      if (next < 0xDC00 || next > 0xDFFF) return false;
      i++;
    }
  }
  return true;
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('cutText', () {
    test('within the cap, the text as it is; over it, cut to the cap', () {
      expect(cutText('abc', 5), 'abc');
      expect(cutText('abc', 3), 'abc');
      expect(cutText('abcdef', 3), 'abc');
      expect(cutText('abc', 0), '');
    });

    test('AN EMOJI ACROSS THE CAP is left out whole, not kept as its first half', () {
      expect('ab😀'.length, 4);
      expect(cutText('ab😀', 3), 'ab', reason: "substring(0, 3) keeps the emoji's first half, alone");
      expect(cutText('ab😀', 4), 'ab😀');
      expect(cutText('ab😀cd', 4), 'ab😀');
      expect(cutText('😀😀', 1), '');
      expect(cutText('😀😀', 3), '😀');
    });

    test('A CHARACTER OF SEVERAL CODE POINTS across the cap is left out whole: a flag, a family, a letter and its marks', () {
      expect(cutText('ab🇸🇦', 4), 'ab', reason: 'substring keeps the first regional letter, a different picture');
      expect(cutText('ab🇸🇦', 6), 'ab🇸🇦');
      expect(cutText('a👨‍👩‍👧', 5), 'a', reason: 'substring keeps the first member of the family');
      expect(cutText('ابَّ', 3), 'ا', reason: 'substring keeps the letter with only one of its two marks');
    });

    test('at every cap: whole characters from the start, never longer than the cap, and the next one would not fit', () {
      const String text = 'عa😀ب🇸🇦بَّ👨‍👩‍👧c';
      final List<String> characters = text.characters.toList();
      for (int max = 0; max <= text.length + 1; max++) {
        final String cut = cutText(text, max);
        expect(_whole(cut), isTrue, reason: 'cap $max');
        expect(cut.length, lessThanOrEqualTo(max), reason: 'cap $max');
        final int taken = cut.characters.length;
        expect(characters.take(taken).join(), cut, reason: 'cap $max: whole characters from the start');
        if (taken < characters.length) {
          expect(cut.length + characters[taken].length, greaterThan(max), reason: 'cap $max: the next one fits');
        }
      }
    });
  });

  group('every cut of typed text goes through it', () {
    test("a book's title (60) and a saved photo's note (200)", () {
      final String title = Ideabook.cleanTitle('${'ع' * 59}😀😀');
      expect(title, 'ع' * 59);
      expect(_whole(title), isTrue);
      expect(Ideabook.cleanTitle('${'ع' * 58}😀😀'), '${'ع' * 58}😀', reason: 'the control: an emoji inside the cap is kept');
      final String note = Ideabook.cleanNote('${'ن' * 199}😀');
      expect(note, 'ن' * 199);
      expect(_whole(note), isTrue);
    });

    test("a contractor's default offer message (500)", () async {
      SharedPreferences.setMockInitialValues(<String, Object>{});
      await BidDefaults.instance.save(message: '${'م' * 499}😀', materials: QuoteMaterials.unspecified);
      expect(BidDefaults.instance.message, 'م' * 499);
      expect(_whole(BidDefaults.instance.message), isTrue);
    });

    test("a notification's excerpt (here a reply, 60)", () {
      final String body = NotificationEvents.reviewReplied(
        contractorName: 'مؤسسة الاختبار',
        // Declared in backend/etl/fixtures/known-numbers.txt.
        contractorPhone: '+966552160052',
        reply: '${'ر' * 59}😀 بعده',
      ).body;
      expect(body, endsWith('${'ر' * 59}...'));
      expect(_whole(body), isTrue);
    });

    test("an offer card's line (120) and a finished job's stored title (60)", () {
      expect(UsersCubit.excerptOf('${'ع' * 119}😀 بعده'), '${'ع' * 119}...');
      expect(UsersCubit.excerptOf('${'ع' * 59}😀 بعده', max: 60), '${'ع' * 59}...');
      expect(_whole(UsersCubit.excerptOf('${'ع' * 59}😀 بعده', max: 60)), isTrue);
    });

    test("a project stage's note and a quote round's note (280), read from their documents", () {
      final String stage = ProjectStage.fromJson(<String, dynamic>{'title': 'الأساسات', 'note': '${'ن' * 279}😀'}).note;
      expect(stage, 'ن' * 279);
      // price talks (owner 18 Nov): a round's message is counted in CODE POINTS, as the round door counts it (0489's
      // round_note_long): 279 letters and an emoji are 280 and kept whole; a flag is two, so 281, and cut whole.
      final String round = QuoteRound.fromJson(<String, dynamic>{'note': '${'ن' * 279}😀'}).note;
      expect(round, '${'ن' * 279}😀');
      expect(clampRoundNote('  ${'ن' * 279}🇸🇦 '), 'ن' * 279);
    });

    test("a project's label over its chats (80)", () {
      expect(projectLabelOf('${'ع' * 79}😀 بعده'), '${'ع' * 79}...');
      expect(projectLabelOf('  قصيرة\n  جداً '), 'قصيرة جداً');
    });
  });

  group("a cap counted in CODE POINTS, as the server counts a review's words", () {
    test('codePointCount: an emoji is one, a letter with its mark is two, a flag and a skin tone are two', () {
      expect(codePointCount(''), 0);
      expect(codePointCount('abc'), 3);
      expect(codePointCount('😀'), 1, reason: 'two UTF-16 units, one code point');
      expect(codePointCount('بَ'), 2, reason: 'one letter to a reader, two code points');
      expect(codePointCount('🇸🇦'), 2);
      expect(codePointCount('👍🏽'), 2);
    });

    test('cutTextToCodePoints: the cap holds in code points and never splits a letter', () {
      expect(cutTextToCodePoints('abc', 5), 'abc');
      expect(cutTextToCodePoints('abcdef', 4), 'abcd');
      expect(cutTextToCodePoints('بَ' * 300, 400), 'بَ' * 200, reason: '600 code points make 200 letters at 400');
      expect(cutTextToCodePoints('${'ا' * 399}👍🏽', 400), 'ا' * 399, reason: 'the two-code-point character across the cap is left out whole');
      expect(cutTextToCodePoints('${'ا' * 398}👍🏽', 400), '${'ا' * 398}👍🏽', reason: 'exactly 400 is kept');
      expect(cutTextToCodePoints('😀' * 450, 400), '😀' * 400, reason: 'by UTF-16 units it would stop at 200');
      expect(_whole(cutTextToCodePoints('${'ع' * 399}😀😀', 400)), isTrue);
      expect(cutTextToCodePoints('🇸🇦' * 3, 5), '🇸🇦' * 2, reason: 'a flag is two code points, never one regional letter alone');
    });
  });
}
