// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A saved project on a row the API answered: the bookmark keys it by the API's own id, and
// «الطلبات المحفوظة» reads each such id as one D2 read through the board's seam, several at once. One
// that answers nothing is left off the page and its bookmark KEPT — D2 answers the same 404 for a
// project withdrawn and for one whose customer is suspended for a week — and so is one whose read
// failed on the way.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/logic/favourites/saved_contractors.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/saved_requests_page.dart';
import 'package:real_state/ui/widgets/request/save_request_button.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'signed_in_saved_stores_support.dart';

const String _shown = '01a0c1d2-0000-7000-8000-00000000ee01';
const String _gone = '01a0c1d2-0000-7000-8000-00000000ee02';
const String _unreachable = '01a0c1d2-0000-7000-8000-00000000ee03';

/// A row as `RequestsApi` builds one: the API's address, no customer.
AskedService _row(String id, String details) => AskedService.fromJson(<String, dynamic>{
      'apiId': id, 'customerName': '', 'customerImageUrl': '', 'customerPhone': '',
      'serviceDetails': details, 'date': '2026-09-24T10:00:00.000Z', 'location': 'الرياض',
      'isOpen': true, 'status': 'open', 'services': <String>['سباكة'],
    });

/// The board's one-project read (D2), answered from a map; an id it does not hold is not shown.
class _Cubit extends UsersCubit {
  _Cubit(this.shown);
  final Map<String, AskedService> shown;
  final List<String> read = <String>[];
  int _inFlight = 0;
  /// The most reads in flight at once: 1 if the page waits for each before the next.
  int most = 0;
  @override
  Future<AskedService?> loadBoardProject(String apiId) async {
    read.add(apiId);
    _inFlight++;
    if (_inFlight > most) most = _inFlight;
    await Future<void>.delayed(const Duration(milliseconds: 2));
    _inFlight--;
    // A read that fails on the way — the network, not the project.
    if (apiId == _unreachable) throw Exception('offline');
    return shown[apiId];
  }
}

Future<void> _pump(WidgetTester tester, Widget child, UsersCubit cubit) async {
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: BlocProvider<UsersCubit>.value(value: cubit, child: child),
      ),
    ),
  ));
  for (int i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 20));
  }
}

void main() {
  late bool wasGuest;
  late String? wasPhone;
  setUp(() async {
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    // Signed in: a guest saves nothing (the owner, 24 Nov 2026); the mirror takes everything, so no network is reached.
    isGuestUser = false;
    userPhone = kSavedTestAccount;
    SharedPreferences.setMockInitialValues(<String, Object>{});
    await signInSavedStores(<SavedIdStore>[SavedRequests.instance]);
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
    forgetSavedTestRemotes(<SavedIdStore>[SavedRequests.instance]);
  });

  testWidgets('THE BOOKMARK ON AN API ROW saves under the API\'s id, and unsaves it', (WidgetTester tester) async {
    expect(SavedRequests.idOf(_row(_shown, 'x')), _shown);
    await _pump(tester, Scaffold(body: SaveRequestButton(askedService: _row(_shown, 'x'))), _Cubit(const <String, AskedService>{}));
    expect(find.byIcon(Icons.bookmark_border), findsOneWidget, reason: 'an API row offers no bookmark');
    await tester.tap(find.byType(IconButton));
    await tester.pump();
    expect(SavedRequests.instance.all, <String>[_shown]);
    await tester.tap(find.byType(IconButton));
    await tester.pump();
    expect(SavedRequests.instance.isEmpty, isTrue);
  });

  testWidgets('«الطلبات المحفوظة» READS EACH API ID through D2, at once, shows what is shown, and KEEPS the bookmark of one not shown or not read', (WidgetTester tester) async {
    await SavedRequests.instance.save(_shown, ownerPhone: kSavedTestAccount);
    await SavedRequests.instance.save(_gone, ownerPhone: kSavedTestAccount);
    await SavedRequests.instance.save(_unreachable, ownerPhone: kSavedTestAccount);
    final _Cubit cubit = _Cubit(<String, AskedService>{_shown: _row(_shown, 'تسريب في المطبخ')});
    await _pump(tester, const SavedRequestsPage(), cubit);
    expect(cubit.read.toSet(), <String>{_shown, _gone, _unreachable}, reason: 'every saved id is one D2 read');
    expect(cubit.most, 3, reason: 'the page waited for each read before the next');
    expect(find.text('تسريب في المطبخ'), findsOneWidget, reason: 'the shown project is not on the page');
    // Nothing back may be a week's suspension, which ends on its own: the bookmark stays, here and —
    // since the store is the only way to the server's L3 — there.
    expect(SavedRequests.instance.all.toSet(), <String>{_shown, _gone, _unreachable},
        reason: 'a 404 or a failed read cost the guest their bookmark');
  });

  testWidgets("A PROJECT WHOSE CUSTOMER THE CALLER BLOCKED — D2 signed says so (W-8g) — is not drawn, and the bookmark is KEPT", (WidgetTester tester) async {
    const String blocked = '01a0c1d2-0000-7000-8000-00000000ee04';
    await SavedRequests.instance.save(_shown, ownerPhone: kSavedTestAccount);
    await SavedRequests.instance.save(blocked, ownerPhone: kSavedTestAccount);
    final AskedService ofBlocked = _row(blocked, 'مشروع عميل محظور')..customerBlockedByCaller = true;
    final _Cubit cubit = _Cubit(<String, AskedService>{_shown: _row(_shown, 'تسريب في المطبخ'), blocked: ofBlocked});
    await _pump(tester, const SavedRequestsPage(), cubit);
    expect(cubit.read.toSet(), <String>{_shown, blocked});
    expect(find.text('تسريب في المطبخ'), findsOneWidget, reason: 'the page drew, or this proves nothing');
    expect(find.text('مشروع عميل محظور'), findsNothing, reason: 'a blocked customer\'s project was shown');
    expect(SavedRequests.instance.all.toSet(), <String>{_shown, blocked}, reason: 'a block cost the bookmark');
  });
}
