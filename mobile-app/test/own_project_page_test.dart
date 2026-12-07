// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// NOTHING AN OWNER CANNOT USE ON HIS OWN ITEM, on the project page (pathwalk item 19, the property page's sibling; owner,
// 23 Nov 2026). The page already took the bookmark and the report menu off one's own project; the red «إخفاء المحتوى» a listed
// moderator is offered was still there, and would hide his own project from himself. Known as his own by the row or by the
// server's word; someone else's keeps it. The bookmark is hidden by the same two words (it was by the row alone, so a project
// opened from the board kept it once the server had said it was his), and both wait for the server's answer where the row names
// no customer, so neither is drawn for the moment before it.
import 'dart:async' show Completer;

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data.dart' show ModeratorSession;
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser;
import 'package:real_state/ui/pages/full_asked_service_page.dart';
import 'package:real_state/ui/widgets/moderation/moderation_menu.dart' show ModerationMenu;
import 'package:real_state/ui/widgets/moderator_takedown.dart' show ModeratorTakedownButton;
import 'package:real_state/ui/widgets/own_content_banner.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053', _stranger = '+966552160051';

const Key _takedown = ValueKey<String>('moderator-takedown');
final Finder _bookmark = find.byTooltip('حفظ الطلب');

AskedService _row({String customer = '', String customerName = '', String posterFirstName = 'سلطان'}) => AskedService.fromJson(<String, dynamic>{
      'apiId': '01a0c1d2-0000-7000-8000-00000000f001', 'customerName': customerName, 'customerImageUrl': '', 'customerPhone': customer,
      'date': DateTime.now().toUtc().subtract(const Duration(hours: 3)).toIso8601String(),
      'isOpen': true, 'status': 'open', 'location': 'الرياض', 'projectType': 'bathroom', 'contractScope': 'supplyAndInstall',
      'serviceDetails': 'ترميم حمامين', 'services': <String>['سباك'], 'applicationsCount': 0, 'views': 1, 'images': <String>[],
      'posterFirstName': posterFirstName,
    });

class _Cubit extends UsersCubit {
  _Cubit({required this.serverSaysMine, this.ownsGate}) {
    currentUserModel = UserModel.fromJson(<String, dynamic>{'apiId': 'c1', 'name': 'مستخدم', 'phone': _me, 'wasCustomer': true});
  }
  final bool serverSaysMine;
  final Completer<bool>? ownsGate;
  @override
  String get phone => _me;
  @override
  Future<AskedService?> loadBoardProject(String apiId) async => null;
  @override
  Future<void> registerAskedServiceView(AskedService askedService) async {}
  @override
  Future<bool> ownsRequestOnServer(String apiId) async => ownsGate == null ? serverSaysMine : await ownsGate!.future;
  @override
  Future<bool> refreshProjectState(AskedService askedService) async => false;
}

Future<void> _pump(WidgetTester tester, AskedService row, {bool serverSaysMine = false, Completer<bool>? ownsGate}) async {
  tester.view.physicalSize = const Size(411 * 3, 2400);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  // A new tree each time: a second pump in one test would otherwise keep the first one's cubit.
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(MultiBlocProvider(
    providers: <BlocProvider<dynamic>>[
      BlocProvider<UsersCubit>(create: (_) => _Cubit(serverSaysMine: serverSaysMine, ownsGate: ownsGate)),
      BlocProvider<ChatCubit>(create: (_) => ChatCubit()),
    ],
    child: ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(textDirection: TextDirection.rtl, child: FullAskedServcePoge(key: UniqueKey(), askedService: row)),
      ),
    ),
  ));
  for (int i = 0; i < 5; i++) {
    await tester.pump(const Duration(milliseconds: 200));
  }
}

void main() {
  late bool wasGuest;
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    wasGuest = isGuestUser;
    isGuestUser = false;
    ModeratorSession.instance.standing(listed: true, elevated: false);
  });
  tearDown(() {
    isGuestUser = wasGuest;
    ModeratorSession.instance.forget();
  });

  testWidgets('CONTROL: someone else\'s project (a board\'s row) has «إخفاء المحتوى» for a listed moderator', (WidgetTester tester) async {
    await _pump(tester, _row());
    expect(find.byKey(_takedown), findsOneWidget);
    expect(find.byType(OwnContentBanner), findsNothing);
    // N4 (the walk of 7 Dec 2026): a PROJECT's box says the reason reaches «صاحب المشروع», never the adverts' «صاحب الإعلان».
    expect(tester.widget<ModeratorTakedownButton>(find.byType(ModeratorTakedownButton)).reasonLabel, 'سبب الإخفاء (يصل لصاحب المشروع)');
  });

  testWidgets('N6 (the walk of 7 Dec 2026): the block box names the poster as the page does — the customer\'s name where the row carries one, '
      'else the poster\'s first name; never the job, and «حظر هذا الحساب» only where there is no name at all', (WidgetTester tester) async {
    ModeratorSession.instance.forget();
    String named() => tester.widget<ModerationMenu>(find.byType(ModerationMenu)).authorName;
    await _pump(tester, _row());
    expect(named(), 'سلطان', reason: 'a board\'s row: no customer name, the poster\'s first name');
    await _pump(tester, _row(customerName: 'سلطان العتيبي'));
    expect(named(), 'سلطان العتيبي', reason: 'the moderators\' row names the customer');
    await _pump(tester, _row(posterFirstName: ''));
    expect(named(), '', reason: 'no name: the box says «حظر هذا الحساب», never the trades the heading falls back to');
  });

  testWidgets('CONTROL: a viewer who is no moderator has none', (WidgetTester tester) async {
    ModeratorSession.instance.forget();
    await _pump(tester, _row());
    expect(find.byKey(_takedown), findsNothing);
  });

  testWidgets('one\'s OWN project, by the row (its customer is the viewer): no «إخفاء المحتوى» though he is a listed moderator',
      (WidgetTester tester) async {
    await _pump(tester, _row(customer: _me));
    expect(find.byType(OwnContentBanner), findsOneWidget, reason: 'it is read as his own');
    expect(find.byKey(_takedown), findsNothing);
  });

  testWidgets('one\'s OWN project, by the server\'s word (the board\'s row names no customer): no «إخفاء المحتوى»',
      (WidgetTester tester) async {
    await _pump(tester, _row(), serverSaysMine: true);
    expect(find.byType(OwnContentBanner), findsOneWidget);
    expect(find.byKey(_takedown), findsNothing);
  });

  testWidgets('CONTROL: another customer\'s own-looking row (a different phone) is not his', (WidgetTester tester) async {
    await _pump(tester, _row(customer: _stranger));
    expect(find.byKey(_takedown), findsOneWidget);
  });
  testWidgets('the bookmark: someone else\'s project (a board\'s row) has it; one\'s OWN, by the server\'s word, has none',
      (WidgetTester tester) async {
    await _pump(tester, _row());
    expect(_bookmark, findsOneWidget, reason: 'CONTROL: a stranger\'s project can be kept for tomorrow\'s quoting');
    await _pump(tester, _row(), serverSaysMine: true);
    expect(find.byType(OwnContentBanner), findsOneWidget);
    expect(_bookmark, findsNothing, reason: 'bookmarking your own project is nonsense — the server said it is his');
  });

  testWidgets('the bookmark: one\'s OWN project, by the row, has none either', (WidgetTester tester) async {
    await _pump(tester, _row(customer: _me));
    expect(_bookmark, findsNothing);
  });

  testWidgets('a project opened from the board (the row names no customer): neither the bookmark nor «إخفاء المحتوى» until the server '
      'answers; «no» draws both, «yes» draws neither', (WidgetTester tester) async {
    final Completer<bool> gate = Completer<bool>();
    await _pump(tester, _row(), ownsGate: gate);
    expect(_bookmark, findsNothing, reason: 'not known yet whose it is');
    expect(find.byKey(_takedown), findsNothing);
    gate.complete(false);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));
    expect(_bookmark, findsOneWidget);
    expect(find.byKey(_takedown), findsOneWidget);

    final Completer<bool> yes = Completer<bool>();
    await _pump(tester, _row(), ownsGate: yes);
    yes.complete(true);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));
    expect(_bookmark, findsNothing);
    expect(find.byKey(_takedown), findsNothing);
  });

  testWidgets('the hold ends by itself when the server is silent: drawn as for a stranger\'s at 3 s; a late «yes» takes both away',
      (WidgetTester tester) async {
    final Completer<bool> gate = Completer<bool>();
    await _pump(tester, _row(), ownsGate: gate);
    await tester.pump(const Duration(milliseconds: 1500));
    expect(_bookmark, findsNothing, reason: 'inside the hold (the pump above took a second of it)');
    expect(find.byKey(_takedown), findsNothing);
    await tester.pump(const Duration(seconds: 2));
    await tester.pump();
    expect(_bookmark, findsOneWidget, reason: 'a dead network must not hold a stranger\'s project back for the client\'s 20 s');
    expect(find.byKey(_takedown), findsOneWidget);
    gate.complete(true);
    await tester.pump(const Duration(milliseconds: 200));
    expect(_bookmark, findsNothing);
    expect(find.byKey(_takedown), findsNothing);
  });

  testWidgets('a guest has nothing of his own to wait for: the bookmark is drawn at once', (WidgetTester tester) async {
    isGuestUser = true;
    ModeratorSession.instance.forget();
    final Completer<bool> gate = Completer<bool>();
    await _pump(tester, _row(), ownsGate: gate);
    expect(_bookmark, findsOneWidget);
  });
}
