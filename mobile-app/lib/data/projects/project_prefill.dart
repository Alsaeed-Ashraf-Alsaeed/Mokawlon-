// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «نوع العقار» FILLED FROM «نوع المبنى» (B6: the owner, «add them» / «keep them», the building's sub-types; a small decision
// taken by mokawlon-25 under the owner's «decide small things yourself»). The project form asks «نوع المبنى» (buildingSubType,
// on the build types) before «نوع العقار» (propertyKind, asked on every type), and most sub-types already say which kind the
// property is. So picking one fills the kind, and the customer can still change it:
//  * a kind the customer picked themselves is never changed;
//  * a kind the form filled follows the sub-type while the customer changes it, and is emptied when the new sub-type names
//    none, so the customer picks it rather than keep a guess that no longer follows;
//  * two sub-types name no single kind and fill nothing: «مبنى تجاري أو مكاتب» (a shop or an office) and «مجمع سكني
//    (كمباوند)» (villas or flats).
// This file is not the catalogue: backend/tools/generate_project_schema.mjs mirrors project_schema.dart for the site and
// throws on a construct it does not know, and this is a form behaviour, not a question.
library;

/// The sub-types that name exactly one of «نوع العقار»'s options, each to that option. Both sides are the catalogue's words
/// (project_schema.dart's `buildingSubType` and `propertyKind`), which test/project_prefill_test.dart holds them to.
const Map<String, String> kBuildingSubTypePropertyKind = <String, String>{
  'فيلا أو قصر مستقل': 'فيلا',
  'دوبلكس أو تاون هاوس': 'فيلا',
  'عمارة شقق سكنية': 'عمارة سكنية',
  'عمارة سكنية تجارية': 'عمارة سكنية',
  'استراحة أو شاليه أو مزرعة': 'استراحة',
  'مصنع أو مستودع أو ورشة': 'مستودع',
  'مدرسة أو حضانة أو معهد': 'منشأة أخرى',
  'مستوصف أو مستشفى': 'منشأة أخرى',
  'فندق أو شقق مخدومة': 'منشأة أخرى',
  'قاعة أو مطعم أو منشأة ترفيهية': 'منشأة أخرى',
};

/// «نوع العقار» after «نوع المبنى» became [subType] (null when it was cleared). [kind] is the current answer and [filled]
/// whether the form put it there. Returns the answer to keep (null for none) and whether the form filled it.
({String? kind, bool filled}) prefillPropertyKind({required Object? subType, required Object? kind, required bool filled}) {
  final String? current = kind is String ? kind : null;
  if (current != null && !filled) return (kind: current, filled: false);
  final String? named = subType is String ? kBuildingSubTypePropertyKind[subType] : null;
  if (named != null) return (kind: named, filled: true);
  return (kind: null, filled: false);
}
