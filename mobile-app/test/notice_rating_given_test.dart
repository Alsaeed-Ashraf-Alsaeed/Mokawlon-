// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A REPLY TO A RATING THE READER GAVE (0459/0460; the owner, 15 Nov 2026, first-hand: «when a user get a rating show them a
// notifcation and a banner with reply to this notifcation and when reply push a notifcation to the one who got replied»). The notice
// `ratingGiven` carries the rating's id. Its tap, from the inbox row or a push, opens the rated person's ratings page, read only,
// through the profile door `rated`, on that rating, with the reply under it, and no box: the reply is the rated person's, once. A
// guest, an id that is not the API's, and a person the door does not name open nothing.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart' show ApiException;
import 'package:real_state/data/api/my_ratings_api.dart';
import 'package:real_state/data/api/public_profile_api.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/data/models/notification_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/push/push_service.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/notifications_page.dart';
import 'package:real_state/ui/pages/ratings_page.dart';
import 'package:real_state/ui/widgets/reviews/review_widgets.dart' show ReviewReplySheet;
import 'package:shared_preferences/shared_preferences.dart';

const String _me = '+966552160052';
const String _rating = '01a1e146-d5cd-78be-a859-7d749207fdff';

PublicProfile _profile() => PublicProfile.tryParse(<String, dynamic>{
      'name': 'سلطان', 'imageUrl': null, 'kind': 'customer', 'city': 'الرياض', 'joinedAt': '2026-10-01', 'verified': true,
      'nafathVerified': false, 'contractorSlug': null,
      'ratings': <String, dynamic>{
        'overall': <String, dynamic>{'count': 3, 'avg': 4.0}, 'project': <String, dynamic>{'count': 0, 'avg': null},
        'property': <String, dynamic>{'count': 0, 'avg': null}, 'good': <String, dynamic>{'count': 3, 'avg': 4.0},
      },
    })!;

RatingItem _item(String id, {String? reply}) => RatingItem.tryParse(<String, dynamic>{
      'kind': 'good', 'id': id, 'thingId': 't-$id', 'title': 'رمل أحمر مغسول', 'rate': 4, 'body': 'نص $id',
      'writtenAt': '2026-11-12T10:00:00.000Z', 'reply': reply, 'repliedAt': reply == null ? null : '2026-11-12T11:00:00.000Z',
      'raterName': 'مقيّم $id', 'raterImageUrl': null,
    })!;

/// A store answering from memory, recording what was asked.
class _Store implements PublicProfileStore {
  _Store(this.profile, {this.items = const <RatingItem>[], this.fails = false});

  final PublicProfile? profile;
  final List<RatingItem> items;
  final bool fails;
  final List<String> calls = <String>[];

  @override
  Future<PublicProfile?> load(ProfileDoor door, String key) async {
    calls.add('load ${door.segment} $key');
    if (fails) throw const ApiException(500, 'internal');
    return profile;
  }

  @override
  MyRatingsStore ratings(ProfileDoor door, String key) => _Ratings(this, door, key);

  @override
  Future<ProfileItems<Property>> properties(ProfileDoor door, String key, {String? cursor}) async => const ProfileItems<Property>(<Property>[], null);
  @override
  Future<ProfileItems<Listing>> listings(ProfileDoor door, String key, {String? cursor}) async => const ProfileItems<Listing>(<Listing>[], null);
  @override
  Future<ProfileItems<AskedService>> projects(ProfileDoor door, String key, {String? cursor}) async =>
      const ProfileItems<AskedService>(<AskedService>[], null);
}

class _Ratings implements MyRatingsStore {
  _Ratings(this.store, this.door, this.key);

  final _Store store;
  final ProfileDoor door;
  final String key;

  @override
  Future<RatingsRead> page({RatingKind? kind, String? cursor}) async {
    store.calls.add('ratings ${door.segment} $key ${kind?.wire ?? 'all'}');
    return RatingsRead(summary: store.profile?.ratings ?? RatingsSummary.empty,
        items: <RatingItem>[for (final RatingItem i in store.items) if (kind == null || i.kind == kind) i], next: null);
  }

  @override
  Future<DateTime> reply(RatingItem item, String text) async {
    store.calls.add('reply ${item.id}');
    return DateTime.utc(2026);
  }
}

class _Inbox extends NotificationsCubit {
  @override
  void heardOfArrival() {}
}

UserModel _user() => UserModel(
      name: 'آخذ', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[],
      comments: <dynamic>[], phone: _me, stars: '0', wasCustomer: true, jobsDone: <dynamic>[],
      assessments: <dynamic>[], imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[],
    );

/// The app around a context the resolver reads its cubits from; [page], once resolved, is pushed over it and drawn.
Future<BuildContext> _pump(WidgetTester tester, {required String phone, UserModel? user}) async {
  late BuildContext ctx;
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MultiBlocProvider(
      providers: [
        BlocProvider<NotificationsCubit>.value(value: _Inbox()..phone = phone),
        BlocProvider<UsersCubit>.value(value: UsersCubit()..currentUserModel = user),
      ],
      child: MaterialApp(
        navigatorKey: PushService.instance.navigatorKey,
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: Builder(builder: (BuildContext c) {
            ctx = c;
            return const Scaffold(body: SizedBox());
          }),
        ),
      ),
    ),
  ));
  return ctx;
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));
  tearDown(() => PublicProfileApi.shared = null);

  testWidgets('the tap opens the rated person\'s ratings page through `rated`: on the rating, read only, under their name',
      (WidgetTester tester) async {
    final _Store store = _Store(_profile());
    PublicProfileApi.shared = store;
    final BuildContext ctx = await _pump(tester, phone: _me, user: _user());
    final Widget? page = await resolveNotificationTarget(ctx, NotificationTarget.ratingGiven, _rating);
    expect(page, isA<RatingsPage>());
    final RatingsPage p = page! as RatingsPage;
    expect(<Object?>[p.focusId, p.readOnly, p.title, p.replyLabel], <Object?>[_rating, true, 'تقييمات \u2068سلطان\u2069', 'رد \u2068سلطان\u2069']);
    expect(p.seed, isNotNull);
    expect(store.calls, <String>['load by-rated $_rating'], reason: 'the person is read once, through the rating\'s own door');
  });

  testWidgets('drawn: the page opens on the rating among others, marks it, shows the reply under it, and opens no box',
      (WidgetTester tester) async {
    final _Store store = _Store(_profile(), items: <RatingItem>[
      _item('01a1e146-0000-7000-8000-000000000001'),
      _item(_rating, reply: 'سعدت بتعاملك، شكرًا لك'),
      _item('01a1e146-0000-7000-8000-000000000003', reply: 'رد على غيره'),
    ]);
    PublicProfileApi.shared = store;
    final BuildContext ctx = await _pump(tester, phone: _me, user: _user());
    final Widget page = (await resolveNotificationTarget(ctx, NotificationTarget.ratingGiven, _rating))!;
    Navigator.of(ctx).push(MaterialPageRoute<void>(builder: (_) => page));
    await tester.pumpAndSettle();
    expect(find.text('تقييمات \u2068سلطان\u2069'), findsOneWidget);
    final Finder focused = find.byKey(const ValueKey<String>('rating-focused'));
    expect(focused, findsOneWidget, reason: 'the rating the reader gave is not marked');
    expect(find.descendant(of: focused, matching: find.text('نص $_rating')), findsOneWidget, reason: 'the mark is on another rating');
    expect(find.descendant(of: focused, matching: find.text('سعدت بتعاملك، شكرًا لك')), findsOneWidget, reason: 'the reply is not under it');
    expect(find.byType(ReviewReplySheet), findsNothing, reason: 'a box opened on a page that is read only');
    expect(store.calls.where((String c) => c.startsWith('reply')), isEmpty);
    expect(store.calls, contains('ratings by-rated $_rating all'));
  });

  testWidgets('a guest, an account with no phone, and an id that is not the API\'s open nothing, and nothing is read',
      (WidgetTester tester) async {
    final _Store store = _Store(_profile());
    PublicProfileApi.shared = store;
    for (final String phone in <String>['guest', '']) {
      final BuildContext ctx = await _pump(tester, phone: phone, user: phone.isEmpty ? null : _user());
      expect(await resolveNotificationTarget(ctx, NotificationTarget.ratingGiven, _rating), isNull, reason: 'phone «$phone»');
    }
    final BuildContext ctx = await _pump(tester, phone: _me, user: _user());
    for (final String? id in <String?>[null, '', 'not-an-id', 'owner/2026-01-01']) {
      expect(await resolveNotificationTarget(ctx, NotificationTarget.ratingGiven, id), isNull, reason: 'id «$id»');
    }
    expect(store.calls, isEmpty);
  });

  testWidgets('a person the door does not name (its one 404), or a read that fails, opens nothing', (WidgetTester tester) async {
    for (final _Store store in <_Store>[_Store(null), _Store(_profile(), fails: true)]) {
      PublicProfileApi.shared = store;
      final BuildContext ctx = await _pump(tester, phone: _me, user: _user());
      expect(await resolveNotificationTarget(ctx, NotificationTarget.ratingGiven, _rating), isNull);
      expect(store.calls, <String>['load by-rated $_rating']);
    }
  });
}
