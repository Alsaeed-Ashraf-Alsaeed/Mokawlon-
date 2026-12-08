// منصة مقاولون — a date inside an Arabic sentence names its month: «ينتهي الترخيص في 22 نوفمبر 2027», not «… في 2027-11-22» (F-sweep F30).
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The licence rows (the form's ✓, the queue's «حتى», the moderator's «ينتهي في», the FAL ✓), the نفاذ «بتاريخ», the ratings and
// the moderator's offer path printed the server's day as it came. Every other date in the app names its month, so these go
// through `arabicDayOf`: the day in Riyadh, its month in words, the year.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/nafath/nafath_gate.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/moderator_offer_page.dart' show ModeratorEvent;
import 'package:real_state/ui/pages/nafath_page.dart';
import 'package:real_state/ui/widgets/notifications/arabic_relative_time.dart';

void main() {
  test('THE WRONG PICK: a stored day is «22 نوفمبر 2027», its month by name, the day without its zero, never the ISO day', () {
    expect(arabicDayOf('2027-11-22'), '22 نوفمبر 2027');
    expect(arabicDayOf('2027-03-01'), '1 مارس 2027');
    expect(arabicDayOf('2027-03-01'), isNot(contains('2027-03-01')));
  });

  test('an instant is dated in Riyadh: 22:30 UTC is already the next day, and the last night of a year the next year', () {
    expect(arabicDayOf('2026-11-09T22:30:00.000Z'), '10 نوفمبر 2026');
    expect(arabicDayOf('2026-11-09T20:59:00.000Z'), '9 نوفمبر 2026');
    expect(arabicDayOf('2026-12-31T21:30:00Z'), '1 يناير 2027');
    expect(arabicDayOf('2026-12-31T23:30:00+03:00'), '31 ديسمبر 2026');
  });

  test('a blank value is nothing; a value that is not a date comes back as it was sent', () {
    expect(arabicDayOf(''), '');
    expect(arabicDayOf('   '), '');
    expect(arabicDayOf('غير معروف'), 'غير معروف');
    expect(arabicDayOf('2027-13-01'), '2027-13-01');
    expect(arabicDayOf('2027-00-10'), '2027-00-10');
  });

  test('every month by its name', () {
    const List<String> months = <String>[
      'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر', //
    ];
    for (int m = 1; m <= 12; m++) {
      expect(arabicDayOf('2027-${m.toString().padLeft(2, '0')}-15'), '15 ${months[m - 1]} 2027');
    }
  });

  test('the moderator\'s offer path dates each step in Riyadh by its month\'s name', () {
    final ModeratorEvent e = ModeratorEvent(key: 'k', at: '2026-11-09T22:30:00.000Z', rank: 0, ordinal: 1, title: 'أُرسل العرض');
    expect(e.when, '10 نوفمبر 2026');
    expect(ModeratorEvent(key: 'k', at: '', rank: 0, ordinal: 1, title: 't').when, '');
  });

  testWidgets('the نفاذ page says the day it was verified as «بتاريخ 10 نوفمبر 2026», in Riyadh', (WidgetTester tester) async {
    NafathConfig.debugSource = _Gate();
    NafathConfig.forget();
    addTearDown(() {
      NafathConfig.debugSource = null;
      NafathConfig.forget();
    });
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: BlocProvider<UsersCubit>(create: (_) => _Verified(), child: const NafathPage()),
      ),
    ));
    await tester.pump();
    expect(find.text('بتاريخ 10 نوفمبر 2026'), findsOneWidget);
    expect(find.textContaining('2026-11-'), findsNothing);
  });
}

class _Gate implements NafathGateSource {
  @override
  Future<Map<String, dynamic>?> read() async => <String, dynamic>{'requiredForPublishers': false};
}

class _Verified extends UsersCubit {
  _Verified() : super() {
    currentUserModel = UserModel(
      name: 'مقاول', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[],
      comments: <dynamic>[], phone: '', stars: '0', wasCustomer: false, jobsDone: <dynamic>[], assessments: <dynamic>[],
      imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[],
      nafathVerified: true, nafathVerifiedAt: '2026-11-09T22:30:00.000Z',
    );
  }
}
