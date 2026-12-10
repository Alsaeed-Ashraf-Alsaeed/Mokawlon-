// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE CHAT CARD'S THREE SEALS IN THE PHONE'S OWN FACE (pathwalk R5 A4, REVIEW S2). The first fit test measured `getSize` (the layout size, before the
// FittedBox's scale) in the TEST font, which draws every glyph a full em wide: in that face the marks' cap engages at text ×1.3 and the overflow it
// cured was the face's. On the phone's font the cap never engages (320, 360 and 400 wide, up to ×2): the seals stay 16 and the name keeps its room.
// Held here as PAINTED sizes (`getRect` applies the FittedBox's scale), in the app's own font, as contractor_card_response_words_test.dart loads it.
// Since legal issue 17 (the owner, 10 Dec 2026: «don't display the mokalwon verifcation badge only») the seals are the state's two, «نفاذ» and
// «فال»: a verified contractor's platform seal is drawn nowhere, the chat card included.
import 'dart:io' show File;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show ByteData, FontLoader;
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/chat_about_model.dart';
import 'package:real_state/data/models/chat_thread_model.dart';
import 'package:real_state/ui/widgets/chat/chat_card.dart';

const String _me = 'me', _other = 'acct-a';

ChatThreadModel _t(String name, ChatPerson person) => ChatThreadModel(
      id: 'p',
      participants: const <String>[_me, _other],
      participantNames: <String, String>{_other: name},
      participantImages: const <String, String>{_other: ''},
      lastMessageText: 'تمام، متى نوقّع العقد؟',
      lastMessageAt: DateTime.now().subtract(const Duration(minutes: 5)),
      lastMessageSender: _other,
      unread: const <String, int>{_me: 0},
      person: person,
    );

Finder _in(String key) => find.byKey(ValueKey<String>('$key-p'));

void main() {
  setUp(() async {
    final ByteData font = ByteData.sublistView(File('assets/fonts/font.ttf').readAsBytesSync());
    for (final String family in <String>['font', 'Roboto']) {
      await (FontLoader(family)..addFont(Future<ByteData>.value(font))).load();
    }
  });

  const Map<String, ChatPerson> personas = <String, ChatPerson>{
    'a verified contractor with «نفاذ» and «فال»': ChatPerson(contractor: true, verified: true, nafathVerified: true, falVerified: true, city: 'الرياض'),
    'a broker with «نفاذ» and «فال»': ChatPerson(contractor: false, nafathVerified: true, falVerified: true, city: 'الرياض'),
    'a verified contractor and no other mark': ChatPerson(contractor: true, verified: true, city: 'الرياض'),
  };
  for (final double width in <double>[320, 360, 400]) {
    for (final double scale in <double>[1.0, 1.3, 2.0]) {
      for (final MapEntry<String, ChatPerson> persona in personas.entries) {
        testWidgets('${persona.key}, ${width.toInt()} wide, text ×$scale: no platform seal, each state seal PAINTED at 16, the long name keeps its room, '
            'nothing overflows', (WidgetTester tester) async {
          tester.view.physicalSize = Size(width * 3, 800 * 3);
          tester.view.devicePixelRatio = 3;
          addTearDown(tester.view.reset);
          await tester.pumpWidget(ScreenUtilInit(
            designSize: const Size(400, 800),
            builder: (BuildContext context, Widget? _) => MaterialApp(
              builder: (BuildContext context, Widget? child) => MediaQuery(
                data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(scale)),
                child: Directionality(textDirection: TextDirection.rtl, child: child!),
              ),
              home: Scaffold(body: ListView(children: <Widget>[
                ChatCard(thread: _t('مؤسسة قمم الحديثة للمقاولات العامة والتجارة', persona.value), myPhone: _me, onTap: () {}),
              ])),
            ),
          ));
          await tester.pump();
          expect(persona.value.verified, persona.key.startsWith('a verified'), reason: 'CONTROL: the fixture says what its name says');
          expect(_in('chatCardVerified'), findsNothing, reason: 'the platform\'s seal is drawn nowhere (legal issue 17)');
          final List<String> keys = <String>[
            if (persona.value.nafathVerified) 'chatCardNafath',
            if (persona.value.falVerified) 'chatCardFal',
          ];
          expect(find.byIcon(Icons.verified).evaluate().length, keys.length, reason: 'one rosette per state seal, and none for the platform');
          final Rect card = tester.getRect(find.byType(ChatCard));
          for (final String key in keys) {
            expect(_in(key), findsOneWidget, reason: key);
            final Rect painted = tester.getRect(_in(key));
            // PAINTED, not laid out: `getSize` is the child's size before the FittedBox scales it. In the phone's face the cap never engages, so a seal is its
            // own 16 exactly: neither shrunk (a fit that was not needed) nor grown (a FittedBox under these loose constraints never grows its child, so `BoxFit.contain` is an equivalent mutant here: LESSONS 2026-11-28 #5).
            expect(painted.width, closeTo(16.r, 0.01), reason: '$key: painted $painted');
            expect(painted.height, closeTo(16.r, 0.01), reason: '$key: painted $painted');
            expect(card.contains(painted.topLeft) && card.contains(painted.bottomRight), isTrue, reason: '$key: painted $painted is outside the card $card');
          }
          // The seals stand left of the role chip and the name, in the line's order (right to left: the name, the role, then the seals).
          final List<double> x = <double>[for (final String key in keys) tester.getCenter(_in(key)).dx];
          for (int i = 1; i < x.length; i++) {
            expect(x[i - 1], greaterThan(x[i]), reason: '«نفاذ», «فال»: right to left (x: $x)');
          }
          if (x.isNotEmpty) expect(tester.getCenter(_in('chatCardRole')).dx, greaterThan(x.first), reason: 'the role chip comes before the seals');
          // The long name gives way first, and still has room to show: not squeezed to nothing by the marks.
          final Rect name = tester.getRect(_in('chatCardName'));
          expect(name.width, greaterThan(20), reason: 'the name keeps some room (painted $name): the role chip of a broker, «صاحب مشروع أو عقار», is the widest and leaves 26 at ×2 on 320');
          expect(tester.takeException(), isNull, reason: 'no overflow');
        });
      }
    }
  }
}
