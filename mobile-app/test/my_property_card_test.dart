// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «عقاراتي» DRAWS EACH AD AS ONE CARD (the owner, first-hand, 16 Nov 2026: the edit button, the status and the views go
// «in the card related to it»; design C picked the same day). Before, the three were drawn UNDER the card, outside its
// edge, where they read as the next ad's. Each test below finds a thing INSIDE a named card, by the card's own key.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/properties_owner.dart';
import 'package:real_state/data/api/properties_reads.dart';
import 'package:real_state/data/api/properties_writes.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/properties/property_schema.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone, isGuestUser;
import 'package:real_state/ui/pages/my_properties_page.dart';
import 'package:real_state/ui/pages/property_form_page.dart';
import 'package:real_state/ui/widgets/properties/deal_hint.dart';
import 'package:real_state/ui/widgets/taken_down.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _seller = '+966552170078';

const String _lapsed = '2000-01-01';
final String _future = DateTime.now().add(const Duration(days: 30)).toString();

UserModel _user() => UserModel(
      name: 'مورد', location: 'الرياض', date: '', serial: '', services: <dynamic>[], comments: <dynamic>[],
      phone: _seller, stars: '', wasCustomer: true, jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '',
      hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[], aboutMe: '',
    );

Property _p(
  String id, {
  PropertyStatus status = PropertyStatus.approved,
  PropertyDealStatus deal = PropertyDealStatus.available,
  String licence = '2999-01-01',
  String note = '',
  int views = 0,
  bool takenDown = false,
  bool checked = false,
  PropertyOfferType offer = PropertyOfferType.sale,
}) =>
    Property(
      id: id, title: 'عقار $id', description: 'شقة جديدة بدور أول مع مصعد.', ownerPhone: _seller, ownerName: 'السعيد',
      date: '2026-11-01 10:00:00.000000', propertyType: 'apartment', city: 'الرياض', district: 'النرجس', area: 180,
      price: 850000, adLicenseNumber: '7200012345', adLicenseExpiry: licence, expiresAt: _future, status: status,
      dealStatus: deal, isActive: true, offerType: offer, reviewNote: note, views: views, takenDown: takenDown,
      adLicenceChecked: checked,
    );

class _Writes implements PropertiesWrites {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// Every deal state the menu sent, in order.
class _Recording implements PropertiesWrites {
  final List<PropertyDealStatus?> deals = <PropertyDealStatus?>[];

  @override
  Future<void> setOwnerFlags({required String id, bool? isActive, PropertyDealStatus? dealStatus}) async => deals.add(dealStatus);

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Owner implements PropertiesOwnerReads {
  _Owner(this.mine);
  final List<Property> mine;

  /// The ids «تعديل» asked for whole; [hold], when set, keeps every such read waiting.
  final List<String> details = <String>[];
  Completer<Property?>? hold;

  /// The advert whole, as the owner's door answers it: the one of [mine] with that id. A door that answers nothing opens no form
  /// (my_property_edit_door_test.dart holds that case).
  Property? whole(String id) => mine.where((Property p) => p.id == id).firstOrNull;

  @override
  Future<PropertiesPage> fetchByOwner(String phone, {startAfter, int? limit, String? deal}) async =>
      PropertiesPage(properties: <Property>[...mine], cursor: null, exhausted: true);

  @override
  Future<Property?> fetchMineDetail(String id, {required String phone}) {
    details.add(id);
    return hold?.future ?? Future<Property?>.value(whole(id));
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// [height] past the 800 a phone shows: a list builds only what is near the screen, so four cards need a taller one.
Future<_Owner> _open(WidgetTester tester, List<Property> mine,
    {double width = 400, double height = 800, double textScale = 1, PropertiesWrites? writes}) async {
  userPhone = _seller;
  isGuestUser = false;
  final _Owner owner = _Owner(mine);
  final PropertiesCubit properties = PropertiesCubit(propertiesWrites: writes ?? _Writes(), propertiesOwner: owner);
  final UsersCubit users = UsersCubit();
  properties.bind(_seller);
  addTearDown(properties.close);
  addTearDown(users.close);
  tester.view.physicalSize = Size(width * 3, height * 3);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      locale: const Locale('ar'),
      builder: (BuildContext context, Widget? child) => MediaQuery(
        data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(textScale)),
        child: child!,
      ),
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: MultiBlocProvider(
          providers: <BlocProvider<dynamic>>[
            BlocProvider<PropertiesCubit>.value(value: properties),
            BlocProvider<UsersCubit>.value(value: users),
          ],
          child: MyPropertiesPage(user: _user()),
        ),
      ),
    ),
  ));
  // The fakes answer at once; the page's spinners never stop, so no pumpAndSettle.
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
  return owner;
}

Finder _card(String id) => find.byKey(ValueKey<String>('myPropertyCard-$id'));
Finder _in(String id, Finder what) => find.descendant(of: _card(id), matching: what);
Finder _edit(String id) => find.byKey(ValueKey<String>('myPropertyEdit-$id'));
final Finder _menu = find.byTooltip('إجراءات');

void main() {
  // The first-deal tip is seen: it sits above the list and is not what these tests are about.
  setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{kDealTipSeenKey: true}));

  // The owner, 25 Nov 2026, pathwalk F31: «ad should be verified to display it is verified». The owner's own card says «إعلان موثّق» only
  // for an advert whose licence was checked at REGA (the server's `checks.adLicenceChecked`), never for a number they typed.
  testWidgets('F31: «إعلان موثّق» stands on the REGA check: an advert with a live number and no check says nothing of it', (WidgetTester tester) async {
    await _open(tester, <Property>[_p('a', checked: true), _p('b'), _p('c', checked: true, licence: _lapsed)]);
    expect(_in('a', find.text('إعلان موثّق')), findsOneWidget, reason: 'CONTROL: a checked advert');
    expect(_in('b', find.text('إعلان موثّق')), findsNothing, reason: 'a number nobody checked');
    expect(_in('c', find.text('إعلان موثّق')), findsNothing, reason: 'a checked advert whose licence has lapsed');
  });

  testWidgets('THE OWNER\'S ASK: the status, the views and «تعديل» are drawn inside the card they belong to', (WidgetTester tester) async {
    await _open(tester, <Property>[_p('a', views: 128), _p('b', status: PropertyStatus.pending, views: 7)]);
    expect(_card('a'), findsOneWidget, reason: 'CONTROL: the card is drawn');
    expect(<int>[
      _in('a', find.text('منشور')).evaluate().length,
      _in('a', find.text('128')).evaluate().length,
      _in('a', _edit('a')).evaluate().length,
      _in('a', _menu).evaluate().length,
      _in('b', find.text('قيد المراجعة')).evaluate().length,
      _in('b', find.text('7')).evaluate().length,
      _in('b', _edit('b')).evaluate().length,
      _in('b', _menu).evaluate().length,
    ], <int>[1, 1, 1, 1, 1, 1, 1, 1]);
    // And where the eye sees it: within the card's edge, clear of the next card.
    final Rect a = tester.getRect(_card('a')), b = tester.getRect(_card('b'));
    bool within(Rect r, Rect box) =>
        r.left >= box.left - .5 && r.top >= box.top - .5 && r.right <= box.right + .5 && r.bottom <= box.bottom + .5;
    for (final Finder f in <Finder>[_edit('a'), _in('a', _menu), _in('a', find.text('128')), _in('a', find.text('منشور'))]) {
      final Rect r = tester.getRect(f);
      expect(within(r, a), isTrue, reason: '$f inside its card');
      expect(b.overlaps(r), isFalse, reason: '$f clear of the next card');
    }
  });

  // A PUBLISHED ad's licence lapsed: it is not edited (legal issue 6, 7 Dec 2026), so its «تعديل» never says «وإعادة الإرسال», and its
  // banner says to delete it and add a new one. A waiting ad whose licence lapsed is still sent again.
  testWidgets('«تعديل» on a live or waiting ad and on a published one whose licence lapsed; «تعديل وإعادة الإرسال» on a refused one or a '
      'waiting one whose licence lapsed', (WidgetTester tester) async {
    await _open(tester, height: 2000, <Property>[
      _p('live'),
      _p('waiting', status: PropertyStatus.pending),
      _p('refused', status: PropertyStatus.rejected, note: 'الصور لا تطابق العقار'),
      _p('lapsed', licence: _lapsed),
      _p('lapsedWaiting', status: PropertyStatus.pending, licence: _lapsed),
    ]);
    expect(_edit('lapsedWaiting'), findsOneWidget, reason: 'CONTROL: the fifth card is built');
    String label(String id) =>
        tester.widget<Text>(find.descendant(of: _edit(id), matching: find.byType(Text))).data!;
    expect(<String>[label('live'), label('waiting'), label('refused'), label('lapsed'), label('lapsedWaiting')],
        <String>['تعديل', 'تعديل', 'تعديل وإعادة الإرسال', 'تعديل', 'تعديل وإعادة الإرسال']);
    expect(
        _in('lapsed',
            find.text('انتهت صلاحية ترخيص الإعلان فتوقف عرضه — لا يمكن تعديل الإعلان بعد نشره، فأصدر ترخيصًا '
                'جديدًا من منصة الهيئة العامة للعقار ثم احذف هذا الإعلان وأضف إعلانًا جديدًا به.')),
        findsOneWidget,
        reason: 'the banner says to delete it and add a new one, not «ثم جدّد الإعلان» (an edit)');
  });

  // A waiting ad: a published one opens a dialog instead (legal issue 6; my_property_edit_door_test.dart).
  testWidgets('«تعديل» asks for the whole ad and opens the form, as the menu\'s item did', (WidgetTester tester) async {
    final _Owner owner = await _open(tester, <Property>[_p('a', status: PropertyStatus.pending)]);
    await tester.tap(_edit('a'));
    for (int i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    expect(owner.details, <String>['a']);
    expect(find.byType(PropertyFormPage), findsOneWidget);
    expect(tester.widget<PropertyFormPage>(find.byType(PropertyFormPage)).existing?.id, 'a', reason: 'the ad it was opened for');
  });

  testWidgets('«إجراءات» keeps the rest, without «تعديل»', (WidgetTester tester) async {
    await _open(tester, <Property>[_p('a')]);
    final int before = find.text('تعديل').evaluate().length;
    await tester.tap(_in('a', _menu));
    await tester.pumpAndSettle();
    expect(<int>[
      before,
      find.text('تعديل').evaluate().length,
      find.textContaining('يعيد المراجعة').evaluate().length,
      find.text('إيقاف مؤقت').evaluate().length,
      find.text('تحديث حالة الصفقة').evaluate().length,
      find.text('حذف').evaluate().length,
    ], <int>[1, 1, 0, 1, 1, 1], reason: 'the button\'s own label alone, before and after the menu opened');
  });

  testWidgets('a waiting ad\'s «إجراءات» holds «حذف» alone', (WidgetTester tester) async {
    await _open(tester, <Property>[_p('w', status: PropertyStatus.pending)]);
    await tester.tap(_in('w', _menu));
    await tester.pumpAndSettle();
    expect(<int>[
      find.text('حذف').evaluate().length,
      find.text('إيقاف مؤقت').evaluate().length,
      find.text('تحديث حالة الصفقة').evaluate().length,
    ], <int>[1, 0, 0]);
  });

  testWidgets('the refusal\'s reason, a lapsed licence and the deal line are inside their own card', (WidgetTester tester) async {
    await _open(tester, height: 1600, <Property>[
      _p('live'),
      _p('refused', status: PropertyStatus.rejected, note: 'الصور لا تطابق العقار'),
      _p('lapsed', licence: _lapsed),
    ]);
    expect(<int>[
      _in('refused', find.text('سبب الرفض: الصور لا تطابق العقار')).evaluate().length,
      _in('lapsed', find.textContaining('انتهت صلاحية ترخيص الإعلان')).evaluate().length,
      _in('live', find.byKey(const ValueKey<String>('dealHint'))).evaluate().length,
      find.byKey(const ValueKey<String>('dealHint')).evaluate().length,
    ], <int>[1, 1, 1, 1]);
  });

  // The owner, 25 Nov 2026, pathwalk F39 and item 27: «fix it». A CLOSED ad (sold or rented) is history: «تعديل» is not offered on it
  // (its menu keeps the deal's reopening and the delete), and the floating «إضافة عقار» leaves the last card's hint line clear.
  testWidgets('F39: a closed ad offers no «تعديل»; every other ad does, and the menu stays on both', (WidgetTester tester) async {
    await _open(tester, <Property>[_p('sold', deal: PropertyDealStatus.closed), _p('open'), _p('held', deal: PropertyDealStatus.reserved)]);
    expect(_card('sold'), findsOneWidget, reason: 'CONTROL: the closed ad is drawn');
    expect(_edit('sold'), findsNothing, reason: 'an edit of an ad that is sold');
    expect(_in('sold', find.text('تعديل')), findsNothing);
    expect(_edit('open'), findsOneWidget);
    expect(_edit('held'), findsOneWidget, reason: 'a reserved ad is still on the board');
    expect(_in('sold', _menu), findsOneWidget, reason: 'the menu still reopens the deal');
    expect(find.text('تحديث حالة الصفقة'), findsNothing, reason: 'CONTROL: the menu is closed until it is tapped');
    await tester.tap(_in('sold', _menu));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.text('تحديث حالة الصفقة'), findsOneWidget);
  });

  // The owner, 25 Nov 2026 (the walk of «محل للإيجار السنوي»): a closed ad's pill says the offer's own verb, the word the taker reads on the same
  // advert, never the deal's combined «تم البيع / التأجير».
  testWidgets('a closed ad\'s pill in its card says «تم البيع» for a sale and «تم التأجير» for a rental', (WidgetTester tester) async {
    await _open(tester, <Property>[
      _p('sold', deal: PropertyDealStatus.closed),
      _p('rented', deal: PropertyDealStatus.closed, offer: PropertyOfferType.yearlyRent),
      _p('open', offer: PropertyOfferType.yearlyRent),
    ]);
    expect(<int>[
      _in('sold', find.text('تم البيع')).evaluate().length,
      _in('sold', find.text('تم التأجير')).evaluate().length,
      _in('rented', find.text('تم التأجير')).evaluate().length,
      _in('rented', find.text('تم البيع')).evaluate().length,
      _in('open', find.text('تم التأجير')).evaluate().length,
      find.text('تم البيع / التأجير').evaluate().length,
    ], <int>[1, 0, 1, 0, 0, 0]);
  });

  // WALK-9 item 6 (the owner, 8 Dec 2026, first-hand: «1-yes remove it», to taking the menu's «تم البيع / تم التأجير» away as goods'
  // D5 did): a sale or a rental closes through «تم الاتفاق؟» in the chat, which names who took it so they can rate it; the menu named
  // nobody. A «مطلوب» post closes the same way since 0570 (the owner, 9 Dec 2026: «3-a wanted propterties like wanted goods the
  // customer rates the supplier»): an open one is offered «متاح» and «محجوز» only, and a met one nothing but «حذف».
  group('«حالة الصفقة» (dealChoicesFor)', () {
    Finder inSheet(Finder what) => find.descendant(of: find.byType(BottomSheet), matching: what);
    const List<String> closedWords = <String>['تم البيع', 'تم التأجير', 'تمت تلبية الطلب', 'تمت الصفقة', 'تم البيع / التأجير'];

    Future<void> openSheet(WidgetTester tester, Property p, {PropertiesWrites? writes}) async {
      await _open(tester, <Property>[p], writes: writes);
      await tester.tap(_in(p.id, _menu));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 300));
      await tester.tap(find.text('تحديث حالة الصفقة'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 400));
      expect(inSheet(find.text('حالة الصفقة')), findsOneWidget, reason: 'CONTROL: the sheet is open');
    }

    for (final (String name, PropertyOfferType offer) in <(String, PropertyOfferType)>[
      ('a sale', PropertyOfferType.sale),
      ('a rental', PropertyOfferType.yearlyRent),
      ('a «مطلوب» post', PropertyOfferType.wantedBuy),
      ('a «مطلوب» rental', PropertyOfferType.wantedRent),
    ]) {
      for (final PropertyDealStatus deal in <PropertyDealStatus>[PropertyDealStatus.available, PropertyDealStatus.reserved]) {
        testWidgets('$name, ${deal.name}: «متاح» and «محجوز» only, no closed choice', (WidgetTester tester) async {
          await openSheet(tester, _p('a', offer: offer, deal: deal));
          expect(<int>[inSheet(find.text('متاح')).evaluate().length, inSheet(find.text('محجوز')).evaluate().length], <int>[1, 1],
              reason: 'CONTROL: the choices that stay');
          expect(<int>[for (final String w in closedWords) inSheet(find.text(w)).evaluate().length], <int>[0, 0, 0, 0, 0]);
        });
      }
    }

    // A met «مطلوب» post (0570): «تمت تلبية الطلب» on its card, and «حذف» alone under «إجراءات»: no «تعديل», no pause, no deal status
    // (the doors refuse its reopening, `wish_met`, and its edit, `property_closed`). CONTROL: a sale closed already keeps both.
    for (final (String name, PropertyOfferType offer, bool met) in <(String, PropertyOfferType, bool)>[
      ('a met «مطلوب» post', PropertyOfferType.wantedBuy, true),
      ('a met «مطلوب» rental', PropertyOfferType.wantedRent, true),
      ('CONTROL: a sale closed already', PropertyOfferType.sale, false),
    ]) {
      testWidgets('$name: ${met ? '«حذف» only' : 'the pause and «تحديث حالة الصفقة» stay'}', (WidgetTester tester) async {
        await _open(tester, <Property>[_p('m', offer: offer, deal: PropertyDealStatus.closed)]);
        expect(_in('m', find.text(met ? 'تمت تلبية الطلب' : 'تم البيع')), findsOneWidget, reason: 'the card says what became of it');
        await tester.tap(_in('m', _menu));
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 300));
        expect(<int>[for (final String w in <String>['حذف', 'تحديث حالة الصفقة', 'إيقاف مؤقت', 'إعادة التشغيل']) find.text(w).evaluate().length],
            met ? <int>[1, 0, 0, 0] : <int>[1, 1, 1, 0]);
        expect(find.byKey(const ValueKey<String>('myPropertyEdit-m')), findsNothing, reason: 'a closed ad is never edited');
      });
    }

    testWidgets('a sale closed already (by the chat) shows «تم البيع» as the state it is in, and a tap on it sends nothing',
        (WidgetTester tester) async {
      final _Recording writes = _Recording();
      await openSheet(tester, _p('s', deal: PropertyDealStatus.closed), writes: writes);
      expect(<int>[for (final String w in <String>['متاح', 'محجوز', ...closedWords]) inSheet(find.text(w)).evaluate().length],
          <int>[1, 1, 1, 0, 0, 0, 0]);
      final Text current = tester.widget<Text>(inSheet(find.text('تم البيع')));
      expect(current.style?.fontWeight, FontWeight.bold, reason: 'drawn as the current state');
      await tester.tap(inSheet(find.text('تم البيع')));
      for (int i = 0; i < 6; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      expect(writes.deals, isEmpty);
      expect(inSheet(find.text('حالة الصفقة')), findsNothing, reason: 'CONTROL: the tap reached the sheet and closed it');
    });

    test('the rule itself, every offer group and state', () {
      for (final PropertyOfferType offer in PropertyOfferType.values) {
        for (final PropertyDealStatus deal in PropertyDealStatus.values) {
          final Property p = _p('x', offer: offer, deal: deal);
          final bool met = offer.group == PropertyOfferGroup.wanted && deal == PropertyDealStatus.closed;
          expect(p.wishMet, met, reason: '${offer.name} ${deal.name}');
          expect(dealChoicesFor(p), <PropertyDealStatus>[
            if (!met) ...<PropertyDealStatus>[PropertyDealStatus.available, PropertyDealStatus.reserved],
            if (!met && deal == PropertyDealStatus.closed) PropertyDealStatus.closed,
          ], reason: '${offer.name} ${deal.name}');
        }
      }
    });
  });

  group('F39: the floating «إضافة عقار» leaves the last card clear', () {
    final Finder button = find.byType(FloatingActionButton);

    /// Three ads that each carry the hint line under the card, on the phone's own face (the Pixel 6 profile, 1080x2400 at 2.625), scrolled
    /// to the end of the list.
    Future<void> toTheEnd(WidgetTester tester, {double textScale = 1, double width = 411.4, double height = 914.3}) async {
      await _open(tester, <Property>[_p('a'), _p('b'), _p('c')], width: width, height: height, textScale: textScale);
      expect(find.byKey(const ValueKey<String>('dealHint')), findsWidgets, reason: 'CONTROL: the hint lines are drawn');
      await tester.drag(find.byType(ListView).last, const Offset(0, -20000));
      for (int i = 0; i < 6; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
    }

    for (final (String label, double scale, double width, double height) in <(String, double, double, double)>[
      ('the Pixel 6', 1, 411.4, 914.3),
      ('the Pixel 6 at text x1.3', 1.3, 411.4, 914.3),
      ('a small phone, 360x640', 1, 360, 640),
      ('a small phone at text x1.3', 1.3, 360, 640),
    ]) {
      testWidgets('$label: the last card, its hint line and all, ends above the button', (WidgetTester tester) async {
        await toTheEnd(tester, textScale: scale, width: width, height: height);
        final Finder hint = _in('c', find.byKey(const ValueKey<String>('dealHint')));
        expect(hint, findsOneWidget, reason: 'CONTROL: scrolled to the last ad');
        final double hintBottom = tester.getRect(hint).bottom, cardBottom = tester.getRect(_card('c')).bottom;
        final double top = tester.getRect(button).top;
        // The button must BE there to be cleared: a button that left the screen (hidden by the scroll that brought the list to its
        // end) has a `top` below every card, so the two lines under this one would pass over an empty corner (pwL review, N2).
        expect(tester.getRect(button).bottom, lessThanOrEqualTo(height), reason: 'the button is on the screen at the end of the list');
        expect(button.hitTestable(), findsOneWidget, reason: 'and it takes a tap there');
        expect(hintBottom, lessThanOrEqualTo(top), reason: 'the hint line ($hintBottom) is under the button ($top)');
        expect(cardBottom, lessThanOrEqualTo(top), reason: 'the card ($cardBottom) is under the button ($top)');
      });
    }

    testWidgets('the room is the button\'s own height and margin, not a share of the screen\'s: the same on a tall phone and a short one', (WidgetTester tester) async {
      double room(WidgetTester t) => t.widget<ListView>(find.byType(ListView).last).padding!.resolve(TextDirection.rtl).bottom;
      await _open(tester, <Property>[_p('a')], width: 411.4, height: 914.3);
      final double tall = room(tester);
      await _open(tester, <Property>[_p('a')], width: 360, height: 640);
      final double short = room(tester);
      expect(short, tall, reason: 'the button does not shrink with the screen, so neither may the room under the list');
      expect(short, greaterThanOrEqualTo(56 + 16 + 16), reason: 'the extended button\'s height, its margin and a gap');
    });
  });

  testWidgets('a hidden ad says so where its status goes, and offers nothing', (WidgetTester tester) async {
    await _open(tester, <Property>[_p('hidden', takenDown: true, views: 9), _p('shown')]);
    expect(<int>[
      _in('hidden', find.text(kTakenDownLabel)).evaluate().length,
      _in('hidden', find.text('منشور')).evaluate().length,
      _edit('hidden').evaluate().length,
      _in('hidden', _menu).evaluate().length,
      _menu.evaluate().length,
    ], <int>[1, 0, 0, 0, 1], reason: 'the shown ad\'s menu alone');
    expect(find.ancestor(of: _card('hidden'), matching: find.byType(ReadOnlyRow)), findsOneWidget);
  });

  testWidgets('a reserved ad says «محجوز» in its card, beside its status', (WidgetTester tester) async {
    await _open(tester, <Property>[_p('held', deal: PropertyDealStatus.reserved), _p('open')]);
    expect(<int>[
      _in('held', find.byKey(const ValueKey<String>('myPropertyReserved'))).evaluate().length,
      _in('held', find.text('محجوز')).evaluate().length,
      _in('open', find.text('محجوز')).evaluate().length,
    ], <int>[1, 1, 0]);
  });

  testWidgets('while «تعديل» reads the ad, it waits, and the spinner stands where the menu was', (WidgetTester tester) async {
    final _Owner owner = await _open(tester, <Property>[_p('a', status: PropertyStatus.pending)]);
    owner.hold = Completer<Property?>();
    await tester.tap(_edit('a'));
    await tester.pump();
    expect(<Object?>[
      tester.widget<TextButton>(_edit('a')).onPressed,
      _in('a', find.byType(CircularProgressIndicator)).evaluate().length,
      _in('a', _menu).evaluate().length,
    ], <Object?>[null, 1, 0]);
    owner.hold!.complete(owner.whole('a'));
    for (int i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  });

  testWidgets('A PHONE\'S WIDTH at a large text size: the longest label fits and nothing overflows', (WidgetTester tester) async {
    await _open(
        tester,
        <Property>[
          _p('refused', status: PropertyStatus.rejected, note: 'الصور لا تطابق العقار', views: 12345),
          _p('held', deal: PropertyDealStatus.reserved, views: 99999),
        ],
        width: 320,
        textScale: 1.6);
    expect(tester.takeException(), isNull);
    expect(_in('refused', find.text('تعديل وإعادة الإرسال')), findsOneWidget);
  });
}
