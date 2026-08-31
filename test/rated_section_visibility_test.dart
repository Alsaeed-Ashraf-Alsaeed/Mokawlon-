import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/ui/widgets/home/rated_workers_carousel.dart';

/// The home feed must not advertise a ranking it cannot fill.
///
/// Every review written before the `canReview` hire gate existed has been
/// cleared — the build that produced them let any customer rate any contractor
/// without hiring them, so the scores ranked nobody on nothing. That leaves the
/// ranking legitimately empty until the first real review lands, and an empty
/// ranking must be *absent*, not a heading over a placeholder apologising for
/// itself.
///
/// These pin both halves: gone while there is nothing to rank, back on its own
/// the moment there is.

/// Emits a fixed state without touching Firestore.
///
/// `UsersCubit`'s Firestore handles are lazy getters, so constructing one in a
/// test is safe as long as nothing asks it to fetch. Nothing here does.
class _StubUsersCubit extends UsersCubit {
  _StubUsersCubit(UserStates initial) {
    emit(initial);
  }
}

UserModel _worker(String phone) => UserModel.fromJson(<String, dynamic>{
      'phone': phone,
      'name': 'مقاول $phone',
      // Left empty deliberately: `RemoteImage` short-circuits an empty url to
      // its fallback, so the card paints without a network fetch.
      'image': '',
      'personalImage': '',
    });

Future<void> _pump(WidgetTester tester, UserStates state) {
  return tester.pumpWidget(
    ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: BlocProvider<UsersCubit>(
            create: (_) => _StubUsersCubit(state),
            child: const Scaffold(
              body: SingleChildScrollView(child: RatedWorkersSection()),
            ),
          ),
        ),
      ),
    ),
  );
}

void main() {
  group('RatedWorkersSection', () {
    testWidgets('renders nothing while the ranking is still loading',
        (WidgetTester tester) async {
      await _pump(tester, UserInitialStates());
      await tester.pump();

      expect(find.byIcon(Icons.workspace_premium_outlined), findsNothing);
      expect(find.byType(RatedWorkersCarousel), findsNothing);
    });

    testWidgets('renders nothing when no contractor is rated',
        (WidgetTester tester) async {
      await _pump(
        tester,
        WorkersByRatingStates(workersByRating: <UserModel>[], completed: true),
      );
      await tester.pump();

      // Not merely the carousel: the heading and its divider must go too, or
      // the feed shows a titled empty shelf.
      expect(find.byIcon(Icons.workspace_premium_outlined), findsNothing);
      expect(find.byType(RatedWorkersCarousel), findsNothing);
      expect(find.text('الأفضل تَقْيِيمَا'), findsNothing);
    });

    testWidgets('comes back on its own once a contractor is rated',
        (WidgetTester tester) async {
      await _pump(
        tester,
        WorkersByRatingStates(
          workersByRating: <UserModel>[_worker('+966500000001')],
          completed: true,
        ),
      );
      await tester.pump();

      expect(find.byIcon(Icons.workspace_premium_outlined), findsOneWidget);
      expect(find.byType(RatedWorkersCarousel), findsOneWidget);
    });
  });
}
