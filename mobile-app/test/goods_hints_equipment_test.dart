// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE HINTS OF THE EQUIPMENT FAMILY (goods plan §9, G6, batch B8b; owner GO 25 Nov 2026, and on the form's Arabic, 26 Nov: «approve all of them but review and make sure they are descriptive»). The family's 41 types (the 7 «أخرى»
// ones are walked too, and their words are in `goods_hints_shared_test.dart`) are walked, in every mode each is offered in, by `goods_hints_materials_test.dart`: a hint under every question, the five shared blocks' included (B8d), the rules (not the label, no full stop, 60 characters,
// Latin digits, no duty, no «المعروض», no «الآن»), every hint carried is a pinned one. THIS file holds what is the family's alone: (1) every word, as (type, mode, question) -> exact hint (`kEquipmentPins`, written out by hand in
// `goods_hints_equipment_pins.dart`) and each of them is a question the type is asked in that mode; (2) THE MACHINE BLOCK, the eight questions only a machine is asked, with the words of each written out and the types that ask each of them;
// (3) THE SHARED CONSTS the family uses, one declaration and one hint for every type that does, each user listed here by hand; (4) the places where one key means another thing.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/marketplace/listing_form_plan.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';

import 'goods_hints_equipment_pins.dart';

const ListingOfferType _sale = ListingOfferType.sale, _rent = ListingOfferType.rent, _buy = ListingOfferType.wantedBuy, _wantRent = ListingOfferType.wantedRent;

SpecField _asked(String type, ListingOfferType offer, String key) => askedFor(kListingTypes[type]!, offer).firstWhere((SpecField f) => f.key == key, orElse: () => throw StateError('$type / ${offer.name} does not ask $key'));

String _hintOf(String type, String key) => kListingTypes[type]!.fields.firstWhere((SpecField f) => f.key == key).hint ?? '(no hint)';

/// The words of «سنة الصنع (من)» in a WISH (a wish has no plate to read, so it says what the number is: the oldest model it accepts). A sale and a hire say `_machineWords['manufactureYear']`.
const String _wishYear = 'أقدم سنة صنع تقبلها، مثل 2018';

/// The eight questions of the machine block and their words, written out. The equipment family asks them of every type (a wish only the year, and says `_wishYear` under it); «مصدر الطاقة» is also declared by types of other families, and says the same there.
const Map<String, String> _machineWords = <String, String>{
  'manufactureYear': 'من لوحة الصانع أو الاستمارة إن وُجدت، مثل 2018',
  'operatingHours': 'من عداد الساعات في المعدة لا الكيلومترات، مثل 4500 ساعة',
  'powerSource': 'الوقود أو الكهرباء التي يعمل بها، كما في بيانات الصانع',
  'serialNumber': 'مختوم على هيكل المعدة أو لوحتها، وفي الاستمارة إن وُجدت',
  'hercRegistered': 'نعم إن سُجّلت المعدة في المركز التابع لهيئة المواصفات',
  'inspectionValidTo': 'تاريخ انتهاء الشهادة كما هو مكتوب عليها، لا تاريخ إصدارها',
  'maintenanceStatus': 'بالوكالة عند وكيل الماركة المعتمد، وبورشة عند ورشة أخرى',
  'ownershipDoc': 'وثيقة باسم المالك، أو البيان الجمركي إن كانت مستوردة',
};

/// «مصدر الطاقة» under the seven machines that are not offered «كهرباء» (goods catalogue C5a, `kRetiredChipsOfType`): the hint is no longer the machine block's («الوقود أو الكهرباء…» would name a chip that is not there) but the fuel of the engine, and a lowbed trailer's is its own (the tractor's
/// fuel, and the question may be left empty). In a sale and a hire alike; every other type that asks the question says `_machineWords['powerSource']`. Written out by hand, never read from the table.
const Map<String, String> _dieselClassPower = <String, String>{
  'bulldozer': 'الوقود الذي يشغّل المحرك، كما في بيانات الصانع',
  'grader': 'الوقود الذي يشغّل المحرك، كما في بيانات الصانع',
  'asphaltPaver': 'الوقود الذي يشغّل المحرك، كما في بيانات الصانع',
  'waterTanker': 'الوقود الذي يشغّل المحرك، كما في بيانات الصانع',
  'lowbedTrailer': 'وقود محرك الرأس القاطر، واتركه فارغًا للمقطورة وحدها',
  'flatbedTruck': 'الوقود الذي يشغّل المحرك، كما في بيانات الصانع',
  'fuelTanker': 'الوقود الذي يشغّل المحرك، كما في بيانات الصانع',
};

/// The seven equipment types that have no engine of their own (a scaffold is put up, a cabin is lifted, a survey instrument is carried): the machine block does not ask them its four engine questions.
const List<String> _withoutEngine = <String>['portableCabin', 'surveyEquipment', 'scaffoldFrame', 'steelFormwork', 'propJack', 'timberFormwork', 'trenchShoring'];

void main() {
  group('THE WORDS: every pin of the equipment family, type · mode · question → the exact hint', () {
    test('there are pins across every group of the family, and every one is a question the type is asked in that mode', () {
      expect(kEquipmentPins.length, greaterThan(80));
      final Set<ListingGroup> groups = <ListingGroup>{for (final p in kEquipmentPins) kListingTypes[p.type]!.group};
      expect(groups, <ListingGroup>{ListingGroup.heavyEquipment, ListingGroup.plantEquipment, ListingGroup.liftingEquipment, ListingGroup.siteEquipment, ListingGroup.transport, ListingGroup.shoring});
      for (final p in kEquipmentPins) {
        expect(kEquipmentTypes, contains(p.type));
        expect(kListingTypes[p.type]!.group.family, ListingFamily.equipment, reason: p.type);
        expect(p.hint.length, lessThanOrEqualTo(60), reason: '${p.type} / ${p.key}');
      }
      // All four modes are pinned: a hint is not a seller's alone.
      expect(<ListingOfferType>{for (final p in kEquipmentPins) p.offer}, <ListingOfferType>{_sale, _rent, _buy, _wantRent});
    });

    test('each pin', () {
      for (final p in kEquipmentPins) {
        expect(_asked(p.type, p.offer, p.key).hint, p.hint, reason: '${p.type} / ${p.offer.name} / ${p.key}');
      }
    });

    test('every question an equipment type (not «أخرى») declares itself, a shared const or a spread block\'s included, has a pin of its key, and each key pinned is one an equipment type declares or the machine block holds', () {
      final Set<String> pinnedKeys = <String>{for (final p in kEquipmentPins) p.key};
      final Set<String> declared = <String>{
        for (final String t in kEquipmentTypes)
          for (final SpecField f in kListingTypes[t]!.fields) f.key,
      };
      // «السماكة» and «الطول» are pinned under the type that carries them; «الحمولة», «السعة», «المقاس», «البحر» and «السعر شامل التركيب» are B8a's words and pinned in `goods_hints_materials_test.dart` (read against the equipment users below).
      const Set<String> pinnedByB8a = <String>{'capacityTons', 'tankCapacityL', 'dimensions', 'thicknessMm', 'spanM'};
      expect(declared.difference(pinnedKeys).difference(pinnedByB8a), isEmpty, reason: 'a question an equipment type declares itself, with no pin of its words');
      final Set<String> machine = <String>{for (final SpecField f in kMachineFields) f.key};
      expect(pinnedKeys.difference(declared).difference(machine), isEmpty, reason: 'a pin of a question no equipment type declares and the machine block does not hold');
      expect(declared.length, greaterThan(45));
    });
  });

  group('THE MACHINE BLOCK: the eight questions only a machine is asked, worded for every type that asks them', () {
    test('every equipment type is asked the questions of the block it is asked, with the words written out, in every mode', () {
      int dieselClass = 0;
      for (final String t in kEquipmentTypes) {
        final ListingTypeSpec spec = kListingTypes[t]!;
        final bool engine = !_withoutEngine.contains(t);
        for (final ListingOfferType offer in spec.offerTypes) {
          final Map<String, SpecField> asked = <String, SpecField>{
            for (final SpecField f in askedFor(spec, offer))
              if (_machineWords.containsKey(f.key)) f.key: f,
          };
          // What a machine is asked: a sale and a hire the whole block (a thing with no engine, four of the eight), a wish the year alone.
          final Set<String> expected = offer == _buy || offer == _wantRent
              ? <String>{'manufactureYear'}
              : engine
                  ? _machineWords.keys.toSet()
                  : <String>{'manufactureYear', 'inspectionValidTo', 'maintenanceStatus', 'ownershipDoc'};
          expect(asked.keys.toSet(), expected, reason: '$t / ${offer.name}');
          for (final MapEntry<String, SpecField> e in asked.entries) {
            // The one question a wish is asked of the block says its own words (it is the oldest model it accepts, not a plate to read).
            final String words = e.key == 'manufactureYear' && (offer == _buy || offer == _wantRent)
                ? _wishYear
                : e.key == 'powerSource'
                    ? (_dieselClassPower[t] ?? _machineWords[e.key]!)
                    : _machineWords[e.key]!;
            expect(e.value.hint, words, reason: '$t / ${offer.name} / ${e.key}');
            if (e.key == 'powerSource' && _dieselClassPower.containsKey(t)) dieselClass++;
          }
        }
      }
      expect(dieselClass, 14, reason: 'CONTROL: the seven diesel-class machines are walked in a sale and a hire, so the exception is exercised in 14 type-modes');
    });

    test('«سنة الصنع» of a wish is «سنة الصنع (من)» and says its OWN words (the oldest model it accepts: a buyer has no plate to read); a sale and a hire say the seller\'s, from the maker\'s plate or the registration', () {
      for (final String t in kEquipmentTypes) {
        for (final ListingOfferType wish in <ListingOfferType>[_buy, _wantRent]) {
          final SpecField year = _asked(t, wish, 'manufactureYear');
          expect(year.label, 'سنة الصنع (من)', reason: '$t / ${wish.name}');
          expect(year.hint, _wishYear, reason: '$t / ${wish.name}');
          expect(year.hint, isNot(_machineWords['manufactureYear']), reason: '$t / ${wish.name}: not the seller\'s words');
          expect(year.required, isFalse, reason: '$t / ${wish.name}: a wish requires no year');
        }
        for (final ListingOfferType seller in <ListingOfferType>[_sale, _rent]) {
          final SpecField year = _asked(t, seller, 'manufactureYear');
          expect(year.label, 'سنة الصنع', reason: '$t / ${seller.name}');
          expect(year.hint, _machineWords['manufactureYear'], reason: '$t / ${seller.name}');
        }
      }
    });

    test('«مصدر الطاقة» of a water pump says the machine block\'s words (a solar system declares it too and is not asked it); a generator set\'s is its OWN, the fuel of its engine (C2)', () {
      // A solar system declares the question too and is not asked it (C1, `kNeverAskedOfType`): it is not walked here, and the literal walk of `goods_never_asked_test.dart` holds that it is not asked.
      for (final String t in <String>['generatorSet', 'waterPump']) {
        expect(kListingTypes[t]!.group.family, ListingFamily.materials, reason: t);
      }
      expect(_hintOf('waterPump', 'powerSource'), _machineWords['powerSource']);
      // A generator set is HIRED: its own «مصدر الطاقة» is drawn under a sale and a hire with its own words; a wish to buy or to hire one says the fuel it wants, not the plate it reads (goods D2).
      const String generator = 'الوقود الذي يشغّل محرك المولد، كما في لوحة بياناته';
      const String wishedGenerator = 'الوقود الذي تريد أن يعمل به محرك المولد';
      expect(_hintOf('generatorSet', 'powerSource'), generator);
      for (final ListingOfferType offer in <ListingOfferType>[_sale, _rent, _buy, _wantRent]) {
        expect(_asked('generatorSet', offer, 'powerSource').hint, (offer == _buy || offer == _wantRent) ? wishedGenerator : generator, reason: offer.name);
        expect(_asked('generatorSet', offer, 'powerSource').hint, isNot(_machineWords['powerSource']), reason: '${offer.name}: not the machine block\'s words');
      }
      // The machine block is declared once: the hint of its «مصدر الطاقة» is the one the equipment types and the water pump declare (one const).
      expect(kMachineFields.firstWhere((SpecField f) => f.key == 'powerSource').hint, _machineWords['powerSource']);
    });

    test('the types with no engine are the seven written here, and no other equipment type is asked fewer questions of the block', () {
      for (final String t in kEquipmentTypes) {
        expect(typeHasEngine(kListingTypes[t]!), !_withoutEngine.contains(t), reason: t);
      }
    });
  });

  group('THE SHARED CONSTS the equipment family uses: one declaration, one hint, for every type that uses it', () {
    void same(String key, String words, List<String> users) {
      for (final String t in users) {
        expect(_hintOf(t, key), words, reason: '$t / $key');
      }
    }

    const List<String> earthmoving = <String>['excavator', 'wheelLoader', 'backhoeLoader', 'skidSteer', 'bulldozer', 'grader', 'roller', 'crusherScreen'];
    const List<String> lifting = <String>['mobileCrane', 'towerCrane', 'forklift', 'manLift', 'scissorLift', 'telehandler', 'hoistWinch'];

    test('«قدرة المحرك»: by the horse, as the machine\'s catalogue gives it, and not by the kilowatt a plate may give: every machine with an engine of its own, and a water pump', () {
      same('enginePowerHp', 'بالحصان، والكيلوواط الواحد يساوي 1.34 حصان تقريبًا', <String>[...earthmoving, 'batchPlant', 'dumpTruck', 'airCompressor', 'pilingRig', 'asphaltPlant', 'asphaltPaver', 'waterPump']);
    });

    test('«أقصى ارتفاع أو وصول», «نوع الجر» and «كابينة مكيفة»: the lifting types, the earthmoving types and the piling rig, the paver and the gantry crane say what the const says', () {
      same('reachMeters', 'ارتفاع الرفع أو مدى الذراع بالمتر، كما في كتالوج المعدة', <String>[...lifting, 'gantryCrane']);
      same('driveType', 'ما تسير عليه المعدة بنفسها، وثابت أو مقطورة إن كانت لا تسير', <String>[...earthmoving, ...lifting, 'pilingRig', 'asphaltPaver']);
      same('cabinAc', 'نعم إذا كانت الكابينة مغلقة ومكيّفة، لا إن كانت مكشوفة', <String>[...earthmoving, ...lifting, 'pilingRig', 'asphaltPaver']);
    });

    test('«وزن التشغيل», «سعة البكت» and «الملحقات المرفقة»: the earthmoving types (and, for the weight, the piling rig and the paver)', () {
      same('operatingWeightTon', 'وزن المعدة جاهزة للعمل بالطن، كما في كتالوجها، مثل 20', <String>[...earthmoving, 'pilingRig', 'asphaltPaver']);
      // A bulldozer, a grader, a roller and a crusher plant have no bucket, and a roller and a crusher plant carry none of the attachments (C1): they are declared and not asked, so they are not users of these two.
      same('bucketCapacityM3', 'حجم البكت بالمتر المكعب كما في الكتالوج، مثل 1.2', <String>['excavator', 'wheelLoader', 'backhoeLoader', 'skidSteer']);
      same('attachmentsIncluded', 'الملحقات التي تأتي مع المعدة، واختر كل ما ينطبق', <String>['excavator', 'wheelLoader', 'backhoeLoader', 'skidSteer', 'bulldozer', 'grader']);
    });

    test('«الحمولة» (B8a\'s words, read against every equipment type that uses them: a crane lifts, a truck carries) and «السعة» of a tanker', () {
      same('capacityTons', 'أقصى وزن يحمله أو يرفعه بالطن، كما في لوحة بياناته', <String>[...lifting, 'gantryCrane', 'dumpTruck', 'mixerTruck', 'waterTanker', 'lowbedTrailer', 'flatbedTruck', 'fuelTanker', 'vacuumTruck', 'elevator']);
      same('tankCapacityL', 'حجم الخزان من الداخل كما في بيانات المصنع', <String>['fuelTanker', 'vacuumTruck']);
    });

    test('«الطول» is a prop jack\'s and a ladder\'s (a tool, B8c\'s): the same words read right under both', () {
      same('lengthM', 'طول القطعة بالمتر، أو أقصى طول لها إن كانت تُمدّ، مثل 3', <String>['propJack', 'ladder']);
    });

    test('«قابلية النقل» is ONE declaration for the two mixing plants (C4): the asphalt plant that has always asked it and the concrete batching plant that asks it now say the same words', () {
      const String words = 'ثابتة تبقى في موضعها، ومتنقلة تُنقل بين المواقع';
      same('plantMobility', words, <String>['asphaltPlant', 'batchPlant']);
      for (final ListingOfferType offer in <ListingOfferType>[_sale, _rent, _buy, _wantRent]) {
        for (final String t in <String>['asphaltPlant', 'batchPlant']) {
          expect(_asked(t, offer, 'plantMobility').hint, words, reason: '$t / ${offer.name}');
        }
      }
      // The same Dart object under both (a const: two declarations equal in every field are one object, so a chip, a word or a range changed in one copy only is a red line here).
      expect(identical(kListingTypes['asphaltPlant']!.fields.firstWhere((SpecField f) => f.key == 'plantMobility'), kListingTypes['batchPlant']!.fields.firstWhere((SpecField f) => f.key == 'plantMobility')), isTrue);
    });

    test('«الإنتاجية» is three declarations (C4): an asphalt plant\'s tons, a crusher plant\'s tons of aggregate and a concrete plant\'s cubic metres, each with the words of what it makes; the pump\'s «معدل الضخ» is a fourth key', () {
      final Set<String> hints = <String>{_hintOf('asphaltPlant', 'plantOutputTph'), _hintOf('crusherScreen', 'plantOutputTph'), _hintOf('batchPlant', 'plantOutputM3PerHour')};
      expect(hints, <String>{'كمية الأسفلت التي تنتجها المحطة في الساعة، مثل 120', 'أقصى كمية ركام تنتجها المعدة في الساعة بالطن، مثل 150', 'أقصى كمية خرسانة تنتجها المحطة في الساعة، مثل 60'});
      expect(_hintOf('concretePumpTruck', 'outputM3PerHour'), isNot(_hintOf('batchPlant', 'plantOutputM3PerHour')));
      expect(kListingTypes['batchPlant']!.fields.any((SpecField f) => f.key == 'outputM3PerHour'), isFalse, reason: 'the pump\'s key is not the plant\'s');
    });

    test('«التركيب والفك» of a HIRE is every shoring type\'s: 48 characters, and the same for all', () {
      const String words = 'من يركّبها ويفكّها عند المستأجر، وهل في ذلك رسوم';
      same('installDismantle', words, <String>['scaffoldFrame', 'steelFormwork', 'propJack', 'timberFormwork', 'trenchShoring']);
      expect(words.length, 48);
      for (final String t in <String>['scaffoldFrame', 'steelFormwork', 'propJack', 'timberFormwork', 'trenchShoring']) {
        expect(_asked(t, _rent, 'installDismantle').hint, words, reason: t);
        for (final ListingOfferType other in <ListingOfferType>[_sale, _buy, _wantRent]) {
          expect(askedFor(kListingTypes[t]!, other).any((SpecField f) => f.key == 'installDismantle'), isFalse, reason: '$t / ${other.name}: a hire\'s question alone');
        }
      }
    });

    test('«المقاس», «السماكة», «البحر» and «السعر شامل التركيب» (B8a\'s words) reach the equipment types that use them, and read right there', () {
      same('dimensions', 'الأبعاد مع وحدتها، مثل 120×60 سم أو 6×3 م', <String>['portableCabin', 'steelFormwork', 'timberFormwork', 'trenchShoring']);
      same('thicknessMm', 'سُمك القطعة بالمليمتر كما في بيانات المصنع، مثل 12', <String>['timberFormwork']);
      same('spanM', 'المسافة بين الركيزتين الرئيسيتين على جانبي الهيكل، مثل 24', <String>['gantryCrane']);
      same('installationIncluded', 'نعم إذا كان السعر يشمل تركيبه في الموقع', <String>['gantryCrane']);
    });
  });

  group('ONE KEY, ANOTHER THING: a type whose key means something else has its own words', () {
    test('«التركيب والفك مشمول» is a scaffold\'s, a formwork\'s and a tower crane\'s (three keys, one label, three things put up), and the gantry crane\'s «السعر شامل التركيب» is a fourth', () {
      expect(_hintOf('scaffoldFrame', 'installationIncluded'), 'نعم إذا كان السعر يشمل تركيب السقالة وفكها في الموقع');
      expect(_hintOf('steelFormwork', 'installationIncluded'), 'نعم إذا كان السعر يشمل تركيب الشدة وفكها في الموقع');
      expect(_hintOf('towerCrane', 'erectionIncluded'), 'نعم إذا كان تركيب الكرين وفكه في الموقع ضمن الاتفاق');
      expect(_hintOf('gantryCrane', 'installationIncluded'), 'نعم إذا كان السعر يشمل تركيبه في الموقع');
      // A scaffold and a formwork are SOLD with their erection in the price: asked of a sale alone, as the wish and the hire never ask it (a hire asks «التركيب والفك»).
      for (final String t in <String>['scaffoldFrame', 'steelFormwork']) {
        expect(askedFor(kListingTypes[t]!, _sale).any((SpecField f) => f.key == 'installationIncluded'), isTrue, reason: t);
        for (final ListingOfferType other in <ListingOfferType>[_rent, _buy, _wantRent]) {
          expect(askedFor(kListingTypes[t]!, other).any((SpecField f) => f.key == 'installationIncluded'), isFalse, reason: '$t / ${other.name}');
        }
      }
    });

    test('«طول الذراع» of a tower crane and of a concrete pump, «أقصى عمق» of a piling rig and of a trench shoring, «النوع» of thirteen types: each says its own thing', () {
      expect(_hintOf('towerCrane', 'jibLengthM'), isNot(_hintOf('concretePumpTruck', 'boomLengthM')));
      expect(_hintOf('towerCrane', 'jibLengthM'), 'من محور البرج إلى طرف الذراع، كما في الكتالوج، مثل 50');
      expect(_hintOf('concretePumpTruck', 'boomLengthM'), 'بالمتر والذراع ممتد بالكامل، كما في كتالوج المضخة، مثل 36');
      expect(_hintOf('pilingRig', 'maxPileDepthM'), isNot(_hintOf('trenchShoring', 'maxDepthM')));
      expect(_hintOf('pilingRig', 'maxPileDepthM'), 'أعمق وتد تنفّذه المعدة بالمتر كما في كتالوجها، مثل 40');
      expect(_hintOf('trenchShoring', 'maxDepthM'), 'أعمق حفرية يغطيها النظام بالمتر بحسب المصنع، مثل 6');
      // The «النوع» questions (the choice of what the thing is) are told apart by their hints, never by the label that is the same.
      const Map<String, String> kinds = <String, String>{
        'towerCrane|craneKind': 'بحسب شكل الذراع وطريقة تركيب البرج',
        'concreteMixer|siteMixerKind': 'بحسب شكل الجهاز وما يخلطه أو يضخه في الموقع',
        'weldingMachine|weldingMachineKind': 'بحسب طريقة اللحام أو القطع التي تعمل بها الماكينة',
        'portableCabin|cabinKind': 'بحسب ما يُستخدم فيه الكرفان في الموقع',
        'surveyEquipment|surveyKind': 'بحسب ما يقيسه الجهاز، كالمسافات والمناسيب والحرارة',
        'pilingRig|pilingKind': 'بحسب طريقة حفر الوتد أو دقّه التي تعمل بها المعدة',
        'asphaltPaver|paverKind': 'بحسب ما تؤديه المعدة من فرش أو كشط أو رش',
        'gantryCrane|gantryKind': 'بحسب ما تُعلّق عليه الرافعة من جسر أو بوابة أو ذراع',
        'rebarMachine|rebarMachineKind': 'بحسب ما تؤديه الماكينة من قص أو ثني أو لحام',
        'vacuumTruck|vacuumKind': 'بحسب ما تؤديه الشاحنة من شفط أو تسليك أو كنس',
        'timberFormwork|timberFormKind': 'بحسب شكل القطع الخشبية وما تُستخدم فيه',
        'trenchShoring|shoringKind': 'بحسب طريقة تدعيم جوانب الحفرية',
        'crusherScreen|crusherKind': 'بحسب طريقة التكسير، والغربال يفرز المقاسات، والمحطة خط كامل',
      };
      // The label each of the thirteen is asked under, written out (all thirteen are «النوع»; the crusher plant's is the thirteenth, C4: that is why the hints are what tells them apart). A label changed in the catalogue is a red line here.
      const Map<String, String> labels = <String, String>{
        'towerCrane': 'النوع',
        'concreteMixer': 'النوع',
        'weldingMachine': 'النوع',
        'portableCabin': 'النوع',
        'surveyEquipment': 'النوع',
        'pilingRig': 'النوع',
        'asphaltPaver': 'النوع',
        'gantryCrane': 'النوع',
        'rebarMachine': 'النوع',
        'vacuumTruck': 'النوع',
        'timberFormwork': 'النوع',
        'trenchShoring': 'النوع',
        'crusherScreen': 'النوع',
      };
      expect(labels.keys.toSet(), <String>{for (final String key in kinds.keys) key.split('|')[0]}, reason: 'a label for each type of the thirteen, and no other');
      for (final MapEntry<String, String> e in kinds.entries) {
        final List<String> k = e.key.split('|');
        expect(_hintOf(k[0], k[1]), e.value, reason: e.key);
        for (final ListingOfferType offer in <ListingOfferType>[_sale, _rent, _buy, _wantRent]) {
          expect(_asked(k[0], offer, k[1]).label, labels[k[0]], reason: '${e.key} / ${offer.name}');
        }
      }
      expect(kinds.values.toSet().length, kinds.length, reason: 'no two of them say the same words');
    });
  });
}
