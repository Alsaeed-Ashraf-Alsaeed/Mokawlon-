// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A gallery photograph opens its contractor by the address the build's store answers to: the slug a
// photograph the API served carries (C2 resolves a slug; a phone only as a migrated account's legacy
// address, so a photograph of an account made on the API, asked by phone, was a 404), else the phone
// a Firestore projection carries. An account that is not there says so, on both builds.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/blocked_remote.dart';
import 'package:real_state/data/api/reports_api.dart';
import 'package:real_state/data/api/contractor_reviews.dart';
import 'package:real_state/data/api/contractors_reads.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/content_report_model.dart';
import 'package:real_state/data/models/idea_model.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/data/web_services/users_firestore/notifications_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/users_firestore.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone;
import 'package:real_state/ui/pages/each_worker_page.dart';
import 'package:real_state/ui/pages/idea_photo_page.dart';
import 'package:real_state/ui/widgets/moderation/report_sheet.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _contractor = '+966552160050';
const String _slug = 'مؤسسة-الاختبار';
const String _c1 = '01a0c1d2-0000-7000-8000-00000000cc72';

class _Bell implements NotificationsFirestore {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The profile page asks where a customer stands; this test is not about that, so nobody stands
/// anywhere and nothing reaches Firebase.
class _NoStanding implements ContractorReviews {
  @override
  bool canAsk(UserModel contractor) => false;
  @override
  Future<HireStanding?> standingWith(UserModel contractor) async => null;
  @override
  Future<RateModel> reviewContractor(UserModel contractor, HireStanding standing, RateModel review) => throw UnimplementedError();
  @override
  Future<void> replyTo(String reviewId, String reply) => throw UnimplementedError();
  @override
  bool get replyTellsReviewer => true;
}

/// The profile store, by whatever address it is handed: the test sets who is there.
class _Reads implements ContractorsReads {
  _Reads(this.there);
  final Map<String, UserModel> there;
  final List<String> asked = <String>[];

  @override
  Future<UserModel?> fetchProfile(String address) async {
    asked.add(address);
    return there[address];
  }

  @override
  Future<ReviewsPage> fetchReviews(String address, {PageCursor? startAfter}) async => ReviewsPage.end;

  @override
  Future<QueryPage> paginateAllWorkers({bool? reset, String? service, String? location, bool? byRating}) async => QueryPage.end;
}

/// Where the report sheet files: what it was given.
class _Filer implements ReportFiler {
  final List<String> filed = <String>[];
  @override
  Future<void> file(ContentReport report, {String reportedId = ''}) async =>
      filed.add('${report.kind.name}|$reportedId|${report.contentId}');
}

/// M2 as the block list sees it, where the server holds the list (the API build).
class _Blocks implements BlockedRemote {
  final List<String> calls = <String>[];
  @override
  bool get holdsTheList => true;
  @override
  Future<List<BlockedAccount>> fetchBlocked(String ownerPhone) async => const <BlockedAccount>[];
  @override
  Future<void> block({required String ownerPhone, required String blockedId}) async => calls.add('PUT $blockedId');
  @override
  Future<void> unblock({required String ownerPhone, required String blockedId}) async => calls.add('DELETE $blockedId');
}

IdeaPhoto _photo({String phone = '', String slug = '', String id = '', String portfolioId = ''}) => IdeaPhoto(
      imageUrl: 'https://files.example.invalid/ideas/1.webp',
      title: 'مجلس',
      note: '',
      contractorPhone: phone,
      contractorName: 'مقاول الاختبار',
      contractorImageUrl: '',
      contractorLocation: 'الخرج',
      contractorSlug: slug,
      contractorId: id,
      portfolioId: portfolioId,
    );

Future<void> _pump(WidgetTester tester, UsersCubit cubit, IdeaPhoto photo) async {
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(BlocProvider<NotificationsCubit>(
    create: (_) => NotificationsCubit(notificationsFirestore: _Bell(), usersFirestore: UsersFirestore()),
    child: ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: BlocProvider<UsersCubit>.value(value: cubit, child: IdeaPhotoPage(photo: photo)),
        ),
      ),
    ),
  ));
  await _settle(tester);
}

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _tapContractor(WidgetTester tester) async {
  final Finder name = find.text('مقاول الاختبار');
  await tester.ensureVisible(name);
  await tester.tap(name);
  await _settle(tester);
}

void main() {
  testWidgets('A PHOTOGRAPH THE API SERVED opens its contractor by the slug, and the page is the profile C2 answered', (WidgetTester tester) async {
    final UserModel profile = UserModel.fromJson(<String, dynamic>{'apiId': _c1, 'slug': _slug, 'name': 'مقاول الاختبار', 'phone': _contractor, 'wasCustomer': false});
    final _Reads reads = _Reads(<String, UserModel>{_slug: profile});
    final UsersCubit cubit = UsersCubit(notificationsFirestore: _Bell())
      ..contractorsReads = reads
      ..contractorReviews = _NoStanding();
    await _pump(tester, cubit, _photo(slug: _slug));
    await _tapContractor(tester);
    expect(reads.asked.first, _slug, reason: 'asked by phone, the API answers 404 to every photograph it serves');
    expect(find.byType(EachWorkerPage), findsOneWidget);
    expect(tester.widget<EachWorkerPage>(find.byType(EachWorkerPage)).worker.apiId, _c1);
    await tester.pump(const Duration(seconds: 6));
    await cubit.close();
  });

  testWidgets("A BOOK'S COPY opens its contractor by the account N2 names, which C2 resolves as it does a slug", (WidgetTester tester) async {
    // A photograph saved into a دفتر أفكار comes back from N2 with the contractor's account id and
    // no slug; one saved on the Firestore build still carries the phone beside it.
    final UserModel profile = UserModel.fromJson(<String, dynamic>{'apiId': _c1, 'slug': _slug, 'name': 'مقاول الاختبار', 'phone': _contractor, 'wasCustomer': false});
    final _Reads reads = _Reads(<String, UserModel>{_c1: profile});
    final UsersCubit cubit = UsersCubit(notificationsFirestore: _Bell())
      ..contractorsReads = reads
      ..contractorReviews = _NoStanding();
    await _pump(tester, cubit, _photo(id: _c1, phone: _contractor));
    await _tapContractor(tester);
    expect(reads.asked, <String>[_c1], reason: 'by phone, C2 answers only a migrated account, with a redirect');
    expect(tester.widget<EachWorkerPage>(find.byType(EachWorkerPage)).worker.apiId, _c1);
    await tester.pump(const Duration(seconds: 6));
    await cubit.close();
  });

  test('THE ADDRESS is the slug, else the account, else the phone, and survives a saved copy', () {
    expect(_photo(slug: _slug, id: _c1, phone: _contractor).contractorAddress, _slug);
    expect(_photo(id: _c1, phone: _contractor).contractorAddress, _c1);
    expect(_photo(phone: _contractor).contractorAddress, _contractor);
    expect(_photo(id: '  ').contractorAddress, '');
    final IdeaPhoto copy = IdeaPhoto.fromJson(_photo(id: _c1).toJson());
    expect(copy.contractorId, _c1);
    expect(_photo(phone: _contractor).toJson().containsKey('contractorId'), isFalse,
        reason: "a Firestore build's book is written exactly as before");
  });

  testWidgets('A FIRESTORE PHOTOGRAPH opens it by the phone, as it always did', (WidgetTester tester) async {
    final UserModel doc = UserModel.fromJson(<String, dynamic>{'name': 'مقاول الاختبار', 'phone': _contractor, 'wasCustomer': false});
    final _Reads reads = _Reads(<String, UserModel>{_contractor: doc});
    final UsersCubit cubit = UsersCubit(notificationsFirestore: _Bell())
      ..contractorsReads = reads
      ..contractorReviews = _NoStanding();
    await _pump(tester, cubit, _photo(phone: _contractor));
    await _tapContractor(tester);
    expect(reads.asked.first, _contractor);
    expect(find.byType(EachWorkerPage), findsOneWidget);
    await tester.pump(const Duration(seconds: 6));
    await cubit.close();
  });

  testWidgets('AN ACCOUNT THAT IS NOT THERE says so, and no page opens', (WidgetTester tester) async {
    final _Reads reads = _Reads(<String, UserModel>{});
    final UsersCubit cubit = UsersCubit(notificationsFirestore: _Bell())
      ..contractorsReads = reads
      ..contractorReviews = _NoStanding();
    await _pump(tester, cubit, _photo(slug: _slug));
    await _tapContractor(tester);
    expect(reads.asked, <String>[_slug]);
    expect(find.text('لم يعد هذا الحساب متاحا'), findsOneWidget);
    expect(find.byType(EachWorkerPage), findsNothing);
    await tester.pump(const Duration(seconds: 6));
    await cubit.close();
  });

  /// A signed-in account as B1 names it: on an API build a block is offered to an account only.
  UserModel signedInAccount() =>
      UserModel.fromJson(<String, dynamic>{'apiId': '01a0c1d2-0000-7000-8000-00000000cc53', 'name': 'عميل', 'phone': '+966552160053', 'wasCustomer': true});

  group('ON THE API BUILD the menu names the maker by account', () {
    late _Blocks blocks;
    setUp(() async {
      SharedPreferences.setMockInitialValues(<String, Object>{});
      blocks = _Blocks();
      BlockedUsers.instance.remoteForTesting = blocks;
      BlockedUsers.instance.clearInMemory();
      // Declared in backend/etl/fixtures/known-numbers.txt.
      userPhone = '+966552160053';
      await BlockedUsers.instance.load(owner: userPhone!);
    });
    tearDown(() {
      BlockedUsers.instance.remoteForTesting = null;
      BlockedUsers.instance.clearInMemory();
      userPhone = null;
    });

    // Timed pumps: the photograph's loading never settles.
    Future<void> block(WidgetTester tester) async {
      await tester.tap(find.byIcon(Icons.more_vert));
      await _settle(tester);
      await tester.tap(find.text('حظر هذا الحساب'));
      await _settle(tester);
      await tester.tap(find.text('حظر'));
      await _settle(tester);
    }

    testWidgets('A GALLERY PHOTOGRAPH, which names only the profile\'s address, looks the account up through C2 at the tap — once, not on opening — and blocks it', (WidgetTester tester) async {
      final UserModel profile = UserModel.fromJson(<String, dynamic>{'apiId': _c1, 'slug': _slug, 'name': 'مقاول الاختبار', 'wasCustomer': false});
      final _Reads reads = _Reads(<String, UserModel>{_slug: profile});
      final UsersCubit cubit = UsersCubit(notificationsFirestore: _Bell())
        ..currentUserModel = signedInAccount()
        ..contractorsReads = reads
        ..contractorReviews = _NoStanding();
      await _pump(tester, cubit, _photo(slug: _slug));
      expect(reads.asked, isEmpty, reason: 'a photograph opened is not a contractor read');
      await block(tester);
      expect(reads.asked, <String>[_slug]);
      expect(blocks.calls, <String>['PUT $_c1']);
      await tester.pump(const Duration(seconds: 6));
      await cubit.close();
    });

    testWidgets('A REPORT of a gallery photograph is filed against its maker\'s account, with its portfolio row as the content', (WidgetTester tester) async {
      const String row = '01a0c1d2-0000-7000-8000-0000000000f7';
      final _Filer filer = _Filer();
      debugReportFiler = filer;
      addTearDown(() => debugReportFiler = null);
      final UserModel profile = UserModel.fromJson(<String, dynamic>{'apiId': _c1, 'slug': _slug, 'name': 'مقاول الاختبار', 'wasCustomer': false});
      final UsersCubit cubit = UsersCubit(notificationsFirestore: _Bell())
        ..currentUserModel = signedInAccount()
        ..contractorsReads = _Reads(<String, UserModel>{_slug: profile})
        ..contractorReviews = _NoStanding();
      await _pump(tester, cubit, _photo(slug: _slug, portfolioId: row));
      await tester.tap(find.byIcon(Icons.more_vert));
      await _settle(tester);
      await tester.tap(find.textContaining('الإبلاغ عن'));
      await _settle(tester);
      await tester.tap(find.text('إرسال البلاغ'));
      await _settle(tester);
      expect(filer.filed, <String>['ideaPhoto|$_c1|$row']);
      await tester.tap(find.text('إلغاء'));
      await tester.pump(const Duration(seconds: 6));
      await cubit.close();
    });

    testWidgets("A BOOK'S COPY names the account itself: blocked by it, with no read", (WidgetTester tester) async {
      final _Reads reads = _Reads(<String, UserModel>{});
      final UsersCubit cubit = UsersCubit(notificationsFirestore: _Bell())
        ..currentUserModel = signedInAccount()
        ..contractorsReads = reads
        ..contractorReviews = _NoStanding();
      await _pump(tester, cubit, _photo(id: _c1));
      await block(tester);
      expect(reads.asked, isEmpty);
      expect(blocks.calls, <String>['PUT $_c1']);
      await tester.pump(const Duration(seconds: 6));
      await cubit.close();
    });
  });
}
