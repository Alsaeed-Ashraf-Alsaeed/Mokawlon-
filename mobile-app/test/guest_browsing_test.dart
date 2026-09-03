import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/main.dart' show isGuestUser;
import 'package:real_state/ui/widgets/home/rated_workers_carousel.dart';

/// A visitor with no account must be able to open what they can see.
///
/// This is the regression that cost a store submission. Every contractor card
/// in the app — this carousel, the directory, the ranking, the contractor
/// behind a photo in معرض الأفكار — and every project request answered a guest
/// with a toast reading "الرجاء تسجيل الدخول للوصول إلى هذه الصفحة" and went
/// nowhere. A goods listing was the only thing in the whole app a visitor could
/// open.
///
/// App Review met that and returned Guideline 4.2.2, "limited or no
/// user-facing interactive features". Nothing was being protected:
/// `firestore.rules` publishes `users/{phone}` with `allow read: if true`, and
/// [EachWorkerPage] has always hidden its owner-only controls from a guest and
/// asked for sign-in on اتصال and واتساب specifically. The gate bought
/// nothing and cost the release.
///
/// So: the tap must navigate. The assertion is on the push, not on the
/// destination — building [EachWorkerPage] for real would need a
/// `NotificationsCubit` and a live Firestore, and this test is about the gate
/// in front of the door rather than the room behind it.
class _StubUsersCubit extends UsersCubit {
  _StubUsersCubit(UserStates initial) {
    emit(initial);
  }
}

/// Counts pushes without letting the pushed route build.
///
/// `didPush` runs before the route's builder does, so recording it here and
/// then never pumping another frame is what keeps the destination out of this
/// test.
class _PushSpy extends NavigatorObserver {
  final List<Route<dynamic>> pushed = <Route<dynamic>>[];

  @override
  void didPush(Route<dynamic> route, Route<dynamic>? previous) {
    pushed.add(route);
    super.didPush(route, previous);
  }
}

UserModel _worker() => UserModel.fromJson(<String, dynamic>{
      'phone': '+966500000001',
      'name': 'مقاول مقيَّم',
      // Empty on purpose: `RemoteImage` short-circuits an empty url to its
      // fallback, so the card paints with no network fetch.
      'image': '',
      'personalImage': '',
      'commulativeRating': 4.6,
      'ratingCount': 12,
    });

void main() {
  late bool wasGuest;

  setUp(() {
    wasGuest = isGuestUser;
    isGuestUser = true;
  });

  tearDown(() {
    isGuestUser = wasGuest;
  });

  testWidgets('a guest tapping a rated contractor opens the profile',
      (WidgetTester tester) async {
    final _PushSpy spy = _PushSpy();

    await tester.pumpWidget(
      ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          navigatorObservers: <NavigatorObserver>[spy],
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: BlocProvider<UsersCubit>(
              create: (_) => _StubUsersCubit(
                WorkersByRatingStates(
                  workersByRating: <UserModel>[_worker()],
                  completed: true,
                ),
              ),
              child: const Scaffold(
                body: SingleChildScrollView(child: RatedWorkersSection()),
              ),
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    // One push so far: the app's own home route.
    expect(spy.pushed, hasLength(1));

    await tester.tap(find.text('مقاول مقيَّم'), warnIfMissed: false);

    // No pump. `Navigator.push` calls `didPush` synchronously inside the tap
    // handler, so the assertion below is already answerable — and pumping a
    // frame here would build [EachWorkerPage] for real, which wants a
    // `NotificationsCubit` and a live Firestore. The gate under test is in
    // front of the door; the room behind it has its own tests.
    expect(
      spy.pushed,
      hasLength(2),
      reason: 'a guest tap must navigate, not answer with a sign-in toast',
    );

    // Unwind before the frame that would build it.
    spy.pushed.last.navigator?.pop();
    await tester.pumpAndSettle();
  });
}
