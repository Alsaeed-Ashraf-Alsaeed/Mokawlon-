// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE MAP SHEET'S «من …» (pathwalk item 51, found while planning; the owner's words in pathwalk/plan-r5/COPY-FINAL.md): the sheet's header
// said «من ${n} إعلانًا» for every count, so one advert read «من 1 إعلانًا» and five «من 5 إعلانًا». It is now a counted noun
// (`arabicCount`): «من إعلان واحد», «من إعلانين», «من 5 إعلانات», «من 14 إعلانًا», and, when the store's cap was reached, «من أول …».
// Tanween is the owner's «ًا» (the fathatan BEFORE the alif), never the alif-first «ًا». The map itself is a platform view a test never
// creates: the header around it is what is read, as map_reads_again_test does.
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/properties_reads.dart';
import 'package:real_state/data/arabic_count.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/properties/board_ranges.dart';
import 'package:real_state/data/properties/property_schema.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/ui/pages/properties_map_page.dart';

/// The owner's tanween on «إعلانًا»: nun, fathatan, alif. The alif-first form is alif, fathatan.
const String _owners = 'نًا';
const String _alifFirst = 'اً';

void main() {
  test('the words: one, two, three to ten, eleven up, and a hundred with a zero ending', () {
    expect(<String>[for (final int n in <int>[1, 2, 3, 5, 10, 11, 14, 99, 100, 102, 103, 111, 500]) mapSheetFromCount(n)], <String>[
      'من إعلان واحد',
      'من إعلانين',
      'من 3 إعلانات',
      'من 5 إعلانات',
      'من 10 إعلانات',
      'من 11 إعلانًا',
      'من 14 إعلانًا',
      'من 99 إعلانًا',
      'من 100 إعلان',
      'من 102 إعلان',
      'من 103 إعلانات',
      'من 111 إعلانًا',
      'من 500 إعلان',
    ]);
  });

  test('«من أول …» when the store\'s cap was reached: the same words behind it', () {
    expect(<String>[for (final int n in <int>[1, 2, 5, 14, 500]) mapSheetFromCount(n, truncated: true)], <String>[
      'من أول إعلان واحد',
      'من أول إعلانين',
      'من أول 5 إعلانات',
      'من أول 14 إعلانًا',
      'من أول 500 إعلان',
    ]);
  });

  test('the tanween is the owner\'s «ًا» (the fathatan before the alif), never the alif-first form', () {
    final String fourteen = mapSheetFromCount(14);
    expect(fourteen, contains(_owners));
    expect(fourteen, isNot(contains(_alifFirst)));
    expect(mapSheetFromCount(14, truncated: true), contains(_owners));
  });

  // The cluster sheet's title (COPY-FINAL «51, added after the C1b build»): «n إعلانات في هذه المنطقة» was drawn for every count, so a cluster
  // of two read «2 إعلانات» and one of twelve «12 إعلانات». The sheet opens from a tap on the platform view, which a test never makes: the words
  // are the function's, and the page is held to calling it by its source (the same pin style as map_labels_wiring_test.dart).
  group('the cluster sheet\'s title', () {
    test('two is the dual as a subject, three to ten the plural, eleven up the owner\'s tanween, a hundred the singular; one alone at a site is its own title', () {
      expect(<String>[for (final int n in <int>[1, 2, 3, 5, 10, 11, 14, 99, 100, 102, 103, 111]) clusterSheetTitle(n)], <String>[
        'إعلان في هذا الموقع',
        'إعلانان في هذه المنطقة',
        '3 إعلانات في هذه المنطقة',
        '5 إعلانات في هذه المنطقة',
        '10 إعلانات في هذه المنطقة',
        '11 إعلانًا في هذه المنطقة',
        '14 إعلانًا في هذه المنطقة',
        '99 إعلانًا في هذه المنطقة',
        '100 إعلان في هذه المنطقة',
        '102 إعلان في هذه المنطقة',
        '103 إعلانات في هذه المنطقة',
        '111 إعلانًا في هذه المنطقة',
      ]);
      expect(clusterSheetTitle(14), contains(_owners));
      expect(clusterSheetTitle(14), isNot(contains(_alifFirst)));
    });

    test('the page draws it through the function, with no «n إعلانات» of its own left', () {
      final String code = File('lib/ui/pages/properties_map_page.dart')
          .readAsLinesSync()
          .where((String l) => !l.trimLeft().startsWith('//'))
          .join('\n');
      expect(code, contains('clusterSheetTitle(items.length)'));
      expect(code, isNot(contains('إعلانات في هذه المنطقة')), reason: 'the old words, hard-coded for every count');
    });
  });

  group('drawn on the sheet', () {
    Property pin(int i) => Property.fromJson(<String, dynamic>{
          'ownerPhone': '', 'ownerName': 'معلن', 'title': 'عقار $i', 'description': 'وصف',
          'advertiserRole': 'owner', 'propertyType': 'villa', 'offerType': 'sale', 'city': 'الرياض', 'district': 'النرجس',
          'area': 400, 'price': 1800000, 'images': <String>[], 'adLicenseExpiry': '2099-12-31',
          'date': '2026-09-24 10:00:00.000000', 'expiresAt': '', 'status': 'approved', 'isActive': true,
          'lat': 24.7, 'lng': 46.7,
        }, id: 'p$i');

    Future<void> pump(WidgetTester tester, int count, {bool truncated = false}) async {
      final PropertiesCubit cubit = PropertiesCubit(propertiesReads: _Pins(<Property>[for (int i = 0; i < count; i++) pin(i)], truncated: truncated))
        ..bind('');
      addTearDown(cubit.close);
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => BlocProvider<PropertiesCubit>.value(
          value: cubit,
          child: const MaterialApp(home: Directionality(textDirection: TextDirection.rtl, child: PropertiesMapPage())),
        ),
      ));
      for (int i = 0; i < 10; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
    }

    for (final (int, String) c in <(int, String)>[(1, 'من إعلان واحد'), (2, 'من إعلانين'), (5, 'من 5 إعلانات'), (14, 'من 14 إعلانًا')]) {
      testWidgets('${c.$1} on the map: «${c.$2}»', (WidgetTester tester) async {
        await pump(tester, c.$1);
        expect(find.text('عقارات في نطاق الخريطة'), findsOneWidget, reason: 'CONTROL: the sheet\'s header is drawn');
        expect(find.text(c.$2), findsOneWidget);
        expect(find.textContaining('إعلاناً'), findsNothing, reason: 'the alif-first form is gone');
      });
    }

    testWidgets('the cap reached (the first 14 only): «من أول 14 إعلانًا»', (WidgetTester tester) async {
      await pump(tester, 14, truncated: true);
      expect(find.text('من أول 14 إعلانًا'), findsOneWidget);
    });
  });
}

class _Pins implements PropertiesReads {
  _Pins(this.pins, {required this.truncated});
  final List<Property> pins;
  final bool truncated;

  @override
  Future<PinsResult> fetchPins({
    PropertyOfferGroup? offerGroup,
    String place = '',
    String district = '',
    List<String> propertyTypes = const <String>[],
    String? postedAfter,
    BoardRanges ranges = BoardRanges.none,
    TypeSpecFilters specs = TypeSpecFilters.none,
    int limit = 500,
  }) async =>
      PinsResult(pins: pins, truncated: truncated);

  @override
  Future<PropertiesPage> fetchBoard({
    required PropertyOfferGroup offerGroup,
    String place = '',
    String district = '',
    List<String> propertyTypes = const <String>[],
    String? postedAfter,
    PropertySort sort = PropertySort.newest,
    BoardRanges ranges = BoardRanges.none,
    TypeSpecFilters specs = TypeSpecFilters.none,
    PageCursor? startAfter,
    int? limit,
  }) async =>
      PropertiesPage.end;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}
