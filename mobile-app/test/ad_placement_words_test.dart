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
// anything else, on the home page (the old approval notice's builder, which nothing calls, says it between the listings too).
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/notifications/notification_events.dart';

String _source(String path) => File(path).readAsStringSync();

void main() {
  test('the «حسابي» row says where an advert shows, and the moderator\'s run sheet says how long and where', () {
    final String profile = _source('lib/ui/pages/profile_page.dart');
    expect("value: 'يظهر بين العقارات والمشاريع والمنتجات',".allMatches(profile).length, 1);
    final String queue = _source('lib/ui/pages/ad_queue_api_page.dart');
    expect("note: 'يظهر الإعلان بين العقارات والمشاريع والمنتجات حتى نهاية المدة، ثم يتوقف تلقائيًا.',".allMatches(queue).length, 1);
  });

  test('the approval notice\'s builder says where an advert shows, as the server\'s notice does (0522)', () {
    final NotificationEvent approved = NotificationEvents.sponsoredAdApproved(adId: 'a1', title: 'مقاول تشطيبات');
    expect(approved.body, 'إعلانك "مقاول تشطيبات" ظاهر الآن بين العقارات والمشاريع والمنتجات');
  });

  test('no sentence of the app, in any file, says «الصفحة الرئيسية» (a comment may), even split over two string literals', () {
    // Each file's code lines with the neighbouring string literals joined (`'… الصفحة '` newline `'الرئيسية'` is one
    // sentence to the person reading it), so a sentence cut across lines cannot pass.
    final RegExp adjacent = RegExp('[\'"]\\s*\\n\\s*[\'"]');
    final List<String> said = <String>[];
    for (final FileSystemEntity f in Directory('lib').listSync(recursive: true)) {
      if (f is! File || !f.path.endsWith('.dart')) continue;
      final String code = f.readAsLinesSync().where((String l) => !l.trimLeft().startsWith('//')).join('\n');
      if (code.replaceAll(adjacent, '').contains('الصفحة الرئيسية')) said.add(f.path);
    }
    expect(said, isEmpty, reason: 'the adverts are between the listings of the three boards, not on the home page');
  });
}
