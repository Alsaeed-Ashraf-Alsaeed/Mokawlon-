// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE HINTS OF THE TOOLS AND SPARE-PARTS FAMILIES (goods plan §9, G6, batch B8c; owner GO 25 Nov 2026, and on the form's Arabic, 26 Nov: «approve all of them but review and make sure they are descriptive»). The 10 tools types and the 8 spare-parts
// types (the 5 «أخرى» ones are walked too, and their words are in `goods_hints_shared_test.dart`) are walked, in every mode each is offered in, by `goods_hints_materials_test.dart`: a hint under every question, the five shared blocks' included (B8d), the rules (not the label, no full stop, 60
// characters, Latin digits, no duty, no «المعروض», no «الآن»), every hint carried is a pinned one. THIS file holds what is these two families' alone: (1) every word, as (type, mode, question) -> exact hint (`kToolsPins`, written out in
// `goods_hints_tools_pins.dart`), each of them a question the type is asked in that mode, and every question pinned; (2) THE SHARED DECLARATIONS they use (the spare-part block, the safety certificate, the power source, the length, the size) and the six
// own declarations a tools type has where the shared one reads wrong; (3) the places where one key means another thing («النوع» of ten types); (4) that a tool or a part is asked nothing of the machine block.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/marketplace/listing_form_plan.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';

import 'goods_hints_tools_pins.dart';

const ListingOfferType _sale = ListingOfferType.sale, _rent = ListingOfferType.rent, _buy = ListingOfferType.wantedBuy, _wantRent = ListingOfferType.wantedRent;

SpecField _asked(String type, ListingOfferType offer, String key) => askedFor(kListingTypes[type]!, offer).firstWhere((SpecField f) => f.key == key, orElse: () => throw StateError('$type / ${offer.name} does not ask $key'));

SpecField _declared(String type, String key) => kListingTypes[type]!.fields.firstWhere((SpecField f) => f.key == key);

String _hintOf(String type, String key) => _declared(type, key).hint ?? '(no hint)';

/// The words of the spare-part block (`_partFields`): one declaration, five questions, said the same under all eight spare-parts types (the attachment type is hired too, and says them in a hire).
const Map<String, String> _partWords = <String, String>{
  'partNumber': 'مكتوب على القطعة أو علبتها، أو في كتالوج قطع المعدة',
  'fitsBrand': 'ماركة المعدة التي تناسبها لا ماركة القطعة، مثل كوماتسو',
  'fitsModel': 'موديل المعدة كما في لوحتها أو كتالوجها، مثل PC200',
  'partGrade': 'الأصلية من الوكيل والتجارية من مصنع آخر، وحالتها تُسأل أدناه',
  'testedWorking': 'نعم إذا جُرّبت القطعة على معدة وثبت أنها تعمل',
};

/// The seven questions of the machine block that only a machine is asked (not one of the five shared blocks): a tool or a part is asked none of them.
const Set<String> _machineBlockKeys = <String>{'manufactureYear', 'operatingHours', 'serialNumber', 'hercRegistered', 'inspectionValidTo', 'maintenanceStatus', 'ownershipDoc'};

void main() {
  group('THE WORDS: every pin of the tools and spare-parts families, type · mode · question → the exact hint', () {
    test('the two lists are the families\' types that are not «أخرى», across the three groups, and the pins reach all four modes', () {
      expect(kToolsTypes.length, 10);
      expect(kSparePartsTypes.length, 8);
      final List<String> tools = <String>[for (final ListingTypeSpec s in kListingTypes.values) if (s.group.family == ListingFamily.tools && s.label != 'أخرى') s.key];
      final List<String> parts = <String>[for (final ListingTypeSpec s in kListingTypes.values) if (s.group.family == ListingFamily.spareParts && s.label != 'أخرى') s.key];
      expect(tools.toSet(), kToolsTypes.toSet(), reason: 'the tools types, written out');
      expect(parts.toSet(), kSparePartsTypes.toSet(), reason: 'the spare-parts types, written out');
      expect(<ListingGroup>{for (final String t in kToolsTypes) kListingTypes[t]!.group}, <ListingGroup>{ListingGroup.tools, ListingGroup.safety});
      expect(<ListingGroup>{for (final String t in kSparePartsTypes) kListingTypes[t]!.group}, <ListingGroup>{ListingGroup.spareParts});
      expect(kToolsPins.length, 138, reason: 'C3: the 156 less the 18 pins of «رقم القطعة» (C1 took the six of «مفحوصة وتعمل» under tyres, filters and oils, and the undercarriage, from 162): the eight part types are no longer asked the number, step 5\'s «الموديل أو رقم القطعة» takes it. C4 swaps a hammer\'s 4 pins of «مصدر الطاقة» for 4 of «طريقة التشغيل»');
      expect(<String>{for (final p in kToolsPins) p.type}, <String>{...kToolsTypes, ...kSparePartsTypes}, reason: 'every type is pinned');
      expect(<ListingOfferType>{for (final p in kToolsPins) p.offer}, <ListingOfferType>{_sale, _rent, _buy, _wantRent});
      for (final p in kToolsPins) {
        expect(p.hint.length, lessThanOrEqualTo(60), reason: '${p.type} / ${p.key}');
        expect(p.hint, isNotEmpty, reason: '${p.type} / ${p.key}');
      }
      // No question is pinned twice in one mode.
      expect(<String>{for (final p in kToolsPins) '${p.type}|${p.offer.name}|${p.key}'}.length, kToolsPins.length);
    });

    test('each pin', () {
      for (final p in kToolsPins) {
        expect(_asked(p.type, p.offer, p.key).hint, p.hint, reason: '${p.type} / ${p.offer.name} / ${p.key}');
      }
    });

    test('EVERY question a tools or a spare-parts type declares itself and is asked in a mode has a pin of that type, mode and key (a question with no pin, or a pin of a question no longer asked, is a red test)', () {
      final Set<String> pinned = <String>{for (final p in kToolsPins) '${p.type}|${p.offer.name}|${p.key}'};
      final Set<String> own = <String>{
        for (final String t in <String>[...kToolsTypes, ...kSparePartsTypes])
          for (final ListingOfferType offer in kListingTypes[t]!.offerTypes)
            for (final SpecField f in askedFor(kListingTypes[t]!, offer))
              if (kListingTypes[t]!.fields.any((SpecField d) => d.key == f.key)) '$t|${offer.name}|${f.key}',
      };
      expect(own.difference(pinned), isEmpty, reason: 'a question of a tools or a spare-parts type with no pin');
      expect(pinned.difference(own), isEmpty, reason: 'a pin of a question the type is not asked in that mode');
    });

    test('the modes each type is offered in: a wish is pinned wherever the type takes one, a hire only of the five types that are hired', () {
      final Map<String, Set<String>> modes = <String, Set<String>>{};
      for (final p in kToolsPins) {
        modes.putIfAbsent(p.type, () => <String>{}).add(p.offer.name);
      }
      const Set<String> hired = <String>{'powerTool', 'demolitionHammer', 'trafficSafety', 'fallProtection', 'equipmentAttachment'};
      for (final String t in <String>[...kToolsTypes, ...kSparePartsTypes]) {
        expect(modes[t], hired.contains(t) ? <String>{'sale', 'rent', 'wantedBuy', 'wantedRent'} : <String>{'sale', 'wantedBuy'}, reason: t);
      }
      expect(hired.length, 5);
    });
  });

  group('THE SPARE-PART BLOCK: five questions, one declaration, the same words under every type that asks them', () {
    const List<String> users = <String>['equipmentAttachment', 'tyresWheels', 'filtersOils', 'engineParts', 'hydraulicParts', 'undercarriage', 'electricalParts', 'transmissionParts'];

    test('all eight spare-parts types declare the five and say the same words under each', () {
      expect(users.toSet(), kSparePartsTypes.toSet());
      for (final String t in users) {
        for (final MapEntry<String, String> e in _partWords.entries) {
          expect(_hintOf(t, e.key), e.value, reason: '$t / ${e.key}');
        }
        expect(<String>{for (final SpecField f in kListingTypes[t]!.fields) f.key}.containsAll(_partWords.keys), isTrue, reason: t);
      }
      // The words do not repeat the label, and each one is told apart from the others.
      expect(_partWords.values.toSet().length, _partWords.length);
    });

    test('a hire of an attachment, and a wish to buy or to rent one, are asked the four and say them: the words read right for a hirer and for a buyer as for a seller; «رقم القطعة» is declared and asked in none (C3: step 5\'s model box takes it)', () {
      final Map<String, String> asked = <String, String>{for (final MapEntry<String, String> e in _partWords.entries) if (e.key != 'partNumber') e.key: e.value};
      expect(asked.length, 4);
      // «تناسب موديل» of a WISH reads the plate of the person's own machine, not a machine on sale (goods D2): the one of the four a wish words for itself.
      const String wishedFitsModel = 'موديل معدتك كما تجده على لوحتها، مثل PC200';
      for (final ListingOfferType offer in <ListingOfferType>[_sale, _rent, _buy, _wantRent]) {
        for (final MapEntry<String, String> e in asked.entries) {
          final bool wished = (offer == _buy || offer == _wantRent) && e.key == 'fitsModel';
          expect(_asked('equipmentAttachment', offer, e.key).hint, wished ? wishedFitsModel : e.value, reason: '${offer.name} / ${e.key}');
        }
        expect(askedFor(kListingTypes['equipmentAttachment']!, offer).any((SpecField f) => f.key == 'partNumber'), isFalse, reason: '${offer.name}: not asked');
      }
      for (final ListingOfferType offer in <ListingOfferType>[_sale, _buy]) {
        for (final MapEntry<String, String> e in asked.entries) {
          final bool wished = (offer == _buy || offer == _wantRent) && e.key == 'fitsModel';
          expect(_asked('engineParts', offer, e.key).hint, wished ? wishedFitsModel : e.value, reason: '${offer.name} / ${e.key}');
        }
        expect(askedFor(kListingTypes['engineParts']!, offer).any((SpecField f) => f.key == 'partNumber'), isFalse, reason: '${offer.name}: not asked');
      }
    });

    test('the tyre type asks three questions of its own before the block\'s five (three of which it is asked), and says its own words', () {
      expect(_hintOf('tyresWheels', 'tyreSize'), 'المكتوب على الإطار أو الجنط، مثل 17.5R25 أو 315/80R22.5');
      expect(_hintOf('tyresWheels', 'tyreKind'), 'إطار يُنفخ أو مصمت لا يُنفخ، أو الجنط وحده، أو جنزير');
      expect(_hintOf('tyresWheels', 'treadRemaining'), 'عمق النقش الباقي منسوبًا إلى عمقه في الجديد، مثل 60');
      expect(kListingTypes['tyresWheels']!.fields.map((SpecField f) => f.key).toList(), <String>['tyreSize', 'tyreKind', 'treadRemaining', 'partNumber', 'fitsBrand', 'fitsModel', 'partGrade', 'testedWorking']);
      // The most questions of any tools or spare-parts type: six in step 2 (the seventh and eighth, «رقم القطعة» and «مفحوصة وتعمل», are declared and never asked of a tyre: C3 and C1); the next type has five.
      for (final ListingOfferType offer in <ListingOfferType>[_sale, _buy]) {
        final int own = askedFor(kListingTypes['tyresWheels']!, offer).where((SpecField f) => kListingTypes['tyresWheels']!.fields.any((SpecField d) => d.key == f.key)).length;
        expect(own, 6, reason: offer.name);
        for (final String other in <String>[...kToolsTypes, ...kSparePartsTypes]) {
          if (other == 'tyresWheels') continue;
          final int n = askedFor(kListingTypes[other]!, offer).where((SpecField f) => kListingTypes[other]!.fields.any((SpecField d) => d.key == f.key)).length;
          expect(n, lessThan(6), reason: '$other / ${offer.name}');
        }
      }
    });
  });

  group('THE SIX OWN DECLARATIONS: where the shared one reads wrong under a tools type, the type has its own, with every field of the shared one but the hint', () {
    String shared(String type, String key) => _hintOf(type, key);

    /// EVERY field of a [SpecField] but its hint, in the order the class declares them: a field the class gains is a line to add here, and until it is, a type's own declaration could differ from the shared one in it unseen. Lists are
    /// compared by their items (`equals` goes into them), not by identity. Held to the class by [nonHintNames] and the test after it (goods E3).
    List<Object?> nonHint(SpecField f) => <Object?>[f.key, f.label, f.kind, f.options, f.unit, f.min, f.max, f.required, f.offers, f.whenTrue, f.forWanted, f.retired, f.missingSentence];

    /// The names [nonHint] reads, in its order. Before goods E3 the count was a literal 13, which measured this list against itself.
    const List<String> nonHintNames = <String>['key', 'label', 'kind', 'options', 'unit', 'min', 'max', 'required', 'offers', 'whenTrue', 'forWanted', 'retired', 'missingSentence'];

    test('nonHint reads every field SpecField DECLARES but its hint, read from the class\'s own source, so a field it gains fails here until it is compared (goods E3)', () {
      final String src = File('lib/data/catalogue/spec_field.dart').readAsStringSync();
      final int start = src.indexOf('class SpecField {');
      expect(start, isNot(-1), reason: 'class SpecField is not where this test reads it');
      final String body = src.substring(start, src.indexOf('\n}', start));
      final List<String> declared = RegExp(r'^\s*final\s+[\w<>?,\s]+?\s+(\w+);', multiLine: true).allMatches(body).map((Match m) => m.group(1)!).toList();
      expect(declared, contains('hint'), reason: 'the reader found no hint: it reads the wrong lines');
      expect(declared.where((String n) => n != 'hint').toList(), nonHintNames, reason: 'a field SpecField declares that nonHint does not compare');
      expect(nonHint(_declared('weldingConsumables', 'diameterMm')).length, nonHintNames.length, reason: 'nonHint and its names disagree');
    });

    void sameButHint(String type, String key, String ofType) {
      final SpecField a = _declared(type, key), b = _declared(ofType, key);
      expect(nonHint(a).length, nonHintNames.length);
      expect(nonHint(a), nonHint(b), reason: '$type / $key is the shared question of $ofType, only its hint differs');
      expect(a.hint, isNot(b.hint), reason: '$type / $key has its own words');
    }

    test('«القطر» of welding consumables: a rod is 2.5 to 5 mm and a wire 0.8 to 1.6, so the shared «مثل 25» is not its example', () {
      expect(_hintOf('weldingConsumables', 'diameterMm'), 'المكتوب على علبة الإلكترود أو لفة السلك، مثل 3.2 أو 1.2');
      sameButHint('weldingConsumables', 'diameterMm', 'rebar');
      // The shared one is still B8a's, under the types it was worded for.
      expect(shared('rebar', 'diameterMm'), 'القياس الاسمي المكتوب على المنتج، مثل 25');
      expect(_hintOf('weldingConsumables', 'diameterMm'), isNot('القياس الاسمي المكتوب على المنتج، مثل 25'));
    });

    test('«الدرجة أو الرتبة» of welding consumables: the class printed on the box or the cylinder, not the mill certificate or the invoice a bar\'s grade is read from', () {
      expect(_hintOf('weldingConsumables', 'gradeText'), 'مكتوبة على العلبة أو الأسطوانة، مثل E7018');
      sameButHint('weldingConsumables', 'gradeText', 'rebar');
      expect(shared('rebar', 'gradeText'), 'الدرجة كما هي مكتوبة في شهادة المصنع أو الفاتورة');
    });

    test('«القطر» and «السماكة» of cutting discs and bits: 115 to 230 mm across and 1 to 3 mm thick (not «مثل 25», not «مثل 12»), and two different things from welding\'s', () {
      expect(_hintOf('abrasivesBits', 'diameterMm'), 'المكتوب على القرص أو اللقمة أو الريشة بالمليمتر، مثل 115');
      expect(_hintOf('abrasivesBits', 'thicknessMm'), 'المطبوعة على القرص أو الريشة بالمليمتر، مثل 1.6');
      sameButHint('abrasivesBits', 'diameterMm', 'rebar');
      sameButHint('abrasivesBits', 'thicknessMm', 'timberFormwork');
      expect(_hintOf('abrasivesBits', 'diameterMm'), isNot(_hintOf('weldingConsumables', 'diameterMm')));
      expect(shared('timberFormwork', 'thicknessMm'), 'سُمك القطعة بالمليمتر كما في بيانات المصنع، مثل 12');
    });

    test('«اللون» of traffic safety: a cone is orange and a barrier red and white, with no paint number; the shared one is the paint\'s', () {
      expect(_hintOf('trafficSafety', 'colour'), 'الغالب على القطعة، مثل برتقالي أو أحمر وأبيض');
      sameButHint('trafficSafety', 'colour', 'paint');
      expect(shared('paint', 'colour'), 'الغالب على المنتج، مع رقمه إن كان له رقم في كتالوج المصنّع');
    });

    test('«مصدر الطاقة» of a demolition hammer is DECLARED and NOT ASKED (C4): its old words are kept on the declaration (an old row and an old app still carry the answer), «طريقة التشغيل» asks what the hammer works by, and the power tool keeps the machine block\'s words', () {
      expect(_hintOf('demolitionHammer', 'powerSource'), 'الكهرباء أو الوقود، واختر أخرى للهوائية والهيدروليكية');
      sameButHint('demolitionHammer', 'powerSource', 'powerTool');
      sameButHint('demolitionHammer', 'powerSource', 'waterPump');
      for (final ListingOfferType offer in <ListingOfferType>[_sale, _rent, _buy, _wantRent]) {
        expect(askedFor(kListingTypes['demolitionHammer']!, offer).any((SpecField f) => f.key == 'powerSource'), isFalse, reason: '${offer.name}: not asked');
        expect(<String>[for (final SpecField f in askedFor(kListingTypes['demolitionHammer']!, offer)) f.key].take(3), <String>['hammerKind', 'hammerDrive', 'condition'], reason: '${offer.name}: the kind, then what it works by, then the shared block');
      }
      // The hammer's own kinds still LIST the two that named a drive (the seed and an old row keep them), and they are retired: never offered again, still valid when stored.
      expect(_declared('demolitionHammer', 'hammerKind').options, containsAll(<String>['هوائية', 'هيدروليكية']));
      expect(_declared('demolitionHammer', 'hammerKind').retired, <String>['هوائية', 'هيدروليكية', 'مطرقة كبيرة (Breaker)']);
      expect(_declared('demolitionHammer', 'powerSource').options, <String>['ديزل', 'بنزين', 'غاز', 'كهرباء', 'بطارية (شحن)', 'طاقة شمسية', 'هجين', 'يدوي', 'أخرى'], reason: 'goods B18: the nine of every declaration (F7)');
      // The shared one is still the machine block's, under the power tool (a cordless tool is «بطارية (شحن)» since goods B18; the sentence names no chip it lacks) and under the types it was worded for.
      for (final String t in <String>['powerTool', 'waterPump']) {
        expect(shared(t, 'powerSource'), 'الوقود أو الكهرباء التي يعمل بها، كما في بيانات الصانع', reason: t);
      }
    });

    test('the shared declarations these two families still use read right under them, and are the very words of the other families', () {
      // «مصدر الطاقة»: a power tool says what the machine block says (the demolition hammer has its own, above).
      for (final String t in <String>['powerTool']) {
        expect(_hintOf(t, 'powerSource'), 'الوقود أو الكهرباء التي يعمل بها، كما في بيانات الصانع', reason: t);
      }
      // «مطابق للمواصفة السعودية (SASO)»: a helmet, an extinguisher and a harness say what a bag of cement says.
      for (final String t in <String>['ppe', 'fireExtinguisher', 'fallProtection', 'cement']) {
        expect(_hintOf(t, 'sasoCertified'), 'نعم إن كانت له شهادة من هيئة المواصفات السعودية', reason: t);
      }
      // «الطول»: a ladder and a prop jack say the piece\'s length or the longest it extends to (one number).
      for (final String t in <String>['ladder', 'propJack']) {
        expect(_hintOf(t, 'lengthM'), 'طول القطعة بالمتر، أو أقصى طول لها إن كانت تُمدّ، مثل 3', reason: t);
      }
      // «المقاس»: a barrier says what a cabin and a door say (a metre or a centimetre).
      for (final String t in <String>['trafficSafety', 'portableCabin', 'doorWood']) {
        expect(_hintOf(t, 'dimensions'), 'الأبعاد مع وحدتها، مثل 120×60 سم أو 6×3 م', reason: t);
      }
    });
  });

  group('ONE KEY, ANOTHER THING: «النوع» of ten types says its own thing', () {
    test('each of the ten «النوع» questions is asked under that label, and each says words of its own', () {
      const Map<String, String> kinds = <String, String>{
        'powerTool|powerToolKind': 'بحسب عمل الأداة، كالحفر أو القص أو الربط أو الخلط',
        'demolitionHammer|hammerKind': 'بحسب حجم الأداة وقوة ضربتها',
        'handTool|handToolKind': 'بحسب الأداة كالمفك والمطرقة، أو الحرفة التي تُستعمل فيها',
        'ppe|ppeKind': 'المهمات التي يشملها الإعلان، واختر كل ما ينطبق',
        'weldingConsumables|weldConsumableKind': 'ما يُستهلك في اللحام والقطع: إلكترود أو سلك أو فلكس أو غاز',
        'abrasivesBits|abrasiveKind': 'قرص أو لقمة أو ريشة أو صنفرة، بحسب المادة التي تعمل عليها',
        'fallProtection|fallProtectionKind': 'القطعة الرئيسية في الإعلان، كالحزام أو الحبل أو خط الحياة',
        'tyresWheels|tyreKind': 'إطار يُنفخ أو مصمت لا يُنفخ، أو الجنط وحده، أو جنزير',
        'electricalParts|elecPartKind': 'القطعة الكهربائية أو الإلكترونية الرئيسية في الإعلان',
        'transmissionParts|drivePartKind': 'القطعة الرئيسية في الإعلان من نقل الحركة أو الفرامل',
      };
      // The label each is asked under, written out: all ten are «النوع», which is why the hints are what tells them apart. A label changed in the catalogue is a red line here.
      for (final MapEntry<String, String> e in kinds.entries) {
        final List<String> k = e.key.split('|');
        expect(_hintOf(k[0], k[1]), e.value, reason: e.key);
        for (final ListingOfferType offer in kListingTypes[k[0]]!.offerTypes) {
          expect(_asked(k[0], offer, k[1]).label, 'النوع', reason: '${e.key} / ${offer.name}');
        }
      }
      expect(kinds.values.toSet().length, kinds.length, reason: 'no two of them say the same words');
      // A hammer\'s, a rod\'s and a harness\'s kind are asked of a seller and a hirer alike: the words describe the thing, not the person.
      expect(kinds.keys.length, 10);
    });

    test('«مقاس الإطار», «نسبة النقشة المتبقية», «تناسب ماكينة», «المواصفة» and «الأسطوانة معبأة» are each asked under their own label, with words of their own', () {
      const Map<String, (String, String, String)> own = <String, (String, String, String)>{
        'tyresWheels|tyreSize': ('مقاس الإطار', 'المكتوب على الإطار أو الجنط، مثل 17.5R25 أو 315/80R22.5', 'sale'),
        'tyresWheels|treadRemaining': ('نسبة النقشة المتبقية', 'عمق النقش الباقي منسوبًا إلى عمقه في الجديد، مثل 60', 'sale'),
        'abrasivesBits|fitsMachine': ('تناسب ماكينة', 'الماكينة التي تُستعمل بها القطعة، مثل صاروخ 4.5 بوصة', 'sale'),
        'fallProtection|safetyStandard': ('المواصفة', 'المطبوعة على بطاقة القطعة أو في دليل المنتج', 'rent'),
        'weldingConsumables|cylinderFilled': ('الأسطوانة معبأة', 'نعم إذا كانت الأسطوانة ممتلئة بالغاز عند التسليم', 'wantedBuy'),
      };
      for (final MapEntry<String, (String, String, String)> e in own.entries) {
        final List<String> k = e.key.split('|');
        final ListingOfferType offer = ListingOfferType.values.firstWhere((ListingOfferType o) => o.name == e.value.$3);
        final SpecField f = _asked(k[0], offer, k[1]);
        expect(f.label, e.value.$1, reason: e.key);
        expect(f.hint, e.value.$2, reason: e.key);
      }
    });
  });

  group('A TOOL OR A PART IS ASKED NOTHING OF THE MACHINE BLOCK', () {
    test('no tools or spare-parts type is asked the year, the hours, the serial number, the registration, the inspection, the maintenance or the proof of ownership, in any mode', () {
      for (final String t in <String>[...kToolsTypes, ...kSparePartsTypes]) {
        for (final ListingOfferType offer in kListingTypes[t]!.offerTypes) {
          final Set<String> asked = <String>{for (final SpecField f in askedFor(kListingTypes[t]!, offer)) f.key};
          expect(asked.intersection(_machineBlockKeys), isEmpty, reason: '$t / ${offer.name}');
        }
      }
    });

    test('«مصدر الطاقة» is DECLARED by the power tool and the demolition hammer alone and ASKED of the power tool alone (C4: a hammer is asked «طريقة التشغيل»), in the four modes: the power tool says the machine block\'s words', () {
      final Set<String> users = <String>{
        for (final String t in <String>[...kToolsTypes, ...kSparePartsTypes])
          if (kListingTypes[t]!.fields.any((SpecField f) => f.key == 'powerSource')) t,
      };
      expect(users, <String>{'powerTool', 'demolitionHammer'});
      for (final ListingOfferType offer in <ListingOfferType>[_sale, _rent, _buy, _wantRent]) {
        // A wish says the power it wants, not the maker's data it reads (goods D2).
        expect(_asked('powerTool', offer, 'powerSource').hint,
            (offer == _buy || offer == _wantRent) ? 'الوقود أو الكهرباء التي تريد أن يعمل بها' : 'الوقود أو الكهرباء التي يعمل بها، كما في بيانات الصانع', reason: 'powerTool / ${offer.name}');
        expect(askedFor(kListingTypes['demolitionHammer']!, offer).any((SpecField f) => f.key == 'powerSource'), isFalse, reason: 'demolitionHammer / ${offer.name}: not asked');
      }
    });
  });
}
