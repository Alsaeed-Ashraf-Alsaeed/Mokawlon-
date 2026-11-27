// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE COUNT WORDS (goods partial-take plan §4, «PT0»; the owner's GO of 25 Nov 2026: «3-fix it» for «4 يوم» and «8 متر طولي» on the moderators' queue
// cards). `listingCount` agrees a unit with a quantity as Arabic does: «2.5 طن», «طن واحد», «طنان», «3 أطنان», «15 طنًا», «200 متر مربع».
//
// EVERY EXPECTED STRING BELOW IS WRITTEN OUT, never computed from the code under test: the table is the plan's section 4 expanded by hand over its rule
// table (n x unit x the three cases = 945 strings), so a wrong word, a wrong boundary or a wrong case in lib/ fails against text and not against itself.
// Fixtures: none phone-shaped (backend/etl/fixtures/known-numbers.txt).
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/marketplace/listing_words.dart';

/// The fifteen counts the plan's pin names, in this order: a half, one, two, the plural's ends (3, 10), the accusative's ends (11, 99), the hundreds' singular
/// (100, 101), the plural again past a hundred (103), the accusative past a hundred (111, 120), 200, a thousand (grouped), and a fraction.
const List<num> _counts = <num>[0.5, 1, 2, 3, 10, 11, 99, 100, 101, 103, 111, 120, 200, 1000, 2.5];

/// Per unit: the nominative row, the accusative row, the genitive row, each over [_counts].
const Map<String, List<List<String>>> _expected = <String, List<List<String>>>{
  'قطعة': <List<String>>[
    <String>['0.5 قطعة', 'قطعة واحدة', 'قطعتان', '3 قطع', '10 قطع', '11 قطعة', '99 قطعة', '100 قطعة', '101 قطعة', '103 قطع', '111 قطعة', '120 قطعة', '200 قطعة', '1,000 قطعة', '2.5 قطعة'],
    <String>['0.5 قطعة', 'قطعة واحدة', 'قطعتين', '3 قطع', '10 قطع', '11 قطعة', '99 قطعة', '100 قطعة', '101 قطعة', '103 قطع', '111 قطعة', '120 قطعة', '200 قطعة', '1,000 قطعة', '2.5 قطعة'],
    <String>['0.5 قطعة', 'قطعة واحدة', 'قطعتين', '3 قطع', '10 قطع', '11 قطعة', '99 قطعة', '100 قطعة', '101 قطعة', '103 قطع', '111 قطعة', '120 قطعة', '200 قطعة', '1,000 قطعة', '2.5 قطعة'],
  ],
  'كيس': <List<String>>[
    <String>['0.5 كيس', 'كيس واحد', 'كيسان', '3 أكياس', '10 أكياس', '11 كيسًا', '99 كيسًا', '100 كيس', '101 كيس', '103 أكياس', '111 كيسًا', '120 كيسًا', '200 كيس', '1,000 كيس', '2.5 كيس'],
    <String>['0.5 كيس', 'كيسًا واحدًا', 'كيسين', '3 أكياس', '10 أكياس', '11 كيسًا', '99 كيسًا', '100 كيس', '101 كيس', '103 أكياس', '111 كيسًا', '120 كيسًا', '200 كيس', '1,000 كيس', '2.5 كيس'],
    <String>['0.5 كيس', 'كيس واحد', 'كيسين', '3 أكياس', '10 أكياس', '11 كيسًا', '99 كيسًا', '100 كيس', '101 كيس', '103 أكياس', '111 كيسًا', '120 كيسًا', '200 كيس', '1,000 كيس', '2.5 كيس'],
  ],
  'طن': <List<String>>[
    <String>['0.5 طن', 'طن واحد', 'طنان', '3 أطنان', '10 أطنان', '11 طنًا', '99 طنًا', '100 طن', '101 طن', '103 أطنان', '111 طنًا', '120 طنًا', '200 طن', '1,000 طن', '2.5 طن'],
    <String>['0.5 طن', 'طنًا واحدًا', 'طنين', '3 أطنان', '10 أطنان', '11 طنًا', '99 طنًا', '100 طن', '101 طن', '103 أطنان', '111 طنًا', '120 طنًا', '200 طن', '1,000 طن', '2.5 طن'],
    <String>['0.5 طن', 'طن واحد', 'طنين', '3 أطنان', '10 أطنان', '11 طنًا', '99 طنًا', '100 طن', '101 طن', '103 أطنان', '111 طنًا', '120 طنًا', '200 طن', '1,000 طن', '2.5 طن'],
  ],
  'كيلوجرام': <List<String>>[
    <String>['0.5 كيلوجرام', 'كيلوجرام واحد', 'كيلوجرامان', '3 كيلوجرامات', '10 كيلوجرامات', '11 كيلوجرامًا', '99 كيلوجرامًا', '100 كيلوجرام', '101 كيلوجرام', '103 كيلوجرامات', '111 كيلوجرامًا', '120 كيلوجرامًا', '200 كيلوجرام', '1,000 كيلوجرام', '2.5 كيلوجرام'],
    <String>['0.5 كيلوجرام', 'كيلوجرامًا واحدًا', 'كيلوجرامين', '3 كيلوجرامات', '10 كيلوجرامات', '11 كيلوجرامًا', '99 كيلوجرامًا', '100 كيلوجرام', '101 كيلوجرام', '103 كيلوجرامات', '111 كيلوجرامًا', '120 كيلوجرامًا', '200 كيلوجرام', '1,000 كيلوجرام', '2.5 كيلوجرام'],
    <String>['0.5 كيلوجرام', 'كيلوجرام واحد', 'كيلوجرامين', '3 كيلوجرامات', '10 كيلوجرامات', '11 كيلوجرامًا', '99 كيلوجرامًا', '100 كيلوجرام', '101 كيلوجرام', '103 كيلوجرامات', '111 كيلوجرامًا', '120 كيلوجرامًا', '200 كيلوجرام', '1,000 كيلوجرام', '2.5 كيلوجرام'],
  ],
  'متر مكعب': <List<String>>[
    <String>['0.5 متر مكعب', 'متر مكعب واحد', 'متران مكعبان', '3 أمتار مكعبة', '10 أمتار مكعبة', '11 مترًا مكعبًا', '99 مترًا مكعبًا', '100 متر مكعب', '101 متر مكعب', '103 أمتار مكعبة', '111 مترًا مكعبًا', '120 مترًا مكعبًا', '200 متر مكعب', '1,000 متر مكعب', '2.5 متر مكعب'],
    <String>['0.5 متر مكعب', 'مترًا مكعبًا واحدًا', 'مترين مكعبين', '3 أمتار مكعبة', '10 أمتار مكعبة', '11 مترًا مكعبًا', '99 مترًا مكعبًا', '100 متر مكعب', '101 متر مكعب', '103 أمتار مكعبة', '111 مترًا مكعبًا', '120 مترًا مكعبًا', '200 متر مكعب', '1,000 متر مكعب', '2.5 متر مكعب'],
    <String>['0.5 متر مكعب', 'متر مكعب واحد', 'مترين مكعبين', '3 أمتار مكعبة', '10 أمتار مكعبة', '11 مترًا مكعبًا', '99 مترًا مكعبًا', '100 متر مكعب', '101 متر مكعب', '103 أمتار مكعبة', '111 مترًا مكعبًا', '120 مترًا مكعبًا', '200 متر مكعب', '1,000 متر مكعب', '2.5 متر مكعب'],
  ],
  'متر مربع': <List<String>>[
    <String>['0.5 متر مربع', 'متر مربع واحد', 'متران مربعان', '3 أمتار مربعة', '10 أمتار مربعة', '11 مترًا مربعًا', '99 مترًا مربعًا', '100 متر مربع', '101 متر مربع', '103 أمتار مربعة', '111 مترًا مربعًا', '120 مترًا مربعًا', '200 متر مربع', '1,000 متر مربع', '2.5 متر مربع'],
    <String>['0.5 متر مربع', 'مترًا مربعًا واحدًا', 'مترين مربعين', '3 أمتار مربعة', '10 أمتار مربعة', '11 مترًا مربعًا', '99 مترًا مربعًا', '100 متر مربع', '101 متر مربع', '103 أمتار مربعة', '111 مترًا مربعًا', '120 مترًا مربعًا', '200 متر مربع', '1,000 متر مربع', '2.5 متر مربع'],
    <String>['0.5 متر مربع', 'متر مربع واحد', 'مترين مربعين', '3 أمتار مربعة', '10 أمتار مربعة', '11 مترًا مربعًا', '99 مترًا مربعًا', '100 متر مربع', '101 متر مربع', '103 أمتار مربعة', '111 مترًا مربعًا', '120 مترًا مربعًا', '200 متر مربع', '1,000 متر مربع', '2.5 متر مربع'],
  ],
  'متر طولي': <List<String>>[
    <String>['0.5 متر طولي', 'متر طولي واحد', 'متران طوليان', '3 أمتار طولية', '10 أمتار طولية', '11 مترًا طوليًا', '99 مترًا طوليًا', '100 متر طولي', '101 متر طولي', '103 أمتار طولية', '111 مترًا طوليًا', '120 مترًا طوليًا', '200 متر طولي', '1,000 متر طولي', '2.5 متر طولي'],
    <String>['0.5 متر طولي', 'مترًا طوليًا واحدًا', 'مترين طوليين', '3 أمتار طولية', '10 أمتار طولية', '11 مترًا طوليًا', '99 مترًا طوليًا', '100 متر طولي', '101 متر طولي', '103 أمتار طولية', '111 مترًا طوليًا', '120 مترًا طوليًا', '200 متر طولي', '1,000 متر طولي', '2.5 متر طولي'],
    <String>['0.5 متر طولي', 'متر طولي واحد', 'مترين طوليين', '3 أمتار طولية', '10 أمتار طولية', '11 مترًا طوليًا', '99 مترًا طوليًا', '100 متر طولي', '101 متر طولي', '103 أمتار طولية', '111 مترًا طوليًا', '120 مترًا طوليًا', '200 متر طولي', '1,000 متر طولي', '2.5 متر طولي'],
  ],
  'لوح': <List<String>>[
    <String>['0.5 لوح', 'لوح واحد', 'لوحان', '3 ألواح', '10 ألواح', '11 لوحًا', '99 لوحًا', '100 لوح', '101 لوح', '103 ألواح', '111 لوحًا', '120 لوحًا', '200 لوح', '1,000 لوح', '2.5 لوح'],
    <String>['0.5 لوح', 'لوحًا واحدًا', 'لوحين', '3 ألواح', '10 ألواح', '11 لوحًا', '99 لوحًا', '100 لوح', '101 لوح', '103 ألواح', '111 لوحًا', '120 لوحًا', '200 لوح', '1,000 لوح', '2.5 لوح'],
    <String>['0.5 لوح', 'لوح واحد', 'لوحين', '3 ألواح', '10 ألواح', '11 لوحًا', '99 لوحًا', '100 لوح', '101 لوح', '103 ألواح', '111 لوحًا', '120 لوحًا', '200 لوح', '1,000 لوح', '2.5 لوح'],
  ],
  'لفة': <List<String>>[
    <String>['0.5 لفة', 'لفة واحدة', 'لفتان', '3 لفات', '10 لفات', '11 لفة', '99 لفة', '100 لفة', '101 لفة', '103 لفات', '111 لفة', '120 لفة', '200 لفة', '1,000 لفة', '2.5 لفة'],
    <String>['0.5 لفة', 'لفة واحدة', 'لفتين', '3 لفات', '10 لفات', '11 لفة', '99 لفة', '100 لفة', '101 لفة', '103 لفات', '111 لفة', '120 لفة', '200 لفة', '1,000 لفة', '2.5 لفة'],
    <String>['0.5 لفة', 'لفة واحدة', 'لفتين', '3 لفات', '10 لفات', '11 لفة', '99 لفة', '100 لفة', '101 لفة', '103 لفات', '111 لفة', '120 لفة', '200 لفة', '1,000 لفة', '2.5 لفة'],
  ],
  'لتر': <List<String>>[
    <String>['0.5 لتر', 'لتر واحد', 'لتران', '3 لترات', '10 لترات', '11 لترًا', '99 لترًا', '100 لتر', '101 لتر', '103 لترات', '111 لترًا', '120 لترًا', '200 لتر', '1,000 لتر', '2.5 لتر'],
    <String>['0.5 لتر', 'لترًا واحدًا', 'لترين', '3 لترات', '10 لترات', '11 لترًا', '99 لترًا', '100 لتر', '101 لتر', '103 لترات', '111 لترًا', '120 لترًا', '200 لتر', '1,000 لتر', '2.5 لتر'],
    <String>['0.5 لتر', 'لتر واحد', 'لترين', '3 لترات', '10 لترات', '11 لترًا', '99 لترًا', '100 لتر', '101 لتر', '103 لترات', '111 لترًا', '120 لترًا', '200 لتر', '1,000 لتر', '2.5 لتر'],
  ],
  'ملليلتر': <List<String>>[
    <String>['0.5 ملليلتر', 'ملليلتر واحد', 'ملليلتران', '3 ملليلترات', '10 ملليلترات', '11 ملليلترًا', '99 ملليلترًا', '100 ملليلتر', '101 ملليلتر', '103 ملليلترات', '111 ملليلترًا', '120 ملليلترًا', '200 ملليلتر', '1,000 ملليلتر', '2.5 ملليلتر'],
    <String>['0.5 ملليلتر', 'ملليلترًا واحدًا', 'ملليلترين', '3 ملليلترات', '10 ملليلترات', '11 ملليلترًا', '99 ملليلترًا', '100 ملليلتر', '101 ملليلتر', '103 ملليلترات', '111 ملليلترًا', '120 ملليلترًا', '200 ملليلتر', '1,000 ملليلتر', '2.5 ملليلتر'],
    <String>['0.5 ملليلتر', 'ملليلتر واحد', 'ملليلترين', '3 ملليلترات', '10 ملليلترات', '11 ملليلترًا', '99 ملليلترًا', '100 ملليلتر', '101 ملليلتر', '103 ملليلترات', '111 ملليلترًا', '120 ملليلترًا', '200 ملليلتر', '1,000 ملليلتر', '2.5 ملليلتر'],
  ],
  'جالون': <List<String>>[
    <String>['0.5 جالون', 'جالون واحد', 'جالونان', '3 جالونات', '10 جالونات', '11 جالونًا', '99 جالونًا', '100 جالون', '101 جالون', '103 جالونات', '111 جالونًا', '120 جالونًا', '200 جالون', '1,000 جالون', '2.5 جالون'],
    <String>['0.5 جالون', 'جالونًا واحدًا', 'جالونين', '3 جالونات', '10 جالونات', '11 جالونًا', '99 جالونًا', '100 جالون', '101 جالون', '103 جالونات', '111 جالونًا', '120 جالونًا', '200 جالون', '1,000 جالون', '2.5 جالون'],
    <String>['0.5 جالون', 'جالون واحد', 'جالونين', '3 جالونات', '10 جالونات', '11 جالونًا', '99 جالونًا', '100 جالون', '101 جالون', '103 جالونات', '111 جالونًا', '120 جالونًا', '200 جالون', '1,000 جالون', '2.5 جالون'],
  ],
  'برميل': <List<String>>[
    <String>['0.5 برميل', 'برميل واحد', 'برميلان', '3 براميل', '10 براميل', '11 برميلًا', '99 برميلًا', '100 برميل', '101 برميل', '103 براميل', '111 برميلًا', '120 برميلًا', '200 برميل', '1,000 برميل', '2.5 برميل'],
    <String>['0.5 برميل', 'برميلًا واحدًا', 'برميلين', '3 براميل', '10 براميل', '11 برميلًا', '99 برميلًا', '100 برميل', '101 برميل', '103 براميل', '111 برميلًا', '120 برميلًا', '200 برميل', '1,000 برميل', '2.5 برميل'],
    <String>['0.5 برميل', 'برميل واحد', 'برميلين', '3 براميل', '10 براميل', '11 برميلًا', '99 برميلًا', '100 برميل', '101 برميل', '103 براميل', '111 برميلًا', '120 برميلًا', '200 برميل', '1,000 برميل', '2.5 برميل'],
  ],
  'علبة': <List<String>>[
    <String>['0.5 علبة', 'علبة واحدة', 'علبتان', '3 علب', '10 علب', '11 علبة', '99 علبة', '100 علبة', '101 علبة', '103 علب', '111 علبة', '120 علبة', '200 علبة', '1,000 علبة', '2.5 علبة'],
    <String>['0.5 علبة', 'علبة واحدة', 'علبتين', '3 علب', '10 علب', '11 علبة', '99 علبة', '100 علبة', '101 علبة', '103 علب', '111 علبة', '120 علبة', '200 علبة', '1,000 علبة', '2.5 علبة'],
    <String>['0.5 علبة', 'علبة واحدة', 'علبتين', '3 علب', '10 علب', '11 علبة', '99 علبة', '100 علبة', '101 علبة', '103 علب', '111 علبة', '120 علبة', '200 علبة', '1,000 علبة', '2.5 علبة'],
  ],
  'كرتون': <List<String>>[
    <String>['0.5 كرتون', 'كرتون واحد', 'كرتونان', '3 كراتين', '10 كراتين', '11 كرتونًا', '99 كرتونًا', '100 كرتون', '101 كرتون', '103 كراتين', '111 كرتونًا', '120 كرتونًا', '200 كرتون', '1,000 كرتون', '2.5 كرتون'],
    <String>['0.5 كرتون', 'كرتونًا واحدًا', 'كرتونين', '3 كراتين', '10 كراتين', '11 كرتونًا', '99 كرتونًا', '100 كرتون', '101 كرتون', '103 كراتين', '111 كرتونًا', '120 كرتونًا', '200 كرتون', '1,000 كرتون', '2.5 كرتون'],
    <String>['0.5 كرتون', 'كرتون واحد', 'كرتونين', '3 كراتين', '10 كراتين', '11 كرتونًا', '99 كرتونًا', '100 كرتون', '101 كرتون', '103 كراتين', '111 كرتونًا', '120 كرتونًا', '200 كرتون', '1,000 كرتون', '2.5 كرتون'],
  ],
  'طقم': <List<String>>[
    <String>['0.5 طقم', 'طقم واحد', 'طقمان', '3 أطقم', '10 أطقم', '11 طقمًا', '99 طقمًا', '100 طقم', '101 طقم', '103 أطقم', '111 طقمًا', '120 طقمًا', '200 طقم', '1,000 طقم', '2.5 طقم'],
    <String>['0.5 طقم', 'طقمًا واحدًا', 'طقمين', '3 أطقم', '10 أطقم', '11 طقمًا', '99 طقمًا', '100 طقم', '101 طقم', '103 أطقم', '111 طقمًا', '120 طقمًا', '200 طقم', '1,000 طقم', '2.5 طقم'],
    <String>['0.5 طقم', 'طقم واحد', 'طقمين', '3 أطقم', '10 أطقم', '11 طقمًا', '99 طقمًا', '100 طقم', '101 طقم', '103 أطقم', '111 طقمًا', '120 طقمًا', '200 طقم', '1,000 طقم', '2.5 طقم'],
  ],
  'طبلية': <List<String>>[
    <String>['0.5 طبلية', 'طبلية واحدة', 'طبليتان', '3 طبالي', '10 طبالي', '11 طبلية', '99 طبلية', '100 طبلية', '101 طبلية', '103 طبالي', '111 طبلية', '120 طبلية', '200 طبلية', '1,000 طبلية', '2.5 طبلية'],
    <String>['0.5 طبلية', 'طبلية واحدة', 'طبليتين', '3 طبالي', '10 طبالي', '11 طبلية', '99 طبلية', '100 طبلية', '101 طبلية', '103 طبالي', '111 طبلية', '120 طبلية', '200 طبلية', '1,000 طبلية', '2.5 طبلية'],
    <String>['0.5 طبلية', 'طبلية واحدة', 'طبليتين', '3 طبالي', '10 طبالي', '11 طبلية', '99 طبلية', '100 طبلية', '101 طبلية', '103 طبالي', '111 طبلية', '120 طبلية', '200 طبلية', '1,000 طبلية', '2.5 طبلية'],
  ],
  'وجبة نقل': <List<String>>[
    <String>['0.5 نقلة', 'نقلة واحدة', 'نقلتان', '3 نقلات', '10 نقلات', '11 نقلة', '99 نقلة', '100 نقلة', '101 نقلة', '103 نقلات', '111 نقلة', '120 نقلة', '200 نقلة', '1,000 نقلة', '2.5 نقلة'],
    <String>['0.5 نقلة', 'نقلة واحدة', 'نقلتين', '3 نقلات', '10 نقلات', '11 نقلة', '99 نقلة', '100 نقلة', '101 نقلة', '103 نقلات', '111 نقلة', '120 نقلة', '200 نقلة', '1,000 نقلة', '2.5 نقلة'],
    <String>['0.5 نقلة', 'نقلة واحدة', 'نقلتين', '3 نقلات', '10 نقلات', '11 نقلة', '99 نقلة', '100 نقلة', '101 نقلة', '103 نقلات', '111 نقلة', '120 نقلة', '200 نقلة', '1,000 نقلة', '2.5 نقلة'],
  ],
  'وحدة': <List<String>>[
    <String>['0.5 وحدة', 'وحدة واحدة', 'وحدتان', '3 وحدات', '10 وحدات', '11 وحدة', '99 وحدة', '100 وحدة', '101 وحدة', '103 وحدات', '111 وحدة', '120 وحدة', '200 وحدة', '1,000 وحدة', '2.5 وحدة'],
    <String>['0.5 وحدة', 'وحدة واحدة', 'وحدتين', '3 وحدات', '10 وحدات', '11 وحدة', '99 وحدة', '100 وحدة', '101 وحدة', '103 وحدات', '111 وحدة', '120 وحدة', '200 وحدة', '1,000 وحدة', '2.5 وحدة'],
    <String>['0.5 وحدة', 'وحدة واحدة', 'وحدتين', '3 وحدات', '10 وحدات', '11 وحدة', '99 وحدة', '100 وحدة', '101 وحدة', '103 وحدات', '111 وحدة', '120 وحدة', '200 وحدة', '1,000 وحدة', '2.5 وحدة'],
  ],
  'ساعة': <List<String>>[
    <String>['0.5 ساعة', 'ساعة واحدة', 'ساعتان', '3 ساعات', '10 ساعات', '11 ساعة', '99 ساعة', '100 ساعة', '101 ساعة', '103 ساعات', '111 ساعة', '120 ساعة', '200 ساعة', '1,000 ساعة', '2.5 ساعة'],
    <String>['0.5 ساعة', 'ساعة واحدة', 'ساعتين', '3 ساعات', '10 ساعات', '11 ساعة', '99 ساعة', '100 ساعة', '101 ساعة', '103 ساعات', '111 ساعة', '120 ساعة', '200 ساعة', '1,000 ساعة', '2.5 ساعة'],
    <String>['0.5 ساعة', 'ساعة واحدة', 'ساعتين', '3 ساعات', '10 ساعات', '11 ساعة', '99 ساعة', '100 ساعة', '101 ساعة', '103 ساعات', '111 ساعة', '120 ساعة', '200 ساعة', '1,000 ساعة', '2.5 ساعة'],
  ],
  'يوم': <List<String>>[
    <String>['0.5 يوم', 'يوم واحد', 'يومان', '3 أيام', '10 أيام', '11 يومًا', '99 يومًا', '100 يوم', '101 يوم', '103 أيام', '111 يومًا', '120 يومًا', '200 يوم', '1,000 يوم', '2.5 يوم'],
    <String>['0.5 يوم', 'يومًا واحدًا', 'يومين', '3 أيام', '10 أيام', '11 يومًا', '99 يومًا', '100 يوم', '101 يوم', '103 أيام', '111 يومًا', '120 يومًا', '200 يوم', '1,000 يوم', '2.5 يوم'],
    <String>['0.5 يوم', 'يوم واحد', 'يومين', '3 أيام', '10 أيام', '11 يومًا', '99 يومًا', '100 يوم', '101 يوم', '103 أيام', '111 يومًا', '120 يومًا', '200 يوم', '1,000 يوم', '2.5 يوم'],
  ],
};

void main() {
  group('§4 the count words, every unit x every count x the three cases', () {
    test('the table holds the 19 units of the unit table and the two time words an old sale carries, in the plan\'s order', () {
      expect(_expected, hasLength(21));
      expect(kListingCountWords.keys.toList(), _expected.keys.toList());
      expect(kListingCountWords.keys.toSet().difference(kListingUnits.toSet()), isEmpty, reason: 'a count word for a unit the catalogue does not know');
      expect(kListingUnits.toSet().difference(kListingCountWords.keys.toSet()), isEmpty, reason: 'a catalogue unit with no count words');
    });

    test('the bare singular of the 19 is the unit\'s pill (§4: «word_single = the pill»), «نقلة» for «وجبة نقل»', () {
      for (final MapEntry<String, ListingUnitWords> unit in kListingUnitWords.entries) {
        expect(kListingCountWords[unit.key]!.single, unit.value.pill, reason: unit.key);
      }
      expect(kListingCountWords['وجبة نقل']!.single, 'نقلة');
      expect(kListingCountWords['ساعة']!.single, 'ساعة');
      expect(kListingCountWords['يوم']!.single, 'يوم');
    });

    for (final MapEntry<String, List<List<String>>> unit in _expected.entries) {
      test('${unit.key}: nominative, accusative and genitive at every one of the fifteen counts', () {
        const List<ArCase> cases = <ArCase>[ArCase.nom, ArCase.acc, ArCase.gen];
        for (int c = 0; c < cases.length; c++) {
          expect(unit.value[c], hasLength(_counts.length), reason: 'the row is the plan\'s fifteen counts');
          for (int i = 0; i < _counts.length; i++) {
            expect(listingCount(_counts[i], unit.key, null, grammaticalCase: cases[c]), unit.value[c][i],
                reason: '${unit.key} x ${_counts[i]} x ${cases[c].name}');
          }
        }
      });
    }

    test('NOMINATIVE is the subject of «متوفر», «مطلوب» and a label, accusative the object of a verb', () {
      expect(listingCount(2, 'طن', null, grammaticalCase: ArCase.nom), 'طنان');
      expect(listingCount(1, 'كيس', null, grammaticalCase: ArCase.nom), 'كيس واحد');
      expect(listingCount(2, 'طن', null, grammaticalCase: ArCase.acc), 'طنين');
      expect(listingCount(1, 'طن', null, grammaticalCase: ArCase.acc), 'طنًا واحدًا');
    });
  });

  group('EVERY COUNT NAMES ITS CASE (plan §10; L5 of the GO review)', () {
    test('listingCount has no default case: the parameter is required, and no call in lib leaves it out', () {
      final String words = File('lib/data/marketplace/listing_words.dart').readAsStringSync();
      expect(words, contains('String? unitRaw, {required ArCase grammaticalCase}) {'));
      expect(words, isNot(contains('grammaticalCase = ArCase')), reason: 'a default is a case nobody chose');
      int calls = 0;
      for (final FileSystemEntity f in Directory('lib').listSync(recursive: true)) {
        if (f is! File || !f.path.endsWith('.dart')) continue;
        final String src = f.readAsStringSync();
        for (final RegExpMatch m in RegExp(r'\blistingCount\(').allMatches(src)) {
          if (src.substring(0, m.start).endsWith('String ')) continue;
          int depth = 1, i = m.end;
          while (depth > 0) {
            depth += src[i] == '(' ? 1 : (src[i] == ')' ? -1 : 0);
            i++;
          }
          calls++;
          expect(src.substring(m.end, i), contains('grammaticalCase:'), reason: '${f.path}: ${src.substring(m.start, i)}');
        }
      }
      expect(calls, greaterThanOrEqualTo(4), reason: 'quantityText, minOrderText, the foot line and the form error: the scan did find the calls');
    });
  });

  group('§4 the plan\'s own examples, word for word', () {
    test('the rule table\'s examples', () {
      expect(listingCount(2.5, 'طن', null, grammaticalCase: ArCase.nom), '2.5 طن');
      expect(listingCount(1, 'طن', null, grammaticalCase: ArCase.nom), 'طن واحد');
      expect(listingCount(1, 'طن', null, grammaticalCase: ArCase.gen), 'طن واحد');
      expect(listingCount(1, 'طن', null, grammaticalCase: ArCase.acc), 'طنًا واحدًا');
      expect(listingCount(1, 'قطعة', null, grammaticalCase: ArCase.acc), 'قطعة واحدة', reason: 'a word in ة is the same in all three');
      expect(listingCount(2, 'طن', null, grammaticalCase: ArCase.acc), 'طنين');
      expect(listingCount(2, 'طن', null, grammaticalCase: ArCase.gen), 'طنين');
      expect(listingCount(2, 'طن', null, grammaticalCase: ArCase.nom), 'طنان');
      expect(listingCount(3, 'طن', null, grammaticalCase: ArCase.nom), '3 أطنان');
      expect(listingCount(104, 'كيس', null, grammaticalCase: ArCase.nom), '104 أكياس');
      expect(listingCount(15, 'طن', null, grammaticalCase: ArCase.nom), '15 طنًا');
      expect(listingCount(120, 'متر مربع', null, grammaticalCase: ArCase.nom), '120 مترًا مربعًا');
      expect(listingCount(200, 'متر مربع', null, grammaticalCase: ArCase.nom), '200 متر مربع');
    });

    test('the pathwalk\'s two (item 34, 25 Nov 2026): «8 أمتار طولية» and «4 أيام»', () {
      expect(listingCount(8, 'متر طولي', null, grammaticalCase: ArCase.nom), '8 أمتار طولية');
      expect(listingCount(4, 'يوم', null, grammaticalCase: ArCase.nom), '4 أيام');
      expect(listingCount(15, 'طن', null, grammaticalCase: ArCase.nom), '15 طنًا', reason: 'the card says «مطلوب 15 طنًا»');
    });
  });

  group('§4 the digits, and a unit the table does not hold', () {
    test('grouped in thousands, western digits, the decimals the number has and no more', () {
      expect(listingCount(1000, 'طن', null, grammaticalCase: ArCase.nom), '1,000 طن');
      expect(listingCount(1234.5, 'طن', null, grammaticalCase: ArCase.nom), '1,234.5 طن');
      expect(listingCount(1234567, 'كيس', null, grammaticalCase: ArCase.nom), '1,234,567 كيسًا');
      expect(listingCount(0.125, 'طن', null, grammaticalCase: ArCase.nom), '0.125 طن');
      expect(listingCount(2.0, 'طن', null, grammaticalCase: ArCase.nom), 'طنان', reason: 'a whole number held as a double is a whole number, never «2.0»');
      expect(listingCount(1.0, 'طن', null, grammaticalCase: ArCase.nom), 'طن واحد');
      expect(listingCount(0, 'طن', null, grammaticalCase: ArCase.nom), '0 طن');
    });

    test('a free unit_raw keeps its text after the digits, never agreed with the count', () {
      expect(listingCount(5, null, 'رول', grammaticalCase: ArCase.nom), '5 رول');
      expect(listingCount(1, null, 'رول', grammaticalCase: ArCase.nom), '1 رول', reason: 'the seller\'s own words are not turned into «واحد»');
      expect(listingCount(2, null, 'رول', grammaticalCase: ArCase.nom), '2 رول');
      expect(listingCount(1500, null, 'رول', grammaticalCase: ArCase.nom), '1,500 رول');
      expect(listingCount(2.5, '', 'رول', grammaticalCase: ArCase.nom), '2.5 رول');
      expect(listingCount(5, 'unit-from-a-newer-build', 'رول', grammaticalCase: ArCase.nom), '5 رول', reason: 'a key this build does not know reads from the seller\'s own words when there are some');
      expect(listingCount(3, 'طن', 'رول', grammaticalCase: ArCase.nom), '3 أطنان', reason: 'a known key is never overridden by the free text');
    });

    test('a key the table does not know reads as itself, never as nothing; with no unit, the digits alone', () {
      expect(listingCount(3, 'unit-from-a-newer-build', null, grammaticalCase: ArCase.nom), '3 unit-from-a-newer-build');
      expect(listingCount(3, ' رول ', null, grammaticalCase: ArCase.nom), '3 رول');
      expect(listingCount(3, null, null, grammaticalCase: ArCase.nom), '3');
      expect(listingCount(3, '', '', grammaticalCase: ArCase.nom), '3');
      expect(listingCount(1500, null, null, grammaticalCase: ArCase.nom), '1,500');
      expect(listingCount(1500, '  ', '  ', grammaticalCase: ArCase.nom), '1,500');
    });

    test('a key is trimmed before it is looked up', () {
      expect(listingCount(3, ' طن ', null, grammaticalCase: ArCase.nom), '3 أطنان');
    });
  });
}
