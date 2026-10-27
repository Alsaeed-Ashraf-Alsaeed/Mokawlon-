// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A saved contractor on a row the API answered: the heart keys it by the API's own id — a directory
// card has no phone, and a profile's phone is not what L2 takes — and «المفضلة» reads each such id as
// one C2 read (`loadProfile`), several at once. One that answers nothing is left off the page and its
// heart KEPT — C2 answers the same 404 for a deleted account and for one suspended for a week — as is
// one whose read failed on the way; one blocked by the phone the profile publishes is skipped. A
// Firestore id (a phone) still reads Firestore's way.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/blocked_remote.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/favourites/saved_contractors.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser;
import 'package:real_state/ui/pages/saved_contractors_page.dart';
import 'package:real_state/ui/widgets/request/save_contractor_button.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _shown = '01a0c1d2-0000-7000-8000-00000000cc01';
const String _gone = '01a0c1d2-0000-7000-8000-00000000cc02';
const String _blocked = '01a0c1d2-0000-7000-8000-00000000cc03';
const String _unreachable = '01a0c1d2-0000-7000-8000-00000000cc04';
// Declared in backend/etl/fixtures/known-numbers.txt.
const String _firestorePhone = '+966500000001';
const String _blockedPhone = '+966500000002';

/// A contractor as the app's model holds one: [apiId] from the API, [phone] from Firestore or a C2
/// profile.
UserModel _contractor({String apiId = '', String phone = '', required String name}) =>
    UserModel.fromJson(<String, dynamic>{'apiId': apiId, 'phone': phone, 'name': name, 'location': 'الرياض'});

/// The profile read (C2 on the API) answered from a map, and the Firestore read by phone; each recorded.
class _Cubit extends UsersCubit {
  _Cubit(this.profiles, this.byPhone);
  final Map<String, UserModel> profiles;
  final Map<String, UserModel> byPhone;
  final List<String> profileReads = <String>[];
  final List<String> phoneReads = <String>[];
  int _inFlight = 0;
  /// The most profile reads in flight at once: 1 if the page waits for each before the next.
  int most = 0;
  @override
  Future<UserModel?> loadProfile(String address) async {
    profileReads.add(address);
    _inFlight++;
    if (_inFlight > most) most = _inFlight;
    await Future<void>.delayed(const Duration(milliseconds: 2));
    _inFlight--;
    // A read that fails on the way — the network, not the contractor.
    if (address == _unreachable) throw Exception('offline');
    return profiles[address];
  }

  @override
  Future<UserModel> getEachWorkerDataFromCubit(String phone) async {
    phoneReads.add(phone);
    return byPhone[phone] ?? _contractor(name: '');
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
  setUp(() async {
    wasGuest = isGuestUser;
    // A guest: the list is device-local, and nothing is mirrored — no remote is reached.
    isGuestUser = true;
    SharedPreferences.setMockInitialValues(<String, Object>{});
    SavedContractors.instance.clearInMemory();
    await SavedContractors.instance.load();
    BlockedUsers.instance.clearInMemory();
    await BlockedUsers.instance.load();
  });
  tearDown(() => isGuestUser = wasGuest);

  test('THE ID: the API\'s own on an API card or profile, the phone on a Firestore row, and nothing without either', () {
    expect(SavedContractors.idOf(_contractor(apiId: _shown, name: 'x')), _shown);
    expect(SavedContractors.idOf(_contractor(apiId: _shown, phone: _firestorePhone, name: 'x')), _shown,
        reason: 'a C2 profile carries the phone too, and L2 does not take it');
    expect(SavedContractors.idOf(_contractor(phone: _firestorePhone, name: 'x')), _firestorePhone);
    expect(SavedContractors.idOf(_contractor(name: 'x')), '');
  });

  testWidgets('THE HEART ON AN API CARD saves under the API\'s id, and unsaves it; a row with no id draws none', (WidgetTester tester) async {
    await _pump(tester, Scaffold(body: SaveContractorButton(contractor: _contractor(apiId: _shown, name: 'x'))),
        _Cubit(const <String, UserModel>{}, const <String, UserModel>{}));
    expect(find.byIcon(Icons.favorite_border), findsOneWidget, reason: 'an API card offers no heart');
    await tester.tap(find.byType(IconButton));
    await tester.pump();
    expect(SavedContractors.instance.all, <String>[_shown]);
    await tester.tap(find.byType(IconButton));
    await tester.pump();
    expect(SavedContractors.instance.isEmpty, isTrue);

    await _pump(tester, Scaffold(body: SaveContractorButton(contractor: _contractor(name: 'x'))),
        _Cubit(const <String, UserModel>{}, const <String, UserModel>{}));
    expect(find.byType(IconButton), findsNothing);
  });

  testWidgets('«المفضلة» READS EACH API ID through C2, at once: shows the shown, skips the blocked, and KEEPS the heart of one not shown or not read; a phone reads Firestore\'s way', (WidgetTester tester) async {
    await BlockedUsers.instance.block(_blockedPhone, ownerPhone: '');
    for (final String id in <String>[_shown, _gone, _blocked, _unreachable, _firestorePhone]) {
      await SavedContractors.instance.save(id, ownerPhone: '');
    }
    final _Cubit cubit = _Cubit(
      <String, UserModel>{
        _shown: _contractor(apiId: _shown, name: 'مؤسسة البناء الحديث'),
        _blocked: _contractor(apiId: _blocked, phone: _blockedPhone, name: 'مقاول محظور'),
      },
      <String, UserModel>{_firestorePhone: _contractor(phone: _firestorePhone, name: 'مقاول فايربيس')},
    );
    await _pump(tester, const SavedContractorsPage(), cubit);
    expect(cubit.profileReads.toSet(), <String>{_shown, _gone, _blocked, _unreachable}, reason: 'every API id is one C2 read');
    expect(cubit.most, 4, reason: 'the page waited for each read before the next');
    expect(cubit.phoneReads, <String>[_firestorePhone], reason: 'an API id was read as a phone, or a phone as an API id');
    expect(find.text('مؤسسة البناء الحديث'), findsOneWidget, reason: 'the shown contractor is not on the page');
    expect(find.text('مقاول فايربيس'), findsOneWidget);
    expect(find.text('مقاول محظور'), findsNothing, reason: 'a blocked contractor was shown');
    // Nothing back may be a week's suspension, which ends on its own: every heart stays, here and —
    // since the store is the only way to the server's L3 — there.
    expect(SavedContractors.instance.all.toSet(), <String>{_shown, _gone, _blocked, _unreachable, _firestorePhone},
        reason: 'a 404, a block or a failed read cost the guest their heart');

    // Unsaving one while the page is open drops that row alone: the rest are matched by their own id.
    await SavedContractors.instance.unsave(_firestorePhone, ownerPhone: '');
    await tester.pump();
    expect(find.text('مقاول فايربيس'), findsNothing, reason: 'an unsaved contractor stayed on the page');
    expect(find.text('مؤسسة البناء الحديث'), findsOneWidget, reason: 'an API row was dropped when another was unsaved');
  });

  testWidgets("A CONTRACTOR BLOCKED BY ACCOUNT — the API build's block list (M1–M3) — is not drawn, though C2 names no phone, and the heart is KEPT", (WidgetTester tester) async {
    BlockedUsers.instance.remoteForTesting = _ApiBlocks();
    addTearDown(() => BlockedUsers.instance.remoteForTesting = null);
    await BlockedUsers.instance.load();
    await BlockedUsers.instance.block(_blocked, ownerPhone: '');
    expect(BlockedUsers.instance.contains(_blocked), isTrue, reason: 'the block is held by account, or this proves nothing');
    for (final String id in <String>[_shown, _blocked]) {
      await SavedContractors.instance.save(id, ownerPhone: '');
    }
    final _Cubit cubit = _Cubit(
      <String, UserModel>{
        _shown: _contractor(apiId: _shown, name: 'مؤسسة البناء الحديث'),
        _blocked: _contractor(apiId: _blocked, name: 'مقاول محظور'),
      },
      const <String, UserModel>{},
    );
    await _pump(tester, const SavedContractorsPage(), cubit);
    expect(cubit.profileReads.toSet(), <String>{_shown, _blocked});
    expect(find.text('مؤسسة البناء الحديث'), findsOneWidget, reason: 'the page drew, or this proves nothing');
    expect(find.text('مقاول محظور'), findsNothing, reason: 'a contractor blocked by account was shown');
    expect(SavedContractors.instance.all.toSet(), <String>{_shown, _blocked}, reason: 'a block cost the heart');
  });

  testWidgets('A BLOCK MADE WHILE «المفضلة» IS OPEN — from a profile opened here — drops that card at once, and keeps the heart', (WidgetTester tester) async {
    BlockedUsers.instance.remoteForTesting = _ApiBlocks();
    addTearDown(() => BlockedUsers.instance.remoteForTesting = null);
    await BlockedUsers.instance.load();
    for (final String id in <String>[_shown, _blocked]) {
      await SavedContractors.instance.save(id, ownerPhone: '');
    }
    final _Cubit cubit = _Cubit(
      <String, UserModel>{
        _shown: _contractor(apiId: _shown, name: 'مؤسسة البناء الحديث'),
        _blocked: _contractor(apiId: _blocked, name: 'مقاول سيحظر'),
      },
      const <String, UserModel>{},
    );
    await _pump(tester, const SavedContractorsPage(), cubit);
    expect(find.text('مقاول سيحظر'), findsOneWidget, reason: 'drawn before the block, or this proves nothing');
    await tester.runAsync(() => BlockedUsers.instance.block(_blocked, ownerPhone: ''));
    await tester.pump();
    expect(find.text('مقاول سيحظر'), findsNothing, reason: 'a block made while the page was open left the card drawn');
    expect(find.text('مؤسسة البناء الحديث'), findsOneWidget);
    expect(SavedContractors.instance.all.toSet(), <String>{_shown, _blocked}, reason: 'a block cost the heart');
  });
}

/// M1–M3 as the block list sees them where the server holds it: nothing sent here (a guest's list).
class _ApiBlocks implements BlockedRemote {
  @override
  bool get holdsTheList => true;
  @override
  Future<List<BlockedAccount>> fetchBlocked(String ownerPhone) async => const <BlockedAccount>[];
  @override
  Future<void> block({required String ownerPhone, required String blockedId}) async {}
  @override
  Future<void> unblock({required String ownerPhone, required String blockedId}) async {}
}
