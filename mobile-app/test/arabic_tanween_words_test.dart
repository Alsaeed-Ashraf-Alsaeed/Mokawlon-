// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE OWNER'S TANWEEN, «ًا», ON THE LETTER BEFORE THE ALEF (pathwalk, 27 Nov 2026; widened to every word on 7 Dec 2026, T1). It began with three spellings the
// owner does not write (the walk's F54 «لا توجد مشاريع معروضة حاليا», «الأفضل تَقْيِيمَا», and the lead's call on the review of Q1, L4): «حاليا» for «حاليًا»,
// «حالياً» (the tanween after the alef) for «حاليًا», and «تَقْيِيمَا» (a fatha on the mim, no tanween) for «تقييمًا». Held where a person reads them (the empty
// shelves of the home feed, the inbox's busy line, the section's heading). T1 swept every other word the app wrote with the tanween after the alef («أولاً»,
// «لاحقاً», «تقييماً» …), and the guard over every Dart file of the app now refuses any of them, so a copy pasted from an old screen, or from the website, does
// not bring one back.
//
// THE EXEMPTIONS are by real path or by exact quoted text, each pinned to exist, and they are what is the owner's or is stored:
//   * the legal texts: `lib/data/privacy_policy.dart`; `lib/data.dart` (the terms a person accepts, `conditions`, hashed by `termsVersion`: an edit moves the version
//     and everybody accepts again); `lib/data/models/complaint.dart` (the complaints procedure and policy, «a change here is a change to a commitment, not a copy
//     edit», shared with the website word for word); `lib/ui/pages/complaints_policy_page.dart` (the page that draws it, with its legal-basis paragraph);
//   * the stored options: the project catalogue's «مسكون حالياً» («حالة العقار»), «نهاراً فقط» and «ليلاً فقط» («أوقات العمل المسموحة»), «فوراً» («موعد البدء») and
//     «مشطب جزئياً» («وضع التشطيب الحالي»), and the goods catalogue's «دكت معزول مسبقاً» («النوع» of a duct). An answer is stored verbatim, the options are
//     append-only and the server's reference seed is generated from them, so the form says each as it is stored;
//   * two reasons a moderator refuses goods for, «الصنف مكرر ومنشور مسبقاً» and «مخالفة للأنظمة أو يتطلب ترخيصاً غير مرفق»: the reference seed copies them
//     (`reject_reasons`, generated from this Dart), so they change with the seed, in the server's batch (T2), not in an app-only one.
//   A kept phrase is passed only where it stands whole between quotes ('…', "…" or «…»): the same word in a sentence of the app's own is refused.
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/catalogue/spec_field.dart' show SpecField;
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/projects/project_schema.dart' as project;
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/ui/pages/notifications_page.dart' show arabicNotificationsError;
import 'package:real_state/ui/widgets/home/asked_services_carousel.dart';
import 'package:real_state/ui/widgets/home/ideas_carousel.dart';
import 'package:real_state/ui/widgets/home/rated_workers_carousel.dart';

/// A cubit that holds one fixed state, as the home feed finds it.
class _Held extends UsersCubit {
  _Held(UserStates state) {
    emit(state);
  }
}

Future<void> _pump(WidgetTester tester, UserStates state, Widget child) => tester.pumpWidget(
      ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: BlocProvider<UsersCubit>(create: (_) => _Held(state), child: Scaffold(body: SingleChildScrollView(child: child))),
          ),
        ),
      ),
    );

UserModel _rated() => UserModel.fromJson(<String, dynamic>{'phone': '+966552160053', 'name': 'مقاول', 'image': '', 'personalImage': ''});

void main() {
  group('the empty shelves of the home feed say «حاليًا»', () {
    testWidgets('no project shown: «لا توجد مشاريع معروضة حاليًا»', (WidgetTester tester) async {
      await _pump(tester, CustomersAskedServices(<AskedService>[], true), const AskedServicesCarousel());
      expect(find.text('لا توجد مشاريع معروضة حاليًا'), findsOneWidget);
      expect(find.text('لا توجد مشاريع معروضة حاليا'), findsNothing);
    });

    testWidgets('no contractor to show: «لا يوجد مقاولون لعرضهم حاليًا»', (WidgetTester tester) async {
      await _pump(tester, WorkersByRatingStates(workersByRating: <UserModel>[], completed: true), const RatedWorkersCarousel());
      expect(find.text('لا يوجد مقاولون لعرضهم حاليًا'), findsOneWidget);
      expect(find.text('لا يوجد مقاولون لعرضهم حاليا'), findsNothing);
    });

    testWidgets('no work published, to a viewer who cannot add one: «لا توجد أعمال منشورة حاليًا»', (WidgetTester tester) async {
      await _pump(tester, IdeasStates(const [], true), const IdeasCarousel());
      expect(find.text('لا توجد أعمال منشورة حاليًا'), findsOneWidget);
      expect(find.text('لا توجد أعمال منشورة حاليا'), findsNothing);
    });
  });

  test('the inbox\'s busy line says «حاليًا»', () {
    expect(arabicNotificationsError('resource-exhausted'), 'الخدمة مشغولة حاليًا، حاول بعد قليل');
  });

  testWidgets('the rated section\'s heading is «الأفضل تقييمًا», never the old spelling', (WidgetTester tester) async {
    await _pump(tester, WorkersByRatingStates(workersByRating: <UserModel>[_rated()], completed: true), const RatedWorkersSection());
    await tester.pump();
    expect(find.text('الأفضل تقييمًا'), findsOneWidget);
    expect(find.text('الأفضل تَقْيِيمَا'), findsNothing);
  });

  group('GUARD: no Dart file of the app spells them the old way', () {
    // What is the owner's, by its real path: each exists (the control below), so a file moved or renamed turns this red instead of leaving a name that matches nothing.
    const List<String> legal = <String>[
      'lib/data/privacy_policy.dart',
      'lib/data.dart',
      'lib/data/models/complaint.dart',
      'lib/ui/pages/complaints_policy_page.dart',
    ];

    // The stored option the first guard knew, whole.
    const String storedOption = 'مسكون حالياً';

    // What keeps the tanween after the alef, each whole, by the catalogue that stores it (the header says why).
    const Map<String, String> kept = <String, String>{
      storedOption: 'a project answer («حالة العقار»)',
      'نهاراً فقط': 'a project answer («أوقات العمل المسموحة»)',
      'ليلاً فقط': 'a project answer («أوقات العمل المسموحة»)',
      'فوراً': 'a project answer («موعد البدء»)',
      'مشطب جزئياً': 'a project answer («وضع التشطيب الحالي»)',
      'دكت معزول مسبقاً': 'a goods answer (a duct\'s «النوع»)',
      'الصنف مكرر ومنشور مسبقاً': 'a goods refusal the reference seed copies (T2)',
      'مخالفة للأنظمة أو يتطلب ترخيصاً غير مرفق': 'a goods refusal the reference seed copies (T2)',
    };

    final List<File> files = <File>[
      for (final FileSystemEntity e in Directory('lib').listSync(recursive: true))
        if (e is File && e.path.endsWith('.dart') && !legal.contains(e.path)) e,
    ];

    List<String> hitsOf(RegExp pattern) => <String>[
          for (final File f in files)
            for (final (int i, String line) in f.readAsLinesSync().indexed)
              if (pattern.hasMatch(line)) '${f.path}:${i + 1}',
        ];

    /// The line with every kept phrase taken out where it stands whole between quotes: what is left is the app's own words.
    String withoutKept(String line) {
      String s = line;
      for (final String k in kept.keys) {
        for (final (String open, String close) in const <(String, String)>[("'", "'"), ('"', '"'), ('«', '»')]) {
          s = s.replaceAll('$open$k$close', '$open$close');
        }
      }
      return s;
    }

    final RegExp bare = RegExp('حاليا(?![ً])');
    final RegExp tanweenAfter = RegExp('اً');
    final RegExp fatha = RegExp('تَقْيِيمَا');
    List<String> tanweenHits() => <String>[
          for (final File f in files)
            for (final (int i, String line) in f.readAsLinesSync().indexed)
              if (tanweenAfter.hasMatch(withoutKept(line))) '${f.path}:${i + 1}',
        ];

    test('the walk reads the app: well over a hundred files', () {
      expect(files.length, greaterThan(100));
    });

    test('CONTROL: every exempt path EXISTS, and so does the word the stored option is said by', () {
      for (final String path in legal) {
        expect(File(path).existsSync(), isTrue, reason: '$path is exempt as the owner\'s text and is not there: the exemption matches nothing');
      }
      final SpecField status = project
          .fieldsFor(project.kProjectTypes['bathroom']!, project.ProjectScope.supplyAndInstall)
          .firstWhere((SpecField f) => f.key == 'propertyStatus');
      expect(status.options, contains(storedOption), reason: 'the exemption for the stored option has nothing to exempt: drop it');
    });

    test('CONTROL: every kept phrase stands whole between quotes in a Dart file of the app, so no exemption matches nothing', () {
      final String app = <String>[for (final File f in files) f.readAsStringSync()].join('\n');
      for (final String k in kept.keys) {
        expect(app.contains("'$k'"), isTrue, reason: '«$k» (${kept[k]}) is kept and the app no longer says it: drop it from `kept`');
      }
    });

    test('«حاليا» with no tanween', () {
      expect(hitsOf(bare), isEmpty, reason: 'write «حاليًا»');
    });

    test('the tanween after the alef, «اً», in any word (the stored answers and the two seeded refusals in `kept` are where it stays)', () {
      expect(tanweenHits(), isEmpty, reason: 'write «ًا»: the tanween on the letter before the alef');
    });

    test('«تَقْيِيمَا» with a fatha on the mim and no tanween', () {
      expect(hitsOf(fatha), isEmpty, reason: 'write «تقييمًا»');
    });

    test('CONTROL: the guard sees what it guards (a planted line is found; the right spelling and the stored option are not)', () {
      expect(bare.hasMatch('لا توجد مشاريع معروضة حاليا'), isTrue);
      expect(bare.hasMatch('لا توجد مشاريع معروضة حاليًا'), isFalse);
      expect(bare.hasMatch('لا توجد مشاريع معروضة حالياً'), isFalse, reason: 'that one is the next arm\'s');
      expect(tanweenAfter.hasMatch(withoutKept('لا توجد مشاريع معروضة حالياً')), isTrue);
      expect(tanweenAfter.hasMatch(withoutKept('لا توجد مشاريع معروضة حاليًا')), isFalse);
      expect(tanweenAfter.hasMatch(withoutKept('الخدمة غير متاحة حالياً، برجاء المحاولة لاحقا')), isTrue);
      expect(tanweenAfter.hasMatch(withoutKept("'الأقدم أولاً',")), isTrue, reason: 'a word nobody stores');
      // A kept phrase passes whole between quotes, and only there: the same word in a sentence is the app's own and is refused.
      for (final String k in kept.keys) {
        expect(tanweenAfter.hasMatch(withoutKept("'$k',")), isFalse, reason: k);
        expect(tanweenAfter.hasMatch(withoutKept('«$k» cannot apply')), isFalse, reason: k);
      }
      expect(tanweenAfter.hasMatch(withoutKept('سيصل إشعار للطرف الآخر فوراً.')), isTrue);
      expect(tanweenAfter.hasMatch(withoutKept("'سيصل فوراً'")), isTrue);
      expect(tanweenAfter.hasMatch(withoutKept("'$storedOption ثم'")), isTrue);
      expect(fatha.hasMatch('الأفضل تَقْيِيمَا'), isTrue);
      expect(fatha.hasMatch('الأفضل تقييمًا'), isFalse);
    });
  });
}
