// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// WHERE AN ADVERT SHOWS, IN WORDS (the owner, 27 Nov 2026, first-hand: the adverts leave the top of the home page for the
// property, goods and project boards, one after every five listings; «2-appproved» for the seven app sentences, word for
// word in .git/mokawlon-2a/ads-infeed/PLAN.md section D). The seven sentences that promised the home page now say
// «بين العقارات والمشاريع والمنتجات». Five of them are drawn by screens a widget test reaches (the form, «إعلاناتي», an
// advert's own page: sponsored_widgets_test.dart and sponsored_screens_test.dart); the other two (the «حسابي» row and the
// moderator's run sheet) are pinned here in the source they are written in, and no sentence in the app puts an advert, or
// anything else, on the home page.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

String _source(String path) => File(path).readAsStringSync();

void main() {
  test('the «حسابي» row says where an advert shows, and the moderator\'s run sheet says how long and where', () {
    final String profile = _source('lib/ui/pages/profile_page.dart');
    expect("value: 'يظهر بين العقارات والمشاريع والمنتجات',".allMatches(profile).length, 1);
    final String queue = _source('lib/ui/pages/ad_queue_api_page.dart');
    expect("note: 'يظهر الإعلان بين العقارات والمشاريع والمنتجات حتى نهاية المدة، ثم يتوقف تلقائياً.',".allMatches(queue).length, 1);
  });

  test('no sentence of the app, in any file, says «الصفحة الرئيسية» (a comment may)', () {
    final List<String> said = <String>[];
    for (final FileSystemEntity f in Directory('lib').listSync(recursive: true)) {
      if (f is! File || !f.path.endsWith('.dart')) continue;
      final List<String> lines = f.readAsLinesSync();
      for (int i = 0; i < lines.length; i++) {
        final String line = lines[i].trimLeft();
        if (line.startsWith('//')) continue;
        if (line.contains('الصفحة الرئيسية')) said.add('${f.path}:${i + 1}');
      }
    }
    expect(said, isEmpty, reason: 'the adverts are between the listings of the three boards, not on the home page');
  });
}
