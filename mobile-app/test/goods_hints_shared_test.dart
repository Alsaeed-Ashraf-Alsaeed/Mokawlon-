// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE HINTS OF THE FIVE SHARED BLOCKS AND OF THE «أخرى» TYPES (goods plan §9, G6, batch B8d, the last of B8; owner GO 25 Nov 2026, and on the form's Arabic, 26 Nov: «approve all of them but review and make sure they are descriptive»). The five blocks
// (`kCommonFields`, `kUnitFields`, `kSupplyFields`, `kRentFields`, `kWantedFields`) are asked of EVERY goods type of every family in every mode it is offered in, so a hint under one of them reads right for a bag of cement and for an excavator, for a
// seller, a hirer and a person writing a wish. `goods_hints_materials_test.dart` walks every type under every offer with no exemption (the rules, the coverage, `askedFor`'s wording of a mode); THIS file holds what is the blocks' and the «أخرى»
// types' alone: (1) every word as (question, mode) -> the label as drawn and the exact hint (`kSharedPins`, written out in `goods_hints_shared_pins.dart`), read against ALL the types that are asked the question; (2) the questions a MODE words for
// itself, and that every other question says the same in every mode; (3) the rules those words keep beyond the walk's (no «في السوق», no code a right-to-left line draws backwards, no example item); (4) the «أخرى» types: «حدد الصنف» in every mode, and
// what each family's «أخرى» type is asked; (5) step 3: the unit-bound questions under the label of the unit, and the price terms.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/marketplace/listing_form_plan.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';

import 'goods_hints_shared_pins.dart';

const ListingOfferType _sale = ListingOfferType.sale, _rent = ListingOfferType.rent, _buy = ListingOfferType.wantedBuy, _wantRent = ListingOfferType.wantedRent;

/// The 24 keys of the five blocks, written out (the same set `goods_hints_materials_test.dart` walks).
const Set<String> _blockKeys = <String>{
  'condition', 'origin', 'sellerKind', 'paymentTerms',
  'piecesPerUnit', 'packageWeight',
  'availability', 'leadTimeDays', 'deliveryScope', 'deliveryIncluded', 'offloading', 'warrantyMonths',
  'withOperator', 'minRentalPeriod', 'shiftHours', 'transportIncluded', 'fuelResponsibility', 'maintenanceResponsibility', 'insuranceCover', 'rentDeposit',
  'requestScope', 'neededByDate', 'neededDuration', 'deliveryToSite',
};

/// How many of the 146 types are asked each question in each mode, written out. The family counts: every type is sold and wanted to buy (146); 74 are hired and wanted to hire (the rentable ones, the 27 «أخرى» included); the questions of a
/// machine's engine (the operator, the shift, the fuel, «المشغّل» of a wish) are asked of 41 (the equipment family less its scaffolding, formwork and shoring, and less the cabin and the survey kit, plus the generator set); the unit block is
/// asked of the 98 that are not equipment, less the four that count a pallet in bags («عدد الأكياس في الطبلية», C1: cement, mortar, gypsum and tile adhesive are not asked «عدد القطع» as well): «عدد القطع» is asked of 94, «وزن العبوة» of all 98.
const Map<String, int> _askedOf = <String, int>{
  'condition|sale': 146, 'condition|rent': 74, 'condition|wantedBuy': 146, 'condition|wantedRent': 74,
  'origin|sale': 146, 'origin|rent': 74, 'origin|wantedBuy': 146, 'origin|wantedRent': 74,
  'sellerKind|sale': 146, 'sellerKind|rent': 74, 'sellerKind|wantedBuy': 146, 'sellerKind|wantedRent': 74,
  'paymentTerms|sale': 146, 'paymentTerms|rent': 74, 'paymentTerms|wantedBuy': 146, 'paymentTerms|wantedRent': 74,
  'piecesPerUnit|sale': 94, 'piecesPerUnit|wantedBuy': 94, 'packageWeight|sale': 98, 'packageWeight|wantedBuy': 98,
  'availability|sale': 146, 'availability|rent': 74, 'leadTimeDays|sale': 146, 'deliveryScope|sale': 146, 'deliveryScope|rent': 74, 'deliveryIncluded|sale': 146, 'offloading|sale': 146, 'warrantyMonths|sale': 146,
  'withOperator|rent': 41, 'minRentalPeriod|rent': 74, 'shiftHours|rent': 41, 'transportIncluded|rent': 74, 'fuelResponsibility|rent': 41, 'maintenanceResponsibility|rent': 74, 'insuranceCover|rent': 74, 'rentDeposit|rent': 74,
  'requestScope|wantedBuy': 146, 'requestScope|wantedRent': 41, 'neededByDate|wantedBuy': 146, 'neededByDate|wantedRent': 74, 'neededDuration|wantedRent': 74, 'deliveryToSite|wantedBuy': 146, 'deliveryToSite|wantedRent': 74,
};

Iterable<({ListingTypeSpec spec, ListingOfferType offer, SpecField field})> _blockQuestions() sync* {
  for (final ListingTypeSpec spec in kListingTypes.values) {
    for (final ListingOfferType offer in spec.offerTypes) {
      for (final SpecField f in askedFor(spec, offer)) {
        if (_blockKeys.contains(f.key)) yield (spec: spec, offer: offer, field: f);
      }
    }
  }
}

SpecField _asked(String type, ListingOfferType offer, String key) => askedFor(kListingTypes[type]!, offer).firstWhere((SpecField f) => f.key == key, orElse: () => throw StateError('$type / ${offer.name} does not ask $key'));

void main() {
  group('THE WORDS: every pin, question · mode → the label as drawn and the exact hint, for EVERY type that is asked it', () {
    test('there are 43 pins: the (question, mode) pairs the 146 types ask of the five blocks are exactly the pinned ones (none missing, none for a question nobody is asked)', () {
      expect(kSharedPins.length, 43);
      expect(<String>{for (final p in kSharedPins) p.key}, _blockKeys);
      final Set<String> pinned = <String>{for (final p in kSharedPins) '${p.key}|${p.offer.name}'};
      expect(pinned.length, 43, reason: 'no question is pinned twice in one mode');
      final Set<String> asked = <String>{for (final q in _blockQuestions()) '${q.field.key}|${q.offer.name}'};
      expect(asked.difference(pinned), isEmpty, reason: 'a block question asked in a mode, with no pin');
      expect(pinned.difference(asked), isEmpty, reason: 'a pin of a question no type is asked in that mode');
      expect(pinned, _askedOf.keys.toSet());
    });

    test('each pin: every type that is asked the question draws the pinned label and the pinned hint, and the number of types is the one written out', () {
      for (final p in kSharedPins) {
        int types = 0;
        for (final ListingTypeSpec spec in kListingTypes.values) {
          if (!spec.offerTypes.contains(p.offer)) continue;
          final Iterable<SpecField> found = askedFor(spec, p.offer).where((SpecField f) => f.key == p.key);
          if (found.isEmpty) continue;
          types++;
          expect(found.single.label, p.label, reason: '${spec.key} / ${p.offer.name} / ${p.key}: the label');
          expect(found.single.hint, p.hint, reason: '${spec.key} / ${p.offer.name} / ${p.key}: the hint');
        }
        expect(types, _askedOf['${p.key}|${p.offer.name}'], reason: 'how many types are asked ${p.key} in ${p.offer.name}');
      }
    });

    test('a block question that is asked drawn from `askedFor` is not drawn by another route with other words: the pins are what the form draws on step 2 and step 3 (`askedInStepTwo`, `unitBoundFieldsFor`, `priceTermFieldsFor`)', () {
      final Map<String, String> words = <String, String>{for (final p in kSharedPins) '${p.key}|${p.offer.name}': p.hint};
      for (final ListingTypeSpec spec in kListingTypes.values) {
        for (final ListingOfferType offer in spec.offerTypes) {
          for (final SpecField f in askedInStepTwo(spec, offer)) {
            if (_blockKeys.contains(f.key)) expect(f.hint, words['${f.key}|${offer.name}'], reason: '${spec.key} / ${offer.name} / ${f.key} (step 2)');
          }
          for (final SpecField f in priceTermFieldsFor(spec, offer, <String, dynamic>{'deliveryScope': 'داخل المدينة'})) {
            if (_blockKeys.contains(f.key)) expect(f.hint, words['${f.key}|${offer.name}'], reason: '${spec.key} / ${offer.name} / ${f.key} (step 3, a price term)');
          }
          for (final String unit in kListingUnits) {
            for (final SpecField f in unitBoundFieldsFor(spec, offer, unit)) {
              if (_blockKeys.contains(f.key)) expect(f.hint, words['${f.key}|${offer.name}'], reason: '${spec.key} / ${offer.name} / $unit / ${f.key} (step 3, bound to the unit)');
            }
          }
        }
      }
    });

    test('B5\'s two words stay: «نطاق الخدمة» of a hire, and «التركيب والفك» of a hired shoring type (an «أخرى» one included)', () {
      expect(_asked('excavator', _rent, 'deliveryScope').hint, 'إلى أين تنقل المعدة للمستأجر');
      expect(kRentServiceScopeHint, 'إلى أين تنقل المعدة للمستأجر');
      for (final String t in <String>['scaffoldFrame', 'steelFormwork', 'propJack', 'trenchShoring', 'timberFormwork', 'otherShoring']) {
        expect(_asked(t, _rent, 'installDismantle').hint, 'من يركّبها ويفكّها عند المستأجر، وهل في ذلك رسوم', reason: t);
      }
    });
  });

  group('THE WORDS OF A MODE: six questions say other words in other modes (five are B8d\'s, «نطاق الخدمة» of a hire is B5\'s), and every other question says the same words in all of them', () {
    test('«الحالة» is worded by the mode: a sale says what «فائض مشروع» and «مجدّد» are, a hire what «جديد» and «مجدّد» are (it is not offered «فائض مشروع»), a wish what it accepts and names «أي حالة»', () {
      const String saleWords = 'فائض مشروع: جديد زاد عن مشروع، ومجدّد: مستعمل أُعيد تأهيله';
      const String hireWords = 'جديد لم يُستعمل أبدًا، ومجدّد أُعيد تأهيله بعد الاستعمال';
      const String wishWords = 'الحالة التي تقبلها، واختر «أي حالة» إن كانت لا تهمك';
      for (final String t in <String>['cement', 'excavator', 'powerTool', 'engineParts', 'otherBinders', 'otherMiscGeneral']) {
        final ListingTypeSpec spec = kListingTypes[t]!;
        for (final ListingOfferType offer in spec.offerTypes) {
          final SpecField f = _asked(t, offer, 'condition');
          expect(f.hint, const <ListingOfferType, String>{_sale: saleWords, _rent: hireWords, _buy: wishWords, _wantRent: wishWords}[offer], reason: '$t / ${offer.name}');
          expect(f.label, offer == _buy || offer == _wantRent ? 'الحالة المقبولة' : 'الحالة', reason: '$t / ${offer.name}');
        }
      }
      // A sentence that names a chip names a chip the mode SHOWS: «فائض مشروع» is a chip of every sale and of no hire (146 types, 74 of them hired), and «أي حالة» a chip of a wish and of nothing else.
      int sales = 0, hires = 0;
      for (final ListingTypeSpec spec in kListingTypes.values) {
        List<String> shown(ListingOfferType offer) {
          final SpecField f = _asked(spec.key, offer, 'condition');
          return <String>[for (final String o in f.options) if (!f.retired.contains(o)) o];
        }
        expect(shown(_sale), contains('فائض مشروع'), reason: '${spec.key}: the sale names «فائض مشروع» and shows it');
        sales++;
        expect(shown(_sale), isNot(contains('أي حالة')), reason: spec.key);
        expect(shown(_buy), contains('أي حالة'), reason: spec.key);
        if (!spec.offerTypes.contains(_rent)) continue;
        hires++;
        expect(shown(_rent), isNot(contains('فائض مشروع')), reason: '${spec.key}: a hire is not offered «فائض مشروع»');
        expect(shown(_rent), isNot(contains('أي حالة')), reason: spec.key);
        expect(shown(_wantRent), isNot(contains('فائض مشروع')), reason: spec.key);
        expect(shown(_wantRent), contains('أي حالة'), reason: spec.key);
      }
      expect((sales, hires), (146, 74));
      expect(kRentConditionHint, hireWords);
      expect(kWantedConditionHint, wishWords);
      expect(hireWords.contains('فائض'), isFalse, reason: 'a hire\'s words name no chip it is not offered');
      expect(wishWords.contains('«أي حالة»'), isTrue, reason: 'the chip is quoted, so «اختر أي حالة» is not read as «pick any chip»');
      expect(saleWords.contains('أي حالة') || hireWords.contains('أي حالة'), isFalse, reason: 'only the wish names «أي حالة»');
      expect(<String>{saleWords, hireWords, wishWords}.length, 3, reason: 'three modes, three sentences');
    });

    test('«صفة المعلن» of a wish says whose kind it is («صاحب الطلب») and gives examples that are chips it shows; a sale and a hire keep the catalogue\'s words, which tell a seller not to answer with the maker\'s', () {
      const String sellerWords = 'صفتك أنت كصاحب الإعلان، لا صفة الشركة المصنّعة';
      const String wishWords = 'صفتك أنت كصاحب الطلب، مثل مقاول أو مصنع أو فرد';
      for (final String t in <String>['cement', 'excavator', 'powerTool', 'engineParts', 'otherBinders', 'otherMiscGeneral']) {
        final ListingTypeSpec spec = kListingTypes[t]!;
        for (final ListingOfferType offer in spec.offerTypes) {
          final SpecField f = _asked(t, offer, 'sellerKind');
          final bool wish = offer == _buy || offer == _wantRent;
          expect(f.hint, wish ? wishWords : sellerWords, reason: '$t / ${offer.name}');
          expect(f.label, 'صفة المعلن', reason: '$t / ${offer.name}');
          expect(f.required, !wish, reason: '$t / ${offer.name}: a wish requires nothing');
          for (final String example in <String>['مقاول', 'مصنع', 'فرد']) {
            expect(f.options, contains(example), reason: '$t / ${offer.name}: «$example» is an example the hint gives');
          }
        }
      }
      expect(kWantedSellerKindHint, wishWords);
      expect(wishWords.contains('الإعلان'), isFalse, reason: 'a wish is a request, not an ad');
      expect(wishWords.contains('الشركة المصنّعة'), isFalse, reason: 'a buyer has no maker to confuse himself with');
    });

    test('«التوفر» of a hire has no shipment on its way and no hand-over of a sale, and the sale\'s names both: a hire offers «متوفر الآن», «متوفر حسب الطلب» and «أخرى», a sale also «دفعة قادمة» and «كمية محدودة»', () {
      const String sale = 'جاهزة عندك للتسليم، أو تجهّزها بعد الطلب، أو في دفعة قادمة';
      const String hire = 'جاهزة عندك للتأجير، أو تجهّزها للمستأجر بعد الطلب';
      for (final String t in <String>['cement', 'excavator', 'powerTool', 'otherTools', 'generatorSet']) {
        final String hint = _asked(t, _sale, 'availability').hint!;
        expect(hint, sale, reason: t);
        // A maker prepares the thing after the order, a reseller brings it: «تجهّزها» is both, and «دفعة» is any batch, not an import (the chip is «دفعة قادمة»).
        expect(hint.contains('تجلبها'), isFalse, reason: '$t: «تجلبها» is a reseller\'s verb');
        expect(hint.contains('شحنة'), isFalse, reason: '$t: a shipment narrows «دفعة قادمة» to an import');
      }
      for (final String t in <String>['excavator', 'powerTool', 'otherTools', 'generatorSet', 'scaffoldFrame']) {
        final SpecField f = _asked(t, _rent, 'availability');
        expect(f.hint, hire, reason: t);
        expect(f.hint!.contains('شحنة'), isFalse, reason: '$t: a hire has no shipment on its way');
        expect(f.hint!.contains('تسليم'), isFalse, reason: '$t: a hire is not a hand-over');
        expect(f.hint!.contains('دفعة'), isFalse, reason: '$t: a hire has no batch coming');
        expect(f.options.where((String o) => !f.retired.contains(o)).toList(), <String>['متوفر الآن', 'متوفر حسب الطلب', 'أخرى'], reason: t);
      }
      expect(_asked('cement', _sale, 'availability').options, contains('دفعة قادمة'));
      expect(hire, isNot(sale));
    });

    test('«نطاق الطلب» of a wish to buy asks whether the supplier also fits it, «المشغّل» of a wish to hire who drives it; «مطلوب التوصيل للموقع» says the order reaches the site instead of being collected, «مطلوب نقلها للموقع» that the person need not carry the machine', () {
      for (final String t in <String>['cement', 'excavator', 'otherBinders', 'engineParts']) {
        expect(_asked(t, _buy, 'requestScope').hint, 'هل تريد التوريد وحده، أم معه التركيب في موقعك', reason: t);
        expect(_asked(t, _buy, 'deliveryToSite').hint, 'نعم إذا كنت لا تريد استلام الطلب بنفسك من المورّد', reason: t);
      }
      for (final String t in <String>['excavator', 'mobileCrane', 'generatorSet', 'otherHeavyEquipment']) {
        final SpecField scope = _asked(t, _wantRent, 'requestScope');
        expect(scope.label, 'المشغّل', reason: t);
        expect(scope.hint, 'هل تريدها مع مشغّل من المؤجّر، أم تشغّلها بنفسك', reason: t);
        expect(scope.options.where((String o) => !scope.retired.contains(o)).toList(), <String>['تأجير بدون مشغل', 'تأجير مع مشغل', 'أخرى'], reason: t);
      }
      for (final String t in <String>['excavator', 'scaffoldFrame', 'powerTool', 'otherTools']) {
        final SpecField bring = _asked(t, _wantRent, 'deliveryToSite');
        expect(bring.label, 'مطلوب نقلها للموقع', reason: t);
        expect(bring.hint, 'نعم إذا كنت لا تريد نقل المعدة بنفسك إلى موقعك', reason: t);
      }
      // A wish to hire of a type with no engine is asked no «المشغّل».
      expect(askedFor(kListingTypes['scaffoldFrame']!, _wantRent).where((SpecField f) => f.key == 'requestScope'), isEmpty);
    });

    test('every other question says the same label and the same words in every mode it is asked in (so a hint is never made to address a seller, a hirer or a buyer without a pin saying so)', () {
      const Set<String> byMode = <String>{'condition', 'sellerKind', 'availability', 'deliveryScope', 'requestScope', 'deliveryToSite'};
      final Map<String, Set<String>> labels = <String, Set<String>>{}, hints = <String, Set<String>>{};
      for (final p in kSharedPins) {
        labels.putIfAbsent(p.key, () => <String>{}).add(p.label);
        hints.putIfAbsent(p.key, () => <String>{}).add(p.hint);
      }
      for (final String key in _blockKeys) {
        if (byMode.contains(key)) {
          expect(hints[key]!.length, greaterThan(1), reason: '$key is worded per mode, and the pins say so');
        } else {
          expect(hints[key]!.length, 1, reason: '$key says one thing in every mode');
          expect(labels[key]!.length, 1, reason: '$key has one label in every mode');
        }
      }
      // The questions worded per mode are exactly these six: «نطاق الخدمة» of a hire is B5\'s, the other five are B8d\'s («نطاق الطلب» and «مطلوب التوصيل للموقع» each have a wish to hire\'s own words, «الحالة» has a hire\'s and a wish\'s beside the sale\'s, «صفة المعلن» a wish\'s, «التوفر» a hire\'s).
      expect(byMode.length, 6);
      // How many different sentences each says: «الحالة» three (a sale, a hire, a wish: the two wishes say the same), every other two («صفة المعلن»: the seller\'s, then the wish\'s; the rest: one mode\'s and the other\'s).
      expect(<String, int>{for (final String k in byMode) k: hints[k]!.length}, <String, int>{'condition': 3, 'sellerKind': 2, 'availability': 2, 'deliveryScope': 2, 'requestScope': 2, 'deliveryToSite': 2});
    });
  });

  group('THE RULES the block words keep, beyond the walk\'s (every hint of the goods catalogue)', () {
    const List<String> never = <String>['في السوق', 'المعروض', 'المعروضة', 'الآن', 'إلزامي', 'مطابق', 'مضمون', 'يجب', 'ملزم', 'يلزم', 'ممنوع', 'قانون', 'سوف', 'سنقوم'];

    test('one short sentence: at most 60 characters, no full stop anywhere, none of the words a hint never says (the market, the stock now, a duty or a promise), Latin digits only', () {
      for (final String hint in <String>[for (final p in kSharedPins) p.hint, kOtherKindHint]) {
        expect(hint.length, lessThanOrEqualTo(60), reason: hint);
        expect(hint.length, greaterThan(20), reason: '$hint: says something');
        expect(hint.contains('.'), isFalse, reason: hint);
        expect(hint.endsWith('،'), isFalse, reason: hint);
        for (final String word in never) {
          expect(hint.contains(word), isFalse, reason: '$hint: «$word»');
        }
        expect(RegExp('[٠-٩۰-۹]').hasMatch(hint), isFalse, reason: '$hint: an Arabic-Indic digit');
        expect(hint.startsWith('اختر ') || hint.startsWith('أدخل ') || hint.startsWith('اكتب '), isFalse, reason: '$hint: opens with an order');
      }
    });

    test('no number is written between two signs a right-to-left line draws backwards («×» or «-» between digits): the examples are single numbers, drawn as written', () {
      final RegExp backwards = RegExp('[0-9][×x\\-/][0-9]');
      for (final String hint in <String>[for (final p in kSharedPins) p.hint, kOtherKindHint]) {
        expect(backwards.hasMatch(hint), isFalse, reason: hint);
      }
    });

    test('«حدد الصنف» names ANY thing of the group and no example item: no digit, and none of the 119 named types\' labels is in it', () {
      expect(kOtherKindHint, 'اسمه الشائع عند التجار، مع نوعه أو مقاسه أو موديله');
      expect(RegExp('[0-9]').hasMatch(kOtherKindHint), isFalse);
      for (final ListingTypeSpec spec in kListingTypes.values) {
        if (spec.label == 'أخرى' || spec.label.length < 4) continue;
        expect(kOtherKindHint.contains(spec.label), isFalse, reason: '${spec.key}: «${spec.label}» is an example item');
      }
    });

    test('an example of a number is a number a seller of ANY of the types that are asked it would write (a day count, a count of pieces, a weight): the examples are 3, 12, 50, 8 or 10, 10 days or 3 months', () {
      expect(kSharedPins.firstWhere((p) => p.key == 'leadTimeDays').hint.endsWith('مثل 3'), isTrue);
      expect(kSharedPins.firstWhere((p) => p.key == 'piecesPerUnit' && p.offer == _sale).hint.contains('، مثل 12،'), isTrue, reason: 'the example is 12, and the hint goes on to say when to leave the box empty');
      expect(kSharedPins.firstWhere((p) => p.key == 'packageWeight' && p.offer == _sale).hint.endsWith('مثل 50'), isTrue);
      expect(kSharedPins.firstWhere((p) => p.key == 'shiftHours').hint.endsWith('مثل 8 أو 10'), isTrue);
      expect(kSharedPins.firstWhere((p) => p.key == 'neededDuration').hint.endsWith('مثل 10 أيام أو 3 أشهر'), isTrue);
    });

    test('a block question that is a number draws a hint that says what its box does not: where the number is counted from, or what is left out of it (the unit is already drawn on the box)', () {
      // «مدة الضمان» (months) and «مدة التوريد» (days) are drawn with their unit; «بالأشهر» or «بالأيام» alone would repeat it.
      for (final String key in <String>['warrantyMonths', 'leadTimeDays', 'shiftHours']) {
        final String hint = kSharedPins.firstWhere((p) => p.key == key).hint;
        expect(hint.startsWith('بالأشهر'), isFalse, reason: key);
        expect(hint.startsWith('بالأيام'), isFalse, reason: key);
        expect(hint.startsWith('بالساعات'), isFalse, reason: key);
      }
    });
  });

  group('THE «أخرى» TYPES: «حدد الصنف» says how to name any thing of the group, in every mode, and the block questions say the blocks\' words', () {
    test('all 27 are walked: each is asked «حدد الصنف» (required, a text) first, in all four modes, with the one hint', () {
      expect(kOtherTypes.length, 27);
      expect(<String>{for (final ListingTypeSpec s in kListingTypes.values) if (s.label == 'أخرى') s.key}, kOtherTypes.toSet());
      for (final String t in kOtherTypes) {
        final ListingTypeSpec spec = kListingTypes[t]!;
        expect(spec.offerTypes, <ListingOfferType>[_sale, _rent, _buy, _wantRent], reason: t);
        for (final ListingOfferType offer in spec.offerTypes) {
          final SpecField first = askedFor(spec, offer).first;
          expect(first.key, 'otherKind', reason: '$t / ${offer.name}');
          expect(first.label, 'حدد الصنف', reason: '$t / ${offer.name}');
          expect(first.kind, SpecKind.text, reason: '$t / ${offer.name}');
          expect(first.required, isTrue, reason: '$t / ${offer.name}: a wish names its «أخرى» too');
          expect(first.hint, kOtherKindHint, reason: '$t / ${offer.name}');
        }
      }
    });

    test('what a materials, an equipment, a tools, a spare-parts and a general «أخرى» type asks, in order, in every mode, is written out: the one question of its own, then the blocks\', each with its hint', () {
      const Map<String, List<String>> expected = <String, List<String>>{
        'otherBinders|sale': <String>['otherKind', 'condition', 'origin', 'sellerKind', 'paymentTerms', 'piecesPerUnit', 'packageWeight', 'availability', 'leadTimeDays', 'deliveryScope', 'deliveryIncluded', 'offloading', 'warrantyMonths'],
        'otherBinders|rent': <String>['otherKind', 'condition', 'origin', 'sellerKind', 'paymentTerms', 'availability', 'deliveryScope', 'minRentalPeriod', 'transportIncluded', 'maintenanceResponsibility', 'insuranceCover', 'rentDeposit'],
        'otherBinders|wantedBuy': <String>['otherKind', 'condition', 'origin', 'sellerKind', 'paymentTerms', 'piecesPerUnit', 'packageWeight', 'requestScope', 'neededByDate', 'deliveryToSite'],
        'otherBinders|wantedRent': <String>['otherKind', 'condition', 'origin', 'sellerKind', 'paymentTerms', 'neededByDate', 'neededDuration', 'deliveryToSite'],
        'otherHeavyEquipment|sale': <String>['otherKind', 'condition', 'origin', 'sellerKind', 'paymentTerms', 'manufactureYear', 'operatingHours', 'powerSource', 'serialNumber', 'hercRegistered', 'inspectionValidTo', 'maintenanceStatus', 'ownershipDoc', 'availability', 'leadTimeDays', 'deliveryScope', 'deliveryIncluded', 'offloading', 'warrantyMonths'],
        'otherHeavyEquipment|rent': <String>['otherKind', 'condition', 'origin', 'sellerKind', 'paymentTerms', 'manufactureYear', 'operatingHours', 'powerSource', 'serialNumber', 'hercRegistered', 'inspectionValidTo', 'maintenanceStatus', 'ownershipDoc', 'availability', 'deliveryScope', 'withOperator', 'minRentalPeriod', 'shiftHours', 'transportIncluded', 'fuelResponsibility', 'maintenanceResponsibility', 'insuranceCover', 'rentDeposit'],
        'otherHeavyEquipment|wantedBuy': <String>['otherKind', 'condition', 'origin', 'sellerKind', 'paymentTerms', 'manufactureYear', 'requestScope', 'neededByDate', 'deliveryToSite'],
        'otherHeavyEquipment|wantedRent': <String>['otherKind', 'condition', 'origin', 'sellerKind', 'paymentTerms', 'manufactureYear', 'requestScope', 'neededByDate', 'neededDuration', 'deliveryToSite'],
        'otherShoring|rent': <String>['otherKind', 'installDismantle', 'condition', 'origin', 'sellerKind', 'paymentTerms', 'manufactureYear', 'inspectionValidTo', 'maintenanceStatus', 'ownershipDoc', 'availability', 'deliveryScope', 'minRentalPeriod', 'transportIncluded', 'maintenanceResponsibility', 'insuranceCover', 'rentDeposit'],
        'otherTools|sale': <String>['otherKind', 'condition', 'origin', 'sellerKind', 'paymentTerms', 'piecesPerUnit', 'packageWeight', 'availability', 'leadTimeDays', 'deliveryScope', 'deliveryIncluded', 'offloading', 'warrantyMonths'],
        'otherSpareParts|wantedBuy': <String>['otherKind', 'condition', 'origin', 'sellerKind', 'paymentTerms', 'piecesPerUnit', 'packageWeight', 'requestScope', 'neededByDate', 'deliveryToSite'],
        'otherMiscGeneral|rent': <String>['otherKind', 'condition', 'origin', 'sellerKind', 'paymentTerms', 'availability', 'deliveryScope', 'minRentalPeriod', 'transportIncluded', 'maintenanceResponsibility', 'insuranceCover', 'rentDeposit'],
      };
      for (final MapEntry<String, List<String>> e in expected.entries) {
        final List<String> parts = e.key.split('|');
        final ListingOfferType offer = ListingOfferType.values.firstWhere((ListingOfferType o) => o.name == parts[1]);
        final List<SpecField> asked = askedFor(kListingTypes[parts[0]]!, offer);
        expect(asked.map((SpecField f) => f.key).toList(), e.value, reason: e.key);
        for (final SpecField f in asked) {
          expect((f.hint ?? '').trim(), isNotEmpty, reason: '${e.key} / ${f.key}');
        }
      }
    });

    test('an «أخرى» type says under each block question the SAME words a named type of its family says (the block is declared once): a binder, a crane, a power tool and an engine part, in a sale', () {
      final Map<String, String> words = <String, String>{for (final p in kSharedPins) if (p.offer == _sale) p.key: p.hint};
      // The named binder is ready-mix concrete: cement counts its pallet in bags and is not asked «عدد القطع» (C1), which the «أخرى» type of the group still is.
      const Map<String, String> named = <String, String>{'otherBinders': 'readyMixConcrete', 'otherLiftingEquipment': 'mobileCrane', 'otherTools': 'powerTool', 'otherSpareParts': 'engineParts'};
      for (final MapEntry<String, String> e in named.entries) {
        for (final SpecField f in askedFor(kListingTypes[e.key]!, _sale)) {
          if (!words.containsKey(f.key)) continue;
          expect(f.hint, words[f.key], reason: '${e.key} / ${f.key}');
          expect(_asked(e.value, _sale, f.key).hint, words[f.key], reason: '${e.value} / ${f.key}');
        }
      }
    });
  });

  group('STEP 3: the unit-bound questions under the label of the unit, and the price terms', () {
    test('«عدد القطع في …» (a pallet, a carton, a set, a box) and «وزن …» (a bag, a box, a carton) are asked under the label of the unit with the block\'s hint, for a sale and for a wish to buy, a named type and an «أخرى» type alike', () {
      const String pieces = 'القطع لا العبوات، مثل 12، واتركه فارغًا لما لا يُعدّ بالقطعة', weight = 'وزن ما في العبوة دون وزن العبوة نفسها، مثل 50';
      const Map<String, String> piecesLabels = <String, String>{'طبلية': 'عدد القطع في الطبلية الواحدة', 'كرتون': 'عدد القطع في الكرتون الواحد', 'طقم': 'عدد القطع في الطقم الواحد', 'علبة': 'عدد القطع في العلبة الواحدة'};
      const Map<String, String> weightLabels = <String, String>{'كيس': 'وزن الكيس الواحد', 'علبة': 'وزن العلبة الواحدة', 'كرتون': 'وزن الكرتون الواحد'};
      for (final String t in <String>['ceramicPorcelain', 'otherSpareParts', 'handTool', 'otherMiscGeneral']) {
        for (final ListingOfferType offer in <ListingOfferType>[_sale, _buy]) {
          for (final MapEntry<String, String> e in piecesLabels.entries) {
            final List<SpecField> bound = unitBoundFieldsFor(kListingTypes[t]!, offer, e.key).where((SpecField f) => f.key == 'piecesPerUnit').toList();
            expect(bound.length, 1, reason: '$t / ${offer.name} / ${e.key}');
            expect(bound.single.label, e.value, reason: '$t / ${offer.name} / ${e.key}');
            expect(bound.single.hint, pieces, reason: '$t / ${offer.name} / ${e.key}');
          }
          for (final MapEntry<String, String> e in weightLabels.entries) {
            final List<SpecField> bound = unitBoundFieldsFor(kListingTypes[t]!, offer, e.key).where((SpecField f) => f.key == 'packageWeight').toList();
            expect(bound.length, 1, reason: '$t / ${offer.name} / ${e.key}');
            expect(bound.single.label, e.value, reason: '$t / ${offer.name} / ${e.key}');
            expect(bound.single.hint, weight, reason: '$t / ${offer.name} / ${e.key}');
          }
        }
      }
      // Cement, mortar, gypsum and tile adhesive count a pallet in bags: under «طبلية» they are asked «عدد الأكياس في الطبلية الواحدة» and no «عدد القطع» (C1), while the bag's weight is asked as before (CONTROL: the weight is found, so the absence of the pieces is not a finder that cannot see).
      for (final String t in <String>['cement', 'mortarPlaster', 'gypsumPowder', 'tileAdhesiveGrout']) {
        for (final ListingOfferType offer in <ListingOfferType>[_sale, _buy]) {
          for (final String unit in <String>['طبلية', 'كرتون', 'طقم', 'علبة']) {
            expect(unitBoundFieldsFor(kListingTypes[t]!, offer, unit).where((SpecField f) => f.key == 'piecesPerUnit'), isEmpty, reason: '$t / ${offer.name} / $unit');
          }
          // B12: the pallet asks its bags, then the weight of ONE bag (the same question as under the bag, worded with the bag and never with the pallet), and nothing else.
          expect(unitBoundFieldsFor(kListingTypes[t]!, offer, 'طبلية').map((SpecField f) => f.label).toList(), <String>['عدد الأكياس في الطبلية الواحدة', 'وزن الكيس الواحد'], reason: '$t / ${offer.name}: the pallet asks its bags, then one bag\'s weight, and nothing else');
          expect(unitBoundFieldsFor(kListingTypes[t]!, offer, 'طبلية').where((SpecField f) => f.key == 'packageWeight').single.hint, weight, reason: '$t / ${offer.name}: the weight under the pallet carries the block\'s hint');
          expect(unitBoundFieldsFor(kListingTypes[t]!, offer, 'كيس').map((SpecField f) => f.label).toList(), <String>['وزن الكيس الواحد'], reason: '$t / ${offer.name}: CONTROL, the bag\'s weight is asked');
        }
      }
      // B12, CONTROL: the types that do NOT count a pallet in bags are asked no weight under «طبلية» (their pieces are asked, so the finder sees what it should), in a sale and in a wish to buy.
      for (final String t in <String>['ceramicPorcelain', 'doorWood', 'powerTool', 'interlockPavers', 'otherSpareParts', 'handTool', 'otherMiscGeneral']) {
        for (final ListingOfferType offer in <ListingOfferType>[_sale, _buy]) {
          final List<String> keys = unitBoundFieldsFor(kListingTypes[t]!, offer, 'طبلية').map((SpecField f) => f.key).toList();
          expect(keys, contains('piecesPerUnit'), reason: '$t / ${offer.name}: CONTROL, the pieces of the pallet are asked');
          expect(keys, isNot(contains('packageWeight')), reason: '$t / ${offer.name}: a pallet of these has no bag to weigh');
        }
      }
      // A hire has no unit, so it is asked neither; an engine machine is asked neither in any mode (the unit block is not its).
      expect(unitBoundFieldsFor(kListingTypes['otherSpareParts']!, _rent, 'كرتون'), isEmpty);
      expect(unitBoundFieldsFor(kListingTypes['excavator']!, _sale, 'وحدة'), isEmpty);
    });

    test('the price terms of step 3: «السعر شامل التوصيل» of a sale (once it delivers), «السعر شامل النقل إلى الموقع» and «مبلغ التأمين (الضمان)» of a hire, «طريقة السداد» of every mode, each with its hint', () {
      const String payment = 'دفعة ومتبقي: جزء مقدّم ثم الباقي، وآجل: الدفع بعد التسليم';
      final Map<String, dynamic> delivers = <String, dynamic>{'deliveryScope': 'داخل المدينة'};
      for (final String t in <String>['cement', 'excavator', 'otherTools', 'otherHeavyEquipment']) {
        final List<SpecField> sale = priceTermFieldsFor(kListingTypes[t]!, _sale, delivers);
        expect(sale.map((SpecField f) => f.key).toList(), <String>['deliveryIncluded', 'paymentTerms'], reason: t);
        expect(sale.first.hint, 'نعم إذا لم يدفع المشتري أجرة إضافية للتوصيل إلى موقعه', reason: t);
        expect(sale.last.hint, payment, reason: t);
        // No delivery, no question about it.
        expect(priceTermFieldsFor(kListingTypes[t]!, _sale, <String, dynamic>{'deliveryScope': 'بدون توصيل'}).map((SpecField f) => f.key).toList(), <String>['paymentTerms'], reason: t);
        final List<SpecField> hire = priceTermFieldsFor(kListingTypes[t]!, _rent, delivers);
        expect(hire.map((SpecField f) => f.key).toList(), <String>['transportIncluded', 'rentDeposit', 'paymentTerms'], reason: t);
        expect(hire.first.label, 'السعر شامل النقل إلى الموقع', reason: t);
        expect(hire.first.hint, 'نعم إذا لم يدفع المستأجر أجرة نقل المعدة إلى موقعه', reason: t);
        expect(hire[1].label, 'مبلغ التأمين (الضمان)', reason: t);
        expect(hire[1].hint, 'مبلغ تأخذه من المستأجر ضمانًا لسلامة المعدة وإعادتها', reason: t);
        expect(hire.last.hint, payment, reason: t);
        for (final ListingOfferType wish in <ListingOfferType>[_buy, _wantRent]) {
          final List<SpecField> terms = priceTermFieldsFor(kListingTypes[t]!, wish, delivers);
          expect(terms.map((SpecField f) => f.key).toList(), <String>['paymentTerms'], reason: '$t / ${wish.name}');
          expect(terms.single.hint, payment, reason: '$t / ${wish.name}');
        }
      }
    });
  });
}
