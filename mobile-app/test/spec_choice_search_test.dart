// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A LONG CHOICE QUESTION IS SEARCHED (B6, the project form's long lists). A choice question of [kSearchableChoices] options or
// more draws a search box over its chips: typing narrows them, Arabic letters typed either way match, a chosen answer never
// disappears, «أخرى» always shows, and nothing matching says so. Shorter questions, and every question of the property and
// marketplace forms, are drawn as before.
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/catalogue/spec_field.dart';
import 'package:real_state/data/marketplace/listing_schema.dart' as listing;
import 'package:real_state/data/projects/project_schema.dart';
import 'package:real_state/data/properties/property_schema.dart' as property;
import 'package:real_state/ui/widgets/properties/spec_field_input.dart';

/// Every choice question of the three forms, by key, with its options.
Map<String, SpecField> _allChoices() {
  final Map<String, SpecField> all = <String, SpecField>{};
  void take(Iterable<SpecField> fields) {
    for (final SpecField f in fields) {
      if (f.kind == SpecKind.choice || f.kind == SpecKind.multiChoice) all[f.key] = f;
    }
  }

  for (final ProjectTypeSpec t in kProjectTypes.values) {
    for (final ProjectScope s in ProjectScope.values) {
      take(fieldsFor(t, s));
    }
  }
  for (final property.PropertyTypeSpec t in property.kPropertyTypes.values) {
    for (final property.PropertyOfferType o in property.PropertyOfferType.values) {
      take(property.fieldsFor(t, o));
    }
  }
  for (final listing.ListingTypeSpec t in listing.kListingTypes.values) {
    for (final listing.ListingOfferType o in listing.ListingOfferType.values) {
      take(listing.fieldsFor(t, o));
    }
  }
  return all;
}

SpecField _systemKind() => _allChoices()['systemKind']!;

/// The question, holding its own answer as the forms do (the parent keeps it; the widget only edits it).
class _Host extends StatefulWidget {
  const _Host({required this.field, this.initial, required this.written});

  final SpecField field;
  final Object? initial;
  final List<Object?> written;

  @override
  State<_Host> createState() => _HostState();
}

class _HostState extends State<_Host> {
  late Object? _value = widget.initial;

  @override
  Widget build(BuildContext context) => SpecFieldInput(
        field: widget.field,
        value: _value,
        allowOther: true,
        onChanged: (dynamic v) => setState(() {
          _value = v;
          widget.written.add(v);
        }),
      );
}

Future<List<Object?>> _pump(WidgetTester tester, SpecField field, {Object? value}) async {
  tester.view.physicalSize = const Size(1080, 4800);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  final List<Object?> written = <Object?>[];
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: Scaffold(body: SingleChildScrollView(child: _Host(field: field, initial: value, written: written))),
      ),
    ),
  ));
  await tester.pump();
  return written;
}

Finder _chip(String label) => find.widgetWithText(ChoiceChip, label);
final Finder _box = find.byKey(const ValueKey<String>('spec-search'));
final Finder _none = find.byKey(const ValueKey<String>('spec-search-none'));
final Finder _other = find.byKey(const ValueKey<String>('spec-other-chip'));

Future<void> _type(WidgetTester tester, String text) async {
  await tester.enterText(_box, text);
  await tester.pump();
}

SpecField _of(int n) => SpecField(
    key: 'n$n', label: 'سؤال', kind: SpecKind.choice, options: <String>[for (int i = 0; i < n; i++) 'خيار $i']);

void main() {
  test('WHICH QUESTIONS: of the three forms, only the project form\'s three long lists are searched', () {
    final Map<String, int> searched = <String, int>{
      for (final SpecField f in _allChoices().values)
        if (f.options.length >= kSearchableChoices) f.key: f.options.length,
    };
    expect(searched, <String, int>{'siteworkKind': 15, 'systemKind': 19, 'faultKind': 16});
  });

  test('THE MATCH: letters typed either way are one, every word must be there, and an empty search matches all', () {
    expect(choiceMatches('إنذار وإطفاء حريق', 'انذار'), isTrue);
    expect(choiceMatches('إنذار وإطفاء حريق', 'اطفاء حريق'), isTrue);
    expect(choiceMatches('إنذار وإطفاء حريق', 'حريق  انذار '), isTrue, reason: 'words in any order');
    expect(choiceMatches('طاقة شمسية', 'طاقه'), isTrue);
    expect(choiceMatches('مستشفى', 'مستشفي'), isTrue);
    expect(choiceMatches('طاقة شمسية', 'طاقة مصعد'), isFalse, reason: 'a word that is not there');
    expect(choiceMatches('مصعد', 'كاميرات'), isFalse);
    expect(choiceMatches('مصعد', '   '), isTrue);
  });

  testWidgets('A SHORT QUESTION HAS NO BOX: fourteen choices are drawn as before, fifteen get the box', (WidgetTester tester) async {
    await _pump(tester, _of(kSearchableChoices - 1));
    expect(_box, findsNothing);
    await _pump(tester, _of(kSearchableChoices));
    expect(_box, findsOneWidget);
  });

  testWidgets('TYPING NARROWS the chips to what matches; «أخرى» stays', (WidgetTester tester) async {
    final SpecField f = _systemKind();
    await _pump(tester, f);
    final int all = f.options.where((String o) => o != kOtherOption).length;
    expect(find.byType(ChoiceChip), findsNWidgets(all + 1), reason: 'CONTROL: every choice and «أخرى» before typing');
    await _type(tester, 'كاميرات');
    expect(_chip('كاميرات مراقبة'), findsOneWidget);
    expect(_chip('طاقة شمسية'), findsNothing);
    expect(_other, findsOneWidget);
    expect(find.byType(ChoiceChip), findsNWidgets(2));
    expect(_none, findsNothing);
    await _type(tester, 'انذار');
    expect(_chip('إنذار وإطفاء حريق'), findsOneWidget, reason: 'a letter typed the other way');
    await _type(tester, '');
    expect(find.byType(ChoiceChip), findsNWidgets(all + 1), reason: 'an empty search shows all again');
  });

  testWidgets('A CHOSEN ANSWER STAYS while the search does not match it, still chosen', (WidgetTester tester) async {
    await _pump(tester, _systemKind(), value: 'مصعد');
    await _type(tester, 'كاميرات');
    expect(_chip('مصعد'), findsOneWidget);
    expect(tester.widget<ChoiceChip>(_chip('مصعد')).selected, isTrue);
    expect(_chip('كاميرات مراقبة'), findsOneWidget);
  });

  testWidgets('NOTHING MATCHES: it says so, points to «أخرى», and «أخرى» is there', (WidgetTester tester) async {
    await _pump(tester, _systemKind());
    await _type(tester, 'غواصة');
    expect(tester.widget<Text>(_none).data, 'لا يوجد خيار بهذا الاسم — اختر «أخرى» واكتبه');
    expect(find.byType(ChoiceChip), findsOneWidget);
    expect(_other, findsOneWidget);
  });

  testWidgets('PICKING A FOUND CHIP stores the choice as listed; the search stores nothing', (WidgetTester tester) async {
    final List<Object?> written = await _pump(tester, _systemKind());
    await _type(tester, 'كاميرا');
    expect(written, isEmpty, reason: 'typing in the search is not an answer');
    await tester.tap(_chip('كاميرات مراقبة'));
    await tester.pump();
    expect(written, <Object?>['كاميرات مراقبة']);
  });
}
