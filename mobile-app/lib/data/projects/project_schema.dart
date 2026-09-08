// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/// The project catalogue: every kind of work a customer can ask for, and every
/// question each kind asks before a contractor can price it.
///
/// This is the third catalogue in this repo, after `properties/property_schema
/// .dart` and `marketplace/listing_schema.dart`, and it works exactly as they
/// do: the publish form is *generated* from it — pick a type, get that type's
/// questions — and `webapp/src/lib/generated/projectSchema.ts` is a mirror
/// produced by `tools/generate_project_schema.mjs` and pinned by a drift test
/// on the web side. Change a key here and re-run the generator in the same
/// session.
///
/// ## Why this exists
///
/// A request stored one free-text paragraph. `serviceDetails` was the only
/// descriptive field on the document: no property type, no area, no site
/// access, no timeline, no quantities. A contractor cannot price that, so they
/// phoned the customer, and what came back was a guess. Comparing two guesses
/// is not comparing quotes, and «السعر بعد المعاينة» became the honest answer
/// to a question that had not been asked properly.
///
/// ## Why the leaf is the project and not the trade
///
/// There are eighty-odd trade labels in `jobs`, and the obvious move — a
/// question set per trade — is wrong. The trades are *who does the work*, not
/// *what the work is*: كهربائي، سباك، مبلط and دهان all turn up on one bathroom
/// renovation, and every one of them prices from the same facts — how many
/// bathrooms, is the building occupied, is there a lift, when can they start.
/// A per-trade catalogue would be eighty near-copies of one form, which is the
/// forty-near-copies failure the property catalogue's header already names.
///
/// So the leaf is the **project**, and the trades stay what they already are:
/// the routing key `onAskedServiceCreated` fans out on. What is new is that a
/// project type now *seeds* them — see [ProjectTypeSpec.trades] — which fixes a
/// live defect, because that function returns early on an empty `services` and
/// the app's old sheet made the trade picker optional.
///
/// ## Two axes, not one
///
/// [ProjectType] says what is being built; [ProjectScope] says what the
/// contract covers. That second axis is not decoration — it is how this market
/// actually prices, and the proof is in the trade vocabulary itself: عظم بالمواد
/// and مصنعي are two separate labels for the same physical work under two
/// different contracts. A تشطيب under `supplyAndInstall` and the same تشطيب
/// under `labourOnly` need different questions and produce incomparable
/// numbers, and until now nothing on the document recorded which one was meant.
///
/// ## What is stored where
///
/// Two new top-level scalars, `projectType` and `contractScope`, because both
/// front ends must know *which questions were asked* before they can render the
/// stored answers — reading that out of the map would make the composition rule
/// depend on data inside the thing it composes. Everything else lands in the
/// document's `specs` map, bounded to [kMaxProjectSpecEntries] by
/// `firestore.rules`, which can check that map's size but can never look
/// inside it.
///
/// The map is **flat**. `size()` in the rules counts top-level entries only, so
/// a nested sub-map would be an unbounded payload hiding behind a passing size
/// check.
///
/// ## Two things here are append-only, forever
///
/// [SpecField.key] and the keys of [kProjectTypes] are never renamed. Documents
/// in production store them, and renaming one orphans every answer filed under
/// it — the `AllCities` rule again. Labels may be reworded freely, and new
/// fields and types may be added freely. [SpecField.options] are stored
/// verbatim in Arabic, so they are append-only too.
library;

import '../catalogue/spec_field.dart';

// Shared with the property and marketplace catalogues: the three ask entirely
// different questions, but a question has one shape, and `SpecFieldInput`
// renders any of them.
export '../catalogue/spec_field.dart'
    show SpecField, SpecKind, specAnswerMissing, validateSpecField;

// -------------------------------------------------------------- ceilings

/// KEEP IN SYNC with `firestore.rules` — the rules can check this map's size
/// but can never look inside it.
///
/// Fifty. The worst case here is an execution-scope build type, which composes
/// the type's own questions with [kProjectCommonFields], [kSiteFields],
/// [kTimelineFields] and [kExecutionFields] and lands in the mid-thirties.
/// Fifty leaves room for a block to grow without refusing a form *after* the
/// customer filled it, which is the worst place to find out. `project_schema_
/// test.dart` asserts the true worst case so this number cannot quietly start
/// truncating.
const int kMaxProjectSpecEntries = 50;

// -------------------------------------------------------------- families

/// The first screen: three tiles, not fifteen.
///
/// Never stored — [ProjectTypeSpec.family] is recoverable from the type, so
/// putting it on the document would be a second copy of a fact that can only
/// disagree. It exists to keep the first step readable, exactly as
/// `ListingFamily` does, and unlike that one it drives no question block:
/// composition here is `type × scope`, which keeps the generator and the drift
/// test structurally identical to the marketplace pair.
enum ProjectFamily { build, improve, service }

extension ProjectFamilyLabel on ProjectFamily {
  String get label {
    switch (this) {
      case ProjectFamily.build:
        return 'بناء وإنشاء';
      case ProjectFamily.improve:
        return 'تشطيب وتطوير';
      case ProjectFamily.service:
        return 'خدمات وصيانة';
    }
  }
}

// ---------------------------------------------------------------- scope

/// Which shared block of contract questions applies.
///
/// Three, because the paperwork genuinely differs: execution work argues about
/// materials, permits and warranty; a supply-only order argues about delivery
/// and offloading; a professional appointment argues about deliverables and
/// authority approval. Persisted by `.name`, never by index.
enum ProjectScopeGroup { execution, supply, professional }

/// What the contract covers — the axis this market actually prices on.
///
/// Persisted by `.name`. An unknown value read back from a document written by
/// a newer build degrades through [projectScopeFrom] rather than crashing.
enum ProjectScope {
  supplyAndInstall,
  labourOnly,
  maintenanceContract,
  supplyOnly,
  designOnly,
  supervision,
}

extension ProjectScopeInfo on ProjectScope {
  ProjectScopeGroup get group {
    switch (this) {
      case ProjectScope.supplyAndInstall:
      case ProjectScope.labourOnly:
      case ProjectScope.maintenanceContract:
        return ProjectScopeGroup.execution;
      case ProjectScope.supplyOnly:
        return ProjectScopeGroup.supply;
      case ProjectScope.designOnly:
      case ProjectScope.supervision:
        return ProjectScopeGroup.professional;
    }
  }

  String get label {
    switch (this) {
      case ProjectScope.supplyAndInstall:
        return 'توريد وتنفيذ';
      case ProjectScope.labourOnly:
        return 'مصنعية فقط';
      case ProjectScope.maintenanceContract:
        return 'عقد صيانة دورية';
      case ProjectScope.supplyOnly:
        return 'توريد فقط';
      case ProjectScope.designOnly:
        return 'تصميم ومخططات';
      case ProjectScope.supervision:
        return 'إشراف ومتابعة';
    }
  }

  /// The one line under the label, so the customer picks the contract they
  /// mean rather than the words they recognise.
  String get hint {
    switch (this) {
      case ProjectScope.supplyAndInstall:
        return 'المواد والتنفيذ على المقاول';
      case ProjectScope.labourOnly:
        return 'التنفيذ على المقاول والمواد على المالك';
      case ProjectScope.maintenanceContract:
        return 'زيارات دورية بعقد ممتد';
      case ProjectScope.supplyOnly:
        return 'توريد المواد فقط بدون تنفيذ';
      case ProjectScope.designOnly:
        return 'مخططات وتصاميم بدون تنفيذ';
      case ProjectScope.supervision:
        return 'متابعة التنفيذ والاعتماد الفني';
    }
  }
}

/// Reads a stored scope, degrading to [ProjectScope.supplyAndInstall].
///
/// The default is the commonest contract, and — more to the point — the one
/// whose question block is the superset, so an unknown value never hides
/// questions that were actually asked.
ProjectScope projectScopeFrom(Object? value) {
  final String raw = value is String ? value.trim() : '';
  for (final ProjectScope scope in ProjectScope.values) {
    if (scope.name == raw) return scope;
  }
  return ProjectScope.supplyAndInstall;
}
