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
import 'package:real_state/data/api/contractor_reviews.dart';
import 'package:real_state/data/api/contractors_reads.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/idea_model.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/data/web_services/users_firestore/notifications_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/users_firestore.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/each_worker_page.dart';
import 'package:real_state/ui/pages/idea_photo_page.dart';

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

IdeaPhoto _photo({String phone = '', String slug = '', String id = ''}) => IdeaPhoto(
      imageUrl: 'https://files.example.invalid/ideas/1.webp',
      title: 'مجلس',
      note: '',
      contractorPhone: phone,
      contractorName: 'مقاول الاختبار',
      contractorImageUrl: '',
      contractorLocation: 'الخرج',
      contractorSlug: slug,
      contractorId: id,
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
}
