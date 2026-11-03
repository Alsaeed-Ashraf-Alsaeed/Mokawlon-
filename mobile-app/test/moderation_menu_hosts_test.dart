// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The report-and-block ⋮ is drawn where it can be seen. Its default was white, and four hosts
// that draw it on a light surface took the default — the chat room's app bar, a project's app
// bar, a quote card, a review card — so the one door to block or report there was invisible
// (found on a device, 29 Oct, dev32: the room's «خيارات» at the app bar's corner, white on
// white, opening when tapped). The default is now the text colour, and the hosts that draw it
// over a photograph or a dark disc pass white.
//
// Every host is listed below with the colour it draws the ⋮ in, read from the surface it sits
// on, so a new host fails here until someone has looked at its background.
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/content_report_model.dart';
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/ui/widgets/moderation/moderation_menu.dart';

/// Every ModerationMenu in lib/, by file, with the `iconColor` each call passes (null: the
/// default), and the surface it is drawn on.
const Map<String, List<String?>> _hosts = <String, List<String?>>{
  // light: the white app bar, as the back arrow and the name in AppTheme.textPrimary
  'lib/ui/pages/chat_room_page.dart': <String?>[null],
  // light: the white app bar, beside the owner's edit and delete in AppTheme.textPrimary
  'lib/ui/pages/full_asked_service_page.dart': <String?>[null],
  // light: a quote's white card
  'lib/ui/widgets/applications_section.dart': <String?>[null],
  // light: a review's card
  'lib/ui/widgets/reviews/review_widgets.dart': <String?>[null],
  // light: the white app bar
  'lib/ui/pages/each_worker_page.dart': <String?>['Colors.black87'],
  'lib/ui/pages/listing_page.dart': <String?>['AppTheme.textPrimary'],
  'lib/ui/pages/property_page.dart': <String?>['AppTheme.textPrimary'],
  'lib/ui/pages/sponsored_ad_page.dart': <String?>['AppTheme.textPrimary'],
  // dark: over the photograph, beside a white back arrow
  'lib/ui/pages/idea_photo_page.dart': <String?>['Colors.white'],
};

/// Each `ModerationMenu(` call in [source], to its closing parenthesis.
List<String> _calls(String source) {
  final List<String> calls = <String>[];
  int from = 0;
  while (true) {
    final int at = source.indexOf('ModerationMenu(', from);
    if (at < 0) return calls;
    int depth = 0;
    int i = at + 'ModerationMenu'.length;
    for (; i < source.length; i++) {
      if (source[i] == '(') depth++;
      if (source[i] == ')' && --depth == 0) break;
    }
    calls.add(source.substring(at, i + 1));
    from = i + 1;
  }
}

Future<void> _menu(WidgetTester tester, {Color? iconColor}) => tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Scaffold(
          body: ModerationMenu(
            // The menu names an author by the API's account; with none it draws nothing.
            authorPhone: '',
            authorId: '01a0c1d2-0000-7000-8000-0000000000e1',
            authorName: 'مقاول',
            kind: ReportedContentKind.chatMessage,
            iconColor: iconColor,
          ),
        ),
      ),
    ));

void main() {
  testWidgets('unset, the ⋮ is drawn in the text colour', (WidgetTester tester) async {
    await _menu(tester);
    expect(tester.widget<Icon>(find.byIcon(Icons.more_vert)).color, AppTheme.textPrimary);
  });

  testWidgets('a host that asks for white gets white', (WidgetTester tester) async {
    await _menu(tester, iconColor: Colors.white);
    expect(tester.widget<Icon>(find.byIcon(Icons.more_vert)).color, Colors.white);
  });

  test('every host draws the ⋮ in the colour listed for its surface, and none is left unlisted', () {
    final Map<String, List<String?>> found = <String, List<String?>>{};
    final List<File> files = Directory('lib')
        .listSync(recursive: true)
        .whereType<File>()
        .where((File f) => f.path.endsWith('.dart'))
        .toList();
    for (final File file in files) {
      final String path = file.path.replaceAll(r'\', '/');
      // The class's own constructor is the definition, not a host.
      if (path.endsWith('ui/widgets/moderation/moderation_menu.dart')) continue;
      for (final String call in _calls(file.readAsStringSync())) {
        final RegExpMatch? colour = RegExp(r'iconColor:\s*([^,\n]+)').firstMatch(call);
        (found[path] ??= <String?>[]).add(colour?.group(1)?.trim());
      }
    }
    // The control: the scan finds a call where one is known to be.
    expect(found['lib/ui/pages/chat_room_page.dart'], isNotNull, reason: 'the scan finds no call at all');
    expect(found, _hosts);
  });
}
